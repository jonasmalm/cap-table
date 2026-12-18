"use client";

import { useState, useCallback, useEffect } from "react";
import {
  DndContext,
  DragEndEvent,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { CollisionDetection, UniqueIdentifier } from "@dnd-kit/core";
import type { CanvasModule, ModuleTypeId, ModuleConfig, LineItem, UpdateModuleOptions } from "@/types/modules";
import { getDefaultConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { serializeModules, deserializeModules } from "@/lib/serialization";
import { ModulePalette } from "@/components/ModulePalette";
import { Canvas, DELETE_ZONE_ID } from "@/components/Canvas";
import { GridNavigationProvider } from "@/contexts/GridNavigationContext";
import { useUndoableState } from "@/lib/useUndoableState";

function nextId() {
  return `mod-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Pointer-driven hit testing.
 *
 * The default `rectIntersection` ranks by how much of the *dragged element* overlaps a
 * target. Since the dragged element is a whole module card and the insertion slots are
 * 24px slivers, a slot could essentially never win. Instead: the delete zone wins if the
 * pointer is inside it, otherwise the insertion gap nearest the pointer lights up.
 */
const collisionDetection: CollisionDetection = (args) => {
  const { droppableContainers, droppableRects, pointerCoordinates } = args;

  // The delete zone is a large, screen-fixed target — if the pointer is over it, it wins outright.
  const deleteHit = pointerWithin(args).find((c) => c.id === DELETE_ZONE_ID);
  if (deleteHit) return [deleteHit];

  if (!pointerCoordinates) return [];

  // Snap to the nearest insertion slot horizontally, but only while the pointer is level
  // with the module row. Slots are `items-stretch`, so their rects give us that band.
  let best: { id: UniqueIdentifier; distance: number } | null = null;

  for (const container of droppableContainers) {
    if (container.data.current?.type !== "slot") continue;

    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    if (pointerCoordinates.y < rect.top || pointerCoordinates.y > rect.top + rect.height) continue;

    const distance = Math.abs(pointerCoordinates.x - (rect.left + rect.width / 2));
    if (!best || distance < best.distance) {
      best = { id: container.id, distance };
    }
  }

  return best ? [{ id: best.id }] : [];
};

function insertModule(modules: CanvasModule[], index: number, module: CanvasModule): CanvasModule[] {
  const out = [...modules];
  out.splice(index, 0, module);
  return out;
}

function removeModule(modules: CanvasModule[], id: string): CanvasModule[] {
  return modules.filter((m) => m.id !== id);
}

function moveModule(modules: CanvasModule[], id: string, toIndex: number): CanvasModule[] {
  const current = modules.findIndex((m) => m.id === id);
  if (current === -1) return modules;
  const mod = modules[current];
  const without = removeModule(modules, id);
  return insertModule(without, toIndex > current ? toIndex - 1 : toIndex, mod);
}

const initialModules: CanvasModule[] = [
  {
    id: SHAREHOLDER_MODULE_ID,
    type: "shareholder",
    config: getDefaultConfig("shareholder"),
  },
];

export default function Home() {
  // Undo/redo history is kept in memory only; it is never part of the JSON export.
  const {
    state: modules,
    update: setModules,
    undo,
    redo,
    reset: resetModules,
    canUndo,
    canRedo,
  } = useUndoableState<CanvasModule[]>(initialModules, 50);
  // Bumped whenever the view should be re-fitted to the content (e.g. after a load).
  const [viewResetToken, setViewResetToken] = useState(0);

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over) return;

      const overId = String(over.id);
      const activeData = active.data.current;

      // Drop on delete zone: remove placed module (ignore palette drops)
      if (overId === DELETE_ZONE_ID) {
        if (activeData?.type === "module") {
          const id = activeData.id as string;
          if (id !== SHAREHOLDER_MODULE_ID) {
            setModules((prev) => removeModule(prev, id));
          }
        }
        return;
      }

      if (!overId.startsWith("slot-")) return;
      const slotIndex = Number.parseInt(overId.replace("slot-", ""), 10);
      if (Number.isNaN(slotIndex)) return;

      // Only slots to the right of the shareholder (index >= 1) accept drops.
      if (slotIndex < 1) return;

      if (!activeData) return;

      if (activeData.type === "palette") {
        const moduleType = activeData.moduleType as ModuleTypeId;
        const config = getDefaultConfig(moduleType);
        setModules((prev) =>
          insertModule(prev, slotIndex, {
            id: nextId(),
            type: moduleType,
            config,
          })
        );
        return;
      }

      if (activeData.type === "module") {
        const id = activeData.id as string;
        // Shareholder is fixed at index 0 and cannot be moved.
        if (id === SHAREHOLDER_MODULE_ID) return;
        setModules((prev) => moveModule(prev, id, slotIndex));
      }
    },
    [setModules]
  );

  const handleUpdateModule = useCallback(
    (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => {
      setModules(
        (prev) =>
          prev.map((m) =>
            m.id === moduleId
              ? { ...m, config: { ...m.config, ...config } }
              : m
          ),
        // Recalculated values aren't human edits: keep them out of undo/redo
        { record: !options?.derived }
      );
    },
    [setModules]
  );

  const handleSave = useCallback(() => {
    const json = serializeModules(modules);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cap-table.json";
    a.click();
    URL.revokeObjectURL(url);
  }, [modules]);

  const shareholderMod = modules[0];
  const allShLabels = [
    ...((shareholderMod?.config?.shareholders as LineItem[] | undefined) ?? []),
    ...((shareholderMod?.config?.esopPrograms as LineItem[] | undefined) ?? []),
  ].map((li) => li.label);
  const hasDuplicateNames = new Set(allShLabels).size < allShLabels.length;

  const handleLoad = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const loaded = deserializeModules(e.target!.result as string);
        resetModules(loaded);
        setViewResetToken((t) => t + 1);
      } catch (err) {
        alert("Failed to load file: " + (err as Error).message);
      }
    };
    reader.readAsText(file);
  }, [resetModules]);

  // Ctrl/Cmd+Z undo, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z redo. While a text field is focused
  // (a cell in edit mode, a settings input) the browser's own text undo applies instead.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLInputElement && active.type !== "checkbox") ||
        (active instanceof HTMLElement && active.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();
        redo();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  return (
    <div className="flex h-screen flex-col bg-[var(--background)]">
      <DndContext
        onDragEnd={handleDragEnd}
        sensors={sensors}
        collisionDetection={collisionDetection}
        // A *numeric* frequency is what arms dnd-kit's re-measure timer; with the default
        // `MeasuringFrequency.Optimized` (the string "optimized") droppable rects are
        // measured once at drag start and never again, so they drift out of sync.
        measuring={{
          droppable: { strategy: MeasuringStrategy.WhileDragging, frequency: 100 },
        }}
      >
        <ModulePalette
          onSave={handleSave}
          onLoad={handleLoad}
          saveDisabled={hasDuplicateNames}
          onUndo={undo}
          onRedo={redo}
          canUndo={canUndo}
          canRedo={canRedo}
        />
        <GridNavigationProvider>
          <Canvas
            modules={modules}
            onUpdateModule={handleUpdateModule}
            viewResetToken={viewResetToken}
          />
        </GridNavigationProvider>
      </DndContext>
    </div>
  );
}
