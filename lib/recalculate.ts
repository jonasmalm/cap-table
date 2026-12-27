/**
 * Fills in everything the app calculates itself: line items passed from module to module, share
 * prices, conversion results and automatic option pools.
 *
 * Share prices, conversions and pools depend on each other, also from right to left. So the table is
 * calculated in passes: each goes through the modules from left to right, using the prices and pool
 * additions that the previous pass ended with, until they stop changing. The first pass starts from
 * zero, so the result only depends on what the user entered, not on earlier calculated values.
 */
import type { CanvasModule, LineItem, ModuleLineItemsConfig, OptionsPoolAutoTarget } from "@/types/modules";
import {
  computeConversion,
  getConnectedConvertibles,
  getPriceDecimals,
  normalizeConversionConfig,
  solveManualSharePrice,
} from "@/components/modules/ConversionModule";
import { normalizeConvertibleConfig } from "@/components/modules/ConvertibleModule";
import {
  computeRawAutoChange,
  mergeEsopLineItems,
  passThroughLineItems,
  resolveDataSource,
} from "@/components/modules/OptionsPoolModule";
import { computePricedRound, normalizePrevConfig, normalizePricedConfig } from "@/components/modules/PricedRoundModule";
import { applySplit, normalizeStockSplitConfig } from "@/components/modules/StockSplitModule";

const MAX_PASSES = 500;

/** A pool target that sizes its program, as opposed to one that isn't linked yet. */
interface ActiveTarget {
  poolId: string;
  target: OptionsPoolAutoTarget;
}

/** What one pass hands to the next. */
interface Carried {
  /** Share price by round id. Only rounds that a conversion takes its price from. */
  prices: Record<string, number>;
  /** Options added, in the same order as the active targets. */
  additions: number[];
}

interface Pass {
  used: Carried;
  modules: CanvasModule[];
}

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);
const outputTotal = (items: LineItem[]) => sum(items.map((i) => i.outputTotal));

function normalizeModule(module: CanvasModule): CanvasModule {
  switch (module.type) {
    case "priced-round":
      return { ...module, config: { ...module.config, ...normalizePricedConfig(module), unsolved: undefined } };
    case "stock-split":
      return { ...module, config: { ...module.config, ...normalizeStockSplitConfig(module) } };
    case "convertible":
      return { ...module, config: { ...module.config, ...normalizeConvertibleConfig(module) } };
    case "conversion":
      return { ...module, config: { ...module.config, ...normalizeConversionConfig(module) } };
    default:
      return module;
  }
}

function findActiveTargets(modules: CanvasModule[]): ActiveTarget[] {
  return modules.flatMap((m) => {
    if (m.type !== "options-pool" || m.config?.mode !== "automatic") return [];
    const targets = (Array.isArray(m.config.autoTargets) ? m.config.autoTargets : []) as OptionsPoolAutoTarget[];
    return targets
      .filter((t, i) => targets.findIndex((o) => o.esopProgramId === t.esopProgramId) === i)
      // Whether there is a number at all only depends on the target and its link, not on the shares
      .filter((t) => computeRawAutoChange(t, [], modules, m.id) !== null)
      .map((target) => ({ poolId: m.id, target }));
  });
}

/** The module's config with its calculated fields filled in, given the line items to its left. */
function calculateModule(
  module: CanvasModule,
  prev: ModuleLineItemsConfig,
  modules: CanvasModule[],
  targets: ActiveTarget[],
  used: Carried
): CanvasModule {
  const fill = (calculated: Record<string, unknown>) => ({ ...module, config: { ...module.config, ...calculated } });

  switch (module.type) {
    case "convertible":
      return fill({
        shareholders: passThroughLineItems(prev.shareholders),
        esopPrograms: passThroughLineItems(prev.esopPrograms),
      });

    case "stock-split": {
      const { ratio } = normalizeStockSplitConfig(module);
      return fill({
        shareholders: applySplit(prev.shareholders, ratio),
        esopPrograms: applySplit(prev.esopPrograms, ratio),
      });
    }

    case "options-pool": {
      const own = Array.isArray(module.config?.esopPrograms) ? module.config.esopPrograms : [];
      return fill({
        shareholders: passThroughLineItems(prev.shareholders),
        esopPrograms: mergeEsopLineItems(prev.esopPrograms, own).map((row) => {
          const i = targets.findIndex((t) => t.poolId === module.id && t.target.esopProgramId === row.id);
          // Not sized automatically: the change is what the user typed
          if (i === -1) return row;
          const change = used.additions[i];
          return { ...row, change, outputTotal: row.inputTotal + change };
        }),
      });
    }

    case "conversion": {
      const cfg = normalizeConversionConfig(module);
      const convertibles = getConnectedConvertibles(module.id, modules);
      const decimals = getPriceDecimals(cfg);
      const sharePrice =
        cfg.conversionSource === "manual"
          ? solveManualSharePrice(prev.shareholders, prev.esopPrograms, cfg.manualPreMoney, convertibles, decimals)
          : (used.prices[cfg.connectedRoundId ?? ""] ?? 0);
      const calc = computeConversion(prev.shareholders, prev.esopPrograms, sharePrice, convertibles, decimals);
      return fill({
        shareholders: passThroughLineItems(prev.shareholders).map((row) => {
          const change = calc.newSharesPerShareholder.get(row.id) ?? 0;
          return { ...row, change, outputTotal: row.inputTotal + change };
        }),
        esopPrograms: passThroughLineItems(prev.esopPrograms),
        conversionResults: calc.conversionResults,
      });
    }

    case "priced-round": {
      const calc = computePricedRound(prev.shareholders, prev.esopPrograms, normalizePricedConfig(module));
      return fill({
        shareholders: calc.rows.map((r) => ({
          id: r.id, type: "shares", label: r.label,
          inputTotal: r.inputTotal, change: r.newShares, outputTotal: r.outputTotal,
        })),
        esopPrograms: passThroughLineItems(prev.esopPrograms),
        computedSharePrice: calc.sharePrice,
      });
    }

    default:
      return module;
  }
}

