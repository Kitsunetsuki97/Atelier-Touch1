import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DEFAULT_TOOL_SETTINGS } from "../../utils/storage";
import {
  BlendToolMode,
  BrushStampStyle,
  BrushToolType,
  EraserStyle,
  ToolSettings,
} from "../../types/studio";
import {
  applyBlendSegment,
  createBlendSession,
  createStrokeSession,
  finishStrokeTaper,
  isCustomBrushAssetsReady,
  preloadCustomBrushTip,
  renderBrushFootprint,
  renderStrokeSegment,
  stampInitialPoint,
} from "../../utils/brushEngine";
import {
  isGeometricTileTool,
  isPathGeometricTool,
} from "../../utils/geometricPatterns";
import {
  TayasuiStrokePreset,
  getSeamlessGrainCanvas,
} from "../../utils/brushes";
import type { UtilityToolType } from "./brushLibraryHelpers";

let previewCurveScratchCanvas: HTMLCanvasElement | null = null;
function getPreviewCurveScratch(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  if (!previewCurveScratchCanvas) {
    previewCurveScratchCanvas = document.createElement('canvas');
  }
  if (previewCurveScratchCanvas.width < w) previewCurveScratchCanvas.width = w;
  if (previewCurveScratchCanvas.height < h) previewCurveScratchCanvas.height = h;
  const ctx = previewCurveScratchCanvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, previewCurveScratchCanvas.width, previewCurveScratchCanvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { canvas: previewCurveScratchCanvas, ctx };
}

const MAX_PREVIEW_CACHE = 360;
const eraserPreviewCache = new Map<string, HTMLCanvasElement>();
const strokePreviewCache = new Map<string, HTMLCanvasElement>();
const footprintPreviewCache = new Map<string, HTMLCanvasElement>();

function putPreviewCache(
  cache: Map<string, HTMLCanvasElement>,
  key: string,
  canvas: HTMLCanvasElement
): void {
  if (cache.size >= MAX_PREVIEW_CACHE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, canvas);
}

// Budgeted requestAnimationFrame queue so visible brush previews paint in 1–2 frames without stalling touch input
interface PreviewTaskEntry {
  cancelled: boolean;
  run: () => void;
}
let previewTaskQueue: PreviewTaskEntry[] = [];
let previewRafId: number | null = null;

function flushPreviewQueue() {
  previewRafId = null;
  const start = performance.now();
  let ranAny = false;
  while (previewTaskQueue.length > 0) {
    if (ranAny && performance.now() - start > 8) {
      previewRafId = requestAnimationFrame(flushPreviewQueue);
      return;
    }
    const entry = previewTaskQueue.shift();
    if (!entry || entry.cancelled) continue;
    entry.run();
    ranAny = true;
  }
}

function enqueuePreviewTask(run: () => void): () => void {
  const entry: PreviewTaskEntry = { cancelled: false, run };
  previewTaskQueue.push(entry);
  if (previewRafId === null) {
    previewRafId = requestAnimationFrame(flushPreviewQueue);
  }
  return () => {
    entry.cancelled = true;
    if (previewTaskQueue.length > 32) {
      previewTaskQueue = previewTaskQueue.filter((item) => !item.cancelled);
    }
  };
}

/**
 * Live canvas eraser preview (cached offscreen for instant 0ms category switching):
 * paints a shaded strip over a subtle transparency grid and carves through it
 * using the real brush engine's eraser style (Hard, Soft, Kneaded, Textured).
 */
export const EraserStrokeSample: React.FC<{
  eraserStyle: EraserStyle;
  settings: ToolSettings;
  compact?: boolean;
}> = ({ eraserStyle, settings, compact = false }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cacheKey = `v2|${eraserStyle}|${compact ? 1 : 0}`;
    const cached = eraserPreviewCache.get(cacheKey);
    if (cached) {
      ctx.drawImage(cached, 0, 0);
      return;
    }

    let cancelled = false;
    const cancelTask = enqueuePreviewTask(() => {
      if (cancelled) return;
      const liveCanvas = ref.current;
      if (!liveCanvas) return;
      const liveCtx = liveCanvas.getContext('2d');
      if (!liveCtx) return;

      const hit = eraserPreviewCache.get(cacheKey);
      if (hit) {
        liveCtx.clearRect(0, 0, w, h);
        liveCtx.drawImage(hit, 0, 0);
        return;
      }

      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const octx = offscreen.getContext('2d');
      if (!octx) return;

      // Paint subtle transparency checkerboard backdrop inside a rounded pill area
      const padX = 6;
      const barH = compact ? 18 : 20;
      const barY = Math.round((h - barH) / 2);
      const barW = w - padX * 2;
      const radius = barH / 2;

      octx.save();
      octx.beginPath();
      octx.roundRect(padX, barY, barW, barH, radius);
      octx.clip();

      const cell = 5;
      for (let cy = barY; cy < barY + barH; cy += cell) {
        for (let cx = padX; cx < padX + barW; cx += cell) {
          const even = (Math.floor((cx - padX) / cell) + Math.floor((cy - barY) / cell)) % 2 === 0;
          octx.fillStyle = even ? '#E5E7EB' : '#D4D6DE';
          octx.fillRect(cx, cy, cell, cell);
        }
      }

      // Create offscreen paint strip so destination-out reveals the checkerboard cleanly
      const paintCanvas = document.createElement('canvas');
      paintCanvas.width = w;
      paintCanvas.height = h;
      const pctx = paintCanvas.getContext('2d');
      if (pctx) {
        const grad = pctx.createLinearGradient(padX, 0, padX + barW, 0);
        grad.addColorStop(0, '#D46246');
        grad.addColorStop(0.5, '#E2B49A');
        grad.addColorStop(1, '#7D8FA8');
        pctx.fillStyle = grad;
        pctx.fillRect(padX, barY, barW, barH);

        // Render real eraser stroke mask on a temp mask canvas
        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = w;
        maskCanvas.height = h;
        const mctx = maskCanvas.getContext('2d');
        if (mctx) {
          const previewSettings: ToolSettings = {
            ...settingsRef.current,
            eraserStyle,
            size: eraserStyle === 'soft' ? 16 : eraserStyle === 'kneaded' ? 17 : 13,
            opacity: 1,
            taper: 0.14,
            thinness: 0.1,
            smoothing: 0.25,
            streamline: 0,
          };
          const startX = padX + 24;
          const endX = padX + barW - 24;
          const midY = h * 0.5;
          const seed =
            eraserStyle === 'textured' ? 911 : eraserStyle === 'kneaded' ? 733 : 511;
          const session = createStrokeSession(
            'eraser',
            '#000000',
            previewSettings,
            startX,
            midY,
            0.62,
            'pen',
            100,
            w,
            h,
            'off',
            seed
          );
          stampInitialPoint(mctx, session);
          const steps = 18;
          for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const x = startX + (endX - startX) * t;
            const y = midY + Math.sin(t * Math.PI * 2) * 2.4;
            const pressure =
              eraserStyle === 'kneaded' ? 0.35 + t * 0.45 : 0.72 + Math.sin(t * Math.PI) * 0.22;
            renderStrokeSegment(mctx, session, x, y, pressure, 100 + i * 16);
          }
          finishStrokeTaper(mctx, session);

          pctx.globalCompositeOperation = 'destination-out';
          pctx.drawImage(maskCanvas, 0, 0);
        }

        octx.drawImage(paintCanvas, 0, 0);
      }

      octx.restore();

      // Subtle crisp pill border
      octx.strokeStyle = 'rgba(20,20,24,0.16)';
      octx.lineWidth = 1;
      octx.beginPath();
      octx.roundRect(padX + 0.5, barY + 0.5, barW - 1, barH - 1, radius);
      octx.stroke();

      putPreviewCache(eraserPreviewCache, cacheKey, offscreen);
      liveCtx.clearRect(0, 0, w, h);
      liveCtx.drawImage(offscreen, 0, 0);
    });

    return () => {
      cancelled = true;
      cancelTask();
    };
  }, [eraserStyle, compact]);

  return (
    <canvas
      ref={ref}
      width={240}
      height={32}
      className={`w-full ${compact ? 'h-[22px]' : 'h-[26px]'} block`}
    />
  );
};

