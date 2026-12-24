import { writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import {
  type BeatAPIClient,
  PENDING_STATUSES,
  ACTIONABLE_OR_TERMINAL_STATUSES,
  type CapabilityKind,
  type CapabilitySearchInput,
  type CapabilityView,
} from "beatapi-client";
import { parseOptions, readJsonObject, text } from "./input.js";
import { downloadOutputs } from "./download.js";

const viewOptions = { view: text, "max-items": text, fields: text, "download-dir": text };
const commands = {
  search: {
    query: text,
    kind: text,
    platform: text,
    limit: text,
    cursor: text,
    view: text,
    "group-by": text,
  },
  inspect: {},
  run: { ...viewOptions, file: text, "idempotency-key": text },
  result: viewOptions,
  status: { ...viewOptions, wait: { type: "boolean" }, interval: text, attempts: text },
} as const;

export async function runCapabilities(
  args: string[],
  client: BeatAPIClient,
  stdout: (s: string) => void,
  stderr: (s: string) => void,
  request: typeof fetch = fetch,
): Promise<number> {
  const [action, ...rest] = args;
  if (!action || !Object.hasOwn(commands, action))
    throw Error("Use capabilities search, inspect, run, status or result.");
  const { values, positionals: positional } = parseOptions(
    rest,
    { ...commands[action as keyof typeof commands], output: text },
    true,
  );
  type TextFlag = keyof typeof commands.search | keyof typeof commands.run
    | "output" | "interval" | "attempts";
  const flags = values as Partial<Record<TextFlag, string>> & { wait?: boolean };
  const expected =
    action === "search" ? 0 : ["status", "result"].includes(action) ? 2 : 1;
  if (positional.length !== expected)
    throw Error("Expected " + expected + " positional argument(s) for " + action + ".");
  const emit = async (value: unknown) => {
    const dir = flags["download-dir"];
    const summary = dir
      ? await downloadOutputs(value as Record<string, unknown>, dir, request)
      : undefined;
    const path = flags.output;
    const text = JSON.stringify(summary ?? value, null, 2) + "\n";
    stdout(text);
    if (path)
      await writeFile(path, summary ? JSON.stringify(value, null, 2) + "\n" : text, {
        flag: "wx",
        mode: 0o600,
      });
    if (summary?.errors.length)
      throw Error("Some downloads failed. Use the original task or request ID to retry.");
  };
  if (action === "search") {
    const { kind, query, platform, cursor, view, limit, "group-by": group } = flags;
    if (kind && !["model", "data", "workflow"].includes(kind))
      throw Error("kind must be model, data or workflow.");
    if (view !== undefined && view !== "compact" && view !== "full")
      throw Error("search view must be compact or full.");
    if (group !== undefined && group !== "function")
      throw Error("group-by must be function.");
    const input: CapabilitySearchInput = {};
    if (kind) input.kind = kind as CapabilityKind;
    if (query) input.query = query;
    if (platform) input.platform = platform;
    if (cursor) input.cursor = cursor;
    if (view) input.view = view;
    if (group) input.group_by = group;
    if (limit) input.limit = Number(limit);
    await emit(await client.searchCapabilities(input));
    return 0;
  }
  if (action === "inspect") {
    const contract = await client.inspectCapability(positional[0]!);
    if (
      contract.readiness === "listed" ||
      (!contract.readiness && contract.validation?.state !== "verified")
    )
      stderr(
        "Inspect contract is " +
          (contract.validation?.state ?? "unknown") +
          "; consult official API documentation for missing parameters before running.\n",
      );
    await emit(contract);
    return 0;
  }
  const view: CapabilityView = {};
  if (flags.view) {
    const value = flags.view;
    if (!["full", "preview"].includes(value))
      throw Error("view must be full or preview.");
    view.view = value as "full" | "preview";
  }
  if (flags["max-items"]) {
    const value = Number(flags["max-items"]);
    if (!Number.isInteger(value) || value < 1 || value > 50)
      throw Error("max-items must be 1-50.");
    view.max_items = value;
  }
  if (flags.fields) {
    const value: unknown = JSON.parse(flags.fields);
    if (!Array.isArray(value) || !value.every((field) => typeof field === "string"))
      throw Error("fields must be a JSON array of field paths.");
    view.fields = value;
  }
  if (action === "result") {
    await emit(await client.getCapabilityResult(positional[0]!, positional[1]!, view));
    return 0;
  }
  if (action === "run") {
    const input = await readJsonObject(flags.file);
    const key = flags["idempotency-key"] ?? randomUUID();
    stderr(
      "Idempotency key: " +
        key +
        " — reuse it and the same input if retrying this task.\n",
    );
    await emit(
      await client.runCapability(positional[0]!, input, { idempotencyKey: key, ...view }),
    );
    return 0;
  }
  const waiting = flags.wait;
  const attempts = Number(flags.attempts ?? 120),
    interval = Number(flags.interval ?? 5000);
  if (
    !Number.isInteger(attempts) ||
    attempts < 1 ||
    attempts > 1200 ||
    !Number.isInteger(interval) ||
    interval < 1000 ||
    interval > 60000
  )
    throw Error("attempts must be 1-1200; interval must be 1000-60000 milliseconds.");
  if (!waiting && (flags.attempts || flags.interval))
    throw Error("--attempts and --interval require --wait.");
  let result: Record<string, unknown> = {};
  for (let i = 0; i < (waiting ? attempts : 1); i++) {
    result = await client.getCapabilityStatus(positional[0]!, positional[1]!, view);
    if (!waiting || !PENDING_STATUSES.has(String(result.status))) {
      await emit(result);
      if (result.status === "failed") return 1;
      if (waiting && !ACTIONABLE_OR_TERMINAL_STATUSES.has(String(result.status))) {
        stderr("Unknown task state; stopped polling.\n");
        return 1;
      }
      return 0;
    }
    stderr("Task " + positional[1] + ": " + String(result.status) + "\n");
    if (i + 1 < attempts) await new Promise((resolve) => setTimeout(resolve, interval));
  }
  await emit(result);
  stderr(
    "Wait limit reached; resume status lookup with the same task ID. Do not restart.\n",
  );
  return 1;
}
