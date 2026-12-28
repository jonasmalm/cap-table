"use client";

import { useRef } from "react";
import { Select } from "@/components/Select";
import { useEditKeys } from "@/components/useEditKeys";
import type { CapType } from "@/types/modules";
import { normalizeConvertibleConfig } from "./ConvertibleModule";
import {
  ConversionLink,
  ConversionOutput,
  CurrencyInput,
  PercentInput,
  type InstrumentSettingsProps,
} from "./InstrumentSettings";

// ── Component ─────────────────────────────────────────────────────────────────

export function ConvertibleSettings({
  module,
  onUpdate,
  allModules,
  onStartConnecting,
  connectingState,
}: InstrumentSettingsProps) {
  const cfg = normalizeConvertibleConfig(module);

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
            <Select<CapType>
              value={cfg.capType}
              onChange={(v) => patch({ capType: v })}
              ariaLabel="Cap type"
              options={[
                { value: "post-money", label: "Post-money" },
                { value: "pre-money", label: "Pre-money" },
                { value: "uncapped", label: "Uncapped" },
              ]}
            />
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

          <ConversionLink
            module={module}
            sourceType="convertible"
            allModules={allModules}
            onStartConnecting={onStartConnecting}
            connectingState={connectingState}
          />
        </div>

        <ConversionOutput module={module} allModules={allModules} />
      </div>
    </div>
  );
}
