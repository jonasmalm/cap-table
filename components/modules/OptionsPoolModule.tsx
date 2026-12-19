"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { UpdateModuleOptions,
  CanvasModule,
  LineItem,
  ModuleLineItemsConfig,
  ModuleConfig,
  OptionsPoolAutoTarget,
  OptionsPoolMode,
} from "@/types/modules";
import { defaultShareholderConfig, createLineItem, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { GridCell } from "@/components/GridCell";
import { useGridNavigation, type ClearHandler, type PasteHandler } from "@/contexts/GridNavigationContext";

interface OptionsPoolModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  previousModule?: CanvasModule | null;
  allModules?: CanvasModule[];
  columnOffset?: number;
}

function parseNumberInput(s: string): number {
  const isEuropeanDecimal = /,\d{1,2}$/.test(s.replace(/\s/g, ""));
  const normalized = isEuropeanDecimal
    ? s.replace(/[\s.]/g, "").replace(",", ".")
    : s.replace(/[\s,]/g, "");
  return parseFloat(normalized) || 0;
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
function passThroughLineItems(items: LineItem[]): LineItem[] {
  return items.map((item) => {
    const inputTotal = item.outputTotal;
    const change = 0;
    const outputTotal = inputTotal + change;
    return { ...item, inputTotal, change, outputTotal };
  });
}

/** Merge previous ESOPs with our stored config: we only modify change; inputTotal = prev.outputTotal, outputTotal = inputTotal + change. */
function mergeEsopLineItems(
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
function resolveDataSource(moduleId: string, allModules: CanvasModule[]): CanvasModule | null {
  const idx = allModules.findIndex((m) => m.id === moduleId);
  if (idx === -1) return null;
  if (allModules[idx].type !== "totals") return allModules[idx];
  for (let i = idx - 1; i >= 0; i--) {
    if (allModules[i].type !== "totals") return allModules[i];
  }
  return null;
}

/**
 * Compute the product of split ratios for all stock-split modules strictly
 * between esopModuleIdx (exclusive) and targetModuleIdx (exclusive, resolved
 * to the connected module's index in allModules).
 */
function splitProductBetween(
  esopModuleId: string,
  connectedModuleId: string,
  allModules: CanvasModule[]
): number {
  const esopIdx = allModules.findIndex((m) => m.id === esopModuleId);
  const connIdx = allModules.findIndex((m) => m.id === connectedModuleId);
  if (esopIdx === -1 || connIdx === -1 || connIdx <= esopIdx) return 1;
  let product = 1;
  for (let i = esopIdx + 1; i < connIdx; i++) {
    if (allModules[i].type === "stock-split") {
      const ratio = (allModules[i].config as { ratio?: number })?.ratio ?? 1;
      product *= Math.max(1, Math.round(ratio));
    }
  }
  return product;
}

/**
 * Compute the required change so that the ESOP program reaches targetFdPct of
 * total FD at the connected module. Returns the raw (possibly negative) delta —
 * negative means the target % is already exceeded and shares can't be removed.
 *
 * Formula: E_new = targetFdPct * (totalFD - currentE) / (1 - targetFdPct)
 * When stock-split modules exist between this ESOP module and the connected
 * module, the connected module's share counts are multiplied by the split
 * product. We divide eNew by that product to get the correct pre-split delta.
 *
 * rawChange = round(E_new / splitProduct) - inputTotal
 */
function computeRawAutoChange(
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

  // Divide by split product so the delta is expressed in pre-split units
  const splitProduct = splitProductBetween(esopModuleId, target.connectedModuleId, allModules);

  const esopRow = esopPrograms.find((r) => r.id === target.esopProgramId);
  const inputTotal = esopRow?.inputTotal ?? 0;
  return Math.round(eNew / splitProduct) - inputTotal;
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
        const v = Math.max(0, Math.floor(Number(draft.replace(/[^0-9]/g, "")) || 0));
        onChange(v);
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

  const updateEsopChange = useCallback(
    (index: number, change: number) => {
      const item = esopPrograms[index];
      if (!item) return;
      const updated: LineItem = {
        ...item,
        change,
        outputTotal: item.inputTotal + change,
      };
      const next = esopPrograms.map((e, i) => (i === index ? updated : e));
      onUpdate(module.id, { shareholders, esopPrograms: next });
    },
    [module.id, shareholders, esopPrograms, onUpdate]
  );

  /** Persist full derived state so downstream modules (e.g. Totals) can read shareholders + esopPrograms.
   *  Sync when we have derived data and the effect runs (initial load or when previous module's config changed). */
  useEffect(() => {
    if (!previousModule) return;
    const hasDerivedData = shareholders.length > 0 || esopPrograms.length > 0;
    if (hasDerivedData) {
      onUpdate(module.id, { shareholders, esopPrograms }, { derived: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previousModule?.id, previousModule?.config, module.id, onUpdate]);

  /** Automatic mode: recalculate ESOP changes when connected module's state changes. */
  useEffect(() => {
    if (mode !== "automatic" || autoTargets.length === 0 || allModules.length === 0) return;

    let changed = false;
    const nextEsops = esopPrograms.map((row) => {
      const target = autoTargets.find((t) => t.esopProgramId === row.id);
      if (!target) return row;
      const rawChange = computeRawAutoChange(target, esopPrograms, allModules, module.id);
      if (rawChange === null) return row;
      // Clamp to 0 — we can't remove previously issued shares
      const clampedChange = Math.max(0, rawChange);
      if (clampedChange === row.change) return row;
      changed = true;
      return { ...row, change: clampedChange, outputTotal: row.inputTotal + clampedChange };
    });

    if (changed) {
      onUpdate(module.id, { shareholders, esopPrograms: nextEsops }, { derived: true });
    }
    // Re-run when allModules changes (connected module outputs update)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, allModules, module.id]);

  const isAutomatic = mode === "automatic";

  const { registerPasteHandler, registerClearHandler } = useGridNavigation();
  const pasteHandlerFnRef = useRef<PasteHandler>(() => {});
  pasteHandlerFnRef.current = (col, row, lines) => {
    if (col !== columnOffset) return;
    if (row < shareholders.length) return;
    const esopStart = row - shareholders.length;
    const shareholderModule = allModules?.find((m) => m.type === "shareholder");
    const baseShareholders = (shareholderModule?.config?.shareholders ?? []) as LineItem[];
    const baseEsops = [...((shareholderModule?.config?.esopPrograms ?? []) as LineItem[])];
    const newOurEsops = [...ourConfig.esopPrograms];
    let addedToBase = false;
    lines.forEach((line, i) => {
      const idx = esopStart + i;
      const v = Math.max(0, Math.floor(parseNumberInput(line)));
      if (idx < esopPrograms.length) {
        const prog = esopPrograms[idx];
        const ourIdx = newOurEsops.findIndex((e) => e.id === prog.id);
        const updated = { ...prog, change: v, outputTotal: prog.inputTotal + v };
        if (ourIdx >= 0) newOurEsops[ourIdx] = updated;
        else newOurEsops.push(updated);
      } else {
        const used = new Set([...baseShareholders, ...baseEsops].map((li) => li.label));
        let n = 1; while (used.has(`ESOP ${n}`)) n++;
        const newEsop = createLineItem("esop", `ESOP ${n}`, 0, 0);
        baseEsops.push(newEsop);
        newOurEsops.push({ ...newEsop, change: v, outputTotal: v });
        addedToBase = true;
      }
    });
    if (addedToBase && shareholderModule) {
      onUpdate(SHAREHOLDER_MODULE_ID, { ...shareholderModule.config, esopPrograms: baseEsops });
    }
    onUpdate(module.id, { shareholders, esopPrograms: newOurEsops });
  };
  useEffect(() => {
    return registerPasteHandler((col, row, lines) => pasteHandlerFnRef.current(col, row, lines));
  }, [registerPasteHandler]);

  const clearHandlerFnRef = useRef<ClearHandler>(() => {});
  clearHandlerFnRef.current = (cells) => {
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
  };
  useEffect(() => {
    return registerClearHandler((cells) => clearHandlerFnRef.current(cells));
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
                            title="Target % fd is already exceeded — cannot reduce existing shares"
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
                      <GridCell col={columnOffset + 0} row={shareholders.length + i} isEmpty={row.change === 0}>
                        <FormattedShareInput
                          value={row.change}
                          onChange={(v) => updateEsopChange(i, v)}
                          className="input-cell w-20 h-7 text-sm text-right tabular-nums text-ink-soft bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-ink-raise focus:text-ink-text"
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
