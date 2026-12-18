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
    <div className="rounded-xl border border-cyan-500/30 bg-zinc-800/80 shadow-lg flex-shrink-0 mb-2 cap-table-interactive">
      <div className="flex items-center border-b border-cyan-500/30 bg-cyan-500/10 px-4 py-2 h-10 min-h-10 box-border">
        <span className="text-cyan-400 text-xs font-medium uppercase tracking-wider">Split settings</span>
      </div>

      <div className="px-4 pt-3 pb-4">
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-zinc-400 whitespace-nowrap">Split ratio</span>
          <div className="flex items-center gap-3">
            <span className="text-xs text-zinc-500 tabular-nums">1 :</span>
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
