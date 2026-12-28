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

export type UpdateModuleFn = (moduleId: string, config: ModuleConfig) => void;

/** Config shared by all modules: at least line items. Other modules add e.g. valuations, share price, discount. */
export interface ModuleLineItemsConfig {
  /** Shareholder rows (type 'shares'), ordered. */
  shareholders: LineItem[];
  /** ESOP program rows (type 'esop'), ordered. */
  esopPrograms: LineItem[];
}

export type ValuationMode = "target-pre-money" | "target-post-money" | "target-dilution";
/** What a pro-rata holder's ownership is counted from. "yc-side-letter": see lib/sideLetter.ts. */
export type ProRataBase = "fully-diluted" | "non-fully-diluted" | "yc-side-letter";
/**
 * "target-size": round has a fixed total size; pro-rata holders take their share of it and lead investors fill the rest.
 * "on-top": pro-rata holders invest on top of the round so they keep their ownership.
 */
export type ProRataMode = "target-size" | "on-top";

export interface PricedRoundRowConfig {
  /** Matches the shareholder LineItem id from previousModule. */
  id: string;
  proRata: boolean;
  /** Lead investor (target-size mode only): gets the remainder of the target round size. */
  lead: boolean;
  /** Target investment in currency units; only used when the row is neither pro-rata nor lead. */
  targetInvestment: number;
}

export function defaultRowConfig(id: string): PricedRoundRowConfig {
  return { id, proRata: false, lead: false, targetInvestment: 0 };
}

/** The least that convertibles and option pools need, when that is all of the pre-money or more. */
export interface ImpossibleValuation {
  required: number;
  preMoney: number;
}

export interface PricedRoundConfig extends ModuleLineItemsConfig {
  valuationMode: ValuationMode;
  /** Pre-money valuation in currency units. Used when valuationMode is "target-pre-money". */
  targetPreMoney: number;
  /** Post-money valuation in currency units. Used when valuationMode is "target-post-money". */
  targetPostMoney: number;
  /** Dilution fraction 0–1 (e.g. 0.20 = 20%). Used when valuationMode is "target-dilution". */
  targetDilution: number;
  /** Decimal places for share price (0–10). Default 2. */
  shareDecimals: number;
  /** Null until the user picks one: it then follows from what converts in the round. See getProRataBase. */
  proRataBase: ProRataBase | null;
  /** When false, pro-rata and lead flags are ignored and every row is entered manually. */
  proRataEnabled: boolean;
  proRataMode: ProRataMode;
  /** Total round size in currency units. Used when proRataMode is "target-size". */
  targetRoundSize: number;
  /** Per-shareholder row settings (ESOP rows never have pro-rata or investment). */
  rowConfigs: PricedRoundRowConfig[];
  /** Computed share price, for reading by other modules (e.g. Conversion). */
  computedSharePrice?: number;
  /** Computed: no share price satisfies the round and what depends on it. */
  unsolved?: boolean;
  /** Computed: set when convertibles and option pools need the whole pre-money. The round is then not calculated. */
  impossible?: ImpossibleValuation;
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

// ── Convertible ────────────────────────────────────────────────────────────────

export type CapType = "post-money" | "pre-money" | "uncapped";
export type ConversionType = "floor" | "cap" | "non-cap";
export type ConvertibleStatus = "pending" | "ok" | "error";

/** Per-shareholder investment config for a convertible. Matches a shareholder LineItem id from upstream. */
export interface ConvertibleInvestorConfig {
  /** Matches the shareholder LineItem id from upstream. */
  id: string;
  investment: number;
}

export interface ConvertibleInvestorResult {
  /** Shareholder LineItem id. */
  id: string;
  interest: number;
  totalConversionAmount: number;
  newShares: number;
}

export interface ConvertibleCalcResults {
  conversionType: ConversionType;
  conversionPrice: number;
  roundSharePrice: number;
  actualDiscount: number;
  status: ConvertibleStatus;
  statusMessage?: string;
  preMoneyActual: number;
  totalConverted: number;
  dilution: number;
  /** The pre-money valuation that the conversion price corresponds to. Equal to a pre-money cap that decides. */
  impliedPreMoney: number;
  investors: ConvertibleInvestorResult[];
}

export interface ConvertibleConfig extends ModuleLineItemsConfig {
  capType: CapType;
  /** Ignored when capType is "uncapped". */
  capValue: number;
  /** 0–1 discount fraction. */
  discount: number;
  hasInterest: boolean;
  /** Annual interest rate 0–1. */
  interestRate: number;
  /** Days from issuance to conversion event (for interest accrual). */
  daysToConversion: number;
  hasFloor: boolean;
  floorValue: number;
  /** ID of the conversion module this convertible converts into. Null when unconnected. */
  connectedConversionId: string | null;
  /** Per-shareholder investment amounts. Shareholders absent here (or with investment=0) are not investing. */
  investorConfigs: ConvertibleInvestorConfig[];
}

// ── YC SAFE ───────────────────────────────────────────────────────────────────

/**
 * YC's standard forms. YC no longer recommends "post-money-discount" (both a cap and a discount), and
 * "pre-money" is from before 2018. See lib/safe.ts for their terms.
 */
export type SafeType = "post-money" | "discount" | "mfn" | "post-money-discount" | "pre-money";

export interface SafeConfig extends ModuleLineItemsConfig {
  safeType: SafeType;
  /** Used when safeType is "post-money" or "post-money-discount". */
  postMoneyCap: number;
  /** Used when safeType is "pre-money". */
  preMoneyCap: number;
  /** 0–1 discount fraction. Used when safeType is "pre-money", where it is optional: 0 for none. */
  preMoneyDiscount: number;
  /** 0–1 discount fraction. Used when safeType is "discount" or "post-money-discount". */
  discount: number;
  /** ID of the conversion module this SAFE converts in. Null when unconnected. */
  connectedConversionId: string | null;
  investorConfigs: ConvertibleInvestorConfig[];
}

// ── Conversion ─────────────────────────────────────────────────────────────────

export type ConversionSource = "priced-round" | "manual";

export interface ConversionModuleConfig extends ModuleLineItemsConfig {
  /** Where the share price comes from. */
  conversionSource: ConversionSource;
  /** ID of the priced round to read computedSharePrice from. Used when conversionSource === "priced-round". */
  connectedRoundId: string | null;
  /**
   * Fully-diluted pre-money valuation for manual pricing, including the shares the connected
   * convertibles convert into (same meaning as PricedRoundModule's targetPreMoney).
   * Share price P solves P × (preConversionCap + convertedShares(P)) = manualPreMoney.
   */
  manualPreMoney: number;
  /** Off by default: conversion prices are used unrounded. */
  roundConversionPrice: boolean;
  /** Decimal places for conversion prices (0–10). Used when roundConversionPrice is on. */
  conversionPriceDecimals: number;
  /** Computed per-convertible results, keyed by convertible module id. */
  conversionResults?: Record<string, ConvertibleCalcResults>;
}

// ── Module registry ────────────────────────────────────────────────────────────

export type ModuleTypeId =
  | "shareholder"
  | "priced-round"
  | "options-pool"
  | "stock-split"
  | "convertible"
  | "safe"
  | "conversion"
  | "totals";

/** Module types that link to a module further right. */
export type ConnectionSourceType = "options-pool" | "convertible" | "safe" | "conversion";

export interface CanvasModule {
  id: string;
  type: ModuleTypeId;
  /** Module-specific config. All modules have at least shareholders + esopPrograms. */
  config?: Partial<ModuleLineItemsConfig> & Record<string, unknown>;
}

export const MODULE_LABELS: Record<ModuleTypeId, string> = {
  shareholder: "Shareholder",
  "priced-round": "Priced round",
  "options-pool": "New Options",
  "stock-split": "Stock split",
  convertible: "Convertible",
  safe: "YC SAFE",
  conversion: "Conversion",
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
      createLineItem("shares", "Founder A", 0, 450000),
      createLineItem("shares", "Founder B", 0, 450000),
      createLineItem("shares", "Investor A", 0, 0),
    ],
    esopPrograms: [createLineItem("esop", "ESOP A", 0, 100000)],
  };
}

