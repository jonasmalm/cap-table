"use client";

import type {
  CanvasModule,
  LineItem,
  ConversionModuleConfig,
  ConvertibleConfig,
  ConvertibleInvestorConfig,
  ConvertibleCalcResults,
  ConversionType,
  CapType,
} from "@/types/modules";
import { defaultShareholderConfig } from "@/types/modules";
import { fmtWholeDollars } from "@/lib/money";
import { normalizeSafeConfig, safeToConvertibleTerms } from "@/lib/safe";
import { roundTo, wholeShares } from "@/lib/shares";
import { splitProduct } from "@/lib/splits";

interface ConversionModuleProps {
  module: CanvasModule;
  previousModule?: CanvasModule | null;
  allModules?: CanvasModule[];
}

export function normalizeConversionConfig(module: CanvasModule): ConversionModuleConfig {
  const c = (module.config ?? {}) as Partial<ConversionModuleConfig>;
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : [],
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : [],
    conversionSource: c.conversionSource ?? "manual",
    connectedRoundId: typeof c.connectedRoundId === "string" ? c.connectedRoundId : null,
    manualPreMoney: typeof c.manualPreMoney === "number" ? c.manualPreMoney : 10_000_000,
    roundConversionPrice: c.roundConversionPrice === true,
    conversionPriceDecimals: typeof c.conversionPriceDecimals === "number" ? c.conversionPriceDecimals : 4,
    conversionResults: (c.conversionResults as Record<string, ConvertibleCalcResults> | undefined) ?? {},
  };
}

function normalizePrevConfig(module: CanvasModule | null | undefined) {
  const c = module?.config ?? {};
  const def = defaultShareholderConfig();
  return {
    shareholders: Array.isArray(c.shareholders) ? (c.shareholders as LineItem[]) : def.shareholders,
    esopPrograms: Array.isArray(c.esopPrograms) ? (c.esopPrograms as LineItem[]) : def.esopPrograms,
  };
}

// ── Computation ───────────────────────────────────────────────────────────────

interface ConvCalcInput {
  moduleId: string;
  capType: CapType;
  capValue: number;
  discount: number;
  hasInterest: boolean;
  interestRate: number;
  daysToConversion: number;
  hasFloor: boolean;
  floorValue: number;
  investorConfigs: ConvertibleInvestorConfig[];
  /** A YC SAFE, as opposed to another convertible. */
  isSafe: boolean;
  /** The pre-money cap also counts options added between the conversion and its round. */
  capIncludesNewOptions: boolean;
}

/** The convertibles and SAFEs linked to a conversion module. */
export function getConnectedConvertibles(
  conversionModuleId: string,
  allModules: CanvasModule[]
): ConvCalcInput[] {
  return allModules
    .filter((m) => (m.type === "convertible" || m.type === "safe") && (m.config as Partial<ConvertibleConfig>)?.connectedConversionId === conversionModuleId)
    .map((m) => {
      if (m.type === "safe") {
        return { moduleId: m.id, isSafe: true, ...safeToConvertibleTerms(normalizeSafeConfig(m)) };
      }
      const c = m.config as Record<string, unknown>;
      return {
        moduleId: m.id,
        capType: (c.capType as CapType) ?? "post-money",
        capValue: typeof c.capValue === "number" ? c.capValue : 0,
        discount: typeof c.discount === "number" ? c.discount : 0,
        hasInterest: c.hasInterest === true,
        interestRate: typeof c.interestRate === "number" ? c.interestRate : 0,
        daysToConversion: typeof c.daysToConversion === "number" ? c.daysToConversion : 365,
        hasFloor: c.hasFloor === true,
        floorValue: typeof c.floorValue === "number" ? c.floorValue : 0,
        investorConfigs: Array.isArray(c.investorConfigs) ? (c.investorConfigs as ConvertibleInvestorConfig[]) : [],
        isSafe: false,
        capIncludesNewOptions: false,
      };
    });
}

/**
 * Options added between a conversion and its round, so as part of the round. Counted in shares at
 * the conversion, so before any splits on the way.
 */
