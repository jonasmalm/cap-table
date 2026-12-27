"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** A yes/no question in a modal. Escape and Cancel (focused first, the safe choice) cancel. */
export function ConfirmDialog({ open, title, children, confirmLabel, onConfirm, onCancel }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      cancelRef.current?.focus();
    }
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      aria-labelledby="confirm-title"
      className="unsaved-dialog m-auto w-[min(92vw,420px)] border border-ink-line bg-ink-bg p-5 text-ink-text"
    >
      <h2 id="confirm-title" className="display-700 text-[13px]">
        {title}
      </h2>
      <p className="mt-3 text-[12px] text-ink-soft">{children}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button ref={cancelRef} type="button" onClick={onCancel} className="btn">
          Cancel
        </button>
        <button type="button" onClick={onConfirm} className="btn btn-inv">
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
