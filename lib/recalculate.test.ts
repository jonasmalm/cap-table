import { describe, expect, it } from "vitest";
import type { CanvasModule, ConvertibleCalcResults, LineItem, ModuleConfig, ModuleTypeId, OptionsPoolAutoTarget } from "@/types/modules";
import { getDefaultConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { computeRawAutoChange } from "@/components/modules/OptionsPoolModule";
import { computePricedRound, normalizePricedConfig, sumTargetInvestments } from "@/components/modules/PricedRoundModule";
import { recalculate } from "@/lib/recalculate";
import { getSideLetterShares } from "@/lib/sideLetter";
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

const safe = (investor: string, investment: number, config: ModuleConfig, id = `safe-${investor}`) =>
  mod("safe", id, { investorConfigs: [{ id: investor, investment }], connectedConversionId: "conversion", ...config });

const conversion = (id = "conversion", roundId = "round") =>
  mod("conversion", id, { conversionSource: "priced-round", connectedRoundId: roundId });

const split = (ratio: number, id = "split") => mod("stock-split", id, { ratio });

/** New Options with a typed number of Unissued options. */
const typedPool = (unissued: number, id = "typed") =>
  mod("options-pool", id, { esopPrograms: [row("esop", "Unissued", unissued)] });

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
/** The round's messages, as the module shows them. */
const messages = (modules: CanvasModule[], id = "round") => {
  const index = modules.findIndex((m) => m.id === id);
  const { shareholders = [], esopPrograms = [] } = modules[index - 1].config!;
  const { error, warning } = computePricedRound(shareholders, esopPrograms, normalizePricedConfig(modules[index]), getSideLetterShares(id, modules));
  return { error, warning };
};
const statuses = (modules: CanvasModule[], id = "conversion") =>
  Object.values(get(modules, id).config!.conversionResults as Record<string, ConvertibleCalcResults>).map((c) => c.status);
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
});

describe("a stock split between a conversion and its round", () => {
  const table = (before: CanvasModule[], between: CanvasModule[], conversionConfig: ModuleConfig = {}) => [
    base(),
    ...before,
    convertible("A", 200_000, { capType: "post-money", capValue: 4_000_000, discount: 0 }),
    convertible("B", 800_000, { capType: "uncapped", discount: 0.2 }),
    ...edit([conversion()], "conversion", conversionConfig),
    ...between,
    pool({ Unissued: 0.2 }),
    round(3_700_000, 2_000_000, 6),
  ];

  it.each([
    { name: "one split", splits: [split(10)], config: {} },
    { name: "two splits", splits: [split(2), split(5, "split2")], config: {} },
    { name: "a rounded conversion price", splits: [split(10)], config: { roundConversionPrice: true, conversionPriceDecimals: 6 } },
  ])("gives the same ownership as a split first, with $name", ({ splits, config }) => {
    const after = solve(table([], splits, config));
    const first = solve(table([split(10)], [], config));
    expect(price(after)).toBe(0.013738);
    expect(price(after)).toBe(price(first));
    expect(get(after, "round").config!.unsolved).toBeUndefined();
    for (const label of ["Founders", "A", "B", "C", "Unissued"]) {
      expect(fraction(after, "round", label)).toBeCloseTo(fraction(first, "round", label), 4);
    }
  });
});

