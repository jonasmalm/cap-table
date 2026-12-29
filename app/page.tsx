"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import {
  DndContext,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type {
  CollisionDetection,
  DragAbortEvent,
  DragEndEvent,
  DragMoveEvent,
  DragPendingEvent,
  DragStartEvent,
  PointerSensorProps,
  UniqueIdentifier,
} from "@dnd-kit/core";
import type { CanvasModule, ModuleTypeId, ModuleConfig, LineItem } from "@/types/modules";
import { createInitialModules, getDefaultConfig, SHAREHOLDER_MODULE_ID } from "@/types/modules";
import { serializeModules } from "@/lib/serialization";
import { FILE_ACCEPT, openWithPicker, readHandle, stripExtension, supportsFileSystemAccess } from "@/lib/fileAccess";
import { decodeShareHash, encodeShareHash, HASH_PREFIX, MAX_SHARE_HASH_LENGTH } from "@/lib/shareUrl";
import { claimTabId, loadHandle, readLastTable, readTabSession, writeSession } from "@/lib/sessionStore";
import { useDocument } from "@/lib/useDocument";
import { useNotices } from "@/lib/useNotices";
import { UnsavedChangesDialog } from "@/components/UnsavedChangesDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FileDropOverlay } from "@/components/FileDropOverlay";
import { ModulePalette, paletteKey } from "@/components/ModulePalette";
import type { PaletteVariant } from "@/components/ModulePalette";
import { Canvas, DELETE_ZONE_ID } from "@/components/Canvas";
import { GridNavigationProvider } from "@/contexts/GridNavigationContext";
import { recalculate } from "@/lib/recalculate";
import { useUndoableState } from "@/lib/useUndoableState";
import { recordVisit, shouldShowGuide } from "@/lib/lastVisit";
import { createExampleModules, fillTour, TOUR_STEPS } from "@/lib/exampleTour";
import { HelpButton } from "@/components/guide/HelpButton";
import { QuickstartDialog } from "@/components/guide/QuickstartDialog";
import { TourOverlay } from "@/components/guide/TourOverlay";
import { GUIDE_LABELS } from "@/content/guide";
import { DragLayer, cloneColumn } from "@/components/DragLayer";
import type { PickupInfo } from "@/components/DragLayer";
import { DragFeelContext } from "@/contexts/DragFeelContext";
import type { ActiveDrag, CanvasMotionApi, DragFeel } from "@/contexts/DragFeelContext";
import { NEW_MODULE_PREVIEW_WIDTH } from "@/components/moduleTheme";
import { animate, installMotionVars, prefersReducedMotion, rubberBand, springs } from "@/lib/motion";