export const BlendModeBadge: React.FC<{ mode: BlendToolMode; active: boolean }> = ({ mode, active }) => (
  <div
    className={`w-[42px] h-[34px] rounded-lg bg-[#F3F4F6] border shrink-0 flex items-center justify-center overflow-hidden ${
      active ? 'border-[#E85D3F]/80' : 'border-black/10'
    }`}
  >
    {mode === 'smudge' ? (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <linearGradient id="smudgeBadgeGrad" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#E85D3F" stopOpacity="0.95" />
            <stop offset="52%" stopColor="#D97757" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#6366F1" stopOpacity="0.24" />
          </linearGradient>
        </defs>
        <path
          d="M7 22 C13 12, 22 10, 35 16 C28 21, 18 25, 7 22 Z"
          fill="url(#smudgeBadgeGrad)"
        />
        <circle cx="11" cy="19" r="3.4" fill="var(--ink)" opacity="0.82" />
      </svg>
    ) : mode === 'watercolor' ? (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <radialGradient id="wcBlendRose" cx="38%" cy="52%" r="48%">
            <stop offset="0%" stopColor="#E11D48" stopOpacity="0.9" />
            <stop offset="60%" stopColor="#F43F5E" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#F43F5E" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="wcBlendAqua" cx="65%" cy="48%" r="50%">
            <stop offset="0%" stopColor="#0284C7" stopOpacity="0.9" />
            <stop offset="58%" stopColor="#38BDF8" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="15" cy="18" r="12" fill="url(#wcBlendRose)" />
        <circle cx="27" cy="16" r="12" fill="url(#wcBlendAqua)" />
        <circle cx="21" cy="17" r="4.5" fill="#0369A1" opacity="0.25" />
      </svg>
    ) : mode === 'stipple' ? (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <circle cx="9.5" cy="18" r="2.3" fill="var(--ink)" opacity="0.94" />
        <circle cx="14" cy="12.5" r="1.9" fill="var(--ink)" opacity="0.84" />
        <circle cx="15" cy="22.5" r="2.0" fill="var(--ink)" opacity="0.86" />
        <circle cx="19.5" cy="16.5" r="1.6" fill="var(--ink)" opacity="0.74" />
        <circle cx="21" cy="21.5" r="1.35" fill="var(--ink)" opacity="0.66" />
        <circle cx="24.5" cy="11.5" r="1.25" fill="var(--ink)" opacity="0.58" />
        <circle cx="26.5" cy="18" r="1.4" fill="var(--ink)" opacity="0.5" />
        <circle cx="29" cy="23" r="1.1" fill="var(--ink)" opacity="0.42" />
        <circle cx="32" cy="14.5" r="1.05" fill="var(--ink)" opacity="0.34" />
        <circle cx="34.5" cy="19.5" r="0.9" fill="var(--ink)" opacity="0.26" />
      </svg>
    ) : mode === 'grain' ? (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <linearGradient id="grainBadgeGrad" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.88" />
            <stop offset="55%" stopColor="var(--ink)" stopOpacity="0.46" />
            <stop offset="100%" stopColor="var(--ink)" stopOpacity="0.08" />
          </linearGradient>
        </defs>
        <rect x="6" y="12" width="29" height="10" rx="5" fill="url(#grainBadgeGrad)" />
        <g fill="#F3F4F6" opacity="0.85">
          <rect x="13" y="13" width="2" height="2" rx="0.5" />
          <rect x="17" y="17" width="2.2" height="2" rx="0.5" />
          <rect x="20" y="13.5" width="2" height="2.2" rx="0.5" />
          <rect x="23" y="18.5" width="2.5" height="2" rx="0.5" />
          <rect x="26" y="14" width="2.4" height="2.4" rx="0.5" />
          <rect x="29" y="17" width="2.6" height="2.6" rx="0.5" />
          <rect x="15.5" y="19.5" width="1.8" height="1.8" rx="0.4" />
          <rect x="21.5" y="16" width="1.8" height="1.8" rx="0.4" />
        </g>
      </svg>
    ) : (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <radialGradient id="blurBadgeGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#2563EB" stopOpacity="0.9" />
            <stop offset="48%" stopColor="#60A5FA" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="21" cy="17" r="13" fill="url(#blurBadgeGrad)" />
        <circle cx="21" cy="17" r="5" fill="#1D4ED8" opacity="0.45" />
      </svg>
    )}
  </div>
);

