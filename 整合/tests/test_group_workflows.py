import asyncio

import pytest

from wda.group_workflows import WorkflowRunner, WorkflowStore, validate


def node(node_id, kind="review", depends=None):
    return {"id": node_id, "name": node_id, "kind": kind, "assignee": "chief",
            "instruction": "完成指定交付", "acceptance": "提供可核对结果", "depends": depends or [],
            "position": {"x": 50, "y": 80}, "recipient": "test@example.com"}


def definition(nodes=None):
    return {"name": "测试流程", "description": "固定流程", "room_id": "", "nodes": nodes or [node("first")]}


async def settle(runner, run_id):
    await asyncio.wait_for(runner.tasks[run_id], 3)


def test_cycle_and_missing_dependency_rejected():
    with pytest.raises(ValueError, match="循环"):
        validate(definition([node("one", depends=["two"]), node("two", depends=["one"])]))
    with pytest.raises(ValueError, match="依赖不存在"):
        validate(definition([node("one", depends=["missing"])]))


def test_duplicate_and_nonfinite_positions_rejected():
    with pytest.raises(ValueError, match="重复"):
        validate(definition([node("one"), node("one")]))
    bad = definition()
    bad["nodes"][0]["position"]["x"] = float("nan")
    with pytest.raises(ValueError, match="位置"):
        validate(bad)


def test_store_conflict_and_path_traversal(tmp_path):
    store = WorkflowStore(tmp_path)
    saved = store.save(definition())
    second = store.save(saved)
    assert second["revision"] == 2
    with pytest.raises(ValueError, match="另一个窗口"):
        store.save(saved)
    with pytest.raises(ValueError, match="标识"):
        store.read("definitions", "../outside")


def test_review_blocks_downstream_and_snapshot_is_immutable(tmp_path):
    async def scenario():
        called = []

        async def execute(item, prompt, run_id):
            called.append((item["id"], prompt))
            return {"text": "真实员工结果", "files": []}

        store = WorkflowStore(tmp_path)
        runner = WorkflowRunner(store, execute)
        saved = store.save(definition([node("gate"), node("agent", "agent", ["gate"])]))
        run = runner.start(saved, "本次输入")
        saved["nodes"][0]["name"] = "外部修改"
        await settle(runner, run["id"])
        current = store.read("runs", run["id"])
        assert current["status"] == "waiting"
        assert current["definition"]["nodes"][0]["name"] == "gate"
        assert not called
        runner.control(run["id"], "approve", "gate", "审核通过")
        await settle(runner, run["id"])
        assert store.read("runs", run["id"])["status"] == "completed"
        assert "审核通过" in called[0][1]
        assert "本次输入" in called[0][1]

    asyncio.run(scenario())


def test_parallel_nodes_join_only_after_both_finish(tmp_path):
    async def scenario():
        entered = set()
        both_started = asyncio.Event()

        async def execute(item, prompt, run_id):
            entered.add(item["id"])
            if item["id"] in ("left", "right"):
                if {"left", "right"} <= entered:
                    both_started.set()
                await asyncio.wait_for(both_started.wait(), 1)
            else:
                assert {"left", "right"} <= entered
                assert "left output" in prompt and "right output" in prompt
            return {"text": item["id"] + " output"}

        store = WorkflowStore(tmp_path)
        runner = WorkflowRunner(store, execute)
        saved = store.save(definition([node("left", "agent"), node("right", "agent"), node("join", "agent", ["left", "right"])]))
        run = runner.start(saved, "")
        await settle(runner, run["id"])
        assert store.read("runs", run["id"])["status"] == "completed"

    asyncio.run(scenario())


def test_reject_stops_downstream(tmp_path):
    async def scenario():
        store = WorkflowStore(tmp_path)
        runner = WorkflowRunner(store)
        run = runner.start(store.save(definition([node("gate"), node("next", depends=["gate"])])), "")
        await settle(runner, run["id"])
        runner.control(run["id"], "reject", "gate", "内容不完整")
        current = store.read("runs", run["id"])
        assert current["status"] == "failed"
        assert current["nodes"]["next"]["status"] == "pending"

    asyncio.run(scenario())


def test_pause_finishes_current_step_but_does_not_dispatch_next(tmp_path):
    async def scenario():
        started = asyncio.Event()
        release = asyncio.Event()
        called = []

        async def execute(item, prompt, run_id):
            called.append(item["id"])
            started.set()
            await release.wait()
            return {"text": "done"}

        store = WorkflowStore(tmp_path)
        runner = WorkflowRunner(store, execute)
        run = runner.start(store.save(definition([node("first", "agent"), node("second", "agent", ["first"])])), "")
        await started.wait()
        runner.control(run["id"], "pause")
        release.set()
        await settle(runner, run["id"])
        assert called == ["first"]
        runner.control(run["id"], "resume")
        await settle(runner, run["id"])
        assert called == ["first", "second"]

    asyncio.run(scenario())