describe("impossible rounds", () => {
  const withPreMoney = (preMoney: number, decimals = 4) => edit(reported(decimals), "round", { targetPreMoney: preMoney });

  it.each([2, 4, 6])("are not calculated, with %i decimals", (decimals) => {
    const result = solve(withPreMoney(1_050_000, decimals));
    const { required, preMoney } = get(result, "round").config!.impossible as { required: number; preMoney: number };
    expect(required).toBeCloseTo(1_810_000, 4);
    expect(preMoney).toBe(1_050_000);
    expect(messages(result).error).toBe(
      "This round is not possible: convertibles and option pool need at least $1,810,000 of the $1,050,000 pre-money."
    );
    expect(price(result)).toBe(0);
    expect(added(result, "Unissued")).toBe(0);
    expect(rows(result, "round").map((r) => r.outputTotal)).toEqual(rows(result, "mod-initial-shareholder").map((r) => r.outputTotal));
    expect(statuses(result)).toEqual(["error", "error"]);
  });

  it("are found close to the limit, and cleared by a higher pre-money", () => {
    // $1.2m of convertibles + 20% of the post-money is the whole pre-money at $2m
    const result = solve(withPreMoney(1_990_000));
    expect(get(result, "round").config!.impossible).toBeDefined();

    const raised = solve(edit(result, "round", { targetPreMoney: 3_700_000 }));
    expect(get(raised, "round").config!.impossible).toBeUndefined();
    expect(messages(raised)).toEqual({ error: undefined, warning: undefined });
    expect(raised).toEqual(solve(reported(4)));
  });

  it("include those where a post-money cap takes too much", () => {
    const table = (investment: number) => [
      base(),
      convertible("A", investment, { capType: "post-money", capValue: 4_000_000, discount: 0 }),
      convertible("B", 400_000, { capType: "uncapped", discount: 0.2 }),
      conversion(),
      round(10_000_000, 2_000_000, 4),
    ];
    // 97.5% of the company + $0.5m of $10m
    expect(get(solve(table(3_900_000)), "round").config!.impossible).toEqual({ required: 10_250_000, preMoney: 10_000_000 });
    const possible = solve(table(3_000_000));
    expect(get(possible, "round").config!.impossible).toBeUndefined();
    expect(price(possible)).toBeGreaterThan(0);
  });

  it("count a program with two targets once", () => {
    const result = solve([base(), pool({ Unissued: 0.45 }), pool({ Unissued: 0.45 }, "pool2"), round(5_000_000, 2_000_000, 4)]);
    expect(get(result, "round").config!.impossible).toBeUndefined();
    expect(fraction(result, "round", "Unissued")).toBeCloseTo(0.45, 6);
  });

  it("count a pool linked to Totals or a split after the round", () => {
    const table = [base(), pool({ Unissued: 0.8 }, "pool", "totals"), round(1_000_000, 1_000_000, 4), split(10), mod("totals", "totals", {})];
    const result = solve(table);
    expect(get(result, "round").config!.impossible).toEqual({ required: 1_600_000, preMoney: 1_000_000 });
    expect(added(result, "Unissued")).toBe(0);
  });

  it("leave out convertibles with a floor", () => {
    const result = solve([
      base(),
      convertible("B", 2_000_000, { capType: "uncapped", discount: 0.2, hasFloor: true, floorValue: 5_000_000 }),
      conversion(),
      round(1_000_000, 2_000_000, 4),
    ]);
    expect(get(result, "round").config!.impossible).toBeUndefined();
    expect(price(result)).toBe(0.0714);
  });

  it("use the pre-money that follows from a target dilution", () => {
    const table = (targetDilution: number) =>
      edit(reported(4), "round", { valuationMode: "target-dilution", targetDilution });
    // $2m for 60%: $1.33m pre-money
    expect(get(solve(table(0.6)), "round").config!.impossible).toBeDefined();
    expect(get(solve(table(0.2)), "round").config!.impossible).toBeUndefined();
  });

  it("also apply to a manual valuation", () => {
    const table = (manualPreMoney: number) => [
      base(),
      convertible("B", 800_000, { capType: "uncapped", discount: 0.2 }),
      mod("conversion", "conversion", { conversionSource: "manual", manualPreMoney }),
    ];
    const blocked = solve(table(900_000));
    expect(shares(blocked, "conversion", "B")).toBe(0);
    const [result] = Object.values(get(blocked, "conversion").config!.conversionResults as Record<string, ConvertibleCalcResults>);
    expect(result.status).toBe("error");
    expect(result.statusMessage).toBe(
      "This conversion is not possible: convertibles need at least $1,000,000 of the $900,000 pre-money."
    );

    const possible = solve(table(2_000_000));
    expect(statuses(possible)).toEqual(["ok"]);
    expect(fraction(possible, "conversion", "B")).toBeCloseTo(0.5, 6);
  });
});

