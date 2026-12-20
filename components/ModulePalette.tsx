"use client";

import { useEffect, useRef, useState } from "react";
import { useDndContext, useDndMonitor, useDraggable } from "@dnd-kit/core";
import type { ModuleTypeId } from "@/types/modules";
import { MODULE_LABELS } from "@/types/modules";
import { accentOf } from "./moduleTheme";
import { ThemeToggle } from "./ThemeToggle";

/** Shareholder is fixed at index 0 and not in the menu. */
const MODULE_TYPES: ModuleTypeId[] = [
  "convertible",
  "conversion",
  "options-pool",
  "priced-round",
  "stock-split",
  "totals",
];

/**
 * The chips exist twice: in the header row (wide screens) and in the "Add module" menu (narrow
 * screens). `variant` keeps their drag ids and DOM keys apart.
 */
export type PaletteVariant = "bar" | "menu";

/** `data-palette-key` of a chip, used by page.tsx to find it for pickup and fly-home animations. */
export const paletteKey = (type: ModuleTypeId, variant: PaletteVariant) => `${variant}-${type}`;

interface ModulePaletteProps {
  onSave: () => void;
  onLoad: (file: File) => void;
  saveDisabled?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

function PaletteItem({ type, variant }: { type: ModuleTypeId; variant: PaletteVariant }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: variant === "bar" ? `palette-${type}` : `palette-${variant}-${type}`,
    data: { type: "palette" as const, moduleType: type, variant },
  });

  return (
    <button
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      type="button"
      data-drag-kind="palette"
      data-palette-key={paletteKey(type, variant)}
      className={`btn palette-chip ${variant === "menu" ? "w-full" : ""} ${isDragging ? "is-lifted cursor-grabbing" : "cursor-grab"}`}
    >
      <span aria-hidden className="palette-chip-swatch h-2.5 w-2.5 flex-shrink-0" style={{ background: accentOf(type) }} />
      {MODULE_LABELS[type]}
    </button>
  );
}

/** Open state for a header menu; closes on a pointer down outside it or on Escape. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return { open, setOpen, ref };
}

const headerButtonClass = "btn w-9 justify-center px-0 font-mono text-[14px]";
const popoverClass = "header-popover absolute top-full z-50 mt-1 flex flex-col gap-2 border border-ink-line bg-ink-bg p-3";

function GitHubIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

const GITHUB_URL = "https://github.com/jonasmalm/cap-table";

export function ModulePalette({
  onSave,
  onLoad,
  saveDisabled,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: ModulePaletteProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { open: addOpen, setOpen: setAddOpen, ref: addRef } = usePopover();
  const { open: moreOpen, setOpen: setMoreOpen, ref: moreRef } = usePopover();

  // A chip dragged out of the Add menu must stay mounted while it is carried, so the menu is only
  // hidden during the drag and closed once the drop is done.
  const { active } = useDndContext();
  const draggingFromMenu = active?.data.current?.variant === "menu";
  useDndMonitor({
    onDragEnd: () => setAddOpen(false),
    onDragCancel: () => setAddOpen(false),
  });

  const undoRedo = (
    <>
      <button type="button" onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo" className={headerButtonClass}>
        ↶
      </button>
      <button type="button" onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Y)" aria-label="Redo" className={headerButtonClass}>
        ↷
      </button>
    </>
  );

  return (
    <header className="relative z-[60] flex h-16 min-h-16 items-stretch border-b border-ink-line bg-ink-bg">
      {/* relative + z-60: the menus below must sit above the canvas, incl. its frozen name column (z-50). */}
      {/* ── Wide screens: everything in one row ───────────────────────────────── */}
      <div className="hidden items-center gap-2 px-4 md:flex">
        <span className="display-700 mr-2 text-[10px] text-ink-muted">Add module</span>
        {MODULE_TYPES.map((type) => (
          <PaletteItem key={type} type={type} variant="bar" />
        ))}
      </div>

      {/* ── Narrow screens: Add module menu ───────────────────────────────────── */}
      <div ref={addRef} className="relative flex items-center px-3 md:hidden">
        <button
          type="button"
          data-palette-home
          onClick={() => setAddOpen((o) => !o)}
          aria-expanded={addOpen}
          aria-haspopup="true"
          className={`btn ${addOpen ? "btn-inv" : ""}`}
        >
          + Add module
        </button>
        {addOpen && (
          <div className={`${popoverClass} left-3 w-56`} style={draggingFromMenu ? { visibility: "hidden" } : undefined}>
            <span className="display-700 text-[10px] text-ink-muted">Drag onto the canvas</span>
            {MODULE_TYPES.map((type) => (
              <PaletteItem key={type} type={type} variant="menu" />
            ))}
          </div>
        )}
      </div>

      <div className="ml-auto flex items-center gap-2 border-l border-ink-line px-3 md:px-4">{undoRedo}</div>

      <div className="hidden items-center border-l border-ink-line px-4 md:flex">
        <ThemeToggle />
      </div>
      <div className="hidden items-center gap-2 border-l border-ink-line px-4 md:flex">
        <button type="button" onClick={onSave} disabled={saveDisabled} className="btn btn-inv">
          Save
        </button>
        <button type="button" onClick={() => fileInputRef.current?.click()} className="btn">
          Load
        </button>
      </div>
      <div className="hidden items-center border-l border-ink-line px-4 md:flex">
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" title="View on GitHub" aria-label="GitHub repository" className={headerButtonClass}>
          <GitHubIcon />
        </a>
      </div>

      {/* ── Narrow screens: overflow menu ─────────────────────────────────────── */}
      <div ref={moreRef} className="relative flex items-center border-l border-ink-line px-3 md:hidden">
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          aria-haspopup="true"
          aria-label="More"
          title="More"
          className={`${headerButtonClass} ${moreOpen ? "btn-inv" : ""}`}
        >
          ⋯
        </button>
        {moreOpen && (
          <div className={`${popoverClass} right-3 w-48`}>
            <div className="flex items-center justify-between">
              <span className="display-700 text-[10px] text-ink-muted">Theme</span>
              <ThemeToggle />
            </div>
            <button
              type="button"
              onClick={() => {
                onSave();
                setMoreOpen(false);
              }}
              disabled={saveDisabled}
              className="btn btn-inv w-full justify-center"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                fileInputRef.current?.click();
                setMoreOpen(false);
              }}
              className="btn w-full justify-center"
            >
              Load
            </button>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="btn w-full justify-center">
              <GitHubIcon />
              GitHub
            </a>
          </div>
        )}
      </div>

      {/* Shared by both layouts; lives outside the menus so closing one doesn't drop the pick. */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onLoad(file);
          e.target.value = "";
        }}
      />
    </header>
  );
}