function getNewOptions(conversionId: string, roundId: string, allModules: CanvasModule[]): number {
  const from = allModules.findIndex((m) => m.id === conversionId);
  const to = allModules.findIndex((m) => m.id === roundId);
  return allModules
    .slice(from + 1, Math.max(from + 1, to))
    .filter((m) => m.type === "options-pool")
    .reduce((total, m) => {
      const added = (m.config?.esopPrograms ?? []).reduce((s, e) => s + e.change, 0);
      return total + added / splitProduct(conversionId, m.id, allModules);
    }, 0);
}

/** Decimals to round conversion prices to, or null to leave them unrounded. */
export function getPriceDecimals(cfg: ConversionModuleConfig): number | null {
  return cfg.roundConversionPrice ? cfg.conversionPriceDecimals : null;
}

/** What an investment has grown to when it converts: principal plus interest. */
function conversionAmount(conv: ConvCalcInput, investment: number): number {
  return conv.hasInterest
    ? investment * (1 + conv.interestRate * conv.daysToConversion / 365)
    : investment;
}

/**
 * The least the convertibles' new shares are worth at the share price they convert at, however low
 * that price is. `postConversionValue` is what all shares and options are worth after converting,
 * and `newOptionsValue` what the options added between the conversion and the round are worth.
 */
export function minConvertibleValue(
  convertibles: ConvCalcInput[],
  shareholderIds: Set<string>,
  postConversionValue: number,
  newOptionsValue = 0
): number {
  return convertibles.reduce((total, conv) => {
    // With a floor, the value goes to 0 along with the share price
    if (conv.hasFloor && conv.floorValue > 0) return total;
    // Has its own error: there is no price to convert at
    if (conv.discount >= 1) return total;
    const amount = conv.investorConfigs
      .filter((ic) => shareholderIds.has(ic.id))
      .reduce((s, ic) => s + conversionAmount(conv, ic.investment), 0);
    const atDiscount = amount / (1 - conv.discount);
    // A post-money cap gives a fixed share of the company, whatever the share price
    let atCap = 0;
    if (conv.capValue > 0) {
      if (conv.capType === "post-money") atCap = (amount / conv.capValue) * postConversionValue;
      // At this cap, every new option gives the investors amount / cap more shares
      else if (conv.capIncludesNewOptions) atCap = (amount / conv.capValue) * newOptionsValue;
    }
    return total + Math.max(atDiscount, atCap);
  }, 0);
}

export interface ConversionCalcResult {
  conversionResults: Record<string, ConvertibleCalcResults>;
  /** Total new shares per shareholder id (across all connected convertibles). */
  newSharesPerShareholder: Map<string, number>;
  sharePrice: number;
  preMoneyActual: number;
}

