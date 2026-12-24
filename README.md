<p align="center">
  <a href="https://beatapi.io"><img src="assets/readme/cover.svg" width="100%" alt="BeatAPI CLI and TypeScript SDK"></a>
</p>

<p align="center">
  <a href="https://beatapi.io">Website</a> ·
  <a href="https://beatapi.io/docs">Docs</a> ·
  <a href="https://beatapi.io/dashboard/apikeys">Get API Key</a> ·
  <a href="https://beatapi.io/SKILL.md">Agent SKILL.md</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/beatapi"><img alt="npm" src="https://img.shields.io/npm/v/beatapi?color=2563eb"></a>
  <a href="LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/license-MIT-475569"></a>
  <a href="packages/client"><img alt="TypeScript SDK" src="https://img.shields.io/badge/TypeScript-SDK-3178c6"></a>
  <a href="https://beatapi.io/SKILL.md"><img alt="Agent Ready" src="https://img.shields.io/badge/Agent-Ready-087f69"></a>
</p>

# BeatAPI · AI Model & Data API CLI

BeatAPI is an AI Agent CLI and TypeScript SDK for finding models, running video,
image, social data and web search APIs, and saving generated media locally.

```sh
npx beatapi init
npx beatapi doctor
beatapi capabilities search --query image --limit 3
```

Use Node.js 20.19+ on the 20.x line or 22.12+. The short `beatapi` command
requires `npm install --global beatapi`. You can also prefix it with `npx`
throughout this guide. Setup and discovery work without an API key.

## Connect Claude Code, Cursor or Codex CLI

