"use client";

import { Fragment } from "react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import type { CanvasModule } from "@/types/modules";
import { ModuleRenderer } from "./modules";
import { DropSlot } from "./DropSlot";
import { useDraggable } from "@dnd-kit/core";

interface CanvasProps {
  modules: CanvasModule[];
  onUpdateModule?: (
    moduleId: string,
    config: Partial<import("@/types/modules").ModuleLineItemsConfig>
  ) => void;
}

function DraggableModuleCard({
  module,
  children,
}: {
  module: CanvasModule;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: module.id,
    data: { type: "module" as const, id: module.id },
  });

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
        className="flex cursor-grab items-center justify-end border-b border-zinc-700 px-3 py-1.5 touch-none active:cursor-grabbing"
        aria-label="Drag to reorder"
      >
        <span className="text-zinc-500 text-xs">⋮⋮</span>
      </div>
      <div className="p-4 cap-table-interactive">{children}</div>
    </div>
  );
}

function FixedModuleCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col rounded-xl border border-zinc-700 bg-zinc-800/80 shadow-lg flex-shrink-0">
      <div className="border-b border-zinc-700 px-4 py-2">
        <span className="text-zinc-500 text-xs font-medium uppercase tracking-wider">
          Base
        </span>
      </div>
      <div className="p-4 cap-table-interactive">{children}</div>
    </div>
  );
}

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

export function Canvas({ modules, onUpdateModule }: CanvasProps) {
  const shareholder = modules[0];
  const rest = modules.slice(1);

  return (
    <div className="flex-1 min-h-0 relative">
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
        doubleClick={{ mode: "reset" }}
      >
        <TransformComponent
          wrapperClass="!w-full !h-full"
          contentClass="!w-full !h-full flex items-start justify-center pt-12 pb-24 overflow-x-auto"
        >
          <div className="flex flex-row items-start gap-2 min-w-max px-4">
            {shareholder && (
              <FixedModuleCard>
                <ModuleRenderer
                  module={shareholder}
                  onUpdate={onUpdateModule}
                />
              </FixedModuleCard>
            )}
            <DropSlot index={1}>
              <span className="text-zinc-500 text-sm whitespace-nowrap">
                Drop module here
              </span>
            </DropSlot>
            {rest.map((mod, i) => {
              const previousModule = i === 0 ? shareholder ?? null : rest[i - 1];
              const displaySource =
                mod.type === "totals"
                  ? getDisplaySourceForTotals(modules, i + 1)
                  : previousModule;
              return (
                <Fragment key={mod.id}>
                  <DraggableModuleCard module={mod}>
                    <ModuleRenderer
                      module={mod}
                      onUpdate={onUpdateModule}
                      previousModule={previousModule}
                      displaySource={displaySource}
                    />
                  </DraggableModuleCard>
                  <DropSlot index={i + 2} />
                </Fragment>
              );
            })}
          </div>
        </TransformComponent>
      </TransformWrapper>
    </div>
  );
}