export function computeConversion(
  preConvShareholders: LineItem[],
  preConvEsops: LineItem[],
  sharePrice: number,
  allConvertibles: ConvCalcInput[],
  priceDecimals: number | null,
  newOptions = 0,
  noPriceMessage = "No share price available",
  toShares: (amount: number, price: number) => number = wholeShares
): ConversionCalcResult {
  const roundPrice = (price: number) => (priceDecimals === null ? price : roundTo(price, priceDecimals));

  // A deleted shareholder keeps their entry in the convertible (undo needs it), but doesn't convert.
  const shareholderIds = new Set(preConvShareholders.map((sh) => sh.id));
  const convertibles = allConvertibles.map((conv) => ({
    ...conv,
    investorConfigs: conv.investorConfigs.filter((ic) => shareholderIds.has(ic.id)),
  }));

  const preConvCap = preConvShareholders.reduce((s, i) => s + i.outputTotal, 0)
    + preConvEsops.reduce((s, i) => s + i.outputTotal, 0);
  const preMoneyActual = sharePrice * preConvCap;
  /** What a pre-money valuation is divided by to get the convertible's price. */
  const preMoneyCapitalization = (conv: ConvCalcInput) => preConvCap + (conv.capIncludesNewOptions ? newOptions : 0);

  const conversionResults: Record<string, ConvertibleCalcResults> = {};
  const newSharesPerShareholder = new Map<string, number>();

  if (sharePrice <= 0 || convertibles.length === 0) {
    for (const conv of convertibles) {
      conversionResults[conv.moduleId] = {
        conversionType: "non-cap",
        conversionPrice: 0,
        roundSharePrice: sharePrice,
        actualDiscount: 0,
        status: sharePrice <= 0 ? "error" : "pending",
        statusMessage: sharePrice <= 0 ? noPriceMessage : undefined,
        preMoneyActual,
        totalConverted: 0,
        dilution: 0,
        impliedPreMoney: 0,
        investors: conv.investorConfigs.map((ic) => ({ id: ic.id, interest: 0, totalConversionAmount: 0, newShares: 0 })),
      };
    }
    return { conversionResults, newSharesPerShareholder, sharePrice, preMoneyActual };
  }

  // Precompute total conversion amounts (principal + interest) per investor per convertible
  const totalConvAmounts = new Map<string, number[]>();
  for (const conv of convertibles) {
    totalConvAmounts.set(conv.moduleId, conv.investorConfigs.map((ic) => conversionAmount(conv, ic.investment)));
  }

  // Sum of total amounts per convertible (for post-money cap dilution calc)
  const totalAmountPerConv = new Map<string, number>();
  for (const conv of convertibles) {
    const amounts = totalConvAmounts.get(conv.moduleId)!;
    totalAmountPerConv.set(conv.moduleId, amounts.reduce((s, a) => s + a, 0));
  }

  const newSharesMap = new Map<string, number[]>();
  const conversionPriceMap = new Map<string, number>();
  const nonCapPriceMap = new Map<string, number>();
  const capPriceMap = new Map<string, number>();
  const floorPriceMap = new Map<string, number>();
  const errorModules = new Set<string>();

  for (const conv of convertibles) {
    newSharesMap.set(conv.moduleId, conv.investorConfigs.map(() => 0));
    conversionPriceMap.set(conv.moduleId, 0);
    nonCapPriceMap.set(conv.moduleId, 0);
    capPriceMap.set(conv.moduleId, Infinity);
    floorPriceMap.set(conv.moduleId, 0);
  }

  // Track which post-money SAFEs are currently converting at their cap.
  // Initialize assuming all post-money SAFEs are at cap.
  const isAtCap = new Map<string, boolean>();
  for (const conv of convertibles) {
    isAtCap.set(conv.moduleId, conv.capType === "post-money" && conv.capValue > 0);
  }

  let postMoneyCap = preConvCap;
  let postMoneyCapPrev = preConvCap;
  let postMoneyCapTwoBack = preConvCap;
  let converged = false;
  let globalError: string | undefined;

  for (let iter = 0; iter < 100; iter++) {
    postMoneyCapTwoBack = postMoneyCapPrev;
    postMoneyCapPrev = postMoneyCap;

    // Step 1: dilution from only the SAFEs currently converting at their post-money cap.
    let totalCapDilution = 0;
    for (const conv of convertibles) {
      if (isAtCap.get(conv.moduleId)) {
        totalCapDilution += totalAmountPerConv.get(conv.moduleId)! / conv.capValue;
      }
    }

    if (totalCapDilution >= 1) {
      for (const conv of convertibles) {
        if (isAtCap.get(conv.moduleId)) errorModules.add(conv.moduleId);
      }
      globalError = "Post-money cap dilution >= 100%";
      break;
    }

    // Step 2: shares from convertibles NOT in the at-cap group (non-post-cap shares).
    // Their cap prices don't depend on postMoneyCap (pre-money cap uses the shares before converting;
    // uncapped / not-at-cap post-money converts at nonCapPrice or floor).
    let nonAtCapShares = 0;
    for (const conv of convertibles) {
      if (isAtCap.get(conv.moduleId)) continue;

      const nonCapPrice = roundPrice(Math.max(0, sharePrice * (1 - conv.discount)));

      let capPrice: number;
      if (conv.capType === "pre-money" && conv.capValue > 0 && preConvCap > 0) {
        capPrice = roundPrice(conv.capValue / preMoneyCapitalization(conv));
      } else if (conv.capType === "post-money" && conv.capValue > 0 && postMoneyCap > 0) {
        // Not currently at cap; use previous postMoneyCap as approximation.
        capPrice = roundPrice(conv.capValue / postMoneyCap);
      } else {
        capPrice = Infinity;
      }

      const floorPrice = conv.hasFloor && conv.floorValue > 0 && preConvCap > 0
        ? roundPrice(conv.floorValue / preConvCap)
        : 0;

      const minCapNonCap = conv.capType === "uncapped" ? nonCapPrice : Math.min(nonCapPrice, isFinite(capPrice) ? capPrice : Infinity);
      const conversionPrice = Math.max(floorPrice, minCapNonCap);

      if (conversionPrice > 0 && isFinite(conversionPrice)) {
        const amounts = totalConvAmounts.get(conv.moduleId)!;
        nonAtCapShares += amounts.reduce((s, amt) => s + (amt > 0 ? toShares(amt, conversionPrice) : 0), 0);
      }
    }

    // Step 3: correct post-money capitalization.
    // postMoneyCap = (preConvCap + nonAtCapShares) / (1 - dilutionFromCappedSafes)
    const newPostMoneyCap = (preConvCap + nonAtCapShares) / (1 - totalCapDilution);

    // Step 4: compute all conversion prices using newPostMoneyCap.
    const newIsAtCap = new Map<string, boolean>();

    for (const conv of convertibles) {
      const amounts = totalConvAmounts.get(conv.moduleId)!;
      const nonCapPrice = roundPrice(Math.max(0, sharePrice * (1 - conv.discount)));
      nonCapPriceMap.set(conv.moduleId, nonCapPrice);

      let capPrice: number;
      if (conv.capType === "pre-money" && conv.capValue > 0 && preConvCap > 0) {
        capPrice = roundPrice(conv.capValue / preMoneyCapitalization(conv));
      } else if (conv.capType === "post-money" && conv.capValue > 0 && newPostMoneyCap > 0) {
        capPrice = roundPrice(conv.capValue / newPostMoneyCap);
      } else {
        capPrice = Infinity;
      }
      capPriceMap.set(conv.moduleId, capPrice);

      const floorPrice = conv.hasFloor && conv.floorValue > 0 && preConvCap > 0
        ? roundPrice(conv.floorValue / preConvCap)
        : 0;
      floorPriceMap.set(conv.moduleId, floorPrice);

      const minCapNonCap = conv.capType === "uncapped" ? nonCapPrice : Math.min(nonCapPrice, isFinite(capPrice) ? capPrice : Infinity);
      const conversionPrice = Math.max(floorPrice, minCapNonCap);

      if (!isFinite(conversionPrice) || conversionPrice <= 0) {
        errorModules.add(conv.moduleId);
        newSharesMap.set(conv.moduleId, conv.investorConfigs.map(() => 0));
        conversionPriceMap.set(conv.moduleId, 0);
        newIsAtCap.set(conv.moduleId, false);
        continue;
      }

      conversionPriceMap.set(conv.moduleId, conversionPrice);
      const investorShares = amounts.map((amt) => amt > 0 ? toShares(amt, conversionPrice) : 0);
      newSharesMap.set(conv.moduleId, investorShares);

      // A post-money SAFE is at cap when its cap price is the binding constraint.
      if (conv.capType === "post-money" && conv.capValue > 0 && isFinite(capPrice)) {
        const atCap = capPrice <= nonCapPrice && (!conv.hasFloor || capPrice >= floorPrice);
        newIsAtCap.set(conv.moduleId, atCap);
      } else {
        newIsAtCap.set(conv.moduleId, false);
      }
    }

    // Check whether at-cap membership changed.
    let atCapChanged = false;
    for (const [id, atCap] of newIsAtCap) {
      if (isAtCap.get(id) !== atCap) { atCapChanged = true; break; }
    }
    for (const [id, atCap] of newIsAtCap) isAtCap.set(id, atCap);

    postMoneyCap = newPostMoneyCap;

    if (!atCapChanged && Math.abs(postMoneyCap - postMoneyCapTwoBack) < 1) {
      converged = true;
      break;
    }
  }

  if (!converged && !globalError) {
    globalError = "Conversion calculation did not converge";
  }

  // Build results per convertible
  for (const conv of convertibles) {
    const investorShares = newSharesMap.get(conv.moduleId) ?? conv.investorConfigs.map(() => 0);
    const conversionPrice = conversionPriceMap.get(conv.moduleId) ?? 0;
    const nonCapPrice = nonCapPriceMap.get(conv.moduleId) ?? 0;
    const capPrice = capPriceMap.get(conv.moduleId) ?? Infinity;
    const floorPrice = floorPriceMap.get(conv.moduleId) ?? 0;
    const isError = errorModules.has(conv.moduleId);

    // Determine conversion type
    let conversionType: ConversionType = "non-cap";
    if (!isError && conversionPrice > 0) {
      const minCapNonCap = conv.capType === "uncapped" ? nonCapPrice : Math.min(nonCapPrice, isFinite(capPrice) ? capPrice : Infinity);
      if (conv.hasFloor && floorPrice >= minCapNonCap) {
        conversionType = "floor";
      } else if (conv.capType !== "uncapped" && isFinite(capPrice) && capPrice <= nonCapPrice) {
        conversionType = "cap";
      }
    }

    // Per-investor results
    const amounts = totalConvAmounts.get(conv.moduleId)!;
    const investorResults: ConvertibleCalcResults["investors"] = conv.investorConfigs.map((ic, j) => {
      const interest = conv.hasInterest ? ic.investment * conv.interestRate * conv.daysToConversion / 365 : 0;
      return {
        id: ic.id,
        interest,
        totalConversionAmount: amounts[j],
        newShares: investorShares[j] ?? 0,
      };
    });

    // Status
    let status: ConvertibleCalcResults["status"] = "ok";
    let statusMessage: string | undefined;

    if (globalError || isError) {
      status = "error";
      statusMessage = isError
        ? "Conversion price could not be determined"
        : globalError;
    } else if (conversionType === "non-cap" && nonCapPrice > 0 && sharePrice > 0) {
      const expected = roundPrice(sharePrice * (1 - conv.discount));
      if (Math.abs(conversionPrice - expected) > conversionPrice * 0.005 + 0.001) {
        status = "error";
        statusMessage = "Non-cap discount mismatch";
      }
    }

    const totalConverted = investorResults.reduce((s, r) => s + r.totalConversionAmount, 0);
    const totalNewShares = investorResults.reduce((s, r) => s + r.newShares, 0);
    const dilution = postMoneyCap > 0 ? totalNewShares / postMoneyCap : 0;
    const actualDiscount = sharePrice > 0 && conversionPrice > 0
      ? (sharePrice - conversionPrice) / sharePrice
      : 0;

    conversionResults[conv.moduleId] = {
      conversionType,
      conversionPrice,
      roundSharePrice: sharePrice,
      actualDiscount,
      status,
      statusMessage,
      preMoneyActual,
      totalConverted,
      dilution,
      impliedPreMoney: conversionPrice * preMoneyCapitalization(conv),
      investors: investorResults,
    };

    // Accumulate new shares per shareholder
    for (const r of investorResults) {
      if (r.newShares > 0) {
        newSharesPerShareholder.set(r.id, (newSharesPerShareholder.get(r.id) ?? 0) + r.newShares);
      }
    }
  }

  return { conversionResults, newSharesPerShareholder, sharePrice, preMoneyActual };
}

