"""YouTube 发布和拉数。"""

from __future__ import annotations

from ..overseas.transport import publish_json, pull_json

_PUBLISH = "https://www.googleapis.com/youtube/v3/videos"
_METRICS = "https://youtubeanalytics.googleapis.com/v2/reports"


class YouTubePlugin:
    name = "youtube"

    def publish(self, pack: dict) -> dict:
        payload = {
            "snippet": {
                "title": pack.get("title") or "",
                "description": pack.get("description") or "",
                "tags": pack.get("tags") or [],
            },
            "video_path": pack.get("video_path") or "",
            "thumbnail_path": pack.get("thumbnail_path") or "",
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
            "completion_rate": raw.get("averageViewPercentage"),
            "engagements": raw.get("engagements"),
            "engagement_parts": raw.get("engagement_parts") or {},
            "follower_delta": raw.get("subscribersGained"),
        }
