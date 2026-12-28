"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { DragOverlay, useDndContext } from "@dnd-kit/core";
import type { Modifier } from "@dnd-kit/core";
import type { LineItem, CanvasModule } from "@/types/modules";
import { useDragFeel } from "@/contexts/DragFeelContext";
import { animate, prefersReducedMotion, springs } from "@/lib/motion";
import { DELETE_ZONE_ID } from "./Canvas";
import { ModuleSkeleton } from "./ModuleSkeleton";

/** Everything the ghost needs that is captured once, at the moment of pickup. */
export interface PickupInfo {
  /** Pointer position inside the drag source's on-screen rect (screen px). */
  grab: { x: number; y: number };
  /**
   * Top-left of the drag source on screen at pickup, which dnd-kit keeps placing the overlay from.
   * Its `activeNodeRect` isn't that: it can be measured again after the canvas has panned.
   */
  start: { x: number; y: number };
  /** Static DOM copy of the lifted column (module drags only). */
  clone: HTMLElement | null;
  /**
   * Where the ghost should start relative to where dnd-kit first places it (screen px), so the
   * pop begins exactly where the rubber-banded column was.
   */
  popFrom: { x: number; y: number } | null;
  /** Canvas zoom at pickup: the ghost stays this size for the whole drag. */
  scale: number;
}

/** Lift scale on top of the canvas zoom while carried. */
const LIFT = 1.03;

interface DragLayerProps {
  modules: CanvasModule[];
  pickup: PickupInfo | null;
}

/**
 * The carried card. Lives in dnd-kit's DragOverlay (fixed, outside the zoom/pan transform), so it
 * scales itself by the canvas zoom to stay exactly the size it will be once dropped.
 *
 * Layers, outermost first (each owns one kind of motion so they never fight):
 *   pop   – pickup pop / palette unfold (WAAPI), resting at the lift scale
 *   state – "doomed" look over the delete zone (CSS transition)
 *   lean  – tilt that follows pointer velocity (rAF), plus the lift shadow
 *   card  – zoom-scaled content: a DOM clone of the column, or an abstract skeleton
 */
export function DragLayer({ modules, pickup }: DragLayerProps) {
  const { active } = useDragFeel();
  const { over, droppableRects } = useDndContext();
  const doomed = active?.kind === "module" && over?.id === DELETE_ZONE_ID;

  const s = pickup?.scale ?? 1;
  const cardW = (active?.width ?? 0) * s;
  const cardH = (active?.height ?? 0) * s;

  // Where the pointer holds the card, in card-local screen px. A module is held where it was
  // grabbed; a palette chip unfolds into a card held by its band, a little in from the left.
  const cardGrab = !active || !pickup
    ? { x: 0, y: 0 }
    : active.kind === "module"
      ? pickup.grab
      : { x: Math.min(64 * s, cardW * 0.3), y: 39 * s };
  const offset = pickup ? { x: pickup.grab.x - cardGrab.x, y: pickup.grab.y - cardGrab.y } : { x: 0, y: 0 };
  const origin = `${cardGrab.x}px ${cardGrab.y}px`;
  const { x: offsetX, y: offsetY } = offset;
  const startX = pickup?.start.x ?? 0;
  const startY = pickup?.start.y ?? 0;

  const sourceIndex = active?.kind === "module" ? modules.findIndex((m) => m.id === active.id) : -1;

  /**
   * Magnetic snap: near an open gap, the card is drawn part of the way into its socket. Visual
   * only — dnd-kit's hit testing uses the pointer, which is untouched.
   */
  const magnet = useMemo<Modifier>(
    () => ({ transform, over: target }) => {
      if (!target || target.data.current?.type !== "slot") return transform;
      if (prefersReducedMotion()) return transform;
      const src = sourceIndex;
      const slot = target.data.current.index as number;
      let rect = target.rect;
      // Next to its own spot the gap doesn't open: pull back into the hole it left instead.
      if (src >= 1 && (slot === src || slot === src + 1)) {
        rect = droppableRects.get(`slot-${src}`) ?? rect;
      }
      const cardLeft = startX + transform.x + offsetX;
      const cardTop = startY + transform.y + offsetY;
      const dx = rect.left - cardLeft;
      const dy = rect.top - cardTop;
      const reach = Math.max(cardW * 0.6, 80);
      const f = 0.32 * Math.max(0, 1 - Math.hypot(dx, dy) / reach);
      return { ...transform, x: transform.x + dx * f, y: transform.y + dy * f };
    },
    [sourceIndex, droppableRects, offsetX, offsetY, startX, startY, cardW]
  );

  const shareholder = modules[0];
  const shareholderCount = ((shareholder?.config?.shareholders ?? []) as LineItem[]).length;
  const esopCount = ((shareholder?.config?.esopPrograms ?? []) as LineItem[]).length;

  return (
    <DragOverlay dropAnimation={null} modifiers={[magnet]} className="drag-overlay" zIndex={1000}>
      {active && pickup ? (
        <Ghost
          key={active.id ?? active.moduleType}
          kind={active.kind}
          popFrom={pickup.popFrom}
          origin={origin}
          left={offset.x}
          top={offset.y}
          width={cardW}
          height={cardH}
          doomed={doomed}
        >
          <div
            className="ghost-card"
            style={{ width: active.width, height: active.height, transform: `scale(${s})`, transformOrigin: "0 0" }}
          >
            {active.kind === "module" && pickup.clone ? (
              <CloneHost node={pickup.clone} />
            ) : (
              <ModuleSkeleton
                moduleType={active.moduleType}
                width={active.width}
                height={active.height}
                shareholderCount={shareholderCount}
                esopCount={esopCount}
              />
            )}
          </div>
        </Ghost>
      ) : null}
    </DragOverlay>
  );
}

