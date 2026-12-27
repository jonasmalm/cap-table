"use client";

import { useRef, useState } from "react";
import { useEditKeys } from "@/components/useEditKeys";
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
  const { onKeyDown, consumeCancel } = useEditKeys();

  const formatted = (value * 100).toFixed(2) + "%";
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
        const pct = parseFloat(draft.replace(/[^0-9.]/g, "")) || 0;
        onChange(Math.min(max, Math.max(min, pct)) / 100);
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={onKeyDown}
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

  // Days to conversion writes on every keystroke, so Esc restores the value it had on focus.
  const daysOnFocusRef = useRef(cfg.daysToConversion);
  const daysKeys = useEditKeys(() => {
    if (cfg.daysToConversion !== daysOnFocusRef.current) patch({ daysToConversion: daysOnFocusRef.current });
  });

  const inputClass =
    "input-cell field w-32 text-right";
  const selectClass =
    "field";
  const labelClass = "sheet-row-label";
  const rowClass = "sheet-row";

  return (
    <div className="flex flex-col gap-4">
      <span className="sheet-label text-ink-text">Convertible settings</span>

      <div className="flex flex-col gap-4">
        {/* ── Inputs ── */}
        <div className="flex flex-col">
          <span className="sheet-label">Inputs</span>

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
          <div className="flex flex-col">
            <div className="sheet-row justify-start gap-2">
              <input
                type="checkbox"
                id={`interest-${module.id}`}
                checked={cfg.hasInterest}
                onChange={(e) => patch({ hasInterest: e.target.checked })}
                onPointerDown={(e) => e.stopPropagation()}
                className="check"
              />
              <label htmlFor={`interest-${module.id}`} className={labelClass + " cursor-pointer"}>
                Interest
              </label>
            </div>
            {cfg.hasInterest && <div className="flex flex-col pl-5">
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
                  onFocus={() => { daysOnFocusRef.current = cfg.daysToConversion; }}
                  onKeyDown={daysKeys.onKeyDown}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="input-cell field w-20 text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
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
                className="check"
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
            <span className={`${labelClass} ${connectedConversion || isThisConnecting ? "" : "!text-mod-error-text"}`}>Converted in</span>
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
              className={`chip
                ${isThisConnecting
                  ? "text-mod-convertible-text bg-mod-convertible/20 animate-pulse"
                  : connectedConversion
                  ? "text-mod-convertible-text bg-mod-convertible/15 hover:bg-mod-convertible/30"
                  : "chip-missing"
                }`}
              aria-label="Connect to Conversion module"
              data-guide="convertible-link"
            >
              <span aria-hidden className={`chip-dot ${isThisConnecting || connectedConversion ? "chip-dot-on" : ""}`} />
            </button>
          </div>
        </div>

        {/* ── Outputs ── */}
        <div className="flex flex-col">
          <span className="sheet-label">Output</span>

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
              <div key={label} className="sheet-row">
                <span className="sheet-row-label">{label}</span>
                <span className="text-ink-text tabular-nums">{value}</span>
              </div>
            );
          })}
        </div>

      </div>
    </div>
  );
}
