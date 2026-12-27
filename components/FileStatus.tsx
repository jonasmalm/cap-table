"use client";

import type { SaveStatus } from "@/lib/useDocument";
import type { Notice } from "@/lib/useNotices";

const STATUS_LABEL: Record<SaveStatus, string> = {
  new: "New",
  saved: "Saved",
  unsaved: "Unsaved",
  failed: "Save failed",
};

/** Two lines next to Save: the save state (coloured) over the file name. */
export function SaveStatusLabel({ status, fileName, className = "" }: { status: SaveStatus; fileName: string; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col justify-center leading-tight ${className}`} aria-live="polite">
      <span className={`save-status save-status-${status} display-700 text-[10px]`}>{STATUS_LABEL[status]}</span>
      <span className="truncate text-[11px] text-ink-soft" title={fileName}>
        {fileName}
      </span>
    </div>
  );
}

/** Autosave on/off. Only offered where files can be written in place (Chrome/Edge desktop). */
export function AutosaveSwitch({
  on,
  onChange,
  className = "",
  labelClassName = "",
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  className?: string;
  /** e.g. hide the word on narrower screens, leaving just the switch. */
  labelClassName?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Autosave"
      onClick={() => onChange(!on)}
      title={
        on
          ? "Autosave is on: changes are written to the open file"
          : "Autosave is off: Save always asks where to save, so files are never overwritten"
      }
      className={`btn ${className}`}
    >
      <span aria-hidden className={`mini-switch ${on ? "is-on" : ""}`}>
        <span className="mini-switch-knob" />
      </span>
      <span className={labelClassName}>Autosave</span>
    </button>
  );
}

/** Closable warnings floating under the Save / Open buttons. */
export function NoticeList({
  notices,
  onDismiss,
  className = "",
}: {
  notices: Notice[];
  onDismiss: (key: string) => void;
  className?: string;
}) {
  if (notices.length === 0) return null;
  return (
    <div className={`z-40 flex w-80 max-w-[calc(100vw-1.5rem)] flex-col gap-2 ${className}`}>
      {notices.map((n) => (
        <div
          key={n.key}
          role={n.kind === "error" ? "alert" : "status"}
          className={`notice notice-${n.kind} flex items-start gap-2 border border-ink-line bg-ink-bg py-2 pl-3 pr-1`}
        >
          <p className="flex-1 py-0.5 text-[11px] leading-snug text-ink-text">{n.text}</p>
          <button
            type="button"
            onClick={() => onDismiss(n.key)}
            aria-label="Close"
            title="Close"
            className="flex h-6 w-6 flex-shrink-0 items-center justify-center text-[14px] text-ink-muted hover:text-ink-text"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
