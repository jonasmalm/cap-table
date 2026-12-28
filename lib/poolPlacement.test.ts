import { describe, expect, it } from "vitest";
import type { CanvasModule, ModuleConfig, ModuleTypeId } from "@/types/modules";
import { getDefaultConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { createExampleModules, fillTour, TOUR_STEPS } from "@/lib/exampleTour";
import { isPoolMisplaced } from "@/lib/poolPlacement";
import { recalculate } from "@/lib/recalculate";

const mod = (type: ModuleTypeId, id: string, config: ModuleConfig = {}): CanvasModule => ({
  id, type, config: { ...getDefaultConfig(type), ...config },
});

const esop = (change: number) => ({ id: "ESOP", type: "esop" as const, label: "ESOP", inputTotal: 0, change, outputTotal: change });

const base: CanvasModule = {
  id: SHAREHOLDER_MODULE_ID,
  type: "shareholder",
  config: {
    shareholders: ["Founders", "A"].map((label, i) => {
      const change = i === 0 ? 900_000 : 0;
      return { id: label, type: "shares", label, inputTotal: 0, change, outputTotal: change };
    }),
    esopPrograms: [esop(10_000)],
  },
};

const note = (capType: string, config: ModuleConfig = {}) =>
  mod("convertible", `note-${capType}`, {
    capType, connectedConversionId: "conversion", investorConfigs: [{ id: "A", investment: 100_000 }], ...config,
  });
const conversion = (config: ModuleConfig = {}) =>
  mod("conversion", "conversion", { conversionSource: "priced-round", connectedRoundId: "round", ...config });
const automatic = (targetFdPct = 0.1) =>
  mod("options-pool", "pool", { mode: "automatic", autoTargets: [{ esopProgramId: "ESOP", targetFdPct, connectedModuleId: "round" }] });
const manual = (options = 5_000) => mod("options-pool", "pool", { esopPrograms: [esop(options)] });
const round = () => mod("priced-round", "round", { rowConfigs: [{ id: "Founders", proRata: false, lead: false, targetInvestment: 1_000_000 }] });

const check = (...modules: CanvasModule[]) => {
  const table = recalculate([base, ...modules]);
  return isPoolMisplaced(table.find((m) => m.type === "options-pool")!, table);
};

describe.each([
  { mode: "automatic", pool: automatic() },
  { mode: "manual", pool: manual() },
])("New Options in $mode mode", ({ pool }) => {
  it.each(["post-money", "pre-money"])("is misplaced between a convertible with a %s cap and its Conversion", (capType) => {
    expect(check(note(capType), pool, conversion(), round())).toBe(true);
    expect(check(note(capType), conversion(), pool, round())).toBe(false);
    expect(check(pool, note(capType), conversion(), round())).toBe(false);
  });

  it("is misplaced between an uncapped convertible with a floor and its Conversion", () => {
    const floor = note("uncapped", { hasFloor: true, floorValue: 1_000_000 });
    expect(check(floor, pool, conversion(), round())).toBe(true);
    expect(check(floor, conversion(), pool, round())).toBe(false);
  });

  it("is misplaced between a YC SAFE and its Conversion only with a post-money cap", () => {
    const safe = (safeType: string) =>
      mod("safe", "safe", { safeType, connectedConversionId: "conversion", investorConfigs: [{ id: "A", investment: 100_000 }] });
    for (const safeType of ["post-money", "post-money-discount"]) {
      expect(check(safe(safeType), pool, conversion(), round())).toBe(true);
      expect(check(safe(safeType), conversion(), pool, round())).toBe(false);
    }
    for (const safeType of ["discount", "mfn", "pre-money"]) {
      expect(check(safe(safeType), pool, conversion(), round())).toBe(false);
      expect(check(safe(safeType), conversion(), pool, round())).toBe(false);
    }
  });

  it("can be anywhere without a cap or floor", () => {
    expect(check(note("uncapped"), pool, conversion(), round())).toBe(false);
    expect(check(note("uncapped"), conversion(), pool, round())).toBe(false);
  });

  it("is misplaced if one of several convertibles has a cap", () => {
    expect(check(note("uncapped"), note("pre-money"), pool, conversion(), round())).toBe(true);
  });

  it("is also checked for a Conversion with a manual valuation", () => {
    expect(check(note("pre-money"), pool, conversion({ conversionSource: "manual" }), round())).toBe(true);
  });

  it.each<[string, ModuleConfig]>([
    ["no link to the Conversion", { connectedConversionId: null }],
    ["no cap value", { capValue: 0 }],
    ["no floor value", { capType: "uncapped", hasFloor: true, floorValue: 0 }],
    ["the floor turned off", { capType: "uncapped", hasFloor: false, floorValue: 1_000_000 }],
    ["no investment", { investorConfigs: [] }],
    ["only a deleted investor", { investorConfigs: [{ id: "gone", investment: 100_000 }] }],
  ])("is fine next to a convertible with %s", (_, config) => {
    expect(check(note("pre-money", config), pool, conversion(), round())).toBe(false);
  });
});

describe("New Options", () => {
  it("is fine anywhere while it adds no options", () => {
    expect(check(note("pre-money"), manual(0), conversion(), round())).toBe(false);
    expect(check(note("pre-money"), automatic(0.001), conversion(), round())).toBe(false);
  });

  it("is in the right place in the guided example", () => {
    const filled = TOUR_STEPS.slice(0, -1).reduce((modules, _, step) => fillTour(modules, step), createExampleModules());
    const table = recalculate(filled);
    const pool = table.find((m) => m.type === "options-pool")!;
    expect(pool.config!.esopPrograms!.some((e) => e.change > 0)).toBe(true);
    expect(isPoolMisplaced(pool, table)).toBe(false);
  });
});
