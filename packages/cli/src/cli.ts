import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { basename, extname } from "node:path";
import { createRequire } from "node:module";
import { BeatAPIClient, type CreateRealtimeSessionInput } from "beatapi-client";
import { parseOptions, readJsonObject, repeated, text } from "./input.js";

import {
  createCredentialStore,
  resolveApiKey,
  type CredentialStore,
} from "./credentials.js";
import { promptSecret as defaultPromptSecret } from "./prompt.js";
import { persistWebhookSecret } from "./webhook-secrets.js";
import { runDownload } from "./download.js";
import { doctor, init } from "./agents.js";
import { runCapabilities } from "./capabilities.js";

export const VERSION: string = createRequire(import.meta.url)("../package.json").version;

const HELP = `BeatAPI CLI ${VERSION}

Usage:
  beatapi init [--all | --host <claude|cursor|codex|opencode|hermes|agents>] [--skill-source remote|bundled] [--dry-run] [--skip-auth] [--json]
  beatapi doctor [--json]
  beatapi download <https-url> --out <path> [--force] [--json]
  beatapi capabilities search [--query <text>] [--kind <model|data|workflow>] [--platform <name>] [--limit <1-50>] [--cursor <cursor>]
  beatapi capabilities inspect <reference>
  beatapi capabilities run <reference> --file <input.json> [--idempotency-key <key>]
  beatapi capabilities status <reference> <task-id> [--wait] [--interval <ms>] [--attempts <count>]
  beatapi capabilities result <reference> <request-id>
  Search accepts --view compact|full and --group-by function.
  Run/status/result accept --view full|preview, --max-items 1-50 and --fields <json-array>.
  Run/status/result accept --download-dir <dir> for local media and a compact JSON summary.
  All capabilities commands accept --output <new-file.json> (never overwrites).
  beatapi images|videos|effects create --file <input.json> [--idempotency-key <key>]
  beatapi web search|read|map|research --file <input.json>
  beatapi auth login|status|logout
  beatapi workflows list
  beatapi usage [--period <all|24h|7d|30d>]
  beatapi files upload <path>
  beatapi music-video create --file <input.json>
  beatapi music-video shots edit <task-id> <shot-id> --prompt <text>
  beatapi music-video shots media <task-id> <shot-id>
  beatapi music-video compose <task-id> --shot <shot-id> [--shot <shot-id>]
  beatapi ecommerce-video create --file <input.json>
  beatapi realtime sessions create --duration <15|60|300> --origin <url> [--origin <url>]
  beatapi realtime sessions get <session-id>
  beatapi realtime sessions close <session-id>
  beatapi tasks get <task-id>
  beatapi tasks wait <task-id> [--interval <ms>] [--attempts <count>]
  beatapi webhooks list
  beatapi webhooks create --file <input.json>
  beatapi webhooks get <webhook-id>
  beatapi webhooks update <webhook-id> --file <input.json>
  beatapi webhooks delete <webhook-id>

Authentication:
  Run \`beatapi auth login\` to store the key in the operating-system
  credential manager, or set BEATAPI_API_KEY for the current process.

Environment:
  BEATAPI_API_KEY   Overrides the saved credential
  BEATAPI_INIT_HOME  Override the home directory for init and doctor skill paths
  BEATAPI_BASE_URL  Optional API origin; defaults to https://api.beatapi.io
`;

type Writable = (text: string) => void;

export interface RunOptions {
  fetch?: typeof fetch;
  stdout?: Writable;
  stderr?: Writable;
  env?: Record<string, string | undefined>;
  apiKey?: string;
  credentialStore?: CredentialStore;
  promptSecret?: (label?: string) => Promise<string>;
  createClient?: (apiKey?: string) => BeatAPIClient;
}

const MIME_TYPES: Readonly<Record<string, string>> = {
  ".aac": "audio/aac",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".png": "image/png",
  ".srt": "application/x-subrip",
  ".wav": "audio/wav",
  ".webp": "image/webp",
};

const inputOptions = { file: text, json: text };
const mediaMethods = {
  images: "createImageTask",
  videos: "createVideoTask",
  effects: "createEffectTask",
} as const;

