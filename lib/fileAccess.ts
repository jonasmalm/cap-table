/**
 * Opening and saving .captable files.
 *
 * Chromium browsers get the File System Access API: native pickers and save-in-place through a
 * FileSystemFileHandle. Everywhere else, saving falls back to a download and opening to a plain
 * <input type="file">. A cancelled picker resolves to null and is never an error.
 */

export const FILE_EXTENSION = ".captable";
export const FILE_MIME = "application/vnd.captable+json";
export const DEFAULT_FILE_NAME = "cap-table";
/** For <input accept>: the new extension plus legacy .json saves. */
export const FILE_ACCEPT = `${FILE_EXTENSION},.json`;

const PICKER_TYPES: FilePickerAcceptType[] = [
  { description: "Cap table", accept: { [FILE_MIME]: [FILE_EXTENSION, ".json"] } },
];
const SAVE_TYPES: FilePickerAcceptType[] = [
  { description: "Cap table", accept: { [FILE_MIME]: [FILE_EXTENSION] } },
];

/**
 * Whether files can be opened with a picker and written back in place (Chrome/Edge desktop).
 * Firefox and Safari are excluded outright, in addition to the feature checks, so a partial
 * implementation there can never enable save in place / autosave.
 */
export function supportsFileSystemAccess(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  const isFirefox = /Firefox\/|FxiOS\//.test(ua);
  const isSafari = /Safari\//.test(ua) && !/(Chrome|Chromium|Edg)\//.test(ua);
  if (isFirefox || isSafari) return false;
  return (
    typeof window.showOpenFilePicker === "function" &&
    typeof window.showSaveFilePicker === "function" &&
    typeof FileSystemFileHandle !== "undefined" &&
    "createWritable" in FileSystemFileHandle.prototype
  );
}

/** "My round.captable" → "My round" */
export function stripExtension(name: string): string {
  return name.replace(/\.(captable|json)$/i, "");
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export interface OpenedFile {
  handle: FileSystemFileHandle | null;
  name: string;
  text: string;
}

export async function readHandle(handle: FileSystemFileHandle): Promise<OpenedFile> {
  const file = await handle.getFile();
  return { handle, name: stripExtension(file.name), text: await file.text() };
}

export async function openWithPicker(): Promise<OpenedFile | null> {
  try {
    const [handle] = await window.showOpenFilePicker!({ types: PICKER_TYPES, id: "captable" });
    return handle ? await readHandle(handle) : null;
  } catch (err) {
    if (isAbort(err)) return null;
    throw err;
  }
}

/** Writes to an existing handle, asking for write permission if needed. False if refused. */
export async function saveToHandle(handle: FileSystemFileHandle, text: string): Promise<boolean> {
  const opts = { mode: "readwrite" as const };
  if (handle.queryPermission && (await handle.queryPermission(opts)) !== "granted") {
    if (!handle.requestPermission || (await handle.requestPermission(opts)) !== "granted") return false;
  }
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
  return true;
}

/** Native "Save as" picker; returns the chosen handle, or null if cancelled. */
export async function saveAsWithPicker(text: string, suggestedName: string): Promise<FileSystemFileHandle | null> {
  let handle: FileSystemFileHandle;
  try {
    handle = await window.showSaveFilePicker!({
      types: SAVE_TYPES,
      suggestedName: `${suggestedName}${FILE_EXTENSION}`,
      id: "captable",
    });
  } catch (err) {
    if (isAbort(err)) return null;
    throw err;
  }
  await saveToHandle(handle, text);
  return handle;
}

export function downloadFile(text: string, name: string) {
  const blob = new Blob([text], { type: FILE_MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}${FILE_EXTENSION}`;
  a.click();
  // Revoke later: some browsers (Safari) start the download asynchronously.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
