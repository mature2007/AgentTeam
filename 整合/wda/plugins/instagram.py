"""通过 Postiz 发布 Instagram 图文轮播、Reels 和拉数。"""

from __future__ import annotations

from ..overseas.postiz import PostizClient, publish_result


class InstagramPlugin:
    name = "instagram"

    def __init__(self, client: PostizClient | None = None) -> None:
        self.client = client or PostizClient.from_config()

    def publish(self, pack: dict) -> dict:
        payload = {
            "caption": pack.get("caption") or "",
            "image_paths": pack.get("image_paths") or [],
            "alt_texts": pack.get("alt_texts") or [],
            "video_path": pack.get("video_path") or "",
            "made_with_ai": bool(pack.get("made_with_ai", False)),
        }
        return publish_result(self.client, self.name, payload)

    def pull_metrics(self, external_id: str) -> dict:
        return self.client.pull_metrics(external_id)
