/**
 * Finds priced rounds that no share price can satisfy.
 *
 * Convertibles and automatic pools are worth a share of the round's valuation, however low the share
 * price gets. If they need the whole pre-money or more, nothing is left for the existing shares.
 *
 * This only looks at what the user entered, not at calculated values, so the answer can't change
 * while the table is being calculated.
 */
import type { CanvasModule, ImpossibleValuation, OptionsPoolAutoTarget, PricedRoundConfig } from "@/types/modules";
import {
  getConnectedConvertibles,
  minConvertibleValue,
  normalizeConversionConfig,
} from "@/components/modules/ConversionModule";
import { getActiveTargets } from "@/components/modules/OptionsPoolModule";
import { getTargetPreMoney, normalizePricedConfig } from "@/components/modules/PricedRoundModule";

/** Modules that leave everyone's ownership as it is. */
const KEEPS_OWNERSHIP: CanvasModule["type"][] = ["totals", "stock-split", "convertible", "safe"];

/** Whether the target is for the ownership right after the round. */
export function isTargetAtRound(target: OptionsPoolAutoTarget, roundId: string, modules: CanvasModule[]): boolean {
  const round = modules.findIndex((m) => m.id === roundId);
  const linked = modules.findIndex((m) => m.id === target.connectedModuleId);
  return (
    round !== -1 &&
    linked >= round &&
    modules.slice(round + 1, linked + 1).every((m) => KEEPS_OWNERSHIP.includes(m.type))
  );
}

/** Pre-money and the least that is invested, or null if they depend on calculated values. */
function getRoundAmounts(cfg: PricedRoundConfig, shareholderIds: Set<string>) {
  const targetSizeMode = cfg.proRataEnabled && cfg.proRataMode === "target-size";
  const rows = cfg.rowConfigs
    .filter((r) => shareholderIds.has(r.id))
    .map((r) => ({ ...r, proRata: cfg.proRataEnabled && r.proRata, lead: targetSizeMode && r.lead }));
  // Has its own error
  if (rows.some((r) => r.proRata && r.lead)) return null;

  const typed = rows.reduce((s, r) => s + (r.proRata || r.lead ? 0 : r.targetInvestment), 0);
  const targetSize = Math.max(0, cfg.targetRoundSize);
  // Without a lead, nobody fills the round to its target size
  const invested = targetSizeMode && rows.some((r) => r.lead) ? targetSize : typed;

  if (cfg.valuationMode === "target-pre-money") return { preMoney: cfg.targetPreMoney, invested };
  // On-top pro-rata grows the round, which the pre-money then follows from, by calculated ownership
  if (!targetSizeMode && rows.some((r) => r.proRata)) return null;
  const total = targetSizeMode ? targetSize : typed;
  const preMoney = getTargetPreMoney(cfg, total);
  // Has its own error
  if (cfg.valuationMode === "target-post-money" && preMoney <= 0) return null;
  return { preMoney, invested };
}

function checkRound(roundIndex: number, modules: CanvasModule[], shareholderIds: Set<string>): ImpossibleValuation | null {
  const round = modules[roundIndex];
  const amounts = getRoundAmounts(normalizePricedConfig(round), shareholderIds);
  if (!amounts) return null;
  const { preMoney, invested } = amounts;

  const poolTargets = modules.slice(0, roundIndex).map((m) =>
    getActiveTargets(m, modules).filter((t) => isTargetAtRound(t, round.id, modules))
  );

  // Walk left from the round. What is left of the pre-money is then the value of the company right
  // after each module, which is what a post-money cap takes its share of.
  let left = preMoney;
  let newOptionsValue = 0;
  for (let i = roundIndex - 1; i >= 0; i--) {
    const m = modules[i];
    for (const target of poolTargets[i]) {
      // Pools further left already hold part of the same program
      const held = Math.max(
        0,
        ...poolTargets.slice(0, i).flat()
          .filter((t) => t.esopProgramId === target.esopProgramId)
          .map((t) => t.targetFdPct)
      );
      const added = Math.max(0, target.targetFdPct - held) * (preMoney + invested);
      left -= added;
      newOptionsValue += added;
    }
    if (m.type === "conversion") {
      const cfg = normalizeConversionConfig(m);
      if (cfg.conversionSource === "priced-round" && cfg.connectedRoundId === round.id) {
        left -= minConvertibleValue(getConnectedConvertibles(m.id, modules), shareholderIds, left, newOptionsValue);
      }
    }
  }

  const required = preMoney - left;
  return required > 0 && required >= preMoney ? { required, preMoney } : null;
}

/** The rounds that can't be done, by round id. */
export function findImpossibleRounds(modules: CanvasModule[]): Map<string, ImpossibleValuation> {
  const shareholderIds = new Set((modules[0]?.config?.shareholders ?? []).map((s) => s.id));
  const result = new Map<string, ImpossibleValuation>();
  modules.forEach((m, i) => {
    if (m.type !== "priced-round") return;
    const impossible = checkRound(i, modules, shareholderIds);
    if (impossible) result.set(m.id, impossible);
  });
  return result;
}
