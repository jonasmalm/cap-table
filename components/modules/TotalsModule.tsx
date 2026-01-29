"use client";

import type { CanvasModule, LineItem, ModuleLineItemsConfig } from "@/types/modules";
import { defaultShareholderConfig } from "@/types/modules";

interface TotalsModuleProps {
  module: CanvasModule;
  previousModule?: CanvasModule | null;
  /** Module whose line items to display (for Totals after Totals, this is the last non-totals module). */
  displaySource?: CanvasModule | null;
}

function normalizeConfig(module: CanvasModule | null | undefined): ModuleLineItemsConfig {
  const c = module?.config ?? {};
  const def = defaultShareholderConfig();
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : def.shareholders,
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : def.esopPrograms,
  };
}

function pct(value: number, total: number): string {
  if (total === 0) return "0.00%";
  return `${((value / total) * 100).toFixed(2)}%`;
}

function out(item: LineItem): number {
  return item.inputTotal + item.change;
}

export function TotalsModule({ module, previousModule, displaySource }: TotalsModuleProps) {
  const config = normalizeConfig(displaySource ?? previousModule ?? module);
  const { shareholders, esopPrograms } = config;

  const totalNfd = shareholders.reduce((s, i) => s + out(i), 0);
  const totalFd = totalNfd + esopPrograms.reduce((s, i) => s + out(i), 0);

  return (
    <div className="rounded-xl border-0 bg-transparent p-0 min-w-[280px]">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-zinc-600 text-left text-zinc-400">
              <th className="py-2 pr-4 font-medium">Total</th>
              <th className="py-2 pr-4 font-medium w-20 text-right">% nfd</th>
              <th className="py-2 pr-4 font-medium w-20 text-right">% fd</th>
            </tr>
          </thead>
          <tbody className="text-zinc-200">
            {shareholders.map((row) => (
              <tr key={row.id} className="group relative">
                <td className="py-1.5 pr-4 tabular-nums text-left">
                  {out(row)}
                </td>
                <td className="py-1.5 pr-4 text-right tabular-nums">
                  {totalNfd > 0 ? pct(out(row), totalNfd) : "0.00%"}
                </td>
                <td className="py-1.5 pr-4 text-right tabular-nums">
                  {totalFd > 0 ? pct(out(row), totalFd) : "0.00%"}
                </td>
              </tr>
            ))}
            <tr className="border-b border-zinc-600 bg-zinc-700/30 font-medium">
              <td className="py-2 pr-4 text-zinc-400 tabular-nums">
                {totalNfd}
              </td>
              <td className="py-2 pr-4 text-right text-zinc-500 tabular-nums">
                —
              </td>
              <td className="py-2 pr-4 text-right tabular-nums text-zinc-200">
                {totalFd > 0 ? pct(totalNfd, totalFd) : "0.00%"}
              </td>
            </tr>
            {esopPrograms.map((row) => (
              <tr key={row.id} className="group relative">
                <td className="py-1.5 pr-4 tabular-nums text-left text-zinc-300">
                  {out(row)}
                </td>
                <td className="py-1.5 pr-4 text-right text-zinc-500 tabular-nums">
                  —
                </td>
                <td className="py-1.5 pr-4 text-right tabular-nums">
                  {totalFd > 0 ? pct(out(row), totalFd) : "0.00%"}
                </td>
              </tr>
            ))}
            <tr className="bg-zinc-700/40 font-medium">
              <td className="py-2 pr-4 text-zinc-300 tabular-nums">
                {totalFd}
              </td>
              <td className="py-2 pr-4 text-right text-zinc-500 tabular-nums">
                —
              </td>
              <td className="py-2 pr-4 text-right tabular-nums text-zinc-200">
                100.00%
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
