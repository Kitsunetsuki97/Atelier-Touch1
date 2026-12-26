import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Hand,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { ViewportTransform } from '../types/studio';
import { clientToCanvasPoint } from '../utils/viewport';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';

export type LiquifyMode = 'push' | 'twirl-cw' | 'twirl-ccw' | 'pinch' | 'expand' | 'restore';

interface LiquifyOverlayProps {
  open: boolean;
  layerName: string;
  targetCanvas: HTMLCanvasElement | null;
  canvasSize: { width: number; height: number };
  viewport: ViewportTransform;
  stageRect: { left: number; top: number; width: number; height: number };
  insetLeft?: number;
  insetRight?: number;
  onPreviewUpdated: () => void;
  onApply: (beforeImageData: ImageData) => void;
  onCancel: () => void;
}

const LIQUIFY_MODES: {
  id: LiquifyMode;
  label: string;
  hint: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'push',
    label: 'Push',
    hint: 'Drag to nudge & sculpt',
    icon: <Hand className="w-4 h-4" />,
  },
  {
    id: 'twirl-cw',
    label: 'Twirl R',
    hint: 'Hold or drag to swirl clockwise',
    icon: <RotateCw className="w-4 h-4" />,
  },
  {
    id: 'twirl-ccw',
    label: 'Twirl L',
    hint: 'Hold or drag to swirl counter-clockwise',
    icon: <RotateCcw className="w-4 h-4" />,
  },
  {
    id: 'pinch',
    label: 'Pinch',
    hint: 'Hold or drag to pull inward',
    icon: <Minimize2 className="w-4 h-4" />,
  },
  {
    id: 'expand',
    label: 'Expand',
    hint: 'Hold or drag to puff outward',
    icon: <Maximize2 className="w-4 h-4" />,
  },
  {
    id: 'restore',
    label: 'Restore',
    hint: 'Paint to un-warp back to original',
    icon: <Sparkles className="w-4 h-4" />,
  },
];

const MAX_LIQUIFY_UNDO = 18;

