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
import { defaultShareholderConfig, createLineItem, SHAREHOLDER_MODULE_ID } from "@/types/modules";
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
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : [],
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : [],
    valuationMode: c.valuationMode ?? "target-pre-money",
    targetPreMoney: c.targetPreMoney ?? 5_000_000,
    targetDilution: c.targetDilution ?? 0.20,
    shareDecimals: c.shareDecimals ?? 2,
    proRataBase: c.proRataBase ?? "non-fully-diluted",
    rowConfigs: Array.isArray(c.rowConfigs) ? c.rowConfigs : [],
    computedSharePrice: typeof c.computedSharePrice === "number" ? c.computedSharePrice : undefined,
  };
}

// ── Calculation engine ────────────────────────────────────────────────────────

export interface CalcRow {
  id: string;
  label: string;
  inputTotal: number;
  proRata: boolean;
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
  proRataError?: string;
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

  const zeroRows: CalcRow[] = prevShareholders.map((s) => ({
    id: s.id, label: s.label, inputTotal: s.outputTotal,
    proRata: false, targetInvestment: 0, newShares: 0, actualInvestment: 0, outputTotal: s.outputTotal,
  }));
  const zeroEsops: CalcEsopRow[] = prevEsops.map((e) => ({
    id: e.id, label: e.label, inputTotal: e.outputTotal, outputTotal: e.outputTotal,
  }));

  if (proRataBase === 0 && totalFd === 0) {
    return {
      sharePrice: 0, preMoneyActual: 0, totalInvested: 0, postMoney: 0, dilution: 0,
      rows: zeroRows, esopRows: zeroEsops,
    };
  }

  const resolvedRows = prevShareholders.map((sh) => {
    const rc = cfg.rowConfigs.find((r) => r.id === sh.id) ?? { id: sh.id, proRata: false, targetInvestment: 0 };
    return { sh, rc };
  });

  const fixedTotal = resolvedRows.reduce((s, { rc }) => s + (rc.proRata ? 0 : rc.targetInvestment), 0);

  const proRataFractionSum = resolvedRows.reduce(
    (s, { sh, rc }) => s + (rc.proRata && proRataBase > 0 ? sh.outputTotal / proRataBase : 0),
    0
  );

  if (proRataFractionSum >= 1) {
    const errorMsg = resolvedRows.some(({ sh, rc }) => rc.proRata && proRataBase > 0 && sh.outputTotal >= proRataBase)
      ? "Pro-rata cannot be enabled for a 100% shareholder — it would require infinite capital."
      : "At least one shareholder with shares must not take pro-rata.";
    return {
      sharePrice: 0, preMoneyActual: 0, totalInvested: 0, postMoney: 0, dilution: 0,
      rows: zeroRows, esopRows: zeroEsops, proRataError: errorMsg,
    };
  }

  // Pro-rata convergence
  const proRataTargets = resolvedRows.map(() => 0);
  let totalInvestedIter = fixedTotal;
  for (let iter = 0; iter < 1000; iter++) {
    resolvedRows.forEach(({ sh, rc }, i) => {
      if (rc.proRata && proRataBase > 0) proRataTargets[i] = totalInvestedIter * (sh.outputTotal / proRataBase);
    });
    const nextTotal = fixedTotal + resolvedRows.reduce((s, { rc }, i) => s + (rc.proRata ? proRataTargets[i] : 0), 0);
    if (Math.abs(nextTotal - totalInvestedIter) < 1e-6) { totalInvestedIter = nextTotal; break; }
    totalInvestedIter = nextTotal;
  }

  // Share price — always derived from totalFd (fully-diluted pre-money cap).
  // proRataBase only controls the denominator for pro-rata allocation, not the valuation.
  let sharePrice: number;
  if (cfg.valuationMode === "target-pre-money") {
    sharePrice = totalFd > 0 ? roundTo(cfg.targetPreMoney / totalFd, cfg.shareDecimals) : 0;
  } else {
    const dilutionFrac = Math.max(0.001, cfg.targetDilution);
    const targetPre = totalInvestedIter / dilutionFrac - totalInvestedIter;
    sharePrice = totalFd > 0 ? roundTo(targetPre / totalFd, cfg.shareDecimals) : 0;
  }

