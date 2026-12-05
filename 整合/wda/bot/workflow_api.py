from __future__ import annotations

import asyncio

from ..config import get_config
from ..device_skills import employee_snapshot
from ..groups import get_room, list_rooms
from ..group_workflows import runner, store
from .errors import invalid


def roster():
    employees = employee_snapshot()
    return [{"id": "chief", "name": "主管", "role": "协调与汇总"}] + [
        {"id": item["id"], "name": item.get("name", item["id"]), "role": item.get("role", "")}
        for item in employees.get("items", []) if item.get("enabled") and item.get("valid", True)
    ]


def check_members(definition, *, execution=False):
    room = get_room(definition["room_id"]) if definition.get("room_id") else None
    if definition.get("room_id") and room is None:
        raise ValueError("绑定的群聊不存在，请重新选择")
    valid = {item["id"] for item in roster()}
    for node in definition["nodes"]:
        if node["kind"] == "agent":
            if node["assignee"] and node["assignee"] not in valid:
                raise ValueError(f"{node['name']}：员工不存在或已停用")
            if node["assignee"] and room and node["assignee"] not in room["members"]:
                raise ValueError(f"{node['name']}：负责人不在绑定的群聊中")
            if execution and (not node["assignee"] or not node["instruction"]):
                raise ValueError(f"{node['name']}：请选择负责人并填写任务说明")
        if execution and node["kind"] == "mail" and not node["recipient"]:
            raise ValueError(f"{node['name']}：请填写草稿收件人")


def register(endpoint):
    def guarded(fn):
        def wrapped(payload):
            try:
                return fn(payload)
            except (ValueError, LookupError) as exc:
                raise invalid(str(exc)) from exc
        return wrapped

    @endpoint("workflow-studio-list")
    @guarded
    def listing(payload):
        runner.recover()
        from ..mail import summary
        from ..agentbus import host

        mail = summary()
        return {"workflows": store.list("definitions"), "rooms": [
            {"id": room["id"], "name": room["name"], "members": room["members"]} for room in list_rooms()
        ], "employees": roster(), "model_ready": bool(get_config().ai.api_key),
            "connections": {"mail": {key: mail.get(key) for key in ("ready", "user_masked", "provider_label", "drafts")},
                            "remote_groups": host("me", "list", {})["groups"]}}

    @endpoint("workflow-studio-save")
    @guarded
    def save(payload):
        from ..group_workflows import validate

        check_members(validate(payload))
        return store.save(payload)

    @endpoint("workflow-studio-delete")
    @guarded
    def delete(payload):
        store.delete(payload.get("id"), payload.get("revision"))
        return {"ok": True}

    @endpoint("workflow-studio-runs")
    @guarded
    def runs(payload):
        runner.recover()
        return {"runs": [run for run in store.list("runs") if run["workflow_id"] == payload.get("id")][:30]}

    @endpoint("workflow-studio-start")
    async def start(payload):
        try:
            definition = store.read("definitions", payload.get("id"))
            if not definition or definition["revision"] != payload.get("revision"):
                raise ValueError("流程版本已变更，请重新加载")
            check_members(definition, execution=True)
            if any(node["kind"] == "agent" for node in definition["nodes"]) and not get_config().ai.api_key:
                raise ValueError("模型尚未配置。请先在设置中连接模型；人工审核流程仍可运行。")
            return runner.start(definition, payload.get("brief", ""))
        except (ValueError, LookupError) as exc:
            raise invalid(str(exc)) from exc

    @endpoint("workflow-studio-control")
    @guarded
    def control(payload):
        return runner.control(payload.get("id"), payload.get("action"), payload.get("node_id", ""), payload.get("note", ""))

    @endpoint("workflow-studio-mail")
    @guarded
    def mail_status(payload):
        from ..mail import provider_options, summary

        return {"status": summary(), "providers": provider_options()}

    @endpoint("workflow-studio-mail-save")
    async def mail_save(payload):
        from uuid import uuid4
        from ..config import save_config
        from ..mail import provider_options, summary
        from ..group_workflows import text

        try:
            allowed = {item["id"] for item in provider_options()}
            provider = payload.get("provider", "qq")
            if provider not in allowed:
                raise ValueError("请选择有效的邮箱服务商")
            user = text(payload.get("user", ""), "邮箱账号", 300)
            if "@" not in user:
                raise ValueError("请填写完整邮箱地址")
            changes = {"enabled": True, "provider": provider, "user": user, "connection_revision": uuid4().hex}
            password = text(payload.get("password", ""), "授权码", 1000)
            if password:
                changes["password"] = password
            if provider == "custom":
                changes["imap_host"] = text(payload.get("imap_host", ""), "IMAP 主机", 300)
                changes["smtp_host"] = text(payload.get("smtp_host", ""), "SMTP 主机", 300)
                for key in ("imap_port", "smtp_port"):
                    port = int(payload.get(key, 0))
                    if not 1 <= port <= 65535:
                        raise ValueError("端口须在 1–65535 之间")
                    changes[key] = port
                if not changes["imap_host"] or not changes["smtp_host"]:
                    raise ValueError("请填写 IMAP 和 SMTP 主机")
            ok, note = await asyncio.to_thread(save_config, {"mail": changes})
            if not ok:
                raise ValueError(str(note))
            return {"status": summary(), "providers": provider_options()}
        except (ValueError, TypeError) as exc:
            raise invalid(str(exc)) from exc

    @endpoint("workflow-studio-mail-test")
    async def mail_test(payload):
        from ..mail import test, summary

        try:
            ok, result = await asyncio.wait_for(asyncio.to_thread(test), 70)
            return {"ok": ok, "result": result, "status": summary()}
        except TimeoutError:
            raise invalid("邮箱连接测试超时，请检查网络和邮箱服务器")


from .handlers import endpoint

register(endpoint)
