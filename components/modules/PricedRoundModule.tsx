"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import type { UpdateModuleOptions,
  CanvasModule,
  LineItem,
  ModuleLineItemsConfig,
  ModuleConfig,
  PricedRoundConfig,
  PricedRoundRowConfig,
} from "@/types/modules";
import { defaultShareholderConfig, createLineItem, defaultRowConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { GridCell } from "@/components/GridCell";
import { useGridNavigation, type ClearHandler, type PasteHandler } from "@/contexts/GridNavigationContext";

interface PricedRoundModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  previousModule?: CanvasModule | null;
  allModules?: CanvasModule[];
  columnOffset?: number;
}

function parseNumberInput(s: string): number {
  const isEuropeanDecimal = /,\d{1,2}$/.test(s.replace(/\s/g, ""));
  const normalized = isEuropeanDecimal
    ? s.replace(/[\s.]/g, "").replace(",", ".")
    : s.replace(/[\s,]/g, "");
  return parseFloat(normalized) || 0;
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
    targetDilution: c.targetDilution ?? 0.20,
    shareDecimals: c.shareDecimals ?? 2,
    proRataBase: c.proRataBase ?? "non-fully-diluted",
    proRataEnabled: legacyProRata ? true : (c.proRataEnabled ?? false),
    proRataMode: legacyProRata ? "on-top" : (c.proRataMode ?? "target-size"),
    targetRoundSize: c.targetRoundSize ?? 1_000_000,
    rowConfigs,
    computedSharePrice: typeof c.computedSharePrice === "number" ? c.computedSharePrice : undefined,
  };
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
  /** Blocking error: all investments are zeroed. */
  proRataError?: string;
  /** Non-blocking warning: the round still computes. */
  proRataWarning?: string;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

// ── Main computation ──────────────────────────────────────────────────────────

