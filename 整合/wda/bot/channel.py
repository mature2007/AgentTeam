"""POST /api/bot：按 endpoint 名字分发。"""

from __future__ import annotations

import inspect
from typing import Any

from ..webapp import Response
from .errors import BotError, refused
from .handlers import HANDLERS  # noqa: F401  登记副作用
from . import workflow_api
from .runtime import runtime

# 这次不开放的功能。界面上的入口也会藏起来。
_HIDDEN_EXACT = {
    "schedules", "schedule-enable", "schedule-create", "schedule-delete", "schedule-pause",
    "chatgpt", "chatgpt-models", "chatgpt-sign-in", "chatgpt-cancel", "chatgpt-sign-out",
    "repo-stars", "release-notes-claim", "notices", "hello", "secret-store",
    "diagnostics", "diagnostics-log", "diagnostics-clear",
    "update-check", "update-install", "dsh-update-install",
}
# engine- 前缀整体关掉，但 Agent 预设那三个是这一版真实现的，单独放行。
_HIDDEN_PREFIXES = (
    "memory-", "computer-", "browser-", "im-", "phone-", "engine-",
    "local-agent", "telemetry-", "speech-", "deepseek-",
    "add-agent", "remove-agent", "agent-",
)
_OPEN_NAMES = frozenset({
    "engine-presets-list", "engine-presets-read", "engine-presets-default",
    "preset-mine-save", "preset-mine-remove", "preset-builtin-toggle",
})


def hidden(name: str) -> bool:
    if name in _OPEN_NAMES:
        return False
    if name in _HIDDEN_EXACT:
        return True
    return any(name.startswith(prefix) for prefix in _HIDDEN_PREFIXES)


async def dispatch(name: str, payload: Any) -> Any:
    if hidden(name) or name not in HANDLERS:
        raise refused()
    fn = HANDLERS[name]
    result = fn(payload if isinstance(payload, dict) else {})
    if inspect.isawaitable(result):
        result = await result
    return result


def install(app, adapter, bus) -> None:
    runtime.adapter = adapter
    runtime.bus = bus

    @app.post("/api/bot")
    async def post_bot(query: dict, body: dict) -> Response:
        name = str((body or {}).get("endpoint") or "").strip()
        payload = (body or {}).get("payload")
        if not name:
            return Response.json({"ok": False, "error": {"code": "bot/invalid", "message": "缺少 endpoint"}})
        try:
            value = await dispatch(name, payload)
        except BotError as exc:
            return Response.json({"ok": False, "error": {"code": exc.code, "message": exc.message}})
        return Response.json({"ok": True, "value": value})

    from .stream import install_streams
    install_streams(app)
