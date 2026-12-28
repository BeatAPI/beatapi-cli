# beatapi-langchain — LangChain Tools for BeatAPI

`beatapi-langchain` exposes [BeatAPI AI Agent Gateway](https://beatapi.io/) capabilities as LangChain `BaseTool` instances. Connect one `BEATAPI_API_KEY` to give LangChain agents access to multimodal generation and live external data without managing separate SDKs or credentials.

Browse available integrations in the [BeatAPI Integrations Documentation](https://beatapi.io/docs/integrations), inspect models in the [unified AI model catalog](https://beatapi.io/model), and check pay-as-you-go rates on [BeatAPI Pricing](https://beatapi.io/pricing).

Included tools cover BeatAPI media generation—such as the [Seedance 2.6 video API](https://beatapi.io/seedance-2.6-api), [Muse Video 2 API](https://beatapi.io/muse-video-2-api), and [Nano Banana 3 image API](https://beatapi.io/nano-banana-3-api)—plus live [social data APIs](https://beatapi.io/social-scrapers), the [SEO data API](https://beatapi.io/seo), and the [web search API](https://beatapi.io/web-search-api).

## What This Package Includes

- **Drop-in `BaseTool` wrappers** ready to pass into LangChain agent tool lists.
- **Media generation tools** for creating video and image assets inside multi-step workflows.
- **Live data tools** for web search, SEO metrics, and social platform data.
- **Single-key authentication** using `BEATAPI_API_KEY` across every tool.

## Installation

```bash
pip install beatapi-langchain
```

Export your API key before running an agent:

```bash
export BEATAPI_API_KEY="your-api-key"
```

## Quickstart

Pass BeatAPI `BaseTool` instances to your LangChain agent or invoke a tool directly in Python.

```python
import os
from langchain_core.tools import BaseTool
# Replace the import below with the exact exported tool names from the package
# e.g., media generation, social data, SEO data, and web search tools.
from beatapi_langchain import (
    BeatAPISearchTool,
    BeatAPISEOTool,
    BeatAPISocialDataTool,
    BeatAPIMediaTool,
)

assert os.environ.get("BEATAPI_API_KEY"), "Set BEATAPI_API_KEY first"

tools: list[BaseTool] = [
    BeatAPISearchTool(),
    BeatAPISEOTool(),
    BeatAPISocialDataTool(),
    BeatAPIMediaTool(),
]

# Bind `tools` to your LangChain agent or model with `.bind_tools(tools)`
```

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `BEATAPI_API_KEY` | Yes | Shared API key used by every BeatAPI LangChain tool |

Load secrets via `.env` during local development or your runtime secret manager in production. Never embed API keys inside agent prompts or tool descriptions.

## Tool Coverage

Every tool routes through BeatAPI's shared API gateway and draws from the same account balance.

| Tool Area | BeatAPI Capabilities | Canonical Guide |
| --- | --- | --- |
| Video generation | [Seedance 2.6 video API](https://beatapi.io/seedance-2.6-api), [Muse Video 2 API](https://beatapi.io/muse-video-2-api) | [BeatAPI API Documentation](https://beatapi.io/docs) |
| Image generation | [Nano Banana 3 image API](https://beatapi.io/nano-banana-3-api) | [BeatAPI API Documentation](https://beatapi.io/docs) |
| Social data | Live profiles, posts, and platform data | [Social data APIs](https://beatapi.io/social-scrapers) |
| SEO data | Search visibility, keyword, and domain metrics | [SEO data API](https://beatapi.io/seo) |
| Web search | Live search grounding for LangChain agents | [Web search API](https://beatapi.io/web-search-api) |

## Direct Tool Invocation & Debugging

When testing a tool outside an agent loop, call `.invoke(...)` directly to inspect raw outputs and validation errors before connecting an LLM router:

```python
# Replace with the exact input keys expected by the implemented BaseTool schema
web_tool = BeatAPISearchTool()
response = web_tool.invoke({"query": "beatapi api pricing"})
print(response)
```

## Common Agent Patterns

- **Research and briefing agent**: pair the [web search API](https://beatapi.io/web-search-api) tool with the [SEO data API](https://beatapi.io/seo) and [social data APIs](https://beatapi.io/social-scrapers) tools so one agent collects search rankings, live pages, and public social signals together.
- **Creative production agent**: bind media generation tools for the [Seedance 2.6 video API](https://beatapi.io/seedance-2.6-api), [Muse Video 2 API](https://beatapi.io/muse-video-2-api), and [Nano Banana 3 image API](https://beatapi.io/nano-banana-3-api) inside a single workflow that handles scripts, stills, and video clips under one key.
- **Human-in-the-loop guardrails**: review cost-per-call on [BeatAPI Pricing](https://beatapi.io/pricing) and keep video generation tools behind explicit approval steps in autonomous loops.

## Configuration & Usage Tips

1. **Keep credentials in environment variables**: do not hard-code `BEATAPI_API_KEY` inside prompt templates or tool definitions.
2. **Pass only the tools your agent needs**: smaller tool sets keep tool selection reliable and prevent unnecessary calls.
3. **Track usage and costs**: review current unit pricing per endpoint on [BeatAPI Pricing](https://beatapi.io/pricing) before deploying high-volume loops.
4. **Need CLI inspection first?** Pair this package with `pip install beatapi` to test capabilities using `beatapi capabilities search` and `beatapi capabilities inspect` before wiring them into an agent.

## Extending Beyond LangChain

For direct Python calls or shell-based agent workflows, install the core `beatapi` SDK/CLI package documented in the [BeatAPI CLI guide](https://beatapi.io/docs/integrations/cli). Full endpoint schemas live in the [BeatAPI API Documentation](https://beatapi.io/docs).

## Troubleshooting

- **Missing API key error**: verify `BEATAPI_API_KEY` is exported in the same shell or container running your LangChain process.
- **Unexpected tool input error**: inspect the tool's Pydantic schema (`tool.args_schema`) and check the matching endpoint guide in the [BeatAPI API Documentation](https://beatapi.io/docs).
- **Rate or balance failures**: confirm current unit rates and account balance requirements on [BeatAPI Pricing](https://beatapi.io/pricing).

## Resources

- **Integrations Home**: [BeatAPI Integrations Documentation](https://beatapi.io/docs/integrations)
- **API Reference**: [BeatAPI API Documentation](https://beatapi.io/docs)
- **Pricing**: [BeatAPI Pricing](https://beatapi.io/pricing)
- **Model Catalog**: [Unified AI model catalog](https://beatapi.io/model)
- **Source Code**: [BeatAPI/beatapi-cli on GitHub](https://github.com/BeatAPI/beatapi-cli)
- **Issue Tracker**: [BeatAPI/beatapi-cli issues](https://github.com/BeatAPI/beatapi-cli/issues)

## License

Preserve the exact license identifier and notice defined in `BeatAPI/beatapi-cli`.
