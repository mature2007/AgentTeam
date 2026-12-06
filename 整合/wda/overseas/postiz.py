"""Postiz 统一发布后端。

Postiz 负责各平台易变的 OAuth、媒体上传和发布协议；AgentTeam 只调用它的
公开 API。这里不保存任何密钥，也不会在错误信息里回显密钥。
"""

from __future__ import annotations

import json
import mimetypes
import os
import time
from collections.abc import Mapping
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlsplit

import httpx

PLATFORMS = ("youtube", "tiktok", "instagram", "x")
INTEGRATION_ENV_DEFAULTS = {
    "youtube": "POSTIZ_YOUTUBE_INTEGRATION_ID",
    "tiktok": "POSTIZ_TIKTOK_INTEGRATION_ID",
    "instagram": "POSTIZ_INSTAGRAM_INTEGRATION_ID",
    "x": "POSTIZ_X_INTEGRATION_ID",
}
PROVIDER_IDENTIFIERS = {
    "youtube": {"youtube"},
    "tiktok": {"tiktok"},
    "instagram": {"instagram", "instagram-standalone"},
    "x": {"x"},
}
MEDIA_SUFFIXES = {
    ".jpg",
    ".jpeg",
    ".png",
    ".gif",
    ".webp",
    ".avif",
    ".bmp",
    ".tif",
    ".tiff",
    ".mp4",
}
MEDIA_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".bmp": "image/bmp",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
    ".mp4": "video/mp4",
}


class PostizError(RuntimeError):
    """可以安全展示给用户的 Postiz 错误。"""


