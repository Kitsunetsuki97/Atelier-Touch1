import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import { ArrowLeftRight, RotateCcw, Sliders, X } from 'lucide-react';
import {
  ADJUSTMENT_GRADIENT_PRESETS,
  ADJUSTMENT_TYPE_LABELS,
  AdjustmentConfig,
  AdjustmentType,
  CURVES_PRESETS,
  CurvePoint,
  LayerMeta,
  createDefaultAdjustment,
} from '../types/studio';
import { clamp } from '../utils/color';
import { buildMonotonicCurveLut } from '../utils/gpuAdjustmentShader';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';

interface AdjustmentLayerEditorProps {
  open: boolean;
  layer: LayerMeta | null;
  onClose: () => void;
  onUpdateAdjustment: (layerId: string, next: AdjustmentConfig, commit: boolean) => void;
  onChangeOpacity: (layerId: string, opacity: number, commit: boolean) => void;
  onToggleClip: (layerId: string) => void;
  canClip: boolean;
}

const SVG_W = 264;
const SVG_H = 156;
const PAD = 14;
const PLOT_W = SVG_W - PAD * 2;
const PLOT_H = SVG_H - PAD * 2;

function toSvgX(nx: number): number {
  return PAD + clamp(nx, 0, 1) * PLOT_W;
}

function toSvgY(ny: number): number {
  return PAD + (1 - clamp(ny, 0, 1)) * PLOT_H;
}

const CHANNEL_COLORS: Record<'rgb' | 'r' | 'g' | 'b', string> = {
  rgb: '#141418',
  r: '#DC2626',
  g: '#16A34A',
  b: '#2563EB',
};

const ADJUSTMENT_TABS: AdjustmentType[] = ['curves', 'hsl', 'levels', 'gradient-map'];