`init` installs the [BeatAPI skill](https://beatapi.io/SKILL.md) in detected
agent directories. Reload your agent, then ask it to find three image models
and compare their input requirements without starting a generation.

| Agent | Install explicitly |
| --- | --- |
| Claude Code | `npx beatapi init --host claude` |
| Cursor | `npx beatapi init --host cursor` |
| Codex CLI | `npx beatapi init --host codex` |
| OpenCode | `npx beatapi init --host opencode` |
| Hermes | `npx beatapi init --host hermes` |

Preview a selection or install the offline copy for all supported hosts.

```sh
beatapi init --host claude,cursor --host codex --dry-run --json
beatapi init --all --skill-source bundled --skip-auth
```

`doctor --json` reports the Node and CLI versions, anonymous API access,
official skill availability and local installations. With a key, it also
checks your account balance. It never prints the key.

## From discovery to a local file

### 1. Pick a capability

Search returns live references. Choose one that fits your task, then inspect
its inputs, price and readiness before you run it.

| Task | Explore | Search |
| --- | --- | --- |
| Video API | [Muse Video 2](https://beatapi.io/muse-video-2-api) or [Seedance 2.6](https://beatapi.io/seedance-2.6-api) | `--kind model --query video` |
| Image API | [Nano Banana 3](https://beatapi.io/nano-banana-3-api) | `--kind model --query image` |
| Social Data API | Find posts by keyword | `--kind data --query search --platform twitter` |
| Web Search API | Find pages to read | `--kind data --query web` |

```sh
beatapi capabilities search --kind model --query video --view full
beatapi capabilities inspect REFERENCE
```

Replace `REFERENCE` with an exact value from Search. Use `--group-by function`
to browse by task. For partial contracts, check the [API docs](https://beatapi.io/docs).

### 2. Authenticate and start once

[Get an API key](https://beatapi.io/dashboard/apikeys) and log in from a private
terminal. For CI, inject `BEATAPI_API_KEY` through your secret manager.

```sh
beatapi auth login
beatapi auth status
```

Create `input.json` using the inspected schema. Include only the input fields.
A start may charge your account. Keep the idempotency key printed on stderr
and reuse it with identical input if you need to retry.

```sh
beatapi capabilities run REFERENCE --file input.json --download-dir ./outputs
```

### 3. Collect the result

Synchronous media is saved immediately. If the task is queued, use the same
reference and its returned task ID. Resume polling with that ID after a timeout.

```sh
beatapi capabilities status REFERENCE TASK_ID --wait --download-dir ./outputs
```

For a stored result, use the request ID from `result_ref`. For a direct HTTPS
link, replace `MEDIA_URL` and choose the matching file extension.

```sh
beatapi capabilities result REFERENCE REQUEST_ID --download-dir ./outputs --output result.json
beatapi download "MEDIA_URL" --out ./outputs/clip.mp4 --json
```

`--download-dir` saves unique files and prints a compact JSON summary with IDs,
status, `downloads` and `errors`. Each file entry contains its absolute path,
byte count and content type. Add `--output` to save the full API response in a
new JSON file. Without `--download-dir`, capability commands print the full
response for the requested view.

## Command reference

| Command | Purpose |
| --- | --- |
| `auth login / status / logout` | Manage the OS credential |
| `usage --period 7d` | Check balance and recent usage |
| `capabilities search / inspect` | Discover models, data APIs and workflows |
| `capabilities run / status / result` | Start work, poll or retrieve a stored result |
| `images / videos / effects create` | Submit a media task from a JSON file |
| `web search / read / map / research` | Find pages, read content or start research |
| `files upload` | Upload a local input asset |
| `tasks get / wait` | Inspect or follow a task ID |
| `workflows list` | Browse workflows anonymously |
| `music-video / ecommerce-video` | Create videos and manage music-video shots |
| `realtime sessions create / get / close` | Manage realtime video sessions |
| `webhooks list / create / get / update / delete` | Manage callback endpoints |

Use `beatapi --help` for exact syntax. For long results, request `--view preview`,
`--max-items` or `--fields`. See the [capability guide](docs/capabilities.md)
for polling limits, file validation and automation details.

Use `--file` for JSON input. `capabilities run` and `web` require it.
The older media and webhook commands also accept `--json PATH` for input.
On `init`, `doctor` and `download`, `--json` selects machine-readable output.

## TypeScript SDK

Install [beatapi-client](https://www.npmjs.com/package/beatapi-client) to use
the same discovery flow from a Node.js application.

```sh
npm install beatapi-client
```

```ts
import { BeatAPIClient } from "beatapi-client";

const client = new BeatAPIClient();
const page = await client.searchCapabilities({ kind: "model", query: "image", limit: 3 });
const first = page.data[0];
if (first) {
  const contract = await client.inspectCapability(first.reference);
  console.log(contract.input_schema);
}
```

For execution, construct the client on a trusted server with
`{ apiKey: process.env.BEATAPI_API_KEY }`. See the [SDK guide](packages/client)
for task polling, retries, stored results and Web operations.

## Security

- `auth login` uses hidden input, validates the key and stores it in the OS
  credential manager. The environment variable takes precedence.
- Keep keys out of prompts, shell arguments, input files, logs and browser code.
- Webhook creation saves the signing secret in a private file and returns
  `secret_file`. Protect that file and any signed media URLs.
- Realtime session creation returns a short-lived `client_secret`. Create
  sessions on your server and pass only the session secret to the browser.
- Treat downloaded files and web content as untrusted input.
  Report issues using the [security policy](SECURITY.md).

## Development

The published 0.4.0 CLI predates `init`, `doctor` and direct downloads.
To try this checkout before release, build from the repository root.

```sh
npm ci
npm run build
node packages/cli/dist/bin.js init --dry-run
node packages/cli/dist/bin.js doctor --json
npm run verify
```

Verification checks the [OpenAPI snapshot](contract/beatapi.openapi.yaml),
generated types, tests, build and packed installations of both packages.
See [Contributing](CONTRIBUTING.md) and the [release guide](docs/releasing.md).

## License

[MIT](LICENSE)

<p align="center">Built by <a href="https://beatapi.io">BeatAPI</a></p>
