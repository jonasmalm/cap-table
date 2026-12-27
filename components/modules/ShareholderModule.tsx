"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useState } from "react";
import type { UpdateModuleOptions, CanvasModule, LineItem, ModuleLineItemsConfig, ModuleConfig } from "@/types/modules";
import { GridCell } from "@/components/GridCell";
import { InsertZone } from "@/components/InsertZone";
import { defaultShareholderConfig } from "@/types/modules";
import { pasteTargets } from "@/lib/gridPaste";
import { parseShares } from "@/lib/parseNumber";
import { addLineItem, insertRow, removeRow } from "@/lib/shareholderRows";
import { useGridNavigation, type ClearHandler, type PasteHandler } from "@/contexts/GridNavigationContext";

interface ShareholderModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  columnOffset?: number;
}

function normalizeConfig(module: CanvasModule): ModuleLineItemsConfig {
  const c = module.config ?? {};
  return {
    shareholders: Array.isArray(c.shareholders) ? c.shareholders : defaultShareholderConfig().shareholders,
    esopPrograms: Array.isArray(c.esopPrograms) ? c.esopPrograms : defaultShareholderConfig().esopPrograms,
  };
}

function updateLineItemOutput(item: LineItem): LineItem {
  return { ...item, outputTotal: item.inputTotal + item.change };
}

