"use client";

import { Fragment, useRef, useCallback, useEffect } from "react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import type { CanvasModule, ModuleTypeId, ModuleConfig, LineItem } from "@/types/modules";
import { ModuleRenderer, ModuleSettingsRenderer } from "./modules";
import { DropSlot } from "./DropSlot";
import { useDndContext, useDraggable, useDroppable } from "@dnd-kit/core";

export const DELETE_ZONE_ID = "delete-zone";

function DeleteDropZone() {
  const { setNodeRef, isOver } = useDroppable({
    id: DELETE_ZONE_ID,
    data: { type: "delete" as const },
  });
  const { active } = useDndContext();
  const isDragActive = active !== null;
  const isDraggingModule = active?.data?.current?.type === "module";

  return (
    <div
      ref={setNodeRef}
      className={`
        flex-shrink-0 flex items-center justify-center rounded-lg border-2 border-dashed overflow-hidden
        w-full max-w-full transition-all duration-150
        ${isDragActive ? "min-h-12 mb-3" : "min-h-0 h-0 border-transparent bg-transparent"}
        ${isDragActive && (isOver && isDraggingModule
          ? "border-red-500 bg-red-500/20"
          : "border-red-900/60 bg-red-950/40")}
      `}
    >
      {isDragActive && (
        <span className={`text-sm font-medium whitespace-nowrap ${isOver && isDraggingModule ? "text-red-400" : "text-red-600/80"}`}>
          Drop here to remove module
        </span>
      )}
    </div>
  );
}

/** Header title per module type. Shareholder uses FixedModuleCard ("Base"); others use this in DraggableModuleCard. */
const MODULE_HEADER_LABELS: Record<ModuleTypeId, string> = {
  shareholder: "Base",
  "priced-round": "Priced round",
  "options-pool": "New ESOP",
  totals: "Totals",
};

interface CanvasProps {
  modules: CanvasModule[];
  onUpdateModule?: (moduleId: string, config: ModuleConfig) => void;
}

