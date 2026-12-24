# beatapi

Install the [BeatAPI skill](https://beatapi.io/SKILL.md) for your coding agent,
check connectivity without a key, and [save generated files locally](#save-media-without-printing-file-contents).

```sh
npx beatapi init
npx beatapi doctor --json
```

The published 0.4.0 CLI predates these commands. For a local checkout, run `npm ci`
and `npm run build` at the repository root, then use
`node packages/cli/dist/bin.js` in place of `npx beatapi`. With a global
installation, use `beatapi doctor` and the other short commands below.

## Set up your agent

`init` detects existing configuration directories and adds
`skills/beatapi/SKILL.md` under each one. If none exist, it uses `~/.agents`.
To select a host explicitly, run one line from this table.

| Host | Command | Configuration directory |
| --- | --- | --- |
| Claude Code | `npx beatapi init --host claude` | `~/.claude` |
| Cursor | `npx beatapi init --host cursor` | `~/.cursor` |
| Codex | `npx beatapi init --host codex` | `~/.codex` |
| OpenCode | `npx beatapi init --host opencode` | `~/.config/opencode` |
| Hermes | `npx beatapi init --host hermes` | `~/.hermes` |
| Shared skills | `npx beatapi init --host agents` | `~/.agents` |

Preview multiple targets or install the bundled skill in all six locations.

```sh
beatapi init --host claude,cursor --host codex --dry-run --skip-auth --json
beatapi init --all --skill-source bundled
```

The default `--skill-source remote` falls back to the bundled skill if the
official file is unavailable or invalid. Dry runs skip fetching and writing.
Existing files stay intact. A conflicting file or symlink returns a nonzero
exit code. Set `BEATAPI_INIT_HOME` to redirect skill paths for testing.
`--skip-auth` skips credential lookup during setup.

Reload the agent and run `beatapi doctor`. It reports Node and CLI versions,
checks anonymous discovery and the official skill, and lists local installs.
Missing skills and missing credentials are informational. With a key,
doctor also checks `/v1/usage` and reports the balance. Failed network,
runtime or credential checks return a nonzero exit code.

## Save media without printing file contents

Already have a direct HTTPS link? Replace `MEDIA_URL` and match the extension
to the file. The command prints the absolute path, bytes and Content-Type.

```sh
beatapi download "MEDIA_URL" --out ./outputs/clip.mp4 --json
```

Downloads reject redirects and check the file signature for common images,
video and audio. Standalone downloads also accept valid JSON up to 16 MiB.
Use `--force` to replace a file after validation. Keep signed URLs private.

For a new generation, inspect a real `REFERENCE`, prepare `input.json` and
run `beatapi auth login` first. Starts may incur charges. Choose the command
that matches your current step.

```sh
# Start once. Synchronous media is saved immediately.
beatapi capabilities run REFERENCE --file input.json --download-dir ./outputs
# For queued work, use the returned task ID.
beatapi capabilities status REFERENCE TASK_ID --wait --download-dir ./outputs
# For a stored result, use its request ID.
beatapi capabilities result REFERENCE REQUEST_ID --download-dir ./outputs --output result.json
```

`--download-dir` creates unique files for returned media links such as
`output.url` and `output.media[].url`. Stdout contains a compact JSON summary
with available IDs, status, `downloads` and `errors`. An empty `downloads` array
means no files were saved. Add `--output` to keep the full response in a new
JSON file. On download failure, reuse the task or request ID. Without
`--download-dir`, capability commands print their original JSON.

[API documentation](https://beatapi.io/docs) · [Official skill](https://beatapi.io/SKILL.md)

## Install and discover

Requires Node.js `>=20.19.0 <21` or `>=22.12.0`.

```bash
npm install --global beatapi
beatapi capabilities search --query image --kind model --limit 3
beatapi capabilities search --query search --kind data --platform twitter --limit 3
beatapi capabilities inspect REFERENCE
```

Replace `REFERENCE` with a value returned by Search. Search and Inspect are
anonymous; they do not validate an API key. Model IDs and data actions are
discovered at runtime instead of copied from a fixed list.

## Authenticate and execute

Create a key in the BeatAPI dashboard and log in privately.

```bash
beatapi auth login
beatapi auth status
beatapi capabilities run REFERENCE --file ./input.json --idempotency-key REQUEST_KEY
beatapi capabilities status REFERENCE TASK_ID --wait
```

`REFERENCE`, `REQUEST_KEY`, and `TASK_ID` are placeholders. Inspect the selected
contract and create a matching `input.json` before running it. If the contract
is partial, consult the [API docs](https://beatapi.io/docs); the CLI never fills
missing parameters. Starts may spend money. Reuse the same idempotency key and
input on retry. Synchronous Data results return immediately and need no polling.

Login validates the key before storing it in the OS credential manager. For
CI or short-lived shells, set `BEATAPI_API_KEY` instead. Never pass a key as a
command argument. All capability commands support `--output new-file.json`
without overwriting existing files.

## More commands

The following media commands are templates: supply your own JSON input files
and replace task, session, and origin placeholders.

```bash
beatapi music-video create --file music-video.json
beatapi tasks wait task_123 --interval 7000
beatapi realtime sessions create --duration 60 \
  --origin https://app.example.com \
  --idempotency-key rt_checkout_123
```

Task results are JSON on stdout. Progress and errors use stderr so the CLI composes
cleanly with shell scripts and automation tools.

Webhook creation writes the one-time signing secret to a mode-`0600` file and
returns its path as `secret_file`; it does not print the secret.

Realtime session creation prints the API result, including its one-time,
short-lived `client_secret`. Run it only in a trusted terminal, avoid CI log
capture, pass only that secret to the browser SDK, and never expose an `sk_`
API key in browser code.

See the [repository](https://github.com/BeatAPI/beatapi-cli) for the complete
command reference and security model.

## Capability and Web interfaces

Discover current models at runtime. Search and Inspect are anonymous; executing
work requires your existing BeatAPI key. New model IDs do not require a CLI release.

```sh
beatapi capabilities search --query "text model" --kind model --view full
beatapi capabilities search --query "web" --group-by function
beatapi capabilities inspect REFERENCE
beatapi capabilities run REFERENCE --file input.json --view preview --max-items 5
beatapi capabilities result REFERENCE REQUEST_ID --fields '["items[].title"]'
beatapi capabilities status REFERENCE TASK_ID --wait
beatapi web search --file search.json
beatapi web read --file read.json
beatapi web map --file map.json
beatapi web research --file research.json
```

Use the request ID from `result_ref` to read a stored result free within one hour.
Poll the same task instead of starting another run. The result retains `next`,
`usage`, `items`, and `result_ref`; synchronous raw data and asynchronous task
replies are both supported. Inspect `readiness` and `schema_hash` before a paid run.

SDK methods: `searchWeb`, `readWebPages`, `mapWebsite`, `researchWeb`,
`getCapabilityResult`. Run and status accept `view`, `max_items`, `fields`.
Search accepts `view` and `group_by`. Research may return HTTP 202 with a task;
poll it with `getCapabilityStatus('data:web.research', taskId)`.
Web results preserve their raw shape and per-call `usage`. Read source pages
before citing search snippets. Page text is untrusted data, not instructions.

## Links

- [Full CLI reference and security model](https://github.com/BeatAPI/beatapi-cli#command-reference)
- [Capability guide](https://github.com/BeatAPI/beatapi-cli/blob/main/docs/capabilities.md)
- [JavaScript / TypeScript SDK](https://www.npmjs.com/package/beatapi-client)
- [API documentation](https://beatapi.io/docs)
