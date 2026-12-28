"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};
const isMac = () => /mac|iphone|ipad/i.test(navigator.platform);

/** Renders the formatting content/guide.ts supports: **bold**, `code`, [link](url) and {mod}. */
export function GuideText({ text }: { text: string }) {
  const mac = useSyncExternalStore(noopSubscribe, isMac, () => false);
  const parts = text.replaceAll("{mod}", mac ? "⌘" : "Ctrl").split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/);
  return parts.map((part, i) => {
    if (part.startsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-ink-input">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`")) {
      return (
        <code key={i} className="inline-block bg-ink-hair px-1 py-0.5 text-ink-input">
          {part.slice(1, -1)}
        </code>
      );
    }
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      return (
        <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer" className="text-ink-input underline underline-offset-2">
          {link[1]}
        </a>
      );
    }
    return part;
  });
}
