"""平台差异集中封装 —— macOS 版只在这里判断系统。

Windows 原版把「打开文件 / 打开软件 / 找浏览器 / 数据目录」
分散在好几个模块里，直接照搬会在 macOS 上出现两种问题：
  1. `os.startfile` 不存在，调用处直接抛 AttributeError；
  2. 即使不抛，Windows 的 `C:\\...`、`taskkill`、`.exe` 也不成立。

所以 Mac 版把这类差异收进一个模块，业务代码只表达意图：
「打开这个路径」「启动这个软件」「数据放哪」。
"""

from __future__ import annotations

import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path

IS_WINDOWS = os.name == "nt"
IS_MACOS = sys.platform == "darwin"
IS_LINUX = sys.platform.startswith("linux")

_OPEN = "/usr/bin/open" if IS_MACOS else ""


def _spawn(argv: list[str]) -> None:
    subprocess.Popen(  # noqa: S603 - 参数是固定系统命令，不经过 shell
        argv,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )


def open_target(target: str) -> None:
    """用系统默认方式打开路径或网址。"""
    value = str(target)
    if IS_MACOS:
        _spawn([_OPEN, value])
        return
    if IS_WINDOWS:
        os.startfile(value)  # noqa: S606
        return
    _spawn(["xdg-open", value])


def open_app(name_or_path: str, args: list[str] | None = None) -> None:
    """启动一个 macOS 应用（名称或 .app 路径）。"""
    if not IS_MACOS:
        raise RuntimeError("open_app 只用于 macOS")
    argv = [_OPEN, "-a", str(name_or_path)]
    if args:
        argv.extend(["--args", *map(str, args)])
    _spawn(argv)


def app_candidates(names: tuple[str, ...]) -> list[Path]:
    """在常见位置找 .app。返回存在的路径，按 names 顺序。"""
    roots = [
        Path("/Applications"),
        Path("/Applications/Utilities"),
        Path("/System/Applications"),
        Path("/System/Applications/Utilities"),
        Path.home() / "Applications",
    ]
    found: list[Path] = []
    for name in names:
        for root in roots:
            candidate = root / f"{name}.app"
            if candidate.is_dir() and candidate not in found:
                found.append(candidate)
    return found


def default_data_root() -> Path:
    """macOS 的用户数据目录。"""
    return Path.home() / "Library" / "Application Support" / "AgentTeam"


def macos_hardware() -> dict[str, object]:
    """读取 Apple Silicon 的芯片/核心信息，读不到就返回保守值。"""
    if not IS_MACOS:
        return {}
    machine = platform.machine()
    perf = _sysctl_int("hw.perflevel0.physicalcpu")
    eff = _sysctl_int("hw.perflevel1.physicalcpu")
    total = _sysctl_int("hw.ncpu") or (os.cpu_count() or 0)
    translated = _sysctl_int("sysctl.proc_translated")
    return {
        "machine": machine,
        "apple_silicon": machine == "arm64",
        "rosetta": bool(translated == 1),
        "performance_cores": perf or max(1, (total + 1) // 2),
        "efficiency_cores": eff,
        "logical_cores": total,
    }


def apply_macos_runtime_tuning() -> dict[str, object]:
    """在导入 NumPy/OpenBLAS/图像库之前限制线程数。

    M 系列是大小核：把 BLAS/OpenMP 线程数设成**性能核数量**，比按逻辑核
    全开更稳。全开会让任务被调度到能效核，短任务反而更慢，还会和
    WebKit/Office 抢线程。用户显式设过的环境变量不覆盖。
    """
    info = macos_hardware()
    if not info:
        return {}
    cores = int(info.get("performance_cores") or 1)
    for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS",
                "VECLIB_MAXIMUM_THREADS", "NUMEXPR_NUM_THREADS"):
        os.environ.setdefault(key, str(cores))
    os.environ.setdefault("WDA_MAC_ARM64", "1" if info.get("apple_silicon") else "0")
    return info


def _sysctl_int(name: str) -> int:
    if not IS_MACOS or not shutil.which("sysctl"):
        return 0
    try:
        result = subprocess.run(
            ["sysctl", "-in", name], capture_output=True, text=True, timeout=2, check=False,
        )
        return int((result.stdout or "").strip() or 0)
    except (OSError, ValueError, subprocess.SubprocessError):
        return 0


def pick_writable_root(preferred: Path, minimum_free: int) -> Path:
    """空间不足时退到用户目录，而不是 Windows 的 C 盘。"""
    try:
        if shutil.disk_usage(preferred.anchor or "/").free >= minimum_free:
            return preferred
    except OSError:
        pass
    fallback = default_data_root()
    fallback.mkdir(parents=True, exist_ok=True)
    return fallback
