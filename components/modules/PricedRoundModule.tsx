"use client";

import { useState, useEffect, useEffectEvent } from "react";
import type {
  CanvasModule,
  LineItem,
  ModuleLineItemsConfig,
  ModuleConfig,
  PricedRoundConfig,
  PricedRoundRowConfig,
  ProRataBase,
} from "@/types/modules";
import { defaultShareholderConfig, defaultRowConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { GridCell } from "@/components/GridCell";
import { useGridNavigation, type ClearHandler, type PasteHandler } from "@/contexts/GridNavigationContext";
import { findOrAddBaseRow, pasteTargets } from "@/lib/gridPaste";
import { parseMoney } from "@/lib/parseNumber";
import { UNSOLVED_MESSAGE } from "@/lib/messages";
import { fmtWholeDollars } from "@/lib/money";
import { roundTo, wholeShares } from "@/lib/shares";
import { getSideLetterShares, type SideLetterShares } from "@/lib/sideLetter";

interface PricedRoundModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig) => void;
  previousModule?: CanvasModule | null;
  allModules?: CanvasModule[];
  columnOffset?: number;
}

export function normalizePrevConfig(module: CanvasModule | null | undefined): ModuleLineItemsConfig {
  const c = module?.config ?? {};
  const def = defaultShareholderConfig();
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : def.shareholders,
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : def.esopPrograms,
  };
}

export function normalizePricedConfig(module: CanvasModule): PricedRoundConfig {
  const c = (module.config ?? {}) as Partial<PricedRoundConfig>;
  const rowConfigs: PricedRoundRowConfig[] = Array.isArray(c.rowConfigs)
    ? c.rowConfigs.map((r) => ({ ...defaultRowConfig(r.id), ...r, lead: !!r.lead, proRata: !!r.proRata }))
    : [];
  // Legacy configs (before the pro-rata toggle existed): if any row used pro-rata, keep the
  // original "on top" behaviour so existing rounds compute the same numbers.
  const legacyProRata = c.proRataEnabled === undefined && rowConfigs.some((r) => r.proRata);
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : [],
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : [],
    valuationMode: c.valuationMode ?? "target-pre-money",
    targetPreMoney: c.targetPreMoney ?? 5_000_000,
    targetPostMoney: c.targetPostMoney ?? 6_000_000,
    targetDilution: c.targetDilution ?? 0.20,
    shareDecimals: c.shareDecimals ?? 2,
    // Null is a choice left open. Configs from before that was possible have no value at all.
    proRataBase: c.proRataBase === undefined ? "non-fully-diluted" : c.proRataBase,
    proRataEnabled: legacyProRata ? true : (c.proRataEnabled ?? false),
    proRataMode: legacyProRata ? "on-top" : (c.proRataMode ?? "target-size"),
    targetRoundSize: c.targetRoundSize ?? 1_000_000,
    rowConfigs,
    computedSharePrice: typeof c.computedSharePrice === "number" ? c.computedSharePrice : undefined,
    unsolved: c.unsolved === true ? true : undefined,
    impossible: c.impossible,
  };
}

/** Sum of the investments typed in for these shareholders. Rows of removed shareholders don't count. */
export function sumTargetInvestments(cfg: PricedRoundConfig, shareholders: LineItem[]): number {
  const ids = new Set(shareholders.map((s) => s.id));
  return cfg.rowConfigs.reduce((s, r) => s + (ids.has(r.id) ? r.targetInvestment : 0), 0);
}

/** The pre-money that follows from the valuation method when `invested` is the round's target investment. */
export function getTargetPreMoney(cfg: PricedRoundConfig, invested: number): number {
  switch (cfg.valuationMode) {
    case "target-post-money":
      return cfg.targetPostMoney - invested;
    case "target-dilution":
      return invested / Math.max(0.001, cfg.targetDilution) - invested;
    default:
      return cfg.targetPreMoney;
  }
}

// ── Calculation engine ────────────────────────────────────────────────────────

