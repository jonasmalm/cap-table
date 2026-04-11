"use client";

import { useState, useCallback } from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type { CanvasModule, ModuleTypeId, ModuleConfig, LineItem } from "@/types/modules";
import { getDefaultConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { serializeModules, deserializeModules } from "@/lib/serialization";
import { ModulePalette } from "@/components/ModulePalette";
import { Canvas, DELETE_ZONE_ID } from "@/components/Canvas";
import { GridNavigationProvider } from "@/contexts/GridNavigationContext";

function nextId() {
  return `mod-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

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
  const [modules, setModules] = useState<CanvasModule[]>(initialModules);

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
    []
  );

  const handleUpdateModule = useCallback(
    (moduleId: string, config: ModuleConfig) => {
      setModules((prev) =>
        prev.map((m) =>
          m.id === moduleId
            ? { ...m, config: { ...m.config, ...config } }
            : m
        )
      );
    },
    []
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
        setModules(loaded);
      } catch (err) {
        alert("Failed to load file: " + (err as Error).message);
      }
    };
    reader.readAsText(file);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    })
  );

  return (
    <div className="flex h-screen flex-col bg-[var(--background)]">
      <DndContext onDragEnd={handleDragEnd} sensors={sensors}>
        <ModulePalette onSave={handleSave} onLoad={handleLoad} saveDisabled={hasDuplicateNames} />
        <GridNavigationProvider>
          <Canvas modules={modules} onUpdateModule={handleUpdateModule} />
        </GridNavigationProvider>
      </DndContext>
    </div>
  );
}
