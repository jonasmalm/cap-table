/** The problems that the app shows in the modules, as a list. */
import type { CanvasModule, ConvertibleCalcResults, OptionsPoolAutoTarget } from "@/types/modules";
import { computeRawAutoChange } from "@/components/modules/OptionsPoolModule";
import {
  computePricedRound,
  getUncoveredProRata,
  normalizePrevConfig,
  normalizePricedConfig,
} from "@/components/modules/PricedRoundModule";
import {
  NOT_CONNECTED_MESSAGE,
  PLACEMENT_WARNING,
  SIDE_LETTER_WARNING,
  TARGET_EXCEEDED_WARNING,
  UNSOLVED_MESSAGE,
} from "@/lib/messages";
import { isPoolMisplaced } from "@/lib/poolPlacement";
import { getSideLetterShares } from "@/lib/sideLetter";

export interface Diagnostic {
  moduleIndex: number;
  /** May hold markdown links to the docs. */
  message: string;
}

/** The nearest module to the left with line items of its own. */
export function getPrevious(index: number, modules: CanvasModule[]): CanvasModule | undefined {
  return modules.slice(0, index).findLast((m) => m.type !== "totals");
}

/** The calculation of a round in a table that has been through `recalculate`. */
export function getRoundCalc(index: number, modules: CanvasModule[]) {
  const round = modules[index];
  const cfg = normalizePricedConfig(round);
  const prev = normalizePrevConfig(getPrevious(index, modules));
  const sideLetter = getSideLetterShares(round.id, modules);
  return { cfg, sideLetter, calc: computePricedRound(prev.shareholders, prev.esopPrograms, cfg, sideLetter) };
}

function checkModule(m: CanvasModule, index: number, modules: CanvasModule[]): string[] {
  switch (m.type) {
    case "convertible":
    case "safe": {
      const conversion = modules.find((c) => c.id === m.config?.connectedConversionId);
      if (!conversion) return [NOT_CONNECTED_MESSAGE];
      const results = conversion.config?.conversionResults as Record<string, ConvertibleCalcResults> | undefined;
      const result = results?.[m.id];
      return result?.status === "error" ? [result.statusMessage ?? "Conversion error"] : [];
    }
    case "conversion":
      return m.config?.conversionSource === "priced-round" && !m.config.connectedRoundId
        ? ["Not connected to a Priced round"]
        : [];
    case "priced-round": {
      const { cfg, sideLetter, calc } = getRoundCalc(index, modules);
      const banner = cfg.unsolved ? UNSOLVED_MESSAGE : (calc.error ?? calc.warning);
      const uncovered = getUncoveredProRata(calc, cfg, sideLetter);
      return [
        ...(banner ? [banner] : []),
        ...(uncovered.length > 0 ? [`No pro-rata for ${uncovered.join(", ")}. ${SIDE_LETTER_WARNING}`] : []),
      ];
    }
    case "options-pool": {
      const targets = (m.config?.mode === "automatic" ? (m.config.autoTargets ?? []) : []) as OptionsPoolAutoTarget[];
      const label = (id: string) => m.config?.esopPrograms?.find((e) => e.id === id)?.label ?? id;
      return [
        ...targets.filter((t) => !t.connectedModuleId).map((t) => `The target for ${label(t.esopProgramId)} is not connected to a module`),
        ...targets
          .filter((t) => (computeRawAutoChange(t, m.config?.esopPrograms ?? [], modules, m.id) ?? 0) < 0)
          .map((t) => `${label(t.esopProgramId)}: ${TARGET_EXCEEDED_WARNING}`),
        ...(isPoolMisplaced(m, modules) ? [PLACEMENT_WARNING] : []),
      ];
    }
    default:
      return [];
  }
}

/** Expects a table that has been through `recalculate`. */
export function getDiagnostics(modules: CanvasModule[]): Diagnostic[] {
  return modules.flatMap((m, moduleIndex) => checkModule(m, moduleIndex, modules).map((message) => ({ moduleIndex, message })));
}
