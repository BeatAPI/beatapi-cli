"""[INPUT]: LangChain BaseTool、Pydantic 和 BeatAPIClient。
[OUTPUT]: 六种工具、BeatAPIToolkit 和示例别名。
[POS]: 将模型可见的参数与客户端凭据分离。
[PROTOCOL]: 变更时更新此头部，然后检查 AGENTS.md
"""

from typing import Any, Literal

from beatapi import BeatAPIClient
from langchain_core.tools import BaseTool
from pydantic import BaseModel, Field, PrivateAttr

Json = dict[str, Any]


class Search(BaseModel, extra="forbid"):
    query: str | None = None
    kind: Literal["model", "workflow", "data"] | None = None
    platform: str | None = None
    limit: int = Field(default=5, ge=1, le=50)
    view: Literal["compact", "full"] = "compact"


class Inspect(BaseModel, extra="forbid"):
    reference: str = Field(pattern=r"^(model|workflow|data):\S+$")


class Run(Inspect):
    inputs: Json = Field(description="JSON object matching the inspected input schema")
    idempotency_key: str | None = None
    wait: bool = False


class Seo(Run):
    reference: str = Field(
        pattern=r"^data:\S+$", description="SEO reference returned by capability search"
    )


class WebSearch(BaseModel, extra="forbid"):
    query: str = Field(min_length=1, max_length=400, pattern=r"\S")
    max_results: int = Field(default=5, ge=1, le=10)


class Social(BaseModel, extra="forbid"):
    action: str = Field(pattern=r"^[a-z0-9]+(?:[._-][a-z0-9]+)+$")
    params: Json = Field(default_factory=dict)


class _Tool(BaseTool):
    _client: BeatAPIClient = PrivateAttr()

    def __init__(
        self,
        *,
        api_key: str | None = None,
        client: BeatAPIClient | None = None,
        **kwargs: Any,
    ):
        super().__init__(**kwargs)
        self._client = client or BeatAPIClient(api_key=api_key)


class BeatAPISearchCapabilitiesTool(_Tool):
    name: str = "beatapi_search_capabilities"
    description: str = (
        "Discover BeatAPI references anonymously before inspecting or running."
    )
    args_schema: type[BaseModel] = Search

    def _run(self, query: str | None = None, **filters: Any) -> Json:
        return self._client.search_capabilities(query, **filters)


class BeatAPIInspectCapabilityTool(_Tool):
    name: str = "beatapi_inspect_capability"
    description: str = (
        "Inspect a discovered reference for required inputs, readiness and cost."
    )
    args_schema: type[BaseModel] = Inspect

    def _run(self, reference: str) -> Json:
        return self._client.inspect_capability(reference)


class BeatAPIRunCapabilityTool(_Tool):
    name: str = "beatapi_run_capability"
    description: str = "Start an approved billable model, media, workflow or data call. Reuse the key for retries."
    args_schema: type[BaseModel] = Run

    def _run(
        self,
        reference: str,
        inputs: Json,
        idempotency_key: str | None = None,
        wait: bool = False,
    ) -> Json:
        return self._client.run_capability(
            reference, inputs, idempotency_key=idempotency_key, wait=wait
        )


class BeatAPISeoDataTool(BeatAPIRunCapabilityTool):
    name: str = "beatapi_seo_data"
    description: str = (
        "Run an approved billable SEO data reference. Search and inspect it first."
    )
    args_schema: type[BaseModel] = Seo


class BeatAPIWebSearchTool(_Tool):
    name: str = "beatapi_web_search"
    description: str = "Search the live web for a query using BeatAPI. Billable."
    args_schema: type[BaseModel] = WebSearch

    def _run(self, query: str, max_results: int = 5) -> Json:
        return self._client.search_web(query, max_results=max_results)


class BeatAPISocialDataTool(_Tool):
    name: str = "beatapi_social_data"
    description: str = (
        "Call a billable public social data catalog action with its parameters."
    )
    args_schema: type[BaseModel] = Social

    def _run(self, action: str, params: Json | None = None) -> Json:
        return self._client.call_social_data(action, params or {})


class BeatAPIToolkit:
    def __init__(self, api_key: str | None = None):
        self._client = BeatAPIClient(api_key=api_key)

    def get_tools(self) -> list[BaseTool]:
        return [
            tool(client=self._client)
            for tool in (
                BeatAPISearchCapabilitiesTool,
                BeatAPIInspectCapabilityTool,
                BeatAPIRunCapabilityTool,
                BeatAPIWebSearchTool,
                BeatAPISocialDataTool,
                BeatAPISeoDataTool,
            )
        ]


BeatAPISearchTool = BeatAPIWebSearchTool
BeatAPISEOTool = BeatAPISeoDataTool
BeatAPIMediaTool = BeatAPIRunCapabilityTool
