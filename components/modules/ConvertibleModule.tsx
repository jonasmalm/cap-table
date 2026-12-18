"use client";

import { useState, useEffect, useRef } from "react";
import type { UpdateModuleOptions,
  CanvasModule,
  LineItem,
  ModuleLineItemsConfig,
  ModuleConfig,
  ConvertibleConfig,
  ConvertibleInvestorConfig,
  ConvertibleCalcResults,
} from "@/types/modules";
import { defaultShareholderConfig, createLineItem, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { fmtMoney } from "./PricedRoundModule";
import { GridCell } from "@/components/GridCell";
import { useGridNavigation, type ClearHandler, type PasteHandler } from "@/contexts/GridNavigationContext";

interface ConvertibleModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  previousModule?: CanvasModule | null;
  allModules?: CanvasModule[];
  columnOffset?: number;
}

export function normalizeConvertibleConfig(module: CanvasModule): ConvertibleConfig {
  const c = (module.config ?? {}) as Partial<ConvertibleConfig>;
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : [],
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : [],
    capType: c.capType ?? "post-money",
    capValue: typeof c.capValue === "number" ? c.capValue : 10_000_000,
    discount: typeof c.discount === "number" ? c.discount : 0.20,
    hasInterest: c.hasInterest === true,
    interestRate: typeof c.interestRate === "number" ? c.interestRate : 0.05,
    daysToConversion: typeof c.daysToConversion === "number" ? c.daysToConversion : 365,
    hasFloor: c.hasFloor === true,
    floorValue: typeof c.floorValue === "number" ? c.floorValue : 1_000_000,
    connectedConversionId: typeof c.connectedConversionId === "string" ? c.connectedConversionId
      : typeof (c as Record<string, unknown>).connectedRoundId === "string" ? (c as Record<string, unknown>).connectedRoundId as string  // migrate old field
      : null,
    investorConfigs: Array.isArray(c.investorConfigs) ? (c.investorConfigs as ConvertibleInvestorConfig[]) : [],
  };
}

function normalizePrevConfig(module: CanvasModule | null | undefined): ModuleLineItemsConfig {
  const c = module?.config ?? {};
  const def = defaultShareholderConfig();
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : def.shareholders,
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : def.esopPrograms,
  };
}

function parseNumberInput(s: string): number {
  const isEuropeanDecimal = /,\d{1,2}$/.test(s.replace(/\s/g, ""));
  const normalized = isEuropeanDecimal
    ? s.replace(/[\s.]/g, "").replace(",", ".")
    : s.replace(/[\s,]/g, "");
  return parseFloat(normalized) || 0;
}

// ── Currency input ─────────────────────────────────────────────────────────────

