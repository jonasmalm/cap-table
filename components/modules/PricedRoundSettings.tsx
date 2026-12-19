"use client";

import { useState, useCallback } from "react";
import type { UpdateModuleOptions, CanvasModule, ModuleConfig, PricedRoundConfig, ValuationMode, ProRataBase, ProRataMode } from "@/types/modules";
import { NumberStepper } from "@/components/NumberStepper";
import { normalizePrevConfig, normalizePricedConfig, computePricedRound, fmtMoney } from "./PricedRoundModule";

interface PricedRoundSettingsProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  previousModule?: CanvasModule | null;
}

// ── Formatted inputs ──────────────────────────────────────────────────────────

function CurrencyInput({
  value,
  onChange,
  className,
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  className?: string;
  ariaLabel: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const formatted =
    value === 0
      ? "$0"
      : value.toLocaleString("en-US", {
          style: "currency",
          currency: "USD",
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        });

  return (
    <input
      type="text"
      value={editing ? draft : formatted}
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

function PercentInput({
  value,
  onChange,
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const formatted = (value * 100).toFixed(2) + "%";
  // When editing, show the percentage number (e.g. "20" for 0.20)
  const editValue = String(Math.round(value * 10000) / 100);

  return (
    <input
      type="text"
      value={editing ? draft : formatted}
      onFocus={() => { setDraft(editValue); setEditing(true); }}
      onBlur={() => {
        const pct = parseFloat(draft.replace(/[^0-9.]/g, "")) || 0;
        onChange(Math.min(99.9, Math.max(0.1, pct)) / 100);
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      className={className}
      aria-label="Target dilution"
    />
  );
}

// ── Output formatting ─────────────────────────────────────────────────────────

function fmtPct(value: number): string {
  return (value * 100).toFixed(2) + "%";
}

// ── Component ─────────────────────────────────────────────────────────────────

export function PricedRoundSettings({ module, onUpdate, previousModule }: PricedRoundSettingsProps) {
  const prevConfig = normalizePrevConfig(previousModule ?? null);
  const cfg = normalizePricedConfig(module);
  const calc = computePricedRound(prevConfig.shareholders, prevConfig.esopPrograms, cfg);

  const updateConfig = useCallback(
    (patch: Partial<PricedRoundConfig>) => {
      onUpdate(module.id, { ...cfg, ...patch });
    },
    [module.id, cfg, onUpdate]
  );

  const inputCellClass =
    "input-cell w-32 h-7 text-sm text-right tabular-nums text-zinc-300 bg-transparent border border-zinc-600 rounded px-2 py-0 focus:outline-none focus:ring-1 focus:ring-zinc-500 focus:text-zinc-200";

  const selectClass =
    "bg-zinc-900/80 border border-zinc-600 rounded text-zinc-300 text-xs px-2 py-1.5 h-7 focus:outline-none focus:ring-1 focus:ring-zinc-500 cursor-pointer";

  return (
    <div className="rounded-xl border border-indigo-500/30 bg-zinc-800/80 shadow-lg flex-shrink-0 mb-2 cap-table-interactive">
      {/* Header bar matching module card style */}
      <div className="flex items-center border-b border-indigo-500/30 bg-indigo-500/10 px-4 py-2 h-10 min-h-10 box-border">
        <span className="text-indigo-400 text-xs font-medium uppercase tracking-wider">Round settings</span>
      </div>

      <div className="px-4 pt-3 pb-4">
        <div className="flex gap-8">
          {/* Inputs */}
          <div className="flex flex-col gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Inputs</span>

            {/* Valuation method */}
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs text-zinc-400 whitespace-nowrap">Valuation method</span>
              <div className="flex items-center gap-2">
                <select
                  value={cfg.valuationMode}
                  onChange={(e) => updateConfig({ valuationMode: e.target.value as ValuationMode })}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={selectClass}
                >
                  <option value="target-pre-money">Pre-money</option>
                  <option value="target-dilution">Dilution</option>
                </select>
                {cfg.valuationMode === "target-pre-money" ? (
                  <CurrencyInput
                    value={cfg.targetPreMoney}
                    onChange={(v) => updateConfig({ targetPreMoney: v })}
                    className={inputCellClass}
                    ariaLabel="Target pre-money valuation"
                  />
                ) : (
                  <PercentInput
                    value={cfg.targetDilution}
                    onChange={(v) => updateConfig({ targetDilution: v })}
                    className={inputCellClass}
                  />
                )}
              </div>
            </div>

            {/* Share price decimals */}
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs text-zinc-400 whitespace-nowrap">Share price decimals</span>
              <NumberStepper
                value={cfg.shareDecimals}
                onChange={(v) => updateConfig({ shareDecimals: v })}
                min={0}
                max={4}
                aria-label="Share price decimals"
              />
            </div>

            {/* Pro-rata toggle */}
            <div className="flex items-center justify-between gap-4">
              <label htmlFor={`${module.id}-pro-rata`} className="text-xs text-zinc-400 whitespace-nowrap cursor-pointer">
                Pro-rata
              </label>
              <input
                id={`${module.id}-pro-rata`}
                type="checkbox"
                checked={cfg.proRataEnabled}
                onChange={(e) => updateConfig({ proRataEnabled: e.target.checked })}
                onPointerDown={(e) => e.stopPropagation()}
                className="w-3.5 h-3.5 rounded border-zinc-500 bg-zinc-800 accent-zinc-400 cursor-pointer"
              />
            </div>

            {cfg.proRataEnabled && (
              <>
                {/* Pro-rata mode */}
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs text-zinc-400 whitespace-nowrap">Pro-rata mode</span>
                  <select
                    value={cfg.proRataMode}
                    onChange={(e) => updateConfig({ proRataMode: e.target.value as ProRataMode })}
                    onPointerDown={(e) => e.stopPropagation()}
                    className={selectClass}
                    aria-label="Pro-rata mode"
                  >
                    <option value="target-size">Target size</option>
                    <option value="on-top">On top</option>
                  </select>
                </div>

                {/* Pro-rata base */}
                <div className="flex items-center justify-between gap-4">
                  <span className="text-xs text-zinc-400 whitespace-nowrap">Pro-rata based on</span>
                  <select
                    value={cfg.proRataBase}
                    onChange={(e) => updateConfig({ proRataBase: e.target.value as ProRataBase })}
                    onPointerDown={(e) => e.stopPropagation()}
                    className={selectClass}
                    aria-label="Pro-rata based on"
                  >
                    <option value="non-fully-diluted">Non-fully diluted</option>
                    <option value="fully-diluted">Fully diluted</option>
                  </select>
                </div>

                {/* Target round size */}
                {cfg.proRataMode === "target-size" && (
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-zinc-400 whitespace-nowrap">Target round size</span>
                    <CurrencyInput
                      value={cfg.targetRoundSize}
                      onChange={(v) => updateConfig({ targetRoundSize: v })}
                      className={inputCellClass}
                      ariaLabel="Target round size"
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* Outputs */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Outputs</span>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs tabular-nums">
              <span className="text-zinc-500">Share price</span>
              <span className="text-right text-zinc-200">{fmtMoney(calc.sharePrice, cfg.shareDecimals)}</span>
              <span className="text-zinc-500">Pre-money</span>
              <span className="text-right text-zinc-200">{fmtMoney(calc.preMoneyActual, cfg.shareDecimals)}</span>
              <span className="text-zinc-500">Total invested</span>
              <span className="text-right text-zinc-200">{fmtMoney(calc.totalInvested, cfg.shareDecimals)}</span>
              <span className="text-zinc-500">Post-money</span>
              <span className="text-right text-zinc-200">{fmtMoney(calc.postMoney, cfg.shareDecimals)}</span>
              <span className="text-zinc-500">Dilution</span>
              <span className="text-right text-zinc-200">{calc.dilution > 0 ? fmtPct(calc.dilution) : "—"}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
