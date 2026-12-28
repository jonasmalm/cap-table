/**
 * The worked examples in Appendix II of YC's Safe User Guide.
 *
 * The fixture has the numbers as printed, and the rounding rules that reproduce them. Known quirks:
 * - "Other new investors" get what is left of the round's rounded total. The app rounds each investor
 *   down, so they get up to 2 shares fewer here.
 * - Some percentages are adjusted so that the columns sum to 100%.
 * - In Example 2, only the old SAFE's price is rounded to 4 decimals. This is likely a slip in the guide,
 *   and not a term of the agreement, so the app doesn't do it by itself. A Conversion rounds all prices or
 *   none, so the exact numbers take one Conversion per SAFE. With one that doesn't round, investor A gets
 *   a few more shares. The fixture has the unrounded numbers too.
 * - The text on p. 26 gives the Example 2 Series A price as $1.1144. The calculation uses $1.1115.
 */
import { describe, expect, it } from "vitest";
import type { CanvasModule, ConvertibleCalcResults, LineItem, ModuleConfig, ModuleTypeId } from "@/types/modules";
import { getDefaultConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { recalculate } from "@/lib/recalculate";
import guide from "@/lib/fixtures/yc-safe-guide.json";

// ── Reading the fixture ───────────────────────────────────────────────────────

interface Holding {
  shares: number;
  outstanding_pct?: number;
  fully_diluted_pct: number;
}

interface CapTable {
  holders: Record<string, Holding>;
  options_available: Holding;
  total_fully_diluted: number;
}

interface Safe {
  purchase_amount: number;
  valuation_cap: number;
  cap_type: "post_money" | "pre_money";
}

interface Financing {
  inputs: {
    cap_table: { founders_common: number; options_outstanding: number; promised_options: number; options_available: number };
    safes: { investor_a: Safe; investor_b: Safe };
    round: { pre_money_valuation: number; new_money: number; lead_investor_c_amount: number; option_pool_increase: number };
  };
  expected: {
    round_price: number;
    investor_a: { converts_at: string };
    investor_b: { converts_at: string };
    investor_b_pro_rata: { pct_used: number; shares: number };
    cap_table_after_safe_conversion: CapTable;
    cap_table_after_round: CapTable;
  };
  full_precision_reference?: { investor_a_conversion_shares: number };
}

const financing = (id: string) => guide.cases.find((c) => c.id === id) as unknown as Financing;

// ── Building the table ────────────────────────────────────────────────────────

/** Rows use the fixture's names as ids. */
const row = (type: LineItem["type"], id: string, change: number): LineItem => ({
  id, type, label: id, inputTotal: 0, change, outputTotal: change,
});

const mod = (type: ModuleTypeId, id: string, config: ModuleConfig): CanvasModule => ({
  id, type, config: { ...getDefaultConfig(type), ...config },
});

const safe = (investor: string, { purchase_amount, valuation_cap, cap_type }: Safe, conversionId = "conversion") =>
  mod("safe", `safe-${investor}`, {
    ...(cap_type === "post_money"
      ? { safeType: "post-money", postMoneyCap: valuation_cap }
      : { safeType: "pre-money", preMoneyCap: valuation_cap }),
    investorConfigs: [{ id: investor, investment: purchase_amount }],
    connectedConversionId: conversionId,
  });

/** The guide's own, rounded pool increase. */
const typedPool = ({ inputs }: Financing) =>
  mod("options-pool", "pool", { esopPrograms: [row("esop", "options_available", inputs.round.option_pool_increase)] });

/** 10% available after the round, which the guide's increase is rounded from. */
const automaticPool = () =>
  mod("options-pool", "pool", {
    mode: "automatic",
    autoTargets: [{ esopProgramId: "options_available", targetFdPct: 0.1, connectedModuleId: "round" }],
  });

/**
 * `sideLetter`: B's pro rata is calculated, and not the guide's amount typed in.
 * `roundA`: A's SAFE has its own Conversion, which rounds its price to 4 decimals.
 */
function solve({ inputs, expected }: Financing, pool: CanvasModule, { sideLetter = false, roundA = false } = {}): CanvasModule[] {
  const { cap_table: before, safes, round } = inputs;
  const proRata = Math.round(round.new_money * expected.investor_b_pro_rata.pct_used) / 100;
  return recalculate([
    {
      id: SHAREHOLDER_MODULE_ID,
      type: "shareholder",
      config: {
        shareholders: [
          row("shares", "founders", before.founders_common),
          ...["investor_a", "investor_b", "investor_c", "other_new_investors"].map((id) => row("shares", id, 0)),
        ],
        esopPrograms: [
          row("esop", "options_outstanding", before.options_outstanding),
          row("esop", "promised_options", before.promised_options),
          row("esop", "options_available", before.options_available),
        ],
      },
    },
    safe("investor_a", safes.investor_a, roundA ? "conversion-a" : "conversion"),
    safe("investor_b", safes.investor_b),
    ...(roundA ? [mod("conversion", "conversion-a", { conversionSource: "priced-round", connectedRoundId: "round", roundConversionPrice: true, conversionPriceDecimals: 4 })] : []),
    mod("conversion", "conversion", { conversionSource: "priced-round", connectedRoundId: "round" }),
    pool,
    mod("priced-round", "round", {
      targetPreMoney: round.pre_money_valuation,
      shareDecimals: 4,
      proRataEnabled: sideLetter,
      proRataBase: "yc-side-letter",
      targetRoundSize: round.new_money,
      rowConfigs: [
        { id: "investor_b", proRata: true, targetInvestment: proRata },
        { id: "investor_c", targetInvestment: round.lead_investor_c_amount },
        { id: "other_new_investors", lead: true, targetInvestment: round.new_money - round.lead_investor_c_amount - proRata },
      ],
    }),
  ]);
}

// ── Comparing with the guide ──────────────────────────────────────────────────

const configOf = (modules: CanvasModule[], id: string) => modules.find((m) => m.id === id)!.config!;

function sharesAfter(modules: CanvasModule[], id: string): Record<string, number> {
  const { shareholders = [], esopPrograms = [] } = configOf(modules, id);
  return Object.fromEntries([...shareholders, ...esopPrograms].map((r) => [r.id, r.outputTotal]));
}

const sum = (shares: Record<string, number>) => Object.values(shares).reduce((s, n) => s + n, 0);

function expectWithin(actual: number, expected: number, tolerance: number, what: string) {
  expect(Math.abs(actual - expected), `${what}: ${actual}, guide: ${expected}`).toBeLessThanOrEqual(tolerance);
}

function expectShares(shares: Record<string, number>, guideTable: CapTable) {
  const { other_new_investors: other, ...holders } = guideTable.holders;
  for (const [id, { shares: expected }] of Object.entries({ ...holders, options_available: guideTable.options_available })) {
    expect(shares[id], id).toBe(expected);
  }
  if (other) expectWithin(shares.other_new_investors, other.shares, 2, "other_new_investors");
  expectWithin(sum(shares), guideTable.total_fully_diluted, other ? 2 : 0, "total");
}

function expectPercentages(shares: Record<string, number>, guideTable: CapTable) {
  const total = sum(shares);
  // As in the guide: everything but the available options
  const outstanding = total - shares.options_available;
  for (const [id, holding] of Object.entries({ ...guideTable.holders, options_available: guideTable.options_available })) {
    expectWithin((shares[id] / total) * 100, holding.fully_diluted_pct, 0.02, `${id}, fully diluted %`);
    if (holding.outstanding_pct !== undefined) {
      expectWithin((shares[id] / outstanding) * 100, holding.outstanding_pct, 0.02, `${id}, outstanding %`);
    }
  }
}

function expectConversionTypes(modules: CanvasModule[], { expected }: Financing) {
  const results = configOf(modules, "conversion").conversionResults as Record<string, ConvertibleCalcResults>;
  for (const investor of ["investor_a", "investor_b"] as const) {
    const { status, conversionType } = results[`safe-${investor}`];
    expect(status, investor).toBe("ok");
    expect(conversionType, investor).toBe(expected[investor].converts_at === "safe_price" ? "cap" : "non-cap");
  }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("YC Safe User Guide, Example 1: two post-money SAFEs", () => {
  describe.each([
    { name: "Series A, both convert at the cap", id: "ex1_series_a" },
    { name: "Series Seed, one converts at the round price", id: "ex1_series_seed" },
  ])("$name", ({ id }) => {
    const example = financing(id);
    const { round_price, cap_table_after_safe_conversion, cap_table_after_round } = example.expected;

    it("gives the guide's price and shares", () => {
      const result = solve(example, typedPool(example));
      expect(configOf(result, "round").computedSharePrice).toBe(round_price);
      expectConversionTypes(result, example);
      for (const [moduleId, guideTable] of [
        ["conversion", cap_table_after_safe_conversion],
        ["round", cap_table_after_round],
      ] as const) {
        const shares = sharesAfter(result, moduleId);
        expectShares(shares, guideTable);
        expectPercentages(shares, guideTable);
      }
    });

    it("gives the guide's ownership with an automatic pool", () => {
      const result = solve(example, automaticPool());
      expectWithin(configOf(result, "round").computedSharePrice as number, round_price, 0.00011, "price");
      expectConversionTypes(result, example);
      const shares = sharesAfter(result, "round");
      expect(shares.options_available / sum(shares)).toBeCloseTo(0.1, 6);
      expectPercentages(sharesAfter(result, "conversion"), cap_table_after_safe_conversion);
      expectPercentages(shares, cap_table_after_round);
    });

    it("gives the guide's pro rata", () => {
      const result = solve(example, typedPool(example), { sideLetter: true });
      expect(configOf(result, "round").computedSharePrice).toBe(round_price);
      const shares = sharesAfter(result, "round");
      const bought = shares.investor_b - sharesAfter(result, "conversion").investor_b;
      const { pct_used, shares: expected } = example.expected.investor_b_pro_rata;
      // The Seed's 10.302% is rounded to 10.3% in the guide
      expectWithin(bought, expected, pct_used === 10 ? 0 : 100, "pro rata shares");
      expectPercentages(shares, cap_table_after_round);
    });
  });
});

// Only the old SAFE's cap includes the round's new options, which come after the Conversion here.
describe("YC Safe User Guide, Example 2: an old pre-money and a post-money SAFE", () => {
  describe.each([
    { name: "Series A, both convert at the cap", id: "ex2_series_a" },
    { name: "Series Seed, one converts at the round price", id: "ex2_series_seed" },
  ])("$name", ({ id }) => {
    const example = financing(id);
    const { round_price, cap_table_after_safe_conversion, cap_table_after_round, investor_b_pro_rata } = example.expected;

    it("gives the guide's exact shares when only the old SAFE's price is rounded", () => {
      const result = solve(example, typedPool(example), { roundA: true });
      expect(configOf(result, "round").computedSharePrice).toBe(round_price);
      expectShares(sharesAfter(result, "conversion"), cap_table_after_safe_conversion);
      expectShares(sharesAfter(result, "round"), cap_table_after_round);
    });

    it.each([
      { pro: "typed in", sideLetter: false },
      { pro: "by the side letter", sideLetter: true },
    ])("gives the guide's price and ownership, with B's pro rata $pro", ({ sideLetter }) => {
      const result = solve(example, typedPool(example), { sideLetter });
      expect(configOf(result, "round").computedSharePrice).toBe(round_price);
      expectConversionTypes(result, example);

      const converted = sharesAfter(result, "conversion");
      expect(converted.investor_a).toBe(Math.floor(example.full_precision_reference!.investor_a_conversion_shares));
      // Follows from A's shares when B converts at the cap
      expectWithin(converted.investor_b, cap_table_after_safe_conversion.holders.investor_b.shares, 3, "investor_b");
      expectPercentages(converted, cap_table_after_safe_conversion);

      const shares = sharesAfter(result, "round");
      expect(shares.investor_c).toBe(cap_table_after_round.holders.investor_c.shares);
      // The Seed's 10.302% is rounded to 10.3% in the guide
      const tolerance = sideLetter && investor_b_pro_rata.pct_used !== 10 ? 100 : 1;
      expectWithin(shares.investor_b - converted.investor_b, investor_b_pro_rata.shares, tolerance, "pro rata shares");
      expectPercentages(shares, cap_table_after_round);
    });

    it("gives the guide's ownership with an automatic pool", () => {
      const result = solve(example, automaticPool());
      expectWithin(configOf(result, "round").computedSharePrice as number, round_price, 0.00011, "price");
      expectConversionTypes(result, example);
      const shares = sharesAfter(result, "round");
      expect(shares.options_available / sum(shares)).toBeCloseTo(0.1, 6);
      expectPercentages(sharesAfter(result, "conversion"), cap_table_after_safe_conversion);
      expectPercentages(shares, cap_table_after_round);
    });
  });
});

// Not covered by the app yet. The numbers are in the fixture.
describe("YC Safe User Guide, not supported", () => {
  it.todo("exit proceeds: Example 1, $10m (ex1_acquisition_10m)");
  it.todo("exit proceeds: Example 1, $3m (ex1_acquisition_3m)");
  it.todo("exit proceeds: Example 2, $10m (ex2_acquisition_10m)");
  it.todo("exit proceeds: Example 2, $3m (ex2_acquisition_3m)");
});
