import { useRef } from "react";
import type React from "react";

/**
 * Enter/Escape for settings inputs that commit on blur.
 * Enter blurs the field, so the existing onBlur commits the edit.
 * Escape marks the edit as cancelled, then blurs; onBlur should call `consumeCancel()`
 * first and skip committing when it returns true. `onCancel` runs for inputs that write
 * on every keystroke and need to restore their value instead.
 * Both keys are stopped here so they don't also reach window-level shortcuts
 * (grid navigation, connect-mode Esc).
 */
export function useEditKeys(onCancel?: () => void) {
  const cancelRef = useRef(false);

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") {
      cancelRef.current = true;
      onCancel?.();
    }
    e.currentTarget.blur();
  }

  /** True once if the last blur came from Escape. */
  function consumeCancel() {
    const cancelled = cancelRef.current;
    cancelRef.current = false;
    return cancelled;
  }

  return { onKeyDown, consumeCancel };
}
