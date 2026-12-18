"use client";

import { useState, useCallback } from "react";
import type { UpdateModuleOptions,
  CanvasModule,
  ModuleConfig,
  LineItem,
  OptionsPoolMode,
  OptionsPoolAutoTarget,
} from "@/types/modules";
import { MODULE_LABELS } from "@/types/modules";

interface OptionsPoolSettingsProps {
  module: CanvasModule;
  onUpdate: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  previousModule?: CanvasModule | null;
  allModules: CanvasModule[];
  onStartConnecting: (sourceModuleId: string, autoTargetIndex: number, sourceType?: "options-pool" | "convertible") => void;
  connectingState: { sourceModuleId: string; sourceType: string; autoTargetIndex: number } | null;
}

function normalizeMode(module: CanvasModule): OptionsPoolMode {
  return (module.config?.mode as OptionsPoolMode) ?? "manual";
}

function normalizeAutoTargets(module: CanvasModule): OptionsPoolAutoTarget[] {
  const raw = module.config?.autoTargets;
  return Array.isArray(raw) ? (raw as OptionsPoolAutoTarget[]) : [];
}

function PercentInput({
  value,
  onChange,
  className,
}: {
  value: number;
  onChange: (v: number) => void;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const formatted = (value * 100).toFixed(2) + "%";
  const editValue = String(Math.round(value * 10000) / 100);

  return (
    <input
      type="text"
      value={editing ? draft : formatted}
      onFocus={() => {
        setDraft(editValue);
        setEditing(true);
      }}
      onBlur={() => {
        const pct = parseFloat(draft.replace(/[^0-9.]/g, "")) || 0;
        onChange(Math.min(99.9, Math.max(0.01, pct)) / 100);
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onPointerDown={(e) => e.stopPropagation()}
      className={className}
      aria-label="Target % fully diluted"
    />
  );
}

export function OptionsPoolSettings({
  module,
  onUpdate,
  previousModule,
  allModules,
  onStartConnecting,
  connectingState,
}: OptionsPoolSettingsProps) {
  const mode = normalizeMode(module);
  const autoTargets = normalizeAutoTargets(module);

  const esopPrograms: LineItem[] = Array.isArray(previousModule?.config?.esopPrograms)
    ? (previousModule!.config!.esopPrograms as LineItem[])
    : [];

  const updateConfig = useCallback(
    (patch: Partial<{ mode: OptionsPoolMode; autoTargets: OptionsPoolAutoTarget[] }>) => {
      onUpdate(module.id, { ...module.config, ...patch });
    },
    [module.id, module.config, onUpdate]
  );

  function setMode(m: OptionsPoolMode) {
    const nextTargets =
      m === "automatic" && autoTargets.length === 0 && esopPrograms.length > 0
        ? [{ esopProgramId: esopPrograms[0].id, targetFdPct: 0.1, connectedModuleId: null }]
        : autoTargets;
    updateConfig({ mode: m, autoTargets: nextTargets });
  }

  function addTarget() {
    const usedIds = new Set(autoTargets.map((t) => t.esopProgramId));
    const next = esopPrograms.find((p) => !usedIds.has(p.id));
    if (!next) return;
    updateConfig({
      autoTargets: [
        ...autoTargets,
        { esopProgramId: next.id, targetFdPct: 0.1, connectedModuleId: null },
      ],
    });
  }

  function removeTarget(i: number) {
    updateConfig({ autoTargets: autoTargets.filter((_, idx) => idx !== i) });
  }

  function patchTarget(i: number, patch: Partial<OptionsPoolAutoTarget>) {
    updateConfig({
      autoTargets: autoTargets.map((t, idx) => (idx === i ? { ...t, ...patch } : t)),
    });
  }

  const selectClass =
    "bg-zinc-900/80 border border-zinc-600 rounded text-zinc-300 text-xs px-2 py-1.5 h-7 focus:outline-none focus:ring-1 focus:ring-zinc-500 cursor-pointer";

  const inputCellClass =
    "input-cell w-20 h-7 text-sm text-right tabular-nums text-zinc-300 bg-transparent border border-zinc-600 rounded px-2 py-0 focus:outline-none focus:ring-1 focus:ring-zinc-500 focus:text-zinc-200";

  return (
    <div className="rounded-xl border border-emerald-500/30 bg-zinc-800/80 shadow-lg flex-shrink-0 mb-2 cap-table-interactive">
      <div className="flex items-center border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2 h-10 min-h-10 box-border">
        <span className="text-emerald-400 text-xs font-medium uppercase tracking-wider">
          ESOP settings
        </span>
      </div>

      <div className="px-4 pt-3 pb-4 flex flex-col gap-3">
        {/* Mode row */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-zinc-400 whitespace-nowrap">Mode</span>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as OptionsPoolMode)}
            onPointerDown={(e) => e.stopPropagation()}
            className={selectClass}
          >
            <option value="manual">Manual</option>
            <option value="automatic">Automatic</option>
          </select>
        </div>

        {/* Automatic targets */}
        {mode === "automatic" && (
          <div className="flex flex-col gap-2">
            {autoTargets.map((target, i) => {
              const connectedModule = target.connectedModuleId
                ? allModules.find((m) => m.id === target.connectedModuleId)
                : null;
              const isThisConnecting =
                connectingState?.sourceModuleId === module.id &&
                connectingState?.sourceType === "options-pool" &&
                connectingState?.autoTargetIndex === i;
              const usedIds = new Set(
                autoTargets.filter((_, idx) => idx !== i).map((t) => t.esopProgramId)
              );

              return (
                <div key={i} className="flex items-center gap-2">
                  {/* ESOP program dropdown */}
                  <select
                    value={target.esopProgramId}
                    onChange={(e) => patchTarget(i, { esopProgramId: e.target.value })}
                    onPointerDown={(e) => e.stopPropagation()}
                    className={selectClass}
                  >
                    {esopPrograms.map((p) => (
                      <option key={p.id} value={p.id} disabled={usedIds.has(p.id)}>
                        {p.label}
                      </option>
                    ))}
                    {esopPrograms.length === 0 && (
                      <option value="" disabled>
                        No programs
                      </option>
                    )}
                  </select>

                  {/* Target %fd */}
                  <PercentInput
                    value={target.targetFdPct}
                    onChange={(v) => patchTarget(i, { targetFdPct: v })}
                    className={inputCellClass}
                  />

                  {/* Connection status */}
                  <button
                    title={
                      isThisConnecting
                        ? "Click a module to connect…"
                        : connectedModule
                        ? `Connected to: ${MODULE_LABELS[connectedModule.type] ?? connectedModule.id}`
                        : "Click to connect to a module"
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onStartConnecting(module.id, i);
                    }}
                    className={`w-6 h-6 flex items-center justify-center rounded-full border transition-colors flex-shrink-0
                      ${isThisConnecting
                        ? "border-zinc-400 bg-zinc-400/20 animate-pulse text-zinc-300"
                        : connectedModule
                        ? "border-emerald-500 bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30"
                        : "border-zinc-600 bg-transparent text-zinc-500 hover:border-zinc-400 hover:text-zinc-300"
                      }`}
                    aria-label="Connection status"
                  >
                    <span className="text-[10px] leading-none">
                      {isThisConnecting ? "…" : connectedModule ? "●" : "○"}
                    </span>
                  </button>

                  {/* Remove */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      removeTarget(i);
                    }}
                    className="w-5 h-5 flex items-center justify-center text-zinc-600 hover:text-zinc-300 transition-colors flex-shrink-0"
                    aria-label="Remove target"
                  >
                    <span className="text-xs leading-none">×</span>
                  </button>
                </div>
              );
            })}

            {/* Add button */}
            {autoTargets.length < esopPrograms.length && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  addTarget();
                }}
                className="self-start text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                + Add automatic ESOP
              </button>
            )}

            {esopPrograms.length === 0 && (
              <span className="text-xs text-zinc-600 italic">
                No ESOP programs in previous module
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
