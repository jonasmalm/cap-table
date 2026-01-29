"use client";

import { useCallback, useState, Fragment } from "react";
import type { CanvasModule, LineItem, ModuleLineItemsConfig } from "@/types/modules";
import {
  createLineItem,
  defaultShareholderConfig,
} from "@/types/modules";

interface ShareholderModuleProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: Partial<ModuleLineItemsConfig>) => void;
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

export function ShareholderModule({ module, onUpdate }: ShareholderModuleProps) {
  const config = normalizeConfig(module);
  const { shareholders, esopPrograms } = config;

  const totalNfd = shareholders.reduce((s, i) => s + (i.inputTotal + i.change), 0);
  const totalFd = totalNfd + esopPrograms.reduce((s, i) => s + (i.inputTotal + i.change), 0);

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
      const next = [...shareholders];
      next.splice(index, 0, createLineItem("shares", "New", 0, 0));
      updateShareholders(next);
    },
    [shareholders, updateShareholders]
  );

  const insertEsopAt = useCallback(
    (index: number) => {
      const next = [...esopPrograms];
      const n = index + 1;
      next.splice(index, 0, createLineItem("esop", `ESOP ${n}`, 0, 0));
      updateEsopPrograms(next);
    },
    [esopPrograms, updateEsopPrograms]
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

  return (
    <div className="rounded-xl border-0 bg-transparent p-0 min-w-[320px]">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-zinc-600 text-left text-zinc-400">
              <th className="w-8 py-2" aria-hidden />
              <th className="py-2 pr-4 font-medium">Shareholder</th>
              <th className="py-2 pr-4 font-medium w-28 text-right">Shares</th>
            </tr>
          </thead>
          <tbody className="text-zinc-200 overflow-visible">
            {shareholders.map((row, i) => (
              <Fragment key={row.id}>
                <tr className="group relative">
                  <td className="w-8 py-1.5 pl-1 pr-0 align-middle">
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
                  <td className="py-1.5 pr-4">
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        updateShareholder(i, { label: e.target.value })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      className="w-full min-w-[80px] rounded border border-zinc-600 bg-zinc-900/80 px-2 py-1.5 text-left text-zinc-200 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      tabIndex={0}
                    />
                  </td>
                  <td className="py-1.5 pr-4 text-right">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={row.inputTotal + row.change}
                      onChange={(e) => {
                        const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
                        updateShareholder(i, {
                          change: Math.max(0, v - row.inputTotal),
                        });
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="w-20 rounded border border-zinc-600 bg-zinc-900/80 px-2 py-1.5 text-right text-zinc-200 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      aria-label={`Shares for ${row.label}`}
                    />
                  </td>
                </tr>
                <InsertRow
                  onInsert={() => insertShareholderAt(i + 1)}
                  label="Add shareholder"
                />
              </Fragment>
            ))}
            <tr className="border-b border-zinc-600 bg-zinc-700/30 font-medium">
              <td className="w-8 py-2" />
              <td className="py-2 pr-4 text-zinc-400">Total non-fully diluted</td>
              <td className="py-2 pr-4 text-right tabular-nums text-zinc-200">
                {totalNfd}
              </td>
            </tr>
            {esopPrograms.map((row, i) => (
              <Fragment key={row.id}>
                <tr className="group relative">
                  <td className="w-8 py-1.5 pl-1 pr-0 align-middle">
                    <button
                      type="button"
                      onClick={() => removeEsop(i)}
                      className="rounded p-0.5 text-zinc-400 hover:bg-zinc-600 hover:text-zinc-200 opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-label={`Remove ${row.label}`}
                    >
                      ×
                    </button>
                  </td>
                  <td className="py-1.5 pr-4">
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        updateEsop(i, { label: e.target.value })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      className="w-full min-w-[80px] rounded border border-zinc-600 bg-zinc-900/80 px-2 py-1.5 text-left text-zinc-200 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      tabIndex={0}
                      aria-label="ESOP program name"
                    />
                  </td>
                  <td className="py-1.5 pr-4 text-right">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={row.inputTotal + row.change}
                      onChange={(e) => {
                        const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
                        updateEsop(i, {
                          change: Math.max(0, v - row.inputTotal),
                        });
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="w-20 rounded border border-zinc-600 bg-zinc-900/80 px-2 py-1.5 text-right text-zinc-200 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      aria-label={`Options for ${row.label}`}
                    />
                  </td>
                </tr>
                <InsertRow
                  onInsert={() => insertEsopAt(i + 1)}
                  label="Add ESOP program"
                />
              </Fragment>
            ))}
            <tr className="bg-zinc-700/40 font-medium">
              <td className="w-8 py-2" />
              <td className="py-2 pr-4 text-zinc-300">Total fully diluted</td>
              <td className="py-2 pr-4 text-right tabular-nums text-zinc-200">
                {totalFd}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function InsertRow({
  onInsert,
  label,
}: {
  onInsert: () => void;
  label: string;
}) {
  const [hover, setHover] = useState(false);

  const baseHeight = 16;
  const expandedHeight = 24;
  const marginOffset = hover ? (baseHeight - expandedHeight) / 2 : 0;

  return (
    <tr
      className="border-0 align-middle overflow-visible relative"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <td
        colSpan={3}
        className="border-0 align-middle overflow-visible p-0"
        style={{ height: baseHeight, verticalAlign: "middle" }}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={onInsert}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onInsert();
            }
          }}
          className={`
            flex items-center justify-center cursor-pointer select-none w-full relative
            transition-all duration-200 ease-out
            ${hover ? "bg-zinc-700/50 z-10" : "bg-transparent hover:bg-zinc-800/30"}
          `}
          style={{
            height: hover ? expandedHeight : baseHeight,
            minHeight: hover ? expandedHeight : baseHeight,
            marginTop: marginOffset,
          }}
          aria-label={label}
        >
          {/* Line is always centered in the expanding element */}
          <div
            className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px bg-zinc-600 pointer-events-none"
            aria-hidden
          />
          {hover && (
            <span className="text-zinc-400 text-sm font-medium leading-none relative z-[1]">
              +
            </span>
          )}
        </div>
      </td>
    </tr>
  );
}
