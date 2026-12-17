import React, { useEffect, useRef } from 'react';
import { Magnet, Move, Ruler, X } from 'lucide-react';
import { RulerConfig, RulerUnit, ViewportTransform } from '../types/studio';
import { canvasToClientPoint, clientToCanvasPoint } from '../utils/viewport';

interface ProportionRulerOverlayProps {
  ruler: RulerConfig;
  canvasSize: { width: number; height: number };
  viewport: ViewportTransform;
  stageRect: { left: number; top: number; width: number; height: number };
  liveTipScreen: { x: number; y: number } | null;
  panelsHidden: boolean;
  onUpdateRuler: (partial: Partial<RulerConfig>) => void;
}

const DIVISION_CHOICES = [2, 3, 4, 5, 6, 8, 10];
const UNIT_CYCLE: RulerUnit[] = ['heads', '%', 'px', 'in', 'cm'];
const PHI_LOW = 0.381966;
const PHI_HIGH = 0.618034;

function formatRulerLength(
  pxLen: number,
  unit: RulerUnit,
  canvasHeight: number,
  headsPerCanvas: number
): string {
  if (unit === 'px') return `${Math.round(pxLen)} px`;
  if (unit === '%') return `${((pxLen / Math.max(1, canvasHeight)) * 100).toFixed(1)}%`;
  if (unit === 'heads') {
    const headPx = Math.max(1, canvasHeight / Math.max(1, headsPerCanvas));
    return `${(pxLen / headPx).toFixed(2)} hd`;
  }
  if (unit === 'in') return `${(pxLen / 300).toFixed(2)} in`;
  return `${((pxLen / 300) * 2.54).toFixed(2)} cm`;
}

function getUnitStepAndLabel(
  unit: RulerUnit,
  axisCanvasLen: number,
  headsPerCanvas: number,
  scale: number
): { pxPerUnit: number; majorUnits: number; subDivs: number; format: (u: number) => string } {
  let pxPerUnit = 1;
  if (unit === '%') pxPerUnit = axisCanvasLen / 100;
  else if (unit === 'heads') pxPerUnit = axisCanvasLen / Math.max(1, headsPerCanvas);
  else if (unit === 'in') pxPerUnit = 300;
  else if (unit === 'cm') pxPerUnit = 300 / 2.54;

  const targetMajorScreenPx = 68;
  const rawUnits = targetMajorScreenPx / Math.max(0.0001, pxPerUnit * scale);
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1e-5, rawUnits))));
  const norm = rawUnits / mag;
  const nice = norm <= 1.2 ? 1 : norm <= 2.5 ? 2 : norm <= 5.5 ? 5 : 10;
  const majorUnits = nice * mag;
  const subDivs = nice === 2 ? 4 : 5;

  const format = (u: number) => {
    const rounded = Math.abs(u) < 1e-6 ? 0 : u;
    if (majorUnits < 1) return rounded.toFixed(1);
    return `${Math.round(rounded)}`;
  };

  return { pxPerUnit, majorUnits, subDivs, format };
}