export function computePricedRound(
  prevShareholders: LineItem[],
  prevEsops: LineItem[],
  cfg: PricedRoundConfig,
): PricedRoundCalc {
  const totalNfd = prevShareholders.reduce((s, i) => s + i.outputTotal, 0);
  const totalFd = totalNfd + prevEsops.reduce((s, i) => s + i.outputTotal, 0);
  const proRataBase = cfg.proRataBase === "fully-diluted" ? totalFd : totalNfd;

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
  const errorResult = (proRataError: string): PricedRoundCalc => ({
    sharePrice: 0, preMoneyActual: 0, totalInvested: 0, postMoney: 0, dilution: 0,
    rows: zeroRows, esopRows: zeroEsops, proRataError,
  });

  if (proRataBase === 0 && totalFd === 0) {
    return {
      sharePrice: 0, preMoneyActual: 0, totalInvested: 0, postMoney: 0, dilution: 0,
      rows: zeroRows, esopRows: zeroEsops,
    };
  }

  const fractionOf = (sh: LineItem) => (proRataBase > 0 ? sh.outputTotal / proRataBase : 0);

  // Resolved target investment per row, and the total target round size used for dilution-derived valuation.
  const targets = resolvedRows.map(() => 0);
  let totalTarget: number;
  let proRataWarning: string | undefined;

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
      proRataWarning = "Mark a Lead investor to fill the round to its target size.";
    } else {
      if (remainder < 0) {
        proRataWarning = `Non-lead investments exceed target round size by ${fmtMoney(-remainder, 0)} — lead allocation is negative.`;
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
        resolvedRows.some((r) => r.proRata && proRataBase > 0 && r.sh.outputTotal >= proRataBase)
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
  let sharePrice: number;
  if (cfg.valuationMode === "target-pre-money") {
    sharePrice = totalFd > 0 ? roundTo(cfg.targetPreMoney / totalFd, cfg.shareDecimals) : 0;
  } else {
    const dilutionFrac = Math.max(0.001, cfg.targetDilution);
    const targetPre = totalTarget / dilutionFrac - totalTarget;
    sharePrice = totalFd > 0 ? roundTo(targetPre / totalFd, cfg.shareDecimals) : 0;
  }

  // Per-row values
  const rows: CalcRow[] = resolvedRows.map(({ sh, proRata, lead }, i) => {
    const resolved = targets[i];
    const newShares = sharePrice > 0 ? Math.floor(resolved / sharePrice) : 0;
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
  const postMoney = totalFd * sharePrice + totalInvested;
  const dilution = postMoney > 0 ? totalInvested / postMoney : 0;

  return { sharePrice, preMoneyActual, totalInvested, postMoney, dilution, rows, esopRows, proRataWarning };
}

// ── Formatting ────────────────────────────────────────────────────────────────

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
        const parsed = parseFloat(draft.replace(/[^0-9.]/g, "")) || 0;
        onChange(Math.max(0, parsed));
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

export function PricedRoundModule({ module, onUpdate, previousModule, allModules, columnOffset = 0 }: PricedRoundModuleProps) {
  const prevConfig = normalizePrevConfig(previousModule ?? null);
  const cfg = normalizePricedConfig(module);
  const calc = computePricedRound(prevConfig.shareholders, prevConfig.esopPrograms, cfg);

  const lastWrittenRef = useRef("");
  useEffect(() => {
    if (!previousModule) return;
    const shareholders: LineItem[] = calc.rows.map((r) => ({
      id: r.id, type: "shares" as const, label: r.label,
      inputTotal: r.inputTotal, change: r.newShares, outputTotal: r.outputTotal,
    }));
    const esopPrograms: LineItem[] = calc.esopRows.map((r) => ({
      id: r.id, type: "esop" as const, label: r.label,
      inputTotal: r.inputTotal, change: 0, outputTotal: r.outputTotal,
    }));
    const computedSharePrice = calc.sharePrice;
    const payload = JSON.stringify({ shareholders, esopPrograms, computedSharePrice });
    if (payload === lastWrittenRef.current) return;
    lastWrittenRef.current = payload;
    onUpdate(module.id, { ...cfg, shareholders, esopPrograms, computedSharePrice }, { derived: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previousModule?.config, module.config, module.id, onUpdate]);

  const updateRowConfig = useCallback(
    (id: string, patch: Partial<PricedRoundRowConfig>) => {
      const existing = cfg.rowConfigs.find((r) => r.id === id) ?? defaultRowConfig(id);
      const updated = { ...existing, ...patch };
      const next = cfg.rowConfigs.some((r) => r.id === id)
        ? cfg.rowConfigs.map((r) => (r.id === id ? updated : r))
        : [...cfg.rowConfigs, updated];
      onUpdate(module.id, { ...cfg, rowConfigs: next });
    },
    [module.id, cfg, onUpdate]
  );

  const totalNewSharesNfd = calc.rows.reduce((s, r) => s + r.newShares, 0);
  const totalActualNfd = calc.rows.reduce((s, r) => s + r.actualInvestment, 0);
  const d = cfg.shareDecimals;

  const { registerPasteHandler, registerClearHandler } = useGridNavigation();
  const pasteHandlerFnRef = useRef<PasteHandler>(() => {});
  pasteHandlerFnRef.current = (col, row, lines) => {
    if (col !== columnOffset) return;
    const shareholderModule = allModules?.find((m) => m.type === "shareholder");
    const baseShareholders = [...((shareholderModule?.config?.shareholders ?? []) as LineItem[])];
    const baseEsops = (shareholderModule?.config?.esopPrograms ?? []) as LineItem[];
    const newRowConfigs = [...cfg.rowConfigs];
    let addedToBase = false;
    lines.forEach((line, i) => {
      const rowIdx = row + i;
      const v = Math.max(0, parseNumberInput(line));
      if (rowIdx < calc.rows.length) {
        const calcRow = calc.rows[rowIdx];
        if (calcRow.proRata || calcRow.lead) return; // computed, not editable
        const rowId = calcRow.id;
        const rcIdx = newRowConfigs.findIndex((r) => r.id === rowId);
        const rc = rcIdx >= 0 ? newRowConfigs[rcIdx] : defaultRowConfig(rowId);
        const updated = { ...rc, targetInvestment: v };
        if (rcIdx >= 0) newRowConfigs[rcIdx] = updated;
        else newRowConfigs.push(updated);
      } else {
        const used = new Set([...baseShareholders, ...baseEsops].map((li) => li.label));
        let n = 1; while (used.has(`Shareholder ${n}`)) n++;
        const newSh = createLineItem("shares", `Shareholder ${n}`, 0, 0);
        baseShareholders.push(newSh);
        newRowConfigs.push({ ...defaultRowConfig(newSh.id), targetInvestment: v });
        addedToBase = true;
      }
    });
    if (addedToBase && shareholderModule) {
      onUpdate(SHAREHOLDER_MODULE_ID, { ...shareholderModule.config, shareholders: baseShareholders });
    }
    onUpdate(module.id, { ...cfg, rowConfigs: newRowConfigs });
  };
  useEffect(() => {
    return registerPasteHandler((col, row, lines) => pasteHandlerFnRef.current(col, row, lines));
  }, [registerPasteHandler]);

  const clearHandlerFnRef = useRef<ClearHandler>(() => {});
  clearHandlerFnRef.current = (cells) => {
    const clearIds = new Set<string>();
    for (const { col, row } of cells) {
      if (col !== columnOffset) continue;
      const r = calc.rows[row];
      if (r && !r.proRata && !r.lead) clearIds.add(r.id);
    }
    if (clearIds.size === 0) return;
    const next = cfg.rowConfigs.map((rc) => (clearIds.has(rc.id) ? { ...rc, targetInvestment: 0 } : rc));
    onUpdate(module.id, { ...cfg, rowConfigs: next });
  };
  useEffect(() => {
    return registerClearHandler((cells) => clearHandlerFnRef.current(cells));
  }, [registerClearHandler]);

  const inputCellClass =
    "input-cell w-28 h-7 text-sm text-right tabular-nums text-ink-text bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-ink-raise focus:text-ink-text";

  const showProRataCol = cfg.proRataEnabled;
  const showLeadCol = cfg.proRataEnabled && cfg.proRataMode === "target-size";
  const checkboxCols = (showProRataCol ? 1 : 0) + (showLeadCol ? 1 : 0);
  // With no checkbox columns, Target investment is the first column and needs the left inset.
  const firstColPad = checkboxCols === 0 ? "pl-4" : "";
  const banner = calc.proRataError ?? calc.proRataWarning;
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
                        {row.targetInvestment > 0 ? fmtMoney(row.targetInvestment, d) : "—"}
                      </span>
                    ) : (
                      <GridCell col={columnOffset + 0} row={i} isEmpty={rc.targetInvestment === 0}>
                        <CurrencyInput
                          value={rc.targetInvestment}
                          decimals={d}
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
                    {fmtMoney(row.actualInvestment, d)}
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
                {fmtMoney(totalActualNfd, d)}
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
                {fmtMoney(calc.totalInvested, d)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
