/** When the app was last opened, so the quickstart shows on a first visit and after a long break. */
const KEY = "cap-table-last-visit";
const GUIDE_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

export function recordVisit() {
  try {
    localStorage.setItem(KEY, String(Date.now()));
  } catch {
    // Private mode or storage blocked: nothing to remember.
  }
}

/** True on a first visit or after two weeks away. False without storage, or it would show every time. */
export function shouldShowGuide(): boolean {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== null) return !(Date.now() - Number(raw) <= GUIDE_AFTER_MS);
    localStorage.setItem(KEY, "0"); // throws if storage can't be written
    return true;
  } catch {
    return false;
  }
}
