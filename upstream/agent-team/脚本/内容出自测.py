"""内容出海可离线验收。不把缺少凭证说成发布成功。"""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from wda.overseas.metrics import next_brief, snapshot_from_pull
from wda.overseas.staff import ROSTER, summarize
from wda.overseas.pipeline import PUBLISH_ACTION, Pipeline
from wda.overseas.volcengine import RenderResult, VolcengineRenderer
from wda.security import SecurityGate


class CountingRenderer:
    def __init__(self, inner) -> None:
        self.inner = inner
        self.calls: list[tuple[str, str]] = []
        self.market = ""

    def render_image(self, cards, dest):
        self.calls.append(("image", self.market))
        return self.inner.render_image(cards, dest)

    def render_video(self, story, dest):
        self.calls.append(("video", self.market))
        return self.inner.render_video(story, dest)


class FixtureRenderer:
    def render_image(self, cards, dest):
        dest.mkdir(parents=True, exist_ok=True)
        path = dest / "1"
        path.write_bytes(b"image")
        return RenderResult(True, [str(path)])

    def render_video(self, story, dest):
        dest.mkdir(parents=True, exist_ok=True)
        path = dest / "final"
        path.write_bytes(b"video")
        return RenderResult(True, [str(path)])


class RecordingPublisher:
    def __init__(self, status: str = "失败", error: str = "凭证不可用") -> None:
        self.status = status
        self.error = error
        self.calls = 0

    def publish(self, pack):
        self.calls += 1
        if self.status == "已发出":
            return {"status": "已发出", "error": "", "external_id": "posted", "published_at": 1}
        return {"status": "失败", "error": self.error, "external_id": ""}


def fail(message: str) -> None:
    raise SystemExit(message)


def cut(piece, market, container):
    return piece["cuts"][f"{market}:{container}"]


def settings(folder: Path, video_endpoint: str = "", image_endpoint: str = "") -> dict:
    return {
        "markets": ["en", "es"],
        "brand_bans": [],
        "asset_dir": folder,
        "glossary_dir": folder / "术语表",
        "image_endpoint": image_endpoint,
        "video_endpoint": video_endpoint,
        "api_key_env": "VOLCENGINE_ARK_API_KEY",
        "video_timeout_sec": 5,
        "text_limit": 280,
    }


def publishers(status: str = "失败") -> dict[str, RecordingPublisher]:
    return {name: RecordingPublisher(status=status) for name in ("youtube", "tiktok", "instagram", "x")}


