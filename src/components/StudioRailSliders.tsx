import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ClipboardCopy,
  GripHorizontal,
  Minus,
  Pipette,
  Plus,
  Sparkles,
} from 'lucide-react';
import { ModifyButtonAction, ToolType } from '../types/studio';
import { clamp } from '../utils/color';
import { loadSavedSizeNotches, saveSavedSizeNotches } from '../utils/storage';

interface StudioRailSlidersProps {
  tool: ToolType;
  size: number;
  opacity: number;
  color: string;
  viewportScale: number;
  visible: boolean;
  side: 'left' | 'right';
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

const MIN_SIZE = 0.5;
const MAX_SIZE = 500;
const OPACITY_NOTCHES_KEY = 'atelier_opacity_notches_v1';

function sizeToNormalized(size: number): number {
  const ratio = clamp((size - MIN_SIZE) / (MAX_SIZE - MIN_SIZE), 0, 1);
  return Math.cbrt(ratio);
}

function normalizedToSize(t: number): number {
  const c = clamp(t, 0, 1);
  const raw = MIN_SIZE + c * c * c * (MAX_SIZE - MIN_SIZE);
  if (raw < 10) {
    return Math.max(MIN_SIZE, Math.round(raw * 2) / 2);
  }
  return Math.round(raw);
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
  opacity,
  color,
  viewportScale,
  visible,
  side,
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
  const uid = useId();
  const [dragging, setDragging] = useState<'size' | 'opacity' | null>(null);
  const [isContinuousDrag, setIsContinuousDrag] = useState(false);
  const [calloutKind, setCalloutKind] = useState<'size' | 'opacity' | null>(null);
  const [hudKind, setHudKind] = useState<'size' | 'opacity' | null>(null);
  const [hudVisible, setHudVisible] = useState(false);
  const [precisionMode, setPrecisionMode] = useState(false);
  const [snappedNotch, setSnappedNotch] = useState<number | null>(null);
  const [savedSizeNotches, setSavedSizeNotches] = useState<number[]>(() => loadSavedSizeNotches());
  const [savedOpacityNotches, setSavedOpacityNotches] = useState<number[]>(() =>
    loadSavedOpacityNotches()
  );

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
  } | null>(null);

  const modifyDownRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const repoDragRef = useRef<{ startY: number; startOffset: number } | null>(null);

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

  const isOnSavedSizeNotch = savedSizeNotches.some((n) => Math.abs(n - size) < 0.6);
  const isOnSavedOpacityNotch = savedOpacityNotches.some((n) => Math.abs(n - opacityPctInt) <= 1);

