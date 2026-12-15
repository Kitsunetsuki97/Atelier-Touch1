import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Droplet,
  Eraser,
  LayoutGrid,
  PaintBucket,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Waves,
  Wind,
  X,
} from 'lucide-react';
import {
  BLEND_SMOOTHING_CURVE_PRESETS,
  BLEND_TOOL_PRESETS,
  BlendSmoothingCurve,
  DEFAULT_BLEND_SMOOTHING_CURVE,
  ERASER_STYLE_PRESETS,
  MultiColorMode,
  MultiColorOrientation,
  TOOL_DESCRIPTIONS,
  ToolSettings,
  ToolType,
} from '../types/studio';
import {
  applyBlendSegment,
  computeRopeScreenPx,
  createBlendSession,
  createStrokeSession,
  finishStrokeTaper,
  renderStrokeSegment,
  stampInitialPoint,
} from '../utils/brushEngine';
import { clamp } from '../utils/color';
import { mixKubelkaMunkHex } from '../utils/kubelkaMunk';
import { evaluateSPenPressureCurve } from '../utils/sPenUtils';
import { MULTI_COLOR_PRESETS } from '../utils/storage';
import { BRUSH_ICONS } from './BrushLibraryPopover';

const KM_BLUE_YELLOW_SWATCHES = [0, 0.25, 0.5, 0.75, 1].map((t) =>
  mixKubelkaMunkHex('#1D4ED8', '#FACC15', t)
);
const RGB_BLUE_YELLOW_SWATCHES = ['#1D4ED8', '#556FA8', '#8B8D76', '#C3AC45', '#FACC15'];

const CURVE_SVG_W = 264;
const CURVE_SVG_H = 112;
const CURVE_PAD_L = 14;
const CURVE_PAD_R = 12;
const CURVE_PAD_T = 12;
const CURVE_PAD_B = 14;
const CURVE_PLOT_W = CURVE_SVG_W - CURVE_PAD_L - CURVE_PAD_R;
const CURVE_PLOT_H = CURVE_SVG_H - CURVE_PAD_T - CURVE_PAD_B;

function curveToSvgX(nx: number): number {
  return CURVE_PAD_L + clamp(nx, 0, 1) * CURVE_PLOT_W;
}

function curveToSvgY(ny: number): number {
  return CURVE_PAD_T + (1 - clamp(ny, 0, 1)) * CURVE_PLOT_H;
}

