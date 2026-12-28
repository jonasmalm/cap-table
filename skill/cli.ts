/** The agent skill's script, bundled into one file by scripts/build-skill.mjs. */
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import type { CanvasModule } from "@/types/modules";
import { getDiagnostics } from "@/lib/diagnostics";
import { recalculate } from "@/lib/recalculate";
import { deserializeModules, serializeModules } from "@/lib/serialization";
import { decodeShareHash, encodeShareHash, HASH_PREFIX, MAX_SHARE_HASH_LENGTH } from "@/lib/shareUrl";
import { validateCaptable } from "@/lib/validateCaptable";
import { report } from "./report";

const ORIGIN = "https://captable.malm.foo";

const USAGE = `Usage:
  node captable.mjs encode <file>
      Checks a .captable file, then prints a link that opens it, any warnings, and the calculated table.
  node captable.mjs decode <link or file> [-o <file>]
      Writes the table in a link as JSON to the file (or stdout), then prints the same warnings and table.

Use - as the input to read from stdin. Everything runs locally: nothing is sent anywhere.
  --origin <url>   Site to link to (default ${ORIGIN})`;

/** A problem to tell the user about, as opposed to a bug. */
class Failure extends Error {}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

async function readInput(input: string): Promise<string> {
  try {
    // Some editors start a file with a byte order mark, which isn't valid JSON
    return (input === "-" ? await readStdin() : await readFile(input, "utf8")).replace(/^\uFEFF/, "");
  } catch (err) {
    throw new Failure(`Can't read ${input}: ${(err as Error).message}`);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Failure(`Not valid JSON: ${(err as Error).message}`);
  }
}

/** The JSON in a share link, or null if the text isn't one. */
async function readLink(text: string): Promise<string | null> {
  const start = text.indexOf(HASH_PREFIX);
  if (start === -1) {
    if (/^\s*https?:/.test(text)) {
      throw new Failure("There is no table in this link. The app removes it from the address bar on opening: ask for a new link (Save ▾ → Copy sharable link).");
    }
    return null;
  }
  const hash = HASH_PREFIX + (/^[\w-]*/.exec(text.slice(start + HASH_PREFIX.length))?.[0] ?? "");
  try {
    const json = await decodeShareHash(hash);
    if (json !== null) return json;
  } catch {
    // Same as an empty link
  }
  throw new Failure("Couldn't read the table in this link. It may have been cut off when it was copied.");
}

const list = (heading: string, items: string[]) => (items.length > 0 ? `## ${heading}\n\n${items.map((i) => `- ${i}`).join("\n")}\n` : "");

function describe(modules: CanvasModule[], fileWarnings: string[], origin: string): string {
  const problems = getDiagnostics(modules).map(
    ({ moduleIndex, message }) =>
      `modules[${moduleIndex}] (${modules[moduleIndex].type}): ${message.replace(/\s*\n+\s*/g, " ").replaceAll("](/", `](${origin}/`)}`
  );
  const warnings = [...fileWarnings, ...problems];
  return [list("Warnings", warnings) || "## Warnings\n\nNone.\n", `## Calculated table\n\n${report(modules)}\n`].join("\n");
}

async function encode(input: string, origin: string) {
  const data = parseJson(await readInput(input));
  const { errors, warnings } = validateCaptable(data);
  if (errors.length > 0) throw new Failure(`${list("Errors", errors)}\nNo link was made. Fix the errors and run encode again.`);

  const modules = recalculate(deserializeModules(JSON.stringify(data)));
  const hash = await encodeShareHash(serializeModules(modules, { pretty: false }));
  const link =
    hash.length > MAX_SHARE_HASH_LENGTH
      ? `The table is too large for a link. Give the user the .captable file instead: they can drop it on ${origin}`
      : `${origin}/${hash}`;
  console.log(`## Link\n\n${link}\n\n${describe(modules, warnings, origin)}`);
}

async function decode(input: string, output: string | undefined, origin: string) {
  const isLink = input.includes(HASH_PREFIX) || /^https?:/.test(input);
  const text = isLink ? input : await readInput(input);
  const data = parseJson((await readLink(text)) ?? text);
  const json = JSON.stringify(data, null, 2) + "\n";
  // The table goes to stderr when the JSON takes stdout
  const print = output ? console.log : console.error;
  if (output) {
    await writeFile(output, json);
    print(`Saved to ${output}\n`);
  } else {
    process.stdout.write(json);
  }

  const { errors, warnings } = validateCaptable(data);
  // Files from the app can be older than the current format, so the JSON is still useful
  if (errors.length > 0) throw new Failure(`${list("Errors", errors)}\nThe JSON is as found in the input. Fix the errors before running encode.`);
  print(describe(recalculate(deserializeModules(json)), warnings, origin));
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      output: { type: "string", short: "o" },
      origin: { type: "string", default: ORIGIN },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, input] = positionals;
  if (values.help) return console.log(USAGE);
  if ((command !== "encode" && command !== "decode") || !input || positionals.length > 2) throw new Failure(USAGE);
  try {
    new CompressionStream("deflate-raw");
  } catch {
    throw new Failure(`Needs Node 20.12 or later. This is ${process.version}.`);
  }
  const origin = values.origin.replace(/\/+$/, "");
  if (command === "encode") await encode(input, origin);
  else await decode(input, values.output, origin);
}

main().catch((err) => {
  const isUsage = err instanceof Failure || String((err as { code?: string }).code).startsWith("ERR_PARSE_ARGS");
  console.error(isUsage ? (err as Error).message : err);
  process.exitCode = 1;
});
