"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { UpdateModuleOptions, CanvasModule, LineItem, ModuleLineItemsConfig, ModuleConfig } from "@/types/modules";
import { GridCell } from "@/components/GridCell";
import {
  createLineItem,
  defaultShareholderConfig,
} from "@/types/modules";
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

function parseNumberInput(s: string): number {
  const isEuropeanDecimal = /,\d{1,2}$/.test(s.replace(/\s/g, ""));
  const normalized = isEuropeanDecimal
    ? s.replace(/[\s.]/g, "").replace(",", ".")
    : s.replace(/[\s,]/g, "");
  return parseFloat(normalized) || 0;
}

export function ShareholderModule({ module, onUpdate, columnOffset = 0 }: ShareholderModuleProps) {
  const config = normalizeConfig(module);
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

  const insertShareholderAt = useCallback(
    (index: number) => {
      const existing = new Set([...shareholders, ...esopPrograms].map((li) => li.label));
      let n = 1;
      while (existing.has(`Shareholder ${n}`)) n++;
      const next = [...shareholders];
      next.splice(index, 0, createLineItem("shares", `Shareholder ${n}`, 0, 0));
      updateShareholders(next);
    },
    [shareholders, esopPrograms, updateShareholders]
  );

  const insertEsopAt = useCallback(
    (index: number) => {
      const existing = new Set([...shareholders, ...esopPrograms].map((li) => li.label));
      let n = 1;
      while (existing.has(`ESOP ${n}`)) n++;
      const next = [...esopPrograms];
      next.splice(index, 0, createLineItem("esop", `ESOP ${n}`, 0, 0));
      updateEsopPrograms(next);
    },
    [shareholders, esopPrograms, updateEsopPrograms]
  );

  const removeShareholder = useCallback(
    (index: number) => {
      if (shareholders.length <= 1) return;
      const next = shareholders.filter((_, i) => i !== index);
      updateShareholders(next);
    },
    [shareholders, updateShareholders]
  );

  const removeEsop = useCallback(
    (index: number) => {
      const next = esopPrograms.filter((_, i) => i !== index);
      updateEsopPrograms(next);
    },
    [esopPrograms, updateEsopPrograms]
  );

  const pasteHandlerFnRef = useRef<PasteHandler>(() => {});
  pasteHandlerFnRef.current = (col, row, lines) => {
    if (col < columnOffset || col > columnOffset + 1) return;
    const localCol = col - columnOffset;

    if (row < shareholders.length) {
      const next = [...shareholders];
      lines.forEach((line, i) => {
        const idx = row + i;
        if (idx < next.length) {
          next[idx] = updateLineItemOutput(
            localCol === 0
              ? { ...next[idx], label: line }
              : { ...next[idx], change: Math.max(0, Math.floor(parseNumberInput(line)) - next[idx].inputTotal) }
          );
        } else {
          if (localCol === 0) {
            next.push(createLineItem("shares", line, 0, 0));
          } else {
            const v = Math.max(0, Math.floor(parseNumberInput(line)));
            const used = new Set([...next, ...esopPrograms].map((li) => li.label));
            let n = 1; while (used.has(`Shareholder ${n}`)) n++;
            next.push(createLineItem("shares", `Shareholder ${n}`, 0, v));
          }
        }
      });
      updateShareholders(next);
    } else if (row >= shareholders.length && row < shareholders.length + esopPrograms.length) {
      const esopStart = row - shareholders.length;
      const next = [...esopPrograms];
      lines.forEach((line, i) => {
        const idx = esopStart + i;
        if (idx < next.length) {
          next[idx] = updateLineItemOutput(
            localCol === 0
              ? { ...next[idx], label: line }
              : { ...next[idx], change: Math.max(0, Math.floor(parseNumberInput(line)) - next[idx].inputTotal) }
          );
        } else {
          if (localCol === 0) {
            next.push(createLineItem("esop", line, 0, 0));
          } else {
            const v = Math.max(0, Math.floor(parseNumberInput(line)));
            const used = new Set([...shareholders, ...next].map((li) => li.label));
            let n = 1; while (used.has(`ESOP ${n}`)) n++;
            next.push(createLineItem("esop", `ESOP ${n}`, 0, v));
          }
        }
      });
      updateEsopPrograms(next);
    }
  };

  useEffect(() => {
    return registerPasteHandler((col, row, lines) => pasteHandlerFnRef.current(col, row, lines));
  }, [registerPasteHandler]);

  const clearHandlerFnRef = useRef<ClearHandler>(() => {});
  clearHandlerFnRef.current = (cells) => {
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
  };

  useEffect(() => {
    return registerClearHandler((cells) => clearHandlerFnRef.current(cells));
  }, [registerClearHandler]);

  return (
    <div className="rounded-xl border-0 bg-transparent p-0 min-w-[320px]">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="h-9 border-b border-zinc-600 text-left text-zinc-400 group relative">
              <th className="w-8 h-9 py-0 align-middle" aria-hidden>
                <InsertZone onInsert={() => insertShareholderAt(0)} label="Add shareholder" />
              </th>
              <th className="h-9 py-0 pr-4 align-middle font-medium text-sm">Shareholder</th>
              <th className="h-9 py-0 pr-4 align-middle font-medium w-28 text-right text-sm">Shares</th>
            </tr>
          </thead>
          <tbody className="text-zinc-400 overflow-visible">
            {shareholders.map((row, i) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600 group relative">
                <td className="w-8 h-8 py-0 pl-1 pr-0 align-middle">
                  <InsertZone
                    onInsert={() => insertShareholderAt(i + 1)}
                    label="Add shareholder"
                  />
                  <button
                    type="button"
                    onClick={() => removeShareholder(i)}
                    disabled={shareholders.length <= 1}
                    className="rounded p-0.5 text-zinc-400 hover:bg-zinc-600 hover:text-zinc-200 disabled:opacity-30 disabled:pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label={`Remove ${row.label}`}
                  >
                    ×
                  </button>
                </td>
                <td className="h-8 py-0 pr-4 align-middle">
                  <GridCell col={columnOffset + 0} row={i} isEmpty={row.label.trim() === ""}>
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        updateShareholder(i, { label: e.target.value })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      className={`input-cell w-full min-w-[80px] h-7 text-sm text-left bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-200 ${duplicateLabels.has(row.label) ? "text-red-400" : "text-zinc-400"}`}
                      tabIndex={0}
                    />
                  </GridCell>
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right">
                  <GridCell col={columnOffset + 1} row={i} isEmpty={row.inputTotal + row.change === 0}>
                    <FormattedShareInput
                      value={row.inputTotal + row.change}
                      onChange={(v) => updateShareholder(i, { change: Math.max(0, v - row.inputTotal) })}
                      className="input-cell w-20 h-7 text-sm text-right tabular-nums text-zinc-400 bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-200"
                      ariaLabel={`Shares for ${row.label}`}
                    />
                  </GridCell>
                </td>
              </tr>
            ))}
            <tr className="h-9 border-b border-zinc-600 bg-zinc-700/30 font-medium group relative">
              <td className="w-8 h-9 py-0">
                <InsertZone
                  onInsert={() => insertEsopAt(0)}
                  label="Add ESOP program"

                />
              </td>
              <td className="h-9 py-0 pr-4 align-middle text-zinc-400 text-sm">Total non-fully diluted</td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
                {totalNfd.toLocaleString("en-US")}
              </td>
            </tr>
            {esopPrograms.map((row, i) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600 group relative">
                <td className="w-8 h-8 py-0 pl-1 pr-0 align-middle">
                  <InsertZone
                    onInsert={() => insertEsopAt(i + 1)}
                    label="Add ESOP program"
  
                  />
                  <button
                    type="button"
                    onClick={() => removeEsop(i)}
                    className="rounded p-0.5 text-zinc-400 hover:bg-zinc-600 hover:text-zinc-200 opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label={`Remove ${row.label}`}
                  >
                    ×
                  </button>
                </td>
                <td className="h-8 py-0 pr-4 align-middle">
                  <GridCell col={columnOffset + 0} row={shareholders.length + i} isEmpty={row.label.trim() === ""}>
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        updateEsop(i, { label: e.target.value })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      className={`input-cell w-full min-w-[80px] h-7 text-sm text-left bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-300 ${duplicateLabels.has(row.label) ? "text-red-400" : "text-zinc-500"}`}
                      tabIndex={0}
                      aria-label="ESOP program name"
                    />
                  </GridCell>
                </td>
                <td className="h-8 py-0 pr-4 align-middle text-right">
                  <GridCell col={columnOffset + 1} row={shareholders.length + i} isEmpty={row.inputTotal + row.change === 0}>
                    <FormattedShareInput
                      value={row.inputTotal + row.change}
                      onChange={(v) => updateEsop(i, { change: Math.max(0, v - row.inputTotal) })}
                      className="input-cell w-20 h-7 text-sm text-right tabular-nums text-zinc-500 bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-300"
                      ariaLabel={`Options for ${row.label}`}
                    />
                  </GridCell>
                </td>
              </tr>
            ))}
            <tr className="h-9 bg-zinc-700/40 font-medium">
              <td className="w-8 h-9 py-0" />
              <td className="h-9 py-0 pr-4 align-middle text-zinc-400 text-sm">Total fully diluted</td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-400 text-sm">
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

function InsertZone({
  onInsert,
  label,
}: {
  onInsert: () => void;
  label: string;
}) {
  return (
    <div
      role="button"
      tabIndex={-1}
      onClick={(e) => { e.stopPropagation(); onInsert(); }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onInsert();
        }
      }}
      className="absolute left-0 right-0 h-[6px] z-20 bottom-0 translate-y-1/2 opacity-0 group-hover:opacity-100 cursor-pointer flex items-center justify-center"
      aria-label={label}
    >
      <span className="relative z-10 text-zinc-500 text-[10px] leading-none bg-zinc-900 px-0.5 rounded-sm select-none">
        +
      </span>
    </div>
  );
}
