"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type {
  CanvasModule,
  LineItem,
  ModuleLineItemsConfig,
  ModuleConfig,
  OptionsPoolAutoTarget,
  OptionsPoolMode,
} from "@/types/modules";
import { defaultShareholderConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { GridCell } from "@/components/GridCell";
import { useGridNavigation, type ClearHandler, type PasteHandler } from "@/contexts/GridNavigationContext";
import { findOrAddBaseRow, pasteTargets } from "@/lib/gridPaste";
import { TARGET_EXCEEDED_WARNING } from "@/lib/messages";
import { parseShares } from "@/lib/parseNumber";
import { splitProduct } from "@/lib/splits";

interface OptionsPoolModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig) => void;
  previousModule?: CanvasModule | null;
  allModules?: CanvasModule[];
  columnOffset?: number;
}

function normalizeConfig(module: CanvasModule | null | undefined): ModuleLineItemsConfig {
  const c = module?.config ?? {};
  const def = defaultShareholderConfig();
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : def.shareholders,
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : def.esopPrograms,
  };
}

/** Pass-through: inputTotal = prev.outputTotal, change = 0, outputTotal = inputTotal. */
export function passThroughLineItems(items: LineItem[]): LineItem[] {
  return items.map((item) => {
    const inputTotal = item.outputTotal;
    const change = 0;
    const outputTotal = inputTotal + change;
    return { ...item, inputTotal, change, outputTotal };
  });
}

/** Merge previous ESOPs with our stored config: we only modify change; inputTotal = prev.outputTotal, outputTotal = inputTotal + change. */
export function mergeEsopLineItems(
  previousEsops: LineItem[],
  ourEsopConfig: LineItem[]
): LineItem[] {
  return previousEsops.map((prev) => {
    const ours = ourEsopConfig.find((o) => o.id === prev.id);
    const inputTotal = prev.outputTotal;
    const change = ours != null ? ours.change : 0;
    const outputTotal = inputTotal + change;
    return { ...prev, inputTotal, change, outputTotal };
  });
}

/**
 * Resolve the data source for a module: if it's a Totals module (which doesn't
 * persist line items), walk back to find the last non-Totals module upstream.
 */
export function resolveDataSource(moduleId: string, allModules: CanvasModule[]): CanvasModule | null {
  const idx = allModules.findIndex((m) => m.id === moduleId);
  if (idx === -1) return null;
  if (allModules[idx].type !== "totals") return allModules[idx];
  for (let i = idx - 1; i >= 0; i--) {
    if (allModules[i].type !== "totals") return allModules[i];
  }
  return null;
}

/** The automatic targets that size their program, as opposed to those that aren't linked yet. */
export function getActiveTargets(module: CanvasModule, allModules: CanvasModule[]): OptionsPoolAutoTarget[] {
  if (module.type !== "options-pool" || module.config?.mode !== "automatic") return [];
  const targets = (Array.isArray(module.config.autoTargets) ? module.config.autoTargets : []) as OptionsPoolAutoTarget[];
  return targets
    .filter((t, i) => targets.findIndex((o) => o.esopProgramId === t.esopProgramId) === i)
    .filter(
      (t) =>
        t.targetFdPct > 0 &&
        t.targetFdPct < 1 &&
        t.connectedModuleId != null &&
        resolveDataSource(t.connectedModuleId, allModules)?.config != null
    );
}

/**
 * Options that later New Options modules, up to and including the connected one, add to the same
 * program. Counted in shares at the connected module, so after any splits on the way.
 *
 * Additions that are automatic themselves don't count: those modules top up what this one adds. If
 * both made room for the other, neither would have a definite size.
 */
function laterAdditions(
  esopProgramId: string,
  esopModuleId: string,
  connectedModuleId: string,
  allModules: CanvasModule[]
): number {
  const esopIdx = allModules.findIndex((m) => m.id === esopModuleId);
  const connIdx = allModules.findIndex((m) => m.id === connectedModuleId);
  return allModules
    .slice(esopIdx + 1, connIdx + 1)
    .filter(
      (m) =>
        m.type === "options-pool" &&
        !getActiveTargets(m, allModules).some((t) => t.esopProgramId === esopProgramId)
    )
    .reduce((s, m) => {
      const change = m.config?.esopPrograms?.find((e) => e.id === esopProgramId)?.change ?? 0;
      return s + change * splitProduct(m.id, connectedModuleId, allModules);
    }, 0);
}

