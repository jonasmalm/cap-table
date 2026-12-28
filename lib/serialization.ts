/**
 * Save/load cap table state to/from JSON files.
 *
 * File format v1:
 * {
 *   version: 1,
 *   modules: [
 *     { type: "shareholder", inputs: { shares: { "Founder A": 450000 }, options: { "ESOP": 100000 } } },
 *     { type: "priced-round", settings: { ... }, inputs: { rows: { "VC 1": { proRata: false, targetInvestment: 1e6 } } } },
 *     ...
 *   ]
 * }
 *
 * Cross-module references (connectedModuleId etc.) are stored as numeric array indices.
 * Shareholder/ESOP cross-references use display labels.
 * All shareholders that appear anywhere in the cap table are stored in the shareholder module
 * (with change=0 for investors who start empty and receive shares from downstream modules).
 */

import type { CanvasModule, ModuleTypeId, SafeType } from "@/types/modules";
import {
  createLineItem,
  getDefaultConfig,
  SHAREHOLDER_MODULE_ID,
} from "@/types/modules";

// ── Helpers ────────────────────────────────────────────────────────────────────

function nextId() {
  return `mod-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && isFinite(v) ? v : fallback;
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function bool(v: unknown, fallback = false): boolean {
  return typeof v === "boolean" ? v : fallback;
}

const SAFE_TYPES: SafeType[] = ["post-money", "discount", "mfn", "post-money-discount", "pre-money"];

// ── Serialization ──────────────────────────────────────────────────────────────

/** `pretty: false` gives minified JSON (used for share links). */
export function serializeModules(modules: CanvasModule[], { pretty = true }: { pretty?: boolean } = {}): string {
  // Build moduleId → index map
  const moduleIdToIndex = new Map<string, number>();
  modules.forEach((m, i) => moduleIdToIndex.set(m.id, i));

  // Build lineItemId → label map from shareholder module
  const lineItemIdToLabel = new Map<string, string>();
  const shareholderMod = modules[0];
  if (shareholderMod?.config) {
    const cfg = shareholderMod.config as Record<string, unknown>;
    for (const li of [
      ...((cfg.shareholders as { id: string; label: string }[]) ?? []),
      ...((cfg.esopPrograms as { id: string; label: string }[]) ?? []),
    ]) {
      lineItemIdToLabel.set(li.id, li.label);
    }
  }

  // Collect ALL unique shareholder/ESOP labels across all modules
  // (investors like VC 1 may first appear in a priced round, not the shareholder module)
  const allShareLabels = new Map<string, number>(); // label → change (in shareholder module)
  const allEsopLabels = new Map<string, number>();

  // Seed from shareholder module first (these have real change values)
  if (shareholderMod?.config) {
    const cfg = shareholderMod.config as Record<string, unknown>;
    for (const li of (cfg.shareholders as Array<{ label: string; change: number }>) ?? []) {
      allShareLabels.set(li.label, li.change);
    }
    for (const li of (cfg.esopPrograms as Array<{ label: string; change: number }>) ?? []) {
      allEsopLabels.set(li.label, li.change);
    }
  }

  // Scan all other modules for additional shareholders/ESOP programs (change = 0 in shareholder module)
  for (const mod of modules.slice(1)) {
    const cfg = mod.config as Record<string, unknown> | undefined;
    if (!cfg) continue;
    for (const li of (cfg.shareholders as Array<{ label: string }>) ?? []) {
      if (!allShareLabels.has(li.label)) allShareLabels.set(li.label, 0);
    }
    for (const li of (cfg.esopPrograms as Array<{ label: string }>) ?? []) {
      if (!allEsopLabels.has(li.label)) allEsopLabels.set(li.label, 0);
    }
  }

  const serializedModules = modules.map((mod) => {
    const cfg = mod.config as Record<string, unknown> | undefined;

    switch (mod.type) {
      case "shareholder": {
        return {
          type: "shareholder",
          inputs: {
            shares: Object.fromEntries(allShareLabels),
            options: Object.fromEntries(allEsopLabels),
          },
        };
      }

      case "priced-round": {
        // rowConfigs: [{id: lineItemId, proRata, targetInvestment}]
        const rowConfigs = (cfg?.rowConfigs as Array<{ id: string; proRata: boolean; lead?: boolean; targetInvestment: number }>) ?? [];
        const rows: Record<string, { proRata: boolean; lead: boolean; targetInvestment: number }> = {};
        for (const row of rowConfigs) {
          const label = lineItemIdToLabel.get(row.id);
          if (label) rows[label] = { proRata: row.proRata, lead: !!row.lead, targetInvestment: row.targetInvestment };
        }
        const legacyProRata = typeof cfg?.proRataEnabled !== "boolean" && rowConfigs.some((r) => r.proRata);
        return {
          type: "priced-round",
          settings: {
            valuationMode: cfg?.valuationMode ?? "target-pre-money",
            targetPreMoney: cfg?.targetPreMoney ?? 5_000_000,
            targetPostMoney: cfg?.targetPostMoney ?? 6_000_000,
            targetDilution: cfg?.targetDilution ?? 0.2,
            shareDecimals: cfg?.shareDecimals ?? 2,
            proRataBase: cfg?.proRataBase === undefined ? "non-fully-diluted" : cfg.proRataBase,
            proRataEnabled: legacyProRata || (cfg?.proRataEnabled ?? false),
            proRataMode: legacyProRata ? "on-top" : (cfg?.proRataMode ?? "target-size"),
            targetRoundSize: cfg?.targetRoundSize ?? 1_000_000,
          },
          inputs: { rows },
        };
      }

      case "options-pool": {
        const autoTargets = (cfg?.autoTargets as Array<{ esopProgramId: string; targetFdPct: number; connectedModuleId: string | null }>) ?? [];
        const serializedTargets = autoTargets.map((t) => ({
          esopLabel: lineItemIdToLabel.get(t.esopProgramId) ?? t.esopProgramId,
          targetFdPct: t.targetFdPct,
          connectedModuleIndex: t.connectedModuleId != null ? (moduleIdToIndex.get(t.connectedModuleId) ?? null) : null,
        }));

        // Added options per program. Those with a linked target are left out: they are recalculated
        // on open, and saving them would make a recalculation look like an unsaved change.
        const calculated = new Set(
          cfg?.mode === "automatic"
            ? serializedTargets.filter((t) => t.connectedModuleIndex !== null).map((t) => t.esopLabel)
            : []
        );
        const esopPrograms = (cfg?.esopPrograms as Array<{ label: string; change: number }>) ?? [];
        const options: Record<string, number> = {};
        for (const li of esopPrograms) {
          if (!calculated.has(li.label)) options[li.label] = li.change;
        }

        return {
          type: "options-pool",
          settings: {
            mode: cfg?.mode ?? "manual",
            autoTargets: serializedTargets,
          },
          inputs: { options },
        };
      }

      case "stock-split": {
        return {
          type: "stock-split",
          settings: { ratio: cfg?.ratio ?? 2 },
        };
      }

      case "convertible": {
        const investorConfigs = (cfg?.investorConfigs as Array<{ id: string; investment: number }>) ?? [];
        const investors: Record<string, number> = {};
        for (const inv of investorConfigs) {
          const label = lineItemIdToLabel.get(inv.id);
          if (label) investors[label] = inv.investment;
        }
        const connectedConversionId = cfg?.connectedConversionId as string | null;
        return {
          type: "convertible",
          settings: {
            capType: cfg?.capType ?? "post-money",
            capValue: cfg?.capValue ?? 10_000_000,
            discount: cfg?.discount ?? 0.2,
            hasInterest: cfg?.hasInterest ?? false,
            interestRate: cfg?.interestRate ?? 0.05,
            daysToConversion: cfg?.daysToConversion ?? 365,
            hasFloor: cfg?.hasFloor ?? false,
            floorValue: cfg?.floorValue ?? 1_000_000,
            connectedConversionIndex: connectedConversionId != null
              ? (moduleIdToIndex.get(connectedConversionId) ?? null)
              : null,
          },
          inputs: { investors },
        };
      }

      case "safe": {
        const investorConfigs = (cfg?.investorConfigs as Array<{ id: string; investment: number }>) ?? [];
        const investors: Record<string, number> = {};
        for (const inv of investorConfigs) {
          const label = lineItemIdToLabel.get(inv.id);
          if (label) investors[label] = inv.investment;
        }
        const connectedConversionId = cfg?.connectedConversionId as string | null;
        return {
          type: "safe",
          settings: {
            safeType: cfg?.safeType ?? "post-money",
            postMoneyCap: cfg?.postMoneyCap ?? 20_000_000,
            preMoneyCap: cfg?.preMoneyCap ?? 16_000_000,
            preMoneyDiscount: cfg?.preMoneyDiscount ?? 0,
            discount: cfg?.discount ?? 0.2,
            connectedConversionIndex: connectedConversionId != null
              ? (moduleIdToIndex.get(connectedConversionId) ?? null)
              : null,
          },
          inputs: { investors },
        };
      }

      case "conversion": {
        const connectedRoundId = cfg?.connectedRoundId as string | null;
        return {
          type: "conversion",
          settings: {
            conversionSource: cfg?.conversionSource ?? "manual",
            connectedRoundIndex: connectedRoundId != null
              ? (moduleIdToIndex.get(connectedRoundId) ?? null)
              : null,
            manualPreMoney: cfg?.manualPreMoney ?? 10_000_000,
            roundConversionPrice: cfg?.roundConversionPrice ?? false,
            conversionPriceDecimals: cfg?.conversionPriceDecimals ?? 4,
          },
        };
      }

      case "totals":
      default:
        return { type: mod.type };
    }
  });

  return JSON.stringify({ version: 1, modules: serializedModules }, null, pretty ? 2 : undefined);
}

// ── Deserialization ────────────────────────────────────────────────────────────

export function deserializeModules(json: string): CanvasModule[] {
  const data = JSON.parse(json) as { version: number; modules: unknown[] };
  if (data.version !== 1) throw new Error(`Unsupported file version: ${data.version}`);
  if (!Array.isArray(data.modules) || data.modules.length === 0) {
    throw new Error("File contains no modules");
  }

  const saved = data.modules as Array<Record<string, unknown>>;

  // Build index → moduleId mapping
  const indexToId: string[] = saved.map((_, i) =>
    i === 0 ? SHAREHOLDER_MODULE_ID : nextId()
  );

  // Reconstruct shareholder LineItems first, building label → lineItemId map
  const labelToId = new Map<string, string>();
  const shareholderSaved = saved[0];
  const shareholderInputs = (shareholderSaved?.inputs ?? {}) as Record<string, unknown>;
  const sharesMap = (shareholderInputs.shares ?? {}) as Record<string, number>;
  const optionsMap = (shareholderInputs.options ?? {}) as Record<string, number>;

  const shareholderLineItems = Object.entries(sharesMap).map(([label, change]) => {
    const li = createLineItem("shares", label, 0, num(change));
    labelToId.set(label, li.id);
    return li;
  });
  const esopLineItems = Object.entries(optionsMap).map(([label, change]) => {
    const li = createLineItem("esop", label, 0, num(change));
    labelToId.set(label, li.id);
    return li;
  });

  // Build each module
  const modules: CanvasModule[] = saved.map((entry, i) => {
    const type = str(entry.type) as ModuleTypeId;
    const id = indexToId[i];
    const settings = (entry.settings ?? {}) as Record<string, unknown>;
    const inputs = (entry.inputs ?? {}) as Record<string, unknown>;

    const base = getDefaultConfig(type) as Record<string, unknown>;

    switch (type) {
      case "shareholder": {
        return {
          id,
          type,
          config: {
            ...base,
            shareholders: shareholderLineItems,
            esopPrograms: esopLineItems,
          },
        };
      }

      case "priced-round": {
        const rows = (inputs.rows ?? {}) as Record<string, { proRata: boolean; lead?: boolean; targetInvestment: number }>;
        const rowConfigs = Object.entries(rows).map(([label, row]) => ({
          id: labelToId.get(label) ?? label,
          proRata: bool(row.proRata),
          lead: bool(row.lead),
          targetInvestment: num(row.targetInvestment),
        }));
        // Files saved before the pro-rata toggle existed: keep "on top" behaviour if any row used pro-rata.
        const legacyProRata = typeof settings.proRataEnabled !== "boolean" && rowConfigs.some((r) => r.proRata);
        return {
          id,
          type,
          config: {
            ...base,
            valuationMode: str(settings.valuationMode, "target-pre-money"),
            targetPreMoney: num(settings.targetPreMoney, 5_000_000),
            targetPostMoney: num(settings.targetPostMoney, 6_000_000),
            targetDilution: num(settings.targetDilution, 0.2),
            shareDecimals: num(settings.shareDecimals, 2),
            // Null: not picked yet. Older files without a value had another default.
            proRataBase: settings.proRataBase === null ? null : str(settings.proRataBase, "non-fully-diluted"),
            proRataEnabled: legacyProRata || bool(settings.proRataEnabled),
            proRataMode: legacyProRata ? "on-top" : str(settings.proRataMode, "target-size"),
            targetRoundSize: num(settings.targetRoundSize, 1_000_000),
            rowConfigs,
          },
        };
      }

      case "options-pool": {
        const mode = str(settings.mode, "manual");
        const savedTargets = (settings.autoTargets ?? []) as Array<{
          esopLabel: string;
          targetFdPct: number;
          connectedModuleIndex: number | null;
        }>;
        const autoTargets = savedTargets.map((t) => ({
          esopProgramId: labelToId.get(t.esopLabel) ?? t.esopLabel,
          targetFdPct: num(t.targetFdPct),
          connectedModuleId: t.connectedModuleIndex != null ? (indexToId[t.connectedModuleIndex] ?? null) : null,
        }));

        // Programs missing here are recalculated, or had nothing added
        const optionInputs = (inputs.options ?? {}) as Record<string, number>;
        const restoredEsop = esopLineItems.map((li) => {
          const change = num(optionInputs[li.label], 0);
          return { ...li, change, outputTotal: li.inputTotal + change };
        });

        return {
          id,
          type,
          config: {
            ...base,
            mode,
            autoTargets,
            esopPrograms: restoredEsop,
          },
        };
      }

      case "stock-split": {
        return {
          id,
          type,
          config: {
            ...base,
            ratio: num(settings.ratio, 2),
          },
        };
      }

      case "convertible": {
        const investorsMap = (inputs.investors ?? {}) as Record<string, number>;
        const investorConfigs = Object.entries(investorsMap).map(([label, investment]) => ({
          id: labelToId.get(label) ?? label,
          investment: num(investment),
        }));
        const convIdx = settings.connectedConversionIndex;
        return {
          id,
          type,
          config: {
            ...base,
            capType: str(settings.capType, "post-money"),
            capValue: num(settings.capValue, 10_000_000),
            discount: num(settings.discount, 0.2),
            hasInterest: bool(settings.hasInterest),
            interestRate: num(settings.interestRate, 0.05),
            daysToConversion: num(settings.daysToConversion, 365),
            hasFloor: bool(settings.hasFloor),
            floorValue: num(settings.floorValue, 1_000_000),
            connectedConversionId: typeof convIdx === "number" ? (indexToId[convIdx] ?? null) : null,
            investorConfigs,
          },
        };
      }

      case "safe": {
        const investorsMap = (inputs.investors ?? {}) as Record<string, number>;
        const investorConfigs = Object.entries(investorsMap).map(([label, investment]) => ({
          id: labelToId.get(label) ?? label,
          investment: num(investment),
        }));
        const convIdx = settings.connectedConversionIndex;
        const safeType = str(settings.safeType);
        return {
          id,
          type,
          config: {
            ...base,
            safeType: SAFE_TYPES.find((t) => t === safeType) ?? "post-money",
            postMoneyCap: num(settings.postMoneyCap, 20_000_000),
            preMoneyCap: num(settings.preMoneyCap, 16_000_000),
            preMoneyDiscount: num(settings.preMoneyDiscount),
            discount: num(settings.discount, 0.2),
            connectedConversionId: typeof convIdx === "number" ? (indexToId[convIdx] ?? null) : null,
            investorConfigs,
          },
        };
      }

      case "conversion": {
        const roundIdx = settings.connectedRoundIndex;
        return {
          id,
          type,
          config: {
            ...base,
            conversionSource: str(settings.conversionSource, "manual"),
            connectedRoundId: typeof roundIdx === "number" ? (indexToId[roundIdx] ?? null) : null,
            manualPreMoney: num(settings.manualPreMoney, 10_000_000),
            roundConversionPrice: bool(settings.roundConversionPrice),
            conversionPriceDecimals: Math.min(10, Math.max(0, Math.round(num(settings.conversionPriceDecimals, 4)))),
            conversionResults: {},
          },
        };
      }

      case "totals":
      default:
        return { id, type, config: base };
    }
  });

  return modules;
}