export const EraserStyleBadge: React.FC<{ styleId: EraserStyle; active: boolean }> = ({
  styleId,
  active,
}) => (
  <div
    className={`w-[42px] h-[34px] rounded-lg bg-[#F3F4F6] border shrink-0 flex items-center justify-center overflow-hidden ${
      active ? 'border-[#E85D3F]/80' : 'border-black/10'
    }`}
  >
    {styleId === 'hard' && (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <circle cx="21" cy="17" r="9.5" fill="var(--ink)" />
      </svg>
    )}
    {styleId === 'soft' && (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <radialGradient id="softEraserBadge" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.92" />
            <stop offset="50%" stopColor="var(--ink)" stopOpacity="0.4" />
            <stop offset="100%" stopColor="var(--ink)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="21" cy="17" r="12.5" fill="url(#softEraserBadge)" />
      </svg>
    )}
    {styleId === 'kneaded' && (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <defs>
          <radialGradient id="kneadedEraserBadge" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.52" />
            <stop offset="72%" stopColor="var(--ink)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--ink)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse
          cx="21"
          cy="17"
          rx="12"
          ry="8"
          transform="rotate(-18 21 17)"
          fill="url(#kneadedEraserBadge)"
          stroke="var(--ink)"
          strokeOpacity="0.38"
          strokeWidth="0.9"
          strokeDasharray="2.5 2"
        />
      </svg>
    )}
    {styleId === 'textured' && (
      <svg viewBox="0 0 42 34" className="w-full h-full">
        <g fill="var(--ink)">
          <circle cx="21" cy="17" r="3.4" opacity="0.9" />
          <circle cx="16" cy="14" r="2.1" opacity="0.76" />
          <circle cx="26" cy="15" r="2.2" opacity="0.8" />
          <circle cx="17" cy="21" r="2.3" opacity="0.72" />
          <circle cx="25" cy="21" r="1.9" opacity="0.7" />
          <circle cx="12.5" cy="18" r="1.3" opacity="0.48" />
          <circle cx="29.5" cy="18.5" r="1.4" opacity="0.5" />
          <circle cx="21" cy="10.5" r="1.5" opacity="0.55" />
          <circle cx="20.5" cy="23.5" r="1.4" opacity="0.52" />
          <circle cx="14.5" cy="11.5" r="1.0" opacity="0.38" />
          <circle cx="27.5" cy="11.5" r="1.1" opacity="0.4" />
        </g>
      </svg>
    )}
  </div>
);


function getStrokePreviewColor(brush: BrushToolType, userColor: string): string {
  if (brush === 'grass') return '#2E8B45';
  if (brush === 'water') return '#0284C7';
  if (brush === 'light') return '#D97706';
  if (brush === 'bubbles') return '#0284C7';
  if (brush === 'sparkles') return '#D97706';
  if (brush === 'stars') return '#D97706';
  if (brush === 'clouds') return '#64748B';
  if (brush === 'leaves') return '#16A34A';
  if (brush === 'foliage') return '#059669';
  if (brush === 'bark') return '#7C5438';
  if (brush === 'sand') return '#B4833E';
  if (brush === 'snow') return '#0284C7';
  if (brush === 'scales') return '#0F766E';
  if (brush === 'feathers') return '#475569';
  if (brush === 'spots') return '#B4691E';
  if (brush === 'wood') return '#8D562E';
  if (brush === 'stone') return '#4B5563';
  if (brush === 'fabric') return '#2563EB';
  if (brush === 'brick') return '#B94730';
  if (brush === 'metal') return '#475569';
  if (brush === 'leather') return '#854D2E';
  if (brush === 'smoke') return '#475569';
  if (brush === 'geoShapes') return '#DB2777';
  if (brush === 'outlineShapes') return '#2563EB';
  if (brush === 'hearts') return '#E11D48';
  if (brush === 'arrows') return '#D97706';
  if (brush === 'halftone') return '#9333EA';
  if (brush === 'stripes') return '#059669';
  if (brush === 'gridPattern') return '#0284C7';
  if (brush === 'hatch') return '#EA580C';
  if (brush === 'chains') return '#475569';
  if (brush === 'fencing') return '#475569';
  if (brush === 'rope') return '#A16227';
  if (brush === 'lace') return '#DB2777';
  if (brush === 'tileWork') return '#0D9488';
  if (brush === 'metalPlate') return '#475569';
  if (brush === 'quilt') return '#DB2777';
  if (brush === 'ink') return '#141418';
  if (brush === 'marker') return '#0284C7';
  if (brush === 'pastel') return '#DB2777';
  if (brush === 'gouache') return '#EA580C';
  if (brush === 'paletteKnife') return '#DC2626';
  if (brush === 'waterSurface') return '#0284C7';
  if (brush === 'flowers') return '#E11D48';
  if (brush === 'rain') return '#2563EB';
  if (brush === 'skin') return '#B86E4E';
  if (brush === 'ribbons') return '#9333EA';
  if (brush === 'speechBubble') return '#334155';
  if (brush === 'fire') return '#EA580C';
  if (brush === 'bokeh') return '#D97706';
  if (brush === 'splatter') return '#7C3AED';
  const upper = userColor.toUpperCase();
  if (
    upper === '#FFFFFF' ||
    upper === '#F4F4F6' ||
    upper === '#ECEEF2' ||
    upper === '#F8F9FB' ||
    upper === '#FAFAFA'
  ) {
    return '#141418';
  }
  return userColor;
}

let glazePreviewScratchCanvas: HTMLCanvasElement | null = null;
let glazePreviewScratchCtx: CanvasRenderingContext2D | null = null;

function renderRealisticPreviewPass(
  targetCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  brush: BrushToolType,
  previewHex: string,
  previewSettings: ToolSettings,
  seed: number,
  points: { x: number; y: number; pressure: number; dt: number; tiltX?: number; tiltY?: number }[],
  skipFinishTaper = false
): void {
  const isGlaze = Boolean(previewSettings.shaderParams?.enabled && previewSettings.shaderParams?.strokeGlazeMode);
  let passCanvas: HTMLCanvasElement | null = null;
  let drawCtx: CanvasRenderingContext2D = targetCtx;
  if (isGlaze) {
    if (!glazePreviewScratchCanvas) {
      glazePreviewScratchCanvas = document.createElement('canvas');
      glazePreviewScratchCanvas.width = w;
      glazePreviewScratchCanvas.height = h;
      glazePreviewScratchCtx = glazePreviewScratchCanvas.getContext('2d');
    } else if (glazePreviewScratchCanvas.width !== w || glazePreviewScratchCanvas.height !== h) {
      glazePreviewScratchCanvas.width = w;
      glazePreviewScratchCanvas.height = h;
    }
    if (glazePreviewScratchCtx) {
      passCanvas = glazePreviewScratchCanvas;
      drawCtx = glazePreviewScratchCtx;
      drawCtx.clearRect(0, 0, w, h);
    }
  }

  let tMs = 100;
  const firstTilt =
    points[0].tiltX !== undefined || points[0].tiltY !== undefined
      ? { tiltX: points[0].tiltX ?? 0, tiltY: points[0].tiltY ?? 0, twist: 0 }
      : undefined;
  const session = createStrokeSession(
    brush,
    previewHex,
    previewSettings,
    points[0].x,
    points[0].y,
    points[0].pressure,
    'pen',
    tMs,
    w,
    h,
    'off',
    seed,
    firstTilt
      ? { sPen: { tiltEnabled: true, tiltStrength: 0.78, initialSample: firstTilt } }
      : undefined
  );
  stampInitialPoint(drawCtx, session);
  for (let i = 1; i < points.length; i++) {
    tMs += points[i].dt;
    const pt = points[i];
    const ptTilt =
      pt.tiltX !== undefined || pt.tiltY !== undefined
        ? { tiltX: pt.tiltX ?? 0, tiltY: pt.tiltY ?? 0, twist: 0 }
        : undefined;
    renderStrokeSegment(drawCtx, session, pt.x, pt.y, pt.pressure, tMs, undefined, ptTilt);
  }
  if (!skipFinishTaper) {
    finishStrokeTaper(drawCtx, session);
  }

  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  if (passCanvas) {
    targetCtx.globalAlpha = previewSettings.opacity;
    targetCtx.drawImage(passCanvas, 0, 0);
  }
  targetCtx.restore();
}

export const HorizontalStrokeSample: React.FC<{
  brush: BrushToolType;
  stampStyle: BrushStampStyle;
  settings: ToolSettings;
  color: string;
  compact?: boolean;
  monochrome?: boolean;
  darkTheme?: boolean;
  previewShape?: TayasuiStrokePreset['previewShape'];
}> = React.memo(({ brush, stampStyle, settings, color, compact = false, monochrome = false, darkTheme, previewShape }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [assetTick, setAssetTick] = useState(0);
  const isDarkTheme =
    darkTheme !== undefined
      ? darkTheme
      : typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';

  const sp = settings.shaderParams;
  const tipImageUrl = sp?.tipImageDataUrl;
  const grainImageUrl = sp?.grainImageDataUrl;
  const dualTipImageUrl = sp?.dualTipImageDataUrl;

  useEffect(() => {
    if (!tipImageUrl && !grainImageUrl && !dualTipImageUrl) return;
    let alive = true;
    const bump = () => {
      if (alive) setAssetTick((n) => n + 1);
    };
    if (tipImageUrl) preloadCustomBrushTip(tipImageUrl, bump);
    if (grainImageUrl) preloadCustomBrushTip(grainImageUrl, bump);
    if (dualTipImageUrl) preloadCustomBrushTip(dualTipImageUrl, bump);
    return () => {
      alive = false;
    };
  }, [tipImageUrl, grainImageUrl, dualTipImageUrl]);

  const isClearWater = Boolean(sp?.clearWaterMode);
  const isWaterLift = Boolean(sp?.waterLiftMode);
  const kritaRole = sp?.kritaPresetRole;
  const previewHex = isClearWater
    ? isDarkTheme
      ? '#7DD3FC'
      : '#38BDF8'
    : isWaterLift
    ? '#141418'
    : kritaRole === 'smudge'
    ? '#F3BE68'
    : monochrome
    ? isDarkTheme
      ? '#F2F3F7'
      : '#141418'
    : getStrokePreviewColor(brush, color);
  const multiSig =
    !monochrome && settings.multiColorEnabled
      ? `${settings.multiColorMode ?? 'gradient'}:${settings.multiColorOrientation ?? 'horizontal'}:${(settings.multiColors ?? []).join(',')}`
      : '0';
  const tipUrlSig = tipImageUrl ? `${tipImageUrl.length}:${tipImageUrl.slice(-24)}` : '';
  const grainUrlSig = grainImageUrl ? `${grainImageUrl.length}:${grainImageUrl.slice(-24)}` : '';
  const dualTipUrlSig = dualTipImageUrl ? `${dualTipImageUrl.length}:${dualTipImageUrl.slice(-24)}` : '';
  const shaderSig = sp?.enabled
    ? `v20:${previewShape ?? ''}:${kritaRole ?? ''}:${sp.clearWaterMode ? 1 : 0}:${sp.waterLiftMode ? 1 : 0}:${sp.sketchesPatternId ?? ''}:${sp.tipShape ?? ''}:${sp.proceduralTipId ?? ''}:${tipUrlSig}:${grainUrlSig}:${sp.dualBrushEnabled ? 1 : 0}:${sp.dualTipId ?? ''}:${dualTipUrlSig}:${sp.grainTextureId ?? ''}:${sp.spacing}:${sp.stippleDotRatio ?? 0}:${sp.roundness}:${sp.hardness}:${sp.minSize ?? ''}:${sp.pressureSize ?? ''}:${sp.pressureCurveGamma ?? 1}:${sp.nibAngleMode ?? ''}:${sp.angle}:${sp.grainDepth}:${sp.grainContrast ?? 1}:${sp.grainBrightness ?? 0}:${sp.toothSoftness ?? 0.35}:${sp.grainScale ?? 1}:${sp.scatter}:${sp.sizeJitter}:${sp.opacityJitter}:${sp.angleJitter}:${sp.strokeGlazeMode ? 1 : 0}:${sp.velocityToDryBreak ?? 0}:${sp.dwellBleed ?? 0}:${sp.entryDwell ?? 0}:${sp.exitDwell ?? 0}:${sp.dilutionFade ?? 0}:${sp.wedgeTaper ?? 0}:${sp.impastoDepth ?? 0}:${settings.size}:${settings.opacity}:${settings.taper ?? 0}:${settings.thinness ?? 0}:${settings.nozzleMode ?? ''}:${settings.wetness ?? 0}:${settings.granulationDensity ?? 0.45}:${settings.wetEdgeBleedRadius ?? 0.42}:${settings.bristleSpread ?? 0}`
    : `v20:${previewShape ?? ''}:${settings.size}:${settings.opacity}:${settings.taper ?? 0}:${settings.thinness ?? 0}:${settings.nozzleMode ?? ''}:${settings.wetness ?? 0}:${settings.granulationDensity ?? 0.45}:${settings.wetEdgeBleedRadius ?? 0.42}:${settings.bristleSpread ?? 0}`;

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Wait for async custom tip / grain PNGs to finish decoding so we never render or cache a fallback circle
    if (!isCustomBrushAssetsReady(sp)) {
      return;
    }

    const cacheKey = `${brush}|${stampStyle}|${previewHex}|${compact ? 1 : 0}|${monochrome ? 1 : 0}|${isDarkTheme ? 1 : 0}|${multiSig}|${shaderSig}|${assetTick}`;
    const cached = strokePreviewCache.get(cacheKey);
    if (cached) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(cached, 0, 0);
      return;
    }

    let cancelled = false;
    const cancelTask = enqueuePreviewTask(() => {
      if (cancelled) return;
      const liveCanvas = ref.current;
      if (!liveCanvas) return;
      const liveCtx = liveCanvas.getContext('2d');
      if (!liveCtx) return;

      const hit = strokePreviewCache.get(cacheKey);
      if (hit) {
        liveCtx.clearRect(0, 0, w, h);
        liveCtx.drawImage(hit, 0, 0);
        return;
      }

      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const octx = offscreen.getContext('2d');
      if (!octx) return;

      const isGeoTile = isGeometricTileTool(brush, stampStyle);
      const isGeoPath = isPathGeometricTool(brush, stampStyle);
      const curSettings = settingsRef.current;
      const sp = curSettings.shaderParams;
      const hasShaderPreset = Boolean(sp?.enabled && !isGeoTile && !isGeoPath && brush !== 'speechBubble');

      const isPencilPreview = hasShaderPreset && brush === 'pencil';
      const isSketchCharcoalPreview =
        hasShaderPreset && brush === 'charcoal' && curSettings.size <= 22;
      const isFineLeadPreview = isPencilPreview && curSettings.size <= 3.1;
      const isFlatShaderPencilPreview =
        isPencilPreview &&
        (sp?.proceduralTipId === 'flatGraphiteBlade' || sp?.nibAngleMode === 'fixedAngle');
      const isShadingPencilPreview =
        isPencilPreview && !isFlatShaderPencilPreview && curSettings.size >= 10;
      const isWideFeathered =
        hasShaderPreset &&
        (brush === 'airbrush' || sp?.proceduralTipId === 'softAirbrush' || sp?.grainTextureId === 'noiseSpeckleGrit');

      const rawPreviewSize = isFineLeadPreview
        ? Math.max(3.6, curSettings.size * 1.48)
        : isFlatShaderPencilPreview
        ? Math.min(20, Math.max(15, curSettings.size * 0.78))
        : isShadingPencilPreview
        ? Math.min(19.5, curSettings.size * 0.76)
        : isPencilPreview
        ? Math.max(4.8, curSettings.size * 1.24)
        : isSketchCharcoalPreview
        ? Math.max(13.5, curSettings.size * 0.9)
        : curSettings.size * 0.64;
      const rolledPreviewSize =
        rawPreviewSize > 17
          ? 17 + Math.log2(1 + (rawPreviewSize - 17) / 14) * 4.4
          : rawPreviewSize;
      const previewMaxSize = isPencilPreview ? 22 : isWideFeathered ? 22 : 25;
      const scaledShaderSize = hasShaderPreset
        ? Math.min(previewMaxSize, Math.max(3.2, rolledPreviewSize))
        : 0;

      const baseSize = hasShaderPreset
        ? scaledShaderSize
        : isGeoTile
        ? 22
        : isGeoPath
        ? brush === 'fencing'
          ? 18
          : 17
        : brush === 'airbrush'
        ? 24
        : brush === 'clouds' || brush === 'smoke' || brush === 'waterSurface'
        ? 18
        : brush === 'pen' || brush === 'pencil' || brush === 'ink'
        ? 8.5
        : brush === 'water' || brush === 'light' || brush === 'marker'
        ? 20
        : brush === 'bubbles' ||
          brush === 'stars' ||
          brush === 'sparkles' ||
          brush === 'bokeh' ||
          brush === 'splatter' ||
          brush === 'flowers' ||
          brush === 'rain' ||
          brush === 'speechBubble' ||
          brush === 'fire' ||
          brush === 'leaves' ||
          brush === 'foliage' ||
          brush === 'snow' ||
          brush === 'feathers' ||
          brush === 'spots' ||
          brush === 'scales' ||
          brush === 'brick' ||
          brush === 'geoShapes' ||
          brush === 'outlineShapes' ||
          brush === 'hearts' ||
          brush === 'arrows' ||
          brush === 'halftone' ||
          brush === 'stripes' ||
          brush === 'gridPattern' ||
          brush === 'hatch'
        ? 13
        : brush === 'grass'
        ? 12
        : brush === 'bark' ||
          brush === 'wood' ||
          brush === 'stone' ||
          brush === 'fabric' ||
          brush === 'metal' ||
          brush === 'leather' ||
          brush === 'sand' ||
          brush === 'skin' ||
          brush === 'ribbons' ||
          brush === 'fur'
        ? 15
        : brush === 'charcoal' ||
          brush === 'pastel' ||
          brush === 'oil' ||
          brush === 'acrylic' ||
          brush === 'gouache' ||
          brush === 'paletteKnife'
        ? 20
        : 15;

      const previewSettings: ToolSettings = {
        ...curSettings,
        multiColorEnabled: monochrome ? false : curSettings.multiColorEnabled,
        stampStyle,
        nozzleMode: hasShaderPreset
          ? curSettings.nozzleMode
          : brush === 'airbrush'
          ? stampStyle === 'flat'
            ? 'mist'
            : stampStyle === 'textured'
            ? 'spatter'
            : 'cone'
          : curSettings.nozzleMode,
        shaderParams: curSettings.shaderParams,
        size: hasShaderPreset
          ? Math.max(2.4, baseSize * (compact ? 0.94 : 1))
          : compact
          ? baseSize * 0.9
          : baseSize,
        opacity: hasShaderPreset
          ? Math.max(0.28, curSettings.opacity)
          : Math.max(0.84, curSettings.opacity),
        taper: hasShaderPreset
          ? curSettings.taper
          : isGeoTile || isGeoPath || brush === 'speechBubble'
          ? 0.06
          : brush === 'grass' ||
            brush === 'bubbles' ||
            brush === 'stars' ||
            brush === 'bokeh' ||
            brush === 'flowers' ||
            brush === 'brick' ||
            brush === 'fabric' ||
            brush === 'scales' ||
            brush === 'geoShapes' ||
            brush === 'outlineShapes' ||
            brush === 'hearts' ||
            brush === 'arrows' ||
            brush === 'halftone' ||
            brush === 'stripes' ||
            brush === 'gridPattern' ||
            brush === 'hatch'
          ? 0.16
          : 0.72,
        thinness: hasShaderPreset
          ? curSettings.thinness
          : isGeoTile || isGeoPath || brush === 'speechBubble'
          ? 0.08
          : 0.32,
      };

      const seed =
        700 +
        (stampStyle === 'flat' ? 23 : stampStyle === 'textured' ? 53 : stampStyle === 'fine' ? 7 : stampStyle === 'block' ? 37 : 0) +
        Math.round((sp?.scatter ?? 0) * 19 + (sp?.angle ?? 0) * 3);

      if (brush === 'speechBubble') {
        const singleSession = createStrokeSession(
          brush,
          previewHex,
          { ...previewSettings, size: compact ? 14.5 : 16 },
          w * 0.5,
          h * 0.52,
          0.92,
          'pen',
          100,
          w,
          h,
          'off',
          seed
        );
        stampInitialPoint(octx, singleSession);
      } else if (hasShaderPreset && sp) {
        // Enable single-pass opacity compositing for EVERY brush preview (not only strokeGlazeMode)
        // since brushEngine applies session.opacity once at the layer/pass composite level.
        const passPreviewSettings: ToolSettings = {
          ...previewSettings,
          shaderParams: {
            ...sp,
            strokeGlazeMode: sp.strokeGlazeMode,
          },
        };
        const renderCurve = (
          curvePts: { x: number; y: number; pressure: number; dt: number; tiltX?: number; tiltY?: number }[],
          curveSeed: number
        ) => {
          const scratch = getPreviewCurveScratch(w, h);
          if (!scratch) return;
          const { canvas: buf, ctx: bctx } = scratch;
          renderRealisticPreviewPass(
            bctx,
            w,
            h,
            brush,
            previewHex,
            {
              ...passPreviewSettings,
              shaderParams: { ...sp, strokeGlazeMode: false },
            },
            curveSeed,
            curvePts,
            true
          );
          const isWetWatercolor =
            brush === 'water' && !isClearWater && !isWaterLift && (curSettings.wetness ?? 0) > 0.35;
          octx.save();
          octx.imageSmoothingEnabled = true;
          octx.imageSmoothingQuality = 'high';
          if (kritaRole === 'eraser') {
            // Authentic eraser preview: checkerboard strip revealed through an ink band by the actual brush tip
            const band = document.createElement('canvas');
            band.width = w;
            band.height = h;
            const bctx2 = band.getContext('2d');
            if (bctx2) {
              const bx = Math.round(w * 0.04);
              const by = Math.round(h * 0.14);
              const bw = Math.round(w * 0.92);
              const bh = Math.round(h * 0.72);
              const cell = 6;
              bctx2.save();
              bctx2.beginPath();
              bctx2.roundRect(bx, by, bw, bh, 6);
              bctx2.clip();
              for (let yy = by; yy < by + bh; yy += cell) {
                for (let xx = bx; xx < bx + bw; xx += cell) {
                  const even = ((Math.floor((xx - bx) / cell) + Math.floor((yy - by) / cell)) & 1) === 0;
                  bctx2.fillStyle = isDarkTheme
                    ? even
                      ? '#3A3A44'
                      : '#26262E'
                    : even
                    ? '#EAEAF0'
                    : '#D2D2DC';
                  bctx2.fillRect(xx, yy, cell, cell);
                }
              }
              bctx2.restore();
              octx.drawImage(band, 0, 0);

              bctx2.clearRect(0, 0, w, h);
              bctx2.fillStyle = isDarkTheme ? 'rgba(235,237,245,0.78)' : 'rgba(28,28,34,0.82)';
              bctx2.beginPath();
              bctx2.roundRect(bx, by, bw, bh, 6);
              bctx2.fill();
              bctx2.globalCompositeOperation = 'destination-out';
              bctx2.globalAlpha = Math.max(0.75, passPreviewSettings.opacity);
              bctx2.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
              octx.drawImage(band, 0, 0);
            }
            band.width = 0;
            band.height = 0;
          } else if (kritaRole === 'blender' || kritaRole === 'smudge') {
            // Painterly color-band backdrop showing blend/smudge drag across soft studio swatches
            const bx = Math.round(w * 0.04);
            const by = Math.round(h * 0.14);
            const bw = Math.round(w * 0.92);
            const bh = Math.round(h * 0.72);
            octx.save();
            octx.beginPath();
            octx.roundRect(bx, by, bw, bh, 6);
            octx.clip();
            const bgGrad = octx.createLinearGradient(bx, 0, bx + bw, 0);
            bgGrad.addColorStop(0, '#8E97B8');
            bgGrad.addColorStop(0.28, '#B696C8');
            bgGrad.addColorStop(0.55, '#99B29E');
            bgGrad.addColorStop(0.8, '#959FC2');
            bgGrad.addColorStop(1, '#B58EB8');
            octx.globalAlpha = isDarkTheme ? 0.62 : 0.76;
            octx.fillStyle = bgGrad;
            octx.fillRect(bx, by, bw, bh);

            if (kritaRole === 'blender') {
              if (typeof octx.filter === 'string') octx.filter = 'blur(2.4px)';
              octx.globalAlpha = 0.55;
              octx.globalCompositeOperation = 'soft-light';
              octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
              octx.filter = 'none';
              octx.globalCompositeOperation = 'source-over';
              octx.globalAlpha = 0.28;
              octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
            } else {
              octx.globalAlpha = Math.max(0.75, passPreviewSettings.opacity);
              octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
            }
            octx.restore();
          } else if (isWaterLift) {
            // Soft blue watercolor wash band with lifted path through the middle
            const band = document.createElement('canvas');
            band.width = w;
            band.height = h;
            const bandCtx = band.getContext('2d');
            if (bandCtx) {
              const grad = bandCtx.createLinearGradient(w * 0.06, 0, w * 0.94, 0);
              grad.addColorStop(0, isDarkTheme ? 'rgba(96, 165, 250, 0.18)' : 'rgba(56, 130, 210, 0.16)');
              grad.addColorStop(0.5, isDarkTheme ? 'rgba(96, 165, 250, 0.52)' : 'rgba(37, 99, 235, 0.44)');
              grad.addColorStop(1, isDarkTheme ? 'rgba(96, 165, 250, 0.18)' : 'rgba(56, 130, 210, 0.16)');
              bandCtx.fillStyle = grad;
              bandCtx.beginPath();
              bandCtx.roundRect(w * 0.06, h * 0.22, w * 0.88, h * 0.56, h * 0.28);
              bandCtx.fill();

              bandCtx.globalCompositeOperation = 'destination-out';
              bandCtx.globalAlpha = 0.78;
              bandCtx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
              octx.drawImage(band, 0, 0, w, h, 0, 0, w, h);
            }
          } else if (isClearWater) {
            // Shimmering transparent clear-water wash with delicate glass specular highlight
            if (typeof octx.filter === 'string') {
              octx.filter = 'blur(2.4px)';
            }
            octx.globalAlpha = 0.24;
            octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
            octx.filter = 'none';
            octx.globalAlpha = 0.34;
            octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
            // Crisp specular water-glint streak along upper crest
            octx.save();
            octx.strokeStyle = isDarkTheme ? 'rgba(224,242,254,0.48)' : 'rgba(255,255,255,0.84)';
            octx.lineWidth = 1.6;
            octx.lineCap = 'round';
            octx.beginPath();
            for (let k = 0; k <= 24; k++) {
              const t = 0.1 + (k / 24) * 0.78;
              const sx = w * (0.06 + t * 0.88);
              const sy = h * (0.5 + Math.sin(t * Math.PI * 2) * 0.12) - 2.6;
              if (k === 0) octx.moveTo(sx, sy);
              else octx.lineTo(sx, sy);
            }
            octx.stroke();
            octx.restore();
          } else if (isWetWatercolor) {
            // Physics-matched watercolor preview honoring exact wetEdgeBleedRadius & granulationDensity
            const bleed = Math.max(0, Math.min(1, curSettings.wetEdgeBleedRadius ?? (sp.proceduralTipId === 'wcSoftCloud' ? 0.86 : 0.48)));
            const gran = Math.max(0, Math.min(1, curSettings.granulationDensity ?? (sp.proceduralTipId === 'wcGranulationPuddle' ? 0.90 : 0.42)));
            const isBloomTip = sp.proceduralTipId === 'wcSoftCloud' || bleed >= 0.72;
            const isGranTip = sp.proceduralTipId === 'wcGranulationPuddle' || gran >= 0.72;

            // 1. Feathered wet-edge bleed halo scaled directly by wetEdgeBleedRadius
            if (typeof octx.filter === 'string' && bleed > 0.18) {
              const haloBlur = (1.1 + bleed * 4.4).toFixed(1);
              octx.filter = `blur(${haloBlur}px)`;
              octx.globalAlpha = Math.min(isBloomTip ? 0.46 : 0.30, passPreviewSettings.opacity * (0.28 + bleed * 0.48));
              octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
              octx.filter = 'none';
            }

            // 2. Primary translucent pigment body
            octx.globalAlpha = isBloomTip
              ? Math.max(0.28, passPreviewSettings.opacity * 0.68)
              : isGranTip
              ? Math.max(0.36, passPreviewSettings.opacity * 0.78)
              : Math.max(0.34, passPreviewSettings.opacity * 0.84);
            octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);

            // 3. Delicate capillary drying edge rim (stronger on controlled Wet Wash than diffused Soft Bloom)
            if (!isBloomTip && bleed >= 0.25) {
              const rimScratch = document.createElement('canvas');
              rimScratch.width = w;
              rimScratch.height = h;
              const rctx = rimScratch.getContext('2d');
              if (rctx) {
                rctx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
                rctx.globalCompositeOperation = 'destination-out';
                if (typeof rctx.filter === 'string') rctx.filter = 'blur(1.4px)';
                rctx.globalAlpha = 0.78;
                rctx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
                rctx.filter = 'none';
                octx.globalAlpha = Math.min(0.46, (0.22 + (1 - bleed * 0.45) * 0.26) * passPreviewSettings.opacity);
                octx.drawImage(rimScratch, 0, 0);
              }
              rimScratch.width = 0;
              rimScratch.height = 0;
            }

            // 4. Sedimentary mineral granulation flocculation clipped cleanly inside stroke alpha
            if (gran > 0.46) {
              const granScratch = document.createElement('canvas');
              granScratch.width = w;
              granScratch.height = h;
              const gctx = granScratch.getContext('2d');
              if (gctx) {
                gctx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
                gctx.globalCompositeOperation = 'source-in';
                let gRng = ((curveSeed * 1664525 + 1013904223) >>> 0) || 1;
                const nextG = () => {
                  gRng = (gRng * 1664525 + 1013904223) >>> 0;
                  return gRng / 4294967296;
                };
                const specks = Math.round(45 + gran * 135);
                gctx.fillStyle = previewHex;
                for (let s = 0; s < specks; s++) {
                  const t = nextG();
                  const sx = w * (0.06 + t * 0.88) + (nextG() - 0.5) * 5;
                  const sy = h * (0.5 + Math.sin(t * Math.PI * 2) * 0.12) + (nextG() - 0.5) * (h * 0.44);
                  const sr = 0.65 + nextG() * (isGranTip ? 1.85 : 1.15);
                  gctx.globalAlpha = (0.22 + nextG() * 0.62) * (isGranTip ? 0.95 : 0.55);
                  gctx.beginPath();
                  gctx.arc(sx, sy, sr, 0, Math.PI * 2);
                  gctx.fill();
                }
                octx.globalAlpha = Math.min(0.85, (gran - 0.35) * 1.15);
                octx.drawImage(granScratch, 0, 0);
              }
              granScratch.width = 0;
              granScratch.height = 0;
            }
          } else if (brush === 'marker') {
            // Translucent Copic alcohol-dye stroke with authentic darker double-pass overlap crease
            octx.globalAlpha = passPreviewSettings.opacity;
            octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
            octx.save();
            octx.globalCompositeOperation = 'multiply';
            octx.globalAlpha = Math.min(0.42, passPreviewSettings.opacity * 0.52);
            octx.beginPath();
            octx.rect(w * 0.52, 0, w * 0.24, h);
            octx.clip();
            octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
            octx.restore();
          } else {
            octx.globalAlpha = passPreviewSettings.opacity;
            octx.drawImage(buf, 0, 0, w, h, 0, 0, w, h);
          }
          octx.restore();
        };

        if (previewShape === 'stipple') {
          // Scattered crisp paint droplets along a gentle S-curve instead of an overlapping line
          let rngState = (seed * 1664525 + 1013904223) >>> 0;
          const nextRand = () => {
            rngState = (rngState * 1664525 + 1013904223) >>> 0;
            return rngState / 4294967296;
          };
          octx.save();
          octx.fillStyle = previewHex;
          const clusters = 28;
          const padY = 6;
          for (let i = 0; i < clusters; i++) {
            const t = i / (clusters - 1);
            const arch = Math.sin(t * Math.PI);
            const cxBase = w * (0.07 + t * 0.86);
            const cyBase = h * (0.5 + Math.sin(t * Math.PI * 2) * 0.13);
            const count = 1 + Math.floor(nextRand() * 2 + arch * 1.1);
            for (let j = 0; j < count; j++) {
              const spreadX = (nextRand() - 0.5) * (9 + arch * 9);
              const spreadY = (nextRand() - 0.5) * (8 + arch * 17);
              const px = Math.max(4, Math.min(w - 4, cxBase + spreadX));
              const py = Math.max(padY, Math.min(h - padY, cyBase + spreadY));
              const sizeRoll = nextRand();
              const r =
                sizeRoll > 0.88
                  ? 2.8 + nextRand() * 2.1
                  : sizeRoll > 0.45
                  ? 1.3 + nextRand() * 1.45
                  : 0.7 + nextRand() * 0.8;
              const rx = r * (0.85 + nextRand() * 0.28);
              const ry = r * (0.82 + nextRand() * 0.26);
              const rot = nextRand() * Math.PI;
              const alpha = (0.55 + nextRand() * 0.45) * passPreviewSettings.opacity;
              octx.globalAlpha = alpha;
              octx.beginPath();
              octx.ellipse(px, py, rx, ry, rot, 0, Math.PI * 2);
              octx.fill();
            }
          }
          octx.restore();
        } else {
          // Expressive single-stroke S-curve preview honoring pressure, fade, and side-lead tilt
          const pts: { x: number; y: number; pressure: number; dt: number; tiltX?: number; tiltY?: number }[] = [];
          const steps = 46;
          const tiltProfile = isFlatShaderPencilPreview
            ? 'none'
            : isShadingPencilPreview
            ? 'shading'
            : isSketchCharcoalPreview
            ? 'charcoal'
            : isPencilPreview && !isFineLeadPreview
            ? 'hb'
            : 'none';
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const arch = Math.sin(t * Math.PI);
            const x = w * (0.06 + t * 0.88);
            const y = h * (0.5 + Math.sin(t * Math.PI * 2) * (isFineLeadPreview ? 0.14 : 0.12));
            const pressure =
              previewShape === 'doubleTaper'
                ? Math.max(0.18, Math.pow(arch, 0.72))
                : previewShape === 'pointed'
                ? 0.16 + Math.pow(t, 0.82) * 0.82
                : previewShape === 'reversePointed'
                ? Math.max(0.16, 0.94 * (1 - Math.pow(t, 1.15) * 0.84))
                : previewShape === 'fade'
                ? t < 0.12
                  ? 0.46 + (t / 0.12) * 0.5
                  : Math.max(0.14, 0.96 * Math.pow(1 - Math.max(0, (t - 0.12) / 0.88), 0.78))
                : previewShape === 'flatChisel'
                ? t < 0.1
                  ? 0.58 + (t / 0.1) * 0.34
                  : t > 0.9
                  ? 0.92 - ((t - 0.9) / 0.1) * 0.34
                  : 0.92
                : isFineLeadPreview
                ? t < 0.08
                  ? 0.65 + (t / 0.08) * 0.32
                  : t > 0.92
                  ? 0.97 - ((t - 0.92) / 0.08) * 0.32
                  : 0.97
                : t < 0.15
                ? 0.32 + (t / 0.15) * 0.64
                : t > 0.84
                ? Math.max(0.22, 0.96 * (1 - (t - 0.84) / 0.16))
                : 0.96;

            let tiltX: number | undefined;
            let tiltY: number | undefined;
            if (tiltProfile === 'shading') {
              // 6B Shading: ramps smoothly into broad tilted side-of-lead velvet shading
              const ramp = Math.min(1, t * 1.45);
              tiltX = 28 + ramp * 34;
              tiltY = 14 + ramp * 20;
            } else if (tiltProfile === 'charcoal') {
              // Sketch Charcoal: expressive slight side-stick grip with bold textured edge
              tiltX = 24 + arch * 16;
              tiltY = 14 + arch * 10;
            } else if (tiltProfile === 'hb') {
              // HB Pencil: subtle natural drafting grip tilt
              tiltX = 18;
              tiltY = 10;
            }
            const hasDryVelBreak = (sp.velocityToDryBreak ?? 0) > 0.18;
            const stepDt = hasDryVelBreak ? Math.max(4, Math.round(14 - t * 9.5)) : 14;
            pts.push({ x, y, pressure, dt: stepDt, tiltX, tiltY });
          }
          renderCurve(pts, seed);
        }
      } else {
        const startX = 10;
        const endX = w - 10;
        const midY = brush === 'grass' ? h * 0.82 : h * 0.5;
        const steps = 18;
        const session = createStrokeSession(
          brush,
          previewHex,
          previewSettings,
          startX,
          midY,
          0.22,
          'pen',
          100,
          w,
          h,
          'off',
          seed
        );
        stampInitialPoint(octx, session);

        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const x = startX + (endX - startX) * t;
          const pressure =
            t < 0.25
              ? 0.2 + (t / 0.25) * 0.72
              : t > 0.92
              ? 0.92 - ((t - 0.92) / 0.08) * 0.22
              : 0.92;
          renderStrokeSegment(octx, session, x, midY, pressure, i * 16);
        }
        finishStrokeTaper(octx, session);
      }

      putPreviewCache(strokePreviewCache, cacheKey, offscreen);
      liveCtx.clearRect(0, 0, w, h);
      liveCtx.drawImage(offscreen, 0, 0);
    });

    return () => {
      cancelled = true;
      cancelTask();
    };
  }, [brush, stampStyle, previewHex, compact, monochrome, isDarkTheme, multiSig, shaderSig, assetTick]);

  return (
    <canvas
      ref={ref}
      width={260}
      height={52}
      className={`w-full ${compact ? 'h-[32px]' : 'h-[34px]'} block ${
        monochrome ? 'accordion-stroke-canvas' : ''
      }`}
    />
  );
});

