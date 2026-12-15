import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardCopy,
  GripHorizontal,
  Pin,
  Pipette,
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

const MODIFY_TITLES: Record<ModifyButtonAction, string> = {
  eyedropper: 'Quick Action: Eyedropper — tap or drag onto canvas to sample color',
  quickmenu: 'Quick Action: QuickMenu — tap to open radial shortcuts',
  copypaste: 'Quick Action: Copy & Paste — tap to open clipboard menu',
  'clear-layer': 'Quick Action: QuickMenu — tap to open radial shortcuts',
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
  yOffset,
  modifyAction,
  eyedropperActive,
  onChangeSize,
  onChangeOpacity,
  onChangeYOffset,
  onTapModify,
  onDragModifyEyedropper,
}) => {
  const [dragging, setDragging] = useState<'size' | 'opacity' | null>(null);
  const [isContinuousDrag, setIsContinuousDrag] = useState(false);
  const [hudKind, setHudKind] = useState<'size' | 'opacity' | null>(null);
  const [hudVisible, setHudVisible] = useState(false);
  const hudHideTimerRef = useRef<number | null>(null);
  const [precisionMode, setPrecisionMode] = useState(false);
  const [snappedNotch, setSnappedNotch] = useState<number | null>(null);
  const [savedNotches, setSavedNotches] = useState<number[]>(() => loadSavedSizeNotches());
  const [notchToast, setNotchToast] = useState<string | null>(null);
  const notchToastTimerRef = useRef<number | null>(null);

  const sizeTrackRef = useRef<HTMLDivElement | null>(null);
  const opacityTrackRef = useRef<HTMLDivElement | null>(null);

  // Precision slider drag tracking (horizontal pull away from rail = fine control)
  const sliderDragRef = useRef<{
    kind: 'size' | 'opacity';
    startX: number;
    startY: number;
    lastY: number;
    currentNorm: number;
    moved: boolean;
  } | null>(null);

  // Quick action button drag/tap tracking
  const modifyDownRef = useRef<{ x: number; y: number; dragged: boolean } | null>(null);

  // Sidebar vertical reposition drag tracking
  const repoDragRef = useRef<{ startY: number; startOffset: number } | null>(null);

  useEffect(() => {
    let rafId: number | null = null;
    if (dragging) {
      if (hudHideTimerRef.current !== null) {
        window.clearTimeout(hudHideTimerRef.current);
        hudHideTimerRef.current = null;
      }
      setHudKind(dragging);
      rafId = requestAnimationFrame(() => {
        setHudVisible(true);
      });
    } else {
      setHudVisible(false);
      hudHideTimerRef.current = window.setTimeout(() => {
        setHudKind(null);
        hudHideTimerRef.current = null;
      }, 190);
    }
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [dragging]);

  useEffect(() => {
    return () => {
      if (notchToastTimerRef.current !== null) {
        window.clearTimeout(notchToastTimerRef.current);
      }
      if (hudHideTimerRef.current !== null) {
        window.clearTimeout(hudHideTimerRef.current);
      }
    };
  }, []);

  if (!visible) return null;

  const effectiveModifyAction: Exclude<ModifyButtonAction, 'clear-layer'> =
    modifyAction === 'clear-layer' ? 'quickmenu' : modifyAction;

  const findNearbyNotch = (norm: number): number | null => {
    for (const notch of savedNotches) {
      if (Math.abs(sizeToNormalized(notch) - norm) <= 0.032) {
        return notch;
      }
    }
    return null;
  };

  const isOnSavedNotch = savedNotches.some((n) => Math.abs(n - size) < 0.6);

  const togglePinCurrentSize = () => {
    if (tool === 'fill') return;
    const rounded = size < 10 ? Math.round(size * 2) / 2 : Math.round(size);
    const existingIdx = savedNotches.findIndex((n) => Math.abs(n - rounded) < 0.6);
    let next: number[];
    let msg: string;
    if (existingIdx >= 0) {
      next = savedNotches.filter((_, idx) => idx !== existingIdx);
      msg = `Unpinned ${formatRailSize(rounded)}px size notch`;
    } else {
      const base = savedNotches.length >= 4 ? savedNotches.slice(1) : savedNotches;
      next = [...base, rounded].sort((a, b) => a - b);
      msg = `Pinned ${formatRailSize(rounded)}px size notch`;
    }
    setSavedNotches(next);
    saveSavedSizeNotches(next);
    setNotchToast(msg);
    if (notchToastTimerRef.current !== null) window.clearTimeout(notchToastTimerRef.current);
    notchToastTimerRef.current = window.setTimeout(() => setNotchToast(null), 1400);
  };

  const startSliderDrag = (
    kind: 'size' | 'opacity',
    e: React.PointerEvent<HTMLDivElement>,
    trackEl: HTMLDivElement | null
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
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
      const snap = findNearbyNotch(initialNorm);
      setSnappedNotch(snap);
      onChangeSize(snap ?? normalizedToSize(initialNorm));
    } else {
      setSnappedNotch(null);
      onChangeOpacity(clamp(Math.round(initialNorm * 100) / 100, 0.01, 1));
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

    // Pull sideways away from the rail for fine incremental control
    const isFine = horizDist > 36;
    setPrecisionMode(isFine);

    if (isFine) {
      const dy = drag.lastY - e.clientY;
      const sensitivity = horizDist > 110 ? 0.18 : 0.35;
      drag.currentNorm = clamp(drag.currentNorm + (dy / Math.max(40, rect.height)) * sensitivity, 0, 1);
    } else {
      drag.currentNorm = 1 - clamp((e.clientY - rect.top) / rect.height, 0, 1);
    }
    drag.lastY = e.clientY;

    if (drag.kind === 'size') {
      const snap = isFine ? null : findNearbyNotch(drag.currentNorm);
      setSnappedNotch(snap);
      onChangeSize(snap ?? normalizedToSize(drag.currentNorm));
    } else {
      setSnappedNotch(null);
      onChangeOpacity(clamp(Math.round(drag.currentNorm * 100) / 100, 0.01, 1));
    }
  };

  const endSliderDrag = () => {
    sliderDragRef.current = null;
    setDragging(null);
    setIsContinuousDrag(false);
    setPrecisionMode(false);
    setSnappedNotch(null);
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
    }
  };

  const sizePct = sizeToNormalized(size) * 100;
  const opacityPct = clamp(opacity, 0.01, 1) * 100;
  const previewDiameter = clamp(size * viewportScale, 4, 220);

  return (
    <>
      {/* Slim Brush Sidebar: Reposition Handle, Size (+ Pin Notch), Quick Action & Opacity */}
      <aside
        data-studio-toolbar=""
        aria-label="Brush size, quick action, and opacity sidebar"
        className={`fixed ${
          side === 'right' ? 'right-2.5 sm:right-3.5' : 'left-2.5 sm:left-3.5'
        } top-1/2 z-30 flex flex-col items-center gap-1.5 py-2 px-1.5 rounded-2xl bg-[#1C1C21]/92 backdrop-blur-xl border border-white/12 shadow-xl`}
        style={{
          transform: `translateY(calc(-50% + ${yOffset}px))`,
          ...(dockOffsetPx > 0 ? { [side]: `${12 + dockOffsetPx}px` } : {}),
        }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Movable Sidebar Handle (drag vertically or use Arrow keys to reposition along edge) */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Drag or use up and down arrows to reposition sidebar"
          title="Drag up or down to reposition sidebar"
          className="w-11 h-5 flex items-center justify-center rounded-lg text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/[0.06] cursor-ns-resize touch-none transition"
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
            e.currentTarget.setPointerCapture(e.pointerId);
            repoDragRef.current = { startY: e.clientY, startOffset: yOffset };
          }}
          onPointerMove={(e) => {
            const drag = repoDragRef.current;
            if (!drag) return;
            const next = clamp(Math.round(drag.startOffset + (e.clientY - drag.startY)), -140, 140);
            onChangeYOffset(next);
          }}
          onPointerUp={() => {
            repoDragRef.current = null;
          }}
          onPointerCancel={() => {
            repoDragRef.current = null;
          }}
        >
          <GripHorizontal className="w-4 h-3.5" />
        </div>

        {/* Brush Size Vertical Slider with Visible Pin-Notch Trigger */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            disabled={tool === 'fill'}
            onClick={togglePinCurrentSize}
            title={
              isOnSavedNotch
                ? `Pinned size notch (${formatRailSize(size)}px) — tap to unpin`
                : `Tap to pin ${formatRailSize(size)}px as a snap notch`
            }
            aria-label={
              isOnSavedNotch
                ? `Unpin ${formatRailSize(size)} pixel size notch`
                : `Pin ${formatRailSize(size)} pixel size notch`
            }
            aria-pressed={isOnSavedNotch}
            className={`min-h-[28px] min-w-[42px] px-1.5 rounded-lg text-[10px] font-mono tabular-nums leading-none flex items-center justify-center gap-0.5 border transition active:scale-90 disabled:opacity-40 ${
              isOnSavedNotch
                ? 'text-[#E85D3F] bg-[#E85D3F]/18 border-[#E85D3F]/50 font-semibold'
                : 'text-[#B4B4C2] bg-white/[0.04] border-white/8 hover:text-[#F4F4F6] hover:bg-white/[0.1]'
            }`}
          >
            <Pin className={`w-2.5 h-2.5 shrink-0 ${isOnSavedNotch ? 'fill-current' : 'opacity-65'}`} />
            <span>{tool === 'fill' ? '—' : formatRailSize(size)}</span>
          </button>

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
            className={`relative w-11 h-24 sm:h-28 flex items-center justify-center rounded-xl touch-none cursor-ns-resize ${
              tool === 'fill' ? 'opacity-35 pointer-events-none' : ''
            }`}
            onKeyDown={handleSizeKeyDown}
            onPointerDown={(e) => startSliderDrag('size', e, sizeTrackRef.current)}
            onPointerMove={(e) => {
              if (dragging === 'size') moveSliderDrag(e, sizeTrackRef.current);
            }}
            onPointerUp={endSliderDrag}
            onPointerCancel={endSliderDrag}
          >
            <div className="relative w-2 h-full rounded-full bg-white/15 overflow-hidden">
              <div
                className={`absolute bottom-0 left-0 right-0 bg-[#E85D3F] rounded-full transition-[height] will-change-[height] motion-reduce:transition-none ${
                  dragging === 'size' && isContinuousDrag
                    ? snappedNotch !== null
                      ? 'duration-100 ease-out'
                      : 'duration-[55ms] ease-out'
                    : 'duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                }`}
                style={{ height: `${sizePct}%` }}
              />
            </div>

            {/* Saved Size Memory Notch Ticks */}
            {savedNotches.map((notch) => {
              const pct = sizeToNormalized(notch) * 100;
              const matched = Math.abs(notch - size) < 0.6;
              return (
                <span
                  key={notch}
                  aria-hidden="true"
                  className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 h-[2px] rounded-full pointer-events-none transition-[width,background-color] duration-200 ease-out motion-reduce:transition-none ${
                    matched ? 'w-5 bg-[#E85D3F]' : 'w-4 bg-white/60'
                  }`}
                  style={{ bottom: `${pct}%` }}
                />
              );
            })}

            <div
              className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-5 h-5 rounded-full border-2 border-[#121215] shadow-md pointer-events-none transition-[bottom,transform,background-color,box-shadow] will-change-[bottom,transform] motion-reduce:transition-none ${
                dragging === 'size' && isContinuousDrag
                  ? snappedNotch !== null
                    ? 'duration-100 ease-out'
                    : 'duration-[55ms] ease-out'
                  : 'duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
              } ${
                snappedNotch !== null
                  ? 'bg-[#E85D3F] ring-2 ring-[#E85D3F]/50 scale-[1.16]'
                  : dragging === 'size'
                  ? 'bg-[#F4F4F6] ring-2 ring-[#E85D3F]/35 scale-110'
                  : 'bg-[#F4F4F6] scale-100'
              }`}
              style={{ bottom: `${sizePct}%` }}
            />
          </div>
        </div>

        {/* Sidebar Quick Action Button (displays clear icon for assigned action) */}
        <button
          type="button"
          aria-label={MODIFY_TITLES[effectiveModifyAction]}
          aria-pressed={effectiveModifyAction === 'eyedropper' && eyedropperActive}
          title={MODIFY_TITLES[effectiveModifyAction]}
          className={`w-11 h-11 rounded-xl border flex items-center justify-center transition active:scale-95 touch-none ${
            effectiveModifyAction === 'eyedropper' && eyedropperActive
              ? 'bg-[#E85D3F] border-[#E85D3F] text-white shadow-sm'
              : 'bg-white/[0.06] hover:bg-white/12 border-white/15 text-[#F4F4F6]'
          }`}
          onClick={(e) => {
            // Supports keyboard Enter/Space activation cleanly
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
          {effectiveModifyAction === 'eyedropper' ? (
            <Pipette className="w-[18px] h-[18px] pointer-events-none" />
          ) : effectiveModifyAction === 'copypaste' ? (
            <ClipboardCopy className="w-[18px] h-[18px] pointer-events-none" />
          ) : (
            <Sparkles className="w-[18px] h-[18px] text-[#E85D3F] pointer-events-none" />
          )}
        </button>

        {/* Opacity Vertical Slider */}
        <div className="flex flex-col items-center gap-1">
          <div
            ref={opacityTrackRef}
            role="slider"
            aria-label="Brush opacity"
            aria-orientation="vertical"
            aria-valuemin={1}
            aria-valuemax={100}
            aria-valuenow={Math.round(opacity * 100)}
            aria-valuetext={`${Math.round(opacity * 100)} percent`}
            tabIndex={0}
            className="relative w-11 h-24 sm:h-28 flex items-center justify-center rounded-xl touch-none cursor-ns-resize"
            onKeyDown={handleOpacityKeyDown}
            onPointerDown={(e) => startSliderDrag('opacity', e, opacityTrackRef.current)}
            onPointerMove={(e) => {
              if (dragging === 'opacity') moveSliderDrag(e, opacityTrackRef.current);
            }}
            onPointerUp={endSliderDrag}
            onPointerCancel={endSliderDrag}
          >
            <div className="relative w-2 h-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="absolute bottom-0 left-0 right-0 bg-[#F4F4F6] rounded-full"
                style={{ height: `${opacityPct}%` }}
              />
            </div>
            <div
              className="absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-5 h-5 rounded-full bg-[#F4F4F6] border-2 border-[#121215] shadow-md pointer-events-none"
              style={{ bottom: `${opacityPct}%` }}
            />
          </div>
          <span className="text-[10.5px] font-mono tabular-nums text-[#B4B4C2] leading-none">
            {Math.round(opacity * 100)}%
          </span>
        </div>
      </aside>

      {/* Center Live Brush Preview HUD while dragging sliders */}
      {hudKind && (
        <div
          className={`pointer-events-none fixed inset-0 z-40 flex items-center justify-center transition-opacity duration-200 ease-out ${
            hudVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div
            className={`flex flex-col items-center gap-3 transition-transform duration-200 ease-out ${
              hudVisible ? 'scale-100' : 'scale-90'
            }`}
          >
            <div
              className={`rounded-full border-2 overflow-hidden transition-[width,height,border-color,box-shadow,transform] duration-100 ease-out studio-checkerboard-sm ${
                tool === 'eraser'
                  ? 'border-dashed border-[#FFE0DA] shadow-[0_0_0_1px_rgba(0,0,0,0.65)]'
                  : tool === 'blend'
                  ? 'border-[#A5E4FF] shadow-[0_0_0_1px_rgba(0,0,0,0.6),0_0_14px_rgba(125,211,252,0.28)]'
                  : snappedNotch !== null
                  ? 'border-[#E85D3F] shadow-[0_0_0_2px_rgba(232,93,63,0.35),0_0_0_1px_rgba(0,0,0,0.6)] scale-[1.03]'
                  : 'border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]'
              }`}
              style={{
                width: Math.max(hudKind === 'opacity' ? 42 : 6, previewDiameter),
                height: Math.max(hudKind === 'opacity' ? 42 : 6, previewDiameter),
              }}
            >
              <div
                className="w-full h-full rounded-full transition-[background-color,opacity] duration-100 ease-out"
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
            <div className="px-3.5 py-1.5 rounded-xl bg-[#1C1C21]/92 border border-white/12 shadow-xl backdrop-blur-md text-xs font-mono tabular-nums text-[#F4F4F6]">
              {hudKind === 'size'
                ? `Size · ${formatRailSize(size)} px${
                    snappedNotch !== null ? ' · Pinned' : precisionMode ? ' · Fine' : ''
                  }`
                : `Opacity · ${Math.round(opacity * 100)}%${precisionMode ? ' · Fine' : ''}`}
            </div>
          </div>
        </div>
      )}

      {/* Brief Notch Pin/Remove Confirmation */}
      {notchToast && !dragging && (
        <div
          role="status"
          className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-xl bg-[#1C1C21]/95 border border-white/12 text-xs font-medium text-[#F4F4F6] shadow-xl backdrop-blur-md whitespace-nowrap"
        >
          {notchToast}
        </div>
      )}
    </>
  );
};