const SmudgeSmoothingCurveEditor: React.FC<{
  curve: BlendSmoothingCurve;
  onChange: (next: BlendSmoothingCurve) => void;
}> = ({ curve, onChange }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null);

  const c = curve ?? DEFAULT_BLEND_SMOOTHING_CURVE;

  const pts: string[] = [];
  const samples = 36;
  for (let i = 0; i <= samples; i++) {
    const xNorm = i / samples;
    const yNorm = evaluateSPenPressureCurve(xNorm, c);
    pts.push(`${i === 0 ? 'M' : 'L'} ${curveToSvgX(xNorm).toFixed(1)} ${curveToSvgY(yNorm).toFixed(1)}`);
  }
  const curvePathD = pts.join(' ');
  const fillPathD = `${curvePathD} L ${curveToSvgX(1).toFixed(1)} ${curveToSvgY(0).toFixed(1)} L ${curveToSvgX(0).toFixed(1)} ${curveToSvgY(0).toFixed(1)} Z`;

  const updateHandle = (handle: 'p1' | 'p2', clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * CURVE_SVG_W;
    const relY = ((clientY - rect.top) / Math.max(1, rect.height)) * CURVE_SVG_H;
    const nx = clamp((relX - CURVE_PAD_L) / CURVE_PLOT_W, 0.04, 0.96);
    const ny = clamp(1 - (relY - CURVE_PAD_T) / CURVE_PLOT_H, 0, 1);

    if (handle === 'p1') {
      onChange({ ...c, x1: Number(nx.toFixed(2)), y1: Number(ny.toFixed(2)) });
    } else {
      onChange({ ...c, x2: Number(nx.toFixed(2)), y2: Number(ny.toFixed(2)) });
    }
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * CURVE_SVG_W;
    const relY = ((e.clientY - rect.top) / Math.max(1, rect.height)) * CURVE_SVG_H;
    const d1 = Math.hypot(relX - curveToSvgX(c.x1), relY - curveToSvgY(c.y1));
    const d2 = Math.hypot(relX - curveToSvgX(c.x2), relY - curveToSvgY(c.y2));
    const nearest: 'p1' | 'p2' = d1 <= d2 ? 'p1' : 'p2';
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingHandle(nearest);
    updateHandle(nearest, e.clientX, e.clientY);
  };

  const isPresetActive = (preset: BlendSmoothingCurve) =>
    Math.abs(c.x1 - preset.x1) < 0.03 &&
    Math.abs(c.y1 - preset.y1) < 0.03 &&
    Math.abs(c.x2 - preset.x2) < 0.03 &&
    Math.abs(c.y2 - preset.y2) < 0.03;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-[#F4F4F6]">Smoothing Curve</div>
          <div className="text-[10.5px] text-[#9898A6]">
            Shape edge falloff &amp; blend transition feel
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_BLEND_SMOOTHING_CURVE })}
          title="Reset smoothing curve"
          className="min-h-[28px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[10.5px] text-[#9898A6] hover:text-[#F4F4F6] flex items-center gap-1 transition"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      <div className="rounded-xl bg-[#121215] border border-white/10 p-1">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${CURVE_SVG_W} ${CURVE_SVG_H}`}
          className="w-full h-[108px] block touch-none cursor-crosshair select-none"
          onPointerDown={handlePointerDown}
          onPointerMove={(e) => {
            if (!draggingHandle) return;
            e.stopPropagation();
            updateHandle(draggingHandle, e.clientX, e.clientY);
          }}
          onPointerUp={() => setDraggingHandle(null)}
          onPointerCancel={() => setDraggingHandle(null)}
          role="application"
          aria-label="Smudge smoothing curve editor"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((g) => (
            <React.Fragment key={g}>
              <line
                x1={curveToSvgX(g)}
                y1={CURVE_PAD_T}
                x2={curveToSvgX(g)}
                y2={CURVE_PAD_T + CURVE_PLOT_H}
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="1"
              />
              <line
                x1={CURVE_PAD_L}
                y1={curveToSvgY(g)}
                x2={CURVE_PAD_L + CURVE_PLOT_W}
                y2={curveToSvgY(g)}
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="1"
              />
            </React.Fragment>
          ))}

          <line
            x1={curveToSvgX(0)}
            y1={curveToSvgY(0)}
            x2={curveToSvgX(1)}
            y2={curveToSvgY(1)}
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          <path d={fillPathD} fill="rgba(232, 93, 63, 0.14)" />

          <line
            x1={curveToSvgX(0)}
            y1={curveToSvgY(0)}
            x2={curveToSvgX(c.x1)}
            y2={curveToSvgY(c.y1)}
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1"
          />
          <line
            x1={curveToSvgX(1)}
            y1={curveToSvgY(1)}
            x2={curveToSvgX(c.x2)}
            y2={curveToSvgY(c.y2)}
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1"
          />

          <path
            d={curvePathD}
            fill="none"
            stroke="#E85D3F"
            strokeWidth="2.25"
            strokeLinecap="round"
          />

          <circle
            cx={curveToSvgX(c.x1)}
            cy={curveToSvgY(c.y1)}
            r={draggingHandle === 'p1' ? 7.5 : 6}
            fill={draggingHandle === 'p1' ? '#E85D3F' : '#F4F4F6'}
            stroke="#121215"
            strokeWidth="1.8"
          />
          <circle
            cx={curveToSvgX(c.x2)}
            cy={curveToSvgY(c.y2)}
            r={draggingHandle === 'p2' ? 7.5 : 6}
            fill={draggingHandle === 'p2' ? '#E85D3F' : '#F4F4F6'}
            stroke="#121215"
            strokeWidth="1.8"
          />

          <text
            x={CURVE_PAD_L + 3}
            y={CURVE_PAD_T + 9}
            fill="rgba(255,255,255,0.42)"
            fontSize="8"
            fontFamily="monospace"
          >
            Blend
          </text>
          <text
            x={CURVE_PAD_L + CURVE_PLOT_W - 2}
            y={CURVE_PAD_T + CURVE_PLOT_H - 3}
            textAnchor="end"
            fill="rgba(255,255,255,0.42)"
            fontSize="8"
            fontFamily="monospace"
          >
            Edge → Core
          </text>
        </svg>
      </div>

      <div className="grid grid-cols-4 gap-1">
        {BLEND_SMOOTHING_CURVE_PRESETS.map((preset) => {
          const active = isPresetActive(preset.curve);
          return (
            <button
              key={preset.id}
              type="button"
              title={preset.desc}
              onClick={() => onChange({ ...preset.curve })}
              className={`min-h-[30px] px-1 rounded-lg border text-[10.5px] font-medium transition whitespace-nowrap ${
                active
                  ? 'bg-[#E85D3F]/22 border-[#E85D3F]/65 text-[#F4F4F6]'
                  : 'bg-[#121215] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface ToolDynamicsPopoverProps {
  open: boolean;
  onClose: () => void;
  activeTool: ToolType;
  customBrushName?: string | null;
  settings: ToolSettings;
  color: string;
  onSelectTool: (tool: ToolType) => void;
  onOpenBrushLibrary: () => void;
  onOpenBrushStudio?: () => void;
  onUpdateSettings: (partial: Partial<ToolSettings>) => void;
  onResetTool: () => void;
  onResetAllTools?: () => void;
}

const BRISTLE_SPREAD_TOOLS = new Set<ToolType>([
  'brush',
  'oil',
  'acrylic',
  'gouache',
  'paletteKnife',
  'hair',
  'fur',
  'foliage',
]);

const WET_PAINT_TOOLS = new Set<ToolType>([
  'brush',
  'oil',
  'acrylic',
  'gouache',
  'paletteKnife',
  'water',
  'ink',
  'marker',
]);

const MULTI_MODES: { id: MultiColorMode; label: string; desc: string }[] = [
  { id: 'gradient', label: 'Gradient', desc: 'Smoothly blends colors' },
  { id: 'ribbon', label: 'Ribbon', desc: 'Crisp solid color bands' },
  { id: 'cycle', label: 'Order Step', desc: 'Steps color along stroke' },
];

const MULTI_ORIENTATIONS: {
  id: MultiColorOrientation;
  label: string;
  sublabel: string;
}[] = [
  { id: 'horizontal', label: 'Horizontal', sublabel: 'Back to Back' },
  { id: 'vertical', label: 'Vertical', sublabel: 'Side to Side' },
];

function buildOrientationSwatchBg(
  colors: string[],
  orientation: MultiColorOrientation,
  hardBands: boolean
): string {
  const angle = orientation === 'horizontal' ? '90deg' : '180deg';
  if (!hardBands || colors.length < 2) {
    return `linear-gradient(${angle}, ${colors.join(', ')})`;
  }
  const n = colors.length;
  const stops = colors.flatMap((c, i) => {
    const start = ((i / n) * 100).toFixed(1);
    const end = (((i + 1) / n) * 100).toFixed(1);
    return [`${c} ${start}%`, `${c} ${end}%`];
  });
  return `linear-gradient(${angle}, ${stops.join(', ')})`;
}