const smudgeSplitCache = new Map<string, HTMLCanvasElement>();
export const patternSwatchUrlCache = new Map<string, string>();

export const SmudgeSplitPreview: React.FC<{
  mode: BlendToolMode;
  darkTheme: boolean;
}> = React.memo(({ mode, darkTheme }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const inkHex = darkTheme ? '#F2F3F7' : '#141418';

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const key = `v6|${mode}|${inkHex}`;
    const hit = smudgeSplitCache.get(key);
    if (hit) {
      ctx.drawImage(hit, 0, 0);
      return;
    }

    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (!octx) return;

    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    const cy = h * 0.5;
    const startX = 14;
    const endX = w - 14;

    // Helper: draw a clean organic tapered source ink stroke across a given x-span
    const drawSourceWave = (
      target: CanvasRenderingContext2D,
      x0: number,
      x1: number,
      thickStart: number,
      thickEnd: number,
      alphaStart: number,
      alphaEnd: number,
      waveAmp = 3.2
    ) => {
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = x0 + (x1 - x0) * t;
        const y = cy + Math.sin(t * Math.PI * 1.65) * waveAmp;
        const r = (thickStart + (thickEnd - thickStart) * t) * 0.5;
        const a = alphaStart + (alphaEnd - alphaStart) * t;
        if (a <= 0.005 || r <= 0.4) continue;
        target.fillStyle = inkHex;
        target.globalAlpha = a;
        target.beginPath();
        target.arc(x, y, r, 0, Math.PI * 2);
        target.fill();
      }
      target.globalAlpha = 1;
    };

    if (mode === 'soften') {
      // Blur: razor-crisp stroke on the left smoothly defocusing into a wide dreamy Gaussian halo on the right
      const crispLayer = document.createElement('canvas');
      crispLayer.width = w;
      crispLayer.height = h;
      const cctx = crispLayer.getContext('2d');
      if (cctx) {
        cctx.strokeStyle = inkHex;
        cctx.lineCap = 'round';
        cctx.lineWidth = 11;
        cctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          const x = startX + (endX - startX) * t;
          const y = cy + Math.sin(t * Math.PI * 2) * 5.2;
          if (i === 0) cctx.moveTo(x, y);
          else cctx.lineTo(x, y);
        }
        cctx.stroke();

        const blurBand = (radiusPx: number, fadeInStart: number, fadeInEnd: number, fadeOutStart: number, fadeOutEnd: number) => {
          const layer = document.createElement('canvas');
          layer.width = w;
          layer.height = h;
          const lctx = layer.getContext('2d');
          if (!lctx) return;
          if (radiusPx > 0) {
            if (typeof lctx.filter === 'string') {
              lctx.filter = `blur(${radiusPx}px)`;
              lctx.drawImage(crispLayer, 0, 0);
              lctx.filter = 'none';
            } else {
              const down = document.createElement('canvas');
              const scale = Math.max(0.14, 1 / (1 + radiusPx * 0.65));
              down.width = Math.max(8, Math.round(w * scale));
              down.height = Math.max(4, Math.round(h * scale));
              const dctx = down.getContext('2d');
              if (dctx) {
                dctx.imageSmoothingEnabled = true;
                dctx.drawImage(crispLayer, 0, 0, down.width, down.height);
                (lctx as CanvasRenderingContext2D).imageSmoothingEnabled = true;
                (lctx as CanvasRenderingContext2D).drawImage(down, 0, 0, w, h);
              }
            }
          } else {
            lctx.drawImage(crispLayer, 0, 0);
          }
          // Smooth horizontal window mask so blur ramps organically without any hard seam
          const maskGrad = lctx.createLinearGradient(0, 0, w, 0);
          maskGrad.addColorStop(0, fadeInStart <= 0 ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0)');
          if (fadeInStart > 0) maskGrad.addColorStop(fadeInStart, 'rgba(255,255,255,0)');
          if (fadeInEnd > fadeInStart && fadeInEnd < 1) maskGrad.addColorStop(fadeInEnd, 'rgba(255,255,255,1)');
          if (fadeOutStart < 1 && fadeOutStart > fadeInEnd) maskGrad.addColorStop(fadeOutStart, 'rgba(255,255,255,1)');
          if (fadeOutEnd < 1) maskGrad.addColorStop(fadeOutEnd, 'rgba(255,255,255,0)');
          maskGrad.addColorStop(1, fadeOutEnd >= 1 ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0)');
          lctx.globalCompositeOperation = 'destination-in';
          lctx.fillStyle = maskGrad;
          lctx.fillRect(0, 0, w, h);
          lctx.globalCompositeOperation = 'source-over';
          octx.drawImage(layer, 0, 0);
        };

        blurBand(0, 0, 0, 0.24, 0.46);
        blurBand(2.6, 0.22, 0.44, 0.56, 0.76);
        blurBand(6.2, 0.48, 0.72, 1, 1);
      }
    } else if (mode === 'watercolor') {
      // Water Blend: rich wet pigment pool on left blooming into soft translucent diluted clouds & water rings
      const washCanvas = document.createElement('canvas');
      washCanvas.width = w;
      washCanvas.height = h;
      const wctx = washCanvas.getContext('2d');
      if (wctx) {
        // Organic wet pigment blooms expanding & diluting left -> right
        const lobes = [
          { x: 36, y: cy + 1, rx: 22, ry: 12.5, a: 0.88, ring: 0.14 },
          { x: 64, y: cy - 2, rx: 25, ry: 14.5, a: 0.72, ring: 0.16 },
          { x: 98, y: cy + 2.5, rx: 28, ry: 16.5, a: 0.52, ring: 0.18 },
          { x: 136, y: cy - 2.5, rx: 32, ry: 18, a: 0.36, ring: 0.16 },
          { x: 176, y: cy + 1.5, rx: 34, ry: 19, a: 0.23, ring: 0.14 },
          { x: 214, y: cy - 0.5, rx: 30, ry: 17.5, a: 0.13, ring: 0.1 },
        ];
        for (const lobe of lobes) {
          wctx.save();
          wctx.translate(lobe.x, lobe.y);
          wctx.scale(1, lobe.ry / lobe.rx);
          const g = wctx.createRadialGradient(0, 0, lobe.rx * 0.08, 0, 0, lobe.rx);
          g.addColorStop(0, inkHex);
          g.addColorStop(0.68, inkHex);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          wctx.globalAlpha = lobe.a;
          wctx.fillStyle = g;
          wctx.beginPath();
          wctx.arc(0, 0, lobe.rx, 0, Math.PI * 2);
          wctx.fill();

          // Delicate capillary watercolor backrun rim
          wctx.globalAlpha = lobe.ring;
          wctx.strokeStyle = inkHex;
          wctx.lineWidth = 1.6;
          wctx.beginPath();
          wctx.arc(0, 0, lobe.rx * 0.82, 0, Math.PI * 2);
          wctx.stroke();
          wctx.restore();
        }
        // Softly diffuse through the real watercolor blend engine across the wet transition
        const wcSession = createBlendSession(
          wctx,
          72,
          cy,
          {
            ...DEFAULT_TOOL_SETTINGS.blend,
            size: 28,
            opacity: 0.72,
            blendModeType: 'watercolor',
            blendPressureEnabled: false,
            smoothing: 0.1,
          },
          w,
          h,
          'off',
          'pen',
          0.9,
          undefined,
          100
        );
        for (let i = 1; i <= 22; i++) {
          const t = i / 22;
          applyBlendSegment(
            wctx,
            wcSession,
            72 + t * 150,
            cy + Math.sin(t * Math.PI * 2) * 3.5,
            false,
            0.85,
            100 + i * 16,
            0.8
          );
        }
        octx.drawImage(washCanvas, 0, 0);
      }
    } else if (mode === 'stipple') {
      // Stipple: crisp tapered ink source on the left breaking into an airy fan of varied pigment dots
      drawSourceWave(octx, startX, 82, 13, 10, 0.94, 0.84, 3);
      let rngState = 48271;
      const rand = () => {
        rngState = (rngState * 1664525 + 1013904223) >>> 0;
        return rngState / 4294967296;
      };
      octx.fillStyle = inkHex;
      const cols = 34;
      for (let i = 0; i < cols; i++) {
        const t = i / (cols - 1);
        const cxBase = 74 + t * (endX - 74);
        const cyBase = cy + Math.sin((0.28 + t * 0.72) * Math.PI * 2) * 5.2;
        const spreadY = 5.5 + t * 12.5;
        const dotCount = Math.max(1, Math.round(5.4 * (1 - t * 0.68)));
        for (let d = 0; d < dotCount; d++) {
          const dx = (rand() - 0.5) * 9.5;
          const dy = (rand() - 0.5) * 2 * spreadY * (0.4 + rand() * 0.6);
          const px = Math.max(startX, Math.min(endX, cxBase + dx));
          const py = Math.max(5, Math.min(h - 5, cyBase + dy));
          const r = Math.max(0.75, (2.6 - t * 1.45) * (0.55 + rand() * 0.85));
          const alpha = Math.max(0.14, (0.92 - t * 0.72) * (0.65 + rand() * 0.35));
          octx.globalAlpha = alpha;
          octx.beginPath();
          octx.arc(px, py, r, 0, Math.PI * 2);
          octx.fill();
        }
      }
      octx.globalAlpha = 1;
    } else if (mode === 'grain') {
      // Grain Rub: solid ink anchor on left dry-rubbed rightward across real cold-press paper tooth
      const body = document.createElement('canvas');
      body.width = w;
      body.height = h;
      const bctx = body.getContext('2d', { willReadFrequently: true });
      if (bctx) {
        // Solid anchor on left + broad fading dry-rubbed swath to right
        const grad = bctx.createLinearGradient(startX, 0, endX, 0);
        grad.addColorStop(0, inkHex);
        grad.addColorStop(0.28, inkHex);
        grad.addColorStop(0.68, inkHex);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        bctx.fillStyle = grad;
        for (let i = 0; i <= 54; i++) {
          const t = i / 54;
          const x = startX + (endX - startX) * t;
          const y = cy + Math.sin(t * Math.PI * 1.8) * 4.2;
          const r = 7.2 + Math.sin(t * Math.PI * 0.85) * 5.2 * (1 - t * 0.22);
          bctx.globalAlpha = t < 0.26 ? 0.96 : Math.max(0.05, 0.94 * Math.pow(1 - (t - 0.26) / 0.74, 0.85));
          bctx.beginPath();
          bctx.arc(x, y, r, 0, Math.PI * 2);
          bctx.fill();
        }
        bctx.globalAlpha = 1;

        // Modulate rubbed portion through real seamless cold-press paper grain
        const grainCanvas = getSeamlessGrainCanvas('coldPressWatercolor', 128);
        const gctx = grainCanvas.getContext('2d', { willReadFrequently: true });
        if (gctx) {
          const gData = gctx.getImageData(0, 0, 128, 128).data;
          const img = bctx.getImageData(0, 0, w, h);
          const data = img.data;
          for (let row = 0; row < h; row++) {
            const gy = ((row * 1.35) | 0) & 127;
            for (let col = 0; col < w; col++) {
              const aIdx = (row * w + col) * 4 + 3;
              const a = data[aIdx];
              if (a === 0) continue;
              const rubT = Math.max(0, Math.min(1, (col - 58) / (w - 86)));
              if (rubT <= 0) continue;
              const gx = ((col * 1.35) | 0) & 127;
              const tooth = gData[(gy * 128 + gx) * 4] / 255;
              // Progressive dry-rub tooth breakthrough so valleys open cleanly into textured paper speckles
              const threshold = rubT * 0.56;
              const grainMask = Math.max(0, Math.min(1, (tooth - threshold) / 0.36));
              const blend = 1 - rubT * 0.92 + rubT * 0.92 * grainMask;
              data[aIdx] = Math.round(a * blend);
            }
          }
          bctx.putImageData(img, 0, 0);
        }
        octx.drawImage(body, 0, 0);
      }
    } else {
      // Smudge: rich smooth ink stroke on left dragged seamlessly rightward into a silky tapering comet tail
      const smudgeCanvas = document.createElement('canvas');
      smudgeCanvas.width = w;
      smudgeCanvas.height = h;
      const sctx = smudgeCanvas.getContext('2d', { willReadFrequently: true });
      if (sctx) {
        // Draw crisp left ink body that softens gradually through mid-stroke
        const steps = 64;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = startX + (endX - startX) * t;
          const y = cy + Math.sin(t * Math.PI * 1.8) * 4.5;
          const r = t < 0.32 ? 7.2 : Math.max(2.2, 7.2 * (1 - ((t - 0.32) / 0.68) * 0.62));
          const a =
            t < 0.3
              ? 0.96
              : Math.max(0, 0.96 * Math.pow(1 - (t - 0.3) / 0.7, 1.55));
          if (a <= 0.008) continue;
          const g = sctx.createRadialGradient(x, y, r * (t < 0.3 ? 0.62 : 0.12), x, y, r * (1 + t * 0.65));
          g.addColorStop(0, inkHex);
          g.addColorStop(t < 0.3 ? 0.85 : 0.48, inkHex);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          sctx.globalAlpha = a;
          sctx.fillStyle = g;
          sctx.beginPath();
          sctx.arc(x, y, r * (1 + t * 0.65), 0, Math.PI * 2);
          sctx.fill();
        }
        sctx.globalAlpha = 1;

        // Pull the real live smudge engine over the transition zone so the streak feels authentically smeared
        const session = createBlendSession(
          sctx,
          76,
          cy + Math.sin(0.28 * Math.PI * 1.8) * 4.5,
          {
            ...DEFAULT_TOOL_SETTINGS.blend,
            size: 24,
            opacity: 0.88,
            blendModeType: 'smudge',
            blendPressureEnabled: false,
            smoothing: 0.1,
          },
          w,
          h,
          'off',
          'pen',
          0.92,
          undefined,
          100
        );
        for (let i = 1; i <= 26; i++) {
          const t = i / 26;
          const sx = 76 + t * (endX - 76);
          const sy = cy + Math.sin((0.28 + t * 0.72) * Math.PI * 1.8) * 4.5;
          applyBlendSegment(sctx, session, sx, sy, false, 0.92 * (1 - t * 0.35), 100 + i * 16, 0.12);
        }
        octx.drawImage(smudgeCanvas, 0, 0);
      }
    }

    smudgeSplitCache.set(key, off);
    ctx.drawImage(off, 0, 0);
  }, [mode, inkHex]);

  return (
    <canvas
      ref={ref}
      width={260}
      height={52}
      className="w-full h-[32px] block"
    />
  );
});

