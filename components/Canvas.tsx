"use client";

import { Fragment, useRef, useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { TransformWrapper, TransformComponent } from "react-zoom-pan-pinch";
import type { ReactZoomPanPinchRef } from "react-zoom-pan-pinch";
import type { CanvasModule, ModuleTypeId, ConnectionSourceType, ModuleConfig, LineItem, ModuleLineItemsConfig, OptionsPoolAutoTarget, ConvertibleConfig } from "@/types/modules";
import { SHAREHOLDER_MODULE_ID, getDefaultConfig } from "@/types/modules";
import { ModuleRenderer, ModuleSettingsRenderer } from "./modules";
import type { ConnectingState } from "./modules";
import { DropSlot } from "./DropSlot";
import { GridCell } from "./GridCell";
import { InsertZone } from "./InsertZone";
import { useGridNavigation } from "@/contexts/GridNavigationContext";
import { insertRow, removeRow, renameRow } from "@/lib/shareholderRows";
import { useDndContext, useDraggable, useDroppable } from "@dnd-kit/core";
import React from "react";
import { MODULE_THEME, MODULE_HEADER_LABELS, NEUTRAL_ACCENT, accentOf, bandStyle, ERROR_ACCENT, ERROR_ON } from "./moduleTheme";
import { useDragFeel } from "@/contexts/DragFeelContext";
import { animate, prefersReducedMotion, springs } from "@/lib/motion";
import type { SpringPreset } from "@/lib/motion";
import { armEdges, edgePanStep, NO_EDGES } from "@/lib/edgePan";

export const DELETE_ZONE_ID = "delete-zone";

// Connection-line geometry (px)
const DROP_DEPTH = 18;
const LEVEL_SPACING = 10;
const LEAVE_ENTER_OFFSET = 4; // leaving leg shifts right, entering leg shifts left
const SIBLING_SPREAD = LEAVE_ENTER_OFFSET * 2; // between sibling legs — matches enter/leave gap

function getEditableColumnCount(type: ModuleTypeId): number {
  switch (type) {
    case "shareholder":   return 2;
    case "priced-round":  return 1;
    case "convertible":   return 1;
    case "safe":          return 1;
    case "options-pool":  return 1;
    default:              return 0;
  }
}

/** Bin glyph; the lid hinges open with `--danger` (approach) and fully when over. */
function BinIcon() {
  return (
    <svg data-delete-bin width="22" height="24" viewBox="0 0 22 24" fill="none" aria-hidden className="bin-icon">
      <g className="bin-lid">
        <path d="M2 5.5h18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
        <path d="M8 5V2.5h6V5" stroke="currentColor" strokeWidth="1.6" />
      </g>
      <path d="M4.5 8.5l1.2 13h10.6l1.2-13" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="miter" />
      <path d="M9 11.5v7M13 11.5v7" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

/**
 * Bin that slides down from the top edge while a placed module is carried. It stays mounted at
 * full size and only moves with `transform`, which dnd-kit's transform-agnostic measuring
 * ignores, so its hit rect is always its resting position. `--danger` (0–1) is written by the
 * drag-move handler in app/page.tsx as the pointer approaches, and drives its size and redness.
 */
function DeleteDropZone({ visible, eating }: { visible: boolean; eating: boolean }) {
  const { setNodeRef, isOver } = useDroppable({
    id: DELETE_ZONE_ID,
    data: { type: "delete" as const },
  });
  const hot = isOver && visible && !eating;

  return (
    <div
      ref={setNodeRef}
      data-delete-zone
      aria-hidden={!visible}
      className={`delete-zone ${visible ? "is-visible" : ""} ${hot ? "is-over" : ""} ${eating ? "is-eating" : ""}`}
    >
      <BinIcon />
      <span className="display-700 text-[11px] whitespace-nowrap">
        {hot ? "Release to remove" : "Drag here to remove"}
      </span>
    </div>
  );
}

interface CanvasProps {
  modules: CanvasModule[];
  onUpdateModule?: (moduleId: string, config: ModuleConfig) => void;
  /** Bumped by the parent to request a re-fit of the view (e.g. after loading a file). */
  viewResetToken?: number;
  /**
   * While a new module is carried from the palette: the height its column will have once
   * dropped (measured from its real settings), so the row and the preview can grow up front.
   */
  onCarriedHeight?: (height: number) => void;
}

const noop = () => {};

/** How a column renders while it is the card being carried. */
type ColumnDragMode = "idle" | "hole" | "collapsed";

interface ModuleColumnProps {
  module: CanvasModule;
  settings: React.ReactNode;
  table: React.ReactNode;
  connectingHighlight?: boolean;
  onConnectClick?: () => void;
  className?: string;
  columnRef?: (el: HTMLDivElement | null) => void;
  /**
   * While this module is carried: "hole" keeps an empty socket of its size where it was lifted
   * from; "collapsed" closes it (the pointer is over another gap, which opens instead), so
   * there is only ever one hole, where the card will land.
   */
  dragMode?: ColumnDragMode;
  holeWidth?: number;
  /** The hole is the current drop target (dropping puts the card back where it was). */
  holeHot?: boolean;
}

/**
 * One draggable module column: solid accent band (drag handle) on top, settings sheet in the
 * middle (flex-1, so every column's sheet stretches to the tallest and tables line up), table
 * at the bottom. The wrapper is `relative` so module overlays (error/pending banners rendered
 * inside the table component) can anchor to the top of the column and cover the band.
 */
function ModuleColumn({
  module,
  settings,
  table,
  connectingHighlight,
  onConnectClick,
  className = "",
  columnRef,
  dragMode = "idle",
  holeWidth = 0,
  holeHot = false,
}: ModuleColumnProps) {
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: module.id,
    data: { type: "module" as const, id: module.id },
  });

  const accent = MODULE_THEME[module.type].accent;
  const connectClick = connectingHighlight ? onConnectClick : undefined;
  const isHole = dragMode !== "idle";

  return (
    <div
      ref={(el) => {
        setNodeRef(el);
        columnRef?.(el);
      }}
      data-module-col={module.id}
      data-module-type={module.type}
      data-connect-target={connectingHighlight ? "" : undefined}
      onClick={connectClick}
      className={`module-col relative flex flex-col flex-shrink-0 ${isHole ? "is-hole" : ""} ${
        connectingHighlight ? "outline outline-2 -outline-offset-2 outline-ink-text cursor-pointer z-10" : ""
      } ${className}`}
      style={isHole ? { width: dragMode === "collapsed" ? 0 : holeWidth } : undefined}
    >
      <div
        {...(connectingHighlight ? {} : listeners)}
        {...(connectingHighlight ? {} : attributes)}
        data-drag-kind="module"
        className={`band ${accent ? "" : "band-outline"} ${connectingHighlight ? "cursor-pointer" : "band-handle touch-none cursor-grab active:cursor-grabbing"} no-pan`}
        style={bandStyle(module.type)}
        aria-label={connectingHighlight ? "Click to connect" : "Drag to reorder"}
      >
        <span>{MODULE_HEADER_LABELS[module.type]}</span>
        {connectingHighlight && (
          <span className="font-mono text-[11px] font-semibold normal-case tracking-normal">connect →</span>
        )}
      </div>
      <div className="sheet">{settings}</div>
      <div
        data-module-card-id={module.id}
        className="table-block"
      >
        {table}
      </div>
      {isHole && (
        <div
          className={`socket is-open ${holeHot ? "is-hot" : ""}`}
          style={{ "--socket-accent": accentOf(module.type) } as React.CSSProperties}
        />
      )}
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
      data-module-col={moduleId}
      data-module-type="shareholder"
      className={`relative flex flex-col flex-shrink-0 ${
        connectingHighlight ? "outline outline-2 -outline-offset-2 outline-ink-text cursor-pointer z-10" : ""
      }`}
    >
      {hasDuplicateNames && !connectingHighlight ? (
        <div className="band no-pan" style={{ background: ERROR_ACCENT, color: ERROR_ON }}>
          <span className="font-mono text-[11px] font-bold normal-case tracking-normal">Duplicate names — all names must be unique</span>
        </div>
      ) : (
        <div
          onClick={connectClick}
          className={`band band-outline no-pan ${connectingHighlight ? "cursor-pointer" : ""}`}
        >
          <span>{MODULE_HEADER_LABELS.shareholder}</span>
          {connectingHighlight && (
            <span className="font-mono text-[11px] font-semibold normal-case tracking-normal">connect →</span>
          )}
        </div>
      )}
      <div className="sheet" />
      <div
        ref={ref}
        data-module-card-id={moduleId}
        className={`table-block pl-4 ${isOnlyModule ? "pr-4" : "pr-0"}`}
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
  sourceType: ConnectionSourceType;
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
    } else if (mod.type === "convertible" || mod.type === "safe") {
      const connectedConversionId = (mod.config as Partial<ConvertibleConfig>)?.connectedConversionId
        ?? (mod.config as Record<string, unknown>)?.connectedRoundId as string | undefined;
      if (connectedConversionId) {
        result.push({ fromModuleId: mod.id, toModuleId: connectedConversionId, sourceType: mod.type });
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

interface Landing {
  id: string;
  rect: DOMRect;
  isNew: boolean;
  preset?: SpringPreset;
  click?: boolean;
}

/**
 * The lifted card's shadow, resolved to plain rgba so Web Animations can interpolate it. Its
 * strength follows the theme's `--shadow-k` token (softer in light mode).
 */
function liftShadow(): string {
  const k = Number(getComputedStyle(document.documentElement).getPropertyValue("--shadow-k")) || 1;
  return `0 28px 56px -12px rgba(0,0,0,${0.75 * k}), 0 10px 20px -8px rgba(0,0,0,${0.6 * k})`;
}
const NO_SHADOW = "0 0 0 0 rgba(0,0,0,0), 0 0 0 0 rgba(0,0,0,0)";

/**
 * Drop landing for one column: it flies from where the ghost was released into its place, and
 * on contact "clicks" in — a press-fit squash, corner brackets snapping shut around it, a band
 * flash, and a small knock to the neighbours. A brand-new module's rows then rise in.
 */
function landColumn(
  el: HTMLElement,
  pos: { x: number; y: number },
  landing: Landing,
  content: DOMRect,
  scale: number
): Animation[] {
  const out: Animation[] = [];
  const push = (a: Animation | null) => {
    if (a) out.push(a);
  };
  const preset = landing.preset ?? springs().land;
  const dx = (landing.rect.left - content.left) / scale - pos.x;
  const dy = (landing.rect.top - content.top) / scale - pos.y;
  const sc = el.offsetWidth > 0 ? landing.rect.width / (el.offsetWidth * scale) : 1;
  const contact = preset.contact || preset.duration * 0.4;
  const type = el.dataset.moduleType as ModuleTypeId | undefined;
  const accent = type ? accentOf(type) : NEUTRAL_ACCENT;

  el.style.zIndex = "30";
  const fly = animate(
    el,
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, transformOrigin: "0 0" },
      { transform: "none", transformOrigin: "0 0" },
    ],
    preset
  );
  push(fly);
  push(animate(el, [{ boxShadow: liftShadow() }, { boxShadow: NO_SHADOW }], { duration: contact + 60, easing: "ease-in" }));
  const clearZ = () => {
    el.style.zIndex = "";
  };
  if (fly) fly.finished.then(clearZ, clearZ);
  else clearZ();

  if (landing.click !== false) {
    // Press-fit: a quick squash as it seats (added on top of the fly), then back.
    push(
      animate(
        el,
        [
          { transform: "scale(1)", offset: 0 },
          { transform: "scale(0.982, 0.99)", offset: 0.3 },
          { transform: "scale(1)", offset: 1 },
        ],
        { duration: 200, delay: contact, easing: "cubic-bezier(0.3, 0, 0.2, 1)", composite: "add" }
      )
    );
    // The band flashes as it locks.
    push(
      animate(el.querySelector(".band"), [{ filter: "brightness(1.45)" }, { filter: "brightness(1)" }], {
        duration: 260,
        delay: contact,
        easing: "ease-out",
      })
    );
    // Neighbours take the knock: nudged outward, then back.
    const neighbours: [Element | null, number][] = [
      [prevColumn(el), -1],
      [nextColumn(el), 1],
    ];
    for (const [n, dir] of neighbours) {
      push(
        animate(
          n,
          [
            { transform: "translateX(0)" },
            { transform: `translateX(${dir * 4}px)`, offset: 0.25 },
            { transform: "translateX(0)" },
          ],
          { duration: 240, delay: contact, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", composite: "add" }
        )
      );
    }
    // Corner brackets snap in around the card, like a lock engaging, then fade.
    if (!prefersReducedMotion()) {
      const lock = document.createElement("div");
      lock.className = "lock-brackets";
      lock.style.setProperty("--lock-color", accent);
      lock.style.animationDelay = `${Math.max(0, contact - 60)}ms`;
      lock.innerHTML = '<i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i>';
      el.appendChild(lock);
      const remove = () => lock.remove();
      lock.addEventListener("animationend", remove, { once: true });
      setTimeout(remove, contact + 1000);
    }
  }

  if (landing.isNew) {
    // Content of a brand-new module rises in, row by row, right after it clicks in.
    const rows = Array.from(el.querySelectorAll<HTMLElement>(".sheet > *, .table-block tr")).slice(0, 40);
    rows.forEach((row, i) => {
      push(
        animate(
          row,
          [
            { opacity: 0, transform: "translateY(6px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 260, delay: contact + 40 + i * 15, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)", fill: "backwards" }
        )
      );
    });
  }
  return out;
}

function prevColumn(el: Element): Element | null {
  let n = el.previousElementSibling;
  while (n && !(n as HTMLElement).dataset?.moduleCol) n = n.previousElementSibling;
  return n;
}

function nextColumn(el: Element): Element | null {
  let n = el.nextElementSibling;
  while (n && !(n as HTMLElement).dataset?.moduleCol) n = n.nextElementSibling;
  return n;
}

export function Canvas({ modules, onUpdateModule, viewResetToken = 0, onCarriedHeight }: CanvasProps) {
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

  const [svgLines, setSvgLines] = useState<{ x1: number; x2: number; cardBottom: number; dropY: number; sourceType: ConnectionSourceType }[]>([]);
  const modulesRowRef = useRef<HTMLDivElement>(null);
  // Current zoom scale (shared with the drag overlay) so measurements can be converted from
  // viewport → local content space.
  const { active: carried, deleting, scaleRef, canvasApi } = useDragFeel();
  const { over, activatorEvent, measureDroppableContainers } = useDndContext();
  // Connector lines are hidden while columns are moving under them, then re-measured.
  const [linesSettling, setLinesSettling] = useState(false);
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
  const { registerRevealHandler, stopEditingColumn } = useGridNavigation();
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
      // Cells in the frozen column itself are always in view horizontally
      if (overlay?.contains(el)) dx = 0;
      else if (cellRect.left < left) dx = left - cellRect.left;
      else if (cellRect.right > right) dx = right - cellRect.right;
      let dy = 0;
      if (cellRect.top < top) dy = top - cellRect.top;
      else if (cellRect.bottom > bottom) dy = bottom - cellRect.bottom;
      if (dx === 0 && dy === 0) return;

      const { positionX, positionY, scale } = wrapper.instance.transformState;
      wrapper.setTransform(positionX + dx, positionY + dy, scale, 120, "easeOut");
    });
  }, [registerRevealHandler]);

  const updateFrozenColumn = useCallback((scale: number) => {
    if (!moduleCardRef.current || !canvasContainerRef.current || !overlayRef.current) return;
    const cardRect = moduleCardRef.current.getBoundingClientRect();
    const canvasRect = canvasContainerRef.current.getBoundingClientRect();
    const nameColLeft = cardRect.left + 49 * scale;
    const visible = nameColLeft < canvasRect.left + 16 * scale;
    const display = visible ? "flex" : "none";
    if (overlayRef.current.style.display !== display) {
      // The name being edited switches between the real and the frozen cell: finish the edit first
      stopEditingColumn(0);
      overlayRef.current.style.display = display;
    }
    overlayRef.current.style.top = `${cardRect.top - canvasRect.top}px`;
    overlayRef.current.style.transform = `scale(${scale})`;
  }, [stopEditingColumn]);

  // Panning and zooming aren't all that moves the real rows: they also move down when a module's
  // settings get taller. Runs before the browser paints, and once at the start.
  useEffect(() => {
    if (!modulesRowRef.current || !moduleCardRef.current) return;
    const observer = new ResizeObserver(() => updateFrozenColumn(scaleRef.current));
    observer.observe(modulesRowRef.current);
    observer.observe(moduleCardRef.current);
    return () => observer.disconnect();
  }, [updateFrozenColumn, scaleRef]);

  // The frozen column sits outside the zoom wrapper, so hand it the wheel and background drags:
  // zooming and panning work the same over it as over the rest of the canvas.
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    function forward(e: MouseEvent) {
      const wrapper = transformRef.current?.instance.wrapperComponent;
      if (!wrapper) return;
      if (e.type === "mousedown" && (e.target as Element).closest(".no-pan, button")) return;
      e.preventDefault();
      wrapper.dispatchEvent(e instanceof WheelEvent ? new WheelEvent("wheel", e) : new MouseEvent("mousedown", e));
    }
    overlay.addEventListener("wheel", forward, { passive: false });
    overlay.addEventListener("mousedown", forward);
    return () => {
      overlay.removeEventListener("wheel", forward);
      overlay.removeEventListener("mousedown", forward);
    };
  }, []);

  // Two fingers always zoom the canvas. Left to itself, the zoom library ignores a pinch that starts
  // on something excluded from panning (cells, fields, headers) or outside it (the frozen column).
  const isCarrying = carried !== null;
  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;
    function onTouch(e: TouchEvent) {
      const instance = transformRef.current?.instance;
      if (!instance) return;
      if (e.type === "touchend" || e.type === "touchcancel") {
        instance.onTouchPanningStop(e);
        return;
      }
      if (e.touches.length < 2) return;
      e.stopPropagation();
      // The carried card keeps the size it was picked up at, so the canvas can't zoom under it
      if (isCarrying) return;
      if (e.type === "touchmove") instance.onPinch(e);
      else if (e.touches.length === 2) instance.onPinchStart(e);
    }
    const types = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;
    for (const type of types) container.addEventListener(type, onTouch, { capture: true, passive: false });
    return () => {
      for (const type of types) container.removeEventListener(type, onTouch, { capture: true });
    };
  }, [isCarrying]);

  // Browsers scroll a focused field into view, here by scrolling the zoom wrapper under the frozen
  // column. Turn that into a pan, so the field is shown and everything stays lined up.
  useEffect(() => {
    const wrapper = transformRef.current;
    const el = wrapper?.instance.wrapperComponent;
    if (!wrapper || !el) return;
    function onScroll() {
      const { scrollLeft, scrollTop } = el!;
      if (scrollLeft === 0 && scrollTop === 0) return;
      const { positionX, positionY, scale } = wrapper!.instance.transformState;
      el!.scrollTo(0, 0);
      wrapper!.setTransform(positionX - scrollLeft, positionY - scrollTop, scale, 0);
    }
    el.addEventListener("scroll", onScroll);
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // Carrying a module to the edge of the canvas pans it, also while the pointer is held still.
  const carriedKind = carried?.kind ?? null;
  useEffect(() => {
    if (!carriedKind || !(activatorEvent instanceof MouseEvent)) return;
    const start = { x: activatorEvent.clientX, y: activatorEvent.clientY };
    let pointer = start;
    let armed = NO_EDGES;
    let lastFrame = performance.now();
    let lastMeasure = 0;
    let stale = false;
    let raf = 0;

    const onMove = (e: PointerEvent) => {
      pointer = { x: e.clientX, y: e.clientY };
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const elapsed = now - lastFrame;
      lastFrame = now;
      const wrapper = transformRef.current;
      const row = modulesRowRef.current;
      const container = canvasContainerRef.current;
      if (!wrapper || !row || !container) return;

      const canvas = container.getBoundingClientRect();
      armed = armEdges(armed, pointer, start, canvas);
      // The remove bin is at the top edge, so a placed module doesn't pan up
      const edges = carriedKind === "module" ? { ...armed, top: false } : armed;
      const { dx, dy } = edgePanStep(pointer, canvas, row.getBoundingClientRect(), edges, elapsed);
      if (dx !== 0 || dy !== 0) {
        const { positionX, positionY, scale } = wrapper.instance.transformState;
        wrapper.setTransform(positionX + dx, positionY + dy, scale, 0);
        stale = true;
      }
      // dnd-kit only measures the gaps again when the pointer moves
      if (stale && now - lastMeasure > 50) {
        measureDroppableContainers([]);
        lastMeasure = now;
        stale = false;
      }
    };
    window.addEventListener("pointermove", onMove);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, [carriedKind, activatorEvent, measureDroppableContainers]);

  // Escape key cancels connecting mode
  useEffect(() => {
    if (!connectingState) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setConnectingState(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [connectingState]);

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
    type RawConn = { fromId: string; toId: string; cx1: number; cx2: number; cardBottom: number; sourceType: ConnectionSourceType };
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
  }, [modules, scaleRef]);

  // Re-run whenever modules change (covers settings changes, new connections, added modules)
  useEffect(() => {
    recomputeSvgLines();
  }, [recomputeSvgLines]);

  // ── Layout motion (FLIP) ────────────────────────────────────────────────────────────────
  // Drops, deletes and undo/redo call `snapshot()` (and `land()` for the dropped card) just
  // before they change `modules`. After the new layout commits, every column that moved is
  // translated back to where it was on screen and springs to its new place.
  const snapshotRef = useRef<{ at: number; rects: Map<string, { x: number; y: number }> } | null>(null);
  const landingRef = useRef<Landing | null>(null);
  const runningRef = useRef<Animation[]>([]);

  /** Column positions in untransformed content space (stable across pan/zoom). */
  const measureColumns = useCallback(() => {
    const row = modulesRowRef.current;
    const content = row?.parentElement;
    if (!row || !content) return null;
    const c = content.getBoundingClientRect();
    const s = scaleRef.current;
    const out = new Map<string, { x: number; y: number; el: HTMLElement }>();
    row.querySelectorAll<HTMLElement>("[data-module-col]").forEach((el) => {
      const r = el.getBoundingClientRect();
      out.set(el.dataset.moduleCol!, { x: (r.left - c.left) / s, y: (r.top - c.top) / s, el });
    });
    return out;
  }, [scaleRef]);

  useEffect(() => {
    canvasApi.current = {
      snapshot() {
        const rects = measureColumns();
        if (rects) snapshotRef.current = { at: performance.now(), rects };
      },
      land(moduleId, fromRect, options) {
        landingRef.current = { id: moduleId, rect: fromRect, ...options };
      },
      fit(align) {
        const wrapper = transformRef.current;
        const row = modulesRowRef.current;
        const container = canvasContainerRef.current;
        if (!wrapper || !row || !container) return;
        const PADDING = 24;
        const MIN_SCALE = 0.5;
        const rowRect = row.getBoundingClientRect();
        const box = container.getBoundingClientRect();
        const { positionX, positionY, scale } = wrapper.instance.transformState;
        const contentX = (rowRect.left - box.left - positionX) / scale;
        const contentY = (rowRect.top - box.top - positionY) / scale;
        const next = Math.min(
          1,
          Math.max(MIN_SCALE, Math.min((box.width - PADDING * 2) / row.offsetWidth, (box.height - PADDING * 2) / row.offsetHeight))
        );
        const overflow = Math.max(0, row.offsetWidth * next - (box.width - PADDING * 2));
        const x = PADDING - contentX * next - (align === "end" ? overflow : 0);
        wrapper.setTransform(x, PADDING - contentY * next, next, prefersReducedMotion() ? 0 : 350, "easeOut");
      },
    };
    return () => {
      canvasApi.current = null;
    };
  }, [canvasApi, measureColumns]);

  // Runs after every commit, but only does work when a snapshot or landing is pending. The refs
  // are cleared before any state update, so the re-render it causes returns early (no loop).
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally runs after every commit
  useLayoutEffect(() => {
    const snap = snapshotRef.current;
    const landing = landingRef.current;
    if (!snap && !landing) return;
    snapshotRef.current = null;
    landingRef.current = null;

    for (const a of runningRef.current) a.cancel();
    runningRef.current = [];

    const now = measureColumns();
    const content = modulesRowRef.current?.parentElement;
    if (!now || !content) return;
    const s = scaleRef.current;
    const c = content.getBoundingClientRect();
    const { slide } = springs();
    const anims: Animation[] = [];
    const fresh = snap && performance.now() - snap.at < 1000 ? snap.rects : null;

    for (const [id, pos] of now) {
      const el = pos.el;
      if (landing && landing.id === id) {
        anims.push(...landColumn(el, pos, landing, c, s));
        continue;
      }
      const prev = fresh?.get(id);
      if (!prev) continue;
      const dx = prev.x - pos.x;
      const dy = prev.y - pos.y;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      const a = animate(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], slide);
      if (a) anims.push(a);
    }

    runningRef.current = anims;
    if (anims.length === 0) return;
    setLinesSettling(true);
    Promise.allSettled(anims.map((a) => a.finished)).then(() => {
      if (runningRef.current !== anims) return;
      runningRef.current = [];
      setLinesSettling(false);
      recomputeSvgLines();
    });
  });

  // ── Grow the row up front for a taller new module ───────────────────────────────────────
  // A new module's settings may be taller than every column's today; once dropped, all columns
  // stretch to it. Measure that height off-screen when the palette drag starts (settings only:
  // presentational) so the row grows while carrying, not after the drop.
  const measureRef = useRef<HTMLDivElement>(null);
  const measuringType = carried?.kind === "palette" ? carried.moduleType : null;
  const measureModule = useMemo<CanvasModule | null>(
    () => (measuringType ? { id: "measure-new-module", type: measuringType, config: getDefaultConfig(measuringType) } : null),
    [measuringType]
  );
  useLayoutEffect(() => {
    const probe = measureRef.current;
    const row = modulesRowRef.current;
    if (!probe || !row || !measureModule) return;
    const band = row.querySelector<HTMLElement>("[data-module-col] .band")?.offsetHeight ?? 78;
    let table = 0;
    row.querySelectorAll<HTMLElement>("[data-module-col] .table-block").forEach((t) => {
      table = Math.max(table, t.offsetHeight);
    });
    onCarriedHeight?.(band + probe.offsetHeight + table);
  }, [measureModule, onCarriedHeight]);

  // The row's min-height follows the carried preview's height (animated). When the drag ends it
  // eases back to where it started: a no-op after a drop (the new column holds the height), a
  // smooth shrink after a cancel. Then it is released.
  const [rowMinHeight, setRowMinHeight] = useState<number | undefined>(undefined);
  const rowBaselineRef = useRef<number | null>(null);
  const carriedPaletteHeight = carried?.kind === "palette" ? carried.height : null;
  useLayoutEffect(() => {
    if (carriedPaletteHeight !== null) {
      if (rowBaselineRef.current === null) rowBaselineRef.current = carriedPaletteHeight;
      setRowMinHeight(carriedPaletteHeight);
      return;
    }
    const baseline = rowBaselineRef.current;
    if (baseline === null) return;
    rowBaselineRef.current = null;
    setRowMinHeight(baseline);
    const t = setTimeout(() => setRowMinHeight(undefined), 450);
    return () => clearTimeout(t);
  }, [carriedPaletteHeight]);

  function handleStartConnecting(sourceModuleId: string, autoTargetIndex: number, sourceType: ConnectionSourceType = "options-pool") {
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
    } else if (connectingState.sourceType === "convertible" || connectingState.sourceType === "safe") {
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

  // ── Carried-card layout ─────────────────────────────────────────────────────────────────
  const overId = over ? String(over.id) : null;
  const overSlotIndex = overId?.startsWith("slot-") ? Number(overId.slice(5)) : null;
  const sourceIndex = carried?.kind === "module" ? modules.findIndex((m) => m.id === carried.id) : -1;
  // Dropping a module into the gap on either side of itself leaves it where it is.
  const isNoopSlot = (slot: number) => sourceIndex >= 1 && (slot === sourceIndex || slot === sourceIndex + 1);
  const openSlot = carried && overSlotIndex !== null && !isNoopSlot(overSlotIndex) ? overSlotIndex : null;
  const carriedAccent = carried ? accentOf(carried.moduleType) : NEUTRAL_ACCENT;
  const slotProps = (index: number) => ({
    index,
    openWidth: openSlot === index && carried ? carried.width : 0,
    accent: carriedAccent,
    dragging: carried !== null,
  });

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
    <div ref={canvasContainerRef} className="flex-1 min-h-0 relative overflow-clip touch-none">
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
          // Only headers, grid cells and form controls block panning; any other spot on a module pans.
          excluded: ["no-pan", "input", "textarea", "select", "button", "label"],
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
          contentClass="!w-full !h-full flex flex-col items-start pt-12 pb-24"
        >
          <div
            ref={modulesRowRef}
            className="modules-row relative flex flex-row items-stretch gap-1 min-w-max px-4"
            style={rowMinHeight !== undefined ? { minHeight: rowMinHeight } : undefined}
          >
            {/* Off-screen probe: the natural height of a carried new module's settings sheet. */}
            {measureModule && (
              <div
                ref={measureRef}
                aria-hidden
                inert
                className="sheet invisible pointer-events-none absolute left-0 top-0"
                style={{ width: carried?.width, flex: "none" }}
              >
                <ModuleSettingsRenderer
                  module={measureModule}
                  onUpdate={noop}
                  previousModule={modules[modules.length - 1]?.type === "totals" ? getPreviousDataModule(modules, modules.length) : modules[modules.length - 1]}
                  allModules={modules}
                  onStartConnecting={noop}
                  connectingState={null}
                />
              </div>
            )}
            {/* SVG connection lines — |_| U-shape from ESOP module down to connected module */}
            {svgLines.length > 0 && (
              <svg
                className="absolute pointer-events-none transition-opacity duration-200"
                style={{
                  opacity: carried || linesSettling ? 0 : 1,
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
                    style={{ stroke: accentOf(line.sourceType) }}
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
            <DropSlot {...slotProps(1)} />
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
                ((connectingState!.sourceType === "convertible" || connectingState!.sourceType === "safe") && mod.type === "conversion") ||
                (connectingState!.sourceType === "conversion" && mod.type === "priced-round")
              );
              return (
                <Fragment key={mod.id}>
                  <ModuleColumn
                    module={mod}
                    columnRef={colRef(mod.id)}
                    connectingHighlight={isConnectable}
                    onConnectClick={() => handleModuleConnectClick(mod.id)}
                    dragMode={carried?.id === mod.id ? (openSlot !== null ? "collapsed" : "hole") : "idle"}
                    holeWidth={carried?.width ?? 0}
                    holeHot={overSlotIndex !== null && isNoopSlot(overSlotIndex)}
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
                  <DropSlot {...slotProps(i + 2)} />
                </Fragment>
              );
            })}
            {/* Trailing breathing room. A spacer after the last slot (rather than a margin on the
                last column) keeps the last gap the same distance from its neighbour as every other. */}
            {rest.length > 0 && <div aria-hidden className="w-3 flex-shrink-0" />}
          </div>
        </TransformComponent>
      </TransformWrapper>
      {/* Outside the zoom/pan transform: stays on screen and spans the full width no matter
          how far the canvas is panned or how wide the cap table is. `pointer-events-none` is
          safe because dnd-kit hit-tests cached rects, not the element under the cursor. */}
      <div className="pointer-events-none absolute top-0 left-0 right-0 z-40 px-4 pt-2">
        <DeleteDropZone visible={carried?.kind === "module" || deleting} eating={deleting} />
      </div>
      {shareholder && (
        <FrozenNameColumn
          ref={overlayRef}
          shareholders={shareholders}
          esopPrograms={esopPrograms}
          duplicateLabels={duplicateShLabels}
          onChange={(config) => onUpdateModule?.(SHAREHOLDER_MODULE_ID, { ...config })}
        />
      )}
    </div>
  );
}

/**
 * The base table's name column, pinned to the left edge while the real one is scrolled out of
 * view. Its cells stand in for the real name cells in the grid, so selecting, editing, copying and
 * pasting work the same here.
 */
const FrozenNameColumn = React.forwardRef<
  HTMLDivElement,
  {
    shareholders: LineItem[];
    esopPrograms: LineItem[];
    duplicateLabels: Set<string>;
    onChange: (config: ModuleLineItemsConfig) => void;
  }
>(function FrozenNameColumn({ shareholders, esopPrograms, duplicateLabels, onChange }, ref) {
  const config: ModuleLineItemsConfig = { shareholders, esopPrograms };

  function renderRow(kind: LineItem["type"], item: LineItem, i: number) {
    const text = `h-7 text-[11.5px] font-semibold leading-7 ${duplicateLabels.has(item.label) ? "text-mod-error-text" : "text-ink-input"}`;
    return (
      <tr key={item.id} className="group relative h-8 border-b">
        <td className="w-4 h-8 p-0 align-middle">
          <InsertZone
            onInsert={() => onChange(insertRow(config, kind, i + 1))}
            label={kind === "shares" ? "Add shareholder" : "Add ESOP program"}
          />
          <button
            type="button"
            onClick={() => onChange(removeRow(config, kind, i))}
            disabled={kind === "shares" && shareholders.length <= 1}
            className="block w-3.5 text-center text-ink-soft hover:bg-ink-line hover:text-ink-text disabled:opacity-30 disabled:pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity"
            aria-label={`Remove ${item.label}`}
          >
            ×
          </button>
        </td>
        <td className="h-8 py-0 pr-6 align-middle">
          <GridCell
            col={0}
            row={kind === "shares" ? i : shareholders.length + i}
            copyValue={item.label}
            isEmpty={item.label.trim() === ""}
            frozen
          >
            {/* The hidden text sizes the column to its longest name (up to a limit) */}
            <span aria-hidden className={`invisible block min-w-[80px] max-w-[180px] overflow-hidden whitespace-pre ${text}`}>
              {item.label}
            </span>
            <input
              type="text"
              value={item.label}
              onChange={(e) => onChange(renameRow(config, kind, i, e.target.value))}
              className={`cell-input absolute inset-0 w-full text-ellipsis p-0 text-left ${text}`}
              aria-label={kind === "shares" ? "Shareholder name" : "ESOP program name"}
            />
          </GridCell>
        </td>
      </tr>
    );
  }

  return (
    <div
      ref={ref}
      className="absolute left-0 z-50 flex-col bg-ink-bg shadow-[4px_0_20px_rgb(var(--shadow-rgb)/calc(0.6*var(--shadow-k)))]"
      style={{ display: "none", top: 0, transformOrigin: "top left" }}
    >
      <div className="table-block">
        <table className="sheet-table text-sm border-collapse">
          <thead>
            <tr className="t-head group relative h-9 border-b text-left">
              <th className="w-4 h-9 p-0" aria-hidden>
                <InsertZone onInsert={() => onChange(insertRow(config, "shares", 0))} label="Add shareholder" />
              </th>
              <th className="h-9 py-0 pr-6 align-middle font-medium text-sm whitespace-nowrap">Shareholder</th>
            </tr>
          </thead>
          <tbody>
            {shareholders.map((row, i) => renderRow("shares", row, i))}
            <tr className="t-sub group relative h-9 border-b font-medium">
              <td className="w-4 h-9 p-0">
                <InsertZone onInsert={() => onChange(insertRow(config, "esop", 0))} label="Add ESOP program" />
              </td>
              <td className="h-9 py-0 pr-6 align-middle text-ink-soft whitespace-nowrap">
                Total non-fully diluted
              </td>
            </tr>
            {esopPrograms.map((row, i) => renderRow("esop", row, i))}
            <tr className="t-total h-9 font-medium">
              <td className="w-4 h-9 p-0" />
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
