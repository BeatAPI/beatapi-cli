import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { run, VERSION, type RunOptions } from "../src/cli.js";

const skill = "---\nname: beatapi\ndescription: Test skill\n---\n# BeatAPI\n";
const skillUrl = "https://beatapi.io/SKILL.md";

async function fixture(t: TestContext) {
  const home = await mkdtemp(join(tmpdir(), "beatapi-home-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const options: RunOptions = {
    env: { BEATAPI_INIT_HOME: home },
    credentialStore: {
      get: async () => null,
      set: async () => assert.fail(),
      delete: async () => assert.fail(),
    },
    fetch: async () => {
      throw Error("offline");
    },
  };
  async function invoke(...args: string[]) {
    let text = "";
    const code = await run([...args, "--json"], {
      ...options,
      stdout: (s) => (text += s),
      stderr: () => assert.fail(),
    });
    return { code, data: JSON.parse(text), text };
  }
  return { home, options, invoke };
}

test("init detects hosts, dry run and skip-auth leave network, keychain and disk alone", async (t) => {
  const { home, invoke, options } = await fixture(t);
  await mkdir(join(home, ".cursor"));
  let calls = 0;
  options.fetch = async () => {
    calls++;
    return new Response(skill);
  };
  options.credentialStore!.get = async () => {
    calls++;
    return null;
  };
  const { code, data } = await invoke("init", "--dry-run", "--skip-auth");
  assert.equal(code, 0);
  assert.equal(data.dryRun, true);
  assert.deepEqual(
    data.hosts.map((x: any) => x.host),
    ["cursor"],
  );
  assert.deepEqual(await readdir(join(home, ".cursor")), []);
  assert.equal(calls, 0);
  await assert.rejects(invoke("init", "--host", "unknown"), /host/);
  await assert.rejects(invoke("init", "--dry-rnu"), /option/i);
  await assert.rejects(
    invoke("init", "--skill-source", "other"),
    /skill-source/,
  );
});

test("init fetches once per install, deduplicates hosts and is idempotent", async (t) => {
  const { home, invoke, options } = await fixture(t);
  let calls = 0;
  options.fetch = async (url, init) => {
    calls++;
    assert.equal(String(url), skillUrl);
    assert.equal(new Headers(init?.headers).has("authorization"), false);
    return new Response(skill);
  };
  const args = ["init", "--host", "claude,codex", "--host", "codex,opencode"];
  const { data, code } = await invoke(...args);
  assert.equal(code, 0);
  assert.equal(calls, 1);
  assert.equal(data.source, "remote");
  assert.equal(data.hosts.length, 3);
  assert.match(data.next, /auth login/);
  for (const root of [".claude", ".codex", ".config/opencode"])
    assert.equal(
      await readFile(join(home, root, "skills/beatapi/SKILL.md"), "utf8"),
      skill,
    );
  assert.ok(
    (await invoke(...args)).data.hosts.every(
      (x: any) => x.status === "unchanged",
    ),
  );
});

test("init --all falls back offline, rejects invalid remote content and preserves conflicts", async (t) => {
  const { home, invoke, options } = await fixture(t);
  const path = join(home, ".claude/skills/beatapi/SKILL.md");
  const result = await invoke("init", "--all");
  assert.equal(result.data.source, "bundled");
  assert.equal(result.data.hosts.length, 6);
  assert.match(await readFile(path, "utf8"), /name: beatapi/);
  await writeFile(path, "personal");
  options.fetch = async () => new Response("<html>not a skill</html>");
  const { code, data } = await invoke("init", "--host", "claude");
  assert.equal(code, 1);
  assert.equal(data.source, "bundled");
  assert.equal(data.hosts[0].status, "conflict");
  assert.equal(await readFile(path, "utf8"), "personal");
});

test("init refuses symlinked skill directories", async (t) => {
  const { home, invoke } = await fixture(t);
  await mkdir(join(home, ".claude/skills"), { recursive: true });
  await symlink(home, join(home, ".claude/skills/beatapi"), "dir");
  assert.equal(
    (await invoke("init", "--host", "claude", "--skill-source", "bundled"))
      .code,
    1,
  );
  assert.deepEqual(await readdir(home), [".claude"]);
});

test("doctor passes with no key, checks anonymous POST and reports installed skills", async (t) => {
  const { invoke, options } = await fixture(t);
  await invoke("init", "--host", "hermes", "--skill-source", "bundled");
  const urls: string[] = [];
  options.fetch = async (url, init) => {
    urls.push(String(url));
    assert.equal(new Headers(init?.headers).has("authorization"), false);
    if (String(url) === skillUrl) return new Response(skill);
    assert.equal(init?.method, "POST");
    return Response.json({ data: { data: [] } });
  };
  const { code, data } = await invoke("doctor");
  assert.equal(code, 0);
  assert.equal(data.cli, VERSION);
  assert.equal(
    data.cli,
    JSON.parse(
      await readFile(new URL("../package.json", import.meta.url), "utf8"),
    ).version,
  );
  assert.equal(data.node, process.version);
  assert.equal(data.auth.status, "missing");
  assert.equal(
    data.hosts.find((x: any) => x.host === "hermes").status,
    "installed",
  );
  assert.deepEqual(urls.sort(), [
    "https://api.beatapi.io/v1/capabilities/search",
    skillUrl,
  ]);
  options.credentialStore!.get = async () => {
    throw Error("no backend");
  };
  assert.equal((await invoke("doctor")).code, 0);
});

test("doctor tests usage only with credentials, never echoes secrets or raw errors", async (t) => {
  const { invoke, options } = await fixture(t);
  const key = randomUUID();
  let usages = 0;
  options.credentialStore!.get = async () => key;
  options.fetch = async (url, init) => {
    const auth = new Headers(init?.headers).get("authorization");
    if (String(url).endsWith("/v1/usage")) {
      assert.equal(auth, "Bearer " + key);
      usages++;
      return usages === 1
        ? Response.json({ data: { credit_balance: 0, private: key } })
        : Response.json({ error: { message: key } }, { status: 401 });
    }
    assert.equal(auth, null);
    return String(url) === skillUrl
      ? new Response(skill)
      : Response.json({ data: { data: [] } });
  };
  const saved = await invoke("doctor");
  assert.equal(saved.code, 0);
  assert.equal(saved.data.auth.source, "credential-store");
  assert.equal(saved.data.auth.credit_balance, 0);
  options.env!.BEATAPI_API_KEY = key;
  const rejected = await invoke("doctor");
  assert.equal(rejected.code, 1);
  assert.equal(rejected.data.auth.source, "environment");
  assert.equal(usages, 2);
  assert.ok(!(saved.text + rejected.text).includes(key));
});

test("doctor reports failed core checks without credentials", async (t) => {
  const { invoke } = await fixture(t);
  const { code, data } = await invoke("doctor");
  assert.equal(code, 1);
  assert.equal(data.discovery, false);
  assert.equal(data.skill, false);
});

test("an empty home gets the shared skill and keeps local edits on re-install", async (t) => {
  const { home, options, invoke } = await fixture(t);
  options.env!.BEATAPI_API_KEY = randomUUID();
  const { data, text } = await invoke("init", "--skill-source", "bundled");
  assert.equal(data.auth, "environment");
  assert.ok(!text.includes(options.env!.BEATAPI_API_KEY));
  const path = join(home, ".agents/skills/beatapi/SKILL.md");
  assert.equal(data.hosts[0].path, path);
  const edited = skill + "Local edits";
  await writeFile(path, edited);
  const again = await invoke("init", "--skill-source", "bundled");
  assert.equal(again.data.hosts[0].status, "preserved");
  assert.equal(await readFile(path, "utf8"), edited);
});
