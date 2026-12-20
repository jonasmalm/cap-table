"use client";

import { useState } from "react";
import { useEditKeys } from "@/components/useEditKeys";
import type { UpdateModuleOptions,
  CanvasModule,
  ModuleConfig,
  ConversionSource,
} from "@/types/modules";
import { normalizeConversionConfig, getConnectedConvertibles, solveManualSharePrice } from "./ConversionModule";
import { normalizePrevConfig, fmtMoney } from "./PricedRoundModule";

interface ConversionSettingsProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  previousModule?: CanvasModule | null;
  allModules?: CanvasModule[];
  onStartConnecting: (sourceModuleId: string, autoTargetIndex: number, sourceType?: "options-pool" | "convertible" | "conversion") => void;
  connectingState: { sourceModuleId: string; sourceType: string; autoTargetIndex: number } | null;
}

function CurrencyInput({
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

  const formatted =
    value === 0
      ? "$0"
      : value.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });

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
        const parsed = parseFloat(draft.replace(/[^0-9.]/g, "")) || 0;
        onChange(Math.max(0, parsed));
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => e.stopPropagation()}
      className={className}
    />
  );
}

export function ConversionSettings({
  module,
  onUpdate,
  previousModule,
  allModules = [],
  onStartConnecting,
  connectingState,
}: ConversionSettingsProps) {
  const cfg = normalizeConversionConfig(module);
  const prevConfig = normalizePrevConfig(previousModule ?? null);

  const connectedRound = cfg.connectedRoundId
    ? allModules.find((m) => m.id === cfg.connectedRoundId && m.type === "priced-round")
    : null;

  const preConvCap = prevConfig.shareholders.reduce((s, i) => s + i.outputTotal, 0)
    + prevConfig.esopPrograms.reduce((s, i) => s + i.outputTotal, 0);

  let sharePrice = 0;
  if (cfg.conversionSource === "priced-round" && connectedRound) {
    sharePrice = typeof connectedRound.config?.computedSharePrice === "number"
      ? connectedRound.config.computedSharePrice
      : 0;
  } else if (cfg.conversionSource === "manual" && preConvCap > 0) {
    sharePrice = solveManualSharePrice(
      prevConfig.shareholders,
      prevConfig.esopPrograms,
      cfg.manualPreMoney,
      getConnectedConvertibles(module.id, allModules),
    );
  }

  const isThisConnecting =
    connectingState?.sourceModuleId === module.id &&
    connectingState?.sourceType === "conversion";

  function patch(p: Partial<typeof cfg>) {
    onUpdate(module.id, { ...cfg, ...p });
  }

  const inputClass =
    "input-cell field w-36 text-right";
  const selectClass =
    "field";
  const labelClass = "sheet-row-label";
  const rowClass = "sheet-row";

  return (
    <div className="flex flex-col gap-4">
      <span className="sheet-label text-ink-text">Conversion settings</span>

      <div>
        <div className="flex flex-col min-w-[280px]">
          <span className="sheet-label">Inputs</span>

          {/* Source selector */}
          <div className={rowClass}>
            <span className={labelClass}>Share price from</span>
            <select
              value={cfg.conversionSource}
              onChange={(e) => patch({ conversionSource: e.target.value as ConversionSource })}
              onPointerDown={(e) => e.stopPropagation()}
              className={selectClass}
            >
              <option value="manual">Manual valuation</option>
              <option value="priced-round">Priced round</option>
            </select>
          </div>

          {/* Manual pre-money */}
          {cfg.conversionSource === "manual" && (
            <>
              <div className={rowClass}>
                <span className={labelClass}>Pre-money valuation</span>
                <CurrencyInput
                  value={cfg.manualPreMoney}
                  onChange={(v) => patch({ manualPreMoney: v })}
                  className={inputClass}
                />
              </div>
              <div className="flex flex-col gap-1 py-2">
                <input
                  type="range"
                  min={100_000}
                  max={30_000_000}
                  step={100_000}
                  value={cfg.manualPreMoney}
                  onChange={(e) => patch({ manualPreMoney: Number(e.target.value) })}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="w-full h-1 accent-mod-conversion cursor-pointer"
                />
                <div className={rowClass}>
                  <span className={labelClass}>Share price</span>
                  <span className="text-[11px] tabular-nums text-ink-text">
                    {sharePrice > 0 ? `$${sharePrice.toFixed(2)}` : "—"}
                  </span>
                </div>
              </div>
            </>
          )}

          {/* Priced round connection button */}
          {cfg.conversionSource === "priced-round" && (
            <div className={rowClass}>
              <span className={`${labelClass} ${connectedRound || isThisConnecting ? "" : "!text-mod-error-text"}`}>Priced round</span>
              <button
                title={
                  isThisConnecting
                    ? "Click a priced round to connect…"
                    : connectedRound
                    ? `Connected · share price ${sharePrice > 0 ? fmtMoney(sharePrice, 4) : "pending"}`
                    : "Click to connect to a priced round"
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onStartConnecting(module.id, 0, "conversion");
                }}
                className={`chip
                ${isThisConnecting
                  ? "text-mod-conversion-text bg-mod-conversion/20 animate-pulse"
                  : connectedRound
                  ? "text-mod-conversion-text bg-mod-conversion/15 hover:bg-mod-conversion/30"
                  : "chip-missing"
                }`}
                aria-label="Connect to priced round"
              >
                <span aria-hidden className={`chip-dot ${isThisConnecting || connectedRound ? "chip-dot-on" : ""}`} />
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
