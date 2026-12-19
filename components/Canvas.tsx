"use client";

import { Fragment, useRef, useCallback, useEffect, useState } from "react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import type { ReactZoomPanPinchRef } from "react-zoom-pan-pinch";
import type { UpdateModuleOptions, CanvasModule, ModuleTypeId, ModuleConfig, LineItem, OptionsPoolAutoTarget, ConvertibleConfig } from "@/types/modules";
import { ModuleRenderer, ModuleSettingsRenderer } from "./modules";
import type { ConnectingState } from "./modules";
import { DropSlot } from "./DropSlot";
import { useGridNavigation } from "@/contexts/GridNavigationContext";
import { useDndContext, useDraggable, useDroppable } from "@dnd-kit/core";
import React from "react";
import { MODULE_THEME, accentOf, ERROR_ACCENT } from "./moduleTheme";

export const DELETE_ZONE_ID = "delete-zone";

function getEditableColumnCount(type: ModuleTypeId): number {
  switch (type) {
    case "shareholder":   return 2;
    case "priced-round":  return 1;
    case "convertible":   return 1;
    case "options-pool":  return 1;
    default:              return 0;
  }
}

function DeleteDropZone() {
  const { setNodeRef, isOver } = useDroppable({
    id: DELETE_ZONE_ID,
    data: { type: "delete" as const },
  });
  const { active } = useDndContext();
  const isDraggingModule = active?.data?.current?.type === "module";

  // Mounted for the whole duration of any drag (dim for a palette drag, since dropping a new
  // module here is a no-op; brighter red once a placed module is actually over it). Mounting
  // it — rather than animating a collapsed box open — means dnd-kit measures it at its real
  // size and position, instead of catching it mid-transition and freezing a stale rect.
  if (!active) return null;

  return (
    <div
      ref={setNodeRef}
      className={`flex items-center justify-center border border-dashed
        min-h-12 w-full transition-colors ${isOver && isDraggingModule
          ? "border-mod-error bg-[#2a1416]"
          : "border-mod-error/40 bg-ink-bg"}`}
    >
      <span className={`display-700 text-[11px] whitespace-nowrap ${isOver && isDraggingModule ? "text-mod-error" : "text-mod-error/70"}`}>
        Drop here to remove module
      </span>
    </div>
  );
}

/** Band title per module type. Shareholder uses BaseColumn; others use this in ModuleColumn. */
const MODULE_HEADER_LABELS: Record<ModuleTypeId, string> = {
  shareholder: "Shareholders",
  "priced-round": "Priced round",
  "options-pool": "New Options",
  "stock-split": "Stock split",
  convertible: "Convertible",
  conversion: "Conversion",
  totals: "Totals",
};

interface CanvasProps {
  modules: CanvasModule[];
  onUpdateModule?: (moduleId: string, config: ModuleConfig, options?: UpdateModuleOptions) => void;
  /** Bumped by the parent to request a re-fit of the view (e.g. after loading a file). */
  viewResetToken?: number;
}

interface ModuleColumnProps {
  module: CanvasModule;
  settings: React.ReactNode;
  table: React.ReactNode;
  connectingHighlight?: boolean;
  onConnectClick?: () => void;
  className?: string;
  columnRef?: (el: HTMLDivElement | null) => void;
}

/**
 * One draggable module column: solid accent band (drag handle) on top, settings sheet in the
 * middle (flex-1, so every column's sheet stretches to the tallest and tables line up), table
 * at the bottom. The wrapper is `relative` so module overlays (error/pending banners rendered
 * inside the table component) can anchor to the top of the column and cover the band.
 */
