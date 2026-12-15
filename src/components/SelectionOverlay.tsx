import React, { useRef, useState } from 'react';
import {
  Check,
  Circle,
  CopyPlus,
  Eraser,
  FlipHorizontal,
  Lasso,
  PaintBucket,
  Square,
  X,
} from 'lucide-react';
import { SelectionRegion, SelectionToolMode, ViewportTransform } from '../types/studio';
import { selectionToOutlineSvgPath } from '../utils/selectionMask';
import { clientToCanvasPoint, viewportToCssTransform } from '../utils/viewport';

interface SelectionOverlayProps {
  active: boolean;
  mode: SelectionToolMode;
  selection: SelectionRegion | null;
  canvasSize: { width: number; height: number };
  viewport: ViewportTransform;
  stageRect: { left: number; top: number };
  onChangeMode: (mode: SelectionToolMode) => void;
  onChangeSelection: (region: SelectionRegion | null) => void;
  onInvertSelection: () => void;
  onFillSelection: () => void;
  onClearSelectionPixels: () => void;
  onCopyPasteSelection: () => void;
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
  onChangeMode,
  onChangeSelection,
  onInvertSelection,
  onFillSelection,
  onClearSelectionPixels,
  onCopyPasteSelection,
  onDoneEditing,
  onDeselect,
}) => {
  const [draft, setDraft] = useState<SelectionRegion | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    points: { x: number; y: number }[];
  } | null>(null);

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
            e.currentTarget.setPointerCapture(e.pointerId);
            const pt = clientToCanvas(e.clientX, e.clientY);
            dragRef.current = {
              pointerId: e.pointerId,
              startX: pt.x,
              startY: pt.y,
              points: [pt],
            };
            if (mode === 'freehand') {
              setDraft({ kind: 'freehand', points: [pt], inverted: false });
            } else if (mode === 'rectangle') {
              setDraft({ kind: 'rectangle', x: pt.x, y: pt.y, w: 0, h: 0, inverted: false });
            } else {
              setDraft({ kind: 'ellipse', cx: pt.x, cy: pt.y, rx: 0, ry: 0, inverted: false });
            }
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
                setDraft({ kind: 'freehand', points: [...drag.points], inverted: false });
              }
            } else if (mode === 'rectangle') {
              const x = Math.min(drag.startX, pt.x);
              const y = Math.min(drag.startY, pt.y);
              const w = Math.abs(pt.x - drag.startX);
              const h = Math.abs(pt.y - drag.startY);
              setDraft({ kind: 'rectangle', x, y, w, h, inverted: false });
            } else {
              const cx = (drag.startX + pt.x) * 0.5;
              const cy = (drag.startY + pt.y) * 0.5;
              const rx = Math.abs(pt.x - drag.startX) * 0.5;
              const ry = Math.abs(pt.y - drag.startY) * 0.5;
              setDraft({ kind: 'ellipse', cx, cy, rx, ry, inverted: false });
            }
          }}
          onPointerUp={(e) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== e.pointerId) return;
            e.stopPropagation();
            dragRef.current = null;

            if (draft) {
              const valid =
                draft.kind === 'freehand'
                  ? draft.points.length >= 4
                  : draft.kind === 'rectangle'
                  ? draft.w >= 8 && draft.h >= 8
                  : draft.rx >= 6 && draft.ry >= 6;
              if (valid) {
                onChangeSelection(draft);
              }
            }
            setDraft(null);
          }}
          onPointerCancel={() => {
            dragRef.current = null;
            setDraft(null);
          }}
        >
          {/* Floating Bottom Procreate Selection Control Bar */}
          <div
            className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100vw-16px)] pb-[env(safe-area-inset-bottom)]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-1.5 p-2 rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl">
              {/* Row 1: Mode Selector + Done/Clear */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[#121215] border border-white/8">
                  {(
                    [
                      { id: 'freehand', label: 'Freehand', icon: Lasso },
                      { id: 'rectangle', label: 'Rectangle', icon: Square },
                      { id: 'ellipse', label: 'Ellipse', icon: Circle },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const isSelected = mode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onChangeMode(item.id)}
                        className={`min-h-[38px] px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#E85D3F] text-white shadow-sm'
                            : 'text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onDeselect}
                    title="Clear Selection"
                    className="min-h-[38px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/12 text-xs font-medium text-[#9898A6] hover:text-[#F4F4F6] flex items-center gap-1 whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Clear</span>
                  </button>

                  <button
                    type="button"
                    onClick={onDoneEditing}
                    className="min-h-[38px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{selection ? 'Paint Inside' : 'Done'}</span>
                  </button>
                </div>
              </div>

              {/* Row 2: Selection Pixel Actions (enabled when a region exists) */}
              {selection && (
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-1 border-t border-white/8">
                  <button
                    type="button"
                    onClick={onInvertSelection}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[11px] font-medium text-[#F4F4F6] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <FlipHorizontal className="w-3.5 h-3.5 text-[#E85D3F]" />
                    <span>{selection.inverted ? 'Un-invert' : 'Invert'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onFillSelection}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[11px] font-medium text-[#F4F4F6] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <PaintBucket className="w-3.5 h-3.5 text-[#E85D3F]" />
                    <span>Color Fill</span>
                  </button>

                  <button
                    type="button"
                    onClick={onCopyPasteSelection}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[11px] font-medium text-[#F4F4F6] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <CopyPlus className="w-3.5 h-3.5 text-[#E85D3F]" />
                    <span>Copy &amp; Paste</span>
                  </button>

                  <button
                    type="button"
                    onClick={onClearSelectionPixels}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.05] hover:bg-red-500/20 text-[11px] font-medium text-[#F4F4F6] hover:text-red-300 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Eraser className="w-3.5 h-3.5 text-red-400" />
                    <span>Erase Inside</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
