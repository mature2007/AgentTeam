"""X 发布和拉数。"""

from __future__ import annotations

from ..overseas.transport import publish_json, pull_json

_PUBLISH = "https://api.x.com/2/tweets"
_METRICS = "https://api.x.com/2/tweets"


class XPlugin:
    name = "x"

    def publish(self, pack: dict) -> dict:
        payload = {
            "text": pack.get("text") or "",
            "image_paths": pack.get("image_paths") or [],
            "video_path": pack.get("video_path") or "",
        }
        return publish_json(self.name, _PUBLISH, payload)

    def pull_metrics(self, external_id: str) -> dict:
        pulled = pull_json(self.name, f"{_METRICS}/{external_id}", external_id)
        if not pulled.get("ok"):
            return pulled
        raw = pulled["raw"]
        metrics = raw.get("public_metrics") if isinstance(raw.get("public_metrics"), dict) else raw
        likes = metrics.get("like_count")
        replies = metrics.get("reply_count")
        reposts = metrics.get("retweet_count")
        parts = {}
        if likes is not None:
            parts["like"] = likes
        if replies is not None:
            parts["reply"] = replies
        if reposts is not None:
            parts["repost"] = reposts
        engagements = sum(parts.values()) if parts else metrics.get("engagements")
        return {
            "ok": True,
            "views": metrics.get("impression_count") if metrics.get("impression_count") is not None else metrics.get("views"),
            "completion_rate": None,
            "engagements": engagements,
            "engagement_parts": parts,
            "follower_delta": metrics.get("follower_delta"),
        }