describe("a manual valuation", () => {
  it.each([[[1_000_000]], [[500_000, 300_000, 200_000]]])("gives an exact price, also when shares are rounded down: %j", (amounts) => {
    const investorConfigs = amounts.map((investment, i) => ({ id: ["A", "B", "C"][i], investment }));
    const result = solve([
      base(),
      mod("safe", "safe", { safeType: "discount", discount: 0.2, connectedConversionId: "conversion", investorConfigs }),
      mod("conversion", "conversion", { conversionSource: "manual", manualPreMoney: 10_000_000 }),
    ]);
    const { roundSharePrice, conversionPrice, impliedPreMoney } =
      (get(result, "conversion").config!.conversionResults as Record<string, ConvertibleCalcResults>).safe;
    // $1m at 20% discount is worth $1.25m, which leaves $8.75m for 10m shares
    expect(roundSharePrice).toBeCloseTo(0.875, 10);
    expect(conversionPrice).toBeCloseTo(0.7, 10);
    expect(impliedPreMoney).toBeCloseTo(7_000_000, 3);
  });
});

describe("a post-money valuation", () => {
  const post = (targetPostMoney: number): ModuleConfig => ({ valuationMode: "target-post-money", targetPostMoney });
  const typed: ModuleConfig = {
    proRataEnabled: false,
    rowConfigs: [{ id: "A", lead: false, proRata: false, targetInvestment: 1_000_000 }],
  };
  const onTop: ModuleConfig = {
    proRataMode: "on-top",
    proRataBase: "fully-diluted",
    rowConfigs: [
      { id: "Founders", lead: false, proRata: true, targetInvestment: 0 },
      { id: "A", lead: false, proRata: false, targetInvestment: 10_000 },
    ],
  };

  it.each([
    { name: "typed amounts", config: typed, invested: 1_000_000 },
    { name: "a target size", config: {}, invested: 1_000_000 },
    // Founders own 99%, so they put in 99 times what A does
    { name: "pro-rata on top", config: onTop, invested: 1_000_000 },
  ])("is the pre-money plus the investment, with $name", ({ config, invested }) => {
    const table = (valuation: ModuleConfig) =>
      solve([base(), edit([round(5_000_000, 1_000_000, 4)], "round", { ...config, ...valuation })[0]]);
    const result = table(post(5_000_000 + invested));
    expect(price(result)).toBe(0.5);
    expect(rows(result, "round")).toEqual(rows(table({}), "round"));
  });

  it("settles with a conversion and an automatic pool", () => {
    const result = solve(edit(reported(4), "round", post(5_700_000)));
    expect(rows(result, "round")).toEqual(rows(solve(reported(4)), "round"));
  });

  it("is an error unless higher than the investment", () => {
    for (const value of [2_000_000, 1_500_000]) {
      const result = solve(edit(reported(4), "round", post(value)));
      expect(messages(result).error).toBe("The post-money must be higher than the amount invested.");
      expect(shares(result, "round", "C")).toBe(0);
    }
  });

  it("can be too low for the convertibles and the pool", () => {
    expect(get(solve(edit(reported(4), "round", post(3_300_000))), "round").config!.impossible).toBeDefined();
  });

  it("is saved, and older files get the default", () => {
    const json = serializeModules([base(), edit([round(5_000_000, 1_000_000, 2)], "round", post(7_000_000))[0]]);
    expect(deserializeModules(json)[1].config).toMatchObject(post(7_000_000));
    const old = json.replace(/"targetPostMoney": \d+,\s*/, "");
    expect(old).not.toBe(json);
    expect(deserializeModules(old)[1].config!.targetPostMoney).toBe(6_000_000);
  });
});