export const UtilityStrokeSample: React.FC<{
  kind: 'smudge' | 'eraser';
  variant: string;
  darkTheme?: boolean;
}> = React.memo(({ kind, variant, darkTheme }) => {
  if (kind === 'smudge') {
    const isDark =
      darkTheme !== undefined
        ? darkTheme
        : typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
    return <SmudgeSplitPreview mode={variant as BlendToolMode} darkTheme={isDark} />;
  }
  const isSoft = variant === 'soft';
  const isKneaded = variant === 'kneaded';
  const isTextured = variant === 'textured' || variant === 'grain' || variant === 'stipple';
  const maskId = `er-mask-${variant}`;
  const blurId = `er-blur-${variant}`;
  const gradId = `er-grad-${variant}`;
  return (
    <svg
      viewBox="0 0 240 30"
      fill="none"
      className="w-full h-[26px] block"
      aria-hidden="true"
    >
      <defs>
        {(isSoft || isKneaded) && (
          <filter id={blurId} x="-10%" y="-40%" width="120%" height="180%">
            <feGaussianBlur stdDeviation={isSoft ? '2.4' : '1.4'} />
          </filter>
        )}
        {isKneaded && (
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#000000" stopOpacity="0.22" />
            <stop offset="45%" stopColor="#000000" stopOpacity="0.68" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.38" />
          </linearGradient>
        )}
        <mask id={maskId}>
          <rect x="0" y="0" width="240" height="30" fill="#FFFFFF" />
          <path
            d="M18 16C74 11 162 20 222 14"
            stroke={isKneaded ? `url(#${gradId})` : '#000000'}
            strokeWidth={isSoft ? '13' : isKneaded ? '14' : isTextured ? '10' : '9.5'}
            strokeLinecap="round"
            strokeDasharray={isTextured ? '4 3 1.5 2.5 7 3' : undefined}
            strokeOpacity={isTextured ? '0.88' : isSoft ? '0.94' : '1'}
            filter={isSoft || isKneaded ? `url(#${blurId})` : undefined}
          />
        </mask>
      </defs>
      <path
        d="M12 22L28 8M26 22L42 8M40 22L56 8M54 22L70 8M68 22L84 8M82 22L98 8M96 22L112 8M110 22L126 8M124 22L140 8M138 22L154 8M152 22L168 8M166 22L182 8M180 22L196 8M194 22L210 8M208 22L224 8"
        stroke="var(--ink)"
        strokeWidth="1.6"
        strokeOpacity="0.34"
        strokeLinecap="round"
        mask={`url(#${maskId})`}
      />
      <path
        d="M18 16C74 11 162 20 222 14"
        stroke="var(--ink)"
        strokeWidth={isSoft ? '13' : isKneaded ? '14' : '9.5'}
        strokeLinecap="round"
        strokeOpacity={isKneaded ? '0.09' : '0.06'}
      />
    </svg>
  );
});

