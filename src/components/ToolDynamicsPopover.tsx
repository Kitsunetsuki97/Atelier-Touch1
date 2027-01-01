import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Droplet,
  Eraser,
  LayoutGrid,
  PaintBucket,
  Plus,
  RotateCcw,
  Save,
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
  DEFAULT_BRUSH_SHADER_PARAMS,
  ERASER_STYLE_PRESETS,
  MultiColorMode,
  MultiColorOrientation,
  TOOL_DESCRIPTIONS,
  ToolSettings,
  ToolType,
  getEffectiveMixSpeed,
  getMixSpeedLabel,
} from '../types/studio';
import {
  applyBlendSegment,
  computeRopeScreenPx,
  createBlendSession,
  createStrokeSession,
  finishStrokeTaper,
  preloadCustomBrushTip,
  renderStrokeSegment,
  stampInitialPoint,
} from '../utils/brushEngine';
import { clamp } from '../utils/color';
import { mixKubelkaMunkHex } from '../utils/kubelkaMunk';
import { evaluateSPenPressureCurve } from '../utils/sPenUtils';
import { MULTI_COLOR_PRESETS } from '../utils/storage';
import { ARTIST_MODE_PROFILES, ArtistModeProfile } from '../utils/artistModes';
import {
  QUICK_BRUSH_SIZES,
  STROKE_FEEL_PRESETS,
  isStrokeFeelPresetActive,
  mergeShaderParams,
} from '../utils/brushDynamicsPresets';
import { BRUSH_ICONS } from './brushLibrary/ToolSilhouettes';

const KM_BLUE_YELLOW_SWATCHES = [0, 0.25, 0.5, 0.75, 1].map((t) =>
  mixKubelkaMunkHex('#1D4ED8', '#FACC15', t)
);
const RGB_BLUE_YELLOW_SWATCHES = ['#1D4ED8', '#556FA8', '#8B8D76', '#C3AC45', '#FACC15'];

let dynamicsBlendScratch: HTMLCanvasElement | null = null;
let dynamicsStrokeScratch: HTMLCanvasElement | null = null;
let dynamicsEraserScratch: HTMLCanvasElement | null = null;
function ensureDynamicsCanvas(
  current: HTMLCanvasElement | null,
  w: number,
  h: number
): HTMLCanvasElement {
  const canvas = current ?? document.createElement('canvas');
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return canvas;
}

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
          <div className="text-xs font-semibold text-[#141418]">Smoothing Curve</div>
          <div className="text-[10.5px] text-[#52525E]">
            Shape edge falloff &amp; blend transition feel
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_BLEND_SMOOTHING_CURVE })}
          title="Reset smoothing curve"
          className="min-h-[28px] px-2 rounded-lg bg-black/[0.04] hover:bg-black/[0.08] text-[10.5px] text-[#52525E] hover:text-[#141418] flex items-center gap-1 transition"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      <div className="rounded-xl bg-[#F3F4F6] border border-black/10 p-1">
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
                stroke="rgba(20,20,24,0.08)"
                strokeWidth="1"
              />
              <line
                x1={CURVE_PAD_L}
                y1={curveToSvgY(g)}
                x2={CURVE_PAD_L + CURVE_PLOT_W}
                y2={curveToSvgY(g)}
                stroke="rgba(20,20,24,0.08)"
                strokeWidth="1"
              />
            </React.Fragment>
          ))}

          <line
            x1={curveToSvgX(0)}
            y1={curveToSvgY(0)}
            x2={curveToSvgX(1)}
            y2={curveToSvgY(1)}
            stroke="rgba(20,20,24,0.2)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          <path d={fillPathD} fill="rgba(232, 93, 63, 0.14)" />

          <line
            x1={curveToSvgX(0)}
            y1={curveToSvgY(0)}
            x2={curveToSvgX(c.x1)}
            y2={curveToSvgY(c.y1)}
            stroke="var(--studio-glyph-stroke-muted)"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <line
            x1={curveToSvgX(1)}
            y1={curveToSvgY(1)}
            x2={curveToSvgX(c.x2)}
            y2={curveToSvgY(c.y2)}
            stroke="var(--studio-glyph-stroke-muted)"
            strokeOpacity="0.45"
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
            fill={draggingHandle === 'p1' ? '#E85D3F' : 'var(--surface)'}
            stroke="var(--ink)"
            strokeWidth="1.8"
          />
          <circle
            cx={curveToSvgX(c.x2)}
            cy={curveToSvgY(c.y2)}
            r={draggingHandle === 'p2' ? 7.5 : 6}
            fill={draggingHandle === 'p2' ? '#E85D3F' : 'var(--surface)'}
            stroke="var(--ink)"
            strokeWidth="1.8"
          />

          <text
            x={CURVE_PAD_L + 3}
            y={CURVE_PAD_T + 9}
            fill="var(--studio-glyph-stroke-muted)"
            fontSize="8"
            fontFamily="monospace"
          >
            Blend
          </text>
          <text
            x={CURVE_PAD_L + CURVE_PLOT_W - 2}
            y={CURVE_PAD_T + CURVE_PLOT_H - 3}
            textAnchor="end"
            fill="var(--studio-glyph-stroke-muted)"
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
                  ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                  : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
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
  modeProfile?: ArtistModeProfile;
  activeTool: ToolType;
  customBrushName?: string | null;
  settings: ToolSettings;
  color: string;
  onSelectTool: (tool: ToolType) => void;
  onOpenBrushLibrary: () => void;
  onOpenBrushStudio?: () => void;
  onSaveAsPreset?: (name: string, nextSettings: ToolSettings) => void;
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

function sizeToSliderPos(size: number): number {
  const norm = clamp((size - 1) / 499, 0, 1);
  return Math.round(Math.pow(norm, 1 / 2.2) * 1000);
}

function sliderPosToSize(pos: number): number {
  const norm = clamp(pos / 1000, 0, 1);
  const raw = 1 + Math.pow(norm, 2.2) * 499;
  return raw < 10 ? Number(raw.toFixed(1)) : Math.round(raw);
}

function paintCheckerboard(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const tile = 7;
  for (let gy = 0; gy < h; gy += tile) {
    for (let gx = 0; gx < w; gx += tile) {
      const even = (Math.floor(gx / tile) + Math.floor(gy / tile)) % 2 === 0;
      ctx.fillStyle = even ? '#F6F7F9' : '#EAECEF';
      ctx.fillRect(gx, gy, tile, tile);
    }
  }
  ctx.strokeStyle = 'rgba(20,20,24,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(14, Math.round(h * 0.5) + 0.5);
  ctx.lineTo(w - 14, Math.round(h * 0.5) + 0.5);
  ctx.stroke();
}

