import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  FlipHorizontal2,
  FlipVertical2,
  Redo2,
  RotateCcw,
  RotateCw,
  Undo2,
  X,
} from 'lucide-react';
import { ViewportTransform } from '../types/studio';
import { decomposeQuadMetrics } from '../utils/nonDestructiveTransform';
import { LayerBounds, QuadPoint, TransformQuad } from '../utils/perspectiveTransform';
import { canvasToClientPoint, screenDeltaToCanvasDelta } from '../utils/viewport';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';

export type TransformSubMode = 'uniform' | 'freeform' | 'perspective';

interface TransformOverlayProps {
  bounds: LayerBounds;
  quad: TransformQuad;
  mode: TransformSubMode;
  viewport: ViewportTransform;
  stageRect: { left: number; top: number };
  onChangeMode: (mode: TransformSubMode) => void;
  onChangeQuad: (quad: TransformQuad) => void;
  onReset: () => void;
  onApply: () => void;
  onCancel: () => void;
}

function getQuadCenter(q: TransformQuad): QuadPoint {
  return {
    x: (q[0].x + q[1].x + q[2].x + q[3].x) * 0.25,
    y: (q[0].y + q[1].y + q[2].y + q[3].y) * 0.25,
  };
}

function rotateQuad(q: TransformQuad, deg: number): TransformQuad {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const c = getQuadCenter(q);
  return q.map((p) => {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    return {
      x: c.x + dx * cos - dy * sin,
      y: c.y + dx * sin + dy * cos,
    };
  }) as TransformQuad;
}

function scaleQuadUniform(q: TransformQuad, factor: number): TransformQuad {
  const c = getQuadCenter(q);
  return q.map((p) => ({
    x: c.x + (p.x - c.x) * factor,
    y: c.y + (p.y - c.y) * factor,
  })) as TransformQuad;
}

