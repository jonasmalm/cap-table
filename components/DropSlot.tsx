"use client";

import { useDndContext, useDroppable } from "@dnd-kit/core";

interface DropSlotProps {
  index: number;
  children?: React.ReactNode;
}

/** Minimum width when a drag is in progress so the slot can receive pointer events and drops. */
const DROP_SLOT_MIN_WIDTH_DRAGGING = 24;

export function DropSlot({ index, children }: DropSlotProps) {
  const { active: activeDrag } = useDndContext();
  const { setNodeRef, isOver } = useDroppable({
    id: `slot-${index}`,
    data: { type: "slot" as const, index },
  });

  const isDragActive = activeDrag !== null;
  const isOverThisSlot = isOver;

  // When not dragging: zero width so modules sit flush. When dragging: min width so slot is
  // hittable, and it visibly grows further on hover to separate the two modules. This is safe
  // to animate: collision detection (app/page.tsx) picks the slot nearest the pointer rather
  // than depending on precise rect overlap, and droppable rects are re-measured periodically
  // during the drag instead of being frozen at drag start.
  const showExpandedDropZone = isOverThisSlot;
  const showMinWidthForDrag = isDragActive && !isOverThisSlot;

  return (
    <div
      ref={setNodeRef}
      className={`
        flex-shrink-0 flex items-stretch transition-all duration-150
        ${showExpandedDropZone
          ? "min-w-[80px] rounded-lg border-2 border-dashed border-blue-500 bg-blue-500/10 justify-center items-center"
          : "border-0 border-transparent"
        }
        ${!showExpandedDropZone && !showMinWidthForDrag ? "w-0 min-w-0 min-h-0" : ""}
      `}
      style={showMinWidthForDrag ? { minWidth: DROP_SLOT_MIN_WIDTH_DRAGGING } : undefined}
    >
      {isOverThisSlot && (
        <span className="text-xs font-medium text-blue-400 whitespace-nowrap">Drop here</span>
      )}
    </div>
  );
}