/**
 * Share price for a manual (fully-diluted) pre-money valuation.
 *
 * `preMoney` includes the shares the connected convertibles are about to receive,
 * exactly like `targetPreMoney` on a downstream PricedRoundModule. Solve for P such that
 *   P × (preConvCap + convertedShares(P)) = preMoney
 * Shares are not rounded down here: the parts of shares that nobody gets would raise the price a
 * little, and with it every convertible's.
 * P × (preConvCap + convertedShares(P)) is non-decreasing in P, so bisect on (0, preMoney / preConvCap].
 */
export function solveManualSharePrice(
  preConvShareholders: LineItem[],
  preConvEsops: LineItem[],
  preMoney: number,
  convertibles: ConvCalcInput[],
  priceDecimals: number | null
): number {
  const preConvCap = preConvShareholders.reduce((s, i) => s + i.outputTotal, 0)
    + preConvEsops.reduce((s, i) => s + i.outputTotal, 0);
  if (preConvCap <= 0 || preMoney <= 0) return 0;

  const upper = preMoney / preConvCap;
  if (convertibles.length === 0) return upper;

  const fdValue = (price: number) => {
    const { newSharesPerShareholder } = computeConversion(
      preConvShareholders, preConvEsops, price, convertibles, priceDecimals, 0, undefined, (amount, p) => amount / p
    );
    let converted = 0;
    for (const n of newSharesPerShareholder.values()) converted += n;
    return price * (preConvCap + converted);
  };

  let lo = 0;
  let hi = upper;
  for (let iter = 0; iter < 80 && hi - lo > hi * 1e-12; iter++) {
    const mid = (lo + hi) / 2;
    if (fdValue(mid) > preMoney) hi = mid;
    else lo = mid;
  }
  return lo > 0 ? lo : hi;
}

