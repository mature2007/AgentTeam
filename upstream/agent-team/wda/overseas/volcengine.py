"""火山方舟图片生成与视频任务。计费请求只提交一次，查询与下载可单独执行。"""

from __future__ import annotations

import base64
import binascii
import os
import re
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path

import httpx

_ARK = "https://ark.cn-beijing.volces.com/api/v3"
_TASKS = "/contents/generations/tasks"
_DEFAULT_KEY_ENV = "VOLCENGINE_ARK_API_KEY"
_TASK_ID = re.compile(r"[a-zA-Z0-9_-]{1,256}")
_VIDEO_ERRORS = {"failed": "视频任务失败", "cancelled": "视频任务已取消", "expired": "视频任务已过期"}


@dataclass
class RenderResult:
    ok: bool
    paths: list[str] = field(default_factory=list)
    error: str = ""
    task_id: str = ""
    status: str = ""
    url: str = field(default="", repr=False)
    submission_unknown: bool = False


class _ArkError(Exception):
    def __init__(self, message: str, *, unknown: bool = False) -> None:
        super().__init__(message)
        self.unknown = unknown


def _https_url(value: object) -> str:
    if not isinstance(value, str) or not value or any(c.isspace() for c in value):
        return ""
    try:
        url = httpx.URL(value)
        if url.scheme == "https" and url.host and not url.userinfo:
            return value
    except (ValueError, httpx.InvalidURL):
        pass
    return ""


