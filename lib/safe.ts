/**
 * YC's standard SAFEs, expressed as convertibles with a fixed set of terms.
 *
 * All convert like any other convertible, except the old form with a pre-money cap: its cap price
 * also counts the options that are added as part of the round.
 */
import type { CanvasModule, ConvertibleConfig, SafeConfig, SafeType } from "@/types/modules";

export function normalizeSafeConfig(module: CanvasModule): SafeConfig {
  const c = (module.config ?? {}) as Partial<SafeConfig>;
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : [],
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : [],
    safeType: c.safeType ?? "post-money",
    postMoneyCap: typeof c.postMoneyCap === "number" ? c.postMoneyCap : 20_000_000,
    preMoneyCap: typeof c.preMoneyCap === "number" ? c.preMoneyCap : 16_000_000,
    preMoneyDiscount: typeof c.preMoneyDiscount === "number" ? c.preMoneyDiscount : 0,
    discount: typeof c.discount === "number" ? c.discount : 0.20,
    connectedConversionId: typeof c.connectedConversionId === "string" ? c.connectedConversionId : null,
    investorConfigs: Array.isArray(c.investorConfigs) ? c.investorConfigs : [],
  };
}

type Terms = Pick<ConvertibleConfig, "capType" | "capValue" | "discount">;

const TERMS: Record<SafeType, (cfg: SafeConfig) => Terms> = {
  "post-money": (cfg) => ({ capType: "post-money", capValue: cfg.postMoneyCap, discount: 0 }),
  discount: (cfg) => ({ capType: "uncapped", capValue: 0, discount: cfg.discount }),
  mfn: () => ({ capType: "uncapped", capValue: 0, discount: 0 }),
  "post-money-discount": (cfg) => ({ capType: "post-money", capValue: cfg.postMoneyCap, discount: cfg.discount }),
  "pre-money": (cfg) => ({ capType: "pre-money", capValue: cfg.preMoneyCap, discount: cfg.preMoneyDiscount }),
};

export function safeToConvertibleTerms(cfg: SafeConfig) {
  return {
    ...TERMS[cfg.safeType](cfg),
    hasInterest: false,
    interestRate: 0,
    daysToConversion: 0,
    hasFloor: false,
    floorValue: 0,
    investorConfigs: cfg.investorConfigs,
    capIncludesNewOptions: cfg.safeType === "pre-money",
  };
}