/**
 * Single-dab brush footprint preview badge (cached offscreen + budgeted rAF queue).
 */
export const FootprintStampBadge: React.FC<{
  brush: BrushToolType;
  stampStyle: BrushStampStyle;
  settings: ToolSettings;
  color: string;
  active: boolean;
}> = ({ brush, stampStyle, settings, color, active }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [tipTick, setTipTick] = useState(0);

  const sp = settings.shaderParams;
  const tipImageUrl = sp?.tipImageDataUrl;
  useEffect(() => {
    if (!tipImageUrl) return;
    let alive = true;
    preloadCustomBrushTip(tipImageUrl, () => {
      if (alive) setTipTick((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [tipImageUrl]);

  const previewHex = sp?.clearWaterMode ? '#38BDF8' : getStrokePreviewColor(brush, color);
  const fpSig = sp?.enabled
    ? `${sp.clearWaterMode ? 1 : 0}:${sp.tipShape ?? ''}:${sp.proceduralTipId ?? ''}:${tipImageUrl ? tipImageUrl.slice(-20) : ''}:${sp.roundness}:${sp.hardness}:${sp.angle}`
    : 'std';

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cacheKey = `${brush}|${stampStyle}|${previewHex}|${fpSig}|${tipTick}`;
    const cached = footprintPreviewCache.get(cacheKey);
    if (cached) {
      ctx.drawImage(cached, 0, 0);
      return;
    }

    let cancelled = false;
    const cancelTask = enqueuePreviewTask(() => {
      if (cancelled) return;
      const liveCanvas = ref.current;
      if (!liveCanvas) return;
      const liveCtx = liveCanvas.getContext('2d');
      if (!liveCtx) return;

      const hit = footprintPreviewCache.get(cacheKey);
      if (hit) {
        liveCtx.clearRect(0, 0, w, h);
        liveCtx.drawImage(hit, 0, 0);
        return;
      }

      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const octx = offscreen.getContext('2d');
      if (!octx) return;
      renderBrushFootprint(octx, brush, stampStyle, settingsRef.current, previewHex, w, h);
      putPreviewCache(footprintPreviewCache, cacheKey, offscreen);
      liveCtx.clearRect(0, 0, w, h);
      liveCtx.drawImage(offscreen, 0, 0);
    });

    return () => {
      cancelled = true;
      cancelTask();
    };
  }, [brush, stampStyle, previewHex, fpSig, tipTick]);

  return (
    <canvas
      ref={ref}
      width={56}
      height={44}
      className={`w-[42px] h-[34px] rounded-lg bg-[#F3F4F6] border shrink-0 block ${
        active ? 'border-[#E85D3F]/80' : 'border-black/10'
      }`}
    />
  );
};
