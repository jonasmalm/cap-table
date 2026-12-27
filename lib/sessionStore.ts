/**
 * Keeps work across refreshes, one table per tab.
 *
 * - sessionStorage (per tab, survives a refresh): the tab's table, file name and saved snapshot.
 * - localStorage (shared): the most recently edited table, which a brand-new tab starts from.
 * - IndexedDB: the tab's file handle (Chromium), so Save/Autosave still write to the same file.
 *
 * A duplicated tab copies sessionStorage, including the tab id. `claimTabId` detects that via a
 * BroadcastChannel and gives the copy a new id, so two tabs never share one file handle.
 * Every storage call fails silently: without storage the app just doesn't persist.
 */

export interface TabSession {
  /** Current table, minified JSON. */
  json: string;
  /** null = untitled */
  fileName: string | null;
  /** Last saved or opened text (decides the Unsaved status). */
  snapshot: string;
}

const SESSION_KEY = "cap-table-session";
const LAST_KEY = "cap-table-last";
const TAB_ID_KEY = "cap-table-tab-id";
const CHANNEL = "cap-table-tabs";
const DB_NAME = "cap-table";
const STORE = "handles";

function newTabId() {
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function readJson<T>(storage: () => Storage, key: string): T | null {
  try {
    const raw = storage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(storage: () => Storage, key: string, value: unknown) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or quota full: no persistence.
  }
}

export const readTabSession = () => readJson<TabSession>(() => sessionStorage, SESSION_KEY);
export const readLastTable = () => readJson<{ json: string }>(() => localStorage, LAST_KEY);

/** `edited`: the table changed in this tab, so it becomes the one new tabs start from. */
export function writeSession(session: TabSession, edited: boolean) {
  writeJson(() => sessionStorage, SESSION_KEY, session);
  if (edited) writeJson(() => localStorage, LAST_KEY, { json: session.json });
}

// ── Tab id ──────────────────────────────────────────────────────────────────────

let tabId: string | null = null;
let channel: BroadcastChannel | null = null;

/**
 * Resolves this tab's id, and whether it was inherited from a tab that is still open (a
 * duplicated tab). Then answers other tabs asking about this id.
 */
export async function claimTabId(): Promise<{ id: string; duplicated: boolean }> {
  let id: string | null = null;
  try {
    id = sessionStorage.getItem(TAB_ID_KEY);
  } catch {}
  let duplicated = false;

  if (typeof BroadcastChannel !== "undefined") {
    channel?.close();
    channel = new BroadcastChannel(CHANNEL);
    if (id) {
      const asked = id;
      duplicated = await new Promise<boolean>((resolve) => {
        const t = setTimeout(() => resolve(false), 150);
        const onReply = (e: MessageEvent) => {
          if (e.data?.type === "taken" && e.data.id === asked) {
            clearTimeout(t);
            channel?.removeEventListener("message", onReply);
            resolve(true);
          }
        };
        channel!.addEventListener("message", onReply);
        channel!.postMessage({ type: "who-has", id: asked });
      });
    }
    channel.addEventListener("message", (e: MessageEvent) => {
      if (e.data?.type === "who-has" && e.data.id === tabId) channel?.postMessage({ type: "taken", id: tabId });
    });
  }

  if (!id || duplicated) {
    id = newTabId();
    try {
      sessionStorage.setItem(TAB_ID_KEY, id);
    } catch {}
  }
  tabId = id;
  return { id, duplicated };
}

// ── File handles in IndexedDB ─────────────────────────────────────────────────

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).finally(() => db.close());
  } catch {
    return null;
  }
}

export async function loadHandle(): Promise<FileSystemFileHandle | null> {
  if (!tabId || typeof indexedDB === "undefined") return null;
  const id = tabId;
  return (await withStore<FileSystemFileHandle | undefined>("readonly", (s) => s.get(id))) ?? null;
}

/** Stores (or with null, forgets) this tab's file handle. */
export function storeHandle(handle: FileSystemFileHandle | null) {
  if (!tabId || typeof indexedDB === "undefined") return;
  const id = tabId;
  void withStore<unknown>("readwrite", (s) => (handle ? s.put(handle, id) : s.delete(id)) as IDBRequest<unknown>);
}
