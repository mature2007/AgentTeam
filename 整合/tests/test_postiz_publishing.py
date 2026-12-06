from __future__ import annotations

import json

import httpx

from wda.overseas.postiz import PostizClient
from wda.plugins.instagram import InstagramPlugin
from wda.plugins.tiktok import TikTokPlugin
from wda.plugins.x import XPlugin
from wda.plugins.youtube import YouTubePlugin


def _client(handler, **kwargs) -> PostizClient:
    http = httpx.Client(transport=httpx.MockTransport(handler))
    return PostizClient(
        api_key=kwargs.pop("api_key", "postiz-test-key"),
        base_url="https://postiz.test",
        http_client=http,
        **kwargs,
    )


def test_missing_key_fails_without_network(tmp_path):
    video = tmp_path / "video.mp4"
    video.write_bytes(b"video")
    called = False

    def handler(request):
        nonlocal called
        called = True
        return httpx.Response(500, request=request)

    client = _client(handler, api_key="")
    result = YouTubePlugin(client).publish(
        {"title": "Demo", "description": "Body", "video_path": str(video)}
    )

    assert result["status"] == "失败"
    assert "POSTIZ_API_KEY" in result["error"]
    assert called is False


def test_shared_video_upload_and_platform_settings(tmp_path):
    # 方舟渲染器把成片保存为无扩展名的 final；客户端应按 MP4 魔数识别。
    video = tmp_path / "final"
    video.write_bytes(b"\x00\x00\x00\x18ftypmp42fake-mp4-content")
    uploads = 0
    posts = []
    integration_reads = 0

    def handler(request):
        nonlocal uploads, integration_reads
        assert request.headers["authorization"] == "postiz-test-key"
        if request.method == "GET" and request.url.path.endswith("/integrations"):
            integration_reads += 1
            return httpx.Response(
                200,
                request=request,
                json=[
                    {"id": "yt-1", "identifier": "youtube", "disabled": False},
                    {"id": "tt-1", "identifier": "tiktok", "disabled": False},
                ],
            )
        if request.method == "POST" and request.url.path.endswith("/upload"):
            uploads += 1
            assert b"final.mp4" in request.content
            return httpx.Response(
                200,
                request=request,
                json={"id": "media-1", "path": "https://uploads.test/campaign.mp4"},
            )
        if request.method == "POST" and request.url.path.endswith("/posts"):
            payload = json.loads(request.content)
            posts.append(payload)
            integration_id = payload["posts"][0]["integration"]["id"]
            return httpx.Response(
                200,
                request=request,
                json=[
                    {"postId": f"post-{integration_id}", "integration": integration_id}
                ],
            )
        raise AssertionError(f"unexpected request: {request.method} {request.url}")

    client = _client(handler)
    youtube = YouTubePlugin(client).publish(
        {
            "title": "One video, two platforms",
            "description": "Long description",
            "tags": ["launch"],
            "video_path": str(video),
            "made_with_ai": True,
        }
    )
    tiktok = TikTokPlugin(client).publish(
        {
            "caption": "Short caption",
            "hashtags": ["launch", "demo"],
            "video_path": str(video),
            "made_with_ai": True,
        }
    )

    assert youtube["external_id"] == "post-yt-1"
    assert tiktok["external_id"] == "post-tt-1"
    assert uploads == 1
    assert integration_reads == 1
    assert len(posts) == 2
    by_type = {item["posts"][0]["settings"]["__type"]: item for item in posts}
    yt = by_type["youtube"]["posts"][0]
    assert yt["settings"]["title"] == "One video, two platforms"
    assert yt["settings"]["made_with_ai"] is True
    assert yt["value"][0]["image"] == [
        {"id": "media-1", "path": "https://uploads.test/campaign.mp4"}
    ]
    tt = by_type["tiktok"]["posts"][0]
    assert tt["settings"]["content_posting_method"] == "DIRECT_POST"
    assert tt["settings"]["video_made_with_ai"] is True
    assert tt["value"][0]["content"] == "Short caption #launch #demo"


def test_instagram_standalone_keeps_image_alt_text(tmp_path):
    image = tmp_path / "1"
    image.write_bytes(b"\x89PNG\r\n\x1a\nfake-png-content")
    created = {}

    def handler(request):
        if request.method == "GET":
            return httpx.Response(
                200,
                request=request,
                json=[
                    {
                        "id": "ig-1",
                        "identifier": "instagram-standalone",
                        "disabled": False,
                    }
                ],
            )
        if request.url.path.endswith("/upload"):
            assert b"1.png" in request.content
            return httpx.Response(
                200,
                request=request,
                json={"id": "image-1", "path": "https://uploads.test/card.png"},
            )
        payload = json.loads(request.content)
        created.update(payload)
        return httpx.Response(
            200,
            request=request,
            json=[{"postId": "ig-post", "integration": "ig-1"}],
        )

    result = InstagramPlugin(_client(handler)).publish(
        {
            "caption": "Accessible carousel",
            "image_paths": [str(image)],
            "alt_texts": ["Blue title card"],
        }
    )

    assert result["status"] == "已发出"
    post = created["posts"][0]
    assert post["settings"]["__type"] == "instagram-standalone"
    assert post["value"][0]["image"][0]["alt"] == "Blue title card"


def test_multiple_accounts_require_explicit_integration_id(tmp_path):
    video = tmp_path / "video.mp4"
    video.write_bytes(b"video")
    methods = []

    def handler(request):
        methods.append(request.method)
        return httpx.Response(
            200,
            request=request,
            json=[
                {"id": "x-1", "identifier": "x", "profile": "first"},
                {"id": "x-2", "identifier": "x", "profile": "second"},
            ],
        )

    result = XPlugin(_client(handler)).publish(
        {"text": "Do not guess the account", "video_path": str(video)}
    )

    assert result["status"] == "失败"
    assert "POSTIZ_X_INTEGRATION_ID" in result["error"]
    assert methods == ["GET"]


def test_http_errors_never_echo_api_key(tmp_path):
    video = tmp_path / "video.mp4"
    video.write_bytes(b"video")

    def handler(request):
        if request.method == "GET":
            return httpx.Response(
                200,
                request=request,
                json=[{"id": "yt-1", "identifier": "youtube"}],
            )
        return httpx.Response(
            401,
            request=request,
            json={"message": "invalid postiz-test-key"},
        )

    result = YouTubePlugin(_client(handler)).publish(
        {"title": "Demo", "description": "Body", "video_path": str(video)}
    )

    assert result["status"] == "失败"
    assert "postiz-test-key" not in result["error"]
    assert "***" in result["error"]


def test_post_analytics_are_normalized():
    def handler(request):
        assert request.url.params["date"] == "7"
        return httpx.Response(
            200,
            request=request,
            json=[
                {"label": "Impressions", "data": [{"total": "100"}, {"total": "150"}]},
                {"label": "Likes", "total": "4"},
                {"label": "Comments", "total": "2"},
                {
                    "label": "Video Completion Rate",
                    "average": True,
                    "data": [{"total": "50"}, {"total": "70"}],
                },
            ],
        )

    metrics = _client(handler).pull_metrics("post-1")

    assert metrics["ok"] is True
    assert metrics["views"] == 250
    assert metrics["completion_rate"] == 0.6
    assert metrics["engagements"] == 6
    assert metrics["engagement_parts"] == {"like": 4, "comment": 2}
