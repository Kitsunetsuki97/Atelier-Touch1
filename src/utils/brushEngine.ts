/**
 * Atelier Touch — Clean Dab-Based Brush Engine (v2, Rebuilt from Scratch)
 *
 * A single, predictable, fast rendering pipeline with zero legacy overrides:
 *  - Pull-string rope stabilizer + low-pass tremor filter + cubic Catmull-Rom smoothing
 *  - Unified stamp/dab renderer honoring every BrushShaderParams field honestly
 *  - Exact color preservation (zero hue drift when colorRandomness === 0)
 *  - Sub-pixel high-quality anti-aliasing & world-locked seamless paper tooth
 *  - Full symmetry (vertical, horizontal, quadrant, 8-way mandala)
 *  - Clean Smudge/Bloom/Grain blend engine, scanline flood fill, shapes & predicted tip
 */

import {
  AirbrushNozzleMode,
  BlendSmoothingCurve,
  BlendToolMode,
  BrushFlavor,
  BrushShaderParams,
  BrushStampStyle,
  BrushToolType,
  DEFAULT_BLEND_SMOOTHING_CURVE,
  DEFAULT_BRUSH_SHADER_PARAMS,
  DirtyRect,
  EraserStyle,
  MultiColorMode,
  MultiColorOrientation,
  PaperTextureMode,
  PatternPlacementMode,
  SPenInputSample,
  SPenPressureCurve,
  StabilizerMode,
  SymmetryMode,
  ToolSettings,
  ToolType,
  VectorPoint,
  VectorStrokeOp,
} from '../types/studio';
import { clamp, hexToRgb, rgbToHex, RGB } from './color';
import {
  mixKubelkaMunkHex,
  mixKubelkaMunkRgb,
  sampleKubelkaMunkPalette,
} from './kubelkaMunk';
import {
  computeSPenTiltMetrics,
  evaluateSPenPressureCurve,
  normalizeSPenHardwarePressure,
} from './sPenUtils';
import { HISTORY_TILE_SIZE } from './tiledHistory';
import {
  ProceduralTipId,
  SeamlessGrainId,
  getProceduralTipCanvas,
  getSeamlessGrainCanvas,
} from './brushes';
import { getExternalBrushTipCanvas } from '../assets/textures/brushTipManifest';
import { getGlobalCanvasPaperState } from './paperTexture';

function mapCanvasPaperToGrain(mode: PaperTextureMode): SeamlessGrainId | null {
  switch (mode) {
    case 'sketch':
      return 'fluffySketchTooth';
    case 'hot-press':
      return 'fineToothSketchbook';
    case 'cold-press':
      return 'coldPressWatercolor';
    case 'rough-watercolor':
      return 'roughCottonRag';
    case 'laid-charcoal':
      return 'laidCharcoalPaper';
    case 'canvas-weave':
      return 'stretchedCanvasWeave';
    default:
      return null;
  }
}

/* ─── Public Types ─── */

export type VectorToolType = Exclude<ToolType, 'fill' | 'blend'>;

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
  timestamp: number;
}

export interface CatmullRomNode {
  x: number;
  y: number;
  pressure: number;
  tiltMag: number;
  velocity: number;
}

export interface PredictedCanvasPoint {
  x: number;
  y: number;
  pressure: number;
}

export interface CanvasPigmentSample {
  r: number;
  g: number;
  b: number;
  wetness: number;
}

export type CanvasPigmentSampler = (
  canvasX: number,
  canvasY: number,
  out: CanvasPigmentSample
) => boolean;

export interface BristleReservoir {
  slots: number;
  offsets: Float32Array;
  widthMul: Float32Array;
  staggers: Float32Array;
  loads: Float32Array;
  ridgeBias: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  dirty: Uint8Array;
  lastMixDist: number;
  initializedFromHex: string;
}

export interface StrokeAssistOptions {
  globalStabilization?: number;
  globalMotionFiltering?: number;
  viewportScale?: number;
  rightHanded?: boolean;
  sPen?: {
    pressureEnabled?: boolean;
    pressureOpacity?: number;
    pressureCurve?: SPenPressureCurve;
    tiltEnabled?: boolean;
    tiltStrength?: number;
    azimuthEnabled?: boolean;
    initialSample?: SPenInputSample;
  };
}

export interface ActiveStrokeSession {
  tool: VectorToolType;
  stampStyle: BrushStampStyle;
  brushFlavor?: BrushFlavor;
  eraserStyle: EraserStyle;
  color: string;
  activeColor: string;
  size: number;
  opacity: number;
  taper: number;
  thinness: number;
  streamline: number;
  ropeStabilization: number;
  stabilizerMode: StabilizerMode;
  ropeScreenPx: number;
  ropeRadius: number;
  ropeX: number;
  ropeY: number;
  ropeRawX: number;
  ropeRawY: number;
  ropePulled: boolean;
  smoothing: number;
  motionFiltering: number;
  motionWindow: { x: number; y: number }[];
  nozzleSpread: number;
  nozzleMode: AirbrushNozzleMode;
  scatterRandomness: number;
  colorRandomness: number;
  bristleSpread: number;
  wetness: number;
  mixSpeed: number;
  mixDryPaint: boolean;
  pigmentMixing: boolean;
  multiColorEnabled: boolean;
  multiColorMode: MultiColorMode;
  multiColorOrientation: MultiColorOrientation;
  multiColors: string[];
  stampIndex: number;
  symmetry: SymmetryMode;
  canvasWidth: number;
  canvasHeight: number;
  pointerType: string;
  lastPoint: StrokePoint;
  lastMid: { x: number; y: number };
  lastRaw: { x: number; y: number };
  lastVelocity: { vx: number; vy: number };
  lastAngle: number;
  smoothedVelocity: number;
  smoothedPressure: number;
  totalDistance: number;
  catmullRing: CatmullRomNode[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  frameMinX: number;
  frameMinY: number;
  frameMaxX: number;
  frameMaxY: number;
  tileCols: number;
  tileRows: number;
  dirtyTileMask: Uint8Array;
  initialSeed: number;
  rngState: number;
  recordedPoints: VectorPoint[];
  sPenPressureEnabled: boolean;
  sPenPressureOpacity: number;
  sPenPressureCurve: SPenPressureCurve;
  sPenTiltEnabled: boolean;
  sPenTiltStrength: number;
  sPenAzimuthEnabled: boolean;
  rightHanded: boolean;
  smoothedTiltMag: number;
  tiltAzimuthRad: number;
  barrelTwistRad: number;
  nextGeoDist: number;
  geoNodeCount: number;
  lastGeoAnchors: { x: number; y: number }[] | null;
  nextStampDist: number;
  strokeStampCount: number;
  patternPlacement: PatternPlacementMode;
  patternScale: number;
  patternAngleRad: number;
  shaderParams?: BrushShaderParams;
  grainOffsetX: number;
  grainOffsetY: number;
  nextDualDist: number;
  patternOrigin: { x: number; y: number };
  patternAngleLocked: boolean;
  /** True for clean, crisp round ink/fineliner strokes rendered with analytical sub-pixel AA paths. */
  smoothInkActive?: boolean;
  smoothInkLast?: { x: number; y: number; r: number; a: number };
  smoothInkMid?: { x: number; y: number; r: number; a: number };
  patternLockedAngleRad: number;
  geoPatternHasPainted: boolean;
  flowSmoothedAngle: number | null;
  lastFlowEdges:
    | { lx: number; ly: number; rx: number; ry: number; nx: number; ny: number }[]
    | null;
  bristleReservoir?: BristleReservoir;
  sampleCanvasPigment?: CanvasPigmentSampler;
  clearWaterMode?: boolean;
  waterLiftMode?: boolean;
  whiteAsWaterMode?: boolean;
  samplePaperMoisture?: (cx: number, cy: number) => number;
  onLiveWetPigment?: (
    cx: number,
    cy: number,
    radius: number,
    hex: string,
    alpha: number,
    wetness: number
  ) => void;
  onLiveClearWater?: (cx: number, cy: number, radius: number, alpha: number) => void;
  hasLiveWetInjected?: boolean;
}

export interface BlendSession {
  size: number;
  strength: number;
  mode: BlendToolMode;
  symmetry: SymmetryMode;
  canvasWidth: number;
  canvasHeight: number;
  lastX: number;
  lastY: number;
  lastTimestamp: number;
  pointerType: string;
  pressureEnabled: boolean;
  pressureSensitivity: number;
  smoothing: number;
  smoothingCurve: BlendSmoothingCurve;
  smoothedPressure: number;
  smoothedVelocity: number;
  sPenPressureEnabled: boolean;
  sPenPressureCurve: SPenPressureCurve;
  carryCanvas: HTMLCanvasElement;
  sampleCanvas: HTMLCanvasElement;
  blurCanvas: HTMLCanvasElement;
  carryCtx?: CanvasRenderingContext2D | null;
  sampleCtx?: CanvasRenderingContext2D | null;
  blurCtx?: CanvasRenderingContext2D | null;
  sampleSourceCanvas?: HTMLCanvasElement | null;
  sampleSourceCtx?: CanvasRenderingContext2D | null;
  cachedMaskKey?: string;
  tiltEnabled?: boolean;
  tiltStrength?: number;
  hasCarried: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  onWaterDeposit?: (cx: number, cy: number, radius: number, alpha: number) => void;
}

/* ─── Internal Helpers & Caches ─── */

const MANDALA_SLICES = 8;
const MANDALA_ANGLES = new Float64Array(MANDALA_SLICES);
const MANDALA_COS = new Float64Array(MANDALA_SLICES);
const MANDALA_SIN = new Float64Array(MANDALA_SLICES);
for (let i = 0; i < MANDALA_SLICES; i++) {
  const a = (i * Math.PI * 2) / MANDALA_SLICES;
  MANDALA_ANGLES[i] = a;
  MANDALA_COS[i] = Math.cos(a);
  MANDALA_SIN[i] = Math.sin(a);
}

const SCRATCH_CAP = 512;
const SCRATCH_TIERS = [64, 128, 256, 512] as const;
interface GpuScratchEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tierSize: number;
  tierIdx: number;
  dirtyDim: number;
}
const gpuDabScratchPool: (GpuScratchEntry | null)[] = [null, null, null, null];

interface GrainMaskCacheEntry {
  canvas: HTMLCanvasElement;
  patterns: (CanvasPattern | null)[];
}
const grainMaskCache = new Map<string, GrainMaskCacheEntry>();
let grainMaskUploadCanvas: HTMLCanvasElement | null = null;
let grainMaskUploadCtx: CanvasRenderingContext2D | null = null;
let grainMaskUploadImg: ImageData | null = null;

const customTipImageCache = new Map<string, HTMLImageElement>();
const customTipFailedSet = new Set<string>();
const tintedTipCache = new Map<string, HTMLCanvasElement>();
const grainFieldCache = new Map<
  SeamlessGrainId,
  { size: number; data: Float32Array; isPow2: boolean; mask: number }
>();
const customGrainFieldCache = new Map<
  string,
  { size: number; data: Float32Array; isPow2: boolean; mask: number }
>();

const tempPigmentSample: CanvasPigmentSample = { r: 0, g: 0, b: 0, wetness: 0 };

function nextRand(session: ActiveStrokeSession): number {
  let x = session.rngState | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  session.rngState = x;
  return (x >>> 0) / 4294967296;
}

function smoothstep01(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  return smoothstep01((x - edge0) / (edge1 - edge0));
}

function get2dCtx(
  canvas: HTMLCanvasElement,
  willReadFrequently = false
): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d', willReadFrequently ? { willReadFrequently: true } : undefined);
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = willReadFrequently ? 'high' : 'low';
  }
  return ctx;
}

function ensureTieredDabScratch(dim: number): GpuScratchEntry | null {
  if (typeof document === 'undefined') return null;
  let tierIdx = SCRATCH_TIERS.length - 1;
  for (let i = 0; i < SCRATCH_TIERS.length; i++) {
    if (dim <= SCRATCH_TIERS[i]) {
      tierIdx = i;
      break;
    }
  }
  let entry = gpuDabScratchPool[tierIdx];
  if (!entry) {
    const tierSize = SCRATCH_TIERS[tierIdx];
    const canvas = document.createElement('canvas');
    canvas.width = tierSize;
    canvas.height = tierSize;
    // Keep strictly GPU-accelerated (no willReadFrequently) to avoid CPU→GPU texture upload stalls.
    const ctx = get2dCtx(canvas, false);
    if (!ctx) return null;
    entry = { canvas, ctx, tierSize, tierIdx, dirtyDim: 0 };
    gpuDabScratchPool[tierIdx] = entry;
  }
  return entry;
}

function getGrainMaskPattern(
  grainId: string,
  grainField: { size: number; data: Float32Array },
  grainContrast: number,
  grainBrightness: number,
  toothSoftness: number,
  wetBlend: number,
  activeDepth: number,
  dryThreshold: number,
  targetCtx: CanvasRenderingContext2D,
  tierIdx: number
): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  const qContrast = Math.round(grainContrast * 20);
  const qBright = Math.round(grainBrightness * 20);
  const qSoft = Math.round(toothSoftness * 20);
  const qWet = Math.round(wetBlend * 10);
  const qDepth = Math.round(activeDepth * 14);
  const qThresh = Math.round(dryThreshold * 14);
  const key = `${grainId}|${qContrast}|${qBright}|${qSoft}|${qWet}|${qDepth}|${qThresh}`;

  let entry = grainMaskCache.get(key);
  if (entry) {
    // Refresh LRU order
    grainMaskCache.delete(key);
    grainMaskCache.set(key, entry);
  } else {
    const fSize = grainField.size;
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = fSize;
    maskCanvas.height = fSize;
    const mctx = get2dCtx(maskCanvas, false);
    if (!mctx) return null;

    if (!grainMaskUploadCanvas || grainMaskUploadCanvas.width !== fSize) {
      grainMaskUploadCanvas = document.createElement('canvas');
      grainMaskUploadCanvas.width = fSize;
      grainMaskUploadCanvas.height = fSize;
      grainMaskUploadCtx = grainMaskUploadCanvas.getContext('2d');
      grainMaskUploadImg = grainMaskUploadCtx ? grainMaskUploadCtx.createImageData(fSize, fSize) : null;
    }
    const img = grainMaskUploadImg ?? mctx.createImageData(fSize, fSize);
    const out = img.data;
    const field = grainField.data;
    const cVal = qContrast / 20;
    const bVal = qBright / 20;
    const softHalf = Math.max(0.04, (qSoft / 20) * 0.58);
    const tVal = qThresh / 14;
    const lowEdge = tVal - softHalf;
    const invSoftSpan = 1 / Math.max(0.001, 2 * softHalf);
    const wVal = qWet / 10;
    const dryWeight = 1 - wVal;
    const dVal = qDepth / 14;
    const baseDepth = 1 - dVal;
    const len = field.length;

    for (let i = 0; i < len; i++) {
      let g = (field[i] - 0.5) * cVal + 0.5 + bVal;
      g = g < 0 ? 0 : g > 1 ? 1 : g;
      let t = (g - lowEdge) * invSoftSpan;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dryDeposit = t * t * (3 - 2 * t);
      let valleyPool = 0.45 + (1 - g) * 0.55;
      if (valleyPool > 1) valleyPool = 1;
      const deposit = dryDeposit * dryWeight + valleyPool * wVal;
      let mult = baseDepth + dVal * deposit;
      mult = mult < 0 ? 0 : mult > 1 ? 1 : mult;
      const off = i * 4;
      out[off] = 255;
      out[off + 1] = 255;
      out[off + 2] = 255;
      out[off + 3] = (mult * 255 + 0.5) | 0;
    }
    mctx.putImageData(img, 0, 0);

    entry = { canvas: maskCanvas, patterns: [null, null, null, null] };
    if (grainMaskCache.size >= 96) {
      const oldestKey = grainMaskCache.keys().next().value;
      if (oldestKey !== undefined) grainMaskCache.delete(oldestKey);
    }
    grainMaskCache.set(key, entry);
  }

  let pat = entry.patterns[tierIdx];
  if (!pat) {
    pat = targetCtx.createPattern(entry.canvas, 'repeat');
    entry.patterns[tierIdx] = pat;
  }
  return pat;
}

function setCachedTintedTip(key: string, canvas: HTMLCanvasElement): void {
  if (tintedTipCache.has(key)) {
    tintedTipCache.delete(key);
  } else if (tintedTipCache.size >= 128) {
    const firstKey = tintedTipCache.keys().next().value;
    if (firstKey !== undefined) tintedTipCache.delete(firstKey);
  }
  tintedTipCache.set(key, canvas);
}

function getCachedTintedTip(key: string): HTMLCanvasElement | undefined {
  const cached = tintedTipCache.get(key);
  if (cached) {
    // Refresh recency for true LRU eviction
    tintedTipCache.delete(key);
    tintedTipCache.set(key, cached);
  }
  return cached;
}

function downsampleProgressively(
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number
): HTMLCanvasElement {
  if (source.width <= targetW * 2 && source.height <= targetH * 2) {
    return source;
  }
  let cur: HTMLCanvasElement = source;
  while (cur.width > targetW * 2 || cur.height > targetH * 2) {
    const nextW = Math.max(targetW, Math.round(cur.width * 0.5));
    const nextH = Math.max(targetH, Math.round(cur.height * 0.5));
    const step = document.createElement('canvas');
    step.width = nextW;
    step.height = nextH;
    const sctx = get2dCtx(step, true);
    if (!sctx) break;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(cur, 0, 0, nextW, nextH);
    cur = step;
  }
  return cur;
}

function tintCanvasToHex(source: CanvasImageSource, w: number, h: number, hex: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || w <= 0 || h <= 0) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = get2dCtx(c, true);
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function getTintedProceduralTip(
  id: ProceduralTipId,
  hex: string,
  smallMip: boolean | number = false
): HTMLCanvasElement | null {
  const ext = getExternalBrushTipCanvas(id);
  const src = ext ?? getProceduralTipCanvas(id, 256);
  if (!src || src.width <= 0 || src.height <= 0) return null;
  const requestedMip =
    typeof smallMip === 'number' ? smallMip : smallMip ? 96 : 0;
  const mipSize =
    requestedMip > 0 && Math.max(src.width, src.height) > requestedMip ? requestedMip : 0;
  const key = `proc:${ext ? 'ext' : 'gen'}:${mipSize}:${id}:${hex}`;
  const cached = getCachedTintedTip(key);
  if (cached) return cached;
  let targetW = src.width;
  let targetH = src.height;
  let mipSrc: HTMLCanvasElement = src;
  if (mipSize > 0) {
    const scale = mipSize / Math.max(src.width, src.height);
    targetW = Math.max(8, Math.round(src.width * scale));
    targetH = Math.max(8, Math.round(src.height * scale));
    mipSrc = downsampleProgressively(src, targetW, targetH);
  }
  const tinted = tintCanvasToHex(mipSrc, targetW, targetH, hex);
  if (tinted) setCachedTintedTip(key, tinted);
  return tinted;
}

function buildMultiColorGradient(
  ctx: CanvasRenderingContext2D,
  h: number,
  colors: string[],
  banded: boolean
): CanvasGradient {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  const n = colors.length;
  if (banded) {
    for (let i = 0; i < n; i++) {
      const start = i / n;
      const end = (i + 1) / n;
      const pad = Math.min(0.015, 0.25 / n);
      grad.addColorStop(clamp(start + (i === 0 ? 0 : pad), 0, 1), colors[i]);
      grad.addColorStop(clamp(end - (i === n - 1 ? 0 : pad), 0, 1), colors[i]);
    }
  } else {
    for (let i = 0; i < n; i++) {
      grad.addColorStop(n === 1 ? 0 : i / (n - 1), colors[i]);
    }
  }
  return grad;
}

function tintCanvasToMultiColor(
  source: CanvasImageSource,
  w: number,
  h: number,
  colors: string[],
  banded: boolean
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || w <= 0 || h <= 0 || colors.length < 2) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = get2dCtx(c);
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = buildMultiColorGradient(ctx, h, colors, banded);
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function getMultiColorProceduralTip(
  id: ProceduralTipId,
  colors: string[],
  banded: boolean
): HTMLCanvasElement | null {
  const ext = getExternalBrushTipCanvas(id);
  const src = ext ?? getProceduralTipCanvas(id, 256);
  if (!src || src.width <= 0 || src.height <= 0) return null;
  const key = `mc-proc:${ext ? 'ext' : 'gen'}:${id}:${banded ? 'b' : 'g'}:${colors.join(',')}`;
  const cached = getCachedTintedTip(key);
  if (cached) return cached;
  const tinted = tintCanvasToMultiColor(src, src.width, src.height, colors, banded);
  if (tinted) setCachedTintedTip(key, tinted);
  return tinted;
}

function getMultiColorCustomTip(
  dataUrl: string,
  colors: string[],
  banded: boolean
): HTMLCanvasElement | null {
  const key = `mc-custom:${dataUrl.length}:${dataUrl.slice(-24)}:${banded ? 'b' : 'g'}:${colors.join(',')}`;
  const cached = getCachedTintedTip(key);
  if (cached) return cached;
  const img = customTipImageCache.get(dataUrl) ?? preloadCustomBrushTip(dataUrl);
  if (!img || !img.complete || img.naturalWidth <= 0) return null;
  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(8, Math.round(img.naturalWidth * scale));
  const h = Math.max(8, Math.round(img.naturalHeight * scale));
  const tinted = tintCanvasToMultiColor(img, w, h, colors, banded);
  if (tinted) setCachedTintedTip(key, tinted);
  return tinted;
}