  const togglePinCurrentSize = () => {
    if (tool === 'fill') return;
    const rounded = size < 10 ? Math.round(size * 2) / 2 : Math.round(size);
    const existingIdx = savedSizeNotches.findIndex((n) => Math.abs(n - rounded) < 0.6);
    let next: number[];
    if (existingIdx >= 0) {
      next = savedSizeNotches.filter((_, idx) => idx !== existingIdx);
    } else {
      const base = savedSizeNotches.length >= 4 ? savedSizeNotches.slice(1) : savedSizeNotches;
      next = [...base, rounded].sort((a, b) => a - b);
    }
    setSavedSizeNotches(next);
    saveSavedSizeNotches(next);
    scheduleCalloutHide(2600);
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
    scheduleCalloutHide(2600);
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
    const initialNorm = 1 - clamp((e.clientY - rect.top) / rect.height, 0, 1);
    sliderDragRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      lastY: e.clientY,
      currentNorm: initialNorm,
      moved: false,
    };
    setDragging(kind);
    setIsContinuousDrag(false);
    setPrecisionMode(false);
    if (kind === 'size') {
      const snap = findNearbySizeNotch(initialNorm);
      setSnappedNotch(snap);
      onChangeSize(snap ?? normalizedToSize(initialNorm));
    } else {
      const snap = findNearbyOpacityNotch(initialNorm);
      setSnappedNotch(snap);
      onChangeOpacity(snap ? snap / 100 : clamp(Math.round(initialNorm * 100) / 100, 0.01, 1));
    }
  };

  const moveSliderDrag = (e: React.PointerEvent<HTMLDivElement>, trackEl: HTMLDivElement | null) => {
    const drag = sliderDragRef.current;
    if (!drag || !trackEl) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 3) {
      drag.moved = true;
      setIsContinuousDrag(true);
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

  const endSliderDrag = () => {
    const wasKind = sliderDragRef.current?.kind ?? null;
    sliderDragRef.current = null;
    setDragging(null);
    setIsContinuousDrag(false);
    setPrecisionMode(false);
    setSnappedNotch(null);
    if (wasKind) {
      setCalloutKind(wasKind);
      scheduleCalloutHide(2400);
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

  return (
    <>
      {/* Procreate-Style Edge-Docked Brush Size, Modify & Opacity Sidebar */}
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
        <div className="relative flex flex-col items-center py-1 px-0.5">
          {/* Top — Borderless Procreate Tapered Wedge Brush Size Slider */}
          <div className="relative flex flex-col items-center">
            <div
              ref={sizeTrackRef}
              role="slider"
              aria-label="Brush size"
              aria-orientation="vertical"
              aria-valuemin={MIN_SIZE}
              aria-valuemax={MAX_SIZE}
              aria-valuenow={size}
              aria-valuetext={`${formatRailSize(size)} pixels`}
              tabIndex={tool === 'fill' ? -1 : 0}
              style={{ height: 'var(--studio-rail-size-h, 132px)' }}
              className={`relative w-[34px] min-[400px]:w-[36px] sm:w-[40px] flex items-center justify-center touch-none cursor-ns-resize ${
                tool === 'fill' ? 'opacity-30 pointer-events-none' : ''
              }`}
              onKeyDown={handleSizeKeyDown}
              onPointerDown={(e) => startSliderDrag('size', e, sizeTrackRef.current)}
              onPointerMove={(e) => {
                if (dragging === 'size') moveSliderDrag(e, sizeTrackRef.current);
              }}
              onPointerUp={endSliderDrag}
              onPointerCancel={endSliderDrag}
            >
              {/* Signature Procreate Tapered Wedge Groove (monochrome Light Mode) */}
              <svg
                viewBox="0 0 24 140"
                preserveAspectRatio="none"
                className="w-[22px] h-full pointer-events-none overflow-visible drop-shadow-[0_2px_5px_rgba(20,20,24,0.18)]"
                aria-hidden="true"
              >
                <defs>
                  <clipPath id={`${uid}-size-wedge`}>
                    <path d="M 3 8 C 3 3.5 6.5 1 12 1 C 17.5 1 21 3.5 21 8 L 15.2 135 C 15 137.8 13.7 139 12 139 C 10.3 139 9 137.8 8.8 135 Z" />
                  </clipPath>
                  <linearGradient id={`${uid}-size-fill`} x1="0" y1="140" x2="0" y2="0" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#3B3B45" stopOpacity="0.88" />
                    <stop offset="100%" stopColor="#141418" stopOpacity="0.98" />
                  </linearGradient>
                </defs>
                <g clipPath={`url(#${uid}-size-wedge)`}>
                  <rect x="0" y="0" width="24" height="140" fill="rgba(255,255,255,0.78)" />
                  <rect
                    x="0"
                    y={140 - (sizePct / 100) * 140}
                    width="24"
                    height={(sizePct / 100) * 140}
                    fill={`url(#${uid}-size-fill)`}
                  />
                </g>
                <path
                  d="M 3 8 C 3 3.5 6.5 1 12 1 C 17.5 1 21 3.5 21 8 L 15.2 135 C 15 137.8 13.7 139 12 139 C 10.3 139 9 137.8 8.8 135 Z"
                  fill="none"
                  stroke="rgba(20,20,24,0.72)"
                  strokeWidth="1.4"
                />
              </svg>

              {/* Saved Procreate Slider Memory Tick Marks (monochrome) */}
              {savedSizeNotches.map((notch) => {
                const pct = sizeToNormalized(notch) * 100;
                const matched = Math.abs(notch - size) < 0.6;
                return (
                  <span
                    key={notch}
                    aria-hidden="true"
                    className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 h-[2px] rounded-full pointer-events-none transition-[width] duration-150 ${
                      matched
                        ? 'w-6 bg-[#141418] shadow-[0_0_2px_rgba(255,255,255,0.98)]'
                        : 'w-4 bg-[#141418]/80 shadow-[0_0_2px_rgba(255,255,255,0.92)]'
                    }`}
                    style={{ bottom: `${pct}%` }}
                  />
                );
              })}

              {/* Procreate Horizontal Monochrome Bar Thumb */}
              <div
                className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 h-[11px] rounded-full pointer-events-none border border-[#141418]/85 shadow-[0_2px_6px_rgba(20,20,24,0.28)] transition-[bottom,width,transform,background-color] will-change-[bottom,transform] motion-reduce:transition-none ${
                  dragging === 'size' && isContinuousDrag
                    ? snappedNotch !== null
                      ? 'duration-100 ease-out'
                      : 'duration-[45ms] ease-out'
                    : 'duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                } ${
                  snappedNotch !== null && dragging === 'size'
                    ? 'w-[30px] bg-[#141418] border-white ring-2 ring-[#141418]/35'
                    : dragging === 'size'
                    ? 'w-[30px] bg-white ring-2 ring-[#141418]/25'
                    : 'w-[26px] bg-white'
                }`}
                style={{ bottom: `${clamp(sizePct, 3, 97)}%` }}
              />
            </div>

            {/* Borderless Monochrome Side Size Callout + Memory Pin (+ / -) */}
            {calloutKind === 'size' && tool !== 'fill' && (
              <div
                className={`absolute ${calloutSideClass} z-40 flex items-center gap-1.5 whitespace-nowrap transition-[bottom] duration-75 drop-shadow-[0_0_2.5px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(255,255,255,0.9)]`}
                style={{
                  bottom: `${clamp(sizePct, 8, 92)}%`,
                  transform: 'translateY(50%)',
                }}
              >
                <div className="flex flex-col leading-tight">
                  <span className="text-[12px] font-mono tabular-nums font-bold text-[#141418]">
                    {formatRailSize(size)} px
                  </span>
                  {(precisionMode || snappedNotch !== null) && (
                    <span className="text-[9.5px] font-semibold text-[#141418]/85">
                      {snappedNotch !== null ? 'Saved' : 'Fine'}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={togglePinCurrentSize}
                  aria-label={isOnSavedSizeNotch ? 'Remove saved size mark' : 'Save size mark'}
                  title={isOnSavedSizeNotch ? 'Remove saved size' : 'Bookmark this brush size'}
                  className="w-6 h-6 flex items-center justify-center text-[#141418] hover:scale-115 transition active:scale-90"
                >
                  {isOnSavedSizeNotch ? (
                    <Minus className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Center — Borderless Monochrome Modify Button + Reposition Grip */}
          <div className="my-1.5 [@media(max-height:500px)]:my-0.5 sm:my-2 flex flex-col items-center gap-0.5 sm:gap-1">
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

            {/* Subtle Reposition Handle to Slide Sidebar Up/Down Along the Edge */}
            <div
              role="button"
              tabIndex={0}
              aria-label="Drag up or down to reposition brush sidebar"
              title="Drag to move sidebar up or down"
              className="w-8 h-3.5 flex items-center justify-center text-[#141418]/70 hover:text-[#141418] cursor-ns-resize touch-none transition drop-shadow-[0_0_2px_rgba(255,255,255,0.98)]"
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
              <GripHorizontal className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* Bottom — Procreate Checkered Fade Opacity Slider */}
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
              style={{ height: 'var(--studio-rail-opacity-h, 118px)' }}
              className="relative w-[34px] min-[400px]:w-[36px] sm:w-[40px] flex items-center justify-center touch-none cursor-ns-resize"
              onKeyDown={handleOpacityKeyDown}
              onPointerDown={(e) => startSliderDrag('opacity', e, opacityTrackRef.current)}
              onPointerMove={(e) => {
                if (dragging === 'opacity') moveSliderDrag(e, opacityTrackRef.current);
              }}
              onPointerUp={endSliderDrag}
              onPointerCancel={endSliderDrag}
            >
              {/* Monochrome Transparency Checkerboard Capsule */}
              <div className="relative w-[16px] h-full rounded-full overflow-hidden border border-[#141418]/75 shadow-[0_0_0_1px_rgba(255,255,255,0.6),0_2px_5px_rgba(20,20,24,0.18)] studio-checkerboard-sm">
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(to top, rgba(255,255,255,0.0) 0%, rgba(20,20,24,0.92) 100%)',
                  }}
                />
                <div
                  className="absolute top-0 left-0 right-0 bg-white/80 transition-[height] duration-75"
                  style={{ height: `${100 - opacityPct}%` }}
                />
              </div>

              {/* Saved Opacity Memory Tick Marks (monochrome) */}
              {savedOpacityNotches.map((notch) => {
                const matched = Math.abs(notch - opacityPctInt) <= 1;
                return (
                  <span
                    key={notch}
                    aria-hidden="true"
                    className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 h-[2px] rounded-full pointer-events-none transition-[width] duration-150 ${
                      matched
                        ? 'w-6 bg-[#141418] shadow-[0_0_2px_rgba(255,255,255,0.98)]'
                        : 'w-4 bg-[#141418]/80 shadow-[0_0_2px_rgba(255,255,255,0.92)]'
                    }`}
                    style={{ bottom: `${notch}%` }}
                  />
                );
              })}

              {/* Procreate Horizontal Monochrome Bar Thumb */}
              <div
                className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 h-[11px] rounded-full pointer-events-none border border-[#141418]/85 shadow-[0_2px_6px_rgba(20,20,24,0.28)] transition-[bottom,width,transform,background-color] will-change-[bottom,transform] motion-reduce:transition-none ${
                  dragging === 'opacity' && isContinuousDrag
                    ? snappedNotch !== null
                      ? 'duration-100 ease-out'
                      : 'duration-[45ms] ease-out'
                    : 'duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                } ${
                  snappedNotch !== null && dragging === 'opacity'
                    ? 'w-[30px] bg-[#141418] border-white ring-2 ring-[#141418]/35'
                    : dragging === 'opacity'
                    ? 'w-[30px] bg-white ring-2 ring-[#141418]/25'
                    : 'w-[26px] bg-white'
                }`}
                style={{ bottom: `${clamp(opacityPct, 3, 97)}%` }}
              />
            </div>

            {/* Borderless Monochrome Side Opacity Callout + Memory Pin (+ / -) */}
            {calloutKind === 'opacity' && (
              <div
                className={`absolute ${calloutSideClass} z-40 flex items-center gap-1.5 whitespace-nowrap transition-[bottom] duration-75 drop-shadow-[0_0_2.5px_rgba(255,255,255,0.98)] drop-shadow-[0_1px_3px_rgba(255,255,255,0.9)]`}
                style={{
                  bottom: `${clamp(opacityPct, 8, 92)}%`,
                  transform: 'translateY(50%)',
                }}
              >
                <div className="flex flex-col leading-tight">
                  <span className="text-[12px] font-mono tabular-nums font-bold text-[#141418]">
                    {opacityPctInt}%
                  </span>
                  {(precisionMode || snappedNotch !== null) && (
                    <span className="text-[9.5px] font-semibold text-[#141418]/85">
                      {snappedNotch !== null ? 'Saved' : 'Fine'}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={togglePinCurrentOpacity}
                  aria-label={
                    isOnSavedOpacityNotch ? 'Remove saved opacity mark' : 'Save opacity mark'
                  }
                  title={isOnSavedOpacityNotch ? 'Remove saved opacity' : 'Bookmark this opacity'}
                  className="w-6 h-6 flex items-center justify-center text-[#141418] hover:scale-115 transition active:scale-90"
                >
                  {isOnSavedOpacityNotch ? (
                    <Minus className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Center Live On-Canvas Brush Ring Preview while dragging Size or Opacity */}
      {hudKind && (
        <div
          className={`pointer-events-none fixed inset-0 z-40 flex items-center justify-center transition-opacity duration-150 ease-out ${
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
        </div>
      )}
    </>
  );
};