class VolcengineRenderer:
    def __init__(
        self,
        *,
        image_endpoint: str = "",
        video_endpoint: str = "",
        api_key_env: str = _DEFAULT_KEY_ENV,
        video_timeout_sec: int = 900,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.image_endpoint = image_endpoint.strip()
        self.video_endpoint = video_endpoint.strip()
        self.api_key_env = api_key_env.strip()
        self.video_timeout_sec = video_timeout_sec
        self._transport = transport

    @classmethod
    def from_config(cls, config, *, transport: httpx.BaseTransport | None = None) -> VolcengineRenderer:
        return cls(image_endpoint=config.image_endpoint, video_endpoint=config.video_endpoint,
                   api_key_env=config.api_key_env, video_timeout_sec=config.video_timeout_sec,
                   transport=transport)

    def _key(self) -> str:
        key = os.environ.get(self.api_key_env, "").strip()
        if not key and self.api_key_env == _DEFAULT_KEY_ENV:
            key = os.environ.get("ARK_API_KEY", "").strip()
        return key if key.isascii() and key.isprintable() and " " not in key else ""

    def _reject(self, kind: str) -> str:
        if kind not in {"image", "video"}:
            return "未知的生成类型"
        endpoint = self.image_endpoint if kind == "image" else self.video_endpoint
        if not self._key() or not endpoint:
            return "凭证或接入点不可用"
        if self.image_endpoint == self.video_endpoint or endpoint.startswith(
            "video:" if kind == "image" else "image:"
        ):
            return "模态不匹配"
        if endpoint.startswith("fail"):
            return "接入点不可用"
        return ""

    def ready(self, kind: str) -> bool:
        return not self._reject(kind)

    def _request(self, method: str, path: str, *, payload: dict | None = None,
                 timeout: float) -> dict:
        key = self._key()
        if not key:
            raise _ArkError("火山方舟 API Key 未配置")
        submitting = method == "POST"
        try:
            with httpx.Client(transport=self._transport, follow_redirects=False) as client:
                response = client.request(method, _ARK + path, headers={"Authorization": f"Bearer {key}"},
                                          json=payload, timeout=timeout)
        except (httpx.RequestError, httpx.InvalidURL, OSError):
            raise _ArkError("未收到火山方舟的完整响应", unknown=submitting) from None
        code = response.status_code
        if not response.is_success:
            detail = {400: "生成参数或模型不适用", 401: "API Key 无效", 403: "账号或接入点未授权",
                      404: "模型或任务不存在", 429: "服务限流或额度不足"}.get(code, "请求未成功")
            uncertain = code < 400 or code == 408 or code >= 500
            raise _ArkError(f"火山方舟 HTTP {code}：{detail}", unknown=submitting and uncertain)
        try:
            body = response.json()
        except (ValueError, UnicodeError):
            raise _ArkError("火山方舟响应无法解析", unknown=submitting) from None
        if not isinstance(body, dict):
            raise _ArkError("火山方舟响应格式异常", unknown=submitting)
        return body

    def _image_item(self, prompt: str) -> dict:
        reason = self._reject("image")
        if reason or not isinstance(prompt, str) or not prompt.strip():
            raise _ArkError(reason or "图片提示词为空")
        # 组图模式默认关闭。只传各图片模型都接受的参数。
        body = self._request("POST", "/images/generations", timeout=180, payload={
            "model": self.image_endpoint, "prompt": prompt.strip(), "response_format": "url",
        })
        data = body.get("data")
        if body.get("error"):
            raise _ArkError("火山方舟未生成图片")
        item = data[0] if isinstance(data, list) and data else body
        if not isinstance(item, dict) or not any(k in item for k in ("url", "b64_json", "b64", "error")):
            raise _ArkError("图片响应缺少生成结果", unknown=True)
        if item.get("error"):
            raise _ArkError("火山方舟未生成图片")
        return item

    def generate_image(self, prompt: str) -> RenderResult:
        """生成单张图片，返回平台的临时 HTTPS 地址。"""
        try:
            item = self._image_item(prompt)
        except _ArkError as exc:
            return RenderResult(False, error=str(exc), submission_unknown=exc.unknown)
        url = _https_url(item.get("url"))
        if not url:
            return RenderResult(False, error="图片响应缺少 HTTPS 地址", submission_unknown=True)
        return RenderResult(True, status="succeeded", url=url)

    def create_video(self, prompt: str) -> RenderResult:
        reason = self._reject("video")
        if reason or not isinstance(prompt, str) or not prompt.strip():
            return RenderResult(False, error=reason or "视频提示词为空")
        try:
            body = self._request("POST", _TASKS, timeout=60, payload={
                "model": self.video_endpoint, "content": [{"type": "text", "text": prompt.strip()}],
            })
        except _ArkError as exc:
            return RenderResult(False, error=str(exc), submission_unknown=exc.unknown)
        if body.get("error"):
            return RenderResult(False, error="火山方舟未创建视频任务")
        task_id = body.get("id") or body.get("task_id")
        if not isinstance(task_id, str) or not _TASK_ID.fullmatch(task_id):
            return RenderResult(False, error="视频响应没有有效任务号", submission_unknown=True)
        return RenderResult(True, task_id=task_id, status="queued")

    def get_video(self, task_id: str, *, timeout: float = 30) -> RenderResult:
        if not isinstance(task_id, str) or not _TASK_ID.fullmatch(task_id):
            return RenderResult(False, error="视频任务号无效")
        try:
            body = self._request("GET", f"{_TASKS}/{task_id}", timeout=timeout)
        except _ArkError as exc:
            return RenderResult(False, error=str(exc), task_id=task_id)
        if "id" in body and body["id"] != task_id:
            return RenderResult(False, error="方舟返回了不同的任务号", task_id=task_id)
        status = body.get("status")
        if not isinstance(status, str):
            return RenderResult(False, error="视频响应没有任务状态", task_id=task_id)
        status = status.lower()
        status = {"success": "succeeded", "completed": "succeeded", "canceled": "cancelled"}.get(status, status)
        if status in _VIDEO_ERRORS:
            return RenderResult(False, error=_VIDEO_ERRORS[status], task_id=task_id, status=status)
        if status in {"queued", "running"}:
            return RenderResult(True, task_id=task_id, status=status)
        if status != "succeeded":
            return RenderResult(False, error="无法识别视频任务状态", task_id=task_id)
        content = body.get("content") or body.get("output") or body
        if isinstance(content, list) and content:
            content = content[0]
        url = _https_url(content.get("video_url") or content.get("url")) if isinstance(content, dict) else ""
        if not url:
            return RenderResult(False, error="视频响应缺少 HTTPS 地址", task_id=task_id)
        return RenderResult(True, task_id=task_id, status=status, url=url)

    def render_image(self, cards: list[dict], dest: Path) -> RenderResult:
        """保存出海流水线的一组图片，每张使用自己的提示词。"""
        reason = self._reject("image")
        if reason:
            return RenderResult(False, error=reason)
        dest.mkdir(parents=True, exist_ok=True)
        paths: list[str] = []
        for index, card in enumerate(cards, start=1):
            prompt = card.get("prompt") or ""
            if card.get("on_image"):
                prompt += f"\n画面文字：{card['on_image']}"
            try:
                item = self._image_item(prompt)
            except _ArkError as exc:
                return RenderResult(False, paths=paths, error=str(exc), submission_unknown=exc.unknown)
            target = dest / str(index)
            encoded = item.get("b64_json") or item.get("b64")
            if isinstance(encoded, str) and encoded:
                try:
                    target.write_bytes(base64.b64decode(encoded, validate=True))
                except (ValueError, binascii.Error, OSError):
                    return RenderResult(False, paths=paths, error="图片数据无法保存")
            elif not self._download(item.get("url"), target):
                return RenderResult(False, paths=paths, error="图片下载失败")
            paths.append(str(target))
        return RenderResult(True, paths=paths)

    def render_video(self, story: dict, dest: Path) -> RenderResult:
        """兼容同步出海流水线，超时或下载失败后仍返回任务号供查询。"""
        reason = self._reject("video")
        if reason:
            return RenderResult(False, error=reason)
        dest.mkdir(parents=True, exist_ok=True)
        created = self.create_video(story.get("script") or "")
        if not created.ok:
            return created
        deadline = time.monotonic() + max(1, self.video_timeout_sec)
        while (remaining := deadline - time.monotonic()) > 0:
            polled = self.get_video(created.task_id, timeout=min(30, remaining))
            if not polled.ok:
                return polled
            if polled.status == "succeeded":
                target = dest / "final"
                if not self._download(polled.url, target):
                    return RenderResult(False, error="成片下载失败", task_id=created.task_id)
                polled.paths = [str(target)]
                return polled
            time.sleep(max(0, min(2, deadline - time.monotonic())))
        return RenderResult(False, error="视频任务超时", task_id=created.task_id)

    def _download(self, url: object, target: Path) -> bool:
        url = _https_url(url)
        if not url:
            return False
        temporary = None
        try:
            # 下载临时地址使用无鉴权客户端，媒体内容不经过 API Key 所在的请求。
            with httpx.Client(transport=self._transport, follow_redirects=False) as client:
                for _ in range(6):
                    with client.stream("GET", url, timeout=60) as response:
                        if response.is_redirect and response.next_request is not None:
                            url = _https_url(str(response.next_request.url))
                            if not url:
                                return False
                            continue
                        if not response.is_success:
                            return False
                        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as f:
                            temporary = Path(f.name)
                            for block in response.iter_bytes():
                                f.write(block)
                            if not f.tell():
                                return False
                        break
                else:
                    return False
            os.replace(temporary, target)
            return True
        except (httpx.RequestError, httpx.InvalidURL, OSError):
            return False
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