export const ToolDynamicsPopover: React.FC<ToolDynamicsPopoverProps> = ({
  open,
  onClose,
  modeProfile = ARTIST_MODE_PROFILES.pro,
  activeTool,
  customBrushName,
  settings,
  color,
  onOpenBrushLibrary,
  onOpenBrushStudio,
  onSaveAsPreset,
  onUpdateSettings,
  onResetTool,
  onResetAllTools,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const padCommittedRef = useRef<HTMLCanvasElement | null>(null);
  const padLiveStrokeRef = useRef<HTMLCanvasElement | null>(null);
  const padSessionRef = useRef<ReturnType<typeof createStrokeSession> | null>(null);
  const padPointerIdRef = useRef<number | null>(null);
  const [padHasUserStrokes, setPadHasUserStrokes] = useState(false);
  const [previewDims, setPreviewDims] = useState<{ w: number; h: number; dpr: number }>(() => ({
    w: 308,
    h: 84,
    dpr: typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1,
  }));
  const [tipAssetTick, setTipAssetTick] = useState(0);
  const [brushTab, setBrushTab] = useState<'stroke' | 'paint' | 'color'>('stroke');
  const [blendTab, setBlendTab] = useState<'mode' | 'curve'>('mode');
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [selectedStopIdx, setSelectedStopIdx] = useState(0);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [savedFlash, setSavedFlash] = useState(false);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-40' });

  const isFill = activeTool === 'fill';
  const isBlend = activeTool === 'blend';
  const isEraser = activeTool === 'eraser';
  const isAirbrush = activeTool === 'airbrush';
  const isDrawingBrush = !isFill && !isBlend && !isEraser;
  const supportsBristleSpread = BRISTLE_SPREAD_TOOLS.has(activeTool);
  const supportsWetness = WET_PAINT_TOOLS.has(activeTool);
  const hasPaintTab = isDrawingBrush;
  const canMixTab = hasPaintTab && modeProfile.showMixTab;
  const canColorTab =
    isDrawingBrush && (modeProfile.showScatterRandomness || modeProfile.showMultiColorTab);
  const totalBrushTabs = 1 + (canMixTab ? 1 : 0) + (canColorTab ? 1 : 0);
  const effectiveMixSpeed = getEffectiveMixSpeed(settings);
  const isBlendingBrush = effectiveMixSpeed > 0.05;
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
      setSaveOpen(false);
      setPadHasUserStrokes(false);
      padSessionRef.current = null;
      padPointerIdRef.current = null;
    } else if (
      (brushTab === 'paint' && !canMixTab) ||
      (brushTab === 'color' && !canColorTab)
    ) {
      setBrushTab('stroke');
    }
    if (!modeProfile.showBlendCurveTab && blendTab === 'curve') {
      setBlendTab('mode');
    }
  }, [open, brushTab, canMixTab, canColorTab, modeProfile.showBlendCurveTab, blendTab]);

  useEffect(() => {
    setPadHasUserStrokes(false);
    padSessionRef.current = null;
    padPointerIdRef.current = null;
  }, [activeTool]);

  useEffect(() => {
    if (!savedFlash) return;
    const t = window.setTimeout(() => setSavedFlash(false), 1800);
    return () => window.clearTimeout(t);
  }, [savedFlash]);

  // Keep preview canvas backing dimensions matched 1:1 to its CSS box (no vertical squashing, crisp Retina DPR)
  useLayoutEffect(() => {
    if (!open || !showPinnedStrokeViewer) return;
    const box = previewBoxRef.current;
    if (!box) return;
    const syncDims = () => {
      const rect = box.getBoundingClientRect();
      const w = Math.max(160, Math.round(rect.width));
      const h = Math.max(48, Math.round(rect.height));
      const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
      setPreviewDims((prev) =>
        prev.w === w && prev.h === h && prev.dpr === dpr ? prev : { w, h, dpr }
      );
    };
    syncDims();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncDims);
    ro.observe(box);
    return () => ro.disconnect();
  }, [open, showPinnedStrokeViewer]);

  // Preload custom .ABR / photo tip & dual-tip bitmaps so custom brushes never preview blank
  const tipImageUrl = settings.shaderParams?.tipImageDataUrl;
  const dualTipImageUrl = settings.shaderParams?.dualTipImageDataUrl;
  useEffect(() => {
    if (!open || !showPinnedStrokeViewer) return;
    let alive = true;
    const bump = () => {
      if (alive) setTipAssetTick((n) => n + 1);
    };
    if (tipImageUrl) preloadCustomBrushTip(tipImageUrl, bump);
    if (dualTipImageUrl) preloadCustomBrushTip(dualTipImageUrl, bump);
    return () => {
      alive = false;
    };
  }, [open, showPinnedStrokeViewer, tipImageUrl, dualTipImageUrl]);

  useLayoutEffect(() => {
    if (!open || !showPinnedStrokeViewer || padHasUserStrokes) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { w, h, dpr } = previewDims;
    const bw = Math.max(1, Math.round(w * dpr));
    const bh = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, w, h);

    paintCheckerboard(ctx, w, h);

    const previewSize =
      settings.size <= 4
        ? Math.max(1.2, settings.size * 0.95)
        : Math.max(3.6, Math.min(36, 3.8 + Math.pow((settings.size - 4) / 496, 0.56) * 33.5));

    // Live Blend / Smudge Tool Preview (runs at 1× logical CSS coordinates for authentic brush physics)
    if (isBlend) {
      const blendCanvas = (dynamicsBlendScratch = ensureDynamicsCanvas(dynamicsBlendScratch, w, h));
      const bctx = blendCanvas.getContext('2d', { willReadFrequently: true });
      if (!bctx) {
        ctx.restore();
        return;
      }
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, w, h);

      const leftUpper = color.toUpperCase();
      const leftColor =
        leftUpper === '#FFFFFF' || leftUpper === '#F4F4F6' || leftUpper === '#ECEEF2'
          ? '#E85D3F'
          : color;
      const rightColor = leftColor.toUpperCase() === '#38BDF8' ? '#F59E0B' : '#38BDF8';
      const padX = 12;
      const padY = 7;
      const boxW = w - padX * 2;
      const boxH = h - padY * 2;

      bctx.save();
      bctx.beginPath();
      bctx.roundRect(padX, padY, boxW, boxH, 9);
      bctx.clip();
      bctx.fillStyle = leftColor;
      bctx.fillRect(padX, padY, boxW * 0.5, boxH);
      bctx.fillStyle = rightColor;
      bctx.fillRect(padX + boxW * 0.5, padY, boxW * 0.5, boxH);

      const mode = settings.blendModeType ?? 'smudge';
      const blendPreviewSettings: ToolSettings = {
        ...settings,
        size: Math.max(12, Math.min(36, previewSize * 1.15)),
        opacity: Math.max(0.18, settings.opacity),
      };

      if (mode === 'soften') {
        const seamX = w * 0.5;
        const blurSession = createBlendSession(
          bctx,
          seamX,
          padY + 4,
          blendPreviewSettings,
          w,
          h,
          'off',
          'pen',
          0.9
        );
        for (let pass = 0; pass < 3; pass++) {
          const offset = (pass - 1) * Math.min(9, blendPreviewSettings.size * 0.28);
          blurSession.lastX = seamX + offset;
          blurSession.lastY = padY + 4;
          for (let i = 1; i <= 20; i++) {
            const t = i / 20;
            const bx = seamX + offset + Math.sin(t * Math.PI * 2) * 4.5;
            const by = padY + 4 + t * (boxH - 8);
            const p =
              settings.blendPressureEnabled === false ? 0.9 : 0.45 + Math.sin(t * Math.PI) * 0.5;
            applyBlendSegment(bctx, blurSession, bx, by, false, p, pass * 400 + i * 16, 0);
          }
        }
      } else {
        const startX = w * 0.24;
        const endX = w * 0.8;
        const baseY1 = h * 0.4;
        const blendSession = createBlendSession(
          bctx,
          startX,
          baseY1,
          blendPreviewSettings,
          w,
          h,
          'off',
          'pen',
          0.8
        );
        const blendSteps = 28;
        for (let i = 1; i <= blendSteps; i++) {
          const t = i / blendSteps;
          const bx = startX + (endX - startX) * t;
          const by = baseY1 + Math.sin(t * Math.PI * 1.5) * (boxH * 0.14);
          const previewP =
            settings.blendPressureEnabled === false ? 0.88 : 0.36 + Math.pow(t, 0.75) * 0.62;
          applyBlendSegment(
            bctx,
            blendSession,
            bx,
            by,
            false,
            previewP,
            i * 16,
            mode === 'watercolor' ? 0.82 : 0.18
          );
        }

        const startX2 = w * 0.76;
        const endX2 = w * 0.22;
        const baseY2 = h * 0.62;
        const blendSession2 = createBlendSession(
          bctx,
          startX2,
          baseY2,
          blendPreviewSettings,
          w,
          h,
          'off',
          'pen',
          0.8
        );
        for (let i = 1; i <= 24; i++) {
          const t = i / 24;
          const bx = startX2 + (endX2 - startX2) * t;
          const by = baseY2 - Math.sin(t * Math.PI * 1.4) * (boxH * 0.11);
          const previewP =
            settings.blendPressureEnabled === false ? 0.86 : 0.34 + Math.sin(t * Math.PI) * 0.62;
          applyBlendSegment(
            bctx,
            blendSession2,
            bx,
            by,
            false,
            previewP,
            600 + i * 16,
            mode === 'watercolor' ? 0.82 : 0.18
          );
        }
      }
      bctx.restore();

      bctx.strokeStyle = 'rgba(20,20,24,0.14)';
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.roundRect(padX + 0.5, padY + 0.5, boxW - 1, boxH - 1, 9);
      bctx.stroke();

      ctx.drawImage(blendCanvas, 0, 0, w, h, 0, 0, w, h);
      ctx.restore();
      return;
    }

    const scratch = (dynamicsStrokeScratch = ensureDynamicsCanvas(dynamicsStrokeScratch, bw, bh));
    const sctx = scratch.getContext('2d');
    if (!sctx) {
      ctx.restore();
      return;
    }
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.clearRect(0, 0, w, h);

    const sp = settings.shaderParams;
    const isClearWater = Boolean(sp?.clearWaterMode);
    const isWaterLift = Boolean(sp?.waterLiftMode);
    const isWetWatercolor =
      activeTool === 'water' && !isClearWater && !isWaterLift && (settings.wetness ?? 0) > 0.35;
    const isFineLead =
      activeTool === 'pencil' &&
      (sp?.proceduralTipId === 'sharpGraphitePoint' || settings.size <= 3.6);
    const isFlatBlade =
      sp?.proceduralTipId === 'flatGraphiteBlade' || sp?.nibAngleMode === 'fixedAngle';
    const isShadingPencil =
      (activeTool === 'pencil' && !isFineLead && !isFlatBlade && settings.size >= 10) ||
      activeTool === 'charcoal';
    const isMediumPencil =
      activeTool === 'pencil' && !isFineLead && !isFlatBlade && !isShadingPencil;

    const previewUpper = color.toUpperCase();
    const previewColor =
      activeTool === 'eraser' || isWaterLift
        ? '#141418'
        : isClearWater
        ? '#38BDF8'
        : previewUpper === '#FFFFFF' ||
          previewUpper === '#F4F4F6' ||
          previewUpper === '#ECEEF2'
        ? '#141418'
        : color;

    const smoothing = Math.max(0, Math.min(1, settings.smoothing ?? 0.35));
    const taper = Math.max(0, Math.min(1, settings.taper ?? 0.5));
    const streamline = Math.max(0, Math.min(1, settings.streamline ?? 0.25));
    const ropeStabilization = Math.max(0, Math.min(1, settings.ropeStabilization ?? 0));

    const previewSettings: ToolSettings = {
      ...settings,
      size: isFineLead
        ? Math.max(1.4, Math.min(5.2, settings.size * 1.12))
        : isShadingPencil
        ? Math.max(5.5, Math.min(28, previewSize * 1.05))
        : previewSize,
      opacity: Math.max(0.02, settings.opacity),
      streamline,
      ropeStabilization,
      smoothing,
      taper,
      multiColorEnabled: Boolean(settings.multiColorEnabled && isDrawingBrush && !isClearWater),
      multiColorMode: multiMode,
      multiColorOrientation: multiOrientation,
      multiColors,
    };

    if (activeTool === 'speechBubble') {
      const singleSession = createStrokeSession(
        activeTool,
        previewColor,
        { ...previewSettings, size: Math.max(16, Math.min(28, previewSize)) },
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
      const startX = 22;
      const endX = w - 22;
      const steps = 60;

      const tremorAmp = Math.pow(1 - smoothing, 1.35) * (1 - streamline * 0.35);
      const computePreviewY = (t: number) => {
        if (activeTool === 'grass') return h * 0.78;
        const baseCurve = h * 0.5 + Math.sin(t * Math.PI * 2) * (h * 0.22);
        const handTremor =
          (Math.sin(t * Math.PI * 15) * 3.0 + Math.sin(t * Math.PI * 27 + 0.85) * 1.5) *
          Math.sin(t * Math.PI) *
          tremorAmp;
        return baseCurve + handTremor;
      };

      const computePreviewPressure = (t: number) => {
        const flatP = isFineLead ? 0.94 : isShadingPencil || isMediumPencil ? 0.9 : 0.86;
        const arch = Math.pow(Math.max(0, Math.sin(t * Math.PI)), 0.5 + taper * 1.25);
        const minP = isFineLead ? 0.55 : isShadingPencil || isMediumPencil ? 0.24 : 0.08;
        const taperedP = minP + arch * (1 - minP);
        return flatP * (1 - taper) + taperedP * taper;
      };

      const computePreviewTilt = (t: number) => {
        if (isShadingPencil) {
          const ramp = Math.min(1, t * 1.4);
          return { tiltX: 24 + ramp * 30, tiltY: 12 + ramp * 16, twist: 0 };
        }
        if (isMediumPencil) {
          return { tiltX: 16, tiltY: 8, twist: 0 };
        }
        return undefined;
      };

      const initialTilt = computePreviewTilt(0);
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
        {
          viewportScale: 1.5,
          ...(initialTilt
            ? { sPen: { tiltEnabled: true, tiltStrength: 0.72, initialSample: initialTilt } }
            : {}),
        }
      );
      stampInitialPoint(sctx, session);

      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = startX + (endX - startX) * t;
        const y = computePreviewY(t);
        const pressure = computePreviewPressure(t);
        renderStrokeSegment(
          sctx,
          session,
          x,
          y,
          pressure,
          i * 28,
          undefined,
          computePreviewTilt(t)
        );
      }
      finishStrokeTaper(sctx, session);
    }

    if (activeTool === 'eraser') {
      const paintBand = (dynamicsEraserScratch = ensureDynamicsCanvas(
        dynamicsEraserScratch,
        bw,
        bh
      ));
      const pctx = paintBand.getContext('2d');
      if (pctx) {
        pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        pctx.clearRect(0, 0, w, h);
        const bandGrad = pctx.createLinearGradient(12, 0, w - 12, 0);
        bandGrad.addColorStop(0, '#C85A40');
        bandGrad.addColorStop(0.5, '#D9A78B');
        bandGrad.addColorStop(1, '#6882A8');
        pctx.fillStyle = bandGrad;
        pctx.beginPath();
        pctx.roundRect(12, 8, w - 24, h - 16, 8);
        pctx.fill();

        pctx.save();
        pctx.globalCompositeOperation = 'destination-out';
        pctx.globalAlpha = previewSettings.opacity;
        pctx.drawImage(scratch, 0, 0, bw, bh, 0, 0, w, h);
        pctx.restore();

        ctx.drawImage(paintBand, 0, 0, bw, bh, 0, 0, w, h);
      }
    } else if (isWaterLift) {
      // Soft translucent watercolor wash band with the Water Lift stroke gently lifting pigment back toward paper white
      const paintBand = document.createElement('canvas');
      paintBand.width = bw;
      paintBand.height = bh;
      const pctx = paintBand.getContext('2d');
      if (pctx) {
        pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const bgGrad = pctx.createLinearGradient(14, 0, w - 14, 0);
        bgGrad.addColorStop(0, 'rgba(56, 130, 210, 0.14)');
        bgGrad.addColorStop(0.5, 'rgba(37, 99, 235, 0.44)');
        bgGrad.addColorStop(1, 'rgba(56, 130, 210, 0.14)');
        pctx.fillStyle = bgGrad;
        pctx.beginPath();
        pctx.roundRect(14, h * 0.24, w - 28, h * 0.52, h * 0.26);
        pctx.fill();

        pctx.save();
        pctx.globalCompositeOperation = 'destination-out';
        pctx.globalAlpha = Math.min(0.84, Math.max(0.24, previewSettings.opacity * 0.78));
        pctx.drawImage(scratch, 0, 0, bw, bh, 0, 0, w, h);
        pctx.restore();

        ctx.drawImage(paintBand, 0, 0, bw, bh, 0, 0, w, h);
      }
    } else if (isClearWater) {
      // Translucent glistening clear-water wash sheen
      ctx.save();
      if (typeof ctx.filter === 'string') {
        ctx.filter = 'blur(2.2px)';
      }
      ctx.globalAlpha = Math.min(0.22, Math.max(0.1, previewSettings.opacity * 0.24));
      ctx.drawImage(scratch, 0, 0, bw, bh, 0, 0, w, h);
      ctx.filter = 'none';
      ctx.globalAlpha = Math.min(0.36, Math.max(0.16, previewSettings.opacity * 0.4));
      ctx.drawImage(scratch, 0, 0, bw, bh, 0, 0, w, h);
      ctx.restore();
    } else {
      // Wet-on-Wet watercolor gets a soft capillary bloom halo beneath the core wash
      if (isWetWatercolor && typeof ctx.filter === 'string') {
        ctx.save();
        ctx.filter = 'blur(3.2px)';
        ctx.globalAlpha = Math.min(0.34, previewSettings.opacity * 0.38);
        ctx.drawImage(scratch, 0, 0, bw, bh, 0, 0, w, h);
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = previewSettings.opacity;
      ctx.drawImage(scratch, 0, 0, bw, bh, 0, 0, w, h);
      ctx.restore();
    }

    ctx.restore();
  }, [
    open,
    showPinnedStrokeViewer,
    padHasUserStrokes,
    previewDims,
    tipAssetTick,
    activeTool,
    isBlend,
    isDrawingBrush,
    settings,
    color,
    multiMode,
    multiOrientation,
    multiColors,
  ]);

  const canInteractiveScratchpad = showPinnedStrokeViewer && !isBlend;

  const compositeInteractivePad = (liveAlpha?: number) => {
    const canvas = previewCanvasRef.current;
    const committed = padCommittedRef.current;
    if (!canvas || !committed) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { w, h, dpr } = previewDims;
    const bw = Math.max(1, Math.round(w * dpr));
    const bh = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    paintCheckerboard(ctx, w, h);
    ctx.drawImage(committed, 0, 0, bw, bh, 0, 0, w, h);

    const live = padLiveStrokeRef.current;
    if (live && liveAlpha !== undefined) {
      if (isEraser) {
        // Preview eraser live over a temp band copy so we don't mutate committed mid-stroke
        const temp = (dynamicsEraserScratch = ensureDynamicsCanvas(dynamicsEraserScratch, bw, bh));
        const tctx = temp.getContext('2d');
        if (tctx) {
          tctx.setTransform(1, 0, 0, 1, 0, 0);
          tctx.clearRect(0, 0, bw, bh);
          tctx.drawImage(committed, 0, 0);
          tctx.save();
          tctx.globalCompositeOperation = 'destination-out';
          tctx.globalAlpha = liveAlpha;
          tctx.drawImage(live, 0, 0);
          tctx.restore();
          ctx.clearRect(0, 0, w, h);
          paintCheckerboard(ctx, w, h);
          ctx.drawImage(temp, 0, 0, bw, bh, 0, 0, w, h);
        }
      } else {
        ctx.save();
        ctx.globalAlpha = liveAlpha;
        ctx.drawImage(live, 0, 0, bw, bh, 0, 0, w, h);
        ctx.restore();
      }
    }
    ctx.restore();
  };

  const initEraserPadBand = (committed: HTMLCanvasElement) => {
    const { w, h, dpr } = previewDims;
    const cctx = committed.getContext('2d');
    if (!cctx) return;
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cctx.clearRect(0, 0, w, h);
    const bandGrad = cctx.createLinearGradient(12, 0, w - 12, 0);
    bandGrad.addColorStop(0, '#C85A40');
    bandGrad.addColorStop(0.5, '#D9A78B');
    bandGrad.addColorStop(1, '#6882A8');
    cctx.fillStyle = bandGrad;
    cctx.beginPath();
    cctx.roundRect(12, 8, w - 24, h - 16, 8);
    cctx.fill();
  };

  const getPadPoint = (e: PointerEvent | React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp(e.clientX - rect.left, 0, Math.max(1, rect.width)),
      y: clamp(e.clientY - rect.top, 0, Math.max(1, rect.height)),
    };
  };

  const handlePadPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canInteractiveScratchpad) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    padPointerIdRef.current = e.pointerId;

    const { w, h, dpr } = previewDims;
    const bw = Math.max(1, Math.round(w * dpr));
    const bh = Math.max(1, Math.round(h * dpr));

    const committed = (padCommittedRef.current = ensureDynamicsCanvas(
      padCommittedRef.current,
      bw,
      bh
    ));
    if (!padHasUserStrokes) {
      if (isEraser) {
        initEraserPadBand(committed);
      } else {
        const cctx = committed.getContext('2d');
        cctx?.setTransform(1, 0, 0, 1, 0, 0);
        cctx?.clearRect(0, 0, bw, bh);
      }
      setPadHasUserStrokes(true);
    }

    const live = (padLiveStrokeRef.current = ensureDynamicsCanvas(
      padLiveStrokeRef.current,
      bw,
      bh
    ));
    const lctx = live.getContext('2d');
    if (!lctx) return;
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.clearRect(0, 0, w, h);

    const previewSize =
      settings.size <= 4
        ? Math.max(1.2, settings.size * 0.95)
        : Math.max(3.6, Math.min(34, 3.8 + Math.pow((settings.size - 4) / 496, 0.56) * 32));
    const upper = color.toUpperCase();
    const padColor = isEraser
      ? '#141418'
      : settings.shaderParams?.clearWaterMode
      ? '#38BDF8'
      : upper === '#FFFFFF' || upper === '#F4F4F6' || upper === '#ECEEF2'
      ? '#141418'
      : color;

    const padSettings: ToolSettings = {
      ...settings,
      size: previewSize,
      opacity: Math.max(0.05, settings.opacity),
      multiColorEnabled: Boolean(settings.multiColorEnabled && isDrawingBrush),
      multiColorMode: multiMode,
      multiColorOrientation: multiOrientation,
      multiColors,
    };

    const pt = getPadPoint(e);
    const pressure = e.pointerType === 'pen' ? clamp(e.pressure || 0.5, 0.05, 1) : 0.72;
    const tiltSample =
      e.pointerType === 'pen'
        ? { tiltX: e.tiltX || 0, tiltY: e.tiltY || 0, twist: e.twist || 0 }
        : undefined;

    const session = createStrokeSession(
      activeTool,
      padColor,
      padSettings,
      pt.x,
      pt.y,
      pressure,
      e.pointerType === 'pen' ? 'pen' : e.pointerType === 'touch' ? 'touch' : 'mouse',
      e.timeStamp,
      w,
      h,
      'off',
      Math.floor(performance.now()) % 99991,
      {
        viewportScale: 1.4,
        ...(tiltSample ? { sPen: { tiltEnabled: true, tiltStrength: 0.75, initialSample: tiltSample } } : {}),
      }
    );
    padSessionRef.current = session;
    stampInitialPoint(lctx, session);
    compositeInteractivePad(padSettings.opacity);
  };

  const handlePadPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (padPointerIdRef.current !== e.pointerId || !padSessionRef.current) return;
    e.stopPropagation();
    const live = padLiveStrokeRef.current;
    const lctx = live?.getContext('2d');
    if (!lctx) return;

    const native = e.nativeEvent as PointerEvent;
    const samples: PointerEvent[] =
      typeof native.getCoalescedEvents === 'function' && native.getCoalescedEvents().length > 0
        ? native.getCoalescedEvents()
        : [native];

    const session = padSessionRef.current;
    for (const ev of samples) {
      const pt = getPadPoint(ev);
      const pressure = ev.pointerType === 'pen' ? clamp(ev.pressure || 0.5, 0.05, 1) : 0.72;
      const tiltSample =
        ev.pointerType === 'pen'
          ? { tiltX: ev.tiltX || 0, tiltY: ev.tiltY || 0, twist: ev.twist || 0 }
          : undefined;
      renderStrokeSegment(
        lctx,
        session,
        pt.x,
        pt.y,
        pressure,
        ev.timeStamp,
        undefined,
        tiltSample
      );
    }
    compositeInteractivePad(session.opacity);
  };

  const finishPadStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (padPointerIdRef.current !== e.pointerId) return;
    padPointerIdRef.current = null;
    const session = padSessionRef.current;
    padSessionRef.current = null;
    const live = padLiveStrokeRef.current;
    const committed = padCommittedRef.current;
    if (!session || !live || !committed) return;

    const lctx = live.getContext('2d');
    if (lctx) {
      finishStrokeTaper(lctx, session);
    }

    const cctx = committed.getContext('2d');
    if (cctx) {
      cctx.save();
      cctx.setTransform(1, 0, 0, 1, 0, 0);
      if (isEraser) {
        cctx.globalCompositeOperation = 'destination-out';
      }
      cctx.globalAlpha = session.opacity;
      cctx.drawImage(live, 0, 0);
      cctx.restore();
    }
    compositeInteractivePad();
  };

  const handleResetPadToSample = () => {
    setPadHasUserStrokes(false);
    padSessionRef.current = null;
    padPointerIdRef.current = null;
  };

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

  const handleCommitInlineSave = () => {
    if (!onSaveAsPreset) return;
    const fallbackName = customBrushName ? `${customBrushName} Copy` : `${activeInfo.label} Custom`;
    const finalName = saveName.trim() || fallbackName;
    onSaveAsPreset(finalName, settings);
    setSaveOpen(false);
    setSaveName('');
    setSavedFlash(true);
  };

  const currentShader = settings.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-40 flex items-end justify-center p-2 sm:items-start sm:justify-end sm:p-0 sm:pt-[58px] sm:pr-3 sm:pb-3"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('sheet-right')}
        {...fadeProps}
        className={`w-full max-w-[368px] sm:w-[336px] max-h-[min(82dvh,640px)] sm:max-h-[min(calc(100dvh-74px),640px)] rounded-t-3xl sm:rounded-2xl bg-white/[0.97] border border-black/12 shadow-2xl flex flex-col overflow-hidden ${fadeClassName}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center">
          <div className="w-9 h-1 rounded-full bg-black/20" />
        </div>

        {/* Clean Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#E85D3F]/14 text-[#E85D3F] flex items-center justify-center shrink-0">
              <ActiveIcon className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-semibold tracking-tight text-[#141418] leading-tight line-clamp-2 break-words">
              {isBlend
                ? settings.blendModeType === 'watercolor'
                  ? 'Water Blend'
                  : settings.blendModeType === 'grain'
                  ? 'Grain Rub'
                  : settings.blendModeType === 'stipple'
                  ? 'Stipple'
                  : settings.blendModeType === 'soften'
                  ? 'Blur Tool'
                  : 'Smudge'
                : isEraser
                ? `Eraser · ${
                    (
                      ERASER_STYLE_PRESETS.find(
                        (p) => p.id === (settings.eraserStyle ?? 'hard')
                      ) ?? ERASER_STYLE_PRESETS[0]
                    ).label
                  }`
                : settings.shaderParams?.sketchesPatternId
                ? 'Pattern Brush'
                : customBrushName
                ? customBrushName
                : activeInfo.label}
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBrushLibrary();
              }}
              title="Open Brush Toolbox"
              className="min-h-[34px] px-2 rounded-xl text-xs font-medium text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] flex items-center gap-1 transition whitespace-nowrap"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[#E85D3F]" />
              <span>Brushes</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Done editing brush"
              className="min-h-[34px] px-2.5 rounded-xl bg-black/[0.06] hover:bg-black/[0.11] text-xs font-semibold text-[#141418] flex items-center gap-1 transition whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5 text-[#E85D3F]" />
              <span>Done</span>
            </button>
          </div>
        </div>

        {/* Interactive Live Stroke Scratchpad */}
        {showPinnedStrokeViewer && (
          <div className="px-3.5 pt-2.5 pb-1 shrink-0">
            <div
              ref={previewBoxRef}
              data-keep-light=""
              className="relative h-[84px] rounded-xl bg-[#F5F6F8] border border-black/10 overflow-hidden select-none"
            >
              <canvas
                ref={previewCanvasRef}
                width={Math.max(1, Math.round(previewDims.w * previewDims.dpr))}
                height={Math.max(1, Math.round(previewDims.h * previewDims.dpr))}
                onPointerDown={handlePadPointerDown}
                onPointerMove={handlePadPointerMove}
                onPointerUp={finishPadStroke}
                onPointerCancel={finishPadStroke}
                className={`w-full h-full block touch-none ${
                  canInteractiveScratchpad ? 'cursor-crosshair' : ''
                }`}
              />
              <div
                data-keep-light=""
                className="pointer-events-none absolute top-1.5 right-2 px-1.5 py-0.5 rounded bg-white/92 border border-black/10 text-[10px] font-mono tabular-nums text-[#141418]"
              >
                {formatSize(settings.size)} · {Math.round(settings.opacity * 100)}%
              </div>
              {canInteractiveScratchpad && !padHasUserStrokes && (
                <div
                  data-keep-light=""
                  className="pointer-events-none absolute bottom-1.5 left-2 text-[10px] font-medium text-[#52525E]/80"
                >
                  Draw here to test feel
                </div>
              )}
              {canInteractiveScratchpad && padHasUserStrokes && (
                <button
                  type="button"
                  data-keep-light=""
                  onClick={handleResetPadToSample}
                  className="absolute bottom-1.5 left-2 min-h-[24px] px-2 rounded-md bg-white/92 hover:bg-white border border-black/12 text-[10px] font-semibold text-[#141418] flex items-center gap-1 shadow-xs transition"
                >
                  <RotateCcw className="w-2.5 h-2.5 text-[#E85D3F]" />
                  <span>Reset Pad</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Segmented Tab Switcher for Drawing Brushes (Zero Scroll) */}
        {isDrawingBrush && totalBrushTabs > 1 && (
          <div className="px-3.5 pt-2 pb-0.5 shrink-0">
            <div
              role="tablist"
              aria-label="Brush setting categories"
              className={`grid gap-1 p-1 rounded-2xl bg-[#F3F4F6] border border-black/10 ${
                totalBrushTabs === 3 ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={brushTab === 'stroke'}
                onClick={() => setBrushTab('stroke')}
                className={`min-h-[36px] rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                  brushTab === 'stroke'
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                Stroke
              </button>
              {canMixTab && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={brushTab === 'paint'}
                  onClick={() => setBrushTab('paint')}
                  className={`min-h-[36px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                    brushTab === 'paint'
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <span>Mix</span>
                  {isBlendingBrush && brushTab !== 'paint' && (
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500" aria-hidden="true" />
                  )}
                </button>
              )}
              {canColorTab && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={brushTab === 'color'}
                  onClick={() => setBrushTab('color')}
                  className={`min-h-[36px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap ${
                    brushTab === 'color'
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'text-[#52525E] hover:text-[#141418]'
                  }`}
                >
                  <span>Color</span>
                  {settings.multiColorEnabled && brushTab !== 'color' && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E85D3F]" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Segmented Tab Switcher for Blend Tool (Zero Scroll) */}
        {isBlend && modeProfile.showBlendCurveTab && (
          <div className="px-3.5 pt-2 pb-0.5 shrink-0">
            <div
              role="tablist"
              aria-label="Blend setting categories"
              className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#F3F4F6] border border-black/10"
            >
              <button
                type="button"
                role="tab"
                aria-selected={blendTab === 'mode'}
                onClick={() => setBlendTab('mode')}
                className={`min-h-[36px] rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                  blendTab === 'mode'
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                Mode &amp; Feel
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={blendTab === 'curve'}
                onClick={() => setBlendTab('curve')}
                className={`min-h-[36px] rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                  blendTab === 'curve'
                    ? 'bg-[#E85D3F] text-white shadow-sm'
                    : 'text-[#52525E] hover:text-[#141418]'
                }`}
              >
                Pressure Curve
              </button>
            </div>
          </div>
        )}

        {/* Active Content — Zero Scrolling */}
        <div className="px-3.5 py-3 space-y-2.5 flex-1 min-h-0 overflow-y-auto">
          {/* BLEND TOOL TABS */}
          {isBlend && blendTab === 'mode' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5">
                {BLEND_TOOL_PRESETS.map((m) => {
                  const active = (settings.blendModeType ?? 'smudge') === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onUpdateSettings({ blendModeType: m.id })}
                      className={`min-h-[46px] px-2 py-1.5 rounded-xl border text-center transition ${
                        active
                          ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                          : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#141418]">{m.label}</div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={settings.blendSampleAllLayers ?? true}
                onClick={() =>
                  onUpdateSettings({
                    blendSampleAllLayers: !(settings.blendSampleAllLayers ?? true),
                  })
                }
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F3F4F6] border border-black/10 flex items-center justify-between text-xs font-medium text-[#141418]"
              >
                <div className="text-left">
                  <div>Sample All Layers</div>
                  <div className="text-[10px] font-normal text-[#646472]">
                    Blend lower flats cleanly onto active layer
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold shrink-0 ${
                    (settings.blendSampleAllLayers ?? true)
                      ? 'bg-[#E85D3F] text-white'
                      : 'bg-black/10 text-[#52525E]'
                  }`}
                >
                  {(settings.blendSampleAllLayers ?? true) ? 'On' : 'Off'}
                </span>
              </button>

              {modeProfile.showAdvancedMixPhysics && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.blendPressureEnabled ?? true}
                  onClick={() =>
                    onUpdateSettings({
                      blendPressureEnabled: !(settings.blendPressureEnabled ?? true),
                    })
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F3F4F6] border border-black/10 flex items-center justify-between text-xs font-medium text-[#141418]"
                >
                  <span>Pressure Sensitivity</span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold ${
                      (settings.blendPressureEnabled ?? true)
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-black/10 text-[#52525E]'
                    }`}
                  >
                    {(settings.blendPressureEnabled ?? true) ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-3">
                {modeProfile.showAdvancedMixPhysics && (settings.blendPressureEnabled ?? true) && (
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-0.5">
                      <span className="text-[#52525E]">Depth</span>
                      <span className="font-mono tabular-nums text-[#E85D3F]">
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
                      className="w-full studio-slider h-6"
                    />
                  </div>
                )}

                <div
                  className={
                    modeProfile.showAdvancedMixPhysics && (settings.blendPressureEnabled ?? true)
                      ? ''
                      : 'col-span-2'
                  }
                >
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E]">Smoothing</span>
                    <span className="font-mono tabular-nums text-[#E85D3F]">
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
                    className="w-full studio-slider h-6"
                  />
                </div>
              </div>
            </div>
          )}

          {isBlend && modeProfile.showBlendCurveTab && blendTab === 'curve' && (
            <SmudgeSmoothingCurveEditor
              curve={settings.blendSmoothingCurve ?? DEFAULT_BLEND_SMOOTHING_CURVE}
              onChange={(blendSmoothingCurve) => onUpdateSettings({ blendSmoothingCurve })}
            />
          )}

          {/* ERASER TYPE + CORE STROKE */}
          {isEraser && (
            <div className="grid grid-cols-2 gap-1.5">
              {ERASER_STYLE_PRESETS.map((preset) => {
                const active = (settings.eraserStyle ?? 'hard') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateSettings({ eraserStyle: preset.id })}
                    className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-left transition ${
                      active
                        ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                        : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#141418]">{preset.label}</div>
                  </button>
                );
              })}
            </div>
          )}

          {/* FILL EDGE TOLERANCE */}
          {isFill && (
            <div className="space-y-2.5">
              <div>
                <div className="flex items-center justify-between text-xs mb-0.5">
                  <span className="font-semibold text-[#141418]">Edge Tolerance</span>
                  <span className="font-mono tabular-nums text-[#E85D3F] font-semibold">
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
                  className="w-full studio-slider h-6"
                />
              </div>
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
                    className={`min-h-[38px] rounded-xl text-xs font-medium border transition ${
                      Math.abs((settings.fillTolerance ?? 38) - preset.val) <= 4
                        ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                        : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* STROKE TAB (Drawing Brushes + Eraser) */}
          {((isDrawingBrush && brushTab === 'stroke') || isEraser) && (
            <div className="space-y-2.5">
              {/* Quick Size & Opacity Row + 1-Tap Size Jumps */}
              <div className="p-2.5 rounded-xl bg-[#F3F4F6] border border-black/10 space-y-2">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-0.5">
                      <span className="font-medium text-[#52525E]">Size</span>
                      <span className="font-mono tabular-nums font-semibold text-[#141418]">
                        {formatSize(settings.size)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1000}
                      value={sizeToSliderPos(settings.size)}
                      onChange={(e) =>
                        onUpdateSettings({ size: sliderPosToSize(Number(e.target.value)) })
                      }
                      aria-label="Brush size"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-0.5">
                      <span className="font-medium text-[#52525E]">Opacity</span>
                      <span className="font-mono tabular-nums font-semibold text-[#141418]">
                        {Math.round(settings.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={100}
                      value={Math.round(settings.opacity * 100)}
                      onChange={(e) =>
                        onUpdateSettings({ opacity: Number(e.target.value) / 100 })
                      }
                      aria-label="Brush opacity"
                      className="w-full studio-slider h-6"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {QUICK_BRUSH_SIZES.map((sz) => {
                    const active = Math.abs(settings.size - sz) <= (sz <= 4 ? 1 : sz <= 12 ? 2 : 4);
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onUpdateSettings({ size: sz })}
                        className={`min-h-[28px] rounded-lg border text-[10.5px] font-mono tabular-nums font-semibold transition ${
                          active
                            ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                            : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {sz}px
                      </button>
                    );
                  })}
                </div>

                {!isEraser && (
                  <div className="space-y-1.5 pt-1 border-t border-black/[0.06]">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="font-medium text-[#52525E]">Quick Flow Rate</span>
                      <span className="font-mono tabular-nums font-semibold text-[#E85D3F]">
                        {Math.round((settings.opacity ?? 0.9) * 100)}%
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { label: '25%', val: 0.25 },
                        { label: '55%', val: 0.55 },
                        { label: '80%', val: 0.8 },
                        { label: '100%', val: 1.0 },
                      ].map((p) => {
                        const active = Math.abs((settings.opacity ?? 0.9) - p.val) < 0.06;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => onUpdateSettings({ opacity: p.val })}
                            className={`min-h-[28px] rounded-lg border text-[10.5px] font-mono tabular-nums font-semibold transition ${
                              active
                                ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                                : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-[10.5px] pt-0.5">
                      <span className="font-medium text-[#52525E]">Quick Wetness</span>
                      <span className="font-mono tabular-nums font-semibold text-[#0284C7]">
                        {Math.round((settings.wetness ?? 0) * 100)}%
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { label: 'Dry', val: 0.0, km: false },
                        { label: 'Damp', val: 0.38, km: true },
                        { label: 'Wet', val: 0.78, km: true },
                        { label: 'Soak', val: 0.96, km: true },
                      ].map((p) => {
                        const w = settings.wetness ?? 0;
                        const active =
                          p.label === 'Dry'
                            ? w < 0.14
                            : p.label === 'Damp'
                              ? w >= 0.14 && w <= 0.56
                              : p.label === 'Wet'
                                ? w > 0.56 && w < 0.89
                                : w >= 0.89;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() =>
                              onUpdateSettings({
                                wetness: p.val,
                                ...(p.km ? { pigmentMixing: true } : {}),
                              })
                            }
                            className={`min-h-[28px] rounded-lg border text-[10.5px] font-semibold transition ${
                              active
                                ? 'bg-[#0284C7]/14 border-[#0284C7]/60 text-[#0369A1]'
                                : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 1-Tap Stroke Feel Presets */}
              {isDrawingBrush && modeProfile.showStrokeSmoothing && (
                <div className="space-y-1">
                  <div className="text-[10.5px] font-semibold text-[#52525E]">Quick Feel</div>
                  <div className="grid grid-cols-4 gap-1">
                    {STROKE_FEEL_PRESETS.map((preset) => {
                      const active = isStrokeFeelPresetActive(settings, preset);
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          title={preset.desc}
                          onClick={() =>
                            onUpdateSettings({
                              ...preset.patch,
                              shaderParams: mergeShaderParams(
                                settings.shaderParams,
                                preset.shaderPatch
                              ),
                            })
                          }
                          className={`min-h-[32px] px-1 rounded-xl border text-[10.5px] font-semibold transition whitespace-nowrap ${
                            active
                              ? 'bg-[#E85D3F]/14 border-[#E85D3F]/65 text-[#141418]'
                              : 'bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {isAirbrush && (
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E]">Spray Spread</span>
                    <span className="font-mono tabular-nums text-[#E85D3F]">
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
                    className="w-full studio-slider h-6"
                  />
                </div>
              )}

              {/* Dedicated StreamLine & Stabilization Card for Ultra-Smooth Ink Lines */}
              <div className="p-2.5 rounded-2xl bg-[#F6F7F9] border border-black/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#141418] leading-tight">
                      StreamLine &amp; Stabilization
                    </div>
                    <div className="text-[9.5px] text-[#646472] leading-tight">
                      Ultra-smooth ink curves &amp; tremor control
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          streamline: 0.78,
                          ropeStabilization: 0.45,
                          smoothing: 0.65,
                          stabilizerMode: 'constant',
                        })
                      }
                      aria-pressed={
                        (settings.streamline ?? 0) >= 0.72 &&
                        (settings.ropeStabilization ?? 0) >= 0.38
                      }
                      className={`h-6 px-2 rounded-lg border text-[10px] font-semibold transition whitespace-nowrap active:scale-95 ${
                        (settings.streamline ?? 0) >= 0.72 &&
                        (settings.ropeStabilization ?? 0) >= 0.38
                          ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                          : 'bg-white hover:bg-black/[0.04] border-black/10 text-[#141418]'
                      }`}
                    >
                      Ultra Ink
                    </button>
                    {((settings.streamline ?? 0) > 0.01 ||
                      (settings.ropeStabilization ?? 0) > 0.01) && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            streamline: 0,
                            ropeStabilization: 0,
                            smoothing: 0.15,
                          })
                        }
                        className="h-6 px-1.5 rounded-lg bg-black/[0.05] hover:bg-black/[0.1] text-[10px] font-medium text-[#52525E] hover:text-[#141418] transition"
                      >
                        Off
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E] font-medium">StreamLine</span>
                    <span className="font-mono tabular-nums text-[#E85D3F] font-semibold">
                      {Math.round((settings.streamline ?? 0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((settings.streamline ?? 0) * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ streamline: Number(e.target.value) / 100 })
                    }
                    aria-label="StreamLine ink smoothing"
                    className="w-full studio-slider h-6"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E] font-medium">Stabilization</span>
                    <span className="font-mono tabular-nums text-[#E85D3F] font-semibold">
                      {computeRopeScreenPx(settings.ropeStabilization ?? 0) > 0
                        ? `${Math.round((settings.ropeStabilization ?? 0) * 100)}% · ${computeRopeScreenPx(
                            settings.ropeStabilization ?? 0
                          )}px`
                        : '0%'}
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
                    aria-label="Stabilization pull-string strength"
                    className="w-full studio-slider h-6"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 pt-0.5 items-center">
                  <div>
                    <div className="flex items-center justify-between text-[10.5px] mb-0.5">
                      <span className="text-[#52525E]">Curve Smooth</span>
                      <span className="font-mono tabular-nums text-[#E85D3F]">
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
                      className="w-full studio-slider h-5"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10.5px] text-[#52525E]">Response</div>
                    <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-black/[0.05]">
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ stabilizerMode: 'constant' })}
                        aria-pressed={(settings.stabilizerMode ?? 'constant') === 'constant'}
                        className={`h-6 rounded-md text-[10px] font-semibold transition ${
                          (settings.stabilizerMode ?? 'constant') === 'constant'
                            ? 'bg-white text-[#141418] shadow-xs'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        Steady
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateSettings({ stabilizerMode: 'fast-strokes' })}
                        aria-pressed={settings.stabilizerMode === 'fast-strokes'}
                        className={`h-6 rounded-md text-[10px] font-semibold transition ${
                          settings.stabilizerMode === 'fast-strokes'
                            ? 'bg-white text-[#141418] shadow-xs'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        Fast
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {Boolean(settings.shaderParams?.sketchesPatternId) && (
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="text-[#52525E]">Pattern Scale</span>
                    <span className="font-mono tabular-nums text-[#E85D3F]">
                      {Math.round((settings.shaderParams?.grainScale ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={200}
                    step={5}
                    value={Math.round((settings.shaderParams?.grainScale ?? 1) * 100)}
                    onChange={(e) =>
                      onUpdateSettings({
                        shaderParams: {
                          ...(settings.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS),
                          grainScale: Number(e.target.value) / 100,
                        },
                      })
                    }
                    aria-label="Pattern scale"
                    className="w-full studio-slider h-6"
                  />
                </div>
              )}

              {supportsStrokeTaper && modeProfile.showTaperControls && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-0.5">
                      <span className="text-[#52525E]">Taper</span>
                      <span className="font-mono tabular-nums text-[#141418]">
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
                      className="w-full studio-slider h-6"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-0.5">
                      <span className="text-[#52525E]">Thinness</span>
                      <span className="font-mono tabular-nums text-[#141418]">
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
                      className="w-full studio-slider h-6"
                    />
                  </div>
                </div>
              )}

              {/* Inline Stylus Pressure & Tilt Response */}
              {isDrawingBrush && modeProfile.showBrushStudio && (
                <div className="p-2.5 rounded-xl bg-[#F3F4F6] border border-black/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold text-[#141418]">
                      Stylus Response
                    </span>
                    <span className="text-[10px] text-[#52525E]">S-Pen Pressure &amp; Tilt</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                        <span className="text-[#52525E]">P→Size</span>
                        <span className="font-mono tabular-nums text-[#E85D3F]">
                          {Math.round((currentShader.pressureSize ?? 0.65) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((currentShader.pressureSize ?? 0.65) * 100)}
                        onChange={(e) =>
                          onUpdateSettings({
                            shaderParams: mergeShaderParams(settings.shaderParams, {
                              pressureSize: Number(e.target.value) / 100,
                            }),
                          })
                        }
                        aria-label="Pressure to brush size"
                        className="w-full studio-slider h-6"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                        <span className="text-[#52525E]">P→Opac</span>
                        <span className="font-mono tabular-nums text-[#E85D3F]">
                          {Math.round((currentShader.pressureOpacity ?? 0.35) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((currentShader.pressureOpacity ?? 0.35) * 100)}
                        onChange={(e) =>
                          onUpdateSettings({
                            shaderParams: mergeShaderParams(settings.shaderParams, {
                              pressureOpacity: Number(e.target.value) / 100,
                            }),
                          })
                        }
                        aria-label="Pressure to brush opacity"
                        className="w-full studio-slider h-6"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between text-[10px] mb-0.5">
                        <span className="text-[#52525E]">Tilt→Sz</span>
                        <span className="font-mono tabular-nums text-[#0284C7]">
                          {Math.round((currentShader.tiltSize ?? 0) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((currentShader.tiltSize ?? 0) * 100)}
                        onChange={(e) =>
                          onUpdateSettings({
                            shaderParams: mergeShaderParams(settings.shaderParams, {
                              tiltSize: Number(e.target.value) / 100,
                            }),
                          })
                        }
                        aria-label="Stylus tilt to brush size"
                        className="w-full studio-slider h-6"
                      />
                    </div>
                  </div>
                </div>
              )}

              {isDrawingBrush && onOpenBrushStudio && modeProfile.showBrushStudio && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBrushStudio();
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#E85D3F]/10 hover:bg-[#E85D3F]/18 border border-[#E85D3F]/45 flex items-center justify-between gap-2 text-left transition active:scale-[0.99]"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold text-[#141418]">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#E85D3F]" />
                    <span>Open Full Brush Studio</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[#E85D3F] shrink-0" />
                </button>
              )}

              {!isAirbrush &&
                !modeProfile.showStrokeSmoothing &&
                !modeProfile.showRopeStabilizer &&
                !(supportsStrokeTaper && modeProfile.showTaperControls) &&
                !(isDrawingBrush && onOpenBrushStudio && modeProfile.showBrushStudio) && (
                  <div className="px-3 py-2.5 rounded-xl bg-[#F3F4F6] border border-black/10 text-[11.5px] text-[#52525E] leading-relaxed">
                    {isEraser
                      ? 'Choose Hard, Soft, Airbrush, or Charcoal eraser style above, and adjust size or opacity with the side sliders.'
                      : 'Adjust brush size and opacity using the side sliders. Switch to Casual or Pro mode in Studio Settings for more brush controls.'}
                  </div>
                )}
            </div>
          )}

          {/* MIX & PAINT TAB (Canvas Color Mixing Speed + Dry Paint + Wetness + Bristle) */}
          {isDrawingBrush && brushTab === 'paint' && canMixTab && (
            <div className="space-y-2.5">
              {/* Clear On-Canvas Color Mixing Speed Control */}
              <div className="p-2.5 rounded-xl bg-[#F3F4F6] border border-black/10 space-y-2">
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-0.5">
                    <span className="flex items-center gap-1.5 font-semibold text-[#141418]">
                      <Droplet
                        className={`w-3.5 h-3.5 ${
                          isBlendingBrush ? 'text-[#0284C7]' : 'text-[#646472]'
                        }`}
                      />
                      Canvas Mix Speed
                    </span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        isBlendingBrush ? 'text-[#0284C7]' : 'text-[#52525E]'
                      }`}
                    >
                      {getMixSpeedLabel(effectiveMixSpeed)}
                      {isBlendingBrush ? ` · ${Math.round(effectiveMixSpeed * 100)}%` : ''}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(effectiveMixSpeed * 100)}
                    onChange={(e) =>
                      onUpdateSettings({ mixSpeed: Number(e.target.value) / 100 })
                    }
                    aria-label="How quickly colors mix together on canvas"
                    className="w-full studio-slider h-6"
                  />
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {[
                    { label: 'Off', val: 0 },
                    { label: 'Slow', val: 0.25 },
                    { label: 'Fast', val: 0.75 },
                    { label: 'Instant', val: 1 },
                  ].map((preset) => {
                    const active =
                      preset.val === 0
                        ? effectiveMixSpeed <= 0.05
                        : Math.abs(effectiveMixSpeed - preset.val) <= 0.12;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => onUpdateSettings({ mixSpeed: preset.val })}
                        className={`min-h-[32px] rounded-lg text-[11px] font-medium border transition ${
                          active
                            ? preset.val === 0
                              ? 'bg-black/10 border-black/25 text-[#141418]'
                              : 'bg-[#0284C7]/14 border-[#0284C7]/55 text-[#0284C7]'
                            : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {/* Mix Dry Paint vs Wet Only */}
                {modeProfile.showAdvancedMixPhysics && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(settings.mixDryPaint)}
                    disabled={!isBlendingBrush}
                    onClick={() =>
                      onUpdateSettings({ mixDryPaint: !settings.mixDryPaint })
                    }
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FAFAFC] disabled:opacity-40 border border-black/10 flex items-center justify-between gap-2 text-left transition"
                  >
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-semibold text-[#141418]">
                        Mix Over Dry Paint
                      </div>
                      <div className="text-[10px] text-[#52525E]">
                        {settings.mixDryPaint
                          ? 'Blends both wet & dry strokes'
                          : 'Only blends still-wet strokes'}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold shrink-0 ${
                        settings.mixDryPaint
                          ? 'bg-[#0284C7] text-white'
                          : 'bg-black/10 text-[#52525E]'
                      }`}
                    >
                      {settings.mixDryPaint ? 'Wet & Dry' : 'Wet Only'}
                    </span>
                  </button>
                )}
              </div>

              {/* True Pigment Physics */}
              {modeProfile.showAdvancedMixPhysics && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.pigmentMixing ?? true}
                  onClick={() =>
                    onUpdateSettings({ pigmentMixing: !(settings.pigmentMixing ?? true) })
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F3F4F6] border border-black/10 hover:border-black/20 flex items-center justify-between gap-2 text-left transition"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#141418]">True Pigment Mix</div>
                    <div className="text-[10px] text-[#52525E]">
                      {(settings.pigmentMixing ?? true) ? 'Spectral K-M' : 'Standard RGB'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className="flex h-3 w-12 rounded overflow-hidden border border-black/15"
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
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold ${
                        (settings.pigmentMixing ?? true)
                          ? 'bg-[#E85D3F] text-white'
                          : 'bg-black/10 text-[#52525E]'
                      }`}
                    >
                      {(settings.pigmentMixing ?? true) ? 'On' : 'Off'}
                    </span>
                  </div>
                </button>
              )}

              {/* Optional Brush Texture Feel: Wetness + Bristle Spread */}
              {modeProfile.showAdvancedMixPhysics && (supportsWetness || supportsBristleSpread) && (
                <div className="grid grid-cols-1 gap-2 pt-0.5">
                  {supportsWetness && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-0.5">
                        <span className="flex items-center gap-1.5 text-[#52525E]">
                          {(settings.wetness ?? 0) < 0.2 ? (
                            <Wind className="w-3.5 h-3.5 text-[#EA580C]" />
                          ) : (
                            <Droplet className="w-3.5 h-3.5 text-[#0284C7]" />
                          )}
                          Paint Wetness
                        </span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            (settings.wetness ?? 0) < 0.2 ? 'text-[#EA580C]' : 'text-[#0284C7]'
                          }`}
                        >
                          {(settings.wetness ?? 0) < 0.2
                            ? 'Dry'
                            : `${Math.round((settings.wetness ?? 0) * 100)}%`}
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
                        className="w-full studio-slider h-6"
                      />

                      <div className="mt-2 p-2.5 rounded-xl bg-[#F3F4F6] border border-black/10 space-y-2">
                        <div className="text-[11px] font-semibold text-[#141418]">
                          Watercolor Physics
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-[11px] mb-0.5">
                            <span className="text-[#52525E]">Pigment Granulation</span>
                            <span className="font-mono tabular-nums font-semibold text-[#E85D3F]">
                              {Math.round((settings.granulationDensity ?? 0.45) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round((settings.granulationDensity ?? 0.45) * 100)}
                            onChange={(e) =>
                              onUpdateSettings({
                                granulationDensity: Number(e.target.value) / 100,
                              })
                            }
                            aria-label="Pigment granulation density"
                            className="w-full studio-slider h-6"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-[11px] mb-0.5">
                            <span className="text-[#52525E]">Wet-Edge Bleed Radius</span>
                            <span className="font-mono tabular-nums font-semibold text-[#0284C7]">
                              {Math.round((settings.wetEdgeBleedRadius ?? 0.42) * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round((settings.wetEdgeBleedRadius ?? 0.42) * 100)}
                            onChange={(e) =>
                              onUpdateSettings({
                                wetEdgeBleedRadius: Number(e.target.value) / 100,
                              })
                            }
                            aria-label="Wet-edge bleeding radius"
                            className="w-full studio-slider h-6"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {supportsBristleSpread && (
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-0.5">
                        <span className="flex items-center gap-1.5 text-[#52525E]">
                          <Waves className="w-3.5 h-3.5 text-[#E85D3F]" />
                          Bristle Spread
                        </span>
                        <span className="font-mono tabular-nums text-[#E85D3F]">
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
                        className="w-full studio-slider h-6"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* COLOR & TEXTURE TAB */}
          {isDrawingBrush && brushTab === 'color' && canColorTab && (
            <div className="space-y-2.5">
              {modeProfile.showScatterRandomness && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-0.5">
                      <span className="text-[#52525E]">Texture Jitter</span>
                      <span className="font-mono tabular-nums text-[#E85D3F]">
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
                      className="w-full studio-slider h-6"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] mb-0.5">
                      <span className="text-[#52525E]">Hue Shift</span>
                      <span className="font-mono tabular-nums text-[#141418]">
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
                      className="w-full studio-slider h-6"
                    />
                  </div>
                </div>
              )}

              {modeProfile.showMultiColorTab && (
                <button
                  type="button"
                  aria-pressed={settings.multiColorEnabled}
                  onClick={() =>
                    onUpdateSettings({ multiColorEnabled: !settings.multiColorEnabled })
                  }
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F3F4F6] border border-black/10 flex items-center justify-between text-xs font-semibold text-[#141418]"
                >
                  <span>Multi-Color Stroke</span>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10.5px] font-mono font-semibold ${
                      settings.multiColorEnabled
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-black/10 text-[#52525E]'
                    }`}
                  >
                    {settings.multiColorEnabled ? 'On' : 'Off'}
                  </span>
                </button>
              )}

              {modeProfile.showMultiColorTab && settings.multiColorEnabled && (
                <div className="space-y-2 rounded-2xl bg-[#F3F4F6] border border-black/10 p-2.5">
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
                          className={`min-h-[36px] px-2 rounded-xl border text-left flex items-center gap-2 transition ${
                            active
                              ? 'bg-[#E85D3F]/14 border-[#E85D3F] text-[#141418]'
                              : 'bg-white border-black/10 text-[#52525E] hover:text-[#141418]'
                          }`}
                        >
                          <span
                            className="w-5 h-3.5 rounded border border-black/15 shrink-0"
                            style={{ background: swatchBg }}
                            aria-hidden="true"
                          />
                          <span className="text-[10.5px] font-semibold text-[#141418] truncate">
                            {opt.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white border border-black/10">
                    {MULTI_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onUpdateSettings({ multiColorMode: m.id })}
                        className={`min-h-[30px] px-1 rounded-md text-[10.5px] font-medium transition whitespace-nowrap ${
                          multiMode === m.id
                            ? 'bg-[#E85D3F] text-white'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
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
                        className="min-h-[28px] px-2 rounded-lg bg-white hover:bg-[#FAFAFC] border border-black/10 flex items-center gap-1.5 shrink-0 transition"
                      >
                        <span
                          className="w-4 h-2.5 rounded-sm shrink-0"
                          style={{
                            background: `linear-gradient(90deg, ${preset.colors.join(', ')})`,
                          }}
                        />
                        <span className="text-[10.5px] text-[#141418]">{preset.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-1 flex-1 overflow-x-auto no-scrollbar">
                      {multiColors.map((hex, idx) => (
                        <button
                          key={`${hex}-${idx}`}
                          type="button"
                          onClick={() => setSelectedStopIdx(idx)}
                          className={`w-6 h-6 rounded-md border-2 shrink-0 transition ${
                            idx === safeStopIdx
                              ? 'border-[#E85D3F] ring-2 ring-[#E85D3F]/30 scale-105'
                              : 'border-black/20 hover:border-black/45'
                          }`}
                          style={{ backgroundColor: hex }}
                          aria-label={`Color ${idx + 1}: ${hex}`}
                        />
                      ))}
                      {multiColors.length < 8 && (
                        <button
                          type="button"
                          onClick={handleAddActiveStop}
                          title="Add current color"
                          className="w-6 h-6 rounded-md border border-dashed border-black/25 text-[#52525E] hover:text-[#141418] flex items-center justify-center shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleMoveStop(-1)}
                      disabled={safeStopIdx === 0}
                      aria-label="Move color earlier"
                      className="min-h-[30px] px-1.5 rounded-lg bg-black/[0.06] disabled:opacity-30 text-[#141418]"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveStop(1)}
                      disabled={safeStopIdx >= multiColors.length - 1}
                      aria-label="Move color later"
                      className="min-h-[30px] px-1.5 rounded-lg bg-black/[0.06] disabled:opacity-30 text-[#141418]"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={handleReplaceStopWithActive}
                      title="Replace selected stop with active color"
                      className="min-h-[30px] px-2 rounded-lg bg-black/[0.06] text-[#141418] text-[10.5px] font-medium flex items-center gap-1 shrink-0"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-black/25"
                        style={{ backgroundColor: color }}
                      />
                      <span>Set</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveStop}
                      disabled={multiColors.length <= 2}
                      aria-label="Remove color"
                      className="min-h-[30px] px-1.5 rounded-lg bg-black/[0.06] disabled:opacity-30 text-[#52525E] hover:text-[#E85D3F]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Inline Save Preset Drawer (Stays Open) */}
        {saveOpen && isDrawingBrush && onSaveAsPreset && (
          <div className="px-3.5 py-2 border-t border-black/10 bg-[#F3F4F6] flex items-center gap-1.5 shrink-0">
            <input
              type="text"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCommitInlineSave();
                if (e.key === 'Escape') setSaveOpen(false);
              }}
              placeholder={
                customBrushName ? `${customBrushName} Copy` : `${activeInfo.label} Custom`
              }
              autoFocus
              className="flex-1 min-w-0 min-h-[34px] px-2.5 rounded-xl bg-white border border-black/15 text-xs text-[#141418] placeholder:text-[#7A7A88] focus:outline-none focus:border-[#E85D3F]"
            />
            <button
              type="button"
              onClick={handleCommitInlineSave}
              className="min-h-[34px] px-3 rounded-xl bg-[#E85D3F] hover:bg-[#D64D30] text-white text-xs font-semibold transition shrink-0"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setSaveOpen(false)}
              aria-label="Cancel saving preset"
              className="min-h-[34px] min-w-[34px] rounded-xl bg-black/[0.06] text-[#52525E] hover:text-[#141418] flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Compact Action Footer */}
        <div className="px-3.5 py-2 border-t border-black/10 bg-[#F6F7F9] flex items-center gap-1.5 shrink-0">
          {isDrawingBrush && onSaveAsPreset && (
            <button
              type="button"
              onClick={() => {
                setSaveOpen((prev) => !prev);
                setConfirmResetAll(false);
              }}
              className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1 transition whitespace-nowrap ${
                savedFlash
                  ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                  : saveOpen
                  ? 'bg-[#E85D3F]/14 border-[#E85D3F]/60 text-[#141418]'
                  : 'bg-white hover:bg-[#FAFAFC] border-black/10 text-[#141418]'
              }`}
            >
              {savedFlash ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5 text-[#E85D3F]" />
                  <span>Save</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onResetTool();
              setConfirmResetAll(false);
            }}
            className="flex-1 min-h-[36px] px-2.5 rounded-xl bg-black/[0.05] hover:bg-black/[0.09] border border-black/10 text-xs font-medium text-[#141418] flex items-center justify-center gap-1.5 transition min-w-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#E85D3F] shrink-0" />
            <span className="truncate">Reset {activeInfo.label}</span>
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
              className={`min-h-[36px] px-2.5 rounded-xl border text-xs font-medium transition whitespace-nowrap ${
                confirmResetAll
                  ? 'bg-[#E85D3F] border-[#E85D3F] text-white'
                  : 'bg-white hover:bg-[#F3F4F6] border-black/10 text-[#52525E] hover:text-[#141418]'
              }`}
            >
              {confirmResetAll ? 'Confirm' : 'Reset All'}
            </button>
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
