"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useDndContext, useDndMonitor, useDraggable } from "@dnd-kit/core";
import type { ModuleTypeId } from "@/types/modules";
import { MODULE_LABELS } from "@/types/modules";
import { accentOf } from "./moduleTheme";
import { ThemeToggle } from "./ThemeToggle";
import { AutosaveSwitch, NoticeList, SaveStatusLabel } from "./FileStatus";
import type { SaveStatus } from "@/lib/useDocument";
import type { Notice } from "@/lib/useNotices";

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
  onLoad: () => void;
  /** Start over from the starting table (asks first). */
  onNew: () => void;
  onCopyLink: () => void;
  /** Name of the open document and its save state. */
  fileName: string;
  saveStatus: SaveStatus;
  /** Autosave is offered only where files can be written in place. */
  canAutosave: boolean;
  autosave: boolean;
  onAutosaveChange: (on: boolean) => void;
  notices: Notice[];
  onDismissNotice: (key: string) => void;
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
      className={`btn palette-chip ${variant === "menu" ? "w-full" : "flex-shrink-0 whitespace-nowrap"} ${isDragging ? "is-lifted cursor-grabbing" : "cursor-grab"}`}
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

/**
 * Whether the module chips should collapse into the Add module menu: as soon as the header
 * would overflow with them in the row (rather than letting their labels wrap). The width the
 * full row needed is remembered, and the chips come back once the header is that wide again.
 */
function useCompactPalette(headerRef: React.RefObject<HTMLElement | null>) {
  const [compact, setCompact] = useState(false);
  const compactRef = useRef(false);
  const fullWidthRef = useRef(0);

  const check = () => {
    const header = headerRef.current;
    if (!header) return;
    if (!compactRef.current) {
      if (header.scrollWidth > header.clientWidth + 1) {
        fullWidthRef.current = header.scrollWidth;
        compactRef.current = true;
        setCompact(true);
      }
    } else if (header.clientWidth >= fullWidthRef.current) {
      compactRef.current = false;
      setCompact(false);
    }
  };
  const checkRef = useRef(check);
  useLayoutEffect(() => {
    checkRef.current = check;
    // The header's contents change too (autosave appearing, notices), not only its size.
    // Measuring layout before paint is what a layout effect is for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    check();
  });
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const ro = new ResizeObserver(() => checkRef.current());
    ro.observe(header);
    return () => ro.disconnect();
  }, [headerRef]);

  return compact;
}

