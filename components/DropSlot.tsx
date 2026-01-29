"use client";

import { useDroppable } from "@dnd-kit/core";

interface DropSlotProps {
  index: number;
  children?: React.ReactNode;
}

export function DropSlot({ index, children }: DropSlotProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `slot-${index}`,
    data: { type: "slot" as const, index },
  });

  const active = isOver;

  return (
    <div
      ref={setNodeRef}
      className={`
        min-h-[60px] min-w-[120px] rounded-lg border-2 border-dashed transition-colors
        flex items-center justify-center flex-shrink-0
        ${active ? "border-blue-500 bg-blue-500/10" : "border-zinc-700 border-transparent hover:border-zinc-600"}
      `}
    >
      {children}
      {active && (
        <span className="text-xs font-medium text-blue-400">Drop here</span>
      )}
    </div>
  );
}
