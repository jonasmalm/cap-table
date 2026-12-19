"use client";

import { useDroppable } from "@dnd-kit/core";

interface DropSlotProps {
  index: number;
  /** Width (layout px) to open to while a card hovers this slot; 0 keeps the slot closed. */
  openWidth: number;
  /** Accent of the carried module, used for the socket outline. */
  accent: string;
  /** Whether any drag is in progress (enables the spring transition). */
  dragging: boolean;
}

/**
 * Insertion point between two columns. Closed it takes no space; while a card hovers it, it opens
 * to exactly the card's width with a spring, so the neighbours glide apart and leave a recessed
 * "socket" the card visibly fits into. Hit testing doesn't depend on its width: collision
 * detection (app/page.tsx) picks the slot nearest the pointer.
 */
export function DropSlot({ index, openWidth, accent, dragging }: DropSlotProps) {
  const { setNodeRef } = useDroppable({
    id: `slot-${index}`,
    data: { type: "slot" as const, index },
  });

  const open = openWidth > 0;

  return (
    <div
      ref={setNodeRef}
      className={`drop-slot flex-shrink-0 relative ${dragging ? "is-dragging" : ""}`}
      style={{ width: openWidth }}
    >
      <div
        className={`socket ${open ? "is-open" : ""}`}
        style={{ "--socket-accent": accent } as React.CSSProperties}
      />
    </div>
  );
}