function nextId() {
  return `mod-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Activation distance depends on what is grabbed: palette chips come away easily, while a placed
 * module resists ("tear-off") and stretches toward the pointer until it pops free.
 */
const PALETTE_TEAR_OFF = 6;
const MODULE_TEAR_OFF = 18;

class TearOffPointerSensor extends PointerSensor {
  constructor(props: PointerSensorProps) {
    const target = props.event.target as Element | null;
    const isPalette = !!target?.closest?.('[data-drag-kind="palette"]');
    super({
      ...props,
      options: { ...props.options, activationConstraint: { distance: isPalette ? PALETTE_TEAR_OFF : MODULE_TEAR_OFF } },
    });
  }
}

/** Slot currently lit, for hysteresis (reset at every drag start). */
let currentSlot: UniqueIdentifier | null = null;
/** A different slot must be this much closer (px) before the gap moves to it. */
const SLOT_HYSTERESIS = 12;

/**
 * Pointer-driven hit testing.
 *
 * The default `rectIntersection` ranks by how much of the *dragged element* overlaps a
 * target. Since the dragged element is a whole module card and the insertion slots are
 * thin (closed) gaps, a slot could essentially never win. Instead: the delete zone wins if the
 * pointer is inside it (placed modules only), otherwise the insertion gap nearest the pointer
 * lights up — sticking with the current one unless another is clearly closer, so the gap
 * doesn't flicker as the layout shifts under the pointer.
 */
const collisionDetection: CollisionDetection = (args) => {
  const { droppableContainers, droppableRects, pointerCoordinates, active } = args;

  if (active.data.current?.type === "module") {
    const deleteHit = pointerWithin(args).find((c) => c.id === DELETE_ZONE_ID);
    if (deleteHit) {
      currentSlot = null;
      return [deleteHit];
    }
  }

  if (!pointerCoordinates) return [];

  // Snap to the nearest insertion slot horizontally, but only while the pointer is level
  // with the module row. Slots stretch to the row's height, so their rects give us that band.
  let best: { id: UniqueIdentifier; distance: number } | null = null;
  let current: { id: UniqueIdentifier; distance: number } | null = null;

  for (const container of droppableContainers) {
    if (container.data.current?.type !== "slot") continue;

    const rect = droppableRects.get(container.id);
    if (!rect) continue;
    if (pointerCoordinates.y < rect.top || pointerCoordinates.y > rect.top + rect.height) continue;

    const distance = Math.abs(pointerCoordinates.x - (rect.left + rect.width / 2));
    if (container.id === currentSlot) current = { id: container.id, distance };
    if (!best || distance < best.distance) {
      best = { id: container.id, distance };
    }
  }

  if (current && best && best.id !== current.id && current.distance - best.distance < SLOT_HYSTERESIS) {
    best = current;
  }
  currentSlot = best?.id ?? null;
  return best ? [{ id: best.id }] : [];
};

const columnEl = (id: string) => document.querySelector<HTMLElement>(`[data-module-col="${id}"]`);
const ghostCardRect = () => document.querySelector<HTMLElement>(".drag-overlay .ghost-card")?.getBoundingClientRect() ?? null;

/**
 * Leave a copy of the carried card behind on screen and animate it away once the overlay is
 * gone: into the bin on delete, or back into its palette chip on a cancelled add.
 */
function releaseGhost(to: DOMRect | null, style: "bin" | "home") {
  const overlay = document.querySelector<HTMLElement>(".drag-overlay");
  if (!overlay || !to || prefersReducedMotion()) return;
  const copy = overlay.cloneNode(true) as HTMLElement;
  copy.style.pointerEvents = "none";
  copy.classList.remove("drag-overlay");
  document.body.appendChild(copy);
  const pop = copy.firstElementChild as HTMLElement | null;
  const card = copy.querySelector<HTMLElement>(".ghost-card");
  if (!pop || !card) {
    copy.remove();
    return;
  }
  const r = card.getBoundingClientRect();
  const tx = to.left + to.width / 2 - (r.left + r.width / 2);
  const ty = to.top + to.height / 2 - (r.top + r.height / 2);
  const rest = pop.style.transform || "none";
  pop.style.transformOrigin = "50% 50%";
  const anim =
    style === "bin"
      ? pop.animate(
          [
            { transform: rest, opacity: 1 },
            { transform: `translate(${tx * 0.3}px, ${ty * 0.3 - 18}px) scale(0.55) rotate(-6deg)`, opacity: 1, offset: 0.35 },
            { transform: `translate(${tx}px, ${ty}px) scale(0.08) rotate(-14deg)`, opacity: 0.2 },
          ],
          { duration: 340, easing: "cubic-bezier(0.55, 0, 0.75, 0.2)", fill: "forwards" }
        )
      : pop.animate(
          [
            { transform: rest, opacity: 1 },
            { transform: `translate(${tx}px, ${ty}px) scale(0.12)`, opacity: 0 },
          ],
          { duration: 300, easing: "cubic-bezier(0.3, 0, 0.2, 1)", fill: "forwards" }
        );
  const done = () => copy.remove();
  anim.finished.then(done, done);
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

/** Config for a module dropped at `index`. A priced round starts with the decimals of the one before it. */
function newModuleConfig(modules: CanvasModule[], index: number, type: ModuleTypeId): CanvasModule["config"] {
  const config = getDefaultConfig(type);
  if (type !== "priced-round") return config;
  const shareDecimals = modules.slice(0, index).findLast((m) => m.type === "priced-round")?.config?.shareDecimals;
  return typeof shareDecimals === "number" ? { ...config, shareDecimals } : config;
}

const initialModules = createInitialModules();
const SHARED_FILE_NAME = "shared cap table";

/** Removes an opened share link from the address bar, keeping Next's router state intact. */
function stripHash() {
  if (location.hash) history.replaceState(history.state, "", location.pathname + location.search);
}

export default function Home() {
  // Undo/redo history is kept in memory only; it is never part of the JSON export.
  const main = useUndoableState<CanvasModule[]>(initialModules, 50, recalculate);
  const { state: mainModules, get: getModules, reset: resetModules } = main;
  // The quickstart example has its own table, shown instead of the user's while it runs. Saving,
  // autosave and session storage only ever see `main`, so the user's work isn't touched.
  const example = useUndoableState<CanvasModule[]>(initialModules, 50, recalculate);
  const { get: getExample, update: updateExample, reset: resetExample } = example;
  /** Current step of the example, null when it isn't running. */
  const [tourStep, setTourStep] = useState<number | null>(null);
  const tourStepRef = useRef<number | null>(null);
  const touring = tourStep !== null;
  const { state: modules, undo, redo, canUndo, canRedo } = touring ? example : main;
  // Bumped whenever the view should be re-fitted to the content (e.g. after a load).
  const [viewResetToken, setViewResetToken] = useState(0);

  // ── Drag feel ───────────────────────────────────────────────────────────────────────────
  const [carried, setCarried] = useState<ActiveDrag | null>(null);
  const [pickup, setPickup] = useState<PickupInfo | null>(null);
  const [deleting, setDeleting] = useState(false);
  const scaleRef = useRef(1);
  const canvasApi = useRef<CanvasMotionApi | null>(null);
  const feel = useMemo<DragFeel>(
    () => ({ active: carried, deleting, scaleRef, canvasApi }),
    [carried, deleting]
  );
  /** Last rubber-band state of a module that is pressed but not yet torn off. */
  const pendingRef = useRef<{ id: string; pull: { x: number; y: number }; delta: { x: number; y: number } } | null>(null);
  const deletingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    installMotionVars();
  }, []);

  // ── Quickstart example ──────────────────────────────────────────────────────────────────
  const fitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const goToStep = useCallback((step: number | null) => {
    tourStepRef.current = step;
    setTourStep(step);
    if (fitTimer.current) clearTimeout(fitTimer.current);
    if (!step) return;
    // Once the drop animation has settled, bring the whole table into view (unless the user is
    // already carrying the next module).
    fitTimer.current = setTimeout(() => {
      if (document.querySelector(".drag-overlay")) return;
      // Where it doesn't all fit (phones): the SAFE until it is linked, then the round.
      canvasApi.current?.fit(step <= 2 ? "start" : "end");
    }, 800);
  }, []);

  const startTour = useCallback(() => {
    // A field mid-edit commits on blur: let it, while its own table is still the active one.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    resetExample(createExampleModules());
    goToStep(0);
  }, [resetExample, goToStep]);

  const endTour = useCallback(() => {
    if (tourStepRef.current !== null) goToStep(null);
  }, [goToStep]);

  /** Edits to the example. A change that completes the step also fills in the step's numbers. */
  const updateTour = useCallback<typeof updateExample>(
    (updater) => {
      const step = tourStepRef.current;
      let done = false;
      updateExample((prev) => {
        const next = updater(prev);
        done = step !== null && !!TOUR_STEPS[step].isDone?.(prev, next);
        return done ? fillTour(next, step!) : next;
      });
      if (done) goToStep(step! + 1);
    },
    [updateExample, goToStep]
  );

  const doTourStep = useCallback(() => {
    const step = tourStepRef.current;
    if (step === null) return;
    canvasApi.current?.snapshot();
    updateExample((prev) => fillTour(prev, step));
    goToStep(step + 1);
  }, [updateExample, goToStep]);

  const setModules = touring ? updateTour : main.update;

  const handleDragPending = useCallback(({ id, offset }: DragPendingEvent) => {
    const key = String(id);
    if (key.startsWith("palette-")) return;
    const el = columnEl(key);
    if (!el || prefersReducedMotion()) return;
    const s = scaleRef.current;
    // dnd-kit reports `initial - current`; flip it into a pointer delta.
    const delta = offset ? { x: -offset.x, y: -offset.y } : { x: 0, y: 0 };
    const pull = { x: rubberBand(delta.x, 8, 14), y: rubberBand(delta.y, 8, 14) };
    pendingRef.current = { id: key, pull, delta };
    el.style.transition = "transform 60ms linear";
    el.style.transform = offset
      ? `translate(${pull.x / s}px, ${pull.y / s}px) rotate(${(pull.x * 0.12).toFixed(2)}deg) scale(0.995)`
      : "scale(0.995)";
  }, []);

  const handleDragAbort = useCallback(({ id }: DragAbortEvent) => {
    pendingRef.current = null;
    const el = columnEl(String(id));
    if (!el || !el.style.transform) return;
    const from = el.style.transform;
    el.style.transition = "";
    el.style.transform = "";
    animate(el, [{ transform: from }, { transform: "none" }], springs().snappy);
  }, []);

  const handleDragStart = useCallback(({ active, activatorEvent }: DragStartEvent) => {
    currentSlot = null;
    const data = active.data.current;
    const pointer = activatorEvent as PointerEvent;
    const baseCol = columnEl(SHAREHOLDER_MODULE_ID);
    const rowHeight = baseCol?.offsetHeight ?? 600;

    if (data?.type === "module") {
      const id = data.id as string;
      const el = columnEl(id);
      if (!el) return;
      const pending = pendingRef.current?.id === id ? pendingRef.current : null;
      pendingRef.current = null;
      el.style.transition = "";
      el.style.transform = "";
      const rect = el.getBoundingClientRect();
      const type = el.dataset.moduleType as ModuleTypeId;
      setPickup({
        grab: { x: pointer.clientX - rect.left, y: pointer.clientY - rect.top },
        start: { x: rect.left, y: rect.top },
        clone: cloneColumn(el),
        // Start the ghost where the stretched column was, so the pop snaps it to the hand.
        popFrom: pending
          ? { x: pending.pull.x - pending.delta.x, y: pending.pull.y - pending.delta.y }
          : null,
        scale: scaleRef.current,
      });
      setCarried({ kind: "module", moduleType: type, id, width: el.offsetWidth, height: el.offsetHeight });
      return;
    }

    if (data?.type === "palette") {
      const moduleType = data.moduleType as ModuleTypeId;
      const chip = document.querySelector<HTMLElement>(
        `[data-palette-key="${paletteKey(moduleType, data.variant as PaletteVariant)}"]`
      );
      const chipRect = chip?.getBoundingClientRect();
      setPickup({
        grab: chipRect ? { x: pointer.clientX - chipRect.left, y: pointer.clientY - chipRect.top } : { x: 0, y: 0 },
        start: chipRect ? { x: chipRect.left, y: chipRect.top } : { x: pointer.clientX, y: pointer.clientY },
        clone: null,
        popFrom: null,
        scale: scaleRef.current,
      });
      setCarried({
        kind: "palette",
        moduleType,
        width: NEW_MODULE_PREVIEW_WIDTH,
        height: rowHeight,
      });
    }
  }, []);

  // As a carried module rises toward the bin, the bin glows and its lid opens (`--danger`, 0–1).
  const handleDragMove = useCallback(({ active, activatorEvent, delta }: DragMoveEvent) => {
    if (active.data.current?.type !== "module") return;
    const zone = document.querySelector<HTMLElement>("[data-delete-zone]");
    if (!zone) return;
    const y = (activatorEvent as PointerEvent).clientY + delta.y;
    const bottom = zone.getBoundingClientRect().bottom;
    // Ramp up only once the pointer rises above the module row, so carrying a card sideways
    // along the bands (a reorder) doesn't light the bin.
    const rowTop = columnEl(SHAREHOLDER_MODULE_ID)?.getBoundingClientRect().top ?? bottom + 120;
    const start = Math.max(rowTop, bottom + 48);
    const danger = Math.max(0, Math.min(1, (start - y) / (start - bottom)));
    zone.style.setProperty("--danger", danger.toFixed(3));
  }, []);

  // The new module will be taller than the row: grow the preview (and, via Canvas, the row) now.
  const handleCarriedHeight = useCallback((height: number) => {
    setCarried((c) => (c && c.kind === "palette" && height > c.height + 0.5 ? { ...c, height } : c));
  }, []);

  const finishDrag = useCallback(() => {
    document.querySelector<HTMLElement>("[data-delete-zone]")?.style.setProperty("--danger", "0");
    currentSlot = null;
    setCarried(null);
    setPickup(null);
  }, []);

  /** Put the carried thing back: a module settles into its old spot, a new one flies home. */
  const returnCarried = useCallback(
    (activeData: Record<string, unknown> | undefined) => {
      const from = ghostCardRect();
      if (activeData?.type === "module" && from) {
        canvasApi.current?.land(activeData.id as string, from, { isNew: false, preset: springs().snappy, click: false });
      } else if (activeData?.type === "palette") {
        // A chip from the narrow-screen menu flies back to the "Add module" button, since the
        // menu closes as the drag ends.
        const variant = activeData.variant as PaletteVariant;
        const home =
          variant === "menu"
            ? document.querySelector<HTMLElement>("[data-palette-home]")
            : document.querySelector<HTMLElement>(
                `[data-palette-key="${paletteKey(activeData.moduleType as ModuleTypeId, variant)}"]`
              );
        releaseGhost(home?.getBoundingClientRect() ?? null, "home");
      }
    },
    []
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      const activeData = active.data.current;
      const overId = over ? String(over.id) : null;
      const from = ghostCardRect();

      // Drop on delete zone: the card falls into the bin, neighbours close the gap.
      if (overId === DELETE_ZONE_ID && activeData?.type === "module") {
        const id = activeData.id as string;
        if (id !== SHAREHOLDER_MODULE_ID) {
          releaseGhost(
            document.querySelector("[data-delete-bin]")?.getBoundingClientRect() ?? null,
            "bin"
          );
          canvasApi.current?.snapshot();
          setModules((prev) => removeModule(prev, id));
          setDeleting(true);
          if (deletingTimer.current) clearTimeout(deletingTimer.current);
          deletingTimer.current = setTimeout(() => setDeleting(false), 520);
        }
        finishDrag();
        return;
      }

      const slotIndex = overId?.startsWith("slot-") ? Number.parseInt(overId.slice(5), 10) : NaN;
      // Only slots to the right of the shareholder (index >= 1) accept drops.
      if (!activeData || Number.isNaN(slotIndex) || slotIndex < 1) {
        returnCarried(activeData);
        finishDrag();
        return;
      }

      if (activeData.type === "palette") {
        const moduleType = activeData.moduleType as ModuleTypeId;
        const id = nextId();
        canvasApi.current?.snapshot();
        if (from) canvasApi.current?.land(id, from, { isNew: true });
        setModules((prev) =>
          insertModule(prev, slotIndex, { id, type: moduleType, config: newModuleConfig(prev, slotIndex, moduleType) })
        );
        finishDrag();
        return;
      }

      if (activeData.type === "module") {
        const id = activeData.id as string;
        // Shareholder is fixed at index 0 and cannot be moved.
        if (id !== SHAREHOLDER_MODULE_ID) {
          canvasApi.current?.snapshot();
          if (from) canvasApi.current?.land(id, from, { isNew: false });
          setModules((prev) => moveModule(prev, id, slotIndex));
        }
      }
      finishDrag();
    },
    [setModules, finishDrag, returnCarried]
  );

  const handleDragCancel = useCallback(
    ({ active }: { active: { data: { current?: Record<string, unknown> } } }) => {
      returnCarried(active.data.current);
      finishDrag();
    },
    [finishDrag, returnCarried]
  );

  // Undo/redo slide columns to their restored places instead of teleporting.
  const animatedUndo = useCallback(() => {
    canvasApi.current?.snapshot();
    undo();
  }, [undo]);
  const animatedRedo = useCallback(() => {
    canvasApi.current?.snapshot();
    redo();
  }, [redo]);

  const handleUpdateModule = useCallback(
    (moduleId: string, config: ModuleConfig) => {
      setModules((prev) =>
        prev.map((m) => (m.id === moduleId ? { ...m, config: { ...m.config, ...config } } : m))
      );
    },
    [setModules]
  );

  const shareholderMod = mainModules[0];
  const allShLabels = [
    ...((shareholderMod?.config?.shareholders as LineItem[] | undefined) ?? []),
    ...((shareholderMod?.config?.esopPrograms as LineItem[] | undefined) ?? []),
  ].map((li) => li.label);
  const hasDuplicateNames = new Set(allShLabels).size < allShLabels.length;

  // ── The open document: save / open / unsaved changes ──────────────────────────────────
  const fitView = useCallback(() => setViewResetToken((t) => t + 1), []);
  const { notices, notify, dismiss } = useNotices();
  const doc = useDocument({
    modules: mainModules,
    getModules,
    resetModules,
    hasHistory: main.canUndo || main.canRedo,
    saveBlocked: hasDuplicateNames,
    onOpened: fitView,
    notify,
    dismiss,
  });

  // The "can't save" notice goes away by itself once the names are unique again.
  useEffect(() => {
    if (!hasDuplicateNames) dismiss("save-blocked");
  }, [hasDuplicateNames, dismiss]);

  const openFailed = useCallback(
    (err: unknown) => notify({ key: "open-failed", kind: "error", text: `Couldn't open the file: ${(err as Error).message}` }),
    [notify]
  );
  const { save, open: openDocument, requestReplace: requestReplaceMain } = doc;
  /** Replaces the user's table, which also ends the example. Cancelling keeps the example open. */
  const requestReplace = useCallback(
    (action: () => void) =>
      requestReplaceMain(() => {
        endTour();
        action();
      }),
    [requestReplaceMain, endTour]
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const openFile = useCallback(
    async (file: File, handle: FileSystemFileHandle | null) => {
      const text = await file.text();
      requestReplace(() => openDocument(text, stripExtension(file.name), handle));
    },
    [requestReplace, openDocument]
  );

  /** Open button / Ctrl+O: pick first, then ask about unsaved changes (a cancelled pick asks nothing). */
  const handleLoad = useCallback(async () => {
    if (!supportsFileSystemAccess()) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const picked = await openWithPicker();
      if (picked) requestReplace(() => openDocument(picked.text, picked.name, picked.handle));
    } catch (err) {
      openFailed(err);
    }
  }, [requestReplace, openDocument, openFailed]);

  // Installed app: files opened from the OS (double-click a .captable) arrive here, with a
  // writable handle so Save goes back to the same file. Each file opens in its own window.
  useEffect(() => {
    window.launchQueue?.setConsumer(async ({ files }) => {
      const handle = files[0];
      if (!handle) return;
      try {
        const f = await readHandle(handle);
        requestReplace(() => openDocument(f.text, f.name, f.handle));
      } catch (err) {
        openFailed(err);
      }
    });
  }, [requestReplace, openDocument, openFailed]);

  // ── Startup: a share link, else this tab's session, else the last edited table ─────────
  // Nothing is persisted until startup has decided what to show (it would overwrite it).
  const [ready, setReady] = useState(false);
  const { restore } = doc;
  const [guideOpen, setGuideOpen] = useState(false);

  const readLink = useCallback(async (): Promise<string | null> => {
    if (!location.hash.startsWith(HASH_PREFIX)) return null;
    try {
      return await decodeShareHash(location.hash);
    } catch {
      notify({
        key: "link-invalid",
        kind: "error",
        text: "Couldn't read the cap table in this link. It may have been cut off when it was copied.",
      });
      return null;
    } finally {
      stripHash();
    }
  }, [notify]);

  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    (async () => {
      const { duplicated } = await claimTabId();
      const linked = await readLink();
      const session = readTabSession();
      const last = readLastTable();
      if (linked !== null && openDocument(linked, SHARED_FILE_NAME)) {
        // The link wins.
      } else if (session) {
        // A duplicated tab gets the table, but not the other tab's file.
        const handle = duplicated ? null : await loadHandle();
        restore({
          json: session.json,
          fileName: duplicated ? null : session.fileName,
          snapshot: duplicated ? serializeModules(initialModules) : session.snapshot,
          handle: handle && !duplicated && session.fileName !== null ? handle : null,
        });
      } else if (last) {
        // A new tab: an untitled copy of the table edited most recently, in any tab.
        restore({ json: last.json, fileName: null, snapshot: serializeModules(initialModules), handle: null });
      }
      setReady(true);
      if (shouldShowGuide()) setGuideOpen(true);
      recordVisit();
    })();
  }, [readLink, openDocument, restore]);

  // Coming back to a tab that was left open counts as a visit too.
  useEffect(() => {
    if (!ready) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") recordVisit();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [ready]);

  /** The example becomes the user's table: untitled and unsaved. */
  const keepExample = useCallback(() => {
    requestReplace(() =>
      restore({
        json: serializeModules(getExample()),
        fileName: null,
        snapshot: serializeModules(initialModules),
        handle: null,
      })
    );
  }, [requestReplace, restore, getExample]);

  // A different link pasted into this tab's address bar.
  useEffect(() => {
    const onHashChange = async () => {
      const json = await readLink();
      if (json !== null) requestReplace(() => openDocument(json, SHARED_FILE_NAME));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [readLink, requestReplace, openDocument]);

  // Keep this tab's work (and the "last edited" table for new tabs) across refreshes.
  const { fileNameRaw, snapshot } = doc;
  /** The table as startup left it: only a change from there makes it the "last edited" one. */
  const startJsonRef = useRef<string | null>(null);
  const persist = useCallback(() => {
    const json = serializeModules(getModules(), { pretty: false });
    startJsonRef.current ??= json;
    writeSession({ json, fileName: fileNameRaw, snapshot }, json !== startJsonRef.current);
  }, [getModules, fileNameRaw, snapshot]);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(persist, 300);
    window.addEventListener("pagehide", persist);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pagehide", persist);
    };
  }, [ready, mainModules, persist]);

  // ── Copy link: the whole table in the URL hash ──────────────────────────────
  const copyLink = useCallback(async () => {
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) active.blur();
    try {
      const hash = await encodeShareHash(serializeModules(getModules(), { pretty: false }));
      if (hash.length > MAX_SHARE_HASH_LENGTH) {
        notify({
          key: "link-too-long",
          kind: "warning",
          text: `This cap table is too large for a link (${hash.length.toLocaleString("en-US")} of max ${MAX_SHARE_HASH_LENGTH.toLocaleString("en-US")} characters). Save it to a file and share that instead.`,
        });
        return;
      }
      await navigator.clipboard.writeText(location.origin + location.pathname + hash);
      dismiss("link-too-long", "link-copy-failed");
      notify({ key: "link-copied", kind: "info", text: "Link copied. Anyone who opens it gets a copy of this cap table." });
      setTimeout(() => dismiss("link-copied"), 2500);
    } catch (err) {
      notify({ key: "link-copy-failed", kind: "error", text: `Couldn't copy the link: ${(err as Error).message}` });
    }
  }, [getModules, notify, dismiss]);

  // ── New: back to the starting table, after asking ──────────────────────────────
  const [confirmNew, setConfirmNew] = useState(false);

  // Installed app: cache the app shell so it also starts offline.
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  // Ctrl/Cmd+Z undo, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z redo. While a text field is focused
  // (a cell in edit mode, a settings input) the browser's own text undo applies instead.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      // File shortcuts work everywhere, also while typing, and replace the browser's own
      // Save page / Open file.
      if (key === "s") {
        e.preventDefault();
        if (!e.repeat && !touring) save();
        return;
      }
      if (key === "o" && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat && !touring) handleLoad();
        return;
      }
      const active = document.activeElement;
      if (
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLInputElement && active.type !== "checkbox") ||
        (active instanceof HTMLElement && active.isContentEditable)
      ) {
        return;
      }
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        animatedUndo();
      } else if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();
        animatedRedo();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [animatedUndo, animatedRedo, save, handleLoad, touring]);

  const sensors = useSensors(
    useSensor(TearOffPointerSensor, {
      activationConstraint: { distance: MODULE_TEAR_OFF },
    })
  );

  return (
    // The app frame never moves: `contain` clips fixed children too (like the carried card, which
    // could otherwise widen the page on phones), and `touch-action` stops pinches from zooming the page.
    // `overflow-clip` rather than hidden: browsers can still scroll a hidden box to a focused button.
    <div className="fixed inset-0 flex flex-col overflow-clip bg-[var(--background)] [contain:layout_paint] [touch-action:pan-x_pan-y]">
      <DragFeelContext.Provider value={feel}>
      <DndContext
        // A fixed id keeps dnd-kit's aria-describedby ids identical on server and client.
        // Its default is a module-level counter, which keeps counting across server renders.
        id="cap-table-dnd"
        onDragPending={handleDragPending}
        onDragAbort={handleDragAbort}
        onDragStart={handleDragStart}
        onDragMove={handleDragMove}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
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
          onSave={() => save()}
          onLoad={handleLoad}
          onNew={() => setConfirmNew(true)}
          onCopyLink={copyLink}
          fileName={touring ? GUIDE_LABELS.example : doc.fileName}
          saveStatus={touring ? "new" : doc.status}
          fileActionsDisabled={touring}
          canAutosave={doc.canSaveInPlace}
          autosave={doc.autosave}
          onAutosaveChange={doc.setAutosave}
          notices={notices}
          onDismissNotice={dismiss}
          onUndo={animatedUndo}
          onRedo={animatedRedo}
          canUndo={canUndo}
          canRedo={canRedo}
        />
        {/* Keyed per table, so selection, linking and view position don't carry over. */}
        <GridNavigationProvider key={touring ? "example" : "main"}>
          <Canvas
            modules={modules}
            onUpdateModule={handleUpdateModule}
            viewResetToken={viewResetToken}
            onCarriedHeight={handleCarriedHeight}
          />
        </GridNavigationProvider>
        <DragLayer modules={modules} pickup={pickup} />
      </DndContext>
      </DragFeelContext.Provider>
      <input
        ref={fileInputRef}
        type="file"
        accept={FILE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) openFile(file, null);
          e.target.value = "";
        }}
      />
      <HelpButton onQuickstart={() => setGuideOpen(true)} />
      {tourStep !== null && (
        <TourOverlay step={tourStep} hidden={carried !== null} onDoIt={doTourStep} onExit={endTour} onKeep={keepExample} />
      )}
      <QuickstartDialog
        open={guideOpen}
        hasOwnTable={guideOpen && serializeModules(mainModules) !== serializeModules(initialModules)}
        onClose={() => setGuideOpen(false)}
        onTryExample={() => {
          setGuideOpen(false);
          startTour();
        }}
      />
      <FileDropOverlay onFile={openFile} />
      <UnsavedChangesDialog {...doc.dialog} />
      <ConfirmDialog
        open={confirmNew}
        title="Start a new cap table?"
        confirmLabel="New"
        onConfirm={() => {
          setConfirmNew(false);
          doc.clear();
        }}
        onCancel={() => setConfirmNew(false)}
      >
        This replaces <span className="text-ink-text">{doc.fileName}</span> with the starting cap table. Changes that
        haven&apos;t been saved will be lost.
      </ConfirmDialog>
    </div>
  );
}
