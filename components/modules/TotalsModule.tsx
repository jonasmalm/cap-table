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

/** Derive Totals line items from previous module: inputTotal = prev.outputTotal, change = 0, outputTotal = inputTotal + change. */
function deriveTotalsLineItems(source: ModuleLineItemsConfig): {
  shareholders: LineItem[];
  esopPrograms: LineItem[];
} {
  const toTotalsItem = (item: LineItem): LineItem => {
    const inputTotal = item.outputTotal;
    const change = 0;
    const outputTotal = inputTotal + change;
    return { ...item, inputTotal, change, outputTotal };
  };
  return {
    shareholders: source.shareholders.map(toTotalsItem),
    esopPrograms: source.esopPrograms.map(toTotalsItem),
  };
}

function pct(value: number, total: number): string {
  if (total === 0) return "0.00%";
  return `${((value / total) * 100).toFixed(2)}%`;
}

export function TotalsModule({ module, previousModule, displaySource }: TotalsModuleProps) {
  const sourceConfig = normalizeConfig(displaySource ?? previousModule ?? module);
  const { shareholders, esopPrograms } = deriveTotalsLineItems(sourceConfig);

  const totalNfd = shareholders.reduce((s, i) => s + i.outputTotal, 0);
  const totalFd = totalNfd + esopPrograms.reduce((s, i) => s + i.outputTotal, 0);

  return (
    <div className="rounded-xl border-0 bg-transparent p-0 min-w-[280px]">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="h-9 border-b border-zinc-600 text-left text-zinc-400">
              <th className="h-9 py-0 pl-4 pr-4 align-middle font-medium text-sm text-right">Total</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium w-20 text-right text-sm">% nfd</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium w-20 text-right text-sm">% fd</th>
            </tr>
          </thead>
          <tbody className="text-zinc-400">
            {shareholders.map((row) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600 group relative">
                <td className="h-8 py-0 pl-4 pr-4 align-middle tabular-nums text-right text-sm">
                  {row.outputTotal === 0 ? "—" : row.outputTotal.toLocaleString("en-US")}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm">
                  {totalNfd > 0 ? pct(row.outputTotal, totalNfd) : "0.00%"}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm">
                  {totalFd > 0 ? pct(row.outputTotal, totalFd) : "0.00%"}
                </td>
              </tr>
            ))}
            <tr className="h-9 border-b border-zinc-600 bg-zinc-700/30 font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-zinc-400 tabular-nums text-right text-sm">
                {totalNfd === 0 ? "—" : totalNfd.toLocaleString("en-US")}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right text-zinc-500 tabular-nums text-sm">
                {totalNfd > 0 ? pct(totalNfd, totalNfd) : "0.00%"}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {totalFd > 0 ? pct(totalNfd, totalFd) : "0.00%"}
              </td>
            </tr>
            {esopPrograms.map((row) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600 group relative">
                <td className="h-8 py-0 pl-4 pr-4 align-middle tabular-nums text-right text-zinc-400 text-sm">
                  {row.outputTotal === 0 ? "—" : row.outputTotal.toLocaleString("en-US")}
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right text-zinc-500 tabular-nums text-sm">
                  —
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right tabular-nums text-sm">
                  {totalFd > 0 ? pct(row.outputTotal, totalFd) : "0.00%"}
                </td>
              </tr>
            ))}
            <tr className="h-9 bg-zinc-700/40 font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-zinc-400 tabular-nums text-right text-sm">
                {totalFd === 0 ? "—" : totalFd.toLocaleString("en-US")}
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right text-zinc-500 tabular-nums text-sm">
                —
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                100.00%
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