export const AdjustmentLayerEditor: React.FC<AdjustmentLayerEditorProps> = ({
  open,
  layer,
  onClose,
  onUpdateAdjustment,
  onChangeOpacity,
  onToggleClip,
  canClip,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({
    externalActive: draggingIdx !== null,
    fadeOpacityClass: 'opacity-35',
  });

  if (!open || !layer || !layer.adjustment) return null;

  const adj = layer.adjustment;

  const update = (next: AdjustmentConfig, commit = false) => {
    onUpdateAdjustment(layer.id, next, commit);
  };

  // Curves interactive graph helpers
  const curveLut = buildMonotonicCurveLut(adj.curves.points);
  const pathParts: string[] = [];
  for (let i = 0; i <= 64; i++) {
    const idx = Math.min(255, Math.round((i / 64) * 255));
    const x = toSvgX(idx / 255);
    const y = toSvgY(curveLut[idx] / 255);
    pathParts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  const curvePathD = pathParts.join(' ');
  const curveStroke = CHANNEL_COLORS[adj.curves.channel];

  const moveCurvePoint = (idx: number, clientX: number, clientY: number, commit = false) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * SVG_W;
    const relY = ((clientY - rect.top) / Math.max(1, rect.height)) * SVG_H;
    const ny = clamp(1 - (relY - PAD) / PLOT_H, 0, 1);

    const pts = adj.curves.points.map((p) => ({ ...p }));
    const isFirst = idx === 0;
    const isLast = idx === pts.length - 1;
    let nx = pts[idx].x;
    if (!isFirst && !isLast) {
      const minX = pts[idx - 1].x + 0.04;
      const maxX = pts[idx + 1].x - 0.04;
      nx = clamp((relX - PAD) / PLOT_W, minX, maxX);
    }
    pts[idx] = { x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) };
    update(
      {
        ...adj,
        curves: { ...adj.curves, points: pts },
      },
      commit
    );
  };

  const handleCurvePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * SVG_W;
    const relY = ((e.clientY - rect.top) / Math.max(1, rect.height)) * SVG_H;

    let bestIdx = 0;
    let bestDist = Infinity;
    adj.curves.points.forEach((pt, i) => {
      const d = Math.hypot(relX - toSvgX(pt.x), relY - toSvgY(pt.y));
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    });
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingIdx(bestIdx);
    moveCurvePoint(bestIdx, e.clientX, e.clientY, false);
  };

  return (
    <AnimatedPopoverBackdrop
      open={open && Boolean(layer?.adjustment)}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end p-2.5 sm:p-4 bg-transparent"
      onPointerDown={onClose}
    >
      <motion.section
        {...getPanelMotionProps('right')}
        {...fadeProps}
        role="dialog"
        aria-label="Live GPU Adjustment Layer"
        onPointerDown={(e) => e.stopPropagation()}
        className={`w-full max-w-[320px] sm:w-[300px] max-h-[min(76dvh,540px)] rounded-[22px] bg-white/95 backdrop-blur-xl border border-black/12 shadow-2xl flex flex-col overflow-hidden ${fadeClassName}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sliders className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#141418] truncate">{layer.name}</div>
              <div className="text-[10.5px] text-[#646472]">Live Non-Destructive GPU Shader</div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => update(createDefaultAdjustment(adj.type), true)}
              title="Reset adjustment"
              aria-label="Reset adjustment"
              className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-black/[0.06] text-[#646472] hover:text-[#141418] flex items-center justify-center transition"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close adjustment editor"
              className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-black/[0.06] text-[#646472] hover:text-[#141418] flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-4 gap-1 p-2.5 border-b border-black/10 bg-[#F3F4F6] shrink-0">
          {ADJUSTMENT_TABS.map((t) => {
            const active = adj.type === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => update({ ...adj, type: t }, true)}
                className={`min-h-[36px] px-1 rounded-xl text-[11px] font-semibold transition border whitespace-nowrap ${
                  active
                    ? 'bg-[#E85D3F]/14 border-[#E85D3F]/70 text-[#141418]'
                    : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                }`}
              >
                {ADJUSTMENT_TYPE_LABELS[t]}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {adj.type === 'curves' && (
            <div className="space-y-3">
              {/* Channel selector */}
              <div className="grid grid-cols-4 gap-1.5">
                {(['rgb', 'r', 'g', 'b'] as const).map((ch) => {
                  const active = adj.curves.channel === ch;
                  return (
                    <button
                      key={ch}
                      type="button"
                      onClick={() =>
                        update({ ...adj, curves: { ...adj.curves, channel: ch } }, true)
                      }
                      className={`min-h-[32px] rounded-lg border text-[11px] font-mono uppercase font-semibold transition ${
                        active
                          ? 'bg-[#141418]/10 border-black/35 text-[#141418]'
                          : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      {ch === 'rgb' ? 'Master' : ch.toUpperCase()}
                    </button>
                  );
                })}
              </div>

              {/* Interactive Spline Canvas */}
              <div className="rounded-xl bg-[#F6F7F9] border border-black/12 p-1">
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                  className="w-full h-[152px] block touch-none cursor-crosshair select-none"
                  onPointerDown={handleCurvePointerDown}
                  onPointerMove={(e) => {
                    if (draggingIdx === null) return;
                    e.stopPropagation();
                    moveCurvePoint(draggingIdx, e.clientX, e.clientY, false);
                  }}
                  onPointerUp={(e) => {
                    if (draggingIdx !== null) {
                      moveCurvePoint(draggingIdx, e.clientX, e.clientY, true);
                      setDraggingIdx(null);
                    }
                  }}
                  onPointerCancel={() => setDraggingIdx(null)}
                  role="application"
                  aria-label="Tone curves editor"
                >
                  {[0, 0.25, 0.5, 0.75, 1].map((g) => (
                    <React.Fragment key={g}>
                      <line
                        x1={toSvgX(g)}
                        y1={PAD}
                        x2={toSvgX(g)}
                        y2={PAD + PLOT_H}
                        stroke="rgba(20,20,24,0.08)"
                        strokeWidth="1"
                      />
                      <line
                        x1={PAD}
                        y1={toSvgY(g)}
                        x2={PAD + PLOT_W}
                        y2={toSvgY(g)}
                        stroke="rgba(20,20,24,0.08)"
                        strokeWidth="1"
                      />
                    </React.Fragment>
                  ))}
                  <line
                    x1={toSvgX(0)}
                    y1={toSvgY(0)}
                    x2={toSvgX(1)}
                    y2={toSvgY(1)}
                    stroke="rgba(20,20,24,0.2)"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                  <path
                    d={curvePathD}
                    fill="none"
                    stroke={curveStroke}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  {adj.curves.points.map((pt: CurvePoint, i: number) => (
                    <circle
                      key={i}
                      cx={toSvgX(pt.x)}
                      cy={toSvgY(pt.y)}
                      r={draggingIdx === i ? 7.5 : 5.8}
                      fill={draggingIdx === i ? '#E85D3F' : curveStroke}
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />
                  ))}
                </svg>
              </div>

              {/* Curve Presets */}
              <div className="grid grid-cols-4 gap-1.5">
                {CURVES_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      update(
                        {
                          ...adj,
                          curves: {
                            ...adj.curves,
                            points: preset.points.map((p) => ({ ...p })),
                          },
                        },
                        true
                      )
                    }
                    className="min-h-[34px] px-1.5 rounded-lg bg-[#F3F4F6] hover:bg-black/[0.08] border border-black/10 text-[10.5px] font-medium text-[#282832] transition whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {adj.type === 'hsl' && (
            <div className="space-y-3.5">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#141418]">Hue</span>
                  <span className="font-mono tabular-nums text-[#C84023]">
                    {adj.hsl.hue > 0 ? `+${adj.hsl.hue}°` : `${adj.hsl.hue}°`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={adj.hsl.hue}
                  onChange={(e) =>
                    update({ ...adj, hsl: { ...adj.hsl, hue: Number(e.target.value) } }, false)
                  }
                  onPointerUp={() => update(adj, true)}
                  aria-label="Hue shift"
                  className="w-full studio-slider h-7"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#141418]">Saturation</span>
                  <span className="font-mono tabular-nums text-[#141418]">
                    {adj.hsl.saturation > 0 ? `+${adj.hsl.saturation}%` : `${adj.hsl.saturation}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={adj.hsl.saturation}
                  onChange={(e) =>
                    update(
                      { ...adj, hsl: { ...adj.hsl, saturation: Number(e.target.value) } },
                      false
                    )
                  }
                  onPointerUp={() => update(adj, true)}
                  aria-label="Saturation"
                  className="w-full studio-slider h-7"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#141418]">Lightness</span>
                  <span className="font-mono tabular-nums text-[#141418]">
                    {adj.hsl.lightness > 0 ? `+${adj.hsl.lightness}%` : `${adj.hsl.lightness}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={adj.hsl.lightness}
                  onChange={(e) =>
                    update(
                      { ...adj, hsl: { ...adj.hsl, lightness: Number(e.target.value) } },
                      false
                    )
                  }
                  onPointerUp={() => update(adj, true)}
                  aria-label="Lightness"
                  className="w-full studio-slider h-7"
                />
              </div>
            </div>
          )}

          {adj.type === 'levels' && (
            <div className="space-y-3">
              {/* Visual Levels Ramp */}
              <div
                className="h-4 rounded-lg border border-black/15"
                style={{
                  background: `linear-gradient(90deg, #000 ${Math.round(
                    adj.levels.blackPoint * 100
                  )}%, #808080 ${Math.round(
                    ((adj.levels.blackPoint + adj.levels.whitePoint) * 0.5) * 100
                  )}%, #fff ${Math.round(adj.levels.whitePoint * 100)}%)`,
                }}
              />

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#141418]">Shadows (Black Point)</span>
                  <span className="font-mono tabular-nums text-[#141418]">
                    {Math.round(adj.levels.blackPoint * 255)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={90}
                  value={Math.round(adj.levels.blackPoint * 100)}
                  onChange={(e) => {
                    const bp = Math.min(adj.levels.whitePoint - 0.05, Number(e.target.value) / 100);
                    update({ ...adj, levels: { ...adj.levels, blackPoint: bp } }, false);
                  }}
                  onPointerUp={() => update(adj, true)}
                  aria-label="Black point"
                  className="w-full studio-slider h-7"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#141418]">Midtones (Gamma)</span>
                  <span className="font-mono tabular-nums text-[#C84023]">
                    {adj.levels.midtones.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={280}
                  value={Math.round(adj.levels.midtones * 100)}
                  onChange={(e) =>
                    update(
                      { ...adj, levels: { ...adj.levels, midtones: Number(e.target.value) / 100 } },
                      false
                    )
                  }
                  onPointerUp={() => update(adj, true)}
                  aria-label="Midtones gamma"
                  className="w-full studio-slider h-7"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#141418]">Highlights (White Point)</span>
                  <span className="font-mono tabular-nums text-[#141418]">
                    {Math.round(adj.levels.whitePoint * 255)}
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={Math.round(adj.levels.whitePoint * 100)}
                  onChange={(e) => {
                    const wp = Math.max(adj.levels.blackPoint + 0.05, Number(e.target.value) / 100);
                    update({ ...adj, levels: { ...adj.levels, whitePoint: wp } }, false);
                  }}
                  onPointerUp={() => update(adj, true)}
                  aria-label="White point"
                  className="w-full studio-slider h-7"
                />
              </div>
            </div>
          )}

          {adj.type === 'gradient-map' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5">
                {ADJUSTMENT_GRADIENT_PRESETS.map((preset) => {
                  const active = adj.gradientMap.presetId === preset.id;
                  const stopsCss = (adj.gradientMap.reverse
                    ? [...preset.stops].reverse()
                    : preset.stops
                  ).join(', ');
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        update(
                          {
                            ...adj,
                            gradientMap: {
                              ...adj.gradientMap,
                              presetId: preset.id,
                              stops: [...preset.stops],
                            },
                          },
                          true
                        )
                      }
                      className={`p-2 rounded-xl border text-left transition ${
                        active
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/70'
                          : 'bg-[#F6F7F9] border-black/10 hover:border-black/25'
                      }`}
                    >
                      <div
                        className="h-3.5 w-full rounded-md mb-1.5 border border-black/15"
                        style={{ background: `linear-gradient(90deg, ${stopsCss})` }}
                      />
                      <div className="text-[11px] font-medium text-[#141418] truncate">
                        {preset.label}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-semibold text-[#141418]">Map Intensity</span>
                  <span className="font-mono tabular-nums text-[#C84023]">
                    {Math.round(adj.gradientMap.intensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={Math.round(adj.gradientMap.intensity * 100)}
                  onChange={(e) =>
                    update(
                      {
                        ...adj,
                        gradientMap: {
                          ...adj.gradientMap,
                          intensity: Number(e.target.value) / 100,
                        },
                      },
                      false
                    )
                  }
                  onPointerUp={() => update(adj, true)}
                  aria-label="Gradient map intensity"
                  className="w-full studio-slider h-7"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  update(
                    {
                      ...adj,
                      gradientMap: {
                        ...adj.gradientMap,
                        reverse: !adj.gradientMap.reverse,
                      },
                    },
                    true
                  )
                }
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#F3F4F6] hover:bg-black/[0.08] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-center gap-2 transition"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#E85D3F]" />
                <span>{adj.gradientMap.reverse ? 'Reversed Gradient' : 'Reverse Gradient'}</span>
              </button>
            </div>
          )}

          {/* Layer Strength + Clipping Mask Scope */}
          <div className="pt-3 border-t border-black/10 space-y-2.5">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-[#141418]">Layer Opacity</span>
                <span className="font-mono tabular-nums text-[#141418]">
                  {Math.round(layer.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(layer.opacity * 100)}
                onChange={(e) => onChangeOpacity(layer.id, Number(e.target.value) / 100, false)}
                onPointerUp={(e) =>
                  onChangeOpacity(layer.id, Number(e.currentTarget.value) / 100, true)
                }
                aria-label="Adjustment layer opacity"
                className="w-full studio-slider h-7"
              />
            </div>

            {canClip && (
              <button
                type="button"
                onClick={() => onToggleClip(layer.id)}
                aria-pressed={Boolean(layer.clipped)}
                className={`w-full min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between transition ${
                  layer.clipped
                    ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                    : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                }`}
              >
                <span>Clip to Layer Below</span>
                <span className="text-[11px] font-mono">
                  {layer.clipped ? 'Clipped' : 'All Below'}
                </span>
              </button>
            )}
          </div>
        </div>
      </motion.section>
    </AnimatedPopoverBackdrop>
  );
};
