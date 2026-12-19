"use client";

import { useRef } from "react";
import { useDraggable } from "@dnd-kit/core";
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

interface ModulePaletteProps {
  onSave: () => void;
  onLoad: (file: File) => void;
  saveDisabled?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

interface PaletteItemProps {
  type: ModuleTypeId;
}

function PaletteItem({ type }: PaletteItemProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette-${type}`,
    data: { type: "palette" as const, moduleType: type },
  });

  return (
    <button
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      type="button"
      data-drag-kind="palette"
      data-palette-type={type}
      className={`btn palette-chip ${isDragging ? "is-lifted cursor-grabbing" : "cursor-grab"}`}
    >
      <span aria-hidden className="palette-chip-swatch h-2.5 w-2.5 flex-shrink-0" style={{ background: accentOf(type) }} />
      {MODULE_LABELS[type]}
    </button>
  );
}

const headerButtonClass = "btn w-9 justify-center px-0 font-mono text-[14px]";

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

  return (
    <header className="flex h-16 min-h-16 items-stretch border-b border-ink-line bg-ink-bg">
      <div className="flex items-center gap-2 px-4">
        <span className="display-700 mr-2 text-[10px] text-ink-muted">
          Add module
        </span>
        {MODULE_TYPES.map((type) => (
          <PaletteItem key={type} type={type} />
        ))}
      </div>

      <div className="ml-auto flex items-center gap-2 border-l border-ink-line px-4">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className={headerButtonClass}
        >
          ↶
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          className={headerButtonClass}
        >
          ↷
        </button>
      </div>
      <div className="flex items-center border-l border-ink-line px-4">
        <ThemeToggle />
      </div>
      <div className="flex items-center gap-2 border-l border-ink-line px-4">
        <button
          type="button"
          onClick={onSave}
          disabled={saveDisabled}
          className="btn btn-inv"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="btn"
        >
          Load
        </button>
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
      </div>
      <div className="flex items-center border-l border-ink-line px-4">
        <a
          href="https://github.com/jonasmalm/cap-table"
          target="_blank"
          rel="noopener noreferrer"
          title="View on GitHub"
          aria-label="GitHub repository"
          className={headerButtonClass}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden>
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
        </a>
      </div>
    </header>
  );
}
