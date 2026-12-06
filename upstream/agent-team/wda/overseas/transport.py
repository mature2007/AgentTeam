"""四个平台共用的凭证检查和真实请求。缺凭证时不编造成功。"""

from __future__ import annotations

import os
import time


def credential(platform: str) -> str:
    try:
        from ..config import get_config

        block = getattr(get_config().platforms, platform)
        names = (block.client_id_env, block.client_secret_env, block.token_env)
    except Exception:  # noqa: BLE001
        return ""
    if not all(names):
        return ""
    values = [os.environ.get(name, "").strip() for name in names]
    if not all(values):
        return ""
    return values[2]


def publish_json(platform: str, url: str, payload: dict) -> dict:
    token = credential(platform)
    if not token:
        return {"status": "失败", "error": "凭证不可用", "external_id": ""}
    import httpx

    try:
        response = httpx.post(
            url,
            headers={"Authorization": f"Bearer {token}"},
            json=payload,
            timeout=45,
        )
    except Exception as exc:  # noqa: BLE001
        return {"status": "失败", "error": type(exc).__name__, "external_id": ""}
    if response.status_code >= 400:
        return {"status": "失败", "error": f"HTTP {response.status_code}", "external_id": ""}
    try:
        body = response.json()
    except Exception:  # noqa: BLE001
        return {"status": "失败", "error": "返回无法解析", "external_id": ""}
    external = ""
    if isinstance(body, dict):
        external = str(body.get("id") or "")
        data = body.get("data")
        if not external and isinstance(data, dict):
            external = str(data.get("id") or data.get("publish_id") or "")
    if not external:
        return {"status": "失败", "error": "发布响应没有编号", "external_id": ""}
    return {
        "status": "已发出",
        "error": "",
        "external_id": external,
        "published_at": time.time(),
    }


def pull_json(platform: str, url: str, external_id: str) -> dict:
    token = credential(platform)
    if not token or not external_id:
        return {"ok": False, "error": "凭证不可用"}
    import httpx

    try:
        response = httpx.get(
            url,
            headers={"Authorization": f"Bearer {token}"},
            params={"id": external_id},
            timeout=30,
        )
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": type(exc).__name__}
    if response.status_code >= 400:
        return {"ok": False, "error": f"HTTP {response.status_code}"}
    try:
        body = response.json()
    except Exception:  # noqa: BLE001
        return {"ok": False, "error": "返回无法解析"}
    if not isinstance(body, dict):
        return {"ok": False, "error": "返回无法解析"}
    return {"ok": True, "raw": body}