function ModuleColumn({ module, settings, table, connectingHighlight, onConnectClick, className = "", columnRef }: ModuleColumnProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: module.id,
    data: { type: "module" as const, id: module.id },
  });

  const accent = MODULE_THEME[module.type].accent;
  const connectClick = connectingHighlight ? onConnectClick : undefined;

  return (
    <div
      ref={(el) => {
        setNodeRef(el);
        columnRef?.(el);
      }}
      onClick={connectClick}
      className={`relative flex flex-col flex-shrink-0 transition-opacity ${isDragging ? "opacity-60" : ""} ${
        connectingHighlight ? "outline outline-2 -outline-offset-2 outline-ink-text cursor-pointer z-10" : ""
      } ${className}`}
    >
      <div
        {...(connectingHighlight ? {} : listeners)}
        {...(connectingHighlight ? {} : attributes)}
        className={`band ${accent ? "" : "band-outline"} ${connectingHighlight ? "cursor-pointer" : "touch-none cursor-grab active:cursor-grabbing"} cap-table-interactive`}
        style={accent ? { background: accent } : undefined}
        aria-label={connectingHighlight ? "Click to connect" : "Drag to reorder"}
      >
        <span>{MODULE_HEADER_LABELS[module.type]}</span>
        {connectingHighlight && (
          <span className="font-mono text-[11px] font-semibold normal-case tracking-normal">connect →</span>
        )}
      </div>
      <div className="sheet cap-table-interactive">{settings}</div>
      <div
        data-module-card-id={module.id}
        className="table-block cap-table-interactive"
      >
        {table}
      </div>
    </div>
  );
}

/** The fixed Base column: same anatomy as ModuleColumn, but not draggable and with an empty sheet. */
const BaseColumn = React.forwardRef<
  HTMLDivElement,
  {
    children: React.ReactNode;
    isOnlyModule: boolean;
    moduleId: string;
    connectingHighlight?: boolean;
    onConnectClick?: () => void;
    hasDuplicateNames?: boolean;
    columnRef?: (el: HTMLDivElement | null) => void;
  }
