"""按市场改写。保留原句、改后、换了什么。术语表在确认前不写入。"""

from __future__ import annotations

import re

from .markets import reader_card
from .review import sentences


def _marker(market: str) -> str:
    return f"[[硬拦截:{market}]]"


def localize(source: str, market: str, glossary: dict[str, str] | None = None) -> dict:
    card = reader_card(market)
    glossary = glossary or {}
    marker = _marker(market)
    blocked = marker in source
    body = source.replace(marker, "")
    body = re.sub(r"\[\[硬拦截:[a-z]+\]\]", "", body).strip()
    rows = []
    new_terms: list[dict[str, str]] = []
    for sentence in sentences(body):
        rewritten = sentence
        changed: list[str] = []
        for term, translation in glossary.items():
            if term and term in rewritten:
                rewritten = rewritten.replace(term, translation)
                changed.append("术语表")
        if any(word in sentence for word in ("比如", "例如")):
            rewritten = f"{rewritten}（例子改成{card['examples']}）"
            changed.append("例子")
        if card["currency"] and "元" in sentence:
            rewritten = rewritten.replace("元", card["currency"])
            changed.append("货币")
        rows.append({"original": sentence, "rewritten": rewritten, "changed": changed})
    text = "\n".join(row["rewritten"] for row in rows)
    if blocked:
        text = (text + "\n当地硬拦截").strip()
        rows.append({"original": marker, "rewritten": "当地硬拦截", "changed": []})
    return {
        "market": market,
        "card": card,
        "text": text,
        "rows": rows,
        "new_terms": new_terms,
        "layout": card["layout"],
    }