function getToolIcon(tool: ToolType): React.ComponentType<{ className?: string }> {
  if (tool === 'blend') return Droplet;
  if (tool === 'eraser') return Eraser;
  if (tool === 'fill') return PaintBucket;
  return BRUSH_ICONS[tool];
}

function formatSize(size: number): string {
  return size < 10 ? `${size.toFixed(1)} px` : `${Math.round(size)} px`;
}

export const ToolDynamicsPopover: React.FC<ToolDynamicsPopoverProps> = ({
  open,
  onClose,
  activeTool,
  customBrushName,
  settings,
  color,
  onOpenBrushLibrary,
  onOpenBrushStudio,
  onUpdateSettings,
  onResetTool,
  onResetAllTools,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [extrasExpanded, setExtrasExpanded] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [selectedStopIdx, setSelectedStopIdx] = useState(0);

  const isFill = activeTool === 'fill';
  const isBlend = activeTool === 'blend';
  const isEraser = activeTool === 'eraser';
  const isAirbrush = activeTool === 'airbrush';
  const isDrawingBrush = !isFill && !isBlend && !isEraser;
  const supportsBristleSpread = BRISTLE_SPREAD_TOOLS.has(activeTool);
  const supportsWetness = WET_PAINT_TOOLS.has(activeTool);
  const supportsStrokeTaper = !isFill && !isBlend;

  const showPinnedStrokeViewer = !isFill;

  const multiColors =
    settings.multiColors && settings.multiColors.length >= 2
      ? settings.multiColors
      : MULTI_COLOR_PRESETS[0].colors;
  const safeStopIdx = Math.min(selectedStopIdx, multiColors.length - 1);
  const multiMode: MultiColorMode = settings.multiColorMode ?? 'gradient';
  const multiOrientation: MultiColorOrientation =
    settings.multiColorOrientation ?? (multiMode === 'ribbon' ? 'vertical' : 'horizontal');

  useEffect(() => {
    if (!open) {
      setConfirmResetAll(false);
    } else if (settings.multiColorEnabled) {
      setExtrasExpanded(true);
    }
  }, [open, settings.multiColorEnabled]);

  useEffect(() => {
    if (!open || !showPinnedStrokeViewer) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark checkerboard so Opacity & Eraser are visibly readable across the full range
    const tile = 8;
    for (let gy = 0; gy < h; gy += tile) {
      for (let gx = 0; gx < w; gx += tile) {
        const even = (gx / tile + gy / tile) % 2 === 0;
        ctx.fillStyle = even ? '#16161A' : '#1C1C22';
        ctx.fillRect(gx, gy, tile, tile);
      }
    }

    // Center horizon guide
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(16, h / 2);
    ctx.lineTo(w - 16, h / 2);
    ctx.stroke();

    const normalizedSize = Math.max(0, Math.min(1, settings.size / 500));
    const previewSize = Math.max(
      1,
      Math.min(48, 0.9 + Math.pow(normalizedSize, 0.55) * 45.5)
    );

    // Live Blend / Smudge Tool Preview
    if (isBlend) {
      const blendCanvas = document.createElement('canvas');
      blendCanvas.width = w;
      blendCanvas.height = h;
      const bctx = blendCanvas.getContext('2d', { willReadFrequently: true });
      if (!bctx) return;

      const leftColor =
        color.toUpperCase() === '#141418' || color.toUpperCase() === '#000000'
          ? '#E85D3F'
          : color;
      const rightColor = leftColor.toUpperCase() === '#38BDF8' ? '#F59E0B' : '#38BDF8';
      bctx.fillStyle = leftColor;
      bctx.fillRect(22, 12, w * 0.5 - 22, h - 24);
      bctx.fillStyle = rightColor;
      bctx.fillRect(w * 0.5, 12, w * 0.5 - 22, h - 24);

      const blendPreviewSettings: ToolSettings = {
        ...settings,
        size: Math.max(6, Math.min(48, previewSize * 1.15)),
        opacity: Math.max(0.05, settings.opacity),
      };

      const startX = w * 0.24;
      const endX = w * 0.8;
      const blendSession = createBlendSession(
        bctx,
        startX,
        h * 0.5,
        blendPreviewSettings,
        w,
        h,
        'off',
        'pen',
        0.16
      );
      const blendSteps = 28;
      for (let i = 1; i <= blendSteps; i++) {
        const t = i / blendSteps;
        const bx = startX + (endX - startX) * t;
        const by = h * 0.5 + Math.sin(t * Math.PI * 2) * (h * 0.14);
        const previewP = 0.14 + Math.pow(t, 0.9) * 0.84;
        applyBlendSegment(bctx, blendSession, bx, by, false, previewP, i * 16, 0.45);
      }

      ctx.drawImage(blendCanvas, 0, 0);
      return;
    }

    const scratch = document.createElement('canvas');
    scratch.width = w;
    scratch.height = h;
    const sctx = scratch.getContext('2d');
    if (!sctx) return;

    const previewColor =
      activeTool === 'eraser'
        ? '#F4F4F6'
        : color.toUpperCase() === '#141418'
        ? '#E6E6EE'
        : color;

    const smoothing = Math.max(0, Math.min(1, settings.smoothing ?? 0.35));
    const taper = Math.max(0, Math.min(1, settings.taper ?? 0.5));
    const streamline = Math.max(0, Math.min(1, settings.streamline ?? 0.25));
    const ropeStabilization = Math.max(0, Math.min(1, settings.ropeStabilization ?? 0));

    const previewSettings: ToolSettings = {
      ...settings,
      size: previewSize,
      opacity: Math.max(0.02, settings.opacity),
      streamline,
      ropeStabilization,
      smoothing,
      taper,
      multiColorEnabled: Boolean(settings.multiColorEnabled && isDrawingBrush),
      multiColorMode: multiMode,
      multiColorOrientation: multiOrientation,
      multiColors,
    };

    if (activeTool === 'speechBubble') {
      const singleSession = createStrokeSession(
        activeTool,
        previewColor,
        { ...previewSettings, size: Math.max(18, Math.min(34, previewSize)) },
        w * 0.5,
        h * 0.5,
        0.92,
        'pen',
        0,
        w,
        h,
        'off',
        404
      );
      stampInitialPoint(sctx, singleSession);
    } else {
      const startX = 28;
      const endX = w - 28;
      const steps = 64;

      const tremorAmp = Math.pow(1 - smoothing, 1.35) * (1 - streamline * 0.35);
      const computePreviewY = (t: number) => {
        if (activeTool === 'grass') return h * 0.78;
        const baseCurve = h * 0.5 + Math.sin(t * Math.PI * 2) * (h * 0.23);
        const handTremor =
          (Math.sin(t * Math.PI * 15) * 4.2 + Math.sin(t * Math.PI * 27 + 0.85) * 2.1) *
          Math.sin(t * Math.PI) *
          tremorAmp;
        return baseCurve + handTremor;
      };

      const computePreviewPressure = (t: number) => {
        const flatP = 0.86;
        const arch = Math.pow(Math.max(0, Math.sin(t * Math.PI)), 0.5 + taper * 1.25);
        const taperedP = 0.06 + arch * 0.94;
        return flatP * (1 - taper) + taperedP * taper;
      };

      const session = createStrokeSession(
        activeTool,
        previewColor,
        previewSettings,
        startX,
        computePreviewY(0),
        computePreviewPressure(0),
        'pen',
        0,
        w,
        h,
        'off',
        404,
        { viewportScale: 2.2 }
      );
      stampInitialPoint(sctx, session);

      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = startX + (endX - startX) * t;
        const y = computePreviewY(t);
        const pressure = computePreviewPressure(t);
        renderStrokeSegment(sctx, session, x, y, pressure, i * 32);
      }
      finishStrokeTaper(sctx, session);
    }

    if (activeTool === 'eraser') {
      const cell = 6;
      for (let cy = 0; cy < h; cy += cell) {
        for (let cx = 0; cx < w; cx += cell) {
          const even = (Math.floor(cx / cell) + Math.floor(cy / cell)) % 2 === 0;
          ctx.fillStyle = even ? '#26262E' : '#1A1A20';
          ctx.fillRect(cx, cy, cell, cell);
        }
      }

      const paintBand = document.createElement('canvas');
      paintBand.width = w;
      paintBand.height = h;
      const pctx = paintBand.getContext('2d');
      if (pctx) {
        const bandGrad = pctx.createLinearGradient(0, 0, w, 0);
        bandGrad.addColorStop(0, '#C85A40');
        bandGrad.addColorStop(0.5, '#D9A78B');
        bandGrad.addColorStop(1, '#6882A8');
        pctx.fillStyle = bandGrad;
        pctx.fillRect(14, 12, w - 28, h - 24);

        pctx.save();
        pctx.globalCompositeOperation = 'destination-out';
        pctx.globalAlpha = previewSettings.opacity;
        pctx.drawImage(scratch, 0, 0);
        pctx.restore();

        ctx.drawImage(paintBand, 0, 0);
      }
    } else {
      ctx.save();
      ctx.globalAlpha = previewSettings.opacity;
      ctx.drawImage(scratch, 0, 0);
      ctx.restore();
    }
  }, [
    open,
    showPinnedStrokeViewer,
    activeTool,
    isBlend,
    isDrawingBrush,
    settings,
    color,
    multiMode,
    multiOrientation,
    multiColors,
  ]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const activeInfo = TOOL_DESCRIPTIONS[activeTool];
  const ActiveIcon = getToolIcon(activeTool);

  const handleMoveStop = (dir: -1 | 1) => {
    const target = safeStopIdx + dir;
    if (target < 0 || target >= multiColors.length) return;
    const next = [...multiColors];
    const [item] = next.splice(safeStopIdx, 1);
    next.splice(target, 0, item);
    onUpdateSettings({ multiColors: next });
    setSelectedStopIdx(target);
  };

  const handleAddActiveStop = () => {
    if (multiColors.length >= 8) return;
    const next = [...multiColors, color];
    onUpdateSettings({ multiColors: next, multiColorEnabled: true });
    setSelectedStopIdx(next.length - 1);
  };

  const handleReplaceStopWithActive = () => {
    const next = [...multiColors];
    next[safeStopIdx] = color;
    onUpdateSettings({ multiColors: next });
  };

  const handleRemoveStop = () => {
    if (multiColors.length <= 2) return;
    const next = multiColors.filter((_, i) => i !== safeStopIdx);
    onUpdateSettings({ multiColors: next });
    setSelectedStopIdx(Math.max(0, safeStopIdx - 1));
  };

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2.5 sm:items-start sm:justify-end sm:p-4 sm:pt-16"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        className="w-full max-w-[356px] sm:w-[320px] rounded-2xl bg-[#1C1C21]/95 backdrop-blur-xl border border-white/12 shadow-2xl flex flex-col max-h-[56dvh] sm:max-h-[64dvh] overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-white/20" />
        </div>

        {/* Clean Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/8">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#E85D3F]/18 text-[#E85D3F] flex items-center justify-center shrink-0">
              <ActiveIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-[#F4F4F6] truncate">
                {isBlend
                  ? settings.blendModeType === 'watercolor'
                    ? 'Water Blend Settings'
                    : settings.blendModeType === 'soften'
                    ? 'Blur Settings'
                    : 'Smudge Settings'
                  : isEraser
                  ? `Eraser · ${
                      (
                        ERASER_STYLE_PRESETS.find(
                          (p) => p.id === (settings.eraserStyle ?? 'hard')
                        ) ?? ERASER_STYLE_PRESETS[0]
                      ).label
                    }`
                  : customBrushName
                  ? `${customBrushName} · Studio`
                  : `${activeInfo.label} Settings`}
              </h2>
              <p className="text-[11px] text-[#9898A6] truncate">{activeInfo.shortDesc}</p>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBrushLibrary();
              }}
              title="Open Brush Toolbox"
              className="min-h-[38px] px-2.5 rounded-xl text-xs font-medium text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/10 flex items-center gap-1 transition whitespace-nowrap"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[#E85D3F]" />
              <span>Brushes</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close brush settings"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#9898A6] hover:text-[#F4F4F6] hover:bg-white/10 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Live Stroke Preview */}
        {showPinnedStrokeViewer && (
          <div className="px-4 pt-2.5 pb-2 border-b border-white/8 bg-[#18181D] shrink-0">
            <div className="relative rounded-xl bg-[#121215] border border-white/10 overflow-hidden">
              <canvas
                ref={previewCanvasRef}
                width={340}
                height={88}
                className="w-full h-[74px] block"
              />
              <div className="pointer-events-none absolute top-1.5 right-2 px-1.5 py-0.5 rounded bg-black/55 text-[10px] font-mono tabular-nums text-[#C4C4D0]">
                {formatSize(settings.size)} · {Math.round(settings.opacity * 100)}%
              </div>
            </div>
          </div>
        )}

        <div className="overflow-y-auto px-4 py-3.5 space-y-4" style={{ touchAction: 'pan-y' }}>
          {/* Phase 4: Brush Shader Studio launcher for drawing brushes */}
          {isDrawingBrush && onOpenBrushStudio && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBrushStudio();
              }}
              className="w-full min-h-[46px] px-3 py-2 rounded-xl bg-[#E85D3F]/14 hover:bg-[#E85D3F]/22 border border-[#E85D3F]/45 flex items-center justify-between gap-2 text-left transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#E85D3F]/20 text-[#E85D3F] flex items-center justify-center shrink-0">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F4F4F6] truncate">
                    Open Brush Shader Studio
                  </div>
                  <div className="text-[10.5px] text-[#A8A8B6] truncate">
                    Live drawing pad, tip shape, grain, pigment &amp; .ABR packs
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#E85D3F] shrink-0" />
            </button>
          )}

          {/* Blend Tool Mode & Pressure Sensitivity */}
          {isBlend && (
            <div className="space-y-3">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#F4F4F6]">Blend Mode</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {BLEND_TOOL_PRESETS.map((m) => {
                    const active = (settings.blendModeType ?? 'smudge') === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onUpdateSettings({ blendModeType: m.id })}
                        className={`p-2.5 rounded-xl border text-left transition ${
                          active
                            ? 'bg-[#E85D3F]/18 border-[#E85D3F]/65 text-[#F4F4F6]'
                            : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#F4F4F6]">{m.label}</div>
                        <div className="text-[10px] text-[#9898A6] leading-snug mt-0.5">
                          {m.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2.5 border-t border-white/8 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#F4F4F6]">
                      Pressure Sensitivity
                    </div>
                    <div className="text-[10.5px] text-[#9898A6]">
                      {(settings.blendPressureEnabled ?? true)
                        ? 'Light touch blends softly · firm press deepens smear'
                        : 'Uniform blend strength regardless of press force'}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.blendPressureEnabled ?? true}
                    aria-label="Toggle smudge pressure sensitivity"
                    onClick={() =>
                      onUpdateSettings({
                        blendPressureEnabled: !(settings.blendPressureEnabled ?? true),
                      })
                    }
                    className={`relative shrink-0 w-10 h-5 rounded-full transition-colors duration-200 ${
                      (settings.blendPressureEnabled ?? true)
                        ? 'bg-[#E85D3F]'
                        : 'bg-white/15'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${
                        (settings.blendPressureEnabled ?? true) ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {(settings.blendPressureEnabled ?? true) && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-medium text-[#C4C4D0]">
                        Pressure Depth
                      </span>
                      <span className="text-xs font-mono tabular-nums text-[#E85D3F] font-semibold">
                        {Math.round((settings.blendPressure ?? 0.85) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round((settings.blendPressure ?? 0.85) * 100)}
                      onChange={(e) =>
                        onUpdateSettings({ blendPressure: Number(e.target.value) / 100 })
                      }
                      aria-label="Blend pressure sensitivity depth"
                      className="w-full studio-slider h-7"
                    />
                  </div>
                )}
              </div>

              <div className="pt-2.5 border-t border-white/8 space-y-2.5">
                <SmudgeSmoothingCurveEditor
                  curve={settings.blendSmoothingCurve ?? DEFAULT_BLEND_SMOOTHING_CURVE}
                  onChange={(blendSmoothingCurve) => onUpdateSettings({ blendSmoothingCurve })}
                />

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <div>
                      <div className="text-[11px] font-medium text-[#C4C4D0]">
                        Stroke Smoothing
                      </div>
                      <div className="text-[10px] text-[#9898A6]">
                        Softens hand jitter &amp; pressure transitions while smudging
                      </div>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#E85D3F] font-semibold">
                      {Math.round((settings.smoothing ?? 0.25) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((settings.smoothing ?? 0.25) * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ smoothing: Number(e.target.value) / 100 })
                    }
                    aria-label="Smudge stroke smoothing"
                    className="w-full studio-slider h-7"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Eraser Type Selector */}
          {isEraser && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#F4F4F6]">Eraser Type</div>
              <div className="grid grid-cols-2 gap-1.5">
                {ERASER_STYLE_PRESETS.map((preset) => {
                  const active = (settings.eraserStyle ?? 'hard') === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onUpdateSettings({ eraserStyle: preset.id })}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        active
                          ? 'bg-[#E85D3F]/18 border-[#E85D3F]/65 text-[#F4F4F6]'
                          : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#F4F4F6]">{preset.label}</div>
                      <div className="text-[10px] text-[#9898A6] leading-snug mt-0.5">
                        {preset.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Fill Edge Tolerance */}
          {isFill && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-[#F4F4F6]">Edge Tolerance</span>
                  <p className="text-[10.5px] text-[#9898A6]">
                    Higher values close soft anti-aliased gaps around line art
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-[#E85D3F] font-semibold">
                  {Math.round(settings.fillTolerance ?? 38)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={120}
                step={2}
                value={Math.round(settings.fillTolerance ?? 38)}
                onChange={(e) => onUpdateSettings({ fillTolerance: Number(e.target.value) })}
                aria-label="Fill edge tolerance"
                className="w-full studio-slider h-7"
              />
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: 'Strict', val: 14 },
                  { label: 'Balanced', val: 38 },
                  { label: 'Loose', val: 76 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onUpdateSettings({ fillTolerance: preset.val })}
                    className={`py-1.5 rounded-lg text-[11px] font-medium border transition ${
                      Math.abs((settings.fillTolerance ?? 38) - preset.val) <= 4
                        ? 'bg-[#E85D3F]/20 border-[#E85D3F]/55 text-[#F4F4F6]'
                        : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Core Stroke Feel (only shown for tools that draw continuous strokes) */}
          {!isFill && !isBlend && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#E85D3F]" />
                <span className="text-xs font-semibold text-[#F4F4F6]">Stroke Feel</span>
              </div>

              {isAirbrush && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#F4F4F6]">Spray Spread</span>
                    <span className="text-xs font-mono tabular-nums text-[#E85D3F]">
                      {Math.round(settings.nozzleSpread * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={Math.round(settings.nozzleSpread * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ nozzleSpread: Number(e.target.value) / 100 })
                    }
                    aria-label="Airbrush nozzle spray spread"
                    className="w-full studio-slider h-7"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#F4F4F6]">Smoothing</span>
                    <span className="text-xs font-mono tabular-nums text-[#E85D3F]">
                      {Math.round((settings.smoothing ?? 0.35) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((settings.smoothing ?? 0.35) * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ smoothing: Number(e.target.value) / 100 })
                    }
                    aria-label="Line curve smoothing"
                    className="w-full studio-slider h-7"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-semibold text-[#F4F4F6]">StreamLine</span>
                    <span className="text-xs font-mono tabular-nums text-[#E85D3F]">
                      {Math.round(settings.streamline * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settings.streamline * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ streamline: Number(e.target.value) / 100 })
                    }
                    aria-label="StreamLine stabilization"
                    className="w-full studio-slider h-7"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-[#F4F4F6]">Rope Stabilization</span>
                  <span className="text-xs font-mono tabular-nums text-[#E85D3F]">
                    {computeRopeScreenPx(settings.ropeStabilization ?? 0) > 0
                      ? `${Math.round((settings.ropeStabilization ?? 0) * 100)}% · ${computeRopeScreenPx(
                          settings.ropeStabilization ?? 0
                        )}px`
                      : 'Off'}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round((settings.ropeStabilization ?? 0) * 100)}
                  onChange={(e) =>
                    onUpdateSettings({ ropeStabilization: Number(e.target.value) / 100 })
                  }
                  aria-label="Rope pull-string stabilization"
                  className="w-full studio-slider h-7"
                />
              </div>

              {supportsStrokeTaper && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-[#F4F4F6]">Taper</span>
                      <span className="text-xs font-mono tabular-nums text-[#F4F4F6]">
                        {Math.round(settings.taper * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(settings.taper * 100)}
                      onChange={(e) =>
                        onUpdateSettings({ taper: Number(e.target.value) / 100 })
                      }
                      aria-label="Writing taper"
                      className="w-full studio-slider h-7"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-[#F4F4F6]">Thinness</span>
                      <span className="text-xs font-mono tabular-nums text-[#F4F4F6]">
                        {Math.round(settings.thinness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(settings.thinness * 100)}
                      onChange={(e) =>
                        onUpdateSettings({ thinness: Number(e.target.value) / 100 })
                      }
                      aria-label="Stroke thinness"
                      className="w-full studio-slider h-7"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Paint & Bristle Dynamics (ONLY shown on paint / bristle / liquid brushes) */}
          {(supportsBristleSpread || supportsWetness) && (
            <div className="pt-3 border-t border-white/8 space-y-3">
              {supportsBristleSpread && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5">
                      <Waves className="w-3.5 h-3.5 text-[#E85D3F]" />
                      <span className="text-xs font-semibold text-[#F4F4F6]">
                        Bristle Spread
                      </span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#E85D3F]">
                      {Math.round((settings.bristleSpread ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((settings.bristleSpread ?? 0) * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ bristleSpread: Number(e.target.value) / 100 })
                    }
                    aria-label="Bristle spread"
                    className="w-full studio-slider h-7"
                  />
                </div>
              )}

              {supportsWetness && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5">
                      {(settings.wetness ?? 0) < 0.2 ? (
                        <Wind className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <Droplet className="w-3.5 h-3.5 text-sky-400" />
                      )}
                      <span className="text-xs font-semibold text-[#F4F4F6]">Paint Wetness</span>
                    </div>
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold ${
                        (settings.wetness ?? 0) < 0.2 ? 'text-amber-300' : 'text-sky-300'
                      }`}
                    >
                      {(settings.wetness ?? 0) < 0.2
                        ? 'Dry'
                        : `${Math.round((settings.wetness ?? 0) * 100)}% Wet`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((settings.wetness ?? 0) * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ wetness: Number(e.target.value) / 100 })
                    }
                    aria-label="Paint wetness from dry to wet"
                    className="w-full studio-slider h-7"
                  />
                  <div className="grid grid-cols-3 gap-1.5 mt-1">
                    {[
                      { label: 'Dry', val: 0 },
                      { label: 'Damp', val: 0.45 },
                      { label: 'Wet', val: 0.85 },
                    ].map((preset) => {
                      const active = Math.abs((settings.wetness ?? 0) - preset.val) <= 0.12;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => onUpdateSettings({ wetness: preset.val })}
                          className={`py-1.5 rounded-lg text-[11px] font-medium border transition ${
                            active
                              ? preset.val === 0
                                ? 'bg-amber-500/20 border-amber-400/60 text-amber-100'
                                : 'bg-sky-500/20 border-sky-400/60 text-sky-100'
                              : 'bg-white/[0.03] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Kubelka-Munk Physically-Based Pigment Mixing Toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.pigmentMixing ?? true}
                    onClick={() =>
                      onUpdateSettings({ pigmentMixing: !(settings.pigmentMixing ?? true) })
                    }
                    className="mt-2.5 w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#121215] border border-white/8 hover:border-white/15 flex items-center justify-between gap-2.5 text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F4F4F6]">
                        True Pigment Mixing
                      </div>
                      <div className="text-[10.5px] text-[#9898A6] leading-snug">
                        {(settings.pigmentMixing ?? true)
                          ? 'Spectral Kubelka-Munk · Blue + Yellow = Green'
                          : 'Standard digital RGB mixing'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div
                        className="flex h-3.5 w-14 rounded overflow-hidden border border-white/15"
                        aria-hidden="true"
                      >
                        {((settings.pigmentMixing ?? true)
                          ? KM_BLUE_YELLOW_SWATCHES
                          : RGB_BLUE_YELLOW_SWATCHES
                        ).map((hex, idx) => (
                          <span
                            key={idx}
                            className="flex-1 h-full"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <span
                        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                          (settings.pigmentMixing ?? true) ? 'bg-[#E85D3F]' : 'bg-white/15'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                            (settings.pigmentMixing ?? true) ? 'translate-x-[18px]' : 'translate-x-[3px]'
                          }`}
                        />
                      </span>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Collapsible Color & Texture Dynamics (keeps main view clean and simple) */}
          {isDrawingBrush && (
            <div className="pt-3 border-t border-white/8">
              <button
                type="button"
                onClick={() => setExtrasExpanded((prev) => !prev)}
                aria-expanded={extrasExpanded}
                className="w-full min-h-[40px] px-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/8 flex items-center justify-between gap-2 text-left transition"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-[#F4F4F6]">
                  <Palette className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Color &amp; Texture Dynamics</span>
                </span>
                <span className="flex items-center gap-1.5 text-[10.5px] text-[#9898A6]">
                  {settings.multiColorEnabled && (
                    <span className="font-mono text-[#F4A236]">Multi On</span>
                  )}
                  {extrasExpanded ? (
                    <ChevronDown className="w-4 h-4 text-[#F4F4F6]" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#F4F4F6]" />
                  )}
                </span>
              </button>

              {extrasExpanded && (
                <div className="mt-3 space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-medium text-[#F4F4F6]">Texture Jitter</span>
                        <span className="text-xs font-mono tabular-nums text-[#E85D3F]">
                          {Math.round((settings.scatterRandomness ?? 0.25) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((settings.scatterRandomness ?? 0.25) * 100)}
                        onChange={(e) =>
                          onUpdateSettings({ scatterRandomness: Number(e.target.value) / 100 })
                        }
                        aria-label="Texture and organic jitter"
                        className="w-full studio-slider h-7"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-medium text-[#F4F4F6]">Hue Shift</span>
                        <span className="text-xs font-mono tabular-nums text-[#F4F4F6]">
                          {Math.round((settings.colorRandomness ?? 0.1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((settings.colorRandomness ?? 0.1) * 100)}
                        onChange={(e) =>
                          onUpdateSettings({ colorRandomness: Number(e.target.value) / 100 })
                        }
                        aria-label="Hue and gradient variation"
                        className="w-full studio-slider h-7"
                      />
                    </div>
                  </div>

                  {/* Multi-Color / Rainbow Paint */}
                  <div className="pt-2.5 border-t border-white/8 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-[#F4F4F6]">
                          Multi-Color Paint
                        </div>
                        <div className="text-[10.5px] text-[#9898A6]">
                          Paint multiple colors along each stroke
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({ multiColorEnabled: !settings.multiColorEnabled })
                        }
                        aria-pressed={settings.multiColorEnabled}
                        className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition ${
                          settings.multiColorEnabled
                            ? 'bg-[#E85D3F] text-white'
                            : 'bg-white/[0.06] text-[#9898A6] hover:text-[#F4F4F6]'
                        }`}
                      >
                        {settings.multiColorEnabled ? 'On' : 'Off'}
                      </button>
                    </div>

                    {settings.multiColorEnabled && (
                      <div className="space-y-3 rounded-xl bg-white/[0.03] border border-white/8 p-2.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          {MULTI_ORIENTATIONS.map((opt) => {
                            const active = multiOrientation === opt.id;
                            const swatchBg = buildOrientationSwatchBg(
                              multiColors,
                              opt.id,
                              multiMode !== 'gradient'
                            );
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  onUpdateSettings({ multiColorOrientation: opt.id })
                                }
                                className={`min-h-[44px] px-2 py-1.5 rounded-xl border text-left flex items-center gap-2 transition ${
                                  active
                                    ? 'bg-[#E85D3F]/18 border-[#E85D3F] text-[#F4F4F6]'
                                    : 'bg-[#121215] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
                                }`}
                              >
                                <span
                                  className="w-7 h-4 rounded-md border border-white/20 shrink-0"
                                  style={{ background: swatchBg }}
                                  aria-hidden="true"
                                />
                                <span className="min-w-0 leading-tight">
                                  <span className="block text-[11px] font-semibold text-[#F4F4F6] whitespace-nowrap">
                                    {opt.label}
                                  </span>
                                  <span className="block text-[9.5px] text-[#9898A6] whitespace-nowrap">
                                    {opt.sublabel}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#121215]">
                          {MULTI_MODES.map((m) => {
                            const active = multiMode === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => onUpdateSettings({ multiColorMode: m.id })}
                                title={m.desc}
                                className={`min-h-[32px] px-1.5 rounded-md text-[11px] font-medium transition whitespace-nowrap ${
                                  active
                                    ? 'bg-[#E85D3F] text-white'
                                    : 'text-[#9898A6] hover:text-[#F4F4F6]'
                                }`}
                              >
                                {m.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                          {MULTI_COLOR_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                onUpdateSettings({ multiColors: [...preset.colors] });
                                setSelectedStopIdx(0);
                              }}
                              className="min-h-[30px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 border border-white/8 flex items-center gap-1.5 shrink-0 transition"
                            >
                              <span
                                className="w-5 h-2.5 rounded-sm shrink-0"
                                style={{
                                  background: `linear-gradient(90deg, ${preset.colors.join(', ')})`,
                                }}
                              />
                              <span className="text-[11px] text-[#F4F4F6]">{preset.label}</span>
                            </button>
                          ))}
                        </div>

                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {multiColors.map((hex, idx) => {
                              const isSel = idx === safeStopIdx;
                              return (
                                <button
                                  key={`${hex}-${idx}`}
                                  type="button"
                                  onClick={() => setSelectedStopIdx(idx)}
                                  className={`relative w-7 h-7 rounded-lg border-2 transition ${
                                    isSel
                                      ? 'border-white scale-105 shadow-md'
                                      : 'border-white/25 hover:border-white/60'
                                  }`}
                                  style={{ backgroundColor: hex }}
                                  aria-label={`Color ${idx + 1}: ${hex}`}
                                />
                              );
                            })}
                            {multiColors.length < 8 && (
                              <button
                                type="button"
                                onClick={handleAddActiveStop}
                                title="Add current color"
                                className="w-7 h-7 rounded-lg border border-dashed border-white/25 hover:border-[#E85D3F] text-[#9898A6] hover:text-[#F4F4F6] flex items-center justify-center transition"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 mt-2">
                            <button
                              type="button"
                              onClick={() => handleMoveStop(-1)}
                              disabled={safeStopIdx === 0}
                              aria-label="Move color earlier"
                              className="min-h-[34px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 disabled:opacity-30 text-[#F4F4F6] flex items-center"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStop(1)}
                              disabled={safeStopIdx >= multiColors.length - 1}
                              aria-label="Move color later"
                              className="min-h-[34px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 disabled:opacity-30 text-[#F4F4F6] flex items-center"
                            >
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={handleReplaceStopWithActive}
                              className="flex-1 min-h-[34px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[#F4F4F6] text-[11px] font-medium flex items-center justify-center gap-1.5"
                            >
                              <span
                                className="w-3 h-3 rounded-full border border-white/40"
                                style={{ backgroundColor: color }}
                              />
                              <span>Set #{safeStopIdx + 1}</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleRemoveStop}
                              disabled={multiColors.length <= 2}
                              aria-label="Remove color"
                              className="min-h-[34px] px-2 rounded-lg bg-white/[0.05] hover:bg-[#E85D3F]/20 disabled:opacity-30 text-[#9898A6] hover:text-[#E85D3F] flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Simple Reset Footer */}
        <div className="px-4 py-2.5 border-t border-white/8 bg-[#18181D] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onResetTool();
              setConfirmResetAll(false);
            }}
            className="flex-1 min-h-[38px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#F4F4F6] flex items-center justify-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#E85D3F]" />
            <span>Reset {activeInfo.label}</span>
          </button>

          {onResetAllTools && (
            <button
              type="button"
              onClick={() => {
                if (!confirmResetAll) {
                  setConfirmResetAll(true);
                  return;
                }
                onResetAllTools();
                setConfirmResetAll(false);
              }}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium transition whitespace-nowrap ${
                confirmResetAll
                  ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                  : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/10 text-[#9898A6] hover:text-[#F4F4F6]'
              }`}
            >
              {confirmResetAll ? 'Confirm Reset All' : 'Reset All'}
            </button>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
