import pytest

from wda import groups
from wda.bot import handlers, state, store


@pytest.fixture(autouse=True)
def isolated_rooms(tmp_path, monkeypatch):
    monkeypatch.setattr(groups, "DIR", tmp_path / "rooms")
    monkeypatch.setattr(store, "DIR", tmp_path / "ui")


def test_room_lifecycle_changes_roster_revision():
    initial = state.build_state()
    assert state.build_state()["revision"] == initial["revision"]
    created = handlers.create_room_ep({"name": "内容小组", "members": ["chief"]})
    room_id = created["id"]
    added = state.build_state()
    assert added["revision"] > initial["revision"]
    assert next(room for room in added["rooms"] if room["id"] == room_id)["name"] == "内容小组"
    handlers.update_room_ep({"id": room_id, "name": "新品发布"})
    renamed = state.build_state()
    assert renamed["revision"] > added["revision"]
    assert next(room for room in renamed["rooms"] if room["id"] == room_id)["name"] == "新品发布"
    handlers.delete_room_ep({"id": room_id})
    removed = state.build_state()
    assert removed["revision"] > renamed["revision"]
    assert all(room["id"] != room_id for room in removed["rooms"])


def test_pin_persists_and_preserves_other_flags():
    room_id = handlers.create_room_ep({"name": "置顶测试", "members": ["chief"]})["id"]
    handlers.set_flags({"id": room_id, "sectionId": "section-test"})
    initial = state.build_state()
    handlers.set_flags({"id": room_id, "pinned": True})
    pinned = state.build_state()
    assert pinned["revision"] > initial["revision"]
    room = next(room for room in pinned["rooms"] if room["id"] == room_id)
    assert room["pinned"] is True
    assert room["sectionId"] == "section-test"
    handlers.set_flags({"id": room_id, "pinned": False})
    room = next(room for room in state.build_state()["rooms"] if room["id"] == room_id)
    assert room["pinned"] is False
    assert room["sectionId"] == "section-test"
