import type {
  AirbrushNozzleMode,
  BlendSmoothingCurve,
  BlendToolMode,
  BrushFlavor,
  BrushShaderParams,
  BrushStampStyle,
  BrushToolType,
  EraserStyle,
  MultiColorMode,
  MultiColorOrientation,
  PaperTextureMode,
  PatternPlacementMode,
  SPenInputSample,
  SPenPressureCurve,
  StabilizerMode,
  SymmetryMode,
  ToolType,
  VectorPoint,
} from '../types/studio';
import { clamp, hexToRgb, rgbToHex } from './color';
import type { ProceduralTipId, SeamlessGrainId } from './brushes';

export function mapCanvasPaperToGrain(mode: PaperTextureMode): SeamlessGrainId | null {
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
  granulationDensity: number;
  wetEdgeBleedRadius: number;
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
  viewportScale?: number;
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
  ) => boolean;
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

export function smoothstep01(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

export function smoothstepRange(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  return smoothstep01((x - edge0) / (edge1 - edge0));
}

export function get2dCtx(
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

export function getSymmetryAngles(angle: number, mode: SymmetryMode): number[] {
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

export function drawMultiStageBlur(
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
