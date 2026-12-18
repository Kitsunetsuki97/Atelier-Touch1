import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Circle,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Eraser,
  FlipHorizontal,
  Lasso,
  Maximize2,
  Move,
  PaintBucket,
  Scissors,
  Square,
  X,
} from 'lucide-react';
import { SelectionRegion, SelectionToolMode, ViewportTransform } from '../types/studio';
import { selectionToOutlineSvgPath } from '../utils/selectionMask';
import { clientToCanvasPoint, viewportToCssTransform } from '../utils/viewport';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';

interface SelectionOverlayProps {
  active: boolean;
  mode: SelectionToolMode;
  selection: SelectionRegion | null;
  canvasSize: { width: number; height: number };
  viewport: ViewportTransform;
  stageRect: { left: number; top: number };
  hasClipboard?: boolean;
  onChangeMode: (mode: SelectionToolMode) => void;
  onChangeSelection: (region: SelectionRegion | null) => void;
  onInvertSelection: () => void;
  onFillSelection: () => void;
  onClearSelectionPixels: () => void;
  onCopyPasteSelection: () => void;
  onCutSelection?: () => void;
  onCopySelection?: () => void;
  onPasteSelection?: () => void;
  onMoveResizeSelection?: () => void;
  onStretchSelection?: () => void;
  onDoneEditing: () => void;
  onDeselect: () => void;
}

