import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { run, type RunOptions } from "../src/cli.js";

const url = "https://media.example.com/asset?signature=private";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const image = () =>
  new Response(png, { headers: { "content-type": "image/png" } });

async function fixture(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "beatapi-download-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const options: RunOptions = {
    env: {},
    credentialStore: {
      get: async () => assert.fail(),
      set: async () => assert.fail(),
      delete: async () => assert.fail(),
    },
    stderr: () => {},
    fetch: async () => image(),
  };
  async function invoke(...args: string[]) {
    let text = "";
    const code = await run(args, { ...options, stdout: (s) => (text += s) });
    assert.ok(!text.includes("private"));
    return { code, data: JSON.parse(text) };
  }
  return { dir, options, invoke };
}

test("download reports bytes, protects existing files and supports explicit replacement", async (t) => {
  const { dir, options, invoke } = await fixture(t);
  const path = join(dir, "nested/image.png");
  const args = ["download", url, "--out", path, "--json"];
  const { data, code } = await invoke(...args);
  assert.equal(code, 0);
  assert.deepEqual(data, { path, bytes: png.length, contentType: "image/png" });
  assert.deepEqual(await readFile(path), png);
  await writeFile(path, "old");
  await assert.rejects(invoke(...args), /exist/i);
  options.fetch = async () =>
    new Response("bad", { headers: { "content-type": "image/png" } });
  await assert.rejects(invoke(...args, "--force"), /invalid/i);
  assert.equal(await readFile(path, "utf8"), "old");
  options.fetch = async () => image();
  await invoke(...args, "--force");
  assert.deepEqual(await readFile(path), png);
});

test("download rejects insecure URLs, redirects, bad content and incomplete transfers", async (t) => {
  const { dir, options, invoke } = await fixture(t);
  const path = join(dir, "asset.png");
  let calls = 0;
  options.fetch = async () => {
    calls++;
    return image();
  };
  for (const bad of [
    "file:///etc/hosts",
    "http://example.com",
    "https://user@example.com",
    "invalid",
  ])
    await assert.rejects(invoke("download", bad, "--out", path), /https/i);
  assert.equal(calls, 0);
  for (const response of [
    Response.redirect("http://example.org"),
    new Response("missing", { status: 404 }),
    new Response("<html>", { headers: { "content-type": "text/html" } }),
    new Response("", { headers: { "content-type": "image/png" } }),
    new Response(png, {
      headers: { "content-type": "image/png", "content-length": "500" },
    }),
    Response.json({ error: true }),
  ]) {
    options.fetch = async () => response;
    await assert.rejects(invoke("download", url, "--out", path));
    assert.deepEqual(await readdir(dir), []);
  }
});

test("JSON downloads must parse", async (t) => {
  const { dir, options, invoke } = await fixture(t);
  const path = join(dir, "result.json");
  const args = ["download", url, "--out", path, "--json"];
  options.fetch = async () =>
    new Response("{", { headers: { "content-type": "application/json" } });
  await assert.rejects(invoke(...args), /JSON/);
  assert.deepEqual(await readdir(dir), []);
  options.fetch = async () => Response.json({ ok: true });
  await invoke(...args);
  assert.deepEqual(JSON.parse(await readFile(path, "utf8")), { ok: true });
});

