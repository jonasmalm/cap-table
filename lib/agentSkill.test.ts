/** The checks behind the agent skill's script. The build tests the bundled script itself. */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODULE_LABELS, type ModuleTypeId } from "@/types/modules";
import { toJsonSchema } from "@/lib/captableSchema";
import { getDiagnostics, getRoundCalc } from "@/lib/diagnostics";
import { recalculate } from "@/lib/recalculate";
import { deserializeModules, serializeModules } from "@/lib/serialization";
import { decodeShareHash, encodeShareHash } from "@/lib/shareUrl";
import { validateCaptable } from "@/lib/validateCaptable";
import { report } from "@/skill/report";

/* eslint-disable @typescript-eslint/no-explicit-any -- the tests break files on purpose */

const EXAMPLES = readdirSync("docs/examples");
const read = (name: string): any => JSON.parse(readFileSync(`docs/examples/${name}`, "utf8"));
const open = (data: unknown) => recalculate(deserializeModules(JSON.stringify(data)));
const messages = (data: unknown) => getDiagnostics(open(data)).map((d) => `${d.moduleIndex}: ${d.message}`);

/** yc-side-letter: 0 shareholder, 1 safe, 2 conversion, 3 options-pool, 4 priced-round, 5 totals */
function changed(change: (modules: any[]) => void, name = "yc-side-letter.captable") {
  const data = read(name);
  change(data.modules);
  return data;
}

describe("file format", () => {
  it.each(EXAMPLES)("accepts %s", (name) => {
    expect(validateCaptable(read(name)).errors).toEqual([]);
  });

  it("accepts the example in SKILL.md, without any warnings", () => {
    const json = /```json\n([\s\S]*?)```/.exec(readFileSync("skill/skill.src.md", "utf8").replace(/\r\n/g, "\n"))![1];
    const data = JSON.parse(json);
    expect(validateCaptable(data)).toEqual({ errors: [], warnings: [] });
    expect(messages(data)).toEqual([]);
  });

  // Fails when lib/serialization.ts and lib/captableSchema.ts no longer have the same fields. The
  // values of settings with fixed choices are compared by the type checker, in captableSchema.ts.
  describe("has the same fields as the app saves", () => {
    const investors = { A: 1 };
    const target = { esopLabel: "Pool", targetFdPct: 0.1, connectedModuleIndex: 6 };
    /** Something in every list, so that the fields inside are compared too. */
    const inputs: Partial<Record<ModuleTypeId, object>> = {
      shareholder: { inputs: { shares: { A: 1 }, options: { Pool: 1 } } },
      convertible: { inputs: { investors } },
      safe: { inputs: { investors } },
      "priced-round": { inputs: { rows: { A: {} } } },
      "options-pool": { settings: { mode: "manual", autoTargets: [target] }, inputs: { options: { Pool: 1 } } },
    };
    const types = ["shareholder", ...Object.keys(MODULE_LABELS).filter((t) => t !== "shareholder")] as ModuleTypeId[];
    const file = { version: 1, modules: types.map((type) => ({ type, ...inputs[type] })) };
    const saved = JSON.parse(serializeModules(open(file)));

    /** All fields as paths. Names of people and programs become *. */
    const savedFields = (value: any, schema: any, path = ""): string[] => {
      if (Array.isArray(value)) return value.flatMap((v) => savedFields(v, schema?.items, `${path}[]`));
      if (value === null || typeof value !== "object") return [path];
      const isRecord = typeof schema?.additionalProperties === "object";
      return Object.entries(value).flatMap(([key, v]) =>
        savedFields(v, isRecord ? schema.additionalProperties : schema?.properties?.[key], `${path}.${isRecord ? "*" : key}`)
      );
    };
    const schemaFields = (schema: any, path = ""): string[] => {
      if (schema.properties) return Object.entries(schema.properties).flatMap(([key, s]) => schemaFields(s, `${path}.${key}`));
      if (typeof schema.additionalProperties === "object") return schemaFields(schema.additionalProperties, `${path}.*`);
      if (schema.items) return schemaFields(schema.items, `${path}[]`);
      return [path];
    };
    const schemas: any[] = (toJsonSchema() as any).properties.modules.items.oneOf;

    it.each(types)("%s", (type) => {
      const schema = schemas.find((s) => s.properties.type.const === type);
      expect(schema, `${type} is missing in lib/captableSchema.ts`).toBeDefined();
      const own = saved.modules.find((m: any) => m.type === type);
      expect([...new Set(savedFields(own, schema))].sort()).toEqual(schemaFields(schema).sort());
    });
  });

  it.each(EXAMPLES)("keeps %s the same through a link", async (name) => {
    const json = serializeModules(open(read(name)), { pretty: false });
    const decoded = await decodeShareHash(await encodeShareHash(json));
    expect(decoded).toBe(json);
    expect(report(open(JSON.parse(decoded!)))).toBe(report(open(read(name))));
  });
});

