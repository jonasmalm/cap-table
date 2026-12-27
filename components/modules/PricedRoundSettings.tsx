"use client";

import { useState, useCallback, useMemo } from "react";
import { Select } from "@/components/Select";
import { useEditKeys } from "@/components/useEditKeys";
import { parseMoney, parsePercent } from "@/lib/parseNumber";
import type { UpdateModuleOptions, CanvasModule, ModuleConfig, PricedRoundConfig, ValuationMode, ProRataBase, ProRataMode } from "@/types/modules";
import { NumberStepper } from "@/components/NumberStepper";
import { normalizePrevConfig, normalizePricedConfig, computePricedRound, fmtMoney, MONEY_DECIMALS } from "./PricedRoundModule";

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
  const { onKeyDown, consumeCancel } = useEditKeys();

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
        if (consumeCancel()) {
          setEditing(false);
          return;
        }
        onChange(parseMoney(draft));
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={onKeyDown}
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
  const { onKeyDown, consumeCancel } = useEditKeys();

  const formatted = (value * 100).toFixed(2) + "%";
  // When editing, show the percentage number (e.g. "20" for 0.20)
  const editValue = String(Math.round(value * 10000) / 100);

  return (
    <input
      type="text"
      value={editing ? draft : formatted}
      onFocus={() => { setDraft(editValue); setEditing(true); }}
      onBlur={() => {
        if (consumeCancel()) {
          setEditing(false);
          return;
        }
        const pct = parsePercent(draft);
        onChange(Math.min(99.9, Math.max(0.1, pct)) / 100);
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={onKeyDown}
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
  const cfg = useMemo(() => normalizePricedConfig(module), [module]);
  const calc = computePricedRound(prevConfig.shareholders, prevConfig.esopPrograms, cfg);

  const updateConfig = useCallback(
    (patch: Partial<PricedRoundConfig>) => {
      onUpdate(module.id, { ...cfg, ...patch });
    },
    [module.id, cfg, onUpdate]
  );

  const inputCellClass =
    "input-cell field w-32 text-right";

  return (
    <div className="flex flex-col gap-4">
      <span className="sheet-label text-ink-text">Round settings</span>

      <div>
        <div className="flex flex-col gap-4">
          {/* Inputs */}
          <div className="flex flex-col">
            <span className="sheet-label">Inputs</span>

            {/* Valuation method */}
            <div className="sheet-row">
              <span className="sheet-row-label">Valuation method</span>
              <div className="flex items-center gap-2">
                <Select<ValuationMode>
                  value={cfg.valuationMode}
                  onChange={(v) => updateConfig({ valuationMode: v })}
                  ariaLabel="Valuation method"
                  options={[
                    { value: "target-pre-money", label: "Pre-money" },
                    { value: "target-dilution", label: "Dilution" },
                  ]}
                />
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
            <div className="sheet-row">
              <span className="sheet-row-label">Share price decimals</span>
              <NumberStepper
                value={cfg.shareDecimals}
                onChange={(v) => updateConfig({ shareDecimals: v })}
                min={0}
                max={10}
                aria-label="Share price decimals"
              />
            </div>

            {/* Pro-rata toggle */}
            <div className="sheet-row">
              <label htmlFor={`${module.id}-pro-rata`} className="sheet-row-label cursor-pointer">
                Pro-rata
              </label>
              <input
                id={`${module.id}-pro-rata`}
                type="checkbox"
                checked={cfg.proRataEnabled}
                onChange={(e) => updateConfig({ proRataEnabled: e.target.checked })}
                onPointerDown={(e) => e.stopPropagation()}
                className="check"
              />
            </div>

            {cfg.proRataEnabled && (
              <>
                {/* Pro-rata mode */}
                <div className="sheet-row">
                  <span className="sheet-row-label">Pro-rata mode</span>
                  <Select<ProRataMode>
                    value={cfg.proRataMode}
                    onChange={(v) => updateConfig({ proRataMode: v })}
                    ariaLabel="Pro-rata mode"
                    options={[
                      { value: "target-size", label: "Target size" },
                      { value: "on-top", label: "On top" },
                    ]}
                  />
                </div>

                {/* Pro-rata base */}
                <div className="sheet-row">
                  <span className="sheet-row-label">Pro-rata based on</span>
                  <Select<ProRataBase>
                    value={cfg.proRataBase}
                    onChange={(v) => updateConfig({ proRataBase: v })}
                    ariaLabel="Pro-rata based on"
                    options={[
                      { value: "non-fully-diluted", label: "Non-fully diluted" },
                      { value: "fully-diluted", label: "Fully diluted" },
                    ]}
                  />
                </div>

                {/* Target round size */}
                {cfg.proRataMode === "target-size" && (
                  <div className="sheet-row">
                    <span className="sheet-row-label">Target round size</span>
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
          <div className="flex flex-col">
            <span className="sheet-label">Outputs</span>
            <div className="sheet-out">
              <span>Share price</span>
              <span>{fmtMoney(calc.sharePrice, cfg.shareDecimals)}</span>
              <span>Pre-money</span>
              <span>{fmtMoney(calc.preMoneyActual, MONEY_DECIMALS)}</span>
              <span>Total invested</span>
              <span>{fmtMoney(calc.totalInvested, MONEY_DECIMALS)}</span>
              <span>Post-money</span>
              <span>{fmtMoney(calc.postMoney, MONEY_DECIMALS)}</span>
              <span>Dilution</span>
              <span>{calc.dilution > 0 ? fmtPct(calc.dilution) : "—"}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