function clampVal(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Bilinearly samples a Float32Array grid field at continuous grid coordinates (gx, gy). */
function sampleGridBilinear(
  field: Float32Array,
  gw: number,
  gh: number,
  gx: number,
  gy: number
): number {
  const cx = clampVal(gx, 0, gw - 1.001);
  const cy = clampVal(gy, 0, gh - 1.001);
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = Math.min(gw - 1, x0 + 1);
  const y1 = Math.min(gh - 1, y0 + 1);
  const fx = cx - x0;
  const fy = cy - y0;

  const row0 = y0 * gw;
  const row1 = y1 * gw;
  const v00 = field[row0 + x0];
  const v10 = field[row0 + x1];
  const v01 = field[row1 + x0];
  const v11 = field[row1 + x1];

  return (v00 + (v10 - v00) * fx) * (1 - fy) + (v01 + (v11 - v01) * fx) * fy;
}

export const LiquifyOverlay: React.FC<LiquifyOverlayProps> = ({
  open,
  layerName,
  targetCanvas,
  canvasSize,
  viewport,
  stageRect,
  insetLeft = 0,
  insetRight = 0,
  onPreviewUpdated,
  onApply,
  onCancel,
}) => {
  const [mode, setMode] = useState<LiquifyMode>('push');
  const [brushRadius, setBrushRadius] = useState<number>(() =>
    Math.round(clampVal(Math.min(canvasSize.width, canvasSize.height) * 0.12, 48, 180))
  );
  const [strength, setStrength] = useState<number>(0.55);
  const [undoDepth, setUndoDepth] = useState<number>(0);
  const [hasWarped, setHasWarped] = useState<boolean>(false);
  const [cursorScreen, setCursorScreen] = useState<{ x: number; y: number } | null>(null);
  const [isSculpting, setIsSculpting] = useState<boolean>(false);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({
    externalActive: isSculpting,
    fadeOpacityClass: 'opacity-25',
  });

  // Original pristine snapshot & displacement field mesh
  const origImageDataRef = useRef<ImageData | null>(null);
  const workImageDataRef = useRef<ImageData | null>(null);
  const gridMetaRef = useRef<{ cell: number; gw: number; gh: number }>({
    cell: 4,
    gw: 0,
    gh: 0,
  });
  const dxRef = useRef<Float32Array>(new Float32Array(0));
  const dyRef = useRef<Float32Array>(new Float32Array(0));
  const scratchDxRef = useRef<Float32Array>(new Float32Array(0));
  const scratchDyRef = useRef<Float32Array>(new Float32Array(0));
  const undoStackRef = useRef<{ dx: Float32Array; dy: Float32Array }[]>([]);

  const draggingRef = useRef<{
    pointerId: number;
    lastCanvasX: number;
    lastCanvasY: number;
    didModify: boolean;
  } | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdPointRef = useRef<{ x: number; y: number } | null>(null);

  const stopHoldLoop = useCallback(() => {
    if (holdRafRef.current !== null) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    holdPointRef.current = null;
  }, []);

  /** Renders a rectangular canvas region from origImageData using bilinear interpolation of (dx, dy). */
  const renderWarpRegion = useCallback(
    (minPxX: number, minPxY: number, maxPxX: number, maxPxY: number) => {
      const orig = origImageDataRef.current;
      const work = workImageDataRef.current;
      if (!orig || !work || !targetCanvas) return;
      const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const w = orig.width;
      const h = orig.height;
      const x0 = Math.max(0, Math.floor(minPxX));
      const y0 = Math.max(0, Math.floor(minPxY));
      const x1 = Math.min(w - 1, Math.ceil(maxPxX));
      const y1 = Math.min(h - 1, Math.ceil(maxPxY));
      if (x1 < x0 || y1 < y0) return;

      const { cell, gw, gh } = gridMetaRef.current;
      const invCell = 1 / cell;
      const dxField = dxRef.current;
      const dyField = dyRef.current;
      const src = orig.data;
      const dst = work.data;

      for (let y = y0; y <= y1; y++) {
        const gy = y * invCell;
        const gy0 = Math.min(gh - 1, Math.floor(gy));
        const gy1 = Math.min(gh - 1, gy0 + 1);
        const fy = gy - gy0;
        const invFy = 1 - fy;
        const rowG0 = gy0 * gw;
        const rowG1 = gy1 * gw;
        const dstRow = y * w;

        for (let x = x0; x <= x1; x++) {
          const gx = x * invCell;
          const gx0 = Math.min(gw - 1, Math.floor(gx));
          const gx1 = Math.min(gw - 1, gx0 + 1);
          const fx = gx - gx0;
          const invFx = 1 - fx;

          const i00 = rowG0 + gx0;
          const i10 = rowG0 + gx1;
          const i01 = rowG1 + gx0;
          const i11 = rowG1 + gx1;

          const ddx =
            (dxField[i00] * invFx + dxField[i10] * fx) * invFy +
            (dxField[i01] * invFx + dxField[i11] * fx) * fy;
          const ddy =
            (dyField[i00] * invFx + dyField[i10] * fx) * invFy +
            (dyField[i01] * invFx + dyField[i11] * fx) * fy;

          const dstIdx = (dstRow + x) * 4;

          if (Math.abs(ddx) < 0.01 && Math.abs(ddy) < 0.01) {
            dst[dstIdx] = src[dstIdx];
            dst[dstIdx + 1] = src[dstIdx + 1];
            dst[dstIdx + 2] = src[dstIdx + 2];
            dst[dstIdx + 3] = src[dstIdx + 3];
            continue;
          }

          const sx = x + ddx;
          const sy = y + ddy;

          if (sx < 0 || sy < 0 || sx >= w - 1 || sy >= h - 1) {
            const clX = clampVal(Math.round(sx), 0, w - 1);
            const clY = clampVal(Math.round(sy), 0, h - 1);
            // Smooth transparent falloff if warped outside original canvas bounds
            if (sx < -1 || sy < -1 || sx > w || sy > h) {
              dst[dstIdx] = 0;
              dst[dstIdx + 1] = 0;
              dst[dstIdx + 2] = 0;
              dst[dstIdx + 3] = 0;
            } else {
              const cIdx = (clY * w + clX) * 4;
              dst[dstIdx] = src[cIdx];
              dst[dstIdx + 1] = src[cIdx + 1];
              dst[dstIdx + 2] = src[cIdx + 2];
              dst[dstIdx + 3] = src[cIdx + 3];
            }
            continue;
          }

          const sx0 = Math.floor(sx);
          const sy0 = Math.floor(sy);
          const sfx = sx - sx0;
          const sfy = sy - sy0;
          const invSfx = 1 - sfx;
          const invSfy = 1 - sfy;

          const w00 = invSfx * invSfy;
          const w10 = sfx * invSfy;
          const w01 = invSfx * sfy;
          const w11 = sfx * sfy;

          const p00 = (sy0 * w + sx0) * 4;
          const p10 = p00 + 4;
          const p01 = p00 + w * 4;
          const p11 = p01 + 4;

          // Premultiplied-alpha bilinear interpolation avoids dark fringes along brush edges
          const a00 = src[p00 + 3];
          const a10 = src[p10 + 3];
          const a01 = src[p01 + 3];
          const a11 = src[p11 + 3];
          const outA = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;

          if (outA < 0.5) {
            dst[dstIdx] = 0;
            dst[dstIdx + 1] = 0;
            dst[dstIdx + 2] = 0;
            dst[dstIdx + 3] = 0;
          } else {
            const invOutA = 1 / outA;
            dst[dstIdx] = Math.round(
              (src[p00] * a00 * w00 +
                src[p10] * a10 * w10 +
                src[p01] * a01 * w01 +
                src[p11] * a11 * w11) *
                invOutA
            );
            dst[dstIdx + 1] = Math.round(
              (src[p00 + 1] * a00 * w00 +
                src[p10 + 1] * a10 * w10 +
                src[p01 + 1] * a01 * w01 +
                src[p11 + 1] * a11 * w11) *
                invOutA
            );
            dst[dstIdx + 2] = Math.round(
              (src[p00 + 2] * a00 * w00 +
                src[p10 + 2] * a10 * w10 +
                src[p01 + 2] * a01 * w01 +
                src[p11 + 2] * a11 * w11) *
                invOutA
            );
            dst[dstIdx + 3] = Math.round(outA);
          }
        }
      }

      ctx.putImageData(work, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
      onPreviewUpdated();
    },
    [onPreviewUpdated, targetCanvas]
  );

  // Initialize displacement field & snapshot when Liquify opens, and release buffers on close
  useEffect(() => {
    const releaseBuffers = () => {
      origImageDataRef.current = null;
      workImageDataRef.current = null;
      gridMetaRef.current = { cell: 4, gw: 0, gh: 0 };
      dxRef.current = new Float32Array(0);
      dyRef.current = new Float32Array(0);
      scratchDxRef.current = new Float32Array(0);
      scratchDyRef.current = new Float32Array(0);
      undoStackRef.current = [];
    };

    if (!open || !targetCanvas) {
      releaseBuffers();
      return;
    }
    const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const w = targetCanvas.width;
    const h = targetCanvas.height;
    const orig = ctx.getImageData(0, 0, w, h);
    origImageDataRef.current = orig;
    workImageDataRef.current = new ImageData(new Uint8ClampedArray(orig.data), w, h);

    // Choose a smooth cell size keeping the displacement grid lightweight (~350px max side)
    const cell = Math.max(4, Math.ceil(Math.max(w, h) / 340));
    const gw = Math.ceil(w / cell) + 1;
    const gh = Math.ceil(h / cell) + 1;
    gridMetaRef.current = { cell, gw, gh };

    dxRef.current = new Float32Array(gw * gh);
    dyRef.current = new Float32Array(gw * gh);
    scratchDxRef.current = new Float32Array(gw * gh);
    scratchDyRef.current = new Float32Array(gw * gh);
    undoStackRef.current = [];
    setUndoDepth(0);
    setHasWarped(false);

    return () => {
      stopHoldLoop();
      releaseBuffers();
    };
  }, [open, stopHoldLoop, targetCanvas]);

  const handleCancel = useCallback(() => {
    stopHoldLoop();
    const orig = origImageDataRef.current;
    if (orig && targetCanvas) {
      const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.putImageData(orig, 0, 0);
        onPreviewUpdated();
      }
    }
    onCancel();
  }, [onCancel, onPreviewUpdated, stopHoldLoop, targetCanvas]);

  const handleCommit = useCallback(() => {
    stopHoldLoop();
    const orig = origImageDataRef.current;
    if (!orig || !hasWarped) {
      onCancel();
      return;
    }
    onApply(orig);
  }, [hasWarped, onApply, onCancel, stopHoldLoop]);

  const handleResetAll = useCallback(() => {
    const orig = origImageDataRef.current;
    const work = workImageDataRef.current;
    if (!orig || !work || !targetCanvas) return;

    if (hasWarped) {
      undoStackRef.current.push({
        dx: new Float32Array(dxRef.current),
        dy: new Float32Array(dyRef.current),
      });
      if (undoStackRef.current.length > MAX_LIQUIFY_UNDO) undoStackRef.current.shift();
      setUndoDepth(undoStackRef.current.length);
    }

    dxRef.current.fill(0);
    dyRef.current.fill(0);
    work.data.set(orig.data);
    const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.putImageData(orig, 0, 0);
      onPreviewUpdated();
    }
    setHasWarped(false);
  }, [hasWarped, onPreviewUpdated, targetCanvas]);

  const handleUndoStep = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    dxRef.current.set(prev.dx);
    dyRef.current.set(prev.dy);
    setUndoDepth(undoStackRef.current.length);
    setHasWarped(undoStackRef.current.length > 0);
    renderWarpRegion(0, 0, canvasSize.width - 1, canvasSize.height - 1);
  }, [canvasSize.height, canvasSize.width, renderWarpRegion]);

  // Keyboard shortcuts (Escape = cancel, Enter = apply, Ctrl/Cmd+Z = undo stroke)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleCommit();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndoStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCancel, handleCommit, handleUndoStep, open]);

  /** Applies one semi-Lagrangian warp dab at canvas point (cx, cy) with optional push delta (mvx, mvy). */
  const applyLiquifyDab = useCallback(
    (cx: number, cy: number, mvx: number, mvy: number, activeMode: LiquifyMode) => {
      const { cell, gw, gh } = gridMetaRef.current;
      if (gw === 0 || gh === 0) return;

      const r = brushRadius;
      const rSq = r * r;
      const invCell = 1 / cell;

      const gxMin = Math.max(0, Math.floor((cx - r) * invCell) - 1);
      const gxMax = Math.min(gw - 1, Math.ceil((cx + r) * invCell) + 1);
      const gyMin = Math.max(0, Math.floor((cy - r) * invCell) - 1);
      const gyMax = Math.min(gh - 1, Math.ceil((cy + r) * invCell) + 1);
      if (gxMax < gxMin || gyMax < gyMin) return;

      const dxField = dxRef.current;
      const dyField = dyRef.current;
      const nextDx = scratchDxRef.current;
      const nextDy = scratchDyRef.current;

      // Copy affected window to scratch before semi-Lagrangian advection
      for (let gy = gyMin; gy <= gyMax; gy++) {
        const row = gy * gw;
        for (let gx = gxMin; gx <= gxMax; gx++) {
          const idx = row + gx;
          nextDx[idx] = dxField[idx];
          nextDy[idx] = dyField[idx];
        }
      }

      const effStrength = clampVal(strength, 0.1, 1);

      for (let gy = gyMin; gy <= gyMax; gy++) {
        const py = gy * cell;
        const relY = py - cy;
        const row = gy * gw;

        for (let gx = gxMin; gx <= gxMax; gx++) {
          const px = gx * cell;
          const relX = px - cx;
          const distSq = relX * relX + relY * relY;
          if (distSq >= rSq) continue;

          const u = 1 - distSq / rSq;
          // Smooth bell falloff (zero derivative at boundary = zero seams)
          const falloff = u * u;
          const idx = row + gx;

          if (activeMode === 'restore') {
            const decay = 1 - clampVal(falloff * effStrength * 0.42, 0, 0.72);
            nextDx[idx] = dxField[idx] * decay;
            nextDy[idx] = dyField[idx] * decay;
            continue;
          }

          let qx = px;
          let qy = py;

          if (activeMode === 'push') {
            const scale = falloff * (0.35 + effStrength * 0.65);
            qx = px - mvx * scale;
            qy = py - mvy * scale;
          } else if (activeMode === 'expand') {
            const k = falloff * effStrength * 0.16;
            qx = px - relX * k;
            qy = py - relY * k;
          } else if (activeMode === 'pinch') {
            const k = falloff * effStrength * 0.15;
            qx = px + relX * k;
            qy = py + relY * k;
          } else {
            // Twirl CW or CCW
            const dir = activeMode === 'twirl-cw' ? 1 : -1;
            const theta = dir * falloff * effStrength * 0.22;
            const cosT = Math.cos(theta);
            const sinT = Math.sin(theta);
            // Backward lookup rotates by -theta
            qx = cx + relX * cosT + relY * sinT;
            qy = cy - relX * sinT + relY * cosT;
          }

          const sampledDx = sampleGridBilinear(dxField, gw, gh, qx * invCell, qy * invCell);
          const sampledDy = sampleGridBilinear(dyField, gw, gh, qx * invCell, qy * invCell);

          nextDx[idx] = qx - px + sampledDx;
          nextDy[idx] = qy - py + sampledDy;
        }
      }

      // Commit updated window back into displacement field
      for (let gy = gyMin; gy <= gyMax; gy++) {
        const row = gy * gw;
        for (let gx = gxMin; gx <= gxMax; gx++) {
          const idx = row + gx;
          dxField[idx] = nextDx[idx];
          dyField[idx] = nextDy[idx];
        }
      }

      renderWarpRegion(cx - r - cell * 2, cy - r - cell * 2, cx + r + cell * 2, cy + r + cell * 2);
    },
    [brushRadius, renderWarpRegion, strength]
  );

  if (!open) return null;

  const activeModeObj = LIQUIFY_MODES.find((m) => m.id === mode) ?? LIQUIFY_MODES[0];
  const screenBrushDiameter = Math.max(20, brushRadius * 2 * viewport.scale);

  const startContinuousHoldIfNeeded = (cx: number, cy: number) => {
    if (mode === 'push') return;
    stopHoldLoop();
    holdPointRef.current = { x: cx, y: cy };
    const tick = () => {
      const pt = holdPointRef.current;
      if (!pt || !draggingRef.current) return;
      applyLiquifyDab(pt.x, pt.y, 0, 0, mode);
      holdRafRef.current = requestAnimationFrame(tick);
    };
    holdRafRef.current = requestAnimationFrame(tick);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    // Snapshot displacement field before this stroke for clean stroke-by-stroke Undo
    undoStackRef.current.push({
      dx: new Float32Array(dxRef.current),
      dy: new Float32Array(dyRef.current),
    });
    if (undoStackRef.current.length > MAX_LIQUIFY_UNDO) undoStackRef.current.shift();
    setUndoDepth(undoStackRef.current.length);
    setHasWarped(true);

    const pt = clientToCanvasPoint(e.clientX, e.clientY, stageRect, viewport);
    setCursorScreen({ x: e.clientX, y: e.clientY });
    draggingRef.current = {
      pointerId: e.pointerId,
      lastCanvasX: pt.x,
      lastCanvasY: pt.y,
      didModify: true,
    };
    setIsSculpting(true);

    if (mode !== 'push') {
      applyLiquifyDab(pt.x, pt.y, 0, 0, mode);
      startContinuousHoldIfNeeded(pt.x, pt.y);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    setCursorScreen({ x: e.clientX, y: e.clientY });
    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();

    const pt = clientToCanvasPoint(e.clientX, e.clientY, stageRect, viewport);

    if (mode !== 'push') {
      holdPointRef.current = { x: pt.x, y: pt.y };
      return;
    }

    const totalDx = pt.x - drag.lastCanvasX;
    const totalDy = pt.y - drag.lastCanvasY;
    const dist = Math.hypot(totalDx, totalDy);
    if (dist < 1.2) return;

    // Subdivide long fast strokes into smooth overlapping steps so fast flicks stay silky
    const maxStep = Math.max(4, brushRadius * 0.24);
    const steps = Math.max(1, Math.min(10, Math.ceil(dist / maxStep)));
    const stepDx = totalDx / steps;
    const stepDy = totalDy / steps;

    for (let s = 1; s <= steps; s++) {
      const cx = drag.lastCanvasX + stepDx * s;
      const cy = drag.lastCanvasY + stepDy * s;
      applyLiquifyDab(cx, cy, stepDx, stepDy, 'push');
    }

    drag.lastCanvasX = pt.x;
    drag.lastCanvasY = pt.y;
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    stopHoldLoop();
    draggingRef.current = null;
    setIsSculpting(false);
    if (e.pointerType !== 'mouse') {
      setCursorScreen(null);
    }
  };

  return (
    <>
      {/* Full-Stage Touch & Mouse Warp Surface */}
      <div
        className="fixed inset-0 z-30 touch-none cursor-none select-none"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        onPointerLeave={() => {
          if (!draggingRef.current) setCursorScreen(null);
        }}
      >
        {/* Live Translucent Liquify Brush Radius Ring */}
        {cursorScreen && (
          <div
            className="pointer-events-none fixed -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.45)] flex items-center justify-center"
            style={{
              left: cursorScreen.x,
              top: cursorScreen.y,
              width: screenBrushDiameter,
              height: screenBrushDiameter,
            }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#E85D3F] shadow" />
          </div>
        )}
      </div>

      {/* Top Floating Action Pill: Undo · Layer & Mode Hint · Reset · Apply · Cancel */}
      <div
        data-studio-toolbar=""
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          left: `calc(50% + ${(insetLeft - insetRight) / 2}px)`,
          maxWidth: `calc(100vw - ${insetLeft + insetRight + 16}px)`,
        }}
        className={`fixed top-[max(10px,env(safe-area-inset-top))] -translate-x-1/2 z-40 flex items-center gap-1 px-1.5 py-1 rounded-full bg-white/98 border border-black/12 shadow-2xl ${fadeClassName}`}
      >
        <button
          type="button"
          onClick={handleUndoStep}
          disabled={undoDepth === 0}
          aria-label="Undo last liquify stroke"
          title="Undo Liquify Stroke (Ctrl+Z)"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-black/[0.06] text-[#141418] disabled:opacity-30 flex items-center justify-center transition active:scale-95 shrink-0"
        >
          <Undo2 className="w-4 h-4" />
        </button>

        <div className="min-w-0 flex-1 px-1.5 flex flex-col">
          <span className="text-[11px] sm:text-xs font-semibold text-[#141418] truncate max-w-[125px] sm:max-w-[220px]">
            Liquify · {layerName}
          </span>
          <span className="hidden sm:block text-[10px] text-[#646472] truncate max-w-[220px]">
            {activeModeObj.hint}
          </span>
        </div>

        {hasWarped && (
          <button
            type="button"
            onClick={handleResetAll}
            aria-label="Reset all liquify warps"
            title="Reset layer to original"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={handleCommit}
          className="h-9 sm:h-10 px-3 sm:px-3.5 rounded-full bg-[#E85D3F] hover:bg-[#d85033] text-white text-xs font-semibold flex items-center gap-1 transition active:scale-95 whitespace-nowrap shrink-0"
        >
          <Check className="w-4 h-4" />
          <span>Apply</span>
        </button>

        <button
          type="button"
          onClick={handleCancel}
          aria-label="Cancel Liquify"
          title="Cancel (Esc)"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-black/[0.06] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Playful Liquify Sculpt Capsule */}
      <div
        data-studio-toolbar=""
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          left: `calc(50% + ${(insetLeft - insetRight) / 2}px)`,
          maxWidth: `calc(100vw - ${insetLeft + insetRight + 16}px)`,
        }}
        {...fadeProps}
        className={`fixed bottom-[max(10px,env(safe-area-inset-bottom,0px))] -translate-x-1/2 z-40 w-[min(calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)),436px)] rounded-3xl bg-white/98 border border-black/12 shadow-2xl p-2.5 flex flex-col gap-2 ${fadeClassName}`}
      >
        {/* Row 1: 6 Tactile Liquify Modes */}
        <div className="grid grid-cols-6 gap-1">
          {LIQUIFY_MODES.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                aria-pressed={active}
                title={`${item.label} — ${item.hint}`}
                className={`min-h-[44px] px-1 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
                  active
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'bg-[#F3F4F6] text-[#3C3C46] hover:text-[#141418] hover:bg-black/[0.08]'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-semibold leading-none truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Row 2: Brush Size & Strength Sliders */}
        <div className="grid grid-cols-2 gap-3 px-1">
          <label className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-medium text-[#52525E] whitespace-nowrap">Size</span>
            <input
              type="range"
              min={24}
              max={280}
              value={brushRadius}
              onChange={(e) => setBrushRadius(Number(e.target.value))}
              aria-label="Liquify brush size"
              className="flex-1 min-w-0 studio-slider h-6"
            />
            <span className="text-[10.5px] font-mono tabular-nums text-[#141418] w-7 text-right shrink-0">
              {brushRadius}
            </span>
          </label>

          <label className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-medium text-[#52525E] whitespace-nowrap">Push</span>
            <input
              type="range"
              min={15}
              max={100}
              value={Math.round(strength * 100)}
              onChange={(e) => setStrength(Number(e.target.value) / 100)}
              aria-label="Liquify strength"
              className="flex-1 min-w-0 studio-slider h-6"
            />
            <span className="text-[10.5px] font-mono tabular-nums text-[#141418] w-8 text-right shrink-0">
              {Math.round(strength * 100)}%
            </span>
          </label>
        </div>
      </div>
    </>
  );
};
