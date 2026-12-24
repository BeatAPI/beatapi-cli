import { readFile } from "node:fs/promises";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";

export const text = { type: "string" } as const;
export const repeated = { ...text, multiple: true } as const;

export function parseOptions<const T extends ParseArgsOptionsConfig>(
  args: string[],
  options: T,
  allowPositionals = false,
) {
  // Preserve short dash-prefixed values such as --query -v and --cursor -page.
  args = [...args];
  for (let i = 1; i < args.length; i++) {
    const flag = args[i - 1]!;
    if (
      flag.startsWith("--") &&
      options[flag.slice(2)]?.type === "string" &&
      /^-[^-]/.test(args[i]!)
    )
      args.splice(i - 1, 2, flag + "=" + args[i]);
  }
  const result = parseArgs({ args, options, allowPositionals, tokens: true });
  const seen = new Set<string>();
  for (const token of result.tokens) {
    if (token.kind === "option-terminator") throw Error("Unknown option: --");
    if (token.kind !== "option") continue;
    if (seen.has(token.name) && !options[token.name]?.multiple)
      throw Error("Unknown or duplicate option: " + token.rawName);
    if (token.value === "") throw Error("Missing value for " + token.rawName);
    seen.add(token.name);
  }
  return result;
}

export async function readJsonObject<T = Record<string, unknown>>(
  path?: string,
): Promise<T> {
  if (!path) throw Error("--file <path> is required.");
  const content = await readFile(path, "utf8").catch((cause) => {
    throw Error(`Unable to read ${path}.`, { cause });
  });
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch (cause) {
    throw Error(`${path} is not valid JSON.`, { cause });
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Input must be a JSON object.");
  return value as T;
}
