"use client";

import { useEffect, useRef } from "react";

interface UnsavedChangesDialogProps {
  open: boolean;
  fileName: string;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

/** Asked before another document replaces one with unsaved changes. Escape cancels. */
export function UnsavedChangesDialog({ open, fileName, onSave, onDiscard, onCancel }: UnsavedChangesDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      aria-labelledby="unsaved-title"
      className="unsaved-dialog m-auto w-[min(92vw,420px)] border border-ink-line bg-ink-bg p-5 text-ink-text"
    >
      <h2 id="unsaved-title" className="display-700 text-[13px]">
        Unsaved changes
      </h2>
      <p className="mt-3 text-[12px] text-ink-soft">
        <span className="text-ink-text">{fileName}</span> has changes that haven&apos;t been saved. Opening another
        cap table will replace them.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn">
          Cancel
        </button>
        <button type="button" onClick={onDiscard} className="btn">
          Discard
        </button>
        {/* autoFocus: Enter saves, the safe choice. */}
        <button type="button" onClick={onSave} className="btn btn-inv" autoFocus>
          Save
        </button>
      </div>
    </dialog>
  );
}
