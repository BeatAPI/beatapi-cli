# Make a Mars poster with Claude Code and the BeatAPI CLI

Use Claude Code to read [NASA's Mars facts](https://science.nasa.gov/mars/facts/),
check for Phobos and Deimos, and generate a square 1K poster with Nano Banana 3.
The helper saves the PNG in `lab/demo/out/` and keeps the task ID so you can
resume a pending task without submitting another generation. The artwork will vary.

**Step 2 can spend money.** You can finish setup and inspect the files before
deciding whether to run it. Keep the entire working folder private.

## 1. Prepare a private folder

Use macOS with Python 3.9+, Node.js 22.12+, npm/npx, sh, jq and Claude Code
on your PATH. The recording used Node.js 22.22.3 and Claude Code 2.1.346.
Download [mars.py](./mars.py) using GitHub's **Download raw file** button,
review it and put it in a new folder outside any Git checkout. Run each
command below from that folder in a clean terminal.

```sh
python3 -I mars.py setup
```

Setup runs `npx --yes beatapi@0.5.0 init --skip-auth` and
`npx --yes beatapi@0.5.0 doctor --json`. These require network access.
The helper sets a separate home under `lab/` for child processes. The OS
credential store is shared, so doctor may check a stored key. Keep its output
private. Check that `ok`, `skill` and `discovery` are true. A clean profile
can show `auth.status` as `missing` even when discovery works. If setup fails
before you attempt step 2, fix the reported issue and set up a fresh folder.

```sh
(cd lab/demo && ls -d ../.*/skills/beatapi)
```

Expect a skill directory under each of `.claude`, `.codex` and `.cursor`.
The CLI version is pinned, but the remote skill can change. Your usual
editors keep their settings. The Python helper creates `read.json` and
the three shell scripts in `lab/demo/`. This example uses explicit shell
commands with Claude Code's `--bare` mode. It does not rely on skill discovery or MCP.

## 2. Authorize one run

Check [current rates](https://beatapi.io/pricing) and use a funded
[BeatAPI key](https://beatapi.io/dashboard/apikeys) with access to web reads,
Claude Haiku 4.5 and Nano Banana 3. The [1K price](https://beatapi.io/nano-banana-3-api)
for `nano-banana-3` is a token-based estimate. Claude and the web read
are billed separately. Claude's `--max-budget-usd 0.15` applies only to its
own session. It cannot cap the total cost of the workflow.

Use a fresh shell without inherited provider settings. Enter **only the BeatAPI
key** at the hidden prompt. Never paste keys into commands, files or chat.
The helper passes the same key to the CLI at `https://api.beatapi.io`
and to Claude Code at `https://direct.beatapi.io` using `ANTHROPIC_API_KEY`.
Do not use an Anthropic key.

```sh
(cd lab/demo && sh claude.sh "Read NASA Mars facts. Use its moons in a 1K poster. Save it to ./out.")
```

Claude is asked to run `sh read.sh` then `sh render.sh`. The first runs
`web read --file read.json` and checks the returned text for both names
already supplied in the query. The second inserts them into the prompt,
runs `capabilities run model:nano-banana-3 --file image.json --download-dir ./out`
and polls queued work. Each launcher has a one-use guard.

**Never repeat step 2 to recover from an error.** Even if Claude exits
with an error, keep this folder and check the saved state first.

## 3. Check the task and download

```sh
python3 -I mars.py state
```

This reads local files without a key. It shows the last saved status, which
may be older than the server's current status.

| What you see | What to do |
| --- | --- |
| `queued` or `processing` | Resume below using the same folder and key. |
| `succeeded` followed by a PNG path | Skip resume. Inspect the prompt and poster below. |
| `succeeded` but the file check fails | Recover the original download in your dashboard. You can still look up usage. |
| No saved task, invalid or conflicting IDs, failed or unknown status | Stop and inspect the original activity in your dashboard before taking further action. |

Only for pending work, run the following command and then check `state` again.

```sh
python3 -I mars.py resume
```

The helper checks `start.json` and any `finish.json` in `lab/demo/`. It requires
matching task IDs and never substitutes a `request_id`. It calls
`capabilities status model:nano-banana-3 TASK_ID --wait --interval 5000 --attempts 20 --download-dir ./out`.
The CLI can exit 1 at the wait limit with a valid pending summary.
In that case `resume` saves the status and exits 75. You can repeat this
bounded wait while the saved status is pending.

After success, inspect the image prompt and open the file.

```sh
jq -r .prompt lab/demo/image.json
python3 -I mars.py view
```

Look for `Deimos,Phobos` in the prompt. The helper checks the saved path and
PNG signature before opening the file on macOS. Inspect the image yourself
to see whether both moons appear.

## 4. Check the image charge

The download summary omits usage. After remote success, look up the
original task using the same key.

```sh
python3 -I mars.py cost && jq -M .usage lab/demo/cost.json
```

The helper clears the previous usage file and calls `tasks get TASK_ID`.
It checks the returned task's `id` and success status, then saves only numeric
credit fields. Conflicting IDs lock the project. If verification fails, check
your dashboard.

Use **`credits_settled`** for the amount settled after success. The
[API contract](../../contract/beatapi.openapi.yaml) expresses these fields in
USD. `credits_reserved` is the reservation, `credits_charged` is the amount
charged at acceptance, and `credits_refunded` records refunds. If settlement
is missing, check the dashboard instead of assuming a zero charge.
