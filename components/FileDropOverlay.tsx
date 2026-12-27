"use client";

import { useEffect, useRef, useState } from "react";

interface FileDropOverlayProps {
  /** A file was dropped. `handle` is writable (save in place) where the browser provides one. */
  onFile: (file: File, handle: FileSystemFileHandle | null) => void;
}

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");

/**
 * Accepts a file dragged from the OS anywhere onto the window. Module drags use pointer events
 * (dnd-kit), not HTML5 drag and drop, so they never trigger this.
 */
export function FileDropOverlay({ onFile }: FileDropOverlayProps) {
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  const onFileRef = useRef(onFile);
  useEffect(() => {
    onFileRef.current = onFile;
  });

  useEffect(() => {
    function onDragEnter(e: DragEvent) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      setActive(true);
    }
    function onDragOver(e: DragEvent) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    }
    function onDragLeave(e: DragEvent) {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setActive(false);
    }
    function onDrop(e: DragEvent) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setActive(false);
      const item = Array.from(e.dataTransfer?.items ?? []).find((i) => i.kind === "file");
      const file = item?.getAsFile() ?? e.dataTransfer?.files[0];
      if (!file) return;
      // Items are only readable during the event, so ask for the handle right away.
      const handlePromise = item?.getAsFileSystemHandle?.().catch(() => null) ?? Promise.resolve(null);
      handlePromise.then((h) => onFileRef.current(file, h?.kind === "file" ? (h as FileSystemFileHandle) : null));
    }
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  if (!active) return null;
  return (
    <div
      className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center p-6 backdrop-blur-sm"
      style={{ background: "color-mix(in srgb, var(--ink-bg) 80%, transparent)" }}
    >
      <div className="border-2 border-dashed border-ink-text px-10 py-8 text-center">
        <p className="display-700 text-[14px] text-ink-text">Drop to open cap table</p>
        <p className="mt-2 text-[11px] text-ink-muted">.captable or .json</p>
      </div>
    </div>
  );
}
