import type React from "react";
import type { ModuleTypeId } from "@/types/modules";

/**
 * Visual identity per module type, as CSS variables defined in app/globals.css (so the values
 * follow the active theme). `accent` is the solid band colour and `on` the text colour on top of
 * it; a null accent means an outlined band with regular text (Base and Totals).
 */
export const MODULE_THEME: Record<ModuleTypeId, { accent: string | null; on: string | null }> = {
  shareholder: { accent: null, on: null },
  "priced-round": { accent: "var(--mod-priced)", on: "var(--mod-priced-on)" },
  convertible: { accent: "var(--mod-convertible)", on: "var(--mod-convertible-on)" },
  safe: { accent: "var(--mod-safe)", on: "var(--mod-safe-on)" },
  "options-pool": { accent: "var(--mod-pool)", on: "var(--mod-pool-on)" },
  conversion: { accent: "var(--mod-conversion)", on: "var(--mod-conversion-on)" },
  "stock-split": { accent: "var(--mod-split)", on: "var(--mod-split-on)" },
  totals: { accent: null, on: null },
};

/** Text colour, used as the accent of neutral modules. */
export const NEUTRAL_ACCENT = "var(--ink-text)";

/** Accent for a module type, falling back to the text colour for neutral modules. */
export function accentOf(type: ModuleTypeId): string {
  return MODULE_THEME[type].accent ?? NEUTRAL_ACCENT;
}

/** Inline style for a module's band: solid accent with readable text, or nothing (outlined). */
export function bandStyle(type: ModuleTypeId): React.CSSProperties | undefined {
  const { accent, on } = MODULE_THEME[type];
  return accent ? { background: accent, color: on ?? undefined } : undefined;
}

export const ERROR_ACCENT = "var(--mod-error)";
export const ERROR_ON = "var(--mod-error-on)";

/** Band title per module type. */
export const MODULE_HEADER_LABELS: Record<ModuleTypeId, string> = {
  shareholder: "Shareholders",
  "priced-round": "Priced round",
  "options-pool": "New Options",
  "stock-split": "Stock split",
  convertible: "Convertible",
  safe: "YC SAFE",
  conversion: "Conversion",
  totals: "Totals",
};

/** How many settings rows the abstract new-module preview hints at, per type. */
export const MODULE_SKELETON: Record<ModuleTypeId, { settingsRows: number }> = {
  shareholder: { settingsRows: 0 },
  "priced-round": { settingsRows: 6 },
  convertible: { settingsRows: 6 },
  safe: { settingsRows: 3 },
  conversion: { settingsRows: 4 },
  "options-pool": { settingsRows: 4 },
  "stock-split": { settingsRows: 1 },
  totals: { settingsRows: 0 },
};

/**
 * One width for every new-module preview (and the gap it opens) while dragging from the palette.
 * The real width depends on the module's columns; it settles into it on drop.
 */
export const NEW_MODULE_PREVIEW_WIDTH = 260;