function readComputedPrice(roundId: string, allModules: CanvasModule[]): number {
  const round = allModules.find((m) => m.id === roundId && m.type === "priced-round");
  return typeof round?.config?.computedSharePrice === "number" ? round.config.computedSharePrice : 0;
}

/**
 * Converts the convertibles connected to a conversion module, given the line items to its left.
 * `getRoundPrice` gives the share price of the linked round.
 */
export function calculateConversion(
  module: CanvasModule,
  prev: { shareholders: LineItem[]; esopPrograms: LineItem[] },
  allModules: CanvasModule[],
  getRoundPrice: (roundId: string) => number = (id) => readComputedPrice(id, allModules)
): ConversionCalcResult {
  const cfg = normalizeConversionConfig(module);
  const convertibles = getConnectedConvertibles(module.id, allModules);
  const decimals = getPriceDecimals(cfg);
  const convert = (sharePrice: number, newOptions = 0, noPriceMessage?: string) =>
    computeConversion(prev.shareholders, prev.esopPrograms, sharePrice, convertibles, decimals, newOptions, noPriceMessage);

  if (cfg.conversionSource === "priced-round") {
    if (!cfg.connectedRoundId) return convert(0);
    // The round's price is per share after any splits on the way there. Shares here are from before.
    return convert(
      getRoundPrice(cfg.connectedRoundId) * splitProduct(module.id, cfg.connectedRoundId, allModules),
      getNewOptions(module.id, cfg.connectedRoundId, allModules)
    );
  }

  const required = minConvertibleValue(convertibles, new Set(prev.shareholders.map((s) => s.id)), cfg.manualPreMoney);
  if (required > 0 && required >= cfg.manualPreMoney) {
    return convert(
      0,
      0,
      `This conversion is not possible: convertibles need at least ${fmtWholeDollars(required)} of the ${fmtWholeDollars(cfg.manualPreMoney)} pre-money.`
    );
  }
  return convert(solveManualSharePrice(prev.shareholders, prev.esopPrograms, cfg.manualPreMoney, convertibles, decimals));
}

