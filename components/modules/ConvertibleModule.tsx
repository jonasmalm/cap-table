"use client";

import { useState, useEffect, useEffectEvent } from "react";
import type {
  CanvasModule,
  LineItem,
  ModuleLineItemsConfig,
  ModuleConfig,
  ConvertibleConfig,
  ConvertibleInvestorConfig,
  ConvertibleCalcResults,
} from "@/types/modules";
import { defaultShareholderConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { fmtMoney } from "./PricedRoundModule";
import { GridCell } from "@/components/GridCell";
import { useGridNavigation, type ClearHandler, type PasteHandler } from "@/contexts/GridNavigationContext";
import { findOrAddBaseRow, pasteTargets } from "@/lib/gridPaste";
import { NOT_CONNECTED_MESSAGE } from "@/lib/messages";
import { normalizeSafeConfig } from "@/lib/safe";
import { parseMoney } from "@/lib/parseNumber";

interface ConvertibleModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig) => void;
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

// ── Component ──────────────────────────────────────────────────────────────────

/** The table of a Convertible or a YC SAFE. */
export function ConvertibleModule({
  module,
  onUpdate,
  previousModule,
  allModules = [],
  columnOffset = 0,
}: ConvertibleModuleProps) {
  const prevConfig = normalizePrevConfig(previousModule ?? null);
  // A SAFE has the same table. Only the investments are written back, so its config stays its own.
  const { investorConfigs, connectedConversionId, hasInterest: showInterest } = module.type === "safe"
    ? { ...normalizeSafeConfig(module), hasInterest: false }
    : normalizeConvertibleConfig(module);

  // Find connected conversion module and read back calculated results
  const connectedConversion = connectedConversionId
    ? allModules.find((m) => m.id === connectedConversionId && m.type === "conversion")
    : null;
  const calcResults = connectedConversion?.config?.conversionResults
    ? (connectedConversion.config.conversionResults as Record<string, ConvertibleCalcResults>)[module.id]
    : undefined;

  function getInvestment(shareholderId: string): number {
    return investorConfigs.find((ic) => ic.id === shareholderId)?.investment ?? 0;
  }

  function updateInvestment(shareholderId: string, investment: number) {
    const existing = investorConfigs.find((ic) => ic.id === shareholderId);
    const updated: ConvertibleInvestorConfig = { id: shareholderId, investment };
    const next = existing
      ? investorConfigs.map((ic) => (ic.id === shareholderId ? updated : ic))
      : [...investorConfigs, updated];
    onUpdate(module.id, { investorConfigs: next });
  }

  const { registerPasteHandler, registerClearHandler } = useGridNavigation();
  const onPaste = useEffectEvent<PasteHandler>((paste) => {
    const pastedCol = columnOffset - paste.col;
    const targets = pasteTargets(paste, prevConfig.shareholders.length).filter(
      (t) => t.kind === "shares" && t.line[pastedCol] !== undefined
    );
    if (targets.length === 0) return;
    const shareholderModule = allModules?.find((m) => m.type === "shareholder");
    const baseShareholders = [...((shareholderModule?.config?.shareholders ?? []) as LineItem[])];
    const baseEsops = (shareholderModule?.config?.esopPrograms ?? []) as LineItem[];
    const baseCount = baseShareholders.length;
    const newInvestorConfigs = [...investorConfigs];
    for (const target of targets) {
      const v = parseMoney(target.line[pastedCol]);
      const sh = prevConfig.shareholders[target.index] ?? findOrAddBaseRow(baseShareholders, baseEsops, target);
      if (!sh) continue;
      const updated: ConvertibleInvestorConfig = { id: sh.id, investment: v };
      const existing = newInvestorConfigs.findIndex((ic) => ic.id === sh.id);
      if (existing >= 0) newInvestorConfigs[existing] = updated;
      else newInvestorConfigs.push(updated);
    }
    if (shareholderModule && baseShareholders.length > baseCount) {
      onUpdate(SHAREHOLDER_MODULE_ID, { ...shareholderModule.config, shareholders: baseShareholders });
    }
    // Only the edited field: adding base rows above has just recalculated the rest
    onUpdate(module.id, { investorConfigs: newInvestorConfigs });
  });
  useEffect(() => {
    return registerPasteHandler((paste) => onPaste(paste));
  }, [registerPasteHandler]);

  const onClear = useEffectEvent<ClearHandler>((cells) => {
    const clearIds = new Set<string>();
    for (const { col, row } of cells) {
      if (col !== columnOffset) continue;
      const sh = prevConfig.shareholders[row];
      if (sh) clearIds.add(sh.id);
    }
    if (clearIds.size === 0) return;
    const next = investorConfigs.map((ic) => (clearIds.has(ic.id) ? { ...ic, investment: 0 } : ic));
    onUpdate(module.id, { investorConfigs: next });
  });
  useEffect(() => {
    return registerClearHandler((cells) => onClear(cells));
  }, [registerClearHandler]);

  const inputCellClass =
    "input-cell w-28 h-7 text-sm text-right tabular-nums text-ink-text cell-input px-0 py-0";

  // By row, so deleted shareholders (whose entries are kept for undo) don't count
  const totalInvestment = prevConfig.shareholders.reduce((s, sh) => s + getInvestment(sh.id), 0);
  const totalInterest = calcResults?.investors.reduce((s, r) => s + r.interest, 0) ?? 0;
  const totalConvAmount = calcResults?.investors.reduce((s, r) => s + r.totalConversionAmount, 0) ?? 0;
  const totalNewShares = calcResults?.investors.reduce((s, r) => s + r.newShares, 0) ?? 0;

  const minWidth = showInterest ? 420 : 300;

  const overlayError = connectedConversionId && calcResults?.status === "error"
    ? (calcResults.statusMessage ?? "Conversion error")
    : null;
  const overlayPending = !connectedConversionId
    ? NOT_CONNECTED_MESSAGE
    : (!calcResults || calcResults.status === "pending")
    ? "Conversion pending"
    : null;

  return (
    <div className="border-0 bg-transparent p-0" style={{ minWidth }}>
      {overlayError && (
        <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none flex items-end h-[78px] px-3 pb-2.5 bg-mod-error text-mod-error-on text-[11px] font-bold leading-snug">
          {overlayError}
        </div>
      )}
      {!overlayError && overlayPending && (
        <div className="absolute top-0 left-0 right-0 z-20 pointer-events-none flex items-end h-[78px] px-3 pb-2.5 bg-mod-error text-mod-error-on text-[11px] font-bold leading-snug">
          {overlayPending}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="sheet-table w-full text-sm border-collapse">
          <thead>
            <tr className="t-head h-9 border-b border-ink-hair text-ink-soft text-right">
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
          <tbody className="text-ink-soft">
            {prevConfig.shareholders.map((sh, i) => {
              const investment = getInvestment(sh.id);
              const invResult = calcResults?.investors.find((r) => r.id === sh.id);
              return (
                <tr key={sh.id} className="h-8 border-b border-ink-hair">
                  <td className="h-8 py-0 pl-4 pr-4 align-middle text-right">
                    <GridCell col={columnOffset + 0} row={i} copyValue={String(investment)} isEmpty={investment === 0}>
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
                      <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-muted text-sm">
                        {invResult ? fmtMoney(invResult.interest, 0) : "—"}
                      </td>
                      <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                        {invResult ? fmtMoney(invResult.totalConversionAmount, 0) : "—"}
                      </td>
                    </>
                  )}
                  <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                    {invResult?.newShares != null && invResult.newShares > 0
                      ? invResult.newShares.toLocaleString("en-US")
                      : "—"}
                  </td>
                </tr>
              );
            })}

            {/* NFD subtotal */}
            <tr className="h-9 border-b border-ink-hair t-sub font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {totalInvestment > 0 ? fmtMoney(totalInvestment, 0) : "—"}
              </td>
              {showInterest && (
                <>
                  <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                    {totalInterest > 0 ? fmtMoney(totalInterest, 0) : "—"}
                  </td>
                  <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                    {totalConvAmount > 0 ? fmtMoney(totalConvAmount, 0) : "—"}
                  </td>
                </>
              )}
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {totalNewShares > 0 ? totalNewShares.toLocaleString("en-US") : "—"}
              </td>
            </tr>

            {/* ESOP rows (pass-through — no convertible participation) */}
            {prevConfig.esopPrograms.map((ep) => (
              <tr key={ep.id} className="h-8 border-b border-ink-hair">
                <td className="h-8 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-ink-dim text-sm">—</td>
                {showInterest && (
                  <>
                    <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-dim text-sm">—</td>
                    <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-dim text-sm">—</td>
                  </>
                )}
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-ink-dim text-sm">—</td>
              </tr>
            ))}

            {/* FD total */}
            <tr className="h-9 t-total font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {totalInvestment > 0 ? fmtMoney(totalInvestment, 0) : "—"}
              </td>
              {showInterest && (
                <>
                  <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                    {totalInterest > 0 ? fmtMoney(totalInterest, 0) : "—"}
                  </td>
                  <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                    {totalConvAmount > 0 ? fmtMoney(totalConvAmount, 0) : "—"}
                  </td>
                </>
              )}
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {totalNewShares > 0 ? totalNewShares.toLocaleString("en-US") : "—"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
