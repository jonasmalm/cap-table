"use client";

import { useEffect, useRef } from "react";
import type { UpdateModuleOptions, CanvasModule, LineItem, ModuleLineItemsConfig, ModuleConfig, StockSplitConfig } from "@/types/modules";
import { defaultShareholderConfig } from "@/types/modules";

interface StockSplitModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  previousModule?: CanvasModule | null;
}

function normalizePrevConfig(module: CanvasModule | null | undefined): ModuleLineItemsConfig {
  const c = module?.config ?? {};
  const def = defaultShareholderConfig();
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : def.shareholders,
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : def.esopPrograms,
  };
}

export function normalizeStockSplitConfig(module: CanvasModule): StockSplitConfig {
  const c = (module.config ?? {}) as Partial<StockSplitConfig>;
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : [],
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : [],
    ratio: typeof c.ratio === "number" && c.ratio >= 1 ? Math.round(c.ratio) : 2,
  };
}

function applySplit(items: LineItem[], ratio: number): LineItem[] {
  return items.map((item) => {
    const inputTotal = item.outputTotal;
    const change = inputTotal * (ratio - 1);
    return { ...item, inputTotal, change, outputTotal: inputTotal * ratio };
  });
}

export function StockSplitModule({ module, onUpdate, previousModule }: StockSplitModuleProps) {
  const prevConfig = normalizePrevConfig(previousModule ?? null);
  const cfg = normalizeStockSplitConfig(module);

  const shareholders = applySplit(prevConfig.shareholders, cfg.ratio);
  const esopPrograms = applySplit(prevConfig.esopPrograms, cfg.ratio);

  const totalBefore = prevConfig.shareholders.reduce((s, i) => s + i.outputTotal, 0);
  const totalChange = shareholders.reduce((s, i) => s + i.change, 0);
  const totalAfter = shareholders.reduce((s, i) => s + i.outputTotal, 0);

  const esopBefore = prevConfig.esopPrograms.reduce((s, i) => s + i.outputTotal, 0);
  const esopChange = esopPrograms.reduce((s, i) => s + i.change, 0);
  const esopAfter = esopPrograms.reduce((s, i) => s + i.outputTotal, 0);

  // Persist derived line items downstream
  const lastWrittenRef = useRef("");
  useEffect(() => {
    if (!previousModule) return;
    const payload = JSON.stringify({ shareholders, esopPrograms });
    if (payload === lastWrittenRef.current) return;
    lastWrittenRef.current = payload;
    onUpdate(module.id, { ...cfg, shareholders, esopPrograms }, { derived: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previousModule?.config, module.config, module.id, onUpdate]);

  return (
    <div className="rounded-xl border-0 bg-transparent p-0 min-w-[320px]">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="h-9 border-b border-zinc-600 text-right text-zinc-400">
              <th className="h-9 py-0 pl-4 pr-4 align-middle font-medium w-24 text-right text-sm">Before</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium w-20 text-right text-sm">+</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium w-24 text-right text-sm">After</th>
            </tr>
          </thead>
          <tbody className="text-zinc-400">
            {shareholders.map((row) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600">
                <td className="h-8 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-sm text-zinc-400">
                  {row.inputTotal.toLocaleString("en-US")}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm text-zinc-500">
                  {row.change > 0 ? `+${row.change.toLocaleString("en-US")}` : row.change.toLocaleString("en-US")}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm">
                  {row.outputTotal.toLocaleString("en-US")}
                </td>
              </tr>
            ))}
            <tr className="h-9 border-b border-zinc-600 bg-zinc-700/30 font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-sm text-zinc-400">
                {totalBefore.toLocaleString("en-US")}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-sm text-zinc-500">
                {totalChange > 0 ? `+${totalChange.toLocaleString("en-US")}` : totalChange.toLocaleString("en-US")}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-sm">
                {totalAfter.toLocaleString("en-US")}
              </td>
            </tr>
            {esopPrograms.map((row) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600">
                <td className="h-8 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-sm text-zinc-400">
                  {row.inputTotal.toLocaleString("en-US")}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm text-zinc-500">
                  {row.change > 0 ? `+${row.change.toLocaleString("en-US")}` : row.change.toLocaleString("en-US")}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm text-zinc-400">
                  {row.outputTotal.toLocaleString("en-US")}
                </td>
              </tr>
            ))}
            <tr className="h-9 bg-zinc-700/40 font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-sm text-zinc-400">
                {(totalBefore + esopBefore).toLocaleString("en-US")}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-sm text-zinc-500">
                {(() => { const c = totalChange + esopChange; return c > 0 ? `+${c.toLocaleString("en-US")}` : c.toLocaleString("en-US"); })()}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-sm text-zinc-400">
                {(totalAfter + esopAfter).toLocaleString("en-US")}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