/** Fixed shareholder module id; this module cannot be moved or removed. */
export const SHAREHOLDER_MODULE_ID = "mod-initial-shareholder";

/** The starting cap table (fresh line-item ids on every call). */
export function createInitialModules(): CanvasModule[] {
  return [{ id: SHAREHOLDER_MODULE_ID, type: "shareholder", config: getDefaultConfig("shareholder") }];
}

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
        targetPostMoney: 6_000_000,
        targetDilution: 0.20,
        shareDecimals: 2,
        proRataBase: null,
        proRataEnabled: false,
        proRataMode: "target-size" as ProRataMode,
        targetRoundSize: 1_000_000,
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
    case "convertible":
      return {
        shareholders: [],
        esopPrograms: [],
        capType: "post-money" as CapType,
        capValue: 10_000_000,
        discount: 0.20,
        hasInterest: false,
        interestRate: 0.05,
        daysToConversion: 365,
        hasFloor: false,
        floorValue: 1_000_000,
        connectedConversionId: null,
        investorConfigs: [],
      } as CanvasModule["config"];
    case "safe":
      return {
        shareholders: [],
        esopPrograms: [],
        safeType: "post-money" as SafeType,
        postMoneyCap: 20_000_000,
        preMoneyCap: 16_000_000,
        preMoneyDiscount: 0,
        discount: 0.20,
        connectedConversionId: null,
        investorConfigs: [],
      } as CanvasModule["config"];
    case "conversion":
      return {
        shareholders: [],
        esopPrograms: [],
        conversionSource: "manual" as ConversionSource,
        connectedRoundId: null,
        manualPreMoney: 10_000_000,
        roundConversionPrice: false,
        conversionPriceDecimals: 4,
        conversionResults: {},
      } as CanvasModule["config"];
    default:
      return { shareholders: [], esopPrograms: [] } as CanvasModule["config"];
  }
}