class PostizClient:
    """Postiz Public API 的同步客户端。

    一个内容出海流水线共享一个实例，因此同一成片发往多个平台时只上传一次。
    """

    def __init__(
        self,
        *,
        api_key: str = "",
        api_key_env: str = "POSTIZ_API_KEY",
        base_url: str = "https://api.postiz.com",
        integration_ids: Mapping[str, str] | None = None,
        integration_env_names: Mapping[str, str] | None = None,
        enabled: bool = True,
        youtube_visibility: str = "public",
        tiktok_posting_method: str = "DIRECT_POST",
        tiktok_privacy_level: str = "PUBLIC_TO_EVERYONE",
        timeout_sec: int = 300,
        http_client: httpx.Client | None = None,
    ) -> None:
        self.api_key = str(api_key or "").strip()
        self.api_key_env = str(api_key_env or "POSTIZ_API_KEY").strip()
        self.base_url = _normalize_base_url(base_url)
        self.integration_ids = {
            name: str(value or "").strip()
            for name, value in (integration_ids or {}).items()
            if name in PLATFORMS and str(value or "").strip()
        }
        self.integration_env_names = {
            platform: str(
                (integration_env_names or {}).get(platform)
                or INTEGRATION_ENV_DEFAULTS[platform]
            ).strip()
            for platform in PLATFORMS
        }
        self.enabled = bool(enabled)
        self.youtube_visibility = _one_of(
            youtube_visibility, {"public", "unlisted", "private"}, "public"
        )
        self.tiktok_posting_method = _one_of(
            tiktok_posting_method, {"DIRECT_POST", "UPLOAD"}, "DIRECT_POST"
        )
        self.tiktok_privacy_level = str(
            tiktok_privacy_level or "PUBLIC_TO_EVERYONE"
        ).strip()
        self.timeout_sec = max(10, min(int(timeout_sec), 3600))
        self._owns_http = http_client is None
        self._http = http_client or httpx.Client(
            timeout=httpx.Timeout(self.timeout_sec, connect=20),
            follow_redirects=True,
        )
        self._integrations: list[dict[str, Any]] | None = None
        self._resolved: dict[str, dict[str, str]] = {}
        self._uploads: dict[tuple[str, int, int], dict[str, str]] = {}

    @classmethod
    def from_config(cls) -> PostizClient:
        """从 AgentTeam 配置读非敏感项，从环境变量读密钥和账号选择。"""

        settings: dict[str, Any] = {
            "enabled": True,
            "base_url": "https://api.postiz.com",
            "api_key_env": "POSTIZ_API_KEY",
            "integration_id_envs": INTEGRATION_ENV_DEFAULTS,
            "youtube_visibility": "public",
            "tiktok_posting_method": "DIRECT_POST",
            "tiktok_privacy_level": "PUBLIC_TO_EVERYONE",
            "timeout_sec": 300,
        }
        try:
            from ..config import get_config

            block = get_config().postiz
            settings.update(
                enabled=block.enabled,
                base_url=block.base_url,
                api_key_env=block.api_key_env,
                integration_id_envs=dict(block.integration_id_envs),
                youtube_visibility=block.youtube_visibility,
                tiktok_posting_method=block.tiktok_posting_method,
                tiktok_privacy_level=block.tiktok_privacy_level,
                timeout_sec=block.timeout_sec,
            )
        except Exception:  # noqa: BLE001,S110 - 配置不可用时仍明确报缺凭据
            pass

        base_url = os.environ.get("POSTIZ_API_URL", "").strip() or settings["base_url"]
        api_key_env = str(settings["api_key_env"] or "POSTIZ_API_KEY").strip()
        integration_envs = dict(settings["integration_id_envs"] or {})
        integration_ids = {
            platform: os.environ.get(
                str(
                    integration_envs.get(platform) or INTEGRATION_ENV_DEFAULTS[platform]
                ),
                "",
            ).strip()
            for platform in PLATFORMS
        }
        return cls(
            api_key=os.environ.get(api_key_env, ""),
            api_key_env=api_key_env,
            base_url=base_url,
            integration_ids=integration_ids,
            integration_env_names=integration_envs,
            enabled=bool(settings["enabled"]),
            youtube_visibility=str(settings["youtube_visibility"]),
            tiktok_posting_method=str(settings["tiktok_posting_method"]),
            tiktok_privacy_level=str(settings["tiktok_privacy_level"]),
            timeout_sec=int(settings["timeout_sec"]),
        )

    def close(self) -> None:
        if self._owns_http:
            self._http.close()

    def list_integrations(self, *, refresh: bool = False) -> list[dict[str, Any]]:
        """读取已连接、未停用的平台账号。"""

        self._require_ready()
        if self._integrations is not None and not refresh:
            return [dict(item) for item in self._integrations]
        body = self._request("GET", "/integrations")
        if not isinstance(body, list):
            raise PostizError("Postiz 的账号列表格式不正确")
        rows = []
        for item in body:
            if not isinstance(item, dict) or item.get("disabled") is True:
                continue
            integration_id = str(item.get("id") or "").strip()
            identifier = str(item.get("identifier") or "").strip().lower()
            if integration_id and identifier:
                rows.append(
                    {
                        "id": integration_id,
                        "identifier": identifier,
                        "name": str(item.get("name") or "").strip(),
                        "profile": str(item.get("profile") or "").strip(),
                    }
                )
        self._integrations = rows
        return [dict(item) for item in rows]

    def resolve_integration(self, platform: str) -> dict[str, str]:
        """选择某个平台账号；多个账号时要求用户显式指定，绝不猜。"""

        platform = _platform(platform)
        if platform in self._resolved:
            return dict(self._resolved[platform])
        configured = self.integration_ids.get(platform, "")
        if configured:
            selected = next(
                (item for item in self.list_integrations() if item["id"] == configured),
                None,
            )
            if selected is None:
                raise PostizError(
                    f"配置的 {self.integration_env_names[platform]} 在 Postiz 中不存在或已停用"
                )
            if selected["identifier"] not in PROVIDER_IDENTIFIERS[platform]:
                raise PostizError(
                    f"配置的 {self.integration_env_names[platform]} 不是 {platform} 账号"
                )
            row = {"id": selected["id"], "identifier": selected["identifier"]}
            self._resolved[platform] = row
            return dict(row)

        allowed = PROVIDER_IDENTIFIERS[platform]
        matches = [
            item for item in self.list_integrations() if item["identifier"] in allowed
        ]
        env_name = self.integration_env_names[platform]
        if not matches:
            raise PostizError(
                f"Postiz 没有已连接的 {platform} 账号；请先连接账号，或设置 {env_name}"
            )
        if len(matches) > 1:
            profiles = "、".join(
                item.get("profile") or item.get("name") or item["id"]
                for item in matches
            )
            raise PostizError(
                f"Postiz 有多个 {platform} 账号（{profiles}）；请用 {env_name} 指定一个"
            )
        row = {"id": matches[0]["id"], "identifier": matches[0]["identifier"]}
        self._resolved[platform] = row
        return dict(row)

    def upload(self, source: str | Path, *, alt: str = "") -> dict[str, str]:
        """上传本地图片或 MP4；同一文件在当前批次内只上传一次。"""

        self._require_ready()
        path = _media_path(source)
        stat = path.stat()
        cache_key = (str(path), stat.st_size, stat.st_mtime_ns)
        cached = self._uploads.get(cache_key)
        if cached is None:
            upload_name, mime = _media_details(path)
            try:
                with path.open("rb") as stream:
                    body = self._request(
                        "POST",
                        "/upload",
                        data={"adjust": "false"},
                        files={"file": (upload_name, stream, mime)},
                    )
            except OSError as exc:
                raise PostizError(f"读取媒体失败：{type(exc).__name__}") from None
            if not isinstance(body, dict):
                raise PostizError("Postiz 的媒体上传响应格式不正确")
            media_id = str(body.get("id") or "").strip()
            media_url = str(body.get("path") or "").strip()
            if not media_id or not media_url:
                raise PostizError("Postiz 的媒体上传响应没有 id 或 path")
            cached = {"id": media_id, "path": media_url}
            self._uploads[cache_key] = cached
        media = dict(cached)
        if alt:
            media["alt"] = str(alt)[:1000]
        return media

    def publish(self, platform: str, pack: Mapping[str, Any]) -> dict[str, Any]:
        """上传媒体并立即发布到一个 Postiz 平台账号。"""

        platform = _platform(platform)
        integration = self.resolve_integration(platform)
        media = self._upload_pack_media(pack)
        settings = self._settings(platform, pack, integration["identifier"])
        payload = {
            "type": "now",
            "date": _utc_now(),
            "shortLink": False,
            "tags": [],
            "posts": [
                {
                    "integration": {"id": integration["id"]},
                    "value": [
                        {
                            "content": _content(platform, pack),
                            "image": media,
                        }
                    ],
                    "settings": settings,
                }
            ],
        }
        body = self._request("POST", "/posts", json=payload)
        post_id = _post_id(body, integration["id"])
        if not post_id:
            raise PostizError("Postiz 的发布响应没有 postId")
        return {
            "status": "已发出",
            "error": "",
            "external_id": post_id,
            "published_at": time.time(),
            "provider": "postiz",
            "integration_id": integration["id"],
        }

    def pull_metrics(self, post_id: str, *, days: int = 7) -> dict[str, Any]:
        """读取 Postiz 的单帖指标，并归一成内容出海流水线使用的字段。"""

        try:
            self._require_ready()
            clean_id = str(post_id or "").strip()
            if not clean_id:
                return {"ok": False, "error": "发布编号为空"}
            body = self._request(
                "GET",
                f"/analytics/post/{quote(clean_id, safe='')}",
                params={"date": str(max(1, min(int(days), 365)))},
            )
        except PostizError as exc:
            return {"ok": False, "error": str(exc)}
        return _normalize_metrics(body)

    def _upload_pack_media(self, pack: Mapping[str, Any]) -> list[dict[str, str]]:
        video = str(pack.get("video_path") or "").strip()
        if video:
            return [self.upload(video)]
        paths = pack.get("image_paths") or []
        if not isinstance(paths, (list, tuple)):
            raise PostizError("image_paths 必须是文件路径列表")
        alt_texts = pack.get("alt_texts") or []
        if not isinstance(alt_texts, (list, tuple)):
            alt_texts = []
        media = [
            self.upload(
                path, alt=str(alt_texts[index]) if index < len(alt_texts) else ""
            )
            for index, path in enumerate(paths)
        ]
        if not media:
            raise PostizError("没有可上传的媒体文件")
        return media

    def _settings(
        self, platform: str, pack: Mapping[str, Any], identifier: str
    ) -> dict[str, Any]:
        made_with_ai = bool(pack.get("made_with_ai", False))
        if platform == "youtube":
            title = str(pack.get("title") or "Untitled video").strip()[:100]
            if len(title) < 2:
                title = (title + " video").strip()[:100]
            tags = [
                {"value": value, "label": value}
                for value in _text_list(pack.get("tags"))
                if value
            ]
            settings: dict[str, Any] = {
                "__type": "youtube",
                "title": title,
                "type": self.youtube_visibility,
                "selfDeclaredMadeForKids": "no",
                "thumbnail": None,
                "tags": tags,
                "made_with_ai": made_with_ai,
            }
            thumbnail = str(pack.get("thumbnail_path") or "").strip()
            if thumbnail:
                settings["thumbnail"] = self.upload(thumbnail)
            return settings
        if platform == "tiktok":
            return {
                "__type": "tiktok",
                "title": str(pack.get("caption") or "").strip()[:90],
                "privacy_level": self.tiktok_privacy_level,
                "duet": False,
                "stitch": False,
                "comment": True,
                "autoAddMusic": "no",
                "brand_content_toggle": False,
                "brand_organic_toggle": False,
                "video_made_with_ai": made_with_ai,
                "content_posting_method": self.tiktok_posting_method,
            }
        if platform == "instagram":
            return {
                "__type": identifier,
                "post_type": "post",
                "is_trial_reel": False,
                "collaborators": [],
                "made_with_ai": made_with_ai,
            }
        return {
            "__type": "x",
            "who_can_reply_post": "everyone",
            "community": "",
            "made_with_ai": made_with_ai,
            "paid_partnership": False,
        }

    def _require_ready(self) -> None:
        if not self.enabled:
            raise PostizError("Postiz 多平台发布已在配置中关闭")
        if not self.api_key:
            raise PostizError(f"缺少 {self.api_key_env}，未调用任何发布接口")

    def _request(self, method: str, path: str, **kwargs: Any) -> Any:
        self._require_ready()
        headers = dict(kwargs.pop("headers", {}) or {})
        headers["Authorization"] = self.api_key
        try:
            response = self._http.request(
                method,
                f"{self.base_url}/public/v1{path}",
                headers=headers,
                timeout=self.timeout_sec,
                **kwargs,
            )
        except httpx.TimeoutException:
            raise PostizError("Postiz 请求超时，平台没有被标记为发布成功") from None
        except httpx.HTTPError as exc:
            raise PostizError(f"Postiz 网络错误：{type(exc).__name__}") from None
        if response.status_code >= 400:
            detail = _response_detail(response, self.api_key)
            suffix = f"：{detail}" if detail else ""
            raise PostizError(f"Postiz HTTP {response.status_code}{suffix}")
        try:
            return response.json()
        except (json.JSONDecodeError, ValueError):
            raise PostizError("Postiz 返回了无法解析的响应") from None


