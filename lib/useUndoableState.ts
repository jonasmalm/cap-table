"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * State with an in-memory undo/redo history (not persisted anywhere).
 *
 * Only human edits are recorded. Pass `{ record: false }` for values the app derives itself
 * (recalculations): they change the current state but never touch the undo/redo stacks.
 *
 * One undo step is one user action: updates made synchronously in the same event (e.g. a
 * Delete that clears cells in several modules) fold into one step, and so do all updates made
 * while the same input element stays focused (typing a name is one step).
 */
export function useUndoableState<T>(initial: T, limit = 50) {
  const [state, setState] = useState<T>(initial);
  const stateRef = useRef<T>(initial);
  const pastRef = useRef<T[]>([]);
  const futureRef = useRef<T[]>([]);
  // True from a recorded step until the current task finishes, so same-event updates fold in
  const batchOpenRef = useRef(false);
  // The input that was focused when the last step was recorded (typing session)
  const lastRecordElRef = useRef<Element | null>(null);
  const [, setHistoryVersion] = useState(0);
  const bumpHistory = () => setHistoryVersion((v) => v + 1);

  // Leaving an input ends its typing session: editing it again later is a new undo step
  useEffect(() => {
    const onFocusOut = () => { lastRecordElRef.current = null; };
    window.addEventListener("focusout", onFocusOut);
    return () => window.removeEventListener("focusout", onFocusOut);
  }, []);

  const commit = (next: T) => {
    stateRef.current = next;
    setState(next);
  };

  const update = useCallback(
    (updater: (prev: T) => T, options?: { record?: boolean }) => {
      const prev = stateRef.current;
      const next = updater(prev);
      // Inputs often re-submit an unchanged value on blur: don't let that become an undo step
      if (next === prev || JSON.stringify(next) === JSON.stringify(prev)) return;

      if (options?.record === false) {
        commit(next);
        return;
      }

      const active = typeof document !== "undefined" ? document.activeElement : null;
      const focusedInput =
        active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? active : null;
      const coalesce =
        batchOpenRef.current || (focusedInput !== null && focusedInput === lastRecordElRef.current);

      if (!coalesce) {
        batchOpenRef.current = true;
        queueMicrotask(() => { batchOpenRef.current = false; });
        lastRecordElRef.current = focusedInput;
        pastRef.current.push(prev);
        if (pastRef.current.length > limit) pastRef.current.shift();
        futureRef.current = [];
        bumpHistory();
      }
      commit(next);
    },
    [limit]
  );

  const undo = useCallback(() => {
    const prev = pastRef.current.pop();
    if (prev === undefined) return;
    futureRef.current.push(stateRef.current);
    lastRecordElRef.current = null;
    commit(prev);
    bumpHistory();
  }, []);

  const redo = useCallback(() => {
    const next = futureRef.current.pop();
    if (next === undefined) return;
    pastRef.current.push(stateRef.current);
    lastRecordElRef.current = null;
    commit(next);
    bumpHistory();
  }, []);

  const reset = useCallback((next: T) => {
    pastRef.current = [];
    futureRef.current = [];
    lastRecordElRef.current = null;
    commit(next);
    bumpHistory();
  }, []);

  return {
    state,
    update,
    undo,
    redo,
    reset,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
  };
}
