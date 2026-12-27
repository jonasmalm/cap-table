import type { LineItem } from "@/types/modules";
import { addLineItem } from "@/lib/shareholderRows";

/**
 * Split clipboard text into rows of tab-separated cells. Blank cells are kept. Only the single
 * trailing newline that spreadsheets add is dropped, so "\n" is one blank cell.
 */
export function parseClipboard(text: string): string[][] {
  if (text === "") return [];
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => line.split("\t").map((cell) => cell.trim()));
}

/** A block pasted into the grid, with its top-left cell at (col, row). */
export interface GridPaste {
  col: number;
  row: number;
  cells: string[][];
  /**
   * True for a block copied inside the app that fits the existing rows: each line lands on the
   * grid row it covers. False for lists from elsewhere: every line stays in the section (shareholders
   * or ESOPs) where the paste starts, and lines past its end add new rows.
   */
  positional: boolean;
}

export interface PasteTarget {
  kind: LineItem["type"];
  /** Index within the shareholders or the ESOP programs. */
  index: number;
  /** The pasted line (one string per pasted column). */
  line: string[];
  /** Whether this line may add a row: false for blank lines after the last filled one. */
  canAdd: boolean;
}

/** Which row each pasted line lands on. Grid rows are the shareholders followed by the ESOPs. */
export function pasteTargets({ row, cells, positional }: GridPaste, shareholderCount: number): PasteTarget[] {
  const lastFilled = cells.findLastIndex((line) => line.some((cell) => cell !== ""));
  return cells.map((line, i) => {
    const isShares = (positional ? row + i : row) < shareholderCount;
    return {
      kind: isShares ? "shares" : "esop",
      index: isShares ? row + i : row + i - shareholderCount,
      line,
      canAdd: !positional && i <= lastFilled,
    };
  });
}

/**
 * The base-table row a pasted line belongs to, for modules that keep values per row id. Rows
 * another module just added in the same paste are reused; otherwise a new one is appended to
 * `list` (which is modified).
 */
export function findOrAddBaseRow(list: LineItem[], others: LineItem[], target: PasteTarget): LineItem | null {
  if (list[target.index]) return list[target.index];
  if (!target.canAdd) return null;
  return addLineItem(list, others, target.kind);
}
