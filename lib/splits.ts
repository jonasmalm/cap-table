import type { CanvasModule } from "@/types/modules";
import { normalizeStockSplitConfig } from "@/components/modules/StockSplitModule";

/**
 * How many shares one share turns into after leaving module `fromId`, up to and including module
 * `toId`. 1 if `toId` isn't to the right of `fromId`.
 */
export function splitProduct(fromId: string, toId: string, modules: CanvasModule[]): number {
  const from = modules.findIndex((m) => m.id === fromId);
  const to = modules.findIndex((m) => m.id === toId);
  if (from === -1) return 1;
  return modules
    .slice(from + 1, to + 1)
    .filter((m) => m.type === "stock-split")
    .reduce((product, m) => product * normalizeStockSplitConfig(m).ratio, 1);
}