function DraggableModuleCard({
  module,
  children,
  isLastModule,
}: {
  module: CanvasModule;
  children: React.ReactNode;
  isLastModule: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: module.id,
    data: { type: "module" as const, id: module.id },
  });

  // All draggable modules (non-shareholder) share the same header style with title + drag handle
  const headerTitle = MODULE_HEADER_LABELS[module.type];

  // No left padding (tables align); right padding only on rightmost module
  const contentPaddingClass = isLastModule ? "pl-0 pr-4 pt-4 pb-4" : "pl-0 pr-0 pt-4 pb-4";

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col rounded-xl border border-zinc-700 bg-zinc-800/80 shadow-lg flex-shrink-0 ${
        isDragging ? "opacity-60" : ""
      }`}
    >
      <div
        {...listeners}
        {...attributes}
        className={`${moduleHeaderBarClass} justify-between touch-none cursor-grab active:cursor-grabbing cap-table-interactive`}
        aria-label="Drag to reorder"
      >
        <span className="text-zinc-500 text-xs font-medium uppercase tracking-wider">
          {headerTitle}
        </span>
        <span className="text-zinc-500 text-xs">⋮⋮</span>
      </div>
      <div className={`${contentPaddingClass} cap-table-interactive`}>{children}</div>
    </div>
  );
}

const moduleHeaderBarClass =
  "flex items-center border-b border-zinc-700 px-4 py-2 h-10 min-h-10 box-border";

import React from "react";

const FixedModuleCard = React.forwardRef<
  HTMLDivElement,
  { children: React.ReactNode; isOnlyModule: boolean }
>(function FixedModuleCard({ children, isOnlyModule }, ref) {
  // Left padding (table inset from container); right padding only when also the rightmost/only module
  const contentPaddingClass = isOnlyModule ? "pl-4 pr-4 pt-4 pb-4" : "pl-4 pr-0 pt-4 pb-4";

  return (
    <div ref={ref} className="flex flex-col rounded-xl border border-zinc-700 bg-zinc-800/80 shadow-lg flex-shrink-0">
      <div className={`${moduleHeaderBarClass} cap-table-interactive`}>
        <span className="text-zinc-500 text-xs font-medium uppercase tracking-wider">
          {MODULE_HEADER_LABELS.shareholder}
        </span>
      </div>
      <div className={`${contentPaddingClass} cap-table-interactive`}>{children}</div>
    </div>
  );
});

/** For Totals modules, use the most recent non-totals module for display data (Totals modules don't store line items). */
function getDisplaySourceForTotals(
  modules: CanvasModule[],
  currentIndex: number
): CanvasModule | null {
  for (let i = currentIndex - 1; i >= 0; i--) {
    if (modules[i].type !== "totals") return modules[i];
  }
  return null;
}

/**
 * Find the most recent module that actually stores line item data (skips Totals,
 * which derive their display from another source and don't persist line items).
 */
function getPreviousDataModule(
  modules: CanvasModule[],
  currentIndex: number
): CanvasModule | null {
  for (let i = currentIndex - 1; i >= 0; i--) {
    if (modules[i].type !== "totals") return modules[i];
  }
  return null;
}

export function Canvas({ modules, onUpdateModule }: CanvasProps) {
  const shareholder = modules[0];
  const rest = modules.slice(1);

  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const moduleCardRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  const updateFrozenColumn = useCallback((scale = 1) => {
    if (!moduleCardRef.current || !canvasContainerRef.current || !overlayRef.current) return;
    const cardRect = moduleCardRef.current.getBoundingClientRect();
    const canvasRect = canvasContainerRef.current.getBoundingClientRect();
    // Name column starts ~49px from the card's left edge (1px border + 16px pl-4 + 32px w-8 insert zone)
    const nameColLeft = cardRect.left + 49 * scale;
    // Trigger early by the overlay's pl-4 (16px) so the name text position matches on activation
    const visible = nameColLeft < canvasRect.left + 16 * scale;
    overlayRef.current.style.display = visible ? "flex" : "none";
    overlayRef.current.style.top = `${cardRect.top - canvasRect.top}px`;
    overlayRef.current.style.transform = `scale(${scale})`;
  }, []);

  useEffect(() => {
    updateFrozenColumn();
  }, [updateFrozenColumn]);

  const shareholders = (shareholder?.config?.shareholders ?? []) as LineItem[];
  const esopPrograms = (shareholder?.config?.esopPrograms ?? []) as LineItem[];

  return (
    <div ref={canvasContainerRef} className="flex-1 min-h-0 relative overflow-hidden">
      <TransformWrapper
        initialScale={1}
        minScale={0.25}
        maxScale={2}
        centerOnInit
        limitToBounds={false}
        panning={{
          velocityDisabled: true,
          excluded: ["cap-table-interactive"],
        }}
        doubleClick={{
          mode: "reset",
          excluded: ["input", "textarea"],
        }}
        onTransformed={(_, state) => updateFrozenColumn(state.scale)}
      >
        <TransformComponent
          wrapperClass="!w-full !h-full"
          contentClass="!w-full !h-full flex flex-col items-center pt-12 pb-24"
        >
          <div className="w-full max-w-full flex-shrink-0 px-4">
            <DeleteDropZone />
          </div>
          <div className="flex flex-row items-stretch gap-0 min-w-max px-4">
            {shareholder && (
              <div className="flex flex-col justify-end">
                <FixedModuleCard ref={moduleCardRef} isOnlyModule={rest.length === 0}>
                  <ModuleRenderer
                    module={shareholder}
                    onUpdate={onUpdateModule}
                  />
                </FixedModuleCard>
              </div>
            )}
            <DropSlot index={1} />
            {rest.map((mod, i) => {
              const previousModule = getPreviousDataModule(modules, i + 1);
              const displaySource =
                mod.type === "totals"
                  ? getDisplaySourceForTotals(modules, i + 1)
                  : previousModule;
              return (
                <Fragment key={mod.id}>
                  <div className="flex flex-col justify-end">
                    <ModuleSettingsRenderer
                      module={mod}
                      onUpdate={onUpdateModule}
                      previousModule={previousModule}
                    />
                    <DraggableModuleCard module={mod} isLastModule={i === rest.length - 1}>
                      <ModuleRenderer
                        module={mod}
                        onUpdate={onUpdateModule}
                        previousModule={previousModule}
                        displaySource={displaySource}
                      />
                    </DraggableModuleCard>
                  </div>
                  <DropSlot index={i + 2} />
                </Fragment>
              );
            })}
          </div>
        </TransformComponent>
      </TransformWrapper>
      {shareholder && (
        <FrozenNameColumn
          ref={overlayRef}
          shareholders={shareholders}
          esopPrograms={esopPrograms}
        />
      )}
    </div>
  );
}

const FrozenNameColumn = React.forwardRef<
  HTMLDivElement,
  { shareholders: LineItem[]; esopPrograms: LineItem[] }
>(function FrozenNameColumn({ shareholders, esopPrograms }, ref) {
  return (
    <div
      ref={ref}
      className="absolute left-0 z-50 flex-col rounded-l-xl border border-zinc-700 bg-zinc-800 pointer-events-none shadow-[4px_0_20px_rgba(0,0,0,0.6)]"
      style={{ display: "none", top: 0, transformOrigin: "top left" }}
    >
      <div className={`${moduleHeaderBarClass}`}>
        <span className="text-zinc-500 text-xs font-medium uppercase tracking-wider">Base</span>
      </div>
      <div className="pl-4 pt-4 pb-4">
        <table className="text-sm border-collapse">
          <thead>
            <tr className="h-9 border-b border-zinc-600 text-left text-zinc-400">
              <th className="h-9 py-0 pr-6 align-middle font-medium text-sm whitespace-nowrap">Shareholder</th>
            </tr>
          </thead>
          <tbody>
            {shareholders.map((row) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600">
                <td className="h-8 py-0 pr-6 align-middle">
                  <span className="block h-7 text-sm text-zinc-400 leading-7 whitespace-nowrap overflow-hidden text-ellipsis max-w-[180px]">
                    {row.label}
                  </span>
                </td>
              </tr>
            ))}
            <tr className="h-9 border-b border-zinc-600 bg-zinc-700/40 font-medium">
              <td className="h-9 py-0 pr-6 align-middle text-zinc-400 text-sm whitespace-nowrap">
                Total non-fully diluted
              </td>
            </tr>
            {esopPrograms.map((row) => (
              <tr key={row.id} className="h-8 border-b border-zinc-600">
                <td className="h-8 py-0 pr-6 align-middle">
                  <span className="block h-7 text-sm text-zinc-500 leading-7 whitespace-nowrap overflow-hidden text-ellipsis max-w-[180px]">
                    {row.label}
                  </span>
                </td>
              </tr>
            ))}
            <tr className="h-9 bg-zinc-700/60 font-medium">
              <td className="h-9 py-0 pr-6 align-middle text-zinc-300 text-sm whitespace-nowrap">
                Total fully diluted
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
});
