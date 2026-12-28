"""[INPUT]: 隔离的用户目录和模拟 HTTP 传输。
[OUTPUT]: 验证 SDK、CLI 与文案示例。
[POS]: 无真实网关流量的合约回归测试。
[PROTOCOL]: 变更时更新此头部，然后检查 AGENTS.md
"""

import json
import re
import sys
from pathlib import Path

import httpx
import pytest
from beatapi import BeatAPIClient, BeatAPIError, cli


@pytest.fixture(autouse=True)
def wire(monkeypatch, tmp_path):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.delenv("BEATAPI_API_KEY", raising=False)
    calls, replies = [], []

    def handle(self, request):
        calls.append(request)
        return replies.pop(0)

    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", handle)
    return calls, replies


def ok(**kwargs):
    return httpx.Response(200, json=kwargs)


def invoke(monkeypatch, *args):
    monkeypatch.setattr(sys, "argv", ["beatapi", *args, "--json"])
    return cli.main()


def test_discovery(wire):
    calls, replies = wire
    replies.extend(
        [
            ok(data={"data": [], "next_cursor": "more"}),
            ok(data={"reference": "data:test"}),
        ]
    )
    client = BeatAPIClient("private")
    assert (
        client.search_capabilities(
            "news", kind="data", platform="x", limit=3, view="full"
        )["next_cursor"]
        == "more"
    )
    assert client.inspect_capability("data:test") == {"reference": "data:test"}
    assert all("authorization" not in r.headers for r in calls)
    assert json.loads(calls[0].content) == {
        "query": "news",
        "kind": "data",
        "platform": "x",
        "limit": 3,
        "view": "full",
    }
    assert [r.url.path for r in calls] == [
        "/v1/capabilities/search",
        "/v1/capabilities/inspect",
    ]


def test_lifecycle(wire, tmp_path):
    calls, replies = wire
    url = "https://media.example/out.png?signature=private"
    replies.extend(
        [
            ok(data={"id": "t", "status": "queued"}),
            ok(
                data={
                    "id": "t",
                    "status": "succeeded",
                    "output": {"media": [{"url": url}], "r2_url": url},
                    "input": {"url": "https://ignore.example"},
                },
                next={"action": "done"},
            ),
            httpx.Response(
                200, content=b"image", headers={"Content-Type": "image/png"}
            ),
        ]
    )
    result = BeatAPIClient("key").run_capability(
        "model:test", {"prompt": "test"}, idempotency_key="same", download_dir=tmp_path
    )
    assert result["next"]["action"] == "done"
    assert Path(result["downloads"][0]).read_bytes() == b"image"
    assert json.loads(calls[0].content) == {
        "operation": "start",
        "reference": "model:test",
        "input": {"prompt": "test"},
        "idempotency_key": "same",
    }
    assert calls[0].headers["idempotency-key"] == "same"
    assert json.loads(calls[1].content) == {
        "reference": "model:test",
        "operation": "status",
        "task_id": "t",
    }
    assert calls[1].url.path == calls[0].url.path == "/v1/capabilities/run"
    assert "idempotency-key" not in calls[1].headers
    assert str(calls[2].url) == url and "authorization" not in calls[2].headers


def test_task_poll(wire):
    calls, replies = wire
    replies.extend(
        ok(data={"status": status})
        for status in ["processing", "requires_action", "queued"]
    )
    client = BeatAPIClient("x")
    assert client.wait_for_task("a/b", interval=0)["status"] == "requires_action"
    assert calls[0].url.raw_path == b"/v1/tasks/a%2Fb"
    with pytest.raises(BeatAPIError, match="Resume"):
        client.wait_for_task("t", max_attempts=1)


def test_errors(wire, tmp_path):
    calls, replies = wire
    with pytest.raises(BeatAPIError, match="BEATAPI_API_KEY"):
        BeatAPIClient().get_balance()
    client = BeatAPIClient("secret")
    for key in ["", "a\nb", "a" * 256]:
        with pytest.raises(ValueError):
            client.run_capability("model:a", {}, idempotency_key=key)
    with pytest.raises(ValueError):
        client.search_capabilities(limit=51)
    with pytest.raises(ValueError):
        client.inspect_capability("wrong")
    with pytest.raises(ValueError):
        client.download_output("http://bad.example", tmp_path / "bad")
    assert not calls
    replies.extend(
        [
            httpx.Response(
                401,
                json={
                    "error": {
                        "message": "bad secret",
                        "code": "unauthorized",
                        "request_id": "r",
                    }
                },
            ),
            httpx.Response(200, text="invalid"),
            httpx.Response(302, headers={"location": "https://example.org"}),
        ]
    )
    with pytest.raises(BeatAPIError) as exc:
        client.run_capability("model:a", {})
    assert (exc.value.status, exc.value.code, exc.value.request_id) == (
        401,
        "unauthorized",
        "r",
    )
    assert "secret" not in str(exc.value)
    with pytest.raises(BeatAPIError, match="JSON"):
        client.get_task("task")
    with pytest.raises(BeatAPIError, match="download"):
        client.download_output("https://example.org/file", tmp_path / "file")
    assert not (tmp_path / "file").exists()