export const TransformOverlay: React.FC<TransformOverlayProps> = ({
  bounds,
  quad,
  mode,
  viewport,
  stageRect,
  onChangeMode,
  onChangeQuad,
  onReset,
  onApply,
  onCancel,
}) => {
  const metrics = decomposeQuadMetrics(bounds, quad);
  const dragRef = useRef<{
    type: 'move' | 'corner';
    cornerIdx: number;
    startClientX: number;
    startClientY: number;
    startQuad: TransformQuad;
    moved: boolean;
  } | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startMidX: number;
    startMidY: number;
    startDist: number;
    startAngle: number;
    startQuad: TransformQuad;
    moved: boolean;
  } | null>(null);
  const [activeHandle, setActiveHandle] = useState<number | null>(null);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({
    externalActive: activeHandle !== null,
    fadeOpacityClass: 'opacity-30',
  });

  // In-session Transform Tool Undo / Redo history stack
  const cloneQuad = (q: TransformQuad): TransformQuad =>
    q.map((p) => ({ x: p.x, y: p.y })) as TransformQuad;

  const initialQuadRef = useRef<TransformQuad>(cloneQuad(quad));
  const [history, setHistory] = useState<TransformQuad[]>(() => [cloneQuad(quad)]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const latestQuadRef = useRef<TransformQuad>(quad);
  latestQuadRef.current = quad;

  const pushHistory = useCallback((nextQuad: TransformQuad) => {
    const snap = cloneQuad(nextQuad);
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIndex + 1);
      const last = sliced[sliced.length - 1];
      if (
        last &&
        last.every(
          (pt, idx) =>
            Math.abs(pt.x - snap[idx].x) < 0.05 && Math.abs(pt.y - snap[idx].y) < 0.05
        )
      ) {
        return prev;
      }
      const next = [...sliced, snap].slice(-30);
      setHistoryIndex(next.length - 1);
      return next;
    });
  }, [historyIndex]);

  const applyQuadWithHistory = useCallback(
    (nextQuad: TransformQuad) => {
      onChangeQuad(nextQuad);
      pushHistory(nextQuad);
    },
    [onChangeQuad, pushHistory]
  );

  const canUndoTransform = historyIndex > 0;
  const canRedoTransform = historyIndex < history.length - 1;

  const handleTransformUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const targetIdx = historyIndex - 1;
    setHistoryIndex(targetIdx);
    onChangeQuad(cloneQuad(history[targetIdx]));
  }, [history, historyIndex, onChangeQuad]);

  const handleTransformRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const targetIdx = historyIndex + 1;
    setHistoryIndex(targetIdx);
    onChangeQuad(cloneQuad(history[targetIdx]));
  }, [history, historyIndex, onChangeQuad]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          handleTransformRedo();
        } else {
          handleTransformUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        e.stopPropagation();
        handleTransformRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleTransformUndo, handleTransformRedo]);

  const toScreen = (p: QuadPoint) => canvasToClientPoint(p.x, p.y, stageRect, viewport);

  const screenPts = quad.map(toScreen);

  const beginPinchIfTwoPointers = () => {
    if (pointersRef.current.size < 2) return;
    const pts = Array.from(pointersRef.current.values());
    const p0 = pts[0];
    const p1 = pts[1];
    const midX = (p0.x + p1.x) * 0.5;
    const midY = (p0.y + p1.y) * 0.5;
    const dist = Math.max(12, Math.hypot(p1.x - p0.x, p1.y - p0.y));
    const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    dragRef.current = null;
    setActiveHandle(null);
    pinchRef.current = {
      startMidX: midX,
      startMidY: midY,
      startDist: dist,
      startAngle: angle,
      startQuad: latestQuadRef.current.map((p) => ({ ...p })) as TransformQuad,
      moved: false,
    };
  };

  const handleMovePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size >= 2) {
      beginPinchIfTwoPointers();
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      type: 'move',
      cornerIdx: -1,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startQuad: quad.map((p) => ({ ...p })) as TransformQuad,
      moved: false,
    };
  };

  const handleCornerPointerDown = (idx: number, e: React.PointerEvent) => {
    e.stopPropagation();
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size >= 2) {
      beginPinchIfTwoPointers();
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setActiveHandle(idx);
    dragRef.current = {
      type: 'corner',
      cornerIdx: idx,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startQuad: quad.map((p) => ({ ...p })) as TransformQuad,
      moved: false,
    };
  };

  const handleOverlayPointerDown = (e: React.PointerEvent) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size >= 2) {
      beginPinchIfTwoPointers();
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pointersRef.current.size >= 2 && pinchRef.current) {
      e.stopPropagation();
      const pts = Array.from(pointersRef.current.values());
      const p0 = pts[0];
      const p1 = pts[1];
      const midX = (p0.x + p1.x) * 0.5;
      const midY = (p0.y + p1.y) * 0.5;
      const dist = Math.max(12, Math.hypot(p1.x - p0.x, p1.y - p0.y));
      const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);

      const ps = pinchRef.current;
      ps.moved = true;
      const deltaMid = screenDeltaToCanvasDelta(
        midX - ps.startMidX,
        midY - ps.startMidY,
        viewport
      );
      const scale = Math.max(0.15, Math.min(6, dist / ps.startDist));
      const dAngle = angle - ps.startAngle;
      const cos = Math.cos(dAngle);
      const sin = Math.sin(dAngle);
      const center = getQuadCenter(ps.startQuad);

      const next = ps.startQuad.map((p) => {
        const rx = (p.x - center.x) * scale;
        const ry = (p.y - center.y) * scale;
        return {
          x: center.x + deltaMid.x + rx * cos - ry * sin,
          y: center.y + deltaMid.y + rx * sin + ry * cos,
        };
      }) as TransformQuad;
      onChangeQuad(next);
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    drag.moved = true;

    const deltaCanvas = screenDeltaToCanvasDelta(
      e.clientX - drag.startClientX,
      e.clientY - drag.startClientY,
      viewport
    );
    const dxCanvas = deltaCanvas.x;
    const dyCanvas = deltaCanvas.y;

    if (drag.type === 'move') {
      const next = drag.startQuad.map((p) => ({
        x: p.x + dxCanvas,
        y: p.y + dyCanvas,
      })) as TransformQuad;
      onChangeQuad(next);
      return;
    }

    const idx = drag.cornerIdx;
    const oppIdx = (idx + 2) % 4;
    const sq = drag.startQuad;

    if (mode === 'perspective') {
      // Independent 4-corner perspective warp!
      const next = sq.map((p, i) =>
        i === idx ? { x: p.x + dxCanvas, y: p.y + dyCanvas } : { ...p }
      ) as TransformQuad;
      onChangeQuad(next);
      return;
    }

    const anchor = sq[oppIdx];
    const origCorner = sq[idx];
    const newCorner = { x: origCorner.x + dxCanvas, y: origCorner.y + dyCanvas };

    if (mode === 'uniform') {
      const origDist = Math.max(8, Math.hypot(origCorner.x - anchor.x, origCorner.y - anchor.y));
      const newDist = Math.max(12, Math.hypot(newCorner.x - anchor.x, newCorner.y - anchor.y));
      const scale = newDist / origDist;
      const next = sq.map((p) => ({
        x: anchor.x + (p.x - anchor.x) * scale,
        y: anchor.y + (p.y - anchor.y) * scale,
      })) as TransformQuad;
      onChangeQuad(next);
      return;
    }

    // Freeform stretch keeping rectangular / parallelogram opposite anchor
    const uVec = { x: sq[1].x - sq[0].x, y: sq[1].y - sq[0].y };
    const vVec = { x: sq[3].x - sq[0].x, y: sq[3].y - sq[0].y };
    const uLen = Math.max(8, Math.hypot(uVec.x, uVec.y));
    const vLen = Math.max(8, Math.hypot(vVec.x, vVec.y));
    const ux = uVec.x / uLen;
    const uy = uVec.y / uLen;
    const vx = vVec.x / vLen;
    const vy = vVec.y / vLen;

    const relOrigX = origCorner.x - anchor.x;
    const relOrigY = origCorner.y - anchor.y;
    const relNewX = newCorner.x - anchor.x;
    const relNewY = newCorner.y - anchor.y;

    const origU = relOrigX * ux + relOrigY * uy;
    const origV = relOrigX * vx + relOrigY * vy;
    const newU = relNewX * ux + relNewY * uy;
    const newV = relNewX * vx + relNewY * vy;

    const scaleU = Math.abs(origU) > 4 ? newU / origU : 1;
    const scaleV = Math.abs(origV) > 4 ? newV / origV : 1;

    const next = sq.map((p) => {
      const rx = p.x - anchor.x;
      const ry = p.y - anchor.y;
      const pu = rx * ux + ry * uy;
      const pv = rx * vx + ry * vy;
      return {
        x: anchor.x + ux * (pu * scaleU) + vx * (pv * scaleV),
        y: anchor.y + uy * (pu * scaleU) + vy * (pv * scaleV),
      };
    }) as TransformQuad;
    onChangeQuad(next);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pinchRef.current && pointersRef.current.size < 2) {
      if (pinchRef.current.moved) {
        pushHistory(latestQuadRef.current);
      }
      pinchRef.current = null;
    }
    if (dragRef.current?.moved) {
      pushHistory(latestQuadRef.current);
    }
    dragRef.current = null;
    setActiveHandle(null);
  };

  const handleFlipQuad = (axis: 'h' | 'v') => {
    const [tl, tr, br, bl] = quad;
    if (axis === 'h') {
      applyQuadWithHistory([tr, tl, bl, br]);
    } else {
      applyQuadWithHistory([bl, br, tr, tl]);
    }
  };

  const polygonPoints = screenPts.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div
      className="fixed inset-0 z-30 pointer-events-auto touch-none"
      onPointerDown={handleOverlayPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) < 0.5) return;
        const factor = e.deltaY < 0 ? 1.06 : 0.94;
        onChangeQuad(scaleQuadUniform(latestQuadRef.current, factor));
      }}
    >
      {/* Interactive Move Surface + Crisp Perspective Cage SVG */}
      <svg className="absolute inset-0 w-full h-full">
        {/* Draggable interior quad */}
        <polygon
          points={polygonPoints}
          fill="rgba(232, 93, 63, 0.06)"
          stroke="#E85D3F"
          strokeWidth="2"
          strokeDasharray={mode === 'perspective' ? '6 4' : undefined}
          className="cursor-move"
          onPointerDown={handleMovePointerDown}
        />

        {/* Subtle 3x3 internal perspective grid lines inside the warped quad */}
        {[1 / 3, 2 / 3].map((t) => {
          const topX = screenPts[0].x + (screenPts[1].x - screenPts[0].x) * t;
          const topY = screenPts[0].y + (screenPts[1].y - screenPts[0].y) * t;
          const botX = screenPts[3].x + (screenPts[2].x - screenPts[3].x) * t;
          const botY = screenPts[3].y + (screenPts[2].y - screenPts[3].y) * t;

          const leftX = screenPts[0].x + (screenPts[3].x - screenPts[0].x) * t;
          const leftY = screenPts[0].y + (screenPts[3].y - screenPts[0].y) * t;
          const rightX = screenPts[1].x + (screenPts[2].x - screenPts[1].x) * t;
          const rightY = screenPts[1].y + (screenPts[2].y - screenPts[1].y) * t;

          return (
            <g key={t} className="pointer-events-none">
              <line
                x1={topX}
                y1={topY}
                x2={botX}
                y2={botY}
                stroke="rgba(20,20,24,0.22)"
                strokeWidth="1"
              />
              <line
                x1={leftX}
                y1={leftY}
                x2={rightX}
                y2={rightY}
                stroke="rgba(20,20,24,0.22)"
                strokeWidth="1"
              />
            </g>
          );
        })}
      </svg>

      {/* 4 Touch-Friendly Corner Handles (>= 44px hit targets) */}
      {screenPts.map((pt, idx) => (
        <button
          key={idx}
          type="button"
          aria-label={`Drag corner ${idx + 1}`}
          onPointerDown={(e) => handleCornerPointerDown(idx, e)}
          className="absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
          style={{ left: pt.x, top: pt.y }}
        >
          <span
            className={`w-5 h-5 rounded-full border-2 border-white shadow-lg transition-transform ${
              activeHandle === idx ? 'bg-[#E85D3F] scale-125' : 'bg-[#1C1C21]'
            }`}
          />
        </button>
      ))}

      {/* Floating Bottom Transform Control Dock */}
      <div
        {...fadeProps}
        className={`fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[min(94vw,430px)] rounded-3xl bg-white/96 backdrop-blur-2xl border border-black/12 shadow-2xl p-2.5 space-y-2 pb-[calc(10px+env(safe-area-inset-bottom))] ${fadeClassName}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Non-Destructive Matrix Readout */}
        <div className="flex items-center justify-between px-1 text-[11px] font-mono tabular-nums">
          <span className="text-[#C84023] font-semibold">
            {metrics.isPerspective ? 'Homography 3×3 · Lossless' : 'Matrix · Lossless'}
          </span>
          <span className="text-[#646472]">
            {Math.abs(metrics.scaleX - metrics.scaleY) < 0.02
              ? `${Math.round(metrics.scaleX * 100)}%`
              : `${Math.round(metrics.scaleX * 100)}% × ${Math.round(metrics.scaleY * 100)}%`}
            {' · '}
            {`${Math.round(metrics.rotationDeg)}°`}
          </span>
        </div>

        {/* Mode Tabs: Uniform Scale | Free Stretch | Perspective Warp */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EEF0F4]">
          {(
            [
              { id: 'uniform', label: 'Scale' },
              { id: 'freeform', label: 'Stretch' },
              { id: 'perspective', label: 'Perspective' },
            ] as { id: TransformSubMode; label: string }[]
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeMode(m.id)}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition whitespace-nowrap ${
                mode === m.id
                  ? 'bg-[#E85D3F] text-white shadow-sm'
                  : 'text-[#52525E] hover:text-[#141418]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Quick Scale, Rotate, Flip & Transform Undo/Redo Actions */}
        <div className="flex items-center sm:justify-between gap-1 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={!canUndoTransform}
              onClick={handleTransformUndo}
              aria-label="Undo transform step"
              title="Undo Transform (Ctrl+Z)"
              className="min-h-[38px] min-w-[34px] px-2 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] disabled:opacity-30 text-[#141418] flex items-center justify-center transition shrink-0"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canRedoTransform}
              onClick={handleTransformRedo}
              aria-label="Redo transform step"
              title="Redo Transform (Ctrl+Shift+Z)"
              className="min-h-[38px] min-w-[34px] px-2 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] disabled:opacity-30 text-[#141418] flex items-center justify-center transition shrink-0"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <span className="w-px h-5 bg-black/10 shrink-0" aria-hidden="true" />

          <button
            type="button"
            onClick={() => applyQuadWithHistory(scaleQuadUniform(quad, 0.9))}
            className="min-h-[38px] px-2 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-xs font-mono text-[#141418] whitespace-nowrap shrink-0"
            title="Scale down 10%"
          >
            -10%
          </button>
          <button
            type="button"
            onClick={() => applyQuadWithHistory(scaleQuadUniform(quad, 1.1))}
            className="min-h-[38px] px-2 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-xs font-mono text-[#141418] whitespace-nowrap shrink-0"
            title="Scale up 10%"
          >
            +10%
          </button>
          <button
            type="button"
            onClick={() => applyQuadWithHistory(rotateQuad(quad, -15))}
            aria-label="Rotate left 15 degrees"
            className="min-h-[38px] min-w-[34px] px-2 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex items-center justify-center shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyQuadWithHistory(rotateQuad(quad, 15))}
            aria-label="Rotate right 15 degrees"
            className="min-h-[38px] min-w-[34px] px-2 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex items-center justify-center shrink-0"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleFlipQuad('h')}
            aria-label="Flip layer horizontally"
            className="min-h-[38px] min-w-[34px] px-2 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex items-center justify-center shrink-0"
          >
            <FlipHorizontal2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleFlipQuad('v')}
            aria-label="Flip layer vertically"
            className="min-h-[38px] min-w-[34px] px-2 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418] flex items-center justify-center shrink-0"
          >
            <FlipVertical2 className="w-4 h-4" />
          </button>
        </div>

        {/* Cancel / Reset / Apply */}
        <div className="flex items-center gap-1.5 sm:gap-2 pt-0.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-3 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Cancel</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onReset();
              pushHistory(initialQuadRef.current);
            }}
            className="min-h-[44px] px-2.5 sm:px-3 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#52525E] hover:text-[#141418] text-xs font-medium whitespace-nowrap shrink-0"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onApply}
            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-full bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition whitespace-nowrap"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span className="min-[380px]:hidden">Apply</span>
            <span className="hidden min-[380px]:inline">Apply Transform</span>
          </button>
        </div>
      </div>
    </div>
  );
};