// ── Display helpers ───────────────────────────────────────────────────────────

function pct(value: number, total: number): string {
  if (total === 0) return "0.00%";
  return `${((value / total) * 100).toFixed(2)}%`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ConversionModule({
  module,
  previousModule,
  allModules = [],
}: ConversionModuleProps) {
  const prevConfig = normalizePrevConfig(previousModule ?? null);
  const connectedConvertibles = getConnectedConvertibles(module.id, allModules);
  const calc = calculateConversion(module, prevConfig, allModules);

  // Display totals including conversion
  const rows = prevConfig.shareholders.map((sh) => {
    const convNew = calc.newSharesPerShareholder.get(sh.id) ?? 0;
    return { id: sh.id, label: sh.label, total: sh.outputTotal, convNew, outputTotal: sh.outputTotal + convNew };
  });
  const esopRows = prevConfig.esopPrograms.map((ep) => ({
    id: ep.id, label: ep.label, outputTotal: ep.outputTotal,
  }));

  const totalNfd = rows.reduce((s, r) => s + r.outputTotal, 0);
  const totalFd = totalNfd + esopRows.reduce((s, r) => s + r.outputTotal, 0);

  // Any errors to display
  const errors: string[] = [];
  for (const res of Object.values(calc.conversionResults)) {
    if (res.status === "error" && res.statusMessage) {
      errors.push(res.statusMessage);
    }
  }

  const hasConversion = calc.newSharesPerShareholder.size > 0 || connectedConvertibles.length > 0;

  return (
    <div className="border-0 bg-transparent p-0 min-w-[320px]">
      {errors.length > 0 && (
        <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none flex items-end h-[78px] px-3 pb-2.5 bg-mod-error text-mod-error-on text-[11px] font-bold leading-snug">
          {errors[0]}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="sheet-table w-full text-sm border-collapse">
          <thead>
            <tr className="t-head h-9 border-b border-ink-hair text-ink-soft text-right">
              {hasConversion && (
                <th className="h-9 py-0 pl-4 pr-4 align-middle font-medium text-sm w-24 text-right whitespace-nowrap">New shares</th>
              )}
              <th className={`h-9 py-0 ${hasConversion ? "pr-4" : "pl-4 pr-4"} align-middle font-medium text-sm text-right`}>Total</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium w-20 text-right text-sm">% nfd</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium w-20 text-right text-sm">% fd</th>
            </tr>
          </thead>
          <tbody className="text-ink-soft">
            {rows.map((row) => (
              <tr key={row.id} className="h-8 border-b border-ink-hair">
                {hasConversion && (
                  <td className="h-8 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                    {row.convNew > 0 ? row.convNew.toLocaleString("en-US") : "—"}
                  </td>
                )}
                <td className={`h-8 py-0 ${hasConversion ? "pr-4" : "pl-4 pr-4"} align-middle tabular-nums text-right text-sm`}>
                  {row.outputTotal === 0 ? "—" : row.outputTotal.toLocaleString("en-US")}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm">
                  {totalNfd > 0 ? pct(row.outputTotal, totalNfd) : "0.00%"}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm">
                  {totalFd > 0 ? pct(row.outputTotal, totalFd) : "0.00%"}
                </td>
              </tr>
            ))}

            {/* NFD subtotal */}
            <tr className="h-9 border-b border-ink-hair t-sub font-medium">
              {hasConversion && (
                <td className="h-9 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                  {(() => { const t = Array.from(calc.newSharesPerShareholder.values()).reduce((s, n) => s + n, 0); return t > 0 ? t.toLocaleString("en-US") : "—"; })()}
                </td>
              )}
              <td className={`h-9 py-0 ${hasConversion ? "pr-4" : "pl-4 pr-4"} align-middle text-ink-soft tabular-nums text-right text-sm`}>
                {totalNfd === 0 ? "—" : totalNfd.toLocaleString("en-US")}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right text-ink-muted tabular-nums text-sm">
                {totalNfd > 0 ? pct(totalNfd, totalNfd) : "0.00%"}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {totalFd > 0 ? pct(totalNfd, totalFd) : "0.00%"}
              </td>
            </tr>

            {/* ESOP rows */}
            {esopRows.map((row) => (
              <tr key={row.id} className="h-8 border-b border-ink-hair">
                {hasConversion && (
                  <td className="h-8 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-ink-dim text-sm">—</td>
                )}
                <td className={`h-8 py-0 ${hasConversion ? "pr-4" : "pl-4 pr-4"} align-middle tabular-nums text-right text-ink-soft text-sm`}>
                  {row.outputTotal === 0 ? "—" : row.outputTotal.toLocaleString("en-US")}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right text-ink-muted tabular-nums text-sm">—</td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm">
                  {totalFd > 0 ? pct(row.outputTotal, totalFd) : "0.00%"}
                </td>
              </tr>
            ))}

            {/* FD total */}
            <tr className="h-9 t-total font-medium">
              {hasConversion && <td />}
              <td className={`h-9 py-0 ${hasConversion ? "pr-4" : "pl-4 pr-4"} align-middle text-ink-soft tabular-nums text-right text-sm`}>
                {totalFd === 0 ? "—" : totalFd.toLocaleString("en-US")}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right text-ink-muted tabular-nums text-sm">—</td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">100.00%</td>
            </tr>
          </tbody>
        </table>
      </div>

    </div>
  );
}