function runPass(modules: CanvasModule[], targets: ActiveTarget[], used: Carried): CanvasModule[] {
  // Totals only display, so they are skipped as a source
  let source: CanvasModule | null = null;
  return modules.map((m) => {
    const calculated: CanvasModule = source
      ? calculateModule(m, normalizePrevConfig(source), modules, targets, used)
      : m;
    if (m.type !== "totals") source = calculated;
    return calculated;
  });
}

/** The prices and pool additions that follow from a calculated table. */
function readCarried(modules: CanvasModule[], targets: ActiveTarget[], linkedRoundIds: string[]): Carried {
  const byId = new Map(modules.map((m) => [m.id, m]));
  return {
    prices: Object.fromEntries(
      linkedRoundIds.map((id) => [id, (byId.get(id)?.config?.computedSharePrice as number | undefined) ?? 0])
    ),
    additions: targets.map(({ poolId, target }) => {
      const esopPrograms = byId.get(poolId)?.config?.esopPrograms ?? [];
      // Never below 0: options that already exist can't be removed
      return Math.max(0, computeRawAutoChange(target, esopPrograms, modules, poolId) ?? 0);
    }),
  };
}

/** How far the pools are from their targets, as a sum of fractions of the fully diluted total. */
function targetDistance(modules: CanvasModule[], targets: ActiveTarget[]): number {
  return sum(
    targets.map(({ target }) => {
      const source = target.connectedModuleId ? resolveDataSource(target.connectedModuleId, modules) : null;
      const esopPrograms = source?.config?.esopPrograms ?? [];
      const total = outputTotal(source?.config?.shareholders ?? []) + outputTotal(esopPrograms);
      const program = esopPrograms.find((e) => e.id === target.esopProgramId)?.outputTotal ?? 0;
      return total > 0 ? Math.abs(program / total - target.targetFdPct) : 0;
    })
  );
}

/** The pass whose pools are closest to their targets. On a tie, the one with the larger pools. */
function closestToTargets(passes: Pass[], targets: ActiveTarget[]): Pass {
  const ranked = passes.map((pass) => ({
    pass,
    distance: targetDistance(pass.modules, targets),
    added: sum(pass.used.additions),
  }));
  return ranked.reduce((best, p) => {
    const diff = p.distance - best.distance;
    // Differences this small are floating point noise
    if (Math.abs(diff) > 1e-14) return diff < 0 ? p : best;
    return p.added > best.added ? p : best;
  }).pass;
}

function markUnsolved(modules: CanvasModule[], roundIds: string[]): CanvasModule[] {
  return modules.map((m) => (roundIds.includes(m.id) ? { ...m, config: { ...m.config, unsolved: true } } : m));
}

export function recalculate(input: CanvasModule[]): CanvasModule[] {
  const modules = input.map(normalizeModule);
  const targets = findActiveTargets(modules);
  const linkedRoundIds = modules
    .filter((m) => m.type === "priced-round")
    .map((m) => m.id)
    .filter((id) =>
      modules.some(
        (m) => m.type === "conversion" && m.config?.conversionSource === "priced-round" && m.config.connectedRoundId === id
      )
    );

  const passes: Pass[] = [];
  /** Index of the pass that used these prices and additions. */
  const seen = new Map<string, number>();
  let used: Carried = {
    prices: Object.fromEntries(linkedRoundIds.map((id) => [id, 0])),
    additions: targets.map(() => 0),
  };
  let loopStart: number | undefined;

  while (passes.length < MAX_PASSES) {
    seen.set(JSON.stringify(used), passes.length);
    const calculated = runPass(modules, targets, used);
    passes.push({ used, modules: calculated });
    used = readCarried(calculated, targets, linkedRoundIds);
    loopStart = seen.get(JSON.stringify(used));
    if (loopStart !== undefined) break;
  }

  const last = passes[passes.length - 1];
  // Settled: the last pass ended with the values it started from
  if (loopStart === passes.length - 1) return last.modules;

  const repeating = passes.slice(loopStart ?? -2);
  const unstable = linkedRoundIds.filter((id) => new Set(repeating.map((p) => p.used.prices[id])).size > 1);

  // Whole shares can keep pools from hitting all targets at once. They then alternate between
  // sizes a share or two apart, which are all fine.
  if (loopStart !== undefined && unstable.length === 0) return closestToTargets(repeating, targets).modules;

  // The price itself never settles: convertibles would convert at another price than the round's.
  return markUnsolved(
    last.modules,
    unstable.length > 0 ? unstable : modules.filter((m) => m.type === "priced-round").map((m) => m.id)
  );
}
