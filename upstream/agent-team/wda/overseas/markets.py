"""内容出海的市场清单和读者卡字段。"""

from __future__ import annotations

MARKETS = ("en", "es", "ja", "ko", "id", "th", "vi", "pt", "ar")

_CARDS = {
    "en": ("英语", "美国", "当地读者认得的例子", "英里", "美元", "月/日/年", "Sponsored", ()),
    "es": ("西班牙语", "西班牙", "当地读者认得的例子", "公里", "欧元", "日/月/年", "Publicidad", ()),
    "ja": ("日语", "日本", "当地读者认得的例子", "公里", "日元", "年/月/日", "広告", ()),
    "ko": ("韩语", "韩国", "当地读者认得的例子", "公里", "韩元", "年/月/日", "광고", ()),
    "id": ("印尼语", "印度尼西亚", "当地读者认得的例子", "公里", "印尼盾", "日/月/年", "Iklan", ()),
    "th": ("泰语", "泰国", "当地读者认得的例子", "公里", "泰铢", "日/月/年", "โฆษณา", ()),
    "vi": ("越南语", "越南", "当地读者认得的例子", "公里", "越南盾", "日/月/年", "Quảng cáo", ()),
    "pt": ("葡萄牙语", "巴西", "当地读者认得的例子", "公里", "雷亚尔", "日/月/年", "Publicidade", ()),
    "ar": ("阿拉伯语", "阿拉伯语地区", "当地读者认得的例子", "公里", "迪拉姆", "日/月/年", "إعلان", ()),
}


def reader_card(market: str) -> dict:
    language, region, examples, units, currency, date_format, disclosure, banned = _CARDS[market]
    card = {
        "market": market,
        "language": language,
        "region": region,
        "reader": f"看{language}内容的读者",
        "examples": examples,
        "units": units,
        "currency": currency,
        "date_format": date_format,
        "disclosure": disclosure,
        "banned_memes": list(banned),
        "layout": "rtl" if market == "ar" else "ltr",
    }
    if market == "en":
        card["region"] = "美国"
        card["also_region"] = "英国"
    return card


def cards_for(markets: list[str]) -> dict[str, dict]:
    unknown = [item for item in markets if item not in _CARDS]
    if unknown:
        raise ValueError("未知市场：" + "、".join(unknown))
    return {item: reader_card(item) for item in markets}