/** Shown only with a mouse or trackpad (hidden on phones and tablets). */
const fineOnly = "hidden [@media(pointer:fine)]:flex";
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
  onNew,
  onCopyLink,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  fileName,
  saveStatus,
  canAutosave,
  autosave,
  onAutosaveChange,
  notices,
  onDismissNotice,
}: ModulePaletteProps) {
  const headerRef = useRef<HTMLElement>(null);
  const compact = useCompactPalette(headerRef);
  const { open: addOpen, setOpen: setAddOpen, ref: addRef } = usePopover();
  const { open: moreOpen, setOpen: setMoreOpen, ref: moreRef } = usePopover();
  const { open: saveMenuOpen, setOpen: setSaveMenuOpen, ref: saveMenuRef } = usePopover();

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
    <header ref={headerRef} className="relative z-[60] flex h-16 min-h-16 items-stretch border-b border-ink-line bg-ink-bg">
      {/* relative + z-60: the menus below must sit above the canvas, incl. its frozen name column (z-50). */}
      {/* ── Module chips in one row, while they fit unwrapped (always from md up) ── */}
      {!compact && (
        <div className="hidden flex-shrink-0 items-center gap-2 px-4 md:flex">
          <span className="display-700 mr-2 whitespace-nowrap text-[10px] text-ink-muted">Add module</span>
          {MODULE_TYPES.map((type) => (
            <PaletteItem key={type} type={type} variant="bar" />
          ))}
        </div>
      )}

      {/* ── Otherwise: Add module menu ─────────────────────────────────────────── */}
      <div ref={addRef} className={`relative flex-shrink-0 items-center px-2 min-[400px]:px-3 ${compact ? "flex" : "flex md:hidden"}`}>
        <button
          type="button"
          data-palette-home
          onClick={() => setAddOpen((o) => !o)}
          aria-expanded={addOpen}
          aria-haspopup="true"
          className={`btn whitespace-nowrap ${addOpen ? "btn-inv" : ""}`}
        >
          <span>
            + Add<span className="max-[399px]:hidden"> module</span>
          </span>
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

      <div className="ml-auto" />

      <div className="relative hidden flex-shrink-0 items-center gap-2 border-l border-ink-line px-4 md:flex">
        <SaveStatusLabel status={saveStatus} fileName={fileName} className="mr-1 w-[9ch] 2xl:w-[14.75ch]" />
        <button type="button" onClick={onNew} title="Start over from the starting cap table" className="btn">
          New
        </button>
        {/* Save, plus a menu with Copy sharable link and (where files can be written in place) Autosave. */}
        <div ref={saveMenuRef} className="relative flex">
          <button type="button" onClick={onSave} title="Save (Ctrl+S)" className="btn btn-inv">
            Save
          </button>
          <button
            type="button"
            onClick={() => setSaveMenuOpen((o) => !o)}
            aria-expanded={saveMenuOpen}
            aria-haspopup="true"
            aria-label="Save options"
            title={canAutosave ? (autosave ? "Share link, autosave (on)" : "Share link, autosave (off)") : "Share link"}
            className="btn btn-inv save-menu-toggle relative w-6 justify-center px-0"
          >
            ▾
            {autosave && <span aria-hidden className="save-menu-auto-dot" />}
          </button>
          {saveMenuOpen && (
            <div className={`${popoverClass} right-0 w-52`}>
              <button
                type="button"
                onClick={() => {
                  onCopyLink();
                  setSaveMenuOpen(false);
                }}
                className="btn w-full"
              >
                Copy sharable link
              </button>
              {canAutosave && (
                <>
                  <div aria-hidden className="border-t border-ink-line" />
                  <AutosaveSwitch on={autosave} onChange={onAutosaveChange} className="w-full" />
                  <p className="text-[10px] leading-snug text-ink-muted">
                    Autosave writes to the open file as you edit
                  </p>
                </>
              )}
            </div>
          )}
        </div>
        <button type="button" onClick={onLoad} title="Open (Ctrl+O)" className="btn">
          Open
        </button>
        <NoticeList notices={notices} onDismiss={onDismissNotice} className="absolute right-4 top-full mt-2" />
      </div>

      {/* ── Narrow screens: sharing a link is the way to pass a table on (phones don't do files) ── */}
      <div className="flex flex-shrink-0 items-center border-l border-ink-line px-2 min-[400px]:px-3 md:hidden">
        <button type="button" onClick={onCopyLink} title="Copy sharable link" className="btn whitespace-nowrap">
          <span>
            Share<span className="max-[399px]:hidden"> link</span>
          </span>
        </button>
      </div>

      <div className="flex flex-shrink-0 items-center gap-1 border-l border-ink-line px-2 min-[400px]:gap-2 min-[400px]:px-3 md:px-4">{undoRedo}</div>

      <div className="hidden flex-shrink-0 items-center border-l border-ink-line px-4 md:flex">
        <ThemeToggle />
      </div>
      <div className="hidden flex-shrink-0 items-center border-l border-ink-line px-4 md:flex">
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" title="View on GitHub" aria-label="GitHub repository" className={headerButtonClass}>
          <GitHubIcon />
        </a>
      </div>

      {/* ── Narrow screens: overflow menu ─────────────────────────────────────── */}
      <div ref={moreRef} className="relative flex items-center border-l border-ink-line px-2 min-[400px]:px-3 md:hidden">
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          aria-haspopup="true"
          aria-label="More"
          title="More"
          className={`${headerButtonClass} relative ${moreOpen ? "btn-inv" : ""}`}
        >
          ⋯
          {(saveStatus === "unsaved" || saveStatus === "failed") && (
            <span aria-hidden className={`save-status-dot save-status-dot-${saveStatus} ${fineOnly}`} />
          )}
        </button>
        {moreOpen && (
          <div className={`${popoverClass} right-3 w-48`}>
            <div className="flex items-center justify-between">
              <span className="display-700 text-[10px] text-ink-muted">Theme</span>
              <ThemeToggle />
            </div>
            {/* Files only where there's a mouse: a narrow desktop window, not a phone. */}
            <div className={`flex-col gap-2 ${fineOnly}`}>
              <SaveStatusLabel status={saveStatus} fileName={fileName} />
              <button
                type="button"
                onClick={() => {
                  onSave();
                  setMoreOpen(false);
                }}
                className="btn btn-inv w-full justify-center"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  onLoad();
                  setMoreOpen(false);
                }}
                className="btn w-full justify-center"
              >
                Open
              </button>
              {canAutosave && <AutosaveSwitch on={autosave} onChange={onAutosaveChange} className="w-full justify-center" />}
            </div>
            <button
              type="button"
              onClick={() => {
                onNew();
                setMoreOpen(false);
              }}
              className="btn w-full justify-center"
            >
              New
            </button>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="btn w-full justify-center">
              <GitHubIcon />
              GitHub
            </a>
          </div>
        )}
        {!moreOpen && <NoticeList notices={notices} onDismiss={onDismissNotice} className="absolute right-3 top-full mt-2" />}
      </div>
    </header>
  );
}