describe("mistakes in a file", () => {
  it.each<[string, (m: any[]) => void, RegExp]>([
    ["an unknown setting", (m) => { m[1].settings.cap = 1; }, /modules\[1\] \(safe\) settings: .*cap/],
    ["an unknown module type", (m) => { m[1].type = "warrant"; }, /modules\[1\] \(warrant\)/],
    ["a percentage instead of a fraction", (m) => { m[1].settings.discount = 20; }, /settings\.discount/],
    ["a number as text", (m) => { m[4].settings.targetPreMoney = "8m"; }, /settings\.targetPreMoney/],
    ["no shareholder module first", (m) => { m.shift(); }, /first module/],
    ["two shareholder modules", (m) => { m.push(m[0]); }, /only be one/],
    ["an unknown SAFE investor", (m) => { m[1].inputs.investors = { Nobody: 1 }; }, /"Nobody" is not in .* shares/],
    ["an unknown round investor", (m) => { m[4].inputs.rows.Nobody = {}; }, /"Nobody" is not in .* shares/],
    ["an unknown option program", (m) => { m[3].inputs.options = { Pool: 1 }; }, /"Pool" is not in .* options/],
    ["the same name for shares and options", (m) => { m[0].inputs.options.VC = 0; }, /must be unique/],
    ["a link to nothing", (m) => { m[1].settings.connectedConversionIndex = 9; }, /no modules\[9\]/],
    ["a link to the left", (m) => { m[2].settings.connectedRoundIndex = 1; }, /not further right/],
    ["a link to the wrong type", (m) => { m[1].settings.connectedConversionIndex = 4; }, /not a conversion/],
  ])("finds %s", (_, change, expected) => {
    expect(validateCaptable(changed(change)).errors.join("\n")).toMatch(expected);
  });

  it("doesn't fail on something else than a table", () => {
    for (const data of [null, 1, [], {}, { version: 1, modules: [null] }, { version: 1, modules: [] }]) {
      expect(validateCaptable(data).errors).not.toEqual([]);
    }
  });

  it.each<[string, (m: any[]) => void, RegExp]>([
    ["a cap that is left out", (m) => { delete m[1].settings.postMoneyCap; }, /postMoneyCap is not set/],
    ["pro-rata that is turned off", (m) => { m[4].settings.proRataEnabled = false; }, /are ignored/],
    ["a SAFE without investors", (m) => { m[1].inputs.investors = {}; }, /nobody has invested/],
  ])("warns about %s", (_, change, expected) => {
    const { errors, warnings } = validateCaptable(changed(change));
    expect(errors).toEqual([]);
    expect(warnings.join("\n")).toMatch(expected);
  });
});

describe("problems with a table", () => {
  it("finds none in the side letter example", () => {
    expect(messages(read("yc-side-letter.captable"))).toEqual([]);
  });

  it.each<[string, (m: any[]) => void, RegExp]>([
    ["a SAFE that isn't linked", (m) => { m[1].settings.connectedConversionIndex = null; }, /^1: Not connected to a Conversion/m],
    ["a conversion that isn't linked", (m) => { m[2].settings.connectedRoundIndex = null; }, /^2: Not connected to a Priced round/m],
    ["a round that isn't possible", (m) => { m[1].settings.postMoneyCap = 400_000; }, /^4: This round is not possible/m],
    ["a post-money below the investment", (m) => { Object.assign(m[4].settings, { valuationMode: "target-post-money", targetPostMoney: 1_000_000 }); }, /^4: The post-money must be higher/m],
    ["a round without a lead", (m) => { m[4].inputs.rows.VC.lead = false; }, /^4: Mark a Lead investor/m],
    ["a price that rounds to 0", (m) => { m[4].settings.targetPreMoney = 1000; m[1].inputs.investors = {}; m[4].settings.shareDecimals = 0; }, /^4: Share price rounds to 0/m],
    ["pro-rata without a SAFE behind it", (m) => { m[0].inputs.shares.Angel = 1000; m[4].inputs.rows.Angel = { proRata: true }; }, /^4: No pro-rata for Angel/m],
    ["options before the conversion", (m) => { [m[2], m[3]] = [m[3], m[2]]; m[1].settings.connectedConversionIndex = 3; }, /^2: Adding options here only dilutes/m],
    ["a target that is already exceeded", (m) => { m[3].settings = { mode: "automatic", autoTargets: [{ esopLabel: "ESOP", targetFdPct: 0.01, connectedModuleIndex: 4 }] }; }, /^3: ESOP: Target % fd is already exceeded/m],
    ["a target that isn't linked", (m) => { m[3].settings = { mode: "automatic", autoTargets: [{ esopLabel: "ESOP", targetFdPct: 0.1, connectedModuleIndex: null }] }; }, /^3: The target for ESOP is not connected/m],
  ])("finds %s", (_, change, expected) => {
    const data = changed(change);
    expect(validateCaptable(data).errors).toEqual([]);
    expect(messages(data).join("\n")).toMatch(expected);
  });
});

describe("report", () => {
  it("gives the numbers from the docs", () => {
    const modules = open(read("options-10.captable"));
    const round = modules.findIndex((m) => m.type === "priced-round");
    expect(getRoundCalc(round, modules).calc.sharePrice).toBe(4.89);
    const text = report(modules);
    expect(text).toContain("Share price: 4.89");
    expect(text).toMatch(/\(options\) \| 22,722 \|/);
  });

  it("calculates from a post-money valuation", () => {
    const data = changed((m) => { Object.assign(m[1].settings, { valuationMode: "target-post-money", targetPostMoney: 6_000_000 }); }, "round-1m-at-5m.captable");
    expect(validateCaptable(data)).toEqual({ errors: [], warnings: [] });
    expect(report(open(data))).toContain("- Pre-money: 5,000,000\n");
  });

  it("says who converts", () => {
    expect(report(open(read("yc-side-letter.captable")))).toContain("modules[1] YC SAFE (SAFE investor): converts 500,000 at 4.5 per share, set by the cap");
  });

  it("keeps names inside their cell", () => {
    const data = changed((m) => { m[0].inputs.shares["A |\n# B"] = 1; });
    expect(report(open(data))).toContain("| A \\| # B |");
  });
});
