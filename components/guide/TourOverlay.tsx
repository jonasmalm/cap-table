"use client";

import { useEffect, useRef } from "react";
import type { TourStep } from "@/lib/exampleTour";
import { TOUR_STEPS } from "@/lib/exampleTour";
import { EXAMPLE_TEXT, GUIDE_LABELS } from "@/content/guide";
import { GuideText } from "./GuideText";

interface TourOverlayProps {
  step: number;
  /** True while a module is carried: the outline and card get out of the way. */
  hidden: boolean;
  onDoIt: () => void;
  onExit: () => void;
  onKeep: () => void;
}

const RING = 5;
const GAP = 14;
const EDGE = 12;

function findTarget({ targets }: TourStep): { el: HTMLElement; rect: DOMRect } | null {
  for (const selector of targets) {
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > 0 && r.left < innerWidth && r.top < innerHeight && r.bottom > 0) return { el, rect: r };
    }
  }
  return null;
}

/**
 * Next to the target if there's room on any side, else in the bottom left corner. `beside` tries the
 * right side first, so the card doesn't cover the rest of an open menu.
 */
function placeCard(t: DOMRect | null, w: number, h: number, beside: boolean): { x: number; y: number } {
  const maxX = innerWidth - w - EDGE;
  const maxY = innerHeight - h - EDGE;
  const clamp = (v: number, max: number) => Math.max(EDGE, Math.min(v, max));
  if (t) {
    const cx = clamp(t.left + t.width / 2 - w / 2, maxX);
    if (beside && t.right + GAP * 2 <= maxX) return { x: t.right + GAP * 2, y: clamp(t.top, maxY) };
    if (t.bottom + GAP <= maxY) return { x: cx, y: t.bottom + GAP };
    if (t.right + GAP <= maxX) return { x: t.right + GAP, y: clamp(t.top, maxY) };
    if (t.top - GAP - h >= EDGE) return { x: cx, y: t.top - GAP - h };
    if (t.left - GAP - w >= EDGE) return { x: t.left - GAP - w, y: clamp(t.top, maxY) };
  }
  return { x: EDGE, y: Math.max(EDGE, maxY) };
}

/**
 * The example's current step: a pulsing outline around what to click and a small card beside it.
 * Both follow the target every frame, since it moves with pan, zoom and drop animations.
 */
export function TourOverlay({ step, hidden, onDoIt, onExit, onKeep }: TourOverlayProps) {
  const ringRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const current = TOUR_STEPS[step];
  const isLast = step === TOUR_STEPS.length - 1;

  useEffect(() => {
    let frame = 0;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const ring = ringRef.current;
      const card = cardRef.current;
      if (!ring || !card) return;
      const target = findTarget(current);
      const t = target?.rect ?? null;
      if (hintRef.current) hintRef.current.hidden = !target?.el.matches("[data-palette-home]");
      ring.style.display = t ? "" : "none";
      if (t) {
        ring.style.transform = `translate(${t.left - RING}px, ${t.top - RING}px)`;
        ring.style.width = `${t.width + RING * 2}px`;
        ring.style.height = `${t.height + RING * 2}px`;
      }
      const { x, y } = placeCard(t, card.offsetWidth, card.offsetHeight, !!target?.el.closest(".header-popover"));
      card.style.transform = `translate(${x}px, ${y}px)`;
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [current]);

  return (
    <div className={hidden ? "invisible" : undefined}>
      <div ref={ringRef} aria-hidden className="tour-ring" />
      <div
        ref={cardRef}
        role="region"
        aria-label={GUIDE_LABELS.example}
        className="tour-card header-popover fixed left-0 top-0 z-[70] w-[min(320px,calc(100vw-24px))] border border-ink-text bg-ink-bg p-4 text-ink-text"
      >
        <div className="display-700 flex justify-between text-[10px] text-ink-muted">
          <span>{GUIDE_LABELS.example}</span>
          <span>
            {step + 1} / {TOUR_STEPS.length}
          </span>
        </div>
        <p aria-live="polite" className="mt-2 text-[12px] leading-relaxed text-ink-soft">
          <GuideText text={current.text} />
        </p>
        <p ref={hintRef} hidden className="mt-2 text-[12px] leading-relaxed text-ink-soft">
          <GuideText text={EXAMPLE_TEXT.openMenu} />
        </p>
        <div className="mt-3 flex flex-wrap justify-between gap-2">
          <button type="button" onClick={onExit} className={`btn ${isLast ? "flex-1 justify-center whitespace-nowrap" : ""}`}>
            {isLast ? GUIDE_LABELS.backToTable : GUIDE_LABELS.exit}
          </button>
          <button type="button" onClick={isLast ? onKeep : onDoIt} className={`btn btn-inv ${isLast ? "flex-1 justify-center whitespace-nowrap" : ""}`}>
            {isLast ? GUIDE_LABELS.keepExample : GUIDE_LABELS.doIt}
          </button>
        </div>
      </div>
    </div>
  );
}
