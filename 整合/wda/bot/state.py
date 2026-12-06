"""把内核状态收成 DS-Bot 名册。缺的字段给空，避免界面读到 undefined。"""

from __future__ import annotations

import json
import time
from threading import RLock
from typing import Any

from ..config import get_config
from ..device_skills import employee_snapshot
from ..groups import list_rooms
from ..overseas.defaults import ROOM_SESSION_KEY, ensure_default_team
from ..session import get_sessions
from ..workflows import list_workflows
from . import presets
from .store import read_json


_REVISION_LOCK = RLock()
_STATE_SIGNATURE = ""
_STATE_REVISION = 0


def _revision(view: dict[str, Any]) -> int:
    global _STATE_SIGNATURE, _STATE_REVISION
    signature = json.dumps(view, sort_keys=True, ensure_ascii=False)
    with _REVISION_LOCK:
        if signature != _STATE_SIGNATURE:
            _STATE_SIGNATURE = signature
            _STATE_REVISION = max(_STATE_REVISION + 1, time.time_ns() // 1_000_000)
        return _STATE_REVISION


def _blank() -> dict[str, Any]:
    return {
        "exchangeTurns": {},
        "questions": {},
        "views": {},
        "btwCards": {},
        "sideChats": {},
        "learning": {},
        "learningSettled": {},
        "secrets": [],
        "capabilities": [],
        "capabilityStatuses": {},
        "phone": None,
        "secretRequests": {},
        "connectorRequests": {},
        "mailRequests": {},
        "botTails": {},
        "imStatus": {},
        "imVia": {},
        "apiVia": {},
        "memoryReviews": {},
        "closedCards": {},
        "work": {
            "bots": {}, "agents": {}, "rooms": {}, "delegations": {},
            "approvals": [], "waiting": {}, "paused": [], "turns": {},
        },
    }


def _default_ref(cfg) -> str:
    from ..ai.providers import PRESETS, normalize_provider_id

    provider = normalize_provider_id(cfg.ai.provider)
    model = cfg.ai.model
    if not model:
        preset = PRESETS.get(provider)
        model = preset.default_model() if preset is not None else ""
    return f"{provider}/{model}" if model else ""


def _bot_models() -> dict[str, str]:
    saved = read_json("bot-models.json", {})
    if not isinstance(saved, dict):
        return {}
    return {str(key): str(value) for key, value in saved.items() if isinstance(value, str) and value}


def build_state() -> dict[str, Any]:
    ensure_default_team()
    cfg = get_config()
    employees = employee_snapshot()
    sessions = get_sessions().list_for("me", include_archived=True)
    picked = _bot_models()
    chosen_presets = presets.bot_presets()
    default_ref = _default_ref(cfg)
    bots = [_chief(sessions, cfg, default_ref, picked)]
    for item in employees.get("items") or []:
        if item.get("enabled") is False:
            continue
        bots.append(_employee_bot(item, sessions, default_ref, picked, chosen_presets))
    rooms = []
    for room in list_rooms():
        rooms.append({
            "id": room.get("id"),
            "name": room.get("name") or "群聊",
            "members": room.get("members") or [],
            "sessionId": room.get("session_key") or room.get("id"),
            "preview": ((room.get("messages") or [None])[-1] or {}).get("text") or "",
            "ownParts": [],
        })
    flags = read_json("flags.json", {})
    for entry in [*bots, *rooms]:
        saved_flags = flags.get(entry["id"], {}) if isinstance(flags, dict) else {}
        if isinstance(saved_flags, dict):
            entry.update({key: value for key, value in saved_flags.items()
                          if key in {"pinned", "hidden", "sectionId"}})
    prefs = read_json("prefs.json", {})
    view = {
        "mainBotId": "chief",
        "mainBotIds": ["chief"],
        "bots": bots,
        "rooms": rooms,
        "agents": [],
        "sections": read_json("sections.json", []),
        "prefs": prefs if isinstance(prefs, dict) else {},
        "models": _models(cfg),
        "modelsKey": "agentteam",
        "defaultModel": default_ref or None,
        "memory": False,
        "browser": False,
        "im": {"connections": [], "platforms": []},
        "computer": {"enabled": False},
        "usage": {"total": sum(int(item.tokens_used or 0) for item in sessions)},
        "workflows": list_workflows(),
        "liveKey": "agentteam",
        "readOnly": False,
        "secretStore": {"locked": False, "items": []},
        "connectors": [],
        "plugins": None,
        "inbox": None,
        "speech": False,
        "telemetryPrompt": False,
        "releaseNotes": None,
        "api": {"enabled": False, "tokens": []},
    }
    view.update(_blank())
    view["secrets"] = [item.get("name") for item in read_json("secrets.json", []) if item.get("name")]
    view["revision"] = _revision(view)
    return view


def _chief(sessions, cfg, default_ref: str, picked: dict[str, str]) -> dict[str, Any]:
    active = next((item for item in sessions if not item.employee_id and item.key != ROOM_SESSION_KEY), None)
    if active is None:
        active = get_sessions().create("me", title="Chief")
        sessions.append(active)
    return {
        "id": "chief",
        "name": "Chief",
        "main": True,
        "role": "主管",
        "sessionId": active.key,
        "parts": [],
        "model": picked.get("chief") or default_ref,
        "tasks": [],
    }


def _employee_bot(item: dict, sessions, default_ref: str, picked: dict[str, str],
                  chosen_presets: dict[str, str] | None = None) -> dict[str, Any]:
    bound = next((row for row in sessions if row.employee_id == item.get("id")), None)
    if bound is None:
        manager = get_sessions()
        bound = manager.create("me", title=str(item.get("name") or item["id"]))
        bound.employee_id = item["id"]
        manager.save(bound.key)
        sessions.append(bound)
    preset_id = (chosen_presets or {}).get(str(item.get("id") or ""), "")
    return {
        "id": item.get("id"),
        "name": item.get("name") or item.get("id"),
        "role": item.get("role") or "",
        "duty": item.get("duty") or "",
        "enabled": item.get("enabled") is not False,
        "sessionId": bound.key,
        "parts": [],
        "model": picked.get(str(item.get("id"))) or default_ref,
        "agentPreset": preset_id or None,
        "tasks": [],
    }


def _models(cfg) -> list[dict[str, Any]]:
    from ..ai.providers import PRESETS, normalize_provider_id

    active = normalize_provider_id(cfg.ai.provider)
    rows = []
    for preset in PRESETS.values():
        if preset.id == "custom":
            continue
        needs_key = preset.id == active and not cfg.ai.api_key
        for model in preset.models:
            if not model.id:
                continue
            rows.append({
                "id": model.id,
                "name": model.label or model.id,
                "ref": f"{preset.id}/{model.id}",
                "provider": preset.id,
                "providerName": preset.label,
                **({"needsKey": True} if needs_key else {}),
            })
    custom_name = ""
    for item in read_json("providers.json", []) or []:
        if isinstance(item, dict) and item.get("models"):
            custom_name = str(item.get("name") or item.get("id") or "自定义")
            for model in item.get("models") or []:
                if not isinstance(model, dict) or not model.get("id"):
                    continue
                rows.append({
                    "id": str(model["id"]),
                    "name": str(model.get("name") or model["id"]),
                    "ref": f"custom/{model['id']}",
                    "provider": "custom",
                    "providerName": custom_name,
                    **({"needsKey": True} if active == "custom" and not cfg.ai.api_key else {}),
                })
    if cfg.ai.model and not any(row["id"] == cfg.ai.model for row in rows):
        rows.insert(0, {
            "id": cfg.ai.model,
            "name": cfg.ai.model,
            "ref": f"{active}/{cfg.ai.model}",
            "provider": active,
            "providerName": custom_name or active,
            **({"needsKey": True} if not cfg.ai.api_key else {}),
        })
    return rows
