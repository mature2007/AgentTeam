"""两层审核。命中必须指回原句。硬拦截不能靠点头放行。"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

_HARD = (
    ("绝对化承诺", ("100%", "绝对有效", "保证致富")),
    ("未披露推广", ("加我微信买", "私信下单")),
    ("医疗表述", ("包治", "根治")),
    ("金融表述", ("稳赚", "保本")),
)
_SUGGEST = (
    ("绝对化承诺", ("最好", "第一")),
)


@dataclass
class Hit:
    sentence: str
    risk: str
    level: str
    reason: str
    market: str = ""

    def as_dict(self) -> dict:
        return {
            "sentence": self.sentence,
            "risk": self.risk,
            "level": self.level,
            "reason": self.reason,
            "market": self.market,
        }


@dataclass
class Review:
    stop: bool
    reason: str = ""
    hits: list[Hit] = field(default_factory=list)
    layout: str = "ltr"

    @property
    def hard(self) -> bool:
        return self.stop and any(hit.level == "硬拦截" for hit in self.hits)


def sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[。！？\n])", text or "")
    found = [part.strip() for part in parts if part.strip()]
    if found:
        return found
    stripped = (text or "").strip()
    return [stripped] if stripped else []


def _from_model(model, text: str) -> Review | None:
    if model is None:
        return None
    raw = model(text)
    if raw is None:
        return Review(stop=True, reason="模型无返回")
    if not isinstance(raw, dict) or "hits" not in raw:
        return Review(stop=True, reason="返回无法解析")
    hits: list[Hit] = []
    for item in raw.get("hits") or []:
        if not isinstance(item, dict) or not item.get("sentence"):
            return Review(stop=True, reason="返回无法解析")
        hits.append(Hit(
            sentence=str(item.get("sentence")),
            risk=str(item.get("risk") or "模型"),
            level=str(item.get("level") or "建议改"),
            reason=str(item.get("reason") or ""),
            market=str(item.get("market") or ""),
        ))
    hard = any(hit.level == "硬拦截" for hit in hits) or bool(raw.get("hard"))
    return Review(stop=hard, reason="硬拦截" if hard else "", hits=hits)


def review_source(text: str, brand_bans: list[str], model=None) -> Review:
    if not (text or "").strip():
        return Review(stop=True, reason="原稿为空")
    parsed = _from_model(model, text)
    if parsed is not None and parsed.reason in {"模型无返回", "返回无法解析"}:
        return parsed
    hits = list(parsed.hits) if parsed is not None else []
    for sentence in sentences(text):
        for ban in brand_bans:
            if ban and ban in sentence:
                hits.append(Hit(sentence, "品牌禁区", "硬拦截", f"命中禁区：{ban}"))
        for risk, words in _HARD:
            for word in words:
                if word in sentence:
                    hits.append(Hit(sentence, risk, "硬拦截", f"句子里有{risk}"))
        for risk, words in _SUGGEST:
            for word in words:
                if word in sentence:
                    hits.append(Hit(sentence, risk, "建议改", f"句子里有{risk}"))
    hard = any(hit.level == "硬拦截" for hit in hits)
    return Review(stop=hard, reason="硬拦截" if hard else "", hits=hits)


def review_local(market: str, text: str, hard_phrases: list[str], *, layout: str = "ltr", model=None) -> Review:
    parsed = _from_model(model, text)
    if parsed is not None and parsed.reason in {"模型无返回", "返回无法解析"}:
        parsed.layout = layout
        return parsed
    hits = list(parsed.hits) if parsed is not None else []
    for hit in hits:
        hit.market = hit.market or market
    for sentence in sentences(text):
        for phrase in hard_phrases:
            if phrase and phrase in sentence:
                hits.append(Hit(sentence, "当地规则", "硬拦截", f"命中当地规则：{phrase}", market))
    hard = any(hit.level == "硬拦截" for hit in hits)
    return Review(stop=hard, reason="硬拦截" if hard else "", hits=hits, layout=layout)
