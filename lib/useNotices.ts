"use client";

import { useCallback, useState } from "react";

export type NoticeKind = "error" | "warning" | "info";

export interface Notice {
  /** One notice per key: notifying again replaces it (and shows it again if it was closed). */
  key: string;
  kind: NoticeKind;
  text: string;
}

/** Closable notices shown under the Save / Open buttons. */
export function useNotices() {
  const [notices, setNotices] = useState<Notice[]>([]);

  const notify = useCallback((notice: Notice) => {
    setNotices((list) => [...list.filter((n) => n.key !== notice.key), notice]);
  }, []);

  const dismiss = useCallback((...keys: string[]) => {
    setNotices((list) => (list.some((n) => keys.includes(n.key)) ? list.filter((n) => !keys.includes(n.key)) : list));
  }, []);

  return { notices, notify, dismiss };
}
