"""把通过当地审核的全文写成图文卡片和短视频分镜。"""

from __future__ import annotations

from .review import sentences


def adapt(text: str, *, language: str, layout: str, text_limit: int) -> dict:
    usable = text.replace("[[无分镜]]", "").strip()
    found = sentences(usable)
    point = found[0] if found else ""
    cards = [{
        "point": point,
        "prompt": f"{language}画面：{point}",
        "on_image": point[:40],
        "alt": point,
        "rtl": layout == "rtl",
    }]
    empty = "[[无分镜]]" in text or not found
    if empty:
        story = {"hook": "", "script": "", "shots": [], "duration": 0}
    else:
        story = {
            "hook": point,
            "script": usable,
            "shots": [{
                "no": 1,
                "duration": 5,
                "prompt": cards[0]["prompt"],
                "line": point,
            }],
            "duration": 5,
        }
    x_text = point
    return {
        "cards": cards,
        "story": story,
        "x_text": x_text,
        "x_over_limit": text_limit > 0 and len(x_text) > text_limit,
        "story_ready": bool(story["shots"]) and story["duration"] > 0,
    }
