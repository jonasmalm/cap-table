"use client";

import { createContext, useContext, useRef, useState, useEffect, useCallback } from "react";
import { flushSync } from "react-dom";
import { parseClipboard, type GridPaste } from "@/lib/gridPaste";

type GridMode = "none" | "navigate" | "edit";

/** Called with the whole pasted block; each module picks out the columns it owns. */
export type PasteHandler = (paste: GridPaste) => void;

export interface CellCoord {
  col: number;
  row: number;
}

/** Called with every registered cell in the current selection when the user presses Delete. */
export type ClearHandler = (cells: CellCoord[]) => void;

/** Called after a keyboard move so the host can bring the target cell into view. */
export type RevealHandler = (el: HTMLElement, cell: CellCoord) => void;

export interface SelectionRange {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

type Direction = "up" | "down" | "left" | "right";

interface GridNavigationContextValue {
  mode: GridMode;
  /** The anchor / active cell: where typing and Enter edit. */
  selectedCell: CellCoord | null;
  /** Rectangle spanned by the anchor and the range end; null when only one cell is selected. */
  selectionRange: SelectionRange | null;
  /** `frozen`: a stand-in that is used instead of the real cell while it is on screen. */
  registerCell(col: number, row: number, el: HTMLElement, frozen?: boolean): void;
  unregisterCell(col: number, row: number, frozen?: boolean): void;
  selectCell(col: number, row: number): void;
  extendSelectionTo(col: number, row: number): void;
  enterEditMode(): void;
  exitMode(): void;
  /** Commit and leave edit mode if a cell in this column is being edited; it stays selected. */
  stopEditingColumn(col: number): void;
  registerPasteHandler(handler: PasteHandler): () => void;
  registerClearHandler(handler: ClearHandler): () => void;
  registerRevealHandler(handler: RevealHandler): () => void;
}

const GridNavigationContext = createContext<GridNavigationContextValue | null>(null);

export function useGridNavigation(): GridNavigationContextValue {
  const ctx = useContext(GridNavigationContext);
  if (!ctx) throw new Error("useGridNavigation must be used inside GridNavigationProvider");
  return ctx;
}

function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

function getRegistryBounds(registry: Map<string, HTMLElement>): { maxCol: number; maxRow: number } {
  let maxCol = -1;
  let maxRow = -1;
  for (const key of registry.keys()) {
    const [c, r] = key.split(",").map(Number);
    if (c > maxCol) maxCol = c;
    if (r > maxRow) maxRow = r;
  }
  return { maxCol, maxRow };
}

function toRange(a: CellCoord, b: CellCoord): SelectionRange {
  return {
    minCol: Math.min(a.col, b.col),
    maxCol: Math.max(a.col, b.col),
    minRow: Math.min(a.row, b.row),
    maxRow: Math.max(a.row, b.row),
  };
}

const DIRECTION_KEYS: Record<string, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

export function GridNavigationProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<GridMode>("none");
  const [selectedCell, setSelectedCell] = useState<CellCoord | null>(null);
  const [rangeEnd, setRangeEnd] = useState<CellCoord | null>(null);

  // Stable ref so registration/unregistration never causes re-renders
  const registry = useRef<Map<string, HTMLElement>>(new Map());
  // Stand-ins in the frozen name column, which share coordinates with the real name cells
  const frozenRegistry = useRef<Map<string, HTMLElement>>(new Map());

  /** The on-screen element of a cell: its frozen stand-in while that is showing. */
  const cellElement = useCallback((cell: CellCoord): HTMLElement | undefined => {
    const key = cellKey(cell.col, cell.row);
    const frozen = frozenRegistry.current.get(key);
    // offsetParent is null while the frozen column is display: none
    return frozen && frozen.offsetParent !== null ? frozen : registry.current.get(key);
  }, []);

  const isInsideCell = useCallback((node: Node | null): boolean => {
    if (!node) return false;
    return [registry, frozenRegistry].some((r) => [...r.current.values()].some((el) => el.contains(node)));
  }, []);