test("run, status and result deduplicate output links and keep full --output separate", async (t) => {
  const { dir, options, invoke } = await fixture(t);
  const file = join(dir, "input.json");
  await writeFile(file, "{}");
  options.apiKey = randomUUID();
  let downloads = 0;
  const result = {
    id: "task",
    status: "succeeded",
    output: { url, media: [{ url }, { url: url + "2" }], r2_url: url },
    input: { url: "https://example.org/input" },
  };
  options.fetch = async (input, init) => {
    if (String(input).endsWith("/v1/capabilities/run"))
      return Response.json({ data: result });
    assert.ok([url, url + "2"].includes(String(input)));
    assert.equal(new Headers(init?.headers).has("authorization"), false);
    downloads++;
    return image();
  };
  for (const action of ["run", "status", "result"]) {
    const out = join(dir, action + ".json");
    const { data, code } = await invoke(
      "capabilities",
      action,
      "model:test",
      ...(action === "run" ? ["--file", file] : ["id"]),
      "--download-dir",
      join(dir, "assets"),
      "--output",
      out,
    );
    assert.equal(code, 0);
    assert.equal(data.id, "task");
    assert.equal(data.downloads.length, 2);
    for (const asset of data.downloads)
      assert.deepEqual(await readFile(asset.path), png);
    assert.deepEqual(JSON.parse(await readFile(out, "utf8")), result);
  }
  assert.equal(downloads, 6);
  assert.equal((await readdir(join(dir, "assets"))).length, 6);
});

test("queued results keep the task ID and do not fetch input links", async (t) => {
  const { dir, options, invoke } = await fixture(t);
  options.apiKey = randomUUID();
  let calls = 0;
  options.fetch = async () => {
    calls++;
    return Response.json({
      data: { id: "task", status: "queued", input: { url } },
    });
  };
  const { data } = await invoke(
    "capabilities",
    "status",
    "model:test",
    "task",
    "--download-dir",
    dir,
  );
  assert.equal(calls, 1);
  assert.equal(data.id, "task");
  assert.deepEqual(data.downloads, []);
});

test("partial failures preserve successful files and IDs without re-running a task", async (t) => {
  const { dir, options } = await fixture(t);
  options.apiKey = randomUUID();
  let calls = 0,
    text = "";
  options.fetch = async (input) => {
    if (String(input).endsWith("/v1/capabilities/run")) {
      calls++;
      return Response.json({
        data: {
          id: "task",
          status: "succeeded",
          output: {
            media: [{ url }, { url: url + "expired" }],
          },
        },
      });
    }
    return String(input) === url
      ? image()
      : new Response("expired", { status: 403 });
  };
  await assert.rejects(
    run(
      [
        "capabilities",
        "status",
        "model:test",
        "task",
        "--wait",
        "--download-dir",
        dir,
      ],
      { ...options, stdout: (s) => (text += s) },
    ),
    /original task/,
  );
  assert.equal(calls, 1);
  assert.ok(!text.includes("private"));
  const summary = JSON.parse(text);
  assert.equal(summary.id, "task");
  assert.equal(summary.errors.length, 1);
  assert.equal(summary.downloads.length, 1);
  assert.deepEqual(await readFile(summary.downloads[0].path), png);
  assert.equal((await readdir(dir)).length, 1);
});

test("audio and video downloads use the matching file signature", async (t) => {
  const { dir, options, invoke } = await fixture(t);
  for (const [mime, ext, header] of [
    ["video/mp4", "mp4", "\x00\x00\x00\x18ftypisom"],
    ["audio/mpeg", "mp3", "ID3\x04"],
  ]) {
    options.fetch = async () =>
      new Response(header, { headers: { "content-type": mime } });
    const path = join(dir, "test." + ext);
    const { data } = await invoke("download", url, "--out", path, "--json");
    assert.equal(data.contentType, mime);
    assert.equal(await readFile(path, "utf8"), header);
  }
});

test("preview items select media but skip web links and source URL lists", async (t) => {
  const { dir, invoke, options } = await fixture(t);
  options.apiKey = randomUUID();
  const visited: string[] = [];
  options.fetch = async (input) => {
    if (String(input).endsWith("/v1/capabilities/run"))
      return Response.json({
        object: "preview",
        items: [{ type: "image", url }, { url: "https://example.org/" }],
        urls: ["https://example.org/other"],
      });
    visited.push(String(input));
    return image();
  };
  await invoke(
    "capabilities",
    "result",
    "model:test",
    "id",
    "--view",
    "preview",
    "--download-dir",
    dir,
  );
  assert.deepEqual(visited, [url]);
});
