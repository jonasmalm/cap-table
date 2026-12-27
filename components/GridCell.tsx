"use client";

import { useRef, useEffect } from "react";
import { useGridNavigation } from "@/contexts/GridNavigationContext";

interface GridCellProps {
  col: number;
  row: number;
  /** Whether the cell has no value; used by Ctrl+Arrow to find the edge of filled-in blocks. */
  isEmpty?: boolean;
  /** Unformatted value written to the clipboard. */
  copyValue: string;
  /** A stand-in for the real cell at the same coordinates, shown in the frozen name column. */
  frozen?: boolean;
  children: React.ReactNode;
}

export function GridCell({ col, row, isEmpty = false, copyValue, frozen = false, children }: GridCellProps) {
  const { mode, selectedCell, selectionRange, registerCell, unregisterCell, selectCell, extendSelectionTo, enterEditMode } =
    useGridNavigation();
  const divRef = useRef<HTMLDivElement>(null);

  const isSelected = selectedCell?.col === col && selectedCell?.row === row;
  const isEdit = isSelected && mode === "edit";
  const isNavigate = isSelected && mode === "navigate";
  const inRange =
    !!selectionRange &&
    col >= selectionRange.minCol &&
    col <= selectionRange.maxCol &&
    row >= selectionRange.minRow &&
    row <= selectionRange.maxRow;

  useEffect(() => {
    const el = divRef.current;
    if (!el) return;
    registerCell(col, row, el, frozen);
    return () => unregisterCell(col, row, frozen);
    // Re-register when coordinates change (e.g. after row insertion/deletion shifts indices)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [col, row, frozen]);

  function handleMouseDown(e: React.MouseEvent) {
    if (e.shiftKey && selectedCell && !isEdit) {
      // Shift+click extends the selection from the anchor cell to this one
      e.preventDefault();
      extendSelectionTo(col, row);
      return;
    }
    if (isEdit) {
      // Already in edit mode — let native mouse events reach the input (cursor positioning etc.)
      return;
    }
    // Prevent native focus from reaching the input; we control focus explicitly.
    e.preventDefault();
    // Blur any currently focused element (e.g. an input in edit mode) so its cursor disappears.
    (document.activeElement as HTMLElement)?.blur();
    if (!isSelected) {
      selectCell(col, row);
    } else if (isNavigate) {
      enterEditMode();
    }
  }

  function handleFocusCapture() {
    // Input received native focus (e.g. Tab from outside the grid).
    // If we're already in edit mode on this cell, this is a programmatic focus from
    // enterEditMode's useEffect — do nothing.
    if (isEdit) return;
    // Otherwise treat Tab-into-grid as entering edit mode directly.
    selectCell(col, row);
    enterEditMode();
  }

  return (
    <div
      ref={divRef}
      onMouseDown={handleMouseDown}
      onFocusCapture={handleFocusCapture}
      data-copy={copyValue}
      data-empty={isEmpty ? "true" : undefined}
      className={`no-pan relative ${inRange ? "bg-ink-text/10 " : ""}${
        isEdit
          ? "ring-1 ring-inset ring-ink-text"
          : isNavigate
          ? "ring-1 ring-inset ring-ink-text/60"
          : ""
      }`}
    >
      {children}
    </div>
  );
}