  /** Blur the cell input being edited, if any, which commits its value. */
  const blurCellInput = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && isInsideCell(active)) active.blur();
  }, [isInsideCell]);

  // Pending focus: set to true when we want to focus the selected input after React commits
  const pendingFocusRef = useRef(false);
  // Character typed in navigate mode that should seed the input when edit mode opens
  const pendingCharRef = useRef<string | null>(null);

  // Keep stable refs to state so event handlers have current values without stale closures
  const modeRef = useRef<GridMode>("none");
  const selectedCellRef = useRef<CellCoord | null>(null);
  const rangeEndRef = useRef<CellCoord | null>(null);

  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { selectedCellRef.current = selectedCell; }, [selectedCell]);
  // Bumped by keyboard moves; the effect below reveals the moved-to cell once React has committed.
  // A counter (not a flag on the cell) so a move that lands on the same cell still reveals it.
  const [revealRequest, setRevealRequest] = useState(0);
  const requestReveal = useCallback(() => setRevealRequest((n) => n + 1), []);

  useEffect(() => { rangeEndRef.current = rangeEnd; }, [rangeEnd]);

  // Focus the selected cell's input after React commits, when pendingFocusRef is set
  useEffect(() => {
    if (!pendingFocusRef.current || mode !== "edit" || !selectedCell) return;
    pendingFocusRef.current = false;
    const wrapperEl = cellElement(selectedCell);
    const input = wrapperEl?.querySelector<HTMLInputElement>("input");
    if (input) {
      input.focus({ preventScroll: true });
      const char = pendingCharRef.current;
      pendingCharRef.current = null;
      if (char) {
        input.select();
        const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        nativeSetter?.call(input, char);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }, [mode, selectedCell, cellElement]);

  const registerCell = useCallback((col: number, row: number, el: HTMLElement, frozen = false) => {
    (frozen ? frozenRegistry : registry).current.set(cellKey(col, row), el);
  }, []);

  const unregisterCell = useCallback((col: number, row: number, frozen = false) => {
    (frozen ? frozenRegistry : registry).current.delete(cellKey(col, row));
    if (frozen) return;
    // If the deleted cell was selected, exit mode
    const sel = selectedCellRef.current;
    if (sel && sel.col === col && sel.row === row) {
      setMode("none");
      setSelectedCell(null);
      setRangeEnd(null);
    }
    const end = rangeEndRef.current;
    if (end && end.col === col && end.row === row) {
      setRangeEnd(null);
    }
  }, []);

  const selectCell = useCallback((col: number, row: number) => {
    setMode("navigate");
    setSelectedCell({ col, row });
    setRangeEnd(null);
  }, []);

  const extendSelectionTo = useCallback((col: number, row: number) => {
    const anchor = selectedCellRef.current;
    if (!anchor) {
      setMode("navigate");
      setSelectedCell({ col, row });
      setRangeEnd(null);
      return;
    }
    // Blur any input in edit mode so its value is saved before we leave edit mode
    (document.activeElement as HTMLElement)?.blur();
    setMode("navigate");
    setRangeEnd(anchor.col === col && anchor.row === row ? null : { col, row });
  }, []);

  const enterEditMode = useCallback(() => {
    setMode("edit");
    setRangeEnd(null);
    pendingFocusRef.current = true;
  }, []);

  const exitMode = useCallback(() => {
    setMode("none");
    setSelectedCell(null);
    setRangeEnd(null);
  }, []);

  const stopEditingColumn = useCallback((col: number) => {
    if (modeRef.current !== "edit" || selectedCellRef.current?.col !== col) return;
    blurCellInput();
    setMode("navigate");
  }, [blurCellInput]);

  // Paste handler registry
  const pasteHandlers = useRef<Set<PasteHandler>>(new Set());

  const registerPasteHandler = useCallback((handler: PasteHandler) => {
    pasteHandlers.current.add(handler);
    return () => { pasteHandlers.current.delete(handler); };
  }, []);

  // Clear (Delete key) handler registry
  const clearHandlers = useRef<Set<ClearHandler>>(new Set());

  const registerClearHandler = useCallback((handler: ClearHandler) => {
    clearHandlers.current.add(handler);
    return () => { clearHandlers.current.delete(handler); };
  }, []);

  // Reveal handler registry (the canvas pans to keep the keyboard target visible)
  const revealHandlers = useRef<Set<RevealHandler>>(new Set());

  const registerRevealHandler = useCallback((handler: RevealHandler) => {
    revealHandlers.current.add(handler);
    return () => { revealHandlers.current.delete(handler); };
  }, []);

  // Runs after the ref-sync effects above, so the refs already hold the new selection
  useEffect(() => {
    if (revealRequest === 0) return;
    // With a range, follow its moving end; otherwise the active cell
    const target = rangeEndRef.current ?? selectedCellRef.current;
    if (!target) return;
    const el = cellElement(target);
    if (!el) return;
    for (const handler of revealHandlers.current) handler(el, target);
  }, [revealRequest, cellElement]);

  // Find the nearest registered cell scanning in a direction
  const findNearest = useCallback((
    startCol: number,
    startRow: number,
    direction: Direction
  ): CellCoord | null => {
    const { maxCol, maxRow } = getRegistryBounds(registry.current);
    if (maxCol < 0) return null;

    if (direction === "right") {
      for (let c = startCol + 1; c <= maxCol; c++) {
        if (registry.current.has(cellKey(c, startRow))) return { col: c, row: startRow };
      }
    } else if (direction === "left") {
      for (let c = startCol - 1; c >= 0; c--) {
        if (registry.current.has(cellKey(c, startRow))) return { col: c, row: startRow };
      }
    } else if (direction === "down") {
      for (let r = startRow + 1; r <= maxRow; r++) {
        if (registry.current.has(cellKey(startCol, r))) return { col: startCol, row: r };
      }
    } else if (direction === "up") {
      for (let r = startRow - 1; r >= 0; r--) {
        if (registry.current.has(cellKey(startCol, r))) return { col: startCol, row: r };
      }
    }
    return null;
  }, []);

  const isFilled = useCallback((cell: CellCoord): boolean => {
    const el = registry.current.get(cellKey(cell.col, cell.row));
    return !!el && el.dataset.empty !== "true";
  }, []);

  // Excel Ctrl+Arrow: jump to the edge of the filled-in block in a direction
  const findEdge = useCallback((from: CellCoord, direction: Direction): CellCoord => {
    const first = findNearest(from.col, from.row, direction);
    if (!first) return from;

    if (isFilled(from) && isFilled(first)) {
      // Inside a filled block: go to its last filled cell
      let last = first;
      let next = findNearest(last.col, last.row, direction);
      while (next && isFilled(next)) {
        last = next;
        next = findNearest(last.col, last.row, direction);
      }
      return last;
    }

    // At a block's edge or on an empty cell: go to the next filled cell, else the last cell
    let cur: CellCoord = first;
    while (!isFilled(cur)) {
      const next = findNearest(cur.col, cur.row, direction);
      if (!next) return cur;
      cur = next;
    }
    return cur;
  }, [findNearest, isFilled]);

  // Find next cell for Enter-in-edit: scan down current col, then next cols from row 0
  const findNextForEnter = useCallback((col: number, row: number): CellCoord | null => {
    const { maxCol, maxRow } = getRegistryBounds(registry.current);
    if (maxCol < 0) return null;

    // Same column, rows below
    for (let r = row + 1; r <= maxRow; r++) {
      if (registry.current.has(cellKey(col, r))) return { col, row: r };
    }
    // Next columns, from row 0
    for (let c = col + 1; c <= maxCol; c++) {
      for (let r = 0; r <= maxRow; r++) {
        if (registry.current.has(cellKey(c, r))) return { col: c, row: r };
      }
    }
    return null;
  }, []);

  // All registered cells in the current selection (anchor alone when there is no range)
  const getSelectedCells = useCallback((): CellCoord[] => {
    const anchor = selectedCellRef.current;
    if (!anchor) return [];
    const range = toRange(anchor, rangeEndRef.current ?? anchor);
    const cells: CellCoord[] = [];
    for (let c = range.minCol; c <= range.maxCol; c++) {
      for (let r = range.minRow; r <= range.maxRow; r++) {
        if (registry.current.has(cellKey(c, r))) cells.push({ col: c, row: r });
      }
    }
    return cells;
  }, []);

  // Keydown handler
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const currentMode = modeRef.current;
      const currentCell = selectedCellRef.current;

      if (currentMode === "none") return;

      if (currentMode === "navigate") {
        if (!currentCell) return;

        if (e.key === "Escape") {
          e.preventDefault();
          // Blur any focused element so the edit cursor disappears
          (document.activeElement as HTMLElement)?.blur();
          setMode("none");
          setSelectedCell(null);
          setRangeEnd(null);
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          setMode("edit");
          setRangeEnd(null);
          pendingFocusRef.current = true;
          return;
        }
        if (e.key === "Tab") {
          e.preventDefault();
          const dir = e.shiftKey ? "left" : "right";
          const next = findNearest(currentCell.col, currentCell.row, dir);
          if (next) setSelectedCell(next);
          setRangeEnd(null);
          requestReveal();
          return;
        }
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          const cells = getSelectedCells();
          if (cells.length === 0) return;
          for (const handler of clearHandlers.current) handler(cells);
          return;
        }
        if (e.key.toLowerCase() === "a" && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          flushSync(() => {
            setMode("edit");
            setRangeEnd(null);
          });
          const input = cellElement(currentCell)?.querySelector("input");
          // Focusing swaps the formatted value for the raw one; select once that has rendered
          flushSync(() => input?.focus({ preventScroll: true }));
          input?.select();
          return;
        }
        const dir = DIRECTION_KEYS[e.key];
        if (dir) {
          e.preventDefault();
          const jump = e.ctrlKey || e.metaKey;
          if (e.shiftKey) {
            // Extend the selection from its moving end
            const from = rangeEndRef.current ?? currentCell;
            const to = jump ? findEdge(from, dir) : findNearest(from.col, from.row, dir);
            if (to) {
              setRangeEnd(to.col === currentCell.col && to.row === currentCell.row ? null : to);
            }
          } else {
            const to = jump ? findEdge(currentCell, dir) : findNearest(currentCell.col, currentCell.row, dir);
            if (to) setSelectedCell(to);
            setRangeEnd(null);
          }
          requestReveal();
          return;
        }
        const isPrintable = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;
        if (isPrintable) {
          e.preventDefault();
          pendingCharRef.current = e.key;
          setMode("edit");
          setRangeEnd(null);
          pendingFocusRef.current = true;
        }
        return;
      }

      if (currentMode === "edit") {
        if (e.key === "Escape") {
          e.preventDefault();
          // Blur current input (triggers onBlur save), return to navigate on same cell
          (document.activeElement as HTMLElement)?.blur();
          setMode("navigate");
          return;
        }
        if (e.key === "Tab") {
          e.preventDefault();
          if (!currentCell) return;
          // Blur current (triggers save), then move to next/prev cell in navigate mode
          (document.activeElement as HTMLElement)?.blur();
          const dir = e.shiftKey ? "left" : "right";
          const next = findNearest(currentCell.col, currentCell.row, dir);
          if (next) {
            setMode("navigate");
            setSelectedCell(next);
            requestReveal();
          } else {
            setMode("none");
            setSelectedCell(null);
          }
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          if (!currentCell) {
            setMode("none");
            setSelectedCell(null);
            return;
          }
          // Blur current (triggers save), then move to next cell
          (document.activeElement as HTMLElement)?.blur();
          const next = findNextForEnter(currentCell.col, currentCell.row);
          if (next) {
            setMode("edit");
            setSelectedCell(next);
            pendingFocusRef.current = true;
            requestReveal();
          } else {
            setMode("none");
            setSelectedCell(null);
          }
        }
        // Arrow keys in edit mode: do NOT intercept (browser handles cursor movement / text selection)
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [findNearest, findEdge, findNextForEnter, getSelectedCells, requestReveal, cellElement]);

  // The last block copied from the grid, to recognise it when it is pasted back
  const copiedTextRef = useRef<string | null>(null);

  // Copy / cut the selected cells. In edit mode the browser handles the selected text instead.
  useEffect(() => {
    function onCopy(e: ClipboardEvent) {
      const anchor = selectedCellRef.current;
      if (modeRef.current !== "navigate" || !anchor || !e.clipboardData) return;
      e.preventDefault();
      const range = toRange(anchor, rangeEndRef.current ?? anchor);
      const lines: string[] = [];
      for (let r = range.minRow; r <= range.maxRow; r++) {
        const line: string[] = [];
        for (let c = range.minCol; c <= range.maxCol; c++) {
          // Computed cells aren't registered and copy as blank
          line.push(registry.current.get(cellKey(c, r))?.dataset.copy ?? "");
        }
        lines.push(line.join("\t"));
      }
      // The trailing newline keeps a blank last cell (or a single blank cell) in the block
      const text = lines[lines.length - 1] === "" ? lines.join("\n") + "\n" : lines.join("\n");
      e.clipboardData.setData("text/plain", text);
      copiedTextRef.current = text;
      if (e.type === "cut") {
        const cells = getSelectedCells();
        for (const handler of clearHandlers.current) handler(cells);
      }
    }
    window.addEventListener("copy", onCopy);
    window.addEventListener("cut", onCopy);
    return () => {
      window.removeEventListener("copy", onCopy);
      window.removeEventListener("cut", onCopy);
    };
  }, [getSelectedCells]);

  // Paste handler: intercept paste events when a cell is selected
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const currentCell = selectedCellRef.current;
      if (modeRef.current === "none" || !currentCell) return;
      const text = (e.clipboardData?.getData("text") ?? "").replace(/\r\n?/g, "\n");
      const cells = parseClipboard(text);
      if (modeRef.current === "edit") {
        // One value goes into the text at the caret, natively
        if (cells.length <= 1 && (cells[0]?.length ?? 0) <= 1) return;
        // A block goes into the grid. Commit the open edit first, or it would overwrite the paste.
        flushSync(() => {
          blurCellInput();
          setMode("navigate");
        });
      }
      e.preventDefault();
      if (cells.length === 0) return;
      // Paste into the top-left of the selection
      const { minCol: col, minRow: row } = toRange(currentCell, rangeEndRef.current ?? currentCell);
      const { maxRow } = getRegistryBounds(registry.current);
      const positional = text === copiedTextRef.current && row + cells.length - 1 <= maxRow;
      // One module at a time, so each sees the rows added by the ones before it
      for (const handler of [...pasteHandlers.current]) {
        flushSync(() => handler({ col, row, cells, positional }));
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [blurCellInput]);

  // Outside-click handler: clicking outside any grid cell commits the edit and exits mode.
  // Blurring is explicit because the canvas prevents mousedown's default (it pans), and capture
  // makes sure nothing stops the event first.
  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (isInsideCell(e.target as Node)) return;
      blurCellInput();
      if (modeRef.current === "none") return;
      setMode("none");
      setSelectedCell(null);
      setRangeEnd(null);
    }

    window.addEventListener("mousedown", onMouseDown, true);
    return () => window.removeEventListener("mousedown", onMouseDown, true);
  }, [isInsideCell, blurCellInput]);

  const selectionRange = selectedCell && rangeEnd ? toRange(selectedCell, rangeEnd) : null;

  return (
    <GridNavigationContext.Provider
      value={{
        mode,
        selectedCell,
        selectionRange,
        registerCell,
        unregisterCell,
        selectCell,
        extendSelectionTo,
        enterEditMode,
        exitMode,
        stopEditingColumn,
        registerPasteHandler,
        registerClearHandler,
        registerRevealHandler,
      }}
    >
      {children}
    </GridNavigationContext.Provider>
  );
}
