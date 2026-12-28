/** The calculated table as markdown, for agents to read. */
import type { CanvasModule, ConvertibleCalcResults, LineItem } from "@/types/modules";
import { MODULE_LABELS } from "@/types/modules";
import { getConnectedConvertibles } from "@/components/modules/ConversionModule";
import { getRoundCalc } from "@/lib/diagnostics";

const number = (v: number, decimals = 0) => v.toLocaleString("en-US", { maximumFractionDigits: decimals });
const pct = (v: number, total: number) => (total > 0 ? `${((v / total) * 100).toFixed(2)}%` : "–");
/** Names come from the file, so they must not be able to break out of the table. */
const cell = (text: string) => text.replace(/[\s\p{Cc}]+/gu, " ").replace(/\|/g, "\\|");

const title = (m: CanvasModule, i: number) => `modules[${i}] ${MODULE_LABELS[m.type]}`;

function holdings(m: CanvasModule): string[] {
  const shareholders = m.config?.shareholders ?? [];
  const esopPrograms = m.config?.esopPrograms ?? [];
  const sum = (items: LineItem[], key: "change" | "outputTotal") => items.reduce((s, i) => s + i[key], 0);
  const shares = sum(shareholders, "outputTotal");
  const total = shares + sum(esopPrograms, "outputTotal");
  const change = sum(shareholders, "change") + sum(esopPrograms, "change");

  const row = (i: LineItem, isShare: boolean) =>
    `| ${cell(i.label)}${isShare ? "" : " (options)"} | ${number(i.change)} | ${number(i.outputTotal)} | ${isShare ? pct(i.outputTotal, shares) : "–"} | ${pct(i.outputTotal, total)} |`;
  return [
    "| Holder | New | Total | % of shares | % fully diluted |",
    "|---|---|---|---|---|",
    ...shareholders.map((s) => row(s, true)),
    ...esopPrograms.map((e) => row(e, false)),
    `| Total | ${number(change)} | ${number(total)} | ${pct(shares, shares)} | ${pct(total, total)} |`,
  ];
}

function facts(m: CanvasModule, index: number, modules: CanvasModule[]): string[] {
  if (m.type === "priced-round") {
    const { calc, cfg } = getRoundCalc(index, modules);
    const invested = calc.rows.filter((r) => r.actualInvestment > 0);
    return [
      `- Share price: ${number(calc.sharePrice, cfg.shareDecimals)}`,
      `- Pre-money: ${number(calc.preMoneyActual, 2)}`,
      `- Invested: ${number(calc.totalInvested, 2)}${invested.length > 0 ? ` (${invested.map((r) => `${cell(r.label)} ${number(r.actualInvestment, 2)}`).join(", ")})` : ""}`,
      `- Post-money: ${number(calc.postMoney, 2)}`,
      `- Dilution: ${(calc.dilution * 100).toFixed(2)}%`,
    ];
  }
  if (m.type === "conversion") {
    const results = (m.config?.conversionResults ?? {}) as Record<string, ConvertibleCalcResults>;
    return getConnectedConvertibles(m.id, modules).flatMap(({ moduleId }) => {
      const i = modules.findIndex((c) => c.id === moduleId);
      const r = results[moduleId];
      if (!r || r.status !== "ok") return [`- ${title(modules[i], i)}: not converted`];
      const decidedBy = { cap: "the cap", floor: "the floor", "non-cap": "the round price, less any discount" }[r.conversionType];
      const names = r.investors
        .filter((inv) => inv.newShares > 0)
        .map((inv) => cell(m.config?.shareholders?.find((s) => s.id === inv.id)?.label ?? ""));
      return [`- ${title(modules[i], i)} (${names.join(", ")}): converts ${number(r.totalConverted, 2)} at ${number(r.conversionPrice, 6)} per share, set by ${decidedBy}`];
    });
  }
  return [];
}

/** Expects a table that has been through `recalculate`. */
export function report(modules: CanvasModule[]): string {
  const changing = modules
    .map((m, i) => ({ m, i }))
    .filter(({ m }) => !["totals", "convertible", "safe"].includes(m.type));
  return changing
    .map(({ m, i }) => {
      const list = facts(m, i, modules);
      return [`### After ${title(m, i)}`, "", ...(list.length > 0 ? [...list, ""] : []), ...holdings(m)].join("\n");
    })
    .join("\n\n");
}
