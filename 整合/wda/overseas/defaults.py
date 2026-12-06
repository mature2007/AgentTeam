"""首次加载时安装出海团队，之后保留用户对员工和群的修改。"""
from threading import Lock

from .. import groups
from ..device_skills import create_employee, employee_snapshot
from ..session import get_sessions
from .staff import ROSTER

ROOM_ID = "room-overseas"
ROOM_SESSION_KEY = "local:" + ROOM_ID
_LOCK = Lock()


def ensure_default_team() -> None:
    marker = groups.DIR / ".overseas-team-v1"
    with _LOCK:
        if marker.is_file():
            return
        roster = employee_snapshot()
        if not roster["ok"]:
            return
        existing = {item["id"]: item for item in roster["items"]}
        members = []
        for spec in ROSTER.values():
            item = existing.get(spec["id"])
            if item is None:
                result = create_employee({**spec, "enabled": True})
                if not result["ok"]:
                    raise RuntimeError(f"创建 {spec['name']} 失败：{result.get('detail')}")
                item = result["employee"]
            if item["enabled"]:
                members.append(item["id"])
        room = groups.create_room("内容出海工作群", members, room_id=ROOM_ID)
        manager = get_sessions()
        if not room.get("session_key"):
            session = manager.get(ROOM_SESSION_KEY)
            session.owner_uid = "me"
            session.set_title(room["name"])
            manager.save(session.key, strict=True)
            groups.bind_session(ROOM_ID, session.key)
        marker.touch()