export const SelectionOverlay: React.FC<SelectionOverlayProps> = ({
  active,
  mode,
  selection,
  canvasSize,
  viewport,
  stageRect,
  hasClipboard = false,
  onChangeMode,
  onChangeSelection,
  onInvertSelection,
  onFillSelection,
  onClearSelectionPixels,
  onCopyPasteSelection,
  onCutSelection,
  onCopySelection,
  onPasteSelection,
  onMoveResizeSelection,
  onStretchSelection,
  onDoneEditing,
  onDeselect,
}) => {
  const [draft, setDraft] = useState<SelectionRegion | null>(null);
  const { fadeClassName } = useCanvasAdjustFade({
    externalActive: draft !== null,
    fadeOpacityClass: 'opacity-25 pointer-events-none',
  });
  const draftRef = useRef<SelectionRegion | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    points: { x: number; y: number }[];
  } | null>(null);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  const scheduleDraftFlush = () => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      const latest = draftRef.current;
      if (!latest) {
        setDraft(null);
        return;
      }
      setDraft(latest.kind === 'freehand' ? { ...latest, points: [...latest.points] } : { ...latest });
    });
  };

  const clientToCanvas = (clientX: number, clientY: number) =>
    clientToCanvasPoint(clientX, clientY, stageRect, viewport);

  const shownRegion = draft ?? selection;
  const outlinePath = shownRegion ? selectionToOutlineSvgPath(shownRegion) : '';
  const outerCanvasPath = `M 0 0 L ${canvasSize.width} 0 L ${canvasSize.width} ${canvasSize.height} L 0 ${canvasSize.height} Z`;

  // In Procreate, the dimmed diagonal stripe covers the UNSELECTED region
  const maskedSvgPath = shownRegion
    ? shownRegion.inverted
      ? outlinePath
      : `${outerCanvasPath} ${outlinePath}`
    : '';

  if (!active && !selection) return null;

  return (
    <>
      {/* Canvas-space Marching Ants & Procreate Diagonal Stripe Mask */}
      {shownRegion && outlinePath && (
        <div
          className="pointer-events-none fixed top-0 left-0 z-25 will-change-transform"
          style={{
            width: canvasSize.width,
            height: canvasSize.height,
            transform: viewportToCssTransform(viewport, stageRect.left, stageRect.top),
            transformOrigin: '0 0',
          }}
        >
          <svg
            className="w-full h-full overflow-visible"
            viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
          >
            <defs>
              <pattern
                id="procreate-selection-stripes"
                width={14 / Math.max(0.15, viewport.scale)}
                height={14 / Math.max(0.15, viewport.scale)}
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect
                  width={14 / Math.max(0.15, viewport.scale)}
                  height={14 / Math.max(0.15, viewport.scale)}
                  fill="rgba(12, 12, 18, 0.24)"
                />
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2={14 / Math.max(0.15, viewport.scale)}
                  stroke="rgba(255, 255, 255, 0.22)"
                  strokeWidth={2 / Math.max(0.15, viewport.scale)}
                />
              </pattern>
            </defs>

            {/* Dimmed stripe overlay over unselected area (stronger while editing selection, lighter while painting) */}
            <path
              d={maskedSvgPath}
              fill="url(#procreate-selection-stripes)"
              fillRule="evenodd"
              opacity={active ? 0.9 : 0.48}
            />

            {/* Dual-contrast marching-ants border */}
            <path
              d={outlinePath}
              fill="none"
              stroke="rgba(0, 0, 0, 0.78)"
              strokeWidth={Math.max(1.2, 2.2 / viewport.scale)}
            />
            <path
              d={outlinePath}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth={Math.max(0.9, 1.4 / viewport.scale)}
              strokeDasharray={`${6 / viewport.scale} ${5 / viewport.scale}`}
            />
          </svg>
        </div>
      )}

      {/* Interactive Pointer Capture Layer when actively creating/editing a Selection */}
      {active && (
        <div
          className="fixed inset-0 z-30 touch-none cursor-crosshair"
          onPointerDown={(e) => {
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore non-capturable pointer events
            }
            const pt = clientToCanvas(e.clientX, e.clientY);
            dragRef.current = {
              pointerId: e.pointerId,
              startX: pt.x,
              startY: pt.y,
              points: [pt],
            };
            const initial: SelectionRegion =
              mode === 'freehand'
                ? { kind: 'freehand', points: [pt], inverted: false }
                : mode === 'rectangle'
                ? { kind: 'rectangle', x: pt.x, y: pt.y, w: 0, h: 0, inverted: false }
                : { kind: 'ellipse', cx: pt.x, cy: pt.y, rx: 0, ry: 0, inverted: false };
            draftRef.current = initial;
            setDraft(initial);
          }}
          onPointerMove={(e) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== e.pointerId) return;
            e.stopPropagation();
            const pt = clientToCanvas(e.clientX, e.clientY);

            if (mode === 'freehand') {
              const last = drag.points[drag.points.length - 1];
              if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 4 / Math.max(0.2, viewport.scale)) {
                drag.points.push(pt);
                draftRef.current = { kind: 'freehand', points: drag.points, inverted: false };
                scheduleDraftFlush();
              }
            } else if (mode === 'rectangle') {
              const x = Math.min(drag.startX, pt.x);
              const y = Math.min(drag.startY, pt.y);
              const w = Math.abs(pt.x - drag.startX);
              const h = Math.abs(pt.y - drag.startY);
              draftRef.current = { kind: 'rectangle', x, y, w, h, inverted: false };
              scheduleDraftFlush();
            } else {
              const cx = (drag.startX + pt.x) * 0.5;
              const cy = (drag.startY + pt.y) * 0.5;
              const rx = Math.abs(pt.x - drag.startX) * 0.5;
              const ry = Math.abs(pt.y - drag.startY) * 0.5;
              draftRef.current = { kind: 'ellipse', cx, cy, rx, ry, inverted: false };
              scheduleDraftFlush();
            }
          }}
          onPointerUp={(e) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== e.pointerId) return;
            e.stopPropagation();
            dragRef.current = null;
            if (rafIdRef.current !== null) {
              cancelAnimationFrame(rafIdRef.current);
              rafIdRef.current = null;
            }

            const finalDraft = draftRef.current;
            draftRef.current = null;
            if (finalDraft) {
              const valid =
                finalDraft.kind === 'freehand'
                  ? finalDraft.points.length >= 4
                  : finalDraft.kind === 'rectangle'
                  ? finalDraft.w >= 8 && finalDraft.h >= 8
                  : finalDraft.rx >= 6 && finalDraft.ry >= 6;
              if (valid) {
                onChangeSelection(
                  finalDraft.kind === 'freehand'
                    ? { ...finalDraft, points: [...finalDraft.points] }
                    : finalDraft
                );
              }
            }
            setDraft(null);
          }}
          onPointerCancel={() => {
            dragRef.current = null;
            draftRef.current = null;
            if (rafIdRef.current !== null) {
              cancelAnimationFrame(rafIdRef.current);
              rafIdRef.current = null;
            }
            setDraft(null);
          }}
        >
          {/* Floating Bottom Procreate Selection Control Bar */}
          <div
            className={`fixed bottom-[max(12px,env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-40 max-w-[min(calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)),520px)] ${fadeClassName}`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-1.5 p-2 rounded-3xl bg-white/96 backdrop-blur-2xl border border-black/12 shadow-2xl">
              {/* Row 1: Mode Selector + Done/Clear */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex-1 min-w-0 flex items-center gap-0.5 p-0.5 rounded-2xl bg-[#EEF0F4] border border-black/10 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'freehand', label: 'Lasso', full: 'Freehand Lasso', icon: Lasso },
                      { id: 'rectangle', label: 'Box', full: 'Rectangle', icon: Square },
                      { id: 'ellipse', label: 'Oval', full: 'Ellipse', icon: Circle },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const isSelected = mode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={item.full}
                        onClick={() => onChangeMode(item.id)}
                        className={`min-h-[38px] px-2 sm:px-2.5 rounded-xl text-[11px] font-medium flex items-center gap-1 sm:gap-1.5 transition whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'bg-[#E85D3F] text-white shadow-sm'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={onDeselect}
                    title="Clear Selection"
                    aria-label="Clear selection"
                    className="min-h-[38px] px-2 sm:px-2.5 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-xs font-medium text-[#52525E] hover:text-[#141418] flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Clear</span>
                  </button>

                  <button
                    type="button"
                    onClick={onDoneEditing}
                    className="min-h-[38px] px-2.5 sm:px-3 rounded-full bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span className="sm:hidden">{selection ? 'Paint' : 'Done'}</span>
                    <span className="hidden sm:inline">{selection ? 'Paint Inside' : 'Done'}</span>
                  </button>
                </div>
              </div>

              {/* Row 2: Selection Transform, Clipboard & Pixel Actions */}
              {(selection || (hasClipboard && onPasteSelection)) && (
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-1 border-t border-black/10">
                  {selection && onMoveResizeSelection && (
                    <button
                      type="button"
                      onClick={onMoveResizeSelection}
                      title="Lift selection to move, resize, rotate, or flip"
                      className="min-h-[38px] px-2.5 rounded-lg bg-[#E85D3F] hover:bg-[#d85033] text-white text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm transition"
                    >
                      <Move className="w-3.5 h-3.5" />
                      <span>Move / Resize</span>
                    </button>
                  )}

                  {selection && onStretchSelection && (
                    <button
                      type="button"
                      onClick={onStretchSelection}
                      title="Lift selection to stretch freely"
                      className="min-h-[38px] px-2.5 rounded-lg bg-[#E85D3F]/14 hover:bg-[#E85D3F]/22 text-[#C84023] border border-[#E85D3F]/35 text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Stretch</span>
                    </button>
                  )}

                  {selection && onCutSelection && (
                    <button
                      type="button"
                      onClick={onCutSelection}
                      className="min-h-[38px] px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] text-[11px] font-medium text-[#141418] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Scissors className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Cut</span>
                    </button>
                  )}

                  {selection && onCopySelection && (
                    <button
                      type="button"
                      onClick={onCopySelection}
                      className="min-h-[38px] px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] text-[11px] font-medium text-[#141418] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Copy</span>
                    </button>
                  )}

                  {hasClipboard && onPasteSelection && (
                    <button
                      type="button"
                      onClick={onPasteSelection}
                      className="min-h-[38px] px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] text-[11px] font-medium text-[#141418] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span>Paste</span>
                    </button>
                  )}

                  {selection && (
                    <>
                      <button
                        type="button"
                        onClick={onCopyPasteSelection}
                        className="min-h-[38px] px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] text-[11px] font-medium text-[#141418] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <CopyPlus className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Duplicate</span>
                      </button>

                      <button
                        type="button"
                        onClick={onInvertSelection}
                        className="min-h-[38px] px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] text-[11px] font-medium text-[#141418] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <FlipHorizontal className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>{selection.inverted ? 'Un-invert' : 'Invert'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={onFillSelection}
                        className="min-h-[38px] px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] text-[11px] font-medium text-[#141418] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <PaintBucket className="w-3.5 h-3.5 text-[#E85D3F]" />
                        <span>Fill</span>
                      </button>

                      <button
                        type="button"
                        onClick={onClearSelectionPixels}
                        className="min-h-[38px] px-2.5 rounded-lg bg-[#F3F4F6] hover:bg-red-500/12 text-[11px] font-medium text-[#141418] hover:text-[#DC2626] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Eraser className="w-3.5 h-3.5 text-[#DC2626]" />
                        <span>Erase</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
