"use client";

import { createContext, useContext } from "react";
import type { MutableRefObject } from "react";
import type { ModuleTypeId } from "@/types/modules";
import type { SpringPreset } from "@/lib/motion";

/** What is being carried right now (set on drag start, cleared on drop/cancel). */
export interface ActiveDrag {
  kind: "palette" | "module";
  moduleType: ModuleTypeId;
  /** Module id for `kind: "module"`. */
  id?: string;
  /** Layout (unscaled, content-space) width of the carried card: the gap opens to this. */
  width: number;
  /** Layout height of the carried card. */
  height: number;
}

/** Imperative hooks the Canvas exposes so drops/undo can animate the layout change they cause. */
export interface CanvasMotionApi {
  /** Record every column's position; the next layout change slides columns from there. */
  snapshot(): void;
  /** On the next layout change, fly this column in from `fromRect` (screen space) and settle. */
  land(
    moduleId: string,
    fromRect: DOMRect,
    options: { isNew: boolean; preset?: SpringPreset; /** Play the lock-in "click" on contact (drops, not returns). */ click?: boolean }
  ): void;
  /**
   * Zoom out (never in) and pan so every module is visible. If they still don't fit at a readable
   * size, `align` picks which end of the table to show.
   */
  fit(align: "start" | "end"): void;
}

export interface DragFeel {
  active: ActiveDrag | null;
  /** True briefly after a module was dropped on the delete zone (bin closes and shakes). */
  deleting: boolean;
  /** Current canvas zoom; written by Canvas, read by the drag overlay. */
  scaleRef: MutableRefObject<number>;
  canvasApi: MutableRefObject<CanvasMotionApi | null>;
}

export const DragFeelContext = createContext<DragFeel | null>(null);

export function useDragFeel(): DragFeel {
  const ctx = useContext(DragFeelContext);
  if (!ctx) throw new Error("useDragFeel must be used inside DragFeelContext");
  return ctx;
}
