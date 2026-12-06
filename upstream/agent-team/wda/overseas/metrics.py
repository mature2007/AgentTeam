"""发布后的快照和下一篇草稿。草稿不触发发布。"""

from __future__ import annotations


def due_slots(published_at: float, now: float) -> list[int]:
    elapsed = now - published_at
    return [hours for hours in (24, 72) if elapsed >= hours * 3600]


def snapshot_from_pull(delivery: dict, pulled: dict, now: float) -> dict | None:
    if not pulled.get("ok"):
        return None
    completion = pulled.get("completion_rate")
    return {
        "market": delivery["market"],
        "container": delivery["container"],
        "platform": delivery["platform"],
        "delivery_id": delivery.get("external_id") or "",
        "published_at": delivery.get("published_at") or 0,
        "views": pulled.get("views"),
        "completion_rate": completion if completion not in ("", None) else None,
        "engagements": pulled.get("engagements"),
        "engagement_parts": pulled.get("engagement_parts") or {},
        "follower_delta": pulled.get("follower_delta"),
        "pulled_at": now,
        "slot": pulled.get("slot"),
    }


def next_brief(snapshots: list[dict], hooks: dict[tuple[str, str], str]) -> str:
    usable = [item for item in snapshots if item.get("views") is not None]
    if not usable:
        return ""
    best = max(usable, key=lambda item: (item.get("views") or 0) + (item.get("engagements") or 0))
    videos = [item for item in usable if item.get("container") == "video" and item.get("completion_rate") is not None]
    weak = min(videos, key=lambda item: item["completion_rate"]) if videos else None
    lines = [
        "下一篇草稿",
        f"沿用 {best['market']} 的{ '短视频' if best['container'] == 'video' else '图文' }，平台 {best['platform']}。",
    ]
    if weak is not None:
        hook = hooks.get((weak["market"], weak["container"]), "")
        lines.append(f"改这一句：{hook or '开头'}。它在 {weak['platform']} 的完播更弱。")
    lines.append("这是草稿，不会发布。")
    return "\n".join(lines)
