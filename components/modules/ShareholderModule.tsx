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
            <tr className="h-[34px] text-left text-zinc-400">
              <th className="w-8 h-[34px] py-0 align-middle" aria-hidden />
              <th className="h-[34px] py-0 pr-4 align-middle font-medium text-sm">Shareholder</th>
              <th className="h-[34px] py-0 pr-4 align-middle font-medium w-28 text-right text-sm">Shares</th>
            </tr>
          </thead>
          <tbody className="text-zinc-200 overflow-visible">
            <InsertRow
              onInsert={() => insertShareholderAt(0)}
              label="Add shareholder"
            />
            {shareholders.map((row, i) => (
              <Fragment key={row.id}>
                <tr className="h-[30px] group relative">
                  <td className="w-8 h-[30px] py-0 pl-1 pr-0 align-middle">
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
                  <td className="h-[30px] py-0 pr-4 align-middle">
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        updateShareholder(i, { label: e.target.value })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      className="input-cell w-full min-w-[80px] h-7 text-sm text-left text-zinc-400 bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-200"
                      tabIndex={0}
                    />
                  </td>
                  <td className="h-[30px] py-0 pr-4 align-middle text-right">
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
                      className="input-cell w-20 h-7 text-sm text-right tabular-nums text-zinc-400 bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-200 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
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
            <tr className="h-[34px] bg-zinc-700/30 font-medium">
              <td className="w-8 h-[34px] py-0" />
              <td className="h-[34px] py-0 pr-4 align-middle text-zinc-400 text-sm">Total non-fully diluted</td>
              <td className="h-[34px] py-0 pr-4 align-middle text-right tabular-nums text-zinc-200 text-sm">
                {totalNfd}
              </td>
            </tr>
            <InsertRow
              onInsert={() => insertEsopAt(0)}
              label="Add ESOP program"
              matchRowAbove
            />
            {esopPrograms.map((row, i) => (
              <Fragment key={row.id}>
                <tr className="h-[30px] group relative">
                  <td className="w-8 h-[30px] py-0 pl-1 pr-0 align-middle">
                    <button
                      type="button"
                      onClick={() => removeEsop(i)}
                      className="rounded p-0.5 text-zinc-400 hover:bg-zinc-600 hover:text-zinc-200 opacity-0 group-hover:opacity-100 transition-opacity"
                      aria-label={`Remove ${row.label}`}
                    >
                      ×
                    </button>
                  </td>
                  <td className="h-[30px] py-0 pr-4 align-middle">
                    <input
                      type="text"
                      value={row.label}
                      onChange={(e) =>
                        updateEsop(i, { label: e.target.value })
                      }
                      onPointerDown={(e) => e.stopPropagation()}
                      className="input-cell w-full min-w-[80px] h-7 text-sm text-left text-zinc-500 bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-300"
                      tabIndex={0}
                      aria-label="ESOP program name"
                    />
                  </td>
                  <td className="h-[30px] py-0 pr-4 align-middle text-right">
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
                      className="input-cell w-20 h-7 text-sm text-right tabular-nums text-zinc-500 bg-transparent border-0 rounded-none px-0 py-0 focus:outline-none focus:ring-0 focus:bg-zinc-800/40 focus:text-zinc-300 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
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
            <tr className="h-9 bg-zinc-700/40 font-medium">
              <td className="w-8 h-9 py-0" />
              <td className="h-9 py-0 pr-4 align-middle text-zinc-300 text-sm">Total fully diluted</td>
              <td className="h-9 py-0 pr-4 align-middle text-right tabular-nums text-zinc-200 text-sm">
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
  matchRowAbove = false,
}: {
  onInsert: () => void;
  label: string;
  matchRowAbove?: boolean;
}) {
  const [hover, setHover] = useState(false);

  const baseBg = matchRowAbove ? "bg-zinc-700/30" : "hover:bg-zinc-800/30";

  return (
    <tr
      className="border-b border-zinc-600 align-middle"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <td colSpan={3} className="p-0 align-middle align-top">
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
            flex items-center justify-center w-full cursor-pointer select-none
            transition-all duration-150 ease-out overflow-hidden
            ${hover ? "h-6 bg-zinc-700/50" : `h-0.5 ${baseBg}`}
          `}
          aria-label={label}
        >
          <span
            className={`text-zinc-500 text-sm font-medium leading-none transition-opacity duration-100 ${hover ? "opacity-100" : "opacity-0 pointer-events-none"}`}
          >
            +
          </span>
        </div>
      </td>
    </tr>
  );
}