export interface CalcRow {
  id: string;
  label: string;
  inputTotal: number;
  /** Effective pro-rata flag (false when pro-rata is disabled). */
  proRata: boolean;
  /** Effective lead flag (false unless pro-rata is enabled in target-size mode). */
  lead: boolean;
  targetInvestment: number;
  newShares: number;
  actualInvestment: number;
  outputTotal: number;
}

export interface CalcEsopRow {
  id: string;
  label: string;
  inputTotal: number;
  outputTotal: number;
}

export interface PricedRoundCalc {
  sharePrice: number;
  preMoneyActual: number;
  totalInvested: number;
  postMoney: number;
  dilution: number;
  rows: CalcRow[];
  esopRows: CalcEsopRow[];
  /** Blocking error: nothing is invested and the share price is 0. */
  error?: string;
  /** Non-blocking warning: the round still computes. */
  warning?: string;
}

/** The user's choice, else the YC side letter if a SAFE that it covers converts in the round. */
export function getProRataBase(cfg: PricedRoundConfig, sideLetter: SideLetterShares): ProRataBase {
  return cfg.proRataBase ?? (sideLetter.coversSafe ? "yc-side-letter" : "non-fully-diluted");
}

/** Names of pro-rata holders who get nothing, as the YC side letter doesn't cover their shares. */
export function getUncoveredProRata(calc: PricedRoundCalc, cfg: PricedRoundConfig, sideLetter: SideLetterShares): string[] {
  // Without a share price nothing converts, and the round shows its own error
  if (getProRataBase(cfg, sideLetter) !== "yc-side-letter" || calc.sharePrice <= 0) return [];
  return calc.rows.filter((r) => r.proRata && !sideLetter.safeShares.has(r.id)).map((r) => r.label);
}

// ── Main computation ──────────────────────────────────────────────────────────