function getMultiColorRadialTip(
  hardness: number,
  colors: string[],
  banded: boolean
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || colors.length < 2) return null;
  const hBucket = Math.round(clamp(hardness, 0, 1) * 20);
  const key = `mc-rad:${hBucket}:${banded ? 'b' : 'g'}:${colors.join(',')}`;
  const cached = getCachedTintedTip(key);
  if (cached) return cached;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = get2dCtx(c);
  if (!ctx) return null;
  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  drawRadialTip(ctx, size * 0.48, hBucket / 20, { r: 255, g: 255, b: 255 });
  ctx.restore();
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = buildMultiColorGradient(ctx, size, colors, banded);
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';
  setCachedTintedTip(key, c);
  return c;
}

function getTintedCustomTip(dataUrl: string, hex: string): HTMLCanvasElement | null {
  const key = `custom:${dataUrl.length}:${dataUrl.slice(-24)}:${hex}`;
  const cached = getCachedTintedTip(key);
  if (cached) return cached;
  const img = customTipImageCache.get(dataUrl) ?? preloadCustomBrushTip(dataUrl);
  if (!img || !img.complete || img.naturalWidth <= 0) return null;
  const maxDim = 512;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(8, Math.round(img.naturalWidth * scale));
  const h = Math.max(8, Math.round(img.naturalHeight * scale));
  const tinted = tintCanvasToHex(img, w, h, hex);
  if (tinted) setCachedTintedTip(key, tinted);
  return tinted;
}

function getGrainField(
  id: SeamlessGrainId
): { size: number; data: Float32Array; isPow2: boolean; mask: number } | null {
  const cached = grainFieldCache.get(id);
  if (cached) return cached;
  const c = getSeamlessGrainCanvas(id, 256);
  if (!c || c.width <= 0 || c.height <= 0) return null;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const size = c.width;
  const img = ctx.getImageData(0, 0, size, size).data;
  const data = new Float32Array(size * size);
  for (let i = 0; i < data.length; i++) {
    const off = i * 4;
    // Grayscale heightfield: 0 = deep valley, 1 = raised tooth peak
    data[i] = (0.299 * img[off] + 0.587 * img[off + 1] + 0.114 * img[off + 2]) / 255;
  }
  const isPow2 = (size & (size - 1)) === 0;
  const entry = { size, data, isPow2, mask: isPow2 ? size - 1 : 0 };
  grainFieldCache.set(id, entry);
  return entry;
}

function getCustomGrainField(
  dataUrl: string
): { size: number; data: Float32Array; isPow2: boolean; mask: number } | null {
  if (!dataUrl || typeof document === 'undefined') return null;
  const cached = customGrainFieldCache.get(dataUrl);
  if (cached) return cached;
  const img = customTipImageCache.get(dataUrl) ?? preloadCustomBrushTip(dataUrl);
  if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, size, size);
  const pixels = ctx.getImageData(0, 0, size, size).data;
  c.width = 0;
  c.height = 0;

  // Detect legacy alpha-only grain textures (white RGB + alpha mask) vs proper grayscale luminance patterns
  let hasNonWhiteRgb = false;
  let hasAlphaVariance = false;
  for (let i = 0; i < pixels.length; i += 16) {
    if (pixels[i] < 245 || pixels[i + 1] < 245 || pixels[i + 2] < 245) {
      hasNonWhiteRgb = true;
      break;
    }
    if (pixels[i + 3] < 245) hasAlphaVariance = true;
  }

  const data = new Float32Array(size * size);
  for (let i = 0; i < data.length; i++) {
    const off = i * 4;
    if (!hasNonWhiteRgb && hasAlphaVariance) {
      data[i] = pixels[off + 3] / 255;
    } else {
      const lum = (0.299 * pixels[off] + 0.587 * pixels[off + 1] + 0.114 * pixels[off + 2]) / 255;
      const a = pixels[off + 3] / 255;
      data[i] = lum * a + (1 - a);
    }
  }

  // Cap cache to avoid unbounded memory growth across huge brush libraries
  if (customGrainFieldCache.size >= 64) {
    const oldestKey = customGrainFieldCache.keys().next().value;
    if (oldestKey) customGrainFieldCache.delete(oldestKey);
  }
  const entry = { size, data, isPow2: true, mask: size - 1 };
  customGrainFieldCache.set(dataUrl, entry);
  return entry;
}

/* ─── Public Utility Exports ─── */

export function mixHexColors(hexA: string, hexB: string, t: number): string {
  const k = clamp(t, 0, 1);
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex({
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  });
}

export function getSymmetryPoints(
  x: number,
  y: number,
  width: number,
  height: number,
  mode: SymmetryMode
): { x: number; y: number }[] {
  if (mode === 'off') return [{ x, y }];
  if (mode === 'vertical') {
    return [
      { x, y },
      { x: width - x, y },
    ];
  }
  if (mode === 'horizontal') {
    return [
      { x, y },
      { x, y: height - y },
    ];
  }
  if (mode === 'quadrant') {
    return [
      { x, y },
      { x: width - x, y },
      { x, y: height - y },
      { x: width - x, y: height - y },
    ];
  }
  const cx = width * 0.5;
  const cy = height * 0.5;
  const dx = x - cx;
  const dy = y - cy;
  const pts: { x: number; y: number }[] = new Array(MANDALA_SLICES);
  for (let i = 0; i < MANDALA_SLICES; i++) {
    pts[i] = {
      x: cx + dx * MANDALA_COS[i] - dy * MANDALA_SIN[i],
      y: cy + dx * MANDALA_SIN[i] + dy * MANDALA_COS[i],
    };
  }
  return pts;
}

function getSymmetryAngles(angle: number, mode: SymmetryMode): number[] {
  if (mode === 'off') return [angle];
  if (mode === 'vertical') return [angle, Math.PI - angle];
  if (mode === 'horizontal') return [angle, -angle];
  if (mode === 'quadrant') return [angle, Math.PI - angle, -angle, Math.PI + angle];
  const out: number[] = new Array(MANDALA_SLICES);
  for (let i = 0; i < MANDALA_SLICES; i++) {
    out[i] = angle + MANDALA_ANGLES[i];
  }
  return out;
}

export function computeRopeScreenPx(ropeStabilization: number): number {
  const r = clamp(ropeStabilization, 0, 1);
  if (r <= 0.01) return 0;
  return Math.round(6 + Math.pow(r, 1.35) * 66);
}

export function preloadCustomBrushTip(
  dataUrl: string,
  onReady?: () => void
): HTMLImageElement | null {
  if (!dataUrl || typeof Image === 'undefined') return null;
  if (customTipFailedSet.has(dataUrl)) {
    onReady?.();
    return null;
  }
  const cached = customTipImageCache.get(dataUrl);
  if (cached) {
    if (onReady) {
      if (cached.complete && cached.naturalWidth > 0) onReady();
      else {
        cached.addEventListener('load', onReady, { once: true });
        cached.addEventListener('error', onReady, { once: true });
      }
    }
    return cached;
  }
  const img = new Image();
  img.addEventListener(
    'error',
    () => {
      customTipFailedSet.add(dataUrl);
      customTipImageCache.delete(dataUrl);
      onReady?.();
    },
    { once: true }
  );
  if (onReady) img.addEventListener('load', onReady, { once: true });
  img.src = dataUrl;
  customTipImageCache.set(dataUrl, img);
  return img;
}

export function isCustomBrushAssetsReady(sp?: BrushShaderParams): boolean {
  if (!sp) return true;
  const urls = [sp.tipImageDataUrl, sp.grainImageDataUrl, sp.dualTipImageDataUrl];
  for (const url of urls) {
    if (!url) continue;
    if (customTipFailedSet.has(url)) continue;
    const img = customTipImageCache.get(url);
    if (!img || !img.complete || img.naturalWidth <= 0) {
      return false;
    }
  }
  return true;
}

function expandBoundsForPoint(
  session: ActiveStrokeSession,
  x: number,
  y: number,
  radius: number
): void {
  const pad = Math.ceil(radius + 6);
  const cx0 = Math.max(0, Math.floor(x - pad));
  const cy0 = Math.max(0, Math.floor(y - pad));
  const cx1 = Math.min(session.canvasWidth, Math.ceil(x + pad));
  const cy1 = Math.min(session.canvasHeight, Math.ceil(y + pad));
  if (cx1 <= cx0 || cy1 <= cy0) return;

  if (cx0 < session.minX) session.minX = cx0;
  if (cy0 < session.minY) session.minY = cy0;
  if (cx1 > session.maxX) session.maxX = cx1;
  if (cy1 > session.maxY) session.maxY = cy1;
  if (cx0 < session.frameMinX) session.frameMinX = cx0;
  if (cy0 < session.frameMinY) session.frameMinY = cy0;
  if (cx1 > session.frameMaxX) session.frameMaxX = cx1;
  if (cy1 > session.frameMaxY) session.frameMaxY = cy1;

  const cols = session.tileCols;
  const rows = session.tileRows;
  const tx0 = Math.max(0, Math.floor(cx0 / HISTORY_TILE_SIZE));
  const tx1 = Math.min(cols - 1, Math.floor((cx1 - 1) / HISTORY_TILE_SIZE));
  const ty0 = Math.max(0, Math.floor(cy0 / HISTORY_TILE_SIZE));
  const ty1 = Math.min(rows - 1, Math.floor((cy1 - 1) / HISTORY_TILE_SIZE));
  for (let ty = ty0; ty <= ty1; ty++) {
    const rowOff = ty * cols;
    for (let tx = tx0; tx <= tx1; tx++) {
      session.dirtyTileMask[rowOff + tx] = 1;
    }
  }
}

