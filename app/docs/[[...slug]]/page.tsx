import type { Metadata, Viewport } from "next";
import Markdown from "react-markdown";
import type { Components } from "react-markdown";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { Formula } from "@/components/Formula";
import { ThemeToggle } from "@/components/ThemeToggle";
import { listDocs, loadDoc } from "@/lib/docs";
import { HASH_PREFIX } from "@/lib/shareUrl";

interface DocsPageProps {
  params: Promise<{ slug?: string[] }>;
}

/** The app can't be page-zoomed (app/layout.tsx), but text should be. */
export const viewport: Viewport = { maximumScale: 5 };

/** Only the pages that exist in docs/ at build time. */
export const dynamicParams = false;

export async function generateStaticParams() {
  return (await listDocs()).map(({ slug }) => ({ slug: slug === "index" ? [] : [slug] }));
}

const slugOf = async (params: DocsPageProps["params"]) => (await params).slug?.[0] ?? "index";

export async function generateMetadata({ params }: DocsPageProps): Promise<Metadata> {
  const slug = await slugOf(params);
  const doc = (await listDocs()).find((d) => d.slug === slug);
  return { title: slug === "index" ? doc?.title : `${doc?.title} – Cap table docs` };
}

const components: Components = {
  // Examples and other sites open in a new tab: the reader keeps their place and their table.
  a: ({ href = "", children }) => {
    const newTab = href.startsWith(`/${HASH_PREFIX}`) || /^https?:/.test(href);
    return (
      <a href={href} {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
        {children}
        {newTab && <span aria-hidden> ↗</span>}
      </a>
    );
  },
  // A ``` block without a language is a calculation.
  pre: ({ node, children }) => {
    const code = node?.children[0];
    const text = code?.type === "element" && !code.properties.className && code.children[0];
    return text && text.type === "text" ? <Formula text={text.value} /> : <pre>{children}</pre>;
  },
  table: ({ children }) => (
    <div className="docs-table">
      <table>{children}</table>
    </div>
  ),
};

export default async function DocsPage({ params }: DocsPageProps) {
  const slug = await slugOf(params);
  const [docs, markdown] = await Promise.all([listDocs(), loadDoc(slug)]);

  return (
    // The body doesn't scroll (the app is a fixed canvas), so the page has its own scroll container.
    <div className="h-dvh overflow-y-auto bg-ink-bg">
      <div className="mx-auto max-w-[960px] px-5 pb-24 pt-5 md:grid md:grid-cols-[190px_minmax(0,1fr)] md:gap-12">
        <aside className="md:sticky md:top-5 md:self-start">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load, like every docs link: works offline */}
            <a href="/" className="btn">
              Open app
            </a>
            <ThemeToggle />
          </div>
          <nav aria-label="Docs" className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-b border-ink-line pb-4 text-[12px] md:flex-col md:border-0">
            {docs.map((d) => (
              <a
                key={d.slug}
                href={d.href}
                aria-current={d.slug === slug ? "page" : undefined}
                className={d.slug === slug ? "font-semibold text-ink-input" : "text-ink-muted hover:text-ink-text"}
              >
                {d.slug === "index" ? "Overview" : d.title}
              </a>
            ))}
          </nav>
        </aside>
        <main className="docs mt-6 min-w-0 md:mt-0">
          <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSlug]} components={components}>
            {markdown}
          </Markdown>
        </main>
      </div>
    </div>
  );
}
