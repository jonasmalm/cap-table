import type { ModuleTypeId } from "@/types/modules";

/**
 * Visual identity per module type. `accent` is the solid band colour (black text on top);
 * null means an outlined band with light text (Base and Totals).
 */
export const MODULE_THEME: Record<ModuleTypeId, { accent: string | null }> = {
  shareholder: { accent: null },
  "priced-round": { accent: "#61afef" },
  convertible: { accent: "#e5c07b" },
  "options-pool": { accent: "#98c379" },
  conversion: { accent: "#c678dd" },
  "stock-split": { accent: "#56b6c2" },
  totals: { accent: null },
};

/** Accent for a module type, falling back to the light text colour for neutral modules. */
export function accentOf(type: ModuleTypeId): string {
  return MODULE_THEME[type].accent ?? "#ededed";
}

export const ERROR_ACCENT = "#e06c75";

/** Band title per module type. */
export const MODULE_HEADER_LABELS: Record<ModuleTypeId, string> = {
  shareholder: "Shareholders",
  "priced-round": "Priced round",
  "options-pool": "New Options",
  "stock-split": "Stock split",
  convertible: "Convertible",
  conversion: "Conversion",
  totals: "Totals",
};

/** How many settings rows the abstract new-module preview hints at, per type. */
export const MODULE_SKELETON: Record<ModuleTypeId, { settingsRows: number }> = {
  shareholder: { settingsRows: 0 },
  "priced-round": { settingsRows: 6 },
  convertible: { settingsRows: 6 },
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
