"use client";

import { useRef } from "react";
import { useDraggable } from "@dnd-kit/core";
import type { ModuleTypeId } from "@/types/modules";
import { MODULE_LABELS } from "@/types/modules";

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
      className={`
        rounded-lg border border-zinc-600 bg-zinc-800/90 px-4 py-2.5 text-sm font-medium
        text-zinc-200 shadow-sm transition hover:border-zinc-500 hover:bg-zinc-700/90
        active:scale-[0.98]
        ${isDragging ? "opacity-50 cursor-grabbing" : "cursor-grab"}
      `}
    >
      {MODULE_LABELS[type]}
    </button>
  );
}

const headerButtonClass =
  "rounded-lg border border-zinc-600 bg-zinc-800/90 px-4 py-2.5 text-sm font-medium text-zinc-200 shadow-sm transition hover:border-zinc-500 hover:bg-zinc-700/90 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed";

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
    <header className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-900/95 px-4 py-3 shadow-sm">
      <span className="mr-2 text-xs font-medium uppercase tracking-wider text-zinc-500">
        Add module
      </span>
      {MODULE_TYPES.map((type) => (
        <PaletteItem key={type} type={type} />
      ))}

      <div className="ml-auto flex items-center gap-2">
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
        <div className="h-5 w-px bg-zinc-700" />
        <button
          type="button"
          onClick={onSave}
          disabled={saveDisabled}
          className="rounded-lg border border-zinc-600 bg-zinc-800/90 px-4 py-2.5 text-sm font-medium text-zinc-200 shadow-sm transition hover:border-zinc-500 hover:bg-zinc-700/90 active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-lg border border-zinc-600 bg-zinc-800/90 px-4 py-2.5 text-sm font-medium text-zinc-200 shadow-sm transition hover:border-zinc-500 hover:bg-zinc-700/90 active:scale-[0.98]"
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
