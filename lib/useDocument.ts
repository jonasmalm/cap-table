"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { CanvasModule } from "@/types/modules";
import { createInitialModules } from "@/types/modules";
import { storeHandle } from "@/lib/sessionStore";
import { deserializeModules, serializeModules } from "@/lib/serialization";
import {
  DEFAULT_FILE_NAME,
  downloadFile,
  saveAsWithPicker,
  saveToHandle,
  stripExtension,
  supportsFileSystemAccess,
} from "@/lib/fileAccess";
import type { Notice } from "@/lib/useNotices";

interface UseDocumentOptions {
  /** Rendered modules. */
  modules: CanvasModule[];
  /** Latest modules, including edits committed earlier in the same event. */
  getModules: () => CanvasModule[];
  resetModules: (next: CanvasModule[]) => void;
  /** Whether any recorded (human) edit exists since the last load: see `dirty`. */
  hasHistory: boolean;
  /** Saving is refused while true (duplicate shareholder names). */
  saveBlocked: boolean;
  /** Called after a document was opened, e.g. to re-fit the view. */
  onOpened: () => void;
  notify: (notice: Notice) => void;
  dismiss: (...keys: string[]) => void;
}

/**
 * - `new`: untitled and untouched, nothing to lose
 * - `saved`: no changes since the last save or open
 * - `unsaved`: changes since then
 * - `failed`: the last save attempt failed
 */
export type SaveStatus = "new" | "saved" | "unsaved" | "failed";

type Action = () => void;

const AUTOSAVE_KEY = "cap-table-autosave";
const AUTOSAVE_DELAY = 1000;

const noopSubscribe = () => () => {};