export function computePricedRound(
  prevShareholders: LineItem[],
  prevEsops: LineItem[],
  cfg: PricedRoundConfig,
  sideLetter: SideLetterShares,
): PricedRoundCalc {
  const totalNfd = prevShareholders.reduce((s, i) => s + i.outputTotal, 0);
  const totalFd = totalNfd + prevEsops.reduce((s, i) => s + i.outputTotal, 0);
  const basedOn = getProRataBase(cfg, sideLetter);
  const isSideLetter = basedOn === "yc-side-letter";
  const proRataBase = isSideLetter
    ? totalFd - sideLetter.newOptions
    : basedOn === "fully-diluted" ? totalFd : totalNfd;

  const targetSizeMode = cfg.proRataEnabled && cfg.proRataMode === "target-size";

  const resolvedRows = prevShareholders.map((sh) => {
    const rc = cfg.rowConfigs.find((r) => r.id === sh.id) ?? defaultRowConfig(sh.id);
    return {
      sh,
      rc,
      proRata: cfg.proRataEnabled && rc.proRata,
      lead: targetSizeMode && rc.lead,
    };
  });

  const zeroRows: CalcRow[] = resolvedRows.map(({ sh, proRata, lead }) => ({
    id: sh.id, label: sh.label, inputTotal: sh.outputTotal,
    proRata, lead, targetInvestment: 0, newShares: 0, actualInvestment: 0, outputTotal: sh.outputTotal,
  }));
  const zeroEsops: CalcEsopRow[] = prevEsops.map((e) => ({
    id: e.id, label: e.label, inputTotal: e.outputTotal, outputTotal: e.outputTotal,
  }));
  const errorResult = (error: string): PricedRoundCalc => ({
    sharePrice: 0, preMoneyActual: 0, totalInvested: 0, postMoney: 0, dilution: 0,
    rows: zeroRows, esopRows: zeroEsops, error,
  });

  if (cfg.impossible) {
    const { required, preMoney } = cfg.impossible;
    return errorResult(
      `This round is not possible: convertibles and option pool need at least ${fmtWholeDollars(required)} of the ${fmtWholeDollars(preMoney)} pre-money.`
    );
  }

  if (proRataBase === 0 && totalFd === 0) {
    return {
      sharePrice: 0, preMoneyActual: 0, totalInvested: 0, postMoney: 0, dilution: 0,
      rows: zeroRows, esopRows: zeroEsops,
    };
  }

  const fractionOf = (sh: LineItem) => {
    const counted = isSideLetter ? (sideLetter.safeShares.get(sh.id) ?? 0) : sh.outputTotal;
    return proRataBase > 0 ? counted / proRataBase : 0;
  };

  // Resolved target investment per row, and the total target round size used for dilution-derived valuation.
  const targets = resolvedRows.map(() => 0);
  let totalTarget: number;
  let warning: string | undefined;

  if (targetSizeMode) {
    const conflict = resolvedRows.find((r) => r.proRata && r.lead);
    if (conflict) {
      return errorResult(`${conflict.sh.label || "A shareholder"} is marked as both Lead and Pro-rata — only one is allowed.`);
    }

    const roundSize = Math.max(0, cfg.targetRoundSize);
    let nonLeadTotal = 0;
    resolvedRows.forEach((r, i) => {
      if (r.lead) return;
      targets[i] = r.proRata ? roundSize * fractionOf(r.sh) : r.rc.targetInvestment;
      nonLeadTotal += targets[i];
    });

    const leadCount = resolvedRows.filter((r) => r.lead).length;
    const remainder = roundSize - nonLeadTotal;
    if (leadCount === 0) {
      warning = "Mark a Lead investor to fill the round to its target size.";
    } else {
      if (remainder < 0) {
        warning = `Non-lead investments exceed target round size by ${fmtMoney(-remainder, 0)} — lead allocation is negative.`;
      }
      const perLead = Math.max(0, remainder) / leadCount;
      resolvedRows.forEach((r, i) => { if (r.lead) targets[i] = perLead; });
    }
    totalTarget = roundSize;
  } else {
    const fixedTotal = resolvedRows.reduce((s, r) => s + (r.proRata ? 0 : r.rc.targetInvestment), 0);
    const proRataFractionSum = resolvedRows.reduce((s, r) => s + (r.proRata ? fractionOf(r.sh) : 0), 0);

    if (proRataFractionSum >= 1) {
      return errorResult(
        resolvedRows.some((r) => r.proRata && fractionOf(r.sh) >= 1)
          ? "Pro-rata cannot be enabled for a 100% shareholder — it would require infinite capital."
          : "At least one shareholder with shares must not take pro-rata."
      );
    }

    // On-top pro-rata convergence: pro-rata = total invested × ownership, which feeds back into total invested.
    let totalInvestedIter = fixedTotal;
    for (let iter = 0; iter < 1000; iter++) {
      resolvedRows.forEach((r, i) => {
        targets[i] = r.proRata ? totalInvestedIter * fractionOf(r.sh) : r.rc.targetInvestment;
      });
      const nextTotal = targets.reduce((s, t) => s + t, 0);
      if (Math.abs(nextTotal - totalInvestedIter) < 1e-6) { totalInvestedIter = nextTotal; break; }
      totalInvestedIter = nextTotal;
    }
    resolvedRows.forEach((r, i) => {
      targets[i] = r.proRata ? totalInvestedIter * fractionOf(r.sh) : r.rc.targetInvestment;
    });
    totalTarget = totalInvestedIter;
  }

  // Share price — always derived from totalFd (fully-diluted pre-money cap).
  // proRataBase only controls the denominator for pro-rata allocation, not the valuation.
  const preMoney = getTargetPreMoney(cfg, totalTarget);
  if (cfg.valuationMode === "target-post-money" && totalTarget > 0 && preMoney <= 0) {
    return errorResult("The post-money must be higher than the amount invested.");
  }
  const exactPrice = totalFd > 0 ? preMoney / totalFd : 0;
  const sharePrice = roundTo(exactPrice, cfg.shareDecimals);
  if (exactPrice > 0 && sharePrice === 0) return errorResult("Share price rounds to 0. Use more decimals.");

  // Per-row values
  const rows: CalcRow[] = resolvedRows.map(({ sh, proRata, lead }, i) => {
    const resolved = targets[i];
    const newShares = wholeShares(resolved, sharePrice);
    const actualInvestment = newShares * sharePrice;
    return {
      id: sh.id, label: sh.label, inputTotal: sh.outputTotal,
      proRata, lead, targetInvestment: resolved, newShares, actualInvestment,
      outputTotal: sh.outputTotal + newShares,
    };
  });

  const esopRows: CalcEsopRow[] = prevEsops.map((e) => ({
    id: e.id, label: e.label, inputTotal: e.outputTotal, outputTotal: e.outputTotal,
  }));

  const totalInvested = rows.reduce((s, r) => s + r.actualInvestment, 0);
  const preMoneyActual = totalFd * sharePrice;
  if (!warning && exactPrice > 0) {
    // At the smallest possible price, rounding may be all that keeps the price from reaching 0
    const isSmallestPrice = sharePrice === roundTo(Math.pow(10, -cfg.shareDecimals), cfg.shareDecimals);
    const tolerance = isSmallestPrice ? 0.01 : 0.05;
    if (Math.abs(preMoneyActual - preMoney) > preMoney * tolerance) {
      warning = `Rounding the share price moves the pre-money from ${fmtWholeDollars(preMoney)} to ${fmtWholeDollars(preMoneyActual)}. Use more decimals.`;
    }
  }
  const postMoney = totalFd * sharePrice + totalInvested;
  const dilution = postMoney > 0 ? totalInvested / postMoney : 0;

  return { sharePrice, preMoneyActual, totalInvested, postMoney, dilution, rows, esopRows, warning };
}

