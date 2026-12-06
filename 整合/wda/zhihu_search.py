"""知乎开放平台站内搜索（HTTP 回退路径）。

主路径已换成官方 zhihu-cli（见 ``wda/zhihu_cli.py``，能力更多：热榜、直答、
全网搜索）。这里保留是为了「CLI 没装或没跑起来时仍能给出结果」——
换实现不该让用户从「有结果」变成「一句话都答不上」。

对外两个入口：
- ``search_zhihu(query) -> str``    只要文本，给对话命令用
- ``search_zhihu_result(query) -> (ok, text)``  带成功标记，给工具调用用
"""
import os
import time

import httpx


async def search_zhihu(query: str) -> str:
    _, text = await search_zhihu_result(query)
    return text


async def search_zhihu_result(query: object) -> tuple[bool, str]:
    if not isinstance(query, str) or not query.strip():
        return False, "请输入关键词，例如：知乎搜索：机械键盘出海"
    text = query.strip()
    secret = os.getenv("ZHIHU_ACCESS_SECRET", "").strip()
    if not secret:
        return False, (
            "请在启动 AgentTeam 的终端设置 ZHIHU_ACCESS_SECRET 后重新启动。\n"
            "（也可用官方 zhihu-cli 的 auth set --secret-stdin 存入系统凭据库；"
            "配好后「知乎热榜」「知乎直答」同样可用。）"
        )
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.get(
                "https://developer.zhihu.com/api/v1/content/zhihu_search",
                params={"Query": text, "Count": 5},
                headers={
                    "Authorization": f"Bearer {secret}",
                    "X-Request-Timestamp": str(int(time.time())),
                    "Content-Type": "application/json",
                },
            )
            response.raise_for_status()
            payload = response.json()
    except httpx.HTTPStatusError as exc:
        return False, f"知乎搜索请求失败（HTTP {exc.response.status_code}）。请检查密钥、额度和网络。"
    except httpx.RequestError:
        return False, "暂时无法连接知乎，请稍后重试。"
    except ValueError:
        return False, "知乎返回的数据格式异常，请稍后重试。"
    if not isinstance(payload, dict) or payload.get("Code") != 0:
        return False, "知乎未能完成本次搜索，请检查开放平台的接口权限和额度。"
    data = payload.get("Data")
    items = data.get("Items") if isinstance(data, dict) else None
    if not isinstance(items, list):
        return False, "知乎返回的数据缺少结果列表。"
    lines = []
    for item in items[:5]:
        if not isinstance(item, dict):
            continue
        title = str(item.get("Title") or "查看知乎原文")
        url = str(item.get("Url") or "")
        lines.append(f"{len(lines) + 1}. {title}\n{url}".rstrip())
    return True, "\n\n".join(lines) or "没有找到相关知乎内容，试试换一个关键词。"
