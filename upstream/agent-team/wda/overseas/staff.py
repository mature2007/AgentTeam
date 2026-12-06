"""内容出海的岗位。一件事只交给一个员工。"""

from __future__ import annotations

ROSTER: dict[str, dict[str, str]] = {
    "source_review": {
        "id": "overseas_source_review",
        "name": "源稿审核员",
        "role": "源稿审核",
        "duty": "审中文原稿里的品牌禁区、绝对化承诺、未披露推广、医疗和金融表述",
        "tool_policy": "skills",
    },
    "localize": {
        "id": "overseas_localizer",
        "name": "本土化编辑",
        "role": "出海本土化",
        "duty": "按市场改语言、例子、梗、单位、货币和披露句",
        "tool_policy": "office",
    },
    "local_review": {
        "id": "overseas_local_review",
        "name": "当地审核员",
        "role": "当地文本审核",
        "duty": "审当地文本。红灯只冻结该市场",
        "tool_policy": "skills",
    },
    "image": {
        "id": "overseas_image",
        "name": "图文改编",
        "role": "图文改编",
        "duty": "把当地全文写成图文卡片",
        "tool_policy": "office",
    },
    "video": {
        "id": "overseas_video",
        "name": "短视频改编",
        "role": "短视频改编",
        "duty": "写目标语言的口播和分镜",
        "tool_policy": "office",
    },
    "render": {
        "id": "overseas_render",
        "name": "成片制作",
        "role": "火山成片",
        "duty": "按卡片和分镜调用火山方舟，图片和视频分开做",
        "tool_policy": "coding",
    },
    "youtube": {
        "id": "overseas_youtube",
        "name": "YouTube 宣发",
        "role": "YouTube 发布",
        "duty": "只负责 YouTube 的发布和拉数",
        "tool_policy": "command",
    },
    "tiktok": {
        "id": "overseas_tiktok",
        "name": "TikTok 宣发",
        "role": "TikTok 发布",
        "duty": "只负责 TikTok 的发布和拉数",
        "tool_policy": "command",
    },
    "instagram": {
        "id": "overseas_instagram",
        "name": "Instagram 宣发",
        "role": "Instagram 发布",
        "duty": "只负责 Instagram 的图文轮播和 Reels",
        "tool_policy": "command",
    },
    "x": {
        "id": "overseas_x",
        "name": "X 宣发",
        "role": "X 发布",
        "duty": "只负责 X 的图文和视频帖",
        "tool_policy": "command",
    },
    "analyst": {
        "id": "overseas_analyst",
        "name": "数据分析",
        "role": "发布后分析",
        "duty": "拉播放、完播、互动和涨粉，写成下一篇草稿，不发布",
        "tool_policy": "office",
    },
}

PLATFORM_TASK = {
    "youtube": "youtube",
    "tiktok": "tiktok",
    "instagram": "instagram",
    "x": "x",
}


def person(task: str) -> dict[str, str]:
    return ROSTER[task]


def owner(task: str) -> dict[str, str]:
    item = ROSTER[task]
    return {"id": item["id"], "name": item["name"], "task": task}


def ensure_registered() -> None:
    """把出海岗位写进数字员工名单。已有的不覆盖。"""
    try:
        from ..device_skills import create_employee, employee_context
    except Exception:
        return
    for item in ROSTER.values():
        try:
            if employee_context(item["id"]) is not None:
                continue
            create_employee({
                "id": item["id"],
                "name": item["name"],
                "role": item["role"],
                "duty": item["duty"],
                "tool_policy": item["tool_policy"],
                "domain": "",
                "enabled": True,
            })
        except Exception:
            continue


def summarize(piece: dict) -> list[str]:
    lines = [f"{person('source_review')['name']}：{piece.get('state') or '源稿审核'}"]
    if piece.get("error") and piece.get("state") != "已摊开":
        lines.append(piece["error"])
        lines.append(f"{person('analyst')['name']}：还没有发出的内容")
        return lines
    cuts = list((piece.get("cuts") or {}).values())
    markets = list(dict.fromkeys(cut.get("market") for cut in cuts))
    if markets:
        lines.append(f"{person('localize')['name']}：{'、'.join(markets)}")
    frozen = sorted({cut["market"] for cut in cuts if cut.get("state") == "已冻结"})
    if frozen:
        lines.append(f"{person('local_review')['name']}：冻结 {'、'.join(frozen)}")
    else:
        lines.append(f"{person('local_review')['name']}：没有冻结的市场")
    for task, container in (("image", "image"), ("video", "video")):
        rows = [cut for cut in cuts if cut.get("container") == container and cut.get("state") != "已冻结"]
        if not rows:
            continue
        states = sorted({f"{cut['state']}" + (f"（{cut['error']}）" if cut.get("error") else "") for cut in rows})
        lines.append(f"{person(task)['name']} / {person('render')['name']}：{'；'.join(states)}")
    for task in ("youtube", "tiktok", "instagram", "x"):
        statuses = sorted({
            item.get("status") or ""
            for cut in cuts
            for item in cut.get("deliveries") or []
            if item.get("platform") == task
        })
        if statuses:
            lines.append(f"{person(task)['name']}：{'、'.join(status for status in statuses if status)}")
        else:
            lines.append(f"{person(task)['name']}：还没到发布")
    brief = piece.get("brief") or ""
    if brief:
        lines.append(f"{person('analyst')['name']}：{brief}")
    else:
        lines.append(f"{person('analyst')['name']}：还没有可分析的发布数据")
    return lines