describe("the sum of typed investments", () => {
  it("leaves out removed shareholders", () => {
    const cfg = normalizePricedConfig(mod("priced-round", "round", {
      rowConfigs: [["A", 500_000], ["B", 250_000], ["Removed", 100_000]].map(([id, targetInvestment]) => ({
        id, targetInvestment, lead: false, proRata: false,
      })),
    }));
    expect(sumTargetInvestments(cfg, base().config!.shareholders!)).toBe(750_000);
    expect(sumTargetInvestments({ ...cfg, rowConfigs: [] }, base().config!.shareholders!)).toBe(0);
  });
});

describe("share price rounding", () => {
  // 10m shares and options
  const table = (preMoney: number, decimals: number) => solve([base(), round(preMoney, 1_000_000, decimals)]);

  it("is an error when the price becomes 0", () => {
    const result = table(40_000, 2);
    expect(messages(result).error).toBe("Share price rounds to 0. Use more decimals.");
    expect(shares(result, "round", "C")).toBe(0);
  });

  it("is a warning when it changes the pre-money a lot", () => {
    expect(messages(table(140_000, 2)).warning).toBe(
      "Rounding the share price moves the pre-money from $140,000 to $100,000. Use more decimals."
    );
    // Smallest possible price, 3% off
    expect(messages(table(97_000, 2)).warning).toBeDefined();
    // Same 3% at a higher price
    expect(messages(table(970_000, 1)).warning).toBeDefined();
    expect(messages(table(2_910_000, 1)).warning).toBeUndefined();
  });

  it("is fine when the price is exact", () => {
    expect(messages(table(10_000_000, 0))).toEqual({ error: undefined, warning: undefined });
    expect(price(table(10_000_000, 0))).toBe(1);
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

  it("hits a target linked directly to a stock split", () => {
    const result = solve([base(), pool({ Unissued: 0.1 }, "pool", "split"), split(10)]);
    expect(shares(result, "pool", "Unissued")).toBe(1_100_000);
    expect(shares(result, "split", "Unissued")).toBe(11_000_000);
    expect(fraction(result, "split", "Unissued")).toBeCloseTo(0.1, 6);
  });

  it("makes room for options typed later", () => {
    const result = solve([base(), pool({ Unissued: 0.1 }), typedPool(500_000), round(15_000_000, 5_000_000, 4)]);
    expect(price(result)).toBe(1.3131);
    expect(shares(result, "round", "Unissued")).toBe(1_523_087);

    const withSplit = solve([base(), pool({ Unissued: 0.1 }), typedPool(50_000), split(10), round(15_000_000, 5_000_000, 4)]);
    expect(shares(withSplit, "round", "Unissued")).toBe(15_231_190);
    expect(fraction(withSplit, "round", "Unissued")).toBeCloseTo(0.1, 6);
  });

  it("makes room for options typed in the linked module itself", () => {
    const result = solve([base(), pool({ Unissued: 0.1 }, "pool", "typed"), typedPool(500_000)]);
    expect(shares(result, "typed", "Unissued")).toBe(1_100_000);
  });

  it("lets a later automatic pool top up an earlier one", () => {
    const table = (first: number, second: number) =>
      solve([base(), pool({ Unissued: first }), pool({ Unissued: second }, "pool2"), round(15_000_000, 5_000_000, 4)]);

    const equal = table(0.1, 0.1);
    expect(added(equal, "Unissued")).toBe(1_423_087);
    expect(added(equal, "Unissued", "pool2")).toBe(0);

    const larger = table(0.1, 0.15);
    expect(fraction(larger, "round", "Unissued")).toBeCloseTo(0.15, 6);
    expect(added(larger, "Unissued")).toBeGreaterThan(0);
    expect(added(larger, "Unissued", "pool2")).toBeGreaterThan(0);
  });

  it("gives the same result before and after a conversion without caps", () => {
    const table = (order: CanvasModule[]) =>
      solve([base(), convertible("A", 800_000, { capType: "uncapped", discount: 0.2 }), ...order, round(15_000_000, 5_000_000, 6)]);
    const before = table([pool({ Unissued: 0.1 }), conversion()]);
    const after = table([conversion(), pool({ Unissued: 0.1 })]);
    for (const label of ["Founders", "A", "C", "Unissued"]) {
      expect(fraction(before, "round", label)).toBeCloseTo(fraction(after, "round", label), 6);
    }
    for (const result of [before, after]) {
      const [note] = Object.values(get(result, "conversion").config!.conversionResults as Record<string, ConvertibleCalcResults>);
      expect(note.actualDiscount).toBeCloseTo(0.2, 6);
    }
  });

  it("only dilutes a post-money cap when placed after the conversion, and only if the cap decides", () => {
    const owned = (preMoney: number, order: CanvasModule[]) =>
      fraction(
        solve([
          base(),
          convertible("A", 1_000_000, { capType: "post-money", capValue: 10_000_000, discount: 0 }),
          ...order,
          round(preMoney, preMoney / 4, 6),
        ]),
        "round",
        "A"
      );
    const before = [pool({ Unissued: 0.1 }), conversion()];
    const after = [conversion(), pool({ Unissued: 0.1 })];
    // Cap: 10%, diluted by the round's 20%
    expect(owned(20_000_000, before)).toBeCloseTo(0.08, 4);
    expect(owned(20_000_000, after)).toBeCloseTo(0.0706, 4);
    // Round price: $1m of the $10m post-money, also without a pool
    expect(owned(8_000_000, [conversion()])).toBeCloseTo(0.1, 4);
    expect(owned(8_000_000, before)).toBeCloseTo(0.1, 4);
    expect(owned(8_000_000, after)).toBeCloseTo(0.1, 4);
  });

  it("does not remove options when the target is already exceeded", () => {
    const result = solve([base(), pool({ Unissued: 0.001 }), round(5_000_000, 1_000_000, 2)]);
    expect(added(result, "Unissued")).toBe(0);
  });
});

describe("YC SAFE", () => {
  const seriesA = () => round(15_000_000, 5_000_000, 4);
  const results = (modules: CanvasModule[]) =>
    Object.values(get(modules, "conversion").config!.conversionResults as Record<string, ConvertibleCalcResults>)[0];

  it.each<[string, ModuleConfig, ModuleConfig]>([
    ["post-money", { postMoneyCap: 8_000_000 }, { capType: "post-money", capValue: 8_000_000, discount: 0 }],
    ["discount", { discount: 0.15 }, { capType: "uncapped", discount: 0.15 }],
    ["mfn", {}, { capType: "uncapped", discount: 0 }],
    ["post-money-discount", { postMoneyCap: 8_000_000, discount: 0.15 }, { capType: "post-money", capValue: 8_000_000, discount: 0.15 }],
    ["pre-money", { preMoneyCap: 8_000_000 }, { capType: "pre-money", capValue: 8_000_000, discount: 0 }],
    ["pre-money", { preMoneyCap: 20_000_000, preMoneyDiscount: 0.15 }, { capType: "pre-money", capValue: 20_000_000, discount: 0.15 }],
  ])("converts like the matching convertible: %s", (safeType, config, terms) => {
    // Options before the Conversion, so that the pre-money cap counts them in both
    const table = (instrument: CanvasModule) => solve([base(), instrument, typedPool(500_000), conversion(), seriesA()]);
    const result = table(safe("A", 800_000, { safeType, ...config }));
    expect(statuses(result)).toEqual(["ok"]);
    expect(shares(result, "conversion", "A")).toBeGreaterThan(0);
    expect(rows(result, "round")).toEqual(rows(table(convertible("A", 800_000, terms)), "round"));
  });

  it("with a cap and a discount converts at the lower of the two prices", () => {
    const both = (preMoney: number) =>
      results(solve([
        base(),
        safe("A", 800_000, { safeType: "post-money-discount", postMoneyCap: 8_000_000, discount: 0.2 }),
        conversion(),
        round(preMoney, 1_000_000, 4),
      ]));
    // The cap decides when the round's pre-money is above 8m / 0.8 = 10m
    expect(both(11_000_000)).toMatchObject({ status: "ok", conversionType: "cap" });
    const atDiscount = both(9_000_000);
    expect(atDiscount).toMatchObject({ status: "ok", conversionType: "non-cap" });
    expect(atDiscount.actualDiscount).toBeCloseTo(0.2, 10);
  });

  describe("with a pre-money cap", () => {
    const legacy = (cap = 8_000_000) => safe("A", 800_000, { safeType: "pre-money", preMoneyCap: cap });

    it("counts new options on either side of the Conversion, unlike a Convertible", () => {
      const converted = (instrument: CanvasModule, order: CanvasModule[]) =>
        shares(solve([base(), instrument, ...order, seriesA()]), "conversion", "A");
      const before = [typedPool(2_000_000), conversion()];
      const after = [conversion(), typedPool(2_000_000)];
      // 12m shares and options at 8m
      expect(converted(legacy(), before)).toBe(1_200_000);
      expect(converted(legacy(), after)).toBe(1_200_000);
      const note = convertible("A", 800_000, { capType: "pre-money", capValue: 8_000_000, discount: 0 });
      expect(converted(note, before)).toBe(1_200_000);
      expect(converted(note, after)).toBe(1_000_000);
    });

    it("uses its own discount, and none by default", () => {
      const at = (config: ModuleConfig) =>
        results(solve([
          base(),
          safe("A", 800_000, { safeType: "pre-money", preMoneyCap: 12_000_000, discount: 0.5, ...config }),
          conversion(), typedPool(2_000_000), seriesA(),
        ]));
      expect(at({})).toMatchObject({ status: "ok", conversionType: "cap" });
      expect(at({ preMoneyDiscount: 0.1 })).toMatchObject({ status: "ok", conversionType: "cap" });
      const atDiscount = at({ preMoneyDiscount: 0.3 });
      expect(atDiscount).toMatchObject({ status: "ok", conversionType: "non-cap" });
      expect(atDiscount.actualDiscount).toBeCloseTo(0.3, 10);
    });

    it("reports the cap as its pre-money", () => {
      const result = solve([base(), legacy(), conversion(), typedPool(2_000_000), seriesA()]);
      expect(results(result).conversionType).toBe("cap");
      expect(results(result).impliedPreMoney).toBeCloseTo(8_000_000, 4);
    });

    it("counts options after a stock split as they were before it", () => {
      const result = solve([base(), legacy(), conversion(), split(10), typedPool(20_000_000), seriesA()]);
      expect(shares(result, "conversion", "A")).toBe(1_200_000);
    });

    it("leaves out options that are not between the Conversion and its round", () => {
      const result = solve([base(), legacy(), conversion(), seriesA(), typedPool(2_000_000)]);
      expect(shares(result, "conversion", "A")).toBe(1_000_000);
      const manual = edit([conversion()], "conversion", { conversionSource: "manual", manualPreMoney: 15_000_000 });
      expect(shares(solve([base(), legacy(), ...manual, typedPool(2_000_000)]), "conversion", "A")).toBe(1_000_000);
    });

    it("settles with an automatic pool after the Conversion", () => {
      const result = solve([base(), legacy(), conversion(), pool({ Unissued: 0.2 }), seriesA()]);
      expect(fraction(result, "round", "Unissued")).toBeCloseTo(0.2, 6);
      const capitalization = 10_000_000 + added(result, "Unissued");
      expect(shares(result, "conversion", "A")).toBe(Math.floor((capitalization * 800_000) / 8_000_000));
    });

    it("can make a round impossible together with a pool", () => {
      // The pool is worth 0.5 × 4m = 2m of the 3m pre-money, and the SAFE gets at least a part of that
      const table = (cap: number) => [base(), legacy(cap), conversion(), pool({ Unissued: 0.5 }), round(3_000_000, 1_000_000, 6)];
      const impossible = solve(table(1_600_000));
      expect(messages(impossible).error).toContain("$3,000,000 of the $3,000,000 pre-money");
      const possible = solve(table(1_700_000));
      expect(messages(possible).error).toBeUndefined();
      expect(get(possible, "round").config!.unsolved).toBeUndefined();
      expect(fraction(possible, "round", "Unissued")).toBeCloseTo(0.5, 4);
    });
  });

  it.each(["post-money", "discount", "mfn", "post-money-discount", "pre-money"])("is saved: %s", (safeType) => {
    const config = { safeType, postMoneyCap: 7_000_000, preMoneyCap: 6_000_000, preMoneyDiscount: 0.15, discount: 0.1 };
    const table = solve([base(), safe("A", 800_000, config), conversion(), pool({ Unissued: 0.1 }), seriesA()]);
    const reopened = solve(deserializeModules(serializeModules(table)));
    expect(reopened[1].config).toMatchObject({ ...config, connectedConversionId: reopened[2].id });
    expect(shares(reopened, reopened[2].id, "A")).toBe(shares(table, "conversion", "A"));
    expect(serializeModules(reopened)).toBe(serializeModules(table));
  });
});

describe("pro-rata by the YC side letter", () => {
  const cap = (investor: string, id?: string) =>
    safe(investor, 800_000, { safeType: "post-money", postMoneyCap: 8_000_000 }, id);
  const without = (investor: string, safeType: string) =>
    safe(investor, 500_000, { safeType }, `${safeType}-${investor}`);
  const sideLetterRound = (proRata: string[], config: ModuleConfig = {}) =>
    edit([round(15_000_000, 5_000_000, 4, "round", proRata)], "round", { proRataBase: "yc-side-letter", ...config })[0];
  /** What the shareholder invests, as a share of the whole round. */
  const partOfRound = (modules: CanvasModule[], label: string) => {
    const { shareholders = [] } = get(modules, "round").config!;
    return shareholders.find((s) => s.label === label)!.change / shareholders.reduce((s, r) => s + r.change, 0);
  };

  it("leaves out options added after the Conversion, but not before it", () => {
    const table = (order: CanvasModule[]) => solve([base(), cap("A"), ...order, sideLetterRound(["A"])]);
    // The cap gives 10% in both cases
    for (const order of [[conversion(), typedPool(2_000_000)], [typedPool(2_000_000), conversion()]]) {
      expect(partOfRound(table(order), "A")).toBeCloseTo(0.1, 6);
    }
    expect(partOfRound(table([conversion(), pool({ Unissued: 0.2 })]), "A")).toBeCloseTo(0.1, 6);
  });

  it("only counts SAFEs with a post-money cap, but all shares in the capitalization", () => {
    const result = solve([base(), cap("A"), without("A", "mfn"), without("B", "mfn"), without("B", "discount"), without("B", "pre-money"), conversion(), sideLetterRound(["A", "B", "Founders"])]);
    expect(partOfRound(result, "A")).toBeCloseTo(0.1, 6);
    expect(partOfRound(result, "B")).toBe(0);
    expect(partOfRound(result, "Founders")).toBe(0);
  });

  it("leaves out Convertibles, also with a post-money cap", () => {
    const note = convertible("A", 800_000, { capType: "post-money", capValue: 8_000_000, discount: 0 });
    expect(partOfRound(solve([base(), note, conversion(), sideLetterRound(["A"])]), "A")).toBe(0);
  });

  it("counts a SAFE with both a post-money cap and a discount, and is then the default", () => {
    const both = safe("A", 800_000, { safeType: "post-money-discount", postMoneyCap: 8_000_000, discount: 0.2 });
    for (const proRataBase of ["yc-side-letter", null]) {
      const at = (config: ModuleConfig) =>
        partOfRound(solve([base(), both, conversion(), typedPool(2_000_000), sideLetterRound(["A"], { proRataBase, ...config })]), "A");
      expect(at({})).toBeCloseTo(0.1, 6);
      // The discount decides, and gives more shares than the cap
      expect(at({ targetPreMoney: 6_000_000 })).toBeGreaterThan(0.11);
    }
  });

  it("adds up several SAFEs, and leaves out other shares of the investor", () => {
    const table = [base(), cap("A"), cap("A", "second"), cap("Founders", "third"), conversion(), sideLetterRound(["A", "Founders"])];
    const result = solve(table);
    expect(partOfRound(result, "A")).toBeCloseTo(0.2, 6);
    expect(partOfRound(result, "Founders")).toBeCloseTo(0.1, 6);
  });

  it("counts a SAFE that converts at the round price", () => {
    const result = solve([base(), cap("A"), conversion(), sideLetterRound(["A"], { targetPreMoney: 4_000_000 })]);
    // $0.8m of the $4m pre-money
    expect(partOfRound(result, "A")).toBeCloseTo(0.2, 4);
  });

  it("is the same with a stock split in between", () => {
    const table = [base(), cap("A"), conversion(), typedPool(1_000_000), split(10), typedPool(5_000_000, "typed2"), sideLetterRound(["A"])];
    expect(partOfRound(solve(table), "A")).toBeCloseTo(0.1, 6);
  });

  it("also works on top of the round", () => {
    const config = { proRataMode: "on-top", rowConfigs: [
      { id: "C", lead: false, proRata: false, targetInvestment: 4_500_000 },
      { id: "A", lead: false, proRata: true, targetInvestment: 0 },
    ] };
    const result = solve([base(), cap("A"), conversion(), typedPool(2_000_000), sideLetterRound([], config)]);
    expect(partOfRound(result, "A")).toBeCloseTo(0.1, 6);
  });

  it("only covers the round that the SAFE converts in", () => {
    const later = { ...sideLetterRound(["A"]), id: "round2" };
    const result = solve([base(), cap("A"), conversion(), sideLetterRound(["A"]), later]);
    expect(partOfRound(result, "A")).toBeCloseTo(0.1, 6);
    expect(get(result, "round2").config!.shareholders!.find((s) => s.label === "A")!.change).toBe(0);
  });

  describe("while no other base is picked", () => {
    const open = (config: ModuleConfig = {}) => sideLetterRound(["A"], { proRataBase: null, ...config });
    const note = () => convertible("A", 800_000, { capType: "post-money", capValue: 8_000_000, discount: 0 });
    // With the pool after the Conversion: 10% by the side letter, more without options
    const part = (instruments: CanvasModule[], config?: ModuleConfig) =>
      partOfRound(solve([base(), ...instruments, conversion(), typedPool(2_000_000), open(config)]), "A");

    it("is used if a SAFE with a post-money cap converts in the round, also next to others", () => {
      expect(part([cap("A")])).toBeCloseTo(0.1, 6);
      expect(part([cap("A"), without("B", "mfn"), convertible("C", 100_000, {})])).toBeCloseTo(0.1, 6);
    });

    it("is not used otherwise", () => {
      for (const instruments of [[note()], [without("A", "mfn")], [without("A", "pre-money")]]) {
        const explicit = part(instruments, { proRataBase: "non-fully-diluted" });
        expect(explicit).toBeGreaterThan(0);
        expect(part(instruments)).toBe(explicit);
      }
    });

    it("does not replace a picked base", () => {
      expect(part([cap("A")], { proRataBase: "non-fully-diluted" })).toBeGreaterThan(0.1001);
    });

    it("stays open when saved, while older files keep their base", () => {
      const json = serializeModules(solve([base(), cap("A"), conversion(), open()]));
      expect(solve(deserializeModules(json)).at(-1)!.config!.proRataBase).toBeNull();
      const old = JSON.parse(json);
      delete old.modules.at(-1).settings.proRataBase;
      expect(solve(deserializeModules(JSON.stringify(old))).at(-1)!.config!.proRataBase).toBe("non-fully-diluted");
    });
  });

  it("is saved", () => {
    const table = solve([base(), cap("A"), conversion(), sideLetterRound(["A"])]);
    const reopened = solve(deserializeModules(serializeModules(table)));
    expect(reopened.at(-1)!.config!.proRataBase).toBe("yc-side-letter");
    expect(serializeModules(reopened)).toBe(serializeModules(table));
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
