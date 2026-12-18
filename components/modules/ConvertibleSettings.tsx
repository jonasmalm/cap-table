"use client";

import { useState } from "react";
import type { UpdateModuleOptions,
  CanvasModule,
  ModuleConfig,
  CapType,
  ConvertibleCalcResults,
} from "@/types/modules";
import { MODULE_LABELS } from "@/types/modules";
import { normalizeConvertibleConfig } from "./ConvertibleModule";
import { fmtMoney } from "./PricedRoundModule";

interface ConvertibleSettingsProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  allModules: CanvasModule[];
  onStartConnecting: (sourceModuleId: string, autoTargetIndex: number, sourceType?: "options-pool" | "convertible") => void;
  connectingState: { sourceModuleId: string; sourceType: string; autoTargetIndex: number } | null;
}

// ── Shared input components ───────────────────────────────────────────────────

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

function PercentInput({
  value,
  onChange,
  className,
  min = 0,
  max = 99.9,
}: {
  value: number;
  onChange: (v: number) => void;
  className?: string;
  min?: number;
  max?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const formatted = (value * 100).toFixed(2) + "%";
  const editValue = String(Math.round(value * 10000) / 100);

  return (
    <input
      type="text"
      value={editing ? draft : formatted}
      onFocus={() => { setDraft(editValue); setEditing(true); }}
      onBlur={() => {
        const pct = parseFloat(draft.replace(/[^0-9.]/g, "")) || 0;
        onChange(Math.min(max, Math.max(min, pct)) / 100);
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      className={className}
    />
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ConvertibleSettings({
  module,
  onUpdate,
  allModules,
  onStartConnecting,
  connectingState,
}: ConvertibleSettingsProps) {
  const cfg = normalizeConvertibleConfig(module);

  const connectedConversion = cfg.connectedConversionId
    ? allModules.find((m) => m.id === cfg.connectedConversionId && m.type === "conversion")
    : null;

  const calcResults: ConvertibleCalcResults | undefined = connectedConversion?.config?.conversionResults
    ? (connectedConversion.config.conversionResults as Record<string, ConvertibleCalcResults>)[module.id]
    : undefined;

  // Resolve share decimals from the priced round connected via the conversion module.
  const conversionConnectedRoundId = connectedConversion
    ? (connectedConversion.config as Record<string, unknown>)?.connectedRoundId as string | null | undefined
    : null;
  const connectedRound = conversionConnectedRoundId
    ? allModules.find((m) => m.id === conversionConnectedRoundId && m.type === "priced-round")
    : null;
  const convPriceDecimals: number =
    typeof (connectedRound?.config as Record<string, unknown> | undefined)?.shareDecimals === "number"
      ? (connectedRound!.config as Record<string, unknown>).shareDecimals as number
      : 2;

  const isThisConnecting =
    connectingState?.sourceModuleId === module.id &&
    connectingState?.sourceType === "convertible";

  function patch(p: Partial<typeof cfg>) {
    onUpdate(module.id, { ...cfg, ...p });
  }

  const inputClass =
    "input-cell w-32 h-7 text-sm text-right tabular-nums text-zinc-300 bg-transparent border border-zinc-600 rounded px-2 py-0 focus:outline-none focus:ring-1 focus:ring-zinc-500 focus:text-zinc-200";
  const selectClass =
    "bg-zinc-900/80 border border-zinc-600 rounded text-zinc-300 text-xs px-2 py-1.5 h-7 focus:outline-none focus:ring-1 focus:ring-zinc-500 cursor-pointer";
  const labelClass = "text-xs text-zinc-400 whitespace-nowrap";
  const rowClass = "flex items-center justify-between gap-4";

  return (
    <div className="rounded-xl border border-orange-500/30 bg-zinc-800/80 shadow-lg flex-shrink-0 mb-2 cap-table-interactive">
      <div className="flex items-center border-b border-orange-500/30 bg-orange-500/10 px-4 py-2 h-10 min-h-10 box-border">
        <span className="text-orange-400 text-xs font-medium uppercase tracking-wider">Convertible settings</span>
      </div>

      <div className="px-4 pt-3 pb-4 flex gap-8 items-start">
        {/* ── Inputs ── */}
        <div className="flex flex-col gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Inputs</span>

          {/* Cap type */}
          <div className={rowClass}>
            <span className={labelClass}>Cap type</span>
            <select
              value={cfg.capType}
              onChange={(e) => patch({ capType: e.target.value as CapType })}
              onPointerDown={(e) => e.stopPropagation()}
              className={selectClass}
            >
              <option value="post-money">Post-money</option>
              <option value="pre-money">Pre-money</option>
              <option value="uncapped">Uncapped</option>
            </select>
          </div>

          {/* Cap value — only when not uncapped */}
          {cfg.capType !== "uncapped" && (
            <div className={rowClass}>
              <span className={labelClass}>Cap value</span>
              <CurrencyInput
                value={cfg.capValue}
                onChange={(v) => patch({ capValue: v })}
                className={inputClass}
              />
            </div>
          )}

          {/* Discount */}
          <div className={rowClass}>
            <span className={labelClass}>Discount</span>
            <PercentInput
              value={cfg.discount}
              onChange={(v) => patch({ discount: v })}
              className={inputClass}
              min={0}
              max={99}
            />
          </div>

          {/* Interest */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id={`interest-${module.id}`}
                checked={cfg.hasInterest}
                onChange={(e) => patch({ hasInterest: e.target.checked })}
                onPointerDown={(e) => e.stopPropagation()}
                className="w-3.5 h-3.5 rounded border-zinc-500 bg-zinc-800 accent-zinc-400 cursor-pointer"
              />
              <label htmlFor={`interest-${module.id}`} className={labelClass + " cursor-pointer"}>
                Interest
              </label>
            </div>
            {cfg.hasInterest && <div className="flex flex-col gap-1.5 pl-5">
              <div className={rowClass}>
                <span className={labelClass}>Interest rate</span>
                <PercentInput
                  value={cfg.interestRate}
                  onChange={(v) => patch({ interestRate: v })}
                  className={inputClass}
                  min={0}
                  max={100}
                />
              </div>
              <div className={rowClass}>
                <span className={labelClass}>Days to conversion</span>
                <input
                  type="number"
                  min={1}
                  step={1}
                  value={cfg.daysToConversion}
                  onChange={(e) => patch({ daysToConversion: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="input-cell w-20 h-7 text-sm text-right tabular-nums text-zinc-300 bg-transparent border border-zinc-600 rounded px-2 py-0 focus:outline-none focus:ring-1 focus:ring-zinc-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  aria-label="Days to conversion"
                />
              </div>
            </div>}
          </div>

          {/* Floor */}
          <div className={rowClass}>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id={`floor-${module.id}`}
                checked={cfg.hasFloor}
                onChange={(e) => patch({ hasFloor: e.target.checked })}
                onPointerDown={(e) => e.stopPropagation()}
                className="w-3.5 h-3.5 rounded border-zinc-500 bg-zinc-800 accent-zinc-400 cursor-pointer"
              />
              <label htmlFor={`floor-${module.id}`} className={labelClass + " cursor-pointer"}>
                Floor
              </label>
            </div>
            <div className={cfg.hasFloor ? "" : "invisible"}>
              <CurrencyInput
                value={cfg.floorValue}
                onChange={(v) => patch({ floorValue: v })}
                className={inputClass}
              />
            </div>
          </div>

          {/* Convert in (connection) */}
          <div className={rowClass}>
            <span className={labelClass}>Converted in</span>
            <button
              title={
                isThisConnecting
                  ? "Click a Conversion module to connect…"
                  : connectedConversion
                  ? `Connected to: ${MODULE_LABELS[connectedConversion.type] ?? connectedConversion.id}`
                  : "Click to connect to a Conversion module"
              }
              onClick={(e) => {
                e.stopPropagation();
                onStartConnecting(module.id, 0, "convertible");
              }}
              className={`w-6 h-6 flex items-center justify-center rounded-full border transition-colors flex-shrink-0
                ${isThisConnecting
                  ? "border-amber-400 bg-amber-400/20 animate-pulse text-amber-300"
                  : connectedConversion
                  ? "border-amber-500 bg-amber-500/20 text-amber-400 hover:bg-amber-500/30"
                  : "border-zinc-600 bg-transparent text-zinc-500 hover:border-zinc-400 hover:text-zinc-300"
                }`}
              aria-label="Connect to Conversion module"
            >
              <span className="text-[10px] leading-none">
                {isThisConnecting ? "…" : connectedConversion ? "●" : "○"}
              </span>
            </button>
          </div>
        </div>

        {/* ── Outputs ── */}
        <div className="flex flex-col gap-2 pl-8">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Output</span>

          {(["Conversion type", "Conv. price", "Pre-money", "Total converted", "Dilution"] as const).map((label, i) => {
            let value = "—";
            if (calcResults && calcResults.status === "ok") {
              if (i === 0) {
                const t = calcResults.conversionType;
                value = t.charAt(0).toUpperCase() + t.slice(1);
              } else if (i === 1) {
                value = calcResults.conversionPrice > 0 ? fmtMoney(calcResults.conversionPrice, convPriceDecimals) : "—";
              } else if (i === 2) {
                // conversionPrice × preConvCap — the implied pre-money for this convertible's price
                const impliedPreMoney = calcResults.roundSharePrice > 0
                  ? calcResults.conversionPrice * (calcResults.preMoneyActual / calcResults.roundSharePrice)
                  : 0;
                value = impliedPreMoney > 0 ? fmtMoney(impliedPreMoney, 0) : "—";
              } else if (i === 3) {
                value = calcResults.totalConverted > 0 ? fmtMoney(calcResults.totalConverted, 0) : "—";
              } else {
                // shares issued by this convertible / post-money cap (after all conversions)
                value = calcResults.dilution > 0 ? (calcResults.dilution * 100).toFixed(2) + "%" : "—";
              }
            }
            return (
              <div key={label} className="flex items-center justify-between gap-6">
                <span className="text-xs text-zinc-400 whitespace-nowrap">{label}</span>
                <span className="text-xs text-zinc-300 tabular-nums">{value}</span>
              </div>
            );
          })}
        </div>

      </div>
    </div>
  );
}
