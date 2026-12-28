/**
 * Pro-rata by YC's Pro Rata Side Letter.
 *
 * An investor's share is the number of shares from their SAFEs with a post-money cap, divided by the
 * Company Capitalization: all shares, converted convertibles and options right before the round,
 * without the options added as part of it.
 */
import type { CanvasModule, ConvertibleCalcResults } from "@/types/modules";
import { getConnectedConvertibles } from "@/components/modules/ConversionModule";
import { normalizeStockSplitConfig } from "@/components/modules/StockSplitModule";

export interface SideLetterShares {
  /** Shares from SAFEs with a post-money cap that convert in this round, by shareholder id. */
  safeShares: Map<string, number>;
  /** Options added as part of the round: those after the Conversion, so not counted by the SAFEs' cap. */
  newOptions: number;
  /** Whether any SAFE with a post-money cap converts in this round. */
  coversSafe: boolean;
}

/** Counted in shares right before the round, so after any splits on the way. */
export function getSideLetterShares(roundId: string, modules: CanvasModule[]): SideLetterShares {
  const safeShares = new Map<string, number>();
  let newOptions = 0;
  let hasConverted = false;

  for (const m of modules) {
    if (m.id === roundId) break;

    if (m.type === "stock-split") {
      const { ratio } = normalizeStockSplitConfig(m);
      for (const [id, shares] of safeShares) safeShares.set(id, shares * ratio);
      newOptions *= ratio;
    } else if (m.type === "options-pool" && hasConverted) {
      newOptions += (m.config?.esopPrograms ?? []).reduce((s, e) => s + e.change, 0);
    } else if (
      m.type === "conversion" &&
      m.config?.conversionSource === "priced-round" &&
      m.config.connectedRoundId === roundId
    ) {
      const results = (m.config.conversionResults ?? {}) as Record<string, ConvertibleCalcResults>;
      for (const { moduleId, isSafe, capType, capValue } of getConnectedConvertibles(m.id, modules)) {
        // Having the cap is enough: it also counts when the round price is lower and decides
        if (!isSafe || capType !== "post-money" || capValue <= 0) continue;
        hasConverted = true;
        for (const { id, newShares } of results[moduleId]?.investors ?? []) {
          if (newShares > 0) safeShares.set(id, (safeShares.get(id) ?? 0) + newShares);
        }
      }
    }
  }
  return { safeShares, newOptions, coversSafe: hasConverted };
}