def main() -> None:
    source = "今天把这篇说明带给海外读者。"
    with tempfile.TemporaryDirectory() as raw:
        folder = Path(raw)
        gate = SecurityGate()
        closed = VolcengineRenderer(api_key_env="VOLCENGINE_ARK_API_KEY")
        counter = CountingRenderer(closed)
        pipeline = Pipeline(settings(folder), gate, counter, publishers())

        stopped = pipeline.run(f"内部禁词。{source}", ["en", "es"], brand_bans=["内部禁词"])
        if stopped["state"] != "整篇停止":
            fail(f"源稿红灯应整篇停止，实际 {stopped['state']}")
        if stopped["cuts"]:
            fail("源稿红灯不应摊开市场")
        if counter.calls:
            fail("源稿红灯不应调用火山")
        print("1 源稿红灯整篇停止")

        counter.calls.clear()
        frozen = pipeline.run(
            f"[[硬拦截:en]]{source}",
            ["en", "es"],
            local_hard={"en": ["当地硬拦截"]},
        )
        if cut(frozen, "en", "image")["state"] != "已冻结" or cut(frozen, "en", "video")["state"] != "已冻结":
            fail("当地红灯应冻结该市场的图文和短视频")
        if any(market == "en" for _, market in counter.calls):
            fail("冻结的市场不应生成")
        if cut(frozen, "es", "image")["state"] == "已冻结":
            fail("其他市场不应被冻结")
        print("2 当地红灯只冻结一个市场")

        ready_dir = folder / "ready"
        ready_pubs = publishers()
        ready = Pipeline(settings(ready_dir), gate, FixtureRenderer(), ready_pubs)
        piece = ready.run(source, ["en"])
        image = cut(piece, "en", "image")
        if image["state"] != "待确认":
            fail(f"图文应待确认，实际 {image['state']} {image['error']}")
        by_platform = {item["platform"]: item["status"] for item in image["deliveries"]}
        if by_platform["youtube"] != "此容器不发布" or by_platform["tiktok"] != "此容器不发布":
            fail(f"图文不应发到 YouTube 和 TikTok：{by_platform}")
        if any(item.calls for item in ready_pubs.values()):
            fail("未点头不应调用发布")
        asked = ready.request_confirm(piece, "en", "image", "session-test", who="tester")
        if not asked["ok"]:
            fail(asked["error"])
        skipped = ready.execute(piece, asked["params"])
        if skipped.get("published"):
            fail("未确认不应发布")
        if any(item.calls for item in ready_pubs.values()):
            fail("未确认不应调用平台插件")
        print("3 未点头不发布，图文跳过 YouTube 和 TikTok")

        os.environ["VOLCENGINE_ARK_API_KEY"] = "test-key"
        try:
            failing = VolcengineRenderer(
                image_endpoint="fail-image",
                video_endpoint="fail",
                api_key_env="VOLCENGINE_ARK_API_KEY",
            )
            broken = Pipeline(settings(folder / "fail", video_endpoint="fail", image_endpoint="fail-image"), gate, failing, publishers())
            failed = broken.run(source, ["en"])
        finally:
            os.environ.pop("VOLCENGINE_ARK_API_KEY", None)
        video = cut(failed, "en", "video")
        if video["state"] != "成片失败":
            fail(f"失败的视频接入点应停在成片失败，实际 {video['state']}")
        denied = broken.request_confirm(failed, "en", "video", "session-test")
        if denied.get("ok"):
            fail("成片失败不能确认")
        print("4 成片失败不能确认")

        mixed_pubs = {
            "youtube": RecordingPublisher(status="已发出"),
            "tiktok": RecordingPublisher(status="失败", error="平台拒绝"),
            "instagram": RecordingPublisher(status="已发出"),
            "x": RecordingPublisher(status="已发出"),
        }
        mixed_gate = SecurityGate()
        mixed = Pipeline(settings(folder / "mixed"), mixed_gate, FixtureRenderer(), mixed_pubs)
        mixed_piece = mixed.run(source, ["en"])
        video_cut = cut(mixed_piece, "en", "video")
        if video_cut["state"] != "待确认":
            fail(f"短视频应待确认，实际 {video_cut['state']} {video_cut['error']}")
        asked_video = mixed.request_confirm(mixed_piece, "en", "video", "session-video", who="tester")
        if not mixed_gate.confirm_pending("session-video", PUBLISH_ACTION, asked_video["params"]):
            fail("确认闸门没有接受这次点头")
        done = mixed.execute(mixed_piece, asked_video["params"])
        if not done.get("ok"):
            fail(done.get("error") or "点头后执行失败")
        statuses = {item["platform"]: item["status"] for item in video_cut["deliveries"]}
        if statuses["tiktok"] != "失败" or statuses["youtube"] != "已发出":
            fail(f"一个平台失败不应改掉其他平台：{statuses}")
        print("5 单个平台失败不撤销其他平台")

        pulled = snapshot_from_pull(
            {"market": "en", "container": "image", "platform": "x", "external_id": "", "published_at": 1},
            {"ok": False, "error": "凭证不可用"},
            100,
        )
        if pulled is not None:
            fail("拉取失败不应写成快照")
        brief = next_brief(
            [{
                "market": "en", "container": "video", "platform": "youtube",
                "views": 10, "engagements": 2, "completion_rate": 0.2, "follower_delta": None,
            }],
            {("en", "video"): "开头这一句"},
        )
        if "不会发布" not in brief:
            fail("下一篇草稿应标明不会发布")
        print("6 失败的拉数不造快照，草稿不发布")

        image_owner = cut(mixed_piece, "en", "image")["owners"]["adapt"]["id"]
        video_owner = cut(mixed_piece, "en", "video")["owners"]["adapt"]["id"]
        platform_owners = {item["owner"]["id"] for item in cut(mixed_piece, "en", "video")["deliveries"]}
        if image_owner == video_owner or len(platform_owners) != 4:
            fail("图文、短视频和四个平台应交给不同员工")
        if len({item["name"] for item in ROSTER.values()}) != len(ROSTER):
            fail("出海岗位不能重名")
        report = "\n".join(summarize(mixed_piece))
        for name in ("源稿审核员", "本土化编辑", "当地审核员", "图文改编", "短视频改编", "YouTube 宣发", "数据分析"):
            if name not in report:
                fail(f"回复里没有 {name}")
        print("7 不同任务分给不同员工")

    print("内容出海离线验收通过")


if __name__ == "__main__":
    main()
