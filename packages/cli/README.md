# beatapi · AI Agent CLI

Discover AI models and data APIs, run a task and save the finished media
from your terminal, Claude Code, Cursor, Codex CLI, OpenCode or Hermes.

<p align="center">
  <a href="https://beatapi.io">Website</a> ·
  <a href="https://beatapi.io/docs">Docs</a> ·
  <a href="https://beatapi.io/dashboard/apikeys">Get API Key</a> ·
  <a href="https://beatapi.io/SKILL.md">Agent SKILL.md</a>
</p>

## Try it without a key

Use Node.js 20.19+ on the 20.x line or 22.12+. Install globally for the
short `beatapi` command, or use `npx beatapi` for every step.

```sh
npx beatapi init
npx beatapi doctor
npx beatapi capabilities search --query image --limit 3
```

Reload your agent after setup. To choose hosts, preview the paths and
then remove `--dry-run` to install.

```sh
npx beatapi init --host claude,codex --host cursor --dry-run --json
```

`init` preserves existing files. Use `--all` for every supported location,
`--skill-source bundled` for offline setup or `--skip-auth` to skip credential
lookup. `doctor --json` checks anonymous discovery and skill availability.
If you have a key, it also checks your balance.

## Generate and save media

```sh
npm install --global beatapi
beatapi capabilities inspect REFERENCE
```

Copy `REFERENCE` from Search. Inspect the model's price and required fields,
then prepare `input.json` using that schema. For example, explore
[Nano Banana 3](https://beatapi.io/nano-banana-3-api) for images or
[Muse Video 2](https://beatapi.io/muse-video-2-api) and
[Seedance 2.6](https://beatapi.io/seedance-2.6-api) for video.

[Get an API key](https://beatapi.io/dashboard/apikeys). Use hidden login
in a trusted terminal or supply `BEATAPI_API_KEY` through a secret manager.
Starts can cost money. Reuse the same input and idempotency key on retry.

```sh
beatapi auth login
beatapi capabilities run REFERENCE --file input.json --download-dir ./outputs
```

For queued work, poll the returned task ID. For a stored result, use the
request ID from `result_ref`. Choose the command for your response.

```sh
beatapi capabilities status REFERENCE TASK_ID --wait --download-dir ./outputs
beatapi capabilities result REFERENCE REQUEST_ID --download-dir ./outputs
```

The download summary lists local paths, byte counts and content types.
Add `--output new-file.json` to keep the full response. To save an existing
HTTPS link, replace `MEDIA_URL` and match the file extension to the media.

```sh
beatapi download "MEDIA_URL" --out ./outputs/video.mp4 --json
```

Use `--force` only when you intend to replace an existing file.

## Data APIs and automation

```sh
beatapi capabilities search --kind data --query search --platform twitter
beatapi capabilities search --kind data --query web --group-by function
beatapi web search --file search.json
```

Use `--file` for input to `capabilities run` and `web`. For `init`, `doctor`
and `download`, `--json` selects JSON output. Progress goes to stderr.

Never paste a key in chat or pass it as a command argument. Keep signed
URLs, webhook secret files and realtime session secrets out of logs.

Run `beatapi --help` for all commands or see the
[capability guide](https://github.com/BeatAPI/beatapi-cli/blob/main/docs/capabilities.md).

<p align="center">Built by <a href="https://beatapi.io">BeatAPI</a></p>