def test_wrappers(wire):
    calls, replies = wire
    replies.extend(
        [
            ok(object="response", data={}),
            ok(data={"id": "image"}),
            ok(data={"id": "video"}),
        ]
    )
    client = BeatAPIClient("test")
    assert client.create_text_response({"input": "hi"})["object"] == "response"
    assert client.create_image_task({})["id"] == "image"
    assert client.create_video_task({})["id"] == "video"
    assert [r.url.path for r in calls] == [
        "/v1/responses",
        "/v1/images/tasks",
        "/v1/videos/tasks",
    ]


def test_login_doctor(wire, tmp_path, monkeypatch, capsys):
    calls, replies = wire
    monkeypatch.setattr(sys.stdin, "isatty", lambda: True)
    monkeypatch.setattr(cli.getpass, "getpass", lambda _: "stored-key")
    replies.extend(
        [
            ok(data={"credit_balance": 1}),
            ok(data={"credit_balance": 1}),
            ok(data={"data": []}),
            ok(data={"credit_balance": 2}),
        ]
    )
    assert invoke(monkeypatch, "auth", "login") == 0
    assert (tmp_path / ".config/beatapi/config.json").stat().st_mode & 0o777 == 0o600
    assert invoke(monkeypatch, "auth", "status") == 0
    assert calls[1].headers["authorization"] == "Bearer stored-key"
    monkeypatch.setenv("BEATAPI_API_KEY", "env-key")
    assert invoke(monkeypatch, "doctor") == 0
    assert calls[-1].headers["authorization"] == "Bearer env-key"
    assert calls[-1].url.path == "/v1/usage"
    output = capsys.readouterr()
    assert "-key" not in output.out + output.err


def test_failed_login_preserves_credentials(wire, tmp_path, monkeypatch, capsys):
    _, replies = wire
    cli.save_key("previous")
    monkeypatch.setattr(sys.stdin, "isatty", lambda: True)
    monkeypatch.setattr(cli.getpass, "getpass", lambda _: "new-secret")
    replies.append(
        httpx.Response(401, json={"error": {"message": "invalid new-secret"}})
    )
    assert invoke(monkeypatch, "auth", "login") == 1
    assert "new-secret" not in capsys.readouterr().err
    assert (
        json.loads((tmp_path / ".config/beatapi/config.json").read_text())["api_key"]
        == "previous"
    )


def test_init(tmp_path, monkeypatch):
    assert invoke(monkeypatch, "init", "--all", "--dry-run") == 0
    assert not list(tmp_path.iterdir())
    assert invoke(monkeypatch, "init", "--all") == 0
    assert len(list(tmp_path.rglob("SKILL.md"))) == 6
    path = tmp_path / ".codex/skills/beatapi/SKILL.md"
    path.write_text("custom")
    assert invoke(monkeypatch, "init") == 0
    assert path.read_text() == "custom"


def test_cli_and_readme(wire, monkeypatch, tmp_path, capsys):
    calls, replies = wire
    monkeypatch.setenv("BEATAPI_API_KEY", "test")
    replies.extend([ok(data={}) for _ in range(7)])
    caps = "capabilities"
    for args in [
        ("search", "video"),
        ("search", "--query", "video"),
        ("inspect", "model:test"),
        ("run", "model:test"),
        ("run", "model:test", "--input", "{}"),
    ]:
        assert invoke(monkeypatch, caps, *args) == 0
    assert calls[3].url.path.endswith("/inspect")
    path = tmp_path / "input.json"
    path.write_text('{"prompt":"shot"}')
    assert invoke(monkeypatch, caps, "run", "model:test", "--file", str(path)) == 0
    assert json.loads(calls[-1].content)["input"] == {"prompt": "shot"}
    assert invoke(monkeypatch, caps, "run", "model:test", "--input", "[]") == 1
    assert "JSON object" in capsys.readouterr().err
    readme = (Path(__file__).parents[1] / "PYPI_README.md").read_text()
    snippet = re.search(r"```python\n(.*?)```", readme, re.DOTALL)[1]
    exec(snippet.replace("<capability-id>", "model:test"), {})  # noqa: S102 - 仓库示例
    assert (
        calls[-1].headers["idempotency-key"]
        == json.loads(calls[-1].content)["idempotency_key"]
    )