// ── Formatting ────────────────────────────────────────────────────────────────

/** Decimals for amounts. The round's own decimals only apply to its share price. */
export const MONEY_DECIMALS = 2;

export function fmtMoney(value: number, decimals: number): string {
  if (value === 0) return "—";
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

// ── Currency input ────────────────────────────────────────────────────────────

function CurrencyInput({
  value,
  decimals,
  onChange,
  className,
  ariaLabel,
}: {
  value: number;
  decimals: number;
  onChange: (v: number) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  return (
    <input
      type="text"
      value={editing ? draft : fmtMoney(value, decimals)}
      onFocus={() => { setDraft(String(value)); setEditing(true); }}
      onBlur={() => {
        onChange(parseMoney(draft));
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      className={className}
      aria-label={ariaLabel}
    />
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export function PricedRoundModule({ module, onUpdate, previousModule, allModules = [], columnOffset = 0 }: PricedRoundModuleProps) {
  const prevConfig = normalizePrevConfig(previousModule ?? null);
  const cfg = normalizePricedConfig(module);
  const calc = computePricedRound(
    prevConfig.shareholders, prevConfig.esopPrograms, cfg, getSideLetterShares(module.id, allModules)
  );

  const updateRowConfig = (id: string, patch: Partial<PricedRoundRowConfig>) => {
    const existing = cfg.rowConfigs.find((r) => r.id === id) ?? defaultRowConfig(id);
    const updated = { ...existing, ...patch };
    const next = cfg.rowConfigs.some((r) => r.id === id)
      ? cfg.rowConfigs.map((r) => (r.id === id ? updated : r))
      : [...cfg.rowConfigs, updated];
    onUpdate(module.id, { ...cfg, rowConfigs: next });
  };

  const totalNewSharesNfd = calc.rows.reduce((s, r) => s + r.newShares, 0);
  const totalActualNfd = calc.rows.reduce((s, r) => s + r.actualInvestment, 0);

  const { registerPasteHandler, registerClearHandler } = useGridNavigation();
  const onPaste = useEffectEvent<PasteHandler>((paste) => {
    const pastedCol = columnOffset - paste.col;
    const targets = pasteTargets(paste, calc.rows.length).filter(
      (t) => t.kind === "shares" && t.line[pastedCol] !== undefined
    );
    if (targets.length === 0) return;
    const shareholderModule = allModules.find((m) => m.type === "shareholder");
    const baseShareholders = [...((shareholderModule?.config?.shareholders ?? []) as LineItem[])];
    const baseEsops = (shareholderModule?.config?.esopPrograms ?? []) as LineItem[];
    const baseCount = baseShareholders.length;
    const newRowConfigs = [...cfg.rowConfigs];
    for (const target of targets) {
      const v = parseMoney(target.line[pastedCol]);
      const calcRow = calc.rows[target.index];
      if (calcRow?.proRata || calcRow?.lead) continue; // computed, not editable
      const rowId = (calcRow ?? findOrAddBaseRow(baseShareholders, baseEsops, target))?.id;
      if (!rowId) continue;
      const rcIdx = newRowConfigs.findIndex((r) => r.id === rowId);
      if (rcIdx >= 0) newRowConfigs[rcIdx] = { ...newRowConfigs[rcIdx], targetInvestment: v };
      else newRowConfigs.push({ ...defaultRowConfig(rowId), targetInvestment: v });
    }
    if (shareholderModule && baseShareholders.length > baseCount) {
      onUpdate(SHAREHOLDER_MODULE_ID, { ...shareholderModule.config, shareholders: baseShareholders });
    }
    // Only the edited field: adding base rows above has just recalculated the rest
    onUpdate(module.id, { rowConfigs: newRowConfigs });
  });
  useEffect(() => {
    return registerPasteHandler((paste) => onPaste(paste));
  }, [registerPasteHandler]);

  const onClear = useEffectEvent<ClearHandler>((cells) => {
    const clearIds = new Set<string>();
    for (const { col, row } of cells) {
      if (col !== columnOffset) continue;
      const r = calc.rows[row];
      if (r && !r.proRata && !r.lead) clearIds.add(r.id);
    }
    if (clearIds.size === 0) return;
    const next = cfg.rowConfigs.map((rc) => (clearIds.has(rc.id) ? { ...rc, targetInvestment: 0 } : rc));
    onUpdate(module.id, { ...cfg, rowConfigs: next });
  });
  useEffect(() => {
    return registerClearHandler((cells) => onClear(cells));
  }, [registerClearHandler]);

  const inputCellClass =
    "input-cell w-28 h-7 text-sm text-right tabular-nums text-ink-text cell-input px-0 py-0";

  const showProRataCol = cfg.proRataEnabled;
  const showLeadCol = cfg.proRataEnabled && cfg.proRataMode === "target-size";
  const checkboxCols = (showProRataCol ? 1 : 0) + (showLeadCol ? 1 : 0);
  // With no checkbox columns, Target investment is the first column and needs the left inset.
  const firstColPad = checkboxCols === 0 ? "pl-4" : "";
  const banner = cfg.unsolved ? UNSOLVED_MESSAGE : (calc.error ?? calc.warning);
  const checkboxClass = "check";

  return (
    <div className="border-0 bg-transparent p-0 min-w-[380px]">
      {banner && (
        <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none flex items-end h-[78px] px-3 pb-2.5 bg-mod-error text-mod-error-on text-[11px] font-bold leading-snug">
          {banner}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="sheet-table w-full text-sm border-collapse">
          <thead>
            <tr className="t-head h-9 border-b border-ink-hair text-ink-soft text-right">
              {showProRataCol && (
                <th className="h-9 py-0 pl-4 pr-2 align-middle font-medium text-sm text-center w-16">Pro-rata</th>
              )}
              {showLeadCol && (
                <th className="h-9 py-0 px-2 align-middle font-medium text-sm text-center w-12">Lead</th>
              )}
              <th className={`h-9 py-0 pr-4 ${firstColPad} align-middle font-medium text-sm w-32`}>Target investment</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium text-sm w-24">New shares</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium text-sm w-32">Actual investment</th>
            </tr>
          </thead>
          <tbody className="text-ink-soft">
            {calc.rows.map((row, i) => {
              const rc = cfg.rowConfigs.find((r) => r.id === row.id) ?? defaultRowConfig(row.id);
              return (
                <tr key={row.id} className="h-8 border-b border-ink-hair">
                  {showProRataCol && (
                    <td className="h-8 py-0 pl-4 pr-2 align-middle text-center">
                      <input
                        type="checkbox"
                        checked={rc.proRata}
                        onChange={(e) => updateRowConfig(row.id, { proRata: e.target.checked })}
                        onPointerDown={(e) => e.stopPropagation()}
                        className={checkboxClass}
                        aria-label={`Pro-rata for ${row.label}`}
                      />
                    </td>
                  )}
                  {showLeadCol && (
                    <td className="h-8 py-0 px-2 align-middle text-center">
                      <input
                        type="checkbox"
                        checked={rc.lead}
                        onChange={(e) => updateRowConfig(row.id, { lead: e.target.checked })}
                        onPointerDown={(e) => e.stopPropagation()}
                        className={checkboxClass}
                        aria-label={`Lead for ${row.label}`}
                      />
                    </td>
                  )}
                  <td className={`h-8 py-0 pr-4 ${firstColPad} align-middle text-right`}>
                    {row.proRata || row.lead ? (
                      <span className="tabular-nums text-ink-muted text-sm">
                        {row.targetInvestment > 0 ? fmtMoney(row.targetInvestment, MONEY_DECIMALS) : "—"}
                      </span>
                    ) : (
                      <GridCell col={columnOffset + 0} row={i} copyValue={String(rc.targetInvestment)} isEmpty={rc.targetInvestment === 0}>
                        <CurrencyInput
                          value={rc.targetInvestment}
                          decimals={MONEY_DECIMALS}
                          onChange={(v) => updateRowConfig(row.id, { targetInvestment: v })}
                          className={inputCellClass}
                          ariaLabel={`Target investment for ${row.label}`}
                        />
                      </GridCell>
                    )}
                  </td>
                  <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                    {row.newShares > 0 ? row.newShares.toLocaleString("en-US") : "—"}
                  </td>
                  <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                    {fmtMoney(row.actualInvestment, MONEY_DECIMALS)}
                  </td>
                </tr>
              );
            })}

            {/* NFD subtotal */}
            <tr className="h-9 border-b border-ink-hair t-sub font-medium">
              {checkboxCols > 0 && <td colSpan={checkboxCols} />}
              <td />
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {totalNewSharesNfd > 0 ? totalNewSharesNfd.toLocaleString("en-US") : "—"}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {fmtMoney(totalActualNfd, MONEY_DECIMALS)}
              </td>
            </tr>

            {/* ESOP rows (pass-through) */}
            {calc.esopRows.map((row) => (
              <tr key={row.id} className="h-8 border-b border-ink-hair">
                {showProRataCol && (
                  <td className="h-8 py-0 pl-4 pr-2 align-middle text-center text-ink-dim text-sm">—</td>
                )}
                {showLeadCol && (
                  <td className="h-8 py-0 px-2 align-middle text-center text-ink-dim text-sm">—</td>
                )}
                <td className={`h-8 py-0 pr-4 ${firstColPad} align-middle text-right text-ink-dim text-sm`}>—</td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-dim text-sm">—</td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-dim text-sm">—</td>
              </tr>
            ))}

            {/* FD total */}
            <tr className="h-9 t-total font-medium">
              {checkboxCols > 0 && <td colSpan={checkboxCols} />}
              <td />
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {totalNewSharesNfd > 0 ? totalNewSharesNfd.toLocaleString("en-US") : "—"}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {fmtMoney(calc.totalInvested, MONEY_DECIMALS)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
