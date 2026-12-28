"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { GuideLine } from "@/content/guide";
import { GUIDE_LABELS, GUIDE_PAGES } from "@/content/guide";
import { GuideText } from "./GuideText";

interface QuickstartDialogProps {
  open: boolean;
  /** The user has changed the starting table: tell them the example leaves it alone. */
  hasOwnTable: boolean;
  onClose: () => void;
  onTryExample: () => void;
}

const noopSubscribe = () => () => {};
const isTouch = () => !window.matchMedia("(pointer: fine)").matches;

/** The written part of the guide: a few short pages. Escape or Skip closes it. */
export function QuickstartDialog({ open, hasOwnTable, onClose, onTryExample }: QuickstartDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      el.querySelector<HTMLElement>("[data-primary]")?.focus();
    }
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-labelledby="quickstart-title"
      className="unsaved-dialog m-auto w-[min(92vw,480px)] border border-ink-line bg-ink-bg p-5 text-ink-text"
    >
      {/* Mounted per opening, so it always starts on the first page. */}
      {open && <Pages hasOwnTable={hasOwnTable} onClose={onClose} onTryExample={onTryExample} />}
    </dialog>
  );
}

function Pages({ hasOwnTable, onClose, onTryExample }: Omit<QuickstartDialogProps, "open">) {
  const [index, setIndex] = useState(0);
  const touch = useSyncExternalStore(noopSubscribe, isTouch, () => false);
  const pages = GUIDE_PAGES.filter((p) => !(touch && p.only === "desktop"));
  const page = pages[index];
  const isLast = index === pages.length - 1;
  const shown = (line: GuideLine) => typeof line === "string" || line.only === (touch ? "touch" : "desktop");

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h2 id="quickstart-title" className="display-700 text-[13px]">
          {page.title}
        </h2>
        <div className="flex">
          {pages.map((p, i) => (
            <button
              key={p.title}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={p.title}
              aria-current={i === index ? "step" : undefined}
              className="group p-1.5"
            >
              <span className={`block h-1.5 w-1.5 ${i === index ? "bg-ink-text" : "bg-ink-dim group-hover:bg-ink-muted"}`} />
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 min-h-[190px] text-[12px] leading-relaxed text-ink-soft">
        {page.lines && (
          <ul className="flex flex-col gap-3">
            {page.lines.filter(shown).map((line) => {
              const text = typeof line === "string" ? line : line.text;
              return (
                <li key={text}>
                  <GuideText text={text} />
                </li>
              );
            })}
          </ul>
        )}
        {page.shortcuts && (
          <dl className="grid grid-cols-[auto_1fr] text-[11px]">
            {page.shortcuts.map(([label, keys]) => (
              <div key={label} className="contents">
                <dt className="border-b border-ink-hair py-1 pr-6 text-ink-muted">{label}</dt>
                <dd className="border-b border-ink-hair py-1 text-right text-ink-text">
                  <GuideText text={keys} />
                </dd>
              </div>
            ))}
          </dl>
        )}
        {page.footer && (
          <p className="mt-3 text-[11px] text-ink-muted">
            <GuideText text={page.footer} />
          </p>
        )}
      </div>

      {hasOwnTable && <p className="mt-4 text-right text-[11px] text-ink-muted">{GUIDE_LABELS.exampleIsSafe}</p>}
      <div className={`${hasOwnTable ? "mt-2" : "mt-5"} flex flex-wrap items-center gap-2`}>
        <button type="button" onClick={onClose} className="btn mr-auto">
          {GUIDE_LABELS.skip}
        </button>
        {index > 0 && (
          <button type="button" onClick={() => setIndex(index - 1)} className="btn">
            {GUIDE_LABELS.back}
          </button>
        )}
        <button type="button" onClick={onTryExample} className={`btn ${isLast ? "btn-inv" : ""}`}>
          {GUIDE_LABELS.tryExample}
        </button>
        {!isLast && (
          <button type="button" data-primary onClick={() => setIndex(index + 1)} className="btn btn-inv">
            {GUIDE_LABELS.next}
          </button>
        )}
      </div>
    </>
  );
}
