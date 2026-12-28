"""[INPUT]: 模拟网关和真实 BaseTool 调用。
[OUTPUT]: 校验六种工具的模式及请求映射。
[POS]: 验证示例、凭据隔离与工具绑定。
[PROTOCOL]: 变更时更新此头部，然后检查 AGENTS.md
"""

import json
import re
from pathlib import Path

import httpx
import pytest
from beatapi_langchain import BeatAPIToolkit
from langchain_core.tools import BaseTool
from langchain_core.utils.function_calling import convert_to_openai_tool
from pydantic import ValidationError


@pytest.fixture
def requests(monkeypatch):
    calls = []

    def handle(self, request):
        calls.append(request)
        return httpx.Response(200, json={"object": "fixture", "data": {"ok": True}})

    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", handle)
    monkeypatch.setenv("BEATAPI_API_KEY", "fixture-secret")
    return calls


def test_tools(requests):
    tools = BeatAPIToolkit(api_key="fixture-secret").get_tools()
    assert len({t.name for t in tools}) == 6
    for tool, (path, args) in zip(
        tools,
        [
            ("capabilities/search", {"query": "image", "limit": 2, "view": "compact"}),
            ("capabilities/inspect", {"reference": "model:test"}),
            (
                "capabilities/run",
                {
                    "reference": "model:test",
                    "inputs": {"prompt": "test"},
                    "idempotency_key": "once",
                },
            ),
            ("web/search", {"query": "pricing", "max_results": 3}),
            (
                "social-data/call",
                {"action": "platform.search", "params": {"query": "sample"}},
            ),
            (
                "capabilities/run",
                {"reference": "data:fixture", "inputs": {"domain": "example.org"}},
            ),
        ],
        strict=True,
    ):
        assert isinstance(tool, BaseTool)
        assert "fixture-secret" not in repr(tool) + str(tool.model_dump()) + str(
            convert_to_openai_tool(tool)
        )
        result = tool.invoke(args)
        request = requests[-1]
        assert request.url.path == "/v1/" + path
        body = json.loads(request.content)
        if path in {"capabilities/search", "capabilities/inspect"}:
            assert "authorization" not in request.headers
            assert result == {"ok": True}
        else:
            assert request.headers["authorization"] == "Bearer fixture-secret"
            assert result["object"] == "fixture"
        if path == "capabilities/run":
            assert body["input"] == args["inputs"]
            assert body["idempotency_key"] == request.headers["idempotency-key"]
        else:
            assert body == args
    for index, args in [
        (0, {"limit": 51}),
        (3, {"query": " "}),
        (5, {"reference": "model:x", "inputs": {}}),
    ]:
        with pytest.raises(ValidationError):
            tools[index].invoke(args)
    assert len(requests) == 6


def test_readme(requests):
    readme = (Path(__file__).parents[1] / "PYPI_README.md").read_text()
    scope = {}
    for snippet in re.findall(r"```python\n(.*?)```", readme, re.DOTALL):
        exec(snippet, scope)  # noqa: S102 - 仓库示例
    assert requests[0].url.path == "/v1/web/search"
    assert all(isinstance(tool, BaseTool) for tool in scope["tools"])
