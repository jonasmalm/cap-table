"use client";

import { useState, useCallback } from "react";
import { useEditKeys } from "@/components/useEditKeys";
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
  const { onKeyDown, consumeCancel } = useEditKeys();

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
        if (consumeCancel()) {
          setEditing(false);
          return;
        }
        const pct = parseFloat(draft.replace(/[^0-9.]/g, "")) || 0;
        onChange(Math.min(99.9, Math.max(0.01, pct)) / 100);
        setEditing(false);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={onKeyDown}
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
    "field";

  const inputCellClass =
    "input-cell field w-20 text-right";

  return (
    <div className="flex flex-col gap-4">
      <span className="sheet-label text-ink-text">ESOP settings</span>

      <div className="flex flex-col gap-3">
        {/* Mode row */}
        <div className="sheet-row">
          <span className="sheet-row-label">Mode</span>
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
          <div className="flex flex-col">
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
                <div key={i} className="sheet-row justify-start gap-2">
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
                    className={`chip
                ${isThisConnecting
                  ? "text-mod-pool-text bg-mod-pool/20 animate-pulse"
                  : connectedModule
                  ? "text-mod-pool-text bg-mod-pool/15 hover:bg-mod-pool/30"
                  : "text-ink-muted hover:text-ink-text"
                }`}
                    aria-label="Connection status"
                  >
                    <span aria-hidden className={`chip-dot ${isThisConnecting || connectedModule ? "chip-dot-on" : ""}`} />
                  </button>

                  {/* Remove */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      removeTarget(i);
                    }}
                    className="w-5 h-5 flex items-center justify-center text-ink-dim hover:text-ink-text transition-colors flex-shrink-0"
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
                className="self-start mt-2 text-[11px] text-ink-muted hover:text-ink-text transition-colors"
              >
                + Add automatic ESOP
              </button>
            )}

            {esopPrograms.length === 0 && (
              <span className="text-[11px] text-ink-dim italic">
                No ESOP programs in previous module
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