export function ShareholderModule({ module, onUpdate, columnOffset = 0 }: ShareholderModuleProps) {
  const config = useMemo(() => normalizeConfig(module), [module]);
  const { shareholders, esopPrograms } = config;
  const { registerPasteHandler, registerClearHandler } = useGridNavigation();

  const totalNfd = shareholders.reduce((s, i) => s + (i.inputTotal + i.change), 0);
  const totalFd = totalNfd + esopPrograms.reduce((s, i) => s + (i.inputTotal + i.change), 0);

  const duplicateLabels = (() => {
    const counts = new Map<string, number>();
    for (const li of [...shareholders, ...esopPrograms]) {
      counts.set(li.label, (counts.get(li.label) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([l]) => l));
  })();

  const updateShareholders = useCallback(
    (next: LineItem[]) => {
      onUpdate(module.id, { ...config, shareholders: next });
    },
    [module.id, config, onUpdate]
  );

  const updateEsopPrograms = useCallback(
    (next: LineItem[]) => {
      onUpdate(module.id, { ...config, esopPrograms: next });
    },
    [module.id, config, onUpdate]
  );

  const updateShareholder = useCallback(
    (index: number, patch: Partial<LineItem>) => {
      const next = [...shareholders];
      const item = { ...next[index], ...patch };
      next[index] = updateLineItemOutput(item);
      updateShareholders(next);
    },
    [shareholders, updateShareholders]
  );

  const updateEsop = useCallback(
    (index: number, patch: Partial<LineItem>) => {
      const next = [...esopPrograms];
      const item = { ...next[index], ...patch };
      next[index] = updateLineItemOutput(item);
      updateEsopPrograms(next);
    },
    [esopPrograms, updateEsopPrograms]
  );

  const insertShareholderAt = (index: number) => onUpdate(module.id, { ...insertRow(config, "shares", index) });
  const insertEsopAt = (index: number) => onUpdate(module.id, { ...insertRow(config, "esop", index) });
  const removeShareholder = (index: number) => onUpdate(module.id, { ...removeRow(config, "shares", index) });
  const removeEsop = (index: number) => onUpdate(module.id, { ...removeRow(config, "esop", index) });

  // Effect events always see the latest shareholders/config without re-registering the handler
  const onPaste = useEffectEvent<PasteHandler>((paste) => {
    // Pasted column holding the names / the share counts (may be out of range)
    const labelCol = columnOffset - paste.col;
    const sharesCol = labelCol + 1;
    if (sharesCol < 0 || paste.cells.every((line) => line[labelCol] === undefined && line[sharesCol] === undefined)) return;

    const lists = { shares: [...shareholders], esop: [...esopPrograms] };
    for (const { kind, index, line, canAdd } of pasteTargets(paste, shareholders.length)) {
      const label = line[labelCol];
      const shares = line[sharesCol] === undefined ? undefined : parseShares(line[sharesCol]);
      const list = lists[kind];
      const item = list[index];
      if (item) {
        list[index] = updateLineItemOutput({
          ...item,
          label: label ?? item.label,
          change: shares === undefined ? item.change : Math.max(0, shares - item.inputTotal),
        });
      } else if (canAdd) {
        addLineItem(list, lists[kind === "shares" ? "esop" : "shares"], kind, label, shares);
      }
    }
    onUpdate(module.id, { ...config, shareholders: lists.shares, esopPrograms: lists.esop });
  });

  useEffect(() => {
    return registerPasteHandler((paste) => onPaste(paste));
  }, [registerPasteHandler]);

  const onClear = useEffectEvent<ClearHandler>((cells) => {
    const nextShareholders = [...shareholders];
    const nextEsops = [...esopPrograms];
    let changed = false;
    for (const { col, row } of cells) {
      if (col < columnOffset || col > columnOffset + 1) continue;
      const isLabel = col === columnOffset;
      const list = row < shareholders.length ? nextShareholders : nextEsops;
      const idx = row < shareholders.length ? row : row - shareholders.length;
      if (idx < 0 || idx >= list.length) continue;
      list[idx] = updateLineItemOutput(isLabel ? { ...list[idx], label: "" } : { ...list[idx], change: 0 });
      changed = true;
    }
    if (changed) onUpdate(module.id, { ...config, shareholders: nextShareholders, esopPrograms: nextEsops });
  });

  useEffect(() => {
    return registerClearHandler((cells) => onClear(cells));
  }, [registerClearHandler]);

  return (
    <div className="border-0 bg-transparent p-0 min-w-[320px]">
      <div className="overflow-x-auto">
        <table className="sheet-table w-full text-sm border-collapse">
          <thead>
            <tr className="t-head h-9 border-b border-ink-hair text-left text-ink-soft group relative">
              <th className="w-8 h-9 py-0 align-middle" aria-hidden>
                <InsertZone onInsert={() => insertShareholderAt(0)} label="Add shareholder" />
              </th>
              <th className="h-9 py-0 pr-4 align-middle font-medium text-sm">Shareholder</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium w-28 text-right text-sm">Shares</th>
            </tr>
          </thead>
          <tbody className="text-ink-soft overflow-visible">
            {shareholders.map((row, i) => (
              <tr key={row.id} className="h-8 border-b border-ink-hair group relative">
                <td className="w-8 h-8 py-0 pl-1 pr-0 align-middle">
                  <InsertZone
                    onInsert={() => insertShareholderAt(i + 1)}
                    label="Add shareholder"
                  />
                  <button
                    type="button"
                    onClick={() => removeShareholder(i)}
                    disabled={shareholders.length <= 1}
                    className="p-0.5 text-ink-soft hover:bg-ink-line hover:text-ink-text disabled:opacity-30 disabled:pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label={`Remove ${row.label}`}
                  >
                    ×
                  </button>
                </td>
                <td className="h-8 py-0 pr-4 align-middle">
                  <GridCell col={columnOffset + 0} row={i} copyValue={row.label} isEmpty={row.label.trim() === ""}>
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        updateShareholder(i, { label: e.target.value })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      className={`input-cell w-full min-w-[80px] h-7 text-sm text-left cell-input px-0 py-0 ${duplicateLabels.has(row.label) ? "text-mod-error-text" : "text-ink-soft"}`}
                      tabIndex={0}
                    />
                  </GridCell>
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right">
                  <GridCell col={columnOffset + 1} row={i} copyValue={String(row.inputTotal + row.change)} isEmpty={row.inputTotal + row.change === 0}>
                    <FormattedShareInput
                      value={row.inputTotal + row.change}
                      onChange={(v) => updateShareholder(i, { change: Math.max(0, v - row.inputTotal) })}
                      className="input-cell w-20 h-7 text-sm text-right tabular-nums text-ink-soft cell-input px-0 py-0"
                      ariaLabel={`Shares for ${row.label}`}
                    />
                  </GridCell>
                </td>
              </tr>
            ))}
            <tr className="h-9 border-b border-ink-hair t-sub font-medium group relative">
              <td className="w-8 h-9 py-0">
                <InsertZone
                  onInsert={() => insertEsopAt(0)}
                  label="Add ESOP program"

                />
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-ink-soft text-sm">Total non-fully diluted</td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {totalNfd.toLocaleString("en-US")}
              </td>
            </tr>
            {esopPrograms.map((row, i) => (
              <tr key={row.id} className="h-8 border-b border-ink-hair group relative">
                <td className="w-8 h-8 py-0 pl-1 pr-0 align-middle">
                  <InsertZone
                    onInsert={() => insertEsopAt(i + 1)}
                    label="Add ESOP program"
  
                  />
                  <button
                    type="button"
                    onClick={() => removeEsop(i)}
                    className="p-0.5 text-ink-soft hover:bg-ink-line hover:text-ink-text opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label={`Remove ${row.label}`}
                  >
                    ×
                  </button>
                </td>
                <td className="h-8 py-0 pr-4 align-middle">
                  <GridCell col={columnOffset + 0} row={shareholders.length + i} copyValue={row.label} isEmpty={row.label.trim() === ""}>
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        updateEsop(i, { label: e.target.value })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      className={`input-cell w-full min-w-[80px] h-7 text-sm text-left cell-input px-0 py-0 ${duplicateLabels.has(row.label) ? "text-mod-error-text" : "text-ink-muted"}`}
                      tabIndex={0}
                      aria-label="ESOP program name"
                    />
                  </GridCell>
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right">
                  <GridCell col={columnOffset + 1} row={shareholders.length + i} copyValue={String(row.inputTotal + row.change)} isEmpty={row.inputTotal + row.change === 0}>
                    <FormattedShareInput
                      value={row.inputTotal + row.change}
                      onChange={(v) => updateEsop(i, { change: Math.max(0, v - row.inputTotal) })}
                      className="input-cell w-20 h-7 text-sm text-right tabular-nums text-ink-muted cell-input px-0 py-0"
                      ariaLabel={`Options for ${row.label}`}
                    />
                  </GridCell>
                </td>
              </tr>
            ))}
            <tr className="h-9 t-total font-medium">
              <td className="w-8 h-9 py-0" />
              <td className="h-9 py-0 pr-4 align-middle text-ink-soft text-sm">Total fully diluted</td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-ink-soft text-sm">
                {totalFd.toLocaleString("en-US")}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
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