interface GhostProps {
  kind: "palette" | "module";
  popFrom: { x: number; y: number } | null;
  origin: string;
  left: number;
  top: number;
  width: number;
  height: number;
  doomed: boolean;
  children: React.ReactNode;
}

function Ghost({ kind, popFrom, origin, left, top, width, height, doomed, children }: GhostProps) {
  const popRef = useRef<HTMLDivElement>(null);
  const leanRef = useRef<HTMLDivElement>(null);

  // Pickup: a module pops off the table (from where the rubber band left it) and lifts; a
  // palette chip unfolds from chip size into a full card.
  useLayoutEffect(() => {
    const el = popRef.current;
    if (!el) return;
    const rest = `scale(${LIFT})`;
    el.style.transform = rest;
    const from =
      kind === "palette"
        ? [{ transform: "scale(0.22)", opacity: 0.4 }, { transform: rest, opacity: 1 }]
        : [{ transform: `translate(${popFrom?.x ?? 0}px, ${popFrom?.y ?? 0}px) scale(1)` }, { transform: rest }];
    animate(el, from, springs().snappy);
  }, [kind, popFrom]);

  // Lean into the direction of travel, springing back upright when the hand stops.
  useEffect(() => {
    const el = leanRef.current;
    if (!el || prefersReducedMotion()) return;
    let x: number | null = null;
    let lastX: number | null = null;
    let velocity = 0;
    let angle = 0;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      x = e.clientX;
    };
    const tick = () => {
      if (x !== null) {
        const dx = lastX === null ? 0 : x - lastX;
        lastX = x;
        velocity = velocity * 0.75 + dx * 0.25;
      }
      const target = Math.max(-3, Math.min(3, velocity * 0.35));
      angle += (target - angle) * 0.16;
      el.style.transform = `rotate(${angle.toFixed(3)}deg)`;
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  const box: React.CSSProperties = { position: "absolute", left: 0, top: 0, width, height, transformOrigin: origin };

  return (
    <div ref={popRef} className="ghost-pop" style={{ ...box, left, top }}>
      <div className={`ghost-state ${doomed ? "is-doomed" : ""}`} style={box}>
        <div ref={leanRef} className="ghost-lean" style={box}>
          {children}
          <div className="ghost-doom-tint" />
        </div>
      </div>
    </div>
  );
}

/** Mounts a detached DOM node (the static copy of a column) as-is. */
function CloneHost({ node }: { node: HTMLElement }) {
  const hostRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.appendChild(node);
    return () => {
      if (node.parentNode === host) host.removeChild(node);
    };
  }, [node]);
  return <div ref={hostRef} className="h-full w-full" />;
}

/**
 * Static, inert copy of a column for the ghost: exact pixels, no React, no recalculation.
 * Form state lives in properties `cloneNode` doesn't copy, so carry values across by hand.
 */
export function cloneColumn(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-module-col");
  copy.querySelectorAll("[data-module-card-id]").forEach((n) => n.removeAttribute("data-module-card-id"));
  copy.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  const src = el.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea");
  const dst = copy.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea");
  src.forEach((field, i) => {
    const target = dst[i];
    if (!target) return;
    if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) {
      (target as HTMLInputElement).checked = field.checked;
    } else {
      target.value = field.value;
    }
  });
  copy.setAttribute("inert", "");
  copy.style.width = "100%";
  copy.style.height = "100%";
  copy.style.transform = "";
  return copy;
}
