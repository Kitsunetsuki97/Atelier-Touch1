import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Pipette,
  Sparkles,
} from 'lucide-react';
import { ModifyButtonAction, ToolType } from '../types/studio';
import { clamp } from '../utils/color';
import {
  loadSavedSizeNotches,
  loadVariantSizeNotches,
  saveSavedSizeNotches,
  saveVariantSizeNotches,
} from '../utils/storage';
import { brushSizeToSlider, sliderToBrushSize } from '../utils/brushes';

interface StudioRailSlidersProps {
  tool: ToolType;
  size: number;
  minSizePx?: number;
  maxSizePx?: number;
  variantKey?: string;
  opacity: number;
  color: string;
  viewportScale: number;
  visible: boolean;
  side: 'left' | 'right';
  cleanMode?: boolean;
  dockOffsetPx?: number;
  uiScale?: number;
  yOffset: number;
  modifyAction: ModifyButtonAction;
  eyedropperActive: boolean;
  onChangeSize: (size: number) => void;
  onChangeOpacity: (opacity: number) => void;
  onChangeYOffset: (offset: number) => void;
  onTapModify: (clientX: number, clientY: number) => void;
  onDragModifyEyedropper: (pointerId: number, clientX: number, clientY: number) => void;
}

const DEFAULT_MIN_SIZE = 0.5;
const DEFAULT_MAX_SIZE = 1024;
const OPACITY_NOTCHES_KEY = 'atelier_opacity_notches_v1';
const RAIL_COLLAPSED_KEY = 'atelier_rail_collapsed_v1';