function CurrencyInput({
  value,
  onChange,
  className,
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const formatted =
    value === 0
      ? "—"
      : value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });

  return (
    <input
      type="text"
      value={editing ? draft : formatted}
      onFocus={() => { setDraft(value === 0 ? "" : String(value)); setEditing(true); }}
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

// ── Component ──────────────────────────────────────────────────────────────────

export function ConvertibleModule({
  module,
  onUpdate,
  previousModule,
  allModules = [],
  columnOffset = 0,
}: ConvertibleModuleProps) {
  const prevConfig = normalizePrevConfig(previousModule ?? null);
  const cfg = normalizeConvertibleConfig(module);

  // Find connected conversion module and read back calculated results
  const connectedConversion = cfg.connectedConversionId
    ? allModules.find((m) => m.id === cfg.connectedConversionId && m.type === "conversion")
    : null;
  const calcResults = connectedConversion?.config?.conversionResults
    ? (connectedConversion.config.conversionResults as Record<string, ConvertibleCalcResults>)[module.id]
    : undefined;

  // Pass through line items from previous module
  const lastWrittenRef = useRef("");
  useEffect(() => {
    if (!previousModule) return;
    const shareholders: LineItem[] = prevConfig.shareholders.map((item) => ({
      ...item, inputTotal: item.outputTotal, change: 0, outputTotal: item.outputTotal,
    }));
    const esopPrograms: LineItem[] = prevConfig.esopPrograms.map((item) => ({
      ...item, inputTotal: item.outputTotal, change: 0, outputTotal: item.outputTotal,
    }));
    const payload = JSON.stringify({ shareholders, esopPrograms });
    if (payload === lastWrittenRef.current) return;
    lastWrittenRef.current = payload;
    onUpdate(module.id, { ...cfg, shareholders, esopPrograms }, { derived: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previousModule?.config, module.config, module.id, onUpdate]);

  function getInvestment(shareholderId: string): number {
    return cfg.investorConfigs.find((ic) => ic.id === shareholderId)?.investment ?? 0;
  }

  function updateInvestment(shareholderId: string, investment: number) {
    const existing = cfg.investorConfigs.find((ic) => ic.id === shareholderId);
    const updated: ConvertibleInvestorConfig = { id: shareholderId, investment };
    const next = existing
      ? cfg.investorConfigs.map((ic) => (ic.id === shareholderId ? updated : ic))
      : [...cfg.investorConfigs, updated];
    onUpdate(module.id, { ...cfg, investorConfigs: next });
  }

  const showInterest = cfg.hasInterest;

  const { registerPasteHandler, registerClearHandler } = useGridNavigation();
  const pasteHandlerFnRef = useRef<PasteHandler>(() => {});
  pasteHandlerFnRef.current = (col, row, lines) => {
    if (col !== columnOffset) return;
    const shareholderModule = allModules?.find((m) => m.type === "shareholder");
    const baseShareholders = [...((shareholderModule?.config?.shareholders ?? []) as LineItem[])];
    const baseEsops = (shareholderModule?.config?.esopPrograms ?? []) as LineItem[];
    const newInvestorConfigs = [...cfg.investorConfigs];
    let addedToBase = false;
    lines.forEach((line, i) => {
      const rowIdx = row + i;
      const v = Math.max(0, parseNumberInput(line));
      if (rowIdx < prevConfig.shareholders.length) {
        const sh = prevConfig.shareholders[rowIdx];
        const existing = newInvestorConfigs.findIndex((ic) => ic.id === sh.id);
        const updated: ConvertibleInvestorConfig = { id: sh.id, investment: v };
        if (existing >= 0) newInvestorConfigs[existing] = updated;
        else newInvestorConfigs.push(updated);
      } else {
        const used = new Set([...baseShareholders, ...baseEsops].map((li) => li.label));
        let n = 1; while (used.has(`Shareholder ${n}`)) n++;
        const newSh = createLineItem("shares", `Shareholder ${n}`, 0, 0);
        baseShareholders.push(newSh);
        newInvestorConfigs.push({ id: newSh.id, investment: v });
        addedToBase = true;
      }
    });
    if (addedToBase && shareholderModule) {
      onUpdate(SHAREHOLDER_MODULE_ID, { ...shareholderModule.config, shareholders: baseShareholders });
    }
    onUpdate(module.id, { ...cfg, investorConfigs: newInvestorConfigs });
  };
  useEffect(() => {
    return registerPasteHandler((col, row, lines) => pasteHandlerFnRef.current(col, row, lines));
  }, [registerPasteHandler]);

  const clearHandlerFnRef = useRef<ClearHandler>(() => {});
  clearHandlerFnRef.current = (cells) => {
    const clearIds = new Set<string>();
    for (const { col, row } of cells) {
      if (col !== columnOffset) continue;
      const sh = prevConfig.shareholders[row];
      if (sh) clearIds.add(sh.id);
    }
    if (clearIds.size === 0) return;
    const next = cfg.investorConfigs.map((ic) => (clearIds.has(ic.id) ? { ...ic, investment: 0 } : ic));
    onUpdate(module.id, { ...cfg, investorConfigs: next });
  };
  useEffect(() => {
    return registerClearHandler((cells) => clearHandlerFnRef.current(cells));
  }, [registerClearHandler]);

  const inputCellClass =
    "input-cell w-28 h-7 text-sm text-right tabular-nums text-zinc-300 bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-200";

  const totalInvestment = cfg.investorConfigs.reduce((s, ic) => s + ic.investment, 0);
  const totalInterest = calcResults?.investors.reduce((s, r) => s + r.interest, 0) ?? 0;
  const totalConvAmount = calcResults?.investors.reduce((s, r) => s + r.totalConversionAmount, 0) ?? 0;
  const totalNewShares = calcResults?.investors.reduce((s, r) => s + r.newShares, 0) ?? 0;

  const colCount = showInterest ? 4 : 2;
  const minWidth = showInterest ? 420 : 300;

  const overlayError = cfg.connectedConversionId && calcResults?.status === "error"
    ? (calcResults.statusMessage ?? "Conversion error")
    : null;
  const overlayPending = !cfg.connectedConversionId
    ? "Not connected to a Conversion module"
    : (!calcResults || calcResults.status === "pending")
    ? "Conversion pending"
    : null;

  return (
    <div className="relative rounded-xl border-0 bg-transparent p-0" style={{ minWidth }}>
      {overlayError && (
        <div className="absolute bottom-[calc(100%+1rem)] left-0 right-0 z-20 pointer-events-none flex items-center h-10 px-3 rounded-t-xl bg-red-900 border border-red-700 text-red-400 text-xs">
          {overlayError}
        </div>
      )}
      {!overlayError && overlayPending && (
        <div className="absolute bottom-[calc(100%+1rem)] left-0 right-0 z-20 pointer-events-none flex items-center h-10 px-3 rounded-t-xl bg-amber-900 border border-amber-700 text-amber-400 text-xs">
          {overlayPending}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="h-9 border-b border-zinc-600 text-zinc-400 text-right">
              <th className="h-9 py-0 pl-4 pr-4 align-middle font-medium text-sm w-32">Investment</th>
              {showInterest && (
                <>
                  <th className="h-9 py-0 pr-4 align-middle font-medium text-sm w-24">Interest</th>
                  <th className="h-9 py-0 pr-4 align-middle font-medium text-sm w-28">Total</th>
                </>
              )}
              <th className="h-9 py-0 pr-4 align-middle font-medium text-sm w-24">New shares</th>
            </tr>
          </thead>
          <tbody className="text-zinc-400">
            {prevConfig.shareholders.map((sh, i) => {
              const investment = getInvestment(sh.id);
              const invResult = calcResults?.investors.find((r) => r.id === sh.id);
              return (
                <tr key={sh.id} className="h-8 border-b border-zinc-600">
                  <td className="h-8 py-0 pl-4 pr-4 align-middle text-right">
                    <GridCell col={columnOffset + 0} row={i} isEmpty={investment === 0}>
                      <CurrencyInput
                        value={investment}
                        onChange={(v) => updateInvestment(sh.id, v)}
                        className={inputCellClass}
                        ariaLabel={`Investment for ${sh.label}`}
                      />
                    </GridCell>
                  </td>
                  {showInterest && (
                    <>
                      <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-500 text-sm">
                        {invResult ? fmtMoney(invResult.interest, 0) : "—"}
                      </td>
                      <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                        {invResult ? fmtMoney(invResult.totalConversionAmount, 0) : "—"}
                      </td>
                    </>
                  )}
                  <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                    {invResult?.newShares != null && invResult.newShares > 0
                      ? invResult.newShares.toLocaleString("en-US")
                      : "—"}
                  </td>
                </tr>
              );
            })}

            {/* NFD subtotal */}
            <tr className="h-9 border-b border-zinc-600 bg-zinc-700/30 font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {totalInvestment > 0 ? fmtMoney(totalInvestment, 0) : "—"}
              </td>
              {showInterest && (
                <>
                  <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                    {totalInterest > 0 ? fmtMoney(totalInterest, 0) : "—"}
                  </td>
                  <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                    {totalConvAmount > 0 ? fmtMoney(totalConvAmount, 0) : "—"}
                  </td>
                </>
              )}
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {totalNewShares > 0 ? totalNewShares.toLocaleString("en-US") : "—"}
              </td>
            </tr>

            {/* ESOP rows (pass-through — no convertible participation) */}
            {prevConfig.esopPrograms.map((ep) => (
              <tr key={ep.id} className="h-8 border-b border-zinc-600">
                <td className="h-8 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-zinc-600 text-sm">—</td>
                {showInterest && (
                  <>
                    <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-600 text-sm">—</td>
                    <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-600 text-sm">—</td>
                  </>
                )}
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-zinc-600 text-sm">—</td>
              </tr>
            ))}

            {/* FD total */}
            <tr className="h-9 bg-zinc-700/40 font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {totalInvestment > 0 ? fmtMoney(totalInvestment, 0) : "—"}
              </td>
              {showInterest && (
                <>
                  <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                    {totalInterest > 0 ? fmtMoney(totalInterest, 0) : "—"}
                  </td>
                  <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                    {totalConvAmount > 0 ? fmtMoney(totalConvAmount, 0) : "—"}
                  </td>
                </>
              )}
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {totalNewShares > 0 ? totalNewShares.toLocaleString("en-US") : "—"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
