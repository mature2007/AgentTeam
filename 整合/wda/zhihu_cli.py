"""调用官方 zhihu-cli（知乎开放平台命令行工具）。

为什么放在核心而不是技能里
--------------------------
技能执行前的安全审计（``wda/skills.py`` 的 ``FORBIDDEN_PATTERNS``）
把 ``subprocess`` 列为硬拦项 —— 也就是说 skill.py 里调用外部进程会被
「已拒绝执行」。所以 CLI 调用只能放在这里；技能那一侧只放提示词。

凭证从哪来
----------
本模块**不碰** Access Secret：CLI 自己按「环境变量 ZHIHU_ACCESS_SECRET →
系统凭据库」的顺序读。我们只负责把子进程的 stdout/stderr 交回来，
不打印、不落盘、不拼进命令行参数。

失败怎么表现
------------
沿用本项目的做法：**如实说缺什么**，不假装成功。
- 找不到二进制 → 明确给出安装位置与命令
- 没配 secret → 原样转达 CLI 的 AUTH_REQUIRED 与申请地址
- 超时 / 非零退出 → 带上 stderr 摘要，而不是空字符串
"""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path
from typing import Any

from .config import ROOT

#: 官方 Skill 包与二进制默认装在项目内的这两个位置（见 文档/接入知乎CLI.md）。
SKILL_DIR = ROOT / "工具" / "zhihu-cli"
CLI_HOME_ENV = "ZHIHU_CLI_HOME"
CLI_HOME_DEFAULT = ROOT / "工具" / "zhihu-cli-home"

#: 单次调用的默认上限。搜索/热榜很快；直答会调模型，给得宽一些。
_TIMEOUT = 60.0

#: 直答可选的模型档位（与 CLI capabilities 保持一致）。
ANSWER_MODELS = {
    "fast": "zhida-fast-1p5",
    "thinking": "zhida-thinking-1p5",
    "agent": "zhida-agent",
}
DEFAULT_ANSWER_MODEL = ANSWER_MODELS["fast"]


class ZhihuCliError(RuntimeError):
    """CLI 调不通。``code`` 用于区分「没装」「没授权」「其它失败」。"""

    def __init__(self, message: str, *, code: str = "cli/error", action_url: str = "") -> None:
        super().__init__(message)
        self.code = code
        self.action_url = action_url


def cli_home() -> Path:
    raw = os.environ.get(CLI_HOME_ENV, "").strip()
    return Path(raw) if raw else CLI_HOME_DEFAULT


def locate() -> Path | None:
    """找 zhihu-cli 可执行文件。找不到返回 None，由调用方决定怎么说。"""
    home = cli_home()
    name = "zhihu-cli.exe" if os.name == "nt" else "zhihu-cli"
    for candidate in (home / "current" / name, home / name):
        if candidate.is_file():
            return candidate
    return None


def available() -> bool:
    return locate() is not None


def install_hint() -> str:
    return (
        "还没装 zhihu-cli。\n"
        f"官方 Skill 包应在：{SKILL_DIR}\n"
        f"二进制应装在：{cli_home() / 'current'}\n"
        "安装：在 Skill 包目录执行 scripts/setup.ps1（Windows）或 scripts/setup.sh"
    )


def _run(args: list[str], *, timeout: float = _TIMEOUT) -> dict[str, Any]:
    """跑一条 CLI 命令，返回解析后的 JSON。

    CLI 约定：成功输出 JSON 到 stdout 且退出码 0；失败输出
    ``{"ok": false, "error": {...}}`` 且退出码非 0。
    """
    exe = locate()
    if exe is None:
        raise ZhihuCliError(install_hint(), code="cli/missing")

    env = os.environ.copy()
    env.setdefault(CLI_HOME_ENV, str(cli_home()))
    # 不把 secret 放进参数：CLI 自己从环境变量或系统凭据库读。

    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
    try:
        proc = subprocess.run(
            [str(exe), *args],
            capture_output=True,
            timeout=timeout,
            env=env,
            creationflags=creationflags,
        )
    except subprocess.TimeoutExpired:
        raise ZhihuCliError(
            f"知乎请求超时（{int(timeout)} 秒）。网络慢或额度排队时可能发生。",
            code="cli/timeout",
        ) from None
    except OSError as exc:
        raise ZhihuCliError(f"启动 zhihu-cli 失败：{exc}", code="cli/spawn") from exc

    out = (proc.stdout or b"").decode("utf-8", "replace").strip()
    err = (proc.stderr or b"").decode("utf-8", "replace").strip()

    payload: Any = None
    if out:
        try:
            payload = json.loads(out)
        except ValueError:
            payload = None

    if proc.returncode == 0 and isinstance(payload, dict) and payload.get("ok") is not False:
        return payload

    # 失败：优先用 CLI 自己给的结构化错误，那比我们自己猜更准。
    if isinstance(payload, dict):
        error = payload.get("error") or {}
        if isinstance(error, dict):
            code = str(error.get("code") or "cli/error")
            message = str(error.get("message") or "").strip()
            action = str(error.get("action_url") or "").strip()
            if message:
                raise ZhihuCliError(message, code=code, action_url=action)

    detail = err or out or f"退出码 {proc.returncode}，没有输出"
    raise ZhihuCliError(f"知乎调用失败：{detail[:400]}", code=f"cli/exit-{proc.returncode}")


