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
