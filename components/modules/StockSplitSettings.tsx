"use client";

import type { UpdateModuleOptions, CanvasModule, ModuleConfig } from "@/types/modules";
import { NumberStepper } from "@/components/NumberStepper";
import { normalizeStockSplitConfig } from "./StockSplitModule";

interface StockSplitSettingsProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
}

export function StockSplitSettings({ module, onUpdate }: StockSplitSettingsProps) {
  const cfg = normalizeStockSplitConfig(module);

  return (
    <div className="flex flex-col gap-4">
      <span className="sheet-label text-ink-text">Split settings</span>

      <div>
        <div className="sheet-row">
          <span className="sheet-row-label">Split ratio</span>
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-ink-muted tabular-nums">1 :</span>
            <NumberStepper
              value={cfg.ratio}
              onChange={(v) => onUpdate(module.id, { ...cfg, ratio: v })}
              min={1}
              aria-label="Split ratio"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