>(function BaseColumn({ children, isOnlyModule, moduleId, connectingHighlight, onConnectClick, hasDuplicateNames, columnRef }, ref) {
  const connectClick = connectingHighlight ? onConnectClick : undefined;

  return (
    <div
      ref={columnRef}
      className={`relative flex flex-col flex-shrink-0 ${
        connectingHighlight ? "outline outline-2 -outline-offset-2 outline-ink-text cursor-pointer z-10" : ""
      }`}
    >
      {hasDuplicateNames && !connectingHighlight ? (
        <div className="band cap-table-interactive" style={{ background: ERROR_ACCENT }}>
          <span className="font-mono text-[11px] font-bold normal-case tracking-normal">Duplicate names — all names must be unique</span>
        </div>
      ) : (
        <div
          onClick={connectClick}
          className={`band band-outline cap-table-interactive ${connectingHighlight ? "cursor-pointer" : ""}`}
        >
          <span>{MODULE_HEADER_LABELS.shareholder}</span>
          {connectingHighlight && (
            <span className="font-mono text-[11px] font-semibold normal-case tracking-normal">connect →</span>
          )}
        </div>
      )}
      <div className="sheet cap-table-interactive" />
      <div
        ref={ref}
        data-module-card-id={moduleId}
        className={`table-block pl-4 ${isOnlyModule ? "pr-4" : "pr-0"} cap-table-interactive`}
        onClick={connectClick}
      >
        {children}
      </div>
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

/** Collect all connection lines for SVG rendering. */
interface Connection {
  fromModuleId: string;
  toModuleId: string;
  sourceType: "options-pool" | "convertible" | "conversion";
}

function collectConnections(modules: CanvasModule[]): Connection[] {
  const result: Connection[] = [];
  for (const mod of modules) {
    if (mod.type === "options-pool") {
      const autoTargets = Array.isArray(mod.config?.autoTargets)
        ? (mod.config!.autoTargets as OptionsPoolAutoTarget[])
        : [];
      for (const t of autoTargets) {
        if (t.connectedModuleId) {
          result.push({ fromModuleId: mod.id, toModuleId: t.connectedModuleId, sourceType: "options-pool" });
        }
      }
    } else if (mod.type === "convertible") {
      const connectedConversionId = (mod.config as Partial<ConvertibleConfig>)?.connectedConversionId
        ?? (mod.config as Record<string, unknown>)?.connectedRoundId as string | undefined;
      if (connectedConversionId) {
        result.push({ fromModuleId: mod.id, toModuleId: connectedConversionId, sourceType: "convertible" });
      }
    } else if (mod.type === "conversion") {
      const connectedRoundId = (mod.config as Record<string, unknown>)?.connectedRoundId as string | undefined;
      if (connectedRoundId) {
        result.push({ fromModuleId: mod.id, toModuleId: connectedRoundId, sourceType: "conversion" });
      }
    }
  }
  return result;
}

export function Canvas({ modules, onUpdateModule, viewResetToken = 0 }: CanvasProps) {
  const shareholder = modules[0];
  const rest = modules.slice(1);

  // Compute global column offsets for each module (editable columns only)
  const columnOffsets = new Map<string, number>();
  let _colOffset = 0;
  for (const mod of modules) {
    columnOffsets.set(mod.id, _colOffset);
    _colOffset += getEditableColumnCount(mod.type);
  }

  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const moduleCardRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  // Connection selection state
  const [connectingState, setConnectingState] = useState<ConnectingState | null>(null);

  // Refs for each module column (keyed by module id) — kept for potential X-centering use
  const moduleColRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const [svgLines, setSvgLines] = useState<{ x1: number; x2: number; cardBottom: number; dropY: number; sourceType: "options-pool" | "convertible" | "conversion" }[]>([]);
  const modulesRowRef = useRef<HTMLDivElement>(null);
  // Tracks the current zoom scale so measurements can be converted from viewport → local SVG space
  const scaleRef = useRef(1);
  const transformRef = useRef<ReactZoomPanPinchRef>(null);

  // Park the view so the cap table starts at the container's top-left with a little padding.
  // Replaces `centerOnInit`, which only ran on mount and so never re-fitted loaded content.
  const fitToTopLeft = useCallback(() => {
    const wrapper = transformRef.current;
    const row = modulesRowRef.current;
    const container = canvasContainerRef.current;
    if (!wrapper || !row || !container) return;

    const PADDING = 24;
    const rowRect = row.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const { positionX, positionY, scale } = wrapper.instance.transformState;

    // Undo the live transform to find where the row sits in untransformed content space,
    // then translate that point to the container's padded top-left corner at 1x zoom.
    const contentX = (rowRect.left - containerRect.left - positionX) / scale;
    const contentY = (rowRect.top - containerRect.top - positionY) / scale;

    wrapper.setTransform(PADDING - contentX, PADDING - contentY, 1, 0);
  }, []);

  useEffect(() => {
    // Two frames: the first lets freshly loaded modules commit, the second lets them lay out.
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(fitToTopLeft);
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [viewResetToken, fitToTopLeft]);

  // Keyboard navigation: pan just enough to bring the target cell fully into view
  const { registerRevealHandler } = useGridNavigation();
  useEffect(() => {
    return registerRevealHandler((el, cell) => {
      const wrapper = transformRef.current;
      const container = canvasContainerRef.current;
      if (!wrapper || !container) return;

      const MARGIN = 32;
      const cellRect = el.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      let left = containerRect.left + MARGIN;
      const right = containerRect.right - MARGIN;
      const top = containerRect.top + MARGIN;
      const bottom = containerRect.bottom - MARGIN;

      // Keep cells clear of the frozen shareholder-name column when it is showing.
      // Column 0 is the real name column, which that overlay mirrors, so it may sit under it.
      const overlay = overlayRef.current;
      if (cell.col !== 0 && overlay && overlay.style.display !== "none") {
        left = Math.max(left, overlay.getBoundingClientRect().right + MARGIN / 2);
      }

      let dx = 0;
      if (cellRect.left < left) dx = left - cellRect.left;
      else if (cellRect.right > right) dx = right - cellRect.right;
      let dy = 0;
      if (cellRect.top < top) dy = top - cellRect.top;
      else if (cellRect.bottom > bottom) dy = bottom - cellRect.bottom;
      if (dx === 0 && dy === 0) return;

      const { positionX, positionY, scale } = wrapper.instance.transformState;
      wrapper.setTransform(positionX + dx, positionY + dy, scale, 120, "easeOut");
    });
  }, [registerRevealHandler]);

  const updateFrozenColumn = useCallback((scale = 1) => {
    if (!moduleCardRef.current || !canvasContainerRef.current || !overlayRef.current) return;
    const cardRect = moduleCardRef.current.getBoundingClientRect();
    const canvasRect = canvasContainerRef.current.getBoundingClientRect();
    const nameColLeft = cardRect.left + 49 * scale;
    const visible = nameColLeft < canvasRect.left + 16 * scale;
    overlayRef.current.style.display = visible ? "flex" : "none";
    overlayRef.current.style.top = `${cardRect.top - canvasRect.top}px`;
    overlayRef.current.style.transform = `scale(${scale})`;
  }, []);

  useEffect(() => {
    updateFrozenColumn();
  }, [updateFrozenColumn]);

  // Escape key cancels connecting mode
  useEffect(() => {
    if (!connectingState) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setConnectingState(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [connectingState]);

  const DROP_DEPTH = 18;
  const LEVEL_SPACING = 10;
  const LEAVE_ENTER_OFFSET = 4; // px; leaving leg shifts right, entering leg shifts left
  const SIBLING_SPREAD = LEAVE_ENTER_OFFSET * 2; // px between sibling legs — matches enter/leave gap

  // Recompute SVG lines imperatively. getBoundingClientRect() returns viewport-space coords;
  // dividing by scale converts them to local SVG coords (inside the TransformComponent).
  // Integer rounding prevents float noise from triggering re-renders.
  // Lines are assigned non-overlapping depth levels so they never paint on top of each other.
  const recomputeSvgLines = useCallback(() => {
    const connections = collectConnections(modules);
    const container = modulesRowRef.current;

    if (connections.length === 0 || !container) {
      setSvgLines((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const containerRect = container.getBoundingClientRect();
    const s = scaleRef.current;

    // Measure raw center positions for each connection.
    type RawConn = { fromId: string; toId: string; cx1: number; cx2: number; cardBottom: number; sourceType: "options-pool" | "convertible" | "conversion" };
    const rawConns: RawConn[] = [];
    for (const conn of connections) {
      const fromCard = container.querySelector(`[data-module-card-id="${conn.fromModuleId}"]`);
      const toCard = container.querySelector(`[data-module-card-id="${conn.toModuleId}"]`);
      if (!fromCard || !toCard) continue;
      const fromRect = fromCard.getBoundingClientRect();
      const toRect = toCard.getBoundingClientRect();
      rawConns.push({
        fromId: conn.fromModuleId,
        toId: conn.toModuleId,
        cx1: (fromRect.left + fromRect.width / 2 - containerRect.left) / s,
        cx2: (toRect.left + toRect.width / 2 - containerRect.left) / s,
        cardBottom: Math.round((fromRect.bottom - containerRect.top) / s),
        sourceType: conn.sourceType,
      });
    }

    // Assign a rank to each connection within its leaving group (same source) and arriving group
    // (same destination), sorted by the other endpoint so lines don't cross unnecessarily.
    // Leaving: sorted by cx2 ascending → rank 0 gets the first offset right of center.
    // Arriving: sorted by cx1 ascending → rank 0 gets the first offset left of center.
    const leaveGroups = new Map<string, RawConn[]>();
    const arriveGroups = new Map<string, RawConn[]>();
    for (const rc of rawConns) {
      if (!leaveGroups.has(rc.fromId)) leaveGroups.set(rc.fromId, []);
      leaveGroups.get(rc.fromId)!.push(rc);
      if (!arriveGroups.has(rc.toId)) arriveGroups.set(rc.toId, []);
      arriveGroups.get(rc.toId)!.push(rc);
    }
    for (const g of leaveGroups.values()) g.sort((a, b) => a.cx2 - b.cx2);
    for (const g of arriveGroups.values()) g.sort((a, b) => a.cx1 - b.cx1);

    const leaveRank = new Map<RawConn, number>();
    const arriveRank = new Map<RawConn, number>();
    for (const g of leaveGroups.values()) g.forEach((rc, i) => leaveRank.set(rc, i));
    for (const g of arriveGroups.values()) g.forEach((rc, i) => arriveRank.set(rc, i));

    // Apply offsets: leaving legs spread rightward, arriving legs spread leftward.
    const raw = rawConns.map((rc) => ({
      x1: Math.round(rc.cx1 + LEAVE_ENTER_OFFSET + (leaveRank.get(rc) ?? 0) * SIBLING_SPREAD),
      x2: Math.round(rc.cx2 - LEAVE_ENTER_OFFSET - (arriveRank.get(rc) ?? 0) * SIBLING_SPREAD),
      cardBottom: rc.cardBottom,
      sourceType: rc.sourceType,
    }));

    // Assign depth levels with greedy interval coloring so overlapping spans get different levels.
    const levels: number[] = [];
    for (let i = 0; i < raw.length; i++) {
      const xMin = Math.min(raw[i].x1, raw[i].x2);
      const xMax = Math.max(raw[i].x1, raw[i].x2);
      let level = 0;
      while (
        raw.slice(0, i).some((prev, j) => {
          if (levels[j] !== level) return false;
          const pMin = Math.min(prev.x1, prev.x2);
          const pMax = Math.max(prev.x1, prev.x2);
          return xMin < pMax && xMax > pMin;
        })
      )
        level++;
      levels.push(level);
    }

    const next = raw.map((r, i) => ({
      ...r,
      dropY: r.cardBottom + DROP_DEPTH + levels[i] * LEVEL_SPACING,
    }));

    setSvgLines((prev) => {
      if (
        prev.length === next.length &&
        prev.every(
          (p, i) =>
            p.x1 === next[i].x1 &&
            p.x2 === next[i].x2 &&
            p.cardBottom === next[i].cardBottom &&
            p.dropY === next[i].dropY &&
            p.sourceType === next[i].sourceType
        )
      ) {
        return prev;
      }
      return next;
    });
  }, [modules]);

  // Re-run whenever modules change (covers settings changes, new connections, added modules)
  useEffect(() => {
    recomputeSvgLines();
  }, [recomputeSvgLines]);

  function handleStartConnecting(sourceModuleId: string, autoTargetIndex: number, sourceType: "options-pool" | "convertible" | "conversion" = "options-pool") {
    setConnectingState({ sourceModuleId, sourceType, autoTargetIndex });
  }

  function handleModuleConnectClick(targetModuleId: string) {
    if (!connectingState || !onUpdateModule) return;
    const sourceIndex = modules.findIndex((m) => m.id === connectingState.sourceModuleId);
    const targetIndex = modules.findIndex((m) => m.id === targetModuleId);
    if (targetIndex <= sourceIndex) return;

    if (connectingState.sourceType === "options-pool") {
      const esopMod = modules.find((m) => m.id === connectingState.sourceModuleId);
      if (!esopMod) return;
      const autoTargets = Array.isArray(esopMod.config?.autoTargets)
        ? ([...esopMod.config!.autoTargets] as OptionsPoolAutoTarget[])
        : [];
      const updated = autoTargets.map((t, i) =>
        i === connectingState.autoTargetIndex ? { ...t, connectedModuleId: targetModuleId } : t
      );
      onUpdateModule(connectingState.sourceModuleId, { ...esopMod.config, autoTargets: updated });
    } else if (connectingState.sourceType === "convertible") {
      const convMod = modules.find((m) => m.id === connectingState.sourceModuleId);
      if (!convMod) return;
      onUpdateModule(connectingState.sourceModuleId, { ...convMod.config, connectedConversionId: targetModuleId });
    } else if (connectingState.sourceType === "conversion") {
      const conversionMod = modules.find((m) => m.id === connectingState.sourceModuleId);
      if (!conversionMod) return;
      onUpdateModule(connectingState.sourceModuleId, { ...conversionMod.config, connectedRoundId: targetModuleId });
    }

    setConnectingState(null);
  }

  const shareholders = (shareholder?.config?.shareholders ?? []) as LineItem[];
  const esopPrograms = (shareholder?.config?.esopPrograms ?? []) as LineItem[];

  const duplicateShLabels = (() => {
    const counts = new Map<string, number>();
    for (const li of [...shareholders, ...esopPrograms]) {
      counts.set(li.label, (counts.get(li.label) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([l]) => l));
  })();
  const hasDuplicateNames = duplicateShLabels.size > 0;

  const isConnecting = connectingState !== null;
  const sourceModuleIndex = isConnecting
    ? modules.findIndex((m) => m.id === connectingState!.sourceModuleId)
    : -1;

  // Assign a ref callback for a module column
  function colRef(moduleId: string) {
    return (el: HTMLDivElement | null) => {
      if (el) {
        moduleColRefs.current.set(moduleId, el);
      } else {
        moduleColRefs.current.delete(moduleId);
      }
    };
  }

  return (
    <div ref={canvasContainerRef} className="flex-1 min-h-0 relative overflow-hidden">
      {/* Connecting mode backdrop hint */}
      {isConnecting && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 pointer-events-none">
          <div className="bg-ink-bg border border-ink-text px-4 py-2 text-[11px] text-ink-text">
            Click a module to connect · <span className="text-ink-muted">Esc to cancel</span>
          </div>
        </div>
      )}
      <TransformWrapper
        ref={transformRef}
        initialScale={1}
        minScale={0.25}
        maxScale={2}
        limitToBounds={false}
        panning={{
          velocityDisabled: true,
          excluded: ["cap-table-interactive"],
        }}
        // Double-click "reset" restored the *initial* (pre-load) transform, throwing the
        // view into empty space after loading a file.
        doubleClick={{ disabled: true }}
        onTransformed={(_, state) => {
          scaleRef.current = state.scale;
          updateFrozenColumn(state.scale);
          recomputeSvgLines();
        }}
      >
        <TransformComponent
          wrapperClass="!w-full !h-full"
          contentClass="!w-full !h-full flex flex-col items-center pt-12 pb-24"
        >
          <div ref={modulesRowRef} className="relative flex flex-row items-stretch gap-1 min-w-max px-4">
            {/* SVG connection lines — |_| U-shape from ESOP module down to connected module */}
            {svgLines.length > 0 && (
              <svg
                className="absolute pointer-events-none"
                style={{
                  left: 0,
                  top: 0,
                  width: "100%",
                  height: Math.max(...svgLines.map((l) => l.dropY)) + 8,
                  overflow: "visible",
                }}
                aria-hidden
              >
                {svgLines.map((line, i) => (
                  <path
                    key={i}
                    d={`M ${line.x1} ${line.cardBottom} L ${line.x1} ${line.dropY} L ${line.x2} ${line.dropY} L ${line.x2} ${line.cardBottom}`}
                    fill="none"
                    stroke={accentOf(line.sourceType)}
                    strokeWidth="1"
                    strokeLinecap="square"
                    strokeLinejoin="miter"
                    shapeRendering="crispEdges"
                  />
                ))}
              </svg>
            )}

            {shareholder && (
              <BaseColumn
                ref={moduleCardRef}
                columnRef={colRef(shareholder.id)}
                moduleId={shareholder.id}
                isOnlyModule={rest.length === 0}
                connectingHighlight={false}
                onConnectClick={() => handleModuleConnectClick(shareholder.id)}
                hasDuplicateNames={hasDuplicateNames}
              >
                <ModuleRenderer
                  module={shareholder}
                  onUpdate={onUpdateModule}
                  allModules={modules}
                  columnOffset={columnOffsets.get(shareholder.id) ?? 0}
                />
              </BaseColumn>
            )}
            <DropSlot index={1} />
            {rest.map((mod, i) => {
              const previousModule = getPreviousDataModule(modules, i + 1);
              const displaySource =
                mod.type === "totals"
                  ? getDisplaySourceForTotals(modules, i + 1)
                  : previousModule;
              // During connecting mode, highlight valid connection targets
              const isSourceModule = isConnecting && mod.id === connectingState!.sourceModuleId;
              const isAfterSource = isConnecting && i + 1 > sourceModuleIndex;
              const isConnectable = isAfterSource && !isSourceModule && (
                connectingState!.sourceType === "options-pool" ||
                (connectingState!.sourceType === "convertible" && mod.type === "conversion") ||
                (connectingState!.sourceType === "conversion" && mod.type === "priced-round")
              );
              const isLastModule = i === rest.length - 1;
              return (
                <Fragment key={mod.id}>
                  <ModuleColumn
                    module={mod}
                    columnRef={colRef(mod.id)}
                    className={isLastModule ? "mr-4" : ""}
                    connectingHighlight={isConnectable}
                    onConnectClick={() => handleModuleConnectClick(mod.id)}
                    settings={
                      <ModuleSettingsRenderer
                        module={mod}
                        onUpdate={onUpdateModule}
                        previousModule={previousModule}
                        allModules={modules}
                        onStartConnecting={handleStartConnecting}
                        connectingState={connectingState}
                      />
                    }
                    table={
                      <ModuleRenderer
                        module={mod}
                        onUpdate={onUpdateModule}
                        previousModule={previousModule}
                        displaySource={displaySource}
                        allModules={modules}
                        columnOffset={columnOffsets.get(mod.id) ?? 0}
                      />
                    }
                  />
                  <DropSlot index={i + 2} />
                </Fragment>
              );
            })}
          </div>
        </TransformComponent>
      </TransformWrapper>
      {/* Outside the zoom/pan transform: stays on screen and spans the full width no matter
          how far the canvas is panned or how wide the cap table is. `pointer-events-none` is
          safe because dnd-kit hit-tests cached rects, not the element under the cursor. */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 z-40 px-4 pt-3">
        <DeleteDropZone />
      </div>
      {shareholder && (
        <FrozenNameColumn
          ref={overlayRef}
          shareholders={shareholders}
          esopPrograms={esopPrograms}
          duplicateLabels={duplicateShLabels}
        />
      )}
    </div>
  );
}

const FrozenNameColumn = React.forwardRef<
  HTMLDivElement,
  { shareholders: LineItem[]; esopPrograms: LineItem[]; duplicateLabels: Set<string> }
>(function FrozenNameColumn({ shareholders, esopPrograms, duplicateLabels }, ref) {
  return (
    <div
      ref={ref}
      className="absolute left-0 z-50 flex-col bg-ink-bg pointer-events-none shadow-[4px_0_20px_rgba(0,0,0,0.6)]"
      style={{ display: "none", top: 0, transformOrigin: "top left" }}
    >
      <div className="table-block pl-4">
        <table className="sheet-table text-sm border-collapse">
          <thead>
            <tr className="t-head h-9 border-b text-left">
              <th className="h-9 py-0 pr-6 align-middle font-medium text-sm whitespace-nowrap">Shareholder</th>
            </tr>
          </thead>
          <tbody>
            {shareholders.map((row) => (
              <tr key={row.id} className="h-8 border-b">
                <td className="h-8 py-0 pr-6 align-middle">
                  {/* Mirrors the real row: names render via .input-cell (white), not the dimmer zinc classes. */}
                  <span className={`block h-7 text-[11.5px] font-semibold leading-7 whitespace-nowrap overflow-hidden text-ellipsis max-w-[180px] ${duplicateLabels.has(row.label) ? "text-mod-error" : "text-white"}`}>
                    {row.label}
                  </span>
                </td>
              </tr>
            ))}
            <tr className="t-sub h-9 border-b font-medium">
              <td className="h-9 py-0 pr-6 align-middle text-ink-soft whitespace-nowrap">
                Total non-fully diluted
              </td>
            </tr>
            {esopPrograms.map((row) => (
              <tr key={row.id} className="h-8 border-b">
                <td className="h-8 py-0 pr-6 align-middle">
                  <span className={`block h-7 text-[11.5px] font-semibold leading-7 whitespace-nowrap overflow-hidden text-ellipsis max-w-[180px] ${duplicateLabels.has(row.label) ? "text-mod-error" : "text-white"}`}>
                    {row.label}
                  </span>
                </td>
              </tr>
            ))}
            <tr className="t-total h-9 font-medium">
              <td className="h-9 py-0 pr-6 align-middle whitespace-nowrap">
                Total fully diluted
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
});