  // Per-row values
  const rows: CalcRow[] = resolvedRows.map(({ sh, rc }, i) => {
    const resolved = rc.proRata ? proRataTargets[i] : rc.targetInvestment;
    const newShares = sharePrice > 0 ? Math.floor(resolved / sharePrice) : 0;
    const actualInvestment = newShares * sharePrice;
    return {
      id: sh.id, label: sh.label, inputTotal: sh.outputTotal,
      proRata: rc.proRata, targetInvestment: resolved, newShares, actualInvestment,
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

  return { sharePrice, preMoneyActual, totalInvested, postMoney, dilution, rows, esopRows };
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
      const existing = cfg.rowConfigs.find((r) => r.id === id) ?? { id, proRata: false, targetInvestment: 0 };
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
        const rowId = calc.rows[rowIdx].id;
        const rcIdx = newRowConfigs.findIndex((r) => r.id === rowId);
        const rc = rcIdx >= 0 ? newRowConfigs[rcIdx] : { id: rowId, proRata: false, targetInvestment: 0 };
        const updated = { ...rc, targetInvestment: v };
        if (rcIdx >= 0) newRowConfigs[rcIdx] = updated;
        else newRowConfigs.push(updated);
      } else {
        const used = new Set([...baseShareholders, ...baseEsops].map((li) => li.label));
        let n = 1; while (used.has(`Shareholder ${n}`)) n++;
        const newSh = createLineItem("shares", `Shareholder ${n}`, 0, 0);
        baseShareholders.push(newSh);
        newRowConfigs.push({ id: newSh.id, proRata: false, targetInvestment: v });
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
      if (r) clearIds.add(r.id);
    }
    if (clearIds.size === 0) return;
    const next = cfg.rowConfigs.map((rc) => (clearIds.has(rc.id) ? { ...rc, targetInvestment: 0 } : rc));
    onUpdate(module.id, { ...cfg, rowConfigs: next });
  };
  useEffect(() => {
    return registerClearHandler((cells) => clearHandlerFnRef.current(cells));
  }, [registerClearHandler]);

  const inputCellClass =
    "input-cell w-28 h-7 text-sm text-right tabular-nums text-zinc-300 bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-200";

  return (
    <div className="relative rounded-xl border-0 bg-transparent p-0 min-w-[380px]">
      {calc.proRataError && (
        <div className="absolute bottom-[calc(100%+1rem)] left-0 right-0 z-20 pointer-events-none flex items-center h-10 px-3 rounded-t-xl bg-amber-900 border border-amber-700 text-amber-400 text-xs">
          {calc.proRataError}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="h-9 border-b border-zinc-600 text-zinc-400 text-right">
              <th className="h-9 py-0 pl-4 pr-2 align-middle font-medium text-sm text-center w-16">Pro-rata</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium text-sm w-32">Target investment</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium text-sm w-24">New shares</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium text-sm w-32">Actual investment</th>
            </tr>
          </thead>
          <tbody className="text-zinc-400">
            {calc.rows.map((row, i) => {
              const rc = cfg.rowConfigs.find((r) => r.id === row.id) ?? { id: row.id, proRata: false, targetInvestment: 0 };
              return (
                <tr key={row.id} className="h-8 border-b border-zinc-600">
                  <td className="h-8 py-0 pl-4 pr-2 align-middle text-center">
                    <input
                      type="checkbox"
                      checked={rc.proRata}
                      onChange={(e) => updateRowConfig(row.id, { proRata: e.target.checked })}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="w-3.5 h-3.5 rounded border-zinc-500 bg-zinc-800 accent-zinc-400 cursor-pointer"
                      aria-label={`Pro-rata for ${row.label}`}
                    />
                  </td>
                  <td className="h-8 py-0 pr-4 align-middle text-right">
                    {row.proRata ? (
                      <span className="tabular-nums text-zinc-500 text-sm">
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
                  <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                    {row.newShares > 0 ? row.newShares.toLocaleString("en-US") : "—"}
                  </td>
                  <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                    {fmtMoney(row.actualInvestment, d)}
                  </td>
                </tr>
              );
            })}

            {/* NFD subtotal */}
            <tr className="h-9 border-b border-zinc-600 bg-zinc-700/30 font-medium">
              <td />
              <td />
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {totalNewSharesNfd > 0 ? totalNewSharesNfd.toLocaleString("en-US") : "—"}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {fmtMoney(totalActualNfd, d)}
              </td>
            </tr>

            {/* ESOP rows (pass-through) */}
            {calc.esopRows.map((row) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600">
                <td className="h-8 py-0 pl-4 pr-2 align-middle text-center text-zinc-600 text-sm">—</td>
                <td className="h-8 py-0 pr-4 align-middle text-right text-zinc-600 text-sm">—</td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-600 text-sm">—</td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-600 text-sm">—</td>
              </tr>
            ))}

            {/* FD total */}
            <tr className="h-9 bg-zinc-700/40 font-medium">
              <td />
              <td />
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {totalNewSharesNfd > 0 ? totalNewSharesNfd.toLocaleString("en-US") : "—"}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {fmtMoney(calc.totalInvested, d)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
