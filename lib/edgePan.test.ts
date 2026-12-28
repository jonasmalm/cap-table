import { describe, expect, it } from "vitest";
import { armEdges, edgePanStep, NO_EDGES } from "@/lib/edgePan";

const canvas = { left: 0, top: 100, right: 1000, bottom: 700 };
/** Reaches out of view on every side. */
const large = { left: -2000, top: -1000, right: 3000, bottom: 2000 };
const all = { left: true, right: true, top: true, bottom: true };
const middle = { x: 500, y: 400 };

describe("edgePanStep", () => {
  const step = (pointer: { x: number; y: number }, table = large, edges = all) =>
    edgePanStep(pointer, canvas, table, edges, 16);

  it("does nothing away from the edges or over the toolbar", () => {
    expect(step(middle)).toEqual({ dx: 0, dy: 0 });
    expect(step({ x: 5, y: 50 })).toEqual({ dx: 0, dy: 0 });
  });

  it("moves the table away from the edge, faster closer to it", () => {
    expect(step({ x: 10, y: 400 }).dx).toBeGreaterThan(0);
    expect(step({ x: 990, y: 400 }).dx).toBeLessThan(0);
    expect(step({ x: 500, y: 110 }).dy).toBeGreaterThan(0);
    expect(step({ x: 500, y: 690 }).dy).toBeLessThan(0);
    expect(step({ x: 5, y: 400 }).dx).toBeGreaterThan(step({ x: 50, y: 400 }).dx);
    // Outside the window counts as the edge
    expect(step({ x: 1400, y: 400 })).toEqual(step({ x: 1000, y: 400 }));
  });

  it("stops at the table's ends, however long the pointer is held", () => {
    const hold = (x: number) => {
      const table = { ...large };
      for (let i = 0; i < 2000; i++) {
        const { dx } = step({ x, y: 400 }, table);
        table.left += dx;
        table.right += dx;
      }
      return table;
    };
    expect(hold(0).left).toBeCloseTo(48);
    expect(hold(1000).right).toBeCloseTo(952);
  });

  it("leaves a table that fits, or is already past its end, where it is", () => {
    const fits = { left: 100, top: 200, right: 800, bottom: 600 };
    for (const pointer of [{ x: 0, y: 100 }, { x: 1000, y: 700 }]) {
      const { dx, dy } = step(pointer, fits);
      expect(Math.abs(dx) + Math.abs(dy)).toBe(0);
    }
    expect(Math.abs(step({ x: 0, y: 400 }, { ...large, left: 400 }).dx)).toBe(0);
  });

  it("only pans at allowed edges", () => {
    expect(Math.abs(step({ x: 0, y: 400 }, large, { ...all, left: false }).dx)).toBe(0);
  });
});

describe("armEdges", () => {
  it("waits when picked up next to an edge, until moved towards or away from it", () => {
    const start = { x: 980, y: 400 };
    expect(armEdges(NO_EDGES, { x: 985, y: 420 }, start, canvas).right).toBe(false);
    expect(armEdges(NO_EDGES, { x: 999, y: 400 }, { x: 970, y: 400 }, canvas).right).toBe(true);
    const armed = armEdges(NO_EDGES, middle, start, canvas);
    expect(armEdges(armed, start, start, canvas).right).toBe(true);
  });

  it("does not arm over the toolbar", () => {
    expect(armEdges(NO_EDGES, { x: 500, y: 50 }, { x: 500, y: 90 }, canvas)).toEqual(NO_EDGES);
  });
});
