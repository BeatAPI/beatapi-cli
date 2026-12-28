# beatapi — Official Python SDK & CLI for BeatAPI

`beatapi` is the official Python SDK and command-line client for the [BeatAPI AI Agent Gateway](https://beatapi.io/). It gives developers and agent workflows one API key, one CLI, and one Python interface for multimodal generation and live web data.

Explore the [unified AI model catalog](https://beatapi.io/model), review current pay-as-you-go rates on [BeatAPI Pricing](https://beatapi.io/pricing), or jump straight into the [BeatAPI API Documentation](https://beatapi.io/docs).

Use `beatapi` from your terminal or Python code to call flagship media and text models—including the [Seedance 2.6 video API](https://beatapi.io/seedance-2.6-api), [Muse Video 2 API](https://beatapi.io/muse-video-2-api), [Nano Banana 3 image API](https://beatapi.io/nano-banana-3-api), and [Claude Opus 5.6 API](https://beatapi.io/claude-opus-5-6-api)—alongside live [social data APIs](https://beatapi.io/social-scrapers), the [SEO data API](https://beatapi.io/seo), and the [web search API](https://beatapi.io/web-search-api).

## Why Developers Use One BeatAPI Client

- **Single API key (`BEATAPI_API_KEY`)** across video, image, audio, text, search, SEO, and social endpoints.
- **Discovery built into the CLI**: search available capabilities, inspect required inputs, and run calls from the shell before writing code.
- **Pay-as-you-go billing**: check live unit rates on [BeatAPI Pricing](https://beatapi.io/pricing) with no separate vendor accounts per model.
- **Built for agents and scripts**: structured command output works in local development, CI pipelines, and automated coding agents.

## Installation

```bash
pip install beatapi
```

Set your API key in your environment, or authenticate interactively via the CLI:

```bash
export BEATAPI_API_KEY="your-api-key"
```

## CLI Quickstart

Initialize local configuration, run diagnostics, authenticate, and inspect or execute capabilities from your terminal.

```bash
# Create local config and check your environment
beatapi init
beatapi doctor

# Sign in to your BeatAPI account
beatapi auth login

# Discover capabilities across models and data endpoints
beatapi capabilities search "video"

# Inspect the input schema and usage details for a capability
beatapi capabilities inspect <capability-id>

# Execute a capability directly from the command line
beatapi capabilities run <capability-id> --input '<json-payload>'
```

## CLI Command Reference

Use these core commands to set up your environment, inspect schemas, and run calls from the terminal.

| Command | Purpose |
| --- | --- |
| `beatapi init` | Initialize local BeatAPI CLI configuration |
| `beatapi doctor` | Check local setup, connectivity, and active authentication |
| `beatapi auth login` | Authenticate your terminal session with your BeatAPI account |
| `beatapi capabilities search "<query>"` | Search models, scrapers, SEO endpoints, and web search tools |
| `beatapi capabilities inspect <capability-id>` | Print expected input fields and usage details before invoking |
| `beatapi capabilities run <capability-id>` | Execute a capability from the shell using JSON input |

Full CLI reference and configuration options live in the [BeatAPI CLI documentation](https://beatapi.io/docs/integrations/cli).

## Python SDK Quickstart

Import `BeatAPIClient` to call BeatAPI capabilities directly from Python applications.

```python
import os
from beatapi import BeatAPIClient

client = BeatAPIClient(api_key=os.environ["BEATAPI_API_KEY"])

# Search or inspect capabilities and invoke an endpoint
# Replace <capability-id> and payload with the exact schema from:
# `beatapi capabilities inspect <capability-id>`
result = client.capabilities.run(
    "<capability-id>",
    payload={"prompt": "Studio product shot of a matte black camera on slate"},
)
print(result)
```

## Environment & Configuration

| Setting | Source | Purpose |
| --- | --- | --- |
| `BEATAPI_API_KEY` | Environment variable | Authenticates both CLI and Python SDK requests |
| Local CLI config | Created by `beatapi init` | Stores local workspace defaults and CLI preferences |

Keep `BEATAPI_API_KEY` in environment variables or a secret manager. Do not commit keys to version control or print them inside CI logs.

## Supported Categories & Key Endpoints

All models and data tools share the same BeatAPI account and billing balance.

| Category | Highlighted APIs | Reference |
| --- | --- | --- |
| Video generation | [Seedance 2.6 video API](https://beatapi.io/seedance-2.6-api), [Muse Video 2 API](https://beatapi.io/muse-video-2-api) | [AI model catalog](https://beatapi.io/model) |
| Image generation | [Nano Banana 3 image API](https://beatapi.io/nano-banana-3-api) | [AI model catalog](https://beatapi.io/model) |
| Text & reasoning | [Claude Opus 5.6 API](https://beatapi.io/claude-opus-5-6-api) | [AI model catalog](https://beatapi.io/model) |
| Social data | Structured profiles, posts, and platform scrapers | [Social data APIs](https://beatapi.io/social-scrapers) |
| SEO intelligence | Rankings, keywords, and site metrics | [SEO data API](https://beatapi.io/seo) |
| Live web search | Search results for RAG and agent grounding | [Web search API](https://beatapi.io/web-search-api) |

## Recommended Workflow for Agents & CI

1. Search first: run `beatapi capabilities search` to find the exact capability ID you need.
2. Inspect before coding: run `beatapi capabilities inspect <capability-id>` to pull the current request schema instead of hard-coding guesses.
3. Dry-run one call in the shell with `beatapi capabilities run` to confirm output structure.
4. Move the verified capability ID and payload into Python via `BeatAPIClient`.

## Authentication & Troubleshooting

1. Run `beatapi doctor` to confirm your Python runtime, network access, and active key configuration.
2. Run `beatapi auth login` if you have not configured `BEATAPI_API_KEY` locally.
3. Run `beatapi capabilities inspect <capability-id>` whenever an endpoint rejects a field—this shows the current expected schema without guessing.
4. Check billing rates and account usage rules on [BeatAPI Pricing](https://beatapi.io/pricing) if a request fails due to quota or balance limits.

For HTTP status codes, authentication headers, and endpoint contracts, read the [BeatAPI API Documentation](https://beatapi.io/docs).

## Related Packages

- Building with LangChain agents? Install `beatapi-langchain` for ready-made `BaseTool` wrappers over the same `BEATAPI_API_KEY`.
- Looking for single-model Python packages? Browse the [BeatAPI GitHub organization](https://github.com/BeatAPI/beatapi-cli) and [unified AI model catalog](https://beatapi.io/model).

## Resources

- **Gateway**: [BeatAPI AI Agent Gateway](https://beatapi.io/)
- **Pricing**: [BeatAPI pay-as-you-go API pricing](https://beatapi.io/pricing)
- **Model Catalog**: [Unified AI model catalog](https://beatapi.io/model)
- **CLI Guide**: [BeatAPI CLI documentation](https://beatapi.io/docs/integrations/cli)
- **API Reference**: [BeatAPI API Documentation](https://beatapi.io/docs)
- **Source Code**: [BeatAPI/beatapi-cli on GitHub](https://github.com/BeatAPI/beatapi-cli)
- **Issue Tracker**: [BeatAPI/beatapi-cli issues](https://github.com/BeatAPI/beatapi-cli/issues)

## License

Preserve the exact license identifier and notice defined in `BeatAPI/beatapi-cli`.
