/** Line item shared by all modules: flows between modules via input total (from previous) and output total. */
export interface LineItem {
  id: string;
  type: "shares" | "esop";
  /** Display label (e.g. shareholder name or "ESOP 1"). */
  label: string;
  /** From previous module's output for this line (or 0 for first module). */
  inputTotal: number;
  /** Delta in this module. */
  change: number;
  /** inputTotal + change; can be stored for overrides or derived. */
  outputTotal: number;
}

/** Wide config type used in onUpdate callbacks — all modules share the base line items, extra fields are preserved. */
export type ModuleConfig = Partial<ModuleLineItemsConfig> & Record<string, unknown>;

/** Config shared by all modules: at least line items. Other modules add e.g. valuations, share price, discount. */
export interface ModuleLineItemsConfig {
  /** Shareholder rows (type 'shares'), ordered. */
  shareholders: LineItem[];
  /** ESOP program rows (type 'esop'), ordered. */
  esopPrograms: LineItem[];
}

export type ValuationMode = "target-pre-money" | "target-dilution";
export type ProRataBase = "fully-diluted" | "non-fully-diluted";

export interface PricedRoundRowConfig {
  /** Matches the shareholder LineItem id from previousModule. */
  id: string;
  proRata: boolean;
  /** Target investment in currency units; only used when proRata is false. */
  targetInvestment: number;
}

export interface PricedRoundConfig extends ModuleLineItemsConfig {
  valuationMode: ValuationMode;
  /** Pre-money valuation in currency units. Used when valuationMode is "target-pre-money". */
  targetPreMoney: number;
  /** Dilution fraction 0–1 (e.g. 0.20 = 20%). Used when valuationMode is "target-dilution". */
  targetDilution: number;
  /** Decimal places for share price (0–4). Default 2. */
  shareDecimals: number;
  proRataBase: ProRataBase;
  /** Per-shareholder row settings (ESOP rows never have pro-rata or investment). */
  rowConfigs: PricedRoundRowConfig[];
}

export type OptionsPoolMode = "manual" | "automatic";

export interface OptionsPoolAutoTarget {
  /** ID of the ESOP program LineItem to control. */
  esopProgramId: string;
  /** Target fraction 0–1 (e.g. 0.10 = 10% f.d.). */
  targetFdPct: number;
  /** ID of the module whose output totals define the denominator. */
  connectedModuleId: string | null;
}

export interface OptionsPoolConfig extends ModuleLineItemsConfig {
  mode: OptionsPoolMode;
  autoTargets: OptionsPoolAutoTarget[];
}

export interface StockSplitConfig extends ModuleLineItemsConfig {
  /** Integer ≥ 1. A value of 1 is a no-op (pass-through). */
  ratio: number;
}

export type ModuleTypeId =
  | "shareholder"
  | "priced-round"
  | "options-pool"
  | "stock-split"
  | "totals";

export interface CanvasModule {
  id: string;
  type: ModuleTypeId;
  /** Module-specific config. All modules have at least shareholders + esopPrograms. */
  config?: Partial<ModuleLineItemsConfig> & Record<string, unknown>;
}

export const MODULE_LABELS: Record<ModuleTypeId, string> = {
  shareholder: "Shareholder",
  "priced-round": "Priced round",
  "options-pool": "New ESOP",
  "stock-split": "Stock split",
  totals: "Totals",
};

function lineItemId() {
  return `li-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createLineItem(
  type: LineItem["type"],
  label: string,
  inputTotal = 0,
  change = 0
): LineItem {
  const outputTotal = inputTotal + change;
  return {
    id: lineItemId(),
    type,
    label,
    inputTotal,
    change,
    outputTotal,
  };
}

export function defaultShareholderConfig(): ModuleLineItemsConfig {
  return {
    shareholders: [
      createLineItem("shares", "Founder A", 0, 450),
      createLineItem("shares", "Founder B", 0, 450),
    ],
    esopPrograms: [createLineItem("esop", "Pre-Seed ESOP", 0, 100)],
  };
}

/** Fixed shareholder module id; this module cannot be moved or removed. */
export const SHAREHOLDER_MODULE_ID = "mod-initial-shareholder";

/** Get default config when adding a new module of this type. */
export function getDefaultConfig(type: ModuleTypeId): CanvasModule["config"] {
  switch (type) {
    case "shareholder":
      return defaultShareholderConfig() as CanvasModule["config"];
    case "priced-round":
      return {
        shareholders: [],
        esopPrograms: [],
        valuationMode: "target-pre-money" as ValuationMode,
        targetPreMoney: 5_000_000,
        targetDilution: 0.20,
        shareDecimals: 2,
        proRataBase: "non-fully-diluted" as ProRataBase,
        rowConfigs: [],
      } as CanvasModule["config"];
    case "options-pool":
      return {
        shareholders: [],
        esopPrograms: [],
        mode: "manual" as OptionsPoolMode,
        autoTargets: [],
      } as CanvasModule["config"];
    case "stock-split":
      return {
        shareholders: [],
        esopPrograms: [],
        ratio: 2,
      } as CanvasModule["config"];
    default:
      return { shareholders: [], esopPrograms: [] } as CanvasModule["config"];
  }
}