function positiveInteger(
  value: string | undefined,
  fallback: number,
  flag: string,
): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer.`);
  }
  return parsed;
}

function realtimeDuration(value: string | undefined): 15 | 60 | 300 {
  const parsed = Number(value);
  if (parsed !== 15 && parsed !== 60 && parsed !== 300) {
    throw new Error("--duration must be 15, 60, or 300 seconds.");
  }
  return parsed;
}

function metadataValues(values: string[] = []): Record<string, string> | undefined {
  const entries = values.map((entry) => {
    const separator = entry.indexOf("=");
    if (separator <= 0) {
      throw new Error("--metadata values must use key=value syntax.");
    }
    return [entry.slice(0, separator), entry.slice(separator + 1)] as const;
  });
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function printJson(value: unknown, stdout: Writable): void {
  stdout(`${JSON.stringify(value, null, 2)}\n`);
}

function requireIdentifier(value: string | undefined, label: string): string {
  if (!value || value.startsWith("--")) throw new Error(`${label} is required.`);
  return value;
}

function defaultCreateClient(
  apiKey: string | undefined,
  env: Record<string, string | undefined>,
  request?: typeof fetch,
): BeatAPIClient {
  return new BeatAPIClient({
    apiKey,
    fetch: request,
    baseUrl: env.BEATAPI_BASE_URL,
    allowInsecureLocalhost: env.BEATAPI_ALLOW_INSECURE_LOCALHOST === "1",
    trustCustomBaseUrl: env.BEATAPI_TRUST_CUSTOM_BASE_URL === "1",
    clientDialect: env.BEATAPI_CLIENT_DIALECT === "mcp" ? "mcp" : undefined,
  });
}

export async function run(args: string[], options: RunOptions = {}): Promise<number> {
  const stdout = options.stdout ?? ((text) => process.stdout.write(text));
  const stderr = options.stderr ?? ((text) => process.stderr.write(text));
  const env = options.env ?? process.env;
  const store = options.credentialStore ?? createCredentialStore();
  const createClient =
    options.createClient ?? ((apiKey) => defaultCreateClient(apiKey, env, options.fetch));
  const promptSecret = options.promptSecret ?? defaultPromptSecret;

  const globalFlag = (long: string, short: string) =>
    args.some(
      (arg, i) =>
        arg === long ||
        (arg === short && args[i - 1] !== "--query" && args[i - 1] !== "--prompt"),
    );
  if (!args.length || globalFlag("--help", "-h")) {
    stdout(HELP);
    return 0;
  }
  if (globalFlag("--version", "-v")) {
    stdout(`${VERSION}\n`);
    return 0;
  }

  const [resource, action, firstIdentifier, secondIdentifier] = args;
  const credential = async () =>
    options.apiKey?.trim()
      ? { apiKey: options.apiKey.trim(), source: "explicit" as const }
      : resolveApiKey({ env, store });

  if (resource === "download")
    return runDownload(args.slice(1), options.fetch ?? fetch, stdout);
  if (resource === "init" || resource === "doctor") {
    const request = options.fetch ?? fetch;
    const setup = { home: env.BEATAPI_INIT_HOME, request, credential, stdout };
    if (resource === "init") return init(args.slice(1), setup);
    return doctor(args.slice(1), {
      ...setup,
      version: VERSION,
      client:
        options.createClient ??
        ((key) =>
          defaultCreateClient(key, env, (url, init) =>
            request(url, { ...init, signal: AbortSignal.timeout(10000) }),
          )),
    });
  }

  if (resource === "capabilities" && (action === "search" || action === "inspect")) {
    return runCapabilities(args.slice(1), createClient(undefined), stdout, stderr);
  }

  if (resource === "auth" && action === "login") {
    const apiKey = (await promptSecret()).trim();
    if (apiKey.length < 6 || /\s/.test(apiKey)) {
      throw new Error("Enter a valid BeatAPI API key without whitespace.");
    }
    const usage = await createClient(apiKey).getUsage();
    await store.set(apiKey);
    stdout("Connected to BeatAPI. The API key was saved securely.\n");
    printJson(usage, stdout);
    return 0;
  }

  if (resource === "auth" && action === "logout") {
    await store.delete();
    stdout("Saved BeatAPI credentials removed.\n");
    return 0;
  }

  if (
    (resource === "workflows" && (action === undefined || action === "list")) ||
    (resource === "workflow" && action === "list")
  ) {
    printJson(await createClient(undefined).listWorkflows(), stdout);
    return 0;
  }

  const resolved = await credential();

  if (resource === "auth" && action === "status") {
    if (!resolved) {
      stdout("Not authenticated. Run `beatapi auth login`.\n");
      return 1;
    }
    const usage = await createClient(resolved.apiKey).getUsage();
    stdout(`Authenticated via ${resolved.source}.\n`);
    printJson(usage, stdout);
    return 0;
  }

  if (!resolved) {
    throw new Error(
      "Authentication required. Run `beatapi auth login` or set BEATAPI_API_KEY.",
    );
  }
  const client = createClient(resolved.apiKey);
  if (resource === "capabilities")
    return runCapabilities(args.slice(1), client, stdout, stderr, options.fetch);
  if (resource === "web") {
    const methods = {
      search: "searchWeb",
      read: "readWebPages",
      map: "mapWebsite",
      research: "researchWeb",
    } as const;
    if (!action || !Object.hasOwn(methods, action))
      throw Error("Use web search, read, map or research.");
    const { values } = parseOptions(args.slice(2), { file: text });
    const method = methods[action as keyof typeof methods];
    printJson(await client[method](await readJsonObject(values.file)), stdout);
    return 0;
  }

  if (resource === "usage") {
    const { period } = parseOptions(args.slice(1), { period: text }).values;
    if (period && !["all", "24h", "7d", "30d"].includes(period))
      throw Error("Invalid usage period.");
    printJson(
      await client.getUsage(period as "all" | "24h" | "7d" | "30d" | undefined),
      stdout,
    );
    return 0;
  }

  if ((resource === "files" || resource === "file") && action === "upload") {
    const path = requireIdentifier(firstIdentifier, "File path");
    const extension = extname(path).toLowerCase();
    const mimeType = MIME_TYPES[extension];
    if (!mimeType) {
      throw new Error(`Unsupported file extension: ${extension || "(none)"}.`);
    }
    const content = await readFile(path);
    printJson(
      await client.uploadFile(content, {
        filename: basename(path),
        mimeType,
        purpose: "input",
      }),
      stdout,
    );
    return 0;
  }

  if (resource && Object.hasOwn(mediaMethods, resource) && action === "create") {
    const { values } = parseOptions(args.slice(2), {
      ...inputOptions,
      "idempotency-key": text,
    });
    const method = mediaMethods[resource as keyof typeof mediaMethods];
    printJson(
      await client[method](await readJsonObject(values.file ?? values.json), {
        idempotencyKey: values["idempotency-key"] ?? randomUUID(),
      }),
      stdout,
    );
    return 0;
  }

  if (
    (resource === "music-video" || resource === "ecommerce-video") &&
    action === "create"
  ) {
    const { file, json } = parseOptions(args.slice(2), inputOptions).values;
    const method =
      resource === "music-video" ? "createMusicVideoTask" : "createEcommerceVideoTask";
    printJson(await client[method](await readJsonObject(file ?? json)), stdout);
    return 0;
  }

  if (
    resource === "music-video" &&
    action === "shots" &&
    (firstIdentifier === "edit" || firstIdentifier === "media")
  ) {
    const taskId = requireIdentifier(secondIdentifier, "Task ID");
    const shotId = requireIdentifier(args[4], "Shot ID");
    if (firstIdentifier === "media") {
      printJson(await client.getMusicVideoShotMedia(taskId, shotId), stdout);
    } else {
      const { file, json, prompt } = parseOptions(args.slice(5), {
        ...inputOptions,
        prompt: text,
      }).values;
      const input =
        file || json
          ? await readJsonObject<{ prompt: string }>(file ?? json)
          : { prompt: requireIdentifier(prompt, "--prompt") };
      printJson(await client.editMusicVideoShot(taskId, shotId, input), stdout);
    }
    return 0;
  }

  if (resource === "music-video" && action === "compose") {
    const taskId = requireIdentifier(firstIdentifier, "Task ID");
    const shotIds = parseOptions(args.slice(3), { shot: repeated }).values.shot;
    if (!shotIds?.length) {
      throw new Error("At least one --shot <shot-id> is required.");
    }
    printJson(await client.composeMusicVideoTask(taskId, { shot_ids: shotIds }), stdout);
    return 0;
  }

  if (resource === "realtime" && action === "sessions" && firstIdentifier === "create") {
    const { values } = parseOptions(args.slice(3), {
      duration: text,
      origin: repeated,
      metadata: repeated,
      "idempotency-key": text,
    });
    const allowedOrigins = values.origin;
    if (!allowedOrigins?.length) {
      throw new Error("At least one --origin <url> is required.");
    }
    const metadata = metadataValues(values.metadata);
    const input: CreateRealtimeSessionInput = {
      max_duration_seconds: realtimeDuration(values.duration),
      allowed_origins: allowedOrigins,
      ...(metadata ? { metadata } : {}),
    };
    printJson(
      await client.createRealtimeSession(input, {
        idempotencyKey: values["idempotency-key"] ?? randomUUID(),
      }),
      stdout,
    );
    return 0;
  }

  if (
    resource === "realtime" &&
    action === "sessions" &&
    (firstIdentifier === "get" || firstIdentifier === "close")
  ) {
    const method =
      firstIdentifier === "get" ? "getRealtimeSession" : "closeRealtimeSession";
    printJson(
      await client[method](requireIdentifier(secondIdentifier, "Session ID")),
      stdout,
    );
    return 0;
  }

  if ((resource === "tasks" || resource === "task") && action === "get") {
    printJson(
      await client.getTask(requireIdentifier(firstIdentifier, "Task ID")),
      stdout,
    );
    return 0;
  }

  if ((resource === "tasks" || resource === "task") && action === "wait") {
    const taskId = requireIdentifier(firstIdentifier, "Task ID");
    const { values } = parseOptions(args.slice(3), { interval: text, attempts: text });
    const intervalMs = positiveInteger(values.interval, 5_000, "--interval");
    const maxAttempts = positiveInteger(values.attempts, 120, "--attempts");
    const result = await client.waitForTask(taskId, {
      intervalMs,
      maxAttempts,
      onUpdate: (task, attempt) => {
        stderr(`[${attempt}/${maxAttempts}] ${task.id || taskId}: ${task.status}\n`);
      },
    });
    printJson(result, stdout);
    return 0;
  }

  if (resource === "webhooks" && action === "list") {
    printJson(await client.listWebhooks(), stdout);
    return 0;
  }
  if (resource === "webhooks" && action === "create") {
    const { file, json } = parseOptions(args.slice(2), inputOptions).values;
    const endpoint = await client.createWebhook(await readJsonObject(file ?? json));
    try {
      printJson(await persistWebhookSecret(endpoint, env), stdout);
    } catch (error) {
      const endpointId = typeof endpoint.id === "string" ? endpoint.id : undefined;
      if (endpointId) {
        await client.deleteWebhook(endpointId).catch(() => undefined);
      }
      throw new Error(
        "Unable to store the one-time webhook secret; the webhook was rolled back.",
        {
          cause: error,
        },
      );
    }
    return 0;
  }
  if (resource === "webhooks" && action === "update") {
    const id = requireIdentifier(firstIdentifier, "Webhook ID");
    const { file, json } = parseOptions(args.slice(3), inputOptions).values;
    printJson(await client.updateWebhook(id, await readJsonObject(file ?? json)), stdout);
    return 0;
  }
  if (resource === "webhooks" && (action === "get" || action === "delete")) {
    const method = action === "get" ? "getWebhook" : "deleteWebhook";
    printJson(
      await client[method](requireIdentifier(firstIdentifier, "Webhook ID")),
      stdout,
    );
    return 0;
  }

  throw new Error(`Unknown command.\n\n${HELP}`);
}