def publish_result(
    client: PostizClient, platform: str, pack: Mapping[str, Any]
) -> dict[str, Any]:
    """把异常收成流水线现有的发布结果契约。"""

    try:
        return client.publish(platform, pack)
    except PostizError as exc:
        return {"status": "失败", "error": str(exc), "external_id": ""}
    except Exception as exc:  # noqa: BLE001 - 不让单个平台中断其它平台
        return {
            "status": "失败",
            "error": f"Postiz 未预期错误：{type(exc).__name__}",
            "external_id": "",
        }


def _normalize_base_url(value: str) -> str:
    url = str(value or "https://api.postiz.com").strip().rstrip("/")
    parsed = urlsplit(url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("Postiz base_url 必须是 http(s) URL")
    return url


def _platform(value: str) -> str:
    platform = str(value or "").strip().lower()
    if platform not in PLATFORMS:
        raise PostizError(f"不支持的平台：{platform or '空'}")
    return platform


def _media_path(value: str | Path) -> Path:
    raw = str(value or "").strip()
    if not raw:
        raise PostizError("媒体路径为空")
    try:
        path = Path(raw).expanduser().resolve(strict=True)
    except OSError:
        raise PostizError(f"媒体文件不存在：{Path(raw).name or raw}") from None
    if not path.is_file():
        raise PostizError(f"媒体路径不是文件：{path.name}")
    if path.stat().st_size <= 0:
        raise PostizError(f"媒体文件为空：{path.name}")
    return path


def _media_details(path: Path) -> tuple[str, str]:
    """识别媒体类型；兼容方舟渲染器生成的无扩展名 ``final`` / ``1``。"""

    suffix = path.suffix.lower()
    if suffix in MEDIA_SUFFIXES:
        return path.name, MEDIA_MIME.get(suffix) or mimetypes.guess_type(path.name)[
            0
        ] or "application/octet-stream"
    try:
        with path.open("rb") as stream:
            header = stream.read(32)
    except OSError as exc:
        raise PostizError(f"读取媒体失败：{type(exc).__name__}") from None
    detected = _magic_suffix(header)
    if not detected:
        raise PostizError(f"Postiz 不支持此媒体格式：{suffix or '无扩展名'}")
    return f"{path.name}{detected}", MEDIA_MIME[detected]


def _magic_suffix(header: bytes) -> str:
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if header.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if header.startswith((b"GIF87a", b"GIF89a")):
        return ".gif"
    if header.startswith(b"RIFF") and header[8:12] == b"WEBP":
        return ".webp"
    if header.startswith(b"BM"):
        return ".bmp"
    if header.startswith((b"II*\x00", b"MM\x00*")):
        return ".tiff"
    if len(header) >= 12 and header[4:8] == b"ftyp":
        brand = header[8:12]
        if brand in {b"avif", b"avis"}:
            return ".avif"
        return ".mp4"
    return ""


def _one_of(value: Any, allowed: set[str], default: str) -> str:
    clean = str(value or "").strip()
    return clean if clean in allowed else default


def _text_list(value: Any) -> list[str]:
    if not isinstance(value, (list, tuple, set)):
        return []
    return [str(item or "").strip().lstrip("#") for item in value]


def _content(platform: str, pack: Mapping[str, Any]) -> str:
    if platform == "youtube":
        return str(pack.get("description") or "").strip()
    if platform in {"tiktok", "instagram"}:
        caption = str(pack.get("caption") or "").strip()
        if platform == "tiktok":
            hashtags = [f"#{item}" for item in _text_list(pack.get("hashtags")) if item]
            if hashtags:
                caption = " ".join([caption, *hashtags]).strip()
        return caption
    return str(pack.get("text") or "").strip()


def _post_id(body: Any, integration_id: str) -> str:
    rows = body if isinstance(body, list) else [body]
    fallback = ""
    for item in rows:
        if not isinstance(item, dict):
            continue
        post_id = str(item.get("postId") or item.get("id") or "").strip()
        if not post_id:
            continue
        fallback = fallback or post_id
        linked = item.get("integration")
        linked_id = str(linked.get("id") if isinstance(linked, dict) else linked or "")
        if linked_id == integration_id:
            return post_id
    return fallback


def _utc_now() -> str:
    # timezone.utc 兼容项目声明的 Python 3.10；datetime.UTC 从 3.11 才有。
    return (
        datetime.now(timezone.utc)  # noqa: UP017
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def _response_detail(response: httpx.Response, secret: str) -> str:
    try:
        body = response.json()
        if isinstance(body, dict):
            for key in ("msg", "message", "detail", "error"):
                value = body.get(key)
                if value not in (None, ""):
                    text = (
                        value
                        if isinstance(value, str)
                        else json.dumps(value, ensure_ascii=False)
                    )
                    break
            else:
                text = json.dumps(body, ensure_ascii=False)
        else:
            text = json.dumps(body, ensure_ascii=False)
    except (json.JSONDecodeError, ValueError):
        text = response.text
    clean = " ".join(str(text or "").split())
    if secret:
        clean = clean.replace(secret, "***")
    return clean[:300]


def _normalize_metrics(body: Any) -> dict[str, Any]:
    if not isinstance(body, list):
        return {"ok": False, "error": "Postiz 指标响应格式不正确"}
    metrics: dict[str, float | int] = {}
    for row in body:
        if not isinstance(row, dict):
            continue
        label = str(row.get("label") or "").strip().lower()
        if not label:
            continue
        value = _metric_value(row)
        if value is not None:
            metrics[label] = value

    views = _first_metric(
        metrics, "views", "view", "impressions", "plays", "video views"
    )
    completion = _first_metric(
        metrics,
        "completion rate",
        "video completion rate",
        "average view percentage",
        "watched full video",
    )
    if completion is not None and completion > 1:
        completion /= 100
    parts = {}
    for target, labels in {
        "like": ("likes", "like"),
        "comment": ("comments", "comment"),
        "share": ("shares", "share"),
        "repost": ("reposts", "repost", "retweets", "retweet"),
    }.items():
        value = _first_metric(metrics, *labels)
        if value is not None:
            parts[target] = value
    engagements = _first_metric(metrics, "engagements", "engagement")
    if engagements is None and parts:
        engagements = sum(parts.values())
    followers = _first_metric(
        metrics, "followers gained", "new followers", "subscribers gained"
    )
    return {
        "ok": True,
        "views": views,
        "completion_rate": completion,
        "engagements": engagements,
        "engagement_parts": parts,
        "follower_delta": followers,
        "raw": body,
    }


def _metric_value(row: Mapping[str, Any]) -> float | int | None:
    direct = _number(row.get("total"))
    if direct is not None:
        return direct
    data = row.get("data")
    if not isinstance(data, list):
        return None
    values = [
        value
        for item in data
        if isinstance(item, dict)
        if (value := _number(item.get("total"))) is not None
    ]
    if not values:
        return None
    aggregation = str(row.get("aggregation") or "").lower()
    if aggregation == "latest":
        return values[-1]
    if row.get("average") is True or aggregation == "average":
        return sum(values) / len(values)
    return sum(values)


def _number(value: Any) -> float | int | None:
    if isinstance(value, bool) or value in (None, ""):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return int(number) if number.is_integer() else number


def _first_metric(
    metrics: Mapping[str, float | int], *labels: str
) -> float | int | None:
    for label in labels:
        if label in metrics:
            return metrics[label]
    return None
