/**
 * Loads the docs from docs/*.md at build time (server only). The links are plain relative links, so
 * they also work on GitHub, and are rewritten here:
 * - `page.md#heading` → `/docs/page#heading`
 * - `examples/name.captable` → a share link (`/#d=…`) that opens the example in the app
 * A link to a missing file throws, which fails the build.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { deserializeModules } from "@/lib/serialization";
import { encodeShareHash, MAX_SHARE_HASH_LENGTH } from "@/lib/shareUrl";

const DOCS_DIR = path.join(process.cwd(), "docs");
const INDEX = "index";

const LINK = /\]\(([^)\s]+)\)/g;
const PAGE_LINK = /^(?:\.\/)?([\w-]+)\.md(#.*)?$/;
const EXAMPLE_LINK = /^(?:\.\/)?examples\/([\w-]+)\.captable$/;

export interface DocSummary {
  slug: string;
  title: string;
  href: string;
}

const hrefOf = (slug: string) => (slug === INDEX ? "/docs" : `/docs/${slug}`);
const read = (slug: string) => readFile(path.join(DOCS_DIR, `${slug}.md`), "utf8");

/** All pages: index.md first, then in the order index.md links to them, then any it doesn't link to. */
export async function listDocs(): Promise<DocSummary[]> {
  const files = (await readdir(DOCS_DIR)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
  const linked = [...(await read(INDEX)).matchAll(LINK)].flatMap((m) => PAGE_LINK.exec(m[1])?.[1] ?? []);
  const slugs = [...new Set([INDEX, ...linked.filter((s) => files.includes(s)), ...files.sort()])];
  return Promise.all(
    slugs.map(async (slug) => ({
      slug,
      title: /^# (.+)$/m.exec(await read(slug))?.[1].trim() ?? slug,
      href: hrefOf(slug),
    }))
  );
}

async function exampleHref(name: string): Promise<string> {
  const json = await readFile(path.join(DOCS_DIR, "examples", `${name}.captable`), "utf8");
  deserializeModules(json); // throws if the app couldn't open it
  const hash = await encodeShareHash(JSON.stringify(JSON.parse(json)));
  if (hash.length > MAX_SHARE_HASH_LENGTH) throw new Error(`docs/examples/${name}.captable is too large for a link`);
  return `/${hash}`;
}

/** The page's markdown with its links rewritten for the site. */
export async function loadDoc(slug: string): Promise<string> {
  const markdown = await read(slug);
  const hrefs = new Map<string, string>();
  for (const [, target] of markdown.matchAll(LINK)) {
    const page = PAGE_LINK.exec(target);
    const example = EXAMPLE_LINK.exec(target);
    if (page) {
      await read(page[1]);
      hrefs.set(target, hrefOf(page[1]) + (page[2] ?? ""));
    } else if (example) {
      hrefs.set(target, await exampleHref(example[1]));
    } else if (!/^(#|\/|https?:)/.test(target)) {
      throw new Error(`docs/${slug}.md: can't resolve the link "${target}"`);
    }
  }
  return markdown.replace(LINK, (whole, target: string) => `](${hrefs.get(target) ?? target})`);
}
