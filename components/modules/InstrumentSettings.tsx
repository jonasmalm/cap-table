"use client";

/** What the settings of Convertible and YC SAFE have in common. */
import { useState } from "react";
import { useEditKeys } from "@/components/useEditKeys";
import { parseMoney, parsePercent } from "@/lib/parseNumber";
import type { CanvasModule, ConnectionSourceType, ConvertibleCalcResults, ModuleConfig } from "@/types/modules";
import { MODULE_LABELS } from "@/types/modules";
import { getPriceDecimals, normalizeConversionConfig } from "./ConversionModule";
import { fmtMoney } from "./PricedRoundModule";

interface ConnectionProps {
  onStartConnecting: (sourceModuleId: string, autoTargetIndex: number, sourceType?: ConnectionSourceType) => void;
  connectingState: { sourceModuleId: string; sourceType: string; autoTargetIndex: number } | null;
}

export interface InstrumentSettingsProps extends ConnectionProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig) => void;
  allModules: CanvasModule[];
}

function findConversion(module: CanvasModule, allModules: CanvasModule[]): CanvasModule | undefined {
  return allModules.find((m) => m.id === module.config?.connectedConversionId && m.type === "conversion");
}

// ── Inputs ────────────────────────────────────────────────────────────────────

export function CurrencyInput({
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

export function PercentInput({
  value,
  onChange,
  className,
  min = 0,
  max = 99.9,
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  className?: string;
  min?: number;
  max?: number;
  ariaLabel?: string;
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
        const pct = parsePercent(draft);
        onChange(Math.min(max, Math.max(min, pct)) / 100);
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

// ── Link to the Conversion ────────────────────────────────────────────────────

const LINK_COLORS = {
  convertible: {
    connecting: "text-mod-convertible-text bg-mod-convertible/20",
    connected: "text-mod-convertible-text bg-mod-convertible/15 hover:bg-mod-convertible/30",
  },
  safe: {
    connecting: "text-mod-safe-text bg-mod-safe/20",
    connected: "text-mod-safe-text bg-mod-safe/15 hover:bg-mod-safe/30",
  },
};

export function ConversionLink({
  module,
  sourceType,
  allModules,
  onStartConnecting,
  connectingState,
}: ConnectionProps & { module: CanvasModule; sourceType: keyof typeof LINK_COLORS; allModules: CanvasModule[] }) {
  const conversion = findConversion(module, allModules);
  const isConnecting = connectingState?.sourceModuleId === module.id && connectingState.sourceType === sourceType;
  const colors = LINK_COLORS[sourceType];

  return (
    <div className="sheet-row">
      <span className={`sheet-row-label ${conversion || isConnecting ? "" : "!text-mod-error-text"}`}>Converted in</span>
      <button
        title={
          isConnecting
            ? "Click a Conversion module to connect…"
            : conversion
            ? `Connected to: ${MODULE_LABELS[conversion.type]}`
            : "Click to connect to a Conversion module"
        }
        onClick={(e) => {
          e.stopPropagation();
          onStartConnecting(module.id, 0, sourceType);
        }}
        className={`chip ${
          isConnecting ? `${colors.connecting} animate-pulse` : conversion ? colors.connected : "chip-missing"
        }`}
        aria-label="Connect to Conversion module"
        data-guide={`${sourceType}-link`}
      >
        <span aria-hidden className={`chip-dot ${isConnecting || conversion ? "chip-dot-on" : ""}`} />
      </button>
    </div>
  );
}

// ── Output ────────────────────────────────────────────────────────────────────

export function ConversionOutput({ module, allModules }: { module: CanvasModule; allModules: CanvasModule[] }) {
  const conversion = findConversion(module, allModules);
  const results = conversion?.config?.conversionResults as Record<string, ConvertibleCalcResults> | undefined;
  const calculated = results?.[module.id];
  const result = calculated?.status === "ok" ? calculated : undefined;

  // Show the price with the decimals it is rounded to, else with those of the round it converts in.
  const conversionConfig = conversion ? normalizeConversionConfig(conversion) : null;
  const round = conversionConfig?.conversionSource === "priced-round"
    ? allModules.find((m) => m.id === conversionConfig.connectedRoundId && m.type === "priced-round")
    : undefined;
  const roundDecimals = round?.config?.shareDecimals;
  const priceDecimals = (conversionConfig && getPriceDecimals(conversionConfig))
    ?? Math.max(4, typeof roundDecimals === "number" ? roundDecimals : 0);

  const type = result?.conversionType;
  const rows: [string, string][] = [
    ["Conversion type", type ? type.charAt(0).toUpperCase() + type.slice(1) : "—"],
    ["Conv. price", fmtMoney(result?.conversionPrice ?? 0, priceDecimals)],
    ["Pre-money", fmtMoney(result?.impliedPreMoney ?? 0, 0)],
    ["Total converted", fmtMoney(result?.totalConverted ?? 0, 0)],
    // New shares as a part of all shares after all conversions
    ["Dilution", result && result.dilution > 0 ? (result.dilution * 100).toFixed(2) + "%" : "—"],
  ];

  return (
    <div className="flex flex-col">
      <span className="sheet-label">Output</span>
      {rows.map(([label, value]) => (
        <div key={label} className="sheet-row">
          <span className="sheet-row-label">{label}</span>
          <span className="text-ink-text tabular-nums">{value}</span>
        </div>
      ))}
    </div>
  );
}
