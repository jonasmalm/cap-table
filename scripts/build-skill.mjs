/**
 * Builds what agents fetch from the site into public/: llms.txt, the docs as markdown, and the agent
 * skill (https://github.com/cloudflare/agent-skills-discovery-rfc). Sources are in skill/ and docs/.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { zipSync } from "fflate";
import { rolldown } from "rolldown";
import * as tar from "tar";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NAME = "cap-table";
const PUBLIC = path.join(ROOT, "public");
const SKILLS = path.join(PUBLIC, ".well-known", "agent-skills");
const SKILL = path.join(SKILLS, NAME);
const SCRIPT = path.join(SKILL, "scripts", "captable.mjs");

async function bundle(input) {
  const build = await rolldown({
    input: path.join(ROOT, input),
    platform: "node",
    tsconfig: path.join(ROOT, "tsconfig.json"),
    // The calculations share files with React components. Nothing here is imported for its side
    // effects, so this drops React along with them.
    treeshake: { moduleSideEffects: false },
    onLog(level, log, handler) {
      if (log.code !== "MODULE_LEVEL_DIRECTIVE") handler(level, log);
    },
  });
  const { output } = await build.generate({ format: "esm", codeSplitting: false });
  await build.close();
  const foreign = output[0].imports.filter((i) => !i.startsWith("node:"));
  if (output.length !== 1 || foreign.length > 0) throw new Error(`${input} should be one file without dependencies. Found: ${foreign}`);
  if (/react/i.test(output[0].moduleIds.filter((id) => output[0].modules[id].renderedLength > 0 && id.includes("node_modules")).join())) {
    throw new Error(`${input} should not include React`);
  }
  return output[0].code;
}

/** The value of a one-line field in the frontmatter. */
function frontmatter(markdown, field) {
  const value = new RegExp(`^${field}: (.+)$`, "m").exec(markdown.split(/^---$/m)[1] ?? "")?.[1];
  if (!value) throw new Error(`skill.src.md has no ${field}`);
  return value.trim();
}

/** Runs the finished script on every example: file → link → file → link. A few at a time. */
async function checkScript() {
  const examples = path.join(SKILL, "references", "docs", "examples");
  const tmp = await mkdtemp(path.join(os.tmpdir(), "captable-"));
  const run = async (...args) => (await promisify(execFile)(process.execPath, [SCRIPT, ...args])).stdout;
  const linkIn = (text) => /^https:\S+#d=\S+$/m.exec(text)?.[0];
  const names = await readdir(examples);
  const checkNext = async () => {
    for (let name = names.pop(); name; name = names.pop()) {
      const link = linkIn(await run("encode", path.join(examples, name)));
      if (!link) throw new Error(`${name} gave no link`);
      const decoded = path.join(tmp, name);
      await run("decode", link, "-o", decoded);
      if (linkIn(await run("encode", decoded)) !== link) throw new Error(`${name} changed on its way through a link`);
    }
  };
  try {
    await Promise.all(Array.from({ length: 4 }, checkNext));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/** For uploading by hand, such as in Claude Desktop, which wants the skill's folder at the top of the zip. */
async function zipSkill() {
  const entries = await readdir(SKILL, { recursive: true, withFileTypes: true });
  const files = entries.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort();
  const contents = await Promise.all(
    files.map(async (file) => [path.relative(SKILLS, file).split(path.sep).join("/"), await readFile(file)]),
  );
  // A fixed time, the first one a zip can hold, and normal file permissions (rw-r--r--)
  return zipSync(Object.fromEntries(contents), { mtime: new Date(1980, 0, 1), os: 3, attrs: (0o100644 << 16) >>> 0 });
}

const started = Date.now();
await Promise.all([SKILLS, path.join(PUBLIC, "docs")].map((dir) => rm(dir, { recursive: true, force: true })));
await Promise.all(["scripts", "references"].map((dir) => mkdir(path.join(SKILL, dir), { recursive: true })));

const [cli, schemaModule, markdown] = await Promise.all([
  bundle("skill/cli.ts"),
  bundle("lib/captableSchema.ts"),
  readFile(path.join(ROOT, "skill", "skill.src.md"), "utf8"),
]);
const { toJsonSchema } = await import(`data:text/javascript;base64,${Buffer.from(schemaModule).toString("base64")}`);
const docs = path.join(ROOT, "docs");
await Promise.all([
  writeFile(SCRIPT, cli),
  writeFile(path.join(SKILL, "SKILL.md"), markdown),
  writeFile(path.join(SKILL, "references", "schema.json"), JSON.stringify(toJsonSchema(), null, 2) + "\n"),
  cp(docs, path.join(SKILL, "references", "docs"), { recursive: true }),
  cp(docs, path.join(PUBLIC, "docs"), { recursive: true }),
  cp(path.join(ROOT, "skill", "llms.txt"), path.join(PUBLIC, "llms.txt")),
]);
await checkScript();

const archive = path.join(SKILLS, `${NAME}.tar.gz`);
// Fixed times: the same content always gives the same digest
await tar.create({ gzip: true, file: archive, cwd: SKILL, portable: true, mtime: new Date(0) }, ["SKILL.md", "scripts", "references"]);
await writeFile(path.join(SKILLS, `${NAME}.zip`), await zipSkill());
if (frontmatter(markdown, "name") !== NAME) throw new Error(`The skill must be named ${NAME}, like its folder`);
const index = {
  $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
  skills: [
    {
      name: NAME,
      type: "archive",
      description: frontmatter(markdown, "description"),
      url: `/.well-known/agent-skills/${NAME}.tar.gz`,
      digest: `sha256:${createHash("sha256").update(await readFile(archive)).digest("hex")}`,
    },
  ],
};
await writeFile(path.join(SKILLS, "index.json"), JSON.stringify(index, null, 2) + "\n");
console.log(`Built the agent skill in ${Date.now() - started} ms (script: ${Math.round(cli.length / 1024)} KB)`);