export function getStrokeDirtyRect(
  session: ActiveStrokeSession,
  canvasWidth: number,
  canvasHeight: number
): DirtyRect | null {
  const x = clamp(Math.floor(session.minX), 0, canvasWidth);
  const y = clamp(Math.floor(session.minY), 0, canvasHeight);
  const maxX = clamp(Math.ceil(session.maxX), 0, canvasWidth);
  const maxY = clamp(Math.ceil(session.maxY), 0, canvasHeight);
  const w = maxX - x;
  const h = maxY - y;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

export function consumeStrokeFrameDirtyRect(
  session: ActiveStrokeSession,
  canvasWidth: number,
  canvasHeight: number
): DirtyRect | null {
  if (
    !Number.isFinite(session.frameMinX) ||
    !Number.isFinite(session.frameMinY) ||
    !Number.isFinite(session.frameMaxX) ||
    !Number.isFinite(session.frameMaxY)
  ) {
    return null;
  }
  const x = clamp(Math.floor(session.frameMinX), 0, canvasWidth);
  const y = clamp(Math.floor(session.frameMinY), 0, canvasHeight);
  const maxX = clamp(Math.ceil(session.frameMaxX), 0, canvasWidth);
  const maxY = clamp(Math.ceil(session.frameMaxY), 0, canvasHeight);
  session.frameMinX = Infinity;
  session.frameMinY = Infinity;
  session.frameMaxX = -Infinity;
  session.frameMaxY = -Infinity;
  const w = maxX - x;
  const h = maxY - y;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

/* ─── Stroke Session Creation ─── */

function mapInputPressure(
  rawPressure: number,
  pointerType: string,
  sPenEnabled: boolean,
  curve: SPenPressureCurve
): number {
  if (pointerType === 'pen') {
    if (!sPenEnabled) return 0.9;
    const hw = normalizeSPenHardwarePressure(rawPressure);
    return clamp(evaluateSPenPressureCurve(hw, curve), 0.02, 1);
  }
  if (Number.isFinite(rawPressure) && rawPressure > 0.001 && Math.abs(rawPressure - 0.5) > 0.02) {
    return clamp(rawPressure, 0.05, 1);
  }
  return 0.85;
}

export function createStrokeSession(
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  x: number,
  y: number,
  rawPressure: number,
  pointerType: string,
  timestamp: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed?: number,
  accessibilityAssist?: StrokeAssistOptions
): ActiveStrokeSession {
  const sPen = accessibilityAssist?.sPen;
  const sPenPressureEnabled = sPen?.pressureEnabled ?? true;
  const sPenPressureOpacity = clamp(sPen?.pressureOpacity ?? 0.5, 0, 1);
  const sPenPressureCurve: SPenPressureCurve = sPen?.pressureCurve ?? {
    x1: 0.25,
    y1: 0.25,
    x2: 0.75,
    y2: 0.75,
  };
  const sPenTiltEnabled = sPen?.tiltEnabled ?? true;
  const sPenTiltStrength = clamp(sPen?.tiltStrength ?? 0.6, 0, 1);
  const sPenAzimuthEnabled = sPen?.azimuthEnabled ?? true;

  const globalStab = clamp(accessibilityAssist?.globalStabilization ?? 0, 0, 1);
  const motionFiltering = clamp(accessibilityAssist?.globalMotionFiltering ?? 0, 0, 1);
  const baseStreamline = clamp(settings.streamline ?? 0.15, 0, 1);
  const streamline = clamp(Math.max(baseStreamline, globalStab * 0.92 + baseStreamline * 0.2), 0, 1);
  const ropeStabilization = clamp(settings.ropeStabilization ?? 0, 0, 1);
  const ropeScreenPx = computeRopeScreenPx(ropeStabilization);
  const vpScale = Math.max(0.08, accessibilityAssist?.viewportScale ?? 1);
  const ropeRadius = ropeScreenPx > 0 ? ropeScreenPx / vpScale : 0;
  const smoothing = clamp(Math.max(settings.smoothing ?? 0.25, motionFiltering * 0.85), 0, 1);

  const initTilt =
    pointerType === 'pen' && sPen?.initialSample
      ? computeSPenTiltMetrics(sPen.initialSample.tiltX, sPen.initialSample.tiltY)
      : { tiltDeg: 0, tiltMag: 0, azimuthRad: 0 };

  const initialPressure =
    pointerType === 'pen' && sPenPressureEnabled && (!Number.isFinite(rawPressure) || rawPressure <= 0)
      ? 0.24
      : mapInputPressure(rawPressure, pointerType, sPenPressureEnabled, sPenPressureCurve);

  const seed =
    typeof fixedSeed === 'number' && Number.isFinite(fixedSeed)
      ? fixedSeed >>> 0 || 1
      : (((Math.floor(x * 73) ^ Math.floor(y * 197) ^ Math.floor(timestamp)) >>> 0) || 1);

  const shaderParams: BrushShaderParams = settings.shaderParams
    ? { ...DEFAULT_BRUSH_SHADER_PARAMS, ...settings.shaderParams }
    : { ...DEFAULT_BRUSH_SHADER_PARAMS, enabled: false };

  const tileCols = Math.max(1, Math.ceil(canvasWidth / HISTORY_TILE_SIZE));
  const tileRows = Math.max(1, Math.ceil(canvasHeight / HISTORY_TILE_SIZE));
  const rngSeed = seed;

  const session: ActiveStrokeSession = {
    tool,
    stampStyle: settings.stampStyle ?? 'classic',
    brushFlavor: settings.brushFlavor,
    eraserStyle: settings.eraserStyle ?? 'hard',
    color,
    activeColor: color,
    size: clamp(settings.size ?? 8, 0.5, 1024),
    opacity: clamp(settings.opacity ?? 1, 0.01, 1),
    taper: clamp(settings.taper ?? 0, 0, 1),
    thinness: clamp(settings.thinness ?? 0, 0, 1),
    streamline,
    ropeStabilization,
    stabilizerMode: settings.stabilizerMode ?? 'constant',
    ropeScreenPx,
    ropeRadius,
    ropeX: x,
    ropeY: y,
    ropeRawX: x,
    ropeRawY: y,
    ropePulled: false,
    smoothing,
    motionFiltering,
    motionWindow: [{ x, y }],
    nozzleSpread: clamp(settings.nozzleSpread ?? 0.55, 0.1, 1),
    nozzleMode: settings.nozzleMode ?? 'cone',
    scatterRandomness: clamp(settings.scatterRandomness ?? 0, 0, 1),
    colorRandomness: clamp(settings.colorRandomness ?? 0, 0, 1),
    bristleSpread: clamp(settings.bristleSpread ?? 0, 0, 1),
    wetness: clamp(settings.wetness ?? 0, 0, 1),
    mixSpeed: clamp(settings.mixSpeed ?? 0, 0, 1),
    mixDryPaint: Boolean(settings.mixDryPaint),
    pigmentMixing: Boolean(settings.pigmentMixing),
    multiColorEnabled: Boolean(settings.multiColorEnabled),
    multiColorMode: settings.multiColorMode ?? 'gradient',
    multiColorOrientation: settings.multiColorOrientation ?? 'horizontal',
    multiColors: Array.isArray(settings.multiColors) && settings.multiColors.length >= 2
      ? [...settings.multiColors]
      : [color, color],
    stampIndex: 0,
    symmetry,
    canvasWidth,
    canvasHeight,
    pointerType,
    lastPoint: { x, y, pressure: initialPressure, timestamp },
    lastMid: { x, y },
    lastRaw: { x, y },
    lastVelocity: { vx: 0, vy: 0 },
    lastAngle: 0,
    smoothedVelocity: 0,
    smoothedPressure: initialPressure,
    totalDistance: 0,
    catmullRing: [
      { x, y, pressure: initialPressure, tiltMag: initTilt.tiltMag, velocity: 0 },
    ],
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    frameMinX: Infinity,
    frameMinY: Infinity,
    frameMaxX: -Infinity,
    frameMaxY: -Infinity,
    tileCols,
    tileRows,
    dirtyTileMask: new Uint8Array(tileCols * tileRows),
    initialSeed: rngSeed,
    rngState: rngSeed,
    recordedPoints: [
      {
        x,
        y,
        p: initialPressure,
        t: timestamp,
        tiltMag: initTilt.tiltMag,
      },
    ],
    sPenPressureEnabled,
    sPenPressureOpacity,
    sPenPressureCurve,
    sPenTiltEnabled,
    sPenTiltStrength,
    sPenAzimuthEnabled,
    rightHanded: accessibilityAssist?.rightHanded ?? true,
    smoothedTiltMag: initTilt.tiltMag,
    tiltAzimuthRad: initTilt.azimuthRad,
    barrelTwistRad:
      pointerType === 'pen' && sPen?.initialSample?.twist
        ? (sPen.initialSample.twist * Math.PI) / 180
        : 0,
    nextGeoDist: 0,
    geoNodeCount: 0,
    lastGeoAnchors: null,
    nextStampDist: 0,
    strokeStampCount: 0,
    patternPlacement: settings.patternPlacement ?? 'follow',
    patternScale: clamp(settings.patternScale ?? 1, 0.2, 4),
    patternAngleRad: ((settings.patternAngle ?? 0) * Math.PI) / 180,
    shaderParams,
    grainOffsetX: ((rngSeed % 1000) / 1000),
    grainOffsetY: (((rngSeed >>> 10) % 1000) / 1000),
    nextDualDist: 0,
    patternOrigin: { x, y },
    patternAngleLocked: false,
    patternLockedAngleRad: 0,
    geoPatternHasPainted: false,
    flowSmoothedAngle: null,
    lastFlowEdges: null,
    clearWaterMode: Boolean(shaderParams.clearWaterMode),
    waterLiftMode: Boolean(shaderParams.waterLiftMode),
  };

  session.smoothInkActive = isSmoothInkStroke(session);

  if (shaderParams.tipImageDataUrl) {
    preloadCustomBrushTip(shaderParams.tipImageDataUrl);
  }
  return session;
}

/* ─── Analytical Sub-Pixel Anti-Aliased Smooth Ink Renderer (Fineliners & Clean Ink Pens) ─── */

function isSmoothInkStroke(session: ActiveStrokeSession): boolean {
  if (
    session.tool === 'eraser' ||
    session.tool === 'water' ||
    session.tool === 'oil' ||
    session.clearWaterMode ||
    session.waterLiftMode ||
    session.multiColorEnabled
  ) {
    return false;
  }
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  if (sp.dualBrushEnabled && (sp.dualTipId || sp.dualTipImageDataUrl)) return false;
  if (sp.tipImageDataUrl) return false;
  if (sp.proceduralTipId && sp.proceduralTipId !== 'crispInkNib') return false;
  if ((sp.grainDepth ?? 0) > 0.04) return false;
  if ((sp.impastoDepth ?? 0) > 0.04) return false;
  if (Math.max(sp.scatter ?? 0, session.scatterRandomness) > 0.005) return false;
  if (session.colorRandomness > 0.005) return false;
  if (session.mixSpeed > 0.04) return false;
  if ((sp.sizeJitter ?? 0) > 0.01 || (sp.opacityJitter ?? 0) > 0.01) return false;
  if ((sp.dilutionFade ?? 0) > 0.01 || (sp.velocityToDryBreak ?? 0) > 0.01) return false;
  if ((sp.roundness ?? 1) < 0.92) return false;
  if ((sp.hardness ?? 0.85) < 0.84) return false;
  return true;
}

function computeSmoothInkMetrics(
  session: ActiveStrokeSession,
  pressure: number,
  velocity: number,
  dwellBoost = 1
): { r: number; a: number } {
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  const baseRadius = Math.max(0.35, session.size * 0.5);
  const gamma = clamp(sp.pressureCurveGamma ?? 1, 0.3, 3);
  const safeP = clamp(Math.pow(clamp(pressure, 0.01, 1), gamma), 0.01, 1);
  const tiltMag = session.sPenTiltEnabled
    ? clamp(session.smoothedTiltMag * session.sPenTiltStrength, 0, 1)
    : 0;
  const tiltSizeAmt = clamp(sp.tiltSize ?? 0, 0, 1);
  const minSizeFrac = clamp(sp.minSize ?? 0.25, 0.02, 1);
  const pSizeAmt = clamp(sp.pressureSize ?? 0.5, 0, 1);
  const sizeFromP = 1 - pSizeAmt + pSizeAmt * (minSizeFrac + (1 - minSizeFrac) * safeP);
  const velNorm = clamp(velocity / 2.2, 0, 1);
  const velSizeAmt = clamp(sp.velocityToSize ?? 0, -1, 1);
  const velSizeScale = clamp(1 - velSizeAmt * velNorm * 0.45, 0.2, 1.8);
  const tiltSizeScale = 1 + tiltMag * tiltSizeAmt * 0.9;
  const r = Math.max(0.35, baseRadius * sizeFromP * velSizeScale * tiltSizeScale * dwellBoost);
  const pAlphaAmt = clamp(sp.pressureOpacity ?? 0, 0, 1);
  const a = clamp(1 - pAlphaAmt + pAlphaAmt * safeP, 0.02, 1);
  return { r, a };
}

function drawSmoothInkDot(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x: number,
  y: number,
  r: number,
  alpha: number
): void {
  const pts =
    session.symmetry === 'off'
      ? [{ x, y }]
      : getSymmetryPoints(x, y, session.canvasWidth, session.canvasHeight, session.symmetry);
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0.01, 1);
  ctx.fillStyle = session.activeColor || session.color;
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i];
    expandBoundsForPoint(session, pt.x, pt.y, r + 4);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSmoothInkSegment(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  p0: { x: number; y: number; r: number; a: number },
  ctrl: { x: number; y: number; r: number; a: number } | null,
  p1: { x: number; y: number; r: number; a: number }
): void {
  const segLen = ctrl
    ? Math.hypot(ctrl.x - p0.x, ctrl.y - p0.y) + Math.hypot(p1.x - ctrl.x, p1.y - ctrl.y)
    : Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const maxR = Math.max(p0.r, ctrl ? ctrl.r : p0.r, p1.r);
  const avgAlpha = clamp((p0.a + p1.a) * 0.5, 0.01, 1);
  const hex = session.activeColor || session.color;

  if (segLen < 0.08) {
    drawSmoothInkDot(ctx, session, p1.x, p1.y, p1.r, p1.a);
    return;
  }

  const isUniformWidth =
    Math.abs(p1.r - p0.r) <= 0.14 && (!ctrl || Math.abs(ctrl.r - (p0.r + p1.r) * 0.5) <= 0.14);

  // Uniform width (Fineliners & Technical Pens): single analytical sub-pixel AA stroked curve!
  if (isUniformWidth) {
    const sym0 =
      session.symmetry === 'off'
        ? [{ x: p0.x, y: p0.y }]
        : getSymmetryPoints(p0.x, p0.y, session.canvasWidth, session.canvasHeight, session.symmetry);
    const symC = ctrl
      ? session.symmetry === 'off'
        ? [{ x: ctrl.x, y: ctrl.y }]
        : getSymmetryPoints(ctrl.x, ctrl.y, session.canvasWidth, session.canvasHeight, session.symmetry)
      : null;
    const sym1 =
      session.symmetry === 'off'
        ? [{ x: p1.x, y: p1.y }]
        : getSymmetryPoints(p1.x, p1.y, session.canvasWidth, session.canvasHeight, session.symmetry);

    ctx.save();
    ctx.globalAlpha = avgAlpha;
    ctx.strokeStyle = hex;
    ctx.lineWidth = Math.max(0.7, p0.r + p1.r);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < sym0.length; i++) {
      const a = sym0[i];
      const b = sym1[i];
      expandBoundsForPoint(session, a.x, a.y, maxR + 4);
      expandBoundsForPoint(session, b.x, b.y, maxR + 4);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      if (symC) {
        const c = symC[i];
        expandBoundsForPoint(session, c.x, c.y, maxR + 4);
        ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
      } else {
        ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Variable width (Dip Pen / Pressure-Tapered Fineliner): single analytical smooth ribbon hull!
  const samples = clamp(Math.ceil(segLen / Math.max(2.6, maxR * 0.65)), 2, 14);
  const spine: { x: number; y: number; r: number }[] = new Array(samples + 1);
  for (let k = 0; k <= samples; k++) {
    const t = k / samples;
    const omt = 1 - t;
    if (ctrl) {
      spine[k] = {
        x: omt * omt * p0.x + 2 * omt * t * ctrl.x + t * t * p1.x,
        y: omt * omt * p0.y + 2 * omt * t * ctrl.y + t * t * p1.y,
        r: omt * omt * p0.r + 2 * omt * t * ctrl.r + t * t * p1.r,
      };
    } else {
      spine[k] = {
        x: p0.x + (p1.x - p0.x) * t,
        y: p0.y + (p1.y - p0.y) * t,
        r: p0.r + (p1.r - p0.r) * t,
      };
    }
  }

  const symCount =
    session.symmetry === 'off'
      ? 1
      : getSymmetryPoints(p0.x, p0.y, session.canvasWidth, session.canvasHeight, session.symmetry).length;

  ctx.save();
  ctx.globalAlpha = avgAlpha;
  ctx.fillStyle = hex;

  for (let sIdx = 0; sIdx < symCount; sIdx++) {
    const pts: { x: number; y: number; r: number }[] = new Array(samples + 1);
    for (let k = 0; k <= samples; k++) {
      const sp = spine[k];
      const transformed =
        session.symmetry === 'off'
          ? { x: sp.x, y: sp.y }
          : getSymmetryPoints(sp.x, sp.y, session.canvasWidth, session.canvasHeight, session.symmetry)[sIdx];
      pts[k] = { x: transformed.x, y: transformed.y, r: sp.r };
      expandBoundsForPoint(session, transformed.x, transformed.y, sp.r + 4);
    }

    const leftX: number[] = new Array(samples + 1);
    const leftY: number[] = new Array(samples + 1);
    const rightX: number[] = new Array(samples + 1);
    const rightY: number[] = new Array(samples + 1);
    let startTan = 0;
    let endTan = 0;

    for (let k = 0; k <= samples; k++) {
      const prev = pts[Math.max(0, k - 1)];
      const next = pts[Math.min(samples, k + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      const tLen = Math.hypot(tx, ty);
      if (tLen < 1e-4) {
        tx = 1;
        ty = 0;
      } else {
        tx /= tLen;
        ty /= tLen;
      }
      if (k === 0) startTan = Math.atan2(ty, tx);
      if (k === samples) endTan = Math.atan2(ty, tx);
      // Left normal (-ty, tx)
      const nx = -ty;
      const ny = tx;
      leftX[k] = pts[k].x + nx * pts[k].r;
      leftY[k] = pts[k].y + ny * pts[k].r;
      rightX[k] = pts[k].x - nx * pts[k].r;
      rightY[k] = pts[k].y - ny * pts[k].r;
    }

    ctx.beginPath();
    ctx.moveTo(leftX[0], leftY[0]);
    for (let k = 1; k <= samples; k++) {
      ctx.lineTo(leftX[k], leftY[k]);
    }
    // Smooth semicircular end cap from left normal (endTan + PI/2) to right normal (endTan - PI/2)
    ctx.arc(pts[samples].x, pts[samples].y, pts[samples].r, endTan + Math.PI * 0.5, endTan - Math.PI * 0.5, true);
    for (let k = samples - 1; k >= 0; k--) {
      ctx.lineTo(rightX[k], rightY[k]);
    }
    // Smooth semicircular start cap from right normal (startTan - PI/2) back to left normal (startTan + PI/2)
    ctx.arc(pts[0].x, pts[0].y, pts[0].r, startTan - Math.PI * 0.5, startTan + Math.PI * 0.5, true);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ─── Core Dab Renderer ─── */

function resolveActiveHex(session: ActiveStrokeSession, t: number): string {
  if (session.multiColorEnabled && session.multiColors.length >= 2) {
    const wrappedT = ((t % 1) + 1) % 1;
    const count = session.multiColors.length;
    if (session.multiColorMode === 'cycle') {
      const idx = Math.floor(wrappedT * count) % count;
      return session.multiColors[idx];
    }
    const scaled = wrappedT * count;
    const idxA = Math.floor(scaled) % count;
    const idxB = (idxA + 1) % count;
    const frac = scaled - Math.floor(scaled);
    return session.pigmentMixing
      ? sampleKubelkaMunkPalette(session.multiColors, wrappedT)
      : mixHexColors(session.multiColors[idxA], session.multiColors[idxB], frac);
  }
  let base = session.activeColor || session.color;
  if (session.colorRandomness > 0.005) {
    const rgb = hexToRgb(base);
    const amt = session.colorRandomness * 40;
    base = rgbToHex({
      r: clamp(Math.round(rgb.r + (nextRand(session) * 2 - 1) * amt), 0, 255),
      g: clamp(Math.round(rgb.g + (nextRand(session) * 2 - 1) * amt), 0, 255),
      b: clamp(Math.round(rgb.b + (nextRand(session) * 2 - 1) * amt), 0, 255),
    });
  }
  return base;
}

function drawRadialTip(
  ctx: CanvasRenderingContext2D,
  radius: number,
  hardness: number,
  rgb: RGB
): void {
  const safeR = Math.max(0.45, radius);
  const h = clamp(hardness, 0, 1);
  // Keep a crisp ~0.65px sub-pixel anti-aliased transition even at maximum hardness
  // so fine ink lines stay razor smooth when zoomed in close.
  const aaEdge = Math.min(safeR * 0.45, Math.max(0.42, 0.68));
  const innerR =
    h >= 0.94
      ? Math.max(0, safeR - aaEdge)
      : h >= 0.7
      ? Math.max(0, Math.min(safeR - aaEdge, safeR * (0.28 + h * 0.68)))
      : Math.max(0, Math.min(safeR - 0.15, safeR * h * 0.92));
  const midAlpha = h >= 0.94 ? 0.94 : h >= 0.7 ? 0.78 : 0.52;
  const grad = ctx.createRadialGradient(0, 0, innerR, 0, 0, safeR);
  grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},1)`);
  grad.addColorStop(h >= 0.94 ? 0.52 : h >= 0.7 ? 0.58 : 0.65, `rgba(${rgb.r},${rgb.g},${rgb.b},${midAlpha})`);
  grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, safeR, 0, Math.PI * 2);
  ctx.fill();
}

/* ─── Real-Time Multi-Bristle Oil Reservoir & 3D Impasto Ridge Engine ─── */

const tempTuftSample: CanvasPigmentSample = { r: 0, g: 0, b: 0, wetness: 0 };

function ensureBristleReservoir(session: ActiveStrokeSession, baseHex: string): BristleReservoir {
  const existing = session.bristleReservoir;
  if (existing && existing.initializedFromHex === baseHex) {
    return existing;
  }
  const slots = 11;
  const offsets = new Float32Array(slots);
  const widthMul = new Float32Array(slots);
  const staggers = new Float32Array(slots);
  const loads = new Float32Array(slots);
  const ridgeBias = new Float32Array(slots);
  const r = new Float32Array(slots);
  const g = new Float32Array(slots);
  const b = new Float32Array(slots);
  const dirty = new Uint8Array(slots);

  const baseRgb = hexToRgb(baseHex);
  for (let k = 0; k < slots; k++) {
    const u = slots > 1 ? (k / (slots - 1)) * 2 - 1 : 0; // -1 .. +1 across brush head
    const jitter = (nextRand(session) * 2 - 1) * 0.08;
    offsets[k] = clamp(u * 0.86 + jitter, -0.94, 0.94);
    const edgeFactor = Math.abs(u);
    widthMul[k] = clamp(0.14 + (1 - edgeFactor * 0.35) * 0.12 + nextRand(session) * 0.06, 0.1, 0.32);
    staggers[k] = (nextRand(session) * 2 - 1) * 0.24;
    // Loaded core carries fuller charge; outer edges thin slightly faster for painterly scumble
    loads[k] = clamp(0.92 - edgeFactor * 0.16 + nextRand(session) * 0.12, 0.68, 1.0);
    // Alternating bristle channels + outer bead form natural raised impasto ridges
    ridgeBias[k] = edgeFactor > 0.72 ? 1.0 : k % 2 === 0 ? 0.72 : -0.45;
    // Subtle hand-mixed palette temperature variation (±5 RGB) so oil paint feels alive, not flat plastic
    const warmShift = (nextRand(session) * 2 - 1) * 5.5;
    r[k] = clamp(baseRgb.r + warmShift, 0, 255);
    g[k] = clamp(baseRgb.g + warmShift * 0.45, 0, 255);
    b[k] = clamp(baseRgb.b - warmShift * 0.65, 0, 255);
    dirty[k] = 0;
  }

  const res: BristleReservoir = {
    slots,
    offsets,
    widthMul,
    staggers,
    loads,
    ridgeBias,
    r,
    g,
    b,
    dirty,
    lastMixDist: -999,
    initializedFromHex: baseHex,
  };
  session.bristleReservoir = res;
  return res;
}

function updateBristleReservoir(
  session: ActiveStrokeSession,
  res: BristleReservoir,
  x: number,
  y: number,
  segAngle: number,
  radius: number,
  distance: number,
  pressure: number
): void {
  const stepDist = Math.max(0, distance - res.lastMixDist);
  const mixInterval = Math.max(2.4, radius * 0.2);

  // Per-tuft independent canvas pigment pickup (true streaky wet-on-wet oil brushwork!)
  if (session.sampleCanvasPigment && session.mixSpeed > 0.04 && stepDist >= mixInterval) {
    res.lastMixDist = distance;
    const perpX = -Math.sin(segAngle);
    const perpY = Math.cos(segAngle);
    const spreadScale = radius * (0.76 + session.bristleSpread * 0.34);
    const baseMix = clamp(session.mixSpeed * (0.16 + session.wetness * 0.34), 0.03, 0.52);

    for (let k = 0; k < res.slots; k++) {
      const sx = x + perpX * res.offsets[k] * spreadScale;
      const sy = y + perpY * res.offsets[k] * spreadScale;
      if (session.sampleCanvasPigment(sx, sy, tempTuftSample)) {
        if (session.mixDryPaint || tempTuftSample.wetness > 0.05) {
          // Bristles with thinner load pick up more underlying paint; thick core holds more fresh pigment
          const tuftMix = clamp(baseMix * (1.28 - res.loads[k] * 0.45), 0.02, 0.58);
          if (session.pigmentMixing) {
            const mixed = mixKubelkaMunkRgb(
              { r: Math.round(res.r[k]), g: Math.round(res.g[k]), b: Math.round(res.b[k]) },
              tempTuftSample,
              tuftMix
            );
            res.r[k] = mixed.r;
            res.g[k] = mixed.g;
            res.b[k] = mixed.b;
          } else {
            res.r[k] += (tempTuftSample.r - res.r[k]) * tuftMix;
            res.g[k] += (tempTuftSample.g - res.g[k]) * tuftMix;
            res.b[k] += (tempTuftSample.b - res.b[k]) * tuftMix;
          }
          res.dirty[k] = 1;
        }
      }
    }
  }

  // Gentle paint load depletion over long strokes for organic painterly dry-tail scumbling
  const depletionBase = (0.00055 + (1 - session.wetness) * 0.00075) * (0.7 + (1 - pressure) * 0.55);
  for (let k = 0; k < res.slots; k++) {
    const edgeMul = 1 + Math.abs(res.offsets[k]) * 0.65;
    res.loads[k] = Math.max(0.28, res.loads[k] - depletionBase * edgeMul);
  }
}

function drawOilBristleImpastoOverlay(
  sctx: CanvasRenderingContext2D,
  res: BristleReservoir,
  half: number,
  localR: number,
  ang: number,
  roundness: number,
  impastoDepth: number,
  pressure: number,
  isKnife: boolean
): void {
  if (localR < 2.2) return;

  // Project consistent top-left gallery studio light (-0.707, -0.707) into local rotated brush space
  const cosA = Math.cos(ang);
  const sinA = Math.sin(ang);
  const localLightY = 0.7071 * sinA - 0.7071 * cosA; // perpendicular light component across bristles
  const localLightX = -0.7071 * cosA - 0.7071 * sinA;
  const lightDirY = localLightY >= 0 ? 1 : -1;
  const lightMag = clamp(0.45 + Math.abs(localLightY) * 0.55, 0.45, 1);

  sctx.save();
  sctx.globalCompositeOperation = 'source-atop';
  sctx.translate(half, half);
  sctx.rotate(ang);
  if (roundness < 0.995) sctx.scale(1, roundness);

  const slots = res.slots;
  const spanY = localR * 0.94;
  const ridgeStrength = clamp(impastoDepth * (0.55 + pressure * 0.65) * lightMag, 0, 1);

  // 1. Per-bristle multi-tone pigment ribbons (delivers authentic streaky multi-color oil brushwork)
  for (let k = 0; k < slots; k++) {
    const yOff = res.offsets[k] * spanY;
    const xOff = res.staggers[k] * localR * (isKnife ? 0.14 : 0.32);
    const rx = localR * (isKnife ? 0.52 : 0.74);
    const ry = Math.max(0.85, localR * res.widthMul[k]);
    const cr = res.r[k] | 0;
    const cg = res.g[k] | 0;
    const cb = res.b[k] | 0;
    const streakAlpha = res.dirty[k]
      ? clamp(0.38 + res.loads[k] * 0.42, 0.28, 0.84)
      : clamp(0.16 + res.loads[k] * 0.22, 0.12, 0.42);

    sctx.fillStyle = `rgba(${cr},${cg},${cb},${streakAlpha.toFixed(3)})`;
    sctx.beginPath();
    sctx.ellipse(xOff, yOff, rx, ry, 0, 0, Math.PI * 2);
    sctx.fill();
  }

  // 2. Sculpted 3D Impasto ridge highlights & shadow grooves oriented to top-left gallery light
  if (ridgeStrength > 0.04) {
    const offsetShift = Math.max(0.65, localR * 0.065) * lightDirY;
    const xShift = localLightX * Math.max(0.4, localR * 0.04);

    for (let k = 0; k < slots; k++) {
      const bias = res.ridgeBias[k];
      if (Math.abs(bias) < 0.25) continue;
      const yOff = res.offsets[k] * spanY;
      const xOff = res.staggers[k] * localR * (isKnife ? 0.12 : 0.26);
      const rx = localR * (isKnife ? 0.44 : 0.66);
      const ry = Math.max(0.55, localR * (isKnife ? 0.055 : 0.068));

      if (bias > 0) {
        // Warm gallery specular catch on the lit lip of the raised paint ridge
        const hiAlpha = clamp(ridgeStrength * bias * (isKnife ? 0.26 : 0.19) * res.loads[k], 0.015, 0.28);
        sctx.fillStyle = `rgba(255,251,242,${hiAlpha.toFixed(3)})`;
        sctx.beginPath();
        sctx.ellipse(xOff + xShift, yOff + offsetShift, rx, ry, 0, 0, Math.PI * 2);
        sctx.fill();

        // Subtle cool crevice shadow right behind the paint ridge
        const shAlpha = clamp(ridgeStrength * bias * (isKnife ? 0.22 : 0.16) * res.loads[k], 0.015, 0.24);
        sctx.fillStyle = `rgba(18,16,28,${shAlpha.toFixed(3)})`;
        sctx.beginPath();
        sctx.ellipse(xOff - xShift, yOff - offsetShift * 1.15, rx, ry * 0.92, 0, 0, Math.PI * 2);
        sctx.fill();
      } else {
        // Recessed bristle furrow between ridges
        const grooveAlpha = clamp(ridgeStrength * 0.11 * res.loads[k], 0.01, 0.14);
        sctx.fillStyle = `rgba(18,16,28,${grooveAlpha.toFixed(3)})`;
        sctx.beginPath();
        sctx.ellipse(xOff, yOff, rx * 0.9, ry * 0.85, 0, 0, Math.PI * 2);
        sctx.fill();
      }
    }

    // Thick paint bead along the outer knife / hog-bristle perimeter
    const beadAlpha = clamp(ridgeStrength * (isKnife ? 0.24 : 0.14), 0.02, 0.24);
    sctx.strokeStyle = `rgba(255,250,240,${beadAlpha.toFixed(3)})`;
    sctx.lineWidth = Math.max(0.8, localR * 0.08);
    sctx.beginPath();
    sctx.moveTo(-localR * 0.55, spanY * 0.88 * lightDirY);
    sctx.lineTo(localR * 0.55, spanY * 0.88 * lightDirY);
    sctx.stroke();
  }

  sctx.restore();
}

/* ─── Core Unified Dab Renderer ─── */

type WcScratchSlot = 'mask' | 'wetStroke' | 'dryStroke' | 'bloom' | 'rim' | 'blurMid' | 'blurSmall';
const wcScratchPool: Partial<
  Record<WcScratchSlot, { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }>
> = {};

function ensureWcScratch(
  slot: WcScratchSlot,
  w: number,
  h: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const reqW = Math.max(2, Math.ceil(w));
  const reqH = Math.max(2, Math.ceil(h));
  let entry = wcScratchPool[slot];
  if (!entry) {
    const canvas = document.createElement('canvas');
    canvas.width = reqW;
    canvas.height = reqH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    entry = { canvas, ctx };
    wcScratchPool[slot] = entry;
  } else if (entry.canvas.width < reqW || entry.canvas.height < reqH) {
    entry.canvas.width = Math.max(entry.canvas.width, reqW);
    entry.canvas.height = Math.max(entry.canvas.height, reqH);
  }
  return entry;
}

function drawBlurredSlice(
  src: HTMLCanvasElement,
  srcW: number,
  srcH: number,
  dstCtx: CanvasRenderingContext2D,
  dstW: number,
  dstH: number,
  blurPx: number,
  alpha: number
): boolean {
  if ('filter' in dstCtx) {
    dstCtx.save();
    dstCtx.imageSmoothingEnabled = true;
    dstCtx.imageSmoothingQuality = 'high';
    dstCtx.globalAlpha = alpha;
    dstCtx.filter = `blur(${blurPx.toFixed(1)}px)`;
    const supported = dstCtx.filter !== 'none';
    if (supported) {
      dstCtx.drawImage(src, 0, 0, srcW, srcH, 0, 0, dstW, dstH);
    }
    dstCtx.filter = 'none';
    dstCtx.restore();
    if (supported) return true;
  }
  // Fallback multi-stage mip blur when CanvasRenderingContext2D.filter is unavailable
  const downFactor = clamp(1 / (1 + blurPx * 0.24), 0.12, 0.55);
  const smW = Math.max(2, Math.round(srcW * downFactor));
  const smH = Math.max(2, Math.round(srcH * downFactor));
  const midW = Math.max(smW + 1, Math.round(srcW * Math.min(0.7, downFactor * 2)));
  const midH = Math.max(smH + 1, Math.round(srcH * Math.min(0.7, downFactor * 2)));
  const midEntry = ensureWcScratch('blurMid', midW, midH);
  const smEntry = ensureWcScratch('blurSmall', smW, smH);
  if (!midEntry || !smEntry) return false;
  if (midEntry.canvas.width !== midW || midEntry.canvas.height !== midH) {
    midEntry.canvas.width = midW;
    midEntry.canvas.height = midH;
  }
  if (smEntry.canvas.width !== smW || smEntry.canvas.height !== smH) {
    smEntry.canvas.width = smW;
    smEntry.canvas.height = smH;
  }
  dstCtx.save();
  dstCtx.globalAlpha = alpha;
  drawMultiStageBlur(src, srcW, srcH, midEntry.canvas, smEntry.canvas, dstCtx, 0, 0, dstW, dstH, 0);
  dstCtx.restore();
  return true;
}

function renderDab(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x: number,
  y: number,
  pressure: number,
  segAngle: number,
  velocity: number,
  distance: number,
  dwellBoost = 1
): void {
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  const isEraser = session.tool === 'eraser';
  const baseRadius = Math.max(0.35, session.size * 0.5);

  // Pressure curve
  const gamma = clamp(sp.pressureCurveGamma ?? 1, 0.3, 3);
  const safeP = clamp(Math.pow(clamp(pressure, 0.01, 1), gamma), 0.01, 1);

  // Tilt dynamics (graphite & charcoal naturally flatten and deepen tooth when tilted)
  const tiltMag = session.sPenTiltEnabled ? clamp(session.smoothedTiltMag * session.sPenTiltStrength, 0, 1) : 0;
  const tiltSizeAmt = clamp(sp.tiltSize ?? 0, 0, 1);
  const isGraphiteMedium =
    session.tool === 'pencil' || session.tool === 'pastel' || session.tool === 'charcoal';
  const tiltLeadBoost = isGraphiteMedium ? tiltMag * Math.max(0.45, tiltSizeAmt) : 0;

  // Size calculation (strictly honors BrushShaderParams pressure/velocity/tilt/jitter)
  const minSizeFrac = clamp(sp.minSize ?? 0.25, 0.02, 1);
  const pSizeAmt = clamp(sp.pressureSize ?? 0.5, 0, 1);
  const sizeFromP = 1 - pSizeAmt + pSizeAmt * (minSizeFrac + (1 - minSizeFrac) * safeP);
  const velNorm = clamp(velocity / 2.2, 0, 1);
  const velSizeAmt = clamp(sp.velocityToSize ?? 0, -1, 1);
  const velSizeScale = clamp(1 - velSizeAmt * velNorm * 0.45, 0.2, 1.8);
  const tiltSizeScale = 1 + tiltMag * tiltSizeAmt * 0.9 + tiltLeadBoost * 0.45;
  const sizeJitterScale =
    sp.sizeJitter > 0.005 ? 1 + (nextRand(session) * 2 - 1) * sp.sizeJitter * 0.5 : 1;
  const rawRadius = Math.max(0.35, baseRadius * sizeFromP * velSizeScale * tiltSizeScale * sizeJitterScale * dwellBoost);
  // Live Wet-on-Wet response: over pre-wetted paper, watercolor pigment naturally expands and softens;
  // over dry paper (Wet-on-Dry), the brushstroke keeps its exact crisp, controlled size.
  let paperWet = 0;
  if (session.tool === 'water' && !session.clearWaterMode && !session.waterLiftMode && session.samplePaperMoisture) {
    paperWet = clamp(session.samplePaperMoisture(x, y), 0, 1);
  }
  const radius = paperWet > 0.08 ? Math.max(0.35, rawRadius * (1 + paperWet * 0.28)) : rawRadius;

  const isKneadedEraser = isEraser && session.eraserStyle === 'kneaded';
  const isTexturedEraser = isEraser && session.eraserStyle === 'textured';
  const isPaperToothEraser = isKneadedEraser || isTexturedEraser;

  // Opacity / flow calculation:
  // Composite layer applies session.opacity ONCE to the entire live stroke buffer so overlapping
  // dabs never double-darken or pop on lift. Soft/glaze/dry mediums attenuate per-dab flow so
  // dense overlapping stamps build silky gradients, transparent washes, and visible paper tooth.
  const pAlphaAmt = isEraser
    ? isKneadedEraser
      ? 0.72
      : isTexturedEraser
      ? 0.56
      : session.eraserStyle === 'soft'
      ? 0.45
      : 0.12
    : clamp(sp.pressureOpacity ?? 0, 0, 1);
  const alphaFromP = 1 - pAlphaAmt + pAlphaAmt * safeP;
  const tiltAlphaScale = isGraphiteMedium ? 1 - tiltMag * 0.24 : 1;
  const opacityJitterScale =
    sp.opacityJitter > 0.005 ? clamp(1 + (nextRand(session) * 2 - 1) * sp.opacityJitter * 0.5, 0.14, 1) : 1;
  const dilutionFade = clamp(sp.dilutionFade ?? 0, 0, 1);
  const dilutionScale =
    dilutionFade > 0.01
      ? clamp(Math.pow(Math.max(0, 1 - (distance / Math.max(120, session.size * 18)) * dilutionFade), 1.3), 0.08, 1)
      : 1;
  const velDryBreak = clamp(sp.velocityToDryBreak ?? 0, 0, 1);
  const drySkipAtten =
    velDryBreak > 0.01 && velNorm > 0.25 && nextRand(session) < velDryBreak * (velNorm - 0.25) * 0.55
      ? 0.28
      : 1;

  // Calibrated per-dab buildup flow (compensates when getStepSpacing clamps to 0.5px at tiny sizes
  // so 2px Detail Liner / HB Pencil strokes remain rich and consistent with larger brushes)
  const spSpacing = isPaperToothEraser
    ? isKneadedEraser
      ? 0.095
      : 0.082
    : clamp(sp.spacing ?? 0.06, 0.015, 2);
  const effSpacing = clamp(Math.max(0.5 / Math.max(0.5, session.size), spSpacing), 0.015, 2);
  let flowScale = 1;
  if (isEraser) {
    if (isKneadedEraser) {
      flowScale = clamp(0.24 + effSpacing * 0.9, 0.22, 0.46);
    } else if (isTexturedEraser) {
      flowScale = clamp(0.42 + effSpacing * 1.4, 0.38, 0.68);
    } else if (session.eraserStyle === 'soft') {
      flowScale = clamp(Math.sqrt(effSpacing) * 0.82, 0.28, 0.65);
    }
  } else {
    if (session.clearWaterMode || session.waterLiftMode) {
      flowScale = clamp(Math.sqrt(effSpacing) * 0.68, 0.2, 0.58);
    } else if (session.tool === 'airbrush' && (sp.hardness ?? 0.5) < 0.35) {
      const grainBoost = (sp.grainDepth ?? 0) > 0.3 ? 1.24 : 1;
      flowScale = clamp(Math.sqrt(effSpacing) * 0.56 * grainBoost, 0.14, 0.52);
    } else if (session.tool === 'water' && (sp.strokeGlazeMode || session.wetness > 0.35)) {
      flowScale = clamp(Math.sqrt(effSpacing) * 0.78, 0.22, 0.68);
      if (paperWet > 0.08) {
        flowScale *= 1 - paperWet * 0.16;
      }
    } else if (sp.strokeGlazeMode) {
      flowScale = clamp(Math.sqrt(effSpacing) * 0.94, 0.28, 0.82);
    } else if (isGraphiteMedium && (sp.grainDepth ?? 0) > 0.24) {
      flowScale = clamp(0.32 + effSpacing * 1.9, 0.26, 0.72);
    }
  }

  const finalAlpha = clamp(
    alphaFromP * tiltAlphaScale * opacityJitterScale * dilutionScale * drySkipAtten * flowScale,
    0.018,
    1
  );

  // Angle & roundness (side-shading tilt flattens roundness along tilt azimuth).
  // Keep the initial contact dot round for direction-following brushes before motion establishes angle.
  const isFixedNib = sp.nibAngleMode === 'fixedAngle';
  const hasStrokeDirection = session.strokeStampCount >= 1 || isFixedNib;
  const baseRoundness = isPaperToothEraser
    ? isKneadedEraser
      ? 0.86
      : 0.8
    : clamp(sp.roundness ?? 1, 0.15, 1);
  const effectiveBaseRoundness = !hasStrokeDirection && sp.followStrokeAngle ? 1 : baseRoundness;
  const roundness = isGraphiteMedium && hasStrokeDirection && tiltMag > 0.08
    ? clamp(effectiveBaseRoundness * (1 - tiltMag * 0.28), 0.58, 1)
    : effectiveBaseRoundness;
  const staticAngleRad = ((sp.angle ?? 0) * Math.PI) / 180;
  const effectiveAngleJitter = isPaperToothEraser ? 0.85 : sp.angleJitter;
  const jitterAngle =
    !isFixedNib && effectiveAngleJitter > 0.005
      ? (nextRand(session) * 2 - 1) * Math.PI * effectiveAngleJitter
      : 0;
  const tiltAngleRad =
    !isFixedNib && hasStrokeDirection && ((sp.tiltAngle ?? 0) > 0.01 || isGraphiteMedium) && tiltMag > 0.06
      ? session.tiltAzimuthRad * (isGraphiteMedium ? Math.max(0.55, sp.tiltAngle ?? 0) : clamp(sp.tiltAngle ?? 0, 0, 1))
      : 0;
  const baseAngle = isFixedNib
    ? staticAngleRad + session.barrelTwistRad
    : (sp.followStrokeAngle ? segAngle : 0) +
      staticAngleRad +
      jitterAngle +
      tiltAngleRad +
      session.barrelTwistRad;

  // Scatter offset perpendicular to stroke direction
  let ox = 0;
  let oy = 0;
  const scatter = isPaperToothEraser
    ? isKneadedEraser
      ? 0.055
      : 0.07
    : Math.max(sp.scatter ?? 0, session.scatterRandomness);
  if (scatter > 0.005) {
    const spread = radius * (session.tool === 'airbrush' ? 2.2 : 1.8) * scatter;
    const off = (nextRand(session) * 2 - 1) * spread;
    ox = -Math.sin(segAngle) * off;
    oy = Math.cos(segAngle) * off;
  }

  // Wet pigment pickup & color resolution
  if (
    !isEraser &&
    !session.clearWaterMode &&
    !session.waterLiftMode &&
    session.sampleCanvasPigment &&
    session.mixSpeed > 0.04
  ) {
    if (session.sampleCanvasPigment(x, y, tempPigmentSample)) {
      if (session.mixDryPaint || tempPigmentSample.wetness > 0.05) {
        const mixAmt = clamp(session.mixSpeed * (0.18 + session.wetness * 0.3), 0.02, 0.55);
        const cur = hexToRgb(session.activeColor);
        const mixed = session.pigmentMixing
          ? mixKubelkaMunkRgb(cur, tempPigmentSample, mixAmt)
          : {
              r: Math.round(cur.r + (tempPigmentSample.r - cur.r) * mixAmt),
              g: Math.round(cur.g + (tempPigmentSample.g - cur.g) * mixAmt),
              b: Math.round(cur.b + (tempPigmentSample.b - cur.b) * mixAmt),
            };
        session.activeColor = rgbToHex(mixed);
      }
    }
  }

  // Distance-based multi-color cycle so gradients & stepped bands stay consistent across all brush sizes
  const cycleSpan = Math.max(96, session.size * 7);
  const colorT = (((distance % cycleSpan) + cycleSpan) % cycleSpan) / cycleSpan;
  const activeHex = isEraser ? '#000000' : resolveActiveHex(session, colorT);
  const rgb = hexToRgb(activeHex);

  const rawHardness = isEraser
    ? session.eraserStyle === 'hard'
      ? 0.94
      : session.eraserStyle === 'soft'
      ? 0.25
      : session.eraserStyle === 'kneaded'
      ? 0.5
      : 0.78
    : clamp(sp.hardness ?? 0.85, 0, 1);
  const wetAdjustedHardness =
    session.tool === 'water' && !session.clearWaterMode && paperWet > 0.08
      ? clamp(rawHardness * (1 - paperWet * 0.55), 0.08, 1)
      : rawHardness;
  const hardness = isGraphiteMedium && tiltMag > 0.1
    ? clamp(wetAdjustedHardness * (1 - tiltMag * 0.36), 0.18, 1)
    : wetAdjustedHardness;

  const useParallelMultiColor =
    !isEraser &&
    session.multiColorEnabled &&
    session.multiColors.length >= 2 &&
    (session.multiColorMode === 'ribbon' || session.multiColorOrientation === 'vertical');
  const multiColorBanded = session.multiColorMode === 'ribbon' || session.multiColorMode === 'cycle';

  const tipMipTier = radius <= 5 ? 32 : radius <= 24 ? 96 : 0;
  const tipCanvas = isEraser
    ? isKneadedEraser
      ? getTintedProceduralTip('fluffyGraphiteTip', '#000000', tipMipTier)
      : isTexturedEraser
      ? getTintedProceduralTip('toothShadingStump', '#000000', tipMipTier)
      : null
    : useParallelMultiColor
    ? sp.tipImageDataUrl
      ? getMultiColorCustomTip(sp.tipImageDataUrl, session.multiColors, multiColorBanded)
      : sp.proceduralTipId
      ? getMultiColorProceduralTip(sp.proceduralTipId, session.multiColors, multiColorBanded)
      : getMultiColorRadialTip(hardness, session.multiColors, multiColorBanded)
    : sp.tipImageDataUrl
    ? getTintedCustomTip(sp.tipImageDataUrl, activeHex)
    : sp.proceduralTipId
    ? getTintedProceduralTip(sp.proceduralTipId, activeHex, tipMipTier)
    : null;

  const globalPaper = getGlobalCanvasPaperState();
  const canvasPaperGrain =
    globalPaper.useAsBrushGrain || sp.useCanvasPaperGrain
      ? mapCanvasPaperToGrain(globalPaper.mode)
      : null;

  const customGrainUrl = !isPaperToothEraser && !canvasPaperGrain ? sp.grainImageDataUrl : undefined;
  const grainId: SeamlessGrainId | undefined = isPaperToothEraser
    ? canvasPaperGrain ?? (isKneadedEraser ? 'fluffySketchTooth' : 'roughCottonRag')
    : canvasPaperGrain ?? sp.grainTextureId;
  const grainDepth = isPaperToothEraser
    ? isKneadedEraser
      ? 0.58
      : 0.78
    : clamp((sp.grainDepth ?? 0) + (isGraphiteMedium ? tiltMag * 0.24 : 0), 0, 1);
  const useGrain = Boolean(grainId || customGrainUrl) && grainDepth > 0.04;
  const useDual = !isEraser && Boolean(sp.dualBrushEnabled) && Boolean(sp.dualTipId || sp.dualTipImageDataUrl);

  const dabX = x + ox;
  const dabY = y + oy;
  const isNoSym = session.symmetry === 'off';
  const symPoints = isNoSym
    ? null
    : getSymmetryPoints(dabX, dabY, session.canvasWidth, session.canvasHeight, session.symmetry);
  const symAngles = isNoSym ? null : getSymmetryAngles(baseAngle, session.symmetry);
  const symCount = symPoints ? symPoints.length : 1;

  // Real-time watercolor fluid hooks: live Clear Water wetting & live Wet-on-Wet cellular automata injection
  let dabDrawAlpha = finalAlpha;
  if (session.clearWaterMode && session.onLiveClearWater) {
    const waterDepositAlpha = clamp(finalAlpha * session.opacity * 0.9, 0.04, 0.85);
    for (let i = 0; i < symCount; i++) {
      const ptx = symPoints ? symPoints[i].x : dabX;
      const pty = symPoints ? symPoints[i].y : dabY;
      session.onLiveClearWater(ptx, pty, radius, waterDepositAlpha);
    }
  } else if (
    session.tool === 'water' &&
    !session.clearWaterMode &&
    !session.waterLiftMode &&
    session.onLiveWetPigment &&
    paperWet > 0.05
  ) {
    const fluidAlpha = clamp(finalAlpha * session.opacity, 0.02, 1);
    for (let i = 0; i < symCount; i++) {
      const ptx = symPoints ? symPoints[i].x : dabX;
      const pty = symPoints ? symPoints[i].y : dabY;
      session.onLiveWetPigment(ptx, pty, radius, activeHex, fluidAlpha, session.wetness);
    }
    session.hasLiveWetInjected = true;
    const dryHandoff = 1 - clamp((paperWet - 0.06) * 1.45, 0, 1);
    if (dryHandoff <= 0.02) {
      // 100% inside damp paper: fluid sim renders the live bloom directly (no hard dab on top!)
      for (let i = 0; i < symCount; i++) {
        const ptx = symPoints ? symPoints[i].x : dabX;
        const pty = symPoints ? symPoints[i].y : dabY;
        expandBoundsForPoint(session, ptx, pty, radius + 6);
      }
      session.stampIndex++;
      return;
    }
    dabDrawAlpha = finalAlpha * dryHandoff;
  }

  // Real-time oil bristle reservoir & 3D impasto activation
  const impastoDepth = clamp(
    sp.impastoDepth ?? (session.tool === 'oil' ? 0.42 : 0),
    0,
    1
  );
  const useOilImpasto =
    !isEraser &&
    !session.clearWaterMode &&
    !session.waterLiftMode &&
    !session.multiColorEnabled &&
    radius >= 3.2 &&
    (session.tool === 'oil' || impastoDepth > 0.06);
  let activeBristleRes: BristleReservoir | null = null;
  if (useOilImpasto) {
    activeBristleRes = ensureBristleReservoir(session, session.color);
    updateBristleReservoir(session, activeBristleRes, dabX, dabY, segAngle, radius, distance, safeP);
  }

  // Fast direct path when no grain tooth, dual brush mask, or oil impasto reservoir is active.
  // Note: Eraser strokes always accumulate their alpha mask onto a blank live/mask buffer via
  // source-over; the layer compositor applies `destination-out` when subtracting the stroke mask.
  if (!useGrain && !useDual && !useOilImpasto) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = radius <= 16 ? 'high' : 'medium';
    ctx.globalAlpha = dabDrawAlpha;
    const directHalfExtent = tipCanvas
      ? Math.max(radius, radius * (tipCanvas.height / Math.max(1, tipCanvas.width)))
      : radius;
    for (let i = 0; i < symCount; i++) {
      const ptx = symPoints ? symPoints[i].x : dabX;
      const pty = symPoints ? symPoints[i].y : dabY;
      const ang = symAngles ? symAngles[i] : baseAngle;
      expandBoundsForPoint(session, ptx, pty, directHalfExtent + 4);
      ctx.save();
      ctx.translate(ptx, pty);
      ctx.rotate(ang);
      if (roundness < 0.995) ctx.scale(1, roundness);
      if (tipCanvas) {
        const aspect = tipCanvas.height / Math.max(1, tipCanvas.width);
        const w = radius * 2;
        const h = w * aspect;
        ctx.drawImage(tipCanvas, -w * 0.5, -h * 0.5, w, h);
      } else {
        drawRadialTip(ctx, radius, hardness, rgb);
      }
      ctx.restore();
    }
    ctx.restore();
    session.stampIndex++;
    return;
  }

  // 100% GPU-accelerated tiered scratch path for world-locked seamless paper grain and/or dual brush masking
  const tipAspectPad = tipCanvas
    ? Math.max(1, tipCanvas.height / Math.max(1, tipCanvas.width), tipCanvas.width / Math.max(1, tipCanvas.height))
    : 1;
  const fullDim = Math.max(10, Math.ceil(radius * 2.35 * Math.min(1.8, tipAspectPad)) + 6);
  const dim = Math.min(SCRATCH_CAP, fullDim);
  const scratchBundle = ensureTieredDabScratch(dim);
  if (!scratchBundle) return;
  const { canvas: scratch, ctx: sctx, tierSize, tierIdx } = scratchBundle;
  const blitScale = fullDim / dim;
  const localR = radius / blitScale;
  const half = dim * 0.5;

  const grainField = useGrain
    ? customGrainUrl
      ? getCustomGrainField(customGrainUrl) ?? (grainId ? getGrainField(grainId) : null)
      : grainId
      ? getGrainField(grainId)
      : null
    : null;
  const grainPatternKey =
    customGrainUrl && grainField
      ? `cg:${customGrainUrl.length}:${customGrainUrl.slice(-28)}`
      : grainId ?? '';
  const rawGrainScale = isPaperToothEraser
    ? isKneadedEraser
      ? 0.96
      : 1.0
    : Math.max(0.2, sp.grainScale ?? 1);
  // Keep spray speckle visually balanced from 12px up to 380px
  const sizeAwareGrainScale =
    grainId === 'noiseSpeckleGrit'
      ? clamp(rawGrainScale * (0.85 + Math.max(0, session.size - 24) / 220), 0.75, 2.2)
      : rawGrainScale;
  const invGrainScale = 1.1 / sizeAwareGrainScale;
  const grainStep = blitScale * invGrainScale;
  const grainContrast = isPaperToothEraser
    ? isKneadedEraser
      ? 1.44
      : 1.54
    : clamp(sp.grainContrast ?? 1.2, 0.4, 3);
  const grainBrightness = isPaperToothEraser ? 0 : clamp(sp.grainBrightness ?? 0, -0.5, 0.5);
  const toothSoftness = isPaperToothEraser
    ? isKneadedEraser
      ? 0.42
      : 0.34
    : clamp(sp.toothSoftness ?? 0.3, 0.02, 1);
  const grainDepthMin = isPaperToothEraser ? 0.14 : clamp(sp.grainDepthMin ?? 0, 0, grainDepth);
  const effDepth = clamp(grainDepth + velDryBreak * velNorm * 0.3, 0, 1);

  // Pre-resolve the cached GPU grain CanvasPattern once per dab (shared across all symmetry points)
  let grainPattern: CanvasPattern | null = null;
  if (grainField && grainPatternKey) {
    const useGraphiteToothCurve = isGraphiteMedium || isPaperToothEraser;
    const tinyGrainAtten = useGraphiteToothCurve
      ? 0.68 + 0.32 * smoothstepRange(0.7, 3.2, radius)
      : 0.42 + 0.58 * smoothstepRange(1.0, 5.0, radius);
    const pressureDepthDrop = useGraphiteToothCurve ? 0.16 : 0.35;
    const activeDepth = clamp(
      (grainDepthMin +
        (effDepth - grainDepthMin) * (1 - safeP * pressureDepthDrop + velDryBreak * velNorm * 0.35)) *
        tinyGrainAtten,
      0,
      1
    );
    if (activeDepth > 0.001) {
      const dryThreshold = useGraphiteToothCurve
        ? clamp(0.62 - safeP * 0.44 + velDryBreak * velNorm * 0.22, 0.16, 0.66)
        : clamp(0.54 - safeP * 0.68 + velDryBreak * velNorm * 0.24, -0.15, 0.54);
      const wetBlend = smoothstepRange(0.35, 0.85, session.wetness);
      grainPattern = getGrainMaskPattern(
        grainPatternKey,
        grainField,
        grainContrast,
        grainBrightness,
        toothSoftness,
        wetBlend,
        activeDepth,
        dryThreshold,
        sctx,
        tierIdx
      );
    }
  }

  const drawHalf = dim * blitScale * 0.5;
  const scratchBoundHalf = Math.max(radius, drawHalf);
  const maxSafeTipSpan = Math.max(2, dim - 4);
  const fSize = grainField ? grainField.size : 256;
  const jU = session.grainOffsetX * fSize;
  const jV = session.grainOffsetY * fSize;
  const patScale = 1 / grainStep;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = radius <= 16 ? 'high' : 'medium';
  ctx.globalAlpha = dabDrawAlpha;

  for (let i = 0; i < symCount; i++) {
    const ptx = symPoints ? symPoints[i].x : dabX;
    const pty = symPoints ? symPoints[i].y : dabY;
    const ang = symAngles ? symAngles[i] : baseAngle;
    expandBoundsForPoint(session, ptx, pty, scratchBoundHalf + 4);

    // Wipe the full extent ever touched by prior larger dabs (plus resampling margin) so
    // drawImage filtering can never bleed stale pixels from x>=dim / y>=dim.
    const clearDim = Math.min(tierSize, Math.max(dim + 4, scratchBundle.dirtyDim));
    sctx.clearRect(0, 0, clearDim, clearDim);
    scratchBundle.dirtyDim = Math.min(tierSize, dim + 2);

    let drawnMaxRadius = Math.min(localR, Math.max(1, half - 2));
    sctx.save();
    sctx.beginPath();
    sctx.rect(0, 0, dim, dim);
    sctx.clip();
    sctx.translate(half, half);
    sctx.rotate(ang);
    if (roundness < 0.995) sctx.scale(1, roundness);
    if (tipCanvas) {
      const aspect = tipCanvas.height / Math.max(1, tipCanvas.width);
      const rawW = localR * 2;
      const rawH = rawW * aspect;
      const fit = Math.min(1, maxSafeTipSpan / Math.max(1, rawW, rawH));
      const w = rawW * fit;
      const h = rawH * fit;
      drawnMaxRadius = Math.min(half, Math.hypot(w, h * roundness) * 0.5);
      sctx.drawImage(tipCanvas, -w * 0.5, -h * 0.5, w, h);
    } else {
      drawRadialTip(sctx, drawnMaxRadius, hardness, rgb);
    }
    sctx.restore();

    if (useOilImpasto && activeBristleRes) {
      drawOilBristleImpastoOverlay(
        sctx,
        activeBristleRes,
        half,
        drawnMaxRadius,
        ang,
        roundness,
        impastoDepth,
        safeP,
        sp.proceduralTipId === 'paletteKnifeBlade'
      );
    }

    if (useDual) {
      const dualCanvas = sp.dualTipImageDataUrl
        ? getTintedCustomTip(sp.dualTipImageDataUrl, activeHex)
        : sp.dualTipId
        ? getTintedProceduralTip(sp.dualTipId, activeHex, tipMipTier)
        : null;
      if (dualCanvas) {
        const dScale = clamp(sp.dualScale ?? 1, 0.2, 3);
        const dAspect = dualCanvas.height / Math.max(1, dualCanvas.width);
        const rawDW = localR * 2 * dScale;
        const rawDH = rawDW * dAspect;
        const dFit = Math.min(1, maxSafeTipSpan / Math.max(1, rawDW, rawDH));
        const dW = rawDW * dFit;
        const dH = rawDH * dFit;
        sctx.save();
        sctx.beginPath();
        sctx.rect(0, 0, dim, dim);
        sctx.clip();
        sctx.globalCompositeOperation = sp.dualCombineMode === 'subtract' ? 'destination-out' : 'destination-in';
        sctx.translate(half, half);
        sctx.rotate(ang);
        sctx.drawImage(dualCanvas, -dW * 0.5, -dH * 0.5, dW, dH);
        sctx.restore();
      }
    }

    let blitX = 0;
    let blitY = 0;
    let blitW = dim;
    let blitH = dim;

    if (grainPattern) {
      const boxHalf = Math.min(half, Math.ceil(Math.max(localR * 1.24, drawnMaxRadius)) + 3);
      const bx0 = Math.max(0, Math.floor(half - boxHalf));
      const by0 = Math.max(0, Math.floor(half - boxHalf));
      const bw = Math.min(dim - bx0, Math.ceil(boxHalf * 2));
      const bh = Math.min(dim - by0, Math.ceil(boxHalf * 2));

      if (bw > 0 && bh > 0) {
        blitX = bx0;
        blitY = by0;
        blitW = bw;
        blitH = bh;

        const rawGx = ptx * invGrainScale + jU;
        const rawGy = pty * invGrainScale + jV;
        const modGx = ((rawGx % fSize) + fSize) % fSize;
        const modGy = ((rawGy % fSize) + fSize) % fSize;
        const patOffX = half - modGx * patScale;
        const patOffY = half - modGy * patScale;

        sctx.save();
        sctx.beginPath();
        sctx.rect(bx0, by0, bw, bh);
        sctx.clip();
        sctx.globalCompositeOperation = 'destination-in';
        sctx.translate(patOffX, patOffY);
        sctx.scale(patScale, patScale);
        sctx.fillStyle = grainPattern;
        sctx.fillRect(
          (bx0 - patOffX) * grainStep - 1,
          (by0 - patOffY) * grainStep - 1,
          bw * grainStep + 2,
          bh * grainStep + 2
        );
        sctx.restore();
      }
    }

    ctx.drawImage(
      scratch,
      blitX,
      blitY,
      blitW,
      blitH,
      ptx - drawHalf + blitX * blitScale,
      pty - drawHalf + blitY * blitScale,
      blitW * blitScale,
      blitH * blitScale
    );
  }
  ctx.restore();
  session.stampIndex++;
}

function getStepSpacing(session: ActiveStrokeSession): number {
  const sp = session.shaderParams;
  const frac = sp?.enabled && sp.spacing > 0 ? sp.spacing : 0.06;
  return Math.max(0.28, session.size * clamp(frac, 0.015, 2.0));
}

/* ─── Stroke Lifecycle API ─── */

export function stampInitialPoint(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession
): void {
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  const dwellBoost = 1 + clamp(sp.entryDwell ?? 0, 0, 1) * 0.28;
  if (session.smoothInkActive) {
    const { r, a } = computeSmoothInkMetrics(session, session.lastPoint.pressure, 0, dwellBoost);
    drawSmoothInkDot(ctx, session, session.lastPoint.x, session.lastPoint.y, r, a);
    session.smoothInkLast = { x: session.lastPoint.x, y: session.lastPoint.y, r, a };
    session.smoothInkMid = undefined;
    session.stampIndex++;
    session.strokeStampCount = 1;
    return;
  }
  renderDab(
    ctx,
    session,
    session.lastPoint.x,
    session.lastPoint.y,
    session.lastPoint.pressure,
    session.lastAngle,
    0,
    0,
    dwellBoost
  );
  session.strokeStampCount = 1;
}

export function renderStrokeSegment(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  rawX: number,
  rawY: number,
  rawPressure: number,
  timestamp: number,
  wetSampleHex?: string | null,
  stylusSample?: SPenInputSample
): void {
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return;
  session.lastRaw = { x: rawX, y: rawY };

  if (session.pointerType === 'pen' && stylusSample) {
    const tilt = computeSPenTiltMetrics(stylusSample.tiltX, stylusSample.tiltY);
    session.smoothedTiltMag = session.smoothedTiltMag * 0.6 + tilt.tiltMag * 0.4;
    if (tilt.tiltDeg > 10) {
      const delta = Math.atan2(
        Math.sin(tilt.azimuthRad - session.tiltAzimuthRad),
        Math.cos(tilt.azimuthRad - session.tiltAzimuthRad)
      );
      session.tiltAzimuthRad += delta * 0.35;
    }
    if (typeof stylusSample.twist === 'number') {
      session.barrelTwistRad = (stylusSample.twist * Math.PI) / 180;
    }
  }

  // Pull-string rope stabilizer
  let x = rawX;
  let y = rawY;
  if (session.ropeRadius > 0.5) {
    session.ropeRawX = rawX;
    session.ropeRawY = rawY;
    const rdx = rawX - session.ropeX;
    const rdy = rawY - session.ropeY;
    const rdist = Math.hypot(rdx, rdy);
    if (rdist > session.ropeRadius) {
      const pull = rdist - session.ropeRadius;
      session.ropeX += (rdx / rdist) * pull;
      session.ropeY += (rdy / rdist) * pull;
      session.ropePulled = true;
    } else if (!session.ropePulled) {
      return;
    }
    x = session.ropeX;
    y = session.ropeY;
  }

  // Low-pass smoothing: raw drawing brushes (<=0.04) track 1:1 with zero lag,
  // while fluid painting and inking brushes glide with smooth pressure-coupled curves.
  const effectiveSmooth = clamp(Math.max(session.smoothing, session.streamline * 0.82), 0, 0.92);
  const lerp = effectiveSmooth <= 0.04 ? 1 : clamp(1 - effectiveSmooth * 0.74, 0.16, 1);
  const sx = session.lastPoint.x + (x - session.lastPoint.x) * lerp;
  const sy = session.lastPoint.y + (y - session.lastPoint.y) * lerp;

  const dx = sx - session.lastPoint.x;
  const dy = sy - session.lastPoint.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.25) return;

  const dt = clamp(timestamp - session.lastPoint.timestamp, 1, 64);
  const instVel = Math.min(8, dist / dt);
  session.smoothedVelocity = session.smoothedVelocity * 0.72 + instVel * 0.28;

  const isZeroPenLiftSample =
    session.pointerType === 'pen' &&
    session.sPenPressureEnabled &&
    (!Number.isFinite(rawPressure) || rawPressure <= 0);
  const targetP = isZeroPenLiftSample
    ? session.smoothedPressure
    : mapInputPressure(
        rawPressure,
        session.pointerType,
        session.sPenPressureEnabled,
        session.sPenPressureCurve
      );
  const pLerp = session.pointerType === 'pen' ? 0.65 : 0.45;
  const prevP = session.smoothedPressure;
  const nextP = prevP * (1 - pLerp) + targetP * pLerp;
  session.smoothedPressure = nextP;

  if (wetSampleHex && session.mixSpeed > 0.04) {
    session.activeColor = session.pigmentMixing
      ? mixKubelkaMunkHex(session.activeColor, wetSampleHex, session.mixSpeed * 0.2)
      : mixHexColors(session.activeColor, wetSampleHex, session.mixSpeed * 0.2);
  }

  const segAngle = Math.atan2(dy, dx);
  const spacing = getStepSpacing(session);
  const maxSteps = spacing < 0.45 ? 160 : 96;
  const steps = Math.max(1, Math.min(maxSteps, Math.ceil(dist / spacing)));

  const startX = session.lastPoint.x;
  const startY = session.lastPoint.y;
  const startDist = session.totalDistance;

  if (session.smoothInkActive) {
    const { r: nextR, a: nextA } = computeSmoothInkMetrics(
      session,
      nextP,
      session.smoothedVelocity,
      1
    );
    const prev = session.smoothInkLast ?? {
      x: startX,
      y: startY,
      r: nextR,
      a: nextA,
    };
    const mid = {
      x: (prev.x + sx) * 0.5,
      y: (prev.y + sy) * 0.5,
      r: (prev.r + nextR) * 0.5,
      a: (prev.a + nextA) * 0.5,
    };
    if (!session.smoothInkMid) {
      drawSmoothInkSegment(ctx, session, prev, null, mid);
    } else {
      drawSmoothInkSegment(ctx, session, session.smoothInkMid, prev, mid);
    }
    session.smoothInkMid = mid;
    session.smoothInkLast = { x: sx, y: sy, r: nextR, a: nextA };
    session.stampIndex++;
    session.lastAngle = segAngle;
    session.totalDistance += dist;
    session.lastPoint = { x: sx, y: sy, pressure: nextP, timestamp };
    session.lastVelocity = { vx: dx / dt, vy: dy / dt };
    session.strokeStampCount += steps;
    session.recordedPoints.push({
      x: sx,
      y: sy,
      p: nextP,
      t: timestamp,
      tiltMag: session.smoothedTiltMag,
    });
    return;
  }

  // Tangent-continuous quadratic Bezier curve only for streamlined painting/inking brushes (>= 0.22);
  // raw drawing brushes stay strictly linear 1:1 to preserve sharp corners and crisp cross-hatching.
  let useCurve = false;
  let ctrlX = startX + dx * 0.5;
  let ctrlY = startY + dy * 0.5;
  if (session.streamline >= 0.22 && session.strokeStampCount >= 2 && dist >= 1.5) {
    const curUx = dx / dist;
    const curUy = dy / dist;
    const prevUx = Math.cos(session.lastAngle);
    const prevUy = Math.sin(session.lastAngle);
    const align = prevUx * curUx + prevUy * curUy;
    if (align > 0.15) {
      const curveWeight = clamp((session.streamline - 0.18) / 0.55, 0, 0.65) * align;
      const pull = dist * 0.42 * curveWeight;
      ctrlX = startX + prevUx * pull + (dx * 0.5 - prevUx * pull) * (1 - curveWeight);
      ctrlY = startY + prevUy * pull + (dy * 0.5 - prevUy * pull) * (1 - curveWeight);
      useCurve = true;
    }
  }

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    let px: number;
    let py: number;
    let dabAngle = segAngle;
    if (useCurve) {
      const omt = 1 - t;
      px = omt * omt * startX + 2 * omt * t * ctrlX + t * t * sx;
      py = omt * omt * startY + 2 * omt * t * ctrlY + t * t * sy;
      const dtx = 2 * omt * (ctrlX - startX) + 2 * t * (sx - ctrlX);
      const dty = 2 * omt * (ctrlY - startY) + 2 * t * (sy - ctrlY);
      if (dtx * dtx + dty * dty > 0.0001) {
        dabAngle = Math.atan2(dty, dtx);
      }
    } else {
      px = startX + dx * t;
      py = startY + dy * t;
    }
    const pp = prevP + (nextP - prevP) * t;
    renderDab(
      ctx,
      session,
      px,
      py,
      pp,
      dabAngle,
      session.smoothedVelocity,
      startDist + dist * t,
      1
    );
  }

  session.lastAngle = segAngle;
  session.totalDistance += dist;
  session.lastPoint = { x: sx, y: sy, pressure: nextP, timestamp };
  session.lastVelocity = { vx: dx / dt, vy: dy / dt };
  session.strokeStampCount += steps;
  session.recordedPoints.push({
    x: sx,
    y: sy,
    p: nextP,
    t: timestamp,
    tiltMag: session.smoothedTiltMag,
  });
}

export function finishStrokeTaper(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession
): void {
  const sp = session.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;

  if (session.smoothInkActive) {
    if (session.smoothInkMid && session.smoothInkLast) {
      drawSmoothInkSegment(ctx, session, session.smoothInkMid, null, session.smoothInkLast);
      session.smoothInkMid = session.smoothInkLast;
    }
    if ((sp.exitDwell ?? 0) > 0.05) {
      const dwellBoost = 1 + clamp(sp.exitDwell ?? 0, 0, 1) * 0.28;
      const { r, a } = computeSmoothInkMetrics(session, session.lastPoint.pressure, 0, dwellBoost);
      drawSmoothInkDot(ctx, session, session.lastPoint.x, session.lastPoint.y, r, a);
      return;
    }
    if (session.ropeRadius <= 0.5 && session.strokeStampCount >= 1) {
      const gapDx = session.lastRaw.x - session.lastPoint.x;
      const gapDy = session.lastRaw.y - session.lastPoint.y;
      const gapDist = Math.hypot(gapDx, gapDy);
      const maxClose = Math.min(28, Math.max(8, session.size * 1.25));
      if (gapDist >= 0.35 && gapDist <= maxClose) {
        const endP = Math.max(session.lastPoint.pressure, 0.08);
        const { r: endR, a: endA } = computeSmoothInkMetrics(
          session,
          endP,
          session.smoothedVelocity,
          1
        );
        const fromPt = session.smoothInkLast ?? {
          x: session.lastPoint.x,
          y: session.lastPoint.y,
          r: endR,
          a: endA,
        };
        const toPt = { x: session.lastRaw.x, y: session.lastRaw.y, r: endR, a: endA };
        drawSmoothInkSegment(ctx, session, fromPt, null, toPt);
        session.smoothInkLast = toPt;
        session.smoothInkMid = toPt;
        session.lastPoint.x = session.lastRaw.x;
        session.lastPoint.y = session.lastRaw.y;
        session.lastAngle = Math.atan2(gapDy, gapDx);
        session.totalDistance += gapDist;
      }
    }
    return;
  }

  if ((sp.exitDwell ?? 0) > 0.05) {
    const dwellBoost = 1 + clamp(sp.exitDwell ?? 0, 0, 1) * 0.28;
    renderDab(
      ctx,
      session,
      session.lastPoint.x,
      session.lastPoint.y,
      session.lastPoint.pressure,
      session.lastAngle,
      0,
      session.totalDistance,
      dwellBoost
    );
    return;
  }

  // Keep strokes 100% WYSIWYG on lift: close only any small smoothing-lag gap
  // to the actual lift point without projecting an artificial pale tail or nub past it.
  if (session.ropeRadius <= 0.5 && session.strokeStampCount >= 1) {
    const gapDx = session.lastRaw.x - session.lastPoint.x;
    const gapDy = session.lastRaw.y - session.lastPoint.y;
    const gapDist = Math.hypot(gapDx, gapDy);
    const maxClose = Math.min(28, Math.max(8, session.size * 1.25));
    if (gapDist >= 0.4 && gapDist <= maxClose) {
      const gapAngle = Math.atan2(gapDy, gapDx);
      const spacing = getStepSpacing(session);
      const steps = Math.max(1, Math.min(24, Math.ceil(gapDist / spacing)));
      const endP = Math.max(session.lastPoint.pressure, 0.08);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        renderDab(
          ctx,
          session,
          session.lastPoint.x + gapDx * t,
          session.lastPoint.y + gapDy * t,
          endP,
          gapAngle,
          session.smoothedVelocity,
          session.totalDistance + gapDist * t,
          1
        );
      }
      session.lastPoint.x = session.lastRaw.x;
      session.lastPoint.y = session.lastRaw.y;
      session.lastAngle = gapAngle;
      session.totalDistance += gapDist;
    }
  }
}

export function renderPredictedStrokeTip(
  _dctx: CanvasRenderingContext2D,
  _session: ActiveStrokeSession,
  _predictedPoints: PredictedCanvasPoint[],
  _viewportScale: number
): void {
  // Intentionally disabled: drawing a flat solid vector stroke for predicted events creates
  // a stark untextured sliver ahead of textured, soft, grain, and translucent brushes.
  // Coalesced high-frequency events already render authentic dabs directly onto liveStrokeCanvas.
}

/* ─── Vector & Shape Renderers ─── */

function renderPointsLinear(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  pts: VectorPoint[]
): void {
  if (pts.length === 0) return;
  stampInitialPoint(ctx, session);
  for (let i = 1; i < pts.length; i++) {
    renderStrokeSegment(ctx, session, pts[i].x, pts[i].y, pts[i].p, session.lastPoint.timestamp + 10);
  }
  finishStrokeTaper(ctx, session);
}

export function renderLineShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 1001,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const session = createStrokeSession(tool, color, settings, x0, y0, safeP, 'pen', 1000, canvasWidth, canvasHeight, symmetry, fixedSeed);
  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (dist < 1) {
    stampInitialPoint(ctx, session);
    return session;
  }
  const steps = Math.max(2, Math.min(260, Math.ceil(dist / Math.max(2, settings.size * 0.25))));
  const pts: VectorPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pts.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, p: safeP });
  }
  renderPointsLinear(ctx, session, pts);
  return session;
}

export function renderArcShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 1501,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const session = createStrokeSession(tool, color, settings, x0, y0, safeP, 'pen', 1500, canvasWidth, canvasHeight, symmetry, fixedSeed);
  const approxLen =
    Math.hypot(cx - x0, cy - y0) + Math.hypot(x1 - cx, y1 - cy);
  if (approxLen < 1) {
    stampInitialPoint(ctx, session);
    return session;
  }
  const steps = Math.max(16, Math.min(280, Math.ceil(approxLen / Math.max(2, settings.size * 0.24))));
  const pts: VectorPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const omt = 1 - t;
    pts.push({
      x: omt * omt * x0 + 2 * omt * t * cx + t * t * x1,
      y: omt * omt * y0 + 2 * omt * t * cy + t * t * y1,
      p: safeP,
    });
  }
  renderPointsLinear(ctx, session, pts);
  return session;
}

export function renderCircleShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  cx: number,
  cy: number,
  radius: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 2001,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const safeR = Math.max(2, radius);
  const session = createStrokeSession(tool, color, settings, cx + safeR, cy, safeP, 'pen', 2000, canvasWidth, canvasHeight, symmetry, fixedSeed);
  const steps = Math.max(48, Math.min(320, Math.ceil((2 * Math.PI * safeR) / Math.max(2, settings.size * 0.25))));
  const pts: VectorPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(a) * safeR, y: cy + Math.sin(a) * safeR, p: safeP });
  }
  renderPointsLinear(ctx, session, pts);
  return session;
}

export function renderOvalShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 2501,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const safeRx = Math.max(2, rx);
  const safeRy = Math.max(2, ry);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const session = createStrokeSession(tool, color, settings, cx + safeRx * cosA, cy + safeRx * sinA, safeP, 'pen', 2500, canvasWidth, canvasHeight, symmetry, fixedSeed);
  const approx = Math.PI * (3 * (safeRx + safeRy) - Math.sqrt((3 * safeRx + safeRy) * (safeRx + 3 * safeRy)));
  const steps = Math.max(52, Math.min(340, Math.ceil(approx / Math.max(2, settings.size * 0.25))));
  const pts: VectorPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const lx = Math.cos(t) * safeRx;
    const ly = Math.sin(t) * safeRy;
    pts.push({ x: cx + lx * cosA - ly * sinA, y: cy + lx * sinA + ly * cosA, p: safeP });
  }
  renderPointsLinear(ctx, session, pts);
  return session;
}

export function renderPolygonShape(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  vertices: { x: number; y: number }[],
  closed = true,
  canvasWidth = 2400,
  canvasHeight = 3200,
  symmetry: SymmetryMode = 'off',
  fixedSeed = 3001,
  pressure = 0.85
): ActiveStrokeSession {
  const safeP = clamp(pressure, 0.16, 1);
  const first = vertices[0] ?? { x: 0, y: 0 };
  const session = createStrokeSession(tool, color, settings, first.x, first.y, safeP, 'pen', 3000, canvasWidth, canvasHeight, symmetry, fixedSeed);
  if (vertices.length < 2) {
    stampInitialPoint(ctx, session);
    return session;
  }
  const edgeCount = closed ? vertices.length : vertices.length - 1;
  stampInitialPoint(ctx, session);
  for (let e = 0; e < edgeCount; e++) {
    const a = vertices[e];
    const b = vertices[(e + 1) % vertices.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 0.5) continue;
    const steps = Math.max(2, Math.min(180, Math.ceil(len / Math.max(2, settings.size * 0.25))));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      renderStrokeSegment(ctx, session, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, safeP, session.lastPoint.timestamp + 8);
    }
  }
  finishStrokeTaper(ctx, session);
  return session;
}

export function renderSmoothedFreehandPoints(
  ctx: CanvasRenderingContext2D,
  tool: VectorToolType,
  color: string,
  settings: ToolSettings,
  points: VectorPoint[],
  canvasWidth: number,
  canvasHeight: number,
  symmetry: SymmetryMode,
  fixedSeed: number,
  pointerType = 'pen',
  accessibilityAssist?: StrokeAssistOptions
): ActiveStrokeSession {
  const first = points[0] ?? { x: 0, y: 0, p: 0.8 };
  const session = createStrokeSession(tool, color, settings, first.x, first.y, first.p, pointerType, fixedSeed, canvasWidth, canvasHeight, symmetry, fixedSeed, accessibilityAssist);
  renderPointsLinear(ctx, session, points);
  return session;
}

export function renderVectorStrokeOp(
  ctx: CanvasRenderingContext2D,
  op: VectorStrokeOp,
  canvasWidth: number,
  canvasHeight: number
): ActiveStrokeSession {
  const g = op.geometry;
  if (g.kind === 'line') {
    return renderLineShape(ctx, op.tool, op.color, op.settings, g.x0, g.y0, g.x1, g.y1, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  if (g.kind === 'arc') {
    return renderArcShape(ctx, op.tool, op.color, op.settings, g.x0, g.y0, g.cx, g.cy, g.x1, g.y1, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  if (g.kind === 'circle') {
    return renderCircleShape(ctx, op.tool, op.color, op.settings, g.cx, g.cy, g.radius, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  if (g.kind === 'oval') {
    return renderOvalShape(ctx, op.tool, op.color, op.settings, g.cx, g.cy, g.rx, g.ry, g.angle, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  if (g.kind === 'polygon') {
    return renderPolygonShape(ctx, op.tool, op.color, op.settings, g.vertices, g.closed, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
  }
  return renderSmoothedFreehandPoints(ctx, op.tool, op.color, op.settings, g.points, canvasWidth, canvasHeight, op.symmetry, op.rngSeed);
}

/* ─── Watercolor Physics: True Wet-on-Wet vs. Wet-on-Dry ─── */

export function applyWatercolorDiffusion(
  targetCtx: CanvasRenderingContext2D,
  liveStrokeCanvas: HTMLCanvasElement | null,
  dirty: DirtyRect,
  wetness: number,
  _paperTexture: PaperTextureMode,
  alphaLock: boolean,
  paperWaterCanvas?: HTMLCanvasElement | null,
  paperWaterScale = 0.25,
  strokeOpacity = 1,
  skipWetBloom = false
): void {
  if (!liveStrokeCanvas || dirty.w < 2 || dirty.h < 2) return;
  const cw = liveStrokeCanvas.width;
  const ch = liveStrokeCanvas.height;
  const effOpacity = clamp(strokeOpacity, 0.02, 1);
  const hasWetPaper = Boolean(
    paperWaterCanvas && paperWaterCanvas.width > 0 && paperWaterCanvas.height > 0 && wetness > 0.12
  );

  // ─── CASE 1: WET-ON-DRY (bone-dry paper or after tapping Dry) ───
  // Zero outward bleed or blur — sharp, crisp, controlled edges with only a subtle inner waterline rim.
  if (!hasWetPaper) {
    const pad = 4;
    const px0 = clamp(Math.floor(dirty.x - pad), 0, cw);
    const py0 = clamp(Math.floor(dirty.y - pad), 0, ch);
    const px1 = clamp(Math.ceil(dirty.x + dirty.w + pad), 0, cw);
    const py1 = clamp(Math.ceil(dirty.y + dirty.h + pad), 0, ch);
    const dw = px1 - px0;
    const dh = py1 - py0;
    if (dw < 2 || dh < 2) return;

    // 1. Crisp, unblurred Wet-on-Dry wash commit with optical transparent watercolor glazing (multiply)
    targetCtx.save();
    targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'multiply';
    targetCtx.globalAlpha = effOpacity;
    targetCtx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, px0, py0, dw, dh);
    targetCtx.restore();

    // 2. Authentic inner capillary drying fringe strictly clipped INSIDE the crisp stroke silhouette
    if (wetness >= 0.24 && dw <= 1400 && dh <= 1400) {
      const rimBundle = ensureWcScratch('rim', dw, dh);
      const sliceBundle = ensureWcScratch('dryStroke', dw, dh);
      if (rimBundle && sliceBundle) {
        const { canvas: rimCanvas, ctx: rctx } = rimBundle;
        const { canvas: sliceCanvas, ctx: sctx } = sliceBundle;
        const rimBlurPx = clamp(1.4 + wetness * 1.35, 1.3, 2.8);

        sctx.clearRect(0, 0, dw, dh);
        sctx.globalCompositeOperation = 'source-over';
        sctx.globalAlpha = effOpacity;
        sctx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, 0, 0, dw, dh);

        rctx.clearRect(0, 0, dw, dh);
        rctx.save();
        rctx.globalCompositeOperation = 'source-over';
        rctx.globalAlpha = 1;
        rctx.drawImage(sliceCanvas, 0, 0, dw, dh, 0, 0, dw, dh);

        rctx.globalCompositeOperation = 'destination-out';
        const blurred = drawBlurredSlice(sliceCanvas, dw, dh, rctx, dw, dh, rimBlurPx, 0.9);
        if (blurred) {
          // Clip strictly inside the original stroke so the rim NEVER spills 1px outside dry bounds
          rctx.globalCompositeOperation = 'destination-in';
          rctx.globalAlpha = 1;
          rctx.drawImage(sliceCanvas, 0, 0, dw, dh, 0, 0, dw, dh);
          rctx.restore();

          targetCtx.save();
          targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'multiply';
          targetCtx.globalAlpha = clamp((wetness - 0.2) * 0.26, 0.045, 0.2);
          targetCtx.drawImage(rimCanvas, 0, 0, dw, dh, px0, py0, dw, dh);
          targetCtx.restore();
        } else {
          rctx.restore();
        }
      }
    }
    return;
  }

  // ─── CASE 2: WET-ON-WET (paperWaterCanvas has damp zones!) ───
  // Pigment landing on wet paper blooms organically (6–20px two-pass capillary spread) with zero hard core edges,
  // STRICTLY confined inside the wet puddle (stopping cleanly at dry paper edges).
  // Any part of the same stroke crossing onto dry paper stays crisp Wet-on-Dry!
  const blur1 = clamp(4 + wetness * 6.5, 4, 11);
  const blur2 = clamp(9 + wetness * 11, 8, 20);
  const pad = Math.ceil(blur2 * 2.1) + 4;
  const px0 = clamp(Math.floor(dirty.x - pad), 0, cw);
  const py0 = clamp(Math.floor(dirty.y - pad), 0, ch);
  const px1 = clamp(Math.ceil(dirty.x + dirty.w + pad), 0, cw);
  const py1 = clamp(Math.ceil(dirty.y + dirty.h + pad), 0, ch);
  const dw = px1 - px0;
  const dh = py1 - py0;
  if (dw < 2 || dh < 2) return;

  // Keep working buffers responsive even on huge canvas sweeps
  const workScale = Math.min(1, 1400 / Math.max(dw, dh));
  const ww = Math.max(2, Math.round(dw * workScale));
  const wh = Math.max(2, Math.round(dh * workScale));

  const maskBundle = ensureWcScratch('mask', ww, wh);
  const wetBundle = ensureWcScratch('wetStroke', ww, wh);
  const dryBundle = ensureWcScratch('dryStroke', ww, wh);
  const bloomBundle = ensureWcScratch('bloom', ww, wh);
  if (!maskBundle || !wetBundle || !dryBundle || !bloomBundle || !paperWaterCanvas) {
    targetCtx.save();
    targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
    targetCtx.globalAlpha = effOpacity;
    targetCtx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, px0, py0, dw, dh);
    targetCtx.restore();
    return;
  }

  const { canvas: maskCanvas, ctx: mctx } = maskBundle;
  const { canvas: wetCanvas, ctx: wctx } = wetBundle;
  const { canvas: dryCanvas, ctx: dctx } = dryBundle;
  const { canvas: bloomCanvas, ctx: bctx } = bloomBundle;

  // 1. Upscale the paper moisture mask for this padded region
  const msx = px0 * paperWaterScale;
  const msy = py0 * paperWaterScale;
  const msw = Math.max(1, dw * paperWaterScale);
  const msh = Math.max(1, dh * paperWaterScale);
  mctx.clearRect(0, 0, ww, wh);
  mctx.save();
  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = 'high';
  mctx.globalCompositeOperation = 'source-over';
  mctx.globalAlpha = 1;
  mctx.drawImage(paperWaterCanvas, msx, msy, msw, msh, 0, 0, ww, wh);
  mctx.restore();

  // 2. Partition stroke into DRY half (crisp, unblurred) and WET half (blooming)
  // Dry half = liveStroke * (1 - paperMoisture)
  dctx.clearRect(0, 0, ww, wh);
  dctx.save();
  dctx.imageSmoothingEnabled = true;
  dctx.imageSmoothingQuality = 'high';
  dctx.globalCompositeOperation = 'source-over';
  dctx.globalAlpha = effOpacity;
  dctx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, 0, 0, ww, wh);
  dctx.globalCompositeOperation = 'destination-out';
  dctx.globalAlpha = 1;
  dctx.drawImage(maskCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
  dctx.restore();

  if (!skipWetBloom) {
    // Wet half = liveStroke * paperMoisture
    wctx.clearRect(0, 0, ww, wh);
    wctx.save();
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'high';
    wctx.globalCompositeOperation = 'source-over';
    wctx.globalAlpha = effOpacity;
    wctx.drawImage(liveStrokeCanvas, px0, py0, dw, dh, 0, 0, ww, wh);
    wctx.globalCompositeOperation = 'destination-in';
    wctx.globalAlpha = 1;
    wctx.drawImage(maskCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
    wctx.restore();

    // 3. Build organic two-pass capillary bloom from the wet half, STRICTLY confined to wet paper
    bctx.clearRect(0, 0, ww, wh);
    bctx.save();
    bctx.globalCompositeOperation = 'source-over';
    drawBlurredSlice(wetCanvas, ww, wh, bctx, ww, wh, blur1 * workScale, 0.84);
    drawBlurredSlice(
      wetCanvas,
      ww,
      wh,
      bctx,
      ww,
      wh,
      blur2 * workScale,
      clamp(0.46 + wetness * 0.34, 0.4, 0.8)
    );
    drawBlurredSlice(wetCanvas, ww, wh, bctx, ww, wh, Math.max(1.8, blur1 * 0.45 * workScale), 0.38);

    // CRITICAL: Clip bloom cleanly to the wet paper zone so pigment NEVER bleeds onto dry paper!
    bctx.globalCompositeOperation = 'destination-in';
    bctx.globalAlpha = 1;
    bctx.drawImage(maskCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
    bctx.restore();
  }

  // 4. Composite crisp DRY portion (+ bloom if not handled live by WatercolorFluidSim) with optical transparent glazing
  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'multiply';
  targetCtx.globalAlpha = 1;
  targetCtx.drawImage(dryCanvas, 0, 0, ww, wh, px0, py0, dw, dh);
  if (!skipWetBloom) {
    targetCtx.drawImage(bloomCanvas, 0, 0, ww, wh, px0, py0, dw, dh);
  }
  targetCtx.restore();

  // 5. Delicate inner capillary fringe ONLY on the dry portion (dry edges get authentic waterlines, wet edges stay melting soft)
  if (wetness >= 0.26 && ww <= 1400 && wh <= 1400) {
    const rimBundle = ensureWcScratch('rim', ww, wh);
    if (rimBundle) {
      const { canvas: rimCanvas, ctx: rctx } = rimBundle;
      rctx.clearRect(0, 0, ww, wh);
      rctx.save();
      rctx.globalCompositeOperation = 'source-over';
      rctx.globalAlpha = 1;
      rctx.drawImage(dryCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
      rctx.globalCompositeOperation = 'destination-out';
      const blurred = drawBlurredSlice(
        dryCanvas,
        ww,
        wh,
        rctx,
        ww,
        wh,
        clamp((1.4 + wetness * 1.2) * workScale, 1.2, 2.6),
        0.9
      );
      if (blurred) {
        rctx.globalCompositeOperation = 'destination-in';
        rctx.globalAlpha = 1;
        rctx.drawImage(dryCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
        rctx.restore();

        targetCtx.save();
        targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'multiply';
        targetCtx.globalAlpha = clamp((wetness - 0.24) * 0.22, 0.04, 0.16);
        targetCtx.drawImage(rimCanvas, 0, 0, ww, wh, px0, py0, dw, dh);
        targetCtx.restore();
      } else {
        rctx.restore();
      }
    }
  }
}

export function applyClearWaterReactivation(
  targetCtx: CanvasRenderingContext2D,
  liveWaterCanvas: HTMLCanvasElement,
  dirty: DirtyRect,
  wetPaintCanvas: HTMLCanvasElement | null,
  paperWaterCanvas: HTMLCanvasElement | null,
  wetScale: number,
  alphaLock: boolean
): boolean {
  if (!wetPaintCanvas || dirty.w < 2 || dirty.h < 2) return false;
  const cw = liveWaterCanvas.width;
  const ch = liveWaterCanvas.height;
  const pad = 24;
  const px0 = clamp(Math.floor(dirty.x - pad), 0, cw);
  const py0 = clamp(Math.floor(dirty.y - pad), 0, ch);
  const px1 = clamp(Math.ceil(dirty.x + dirty.w + pad), 0, cw);
  const py1 = clamp(Math.ceil(dirty.y + dirty.h + pad), 0, ch);
  const dw = px1 - px0;
  const dh = py1 - py0;
  if (dw < 2 || dh < 2) return false;

  const workScale = Math.min(1, 1200 / Math.max(dw, dh));
  const ww = Math.max(2, Math.round(dw * workScale));
  const wh = Math.max(2, Math.round(dh * workScale));

  const maskBundle = ensureWcScratch('mask', ww, wh);
  const wetBundle = ensureWcScratch('wetStroke', ww, wh);
  const bloomBundle = ensureWcScratch('bloom', ww, wh);
  if (!maskBundle || !wetBundle || !bloomBundle) return false;

  const { canvas: maskCanvas, ctx: mctx } = maskBundle;
  const { canvas: wetCanvas, ctx: wctx } = wetBundle;
  const { canvas: bloomCanvas, ctx: bctx } = bloomBundle;

  const msx = px0 * wetScale;
  const msy = py0 * wetScale;
  const msw = Math.max(1, dw * wetScale);
  const msh = Math.max(1, dh * wetScale);

  // 1. Build combined wet zone mask (newly brushed Clear Water + existing paper moisture)
  mctx.clearRect(0, 0, ww, wh);
  mctx.save();
  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = 'high';
  mctx.globalCompositeOperation = 'source-over';
  mctx.globalAlpha = 1;
  mctx.drawImage(liveWaterCanvas, px0, py0, dw, dh, 0, 0, ww, wh);
  if (paperWaterCanvas && paperWaterCanvas.width > 0 && paperWaterCanvas.height > 0) {
    mctx.drawImage(paperWaterCanvas, msx, msy, msw, msh, 0, 0, ww, wh);
  }
  mctx.restore();

  // 2. Extract ONLY still-wet pigment touched by the Clear Water brushstroke (dried paint stays untouched!)
  wctx.clearRect(0, 0, ww, wh);
  wctx.save();
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  wctx.globalCompositeOperation = 'source-over';
  wctx.globalAlpha = 1;
  wctx.drawImage(wetPaintCanvas, msx, msy, msw, msh, 0, 0, ww, wh);
  wctx.globalCompositeOperation = 'destination-in';
  wctx.drawImage(liveWaterCanvas, px0, py0, dw, dh, 0, 0, ww, wh);
  wctx.restore();

  // 3. Soften/bloom that reactivated still-wet pigment into the damp water puddle
  bctx.clearRect(0, 0, ww, wh);
  bctx.save();
  bctx.globalCompositeOperation = 'source-over';
  drawBlurredSlice(wetCanvas, ww, wh, bctx, ww, wh, 7.5 * workScale, 0.72);
  drawBlurredSlice(wetCanvas, ww, wh, bctx, ww, wh, 15 * workScale, 0.45);
  // Confine strictly to the wet paper zone
  bctx.globalCompositeOperation = 'destination-in';
  bctx.globalAlpha = 1;
  bctx.drawImage(maskCanvas, 0, 0, ww, wh, 0, 0, ww, wh);
  bctx.restore();

  // 4. Gently glaze reactivated pigment outward on targetCtx (never punches holes in dried layers!)
  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
  targetCtx.globalAlpha = 0.42;
  targetCtx.drawImage(bloomCanvas, 0, 0, ww, wh, px0, py0, dw, dh);
  targetCtx.restore();
  return true;
}

/* ─── Smudge / Blend Engine ─── */

let blendCarry: HTMLCanvasElement | null = null;
let blendSample: HTMLCanvasElement | null = null;
let blendMask: HTMLCanvasElement | null = null;
let blendDepositMask: HTMLCanvasElement | null = null;
let blendBlur: HTMLCanvasElement | null = null;
let blendBlurMid: HTMLCanvasElement | null = null;
let blendLocal: HTMLCanvasElement | null = null;
const blendGrainPatternCache = new Map<string, HTMLCanvasElement>();

function hashInt2D(x: number, y: number, seed: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function getBlendGrainTile(
  grainId: SeamlessGrainId,
  contrast: number,
  threshold: number,
  softness: number,
  depth: number,
  invertValleys: boolean
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const qC = Math.round(contrast * 10);
  const qT = Math.round(threshold * 16);
  const qS = Math.round(softness * 16);
  const qD = Math.round(depth * 16);
  const key = `${grainId}|${qC}|${qT}|${qS}|${qD}|${invertValleys ? 1 : 0}`;
  const cached = blendGrainPatternCache.get(key);
  if (cached) return cached;

  const field = getGrainField(grainId);
  if (!field) return null;
  const size = field.size;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = get2dCtx(c, false);
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  const out = img.data;
  const data = field.data;
  const cVal = qC / 10;
  const tVal = qT / 16;
  const halfSoft = Math.max(0.03, (qS / 16) * 0.45);
  const lowEdge = tVal - halfSoft;
  const invSpan = 1 / Math.max(0.001, 2 * halfSoft);
  const dVal = qD / 16;
  const floorAlpha = 1 - dVal;

  for (let i = 0; i < data.length; i++) {
    let g = (data[i] - 0.5) * cVal + 0.5;
    g = g < 0 ? 0 : g > 1 ? 1 : g;
    if (invertValleys) g = 1 - g;
    let u = (g - lowEdge) * invSpan;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const smooth = u * u * (3 - 2 * u);
    const alpha = floorAlpha + dVal * smooth;
    const off = i * 4;
    out[off] = 255;
    out[off + 1] = 255;
    out[off + 2] = 255;
    out[off + 3] = (clamp(alpha, 0, 1) * 255 + 0.5) | 0;
  }
  ctx.putImageData(img, 0, 0);
  if (blendGrainPatternCache.size >= 48) {
    const first = blendGrainPatternCache.keys().next().value;
    if (first !== undefined) blendGrainPatternCache.delete(first);
  }
  blendGrainPatternCache.set(key, c);
  return c;
}

function drawMultiStageBlur(
  src: HTMLCanvasElement,
  srcW: number,
  srcH: number,
  mid: HTMLCanvasElement,
  small: HTMLCanvasElement,
  dstCtx: CanvasRenderingContext2D,
  dstX: number,
  dstY: number,
  dstW: number,
  dstH: number,
  cropPad = 0
): void {
  const mctx = get2dCtx(mid);
  const bctx = get2dCtx(small);
  if (!mctx || !bctx) {
    dstCtx.drawImage(src, cropPad, cropPad, srcW - cropPad * 2, srcH - cropPad * 2, dstX, dstY, dstW, dstH);
    return;
  }
  const midW = mid.width;
  const midH = mid.height;
  const smW = small.width;
  const smH = small.height;
  mctx.imageSmoothingEnabled = true;
  mctx.imageSmoothingQuality = 'low';
  mctx.clearRect(0, 0, midW, midH);
  mctx.drawImage(src, 0, 0, srcW, srcH, 0, 0, midW, midH);

  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = 'low';
  bctx.clearRect(0, 0, smW, smH);
  bctx.drawImage(mid, 0, 0, midW, midH, 0, 0, smW, smH);

  mctx.clearRect(0, 0, midW, midH);
  mctx.drawImage(small, 0, 0, smW, smH, 0, 0, midW, midH);

  dstCtx.imageSmoothingEnabled = true;
  dstCtx.imageSmoothingQuality = 'low';
  if (cropPad > 0) {
    const padFrac = cropPad / Math.max(1, srcW);
    const sx = padFrac * midW;
    const sy = padFrac * midH;
    const sw = Math.max(1, midW - sx * 2);
    const sh = Math.max(1, midH - sy * 2);
    dstCtx.drawImage(mid, sx, sy, sw, sh, dstX, dstY, dstW, dstH);
  } else {
    dstCtx.drawImage(mid, 0, 0, midW, midH, dstX, dstY, dstW, dstH);
  }
}

export function repositionStrokeSession(
  session: ActiveStrokeSession,
  x: number,
  y: number,
  timestamp: number,
  resetDirty = false
): void {
  const dx = x - session.lastPoint.x;
  const dy = y - session.lastPoint.y;
  if (dx * dx + dy * dy > 0.25) {
    session.lastAngle = Math.atan2(dy, dx);
  }
  session.lastPoint = {
    ...session.lastPoint,
    x,
    y,
    timestamp,
  };
  session.lastMid = { x, y };
  session.lastRaw = { x, y };
  session.ropeX = x;
  session.ropeY = y;
  session.ropeRawX = x;
  session.ropeRawY = y;
  session.motionWindow = [{ x, y }];
  session.catmullRing = [
    {
      x,
      y,
      pressure: session.lastPoint.pressure,
      tiltMag: session.smoothedTiltMag,
      velocity: session.smoothedVelocity,
    },
  ];
  if (resetDirty) {
    session.minX = Infinity;
    session.minY = Infinity;
    session.maxX = -Infinity;
    session.maxY = -Infinity;
    session.frameMinX = Infinity;
    session.frameMinY = Infinity;
    session.frameMaxX = -Infinity;
    session.frameMaxY = -Infinity;
    session.recordedPoints = [];
  }
}

export function reseedBlendCarry(
  session: BlendSession,
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number
): void {
  const cctx = session.carryCtx ?? get2dCtx(session.carryCanvas);
  if (!cctx) return;
  const d = session.size;
  const r = d * 0.5;
  const sourceCanvas = session.sampleSourceCanvas ?? ctx.canvas;
  cctx.globalCompositeOperation = 'source-over';
  cctx.globalAlpha = 1;
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = 'low';
  cctx.clearRect(0, 0, d, d);
  const sx = clamp(Math.floor(x - r), 0, session.canvasWidth);
  const sy = clamp(Math.floor(y - r), 0, session.canvasHeight);
  const sx1 = clamp(Math.ceil(x + r), 0, session.canvasWidth);
  const sy1 = clamp(Math.ceil(y + r), 0, session.canvasHeight);
  const sw = sx1 - sx;
  const sh = sy1 - sy;
  if (sw > 0 && sh > 0) {
    cctx.drawImage(sourceCanvas, sx, sy, sw, sh, sx - (x - r), sy - (y - r), sw, sh);
  }
  session.lastX = x;
  session.lastY = y;
  session.hasCarried = true;
}

function ensureCanvasSize(
  canvas: HTMLCanvasElement | null,
  w: number,
  h: number
): HTMLCanvasElement {
  const c = canvas ?? document.createElement('canvas');
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

export function createBlendSession(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  settings: ToolSettings,
  canvasWidth: number,
  canvasHeight: number,
  symmetry: SymmetryMode,
  pointerType = 'touch',
  rawPressure = 0.5,
  sPen?: {
    pressureEnabled?: boolean;
    pressureCurve?: SPenPressureCurve;
    tiltEnabled?: boolean;
    tiltStrength?: number;
  },
  timestamp = performance.now(),
  sampleSourceCanvas?: HTMLCanvasElement | null
): BlendSession {
  const diameter = Math.max(8, Math.ceil(settings.size));
  const r = diameter * 0.5;
  const mode = settings.blendModeType ?? 'smudge';
  const pad = mode === 'soften' || mode === 'watercolor' ? clamp(Math.round(r * 0.45), 6, 48) : 0;
  const localDim = diameter + pad * 2;
  // Stronger Gaussian downscale for optical Blur, gentler wet diffusion for Water Blend
  const blurDim =
    mode === 'soften'
      ? Math.max(3, Math.min(localDim - 2, clamp(Math.round(localDim * 0.14), 3, 28)))
      : Math.max(3, Math.min(localDim - 2, clamp(Math.round(localDim * 0.24), 4, 44)));
  const midDim = Math.max(
    blurDim + 1,
    Math.min(localDim, clamp(Math.round(localDim * 0.46), 6, 88))
  );

  blendCarry = ensureCanvasSize(blendCarry, diameter, diameter);
  blendSample = ensureCanvasSize(blendSample, diameter, diameter);
  blendMask = ensureCanvasSize(blendMask, diameter, diameter);
  blendDepositMask = ensureCanvasSize(blendDepositMask, diameter, diameter);
  blendLocal = ensureCanvasSize(blendLocal, localDim, localDim);
  blendBlur = ensureCanvasSize(blendBlur, blurDim, blurDim);
  blendBlurMid = ensureCanvasSize(blendBlurMid, midDim, midDim);

  const activeSourceCanvas = sampleSourceCanvas ?? ctx.canvas;
  const activeSourceCtx =
    sampleSourceCanvas && sampleSourceCanvas !== ctx.canvas
      ? sampleSourceCanvas.getContext('2d')
      : null;

  const cctx = get2dCtx(blendCarry);
  const sctx = get2dCtx(blendSample);
  const bctx = get2dCtx(blendBlur);
  if (cctx) {
    cctx.imageSmoothingEnabled = true;
    cctx.imageSmoothingQuality = 'low';
    cctx.clearRect(0, 0, diameter, diameter);
    const sx = clamp(Math.floor(x - r), 0, canvasWidth);
    const sy = clamp(Math.floor(y - r), 0, canvasHeight);
    const sx1 = clamp(Math.ceil(x + r), 0, canvasWidth);
    const sy1 = clamp(Math.ceil(y + r), 0, canvasHeight);
    const sw = sx1 - sx;
    const sh = sy1 - sy;
    if (sw > 0 && sh > 0) {
      cctx.drawImage(activeSourceCanvas, sx, sy, sw, sh, sx - (x - r), sy - (y - r), sw, sh);
    }
  }
  if (sctx) {
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'low';
    sctx.clearRect(0, 0, diameter, diameter);
  }
  if (bctx) {
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'medium';
    bctx.clearRect(0, 0, blurDim, blurDim);
  }

  return {
    size: diameter,
    strength: clamp(settings.opacity ?? 0.65, 0.12, 0.96),
    mode,
    symmetry,
    canvasWidth,
    canvasHeight,
    lastX: x,
    lastY: y,
    lastTimestamp: timestamp,
    pointerType,
    pressureEnabled: settings.blendPressureEnabled ?? true,
    pressureSensitivity: clamp(settings.blendPressure ?? 0.65, 0, 1),
    smoothing: clamp(settings.smoothing ?? 0.35, 0, 1),
    smoothingCurve: settings.blendSmoothingCurve ?? { ...DEFAULT_BLEND_SMOOTHING_CURVE },
    smoothedPressure: clamp(rawPressure || 0.75, 0.08, 1),
    smoothedVelocity: 0,
    sPenPressureEnabled: sPen?.pressureEnabled ?? true,
    sPenPressureCurve: sPen?.pressureCurve ?? { ...DEFAULT_BLEND_SMOOTHING_CURVE },
    tiltEnabled: sPen?.tiltEnabled ?? false,
    tiltStrength: clamp(sPen?.tiltStrength ?? 0.65, 0, 1),
    carryCanvas: blendCarry,
    sampleCanvas: blendSample,
    blurCanvas: blendBlur,
    carryCtx: cctx,
    sampleCtx: sctx,
    blurCtx: bctx,
    sampleSourceCanvas: sampleSourceCanvas && sampleSourceCanvas !== ctx.canvas ? sampleSourceCanvas : null,
    sampleSourceCtx: activeSourceCtx,
    cachedMaskKey: '',
    hasCarried: true,
    minX: x - r,
    minY: y - r,
    maxX: x + r,
    maxY: y + r,
  };
}

export function applyBlendSegment(
  ctx: CanvasRenderingContext2D,
  session: BlendSession,
  x: number,
  y: number,
  alphaLock: boolean,
  rawPressure?: number,
  timestamp?: number,
  wetFactor = 0,
  tiltMag = 0
): void {
  const lerp = clamp(1 - session.smoothing * 0.68, 0.22, 1);
  const tx = session.lastX + (x - session.lastX) * lerp;
  const ty = session.lastY + (y - session.lastY) * lerp;
  const dx = tx - session.lastX;
  const dy = ty - session.lastY;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.5) return;

  const now = timestamp ?? session.lastTimestamp + 12;
  session.lastTimestamp = now;

  let p = 0.85;
  if (session.pressureEnabled) {
    const baseP =
      session.pointerType === 'pen' && session.sPenPressureEnabled && rawPressure
        ? evaluateSPenPressureCurve(normalizeSPenHardwarePressure(rawPressure), session.sPenPressureCurve)
        : rawPressure ?? 0.8;
    p = clamp(evaluateSPenPressureCurve(clamp(baseP, 0.05, 1), session.smoothingCurve), 0.06, 1);
  }
  session.smoothedPressure = session.smoothedPressure * 0.52 + p * 0.48;

  const d = session.size;
  const r = d * 0.5;
  const mode = session.mode;

  // Distinct spacing per mode — balanced for silky smoothness and 60-120fps mobile responsiveness
  const spacing =
    mode === 'stipple'
      ? Math.max(2.6, Math.min(r * 0.44, 24))
      : mode === 'grain'
      ? Math.max(2.0, Math.min(r * 0.3, 18))
      : mode === 'watercolor'
      ? Math.max(2.0, Math.min(r * 0.28, 18))
      : mode === 'soften'
      ? Math.max(2.2, Math.min(r * 0.3, 20))
      : Math.max(2.0, Math.min(r * 0.26, 18));

  const steps = Math.max(1, Math.min(20, Math.ceil(dist / spacing)));
  const cctx = session.carryCtx ?? get2dCtx(session.carryCanvas);
  const sctx = session.sampleCtx ?? get2dCtx(session.sampleCanvas);
  const mctx = blendMask ? get2dCtx(blendMask) : null;
  const dmctx = blendDepositMask ? get2dCtx(blendDepositMask) : null;
  const lctx = blendLocal ? get2dCtx(blendLocal) : null;
  if (!cctx || !sctx || !mctx) return;

  const pMix = session.pressureEnabled
    ? (1 - session.pressureSensitivity) + session.smoothedPressure * session.pressureSensitivity
    : 1;
  const wetBoost = mode === 'watercolor' ? wetFactor * 0.16 : wetFactor * 0.06;
  const tiltBoost =
    session.tiltEnabled && session.pointerType === 'pen' && tiltMag > 0.14
      ? clamp((tiltMag - 0.14) * (session.tiltStrength ?? 0.65) * 0.2, 0, 0.16)
      : 0;
  const baseStrength = clamp(session.strength * (0.34 + pMix * 0.66) + wetBoost + tiltBoost, 0.08, 0.96);
  const sourceCanvas = session.sampleSourceCanvas ?? ctx.canvas;
  const sourceCtx = session.sampleSourceCtx ?? null;
  const isMultiLayerSample = Boolean(sourceCtx && session.sampleSourceCanvas && session.sampleSourceCanvas !== ctx.canvas);

  // Normalize carry pickup rate so Smudge pulls long silky comet tails while Grain & Stipple refresh crisply
  const stepFrac = clamp(spacing / Math.max(4, r), 0.08, 0.5);
  const smudgePullKeep = clamp(0.65 + baseStrength * 0.3, 0.65, 0.94);
  const carryRefresh =
    mode === 'smudge'
      ? clamp((1 - smudgePullKeep) * (0.55 + stepFrac * 1.1), 0.045, 0.24)
      : mode === 'watercolor'
      ? clamp(0.18 + stepFrac * 0.55, 0.16, 0.42)
      : mode === 'grain'
      ? clamp(0.14 + stepFrac * 0.48, 0.14, 0.34)
      : clamp(0.24 + stepFrac * 0.55, 0.22, 0.46); // stipple

  const isNoSym = session.symmetry === 'off';
  const dirLen = Math.max(0.001, dist);
  const dirUx = dx / dirLen;
  const dirUy = dy / dirLen;
  const pad = mode === 'soften' || mode === 'watercolor' ? clamp(Math.round(r * 0.45), 6, 48) : 0;
  const localDim = d + pad * 2;
  if ((mode === 'soften' || mode === 'watercolor') && blendLocal && (blendLocal.width !== localDim || blendLocal.height !== localDim)) {
    blendLocal.width = localDim;
    blendLocal.height = localDim;
  }

  // Prepare GPU world-locked grain tile once per segment (zero per-pixel CPU loops!)
  let grainPat: CanvasPattern | null = null;
  let grainScale = 1;
  if (mode === 'grain') {
    // High-contrast dry paper tooth: deep valleys stay 0% alpha so paper grain never washes into smooth smudge
    const dryThreshold = clamp(0.58 - pMix * 0.22, 0.34, 0.62);
    const tile = getBlendGrainTile('coldPressWatercolor', 1.75, dryThreshold, 0.24, 1.0, false);
    if (tile) {
      grainPat = mctx.createPattern(tile, 'repeat');
      grainScale = clamp(0.75 + d / 165, 0.75, 2.0);
    }
  } else if (mode === 'watercolor' && dmctx) {
    // High-floor cold-press paper tooth (0.76..1.0) so watercolor grain feels organic without ever punching holes
    const tile = getBlendGrainTile('coldPressWatercolor', 1.15, 0.38, 0.78, 0.24, true);
    if (tile) {
      grainPat = dmctx.createPattern(tile, 'repeat');
      grainScale = clamp(0.9 + d / 160, 0.9, 2.0);
    }
  }

  // Helper to sample padded local region around (px, py) into blendLocal
  const sampleLocalPadded = (px: number, py: number): boolean => {
    if (!lctx || !blendLocal) return false;
    const pr = r + pad;
    const sx = clamp(Math.floor(px - pr), 0, session.canvasWidth);
    const sy = clamp(Math.floor(py - pr), 0, session.canvasHeight);
    const sx1 = clamp(Math.ceil(px + pr), 0, session.canvasWidth);
    const sy1 = clamp(Math.ceil(py + pr), 0, session.canvasHeight);
    const sw = sx1 - sx;
    const sh = sy1 - sy;
    lctx.clearRect(0, 0, localDim, localDim);
    if (sw > 0 && sh > 0) {
      lctx.imageSmoothingEnabled = true;
      lctx.imageSmoothingQuality = 'low';
      lctx.drawImage(sourceCanvas, sx, sy, sw, sh, sx - (px - pr), sy - (py - pr), sw, sh);
      return true;
    }
    return false;
  };

  // Pre-build & cache constant radial masks once per segment instead of rebuilding inside every stamp step
  const smudgeK = clamp(0.32 + baseStrength * 0.54, 0.22, 0.88);
  const blurK = clamp(0.28 + baseStrength * 0.56, 0.22, 0.84);
  const waterK = clamp(0.30 + baseStrength * 0.52, 0.24, 0.84);
  if (mode === 'smudge') {
    const kKey = `smudge:${d}:${Math.round(smudgeK * 40)}`;
    if (session.cachedMaskKey !== kKey) {
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.clearRect(0, 0, d, d);
      const grad = mctx.createRadialGradient(r, r, r * 0.08, r, r, r);
      grad.addColorStop(0, `rgba(255,255,255,${smudgeK.toFixed(3)})`);
      grad.addColorStop(0.58, `rgba(255,255,255,${(smudgeK * 0.62).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = grad;
      mctx.fillRect(0, 0, d, d);
      session.cachedMaskKey = kKey;
    }
  } else if (mode === 'soften') {
    const kKey = `soften:${d}:${Math.round(blurK * 40)}`;
    if (session.cachedMaskKey !== kKey) {
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.clearRect(0, 0, d, d);
      const grad = mctx.createRadialGradient(r, r, r * 0.04, r, r, r);
      grad.addColorStop(0, `rgba(255,255,255,${blurK.toFixed(3)})`);
      grad.addColorStop(0.52, `rgba(255,255,255,${(blurK * 0.54).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = grad;
      mctx.fillRect(0, 0, d, d);
      session.cachedMaskKey = kKey;
    }
  } else if (mode === 'watercolor' && dmctx) {
    const kKey = `watercolor:${d}:${Math.round(waterK * 40)}`;
    if (session.cachedMaskKey !== kKey) {
      // Soft, full-bodied watercolor wet brush profile (never hollow, never erases holes!)
      dmctx.globalCompositeOperation = 'source-over';
      dmctx.globalAlpha = 1;
      dmctx.clearRect(0, 0, d, d);
      const grad = dmctx.createRadialGradient(r, r, r * 0.05, r, r, r);
      grad.addColorStop(0, `rgba(255,255,255,${waterK.toFixed(3)})`);
      grad.addColorStop(0.56, `rgba(255,255,255,${(waterK * 0.82).toFixed(3)})`);
      grad.addColorStop(0.84, `rgba(255,255,255,${(waterK * 0.44).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      dmctx.fillStyle = grad;
      dmctx.fillRect(0, 0, d, d);
      session.cachedMaskKey = kKey;
    }
  } else {
    session.cachedMaskKey = '';
  }

  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'low';
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = 'low';
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'low';
  if (isMultiLayerSample && sourceCtx) {
    sourceCtx.save();
    sourceCtx.imageSmoothingEnabled = true;
    sourceCtx.imageSmoothingQuality = 'low';
  }

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const cx = session.lastX + dx * t;
    const cy = session.lastY + dy * t;
    const sampleSX = clamp(Math.floor(cx - r), 0, session.canvasWidth);
    const sampleSY = clamp(Math.floor(cy - r), 0, session.canvasHeight);
    const sampleSX1 = clamp(Math.ceil(cx + r), 0, session.canvasWidth);
    const sampleSY1 = clamp(Math.ceil(cy + r), 0, session.canvasHeight);
    const sampleSW = sampleSX1 - sampleSX;
    const sampleSH = sampleSY1 - sampleSY;

    sctx.globalCompositeOperation = 'source-over';
    sctx.globalAlpha = 1;
    sctx.clearRect(0, 0, d, d);

    if (mode !== 'smudge' && mode !== 'soften') {
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.clearRect(0, 0, d, d);
    }

    let useWaterComposite = false;

    if (mode === 'soften') {
      // ─── BLUR: True in-place optical Gaussian blur (zero sideways pigment dragging) ───
      // Uses cached radial mask + exact premultiplied lerp so hard opaque edges dissolve smoothly on both sides!
      const blurAtPoint = (px: number, py: number) => {
        sctx.globalCompositeOperation = 'source-over';
        sctx.clearRect(0, 0, d, d);
        if (sampleLocalPadded(px, py) && blendLocal && blendBlurMid) {
          drawMultiStageBlur(blendLocal, localDim, localDim, blendBlurMid, session.blurCanvas, sctx, 0, 0, d, d, pad);
        }
        sctx.globalCompositeOperation = 'destination-in';
        sctx.drawImage(blendMask!, 0, 0);
        sctx.globalCompositeOperation = 'source-over';

        if (alphaLock) {
          ctx.globalCompositeOperation = 'source-atop';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        } else if (isMultiLayerSample) {
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        } else {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.drawImage(blendMask!, px - r, py - r);
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        }

        if (isMultiLayerSample && sourceCtx) {
          sourceCtx.globalCompositeOperation = 'destination-out';
          sourceCtx.drawImage(blendMask!, px - r, py - r);
          sourceCtx.globalCompositeOperation = 'lighter';
          sourceCtx.drawImage(session.sampleCanvas, px - r, py - r);
        }

        if (px - r < session.minX) session.minX = px - r;
        if (py - r < session.minY) session.minY = py - r;
        if (px + r > session.maxX) session.maxX = px + r;
        if (py + r > session.maxY) session.maxY = py + r;
      };

      if (isNoSym) {
        blurAtPoint(cx, cy);
      } else {
        const pts = getSymmetryPoints(cx, cy, session.canvasWidth, session.canvasHeight, session.symmetry);
        for (const pt of pts) blurAtPoint(pt.x, pt.y);
      }
      continue;
    } else if (mode === 'watercolor' && dmctx && blendDepositMask) {
      // ─── WATER BLEND: Soft wet diffusion + smooth carried pigment flow (zero transparent holes!) ───
      useWaterComposite = true;

      // 1. Single fast optical diffusion pass on local paint around (cx, cy)
      if (sampleLocalPadded(cx, cy) && blendLocal && blendBlurMid) {
        drawMultiStageBlur(blendLocal, localDim, localDim, blendBlurMid, session.blurCanvas, sctx, 0, 0, d, d, pad);
      } else if (sampleSW > 0 && sampleSH > 0) {
        sctx.drawImage(
          sourceCanvas,
          sampleSX,
          sampleSY,
          sampleSW,
          sampleSH,
          sampleSX - (cx - r),
          sampleSY - (cy - r),
          sampleSW,
          sampleSH
        );
      }

      // 2. Exact premultiplied mix with carried wet pigment (62% diffused local wash + 38% wet carry)
      // Preserves full alpha on painted strokes and blooms softly across edges into transparent paper!
      const carryMix = clamp(0.32 + baseStrength * 0.16, 0.26, 0.48);
      sctx.save();
      sctx.globalCompositeOperation = 'destination-out';
      sctx.globalAlpha = carryMix;
      sctx.fillStyle = '#000000';
      sctx.fillRect(0, 0, d, d);
      sctx.globalCompositeOperation = 'lighter';
      sctx.globalAlpha = carryMix;
      sctx.drawImage(session.carryCanvas, 0, 0);
      sctx.restore();

      // 3. Build active wet mask in blendMask from cached smooth radial profile + subtle world-locked paper tooth
      mctx.globalCompositeOperation = 'source-over';
      mctx.globalAlpha = 1;
      mctx.drawImage(blendDepositMask, 0, 0);
      if (grainPat) {
        mctx.save();
        mctx.globalCompositeOperation = 'destination-in';
        mctx.translate(-(cx - r), -(cy - r));
        mctx.scale(grainScale, grainScale);
        mctx.fillStyle = grainPat;
        mctx.fillRect((cx - r) / grainScale, (cy - r) / grainScale, d / grainScale, d / grainScale);
        mctx.restore();
      }

      // 4. Mask diffused wet wash by the EXACT SAME mask used for destination-out -> exact alpha-preserving lerp!
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(blendMask!, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
    } else if (mode === 'grain') {
      // ─── GRAIN RUB: Dry paper-tooth tortillon (world-locked high-contrast cold-press ridges) ───
      const grainK = clamp(0.36 + baseStrength * 0.56, 0.28, 0.92);
      const grad = mctx.createRadialGradient(r, r, r * 0.06, r, r, r);
      grad.addColorStop(0, `rgba(255,255,255,${grainK.toFixed(3)})`);
      grad.addColorStop(0.68, `rgba(255,255,255,${(grainK * 0.68).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      mctx.fillStyle = grad;
      mctx.fillRect(0, 0, d, d);

      // Clip mask through world-locked high-contrast paper tooth (deep valleys = 0% alpha!)
      if (grainPat) {
        mctx.save();
        mctx.globalCompositeOperation = 'destination-in';
        mctx.translate(-(cx - r), -(cy - r));
        mctx.scale(grainScale, grainScale);
        mctx.fillStyle = grainPat;
        mctx.fillRect((cx - r) / grainScale, (cy - r) / grainScale, d / grainScale, d / grainScale);
        mctx.restore();
      }

      sctx.drawImage(session.carryCanvas, 0, 0);
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(blendMask!, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
    } else if (mode === 'stipple') {
      // ─── STIPPLE: Tactile dry-sponge / pointillist scatter blender ───
      // Samples a slightly offset local patch + carry and breaks it into crisp, separated multi-scale dots!
      const seed = (Math.round(now) + i * 131) | 0;
      const offAng = hashInt2D(Math.round(cx), Math.round(cy), seed + 17) * Math.PI * 2;
      const offMag = r * (0.22 + hashInt2D(Math.round(cy), Math.round(cx), seed + 37) * 0.28);
      const offX = cx - dirUx * r * 0.25 + Math.cos(offAng) * offMag;
      const offY = cy - dirUy * r * 0.25 + Math.sin(offAng) * offMag;

      // Build source sample: 55% carried pigment + 45% offset nearby pigment so colors visibly scatter/dither across seams
      sctx.drawImage(session.carryCanvas, 0, 0);
      const osx = clamp(Math.floor(offX - r), 0, session.canvasWidth);
      const osy = clamp(Math.floor(offY - r), 0, session.canvasHeight);
      const osx1 = clamp(Math.ceil(offX + r), 0, session.canvasWidth);
      const osy1 = clamp(Math.ceil(offY + r), 0, session.canvasHeight);
      const osw = osx1 - osx;
      const osh = osy1 - osy;
      if (osw > 0 && osh > 0) {
        sctx.save();
        sctx.globalCompositeOperation = 'destination-out';
        sctx.globalAlpha = 0.45;
        sctx.fillStyle = '#000000';
        sctx.fillRect(0, 0, d, d);
        sctx.globalCompositeOperation = 'lighter';
        sctx.globalAlpha = 0.45;
        sctx.drawImage(sourceCanvas, osx, osy, osw, osh, osx - (offX - r), osy - (offY - r), osw, osh);
        sctx.restore();
      }

      // Stamp crisp, well-separated stipple speckles onto blendMask across full brush radius
      const dotCount = d <= 16 ? 7 : d <= 48 ? 14 : d <= 110 ? 20 : 26;
      const dotAlpha = clamp(0.55 + baseStrength * 0.42, 0.35, 0.96);
      for (let k = 0; k < dotCount; k++) {
        const ra = hashInt2D(k * 19 + i, Math.round(cx), seed + 59);
        const rb = hashInt2D(k * 37 + i, Math.round(cy), seed + 101);
        const rc = hashInt2D(k * 11 + i, Math.round(cx + cy), seed + 157);
        const rd = hashInt2D(k * 23 + i, Math.round(cx - cy), seed + 211);
        const ang = ra * Math.PI * 2;
        const distR = Math.pow(rb, 0.58) * r * 0.92;
        const dxDot = r + Math.cos(ang) * distR;
        const dyDot = r + Math.sin(ang) * distR;
        // Crisp small-to-medium pointillist dots (never giant overlapping mush!)
        const dotR = Math.max(0.95, Math.min(9.5, r * (0.045 + rc * 0.085)));
        const falloff = 1 - (distR / Math.max(1, r)) * 0.35;
        const a = clamp(dotAlpha * falloff * (0.62 + rd * 0.38), 0.18, 0.96);
        const grad = mctx.createRadialGradient(dxDot, dyDot, dotR * 0.55, dxDot, dyDot, dotR);
        grad.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
        grad.addColorStop(0.78, `rgba(255,255,255,${(a * 0.85).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        mctx.fillStyle = grad;
        mctx.beginPath();
        mctx.arc(dxDot, dyDot, dotR, 0, Math.PI * 2);
        mctx.fill();
      }

      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(blendMask!, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
    } else {
      // ─── SMUDGE: Silky directional finger/paint push-pull using cached radial falloff mask ───
      sctx.drawImage(session.carryCanvas, 0, 0);
      sctx.globalCompositeOperation = 'destination-in';
      sctx.drawImage(blendMask!, 0, 0);
      sctx.globalCompositeOperation = 'source-over';
    }

    // Composite onto target layer canvas
    const stampAt = (px: number, py: number) => {
      if (alphaLock) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.drawImage(session.sampleCanvas, px - r, py - r);
      } else if (useWaterComposite) {
        if (isMultiLayerSample) {
          // Multi-layer wet wash: softly replaces active pixels where already painted and deposits wet bloom cleanly
          ctx.globalCompositeOperation = 'destination-out';
          ctx.drawImage(blendMask!, px - r, py - r);
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        } else {
          // Exact GPU premultiplied lerp: dst' = (1 - mask) * dst + mask * wetWash (zero holes, silky diffusion!)
          ctx.globalCompositeOperation = 'destination-out';
          ctx.drawImage(blendMask!, px - r, py - r);
          ctx.globalCompositeOperation = 'lighter';
          ctx.drawImage(session.sampleCanvas, px - r, py - r);
        }
        if (session.onWaterDeposit && (i === 1 || i % 3 === 0)) {
          session.onWaterDeposit(px, py, r, clamp(0.24 + baseStrength * 0.36, 0.18, 0.62));
        }
      } else if (isMultiLayerSample) {
        // Multi-layer sample deposit: blends cleanly onto empty or painted active layers without erasing
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(session.sampleCanvas, px - r, py - r);
      } else {
        // Exact GPU premultiplied lerp: dst' = (1 - mask) * dst + mask * src
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(blendMask!, px - r, py - r);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(session.sampleCanvas, px - r, py - r);
      }

      if (isMultiLayerSample && sourceCtx) {
        sourceCtx.globalCompositeOperation = 'destination-out';
        sourceCtx.drawImage(blendMask!, px - r, py - r);
        sourceCtx.globalCompositeOperation = 'lighter';
        sourceCtx.drawImage(session.sampleCanvas, px - r, py - r);
      }

      if (px - r < session.minX) session.minX = px - r;
      if (py - r < session.minY) session.minY = py - r;
      if (px + r > session.maxX) session.maxX = px + r;
      if (py + r > session.maxY) session.maxY = py + r;
    };

    if (isNoSym) {
      stampAt(cx, cy);
    } else {
      const pts = getSymmetryPoints(cx, cy, session.canvasWidth, session.canvasHeight, session.symmetry);
      for (const pt of pts) stampAt(pt.x, pt.y);
    }

    // Exact premultiplied lerp carry update: carry = (1 - refresh) * carry + refresh * sourceUnderBrush
    if (sampleSW > 0 && sampleSH > 0) {
      const dstX = sampleSX - (cx - r);
      const dstY = sampleSY - (cy - r);
      cctx.globalCompositeOperation = 'source-over';
      cctx.globalAlpha = 1;
      if (dstX > 0.01) cctx.clearRect(0, 0, Math.ceil(dstX), d);
      if (dstY > 0.01) cctx.clearRect(0, 0, d, Math.ceil(dstY));
      if (dstX + sampleSW < d - 0.01) cctx.clearRect(Math.floor(dstX + sampleSW), 0, d, d);
      if (dstY + sampleSH < d - 0.01) cctx.clearRect(0, Math.floor(dstY + sampleSH), d, d);

      cctx.globalCompositeOperation = 'destination-out';
      cctx.globalAlpha = carryRefresh;
      cctx.fillStyle = '#000000';
      cctx.fillRect(0, 0, d, d);
      cctx.globalCompositeOperation = 'lighter';
      cctx.globalAlpha = carryRefresh;
      cctx.drawImage(sourceCanvas, sampleSX, sampleSY, sampleSW, sampleSH, dstX, dstY, sampleSW, sampleSH);
    }
  }

  cctx.globalCompositeOperation = 'source-over';
  cctx.globalAlpha = 1;
  ctx.restore();
  if (isMultiLayerSample && sourceCtx) {
    sourceCtx.restore();
  }

  session.lastX = tx;
  session.lastY = ty;
}

export function getBlendDirtyRect(
  session: BlendSession,
  canvasWidth: number,
  canvasHeight: number
): DirtyRect | null {
  const x = clamp(Math.floor(session.minX), 0, canvasWidth);
  const y = clamp(Math.floor(session.minY), 0, canvasHeight);
  const maxX = clamp(Math.ceil(session.maxX), 0, canvasWidth);
  const maxY = clamp(Math.ceil(session.maxY), 0, canvasHeight);
  const w = maxX - x;
  const h = maxY - y;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

/* ─── Scanline Flood Fill ─── */

export function floodFillLayer(
  targetCtx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  fillHex: string,
  opacity: number,
  tolerance = 38,
  alphaLock = false
): { rect: DirtyRect; before: ImageData; after: ImageData } | null {
  const width = targetCtx.canvas.width;
  const height = targetCtx.canvas.height;
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;

  const before = targetCtx.getImageData(0, 0, width, height);
  const after = new ImageData(new Uint8ClampedArray(before.data), width, height);
  const data = after.data;
  const startIdx = (sy * width + sx) * 4;
  const sr = data[startIdx];
  const sg = data[startIdx + 1];
  const sb = data[startIdx + 2];
  const sa = data[startIdx + 3];

  const fill = hexToRgb(fillHex);
  const alphaMul = clamp(opacity, 0.01, 1);
  // Early exit if starting pixel is already identical to target fill (avoids full scan & phantom undo step)
  if (alphaLock && sa === 0) return null;
  if (
    alphaMul >= 0.995 &&
    sa === 255 &&
    sr === fill.r &&
    sg === fill.g &&
    sb === fill.b
  ) {
    return null;
  }
  const tolSq = tolerance * tolerance * 3;

  const matches = (idx: number): boolean => {
    const da = data[idx + 3] - sa;
    if (Math.abs(da) > tolerance * 2) return false;
    const dr = data[idx] - sr;
    const dg = data[idx + 1] - sg;
    const db = data[idx + 2] - sb;
    return dr * dr + dg * dg + db * db <= tolSq;
  };

  const visited = new Uint8Array(width * height);
  const stack: number[] = [sx, sy];
  let minX = sx;
  let maxX = sx;
  let minY = sy;
  let maxY = sy;

  while (stack.length > 0) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    while (x >= 0 && !visited[y * width + x] && matches((y * width + x) * 4)) x--;
    x++;
    let spanUp = false;
    let spanDown = false;
    while (x < width && !visited[y * width + x] && matches((y * width + x) * 4)) {
      const p = y * width + x;
      visited[p] = 1;
      const idx = p * 4;
      if (alphaLock && data[idx + 3] === 0) {
        // leave transparent pixels untouched when alphaLock is active
      } else {
        const destA = data[idx + 3] / 255;
        const outA = alphaLock ? destA : alphaMul + destA * (1 - alphaMul);
        if (outA > 0) {
          data[idx] = Math.round((fill.r * alphaMul + data[idx] * destA * (1 - alphaMul)) / outA);
          data[idx + 1] = Math.round((fill.g * alphaMul + data[idx + 1] * destA * (1 - alphaMul)) / outA);
          data[idx + 2] = Math.round((fill.b * alphaMul + data[idx + 2] * destA * (1 - alphaMul)) / outA);
          data[idx + 3] = Math.round(outA * 255);
        }
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (y > 0) {
        const up = (y - 1) * width + x;
        if (!spanUp && !visited[up] && matches(up * 4)) {
          stack.push(x, y - 1);
          spanUp = true;
        } else if (spanUp && (visited[up] || !matches(up * 4))) {
          spanUp = false;
        }
      }
      if (y < height - 1) {
        const dn = (y + 1) * width + x;
        if (!spanDown && !visited[dn] && matches(dn * 4)) {
          stack.push(x, y + 1);
          spanDown = true;
        } else if (spanDown && (visited[dn] || !matches(dn * 4))) {
          spanDown = false;
        }
      }
      x++;
    }
  }

  targetCtx.putImageData(after, 0, 0);
  return {
    rect: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 },
    before,
    after,
  };
}

/* ─── Footprint Preview Renderer ─── */

export function renderBrushFootprint(
  ctx: CanvasRenderingContext2D,
  _brush: BrushToolType,
  _stampStyle: BrushStampStyle,
  settings: ToolSettings,
  color: string,
  w: number,
  h: number
): void {
  ctx.clearRect(0, 0, w, h);

  const previewHex = color.toUpperCase() === '#141418' ? '#ECECF4' : color;
  const sp = settings.shaderParams ?? DEFAULT_BRUSH_SHADER_PARAMS;
  const r = Math.min(w, h) * 0.38;
  const tip = sp.tipImageDataUrl
    ? getTintedCustomTip(sp.tipImageDataUrl, previewHex)
    : sp.proceduralTipId
    ? getTintedProceduralTip(sp.proceduralTipId, previewHex)
    : null;

  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(((sp.angle ?? 0) * Math.PI) / 180);
  const roundness = clamp(sp.roundness ?? 1, 0.15, 1);
  if (roundness < 0.995) ctx.scale(1, roundness);
  ctx.globalAlpha = clamp(settings.opacity ?? 1, 0.15, 1);
  if (tip) {
    const aspect = tip.height / Math.max(1, tip.width);
    const drawW = r * 2;
    ctx.drawImage(tip, -drawW * 0.5, -drawW * aspect * 0.5, drawW, drawW * aspect);
  } else {
    drawRadialTip(ctx, r, clamp(sp.hardness ?? 0.85, 0, 1), hexToRgb(previewHex));
  }
  ctx.restore();
}