function loadRailCollapsed(): boolean {
  try {
    return window.localStorage.getItem(RAIL_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveRailCollapsed(collapsed: boolean): void {
  try {
    window.localStorage.setItem(RAIL_COLLAPSED_KEY, collapsed ? '1' : '0');
  } catch {
    return;
  }
}

function formatRailSize(size: number): string {
  return size < 10 ? size.toFixed(1) : `${Math.round(size)}`;
}

function loadSavedOpacityNotches(): number[] {
  try {
    const raw = window.localStorage.getItem(OPACITY_NOTCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((n) => Math.round(Number(n)))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 100)
      .slice(0, 4);
  } catch {
    return [];
  }
}

function saveSavedOpacityNotches(notches: number[]): void {
  try {
    window.localStorage.setItem(OPACITY_NOTCHES_KEY, JSON.stringify(notches.slice(0, 4)));
  } catch {
    // Ignore storage errors
  }
}

const MODIFY_TITLES: Record<ModifyButtonAction, string> = {
  eyedropper: 'Eyedropper — tap or drag onto canvas',
  quickmenu: 'Extras — Steady, Lasso, Dry, Copy/Paste & Hide UI',
  copypaste: 'Copy & Paste menu',
  'clear-layer': 'Extras — Steady, Lasso, Dry, Copy/Paste & Hide UI',
};

export const StudioRailSliders: React.FC<StudioRailSlidersProps> = ({
  tool,
  size,
  minSizePx,
  maxSizePx,
  variantKey,
  opacity,
  color,
  viewportScale,
  visible,
  side,
  cleanMode = false,
  dockOffsetPx = 0,
  uiScale = 1,
  yOffset,
  modifyAction,
  eyedropperActive,
  onChangeSize,
  onChangeOpacity,
  onChangeYOffset,
  onTapModify,
  onDragModifyEyedropper,
}) => {
  const activeMinSize = Math.max(0.5, minSizePx ?? DEFAULT_MIN_SIZE);
  const activeMaxSize = Math.max(activeMinSize, maxSizePx ?? DEFAULT_MAX_SIZE);
  const notchScopeKey = variantKey ?? tool;
  const [collapsed, setCollapsed] = useState<boolean>(() => loadRailCollapsed());
  const [dragging, setDragging] = useState<'size' | 'opacity' | null>(null);
  const [isContinuousDrag, setIsContinuousDrag] = useState(false);
  const [calloutKind, setCalloutKind] = useState<'size' | 'opacity' | null>(null);
  const [hudKind, setHudKind] = useState<'size' | 'opacity' | null>(null);
  const [hudVisible, setHudVisible] = useState(false);
  const [precisionMode, setPrecisionMode] = useState(false);
  const [snappedNotch, setSnappedNotch] = useState<number | null>(null);
  const [savedGlobalNotches, setSavedGlobalNotches] = useState<number[]>(() =>
    loadSavedSizeNotches()
  );
  const [variantNotchMap, setVariantNotchMap] = useState<Record<string, number[]>>(() =>
    loadVariantSizeNotches()
  );
  const savedSizeNotches = (
    variantNotchMap[notchScopeKey] ??
    savedGlobalNotches.filter((n) => n >= activeMinSize && n <= activeMaxSize)
  ).filter((n) => n >= activeMinSize && n <= activeMaxSize);
  const [savedOpacityNotches, setSavedOpacityNotches] = useState<number[]>(() =>
    loadSavedOpacityNotches()
  );

  const toggleCollapsed = (next: boolean) => {
    setCollapsed(next);
    saveRailCollapsed(next);
    if (next) {
      setCalloutKind(null);
      setDragging(null);
    }
  };

  const hudHideTimerRef = useRef<number | null>(null);
  const calloutTimerRef = useRef<number | null>(null);
  const sizeTrackRef = useRef<HTMLDivElement | null>(null);
  const opacityTrackRef = useRef<HTMLDivElement | null>(null);

  const sliderDragRef = useRef<{
    kind: 'size' | 'opacity';
    startX: number;
    startY: number;
    lastY: number;
    currentNorm: number;
    moved: boolean;
    tappedNub: boolean;
  } | null>(null);

  const modifyDownRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const repoDragRef = useRef<{ startY: number; startOffset: number } | null>(null);
  const edgeSwipeRef = useRef<{ startX: number; startY: number; swiped: boolean } | null>(null);

  const scheduleCalloutHide = (delayMs = 2400) => {
    if (calloutTimerRef.current !== null) {
      window.clearTimeout(calloutTimerRef.current);
    }
    calloutTimerRef.current = window.setTimeout(() => {
      setCalloutKind(null);
      calloutTimerRef.current = null;
    }, delayMs);
  };

  useEffect(() => {
    let rafId: number | null = null;
    if (dragging) {
      if (hudHideTimerRef.current !== null) {
        window.clearTimeout(hudHideTimerRef.current);
        hudHideTimerRef.current = null;
      }
      if (calloutTimerRef.current !== null) {
        window.clearTimeout(calloutTimerRef.current);
        calloutTimerRef.current = null;
      }
      setCalloutKind(dragging);
      setHudKind(dragging);
      rafId = requestAnimationFrame(() => {
        setHudVisible(true);
      });
    } else {
      setHudVisible(false);
      hudHideTimerRef.current = window.setTimeout(() => {
        setHudKind(null);
        hudHideTimerRef.current = null;
      }, 180);
    }
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [dragging]);

  useEffect(() => {
    return () => {
      if (hudHideTimerRef.current !== null) window.clearTimeout(hudHideTimerRef.current);
      if (calloutTimerRef.current !== null) window.clearTimeout(calloutTimerRef.current);
    };
  }, []);

  if (!visible) return null;

  const effectiveModifyAction: Exclude<ModifyButtonAction, 'clear-layer'> =
    modifyAction === 'clear-layer' ? 'quickmenu' : modifyAction;

  const opacityPctInt = Math.round(clamp(opacity, 0.01, 1) * 100);

  const sizeToNormalized = (val: number) => brushSizeToSlider(val, activeMinSize, activeMaxSize);
  const normalizedToSize = (norm: number) => sliderToBrushSize(norm, activeMinSize, activeMaxSize);
  const sizeMatchEps = size < 10 ? 0.15 : 0.6;

  const findNearbySizeNotch = (norm: number): number | null => {
    for (const notch of savedSizeNotches) {
      if (Math.abs(sizeToNormalized(notch) - norm) <= 0.032) {
        return notch;
      }
    }
    return null;
  };

  const findNearbyOpacityNotch = (norm: number): number | null => {
    for (const notch of savedOpacityNotches) {
      if (Math.abs(notch / 100 - norm) <= 0.032) {
        return notch;
      }
    }
    return null;
  };

  const isOnSavedSizeNotch = savedSizeNotches.some((n) => Math.abs(n - size) <= sizeMatchEps);
  const isOnSavedOpacityNotch = savedOpacityNotches.some((n) => Math.abs(n - opacityPctInt) <= 1);

  const togglePinCurrentSize = () => {
    if (tool === 'fill') return;
    const clamped = clamp(size, activeMinSize, activeMaxSize);
    const rounded = clamped < 10 ? Math.round(clamped * 10) / 10 : Math.round(clamped);
    const currentList = savedSizeNotches;
    const existingIdx = currentList.findIndex((n) => Math.abs(n - rounded) <= sizeMatchEps);
    let next: number[];
    if (existingIdx >= 0) {
      next = currentList.filter((_, idx) => idx !== existingIdx);
    } else {
      const base = currentList.length >= 4 ? currentList.slice(1) : currentList;
      next = [...base, rounded].sort((a, b) => a - b);
    }
    const nextMap = { ...variantNotchMap, [notchScopeKey]: next };
    setVariantNotchMap(nextMap);
    saveVariantSizeNotches(nextMap);
    if (!variantKey) {
      setSavedGlobalNotches(next);
      saveSavedSizeNotches(next);
    }
    scheduleCalloutHide(3200);
  };

  const togglePinCurrentOpacity = () => {
    const existingIdx = savedOpacityNotches.findIndex((n) => Math.abs(n - opacityPctInt) <= 1);
    let next: number[];
    if (existingIdx >= 0) {
      next = savedOpacityNotches.filter((_, idx) => idx !== existingIdx);
    } else {
      const base =
        savedOpacityNotches.length >= 4 ? savedOpacityNotches.slice(1) : savedOpacityNotches;
      next = [...base, opacityPctInt].sort((a, b) => a - b);
    }
    setSavedOpacityNotches(next);
    saveSavedOpacityNotches(next);
    scheduleCalloutHide(3200);
  };

  const startSliderDrag = (
    kind: 'size' | 'opacity',
    e: React.PointerEvent<HTMLDivElement>,
    trackEl: HTMLDivElement | null
  ) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
    if (!trackEl) return;
    const rect = trackEl.getBoundingClientRect();
    const currentNormBefore = kind === 'size' ? sizeToNormalized(size) : clamp(opacity, 0.01, 1);
    const thumbPct = clamp(currentNormBefore * 100, 4, 96);
    const thumbClientY = rect.bottom - (thumbPct / 100) * rect.height;
    const tappedNub = Math.abs(e.clientY - thumbClientY) <= 18;
    const initialNorm = tappedNub
      ? currentNormBefore
      : 1 - clamp((e.clientY - rect.top) / rect.height, 0, 1);

    sliderDragRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      currentNorm: initialNorm,
      moved: false,
      tappedNub,
    };
    setDragging(kind);
    setIsContinuousDrag(false);
    setPrecisionMode(false);
    if (!tappedNub) {
      if (kind === 'size') {
        const snap = findNearbySizeNotch(initialNorm);
        setSnappedNotch(snap);
        onChangeSize(snap ?? normalizedToSize(initialNorm));
      } else {
        const snap = findNearbyOpacityNotch(initialNorm);
        setSnappedNotch(snap);
        onChangeOpacity(snap ? snap / 100 : clamp(Math.round(initialNorm * 100) / 100, 0.01, 1));
      }
    }
  };

  const moveSliderDrag = (e: React.PointerEvent<HTMLDivElement>, trackEl: HTMLDivElement | null) => {
    const drag = sliderDragRef.current;
    if (!drag || !trackEl) return;
    const moveDist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    const moveThreshold = drag.tappedNub ? 6 : 3;
    if (!drag.moved) {
      if (moveDist <= moveThreshold) {
        if (drag.tappedNub) return;
      } else {
        drag.moved = true;
        setIsContinuousDrag(true);
      }
    }
    const rect = trackEl.getBoundingClientRect();
    const horizDist = Math.abs(e.clientX - drag.startX);

    // Procreate's signature slide-away precision fine-tuning
    const isFine = horizDist > 38;
    setPrecisionMode(isFine);

    if (isFine) {
      const dy = drag.lastY - e.clientY;
      const sensitivity = horizDist > 115 ? 0.16 : 0.34;
      drag.currentNorm = clamp(
        drag.currentNorm + (dy / Math.max(40, rect.height)) * sensitivity,
        0,
        1
      );
    } else {
      drag.currentNorm = 1 - clamp((e.clientY - rect.top) / rect.height, 0, 1);
    }
    drag.lastY = e.clientY;

    if (drag.kind === 'size') {
      const snap = isFine ? null : findNearbySizeNotch(drag.currentNorm);
      setSnappedNotch(snap);
      onChangeSize(snap ?? normalizedToSize(drag.currentNorm));
    } else {
      const snap = isFine ? null : findNearbyOpacityNotch(drag.currentNorm);
      setSnappedNotch(snap);
      onChangeOpacity(snap ? snap / 100 : clamp(Math.round(drag.currentNorm * 100) / 100, 0.01, 1));
    }
  };

  const endSliderDrag = (canceled = false) => {
    const drag = sliderDragRef.current;
    const wasKind = drag?.kind ?? null;
    const shouldToggleSave = Boolean(!canceled && drag && drag.tappedNub && !drag.moved);
    sliderDragRef.current = null;
    setDragging(null);
    setIsContinuousDrag(false);
    setPrecisionMode(false);
    setSnappedNotch(null);
    if (shouldToggleSave && wasKind) {
      if (wasKind === 'size') togglePinCurrentSize();
      else togglePinCurrentOpacity();
      setCalloutKind(wasKind);
      scheduleCalloutHide(2600);
      return;
    }
    if (wasKind) {
      setCalloutKind(wasKind);
      scheduleCalloutHide(3200);
    }
  };

  const handleSizeKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (tool === 'fill') return;
    const norm = sizeToNormalized(size);
    let nextNorm: number | null = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') nextNorm = clamp(norm + 0.03, 0, 1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') nextNorm = clamp(norm - 0.03, 0, 1);
    else if (e.key === 'PageUp') nextNorm = clamp(norm + 0.12, 0, 1);
    else if (e.key === 'PageDown') nextNorm = clamp(norm - 0.12, 0, 1);
    else if (e.key === 'Home') nextNorm = 0;
    else if (e.key === 'End') nextNorm = 1;
    if (nextNorm !== null) {
      e.preventDefault();
      e.stopPropagation();
      onChangeSize(normalizedToSize(nextNorm));
      setCalloutKind('size');
      scheduleCalloutHide(2200);
    }
  };

  const handleOpacityKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') next = clamp(opacity + 0.05, 0.01, 1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = clamp(opacity - 0.05, 0.01, 1);
    else if (e.key === 'PageUp') next = clamp(opacity + 0.15, 0.01, 1);
    else if (e.key === 'PageDown') next = clamp(opacity - 0.15, 0.01, 1);
    else if (e.key === 'Home') next = 0.01;
    else if (e.key === 'End') next = 1;
    if (next !== null) {
      e.preventDefault();
      e.stopPropagation();
      onChangeOpacity(Math.round(next * 100) / 100);
      setCalloutKind('opacity');
      scheduleCalloutHide(2200);
    }
  };

  const sizePct = sizeToNormalized(size) * 100;
  const opacityPct = clamp(opacity, 0.01, 1) * 100;
  const previewDiameter = clamp(size * viewportScale, 4, 220);
  const edgePosStyle: React.CSSProperties = {
    [side]: `calc(env(safe-area-inset-${side}, 0px) + var(--studio-edge-gap, 6px) + ${dockOffsetPx}px)`,
  };
  const calloutSideClass = side === 'left' ? 'left-full ml-3' : 'right-full mr-3';

  if (collapsed) {
    return (
      <button
        type="button"
        data-studio-toolbar=""
        aria-label="Show size and opacity bars (tap or swipe inward)"
        title="Tap or swipe out to show size & opacity bars"
        onPointerDown={(e) => {
          e.stopPropagation();
          edgeSwipeRef.current = { startX: e.clientX, startY: e.clientY, swiped: false };
        }}
        onPointerMove={(e) => {
          const sw = edgeSwipeRef.current;
          if (!sw || sw.swiped) return;
          const dx = e.clientX - sw.startX;
          const pulledInward = side === 'left' ? dx > 16 : dx < -16;
          if (pulledInward && Math.abs(dx) > Math.abs(e.clientY - sw.startY)) {
            sw.swiped = true;
            toggleCollapsed(false);
          }
        }}
        onPointerUp={() => {
          edgeSwipeRef.current = null;
        }}
        onPointerCancel={() => {
          edgeSwipeRef.current = null;
        }}
        onClick={(e) => {
          e.stopPropagation();
          toggleCollapsed(false);
        }}
        style={{
          [side]: `calc(env(safe-area-inset-${side}, 0px) + ${dockOffsetPx}px)`,
          transform: `translateY(calc(-50% + ${yOffset}px))`,
        }}
        className={`fixed top-1/2 z-30 w-[22px] h-14 flex items-center justify-center bg-white/90 backdrop-blur-sm border border-black/14 text-[#141418]/70 hover:text-[#141418] hover:w-[26px] shadow-[0_2px_10px_rgba(20,20,24,0.12)] active:scale-95 transition-all touch-none select-none ${
          side === 'left' ? 'rounded-r-xl border-l-0' : 'rounded-l-xl border-r-0'
        }`}
      >
        {side === 'left' ? (
          <ChevronRight className="w-4 h-4" />
        ) : (
          <ChevronLeft className="w-4 h-4" />
        )}
      </button>
    );
  }

  return (
    <>
      {/* Simplified Edge-Docked Brush Size, Extras & Opacity Rail */}
      <aside
        data-studio-toolbar=""
        aria-label="Brush size, modify action, and opacity sidebar"
        className="fixed top-1/2 z-30 flex flex-col items-center select-none max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-84px)]"
        style={{
          transform: `translateY(calc(-50% + ${yOffset}px)) scale(${Math.min(1.65, Math.max(0.75, uiScale))})`,
          transformOrigin: side === 'right' ? 'center right' : 'center left',
          ...edgePosStyle,
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="relative flex flex-col items-center py-0.5">
          {/* Small Button to Hide Rail Into Screen Edge (also supports flicking toward edge) */}
          <button
            type="button"
            aria-label="Hide size and opacity bars into edge"
            title="Tap or flick toward edge to tuck sliders"
            onPointerDown={(e) => {
              e.stopPropagation();
              edgeSwipeRef.current = { startX: e.clientX, startY: e.clientY, swiped: false };
            }}
            onPointerMove={(e) => {
              const sw = edgeSwipeRef.current;
              if (!sw || sw.swiped) return;
              const dx = e.clientX - sw.startX;
              const pushedOutward = side === 'left' ? dx < -14 : dx > 14;
              if (pushedOutward) {
                sw.swiped = true;
                toggleCollapsed(true);
              }
            }}
            onPointerUp={() => {
              edgeSwipeRef.current = null;
            }}
            onPointerCancel={() => {
              edgeSwipeRef.current = null;
            }}
            onClick={(e) => {
              e.stopPropagation();
              toggleCollapsed(true);
            }}
            className="mb-1.5 w-8 h-8 rounded-full bg-white/95 border border-black/14 shadow-[0_2px_6px_rgba(20,20,24,0.12)] flex items-center justify-center text-[#141418]/70 hover:text-[#141418] hover:scale-105 active:scale-90 transition-transform touch-manipulation"
          >
            {side === 'left' ? (
              <ChevronLeft className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </button>

          {/* Top — Simplified Minimal Brush Size Bar */}
          <div className="relative flex flex-col items-center">
            <div
              ref={sizeTrackRef}
              role="slider"
              aria-label="Brush size"
              aria-orientation="vertical"
              aria-valuemin={activeMinSize}
              aria-valuemax={activeMaxSize}
              aria-valuenow={clamp(size, activeMinSize, activeMaxSize)}
              aria-valuetext={`${formatRailSize(size)} pixels`}
              tabIndex={tool === 'fill' ? -1 : 0}
              style={{ height: 'var(--studio-rail-size-h, 128px)' }}
              className={`relative w-[32px] sm:w-[34px] flex items-center justify-center touch-none cursor-ns-resize ${
                tool === 'fill' ? 'opacity-30 pointer-events-none' : ''
              }`}
              onKeyDown={handleSizeKeyDown}
              onPointerDown={(e) => startSliderDrag('size', e, sizeTrackRef.current)}
              onPointerMove={(e) => {
                if (dragging === 'size') moveSliderDrag(e, sizeTrackRef.current);
              }}
              onPointerUp={() => endSliderDrag(false)}
              onPointerCancel={() => endSliderDrag(true)}
            >
              {/* Clean Slim Capsule Track */}
              <div className="relative w-[8px] sm:w-[9px] h-full rounded-full overflow-hidden bg-white/92 border border-black/15 shadow-[0_1px_4px_rgba(20,20,24,0.08)] pointer-events-none">
                <div
                  className={`absolute bottom-0 left-0 right-0 bg-[#141418] rounded-full ${
                    dragging === 'size' ? '' : 'transition-[height] duration-75'
                  }`}
                  style={{ height: `${sizePct}%` }}
                />
              </div>

              {/* Saved Size Memory Tick Marks */}
              {savedSizeNotches.map((notch) => {
                const pct = sizeToNormalized(notch) * 100;
                const matched = Math.abs(notch - size) <= sizeMatchEps;
                return (
                  <span
                    key={notch}
                    aria-hidden="true"
                    className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 h-[1.5px] rounded-full pointer-events-none transition-[width] duration-150 ${
                      matched ? 'w-4 bg-[#141418]' : 'w-3 bg-[#141418]/55'
                    }`}
                    style={{ bottom: `${pct}%` }}
                  />
                );
              })}

              {/* Minimal Round Thumb (tap directly to save or remove this size) */}
              <div
                className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 rounded-full pointer-events-none border-[1.5px] shadow-[0_1px_5px_rgba(20,20,24,0.22)] motion-reduce:transition-none ${
                  dragging === 'size' && isContinuousDrag
                    ? snappedNotch !== null
                      ? 'transition-[bottom,width,height,background-color] duration-75 ease-out'
                      : 'transition-none'
                    : 'transition-[bottom,width,height,background-color] duration-[150ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                } ${
                  snappedNotch !== null && dragging === 'size'
                    ? 'w-[18px] h-[18px] bg-[#141418] border-white ring-2 ring-[#141418]/25'
                    : dragging === 'size'
                    ? 'w-[18px] h-[18px] bg-white border-[#141418] ring-2 ring-[#141418]/18'
                    : isOnSavedSizeNotch
                    ? 'w-[16px] h-[16px] bg-[#141418] border-white ring-1 ring-[#141418]/35'
                    : 'w-[15px] h-[15px] bg-white border-[#141418]'
                }`}
                style={{ bottom: `${clamp(sizePct, 4, 96)}%` }}
              />
            </div>

            {/* Borderless Floating Size Value Readout */}
            {calloutKind === 'size' && tool !== 'fill' && (
              <span
                className={`pointer-events-none absolute ${calloutSideClass} z-40 whitespace-nowrap text-[12px] font-mono tabular-nums font-bold text-[#141418] drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(255,255,255,0.95)] select-none`}
                style={{
                  bottom: `${clamp(sizePct, 8, 92)}%`,
                  transform: 'translateY(50%)',
                }}
              >
                {formatRailSize(size)} px
              </span>
            )}
          </div>

          {/* Center — Borderless Monochrome Modify Button (hidden in Clean Mode) + Reposition Grip */}
          <div className="my-1.5 [@media(max-height:500px)]:my-0.5 sm:my-2 flex flex-col items-center gap-0.5 sm:gap-1">
            {!cleanMode && (
            <button
              type="button"
              aria-label={MODIFY_TITLES[effectiveModifyAction]}
              aria-pressed={effectiveModifyAction === 'eyedropper' && eyedropperActive}
              title={MODIFY_TITLES[effectiveModifyAction]}
              className="w-[34px] min-[400px]:w-[36px] sm:w-[40px] h-[30px] sm:h-[34px] [@media(max-height:500px)]:h-[28px] flex items-center justify-center touch-none group focus:outline-none"
              onClick={(e) => {
                if (e.detail === 0) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  onTapModify(rect.left + rect.width / 2, rect.top + rect.height / 2);
                }
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                modifyDownRef.current = { x: e.clientX, y: e.clientY, dragged: false };
              }}
              onPointerMove={(e) => {
                const down = modifyDownRef.current;
                if (!down || down.dragged) return;
                if (
                  effectiveModifyAction === 'eyedropper' &&
                  Math.hypot(e.clientX - down.x, e.clientY - down.y) > 9
                ) {
                  down.dragged = true;
                  onDragModifyEyedropper(e.pointerId, e.clientX, e.clientY);
                }
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                const down = modifyDownRef.current;
                modifyDownRef.current = null;
                if (down && !down.dragged) {
                  onTapModify(e.clientX, e.clientY);
                }
              }}
              onPointerCancel={() => {
                modifyDownRef.current = null;
              }}
            >
              <span
                className={`flex items-center justify-center text-[#141418] transition group-hover:scale-115 group-active:scale-90 drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(20,20,24,0.18)] ${
                  effectiveModifyAction === 'eyedropper' && eyedropperActive ? 'scale-120' : ''
                }`}
              >
                {effectiveModifyAction === 'eyedropper' ? (
                  <Pipette className="w-[18px] h-[18px] pointer-events-none" />
                ) : effectiveModifyAction === 'copypaste' ? (
                  <ClipboardCopy className="w-[18px] h-[18px] pointer-events-none" />
                ) : (
                  <Sparkles className="w-[18px] h-[18px] pointer-events-none" />
                )}
              </span>
            </button>
            )}

            {/* Minimal Reposition Bar to Slide Sidebar Up/Down Along the Edge */}
            <div
              role="button"
              tabIndex={0}
              aria-label="Drag up or down to reposition brush sidebar"
              title="Drag to move sidebar up or down"
              className="w-7 h-3 flex items-center justify-center cursor-ns-resize touch-none group"
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  onChangeYOffset(clamp(yOffset - 16, -140, 140));
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  onChangeYOffset(clamp(yOffset + 16, -140, 140));
                } else if (e.key === 'Home') {
                  e.preventDefault();
                  onChangeYOffset(0);
                }
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore capture errors
                }
                repoDragRef.current = { startY: e.clientY, startOffset: yOffset };
              }}
              onPointerMove={(e) => {
                const drag = repoDragRef.current;
                if (!drag) return;
                const next = clamp(
                  Math.round(drag.startOffset + (e.clientY - drag.startY)),
                  -140,
                  140
                );
                onChangeYOffset(next);
              }}
              onPointerUp={() => {
                repoDragRef.current = null;
              }}
              onPointerCancel={() => {
                repoDragRef.current = null;
              }}
            >
              <span className="w-3.5 h-[3px] rounded-full bg-[#141418]/25 group-hover:bg-[#141418]/55 transition" />
            </div>
          </div>

          {/* Bottom — Simplified Minimal Opacity Bar */}
          <div className="relative flex flex-col items-center">
            <div
              ref={opacityTrackRef}
              role="slider"
              aria-label="Brush opacity"
              aria-orientation="vertical"
              aria-valuemin={1}
              aria-valuemax={100}
              aria-valuenow={opacityPctInt}
              aria-valuetext={`${opacityPctInt} percent`}
              tabIndex={0}
              style={{ height: 'var(--studio-rail-opacity-h, 114px)' }}
              className="relative w-[32px] sm:w-[34px] flex items-center justify-center touch-none cursor-ns-resize"
              onKeyDown={handleOpacityKeyDown}
              onPointerDown={(e) => startSliderDrag('opacity', e, opacityTrackRef.current)}
              onPointerMove={(e) => {
                if (dragging === 'opacity') moveSliderDrag(e, opacityTrackRef.current);
              }}
              onPointerUp={() => endSliderDrag(false)}
              onPointerCancel={() => endSliderDrag(true)}
            >
              {/* Clean Slim Checkered Opacity Track */}
              <div className="relative w-[8px] sm:w-[9px] h-full rounded-full overflow-hidden border border-black/15 shadow-[0_1px_4px_rgba(20,20,24,0.08)] studio-checkerboard-sm pointer-events-none">
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(to top, rgba(255,255,255,0.0) 0%, rgba(20,20,24,0.92) 100%)',
                  }}
                />
                <div
                  className={`absolute top-0 left-0 right-0 bg-white/85 ${
                    dragging === 'opacity' ? '' : 'transition-[height] duration-75'
                  }`}
                  style={{ height: `${100 - opacityPct}%` }}
                />
              </div>

              {/* Saved Opacity Memory Tick Marks */}
              {savedOpacityNotches.map((notch) => {
                const matched = Math.abs(notch - opacityPctInt) <= 1;
                return (
                  <span
                    key={notch}
                    aria-hidden="true"
                    className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 h-[1.5px] rounded-full pointer-events-none transition-[width] duration-150 ${
                      matched ? 'w-4 bg-[#141418]' : 'w-3 bg-[#141418]/55'
                    }`}
                    style={{ bottom: `${notch}%` }}
                  />
                );
              })}

              {/* Minimal Round Thumb (tap directly to save or remove this opacity) */}
              <div
                className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 rounded-full pointer-events-none border-[1.5px] shadow-[0_1px_5px_rgba(20,20,24,0.22)] motion-reduce:transition-none ${
                  dragging === 'opacity' && isContinuousDrag
                    ? snappedNotch !== null
                      ? 'transition-[bottom,width,height,background-color] duration-75 ease-out'
                      : 'transition-none'
                    : 'transition-[bottom,width,height,background-color] duration-[150ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                } ${
                  snappedNotch !== null && dragging === 'opacity'
                    ? 'w-[18px] h-[18px] bg-[#141418] border-white ring-2 ring-[#141418]/25'
                    : dragging === 'opacity'
                    ? 'w-[18px] h-[18px] bg-white border-[#141418] ring-2 ring-[#141418]/18'
                    : isOnSavedOpacityNotch
                    ? 'w-[16px] h-[16px] bg-[#141418] border-white ring-1 ring-[#141418]/35'
                    : 'w-[15px] h-[15px] bg-white border-[#141418]'
                }`}
                style={{ bottom: `${clamp(opacityPct, 4, 96)}%` }}
              />
            </div>

            {/* Borderless Floating Opacity Value Readout */}
            {calloutKind === 'opacity' && (
              <span
                className={`pointer-events-none absolute ${calloutSideClass} z-40 whitespace-nowrap text-[12px] font-mono tabular-nums font-bold text-[#141418] drop-shadow-[0_0_2px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(255,255,255,0.95)] select-none`}
                style={{
                  bottom: `${clamp(opacityPct, 8, 92)}%`,
                  transform: 'translateY(50%)',
                }}
              >
                {opacityPctInt}%
              </span>
            )}
          </div>
        </div>
      </aside>

      {/* Center Live On-Canvas Brush Ring Preview + Readout Pill while dragging Size or Opacity */}
      {hudKind && (
        <div
          className={`pointer-events-none fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 transition-opacity duration-150 ease-out ${
            hudVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            className={`rounded-full border-2 overflow-hidden transition-[width,height,border-color,box-shadow,transform] duration-75 ease-out studio-checkerboard-sm ${
              tool === 'eraser'
                ? 'border-dashed border-white shadow-[0_0_0_1px_rgba(0,0,0,0.75)]'
                : tool === 'blend'
                ? 'border-white shadow-[0_0_0_1px_rgba(0,0,0,0.75)]'
                : snappedNotch !== null
                ? 'border-white shadow-[0_0_0_2px_rgba(0,0,0,0.85)] scale-[1.03]'
                : 'border-white shadow-[0_0_0_1px_rgba(0,0,0,0.75)]'
            }`}
            style={{
              width: Math.max(hudKind === 'opacity' ? 48 : 6, previewDiameter),
              height: Math.max(hudKind === 'opacity' ? 48 : 6, previewDiameter),
            }}
          >
            <div
              className="w-full h-full rounded-full transition-[background-color,opacity] duration-75 ease-out"
              style={{
                backgroundColor:
                  tool === 'eraser'
                    ? 'rgba(255,255,255,0.35)'
                    : tool === 'blend'
                    ? 'rgba(125,211,252,0.32)'
                    : color,
                opacity: tool === 'eraser' ? Math.max(0.08, opacity * 0.75) : opacity,
              }}
            />
          </div>

          <span
            role="status"
            aria-live="polite"
            className="text-sm font-mono tabular-nums font-bold text-[#141418] drop-shadow-[0_0_3px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_4px_rgba(255,255,255,0.95)]"
          >
            {hudKind === 'size' ? `${formatRailSize(size)} px` : `${opacityPctInt}%`}
          </span>
        </div>
      )}
    </>
  );
};
