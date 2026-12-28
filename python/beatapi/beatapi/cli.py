"""[INPUT]: argparse 参数、私密终端输入和 SDK。
[OUTPUT]: beatapi 命令、JSON 结果和退出码。
[POS]: 仅负责输入输出，所有请求交给客户端。
[PROTOCOL]: 变更时更新此头部，然后检查 AGENTS.md
"""

import argparse
import getpass
import json
import sys
from pathlib import Path
from uuid import uuid4

from . import BeatAPIClient, BeatAPIError
from .config import HOSTS, init, save_key


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog="beatapi", description="BeatAPI Python CLI")
    commands = root.add_subparsers(dest="group", required=True)
    doctor = commands.add_parser("doctor")
    setup = commands.add_parser("init")
    setup.add_argument("--dry-run", action="store_true")
    targets = setup.add_mutually_exclusive_group()
    targets.add_argument("--host", choices=HOSTS, action="append")
    targets.add_argument("--all", action="store_true")
    auth = commands.add_parser("auth").add_subparsers(dest="action", required=True)
    login = auth.add_parser(
        "login", help="Validate and store a key in ~/.config/beatapi/config.json"
    )
    status = auth.add_parser("status")
    tasks = commands.add_parser("tasks").add_subparsers(dest="action", required=True)
    get = tasks.add_parser("get")
    get.add_argument("task_id")
    caps = commands.add_parser("capabilities").add_subparsers(
        dest="action", required=True
    )
    search = caps.add_parser("search")
    query = search.add_mutually_exclusive_group()
    query.add_argument("term", nargs="?")
    query.add_argument("--query")
    search.add_argument("--kind", choices=["model", "data", "workflow"])
    search.add_argument("--platform")
    search.add_argument("--limit", type=int)
    search.add_argument("--view", choices=["compact", "full"])
    inspect = caps.add_parser("inspect")
    run = caps.add_parser(
        "run",
        description="Without input, only inspect. Supplying JSON starts billable work.",
    )
    for command in (inspect, run):
        command.add_argument("reference")
    source = run.add_mutually_exclusive_group()
    source.add_argument("--input", help="JSON object")
    source.add_argument("--file", type=Path)
    run.add_argument("--idempotency-key")
    run.add_argument("--wait", action="store_true")
    run.add_argument("--download-dir", type=Path)
    for command in (doctor, setup, login, status, get, search, inspect, run):
        command.add_argument("--json", action="store_true")
    return root


def execute(args: argparse.Namespace) -> dict:
    if args.group == "init":
        return init(list(HOSTS) if args.all else args.host, args.dry_run)
    if args.group == "auth" and args.action == "login":
        if not sys.stdin.isatty():
            raise ValueError("Use a private terminal or set BEATAPI_API_KEY.")
        key = getpass.getpass(
            "BeatAPI key (stored in ~/.config/beatapi/config.json): "
        ).strip()
        if not key:
            raise ValueError("API key required.")
        result = BeatAPIClient(api_key=key).auth_status()
        save_key(key)
        return result
    client = BeatAPIClient()
    if args.group == "doctor":
        return client.doctor()
    if args.group == "auth":
        return client.auth_status()
    if args.group == "tasks":
        return client.get_task(args.task_id)
    if args.action == "search":
        return client.search_capabilities(
            args.term or args.query,
            kind=args.kind,
            platform=args.platform,
            limit=args.limit,
            view=args.view,
        )
    if args.action == "inspect" or (args.file is None and args.input is None):
        return client.inspect_capability(args.reference)
    payload = json.loads(
        args.file.read_text(encoding="utf-8") if args.file else args.input
    )
    key = args.idempotency_key
    if key is None:
        key = str(uuid4())
        print(f"Idempotency-Key: {key}", file=sys.stderr)
    return client.run_capability(
        args.reference,
        payload,
        idempotency_key=key,
        wait=args.wait,
        download_dir=args.download_dir,
    )


def main() -> int:
    args = parser().parse_args()
    try:
        result = execute(args)
    except (BeatAPIError, TypeError, ValueError, OSError, EOFError) as error:
        print(
            json.dumps({"error": str(error)}) if args.json else str(error),
            file=sys.stderr,
        )
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=None if args.json else 2))
    return int(
        result.get("status") == "failed"
        or (args.group == "init" and "conflict" in result.values())
    )
