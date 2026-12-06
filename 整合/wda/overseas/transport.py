"""旧发布传输接口的兼容层。

历史实现把本地路径作为 JSON 直接发给各平台，平台并不会据此上传文件。
新代码统一走 Postiz；保留这几个函数只为避免第三方扩展导入失败。
"""

from __future__ import annotations

from typing import Any

from .postiz import PostizClient, publish_result

_client: PostizClient | None = None


def _default_client() -> PostizClient:
    global _client
    if _client is None:
        _client = PostizClient.from_config()
    return _client


def credential(platform: str) -> str:
    """兼容旧探测函数；只回答 Postiz 是否已配置，不返回真实密钥。"""

    del platform
    return "configured" if _default_client().api_key else ""


def publish_json(platform: str, url: str, payload: dict) -> dict[str, Any]:
    """兼容旧签名；``url`` 已废弃，发布由 Postiz 选择真实平台接口。"""

    del url
    return publish_result(_default_client(), platform, payload)


def pull_json(platform: str, url: str, external_id: str) -> dict[str, Any]:
    """兼容旧签名；返回 Postiz 归一化后的单帖指标。"""

    del platform, url
    return _default_client().pull_metrics(external_id)
