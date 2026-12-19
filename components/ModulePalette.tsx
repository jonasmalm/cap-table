"use client";

import { useRef } from "react";
import { useDraggable } from "@dnd-kit/core";
import type { ModuleTypeId } from "@/types/modules";
import { MODULE_LABELS } from "@/types/modules";
import { accentOf } from "./moduleTheme";

/** Shareholder is fixed at index 0 and not in the menu. */
const MODULE_TYPES: ModuleTypeId[] = [
  "priced-round",
  "convertible",
  "conversion",
  "options-pool",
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
    </header>
  );
}
