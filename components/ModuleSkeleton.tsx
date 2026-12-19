"use client";

import type { ModuleTypeId } from "@/types/modules";
import { MODULE_THEME, MODULE_HEADER_LABELS, MODULE_SKELETON } from "./moduleTheme";

interface ModuleSkeletonProps {
  moduleType: ModuleTypeId;
  width: number;
  /** Full column height (matches the row's other columns, which all stretch to the tallest). */
  height: number;
  shareholderCount: number;
  esopCount: number;
}

function Bar({ w, strong = false }: { w: string; strong?: boolean }) {
  return (
    <span
      aria-hidden
      className={`block h-[6px] ${strong ? "bg-ink-dim" : "bg-ink-line"}`}
      style={{ width: w }}
    />
  );
}

/** Row widths cycle so the preview reads as "content", not a uniform grid. */
const ROW_WIDTHS = ["58%", "44%", "66%", "38%", "52%"];

/**
 * Abstract, calculation-free preview of a module: the real band, then grey bars standing in for
 * settings and one bar row per shareholder line (same row heights as `.sheet-table`).
 */
export function ModuleSkeleton({ moduleType, width, height, shareholderCount, esopCount }: ModuleSkeletonProps) {
  const accent = MODULE_THEME[moduleType].accent;
  const { settingsRows } = MODULE_SKELETON[moduleType];

  const row = (key: string, i: number, h = "h-8") => (
    <div key={key} className={`${h} flex items-center justify-end border-b border-ink-hair px-3`}>
      <Bar w={ROW_WIDTHS[i % ROW_WIDTHS.length]} />
    </div>
  );

  return (
    <div className="flex flex-col bg-ink-bg" style={{ width, height }}>
      <div className={`band ${accent ? "" : "band-outline"}`} style={accent ? { background: accent } : undefined}>
        <span>{MODULE_HEADER_LABELS[moduleType]}</span>
      </div>
      <div className="sheet">
        {settingsRows > 0 && <Bar w="34%" strong />}
        <div className="flex flex-col">
          {Array.from({ length: settingsRows }, (_, i) => (
            <div key={i} className="flex min-h-[23px] items-center justify-between gap-4 border-b border-ink-hair">
              <Bar w={ROW_WIDTHS[(i + 2) % ROW_WIDTHS.length]} />
              <Bar w="18%" strong />
            </div>
          ))}
        </div>
      </div>
      <div className="table-block !pt-3">
        <div className="border-t-2 border-ink-text">
          <div className="flex h-9 items-center justify-end border-b border-ink-line px-3">
            <Bar w="40%" strong />
          </div>
          {Array.from({ length: shareholderCount }, (_, i) => row(`s${i}`, i))}
          <div className="flex h-9 items-center justify-end border-y border-ink-dim bg-ink-raise px-3">
            <Bar w="48%" strong />
          </div>
          {Array.from({ length: esopCount }, (_, i) => row(`e${i}`, i + shareholderCount))}
          <div className="flex h-9 items-center justify-end bg-ink-text px-3">
            <span aria-hidden className="block h-[6px] w-1/2 bg-[#0a0a0a]/30" />
          </div>
        </div>
      </div>
    </div>
  );
}
