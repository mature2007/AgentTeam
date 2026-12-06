"""通过 Postiz 发布 YouTube 视频和拉数。"""

from __future__ import annotations

from ..overseas.postiz import PostizClient, publish_result


class YouTubePlugin:
    name = "youtube"

    def __init__(self, client: PostizClient | None = None) -> None:
        self.client = client or PostizClient.from_config()

    def publish(self, pack: dict) -> dict:
        payload = {
            "title": pack.get("title") or "",
            "description": pack.get("description") or "",
            "tags": pack.get("tags") or [],
            "video_path": pack.get("video_path") or "",
            "thumbnail_path": pack.get("thumbnail_path") or "",
            "made_with_ai": bool(pack.get("made_with_ai", False)),
        }
        return publish_result(self.client, self.name, payload)

    def pull_metrics(self, external_id: str) -> dict:
        return self.client.pull_metrics(external_id)
