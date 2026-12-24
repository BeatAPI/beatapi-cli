import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  rename,
  rm,
} from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";

import { PENDING_STATUSES } from "beatapi-client";

const types = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["image/avif", "avif"],
  ["video/mp4", "mp4"],
  ["video/webm", "webm"],
  ["video/quicktime", "mov"],
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/ogg", "ogg"],
  ["audio/aac", "aac"],
  ["audio/flac", "flac"],
  ["audio/mp4", "m4a"],
  ["audio/webm", "webm"],
  ["application/json", "json"],
]);

const extensions = new Set(types.values());

function extension(path: string) {
  const ext = extname(path).slice(1).toLowerCase();
  return ext === "jpeg" ? "jpg" : ext;
}

function validHeader(head: Buffer, ext: string) {
  const starts = (s: string, offset = 0) =>
    head.toString("latin1", offset, offset + s.length) === s;
  switch (ext) {
    case "png":
      return starts("\x89PNG\r\n\x1a\n");
    case "jpg":
      return starts("\xff\xd8\xff");
    case "gif":
      return starts("GIF87a") || starts("GIF89a");
    case "webp":
      return starts("RIFF") && starts("WEBP", 8);
    case "wav":
      return starts("RIFF") && starts("WAVE", 8);
    case "mp3":
      return starts("ID3") || (head[0] === 255 && (head[1]! & 224) === 224);
    case "aac":
      return head[0] === 255 && (head[1]! & 240) === 240;
    case "ogg":
      return starts("OggS");
    case "flac":
      return starts("fLaC");
    case "webm":
      return starts("\x1a\x45\xdf\xa3");
    case "mov":
      return starts("moov", 4) || starts("mdat", 4) || starts("ftyp", 4);
    case "mp4":
    case "m4a":
    case "avif":
      return starts("ftyp", 4);
    default:
      return false;
  }
}

async function validateFile(path: string, ext: string, headers: Headers) {
  const file = await open(path);
  try {
    const { size } = await file.stat();
    const length = headers.get("content-length");
    if (
      !size ||
      (length && !headers.has("content-encoding") && Number(length) !== size)
    )
      throw Error("Empty or incomplete download.");
    if (ext === "json") {
      if (size > 16 * 1024 * 1024)
        throw Error("JSON exceeds the 16 MiB validation limit.");
      try {
        JSON.parse(await readFile(file, "utf8"));
      } catch {
        throw Error("Invalid JSON download.");
      }
    } else {
      const { buffer } = await file.read(Buffer.alloc(16));
      if (!validHeader(buffer, ext))
        throw Error("Invalid media header for ." + ext);
    }
    return size;
  } finally {
    await file.close();
  }
}

async function download(
  raw: string,
  target: { path: string; force: boolean } | { dir: string },
  request: typeof fetch,
) {
  const url = URL.canParse(raw) ? new URL(raw) : null;
  if (!url || !/^https:\/\//i.test(raw) || url.username || url.password)
    throw Error("Use an HTTPS URL without embedded credentials.");
  if ("path" in target && !target.force) {
    const existing = await lstat(target.path).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (existing)
      throw Error("File exists. Choose a new path or pass --force.");
  }
  // Never pass authorization headers or follow redirects to another protocol.
  const response = await request(url.href, {
    redirect: "error",
    signal: AbortSignal.timeout(300000),
  }).catch(() => {
    throw Error("Download failed. Check the HTTPS URL and network.");
  });
  if (!response.ok || response.status === 206 || !response.body) {
    await response.body?.cancel();
    throw Error(`Download failed (HTTP ${response.status}).`);
  }
  const contentType =
    response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ??
    "";
  const ext =
    types.get(contentType) ??
    (contentType === "application/octet-stream"
      ? extension(url.pathname) ||
        ("path" in target ? extension(target.path) : "")
      : "");
  if (
    !ext ||
    !extensions.has(ext) ||
    ("dir" in target && ext === "json") ||
    ("path" in target &&
      extension(target.path) &&
      extension(target.path) !== ext)
  ) {
    await response.body.cancel();
    throw Error("Unsupported Content-Type or mismatched file extension.");
  }
  const path =
    "path" in target
      ? resolve(target.path)
      : resolve(target.dir, `beatapi-${randomUUID()}.${ext}`);
  const directory = dirname(path);
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(join(directory, ".beatapi-"));
  const temp = join(staging, "download");
  try {
    await pipeline(
      response.body,
      createWriteStream(temp, { flags: "wx", mode: 0o600 }),
    );
    const bytes = await validateFile(temp, ext, response.headers);
    // Link atomically fails if a competing writer claimed the destination.
    if ("force" in target && target.force) await rename(temp, path);
    else await link(temp, path);
    return { path, bytes, contentType };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export async function runDownload(
  args: string[],
  request: typeof fetch,
  stdout: (s: string) => void,
) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      out: { type: "string" },
      force: { type: "boolean" },
      json: { type: "boolean" },
    },
  });
  if (positionals.length !== 1 || !values.out?.trim())
    throw Error("Use download <https-url> --out <path>.");
  const saved = await download(
    positionals[0]!,
    { path: values.out, force: !!values.force },
    request,
  );
  stdout(
    (values.json
      ? JSON.stringify(saved, null, 2)
      : `Saved ${saved.path} (${saved.bytes} bytes, ${saved.contentType})`) +
      "\n",
  );
  return 0;
}

function mediaUrls(result: Record<string, unknown>) {
  const urls = new Set<string>();
  // Only inspect known output fields. Search hits, prompts and inputs may contain unrelated links.
  function collect(value: unknown, media: boolean) {
    if (Array.isArray(value)) {
      for (const item of value) collect(item, media);
    } else if (value && typeof value === "object") {
      const isMedia =
        "type" in value &&
        ["image", "video", "audio"].includes(String(value.type));
      for (const [key, item] of Object.entries(value)) {
        if (
          [
            "output",
            "outputs",
            "media",
            "images",
            "videos",
            "audio",
            "r2_url",
            "media_url",
            "image_url",
            "video_url",
            "audio_url",
          ].includes(key) ||
          ((media || isMedia) && key === "url") ||
          (media && ["image", "video", "urls"].includes(key))
        )
          collect(item, true);
        else if (["result", "data", "items"].includes(key))
          collect(item, false);
      }
    } else if (
      media &&
      typeof value === "string" &&
      /^https?:\/\//i.test(value)
    )
      urls.add(value);
  }
  collect(result, false);
  return urls;
}

export async function downloadOutputs(
  result: Record<string, unknown>,
  dir: string,
  request: typeof fetch,
) {
  const { id, task_id, request_id, status, result_ref } = result;
  const downloads = [];
  const errors = [];
  if (status !== "failed" && !PENDING_STATUSES.has(String(status))) {
    for (const url of mediaUrls(result)) {
      try {
        downloads.push(await download(url, { dir }, request));
      } catch (error) {
        errors.push(
          error instanceof Error ? error.message : "Download failed.",
        );
      }
    }
  }
  return { id, task_id, request_id, status, result_ref, downloads, errors };
}