/**
 * Compute the required change so that the ESOP program reaches targetFdPct of
 * total FD at the connected module. Returns the raw (possibly negative) delta —
 * negative means the target % is already exceeded and shares can't be removed.
 *
 * Formula: E_new = targetFdPct * (totalFD - currentE) / (1 - targetFdPct)
 * E_new is counted at the connected module. Later additions to the program are part of it, and stock
 * splits on the way multiply this module's options:
 *
 * rawChange = round((E_new - later) / split) - inputTotal
 */
export function computeRawAutoChange(
  target: OptionsPoolAutoTarget,
  esopPrograms: LineItem[],
  allModules: CanvasModule[],
  esopModuleId: string
): number | null {
  if (!target.connectedModuleId) return null;
  const sourceMod = resolveDataSource(target.connectedModuleId, allModules);
  if (!sourceMod?.config) return null;

  const connShareholders = Array.isArray(sourceMod.config.shareholders)
    ? (sourceMod.config.shareholders as LineItem[])
    : [];
  const connEsops = Array.isArray(sourceMod.config.esopPrograms)
    ? (sourceMod.config.esopPrograms as LineItem[])
    : [];

  const totalFD =
    connShareholders.reduce((s, r) => s + r.outputTotal, 0) +
    connEsops.reduce((s, r) => s + r.outputTotal, 0);

  const currentE =
    connEsops.find((r) => r.id === target.esopProgramId)?.outputTotal ?? 0;

  const { targetFdPct } = target;
  if (targetFdPct <= 0 || targetFdPct >= 1) return null;

  const eNew = (targetFdPct * (totalFD - currentE)) / (1 - targetFdPct);

  const later = laterAdditions(target.esopProgramId, esopModuleId, target.connectedModuleId, allModules);
  const split = splitProduct(esopModuleId, target.connectedModuleId, allModules);

  const esopRow = esopPrograms.find((r) => r.id === target.esopProgramId);
  const inputTotal = esopRow?.inputTotal ?? 0;
  return Math.round((eNew - later) / split) - inputTotal;
}

