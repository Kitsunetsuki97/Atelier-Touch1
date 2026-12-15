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
  const [activeHandle, setActiveHandle] = useState<number | null>(null);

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

  const handleMovePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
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

  const handlePointerMove = (e: React.PointerEvent) => {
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

  const handlePointerUp = () => {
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
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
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
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="1"
              />
              <line
                x1={leftX}
                y1={leftY}
                x2={rightX}
                y2={rightY}
                stroke="rgba(255,255,255,0.28)"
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
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-20px)] max-w-md rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl p-3 space-y-2.5 pb-[calc(12px+env(safe-area-inset-bottom))]"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Non-Destructive Matrix Readout */}
        <div className="flex items-center justify-between px-1 text-[11px] font-mono tabular-nums">
          <span className="text-[#E85D3F] font-semibold">
            {metrics.isPerspective ? 'Homography 3×3 · Lossless' : 'Matrix · Lossless'}
          </span>
          <span className="text-[#9898A6]">
            {Math.abs(metrics.scaleX - metrics.scaleY) < 0.02
              ? `${Math.round(metrics.scaleX * 100)}%`
              : `${Math.round(metrics.scaleX * 100)}% × ${Math.round(metrics.scaleY * 100)}%`}
            {' · '}
            {`${Math.round(metrics.rotationDeg)}°`}
          </span>
        </div>

        {/* Mode Tabs: Uniform Scale | Free Stretch | Perspective Warp */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.05]">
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
                  : 'text-[#9898A6] hover:text-[#F4F4F6]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Quick Scale, Rotate, Flip & Transform Undo/Redo Actions */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!canUndoTransform}
              onClick={handleTransformUndo}
              aria-label="Undo transform step"
              title="Undo Transform (Ctrl+Z)"
              className="min-h-[38px] px-2 rounded-lg bg-white/[0.06] hover:bg-white/12 disabled:opacity-30 text-[#F4F4F6] flex items-center justify-center transition"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canRedoTransform}
              onClick={handleTransformRedo}
              aria-label="Redo transform step"
              title="Redo Transform (Ctrl+Shift+Z)"
              className="min-h-[38px] px-2 rounded-lg bg-white/[0.06] hover:bg-white/12 disabled:opacity-30 text-[#F4F4F6] flex items-center justify-center transition"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          <span className="w-px h-5 bg-white/10" aria-hidden="true" />

          <button
            type="button"
            onClick={() => applyQuadWithHistory(scaleQuadUniform(quad, 0.9))}
            className="min-h-[38px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-xs font-mono text-[#F4F4F6]"
            title="Scale down 10%"
          >
            -10%
          </button>
          <button
            type="button"
            onClick={() => applyQuadWithHistory(scaleQuadUniform(quad, 1.1))}
            className="min-h-[38px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-xs font-mono text-[#F4F4F6]"
            title="Scale up 10%"
          >
            +10%
          </button>
          <button
            type="button"
            onClick={() => applyQuadWithHistory(rotateQuad(quad, -15))}
            aria-label="Rotate left 15 degrees"
            className="min-h-[38px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[#F4F4F6] flex items-center justify-center"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyQuadWithHistory(rotateQuad(quad, 15))}
            aria-label="Rotate right 15 degrees"
            className="min-h-[38px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[#F4F4F6] flex items-center justify-center"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleFlipQuad('h')}
            aria-label="Flip layer horizontally"
            className="min-h-[38px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[#F4F4F6] flex items-center justify-center"
          >
            <FlipHorizontal2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleFlipQuad('v')}
            aria-label="Flip layer vertically"
            className="min-h-[38px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[#F4F4F6] flex items-center justify-center"
          >
            <FlipVertical2 className="w-4 h-4" />
          </button>
        </div>

        {/* Cancel / Reset / Apply */}
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/12 text-[#F4F4F6] text-xs font-medium flex items-center gap-1.5"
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
            className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/12 text-[#9898A6] hover:text-[#F4F4F6] text-xs font-medium"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onApply}
            className="flex-1 min-h-[44px] rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
          >
            <Check className="w-4 h-4" />
            <span>Apply Transform</span>
          </button>
        </div>
      </div>
    </div>
  );
};