function readAutosavePref(): boolean {
  try {
    return localStorage.getItem(AUTOSAVE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * The open document: name, file handle (Chromium only), save status and autosave. Also owns the
 * "replace the document?" flow used by every way of opening.
 *
 * Overwriting a file only ever happens with autosave on. With it off, Save always asks where
 * to save. Browsers without the File System Access API always download a copy.
 */
export function useDocument({
  modules,
  getModules,
  resetModules,
  hasHistory,
  saveBlocked,
  onOpened,
  notify,
  dismiss,
}: UseDocumentOptions) {
  /** null = untitled */
  const [fileName, setFileName] = useState<string | null>(null);
  const handleRef = useRef<FileSystemFileHandle | null>(null);
  const [hasHandle, setHasHandle] = useState(false);
  /** Autosave couldn't write because it has no permission yet (needs a click on Save). */
  const [autosavePaused, setAutosavePaused] = useState(false);
  const current = useMemo(() => serializeModules(modules), [modules]);
  const [snapshot, setSnapshot] = useState(current);
  const [failure, setFailure] = useState<string | null>(null);
  /**
   * Restored after a refresh with changes that weren't saved. Undo history doesn't survive a
   * refresh, so this stands in for it in `dirty` until the next save, open or New.
   */
  const [restoredDirty, setRestoredDirty] = useState(false);

  const setHandle = useCallback((handle: FileSystemFileHandle | null) => {
    handleRef.current = handle;
    setHasHandle(handle !== null);
    storeHandle(handle);
  }, []);

  /** Save in place is possible at all (Chrome/Edge desktop). Server render: false. */
  const canSaveInPlace = useSyncExternalStore(noopSubscribe, supportsFileSystemAccess, () => false);
  const [autosavePref, setAutosavePref] = useState(false);
  useEffect(() => {
    // Read after mount so server and client render the same first frame.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAutosavePref(readAutosavePref());
  }, []);
  const autosave = canSaveInPlace && autosavePref;

  // Unsaved = differs from what was last saved/opened. Requiring a human edit as well keeps
  // recalculations the app makes right after a load from counting as changes.
  const dirty = (hasHistory || restoredDirty) && current !== snapshot;
  // While autosave is writing to a file, pending edits count as saved: the status stays
  // "Saved" instead of flickering on every edit, until a write fails.
  const autosaveActive = autosave && hasHandle && !autosavePaused && !saveBlocked;
  const status: SaveStatus = failure
    ? "failed"
    : dirty && !autosaveActive
      ? "unsaved"
      : fileName === null && !dirty
        ? "new"
        : "saved";
  const displayName = fileName ?? "Untitled";

  const latest = useRef({ dirty, fileName, saveBlocked, autosave, autosaveActive });
  useEffect(() => {
    latest.current = { dirty, fileName, saveBlocked, autosave, autosaveActive };
  });

  useEffect(() => {
    document.title = `Cap Table: ${displayName}`;
  }, [displayName]);

  const succeeded = useCallback(
    (text: string) => {
      setSnapshot(text);
      setFailure(null);
      setAutosavePaused(false);
      setRestoredDirty(false);
      dismiss("save-failed", "autosave-permission");
    },
    [dismiss]
  );

  const failed = useCallback(
    (reason: string) => {
      setFailure(reason);
      notify({ key: "save-failed", kind: "error", text: `Save failed: ${reason}` });
    },
    [notify]
  );

  const blocked = useCallback(() => {
    notify({
      key: "save-blocked",
      kind: "error",
      text: "Can't save while two shareholders have the same name. Rename one of them first.",
    });
  }, [notify]);

  /** Asks where to save, then remembers that file. Resolves false if cancelled or failed. */
  const saveAs = useCallback(
    async (text: string): Promise<boolean> => {
      const handle = await saveAsWithPicker(text, latest.current.fileName ?? DEFAULT_FILE_NAME);
      if (!handle) return false;
      setHandle(handle);
      setFileName(stripExtension(handle.name));
      return true;
    },
    [setHandle]
  );

  /**
   * Save / Ctrl+S. With autosave on and a file open, writes it in place (asking for permission
   * if needed: this runs from a click or key press). Otherwise asks where to save, or downloads.
   * Resolves true once written.
   */
  const save = useCallback(
    async (): Promise<boolean> => {
      // A field mid-edit commits on blur: do that first so the edit is part of the save.
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) active.blur();
      if (latest.current.saveBlocked) {
        blocked();
        return false;
      }

      const text = serializeModules(getModules());
      try {
        if (supportsFileSystemAccess()) {
          if (latest.current.autosave && handleRef.current) {
            if (!(await saveToHandle(handleRef.current, text))) {
              failed(`permission to edit ${latest.current.fileName ?? "the file"} was not granted.`);
              return false;
            }
          } else if (!(await saveAs(text))) {
            return false;
          }
        } else {
          downloadFile(text, latest.current.fileName ?? DEFAULT_FILE_NAME);
        }
      } catch (err) {
        failed((err as Error).message);
        return false;
      }
      succeeded(text);
      return true;
    },
    [getModules, saveAs, succeeded, failed, blocked]
  );

  /** Turning autosave on (a click) asks for write access now, or where to save if untitled. */
  const setAutosave = useCallback(
    async (on: boolean) => {
      const persist = (v: boolean) => {
        setAutosavePref(v);
        try {
          localStorage.setItem(AUTOSAVE_KEY, v ? "1" : "0");
        } catch {
          // Private mode: the choice lasts for this visit only.
        }
      };
      if (!on) {
        persist(false);
        dismiss("autosave-permission");
        return;
      }
      const handle = handleRef.current;
      try {
        if (!handle) {
          if (latest.current.saveBlocked) {
            blocked();
            return;
          }
          const text = serializeModules(getModules());
          if (!(await saveAs(text))) return; // cancelled: autosave stays off
          succeeded(text);
        } else if (handle.requestPermission && (await handle.requestPermission({ mode: "readwrite" })) !== "granted") {
          notify({
            key: "autosave-permission",
            kind: "warning",
            text: `Autosave needs permission to edit ${latest.current.fileName ?? "the file"}.`,
          });
          return;
        }
      } catch (err) {
        failed((err as Error).message);
        return;
      }
      persist(true);
    },
    [getModules, saveAs, succeeded, failed, blocked, notify, dismiss]
  );

  // Autosave: write changes to the open file shortly after editing stops.
  const hasFile = fileName !== null;
  useEffect(() => {
    if (!autosave || !dirty || !hasFile) return;
    const handle = handleRef.current;
    if (!handle) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      if (latest.current.saveBlocked) {
        blocked();
        return;
      }
      try {
        // Without a click there's no way to ask for permission, so only check it.
        if (handle.queryPermission && (await handle.queryPermission({ mode: "readwrite" })) !== "granted") {
          if (!cancelled) {
            setAutosavePaused(true);
            notify({
              key: "autosave-permission",
              kind: "warning",
              text: `Autosave is paused until you allow editing ${latest.current.fileName}. Press Save to allow it.`,
            });
          }
          return;
        }
        const text = serializeModules(getModules());
        await saveToHandle(handle, text);
        if (!cancelled) succeeded(text);
      } catch (err) {
        if (!cancelled) failed((err as Error).message);
      }
    }, AUTOSAVE_DELAY);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [autosave, dirty, hasFile, current, getModules, succeeded, failed, blocked, notify]);

  /** Replaces the document. Returns false (after telling the user) if the content is invalid. */
  const open = useCallback(
    (json: string, name: string, handle: FileSystemFileHandle | null = null): boolean => {
      let loaded: CanvasModule[];
      try {
        loaded = deserializeModules(json);
      } catch (err) {
        notify({ key: "open-failed", kind: "error", text: `Couldn't open ${name}: ${(err as Error).message}` });
        return false;
      }
      resetModules(loaded);
      setHandle(handle);
      setFileName(name);
      setSnapshot(serializeModules(loaded));
      setFailure(null);
      setAutosavePaused(false);
      setRestoredDirty(false);
      dismiss("open-failed", "save-failed", "autosave-permission");
      onOpened();
      return true;
    },
    [resetModules, setHandle, onOpened, notify, dismiss]
  );

  /** Puts back a tab's state after a refresh. Returns false if it can't be read. */
  const restore = useCallback(
    ({ json, fileName: name, snapshot: saved, handle }: {
      json: string;
      fileName: string | null;
      snapshot: string;
      handle: FileSystemFileHandle | null;
    }): boolean => {
      let loaded: CanvasModule[];
      try {
        loaded = deserializeModules(json);
      } catch {
        return false;
      }
      resetModules(loaded);
      setHandle(handle);
      setFileName(name);
      setSnapshot(saved);
      setFailure(null);
      setAutosavePaused(false);
      setRestoredDirty(serializeModules(loaded) !== saved);
      onOpened();
      return true;
    },
    [resetModules, setHandle, onOpened]
  );

  /** New: back to the starting table, untitled and not linked to a file. */
  const clear = useCallback(() => {
    const fresh = createInitialModules();
    resetModules(fresh);
    setHandle(null);
    setFileName(null);
    setSnapshot(serializeModules(fresh));
    setFailure(null);
    setAutosavePaused(false);
    setRestoredDirty(false);
    dismiss("open-failed", "save-failed", "autosave-permission");
    onOpened();
  }, [resetModules, setHandle, onOpened, dismiss]);

  // ── Replacing a document with unsaved changes ──────────────────────────────
  const [pending, setPending] = useState<Action | null>(null);

  /**
   * Runs `action` now, or after the user confirms discarding (or saves) unsaved changes. With
   * autosave writing, edits not yet written are flushed first instead of asking.
   */
  const requestReplace = useCallback(
    (action: Action) => {
      if (!latest.current.dirty) action();
      else if (latest.current.autosaveActive) {
        save().then((ok) => (ok ? action() : setPending(() => action)));
      } else setPending(() => action);
    },
    [save]
  );

  const dialog = {
    open: pending !== null,
    fileName: displayName,
    onSave: async () => {
      if (!pending) return;
      if (await save()) {
        setPending(null);
        pending();
      }
    },
    onDiscard: () => {
      setPending(null);
      pending?.();
    },
    onCancel: () => setPending(null),
  };

  return {
    fileName: displayName,
    /** null = untitled */
    fileNameRaw: fileName,
    snapshot,
    status,
    dirty,
    canSaveInPlace,
    autosave,
    setAutosave,
    save,
    open,
    restore,
    clear,
    requestReplace,
    dialog,
  };
}