# ----------------------------------------------------------------- 格式化


def _lines(items: list[dict[str, Any]], *, title_key: str = "Title", url_key: str = "Url") -> str:
    lines: list[str] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        title = str(item.get(title_key) or item.get("title") or "查看知乎原文").strip()
        url = str(item.get(url_key) or item.get("url") or "").strip()
        lines.append(f"{len(lines) + 1}. {title}\n{url}".rstrip())
    return "\n\n".join(lines)


def _items_of(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """CLI 把结果放在 data/items 里的位置不只一种，按出现顺序试。"""
    for key in ("data", "items", "list", "result"):
        value = payload.get(key)
        if isinstance(value, list):
            return [x for x in value if isinstance(x, dict)]
        if isinstance(value, dict):
            for inner in ("items", "list", "data"):
                value2 = value.get(inner)
                if isinstance(value2, list):
                    return [x for x in value2 if isinstance(x, dict)]
    return []


# --------------------------------------------------------------- 对外能力


def search(query: str, count: int = 5) -> str:
    """搜知乎站内。返回可直接发给用户的纯文本。"""
    query = (query or "").strip()
    if not query:
        return "请输入关键词，例如：知乎搜索：机械键盘出海"
    count = max(1, min(10, int(count)))
    payload = _run(["search", "zhihu", "--query", query, "--count", str(count)])
    items = _items_of(payload)
    if not items:
        return "知乎没有返回结果，换个关键词试试。"
    head = f"知乎搜索「{query}」（摘要不等于原文，需要依据请点开链接）："
    return head + "\n\n" + _lines(items)


def global_search(query: str, count: int = 5, search_db: str = "all") -> str:
    """搜全网（知乎之外）。"""
    query = (query or "").strip()
    if not query:
        return "请输入关键词，例如：全网搜索：Agent Memory"
    count = max(1, min(20, int(count)))
    payload = _run(
        ["search", "global", "--query", query, "--count", str(count), "--search-db", search_db]
    )
    items = _items_of(payload)
    if not items:
        return "全网搜索没有返回结果。"
    return f"全网搜索「{query}」：\n\n" + _lines(items)


def hot(limit: int = 20) -> str:
    """知乎热榜。"""
    limit = max(1, min(30, int(limit)))
    payload = _run(["hot", "--limit", str(limit)])
    items = _items_of(payload)
    if not items:
        return "热榜暂时没有数据。"
    return (
        "知乎热榜（只是「现在大家在关注什么」，不是事实核查）：\n\n"
        + _lines(items)
    )


def answer(query: str, model: str = DEFAULT_ANSWER_MODEL, timeout: float = 200.0) -> str:
    """知乎直答。会消耗开放平台额度，只在用户显式要求时调用。"""
    query = (query or "").strip()
    if not query:
        return "请输入问题，例如：知乎直答：如何理解 Agent Memory"
    payload = _run(["answer", "--query", query, "--model", model], timeout=timeout)
    text = ""
    for key in ("answer", "content", "text", "result"):
        value = payload.get(key)
        if isinstance(value, str) and value.strip():
            text = value.strip()
            break
        if isinstance(value, dict):
            inner = value.get("content") or value.get("text")
            if isinstance(inner, str) and inner.strip():
                text = inner.strip()
                break
    if not text:
        items = _items_of(payload)
        if items:
            text = _lines(items)
    if not text:
        return "知乎直答没有返回内容。"
    return f"知乎直答（模型 {model}，会消耗开放平台额度）：\n\n{text}"
