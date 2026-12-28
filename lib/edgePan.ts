/** Panning the canvas while a module is carried near its edge. All values are screen px. */

interface Point {
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Edges that may pan. */
export interface Edges {
  left: boolean;
  right: boolean;
  top: boolean;
  bottom: boolean;
}

export const NO_EDGES: Edges = { left: false, right: false, top: false, bottom: false };

/** How close to an edge panning starts. */
const ZONE = 72;
/** Space left next to the table's end when panning stops there. */
const PADDING = 48;
/** At the edge itself, in px per second. */
const MAX_SPEED = 1100;
/** How far towards an edge a module picked up next to it must move before that edge pans. */
const ARM_DISTANCE = 24;
/** Longest frame to pan for, so a hiccup doesn't make the table jump. */
const MAX_FRAME = 50;

/** Adds the edges that the pointer has moved towards, or has been away from, since pickup. */
export function armEdges(armed: Edges, pointer: Point, start: Point, canvas: Box): Edges {
  // Still over the toolbar
  if (pointer.y < canvas.top) return armed;
  return {
    left: armed.left || pointer.x > canvas.left + ZONE || start.x - pointer.x > ARM_DISTANCE,
    right: armed.right || pointer.x < canvas.right - ZONE || pointer.x - start.x > ARM_DISTANCE,
    top: armed.top || pointer.y > canvas.top + ZONE || start.y - pointer.y > ARM_DISTANCE,
    bottom: armed.bottom || pointer.y < canvas.bottom - ZONE || pointer.y - start.y > ARM_DISTANCE,
  };
}

/** Speeds up from 0 where the zone starts to the maximum at the edge and beyond. */
function distance(toEdge: number, elapsed: number): number {
  const depth = Math.min(1, Math.max(0, 1 - toEdge / ZONE));
  return depth * depth * MAX_SPEED * (Math.min(elapsed, MAX_FRAME) / 1000);
}

/**
 * How far to move the table this frame. It only moves to bring in a part that is out of view, so it
 * stops at its own ends and can't be lost.
 */
export function edgePanStep(pointer: Point, canvas: Box, table: Box, edges: Edges, elapsed: number): { dx: number; dy: number } {
  if (pointer.y < canvas.top) return { dx: 0, dy: 0 };
  const step = (allowed: boolean, toEdge: number, hidden: number) =>
    allowed ? Math.min(distance(toEdge, elapsed), Math.max(0, hidden)) : 0;
  return {
    dx:
      step(edges.left, pointer.x - canvas.left, canvas.left + PADDING - table.left) -
      step(edges.right, canvas.right - pointer.x, table.right - (canvas.right - PADDING)),
    dy:
      step(edges.top, pointer.y - canvas.top, canvas.top + PADDING - table.top) -
      step(edges.bottom, canvas.bottom - pointer.y, table.bottom - (canvas.bottom - PADDING)),
  };
}