def test_cancel_and_duplicate_start(tmp_path):
    async def scenario():
        store = WorkflowStore(tmp_path)
        runner = WorkflowRunner(store)
        saved = store.save(definition())
        run = runner.start(saved, "")
        await settle(runner, run["id"])
        with pytest.raises(ValueError, match="已有运行"):
            runner.start(saved, "")
        runner.control(run["id"], "cancel")
        current = store.read("runs", run["id"])
        assert current["status"] == "cancelled"
        assert current["nodes"]["first"]["status"] == "cancelled"

    asyncio.run(scenario())


def test_failure_does_not_execute_downstream(tmp_path):
    async def scenario():
        async def execute(item, prompt, run_id):
            raise ValueError("模型失败")

        store = WorkflowStore(tmp_path)
        runner = WorkflowRunner(store, execute)
        run = runner.start(store.save(definition([node("first", "agent"), node("next", "agent", ["first"])])), "")
        await settle(runner, run["id"])
        current = store.read("runs", run["id"])
        assert current["status"] == "failed"
        assert current["nodes"]["next"]["status"] == "pending"

    asyncio.run(scenario())


def test_restart_marks_active_runs_interrupted(tmp_path):
    store = WorkflowStore(tmp_path)
    store.write("runs", {"id": "run-test", "status": "running", "nodes": {"first": {"status": "running"}}, "events": []})
    WorkflowRunner(store).recover()
    assert store.read("runs", "run-test")["status"] == "interrupted"


def test_mail_creates_draft_without_sending(tmp_path, monkeypatch):
    async def scenario():
        from wda import mail

        monkeypatch.setattr(mail, "new_draft", lambda **kwargs: (True, {"id": "draft-test"}))
        monkeypatch.setattr(mail, "send_draft", lambda *args, **kwargs: pytest.fail("不应自动发送邮件"))
        store = WorkflowStore(tmp_path)
        runner = WorkflowRunner(store)
        run = runner.start(store.save(definition([node("mail", "mail")])), "邮件正文")
        await settle(runner, run["id"])
        current = store.read("runs", run["id"])
        assert current["status"] == "waiting"
        assert current["nodes"]["mail"]["draft_id"] == "draft-test"

    asyncio.run(scenario())


def test_completion_writes_to_bound_room_and_session(tmp_path):
    from wda.groups import create_room, get_room
    from wda.session import get_sessions

    async def scenario():
        room = create_room("工作流测试群", ["chief"])
        store = WorkflowStore(tmp_path)
        runner = WorkflowRunner(store)
        payload = definition()
        payload["room_id"] = room["id"]
        run = runner.start(store.save(payload), "群聊任务")
        await settle(runner, run["id"])
        runner.control(run["id"], "approve", "first", "通过")
        await settle(runner, run["id"])
        current_room = get_room(room["id"])
        assert "流程完成" in current_room["messages"][-1]["text"]
        session = get_sessions().find(current_room["session_key"])
        assert "通过" in session.history[-1]["content"]

    asyncio.run(scenario())


def test_member_validation_and_missing_model_guard(monkeypatch):
    from types import SimpleNamespace
    from wda.bot import workflow_api
    from wda.bot.channel import dispatch
    from wda.bot.errors import BotError

    monkeypatch.setattr(workflow_api, "roster", lambda: [{"id": "chief"}])
    monkeypatch.setattr(workflow_api, "get_room", lambda room_id: {"members": []})
    payload = definition([node("one", "agent")])
    payload["room_id"] = "room-test"
    with pytest.raises(ValueError, match="不在绑定"):
        workflow_api.check_members(payload)
    payload["room_id"] = ""
    saved = workflow_api.store.save(payload)
    monkeypatch.setattr(workflow_api, "get_config", lambda: SimpleNamespace(ai=SimpleNamespace(api_key="")))
    with pytest.raises(BotError, match="模型尚未配置"):
        asyncio.run(dispatch("workflow-studio-start", {"id": saved["id"], "revision": saved["revision"]}))


def test_mail_configuration_uses_kernel_and_does_not_return_secret(monkeypatch):
    from wda import config, mail
    from wda.bot.channel import dispatch

    captured = []
    monkeypatch.setattr(config, "save_config", lambda changes: (captured.append(changes) or True, "saved"))
    monkeypatch.setattr(mail, "summary", lambda: {"ready": True, "has_password": True, "user_masked": "a***@example.com"})
    result = asyncio.run(dispatch("workflow-studio-mail-save", {"provider": "qq", "user": "agent@example.com", "password": "test-only-secret"}))
    assert captured[0]["mail"]["password"] == "test-only-secret"
    assert "test-only-secret" not in str(result)