export const ProportionRulerOverlay: React.FC<ProportionRulerOverlayProps> = ({
  ruler,
  canvasSize,
  viewport,
  stageRect,
  liveTipScreen,
  panelsHidden,
  onUpdateRuler,
}) => {
  const topCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const dragRef = useRef<{
    kind: 'p1' | 'p2' | 'move' | null;
    startCanvasX: number;
    startCanvasY: number;
    origX1: number;
    origY1: number;
    origX2: number;
    origY2: number;
  }>({
    kind: null,
    startCanvasX: 0,
    startCanvasY: 0,
    origX1: 0,
    origY1: 0,
    origX2: 0,
    origY2: 0,
  });

  // Render crisp calibrated Edge Rulers on top and left of the stage
  useEffect(() => {
    if (!ruler.showEdgeRulers) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const barSize = 22;

    const topCanvas = topCanvasRef.current;
    if (topCanvas && stageRect.width > 0) {
      const w = Math.max(1, Math.round(stageRect.width));
      topCanvas.width = Math.round(w * dpr);
      topCanvas.height = Math.round(barSize * dpr);
      const ctx = topCanvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, barSize);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.fillRect(0, 0, w, barSize);

        // Highlight document span
        const docX0 = viewport.x;
        const docX1 = viewport.x + canvasSize.width * viewport.scale;
        ctx.fillStyle = 'rgba(232, 93, 63, 0.14)';
        ctx.fillRect(docX0, 0, docX1 - docX0, barSize);

        const { pxPerUnit, majorUnits, subDivs, format } = getUnitStepAndLabel(
          ruler.unit,
          canvasSize.width,
          ruler.headsPerCanvas,
          viewport.scale
        );
        const startCanvas = -viewport.x / viewport.scale;
        const endCanvas = (w - viewport.x) / viewport.scale;
        const minorUnits = majorUnits / subDivs;
        const startIdx = Math.floor(startCanvas / (pxPerUnit * minorUnits));
        const endIdx = Math.ceil(endCanvas / (pxPerUnit * minorUnits));

        ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textBaseline = 'top';

        for (let i = startIdx; i <= endIdx; i++) {
          const u = i * minorUnits;
          const canvasPx = u * pxPerUnit;
          const sx = viewport.x + canvasPx * viewport.scale;
          if (sx < barSize || sx > w) continue;
          const isMajor = i % subDivs === 0;
          const inCanvas = canvasPx >= -0.5 && canvasPx <= canvasSize.width + 0.5;
          ctx.strokeStyle = isMajor
            ? inCanvas
              ? 'rgba(20,20,24,0.68)'
              : 'rgba(82,82,94,0.35)'
            : 'rgba(82,82,94,0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(Math.round(sx) + 0.5, isMajor ? barSize - 9 : barSize - 5);
          ctx.lineTo(Math.round(sx) + 0.5, barSize);
          ctx.stroke();

          if (isMajor) {
            ctx.fillStyle = inCanvas ? 'rgba(20,20,24,0.88)' : 'rgba(82,82,94,0.55)';
            ctx.fillText(format(u), sx + 3, 2);
          }
        }

        // Live pointer tracker tick
        if (liveTipScreen) {
          const lx = liveTipScreen.x - stageRect.left;
          ctx.strokeStyle = '#E85D3F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(lx, 0);
          ctx.lineTo(lx, barSize);
          ctx.stroke();
        }

        // Bottom hairline
        ctx.fillStyle = 'rgba(20,20,24,0.12)';
        ctx.fillRect(0, barSize - 1, w, 1);
      }
    }

    const leftCanvas = leftCanvasRef.current;
    if (leftCanvas && stageRect.height > 0) {
      const h = Math.max(1, Math.round(stageRect.height));
      leftCanvas.width = Math.round(barSize * dpr);
      leftCanvas.height = Math.round(h * dpr);
      const ctx = leftCanvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, barSize, h);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.fillRect(0, 0, barSize, h);

        const docY0 = viewport.y;
        const docY1 = viewport.y + canvasSize.height * viewport.scale;
        ctx.fillStyle = 'rgba(232, 93, 63, 0.14)';
        ctx.fillRect(0, docY0, barSize, docY1 - docY0);

        const { pxPerUnit, majorUnits, subDivs, format } = getUnitStepAndLabel(
          ruler.unit,
          canvasSize.height,
          ruler.headsPerCanvas,
          viewport.scale
        );
        const startCanvas = -viewport.y / viewport.scale;
        const endCanvas = (h - viewport.y) / viewport.scale;
        const minorUnits = majorUnits / subDivs;
        const startIdx = Math.floor(startCanvas / (pxPerUnit * minorUnits));
        const endIdx = Math.ceil(endCanvas / (pxPerUnit * minorUnits));

        ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textBaseline = 'top';

        for (let i = startIdx; i <= endIdx; i++) {
          const u = i * minorUnits;
          const canvasPx = u * pxPerUnit;
          const sy = viewport.y + canvasPx * viewport.scale;
          if (sy < barSize || sy > h) continue;
          const isMajor = i % subDivs === 0;
          const inCanvas = canvasPx >= -0.5 && canvasPx <= canvasSize.height + 0.5;
          ctx.strokeStyle = isMajor
            ? inCanvas
              ? 'rgba(20,20,24,0.68)'
              : 'rgba(82,82,94,0.35)'
            : 'rgba(82,82,94,0.28)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(isMajor ? barSize - 9 : barSize - 5, Math.round(sy) + 0.5);
          ctx.lineTo(barSize, Math.round(sy) + 0.5);
          ctx.stroke();

          if (isMajor) {
            ctx.save();
            ctx.translate(2, sy + 3);
            ctx.fillStyle = inCanvas ? 'rgba(20,20,24,0.88)' : 'rgba(82,82,94,0.55)';
            ctx.fillText(format(u), 0, 0);
            ctx.restore();
          }
        }

        if (liveTipScreen) {
          const ly = liveTipScreen.y - stageRect.top;
          ctx.strokeStyle = '#E85D3F';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, ly);
          ctx.lineTo(barSize, ly);
          ctx.stroke();
        }

        ctx.fillStyle = 'rgba(20,20,24,0.12)';
        ctx.fillRect(barSize - 1, 0, 1, h);
      }
    }
  }, [
    ruler.showEdgeRulers,
    ruler.unit,
    ruler.headsPerCanvas,
    canvasSize.width,
    canvasSize.height,
    viewport.x,
    viewport.y,
    viewport.scale,
    stageRect.left,
    stageRect.top,
    stageRect.width,
    stageRect.height,
    liveTipScreen,
  ]);

  const screenToCanvas = (clientX: number, clientY: number) =>
    clientToCanvasPoint(clientX, clientY, stageRect, viewport);

  const handleBarPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d.kind) return;
    e.stopPropagation();
    const cur = screenToCanvas(e.clientX, e.clientY);

    if (d.kind === 'move') {
      const dx = cur.x - d.startCanvasX;
      const dy = cur.y - d.startCanvasY;
      onUpdateRuler({
        x1: d.origX1 + dx,
        y1: d.origY1 + dy,
        x2: d.origX2 + dx,
        y2: d.origY2 + dy,
      });
      return;
    }

    const anchorX = d.kind === 'p1' ? d.origX2 : d.origX1;
    const anchorY = d.kind === 'p1' ? d.origY2 : d.origY1;
    let nx = cur.x;
    let ny = cur.y;
    const dx = nx - anchorX;
    const dy = ny - anchorY;
    const dist = Math.hypot(dx, dy);
    if (dist > 12) {
      // Gentle magnetic angle snap to 0°, 45°, 90°, 135°, 180° within 2.5°
      const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const snappedDeg = Math.round(deg / 45) * 45;
      if (Math.abs(deg - snappedDeg) < 2.5) {
        const rad = (snappedDeg * Math.PI) / 180;
        nx = anchorX + Math.cos(rad) * dist;
        ny = anchorY + Math.sin(rad) * dist;
      }
    }

    if (d.kind === 'p1') {
      onUpdateRuler({ x1: nx, y1: ny });
    } else {
      onUpdateRuler({ x2: nx, y2: ny });
    }
  };

  const handleBarPointerUp = () => {
    dragRef.current.kind = null;
  };

  if (!ruler.showEdgeRulers && !ruler.showProportionBar) return null;

  const p1Screen = canvasToClientPoint(ruler.x1, ruler.y1, stageRect, viewport);
  const p2Screen = canvasToClientPoint(ruler.x2, ruler.y2, stageRect, viewport);
  const sx1 = p1Screen.x;
  const sy1 = p1Screen.y;
  const sx2 = p2Screen.x;
  const sy2 = p2Screen.y;

  const screenDx = sx2 - sx1;
  const screenDy = sy2 - sy1;
  const screenLen = Math.max(24, Math.hypot(screenDx, screenDy));
  const angleRad = Math.atan2(screenDy, screenDx);
  const angleDeg = (angleRad * 180) / Math.PI;
  const midX = (sx1 + sx2) * 0.5;
  const midY = (sy1 + sy2) * 0.5;

  const canvasLen = Math.hypot(ruler.x2 - ruler.x1, ruler.y2 - ruler.y1);
  const lenLabel = formatRulerLength(
    canvasLen,
    ruler.unit,
    canvasSize.height,
    ruler.headsPerCanvas
  );

  // Keep bar text upright when rotated upside-down
  const textFlipped = angleDeg > 90 || angleDeg < -90;

  return (
    <>
      {/* Calibrated Top & Left Edge Rulers */}
      {ruler.showEdgeRulers && (
        <div className="pointer-events-none fixed inset-0 z-20">
          <canvas
            ref={topCanvasRef}
            className="absolute top-0 left-0 w-full h-[22px] block"
          />
          <canvas
            ref={leftCanvasRef}
            className="absolute top-0 left-0 w-[22px] h-full block"
          />
          <div className="absolute top-0 left-0 w-[22px] h-[22px] bg-white/95 border-r border-b border-black/15 flex items-center justify-center text-[8px] font-mono font-semibold text-[#C84023]">
            {ruler.unit === 'heads' ? 'HD' : ruler.unit.toUpperCase()}
          </div>
        </div>
      )}

      {/* Interactive On-Canvas Proportion Scale & Straightedge Caliper */}
      {ruler.showProportionBar && (
        <div
          className="pointer-events-none fixed inset-0 z-25"
          onPointerMove={handleBarPointerMove}
          onPointerUp={handleBarPointerUp}
          onPointerCancel={handleBarPointerUp}
        >
          {/* Floating Ruler Strip Bar */}
          <div
            className="absolute origin-left"
            style={{
              left: sx1,
              top: sy1,
              width: screenLen,
              height: 44,
              transform: `translateY(-22px) rotate(${angleDeg}deg)`,
            }}
          >
            {/* Visual Architectural Scale Bar */}
            <div
              className={`w-full h-full rounded-lg border backdrop-blur-md shadow-xl relative overflow-visible ${
                ruler.snapToRuler
                  ? 'bg-white/88 border-[#E85D3F]/80'
                  : 'bg-white/84 border-black/22'
              }`}
            >
              {/* Top straightedge highlight line */}
              <div
                className={`absolute inset-x-0 top-0 h-[2px] rounded-t-lg ${
                  ruler.snapToRuler ? 'bg-[#E85D3F]' : 'bg-sky-500/80'
                }`}
              />

              {/* Equal Proportion Divisions & Sub-Ticks */}
              {Array.from({ length: ruler.divisions + 1 }).map((_, idx) => {
                const frac = idx / ruler.divisions;
                const isEnd = idx === 0 || idx === ruler.divisions;
                return (
                  <React.Fragment key={`div-${idx}`}>
                    <div
                      className="absolute top-0 w-px bg-[#141418]/75"
                      style={{
                        left: `${frac * 100}%`,
                        height: isEnd ? 44 : 18,
                      }}
                    />
                    <div
                      className="absolute bottom-0 w-px bg-[#141418]/40"
                      style={{
                        left: `${frac * 100}%`,
                        height: isEnd ? 0 : 10,
                      }}
                    />
                    {!isEnd && screenLen / ruler.divisions >= 20 && (
                      <span
                        className="absolute top-[19px] -translate-x-1/2 text-[9px] font-mono tabular-nums text-[#141418]/85"
                        style={{
                          left: `${frac * 100}%`,
                          transform: textFlipped
                            ? 'translateX(-50%) rotate(180deg)'
                            : 'translateX(-50%)',
                        }}
                      >
                        {idx}/{ruler.divisions}
                      </span>
                    )}
                    {/* Halfway minor tick between divisions */}
                    {idx < ruler.divisions && screenLen / ruler.divisions >= 28 && (
                      <div
                        className="absolute top-0 w-px h-2.5 bg-[#141418]/38"
                        style={{ left: `${((idx + 0.5) / ruler.divisions) * 100}%` }}
                      />
                    )}
                  </React.Fragment>
                );
              })}

              {/* Golden Ratio Phi (0.382 / 0.618) Markers */}
              {ruler.showGoldenRatio && (
                <>
                  {[PHI_LOW, PHI_HIGH].map((phi, i) => (
                    <div
                      key={`phi-${i}`}
                      className="absolute top-0 bottom-0 w-[2px] bg-amber-500/90"
                      style={{ left: `${phi * 100}%` }}
                    >
                      <span
                        className="absolute -bottom-4 left-1/2 -translate-x-1/2 text-[9px] font-mono font-bold text-amber-600 drop-shadow-sm"
                        style={{
                          transform: textFlipped
                            ? 'translateX(-50%) rotate(180deg)'
                            : 'translateX(-50%)',
                        }}
                      >
                        φ
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* Center Slide Handle + Live Metric Readout */}
          <button
            type="button"
            aria-label="Drag proportion ruler to reposition"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              const pt = screenToCanvas(e.clientX, e.clientY);
              dragRef.current = {
                kind: 'move',
                startCanvasX: pt.x,
                startCanvasY: pt.y,
                origX1: ruler.x1,
                origY1: ruler.y1,
                origX2: ruler.x2,
                origY2: ruler.y2,
              };
            }}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 min-h-[36px] px-2.5 py-1 rounded-xl bg-white/96 border border-black/18 shadow-xl flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#141418] cursor-grab active:cursor-grabbing touch-none whitespace-nowrap"
            style={{ left: midX, top: midY }}
          >
            <Move className="w-3 h-3 text-[#E85D3F] shrink-0" />
            <span>{lenLabel}</span>
            <span className="text-black/35">·</span>
            <span className="text-[#52525E]">{Math.round(angleDeg)}°</span>
          </button>

          {/* Endpoint 1 Handle */}
          <button
            type="button"
            aria-label="Drag ruler start point"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              const pt = screenToCanvas(e.clientX, e.clientY);
              dragRef.current = {
                kind: 'p1',
                startCanvasX: pt.x,
                startCanvasY: pt.y,
                origX1: ruler.x1,
                origY1: ruler.y1,
                origX2: ruler.x2,
                origY2: ruler.y2,
              };
            }}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
            style={{ left: sx1, top: sy1 }}
          >
            <span className="w-5 h-5 rounded-full bg-[#E85D3F] border-2 border-white shadow-lg flex items-center justify-center">
              <span className="w-1.5 h-1.5 rounded-full bg-white" />
            </span>
          </button>

          {/* Endpoint 2 Handle */}
          <button
            type="button"
            aria-label="Drag ruler end point"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              const pt = screenToCanvas(e.clientX, e.clientY);
              dragRef.current = {
                kind: 'p2',
                startCanvasX: pt.x,
                startCanvasY: pt.y,
                origX1: ruler.x1,
                origY1: ruler.y1,
                origX2: ruler.x2,
                origY2: ruler.y2,
              };
            }}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
            style={{ left: sx2, top: sy2 }}
          >
            <span className="w-5 h-5 rounded-full bg-sky-500 border-2 border-white shadow-lg flex items-center justify-center">
              <span className="w-1.5 h-1.5 rounded-full bg-white" />
            </span>
          </button>

          {/* Compact Floating Proportion Ruler Control Bar */}
          {!panelsHidden && (
            <div
              className="pointer-events-auto fixed top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 p-1 rounded-2xl bg-white/95 backdrop-blur-xl border border-black/12 shadow-xl max-w-[94vw] overflow-x-auto no-scrollbar"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <Ruler className="w-3.5 h-3.5 text-[#E85D3F] ml-1.5 mr-0.5 shrink-0" />

              {/* Cycle Divisions */}
              <button
                type="button"
                onClick={() => {
                  const idx = DIVISION_CHOICES.indexOf(ruler.divisions);
                  const next = DIVISION_CHOICES[(idx + 1) % DIVISION_CHOICES.length];
                  onUpdateRuler({ divisions: next });
                }}
                title="Cycle equal proportion divisions (2, 3, 4, 5, 6, 8, 10)"
                className="min-h-[34px] px-2 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[11px] font-mono text-[#141418] whitespace-nowrap transition"
              >
                ÷{ruler.divisions}
              </button>

              {/* Golden Ratio Toggle */}
              <button
                type="button"
                onClick={() => onUpdateRuler({ showGoldenRatio: !ruler.showGoldenRatio })}
                title="Toggle Golden Ratio φ markers (0.382 / 0.618)"
                className={`min-h-[34px] px-2 rounded-xl text-[11px] font-mono font-semibold whitespace-nowrap transition ${
                  ruler.showGoldenRatio
                    ? 'bg-amber-500/18 text-amber-700 border border-amber-500/50'
                    : 'bg-black/[0.05] text-[#52525E] hover:text-[#141418] border border-transparent'
                }`}
              >
                φ
              </button>

              {/* Cycle Unit */}
              <button
                type="button"
                onClick={() => {
                  const idx = UNIT_CYCLE.indexOf(ruler.unit);
                  onUpdateRuler({ unit: UNIT_CYCLE[(idx + 1) % UNIT_CYCLE.length] });
                }}
                title="Switch ruler units (Heads, %, px, in, cm)"
                className="min-h-[34px] px-2 rounded-xl bg-black/[0.06] hover:bg-black/[0.12] text-[11px] font-mono text-[#141418] whitespace-nowrap transition"
              >
                {ruler.unit === 'heads' ? 'Heads' : ruler.unit}
              </button>

              {/* Snap Draw Straightedge */}
              <button
                type="button"
                onClick={() => onUpdateRuler({ snapToRuler: !ruler.snapToRuler })}
                title="Snap brush strokes straight along the ruler edge"
                className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition ${
                  ruler.snapToRuler
                    ? 'bg-[#E85D3F] text-white'
                    : 'bg-black/[0.05] text-[#52525E] hover:text-[#141418]'
                }`}
              >
                <Magnet className="w-3.5 h-3.5" />
                <span>Snap</span>
              </button>

              {/* Quick Horizontal / Vertical Align */}
              <button
                type="button"
                onClick={() => {
                  const cx = (ruler.x1 + ruler.x2) * 0.5;
                  const cy = (ruler.y1 + ruler.y2) * 0.5;
                  const half = Math.max(120, canvasLen * 0.5);
                  onUpdateRuler({ x1: cx - half, y1: cy, x2: cx + half, y2: cy });
                }}
                title="Align ruler horizontally"
                className="min-h-[34px] px-2 rounded-xl bg-black/[0.05] hover:bg-black/[0.12] text-[11px] font-mono text-[#52525E] hover:text-[#141418] transition"
              >
                H
              </button>
              <button
                type="button"
                onClick={() => {
                  const cx = (ruler.x1 + ruler.x2) * 0.5;
                  const cy = (ruler.y1 + ruler.y2) * 0.5;
                  const half = Math.max(120, canvasLen * 0.5);
                  onUpdateRuler({ x1: cx, y1: cy - half, x2: cx, y2: cy + half });
                }}
                title="Align ruler vertically"
                className="min-h-[34px] px-2 rounded-xl bg-black/[0.05] hover:bg-black/[0.12] text-[11px] font-mono text-[#52525E] hover:text-[#141418] transition"
              >
                V
              </button>

              <button
                type="button"
                onClick={() => onUpdateRuler({ showProportionBar: false, snapToRuler: false })}
                aria-label="Hide proportion ruler"
                className="min-h-[34px] min-w-[34px] rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.08] flex items-center justify-center transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
};
