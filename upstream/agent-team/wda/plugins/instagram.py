"""Instagram 图文轮播、Reels 的发布和拉数。"""

from __future__ import annotations

from ..overseas.transport import publish_json, pull_json

_PUBLISH = "https://graph.facebook.com/v21.0/me/media"
_METRICS = "https://graph.facebook.com/v21.0/insights"


class InstagramPlugin:
    name = "instagram"

    def publish(self, pack: dict) -> dict:
        payload = {
            "caption": pack.get("caption") or "",
            "image_paths": pack.get("image_paths") or [],
            "alt_texts": pack.get("alt_texts") or [],
            "video_path": pack.get("video_path") or "",
        }
        return publish_json(self.name, _PUBLISH, payload)

    def pull_metrics(self, external_id: str) -> dict:
        pulled = pull_json(self.name, _METRICS, external_id)
        if not pulled.get("ok"):
            return pulled
        raw = pulled["raw"]
        return {
            "ok": True,
            "views": raw.get("views") if raw.get("views") is not None else raw.get("impressions"),
            "completion_rate": raw.get("completion_rate"),
            "engagements": raw.get("engagements"),
            "engagement_parts": raw.get("engagement_parts") or {},
            "follower_delta": raw.get("follower_delta"),
        }