function FormattedShareInput({
  value,
  onChange,
  className,
  ariaLabel,
}: {
  value: number;
  onChange: (v: number) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const display = editing ? draft : (value === 0 ? "—" : value.toLocaleString("en-US"));

  return (
    <input
      type="text"
      inputMode="numeric"
      value={display}
      onFocus={() => { setDraft(String(value)); setEditing(true); }}
      onBlur={() => {
        onChange(parseShares(draft));
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      className={className}
      aria-label={ariaLabel}
    />
  );
}

export function OptionsPoolModule({
  module,
  onUpdate,
  previousModule,
  allModules = [],
  columnOffset = 0,
}: OptionsPoolModuleProps) {
  const prevConfig = normalizeConfig(previousModule ?? null);
  const ourConfig = normalizeConfig(module);

  const mode = (module.config?.mode as OptionsPoolMode) ?? "manual";
  const autoTargets = Array.isArray(module.config?.autoTargets)
    ? (module.config!.autoTargets as OptionsPoolAutoTarget[])
    : [];

  const shareholders = passThroughLineItems(prevConfig.shareholders);
  const esopPrograms = mergeEsopLineItems(prevConfig.esopPrograms, ourConfig.esopPrograms);

  /** Totals in this module UI = sum of change (not outputTotal). */
  const sumChangeNfd = shareholders.reduce((s, i) => s + i.change, 0);
  const sumChangeFd = sumChangeNfd + esopPrograms.reduce((s, i) => s + i.change, 0);

  const updateEsopChange = (index: number, change: number) => {
    const item = esopPrograms[index];
    if (!item) return;
    const updated: LineItem = {
      ...item,
      change,
      outputTotal: item.inputTotal + change,
    };
    const next = esopPrograms.map((e, i) => (i === index ? updated : e));
    onUpdate(module.id, { shareholders, esopPrograms: next });
  };

  const isAutomatic = mode === "automatic";

  const { registerPasteHandler, registerClearHandler } = useGridNavigation();
  const onPaste = useEffectEvent<PasteHandler>((paste) => {
    const pastedCol = columnOffset - paste.col;
    const targets = pasteTargets(paste, shareholders.length).filter(
      (t) => t.kind === "esop" && t.line[pastedCol] !== undefined
    );
    if (targets.length === 0) return;
    const shareholderModule = allModules?.find((m) => m.type === "shareholder");
    const baseShareholders = (shareholderModule?.config?.shareholders ?? []) as LineItem[];
    const baseEsops = [...((shareholderModule?.config?.esopPrograms ?? []) as LineItem[])];
    const baseCount = baseEsops.length;
    const newOurEsops = [...ourConfig.esopPrograms];
    for (const target of targets) {
      const v = parseShares(target.line[pastedCol]);
      const prog = esopPrograms[target.index] ?? findOrAddBaseRow(baseEsops, baseShareholders, target);
      if (!prog) continue;
      // Sized automatically, not editable
      if (isAutomatic && autoTargets.some((t) => t.esopProgramId === prog.id)) continue;
      const ourIdx = newOurEsops.findIndex((e) => e.id === prog.id);
      const updated = { ...prog, change: v, outputTotal: prog.inputTotal + v };
      if (ourIdx >= 0) newOurEsops[ourIdx] = updated;
      else newOurEsops.push(updated);
    }
    if (shareholderModule && baseEsops.length > baseCount) {
      onUpdate(SHAREHOLDER_MODULE_ID, { ...shareholderModule.config, esopPrograms: baseEsops });
    }
    // Only the edited field: adding base rows above has just recalculated the rest
    onUpdate(module.id, { esopPrograms: newOurEsops });
  });
  useEffect(() => {
    return registerPasteHandler((paste) => onPaste(paste));
  }, [registerPasteHandler]);

  const onClear = useEffectEvent<ClearHandler>((cells) => {
    const next = [...esopPrograms];
    let changed = false;
    for (const { col, row } of cells) {
      if (col !== columnOffset) continue;
      const idx = row - shareholders.length;
      if (idx < 0 || idx >= next.length) continue;
      next[idx] = { ...next[idx], change: 0, outputTotal: next[idx].inputTotal };
      changed = true;
    }
    if (changed) onUpdate(module.id, { shareholders, esopPrograms: next });
  });
  useEffect(() => {
    return registerClearHandler((cells) => onClear(cells));
  }, [registerClearHandler]);

  return (
    <div className="border-0 bg-transparent p-0 min-w-[120px]">
      <div className="overflow-x-auto">
        <table className="sheet-table w-full text-sm border-collapse">
          <thead>
            <tr className="t-head h-9 border-b border-ink-hair text-right text-ink-soft">
              <th className="h-9 py-0 pl-4 pr-4 align-middle font-medium text-sm w-24">
                New Options
              </th>
            </tr>
          </thead>
          <tbody className="text-ink-soft">
            {shareholders.map((row) => (
              <tr key={row.id} className="h-8 border-b border-ink-hair">
                <td className="h-8 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-ink-muted text-sm">
                  {row.change === 0 ? "—" : row.change.toLocaleString("en-US")}
                </td>
              </tr>
            ))}
            <tr className="h-9 border-b border-ink-hair t-sub font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right text-ink-muted tabular-nums text-sm">
                {sumChangeNfd === 0 ? "—" : sumChangeNfd.toLocaleString("en-US")}
              </td>
            </tr>
            {esopPrograms.map((row, i) => {
              const autoTarget = isAutomatic
                ? autoTargets.find((t) => t.esopProgramId === row.id)
                : undefined;
              const isAutoRow = autoTarget != null;
              const rawChange = isAutoRow
                ? computeRawAutoChange(autoTarget!, esopPrograms, allModules, module.id)
                : null;
              // Infeasible = connected but target %fd is already exceeded by existing shares
              const isInfeasible = rawChange !== null && rawChange < 0;
              return (
                <tr key={row.id} className="h-8 border-b border-ink-hair group relative">
                  <td className="h-8 py-0 pl-4 pr-4 align-middle text-right">
                    {isAutoRow ? (
                      <span className="flex items-center justify-end gap-1 w-full h-7">
                        {isInfeasible && (
                          <span
                            title={TARGET_EXCEEDED_WARNING}
                            className="text-mod-error-text text-xs leading-none cursor-default"
                          >
                            ⚠
                          </span>
                        )}
                        <span className={`text-sm tabular-nums leading-7 ${isInfeasible ? "text-mod-error-text" : "text-ink-soft"}`}>
                          {row.change === 0 ? "—" : row.change.toLocaleString("en-US")}
                        </span>
                      </span>
                    ) : (
                      <GridCell col={columnOffset + 0} row={shareholders.length + i} copyValue={String(row.change)} isEmpty={row.change === 0}>
                        <FormattedShareInput
                          value={row.change}
                          onChange={(v) => updateEsopChange(i, v)}
                          className="input-cell w-20 h-7 text-sm text-right tabular-nums text-ink-soft cell-input px-0 py-0"
                          ariaLabel={`New options for ${row.label}`}
                        />
                      </GridCell>
                    )}
                  </td>
                </tr>
              );
            })}
            <tr className="h-9 t-total font-medium">
              <td className="h-9 py-0 pl-4 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {sumChangeFd === 0 ? "—" : sumChangeFd.toLocaleString("en-US")}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
