"use client";

import { useCallback, useEffect } from "react";
import type { CanvasModule, LineItem, ModuleLineItemsConfig } from "@/types/modules";
import { defaultShareholderConfig } from "@/types/modules";

interface OptionsPoolModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: Partial<ModuleLineItemsConfig>) => void;
  previousModule?: CanvasModule | null;
}

function normalizeConfig(module: CanvasModule | null | undefined): ModuleLineItemsConfig {
  const c = module?.config ?? {};
  const def = defaultShareholderConfig();
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : def.shareholders,
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : def.esopPrograms,
  };
}

/** Pass-through: inputTotal = prev.outputTotal, change = 0, outputTotal = inputTotal. */
function passThroughLineItems(items: LineItem[]): LineItem[] {
  return items.map((item) => {
    const inputTotal = item.outputTotal;
    const change = 0;
    const outputTotal = inputTotal + change;
    return { ...item, inputTotal, change, outputTotal };
  });
}

/** Merge previous ESOPs with our stored config: we only modify change; inputTotal = prev.outputTotal, outputTotal = inputTotal + change. */
function mergeEsopLineItems(
  previousEsops: LineItem[],
  ourEsopConfig: LineItem[]
): LineItem[] {
  return previousEsops.map((prev) => {
    const ours = ourEsopConfig.find((o) => o.id === prev.id);
    const inputTotal = prev.outputTotal;
    const change = ours != null ? ours.change : 0;
    const outputTotal = inputTotal + change;
    return { ...prev, inputTotal, change, outputTotal };
  });
}

export function OptionsPoolModule({ module, onUpdate, previousModule }: OptionsPoolModuleProps) {
  const prevConfig = normalizeConfig(previousModule ?? null);
  const ourConfig = normalizeConfig(module);

  const shareholders = passThroughLineItems(prevConfig.shareholders);
  const esopPrograms = mergeEsopLineItems(prevConfig.esopPrograms, ourConfig.esopPrograms);

  /** Totals in this module UI = sum of change (not outputTotal). */
  const sumChangeNfd = shareholders.reduce((s, i) => s + i.change, 0);
  const sumChangeFd = sumChangeNfd + esopPrograms.reduce((s, i) => s + i.change, 0);

  const updateEsopChange = useCallback(
    (index: number, change: number) => {
      const item = esopPrograms[index];
      if (!item) return;
      const updated: LineItem = {
        ...item,
        change,
        outputTotal: item.inputTotal + change,
      };
      const next = esopPrograms.map((e, i) => (i === index ? updated : e));
      onUpdate(module.id, { shareholders, esopPrograms: next });
    },
    [module.id, shareholders, esopPrograms, onUpdate]
  );

  /** Persist full derived state so downstream modules (e.g. Totals) can read shareholders + esopPrograms.
   *  Sync when we have derived data and the effect runs (initial load or when previous module's config changed). */
  useEffect(() => {
    if (!previousModule) return;
    const hasDerivedData = shareholders.length > 0 || esopPrograms.length > 0;
    if (hasDerivedData) {
      onUpdate(module.id, { shareholders, esopPrograms });
    }
    // previousModule?.config: when ShareholderModule (or any previous module) is edited, sync so Totals gets fresh data.
    // Do not include module.config in deps or we'd re-run after our own onUpdate and loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previousModule?.id, previousModule?.config, module.id, onUpdate]);

  return (
    <div className="rounded-xl border-0 bg-transparent p-0 min-w-[120px]">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="h-9 border-b border-zinc-600 text-right text-zinc-400">
              <th className="h-9 py-0 pl-4 pr-4 align-middle font-medium text-sm w-24">
                New Options
              </th>
            </tr>
          </thead>
          <tbody className="text-zinc-200">
            {shareholders.map((row) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600">
                <td className="h-8 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-zinc-500 text-sm">
                  {row.change}
                </td>
              </tr>
            ))}
            <tr className="h-9 border-b border-zinc-600 bg-zinc-700/30 font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right text-zinc-500 tabular-nums text-sm">
                {sumChangeNfd}
              </td>
            </tr>
            {esopPrograms.map((row, i) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600 group relative">
                <td className="h-8 py-0 pl-4 pr-4 align-middle text-right">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={row.change}
                    onChange={(e) => {
                      const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
                      updateEsopChange(i, v);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="input-cell w-20 h-7 text-sm text-right tabular-nums text-zinc-400 bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-200 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    aria-label={`New options for ${row.label}`}
                  />
                </td>
              </tr>
            ))}
            <tr className="h-9 bg-zinc-700/40 font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-zinc-200 text-sm">
                {sumChangeFd}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
