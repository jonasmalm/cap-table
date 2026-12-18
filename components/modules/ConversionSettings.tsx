"use client";

import { useState } from "react";
import type { UpdateModuleOptions,
  CanvasModule,
  ModuleConfig,
  ConversionSource,
} from "@/types/modules";
import { normalizeConversionConfig } from "./ConversionModule";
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
        const parsed = parseFloat(draft.replace(/[^0-9.]/g, "")) || 0;
        onChange(Math.max(0, parsed));
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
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
    sharePrice = cfg.manualPreMoney / preConvCap;
  }

  const isThisConnecting =
    connectingState?.sourceModuleId === module.id &&
    connectingState?.sourceType === "conversion";

  function patch(p: Partial<typeof cfg>) {
    onUpdate(module.id, { ...cfg, ...p });
  }

  const inputClass =
    "input-cell w-36 h-7 text-sm text-right tabular-nums text-zinc-300 bg-transparent border border-zinc-600 rounded px-2 py-0 focus:outline-none focus:ring-1 focus:ring-zinc-500 focus:text-zinc-200";
  const selectClass =
    "bg-zinc-900/80 border border-zinc-600 rounded text-zinc-300 text-xs px-2 py-1.5 h-7 focus:outline-none focus:ring-1 focus:ring-zinc-500 cursor-pointer";
  const labelClass = "text-xs text-zinc-400 whitespace-nowrap";
  const rowClass = "flex items-center justify-between gap-4";

  return (
    <div className="rounded-xl border border-amber-500/30 bg-zinc-800/80 shadow-lg flex-shrink-0 mb-2 cap-table-interactive">
      <div className="flex items-center border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 h-10 min-h-10 box-border">
        <span className="text-amber-400 text-xs font-medium uppercase tracking-wider">Conversion settings</span>
      </div>

      <div className="px-4 pt-3 pb-4">
        <div className="flex flex-col gap-2 min-w-[280px]">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Inputs</span>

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
                  className="w-full h-1 accent-zinc-400 cursor-pointer"
                />
                <div className={rowClass}>
                  <span className={labelClass}>Share price</span>
                  <span className="text-xs tabular-nums text-zinc-300">
                    {preConvCap > 0
                      ? `$${(cfg.manualPreMoney / preConvCap).toFixed(2)}`
                      : "—"}
                  </span>
                </div>
              </div>
            </>
          )}

          {/* Priced round connection button */}
          {cfg.conversionSource === "priced-round" && (
            <div className={rowClass}>
              <span className={labelClass}>Priced round</span>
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
                className={`w-6 h-6 flex items-center justify-center rounded-full border transition-colors flex-shrink-0
                  ${isThisConnecting
                    ? "border-amber-400 bg-amber-400/20 animate-pulse text-amber-300"
                    : connectedRound
                    ? "border-amber-500 bg-amber-500/20 text-amber-400 hover:bg-amber-500/30"
                    : "border-zinc-600 bg-transparent text-zinc-500 hover:border-zinc-400 hover:text-zinc-300"
                  }`}
                aria-label="Connect to priced round"
              >
                <span className="text-[10px] leading-none">
                  {isThisConnecting ? "…" : connectedRound ? "●" : "○"}
                </span>
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
