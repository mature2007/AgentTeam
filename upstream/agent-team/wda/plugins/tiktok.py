"""TikTok 发布和拉数。"""

from __future__ import annotations

from ..overseas.transport import publish_json, pull_json

_PUBLISH = "https://open.tiktokapis.com/v2/post/publish/video/init/"
_METRICS = "https://open.tiktokapis.com/v2/video/query/"


class TikTokPlugin:
    name = "tiktok"

    def publish(self, pack: dict) -> dict:
        payload = {
            "caption": pack.get("caption") or "",
            "hashtags": pack.get("hashtags") or [],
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
            "views": raw.get("views"),
            "completion_rate": raw.get("completion_rate") or raw.get("average_watch"),
            "engagements": raw.get("engagements"),
            "engagement_parts": raw.get("engagement_parts") or {},
            "follower_delta": raw.get("follower_delta"),
        }
