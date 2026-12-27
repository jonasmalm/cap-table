"use client";

import { GUIDE_LABELS } from "@/content/guide";
import { usePopover } from "@/components/usePopover";

/** The ? in the bottom right corner, with a small menu above it. */
export function HelpButton({ onQuickstart }: { onQuickstart: () => void }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="fixed bottom-4 right-4 z-[55]">
      {open && (
        <div className="header-popover absolute bottom-full right-0 mb-2 flex w-44 flex-col gap-2 border border-ink-line bg-ink-bg p-3">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onQuickstart();
            }}
            className="btn w-full"
          >
            {GUIDE_LABELS.quickstart}
          </button>
          <a href="/docs" target="_blank" rel="noopener" onClick={() => setOpen(false)} className="btn w-full">
            {GUIDE_LABELS.docs}
          </a>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={GUIDE_LABELS.help}
        title={GUIDE_LABELS.help}
        className={`btn w-9 justify-center px-0 font-mono text-[14px] ${open ? "btn-inv" : "!bg-ink-bg"}`}
      >
        ?
      </button>
    </div>
  );
}
