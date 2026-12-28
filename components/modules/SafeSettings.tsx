"use client";

import { Select } from "@/components/Select";
import { normalizeSafeConfig } from "@/lib/safe";
import type { SafeConfig, SafeType } from "@/types/modules";
import {
  ConversionLink,
  ConversionOutput,
  CurrencyInput,
  PercentInput,
  type InstrumentSettingsProps,
} from "./InstrumentSettings";

const inputClass = "input-cell field w-32 text-right";

export function SafeSettings({ module, onUpdate, allModules, onStartConnecting, connectingState }: InstrumentSettingsProps) {
  const cfg = normalizeSafeConfig(module);
  const patch = (p: Partial<SafeConfig>) => onUpdate(module.id, p);

  return (
    <div className="flex flex-col gap-4">
      <span className="sheet-label text-ink-text">YC SAFE settings</span>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col">
          <span className="sheet-label">Inputs</span>

          <div className="sheet-row">
            <span className="sheet-row-label">Type</span>
            <Select<SafeType>
              value={cfg.safeType}
              onChange={(v) => patch({ safeType: v })}
              ariaLabel="SAFE type"
              options={[
                { value: "post-money", label: "Post-money cap" },
                { value: "discount", label: "Discount" },
                { value: "mfn", label: "MFN" },
                { value: "post-money-discount", label: "Post-money cap & discount" },
                { value: "pre-money", label: "Pre-money cap (legacy)" },
              ]}
            />
          </div>

          {(cfg.safeType === "post-money" || cfg.safeType === "post-money-discount") && (
            <div className="sheet-row">
              <span className="sheet-row-label">Cap</span>
              <CurrencyInput
                value={cfg.postMoneyCap}
                onChange={(v) => patch({ postMoneyCap: v })}
                className={inputClass}
                ariaLabel="Post-money cap"
              />
            </div>
          )}
          {cfg.safeType === "pre-money" && (
            <div className="sheet-row">
              <span className="sheet-row-label">Cap</span>
              <CurrencyInput
                value={cfg.preMoneyCap}
                onChange={(v) => patch({ preMoneyCap: v })}
                className={inputClass}
                ariaLabel="Pre-money cap"
              />
            </div>
          )}
          {(cfg.safeType === "discount" || cfg.safeType === "post-money-discount") && (
            <div className="sheet-row">
              <span className="sheet-row-label">Discount</span>
              <PercentInput
                value={cfg.discount}
                onChange={(v) => patch({ discount: v })}
                className={inputClass}
                max={99}
                ariaLabel="Discount"
              />
            </div>
          )}

          {cfg.safeType === "pre-money" && (
            <div className="sheet-row">
              <span className="sheet-row-label">Discount</span>
              <PercentInput
                value={cfg.preMoneyDiscount}
                onChange={(v) => patch({ preMoneyDiscount: v })}
                className={inputClass}
                max={99}
                ariaLabel="Discount"
              />
            </div>
          )}

          <ConversionLink
            module={module}
            sourceType="safe"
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
