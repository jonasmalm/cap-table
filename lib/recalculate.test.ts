import { describe, expect, it } from "vitest";
import type { CanvasModule, LineItem, ModuleConfig, ModuleTypeId, OptionsPoolAutoTarget } from "@/types/modules";
import { getDefaultConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { computeRawAutoChange } from "@/components/modules/OptionsPoolModule";
import { recalculate } from "@/lib/recalculate";
import { deserializeModules, serializeModules } from "@/lib/serialization";

// ── Building tables ───────────────────────────────────────────────────────────

const row = (type: LineItem["type"], label: string, change: number): LineItem => ({
  id: label, type, label, inputTotal: 0, change, outputTotal: change,
});

/** Founders with 9.9m shares, investors A, B and C with none, and two option programs. */
const base = (): CanvasModule => ({
  id: SHAREHOLDER_MODULE_ID,
  type: "shareholder",
  config: {
    shareholders: [row("shares", "Founders", 9_900_000), row("shares", "A", 0), row("shares", "B", 0), row("shares", "C", 0)],
    esopPrograms: [row("esop", "Unissued", 100_000), row("esop", "Extra", 0)],
  },
});

const mod = (type: ModuleTypeId, id: string, config: ModuleConfig): CanvasModule => ({
  id, type, config: { ...getDefaultConfig(type), ...config },
});

const convertible = (investor: string, investment: number, config: ModuleConfig, conversionId = "conversion") =>
  mod("convertible", `convertible-${investor}`, {
    investorConfigs: [{ id: investor, investment }],
    connectedConversionId: conversionId,
    ...config,
  });

const conversion = (id = "conversion", roundId = "round") =>
  mod("conversion", id, { conversionSource: "priced-round", connectedRoundId: roundId });

const pool = (targets: Record<string, number>, id = "pool", roundId: string | null = "round") =>
  mod("options-pool", id, {
    mode: "automatic",
    autoTargets: Object.entries(targets).map(([esopProgramId, targetFdPct]) => ({
      esopProgramId, targetFdPct, connectedModuleId: roundId,
    })),
  });

const round = (targetPreMoney: number, targetRoundSize: number, shareDecimals: number, id = "round", proRata: string[] = []) =>
  mod("priced-round", id, {
    targetPreMoney, targetRoundSize, shareDecimals,
    proRataEnabled: true,
    proRataMode: "target-size",
    rowConfigs: [
      { id: "C", lead: true, proRata: false, targetInvestment: 0 },
      ...proRata.map((p) => ({ id: p, lead: false, proRata: true, targetInvestment: 0 })),
    ],
  });

// ── Reading results ───────────────────────────────────────────────────────────

const get = (modules: CanvasModule[], id: string) => modules.find((m) => m.id === id)!;
const rows = (modules: CanvasModule[], id: string) => {
  const { shareholders = [], esopPrograms = [] } = get(modules, id).config!;
  return [...shareholders, ...esopPrograms];
};
const shares = (modules: CanvasModule[], id: string, label: string) =>
  rows(modules, id).find((r) => r.label === label)!.outputTotal;
const fraction = (modules: CanvasModule[], id: string, label: string) =>
  shares(modules, id, label) / rows(modules, id).reduce((s, r) => s + r.outputTotal, 0);
const price = (modules: CanvasModule[], id = "round") => get(modules, id).config!.computedSharePrice;
const added = (modules: CanvasModule[], label: string, id = "pool") =>
  get(modules, id).config!.esopPrograms!.find((e) => e.label === label)!.change;

/** Every result is also checked to be stable: recalculating it changes nothing. */
function solve(modules: CanvasModule[]): CanvasModule[] {
  const result = recalculate(modules);
  expect(JSON.stringify(recalculate(result))).toBe(JSON.stringify(result));
  return result;
}

const edit = (modules: CanvasModule[], id: string, config: ModuleConfig) =>
  modules.map((m) => (m.id === id ? { ...m, config: { ...m.config, ...config } } : m));

/** The table that used to recalculate forever. */
const reported = (decimals: number) => [
  base(),
  convertible("A", 200_000, { capType: "post-money", capValue: 4_000_000, discount: 0 }),
  convertible("B", 800_000, { capType: "uncapped", discount: 0.2 }),
  conversion(),
  pool({ Unissued: 0.2 }),
  round(3_700_000, 2_000_000, decimals),
];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("share price, conversion and pool that depend on each other", () => {
  it.each([
    { decimals: 2, expectedPrice: 0.14, unissued: 8_189_286 },
    { decimals: 4, expectedPrice: 0.1374, unissued: 8_297_416 },
  ])("settles with $decimals decimals", ({ decimals, expectedPrice, unissued }) => {
    const result = solve(reported(decimals));
    expect(price(result)).toBe(expectedPrice);
    expect(shares(result, "round", "Unissued")).toBe(unissued);
    expect(fraction(result, "round", "Unissued")).toBeCloseTo(0.2, 6);
    expect(get(result, "round").config!.unsolved).toBeUndefined();
  });

  it("settles with two post-money caps", () => {
    const result = solve([
      base(),
      convertible("A", 200_000, { capType: "post-money", capValue: 4_000_000, discount: 0 }),
      convertible("B", 800_000, { capType: "post-money", capValue: 8_000_000, discount: 0 }),
      conversion(),
      pool({ Unissued: 0.1 }),
      round(15_000_000, 5_000_000, 4),
    ]);
    expect(price(result)).toBe(1.1145);
    expect(shares(result, "round", "A")).toBe(588_235);
    expect(shares(result, "round", "B")).toBe(1_176_470);
    expect(shares(result, "round", "C")).toBe(4_486_316);
    expect(shares(result, "round", "Unissued")).toBe(1_794_558);
  });

  it("does not depend on earlier calculated values", () => {
    const from2 = edit(solve(reported(2)), "round", { shareDecimals: 4 });
    expect(solve(from2)).toEqual(solve(reported(4)));
  });

  it("sizes a pool across Totals and a stock split", () => {
    const result = solve([
      base(),
      pool({ Unissued: 0.2 }),
      mod("totals", "totals", {}),
      mod("stock-split", "split", { ratio: 10 }),
      round(10_000_000, 2_000_000, 4),
    ]);
    expect(fraction(result, "round", "Unissued")).toBeCloseTo(0.2, 6);
    expect(shares(result, "round", "Founders")).toBe(99_000_000);
  });
});

describe("loops", () => {
  it("picks the closest pools when whole shares can't hit every target", () => {
    const result = solve([
      base(),
      convertible("A", 300_000, { capType: "post-money", capValue: 7_000_000, discount: 0.2 }),
      conversion(),
      pool({ Unissued: 0.1 }, "pool", "round2"),
      round(5_000_000, 3_000_000, 2, "round", ["Founders", "A"]),
      pool({ Unissued: 0.15, Extra: 0.05 }, "pool2", "round2"),
      round(30_000_000, 5_000_000, 4, "round2", ["Founders", "A"]),
    ]);
    // One more pass would still move a share between the programs, so this table does loop
    const { autoTargets, esopPrograms } = get(result, "pool2").config!;
    const next = (autoTargets as OptionsPoolAutoTarget[]).map((t) =>
      computeRawAutoChange(t, esopPrograms!, result, "pool2")
    );
    expect(next).not.toEqual([added(result, "Unissued", "pool2"), added(result, "Extra", "pool2")]);

    expect(get(result, "round").config!.unsolved).toBeUndefined();
    expect(price(result)).toBe(0.37);
    expect(fraction(result, "round2", "Unissued")).toBeCloseTo(0.15, 6);
    expect(fraction(result, "round2", "Extra")).toBeCloseTo(0.05, 6);
  });

  it("marks a round as unsolved when the convertibles are worth more than the company", () => {
    const table = [
      base(),
      convertible("B", 2_000_000, { capType: "uncapped", discount: 0.2 }),
      conversion(),
      round(1_000_000, 2_000_000, 4),
    ];
    const result = solve(table);
    expect(get(result, "round").config!.unsolved).toBe(true);

    const raised = solve(edit(result, "round", { targetPreMoney: 10_000_000 }));
    expect(get(raised, "round").config!.unsolved).toBeUndefined();
  });
});

describe("New Options", () => {
  const typed = (modules: CanvasModule[], change: number) =>
    edit(modules, "pool", {
      esopPrograms: [{ ...row("esop", "Unissued", change) }, row("esop", "Extra", 0)],
    });

  it("keeps typed amounts of programs without a linked target", () => {
    const manual = [base(), mod("options-pool", "pool", {}), round(5_000_000, 1_000_000, 2)];
    expect(added(solve(typed(manual, 5_000)), "Unissued")).toBe(5_000);

    const unlinked = [base(), pool({ Unissued: 0.1 }, "pool", null), round(5_000_000, 1_000_000, 2)];
    expect(added(solve(typed(unlinked, 5_000)), "Unissued")).toBe(5_000);

    const deleted = [base(), pool({ Unissued: 0.1 }, "pool", "gone"), round(5_000_000, 1_000_000, 2)];
    expect(added(solve(typed(deleted, 5_000)), "Unissued")).toBe(5_000);
  });

  it("keeps typed amounts next to an automatic program", () => {
    const table = [
      base(),
      edit([pool({ Unissued: 0.1 })], "pool", { esopPrograms: [row("esop", "Extra", 7_000)] })[0],
      round(5_000_000, 1_000_000, 2),
    ];
    const result = solve(table);
    expect(added(result, "Extra")).toBe(7_000);
    expect(fraction(result, "round", "Unissued")).toBeCloseTo(0.1, 6);
  });

  it("starts from the calculated number when switched to manual", () => {
    const automatic = solve(reported(2));
    const manual = solve(edit(automatic, "pool", { mode: "manual" }));
    expect(added(manual, "Unissued")).toBe(added(automatic, "Unissued"));
    expect(added(manual, "Unissued")).toBe(8_089_286);
  });

  it("does not remove options when the target is already exceeded", () => {
    const result = solve([base(), pool({ Unissued: 0.001 }), round(5_000_000, 1_000_000, 2)]);
    expect(added(result, "Unissued")).toBe(0);
  });
});

describe("saving", () => {
  it("keeps typed options and adds no rows after renaming", () => {
    const table = solve([base(), mod("options-pool", "pool", {}), round(5_000_000, 1_000_000, 2)]);
    const withOptions = solve(edit(table, "pool", { esopPrograms: [row("esop", "Unissued", 5_000)] }));
    const rename = (items: LineItem[], from: string, label: string) =>
      items.map((i) => (i.label === from ? { ...i, label } : i));
    const { shareholders, esopPrograms } = withOptions[0].config!;
    const renamed = solve(
      edit(withOptions, SHAREHOLDER_MODULE_ID, {
        shareholders: rename(shareholders!, "Founders", "Team"),
        esopPrograms: rename(esopPrograms!, "Unissued", "Pool 2026"),
      })
    );

    const json = serializeModules(renamed);
    const reopened = solve(deserializeModules(json));
    expect(rows(reopened, SHAREHOLDER_MODULE_ID).map((r) => r.label)).toEqual(["Team", "A", "B", "C", "Pool 2026", "Extra"]);
    expect(added(reopened, "Pool 2026", reopened[1].id)).toBe(5_000);
    expect(serializeModules(reopened)).toBe(json);
  });

  it("gives the same file before and after recalculating, so opening isn't an unsaved change", () => {
    const loaded = deserializeModules(serializeModules(solve(reported(4))));
    expect(serializeModules(recalculate(loaded))).toBe(serializeModules(loaded));
  });
});
