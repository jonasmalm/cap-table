"use client";

import { createContext, useContext, useRef, useState, useEffect, useCallback } from "react";

type GridMode = "none" | "navigate" | "edit";

export type PasteHandler = (col: number, row: number, lines: string[]) => void;

interface CellCoord {
  col: number;
  row: number;
}

interface GridNavigationContextValue {
  mode: GridMode;
  selectedCell: CellCoord | null;
  registerCell(col: number, row: number, el: HTMLElement): void;
  unregisterCell(col: number, row: number): void;
  selectCell(col: number, row: number): void;
  enterEditMode(): void;
  exitMode(): void;
  registerPasteHandler(handler: PasteHandler): () => void;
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

export function GridNavigationProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<GridMode>("none");
  const [selectedCell, setSelectedCell] = useState<CellCoord | null>(null);

  // Stable ref so registration/unregistration never causes re-renders
  const registry = useRef<Map<string, HTMLElement>>(new Map());

  // Pending focus: set to true when we want to focus the selected input after React commits
  const pendingFocusRef = useRef(false);
  // Character typed in navigate mode that should seed the input when edit mode opens
  const pendingCharRef = useRef<string | null>(null);

  // Keep stable refs to state so event handlers have current values without stale closures
  const modeRef = useRef<GridMode>("none");
  const selectedCellRef = useRef<CellCoord | null>(null);

  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { selectedCellRef.current = selectedCell; }, [selectedCell]);

  // Focus the selected cell's input after React commits, when pendingFocusRef is set
  useEffect(() => {
    if (!pendingFocusRef.current || mode !== "edit" || !selectedCell) return;
    pendingFocusRef.current = false;
    const key = cellKey(selectedCell.col, selectedCell.row);
    const wrapperEl = registry.current.get(key);
    const input = wrapperEl?.querySelector<HTMLInputElement>("input");
    if (input) {
      input.focus();
      const char = pendingCharRef.current;
      pendingCharRef.current = null;
      if (char) {
        input.select();
        const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        nativeSetter?.call(input, char);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
  }, [mode, selectedCell]);

  const registerCell = useCallback((col: number, row: number, el: HTMLElement) => {
    registry.current.set(cellKey(col, row), el);
  }, []);

  const unregisterCell = useCallback((col: number, row: number) => {
    registry.current.delete(cellKey(col, row));
    // If the deleted cell was selected, exit mode
    const sel = selectedCellRef.current;
    if (sel && sel.col === col && sel.row === row) {
      setMode("none");
      setSelectedCell(null);
    }
  }, []);

  const selectCell = useCallback((col: number, row: number) => {
    setMode("navigate");
    setSelectedCell({ col, row });
  }, []);

  const enterEditMode = useCallback(() => {
    setMode("edit");
    pendingFocusRef.current = true;
  }, []);

  const exitMode = useCallback(() => {
    setMode("none");
    setSelectedCell(null);
  }, []);

  // Paste handler registry
  const pasteHandlers = useRef<Set<PasteHandler>>(new Set());

  const registerPasteHandler = useCallback((handler: PasteHandler) => {
    pasteHandlers.current.add(handler);
    return () => { pasteHandlers.current.delete(handler); };
  }, []);

  // Find the nearest registered cell scanning in a direction
  const findNearest = useCallback((
    startCol: number,
    startRow: number,
    direction: "up" | "down" | "left" | "right"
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
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault();
          setMode("edit");
          pendingFocusRef.current = true;
          return;
        }
        if (e.key === "Tab") {
          e.preventDefault();
          const dir = e.shiftKey ? "left" : "right";
          const next = findNearest(currentCell.col, currentCell.row, dir);
          if (next) setSelectedCell(next);
          return;
        }
        const directionMap: Record<string, "up" | "down" | "left" | "right"> = {
          ArrowUp: "up",
          ArrowDown: "down",
          ArrowLeft: "left",
          ArrowRight: "right",
        };
        const dir = directionMap[e.key];
        if (dir) {
          e.preventDefault();
          const next = findNearest(currentCell.col, currentCell.row, dir);
          if (next) {
            setSelectedCell(next);
          }
          return;
        }
        const isPrintable = e.key.length === 1 && !e.ctrlKey && !e.metaKey;
        if (isPrintable) {
          e.preventDefault();
          pendingCharRef.current = e.key;
          setMode("edit");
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
          } else {
            setMode("none");
            setSelectedCell(null);
          }
        }
        // Arrow keys in edit mode: do NOT intercept (browser handles cursor movement)
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [findNearest, findNextForEnter]);

  // Paste handler: intercept paste events when a cell is selected
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const currentMode = modeRef.current;
      const currentCell = selectedCellRef.current;
      if (currentMode === "none" || !currentCell) return;
      e.preventDefault();
      const text = e.clipboardData?.getData("text") ?? "";
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
      if (lines.length === 0) return;
      for (const handler of pasteHandlers.current) {
        handler(currentCell.col, currentCell.row, lines);
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  // Outside-click handler: clicking outside any grid cell exits mode
  useEffect(() => {
    function onMouseDown(e: MouseEvent) {
      if (modeRef.current === "none") return;
      const target = e.target as Node;
      const isInsideCell = Array.from(registry.current.values()).some((el) => el.contains(target));
      if (!isInsideCell) {
        setMode("none");
        setSelectedCell(null);
      }
    }

    window.addEventListener("mousedown", onMouseDown);
    return () => window.removeEventListener("mousedown", onMouseDown);
  }, []);

  return (
    <GridNavigationContext.Provider
      value={{ mode, selectedCell, registerCell, unregisterCell, selectCell, enterEditMode, exitMode, registerPasteHandler }}
    >
      {children}
    </GridNavigationContext.Provider>
  );
}
