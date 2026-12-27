/**
 * The hands-on example: its starting table and its steps. The user makes one move per step and the
 * app fills in the rest. Texts are in content/guide.ts.
 */
import type { CanvasModule, LineItem, ModuleConfig, ModuleTypeId } from "@/types/modules";
import { createLineItem, defaultRowConfig, getDefaultConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { EXAMPLE_TEXT } from "@/content/guide";

const ANGEL = "Angel";
const VC = "VC";
const ESOP = "ESOP";

export interface TourStep {
  text: string;
  /** Selectors for what to highlight; the first one visible on screen is used. */
  targets: string[];
  /** Whether the change from `prev` to `next` completed the step. Absent on the last step. */
  isDone?: (prev: CanvasModule[], next: CanvasModule[]) => boolean;
}

const count = (modules: CanvasModule[], type: ModuleTypeId) => modules.filter((m) => m.type === type).length;

/** A step completed by dropping a new module of `type`. */
const dropStep = (text: string, type: ModuleTypeId): TourStep => ({
  text,
  targets: [`[data-palette-key="menu-${type}"]`, `[data-palette-key="bar-${type}"]`, "[data-palette-home]"],
  isDone: (prev, next) => count(next, type) > count(prev, type),
});

export const TOUR_STEPS: TourStep[] = [
  dropStep(EXAMPLE_TEXT.convertible, "convertible"),
  dropStep(EXAMPLE_TEXT.conversion, "conversion"),
  {
    text: EXAMPLE_TEXT.link,
    targets: ["[data-connect-target]", '[data-guide="convertible-link"]'],
    isDone: (_, next) =>
      next.some((m) => m.type === "convertible" && next.some((c) => c.type === "conversion" && c.id === m.config?.connectedConversionId)),
  },
  dropStep(EXAMPLE_TEXT.round, "priced-round"),
  dropStep(EXAMPLE_TEXT.options, "options-pool"),
  { text: EXAMPLE_TEXT.done, targets: ['[data-module-type="totals"]'] },
];

export function createExampleModules(): CanvasModule[] {
  return [
    {
      id: SHAREHOLDER_MODULE_ID,
      type: "shareholder",
      config: {
        shareholders: [
          createLineItem("shares", "Founder A", 0, 450_000),
          createLineItem("shares", "Founder B", 0, 450_000),
          createLineItem("shares", ANGEL),
          createLineItem("shares", VC),
        ],
        esopPrograms: [createLineItem("esop", ESOP, 0, 100_000)],
      },
    },
  ];
}

/**
 * The table as it should look once step `step` is done. It includes all earlier steps and restores
 * the module order, so it gives the right result wherever a module was dropped, and also after an
 * undo or a removed module. Numbers are filled in for the current step and for modules that were
 * missing; edits the user made to earlier modules are kept.
 */
export function fillTour(modules: CanvasModule[], step: number): CanvasModule[] {
  let base = modules[0];
  const lineItem = (key: "shareholders" | "esopPrograms", type: LineItem["type"], label: string): string => {
    const items = (base.config?.[key] ?? []) as LineItem[];
    const found = items.find((li) => li.label === label);
    if (found) return found.id;
    const added = createLineItem(type, label);
    base = { ...base, config: { ...base.config, [key]: [...items, added] } };
    return added.id;
  };
  const angel = lineItem("shareholders", "shares", ANGEL);
  const vc = lineItem("shareholders", "shares", VC);
  const esop = lineItem("esopPrograms", "esop", ESOP);

  /** The module of this type, or null if its step (`addedIn`) is still ahead. */
  const take = (type: ModuleTypeId, addedIn: number, numbers: ModuleConfig): CanvasModule | null => {
    if (step < addedIn) return null;
    const found = modules.find((m) => m.type === type);
    if (found && step !== addedIn) return found;
    return {
      id: found?.id ?? `mod-example-${type}-${Date.now()}`,
      type,
      config: { ...(found?.config ?? getDefaultConfig(type)), ...numbers },
    };
  };
  const link = (m: CanvasModule, config: ModuleConfig): CanvasModule => ({ ...m, config: { ...m.config, ...config } });

  let convertible = take("convertible", 0, {
    capType: "post-money",
    capValue: 2_000_000,
    investorConfigs: [{ id: angel, investment: 100_000 }],
  });
  let conversion = take("conversion", 1, { conversionSource: "manual", manualPreMoney: 10_000_000 });
  const round = take("priced-round", 3, {
    valuationMode: "target-pre-money",
    targetPreMoney: 8_000_000,
    proRataEnabled: false,
    rowConfigs: [{ ...defaultRowConfig(vc), targetInvestment: 2_000_000 }],
  });
  const totals = take("totals", 3, {});
  let options = take("options-pool", 4, { mode: "automatic" });

  if (step >= 2 && convertible && conversion) convertible = link(convertible, { connectedConversionId: conversion.id });
  if (conversion && round) conversion = link(conversion, { conversionSource: "priced-round", connectedRoundId: round.id });
  if (options && round) {
    options = link(options, { autoTargets: [{ esopProgramId: esop, targetFdPct: 0.1, connectedModuleId: round.id }] });
  }

  const ordered = [base, convertible, conversion, options, round, totals].filter((m) => m !== null);
  const used = new Set(ordered.map((m) => m.id));
  return [...ordered, ...modules.filter((m) => !used.has(m.id))];
}
