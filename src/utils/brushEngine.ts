import {
  AirbrushNozzleMode,
  BlendSmoothingCurve,
  BlendToolMode,
  BrushFlavor,
  BrushShaderParams,
  BrushStampStyle,
  BrushTipShapeId,
  BrushToolType,
  DEFAULT_BLEND_SMOOTHING_CURVE,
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
import { clamp, hexToHsv, hexToRgb, hsvToHex, rgbToHex } from './color';
import {
  DEFAULT_SPEN_CURVE,
  computeSPenTiltMetrics,
  evaluateSPenPressureCurve,
  normalizeSPenHardwarePressure,
} from './sPenUtils';
import {
  drawPathGeometricNode,
  getGeometricCanvasPattern,
  getPathGeometricStep,
  isGeometricTileTool,
  isPathGeometricTool,
} from './geometricPatterns';
import { mixKubelkaMunkHex, sampleKubelkaMunkPalette } from './kubelkaMunk';
import { HISTORY_TILE_SIZE } from './tiledHistory';
import {
  ProceduralTipId,
  SeamlessGrainId,
  getProceduralTipCanvas,
  getSeamlessGrainCanvas,
} from './proceduralTextures';
import { getExternalBrushTipCanvas } from '../assets/textures/brushTipManifest';
import { getGlobalCanvasPaperState, getPaperHeightfield } from './paperTexture';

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

export interface ActiveStrokeSession {
  tool: VectorToolType;
  stampStyle: BrushStampStyle;
  brushFlavor?: BrushFlavor;
  eraserStyle: EraserStyle;
  color: string;
  activeColor: string; // dynamically blended color for wet Oil brush
  size: number;
  opacity: number;
  taper: number; // 0 - 1
  thinness: number; // 0 - 1
  streamline: number; // 0 - 1
  ropeStabilization: number; // 0 - 1 pull-string stabilization strength
  stabilizerMode: StabilizerMode; // 'constant' | 'fast-strokes'
  ropeScreenPx: number; // 0 - 72 CSS px visual & physical rope length
  ropeRadius: number; // canvas-space pull-string radius
  ropeX: number; // current rope nib anchor X in canvas space
  ropeY: number; // current rope nib anchor Y in canvas space
  ropeRawX: number; // latest pointer X in canvas space
  ropeRawY: number; // latest pointer Y in canvas space
  ropePulled: boolean; // whether pointer has pulled the rope taut at least once
  smoothing: number; // 0 - 1
  motionFiltering: number; // 0 - 1 global tremor low-pass filter
  motionWindow: { x: number; y: number }[];
  nozzleSpread: number; // 0.1 - 1
  nozzleMode: AirbrushNozzleMode;
  scatterRandomness: number; // 0 - 1
  colorRandomness: number; // 0 - 1
  bristleSpread: number; // 0 - 1 pressure-responsive bristle fanning/splay
  wetness: number; // 0 - 1 dry brush (0) to wet paint mixing & pooling (1)
  mixSpeed: number; // 0 - 1 how quickly colors mix together on canvas
  mixDryPaint: boolean; // whether brush can also pick up and blend dried paint on the active layer
  pigmentMixing: boolean; // Kubelka-Munk physically-based spectral pigment mixing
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
  catmullRing: CatmullRomNode[]; // rolling 4-node buffer for centripetal cubic Catmull-Rom (alpha=0.5)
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
  // Samsung S Pen / Stylus Dynamics (Pressure Curve, Tilt Shading, Azimuth & Barrel Twist)
  sPenPressureEnabled: boolean;
  sPenPressureOpacity: number;
  sPenPressureCurve: SPenPressureCurve;
  sPenTiltEnabled: boolean;
  sPenTiltStrength: number;
  sPenAzimuthEnabled: boolean;
  smoothedTiltMag: number; // 0..1 smoothed tilt shading magnitude
  tiltAzimuthRad: number; // radians compass direction of S Pen barrel
  barrelTwistRad: number; // radians longitudinal barrel roll
  // Arc-length locked spacing & anchor tracking for interlocking geometric path brushes
  nextGeoDist: number;
  geoNodeCount: number;
  lastGeoAnchors: { x: number; y: number }[] | null;
  // Arc-length locked spacing & per-stroke repetition cap for discrete object/motif stamps
  nextStampDist: number;
  strokeStampCount: number;
  // Geometric pattern placement (Follow Stroke, Flow Curve, Fixed Grid) + custom scale & angle
  patternPlacement: PatternPlacementMode;
  patternScale: number;
  patternAngleRad: number;
  // Phase 4: Exposed Brush Studio Shader & Custom .ABR Tip Parameters
  shaderParams?: BrushShaderParams;
  // Tactile grain UV offset jitter (randomized per stroke when grainOffsetJitter > 0)
  grainOffsetX: number;
  grainOffsetY: number;
  nextDualDist: number;
  patternOrigin: { x: number; y: number };
  patternAngleLocked: boolean;
  patternLockedAngleRad: number;
  geoPatternHasPainted: boolean;
  flowSmoothedAngle: number | null;
  lastFlowEdges:
    | { lx: number; ly: number; rx: number; ry: number; nx: number; ny: number }[]
    | null;
}

export interface BlendSession {
  size: number;
  strength: number; // 0.12 - 0.94
  mode: BlendToolMode;
  symmetry: SymmetryMode;
  canvasWidth: number;
  canvasHeight: number;
  lastX: number;
  lastY: number;
  lastTimestamp: number;
  pointerType: string;
  pressureEnabled: boolean; // master toggle for pressure modulation on Smudge/Blend
  pressureSensitivity: number; // 0..1 how strongly pressure modulates delicacy vs smear depth
  smoothing: number; // 0..1 stroke path & pressure transition smoothing
  smoothingCurve: BlendSmoothingCurve; // cubic Bezier falloff & transition curve
  smoothedPressure: number; // 0.08..1
  smoothedVelocity: number;
  sPenPressureEnabled: boolean;
  sPenPressureCurve: SPenPressureCurve;
  carryCanvas: HTMLCanvasElement;
  sampleCanvas: HTMLCanvasElement;
  blurCanvas: HTMLCanvasElement;
  hasCarried: boolean;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function nextRand(session: ActiveStrokeSession): number {
  let x = session.rngState | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  session.rngState = x;
  return (x >>> 0) / 4294967296;
}

function paperTooth(x: number, y: number, freq = 0.28): number {
  const gx = Math.floor(x * freq);
  const gy = Math.floor(y * freq);
  let h = (gx * 374761393 + gy * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  const coarse = ((h >>> 0) % 1000) / 1000;

  const fx = Math.floor(x * freq * 2.3);
  const fy = Math.floor(y * freq * 2.3);
  let h2 = (fx * 1103515245 + fy * 12345) | 0;
  h2 = (h2 ^ (h2 >>> 11)) * 2246822519;
  const fine = ((h2 >>> 0) % 1000) / 1000;

  return coarse * 0.65 + fine * 0.35;
}

// ---------------------------------------------------------------------------
// Authentic Cold-Press Cotton-Rag Watercolor Pigment Granulation Cache
// Precomputes a seamless 256×256 multi-octave cotton paper heightfield once,
// caches color-independent wet granulation masks (max 11 buckets) plus
// soft radial dab envelope sprites so color mixing never triggers CPU rebuilds.
// ---------------------------------------------------------------------------
const WATERCOLOR_TILE_SIZE = 256;
const WATERCOLOR_SPRITE_SIZE = 96;
let coldPressHeightField: Float32Array | null = null;
let coldPressReliefField: Float32Array | null = null;
const watercolorWetMaskTileCache = new Map<number, HTMLCanvasElement>();
const watercolorWetMaskPatternCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<number, CanvasPattern>
>();
const watercolorEnvelopeCache = new Map<string, HTMLCanvasElement>();
let watercolorDabScratch: HTMLCanvasElement | null = null;
let watercolorDabCtx: CanvasRenderingContext2D | null = null;
let watercolorGrainMatrix: DOMMatrix | null = null;

function wcHash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function wcValueNoise2d(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const mask = period - 1;
  const x0 = xi & mask;
  const y0 = yi & mask;
  const x1 = (x0 + 1) & mask;
  const y1 = (y0 + 1) & mask;
  const a = wcHash2d(x0, y0);
  const b = wcHash2d(x1, y0);
  const c = wcHash2d(x0, y1);
  const d = wcHash2d(x1, y1);
  const top = a + (b - a) * u;
  const bot = c + (d - c) * u;
  return top + (bot - top) * v;
}

function ensureColdPressField(): { height: Float32Array; relief: Float32Array } {
  if (coldPressHeightField && coldPressReliefField) {
    return { height: coldPressHeightField, relief: coldPressReliefField };
  }
  const size = WATERCOLOR_TILE_SIZE;
  const height = new Float32Array(size * size);
  const relief = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const coarse = wcValueNoise2d(x / 16, y / 16, 16);
      const medium = wcValueNoise2d(x / 8, y / 8, 32);
      const fine = wcValueNoise2d(x / 4, y / 4, 64);
      const micro = wcValueNoise2d(x / 2, y / 2, 128);
      height[y * size + x] = coarse * 0.38 + medium * 0.32 + fine * 0.2 + micro * 0.1;
    }
  }
  for (let y = 0; y < size; y++) {
    const y2 = (y + 2) & (size - 1);
    for (let x = 0; x < size; x++) {
      const x2 = (x + 2) & (size - 1);
      relief[y * size + x] = (height[y * size + x] - height[y2 * size + x2]) * 2.4;
    }
  }

  coldPressHeightField = height;
  coldPressReliefField = relief;
  return { height, relief };
}

function getWatercolorDabBuffer(bufSize: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (!watercolorDabScratch) {
    watercolorDabScratch = document.createElement('canvas');
    watercolorDabScratch.width = 112;
    watercolorDabScratch.height = 112;
    watercolorDabCtx = watercolorDabScratch.getContext('2d');
  }
  if (!watercolorDabCtx) return null;
  if (watercolorDabScratch.width < bufSize || watercolorDabScratch.height < bufSize) {
    watercolorDabScratch.width = Math.max(112, bufSize);
    watercolorDabScratch.height = Math.max(112, bufSize);
  }
  return { canvas: watercolorDabScratch, ctx: watercolorDabCtx };
}

/**
 * Returns a pre-rendered 96×96 soft radial alpha sprite for watercolor dabs,
 * eliminating per-dab createRadialGradient allocations and vector fill calls.
 */
function getWatercolorEnvelopeSprite(
  kind: 'coarse' | 'flat' | 'bloom' | 'classic' | 'lobe',
  wetBucket = 8
): HTMLCanvasElement | null {
  const key = kind === 'classic' ? `classic:${wetBucket}` : kind;
  const cached = watercolorEnvelopeCache.get(key);
  if (cached) return cached;

  const size = WATERCOLOR_SPRITE_SIZE;
  const half = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const gctx = c.getContext('2d');
  if (!gctx) return null;

  const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
  if (kind === 'coarse') {
    grad.addColorStop(0, 'rgba(0,0,0,0.78)');
    grad.addColorStop(0.38, 'rgba(0,0,0,0.62)');
    grad.addColorStop(0.68, 'rgba(0,0,0,0.28)');
    grad.addColorStop(0.88, 'rgba(0,0,0,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  } else if (kind === 'flat') {
    grad.addColorStop(0, 'rgba(0,0,0,0.92)');
    grad.addColorStop(0.56, 'rgba(0,0,0,0.82)');
    grad.addColorStop(0.78, 'rgba(0,0,0,0.38)');
    grad.addColorStop(0.92, 'rgba(0,0,0,0.1)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  } else if (kind === 'bloom') {
    grad.addColorStop(0, 'rgba(0,0,0,0.52)');
    grad.addColorStop(0.46, 'rgba(0,0,0,0.62)');
    grad.addColorStop(0.68, 'rgba(0,0,0,0.86)');
    grad.addColorStop(0.8, 'rgba(0,0,0,0.56)');
    grad.addColorStop(0.92, 'rgba(0,0,0,0.14)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  } else if (kind === 'lobe') {
    grad.addColorStop(0, 'rgba(0,0,0,0.26)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  } else {
    const wNorm = wetBucket / 10;
    const bleedFrac = clamp(0.32 + wNorm * 0.28, 0.24, 0.6);
    const coreFrac = 1 - bleedFrac;
    grad.addColorStop(0, 'rgba(0,0,0,0.94)');
    grad.addColorStop(coreFrac * 0.62, 'rgba(0,0,0,0.88)');
    grad.addColorStop(coreFrac, 'rgba(0,0,0,0.68)');
    grad.addColorStop(coreFrac + bleedFrac * 0.36, 'rgba(0,0,0,0.32)');
    grad.addColorStop(coreFrac + bleedFrac * 0.72, 'rgba(0,0,0,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  }

  gctx.fillStyle = grad;
  gctx.beginPath();
  gctx.arc(half, half, half, 0, Math.PI * 2);
  gctx.fill();

  watercolorEnvelopeCache.set(key, c);
  return c;
}

/**
 * Color-independent cold-press cotton-rag granulation mask pattern (at most 11 tiles total),
 * preventing expensive 256×256 CPU tile rebuilds when Kubelka-Munk mixes pigment colors.
 */
function getWatercolorWetGrainPattern(
  targetCtx: CanvasRenderingContext2D,
  wet: number
): CanvasPattern | null {
  const wetBucket = Math.round(clamp(wet, 0, 1) * 10);

  let ctxMap = watercolorWetMaskPatternCache.get(targetCtx);
  if (!ctxMap) {
    ctxMap = new Map<number, CanvasPattern>();
    watercolorWetMaskPatternCache.set(targetCtx, ctxMap);
  }
  const existingPattern = ctxMap.get(wetBucket);
  if (existingPattern) return existingPattern;

  let tile = watercolorWetMaskTileCache.get(wetBucket);
  if (!tile) {
    const size = WATERCOLOR_TILE_SIZE;
    tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    const tctx = tile.getContext('2d');
    if (!tctx) return null;

    const { height, relief } = ensureColdPressField();
    const img = tctx.createImageData(size, size);
    const data = img.data;
    const wNorm = wetBucket / 10;
    const dry = clamp(1 - wNorm / 0.34, 0, 1);

    for (let i = 0; i < size * size; i++) {
      const valley = 1 - height[i];
      const rel = relief[i];
      let alpha: number;
      if (dry > 0.01) {
        const thresh = dry * 0.56;
        const t = clamp((valley - thresh) / Math.max(0.16, 1 - thresh), 0, 1);
        alpha = Math.round(t * t * (3 - 2 * t) * 255);
      } else {
        const aNorm = clamp(0.56 + valley * 0.44 + rel * 0.12, 0.44, 1.0);
        alpha = Math.round(aNorm * 255);
      }

      const idx = i * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = alpha;
    }

    tctx.putImageData(img, 0, 0);
    watercolorWetMaskTileCache.set(wetBucket, tile);
  }

  const pattern = targetCtx.createPattern(tile, 'repeat');
  if (!pattern) return null;
  ctxMap.set(wetBucket, pattern);
  return pattern;
}

// ---------------------------------------------------------------------------
// Paper Permeability Fields (for Anisotropic Watercolor Capillary Diffusion)
// & World-Locked Dry-Media Tooth Pattern Cache (Pencil, Crayon, Charcoal, Pastel)
// ---------------------------------------------------------------------------
const paperPermeabilityCache = new Map<PaperTextureMode, Float32Array>();
let watercolorGrainMaskTile: HTMLCanvasElement | null = null;
const watercolorGrainMaskPatternCache = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

type DryMediaKind = 'pencil' | 'pencilRough' | 'crayon' | 'crayonCrumb' | 'charcoal' | 'pastel' | 'oilPastel' | 'gouacheDry';
const dryMediaTileCache = new Map<string, HTMLCanvasElement>();
const dryMediaPatternCache = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern>>();

function getPaperPermeabilityField(mode: PaperTextureMode): Float32Array {
  const cached = paperPermeabilityCache.get(mode);
  if (cached) return cached;

  const size = WATERCOLOR_TILE_SIZE;
  const field = new Float32Array(size * size);
  const { height } = ensureColdPressField();

  if (mode === 'cold-press' || mode === 'hot-press' || mode === 'rough-watercolor' || mode === 'smooth') {
    // Deep cotton-rag valleys wick water rapidly; raised peaks resist flow
    const contrast =
      mode === 'rough-watercolor'
        ? 1.28
        : mode === 'cold-press'
        ? 1.0
        : mode === 'hot-press'
        ? 0.78
        : 0.62;
    for (let i = 0; i < size * size; i++) {
      const valley = 1 - height[i];
      field[i] = clamp(0.24 + (0.18 + valley * 0.82 - 0.5) * contrast + 0.5 * (1 - contrast), 0.1, 1.0);
    }
  } else if (mode === 'sketch') {
    // Laid fibrous drawing pad: subtle horizontal cellulose wicking channels
    for (let y = 0; y < size; y++) {
      const laid = Math.sin((y / size) * Math.PI * 64) * 0.14;
      for (let x = 0; x < size; x++) {
        const fiber = wcValueNoise2d(x / 16, y / 4, 16);
        const fine = wcValueNoise2d(x / 4, y / 4, 64);
        field[y * size + x] = clamp(0.28 + fiber * 0.44 + fine * 0.28 + laid, 0.14, 1.0);
      }
    }
  } else if (mode === 'laid-charcoal') {
    // Laid charcoal paper: tightly spaced horizontal laid ribs crossed by subtle vertical chain lines
    for (let y = 0; y < size; y++) {
      const laidRib = Math.sin((y / size) * Math.PI * 96);
      const ribValley = 0.5 - 0.5 * laidRib;
      for (let x = 0; x < size; x++) {
        const chainRaw = Math.abs(Math.sin((x / size) * Math.PI * 10));
        const chainLine = chainRaw < 0.14 ? 1 - chainRaw / 0.14 : 0;
        const fiber = wcValueNoise2d(x / 12, y / 4, 24);
        const fine = wcValueNoise2d(x / 4, y / 4, 64);
        field[y * size + x] = clamp(
          0.2 + ribValley * 0.42 + chainLine * 0.24 + fiber * 0.18 + fine * 0.1,
          0.12,
          1.0
        );
      }
    }
  } else {
    // Woven linen canvas-weave: pigment wicks along warp/weft thread crevices
    const period = 8;
    for (let y = 0; y < size; y++) {
      const wy = (y % period) / period;
      const weft = Math.sin(wy * Math.PI);
      for (let x = 0; x < size; x++) {
        const wx = (x % period) / period;
        const warp = Math.sin(wx * Math.PI);
        const checker = ((x >> 3) + (y >> 3)) % 2 === 0;
        const ridge = checker ? warp * 0.7 + weft * 0.3 : weft * 0.7 + warp * 0.3;
        const crevice = 1 - ridge;
        const slub = wcValueNoise2d(x / 16, y / 16, 16) * 0.22;
        field[y * size + x] = clamp(0.18 + crevice * 0.72 + slub, 0.12, 1.0);
      }
    }
  }

  paperPermeabilityCache.set(mode, field);
  return field;
}

function getWatercolorGrainMaskPattern(targetCtx: CanvasRenderingContext2D): CanvasPattern | null {
  const existing = watercolorGrainMaskPatternCache.get(targetCtx);
  if (existing) return existing;

  if (!watercolorGrainMaskTile) {
    const size = WATERCOLOR_TILE_SIZE;
    const tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    const tctx = tile.getContext('2d');
    if (!tctx) return null;
    const { height, relief } = ensureColdPressField();
    const img = tctx.createImageData(size, size);
    const data = img.data;
    for (let i = 0; i < size * size; i++) {
      const valley = 1 - height[i];
      const aNorm = clamp(0.56 + valley * 0.44 + relief[i] * 0.12, 0.42, 1.0);
      const idx = i * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(aNorm * 255);
    }
    tctx.putImageData(img, 0, 0);
    watercolorGrainMaskTile = tile;
  }

  const pattern = targetCtx.createPattern(watercolorGrainMaskTile, 'repeat');
  if (pattern) {
    watercolorGrainMaskPatternCache.set(targetCtx, pattern);
  }
  return pattern;
}

function getDryMediaGrainPattern(
  targetCtx: CanvasRenderingContext2D,
  kind: DryMediaKind,
  pressureBucket: number
): CanvasPattern | null {
  const pBucket = clamp(Math.round(pressureBucket), 0, 4);
  const key = `${kind}:${pBucket}`;

  let ctxMap = dryMediaPatternCache.get(targetCtx);
  if (!ctxMap) {
    ctxMap = new Map<string, CanvasPattern>();
    dryMediaPatternCache.set(targetCtx, ctxMap);
  }
  const cachedPattern = ctxMap.get(key);
  if (cachedPattern) return cachedPattern;

  let tile = dryMediaTileCache.get(key);
  if (!tile) {
    if (dryMediaTileCache.size >= 48) {
      const oldest = dryMediaTileCache.keys().next().value;
      if (oldest !== undefined) dryMediaTileCache.delete(oldest);
    }
    const size = WATERCOLOR_TILE_SIZE;
    tile = document.createElement('canvas');
    tile.width = size;
    tile.height = size;
    const tctx = tile.getContext('2d');
    if (!tctx) return null;

    const { height, relief } = ensureColdPressField();
    const img = tctx.createImageData(size, size);
    const data = img.data;
    const pNorm = pBucket / 4; // 0 (light touch) .. 1 (heavy press)

    for (let y = 0; y < size; y++) {
      const laid = Math.sin((y / size) * Math.PI * 64) * 0.08;
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const h = height[i]; // 1 = paper peak (dry media catches raised peaks!)
        const rel = relief[i];
        let aNorm = 1;
        let toneMul = 1;

        if (kind === 'pencil' || kind === 'pencilRough') {
          const fine = wcValueNoise2d(x / 2, y / 2, 128);
          const med = wcValueNoise2d(x / 4, y / 4, 64);
          const tooth =
            kind === 'pencilRough'
              ? h * 0.45 + med * 0.32 + fine * 0.23 + laid
              : fine * 0.48 + med * 0.32 + h * 0.2 + laid;
          const thresh = (kind === 'pencilRough' ? 0.56 : 0.48) - pNorm * 0.34;
          const t = clamp((tooth - thresh) / Math.max(0.22, 1 - thresh), 0, 1);
          aNorm = t * t * (3 - 2 * t) * (0.72 + pNorm * 0.28);
          toneMul = clamp(0.94 + rel * 0.1 + (tooth - 0.5) * 0.1, 0.84, 1.0);
        } else if (kind === 'crayon' || kind === 'crayonCrumb') {
          const coarse = wcValueNoise2d(x / 8, y / 8, 32);
          const med = wcValueNoise2d(x / 4, y / 4, 64);
          const tooth = h * 0.55 + coarse * 0.28 + med * 0.17;
          const thresh = (kind === 'crayonCrumb' ? 0.58 : 0.5) - pNorm * 0.32;
          const t = clamp((tooth - thresh) / 0.22, 0, 1);
          aNorm = t * t * (3 - 2 * t);
          toneMul = clamp(0.96 + rel * 0.16, 0.84, 1.0);
        } else if (kind === 'charcoal') {
          const med = wcValueNoise2d(x / 4, y / 4, 64);
          const fine = wcHash2d(x, y);
          const tooth = h * 0.44 + med * 0.36 + fine * 0.2;
          const thresh = 0.5 - pNorm * 0.34;
          const t = clamp((tooth - thresh) / 0.32, 0, 1);
          aNorm = Math.pow(t, 0.85) * (0.76 + pNorm * 0.24);
          toneMul = clamp(0.9 + rel * 0.14, 0.78, 1.0);
        } else if (kind === 'pastel' || kind === 'oilPastel') {
          const med = wcValueNoise2d(x / 4, y / 4, 64);
          const tooth = h * 0.52 + med * 0.34 + wcValueNoise2d(x / 2, y / 2, 128) * 0.14;
          const thresh = (kind === 'oilPastel' ? 0.34 : 0.44) - pNorm * 0.28;
          const t = clamp((tooth - thresh) / (kind === 'oilPastel' ? 0.24 : 0.34), 0, 1);
          aNorm = t * t * (3 - 2 * t);
          toneMul = clamp(0.98 + rel * (kind === 'oilPastel' ? 0.18 : 0.14), 0.85, 1.0);
        } else {
          // gouacheDry: crisp dry-brush paper tooth skip across raised canvas/cold-press peaks
          const med = wcValueNoise2d(x / 4, y / 4, 64);
          const tooth = h * 0.58 + med * 0.42;
          const thresh = 0.52 - pNorm * 0.3;
          const t = clamp((tooth - thresh) / 0.2, 0, 1);
          aNorm = t * t * (3 - 2 * t);
          toneMul = clamp(0.98 + rel * 0.12, 0.88, 1.0);
        }

        const idx = i * 4;
        data[idx] = 255;
        data[idx + 1] = 255;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(clamp(aNorm * toneMul, 0, 1) * 255);
      }
    }

    tctx.putImageData(img, 0, 0);
    dryMediaTileCache.set(key, tile);
  }

  const pattern = targetCtx.createPattern(tile, 'repeat');
  if (!pattern) return null;
  if (ctxMap.size >= 48) {
    const oldest = ctxMap.keys().next().value;
    if (oldest !== undefined) ctxMap.delete(oldest);
  }
  ctxMap.set(key, pattern);
  return pattern;
}

const DRY_MEDIA_SPRITE_SIZE = 96;
const dryMediaRadialSpriteCache = new Map<number, HTMLCanvasElement>();
const dryMediaSquareSpriteCache = new Map<number, HTMLCanvasElement>();

function getDryMediaEnvelopeSprite(
  shape: 'ellipse' | 'square',
  edgeSoftness: number
): HTMLCanvasElement | null {
  const softBucket = clamp(Math.round(clamp(edgeSoftness, 0.04, 0.96) * 20), 1, 19);
  const cache = shape === 'square' ? dryMediaSquareSpriteCache : dryMediaRadialSpriteCache;
  const cached = cache.get(softBucket);
  if (cached) return cached;

  const size = DRY_MEDIA_SPRITE_SIZE;
  const half = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const gctx = c.getContext('2d');
  if (!gctx) return null;

  const normSoft = softBucket / 20;
  if (shape === 'square') {
    const scalePad = 1 + normSoft * 0.14;
    const outerHalf = half - 1;
    const innerHalf = outerHalf * (0.92 / scalePad);
    const cornerR = Math.max(2, innerHalf * 0.16);
    gctx.fillStyle = 'rgba(255,255,255,0.45)';
    gctx.beginPath();
    gctx.roundRect(half - outerHalf, half - outerHalf, outerHalf * 2, outerHalf * 2, cornerR * 1.4);
    gctx.fill();
    gctx.fillStyle = 'rgba(255,255,255,0.96)';
    gctx.beginPath();
    gctx.roundRect(half - innerHalf, half - innerHalf, innerHalf * 2, innerHalf * 2, cornerR);
    gctx.fill();
  } else {
    const innerStop = clamp(1 - normSoft, 0.06, 0.94);
    const grad = gctx.createRadialGradient(half, half, half * innerStop * 0.45, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(innerStop, 'rgba(255,255,255,0.88)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    gctx.fillStyle = grad;
    gctx.beginPath();
    gctx.arc(half, half, half, 0, Math.PI * 2);
    gctx.fill();
  }

  cache.set(softBucket, c);
  return c;
}

type UnitRadialKind = 'brush' | 'softEraser' | 'pencilFlat';
const unitRadialMaskCache = new Map<UnitRadialKind, HTMLCanvasElement>();
let unitRadialTintCanvas: HTMLCanvasElement | null = null;
let unitRadialTintCtx: CanvasRenderingContext2D | null = null;
let lastUnitRadialTintKey = '';

function getUnitRadialMask(kind: UnitRadialKind): HTMLCanvasElement | null {
  const cached = unitRadialMaskCache.get(kind);
  if (cached) return cached;

  const size = DRY_MEDIA_SPRITE_SIZE;
  const half = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const gctx = c.getContext('2d');
  if (!gctx) return null;

  let grad: CanvasGradient;
  if (kind === 'brush') {
    grad = gctx.createRadialGradient(half, half, half * 0.56, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,0.94)');
    grad.addColorStop(0.74, 'rgba(255,255,255,0.84)');
    grad.addColorStop(0.92, 'rgba(255,255,255,0.34)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
  } else if (kind === 'softEraser') {
    grad = gctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.42, 'rgba(0,0,0,0.52)');
    grad.addColorStop(0.76, 'rgba(0,0,0,0.14)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
  } else {
    grad = gctx.createRadialGradient(half, half, half * 0.08, half, half, half);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.52, 'rgba(255,255,255,0.52)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
  }

  gctx.fillStyle = grad;
  gctx.beginPath();
  gctx.arc(half, half, half, 0, Math.PI * 2);
  gctx.fill();

  unitRadialMaskCache.set(kind, c);
  return c;
}

function getTintedUnitRadialSprite(
  kind: UnitRadialKind,
  rgb: { r: number; g: number; b: number }
): HTMLCanvasElement | null {
  const mask = getUnitRadialMask(kind);
  if (!mask) return null;
  if (kind === 'softEraser') return mask;

  const key = `${kind}:${rgb.r},${rgb.g},${rgb.b}`;
  if (unitRadialTintCanvas && lastUnitRadialTintKey === key) {
    return unitRadialTintCanvas;
  }

  const size = DRY_MEDIA_SPRITE_SIZE;
  if (!unitRadialTintCanvas) {
    unitRadialTintCanvas = document.createElement('canvas');
    unitRadialTintCanvas.width = size;
    unitRadialTintCanvas.height = size;
    unitRadialTintCtx = unitRadialTintCanvas.getContext('2d');
  }
  const tctx = unitRadialTintCtx;
  if (!tctx) return null;

  tctx.globalCompositeOperation = 'source-over';
  tctx.globalAlpha = 1;
  tctx.clearRect(0, 0, size, size);
  tctx.drawImage(mask, 0, 0);
  tctx.globalCompositeOperation = 'source-in';
  tctx.fillStyle = `rgb(${rgb.r},${rgb.g},${rgb.b})`;
  tctx.fillRect(0, 0, size, size);
  tctx.globalCompositeOperation = 'source-over';
  lastUnitRadialTintKey = key;
  return unitRadialTintCanvas;
}

/**
 * Stamps a soft elliptical or chamfered dab masked by a world-coordinate-locked
 * white-RGB dry-media grain pattern and tinted via `source-in`, eliminating
 * per-dab gradient allocations and color-keyed tile rebuilds.
 */
function stampWorldTexturedDab(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotRad: number,
  edgeSoftness: number,
  rgb: { r: number; g: number; b: number },
  kind: DryMediaKind,
  pressureBucket: number,
  flowAlpha: number,
  shape: 'ellipse' | 'square' = 'ellipse'
): void {
  const safeRx = Math.max(0.45, rx);
  const safeRy = Math.max(0.45, ry);
  const maxR = Math.max(safeRx, safeRy);
  if (maxR < 0.35 || flowAlpha <= 0.002) return;

  const drawRx = shape === 'square' ? safeRx * (1 + clamp(edgeSoftness, 0.04, 0.96) * 0.14) : safeRx;
  const drawRy = shape === 'square' ? safeRy * (1 + clamp(edgeSoftness, 0.04, 0.96) * 0.14) : safeRy;
  const absCos = Math.abs(Math.cos(rotRad));
  const absSin = Math.abs(Math.sin(rotRad));
  const boundHalfX = shape === 'square' ? absCos * drawRx + absSin * drawRy : Math.hypot(drawRx * absCos, drawRy * absSin);
  const boundHalfY = shape === 'square' ? absSin * drawRx + absCos * drawRy : Math.hypot(drawRx * absSin, drawRy * absCos);
  const maxScratch = 512;
  const rawW = Math.max(8, Math.ceil(boundHalfX * 2) + 4);
  const rawH = Math.max(8, Math.ceil(boundHalfY * 2) + 4);
  const rawMax = Math.max(rawW, rawH);
  const dabScale = rawMax > maxScratch ? maxScratch / rawMax : 1;
  const bufW = Math.max(8, Math.min(maxScratch, Math.ceil(rawW * dabScale)));
  const bufH = Math.max(8, Math.min(maxScratch, Math.ceil(rawH * dabScale)));
  const dstW = bufW / dabScale;
  const dstH = bufH / dabScale;
  const ox = Math.floor(cx - dstW * 0.5);
  const oy = Math.floor(cy - dstH * 0.5);
  const localCx = (cx - ox) * dabScale;
  const localCy = (cy - oy) * dabScale;

  const dab = getWatercolorDabBuffer(Math.max(bufW, bufH));
  const sprite = getDryMediaEnvelopeSprite(shape, edgeSoftness);
  if (!dab || !sprite) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotRad);
    ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${clamp(flowAlpha, 0, 1)})`;
    ctx.beginPath();
    if (shape === 'square') {
      ctx.roundRect(-safeRx, -safeRy, safeRx * 2, safeRy * 2, Math.max(1.5, Math.min(safeRx, safeRy) * 0.18));
    } else {
      ctx.ellipse(0, 0, safeRx, safeRy, 0, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
    return;
  }

  const dctx = dab.ctx;
  dctx.setTransform(1, 0, 0, 1, 0, 0);
  dctx.clearRect(0, 0, bufW, bufH);
  dctx.globalCompositeOperation = 'source-over';
  dctx.globalAlpha = 1;

  // 1. Draw cached soft radial or chamfered sprite sized tightly to the dab bounds (scaled for >256px radii)
  dctx.save();
  dctx.translate(localCx, localCy);
  dctx.rotate(rotRad);
  dctx.drawImage(
    sprite,
    -drawRx * dabScale,
    -drawRy * dabScale,
    drawRx * 2 * dabScale,
    drawRy * 2 * dabScale
  );
  dctx.restore();

  // 2. Mask with color-independent world-locked white-RGB paper-tooth pattern
  const pattern = getDryMediaGrainPattern(dctx, kind, pressureBucket);
  if (pattern) {
    dctx.save();
    dctx.globalCompositeOperation = 'source-in';
    if (dabScale < 1) {
      dctx.scale(dabScale, dabScale);
    }
    dctx.translate(-ox, -oy);
    dctx.fillStyle = pattern;
    dctx.fillRect(ox, oy, dstW, dstH);
    dctx.restore();
  }

  // 3. Tint masked dab in one fill pass via source-in
  dctx.save();
  dctx.globalCompositeOperation = 'source-in';
  dctx.fillStyle = `rgb(${rgb.r},${rgb.g},${rgb.b})`;
  dctx.fillRect(0, 0, bufW, bufH);
  dctx.restore();

  // 4. Blit pixel-aligned textured dab into stroke canvas
  ctx.save();
  ctx.globalAlpha *= clamp(flowAlpha, 0, 1);
  ctx.drawImage(dab.canvas, 0, 0, bufW, bufH, ox, oy, dstW, dstH);
  ctx.restore();
}

// Reusable scratch canvases & typed-array buffers for fast watercolor diffusion
let wcDiffWorkCanvas: HTMLCanvasElement | null = null;
let wcDiffStrokeCanvas: HTMLCanvasElement | null = null;
let wcDiffCap = 0;
let wcBufPrA = new Float32Array(0);
let wcBufPgA = new Float32Array(0);
let wcBufPbA = new Float32Array(0);
let wcBufPaA = new Float32Array(0);
let wcBufPrB = new Float32Array(0);
let wcBufPgB = new Float32Array(0);
let wcBufPbB = new Float32Array(0);
let wcBufPaB = new Float32Array(0);
let wcBufOrigAlpha = new Float32Array(0);
let wcBufWetMap = new Float32Array(0);
let wcBufWetDilated = new Float32Array(0);
let wcBufPermMap = new Float32Array(0);

function ensureWcDiffCapacity(count: number): void {
  if (count <= wcDiffCap) return;
  wcDiffCap = count;
  wcBufPrA = new Float32Array(count);
  wcBufPgA = new Float32Array(count);
  wcBufPbA = new Float32Array(count);
  wcBufPaA = new Float32Array(count);
  wcBufPrB = new Float32Array(count);
  wcBufPgB = new Float32Array(count);
  wcBufPbB = new Float32Array(count);
  wcBufPaB = new Float32Array(count);
  wcBufOrigAlpha = new Float32Array(count);
  wcBufWetMap = new Float32Array(count);
  wcBufWetDilated = new Float32Array(count);
  wcBufPermMap = new Float32Array(count);
}

/**
 * Paper-Guided Anisotropic Watercolor Wet-on-Wet Diffusion & Pigment Feathering.
 * Runs inside the stroke dirty rect immediately after compositing a Watercolor wash:
 * - Bleeds newly deposited wet pigment organically into adjacent wet paint along paper valleys
 * - Feathers wet perimeter pigment smoothly across cotton/sketch/canvas paper fibers
 * - Preserves luminous saturation (premultiplied alpha diffusion) and respects Alpha Lock
 */
export function applyWatercolorDiffusion(
  targetCtx: CanvasRenderingContext2D,
  liveStrokeCanvas: HTMLCanvasElement | null,
  dirty: DirtyRect,
  wetness: number,
  paperTexture: PaperTextureMode,
  alphaLock: boolean,
  wetBuffer?: {
    pixels: Uint8ClampedArray | null;
    w: number;
    h: number;
    scale: number;
  } | null
): void {
  if (wetness <= 0.16 || dirty.w < 3 || dirty.h < 3) return;

  const maxGrid = 160;
  const maxDim = Math.max(dirty.w, dirty.h);
  const scale = maxDim > maxGrid ? maxGrid / maxDim : 1;
  const gw = Math.max(3, Math.round(dirty.w * scale));
  const gh = Math.max(3, Math.round(dirty.h * scale));
  const count = gw * gh;

  let imgData: ImageData;
  let strokeMaskData: Uint8ClampedArray | null = null;

  if (scale >= 0.999) {
    imgData = targetCtx.getImageData(dirty.x, dirty.y, dirty.w, dirty.h);
    if (liveStrokeCanvas) {
      if (!wcDiffStrokeCanvas) wcDiffStrokeCanvas = document.createElement('canvas');
      if (wcDiffStrokeCanvas.width !== gw || wcDiffStrokeCanvas.height !== gh) {
        wcDiffStrokeCanvas.width = gw;
        wcDiffStrokeCanvas.height = gh;
      }
      const sctx = wcDiffStrokeCanvas.getContext('2d', { willReadFrequently: true });
      if (sctx) {
        sctx.clearRect(0, 0, gw, gh);
        sctx.drawImage(liveStrokeCanvas, dirty.x, dirty.y, dirty.w, dirty.h, 0, 0, gw, gh);
        strokeMaskData = sctx.getImageData(0, 0, gw, gh).data;
      }
    }
  } else {
    if (!wcDiffWorkCanvas) wcDiffWorkCanvas = document.createElement('canvas');
    if (wcDiffWorkCanvas.width !== gw || wcDiffWorkCanvas.height !== gh) {
      wcDiffWorkCanvas.width = gw;
      wcDiffWorkCanvas.height = gh;
    }
    const wctx = wcDiffWorkCanvas.getContext('2d', { willReadFrequently: true });
    if (!wctx) return;
    wctx.clearRect(0, 0, gw, gh);
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'medium';
    wctx.drawImage(targetCtx.canvas, dirty.x, dirty.y, dirty.w, dirty.h, 0, 0, gw, gh);
    imgData = wctx.getImageData(0, 0, gw, gh);

    if (liveStrokeCanvas) {
      if (!wcDiffStrokeCanvas) wcDiffStrokeCanvas = document.createElement('canvas');
      if (wcDiffStrokeCanvas.width !== gw || wcDiffStrokeCanvas.height !== gh) {
        wcDiffStrokeCanvas.width = gw;
        wcDiffStrokeCanvas.height = gh;
      }
      const sctx = wcDiffStrokeCanvas.getContext('2d', { willReadFrequently: true });
      if (sctx) {
        sctx.clearRect(0, 0, gw, gh);
        sctx.imageSmoothingEnabled = true;
        sctx.drawImage(liveStrokeCanvas, dirty.x, dirty.y, dirty.w, dirty.h, 0, 0, gw, gh);
        strokeMaskData = sctx.getImageData(0, 0, gw, gh).data;
      }
    }
  }

  const src = imgData.data;
  const permField = getPaperPermeabilityField(paperTexture);

  ensureWcDiffCapacity(count);
  let prA = wcBufPrA;
  let pgA = wcBufPgA;
  let pbA = wcBufPbA;
  let paA = wcBufPaA;
  let prB = wcBufPrB;
  let pgB = wcBufPgB;
  let pbB = wcBufPbB;
  let paB = wcBufPaB;

  const origAlpha = wcBufOrigAlpha;
  const wetMap = wcBufWetMap;
  const permMap = wcBufPermMap;

  const invScale = 1 / scale;
  const wbPixels = wetBuffer?.pixels ?? null;
  const wbW = wetBuffer?.w ?? 0;
  const wbH = wetBuffer?.h ?? 0;
  const wbScale = wetBuffer?.scale ?? 0.25;

  for (let gy = 0; gy < gh; gy++) {
    const wy = Math.round(dirty.y + gy * invScale);
    const pyIdx = (wy & 255) << 8;
    const wby = wbPixels ? clamp(Math.floor(wy * wbScale), 0, wbH - 1) * wbW : 0;

    for (let gx = 0; gx < gw; gx++) {
      const idx = gy * gw + gx;
      const p4 = idx * 4;
      const a = src[p4 + 3] / 255;
      origAlpha[idx] = a;
      prA[idx] = src[p4] * a;
      pgA[idx] = src[p4 + 1] * a;
      pbA[idx] = src[p4 + 2] * a;
      paA[idx] = a;

      const wx = Math.round(dirty.x + gx * invScale);
      permMap[idx] = permField[pyIdx | (wx & 255)];

      // Active wet energy combines newly painted stroke + previously wet layer paint
      const strokeA = strokeMaskData ? strokeMaskData[p4 + 3] / 255 : a;
      let priorWet = 0;
      if (wbPixels && wbW > 0 && wbH > 0) {
        const wbx = clamp(Math.floor(wx * wbScale), 0, wbW - 1);
        priorWet = wbPixels[(wby + wbx) * 4 + 3] / 255;
      }
      // Wet-on-wet boost where new stroke touches existing wet paint!
      const overlapBoost = strokeA > 0.02 && priorWet > 0.04 ? 0.35 : 0;
      wetMap[idx] = clamp(Math.max(strokeA, priorWet * 0.85) + overlapBoost, 0, 1);
    }
  }

  // Dilate wet frontier so wet pigment feathers smoothly onto adjacent paper fibers
  const wetDilated = wcBufWetDilated;
  for (let x = 0; x < gw; x++) {
    wetDilated[x] = 0;
    wetDilated[(gh - 1) * gw + x] = 0;
  }
  for (let y = 1; y < gh - 1; y++) {
    const row = y * gw;
    wetDilated[row] = 0;
    wetDilated[row + gw - 1] = 0;
    for (let x = 1; x < gw - 1; x++) {
      const i = row + x;
      const m = Math.max(
        wetMap[i],
        wetMap[i - 1] * 0.78,
        wetMap[i + 1] * 0.78,
        wetMap[i - gw] * 0.78,
        wetMap[i + gw] * 0.78
      );
      wetDilated[i] = m;
    }
  }

  // Mass-conserving anisotropic paper-guided capillary diffusion (3..5 fast passes)
  const iterations = Math.round(2.5 + clamp(wetness, 0.16, 1) * 2.5);
  // Clamped <= 0.175 so 4-neighbor sum kSum <= 0.70 and selfW = 1 - kSum >= 0.30 (strict mass conservation)
  const baseDiffRate = clamp(0.115 + wetness * 0.06, 0.11, 0.175);

  for (let iter = 0; iter < iterations; iter++) {
    // Copy border unchanged
    for (let x = 0; x < gw; x++) {
      const bot = (gh - 1) * gw + x;
      prB[x] = prA[x]; pgB[x] = pgA[x]; pbB[x] = pbA[x]; paB[x] = paA[x];
      prB[bot] = prA[bot]; pgB[bot] = pgA[bot]; pbB[bot] = pbA[bot]; paB[bot] = paA[bot];
    }
    for (let y = 1; y < gh - 1; y++) {
      const left = y * gw;
      const right = left + gw - 1;
      prB[left] = prA[left]; pgB[left] = pgA[left]; pbB[left] = pbA[left]; paB[left] = paA[left];
      prB[right] = prA[right]; pgB[right] = pgA[right]; pbB[right] = pbA[right]; paB[right] = paA[right];
    }

    for (let y = 1; y < gh - 1; y++) {
      const row = y * gw;
      for (let x = 1; x < gw - 1; x++) {
        const i = row + x;
        const wHere = wetDilated[i];
        if (wHere < 0.015) {
          prB[i] = prA[i];
          pgB[i] = pgA[i];
          pbB[i] = pbA[i];
          paB[i] = paA[i];
          continue;
        }

        const iL = i - 1;
        const iR = i + 1;
        const iU = i - gw;
        const iD = i + gw;

        const permHere = permMap[i];
        // Symmetric face conductivity preserves total pigment mass while paper valleys guide organic feathering
        const kL = baseDiffRate * (0.5 * (wHere + wetDilated[iL])) * (0.28 + 0.72 * Math.min(permHere, permMap[iL]));
        const kR = baseDiffRate * (0.5 * (wHere + wetDilated[iR])) * (0.28 + 0.72 * Math.min(permHere, permMap[iR]));
        const kU = baseDiffRate * (0.5 * (wHere + wetDilated[iU])) * (0.28 + 0.72 * Math.min(permHere, permMap[iU]));
        const kD = baseDiffRate * (0.5 * (wHere + wetDilated[iD])) * (0.28 + 0.72 * Math.min(permHere, permMap[iD]));
        const kSum = kL + kR + kU + kD;
        const selfW = 1 - kSum;

        prB[i] = prA[i] * selfW + prA[iL] * kL + prA[iR] * kR + prA[iU] * kU + prA[iD] * kD;
        pgB[i] = pgA[i] * selfW + pgA[iL] * kL + pgA[iR] * kR + pgA[iU] * kU + pgA[iD] * kD;
        pbB[i] = pbA[i] * selfW + pbA[iL] * kL + pbA[iR] * kR + pbA[iU] * kU + pbA[iD] * kD;
        paB[i] = paA[i] * selfW + paA[iL] * kL + paA[iR] * kR + paA[iU] * kU + paA[iD] * kD;
      }
    }

    // Swap buffers
    const tmpR = prA; prA = prB; prB = tmpR;
    const tmpG = pgA; pgA = pgB; pgB = tmpG;
    const tmpB = pbA; pbA = pbB; pbB = tmpB;
    const tmpA = paA; paA = paB; paB = tmpA;
  }

  // Un-premultiply back into RGBA with paper-valley granulation & subtle Curtis coffee-ring edge settling
  const granBoost =
    paperTexture === 'rough-watercolor'
      ? 0.13
      : paperTexture === 'cold-press'
      ? 0.09
      : paperTexture === 'smooth'
      ? 0.04
      : 0.07;
  const edgeRingStrength =
    paperTexture === 'rough-watercolor'
      ? 0.16
      : paperTexture === 'cold-press'
      ? 0.13
      : paperTexture === 'smooth'
      ? 0.07
      : 0.11;
  for (let y = 0; y < gh; y++) {
    const row = y * gw;
    const interiorY = y > 0 && y < gh - 1;
    for (let x = 0; x < gw; x++) {
      const i = row + x;
      const wHere = wetDilated[i];
      if (wHere < 0.015) continue;

      let outA = alphaLock ? origAlpha[i] : paA[i];
      if (!alphaLock && outA > 0.01) {
        // Paper-valley settling + subtle outward capillary coffee-ring along evaporating wet boundary
        let edgeRim = 0;
        if (interiorY && x > 0 && x < gw - 1) {
          const minWetNb = Math.min(
            wetDilated[i - 1],
            wetDilated[i + 1],
            wetDilated[i - gw],
            wetDilated[i + gw]
          );
          edgeRim = Math.max(0, wHere - minWetNb);
        }
        const settle =
          (1 + (permMap[i] - 0.55) * granBoost * wHere) *
          (1 + edgeRim * edgeRingStrength);
        outA = clamp(outA * settle, 0, 1);
      }

      const p4 = i * 4;
      if (paA[i] > 0.004 && outA > 0.004) {
        const invA = 1 / paA[i];
        src[p4] = clamp(Math.round(prA[i] * invA), 0, 255);
        src[p4 + 1] = clamp(Math.round(pgA[i] * invA), 0, 255);
        src[p4 + 2] = clamp(Math.round(pbA[i] * invA), 0, 255);
        src[p4 + 3] = Math.round(outA * 255);
      } else if (!alphaLock) {
        src[p4] = 0;
        src[p4 + 1] = 0;
        src[p4 + 2] = 0;
        src[p4 + 3] = 0;
      }
    }
  }

  if (scale >= 0.999) {
    targetCtx.putImageData(imgData, dirty.x, dirty.y);
  } else if (wcDiffWorkCanvas) {
    const wctx = wcDiffWorkCanvas.getContext('2d');
    if (wctx) {
      wctx.putImageData(imgData, 0, 0);

      // Build a mask strictly covering the dilated wet region so dry pixels remain razor-sharp at native resolution
      if (!wcDiffStrokeCanvas) wcDiffStrokeCanvas = document.createElement('canvas');
      if (wcDiffStrokeCanvas.width !== gw || wcDiffStrokeCanvas.height !== gh) {
        wcDiffStrokeCanvas.width = gw;
        wcDiffStrokeCanvas.height = gh;
      }
      const mctx = wcDiffStrokeCanvas.getContext('2d');
      if (mctx) {
        const maskImg = mctx.createImageData(gw, gh);
        const maskData = maskImg.data;
        for (let i = 0; i < count; i++) {
          const wHere = wetDilated[i];
          if (wHere <= 0.015) continue;
          const m = wHere >= 0.06 ? 255 : Math.round(clamp((wHere - 0.015) / 0.045, 0, 1) * 255);
          maskData[i * 4 + 3] = m;
        }
        mctx.putImageData(maskImg, 0, 0);

        // Clip diffused image strictly to the wet mask before upscaling so dry neighbors never bleed into wet paint
        wctx.save();
        wctx.globalCompositeOperation = 'destination-in';
        wctx.drawImage(wcDiffStrokeCanvas, 0, 0);
        wctx.restore();

        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.rect(dirty.x, dirty.y, dirty.w, dirty.h);
        targetCtx.clip();
        targetCtx.imageSmoothingEnabled = true;
        targetCtx.imageSmoothingQuality = 'high';
        if (!alphaLock) {
          targetCtx.globalCompositeOperation = 'destination-out';
          targetCtx.drawImage(wcDiffStrokeCanvas, 0, 0, gw, gh, dirty.x, dirty.y, dirty.w, dirty.h);
        }
        targetCtx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
        targetCtx.drawImage(wcDiffWorkCanvas, 0, 0, gw, gh, dirty.x, dirty.y, dirty.w, dirty.h);
        targetCtx.restore();
      }
    }
  }
}

function shiftRgbTone(
  rgb: { r: number; g: number; b: number },
  delta: number
): { r: number; g: number; b: number } {
  return {
    r: clamp(Math.round(rgb.r + delta), 0, 255),
    g: clamp(Math.round(rgb.g + delta), 0, 255),
    b: clamp(Math.round(rgb.b + delta), 0, 255),
  };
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

function sampleOrderedPalette(colors: string[], t: number, usePigmentMixing = true): string {
  if (usePigmentMixing) {
    return sampleKubelkaMunkPalette(colors, t);
  }
  if (colors.length === 0) return '#E85D3F';
  if (colors.length === 1) return colors[0];
  const wrapped = ((t % 1) + 1) % 1;
  const scaled = wrapped * colors.length;
  const i0 = Math.floor(scaled) % colors.length;
  const i1 = (i0 + 1) % colors.length;
  const localT = scaled - Math.floor(scaled);
  return mixHexColors(colors[i0], colors[i1], localT);
}

function resolveSideBySideColor(session: ActiveStrokeSession, frac01: number): string {
  const palette = session.multiColors;
  if (palette.length === 0) return session.activeColor;
  if (palette.length === 1) return palette[0];
  const t = clamp(frac01, 0, 1);
  if (session.multiColorMode === 'gradient') {
    const scaled = t * (palette.length - 1);
    const i0 = Math.min(palette.length - 1, Math.floor(scaled));
    const i1 = Math.min(palette.length - 1, i0 + 1);
    return session.pigmentMixing
      ? mixKubelkaMunkHex(palette[i0], palette[i1], scaled - i0)
      : mixHexColors(palette[i0], palette[i1], scaled - i0);
  }
  const idx = Math.min(palette.length - 1, Math.floor(t * palette.length));
  return palette[idx];
}

function createSideBySideGradient(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  perpX: number,
  perpY: number,
  halfSpan: number,
  colors: string[]
): CanvasGradient {
  const span = Math.max(1, halfSpan);
  const grad = ctx.createLinearGradient(
    cx - perpX * span,
    cy - perpY * span,
    cx + perpX * span,
    cy + perpY * span
  );
  const n = colors.length;
  if (n <= 1) {
    grad.addColorStop(0, colors[0] ?? '#E85D3F');
    grad.addColorStop(1, colors[0] ?? '#E85D3F');
    return grad;
  }
  for (let i = 0; i < n; i++) {
    grad.addColorStop(i / (n - 1), colors[i]);
  }
  return grad;
}

/**
 * Resolves the exact paint color at a stroke point or stamp, respecting:
 * - Multi-color ordered gradient / cycle / ribbon palette (horizontal back-to-back)
 * - Configurable color/gradient randomness slider
 * - Wet Oil pickup color when multi-color is off
 */
function resolvePaintColor(
  session: ActiveStrokeSession,
  distanceAlongStroke: number,
  stampStep = 0
): string {
  let baseHex = session.activeColor;

  if (session.multiColorEnabled && session.multiColors.length >= 2) {
    const palette = session.multiColors;
    if (session.multiColorMode === 'cycle') {
      const idx =
        ((Math.floor(stampStep) % palette.length) + palette.length) % palette.length;
      if (session.colorRandomness > 0.05) {
        const randShift = (nextRand(session) - 0.5) * session.colorRandomness * 1.4;
        baseHex = sampleOrderedPalette(
          palette,
          (idx + randShift) / palette.length,
          session.pigmentMixing
        );
      } else {
        baseHex = palette[idx];
      }
    } else if (session.multiColorMode === 'ribbon') {
      // Horizontal Back-to-Back crisp solid color blocks along the stroke path
      const bandLen = Math.max(22, session.size * 1.35);
      const jitter = (nextRand(session) - 0.5) * session.colorRandomness * 0.25;
      const idx =
        ((Math.floor(distanceAlongStroke / bandLen + jitter) % palette.length) + palette.length) %
        palette.length;
      baseHex = palette[idx];
    } else {
      // Smooth ordered gradient along stroke length (cycles gracefully every ~160..500px)
      const period = Math.max(160, session.size * 7.5);
      const jitter = (nextRand(session) - 0.5) * session.colorRandomness * 0.35;
      const t = distanceAlongStroke / period + jitter;
      baseHex = sampleOrderedPalette(palette, t, session.pigmentMixing);
    }
  } else if (session.colorRandomness > 0.02) {
    const hsv = hexToHsv(baseHex);
    const hueShift = (nextRand(session) - 0.5) * 2 * session.colorRandomness * 75;
    const satShift = (nextRand(session) - 0.5) * session.colorRandomness * 0.24;
    const valShift = (nextRand(session) - 0.5) * session.colorRandomness * 0.22;
    baseHex = hsvToHex({
      h: (hsv.h + hueShift + 360) % 360,
      s: clamp(hsv.s + satShift, 0, 1),
      v: clamp(hsv.v + valShift, 0.08, 1),
    });
  }

  return baseHex;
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
  const pts: { x: number; y: number }[] = [];
  const slices = 8;
  for (let i = 0; i < slices; i++) {
    const angle = (i * Math.PI * 2) / slices;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    pts.push({
      x: cx + dx * cos - dy * sin,
      y: cy + dx * sin + dy * cos,
    });
  }
  return pts;
}

function getSymmetryAngles(angle: number, mode: SymmetryMode): number[] {
  if (mode === 'off') return [angle];
  if (mode === 'vertical') return [angle, Math.PI - angle];
  if (mode === 'horizontal') return [angle, -angle];
  if (mode === 'quadrant') return [angle, Math.PI - angle, -angle, Math.PI + angle];
  const out: number[] = [];
  for (let i = 0; i < 8; i++) {
    out.push(angle + (i * Math.PI * 2) / 8);
  }
  return out;
}

function expandBoundsForPoint(
  session: ActiveStrokeSession,
  x: number,
  y: number,
  radius: number
): void {
  const pad = Math.ceil(radius + 8);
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

/** Maps normalized rope stabilization (0..1) to a physical screen-space pull-string length in CSS px (0..72px). */
export function computeRopeScreenPx(ropeStabilization: number): number {
  const r = clamp(ropeStabilization, 0, 1);
  if (r <= 0.01) return 0;
  return Math.round(6 + Math.pow(r, 1.35) * 66);
}

export interface StrokeAssistOptions {
  globalStabilization?: number;
  globalMotionFiltering?: number;
  viewportScale?: number;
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
  const stampStyle: BrushStampStyle = settings.stampStyle ?? 'classic';
  const taper = clamp(settings.taper ?? 0.5, 0, 1);
  const thinness = clamp(settings.thinness ?? 0.4, 0, 1);
  const globalStab = clamp(accessibilityAssist?.globalStabilization ?? 0, 0, 1);
  const motionFiltering = clamp(accessibilityAssist?.globalMotionFiltering ?? 0, 0, 1);
  const baseStreamline = clamp(settings.streamline ?? 0.2, 0, 1);
  // Global Stabilization boosts per-brush streamline smoothly across all tools
  const streamline = clamp(Math.max(baseStreamline, globalStab * 0.92 + baseStreamline * 0.25), 0, 1);
  const ropeStabilization = clamp(settings.ropeStabilization ?? 0, 0, 1);
  const stabilizerMode: StabilizerMode = settings.stabilizerMode ?? 'constant';
  const ropeScreenPx = computeRopeScreenPx(ropeStabilization);
  const vpScale = Math.max(0.08, accessibilityAssist?.viewportScale ?? 1);
  const ropeRadius = ropeScreenPx > 0 ? ropeScreenPx / vpScale : 0;
  const baseSmoothing = clamp(settings.smoothing ?? 0.35, 0, 1);
  const smoothing = clamp(Math.max(baseSmoothing, motionFiltering * 0.85), 0, 1);
  const nozzleSpread = clamp(settings.nozzleSpread ?? 0.55, 0.1, 1);
  const nozzleMode: AirbrushNozzleMode =
    tool === 'airbrush'
      ? stampStyle === 'flat'
        ? 'mist'
        : stampStyle === 'textured'
        ? 'spatter'
        : settings.nozzleMode ?? 'cone'
      : settings.nozzleMode ?? 'cone';
  const scatterRandomness = clamp(settings.scatterRandomness ?? 0.25, 0, 1);
  const colorRandomness = clamp(settings.colorRandomness ?? 0.1, 0, 1);
  const bristleSpread = clamp(settings.bristleSpread ?? 0, 0, 1);
  const wetness = clamp(settings.wetness ?? 0, 0, 1);
  const mixSpeed = clamp(
    typeof settings.mixSpeed === 'number' ? settings.mixSpeed : wetness,
    0,
    1
  );
  const mixDryPaint = Boolean(settings.mixDryPaint);
  const multiColorEnabled = Boolean(settings.multiColorEnabled);
  const multiColorMode: MultiColorMode = settings.multiColorMode ?? 'gradient';
  const multiColorOrientation: MultiColorOrientation =
    settings.multiColorOrientation ?? (multiColorMode === 'ribbon' ? 'vertical' : 'horizontal');
  const multiColors =
    Array.isArray(settings.multiColors) && settings.multiColors.length >= 2
      ? [...settings.multiColors]
      : [color, '#38BDF8', '#D946EF'];

  // Samsung S Pen dynamics configuration
  const sPenCfg = accessibilityAssist?.sPen;
  const sPenPressureEnabled = sPenCfg?.pressureEnabled ?? true;
  const sPenPressureOpacity = clamp(sPenCfg?.pressureOpacity ?? 0, 0, 1);
  const sPenPressureCurve = sPenCfg?.pressureCurve ?? DEFAULT_SPEN_CURVE;
  const sPenTiltEnabled = sPenCfg?.tiltEnabled ?? true;
  const sPenTiltStrength = clamp(sPenCfg?.tiltStrength ?? 0.72, 0, 1);
  const sPenAzimuthEnabled = sPenCfg?.azimuthEnabled ?? true;

  const initSample = sPenCfg?.initialSample;
  const initTilt =
    pointerType === 'pen' && initSample
      ? computeSPenTiltMetrics(initSample.tiltX, initSample.tiltY)
      : { tiltDeg: 0, tiltMag: 0, azimuthRad: 0 };
  const initTwistRad =
    pointerType === 'pen' && initSample && Number.isFinite(initSample.twist)
      ? (initSample.twist * Math.PI) / 180
      : 0;

  let initialPressure: number;
  if (pointerType === 'pen') {
    if (sPenPressureEnabled) {
      // Android Chrome often reports near-zero pressure on the first contact frame;
      // lift softly to a realistic physical nib touchdown so marks register right away
      const hwP = rawPressure > 0.002 ? normalizeSPenHardwarePressure(rawPressure) : 0.16;
      const curved = evaluateSPenPressureCurve(hwP, sPenPressureCurve);
      initialPressure = clamp(0.18 + curved * 0.82, 0.18, 1.0);
    } else {
      initialPressure = 0.88;
    }
  } else {
    initialPressure = clamp(0.84 - taper * 0.42, 0.25, 0.92);
  }

  const seed =
    fixedSeed ??
    (((Math.floor(x * 73856093) ^ Math.floor(y * 19349663) ^ (Math.floor(timestamp) & 0xffff)) | 1) ||
      1337);

  const session: ActiveStrokeSession = {
    tool,
    stampStyle,
    brushFlavor: settings.brushFlavor,
    eraserStyle: settings.eraserStyle ?? 'hard',
    shaderParams: settings.shaderParams
      ? { ...settings.shaderParams }
      : undefined,
    color,
    activeColor: color,
    size: settings.size,
    opacity: settings.opacity,
    taper,
    thinness,
    streamline,
    ropeStabilization,
    stabilizerMode,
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
    nozzleSpread,
    nozzleMode,
    scatterRandomness,
    colorRandomness,
    bristleSpread,
    wetness,
    mixSpeed,
    mixDryPaint,
    pigmentMixing: settings.pigmentMixing ?? true,
    multiColorEnabled,
    multiColorMode,
    multiColorOrientation,
    multiColors,
    stampIndex: 0,
    symmetry,
    canvasWidth,
    canvasHeight,
    pointerType,
    lastPoint: { x, y, pressure: initialPressure, timestamp },
    lastMid: { x, y },
    lastRaw: { x, y },
    lastVelocity: { vx: 0, vy: 0 },
    lastAngle: initTilt.tiltMag > 0.05 && sPenAzimuthEnabled ? initTilt.azimuthRad : 0,
    smoothedVelocity: 0,
    smoothedPressure: initialPressure,
    totalDistance: 0,
    catmullRing: [
      {
        x,
        y,
        pressure: initialPressure,
        tiltMag: initTilt.tiltMag,
        velocity: 0,
      },
    ],
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    frameMinX: Infinity,
    frameMinY: Infinity,
    frameMaxX: -Infinity,
    frameMaxY: -Infinity,
    tileCols: Math.max(1, Math.ceil(canvasWidth / HISTORY_TILE_SIZE)),
    tileRows: Math.max(1, Math.ceil(canvasHeight / HISTORY_TILE_SIZE)),
    dirtyTileMask: new Uint8Array(
      Math.max(1, Math.ceil(canvasWidth / HISTORY_TILE_SIZE)) *
        Math.max(1, Math.ceil(canvasHeight / HISTORY_TILE_SIZE))
    ),
    initialSeed: seed,
    rngState: seed,
    recordedPoints: [
      {
        x,
        y,
        p: initialPressure,
        t: timestamp,
        tiltMag: initTilt.tiltMag,
        azimuth: initTilt.azimuthRad,
        twist: initTwistRad,
      },
    ],
    sPenPressureEnabled,
    sPenPressureOpacity,
    sPenPressureCurve,
    sPenTiltEnabled,
    sPenTiltStrength,
    sPenAzimuthEnabled,
    smoothedTiltMag: initTilt.tiltMag,
    tiltAzimuthRad: initTilt.azimuthRad,
    barrelTwistRad: initTwistRad,
    nextGeoDist: 0,
    geoNodeCount: 0,
    lastGeoAnchors: null,
    nextStampDist: 0,
    strokeStampCount: 0,
    patternPlacement: settings.patternPlacement ?? (tool === 'halftone' ? 'fixed' : 'follow'),
    patternScale: clamp(settings.patternScale ?? 1, 0.5, 2.0),
    patternAngleRad: ((settings.patternAngle ?? 0) * Math.PI) / 180,
    patternOrigin: { x, y },
    grainOffsetX: (((Math.imul(seed, 2654435761)) >>> 0) % 1000) / 1000,
    grainOffsetY: (((Math.imul(seed, 2246822519)) >>> 0) % 1000) / 1000,
    nextDualDist: 0,
    patternAngleLocked: false,
    patternLockedAngleRad: 0,
    geoPatternHasPainted: false,
    flowSmoothedAngle: null,
    lastFlowEdges: null,
  };
  expandBoundsForPoint(session, x, y, settings.size * 2.6 + 16);
  return session;
}

function computeTaperedRadius(
  session: ActiveStrokeSession,
  pressure: number,
  distanceAlongStroke: number,
  baseFactor = 0.5
): number {
  const { taper, thinness } = session;
  const thinnessScale = 1 - thinness * 0.56;
  const isRealStylus = session.pointerType === 'pen' && session.sPenPressureEnabled;

  // Comic callouts are single-tap stamps: keep full clean size on tap without start-taper shrink
  if (session.tool === 'speechBubble') {
    return Math.max(2, session.size * baseFactor * thinnessScale);
  }

  let combined: number;
  if (isRealStylus) {
    // Real S Pen hardware pressure already controls entry & line weight organically:
    // skip synthetic finger start-fade (which made stroke starts disappear on light touch)
    // and avoid applying a second power exponent on top of the S Pen pressure curve.
    const penMinRatio = clamp(0.06 + (1 - taper) * 0.74 - thinness * 0.05, 0.04, 0.96);
    combined = penMinRatio + (1 - penMinRatio) * clamp(pressure, 0.05, 1);
  } else {
    const minRatio = clamp(0.1 + (1 - taper) * 0.62 - thinness * 0.08, 0.05, 0.96);
    const isDiscreteTap =
      distanceAlongStroke <= 0.5 &&
      getDiscreteStampRule(session.tool, session.stampStyle, Math.max(4, session.size * 0.5), session.scatterRandomness) !==
        null;
    const startTaperLen = isDiscreteTap ? 0 : taper * clamp(session.size * 1.45, 8, 52);
    let startFactor = 1;
    if (startTaperLen > 1 && distanceAlongStroke < startTaperLen) {
      const progress = clamp(distanceAlongStroke / startTaperLen, 0, 1);
      startFactor = progress * progress * (3 - 2 * progress);
    }
    const dynamicPressure = Math.pow(clamp(pressure, 0.05, 1), 0.75 + taper * 0.65);
    combined = minRatio + (1 - minRatio) * clamp(dynamicPressure * startFactor, 0, 1);
  }

  // Samsung S Pen Tilt Shading: tilting the stylus broadens shading width organically
  let tiltBoost = 1;
  if (session.pointerType === 'pen' && session.sPenTiltEnabled && session.smoothedTiltMag > 0.02) {
    const isShadingTool =
      session.tool === 'pencil' ||
      session.tool === 'charcoal' ||
      session.tool === 'crayon' ||
      session.tool === 'brush' ||
      session.tool === 'airbrush' ||
      session.tool === 'water';
    const maxExtra = isShadingTool ? 1.45 : session.tool === 'pen' ? 0.6 : 1.05;
    tiltBoost = 1 + session.smoothedTiltMag * session.sPenTiltStrength * maxExtra;
  }

  return Math.max(0.35, session.size * baseFactor * thinnessScale * combined * tiltBoost);
}

function resolveStylusAngle(session: ActiveStrokeSession, pathAngle: number): number {
  if (session.pointerType !== 'pen') return pathAngle;
  let angle = pathAngle;
  if (session.sPenAzimuthEnabled && session.smoothedTiltMag > 0.06) {
    // Orient directional/flat/shading brush tips toward the S Pen compass azimuth angle
    const useAzimuthDirectly =
      session.stampStyle === 'flat' ||
      session.tool === 'pencil' ||
      session.tool === 'charcoal' ||
      session.tool === 'crayon' ||
      session.tool === 'acrylic' ||
      session.tool === 'oil';
    if (useAzimuthDirectly) {
      angle = session.tiltAzimuthRad;
    }
  }
  if (Math.abs(session.barrelTwistRad) > 0.01) {
    angle += session.barrelTwistRad;
  }
  return angle;
}

function computeStylusSpanAlpha(session: ActiveStrokeSession, pressure: number): number {
  if (session.pointerType !== 'pen' || session.tool === 'eraser') return 1;
  let alpha = 1;
  if (session.sPenPressureEnabled && session.sPenPressureOpacity > 0.02) {
    const p = clamp(pressure, 0.08, 1);
    alpha *= 1 - session.sPenPressureOpacity * (1 - p) * 0.65;
  }
  if (
    session.sPenTiltEnabled &&
    session.smoothedTiltMag > 0.08 &&
    (session.tool === 'pencil' || session.tool === 'charcoal' || session.tool === 'crayon')
  ) {
    // Soften dry-media graphite/charcoal shading subtly when tilting the S Pen on its side
    alpha *= 1 - session.smoothedTiltMag * session.sPenTiltStrength * 0.25;
  }
  return clamp(alpha, 0.36, 1);
}

/**
 * Computes pressure- and tilt-driven bristle splay / fanning factor (0..1.35).
 * Light touches stay tight and pointed; firm presses visibly fan and spread bristles outward.
 */
function computeBristleFanFactor(session: ActiveStrokeSession, pressure: number): number {
  if (session.bristleSpread <= 0.01) return 0;
  const pressCurve = Math.pow(clamp((pressure - 0.16) / 0.84, 0, 1), 0.92);
  const tiltBoost = 1 + session.smoothedTiltMag * 0.42;
  return clamp(session.bristleSpread * pressCurve * tiltBoost, 0, 1.35);
}

/**
 * Draws a continuous smooth capsule (supports Pen, Brush, Eraser, plus parallel Multi-Color Ribbon,
 * pressure-driven bristle fanning, and dry-brush scumbling!).
 */
function drawCapsuleSpan(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number,
  distanceAlongStroke: number,
  angle: number,
  isEraser = false,
  pressure = session.smoothedPressure
): void {
  const pts0 = getSymmetryPoints(x0, y0, session.canvasWidth, session.canvasHeight, session.symmetry);
  const pts1 = getSymmetryPoints(x1, y1, session.canvasWidth, session.canvasHeight, session.symmetry);
  const angles = getSymmetryAngles(angle, session.symmetry);
  const fineScale = !isEraser && session.stampStyle === 'fine' ? 0.52 : 1;
  const avgR = (r0 + r1) * 0.5 * fineScale;
  const maxR = Math.max(r0, r1) * fineScale;
  const fanFactor = !isEraser ? computeBristleFanFactor(session, pressure) : 0;
  const dryFactor =
    !isEraser && session.tool === 'brush'
      ? clamp(1 - session.wetness / 0.3, 0, 1)
      : 0;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const isSideBySide =
    !isEraser && session.multiColorEnabled && session.multiColorOrientation === 'vertical';

  // Vertical (Side-to-Side) Parallel Stripes for Pen & Brush in Ribbon / Order Step mode
  if (isSideBySide && session.multiColorMode !== 'gradient') {
    const colors = session.multiColors;
    const n = colors.length;
    const stripeW = Math.max(0.6, (avgR * 2) / n);
    ctx.lineWidth = stripeW * 1.15;

    for (let i = 0; i < pts0.length; i++) {
      expandBoundsForPoint(session, pts0[i].x, pts0[i].y, maxR + 4);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, maxR + 4);
    }

    for (let s = 0; s < n; s++) {
      const frac = n === 1 ? 0 : (s / (n - 1)) * 2 - 1; // -1..+1 side-to-side in exact color order
      ctx.strokeStyle = colors[s];
      for (let i = 0; i < pts0.length; i++) {
        const perpX = -Math.sin(angles[i]);
        const perpY = Math.cos(angles[i]);
        const off0 = frac * Math.max(0, r0 - stripeW * 0.48);
        const off1 = frac * Math.max(0, r1 - stripeW * 0.48);
        ctx.beginPath();
        ctx.moveTo(pts0[i].x + perpX * off0, pts0[i].y + perpY * off0);
        ctx.lineTo(pts1[i].x + perpX * off1, pts1[i].y + perpY * off1);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (isEraser) {
    ctx.strokeStyle = '#000000';
  } else {
    ctx.strokeStyle = resolvePaintColor(session, distanceAlongStroke, session.stampIndex);
  }

  // Flat / Calligraphy / Filbert angled elliptical footprint for Pen & Brush
  if (!isEraser && session.stampStyle === 'flat') {
    const fillHex = resolvePaintColor(session, distanceAlongStroke, session.stampIndex);
    ctx.fillStyle = fillHex;
    const nibAngle =
      -0.62 +
      (session.pointerType === 'pen' && session.sPenAzimuthEnabled && session.smoothedTiltMag > 0.06
        ? session.tiltAzimuthRad * 0.35
        : 0) +
      session.barrelTwistRad;
    const rx = Math.max(0.7, avgR * 1.38);
    const ry = Math.max(0.35, avgR * 0.34);
    const spanDist = Math.hypot(x1 - x0, y1 - y0);
    const subSteps = Math.max(1, Math.min(24, Math.ceil(spanDist / Math.max(0.7, ry * 0.8))));

    for (let i = 0; i < pts0.length; i++) {
      expandBoundsForPoint(session, pts0[i].x, pts0[i].y, rx + 3);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, rx + 3);
    }

    for (let s = 1; s <= subSteps; s++) {
      const t = s / subSteps;
      for (let i = 0; i < pts0.length; i++) {
        const px = pts0[i].x + (pts1[i].x - pts0[i].x) * t;
        const py = pts0[i].y + (pts1[i].y - pts0[i].y) * t;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(nibAngle);
        if (isSideBySide) {
          ctx.fillStyle = createSideBySideGradient(ctx, 0, 0, 1, 0, rx, session.multiColors);
        }
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
    return;
  }

  // Textured / Dry Stipple footprint for Pen & Brush
  if (!isEraser && session.stampStyle === 'textured') {
    const fillHex = resolvePaintColor(session, distanceAlongStroke, session.stampIndex);
    const rgb = hexToRgb(fillHex);
    const spanDist = Math.hypot(x1 - x0, y1 - y0);
    const subSteps = Math.max(1, Math.min(18, Math.ceil(spanDist / Math.max(1.2, avgR * 0.45))));
    const dotsPerStep = Math.max(5, Math.min(18, Math.round(avgR * 1.1 + 4)));

    const spreadMul = 1.0 + session.scatterRandomness * 0.85 + fanFactor * 0.72;
    const stippleBoundPad = maxR * spreadMul + 4;
    for (let i = 0; i < pts0.length; i++) {
      expandBoundsForPoint(session, pts0[i].x, pts0[i].y, stippleBoundPad);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, stippleBoundPad);
    }
    for (let s = 1; s <= subSteps; s++) {
      const t = s / subSteps;
      const dabs: { ox: number; oy: number; dr: number; a: number }[] = [];
      for (let k = 0; k < dotsPerStep; k++) {
        const a = nextRand(session) * Math.PI * 2;
        const dist = Math.sqrt(nextRand(session)) * avgR * spreadMul;
        const dr = Math.max(0.45, avgR * (0.12 + nextRand(session) * 0.22));
        dabs.push({
          ox: Math.cos(a) * dist,
          oy: Math.sin(a) * dist,
          dr,
          a: 0.42 + nextRand(session) * 0.52,
        });
      }
      for (let i = 0; i < pts0.length; i++) {
        const px = pts0[i].x + (pts1[i].x - pts0[i].x) * t;
        const py = pts0[i].y + (pts1[i].y - pts0[i].y) * t;
        const perpX = -Math.sin(angles[i]);
        const perpY = Math.cos(angles[i]);
        for (const d of dabs) {
          const dotRgb = isSideBySide
            ? hexToRgb(
                resolveSideBySideColor(
                  session,
                  ((d.ox * perpX + d.oy * perpY) / Math.max(1, avgR) + 1) * 0.5
                )
              )
            : rgb;
          ctx.fillStyle = `rgba(${dotRgb.r},${dotRgb.g},${dotRgb.b},${d.a})`;
          ctx.beginPath();
          ctx.arc(px + d.ox, py + d.oy, d.dr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
    return;
  }

  // Only splay the core Round Brush into individual bristles when Bristle Spread is explicitly enabled
  if (!isEraser && session.tool === 'brush' && fanFactor > 0.14) {
    const baseHex = resolvePaintColor(session, distanceAlongStroke, session.stampIndex);
    const rgb = hexToRgb(baseHex);
    const splayRadiusMul = 1 + fanFactor * 0.72;
    const coreCoverage = clamp(1 - dryFactor * 0.65 - fanFactor * 0.42, 0.14, 0.94);

    const outerFanPad = maxR * splayRadiusMul + 4;
    for (let i = 0; i < pts0.length; i++) {
      expandBoundsForPoint(session, pts0[i].x, pts0[i].y, outerFanPad);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, outerFanPad);
    }

    // Soft core body (thins cleanly when splayed or dry-brushed so bristles separate visibly)
    if (coreCoverage > 0.16 && !isSideBySide) {
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${coreCoverage})`;
      ctx.lineWidth = Math.max(0.5, avgR * (1.85 - dryFactor * 0.45));
      for (let i = 0; i < pts0.length; i++) {
        ctx.beginPath();
        ctx.moveTo(pts0[i].x, pts0[i].y);
        ctx.lineTo(pts1[i].x, pts1[i].y);
        ctx.stroke();
      }
    }

    const filamentCount = Math.max(
      6,
      Math.min(18, Math.round(avgR * 0.45 + 5 + fanFactor * 5))
    );
    for (let b = 0; b < filamentCount; b++) {
      const linearFrac = filamentCount === 1 ? 0 : (b / (filamentCount - 1)) * 2 - 1;
      // Nonlinear outer splay pulls outer bristles slightly wider when pressed firmly
      const fannedFrac =
        Math.sign(linearFrac) * Math.pow(Math.abs(linearFrac), 1 - fanFactor * 0.22);
      const edgeWeight = Math.abs(linearFrac);
      const bRgb = isSideBySide
        ? hexToRgb(resolveSideBySideColor(session, b / Math.max(1, filamentCount - 1)))
        : rgb;
      const tone = shiftRgbTone(bRgb, b % 2 === 0 ? 12 : -14);
      const bWidth = Math.max(
        0.55,
        (avgR * (1.65 - fanFactor * 0.35 - dryFactor * 0.28)) / filamentCount
      );

      for (let i = 0; i < pts0.length; i++) {
        const perpX = -Math.sin(angles[i]);
        const perpY = Math.cos(angles[i]);
        const off0 = fannedFrac * r0 * splayRadiusMul;
        const off1 = fannedFrac * r1 * splayRadiusMul;
        const sx0 = pts0[i].x + perpX * off0;
        const sy0 = pts0[i].y + perpY * off0;
        const sx1 = pts1[i].x + perpX * off1;
        const sy1 = pts1[i].y + perpY * off1;

        if (dryFactor > 0.15) {
          const tooth = paperTooth((sx0 + sx1) * 0.5, (sy0 + sy1) * 0.5, 0.28);
          const skipThreshold = dryFactor * (0.28 + edgeWeight * 0.34) * (1 - pressure * 0.3);
          if (tooth < skipThreshold) continue;
        }

        const strandAlpha = clamp(
          (0.68 + session.wetness * 0.26) * (1 - edgeWeight * (0.18 + fanFactor * 0.22)),
          0.22,
          0.95
        );
        ctx.strokeStyle = `rgba(${tone.r},${tone.g},${tone.b},${strandAlpha})`;
        ctx.lineWidth = bWidth;
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  ctx.lineWidth = Math.max(0.45, avgR * 2 * (1 + fanFactor * 0.32));

  const activeScatter = !isEraser && session.scatterRandomness > 0.08
    ? (session.scatterRandomness - 0.08) / 0.92
    : 0;

  for (let i = 0; i < pts0.length; i++) {
    const a = pts0[i];
    const b = pts1[i];
    const scatterPad = activeScatter > 0 ? avgR * activeScatter * 1.45 : 0;
    expandBoundsForPoint(session, a.x, a.y, maxR * (1 + fanFactor * 0.35) + scatterPad + 3);
    expandBoundsForPoint(session, b.x, b.y, maxR * (1 + fanFactor * 0.35) + scatterPad + 3);
    if (isSideBySide) {
      const midX = (a.x + b.x) * 0.5;
      const midY = (a.y + b.y) * 0.5;
      const perpX = -Math.sin(angles[i]);
      const perpY = Math.cos(angles[i]);
      ctx.strokeStyle = createSideBySideGradient(
        ctx,
        midX,
        midY,
        perpX,
        perpY,
        Math.max(1, avgR),
        session.multiColors
      );
    }
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // Organic scatter speckles around classic Pen/Brush when Texture & Stamp Scatter is raised
    if (activeScatter > 0) {
      const speckCount = Math.max(1, Math.round(1 + activeScatter * 4));
      const baseHex = resolvePaintColor(session, distanceAlongStroke, session.stampIndex);
      const baseRgb = hexToRgb(baseHex);
      const perpX = -Math.sin(angles[i]);
      const perpY = Math.cos(angles[i]);
      for (let k = 0; k < speckCount; k++) {
        const along = nextRand(session);
        const sideSign = nextRand(session) < 0.5 ? -1 : 1;
        const sideDist = avgR * (0.65 + nextRand(session) * activeScatter * 1.35) * sideSign;
        const sx = a.x + (b.x - a.x) * along + perpX * sideDist;
        const sy = a.y + (b.y - a.y) * along + perpY * sideDist;
        const sr = Math.max(0.55, avgR * (0.14 + nextRand(session) * 0.24 * activeScatter));
        const dotRgb = isSideBySide
          ? hexToRgb(resolveSideBySideColor(session, clamp((sideDist / Math.max(1, avgR) + 1) * 0.5, 0, 1)))
          : baseRgb;
        ctx.fillStyle = `rgba(${dotRgb.r},${dotRgb.g},${dotRgb.b},${0.45 + nextRand(session) * 0.45})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

/**
 * Multi-filament directional renderer for Hair, Oil, Acrylic, and luminous Light beams.
 * Supports pressure-driven bristle fanning/splay and wet/dry paint texture dynamics.
 */
function drawMultiFilamentSpan(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number,
  angle: number,
  distanceAlongStroke: number,
  pressure = session.smoothedPressure
): void {
  const pts0 = getSymmetryPoints(x0, y0, session.canvasWidth, session.canvasHeight, session.symmetry);
  const pts1 = getSymmetryPoints(x1, y1, session.canvasWidth, session.canvasHeight, session.symmetry);
  const angles = getSymmetryAngles(angle, session.symmetry);
  const baseHex = resolvePaintColor(session, distanceAlongStroke, session.stampIndex);
  const rgb = hexToRgb(baseHex);
  const avgR = (r0 + r1) * 0.5;
  const maxR = Math.max(r0, r1);
  const isRibbon = session.multiColorEnabled && session.multiColorOrientation === 'vertical';
  const fanFactor = computeBristleFanFactor(session, pressure);
  const dryFactor = clamp(1 - session.wetness / 0.35, 0, 1);

  // Luminous Light Beam brush: soft atmospheric outer glow + crisp radiant core!
  if (session.tool === 'light') {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const glowLayers = isRibbon
      ? session.multiColors.map((hex, idx) => ({
          hex,
          offset:
            session.multiColors.length === 1
              ? 0
              : (idx / (session.multiColors.length - 1)) * 2 - 1,
        }))
      : [{ hex: baseHex, offset: 0 }];

    const lightBoundPad = maxR * (isRibbon ? 3.12 : 2.4) + 12;
    for (let i = 0; i < pts0.length; i++) {
      expandBoundsForPoint(session, pts0[i].x, pts0[i].y, lightBoundPad);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, lightBoundPad);
    }

    for (const layer of glowLayers) {
      const lrgb = hexToRgb(layer.hex);
      const hotCore = shiftRgbTone(lrgb, 140);
      const beamR = isRibbon ? avgR / Math.max(1.2, glowLayers.length * 0.55) : avgR;

      for (let i = 0; i < pts0.length; i++) {
        const perpX = -Math.sin(angles[i]);
        const perpY = Math.cos(angles[i]);
        const off0 = layer.offset * r0 * 0.72;
        const off1 = layer.offset * r1 * 0.72;
        const ax = pts0[i].x + perpX * off0;
        const ay = pts0[i].y + perpY * off0;
        const bx = pts1[i].x + perpX * off1;
        const by = pts1[i].y + perpY * off1;

        if (session.stampStyle === 'flat') {
          // Sunbeam Wash: wide continuous feathered atmospheric light shaft
          ctx.strokeStyle = `rgba(${lrgb.r},${lrgb.g},${lrgb.b},0.065)`;
          ctx.lineWidth = Math.max(3, beamR * 4.4);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();

          ctx.strokeStyle = `rgba(${hotCore.r},${hotCore.g},${hotCore.b},0.16)`;
          ctx.lineWidth = Math.max(2, beamR * 2.2);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();

          ctx.strokeStyle = `rgba(255,255,255,0.28)`;
          ctx.lineWidth = Math.max(1, beamR * 0.72);
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
          continue;
        }

        // Wide ambient aura
        ctx.strokeStyle = `rgba(${lrgb.r},${lrgb.g},${lrgb.b},0.08)`;
        ctx.lineWidth = Math.max(2, beamR * 3.6);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Mid radiant bloom
        ctx.strokeStyle = `rgba(${lrgb.r},${lrgb.g},${lrgb.b},0.24)`;
        ctx.lineWidth = Math.max(1.4, beamR * 1.9);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Bright incandescent core
        ctx.strokeStyle = `rgba(${hotCore.r},${hotCore.g},${hotCore.b},0.88)`;
        ctx.lineWidth = Math.max(0.8, beamR * 0.62);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Pure white hot filament center
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = Math.max(0.45, beamR * 0.24);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (session.tool === 'hair') {
    const isWide = session.stampStyle === 'flat';
    const isFlyaway = session.stampStyle === 'textured';
    const strandCount = Math.max(
      7,
      Math.min(22, Math.round(avgR * 0.55 + (isWide ? 9 : isFlyaway ? 5 : 6) + fanFactor * 4))
    );
    const widthScale = (isWide ? 1.45 : isFlyaway ? 1.32 : 0.95) * (1 + fanFactor * 0.72);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const hairBoundPad = maxR * widthScale * 1.5 + 4;
    for (let i = 0; i < pts0.length; i++) {
      expandBoundsForPoint(session, pts0[i].x, pts0[i].y, hairBoundPad);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, hairBoundPad);
    }

    for (let s = 0; s < strandCount; s++) {
      if (isFlyaway && s % 2 === 1 && nextRand(session) < 0.35) continue;
      const frac = strandCount === 1 ? 0 : (s / (strandCount - 1)) * 2 - 1;
      const fannedFrac = Math.sign(frac) * Math.pow(Math.abs(frac), 1 - fanFactor * 0.18);
      const wobble =
        Math.sin(distanceAlongStroke * 0.045 + s * 1.9) *
        ((isFlyaway ? 0.26 : isWide ? 0.04 : 0.08) + session.scatterRandomness * 0.26);
      const offsetFrac = clamp(fannedFrac + wobble, -1.45, 1.45);
      const distFromCenter = Math.abs(offsetFrac);

      const strandRgb = isRibbon
        ? hexToRgb(
            resolveSideBySideColor(
              session,
              strandCount <= 1 ? 0.5 : s / (strandCount - 1)
            )
          )
        : rgb;

      const isSheen = s % 4 === 1;
      const isDeep = s % 3 === 0;
      const tone = isSheen
        ? shiftRgbTone(strandRgb, 36)
        : isDeep
        ? shiftRgbTone(strandRgb, -28)
        : strandRgb;
      const strandAlpha = clamp(
        (1 - distFromCenter * (isWide ? 0.18 : 0.4)) * (isSheen ? 0.68 : 0.85),
        0.18,
        0.92
      );
      const strandWidth = Math.max(
        0.35,
        avgR * (isFlyaway ? 0.1 : isSheen ? 0.13 : 0.19) * (1 - distFromCenter * 0.26)
      );

      ctx.strokeStyle = `rgba(${tone.r},${tone.g},${tone.b},${strandAlpha})`;
      ctx.lineWidth = strandWidth;

      for (let i = 0; i < pts0.length; i++) {
        const perpX = -Math.sin(angles[i]);
        const perpY = Math.cos(angles[i]);
        const off0 = offsetFrac * r0 * widthScale;
        const off1 = offsetFrac * r1 * widthScale;
        ctx.beginPath();
        ctx.moveTo(pts0[i].x + perpX * off0, pts0[i].y + perpY * off0);
        ctx.lineTo(pts1[i].x + perpX * off1, pts1[i].y + perpY * off1);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (session.tool === 'oil') {
    if (session.brushFlavor === 'synthetic-oil') {
      // Synthetic Oil: wide velvety multi-filament oil brush with canvas-weave tooth & wispy feathered edges
      const bristleCount = Math.max(16, Math.min(30, Math.round(avgR * 0.56 + 12 + fanFactor * 6)));
      const spreadMul = 1.24 * (1 + fanFactor * 0.65);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Soft translucent under-veil so back-and-forth painting blends smoothly into layered impasto
      const veilAlpha = clamp(0.22 + session.wetness * 0.24, 0.16, 0.44);
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${veilAlpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(2, avgR * 1.95 * (1 + fanFactor * 0.22));
      for (let i = 0; i < pts0.length; i++) {
        expandBoundsForPoint(session, pts0[i].x, pts0[i].y, maxR * spreadMul * 1.3 + 5);
        expandBoundsForPoint(session, pts1[i].x, pts1[i].y, maxR * spreadMul * 1.3 + 5);
        ctx.beginPath();
        ctx.moveTo(pts0[i].x, pts0[i].y);
        ctx.lineTo(pts1[i].x, pts1[i].y);
        ctx.stroke();
      }

      for (let b = 0; b < bristleCount; b++) {
        const frac = bristleCount === 1 ? 0 : (b / (bristleCount - 1)) * 2 - 1;
        const absF = Math.abs(frac);
        const edgeFeather = Math.pow(Math.max(0.08, 1 - absF * 0.82), 0.72);
        const bRgb = isRibbon
          ? hexToRgb(resolveSideBySideColor(session, bristleCount <= 1 ? 0.5 : b / (bristleCount - 1)))
          : rgb;
        const ridgeDelta = (b % 3 === 0 ? 18 : b % 3 === 1 ? -14 : 6);
        const tone = shiftRgbTone(bRgb, ridgeDelta);
        const alpha = clamp((0.28 + pressure * 0.34) * edgeFeather, 0.08, 0.64);
        ctx.strokeStyle = `rgba(${tone.r},${tone.g},${tone.b},${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.6, (avgR * (2.35 - absF * 0.7)) / bristleCount);

        for (let i = 0; i < pts0.length; i++) {
          const perpX = -Math.sin(angles[i]);
          const perpY = Math.cos(angles[i]);
          const off0 = frac * r0 * spreadMul;
          const off1 = frac * r1 * spreadMul;
          const sx0 = pts0[i].x + perpX * off0;
          const sy0 = pts0[i].y + perpY * off0;
          const sx1 = pts1[i].x + perpX * off1;
          const sy1 = pts1[i].y + perpY * off1;

          // Subtle woven canvas-tooth skips give authentic synthetic-oil fabric texture
          const mx = (sx0 + sx1) * 0.5;
          const my = (sy0 + sy1) * 0.5;
          const weave =
            0.55 * paperTooth(mx, my, 0.34) +
            0.45 * (0.5 + 0.5 * Math.sin(mx * 0.42) * Math.sin(my * 0.42));
          if (weave < 0.24 + absF * 0.32 - pressure * 0.14) continue;

          ctx.beginPath();
          ctx.moveTo(sx0, sy0);
          ctx.lineTo(sx1, sy1);
          ctx.stroke();
        }
      }
      ctx.restore();
      return;
    }

    const isKnife = session.stampStyle === 'flat';
    const isSplitDry = session.stampStyle === 'textured';
    const bristleCount = Math.max(
      6,
      Math.min(20, Math.round(avgR * 0.38 + (isKnife ? 4 : isSplitDry ? 7 : 5) + fanFactor * 5))
    );
    const spreadMul =
      (isKnife ? 1.08 : isSplitDry ? 1.02 : 0.85) * (1 + fanFactor * 0.82);
    ctx.save();
    ctx.lineCap = isKnife ? 'butt' : 'round';
    ctx.lineJoin = 'round';

    const oilBoundPad = maxR * spreadMul * 1.35 + 4;
    for (let i = 0; i < pts0.length; i++) {
      expandBoundsForPoint(session, pts0[i].x, pts0[i].y, oilBoundPad);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, oilBoundPad);
    }

    // Rich wet under-body thins cleanly as bristles fan open or when painting dry
    const baseBodyAlpha = clamp(
      (isKnife ? 0.88 : 0.68) * (0.45 + session.wetness * 0.55) * (1 - fanFactor * 0.52),
      0,
      0.92
    );
    if (!isRibbon && !isSplitDry && baseBodyAlpha > 0.14 && dryFactor < 0.72) {
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${baseBodyAlpha})`;
      ctx.lineWidth = Math.max(1.2, avgR * (isKnife ? 2.25 : 1.88) * (1 + fanFactor * 0.25));
      for (let i = 0; i < pts0.length; i++) {
        ctx.beginPath();
        ctx.moveTo(pts0[i].x, pts0[i].y);
        ctx.lineTo(pts1[i].x, pts1[i].y);
        ctx.stroke();
      }
    }

    for (let b = 0; b < bristleCount; b++) {
      if (isSplitDry && b % 3 === 1 && nextRand(session) < 0.42) continue;
      const frac = bristleCount === 1 ? 0 : (b / (bristleCount - 1)) * 2 - 1;
      const fannedFrac =
        Math.sign(frac) * Math.pow(Math.abs(frac), 1 - fanFactor * 0.22);
      const bRgb = isRibbon
        ? hexToRgb(
            resolveSideBySideColor(
              session,
              bristleCount <= 1 ? 0.5 : b / (bristleCount - 1)
            )
          )
        : rgb;
      const ridgeDelta = b % 2 === 0 ? (isKnife ? 34 : 20 + session.wetness * 10) : isKnife ? -30 : -22;
      const tone = shiftRgbTone(bRgb, ridgeDelta);
      const baseAlpha = isRibbon
        ? 0.85
        : isSplitDry || dryFactor > 0.35
        ? 0.74
        : b % 3 === 0
        ? 0.62
        : 0.46;
      const alpha = clamp(baseAlpha * (1 + fanFactor * 0.28), 0.24, 0.94);
      ctx.strokeStyle = `rgba(${tone.r},${tone.g},${tone.b},${alpha})`;
      ctx.lineWidth = Math.max(
        0.65,
        (avgR * (isRibbon ? 2.15 : isSplitDry ? 1.25 : 1.9 - fanFactor * 0.38 - dryFactor * 0.3)) /
          bristleCount
      );

      for (let i = 0; i < pts0.length; i++) {
        const perpX = -Math.sin(angles[i]);
        const perpY = Math.cos(angles[i]);
        const off0 = fannedFrac * r0 * spreadMul;
        const off1 = fannedFrac * r1 * spreadMul;
        const sx0 = pts0[i].x + perpX * off0;
        const sy0 = pts0[i].y + perpY * off0;
        const sx1 = pts1[i].x + perpX * off1;
        const sy1 = pts1[i].y + perpY * off1;

        // Dry paint scumbles across paper tooth valleys
        if (dryFactor > 0.12) {
          const tooth = paperTooth((sx0 + sx1) * 0.5, (sy0 + sy1) * 0.5, 0.26);
          const skip = dryFactor * (0.26 + Math.abs(frac) * 0.34) * (1 - pressure * 0.28);
          if (tooth < skip) continue;
        }

        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }

  if (session.tool === 'acrylic') {
    if (session.brushFlavor === 'synthetic-acrylic') {
      // Synthetic Acrylic: wide flat synthetic-bristle head with fine parallel filament streaks & creamy body
      const bristleCount = Math.max(18, Math.min(34, Math.round(avgR * 0.62 + 12 + fanFactor * 6)));
      const spreadMul = 1.06 * (1 + fanFactor * 0.58);
      ctx.save();
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';

      // Smooth semi-opaque acrylic body underneath fine synthetic bristles
      const bodyAlpha = clamp(0.46 + session.wetness * 0.28, 0.32, 0.72);
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${bodyAlpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, avgR * 1.96);
      for (let i = 0; i < pts0.length; i++) {
        expandBoundsForPoint(session, pts0[i].x, pts0[i].y, maxR * (spreadMul * 1.3 + 0.16) + 4);
        expandBoundsForPoint(session, pts1[i].x, pts1[i].y, maxR * (spreadMul * 1.3 + 0.16) + 4);
        ctx.beginPath();
        ctx.moveTo(pts0[i].x, pts0[i].y);
        ctx.lineTo(pts1[i].x, pts1[i].y);
        ctx.stroke();
      }

      ctx.lineCap = 'round';
      for (let b = 0; b < bristleCount; b++) {
        const frac = bristleCount === 1 ? 0 : (b / (bristleCount - 1)) * 2 - 1;
        // Subtle deterministic per-filament stagger so top/bottom edges read like real synthetic bristles
        const tipHash = Math.sin(b * 12.9898 + 4.1414) * 43758.5453;
        const tipRand = tipHash - Math.floor(tipHash);
        if (tipRand < 0.14 && nextRand(session) < 0.28) continue;

        const bRgb = isRibbon
          ? hexToRgb(resolveSideBySideColor(session, bristleCount <= 1 ? 0.5 : b / (bristleCount - 1)))
          : rgb;
        const delta = b % 3 === 0 ? 22 : b % 2 === 0 ? -16 : 5;
        const tone = shiftRgbTone(bRgb, delta);
        const bAlpha = clamp((0.46 + tipRand * 0.36) * (0.85 + pressure * 0.2), 0.3, 0.88);
        ctx.strokeStyle = `rgba(${tone.r},${tone.g},${tone.b},${bAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.55, (avgR * (1.72 - tipRand * 0.35)) / bristleCount);

        for (let i = 0; i < pts0.length; i++) {
          const perpX = -Math.sin(angles[i]);
          const perpY = Math.cos(angles[i]);
          const alongX = Math.cos(angles[i]);
          const alongY = Math.sin(angles[i]);
          const stagger = (tipRand - 0.5) * avgR * 0.16;
          const off0 = frac * r0 * spreadMul;
          const off1 = frac * r1 * spreadMul;
          const sx0 = pts0[i].x + perpX * off0 + alongX * stagger;
          const sy0 = pts0[i].y + perpY * off0 + alongY * stagger;
          const sx1 = pts1[i].x + perpX * off1 + alongX * stagger;
          const sy1 = pts1[i].y + perpY * off1 + alongY * stagger;

          ctx.beginPath();
          ctx.moveTo(sx0, sy0);
          ctx.lineTo(sx1, sy1);
          ctx.stroke();
        }
      }
      ctx.restore();
      return;
    }

    const isFan = session.stampStyle === 'flat';
    const isDry = session.stampStyle === 'textured';
    const bristleCount = Math.max(
      7,
      Math.min(22, Math.round(avgR * 0.42 + (isFan ? 8 : 6) + fanFactor * 5))
    );
    const spreadMul =
      (isFan ? 1.38 : isDry ? 1.04 : 0.92) * (1 + fanFactor * 0.86);
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';

    const acrylicBoundPad = maxR * spreadMul * 1.35 + 4;
    for (let i = 0; i < pts0.length; i++) {
      expandBoundsForPoint(session, pts0[i].x, pts0[i].y, acrylicBoundPad);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, acrylicBoundPad);
    }

    const bodyAlpha = clamp(
      0.94 * (0.45 + session.wetness * 0.55) * (1 - fanFactor * 0.56),
      0,
      0.96
    );
    if (!isRibbon && !isDry && !isFan && bodyAlpha > 0.18 && dryFactor < 0.65) {
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${bodyAlpha})`;
      ctx.lineWidth = Math.max(1.2, avgR * 1.92 * (1 + fanFactor * 0.22));
      for (let i = 0; i < pts0.length; i++) {
        ctx.beginPath();
        ctx.moveTo(pts0[i].x, pts0[i].y);
        ctx.lineTo(pts1[i].x, pts1[i].y);
        ctx.stroke();
      }
    }

    ctx.lineCap = 'round';
    for (let b = 0; b < bristleCount; b++) {
      if (isDry && nextRand(session) < 0.34) continue;
      const frac = (b / (bristleCount - 1)) * 2 - 1;
      const fannedFrac =
        Math.sign(frac) * Math.pow(Math.abs(frac), 1 - fanFactor * 0.24);
      const bRgb = isRibbon
        ? hexToRgb(
            resolveSideBySideColor(
              session,
              bristleCount <= 1 ? 0.5 : b / (bristleCount - 1)
            )
          )
        : rgb;
      const isHighlight = b % 3 === 0;
      const tone = shiftRgbTone(bRgb, isHighlight ? 26 : -18);
      const bAlpha = clamp(
        (isRibbon ? 0.92 : isDry || isFan || dryFactor > 0.35 ? 0.86 : isHighlight ? 0.56 : 0.44) *
          (1 + fanFactor * 0.32),
        0.28,
        0.96
      );
      ctx.strokeStyle = `rgba(${tone.r},${tone.g},${tone.b},${bAlpha})`;
      ctx.lineWidth = Math.max(
        0.6,
        (avgR * (isRibbon ? 2.1 : isFan ? 1.55 : isDry ? 1.25 : 1.55 - fanFactor * 0.35 - dryFactor * 0.25)) /
          bristleCount
      );

      for (let i = 0; i < pts0.length; i++) {
        const perpX = -Math.sin(angles[i]);
        const perpY = Math.cos(angles[i]);
        const off0 = fannedFrac * r0 * spreadMul;
        const off1 = fannedFrac * r1 * spreadMul;
        const sx0 = pts0[i].x + perpX * off0;
        const sy0 = pts0[i].y + perpY * off0;
        const sx1 = pts1[i].x + perpX * off1;
        const sy1 = pts1[i].y + perpY * off1;

        if (dryFactor > 0.14) {
          const tooth = paperTooth((sx0 + sx1) * 0.5, (sy0 + sy1) * 0.5, 0.27);
          const skip = dryFactor * (0.28 + Math.abs(frac) * 0.34) * (1 - pressure * 0.28);
          if (tooth < skip) continue;
        }

        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawFourPointSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotation: number,
  rgb: { r: number; g: number; b: number },
  alpha: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);

  // Soft radial starlight halo
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.35);
  halo.addColorStop(0, `rgba(255,255,255,${alpha * 0.72})`);
  halo.addColorStop(0.35, `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha * 0.4})`);
  halo.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.35, 0, Math.PI * 2);
  ctx.fill();

  // Sharp 4-point diamond flare
  const inner = radius * 0.19;
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.quadraticCurveTo(inner * 0.35, -inner * 0.35, radius, 0);
  ctx.quadraticCurveTo(inner * 0.35, inner * 0.35, 0, radius);
  ctx.quadraticCurveTo(-inner * 0.35, inner * 0.35, -radius, 0);
  ctx.quadraticCurveTo(-inner * 0.35, -inner * 0.35, 0, -radius);
  ctx.closePath();

  const glint = shiftRgbTone(rgb, 110);
  ctx.fillStyle = `rgba(${glint.r},${glint.g},${glint.b},${alpha})`;
  ctx.fill();

  // Pure bright center dot
  ctx.fillStyle = `rgba(255,255,255,${alpha * 0.95})`;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(0.8, radius * 0.16), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points: number,
  rotation: number,
  rgb: { r: number; g: number; b: number },
  alpha: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);

  // Subtle starlight aura
  const aura = ctx.createRadialGradient(0, 0, outerR * 0.1, 0, 0, outerR * 1.55);
  aura.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha * 0.35})`);
  aura.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 1.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  const totalVerts = points * 2;
  for (let i = 0; i < totalVerts; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / points - Math.PI / 2;
    const vx = Math.cos(a) * r;
    const vy = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();

  ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`;
  ctx.fill();

  // Warm bright highlight center
  const core = shiftRgbTone(rgb, 95);
  ctx.fillStyle = `rgba(${core.r},${core.g},${core.b},${alpha * 0.72})`;
  ctx.beginPath();
  ctx.arc(0, 0, innerR * 0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSoapBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rgb: { r: number; g: number; b: number },
  alpha: number
): void {
  ctx.save();
  // Translucent glossy body with thin-film gradient
  const grad = ctx.createRadialGradient(
    cx - radius * 0.25,
    cy - radius * 0.25,
    radius * 0.08,
    cx,
    cy,
    radius
  );
  const iridescentA = shiftRgbTone(rgb, 80);
  grad.addColorStop(0, `rgba(255,255,255,${alpha * 0.14})`);
  grad.addColorStop(0.58, `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha * 0.09})`);
  grad.addColorStop(0.86, `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha * 0.42})`);
  grad.addColorStop(0.96, `rgba(${iridescentA.r},${iridescentA.g},${iridescentA.b},${alpha * 0.72})`);
  grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Crisp delicate glass rim
  ctx.strokeStyle = `rgba(${iridescentA.r},${iridescentA.g},${iridescentA.b},${alpha * 0.8})`;
  ctx.lineWidth = Math.max(0.8, radius * 0.065);
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.94, 0, Math.PI * 2);
  ctx.stroke();

  // Primary curved top-left window highlight
  ctx.fillStyle = `rgba(255,255,255,${alpha * 0.92})`;
  ctx.beginPath();
  ctx.ellipse(
    cx - radius * 0.34,
    cy - radius * 0.34,
    radius * 0.24,
    radius * 0.12,
    -Math.PI / 4,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Secondary pinpoint bounce highlight at bottom-right
  ctx.fillStyle = `rgba(255,255,255,${alpha * 0.6})`;
  ctx.beginPath();
  ctx.arc(cx + radius * 0.36, cy + radius * 0.38, Math.max(0.9, radius * 0.08), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBotanicalLeaf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  len: number,
  width: number,
  rotation: number,
  rgb: { r: number; g: number; b: number },
  alpha: number
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);

  const tipTone = shiftRgbTone(rgb, 26);
  const baseTone = shiftRgbTone(rgb, -24);
  const grad = ctx.createLinearGradient(-len * 0.5, 0, len * 0.5, 0);
  grad.addColorStop(0, `rgba(${baseTone.r},${baseTone.g},${baseTone.b},${alpha})`);
  grad.addColorStop(0.6, `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`);
  grad.addColorStop(1, `rgba(${tipTone.r},${tipTone.g},${tipTone.b},${alpha})`);

  ctx.beginPath();
  ctx.moveTo(-len * 0.5, 0);
  ctx.quadraticCurveTo(0, -width, len * 0.5, 0);
  ctx.quadraticCurveTo(0, width, -len * 0.5, 0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Delicate center vein
  const vein = shiftRgbTone(rgb, 48);
  ctx.strokeStyle = `rgba(${vein.r},${vein.g},${vein.b},${alpha * 0.55})`;
  ctx.lineWidth = Math.max(0.6, width * 0.12);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-len * 0.44, 0);
  ctx.lineTo(len * 0.38, 0);
  ctx.stroke();

  ctx.restore();
}

function drawGeometricTileSpan(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number,
  distanceAlongStroke: number
): void {
  const pts0 = getSymmetryPoints(x0, y0, session.canvasWidth, session.canvasHeight, session.symmetry);
  const pts1 = getSymmetryPoints(x1, y1, session.canvasWidth, session.canvasHeight, session.symmetry);
  const avgR = (r0 + r1) * 0.5;
  const maxR = Math.max(r0, r1);
  // Quantize gradient distance into smooth bands so multi-color geometric patterns hit the tile cache
  const quantizedDist = Math.floor(distanceAlongStroke / 48) * 48;
  const activeHex = resolvePaintColor(session, quantizedDist, Math.floor(distanceAlongStroke / 48));
  const pattern = getGeometricCanvasPattern(
    ctx,
    session.tool,
    session.stampStyle,
    activeHex,
    session.size,
    session.patternScale
  );
  if (!pattern) return;

  const canTransform =
    typeof pattern.setTransform === 'function' && typeof DOMMatrix !== 'undefined';
  const manualDeg = (session.patternAngleRad * 180) / Math.PI;
  const mode = session.patternPlacement;

  // MODE 1: FLOW CURVE — Watertight mitered ribbon slices that bend & wrap around curves organically
  if (mode === 'flow' && canTransform) {
    const segDx = x1 - x0;
    const segDy = y1 - y0;
    const segLen = Math.hypot(segDx, segDy);
    if (segLen < 0.2) return;

    const rawAngle = Math.atan2(segDy, segDx);
    if (session.flowSmoothedAngle === null) {
      session.flowSmoothedAngle = rawAngle;
    } else {
      const delta = Math.atan2(
        Math.sin(rawAngle - session.flowSmoothedAngle),
        Math.cos(rawAngle - session.flowSmoothedAngle)
      );
      session.flowSmoothedAngle += delta * 0.42;
    }
    const smoothAngle = session.flowSmoothedAngle;
    const symAngles = getSymmetryAngles(smoothAngle, session.symmetry);
    const distStart = Math.max(0, distanceAlongStroke - segLen);
    const nextEdges: { lx: number; ly: number; rx: number; ry: number; nx: number; ny: number }[] = [];

    ctx.save();
    for (let i = 0; i < pts0.length; i++) {
      const pA = pts0[i];
      const pB = pts1[i];
      const a = symAngles[i];
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const nx = -sinA;
      const ny = cosA;

      const matrix = new DOMMatrix()
        .translate(pA.x, pA.y)
        .rotate((a * 180) / Math.PI)
        .translate(-distStart, 0)
        .rotate(manualDeg);
      pattern.setTransform(matrix);
      ctx.fillStyle = pattern;

      expandBoundsForPoint(session, pA.x, pA.y, maxR + 8);
      expandBoundsForPoint(session, pB.x, pB.y, maxR + 8);

      const prevEdge = session.lastFlowEdges?.[i];
      const isSharpTurn = prevEdge ? prevEdge.nx * nx + prevEdge.ny * ny < 0.2 : false;

      // Paint rounded start cap (or clean elbow cap on sharp hairpin turns)
      if (!prevEdge || isSharpTurn) {
        ctx.beginPath();
        ctx.arc(pA.x, pA.y, Math.max(1.5, r0), 0, Math.PI * 2);
        ctx.fill();
      }

      const startL =
        prevEdge && !isSharpTurn
          ? { x: prevEdge.lx, y: prevEdge.ly }
          : { x: pA.x + nx * r0, y: pA.y + ny * r0 };
      const startR =
        prevEdge && !isSharpTurn
          ? { x: prevEdge.rx, y: prevEdge.ry }
          : { x: pA.x - nx * r0, y: pA.y - ny * r0 };

      const currL = { x: pB.x + nx * r1, y: pB.y + ny * r1 };
      const currR = { x: pB.x - nx * r1, y: pB.y - ny * r1 };

      // Slight 0.65px forward bleed eliminates sub-pixel hairline seams between adjacent slices
      const fwdX = cosA * 0.65;
      const fwdY = sinA * 0.65;

      ctx.beginPath();
      ctx.moveTo(startL.x, startL.y);
      ctx.lineTo(currL.x + fwdX, currL.y + fwdY);
      ctx.lineTo(currR.x + fwdX, currR.y + fwdY);
      ctx.lineTo(startR.x, startR.y);
      ctx.closePath();
      ctx.fill();

      nextEdges.push({ lx: currL.x, ly: currL.y, rx: currR.x, ry: currR.y, nx, ny });
    }
    ctx.restore();

    session.lastFlowEdges = nextEdges;
    session.geoPatternHasPainted = true;
    return;
  }

  // MODE 2: FOLLOW STROKE — Anchors at touch-down and auto-aligns to initial stroke direction
  if (mode === 'follow' && canTransform) {
    if (!session.patternAngleLocked) {
      const dxOrigin = x1 - session.patternOrigin.x;
      const dyOrigin = y1 - session.patternOrigin.y;
      const moveDist = Math.hypot(dxOrigin, dyOrigin);
      // Wait ~4px so micro-jitter on touch-down doesn't pick a noisy angle
      if (moveDist < 4) return;
      session.patternLockedAngleRad = Math.atan2(dyOrigin, dxOrigin);
      session.patternAngleLocked = true;
    }

    const symOrigins = getSymmetryPoints(
      session.patternOrigin.x,
      session.patternOrigin.y,
      session.canvasWidth,
      session.canvasHeight,
      session.symmetry
    );
    const symAngles = getSymmetryAngles(session.patternLockedAngleRad, session.symmetry);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, avgR * 2);

    for (let i = 0; i < pts0.length; i++) {
      const ox = symOrigins[i].x;
      const oy = symOrigins[i].y;
      const deg = (symAngles[i] * 180) / Math.PI + manualDeg;
      pattern.setTransform(new DOMMatrix().translate(ox, oy).rotate(deg));
      ctx.strokeStyle = pattern;

      // On the very first painted span, connect smoothly all the way back from the exact touch-down origin
      const fromX = session.geoPatternHasPainted ? pts0[i].x : ox;
      const fromY = session.geoPatternHasPainted ? pts0[i].y : oy;
      expandBoundsForPoint(session, fromX, fromY, maxR + 6);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, maxR + 6);

      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(pts1[i].x, pts1[i].y);
      ctx.stroke();
    }
    ctx.restore();

    session.geoPatternHasPainted = true;
    return;
  }

  // MODE 3: FIXED GRID — Canvas-locked world space (with optional manual Pattern Angle)
  if (canTransform) {
    pattern.setTransform(new DOMMatrix().rotate(manualDeg));
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = pattern;
  ctx.lineWidth = Math.max(2, avgR * 2);

  for (let i = 0; i < pts0.length; i++) {
    expandBoundsForPoint(session, pts0[i].x, pts0[i].y, maxR + 6);
    expandBoundsForPoint(session, pts1[i].x, pts1[i].y, maxR + 6);
    ctx.beginPath();
    ctx.moveTo(pts0[i].x, pts0[i].y);
    ctx.lineTo(pts1[i].x, pts1[i].y);
    ctx.stroke();
  }
  ctx.restore();
  session.geoPatternHasPainted = true;
}

function drawParallelStripesSpan(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number,
  angle: number,
  distanceAlongStroke: number
): void {
  const pts0 = getSymmetryPoints(x0, y0, session.canvasWidth, session.canvasHeight, session.symmetry);
  const pts1 = getSymmetryPoints(x1, y1, session.canvasWidth, session.canvasHeight, session.symmetry);
  const angles = getSymmetryAngles(angle, session.symmetry);
  const avgR = (r0 + r1) * 0.5;
  const maxR = Math.max(r0, r1);
  const activeHex = resolvePaintColor(session, distanceAlongStroke, session.stampIndex);
  const isRibbon = session.multiColorEnabled && session.multiColorOrientation === 'vertical';

  const bars = 4;
  const bandW = Math.max(1.2, (avgR * 1.92) / (bars * 1.95));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = bandW;

  for (let b = 0; b < bars; b++) {
    const frac = (b / (bars - 1)) * 2 - 1;
    ctx.strokeStyle = isRibbon
      ? resolveSideBySideColor(session, b / (bars - 1))
      : activeHex;
    for (let i = 0; i < pts0.length; i++) {
      const perpX = -Math.sin(angles[i]);
      const perpY = Math.cos(angles[i]);
      const off0 = frac * r0 * 0.82;
      const off1 = frac * r1 * 0.82;
      expandBoundsForPoint(session, pts0[i].x, pts0[i].y, maxR + 6);
      expandBoundsForPoint(session, pts1[i].x, pts1[i].y, maxR + 6);
      ctx.beginPath();
      ctx.moveTo(pts0[i].x + perpX * off0, pts0[i].y + perpY * off0);
      ctx.lineTo(pts1[i].x + perpX * off1, pts1[i].y + perpY * off1);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function stampGeometricPathNode(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x: number,
  y: number,
  angle: number,
  distanceAlongStroke: number
): void {
  const symPts = getSymmetryPoints(
    x,
    y,
    session.canvasWidth,
    session.canvasHeight,
    session.symmetry
  );
  const symAngles = getSymmetryAngles(angle, session.symmetry);
  const activeHex = resolvePaintColor(session, distanceAlongStroke, session.geoNodeCount);
  const pad = Math.max(10, session.size * 1.05);
  const prevAnchors = session.lastGeoAnchors;

  for (let i = 0; i < symPts.length; i++) {
    const pt = symPts[i];
    const prev = prevAnchors && prevAnchors[i] ? prevAnchors[i] : undefined;
    const nodeAngle =
      prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.4
        ? Math.atan2(pt.y - prev.y, pt.x - prev.x)
        : symAngles[i];
    expandBoundsForPoint(session, pt.x, pt.y, pad);
    if (prev) expandBoundsForPoint(session, prev.x, prev.y, pad);
    drawPathGeometricNode(
      ctx,
      session.tool,
      session.stampStyle,
      pt.x,
      pt.y,
      nodeAngle,
      session.size,
      activeHex,
      session.geoNodeCount,
      prev
    );
  }

  session.lastGeoAnchors = symPts.map((pt) => ({ x: pt.x, y: pt.y }));
  session.geoNodeCount += 1;
}

function stampSinglePoint(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x: number,
  y: number,
  pressure: number,
  distanceAlongStroke: number,
  strokeAngle = session.lastAngle,
  overrideHex?: string
): void {
  const { tool, size, scatterRandomness } = session;
  session.stampIndex += 1;
  const activeHex = overrideHex ?? resolvePaintColor(session, distanceAlongStroke, session.stampIndex);
  const rgb = hexToRgb(activeHex);
  const symPts = getSymmetryPoints(
    x,
    y,
    session.canvasWidth,
    session.canvasHeight,
    session.symmetry
  );
  const symAngles = getSymmetryAngles(strokeAngle, session.symmetry);

  // Phase 4: Exposed Brush Studio Shader & Custom .ABR Tip Pipeline
  if (
    tool !== 'eraser' &&
    session.shaderParams &&
    (session.shaderParams.enabled ||
      Boolean(session.shaderParams.tipImageDataUrl) ||
      Boolean(session.shaderParams.proceduralTipId) ||
      session.shaderParams.tipShape !== 'default')
  ) {
    renderShaderBrushStamp(
      ctx,
      session,
      session.shaderParams,
      symPts,
      symAngles,
      pressure,
      distanceAlongStroke,
      activeHex,
      rgb
    );
    return;
  }

  // Seamless geometric tile brushes (Brick, Fabric, Grid, Halftone, Waves,
  // Crosshatch, Art Deco, Chain-Link Fence, Fishnet/Hex/Lace, Tile/Parquet, Metal Plate, Quilt)
  if (isGeometricTileTool(tool, session.stampStyle)) {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.5);
    const pattern = getGeometricCanvasPattern(
      ctx,
      tool,
      session.stampStyle,
      activeHex,
      size,
      session.patternScale
    );
    if (pattern) {
      const canTransform =
        typeof pattern.setTransform === 'function' && typeof DOMMatrix !== 'undefined';
      const manualDeg = (session.patternAngleRad * 180) / Math.PI;
      ctx.save();
      for (let i = 0; i < symPts.length; i++) {
        const p = symPts[i];
        if (canTransform) {
          if (session.patternPlacement === 'fixed') {
            pattern.setTransform(new DOMMatrix().rotate(manualDeg));
          } else {
            pattern.setTransform(
              new DOMMatrix()
                .translate(p.x, p.y)
                .rotate((symAngles[i] * 180) / Math.PI + manualDeg)
            );
          }
        }
        ctx.fillStyle = pattern;
        expandBoundsForPoint(session, p.x, p.y, r + 6);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.5, r), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      session.geoPatternHasPainted = true;
    }
    return;
  }

  // Arc-length locked interlocking path brushes (Chains, Barbed Wire, Iron Picket Rail, Rope, Braid, Stitch)
  if (isPathGeometricTool(tool, session.stampStyle)) {
    if (tool === 'stripes' && session.stampStyle === 'classic') {
      const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.5);
      drawParallelStripesSpan(ctx, session, x, y, r, x + 0.1, y, r, strokeAngle, distanceAlongStroke);
      return;
    }
    stampGeometricPathNode(ctx, session, x, y, strokeAngle, distanceAlongStroke);
    session.nextGeoDist = distanceAlongStroke + getPathGeometricStep(tool, session.stampStyle, size);
    return;
  }

  if (tool === 'pen' || tool === 'brush') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.5);
    const isBrush = tool === 'brush';
    const pBucket = clamp(Math.round(pressure * 4), 0, 4);

    if (session.stampStyle === 'flat') {
      // Filbert Flat: directional painterly oval with softly feathered wash edge
      const rx = Math.max(0.8, r * 1.32);
      const ry = Math.max(0.45, r * 0.42);
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, rx + 3);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(symAngles[idx] + 0.36);
        if (isBrush && rx >= 2.2) {
          ctx.scale(1, ry / rx);
          const grad = ctx.createRadialGradient(0, 0, rx * 0.52, 0, 0, rx);
          grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.92)`);
          grad.addColorStop(0.76, `rgba(${rgb.r},${rgb.g},${rgb.b},0.78)`);
          grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = activeHex;
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      return;
    }

    if (session.stampStyle === 'fine') {
      const fineR = Math.max(0.45, r * 0.52);
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, fineR + 2);
        ctx.fillStyle = activeHex;
        ctx.beginPath();
        ctx.arc(p.x, p.y, fineR, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (session.stampStyle === 'textured') {
      if (!isBrush) {
        const perpSpread = Math.max(1.2, r * 0.95);
        const dotCount = 2;
        for (let idx = 0; idx < symPts.length; idx++) {
          const p = symPts[idx];
          const nx = -Math.sin(symAngles[idx]);
          const ny = Math.cos(symAngles[idx]);
          expandBoundsForPoint(session, p.x, p.y, perpSpread + r * 0.4 + 2);
          for (let d = 0; d < dotCount; d++) {
            const off = (nextRand(session) - 0.5) * 2 * perpSpread;
            const along = (nextRand(session) - 0.5) * perpSpread * 0.7;
            const tx = Math.cos(symAngles[idx]);
            const ty = Math.sin(symAngles[idx]);
            const dotR = Math.max(0.55, r * (0.14 + nextRand(session) * 0.14));
            ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${(0.72 + nextRand(session) * 0.26).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(p.x + nx * off + tx * along, p.y + ny * off + ty * along, dotR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        return;
      }
      const kind: DryMediaKind = 'gouacheDry';
      const rx = Math.max(0.9, r * 1.24);
      const ry = Math.max(0.7, r * 0.62);
      const flow = clamp(0.42 + pressure * 0.44, 0.32, 0.88);
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, Math.max(rx, ry) + 3);
        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          rx,
          ry,
          symAngles[idx],
          0.48,
          rgb,
          kind,
          pBucket,
          flow
        );
      }
      return;
    }

    // Classic Pen (crisp tapered ink) vs Classic Brush (feathered sable round paint)
    if (isBrush && r >= 2.2) {
      const outerR = r * 1.08;
      const sprite = getTintedUnitRadialSprite('brush', rgb);
      if (sprite) {
        for (const p of symPts) {
          expandBoundsForPoint(session, p.x, p.y, outerR + 2);
          ctx.drawImage(sprite, p.x - outerR, p.y - outerR, outerR * 2, outerR * 2);
        }
      } else {
        ctx.fillStyle = activeHex;
        for (const p of symPts) {
          expandBoundsForPoint(session, p.x, p.y, outerR + 2);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      ctx.fillStyle = activeHex;
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r + 2);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  if (tool === 'eraser') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.5);
    const style = session.eraserStyle;
    const pBucket = clamp(Math.round(pressure * 4), 0, 4);
    ctx.save();

    if (style === 'soft') {
      const outerR = Math.max(1.5, r * 1.28);
      const coreAlpha = clamp(0.18 + pressure * 0.22, 0.12, 0.42);
      const softSprite = getUnitRadialMask('softEraser');
      if (softSprite) {
        ctx.globalAlpha *= coreAlpha;
        for (const p of symPts) {
          expandBoundsForPoint(session, p.x, p.y, outerR + 3);
          ctx.drawImage(softSprite, p.x - outerR, p.y - outerR, outerR * 2, outerR * 2);
        }
      }
      ctx.restore();
      return;
    }

    if (style === 'kneaded') {
      // Gentle pressure-sensitive putty eraser: lifts tone softly across paper grain
      const rx = Math.max(1.6, r * 1.16);
      const ry = Math.max(1.2, r * 0.82);
      const liftAlpha = clamp(0.05 + pressure * 0.15, 0.04, 0.22);
      const blackRgb = { r: 0, g: 0, b: 0 };
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, rx * 1.25 + 3);
        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          rx,
          ry,
          symAngles[idx] + 0.32,
          0.74,
          blackRgb,
          'pastel',
          pBucket,
          liftAlpha
        );
      }
      ctx.restore();
      return;
    }

    if (style === 'textured') {
      // World-locked dry paper-tooth grain eraser: lifts charcoal/pastel cleanly off paper peaks
      const rx = Math.max(1.5, r * 1.08);
      const ry = Math.max(1.2, r * 0.92);
      const liftAlpha = clamp(0.32 + pressure * 0.44, 0.24, 0.78);
      const blackRgb = { r: 0, g: 0, b: 0 };
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, rx + 4);
        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          rx,
          ry,
          symAngles[idx],
          0.56,
          blackRgb,
          'charcoal',
          pBucket,
          liftAlpha
        );
      }
      ctx.restore();
      return;
    }

    // Default 'hard' clean edge eraser
    ctx.fillStyle = '#000000';
    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r + 2);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (tool === 'oil' || tool === 'acrylic' || tool === 'hair' || tool === 'light') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.5);
    drawMultiFilamentSpan(
      ctx,
      session,
      x - Math.cos(strokeAngle) * 0.4,
      y - Math.sin(strokeAngle) * 0.4,
      r,
      x + Math.cos(strokeAngle) * 0.4,
      y + Math.sin(strokeAngle) * 0.4,
      r,
      strokeAngle,
      distanceAlongStroke,
      pressure
    );
    return;
  }

  const fanFactor = computeBristleFanFactor(session, pressure);

  // PENCIL: World-locked fibrous graphite paper tooth (HB Point, Side Shading, or 6B Soft)
  if (tool === 'pencil') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.48);
    const isPrimary = session.brushFlavor === 'primary-pencil';
    const isFine = session.stampStyle === 'fine';
    const isBlock = session.stampStyle === 'block';
    const isFlat = session.stampStyle === 'flat';
    const isHatch = session.stampStyle === 'textured';
    const pBucket = clamp(Math.round(pressure * 4), 0, 4);

    if (isFine) {
      const fineR = Math.max(0.45, r * 0.42);
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        const tooth = 0.48 + 0.52 * paperTooth(p.x, p.y, 0.96);
        expandBoundsForPoint(session, p.x, p.y, fineR + 2);
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${clamp((0.52 + pressure * 0.42) * tooth, 0.24, 0.92).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, fineR, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (isBlock) {
      const rx = Math.max(1.2, r * 1.24 * (1 + fanFactor * 0.25));
      const ry = Math.max(1.0, r * 0.92);
      const flow = clamp(0.58 * (0.55 + pressure * 0.52), 0.26, 0.92);
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, Math.max(rx, ry) + 4);
        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          rx,
          ry,
          symAngles[idx] + 0.24,
          0.52,
          rgb,
          'pencilRough',
          pBucket,
          flow
        );
      }
      return;
    }

    if (isFlat) {
      const haloR = Math.max(2.2, r * 1.95 * (1 + fanFactor * 0.3));
      const shadeAngle =
        session.pointerType === 'pen' && session.sPenAzimuthEnabled
          ? session.tiltAzimuthRad
          : strokeAngle;
      const flatSprite = getTintedUnitRadialSprite('pencilFlat', rgb);
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, haloR + 5);
        const tooth = 0.62 + 0.38 * paperTooth(p.x, p.y, 0.78);
        const aCore = clamp((0.26 + pressure * 0.34) * tooth, 0.14, 0.62);
        if (flatSprite) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(shadeAngle);
          ctx.scale(1.18, 0.78);
          ctx.globalAlpha *= aCore;
          ctx.drawImage(flatSprite, -haloR, -haloR, haloR * 2, haloR * 2);
          ctx.restore();
        }
        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          haloR * 0.85,
          haloR * 0.56,
          shadeAngle,
          0.42,
          rgb,
          'pencil',
          pBucket,
          clamp(0.24 + pressure * 0.22, 0.14, 0.48)
        );
      }
      return;
    }

    if (isHatch) {
      const hatchHalfLen = Math.max(4.5, r * 2.15);
      const lineW = Math.max(0.75, r * 0.16);
      const hatchAngle =
        (session.pointerType === 'pen' && session.sPenAzimuthEnabled
          ? session.tiltAzimuthRad
          : -Math.PI / 4) +
        (nextRand(session) - 0.5) * 0.08;
      const hx = Math.cos(hatchAngle);
      const hy = Math.sin(hatchAngle);
      const stepPx = Math.max(1.0, lineW * 1.15);
      const subSteps = Math.max(6, Math.min(36, Math.ceil((hatchHalfLen * 2) / stepPx)));
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, hatchHalfLen + 4);
        for (let s = 0; s <= subSteps; s++) {
          const frac = (s / subSteps) * 2 - 1;
          const px = p.x + hx * frac * hatchHalfLen;
          const py = p.y + hy * frac * hatchHalfLen;
          const tooth = 0.45 + 0.55 * paperTooth(px, py, 0.88);
          const alpha = clamp((0.36 + pressure * 0.44) * tooth, 0.16, 0.78);
          ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, lineW * (0.82 + 0.36 * tooth), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    const jitter = r * (isPrimary ? 0.03 + scatterRandomness * 0.1 : 0.04 + scatterRandomness * 0.24);
    const jx = (nextRand(session) - 0.5) * jitter;
    const jy = (nextRand(session) - 0.5) * jitter;
    const rx = Math.max(0.8, r * (isPrimary ? 0.9 : 0.94) * (1 + fanFactor * 0.28));
    const ry = Math.max(0.8, r * (isPrimary ? 0.86 : 0.9));
    const flow = clamp((isPrimary ? 0.62 : 0.54) * (0.52 + pressure * 0.58), 0.2, 0.92);

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, Math.max(rx, ry) + 4);
      if (r < 2.3) {
        const toothMod = isPrimary ? 0.42 + 0.58 * paperTooth(cx, cy, 0.92) : 1;
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${clamp((0.46 + pressure * 0.48) * toothMod, 0.22, 0.94).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(0.45, r * (isPrimary ? 0.82 : 0.85)), 0, Math.PI * 2);
        ctx.fill();
      } else {
        stampWorldTexturedDab(
          ctx,
          cx,
          cy,
          rx,
          ry,
          symAngles[idx],
          isPrimary ? 0.24 : 0.36,
          rgb,
          'pencil',
          pBucket,
          flow
        );
      }
    }
    return;
  }

  // CRAYON: Natural waxy paper-ridge buildup (Classic Wax, Broad Rubbing, or Dry Crumb)
  if (tool === 'crayon') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.54);
    const isBroad = session.stampStyle === 'flat';
    const isCrumb = session.stampStyle === 'textured';
    const pBucket = clamp(Math.round(pressure * 4), 0, 4);
    const kind: DryMediaKind = isCrumb ? 'crayonCrumb' : 'crayon';
    const jitter = r * (0.04 + scatterRandomness * 0.22);
    const jx = (nextRand(session) - 0.5) * jitter;
    const jy = (nextRand(session) - 0.5) * jitter;

    const rx = isBroad
      ? Math.max(1.8, r * (1.72 + fanFactor * 0.45))
      : Math.max(1.4, r * (isCrumb ? 1.18 : 1.05) * (1 + fanFactor * 0.24));
    const ry = isBroad
      ? Math.max(1.1, r * (0.56 + fanFactor * 0.2))
      : Math.max(1.3, r * (isCrumb ? 1.05 : 0.96));
    const flow = clamp((isCrumb ? 0.44 : 0.56) * (0.58 + pressure * 0.5), 0.26, 0.9);
    const rot = isBroad
      ? session.pointerType === 'pen' && session.sPenAzimuthEnabled
        ? session.tiltAzimuthRad
        : -0.4
      : strokeAngle;

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, Math.max(rx, ry) + 5);
      stampWorldTexturedDab(
        ctx,
        cx,
        cy,
        rx,
        ry,
        isBroad ? rot : symAngles[idx],
        isCrumb ? 0.52 : 0.34,
        rgb,
        kind,
        pBucket,
        flow
      );
    }
    return;
  }

  // CHARCOAL: Velvety compressed carbon tooth (Compressed, Vine Stick, Dusty Shade, or Charcoal Blend)
  if (tool === 'charcoal') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.58);
    if (session.brushFlavor === 'charcoal-blend') {
      // Charcoal Blend: diagonally slanted, powdery, smoky soft-edge charcoal blending stick
      const rx = Math.max(1.8, r * 1.42 * (1 + fanFactor * 0.25));
      const ry = Math.max(1.3, r * 0.72);
      const slant =
        session.pointerType === 'pen' && session.sPenAzimuthEnabled
          ? session.tiltAzimuthRad
          : -0.28;
      const pBucket = clamp(Math.round(pressure * 2.6), 0, 4);
      const flow = clamp(0.16 + pressure * 0.18, 0.12, 0.36);

      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, Math.max(rx, ry) + 6);
        // Subtle velvety carbon fog under-layer
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(slant);
        ctx.scale(1, ry / rx);
        const fog = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * 1.05);
        fog.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${(flow * 0.42).toFixed(3)})`);
        fog.addColorStop(0.65, `rgba(${rgb.r},${rgb.g},${rgb.b},${(flow * 0.18).toFixed(3)})`);
        fog.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = fog;
        ctx.beginPath();
        ctx.arc(0, 0, rx * 1.05, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          rx,
          ry,
          slant,
          0.84,
          rgb,
          'charcoal',
          pBucket,
          flow
        );
      }
      return;
    }

    const isStick = session.stampStyle === 'flat';
    const isDust = session.stampStyle === 'textured';
    const pBucket = clamp(Math.round((isDust ? pressure * 0.72 : pressure) * 4), 0, 4);
    const jitter = r * (0.04 + scatterRandomness * 0.22);
    const jx = (nextRand(session) - 0.5) * jitter;
    const jy = (nextRand(session) - 0.5) * jitter;

    const rx = isStick
      ? Math.max(2, r * (1.82 + fanFactor * 0.5))
      : Math.max(1.6, r * (isDust ? 1.48 : 1.18) * (1 + fanFactor * 0.32));
    const ry = isStick
      ? Math.max(1.2, r * (0.48 + fanFactor * 0.2))
      : Math.max(1.5, r * (isDust ? 1.38 : 0.94));
    const flow = clamp(
      (isDust ? 0.24 : isStick ? 0.42 : 0.48) * (0.5 + pressure * 0.56),
      0.14,
      0.82
    );
    const stickAngle =
      session.pointerType === 'pen' && session.sPenAzimuthEnabled
        ? session.tiltAzimuthRad
        : -0.45;

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, Math.max(rx, ry) + 6);

      // Soft smudgy carbon aura + crisp world-locked charcoal paper tooth
      stampWorldTexturedDab(
        ctx,
        cx,
        cy,
        rx,
        ry,
        isStick ? stickAngle : symAngles[idx] + 0.25,
        isDust ? 0.78 : isStick ? 0.44 : 0.58,
        rgb,
        'charcoal',
        pBucket,
        flow
      );
    }
    return;
  }

  if (tool === 'fur') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.68);
    const isRake = session.stampStyle === 'flat';
    const isFluff = session.stampStyle === 'textured';
    const tuftCount = Math.max(
      4,
      Math.min(16, Math.ceil(r * (isRake ? 0.36 : isFluff ? 0.42 : 0.28) + 3 + fanFactor * 3))
    );
    const hairs: {
      perpOff: number;
      alongOff: number;
      len: number;
      fanAngle: number;
      curveBow: number;
      baseHalfW: number;
      toneDelta: number;
      alpha: number;
    }[] = [];

    for (let i = 0; i < tuftCount; i++) {
      const signed = tuftCount === 1 ? 0 : (i / (tuftCount - 1)) * 2 - 1;
      const spreadRange =
        ((isRake ? 1.55 : isFluff ? 1.25 : 0.72) + scatterRandomness * 0.85) *
        (1 + fanFactor * 0.68);
      const outwardFan = signed * fanFactor * 0.42;
      hairs.push({
        perpOff: isRake
          ? signed * 0.5 * r * spreadRange
          : (nextRand(session) - 0.5) * r * spreadRange,
        alongOff: (nextRand(session) - 0.5) * r * (isFluff ? 0.75 : 0.35 + scatterRandomness * 0.4),
        len: r * ((isFluff ? 0.72 : 1.02) + nextRand(session) * (0.52 + scatterRandomness * 0.65)),
        fanAngle:
          outwardFan +
          (isRake
            ? (nextRand(session) - 0.5) * 0.16
            : (nextRand(session) - 0.5) * ((isFluff ? 0.92 : 0.26) + scatterRandomness * 0.55)),
        curveBow: (nextRand(session) - 0.5) * 0.22,
        baseHalfW: Math.max(0.4, r * ((isFluff ? 0.038 : 0.052) + nextRand(session) * 0.048)),
        toneDelta: (nextRand(session) - 0.45) * 44,
        alpha: (isFluff ? 0.28 : 0.42) + nextRand(session) * 0.42,
      });
    }

    ctx.save();
    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      const baseAngle = symAngles[idx];
      const perpX = -Math.sin(baseAngle);
      const perpY = Math.cos(baseAngle);
      const dirX = Math.cos(baseAngle);
      const dirY = Math.sin(baseAngle);
      expandBoundsForPoint(session, p.x, p.y, r * (2.6 + fanFactor * 1.1) + 8);

      for (const h of hairs) {
        const sx = p.x + perpX * h.perpOff + dirX * h.alongOff;
        const sy = p.y + perpY * h.perpOff + dirY * h.alongOff;
        const a = baseAngle + h.fanAngle;
        const hx = Math.cos(a);
        const hy = Math.sin(a);
        const hpx = -hy;
        const hpy = hx;
        const ex = sx + hx * h.len;
        const ey = sy + hy * h.len;
        const mx = (sx + ex) * 0.5 + hpx * h.len * h.curveBow;
        const my = (sy + ey) * 0.5 + hpy * h.len * h.curveBow;
        const tone = shiftRgbTone(rgb, h.toneDelta);

        // Tapered pointed fur filament (soft root to fine pointed hair tip)
        ctx.fillStyle = `rgba(${tone.r},${tone.g},${tone.b},${h.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(sx + hpx * h.baseHalfW, sy + hpy * h.baseHalfW);
        ctx.quadraticCurveTo(
          mx + hpx * h.baseHalfW * 0.45,
          my + hpy * h.baseHalfW * 0.45,
          ex,
          ey
        );
        ctx.quadraticCurveTo(
          mx - hpx * h.baseHalfW * 0.45,
          my - hpy * h.baseHalfW * 0.45,
          sx - hpx * h.baseHalfW,
          sy - hpy * h.baseHalfW
        );
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  if (tool === 'grass') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const isFan = session.stampStyle === 'flat';
    const isSprig = session.stampStyle === 'textured';
    const bladeCount = Math.max(
      3,
      Math.min(11, Math.ceil(r * (isFan ? 0.24 : 0.16) + (isFan ? 4 : 2)))
    );
    const blades: {
      ox: number;
      oy: number;
      height: number;
      bend: number;
      baseW: number;
      toneDelta: number;
      alpha: number;
    }[] = [];

    for (let i = 0; i < bladeCount; i++) {
      const fanFrac = bladeCount === 1 ? 0 : (i / (bladeCount - 1)) * 2 - 1;
      blades.push({
        ox: isFan
          ? fanFrac * r * 0.62
          : (nextRand(session) - 0.5) * r * ((isSprig ? 1.6 : 1.0) + scatterRandomness * 1.1),
        oy: (nextRand(session) - 0.5) * r * (isSprig ? 0.75 : 0.35 + scatterRandomness * 0.4),
        height: r * ((isFan ? 1.35 : 1.1) + nextRand(session) * (0.72 + scatterRandomness * 0.9)),
        bend: isFan
          ? fanFrac * r * 1.3
          : (nextRand(session) - 0.5) * r * (0.9 + scatterRandomness * 1.3),
        baseW: Math.max(1.4, r * (0.14 + nextRand(session) * 0.12)),
        toneDelta: (nextRand(session) - 0.45) * 44,
        alpha: 0.74 + nextRand(session) * 0.24,
      });
    }

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 3.4 + 10);
      for (const b of blades) {
        const bx = p.x + b.ox;
        const by = p.y + b.oy;
        const tipX = bx + b.bend;
        const tipY = by - b.height;
        const ctrlX = bx + b.bend * 0.32;
        const ctrlY = by - b.height * 0.56;
        const tone = shiftRgbTone(rgb, b.toneDelta);

        ctx.fillStyle = `rgba(${tone.r},${tone.g},${tone.b},${b.alpha})`;
        ctx.beginPath();
        ctx.moveTo(bx - b.baseW * 0.5, by);
        ctx.quadraticCurveTo(ctrlX - b.baseW * 0.18, ctrlY, tipX, tipY);
        ctx.quadraticCurveTo(ctrlX + b.baseW * 0.25, ctrlY, bx + b.baseW * 0.5, by);
        ctx.closePath();
        ctx.fill();
      }
    }
    return;
  }

  // WATER (WATERCOLOR): Authentic velvety wet watercolor washes with soft bleeding
  // diffusion edges, luminous translucent glazing, and world-locked cold-press cotton grain
  if (tool === 'water') {
    const wet = session.wetness;
    const isCoarseWc = session.brushFlavor === 'coarse-watercolor';
    const isFlatGlaze = !isCoarseWc && session.stampStyle === 'flat';
    const isWetBloom = !isCoarseWc && session.stampStyle === 'textured';
    const baseR =
      computeTaperedRadius(session, pressure, distanceAlongStroke, 0.54) *
      (1 + fanFactor * 0.32);

    // Wide wet bleeding halo expands softly into damp paper fibers as wetness increases
    const bleedExpand = isCoarseWc
      ? 1.24 + wet * 0.44
      : isFlatGlaze
      ? 1.12 + wet * 0.22
      : isWetBloom
      ? 1.1 + wet * 0.4
      : 1.08 + wet * 0.38;
    const outerR = Math.max(2.6, baseR * bleedExpand);

    const jitter = baseR * (isCoarseWc ? 0.06 + scatterRandomness * 0.22 : 0.025 + scatterRandomness * 0.15);
    const jx = (nextRand(session) - 0.5) * jitter;
    const jy = (nextRand(session) - 0.5) * jitter;

    const lobeAngleA = nextRand(session) * Math.PI * 2;
    const lobeAngleB = lobeAngleA + 1.85 + nextRand(session) * 1.4;
    const lobeAngleC = lobeAngleB + 1.9 + nextRand(session) * 1.2;
    const lobeDistFactor = (isCoarseWc ? 0.14 : 0.08) + wet * 0.09 + scatterRandomness * 0.06;

    // Soft feathered washes upscale seamlessly from 96×96, cutting scratch pixel fill by >55%
    const bufHalf = Math.max(16, Math.min(48, Math.ceil(outerR)));
    const bufSize = bufHalf * 2;
    const worldScale = outerR / bufHalf;
    const dab = getWatercolorDabBuffer(bufSize);

    // Smooth pressure-responsive per-dab flow with gentle density compensation at large brush spacing
    const tapBoost = distanceAlongStroke <= 0.5 ? 1.45 : 1;
    const largeSpacingComp = baseR > 32 ? clamp(1 + ((baseR - 32) / 90) * 0.14, 1, 1.14) : 1;
    const dabFlow = clamp(
      (isCoarseWc
        ? 0.13 + pressure * 0.21 + (1 - wet) * 0.04
        : isFlatGlaze
        ? 0.14 + pressure * 0.19 + (1 - wet) * 0.06
        : isWetBloom
        ? 0.13 + pressure * 0.2 + (1 - wet) * 0.05
        : 0.15 + pressure * 0.24 + (1 - wet) * 0.06) *
        tapBoost *
        largeSpacingComp,
      0.11,
      0.58
    );

    const wetBucket = Math.round(clamp(wet, 0, 1) * 10);
    const coreSprite = dab
      ? getWatercolorEnvelopeSprite(
          isCoarseWc ? 'coarse' : isFlatGlaze ? 'flat' : isWetBloom ? 'bloom' : 'classic',
          wetBucket
        )
      : null;
    const lobeSprite =
      dab && !isFlatGlaze ? getWatercolorEnvelopeSprite('lobe', wetBucket) : null;
    const grainPattern = dab ? getWatercolorWetGrainPattern(dab.ctx, wet) : null;
    const rgbStr = `rgb(${rgb.r},${rgb.g},${rgb.b})`;

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, outerR * 1.18 + 8);

      if (!dab || !coreSprite) {
        const fallback = ctx.createRadialGradient(cx, cy, 0, cx, cy, outerR);
        fallback.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${dabFlow})`);
        fallback.addColorStop(0.55, `rgba(${rgb.r},${rgb.g},${rgb.b},${dabFlow * 0.6})`);
        fallback.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = fallback;
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      const { canvas: dabCanvas, ctx: dctx } = dab;
      dctx.setTransform(1, 0, 0, 1, 0, 0);
      dctx.globalCompositeOperation = 'source-over';
      dctx.globalAlpha = 1;
      dctx.clearRect(0, 0, bufSize, bufSize);

      // Pass 1: Stamp cached soft organic wet-diffusion alpha envelope & fiber lobes
      if (isFlatGlaze) {
        dctx.save();
        dctx.translate(bufHalf, bufHalf);
        dctx.rotate(symAngles[idx]);
        dctx.scale(1, 0.44 + fanFactor * 0.16);
        dctx.drawImage(coreSprite, -bufHalf, -bufHalf, bufSize, bufSize);
        dctx.restore();
      } else {
        dctx.drawImage(coreSprite, 0, 0, bufSize, bufSize);
        if (lobeSprite) {
          const offR = bufHalf * lobeDistFactor;
          const lobeR = bufHalf * (isCoarseWc || isWetBloom ? 0.78 : 0.84);
          const lobeD = lobeR * 2;
          const lobeCount = isCoarseWc ? 3 : isWetBloom ? 1 : 2;
          if (isCoarseWc || !isWetBloom) {
            for (let k = 0; k < lobeCount; k++) {
              const ang = k === 0 ? lobeAngleA : k === 1 ? lobeAngleB : lobeAngleC;
              const lx = bufHalf + Math.cos(ang) * offR;
              const ly = bufHalf + Math.sin(ang) * offR;
              dctx.drawImage(lobeSprite, lx - lobeR, ly - lobeR, lobeD, lobeD);
            }
          } else {
            const lx = bufHalf + Math.cos(lobeAngleA) * offR;
            const ly = bufHalf + Math.sin(lobeAngleA) * offR;
            dctx.drawImage(lobeSprite, lx - lobeR, ly - lobeR, lobeD, lobeD);
          }
        }
      }

      // Pass 2: Modulate alpha with cached world-locked cold-press cotton-rag grain
      if (grainPattern) {
        dctx.globalCompositeOperation = 'destination-in';
        if (typeof DOMMatrix !== 'undefined' && grainPattern.setTransform) {
          if (!watercolorGrainMatrix) watercolorGrainMatrix = new DOMMatrix();
          const invWorldScale = 1 / worldScale;
          watercolorGrainMatrix.a = invWorldScale;
          watercolorGrainMatrix.b = 0;
          watercolorGrainMatrix.c = 0;
          watercolorGrainMatrix.d = invWorldScale;
          watercolorGrainMatrix.e = bufHalf - cx * invWorldScale;
          watercolorGrainMatrix.f = bufHalf - cy * invWorldScale;
          grainPattern.setTransform(watercolorGrainMatrix);
        }
        dctx.fillStyle = grainPattern;
        dctx.fillRect(0, 0, bufSize, bufSize);
      }

      // Pass 3: Apply current watercolor pigment hue cleanly without rebuilding grain tiles
      dctx.globalCompositeOperation = 'source-in';
      dctx.fillStyle = rgbStr;
      dctx.fillRect(0, 0, bufSize, bufSize);

      // Pass 4: Blit textured soft wet wash dab onto live stroke canvas
      ctx.save();
      ctx.globalAlpha *= dabFlow;
      ctx.drawImage(
        dabCanvas,
        0,
        0,
        bufSize,
        bufSize,
        cx - outerR,
        cy - outerR,
        outerR * 2,
        outerR * 2
      );
      ctx.restore();
    }
    return;
  }

  // BUBBLES: Soap Orb, Twin Pair, or Micro Foam!
  if (tool === 'bubbles') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const isTwin = session.stampStyle === 'flat';
    const isFoam = session.stampStyle === 'textured';
    const count = isFoam ? 4 : isTwin ? 2 : scatterRandomness > 0.45 && nextRand(session) > 0.55 ? 2 : 1;
    const items: { ox: number; oy: number; br: number; alpha: number }[] = [];
    for (let i = 0; i < count; i++) {
      if (isTwin) {
        items.push({
          ox: i === 0 ? -r * 0.46 : r * 0.56,
          oy: i === 0 ? -r * 0.18 : r * 0.3,
          br: Math.max(4, r * (i === 0 ? 0.88 : 0.6)),
          alpha: 0.86,
        });
      } else if (isFoam) {
        const a = nextRand(session) * Math.PI * 2;
        const dist = nextRand(session) * r * 1.45;
        items.push({
          ox: Math.cos(a) * dist,
          oy: Math.sin(a) * dist,
          br: Math.max(3.5, r * (0.34 + nextRand(session) * 0.38)),
          alpha: 0.78 + nextRand(session) * 0.2,
        });
      } else {
        const a = nextRand(session) * Math.PI * 2;
        const dist = nextRand(session) * r * (0.28 + scatterRandomness * 1.5);
        const sizeScale = 0.62 + nextRand(session) * (0.52 + scatterRandomness * 0.65);
        items.push({
          ox: Math.cos(a) * dist,
          oy: Math.sin(a) * dist,
          br: Math.max(4, r * sizeScale),
          alpha: 0.74 + nextRand(session) * 0.24,
        });
      }
    }

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 3.1 + 12);
      for (const b of items) {
        drawSoapBubble(ctx, p.x + b.ox, p.y + b.oy, b.br, rgb, b.alpha);
      }
    }
    return;
  }

  // SPARKLES: 4-Pt Glint, 8-Pt Starburst, or Stardust!
  if (tool === 'sparkles') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.76);
    const isBurst = session.stampStyle === 'flat';
    const isDust = session.stampStyle === 'textured';
    const glintCount = isDust ? 2 : 1 + (nextRand(session) < 0.35 + scatterRandomness * 0.4 ? 1 : 0);
    const glints: { ox: number; oy: number; sr: number; rot: number; alpha: number }[] = [];
    for (let i = 0; i < glintCount; i++) {
      const a = nextRand(session) * Math.PI * 2;
      const dist = isBurst ? 0 : nextRand(session) * r * (0.32 + scatterRandomness * 1.65);
      glints.push({
        ox: Math.cos(a) * dist,
        oy: Math.sin(a) * dist,
        sr: Math.max(
          4.5,
          r * ((isDust ? 0.44 : 0.65) + nextRand(session) * (0.52 + scatterRandomness * 0.55))
        ),
        rot: (nextRand(session) - 0.5) * scatterRandomness * 0.85,
        alpha: 0.84 + nextRand(session) * 0.16,
      });
    }

    const dustDots: { ox: number; oy: number; dr: number; alpha: number }[] = [];
    const dustCount = (isDust ? 7 : 2) + Math.floor(scatterRandomness * 5);
    for (let i = 0; i < dustCount; i++) {
      const a = nextRand(session) * Math.PI * 2;
      const dist = nextRand(session) * r * (0.65 + scatterRandomness * 1.75);
      dustDots.push({
        ox: Math.cos(a) * dist,
        oy: Math.sin(a) * dist,
        dr: Math.max(1.2, r * (0.075 + nextRand(session) * 0.11)),
        alpha: 0.48 + nextRand(session) * 0.48,
      });
    }

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 3.4 + 12);
      for (const g of glints) {
        drawFourPointSparkle(ctx, p.x + g.ox, p.y + g.oy, g.sr, g.rot, rgb, g.alpha);
        if (isBurst) {
          drawFourPointSparkle(
            ctx,
            p.x + g.ox,
            p.y + g.oy,
            g.sr * 0.74,
            g.rot + Math.PI / 4,
            rgb,
            g.alpha * 0.88
          );
        }
      }
      for (const d of dustDots) {
        ctx.fillStyle = `rgba(255,255,255,${d.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x + d.ox, p.y + d.oy, d.dr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  // STARS: 5-Pt Star, Constellation 4/8-Pt, or Starfield Cluster!
  if (tool === 'stars') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.78);
    const isConstellation = session.stampStyle === 'flat';
    const isCluster = session.stampStyle === 'textured';
    const count = isCluster ? 3 : 1 + (nextRand(session) < 0.28 + scatterRandomness * 0.42 ? 1 : 0);
    const stars: {
      ox: number;
      oy: number;
      outerR: number;
      pts: number;
      rot: number;
      alpha: number;
    }[] = [];

    for (let i = 0; i < count; i++) {
      const a = nextRand(session) * Math.PI * 2;
      const dist = nextRand(session) * r * ((isCluster ? 0.9 : 0.28) + scatterRandomness * 1.45);
      stars.push({
        ox: Math.cos(a) * dist,
        oy: Math.sin(a) * dist,
        outerR: Math.max(
          5,
          r * ((isCluster ? 0.44 : 0.66) + nextRand(session) * (0.48 + scatterRandomness * 0.55))
        ),
        pts: isConstellation ? (i % 2 === 0 ? 8 : 4) : nextRand(session) > 0.25 ? 5 : 4,
        rot: (nextRand(session) - 0.5) * Math.PI * 2 * (0.15 + scatterRandomness * 0.85),
        alpha: 0.8 + nextRand(session) * 0.2,
      });
    }

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 3.4 + 12);
      for (const s of stars) {
        drawFivePointStar(
          ctx,
          p.x + s.ox,
          p.y + s.oy,
          s.outerR,
          s.outerR * (isConstellation ? 0.34 : 0.44),
          s.pts,
          s.rot,
          rgb,
          s.alpha
        );
      }
    }
    return;
  }

  // CLOUD WASH: Velvety continuous painterly sky wash (Soft Cumulus, Wispy Cirrus, Storm Wash)
  if (tool === 'clouds') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const isCirrus = session.stampStyle === 'flat';
    const isStorm = session.stampStyle === 'textured';
    const sunlitRgb = shiftRgbTone(rgb, isStorm ? 8 : 24);
    const shadowRgb = shiftRgbTone(rgb, isStorm ? -30 : -14);
    const jitter = r * (0.14 + scatterRandomness * 0.34);
    const jx = (nextRand(session) - 0.5) * jitter * (isCirrus ? 1.8 : 1);
    const jy = (nextRand(session) - 0.5) * jitter * (isCirrus ? 0.36 : 0.7);
    const washRx = Math.max(2.5, r * (isCirrus ? 1.75 : isStorm ? 1.18 : 1.12));
    const washRy = Math.max(1.8, r * (isCirrus ? 0.44 : isStorm ? 0.94 : 0.86));
    const veilAlpha = clamp((isStorm ? 0.2 : isCirrus ? 0.14 : 0.16) * (0.55 + pressure * 0.55), 0.06, 0.3);

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, Math.max(washRx, washRy) * 1.4 + 10);

      // Soft shadowed cloud underside wash
      ctx.save();
      ctx.translate(cx, cy + washRy * 0.14);
      ctx.rotate(isCirrus ? symAngles[idx] : (nextRand(session) - 0.5) * 0.35);
      ctx.scale(1, washRy / washRx);
      const baseGrad = ctx.createRadialGradient(0, 0, washRx * 0.08, 0, 0, washRx);
      baseGrad.addColorStop(0, `rgba(${shadowRgb.r},${shadowRgb.g},${shadowRgb.b},${(veilAlpha * 0.85).toFixed(3)})`);
      baseGrad.addColorStop(0.58, `rgba(${rgb.r},${rgb.g},${rgb.b},${(veilAlpha * 0.42).toFixed(3)})`);
      baseGrad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
      ctx.fillStyle = baseGrad;
      ctx.beginPath();
      ctx.arc(0, 0, washRx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Sunlit upper painterly veil locked to paper grain for organic cloud softness
      stampWorldTexturedDab(
        ctx,
        cx - washRx * 0.08,
        cy - washRy * 0.14,
        washRx * 0.92,
        washRy * 0.82,
        isCirrus ? symAngles[idx] : 0,
        0.82,
        sunlitRgb,
        'pastel',
        isStorm ? 3 : 2,
        veilAlpha * 0.92
      );
    }
    return;
  }

  // LEAVES: Single Leaf, Twin Sprig, or Petal Drift!
  if (tool === 'leaves') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.74);
    const isSprig = session.stampStyle === 'flat';
    const isPetals = session.stampStyle === 'textured';
    const count = isSprig ? 2 : isPetals ? 3 : 1 + (nextRand(session) < 0.4 + scatterRandomness * 0.35 ? 1 : 0);
    const leaves: {
      ox: number;
      oy: number;
      len: number;
      wid: number;
      rotOff: number;
      toneDelta: number;
      alpha: number;
    }[] = [];

    for (let i = 0; i < count; i++) {
      if (isSprig) {
        const side = i === 0 ? -1 : 1;
        const len = Math.max(10, r * 1.28);
        leaves.push({
          ox: side * r * 0.36,
          oy: side * r * 0.3,
          len,
          wid: len * 0.38,
          rotOff: side * 0.55,
          toneDelta: side * 14,
          alpha: 0.92,
        });
      } else {
        const a = nextRand(session) * Math.PI * 2;
        const dist = nextRand(session) * r * ((isPetals ? 0.95 : 0.32) + scatterRandomness * 1.4);
        const len = Math.max(
          8,
          r * ((isPetals ? 0.74 : 1.05) + nextRand(session) * (0.48 + scatterRandomness * 0.55))
        );
        leaves.push({
          ox: Math.cos(a) * dist,
          oy: Math.sin(a) * dist,
          len,
          wid: len * (isPetals ? 0.5 : 0.35 + nextRand(session) * 0.18),
          rotOff: (nextRand(session) - 0.5) * ((isPetals ? 2.4 : 0.65) + scatterRandomness * 2.2),
          toneDelta: (nextRand(session) - 0.48) * 34,
          alpha: 0.82 + nextRand(session) * 0.18,
        });
      }
    }

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 3.4 + 12);
      for (const leaf of leaves) {
        const tone = shiftRgbTone(rgb, leaf.toneDelta);
        drawBotanicalLeaf(
          ctx,
          p.x + leaf.ox,
          p.y + leaf.oy,
          leaf.len,
          leaf.wid,
          symAngles[idx] + leaf.rotOff,
          tone,
          leaf.alpha
        );
      }
    }
    return;
  }

  // FOLIAGE BRUSH: Impressionist dry-brush leaf masses, Pine Fan bristles, and Dry Brushwood
  if (tool === 'foliage') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.68);
    const isPine = session.stampStyle === 'flat';
    const isBrushwood = session.stampStyle === 'textured';
    const pBucket = clamp(Math.round(pressure * 4), 0, 4);

    if (isPine) {
      // Fan-bristle evergreen strokes: directional tapered bristles fanning smoothly along stroke
      const bristleCount = Math.max(6, Math.min(14, Math.round(7 + r * 0.16 + fanFactor * 3)));
      const strokes: {
        perpOff: number;
        angOff: number;
        len: number;
        halfW: number;
        toneDelta: number;
        alpha: number;
      }[] = [];
      for (let i = 0; i < bristleCount; i++) {
        const frac = bristleCount === 1 ? 0 : (i / (bristleCount - 1)) * 2 - 1;
        strokes.push({
          perpOff: frac * r * (0.72 + scatterRandomness * 0.35),
          angOff: frac * (0.68 + fanFactor * 0.35) + (nextRand(session) - 0.5) * 0.28,
          len: r * (0.72 + nextRand(session) * (0.55 + scatterRandomness * 0.32)),
          halfW: Math.max(0.75, r * (0.065 + nextRand(session) * 0.055)),
          toneDelta: (nextRand(session) - 0.48) * 42,
          alpha: clamp(0.52 + nextRand(session) * 0.36, 0.38, 0.9),
        });
      }
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        const baseA = symAngles[idx];
        const perpX = -Math.sin(baseA);
        const perpY = Math.cos(baseA);
        expandBoundsForPoint(session, p.x, p.y, r * 2.2 + 8);
        for (const st of strokes) {
          const sx = p.x + perpX * st.perpOff;
          const sy = p.y + perpY * st.perpOff;
          const a = baseA + st.angOff;
          const dx = Math.cos(a);
          const dy = Math.sin(a);
          const px = -dy;
          const py = dx;
          const ex = sx + dx * st.len;
          const ey = sy + dy * st.len;
          const tone = shiftRgbTone(rgb, st.toneDelta);
          ctx.fillStyle = `rgba(${tone.r},${tone.g},${tone.b},${st.alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(sx + px * st.halfW, sy + py * st.halfW);
          ctx.lineTo(ex, ey);
          ctx.lineTo(sx - px * st.halfW, sy - py * st.halfW);
          ctx.closePath();
          ctx.fill();
        }
      }
      return;
    }

    if (isBrushwood) {
      // Dry Brushwood: broken dry-scumble canvas-tooth strokes for undergrowth & rough foliage
      const dabCount = 2 + Math.floor(scatterRandomness * 2);
      const dabs: { ox: number; oy: number; rx: number; ry: number; rot: number; toneDelta: number; alpha: number }[] = [];
      for (let i = 0; i < dabCount; i++) {
        const ang = nextRand(session) * Math.PI * 2;
        const dist = nextRand(session) * r * (0.45 + scatterRandomness * 0.6);
        dabs.push({
          ox: Math.cos(ang) * dist,
          oy: Math.sin(ang) * dist,
          rx: Math.max(2.4, r * (0.68 + nextRand(session) * 0.42)),
          ry: Math.max(1.5, r * (0.3 + nextRand(session) * 0.28)),
          rot: (nextRand(session) - 0.5) * 1.4,
          toneDelta: (nextRand(session) - 0.5) * 44,
          alpha: clamp(0.38 + pressure * 0.34, 0.26, 0.76),
        });
      }
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, r * 2.1 + 8);
        for (const d of dabs) {
          const tone = shiftRgbTone(rgb, d.toneDelta);
          stampWorldTexturedDab(
            ctx,
            p.x + d.ox,
            p.y + d.oy,
            d.rx,
            d.ry,
            symAngles[idx] + d.rot,
            0.62,
            tone,
            'charcoal',
            pBucket,
            d.alpha
          );
        }
      }
      return;
    }

    // Painterly Canopy: impressionist oil/gouache dry-brush leaf mass with warm/cool tonal depth
    const dabCount = 3 + Math.floor(scatterRandomness * 2);
    const dabs: { ox: number; oy: number; rx: number; ry: number; rot: number; toneDelta: number; alpha: number }[] = [];
    for (let i = 0; i < dabCount; i++) {
      const tier = i / Math.max(1, dabCount - 1);
      const a = nextRand(session) * Math.PI * 2;
      const dist = Math.sqrt(nextRand(session)) * r * (0.52 + scatterRandomness * 0.48);
      dabs.push({
        ox: Math.cos(a) * dist,
        oy: Math.sin(a) * dist - (tier - 0.4) * r * 0.24,
        rx: Math.max(2.6, r * (0.54 + nextRand(session) * 0.34)),
        ry: Math.max(2.0, r * (0.36 + nextRand(session) * 0.26)),
        rot: (nextRand(session) - 0.5) * Math.PI,
        toneDelta: tier < 0.34 ? -28 : tier > 0.68 ? 26 : (nextRand(session) - 0.5) * 18,
        alpha: clamp(0.48 + pressure * 0.34, 0.34, 0.84),
      });
    }
    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 2.1 + 8);
      for (const d of dabs) {
        const tone = shiftRgbTone(rgb, d.toneDelta);
        stampWorldTexturedDab(
          ctx,
          p.x + d.ox,
          p.y + d.oy,
          d.rx,
          d.ry,
          symAngles[idx] + d.rot,
          0.54,
          tone,
          'gouacheDry',
          pBucket,
          d.alpha
        );
      }
    }
    return;
  }

  // TREE BARK: Organic fissured Rough Oak plates, papery Birch Peel lenticels, and Mossy Bark crevices
  if (tool === 'bark') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const isBirch = session.stampStyle === 'flat';
    const isMoss = session.stampStyle === 'textured';

    if (isBirch) {
      // BIRCH PEEL: Cylindrical pale papery bark + thin ragged dark horizontal lenticels + curling paper peel
      const lenticelCount = Math.max(4, Math.min(8, Math.round(4 + r * 0.08)));
      const lenticels: {
        along: number;
        across: number;
        span: number;
        thick: number;
        skew: number;
        isKnot: boolean;
      }[] = [];
      for (let i = 0; i < lenticelCount; i++) {
        const isKnot = i === 0 && nextRand(session) < 0.32;
        lenticels.push({
          along: (nextRand(session) - 0.5) * r * 1.45,
          across: (nextRand(session) - 0.5) * r * 1.18,
          span: r * (isKnot ? 0.34 + nextRand(session) * 0.18 : 0.28 + nextRand(session) * 0.52),
          thick: Math.max(0.9, r * (isKnot ? 0.12 + nextRand(session) * 0.08 : 0.025 + nextRand(session) * 0.038)),
          skew: (nextRand(session) - 0.5) * 0.22,
          isKnot,
        });
      }
      const peelY = (nextRand(session) - 0.5) * r * 0.9;
      const hasPeel = nextRand(session) < 0.58;

      // Blend user color lightly toward pale papery silver-cream so birch reads cleanly with any palette
      const paleLight = {
        r: Math.round(rgb.r * 0.28 + 238 * 0.72),
        g: Math.round(rgb.g * 0.28 + 233 * 0.72),
        b: Math.round(rgb.b * 0.28 + 224 * 0.72),
      };
      const paleShadow = {
        r: Math.round(rgb.r * 0.38 + 168 * 0.62),
        g: Math.round(rgb.g * 0.38 + 162 * 0.62),
        b: Math.round(rgb.b * 0.38 + 154 * 0.62),
      };
      const darkLenticel = shiftRgbTone(rgb, -78);

      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, r * 1.9 + 8);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(symAngles[idx]);

        // Soft organic feathered cylindrical papery trunk wash (no boxy corners!)
        const cylGrad = ctx.createLinearGradient(0, -r * 0.95, 0, r * 0.95);
        cylGrad.addColorStop(0, `rgba(${paleShadow.r},${paleShadow.g},${paleShadow.b},0)`);
        cylGrad.addColorStop(0.18, `rgba(${paleShadow.r},${paleShadow.g},${paleShadow.b},0.68)`);
        cylGrad.addColorStop(0.42, `rgba(${paleLight.r},${paleLight.g},${paleLight.b},0.88)`);
        cylGrad.addColorStop(0.76, `rgba(${paleShadow.r},${paleShadow.g},${paleShadow.b},0.72)`);
        cylGrad.addColorStop(1, `rgba(${paleShadow.r},${paleShadow.g},${paleShadow.b},0)`);
        ctx.fillStyle = cylGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.92, r * 0.98, 0, 0, Math.PI * 2);
        ctx.fill();

        // Thin horizontal dark birch lenticels running perpendicular to trunk axis
        for (const lt of lenticels) {
          ctx.save();
          ctx.translate(lt.along, lt.across);
          ctx.rotate(lt.skew);
          if (lt.isKnot) {
            // Classic dark horizontal eye-shaped branch knot scar
            ctx.fillStyle = `rgba(${darkLenticel.r},${darkLenticel.g},${darkLenticel.b},0.86)`;
            ctx.beginPath();
            ctx.moveTo(0, -lt.span * 0.55);
            ctx.quadraticCurveTo(lt.thick * 0.95, 0, 0, lt.span * 0.55);
            ctx.quadraticCurveTo(-lt.thick * 0.75, 0, 0, -lt.span * 0.55);
            ctx.closePath();
            ctx.fill();
          } else {
            // Tapered ragged horizontal lenticel dash
            ctx.fillStyle = `rgba(${darkLenticel.r},${darkLenticel.g},${darkLenticel.b},0.76)`;
            ctx.beginPath();
            ctx.moveTo(-lt.thick * 0.3, -lt.span * 0.5);
            ctx.lineTo(lt.thick * 0.55, -lt.span * 0.12);
            ctx.lineTo(lt.thick * 0.35, lt.span * 0.25);
            ctx.lineTo(0, lt.span * 0.5);
            ctx.lineTo(-lt.thick * 0.5, lt.span * 0.16);
            ctx.lineTo(-lt.thick * 0.4, -lt.span * 0.24);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        }

        // Subtle curling papery bark peel strip with cast shadow underneath
        if (hasPeel) {
          ctx.strokeStyle = `rgba(${darkLenticel.r},${darkLenticel.g},${darkLenticel.b},0.34)`;
          ctx.lineWidth = Math.max(1.2, r * 0.05);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(r * 0.06, peelY - r * 0.38);
          ctx.quadraticCurveTo(r * 0.26, peelY, r * 0.04, peelY + r * 0.38);
          ctx.stroke();

          ctx.strokeStyle = `rgba(252,248,240,0.84)`;
          ctx.lineWidth = Math.max(1, r * 0.04);
          ctx.beginPath();
          ctx.moveTo(0, peelY - r * 0.38);
          ctx.quadraticCurveTo(r * 0.2, peelY, -r * 0.02, peelY + r * 0.38);
          ctx.stroke();
        }
        ctx.restore();
      }
      return;
    }

    // ROUGH OAK & MOSSY BARK: Interlocking jagged polygonal bark plates, deep dark V-fissures, lit weathered ridges
    const plateCount = Math.max(4, Math.min(7, Math.round(4 + r * 0.06)));
    const plates: {
      cx: number;
      cy: number;
      pts: { x: number; y: number }[];
      toneDelta: number;
      crackPts: { x: number; y: number }[];
    }[] = [];

    for (let i = 0; i < plateCount; i++) {
      const lane = plateCount === 1 ? 0 : (i / (plateCount - 1)) * 2 - 1;
      const py = lane * r * 0.78 + (nextRand(session) - 0.5) * r * 0.22;
      const px = (nextRand(session) - 0.5) * r * 0.68;
      const pLen = r * (0.64 + nextRand(session) * 0.56);
      const pWid = r * (0.17 + nextRand(session) * 0.14);
      const j1 = (nextRand(session) - 0.5) * pWid * 0.55;
      const j2 = (nextRand(session) - 0.5) * pWid * 0.55;
      // Elongated jagged diamond/polygonal bark plate aligned with stroke (x axis)
      const pts = [
        { x: -pLen * 0.54, y: (nextRand(session) - 0.5) * pWid * 0.35 },
        { x: -pLen * 0.22, y: -pWid * 0.52 + j1 },
        { x: pLen * 0.18, y: -pWid * 0.46 - j2 },
        { x: pLen * 0.55, y: (nextRand(session) - 0.5) * pWid * 0.35 },
        { x: pLen * 0.22, y: pWid * 0.5 + j2 },
        { x: -pLen * 0.2, y: pWid * 0.48 - j1 },
      ];
      const crackPts = [
        { x: -pLen * 0.36, y: (nextRand(session) - 0.5) * pWid * 0.22 },
        { x: -pLen * 0.04, y: (nextRand(session) - 0.5) * pWid * 0.28 },
        { x: pLen * 0.34, y: (nextRand(session) - 0.5) * pWid * 0.22 },
      ];
      plates.push({
        cx: px,
        cy: py,
        pts,
        toneDelta: (isMoss ? -20 : -8) + (nextRand(session) - 0.45) * 34,
        crackPts,
      });
    }

    // Deep branching V-fissures running organically between the bark plates
    const fissureCount = Math.max(3, Math.min(5, Math.round(3 + r * 0.035)));
    const fissures: { pts: { x: number; y: number }[]; w: number }[] = [];
    for (let f = 0; f < fissureCount; f++) {
      const fy = ((f + 0.5) / fissureCount - 0.5) * r * 1.48;
      const fLen = r * (0.9 + nextRand(session) * 0.65);
      const pts: { x: number; y: number }[] = [];
      const segs = 4;
      let curY = fy;
      for (let s = 0; s <= segs; s++) {
        curY += (nextRand(session) - 0.5) * r * 0.22;
        pts.push({ x: -fLen * 0.5 + (s / segs) * fLen, y: curY });
      }
      fissures.push({ pts, w: Math.max(1.2, r * (0.045 + nextRand(session) * 0.045)) });
    }

    // Organic crevice-tucked velvet moss & crusty lichen micro-tufts for Mossy Bark
    const mossClusters: {
      cx: number;
      cy: number;
      tufts: { ox: number; oy: number; tr: number; shade: number }[];
    }[] = [];
    if (isMoss) {
      const clusterCount = 1 + (nextRand(session) < 0.7 ? 1 : 0);
      for (let m = 0; m < clusterCount; m++) {
        const hostFissure = fissures[Math.floor(nextRand(session) * fissures.length)];
        const hostPt = hostFissure.pts[1 + Math.floor(nextRand(session) * (hostFissure.pts.length - 2))];
        const tuftCount = 4 + Math.floor(nextRand(session) * 2);
        const tufts: { ox: number; oy: number; tr: number; shade: number }[] = [];
        for (let t = 0; t < tuftCount; t++) {
          const ta = nextRand(session) * Math.PI * 2;
          const td = Math.pow(nextRand(session), 0.7) * r * 0.24;
          tufts.push({
            ox: Math.cos(ta) * td * 1.35,
            oy: Math.sin(ta) * td * 0.75,
            tr: Math.max(1.3, r * (0.055 + nextRand(session) * 0.08)),
            shade: nextRand(session),
          });
        }
        mossClusters.push({ cx: hostPt.x, cy: hostPt.y, tufts });
      }
    }

    const deepCrevice = shiftRgbTone(rgb, isMoss ? -78 : -68);
    const underShadow = shiftRgbTone(rgb, -44);

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 2.0 + 10);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);

      // 1. Soft dark organic bark under-shadow (irregular feathered bed, never a hard box)
      const bedGrad = ctx.createRadialGradient(0, 0, r * 0.12, 0, 0, r * 1.05);
      bedGrad.addColorStop(0, `rgba(${underShadow.r},${underShadow.g},${underShadow.b},0.68)`);
      bedGrad.addColorStop(0.7, `rgba(${underShadow.r},${underShadow.g},${underShadow.b},0.34)`);
      bedGrad.addColorStop(1, `rgba(${underShadow.r},${underShadow.g},${underShadow.b},0)`);
      ctx.fillStyle = bedGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.05, r * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Jagged interlocking polygonal bark plates with shadow bevel + sunlit ridge edge
      for (const pl of plates) {
        const plateTone = shiftRgbTone(rgb, pl.toneDelta);
        const ridgeLight = shiftRgbTone(plateTone, 34);
        const ridgeDark = shiftRgbTone(plateTone, -38);

        ctx.save();
        ctx.translate(pl.cx, pl.cy);

        // Plate body
        ctx.fillStyle = `rgba(${plateTone.r},${plateTone.g},${plateTone.b},0.88)`;
        ctx.beginPath();
        ctx.moveTo(pl.pts[0].x, pl.pts[0].y);
        for (let k = 1; k < pl.pts.length; k++) {
          ctx.lineTo(pl.pts[k].x, pl.pts[k].y);
        }
        ctx.closePath();
        ctx.fill();

        // Sunlit top weathered crest edge
        ctx.strokeStyle = `rgba(${ridgeLight.r},${ridgeLight.g},${ridgeLight.b},0.66)`;
        ctx.lineWidth = Math.max(0.8, r * 0.028);
        ctx.lineJoin = 'bevel';
        ctx.beginPath();
        ctx.moveTo(pl.pts[0].x, pl.pts[0].y);
        ctx.lineTo(pl.pts[1].x, pl.pts[1].y);
        ctx.lineTo(pl.pts[2].x, pl.pts[2].y);
        ctx.lineTo(pl.pts[3].x, pl.pts[3].y);
        ctx.stroke();

        // Deep shadowed lower edge of bark plate
        ctx.strokeStyle = `rgba(${ridgeDark.r},${ridgeDark.g},${ridgeDark.b},0.82)`;
        ctx.lineWidth = Math.max(1, r * 0.036);
        ctx.beginPath();
        ctx.moveTo(pl.pts[3].x, pl.pts[3].y);
        ctx.lineTo(pl.pts[4].x, pl.pts[4].y);
        ctx.lineTo(pl.pts[5].x, pl.pts[5].y);
        ctx.lineTo(pl.pts[0].x, pl.pts[0].y);
        ctx.stroke();

        // Fine dry fibrous longitudinal bark crack across plate
        ctx.strokeStyle = `rgba(${deepCrevice.r},${deepCrevice.g},${deepCrevice.b},0.54)`;
        ctx.lineWidth = Math.max(0.6, r * 0.018);
        ctx.beginPath();
        ctx.moveTo(pl.crackPts[0].x, pl.crackPts[0].y);
        ctx.lineTo(pl.crackPts[1].x, pl.crackPts[1].y);
        ctx.lineTo(pl.crackPts[2].x, pl.crackPts[2].y);
        ctx.stroke();

        ctx.restore();
      }

      // 3. Deep jagged branching bark V-fissures
      ctx.strokeStyle = `rgba(${deepCrevice.r},${deepCrevice.g},${deepCrevice.b},0.88)`;
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'miter';
      for (const fi of fissures) {
        ctx.lineWidth = fi.w;
        ctx.beginPath();
        ctx.moveTo(fi.pts[0].x, fi.pts[0].y);
        for (let k = 1; k < fi.pts.length; k++) {
          ctx.lineTo(fi.pts[k].x, fi.pts[k].y);
        }
        ctx.stroke();
      }

      // 4. Organic multi-tuft velvet moss & lichen tucked into crevices
      if (isMoss) {
        for (const cl of mossClusters) {
          for (const tf of cl.tufts) {
            if (tf.shade < 0.32) {
              ctx.fillStyle = 'rgba(50, 76, 36, 0.86)';
            } else if (tf.shade < 0.72) {
              ctx.fillStyle = 'rgba(94, 134, 58, 0.84)';
            } else if (tf.shade < 0.9) {
              ctx.fillStyle = 'rgba(154, 184, 82, 0.82)';
            } else {
              ctx.fillStyle = 'rgba(184, 198, 158, 0.76)'; // pale sage crusty lichen fleck
            }
            ctx.beginPath();
            ctx.arc(cl.cx + tf.ox, cl.cy + tf.oy, tf.tr, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      ctx.restore();
    }
    return;
  }

  // SAND & EARTH: Fine Dune, Pebble Grit, or Dry Soil (Nature)
  if (tool === 'sand') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const isPebble = session.stampStyle === 'flat';
    const isSoil = session.stampStyle === 'textured';
    const count = isPebble
      ? Math.max(6, Math.min(14, Math.round(6 + r * 0.14)))
      : Math.max(12, Math.min(26, Math.round(12 + r * 0.32)));

    const grains: { ox: number; oy: number; rx: number; ry: number; rot: number; toneDelta: number; a: number; pebble: boolean }[] = [];
    for (let i = 0; i < count; i++) {
      const ang = nextRand(session) * Math.PI * 2;
      const dist = Math.sqrt(nextRand(session)) * r * (0.9 + scatterRandomness * 0.65);
      const isBigPebble = isPebble && i < Math.max(3, Math.floor(count * 0.4));
      const baseR = isBigPebble
        ? Math.max(2.8, r * (0.22 + nextRand(session) * 0.18))
        : isSoil
        ? Math.max(1.5, r * (0.11 + nextRand(session) * 0.14))
        : Math.max(1.1, r * (0.068 + nextRand(session) * 0.095));
      grains.push({
        ox: Math.cos(ang) * dist,
        oy: Math.sin(ang) * dist,
        rx: baseR * (0.9 + nextRand(session) * 0.45),
        ry: baseR * (0.7 + nextRand(session) * 0.35),
        rot: nextRand(session) * Math.PI,
        toneDelta: (nextRand(session) - 0.48) * (isSoil ? 58 : 48),
        a: isBigPebble ? 0.92 : 0.52 + nextRand(session) * 0.44,
        pebble: isBigPebble,
      });
    }

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 2.0 + 8);
      for (const g of grains) {
        const tone = shiftRgbTone(rgb, g.toneDelta);
        ctx.fillStyle = `rgba(${tone.r},${tone.g},${tone.b},${g.a})`;
        ctx.beginPath();
        ctx.ellipse(p.x + g.ox, p.y + g.oy, g.rx, g.ry, g.rot, 0, Math.PI * 2);
        ctx.fill();
        if (g.pebble) {
          const hi = shiftRgbTone(tone, 42);
          ctx.fillStyle = `rgba(${hi.r},${hi.g},${hi.b},0.55)`;
          ctx.beginPath();
          ctx.arc(p.x + g.ox - g.rx * 0.25, p.y + g.oy - g.ry * 0.25, Math.max(0.8, g.ry * 0.35), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    return;
  }

  // SNOW & FROST: Soft Flurry, 6-Point Snowflakes, or Frost Dust (Nature)
  if (tool === 'snow') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.76);
    const isCrystal = session.stampStyle === 'flat';
    const isFrost = session.stampStyle === 'textured';
    const count = isCrystal
      ? Math.max(1, Math.min(3, 1 + Math.round(scatterRandomness * 1.5)))
      : isFrost
      ? Math.max(12, Math.min(34, Math.round(12 + r * 0.45)))
      : Math.max(5, Math.min(13, Math.round(5 + r * 0.16)));

    const flakes: { ox: number; oy: number; fr: number; rot: number; a: number }[] = [];
    for (let i = 0; i < count; i++) {
      const ang = nextRand(session) * Math.PI * 2;
      const dist = (isCrystal && i === 0 ? 0 : Math.sqrt(nextRand(session))) * r * (0.48 + scatterRandomness * 1.25);
      flakes.push({
        ox: Math.cos(ang) * dist,
        oy: Math.sin(ang) * dist,
        fr: isCrystal
          ? Math.max(7, r * (0.68 + nextRand(session) * 0.42))
          : isFrost
          ? Math.max(1.8, r * (0.11 + nextRand(session) * 0.14))
          : Math.max(3, r * (0.26 + nextRand(session) * 0.32)),
        rot: nextRand(session) * Math.PI,
        a: 0.56 + nextRand(session) * 0.42,
      });
    }

    const brightSnow = shiftRgbTone(rgb, 48);
    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 2.8 + 10);
      for (const f of flakes) {
        const fx = p.x + f.ox;
        const fy = p.y + f.oy;
        if (isCrystal) {
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(f.rot);
          ctx.strokeStyle = `rgba(${brightSnow.r},${brightSnow.g},${brightSnow.b},${f.a})`;
          ctx.lineWidth = Math.max(1.2, f.fr * 0.12);
          ctx.lineCap = 'round';
          for (let arm = 0; arm < 6; arm++) {
            const a = (arm * Math.PI) / 3;
            const ax = Math.cos(a) * f.fr;
            const ay = Math.sin(a) * f.fr;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(ax, ay);
            // Tiny crystal side branches
            const bx = ax * 0.62;
            const by = ay * 0.62;
            const bLen = f.fr * 0.28;
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(a + 0.65) * bLen, by + Math.sin(a + 0.65) * bLen);
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + Math.cos(a - 0.65) * bLen, by + Math.sin(a - 0.65) * bLen);
            ctx.stroke();
          }
          ctx.restore();
        } else if (isFrost) {
          ctx.fillStyle = `rgba(${brightSnow.r},${brightSnow.g},${brightSnow.b},${f.a})`;
          ctx.beginPath();
          ctx.moveTo(fx, fy - f.fr * 1.4);
          ctx.lineTo(fx + f.fr, fy);
          ctx.lineTo(fx, fy + f.fr * 1.4);
          ctx.lineTo(fx - f.fr, fy);
          ctx.closePath();
          ctx.fill();
        } else {
          const grad = ctx.createRadialGradient(fx, fy, 0, fx, fy, f.fr);
          grad.addColorStop(0, `rgba(${brightSnow.r},${brightSnow.g},${brightSnow.b},${f.a})`);
          grad.addColorStop(0.65, `rgba(${rgb.r},${rgb.g},${rgb.b},${f.a * 0.55})`);
          grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(fx, fy, f.fr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    return;
  }

  // SCALES: Dragon Scale, Fish Shimmer, or Diamond Snake (Animal)
  if (tool === 'scales') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.74);
    const isFish = session.stampStyle === 'flat';
    const isSnake = session.stampStyle === 'textured';
    const rows = isSnake ? 3 : 2;
    const scaleR = Math.max(5.5, r * (isSnake ? 0.54 : 0.64));
    const stagger = session.stampIndex % 2 === 0 ? 0 : scaleR * 0.85;

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 2.5 + 10);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);

      for (let row = 0; row < rows; row++) {
        const yOff = (row - (rows - 1) * 0.5) * scaleR * 1.42 + (row % 2 === 0 ? stagger * 0.35 : -stagger * 0.35);
        const xOff = (nextRand(session) - 0.5) * r * scatterRandomness * 0.35;
        const tone = shiftRgbTone(rgb, (nextRand(session) - 0.5) * 26);
        const dark = shiftRgbTone(tone, -44);
        const hi = shiftRgbTone(tone, isFish ? 64 : 44);

        ctx.save();
        ctx.translate(xOff, yOff);
        ctx.beginPath();
        if (isSnake) {
          ctx.moveTo(scaleR * 1.05, 0);
          ctx.lineTo(0, scaleR * 0.72);
          ctx.lineTo(-scaleR * 1.05, 0);
          ctx.lineTo(0, -scaleR * 0.72);
          ctx.closePath();
        } else if (isFish) {
          ctx.arc(0, 0, scaleR * 0.88, -Math.PI * 0.52, Math.PI * 0.52);
          ctx.quadraticCurveTo(-scaleR * 0.35, 0, 0, -scaleR * 0.88);
          ctx.closePath();
        } else {
          // Pointed armored dragon scale arch
          ctx.moveTo(-scaleR * 0.55, -scaleR * 0.78);
          ctx.quadraticCurveTo(scaleR * 0.55, -scaleR * 0.72, scaleR * 1.05, 0);
          ctx.quadraticCurveTo(scaleR * 0.55, scaleR * 0.72, -scaleR * 0.55, scaleR * 0.78);
          ctx.quadraticCurveTo(-scaleR * 0.2, 0, -scaleR * 0.55, -scaleR * 0.78);
          ctx.closePath();
        }

        const grad = ctx.createLinearGradient(-scaleR * 0.7, 0, scaleR, 0);
        grad.addColorStop(0, `rgba(${dark.r},${dark.g},${dark.b},0.94)`);
        grad.addColorStop(0.62, `rgba(${tone.r},${tone.g},${tone.b},0.94)`);
        grad.addColorStop(1, `rgba(${hi.r},${hi.g},${hi.b},0.96)`);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = `rgba(${dark.r},${dark.g},${dark.b},0.65)`;
        ctx.lineWidth = Math.max(0.7, scaleR * 0.12);
        ctx.stroke();

        // Rim highlight glint
        ctx.strokeStyle = `rgba(${hi.r},${hi.g},${hi.b},${isFish ? 0.78 : 0.52})`;
        ctx.lineWidth = Math.max(0.6, scaleR * 0.1);
        ctx.beginPath();
        ctx.arc(scaleR * 0.12, 0, scaleR * 0.55, -0.55, 0.55);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    return;
  }

  // FEATHERS: Soft Plume, Wing Quill, or Downy Tuft (Animal)
  if (tool === 'feathers') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.74);
    const isQuill = session.stampStyle === 'flat';
    const isDown = session.stampStyle === 'textured';
    const fLen = Math.max(14, r * (isQuill ? 2.05 : isDown ? 1.52 : 1.82));
    const fWid = fLen * (isQuill ? 0.25 : isDown ? 0.54 : 0.38);
    const rotOff = (nextRand(session) - 0.5) * (0.35 + scatterRandomness * 0.9);
    const barbCount = isDown ? 14 : 18;

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, fLen * 1.3 + 10);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx] + rotOff);

      const hi = shiftRgbTone(rgb, 36);
      const dark = shiftRgbTone(rgb, -28);

      // Central rachis / quill shaft
      ctx.strokeStyle = `rgba(${hi.r},${hi.g},${hi.b},0.85)`;
      ctx.lineWidth = Math.max(1.0, r * 0.075);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-fLen * 0.55, 0);
      ctx.quadraticCurveTo(0, isQuill ? -fWid * 0.12 : 0, fLen * 0.52, 0);
      ctx.stroke();

      // Delicate angled feather barbs on both vanes
      for (let b = 0; b < barbCount; b++) {
        const t = b / Math.max(1, barbCount - 1);
        const sx = -fLen * 0.42 + fLen * 0.9 * t;
        const env = Math.sin(Math.pow(t, 0.72) * Math.PI);
        const sideLen = fWid * env * (0.85 + nextRand(session) * 0.25);
        if (sideLen < 0.8) continue;
        // Occasional natural barb split gap
        if (!isDown && b === Math.floor(barbCount * 0.55)) continue;

        const barbTone = b % 3 === 0 ? hi : b % 4 === 1 ? dark : rgb;
        ctx.strokeStyle = `rgba(${barbTone.r},${barbTone.g},${barbTone.b},${isDown ? 0.55 : 0.78})`;
        ctx.lineWidth = Math.max(0.8, r * (isDown ? 0.065 : 0.085));

        for (const side of [-1, 1]) {
          const asymmetry = isQuill && side < 0 ? 0.6 : 1.0;
          const tipX = sx + fLen * (isDown ? 0.08 : 0.16);
          const tipY = side * sideLen * asymmetry;
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.quadraticCurveTo(sx + fLen * 0.06, tipY * 0.65, tipX, tipY);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    return;
  }

  // ANIMAL COAT SPOTS & STRIPES: Leopard Rosette, Tiger Stripe, or Fawn Spots (Animal)
  if (tool === 'spots') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.74);
    const isTiger = session.stampStyle === 'flat';
    const isFawn = session.stampStyle === 'textured';

    if (isTiger) {
      const bandLen = Math.max(12, r * (1.6 + nextRand(session) * 0.65));
      const bandWid = Math.max(3.2, r * (0.28 + nextRand(session) * 0.16));
      const perpAngle = (nextRand(session) - 0.5) * 0.35;
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, bandLen * 1.2 + 8);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(symAngles[idx] + Math.PI * 0.5 + perpAngle);
        const tone = shiftRgbTone(rgb, (nextRand(session) - 0.5) * 20);
        ctx.fillStyle = `rgba(${tone.r},${tone.g},${tone.b},0.9)`;
        ctx.beginPath();
        ctx.moveTo(-bandLen * 0.55, 0);
        ctx.quadraticCurveTo(0, -bandWid, bandLen * 0.55, 0);
        ctx.quadraticCurveTo(0, bandWid * 0.85, -bandLen * 0.55, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    if (isFawn) {
      const dotCount = Math.max(2, Math.min(5, 2 + Math.round(scatterRandomness * 3)));
      const spots: { ox: number; oy: number; rx: number; ry: number; rot: number }[] = [];
      for (let i = 0; i < dotCount; i++) {
        const a = nextRand(session) * Math.PI * 2;
        const dist = nextRand(session) * r * (0.65 + scatterRandomness * 0.95);
        const rx = Math.max(3.2, r * (0.26 + nextRand(session) * 0.24));
        spots.push({
          ox: Math.cos(a) * dist,
          oy: Math.sin(a) * dist,
          rx,
          ry: rx * (0.62 + nextRand(session) * 0.32),
          rot: nextRand(session) * Math.PI,
        });
      }
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r * 2.4 + 8);
        for (const s of spots) {
          ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.88)`;
          ctx.beginPath();
          ctx.ellipse(p.x + s.ox, p.y + s.oy, s.rx, s.ry, s.rot, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    // Classic Leopard Rosette: broken irregular ring with warm tawny center
    const rosR = Math.max(7, r * (0.68 + nextRand(session) * 0.34));
    const ox = (nextRand(session) - 0.5) * r * scatterRandomness * 0.85;
    const oy = (nextRand(session) - 0.5) * r * scatterRandomness * 0.85;
    const rot = nextRand(session) * Math.PI * 2;
    const innerTone = shiftRgbTone(rgb, 34);
    const ringTone = shiftRgbTone(rgb, -24);

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x + ox, p.y + oy, rosR * 2.1 + 8);
      ctx.save();
      ctx.translate(p.x + ox, p.y + oy);
      ctx.rotate(rot);
      ctx.fillStyle = `rgba(${innerTone.r},${innerTone.g},${innerTone.b},0.48)`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rosR * 0.72, rosR * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3 organic curved rosette ring arcs
      ctx.strokeStyle = `rgba(${ringTone.r},${ringTone.g},${ringTone.b},0.92)`;
      ctx.lineWidth = Math.max(1.8, rosR * 0.32);
      ctx.lineCap = 'round';
      for (let seg = 0; seg < 3; seg++) {
        const a0 = seg * 2.1 + 0.15;
        const a1 = a0 + 1.35;
        ctx.beginPath();
        ctx.arc(0, 0, rosR * 0.78, a0, a1);
        ctx.stroke();
      }
      ctx.restore();
    }
    return;
  }

  // WOOD GRAIN: Oak Plank, Swirl Knot, or Driftwood (Material)
  if (tool === 'wood') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.7);
    const isKnot = session.stampStyle === 'flat';
    const isDrift = session.stampStyle === 'textured';
    const fibers = Math.max(6, Math.min(14, Math.round(7 + r * 0.15)));

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.9 + 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);

      if (isKnot) {
        // Concentric warped timber rings around a dark wood knot
        const core = shiftRgbTone(rgb, -52);
        ctx.fillStyle = `rgba(${core.r},${core.g},${core.b},0.88)`;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.24, r * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();

        for (let ring = 1; ring <= 5; ring++) {
          const t = ring / 5;
          const tone = shiftRgbTone(rgb, ring % 2 === 0 ? -24 : 20);
          ctx.strokeStyle = `rgba(${tone.r},${tone.g},${tone.b},0.78)`;
          ctx.lineWidth = Math.max(1.1, r * 0.085);
          ctx.beginPath();
          ctx.ellipse(0, 0, r * (0.28 + t * 0.75), r * (0.16 + t * 0.58), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        // Warm plank base wash
        const base = shiftRgbTone(rgb, isDrift ? 18 : 6);
        ctx.fillStyle = `rgba(${base.r},${base.g},${base.b},${isDrift ? 0.34 : 0.48})`;
        ctx.fillRect(-r * 0.65, -r * 0.85, r * 1.3, r * 1.7);

        ctx.lineCap = 'round';
        for (let f = 0; f < fibers; f++) {
          if (isDrift && f % 3 === 1 && nextRand(session) < 0.35) continue;
          const frac = (f / Math.max(1, fibers - 1)) * 2 - 1;
          const yPos = frac * r * 0.82;
          const wave = Math.sin(distanceAlongStroke * 0.04 + f * 1.2) * r * (isDrift ? 0.18 : 0.1);
          const tone = shiftRgbTone(rgb, f % 2 === 0 ? -30 : 24);
          ctx.strokeStyle = `rgba(${tone.r},${tone.g},${tone.b},${isDrift ? 0.72 : 0.8})`;
          ctx.lineWidth = Math.max(0.95, (r * 0.14) * (0.7 + (f % 3) * 0.22));
          ctx.beginPath();
          ctx.moveTo(-r * 0.7, yPos);
          ctx.quadraticCurveTo(0, yPos + wave, r * 0.7, yPos);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    return;
  }

  // STONE & ROCK: Granite Grit, Slate Facet, or Cracked Rock (Material)
  if (tool === 'stone') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const isSlate = session.stampStyle === 'flat';
    const isCracked = session.stampStyle === 'textured';

    // Build deterministic angular rock polygon
    const sides = isSlate ? 5 : 7;
    const verts: { x: number; y: number }[] = [];
    for (let v = 0; v < sides; v++) {
      const a = (v / sides) * Math.PI * 2 + (nextRand(session) - 0.5) * 0.35;
      const rad = r * (0.68 + nextRand(session) * (isSlate ? 0.35 : 0.42));
      verts.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad });
    }
    const speckCount = isSlate ? 6 : Math.max(14, Math.min(36, Math.round(14 + r * 0.45)));
    const specks: { ox: number; oy: number; sr: number; bright: boolean }[] = [];
    for (let s = 0; s < speckCount; s++) {
      const a = nextRand(session) * Math.PI * 2;
      const d = Math.sqrt(nextRand(session)) * r * 0.8;
      specks.push({
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        sr: Math.max(1.0, r * (0.055 + nextRand(session) * 0.075)),
        bright: nextRand(session) > 0.45,
      });
    }

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.7 + 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(isSlate ? symAngles[idx] : nextRand(session) * Math.PI);

      const dark = shiftRgbTone(rgb, -34);
      const hi = shiftRgbTone(rgb, 36);
      const grad = ctx.createLinearGradient(-r * 0.7, -r * 0.7, r * 0.7, r * 0.7);
      grad.addColorStop(0, `rgba(${hi.r},${hi.g},${hi.b},0.85)`);
      grad.addColorStop(0.5, `rgba(${rgb.r},${rgb.g},${rgb.b},0.88)`);
      grad.addColorStop(1, `rgba(${dark.r},${dark.g},${dark.b},0.9)`);
      ctx.fillStyle = grad;

      ctx.beginPath();
      verts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.closePath();
      ctx.fill();

      if (isSlate) {
        ctx.strokeStyle = `rgba(${hi.r},${hi.g},${hi.b},0.55)`;
        ctx.lineWidth = Math.max(1.0, r * 0.065);
        ctx.stroke();
      }

      // Quartz & mica mineral grit speckles
      for (const sp of specks) {
        const st = sp.bright ? shiftRgbTone(rgb, 56) : shiftRgbTone(rgb, -54);
        ctx.fillStyle = `rgba(${st.r},${st.g},${st.b},0.65)`;
        ctx.beginPath();
        ctx.arc(sp.ox, sp.oy, sp.sr, 0, Math.PI * 2);
        ctx.fill();
      }

      if (isCracked) {
        const crackTone = shiftRgbTone(rgb, -72);
        ctx.strokeStyle = `rgba(${crackTone.r},${crackTone.g},${crackTone.b},0.88)`;
        ctx.lineWidth = Math.max(1.1, r * 0.07);
        ctx.beginPath();
        ctx.moveTo(-r * 0.65, -r * 0.15);
        ctx.lineTo(-r * 0.1, r * 0.12);
        ctx.lineTo(r * 0.25, -r * 0.08);
        ctx.lineTo(r * 0.68, r * 0.22);
        ctx.moveTo(-r * 0.1, r * 0.12);
        ctx.lineTo(r * 0.05, r * 0.58);
        ctx.stroke();
      }
      ctx.restore();
    }
    return;
  }

  // WOVEN FABRIC: Linen Weave, Denim Twill, or Knit Stitch (Material)
  if (tool === 'fabric') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const isTwill = session.stampStyle === 'flat';
    const isKnit = session.stampStyle === 'textured';
    const threads = Math.max(3, Math.min(6, Math.round(3.5 + r * 0.06)));
    const threadStep = (r * 1.85) / threads;

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.75 + 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);

      const warpTone = shiftRgbTone(rgb, 18);
      const weftTone = shiftRgbTone(rgb, -24);
      const lineW = Math.max(1.2, threadStep * 0.38);

      if (isKnit) {
        // Interlocking V-shaped yarn knit loops across two side-by-side columns
        ctx.lineWidth = Math.max(1.4, lineW * 1.15);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let row = 0; row < threads; row++) {
          const yOff = (row - (threads - 1) * 0.5) * threadStep;
          const tTone = row % 2 === 0 ? warpTone : weftTone;
          ctx.strokeStyle = `rgba(${tTone.r},${tTone.g},${tTone.b},0.88)`;
          ctx.beginPath();
          ctx.moveTo(-threadStep * 0.65, yOff - threadStep * 0.38);
          ctx.lineTo(threadStep * 0.32, yOff);
          ctx.lineTo(-threadStep * 0.65, yOff + threadStep * 0.38);
          ctx.stroke();
        }
      } else if (isTwill) {
        // Diagonal stepped denim twill weave
        ctx.lineCap = 'round';
        for (let t = -threads; t <= threads; t++) {
          const off = t * threadStep * 0.64;
          const isRidge = Math.abs(t) % 2 === 0;
          const tone = isRidge ? warpTone : weftTone;
          ctx.strokeStyle = `rgba(${tone.r},${tone.g},${tone.b},${isRidge ? 0.85 : 0.55})`;
          ctx.lineWidth = lineW * (isRidge ? 1.08 : 0.8);
          ctx.beginPath();
          ctx.moveTo(off - r * 0.5, -r * 0.78);
          ctx.lineTo(off + r * 0.5, r * 0.78);
          ctx.stroke();
        }
      } else {
        // Classic Linen Warp & Weft cross-hatch
        ctx.lineCap = 'butt';
        for (let i = 0; i < threads; i++) {
          const pos = (i - (threads - 1) * 0.5) * threadStep;
          ctx.strokeStyle = `rgba(${weftTone.r},${weftTone.g},${weftTone.b},0.74)`;
          ctx.lineWidth = lineW;
          ctx.beginPath();
          ctx.moveTo(-r * 0.92, pos);
          ctx.lineTo(r * 0.92, pos);
          ctx.stroke();

          ctx.strokeStyle = `rgba(${warpTone.r},${warpTone.g},${warpTone.b},0.8)`;
          ctx.beginPath();
          ctx.moveTo(pos, -r * 0.92);
          ctx.lineTo(pos, r * 0.92);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    return;
  }

  // BRICK & TILE: Running Brick, Cobblestone, or Hex Tile (Material)
  if (tool === 'brick') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.74);
    const isCobble = session.stampStyle === 'flat';
    const isHex = session.stampStyle === 'textured';
    const mortar = Math.max(1.4, r * 0.095);

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 2.2 + 10);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);

      const dark = shiftRgbTone(rgb, -36);
      const hi = shiftRgbTone(rgb, 28);

      if (isHex) {
        const hexR = Math.max(5.5, r * 0.58);
        const centers = [
          { x: -hexR * 0.86, y: -hexR * 0.5 },
          { x: hexR * 0.86, y: -hexR * 0.5 },
          { x: 0, y: hexR * 0.96 },
        ];
        for (const c of centers) {
          const t = shiftRgbTone(rgb, (nextRand(session) - 0.5) * 28);
          ctx.fillStyle = `rgba(${t.r},${t.g},${t.b},0.92)`;
          ctx.strokeStyle = `rgba(${dark.r},${dark.g},${dark.b},0.7)`;
          ctx.lineWidth = mortar;
          ctx.beginPath();
          for (let s = 0; s < 6; s++) {
            const a = (s * Math.PI) / 3 + Math.PI / 6;
            const hx = c.x + Math.cos(a) * (hexR - mortar * 0.5);
            const hy = c.y + Math.sin(a) * (hexR - mortar * 0.5);
            if (s === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else if (isCobble) {
        const stones = [
          { x: -r * 0.52, y: -r * 0.44, rx: r * 0.52, ry: r * 0.38 },
          { x: r * 0.54, y: -r * 0.34, rx: r * 0.48, ry: r * 0.35 },
          { x: -r * 0.14, y: r * 0.44, rx: r * 0.56, ry: r * 0.4 },
        ];
        for (const st of stones) {
          const t = shiftRgbTone(rgb, (nextRand(session) - 0.5) * 34);
          ctx.fillStyle = `rgba(${t.r},${t.g},${t.b},0.92)`;
          ctx.strokeStyle = `rgba(${dark.r},${dark.g},${dark.b},0.72)`;
          ctx.lineWidth = mortar;
          ctx.beginPath();
          ctx.roundRect(st.x - st.rx, st.y - st.ry, st.rx * 2, st.ry * 2, Math.max(3, st.ry * 0.62));
          ctx.fill();
          ctx.stroke();
        }
      } else {
        // Classic Running-Bond Masonry Bricks
        const bw = Math.max(9, r * 1.18);
        const bh = Math.max(5, r * 0.58);
        const courses = [
          { x: -bw * 0.52, y: -bh - mortar * 0.5 },
          { x: bw * 0.52, y: -bh - mortar * 0.5 },
          { x: 0, y: mortar * 0.5 },
        ];
        for (const c of courses) {
          const t = shiftRgbTone(rgb, (nextRand(session) - 0.5) * 32);
          ctx.fillStyle = `rgba(${t.r},${t.g},${t.b},0.94)`;
          ctx.fillRect(c.x - bw * 0.48, c.y, bw * 0.96, bh);
          ctx.fillStyle = `rgba(${hi.r},${hi.g},${hi.b},0.42)`;
          ctx.fillRect(c.x - bw * 0.48, c.y, bw * 0.96, Math.max(1.0, bh * 0.18));
          ctx.strokeStyle = `rgba(${dark.r},${dark.g},${dark.b},0.75)`;
          ctx.lineWidth = Math.max(0.9, mortar * 0.85);
          ctx.strokeRect(c.x - bw * 0.48, c.y, bw * 0.96, bh);
        }
      }
      ctx.restore();
    }
    return;
  }

  // BRUSHED METAL: Brushed Steel, Chrome Sheen, or Hammered (Material)
  if (tool === 'metal') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.7);
    const isChrome = session.stampStyle === 'flat';
    const isHammered = session.stampStyle === 'textured';

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.8 + 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);

      const dark = shiftRgbTone(rgb, isChrome ? -78 : -44);
      const hi = shiftRgbTone(rgb, isChrome ? 110 : 72);

      if (isHammered) {
        const dimples = 4;
        for (let d = 0; d < dimples; d++) {
          const ang = (d / dimples) * Math.PI * 2 + nextRand(session) * 0.5;
          const dist = r * (0.34 + nextRand(session) * 0.38);
          const dr = Math.max(3.5, r * (0.42 + nextRand(session) * 0.2));
          const dx = Math.cos(ang) * dist;
          const dy = Math.sin(ang) * dist;
          const g = ctx.createRadialGradient(dx - dr * 0.3, dy - dr * 0.3, dr * 0.08, dx, dy, dr);
          g.addColorStop(0, `rgba(${hi.r},${hi.g},${hi.b},0.92)`);
          g.addColorStop(0.58, `rgba(${rgb.r},${rgb.g},${rgb.b},0.88)`);
          g.addColorStop(1, `rgba(${dark.r},${dark.g},${dark.b},0.9)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(dx, dy, dr, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Anisotropic metallic ribbon with bright specular highlight band
        const grad = ctx.createLinearGradient(0, -r, 0, r);
        grad.addColorStop(0, `rgba(${dark.r},${dark.g},${dark.b},0.88)`);
        grad.addColorStop(0.28, `rgba(${rgb.r},${rgb.g},${rgb.b},0.92)`);
        grad.addColorStop(0.46, `rgba(${hi.r},${hi.g},${hi.b},0.98)`);
        grad.addColorStop(0.56, `rgba(255,255,255,${isChrome ? 0.92 : 0.6})`);
        grad.addColorStop(0.72, `rgba(${dark.r},${dark.g},${dark.b},0.92)`);
        grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0.86)`);
        ctx.fillStyle = grad;
        ctx.fillRect(-r * 0.55, -r * 0.92, r * 1.1, r * 1.84);

        if (!isChrome) {
          // Fine horizontal brushed hairline scratches
          const scratches = Math.max(6, Math.min(14, Math.round(6 + r * 0.16)));
          for (let s = 0; s < scratches; s++) {
            const sy = (nextRand(session) - 0.5) * r * 1.75;
            const st = s % 2 === 0 ? hi : dark;
            ctx.strokeStyle = `rgba(${st.r},${st.g},${st.b},0.48)`;
            ctx.lineWidth = Math.max(0.65, r * 0.04);
            ctx.beginPath();
            ctx.moveTo(-r * 0.62, sy);
            ctx.lineTo(r * 0.62, sy);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    return;
  }

  // LEATHER: Pebbled Hide, Suede Nap, or Worn Crackle (Material)
  if (tool === 'leather') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const isSuede = session.stampStyle === 'flat';
    const isCrackle = session.stampStyle === 'textured';

    if (isSuede) {
      const fibers = Math.max(22, Math.min(54, Math.round(22 + r * 0.7)));
      const naps: { ox: number; oy: number; len: number; toneDelta: number }[] = [];
      for (let i = 0; i < fibers; i++) {
        const a = nextRand(session) * Math.PI * 2;
        const d = Math.sqrt(nextRand(session)) * r * 0.95;
        naps.push({
          ox: Math.cos(a) * d,
          oy: Math.sin(a) * d,
          len: Math.max(1.6, r * (0.11 + nextRand(session) * 0.12)),
          toneDelta: (nextRand(session) - 0.45) * 32,
        });
      }
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, r * 1.55 + 6);
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.34)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 0.94, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineCap = 'round';
        for (const n of naps) {
          const t = shiftRgbTone(rgb, n.toneDelta);
          ctx.strokeStyle = `rgba(${t.r},${t.g},${t.b},0.55)`;
          ctx.lineWidth = Math.max(0.85, r * 0.05);
          ctx.beginPath();
          ctx.moveTo(p.x + n.ox, p.y + n.oy);
          ctx.lineTo(
            p.x + n.ox + Math.cos(symAngles[idx]) * n.len,
            p.y + n.oy + Math.sin(symAngles[idx]) * n.len
          );
          ctx.stroke();
        }
      }
      return;
    }

    // Pebbled Full-Grain Hide & Worn Crackle
    const cells = Math.max(6, Math.min(14, Math.round(6 + r * 0.16)));
    const pebbles: { ox: number; oy: number; rx: number; ry: number; rot: number; toneDelta: number }[] = [];
    for (let i = 0; i < cells; i++) {
      const a = nextRand(session) * Math.PI * 2;
      const d = Math.sqrt(nextRand(session)) * r * 0.78;
      const cr = Math.max(2.8, r * (0.25 + nextRand(session) * 0.18));
      pebbles.push({
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        rx: cr * (1.0 + nextRand(session) * 0.3),
        ry: cr * (0.72 + nextRand(session) * 0.28),
        rot: nextRand(session) * Math.PI,
        toneDelta: isCrackle ? (nextRand(session) > 0.5 ? 26 : -26) : (nextRand(session) - 0.5) * 24,
      });
    }
    const poreTone = shiftRgbTone(rgb, -46);
    const sheenTone = shiftRgbTone(rgb, 34);

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 1.65 + 8);
      ctx.fillStyle = `rgba(${poreTone.r},${poreTone.g},${poreTone.b},0.65)`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.96, 0, Math.PI * 2);
      ctx.fill();

      for (const pb of pebbles) {
        const t = shiftRgbTone(rgb, pb.toneDelta);
        ctx.fillStyle = `rgba(${t.r},${t.g},${t.b},0.9)`;
        ctx.strokeStyle = `rgba(${poreTone.r},${poreTone.g},${poreTone.b},0.8)`;
        ctx.lineWidth = Math.max(0.9, r * 0.06);
        ctx.beginPath();
        ctx.ellipse(p.x + pb.ox, p.y + pb.oy, pb.rx, pb.ry, pb.rot, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = `rgba(${sheenTone.r},${sheenTone.g},${sheenTone.b},0.35)`;
        ctx.beginPath();
        ctx.arc(p.x + pb.ox - pb.rx * 0.25, p.y + pb.oy - pb.ry * 0.25, Math.max(0.8, pb.ry * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }

      if (isCrackle) {
        const crease = shiftRgbTone(rgb, 48);
        ctx.strokeStyle = `rgba(${crease.r},${crease.g},${crease.b},0.48)`;
        ctx.lineWidth = Math.max(0.9, r * 0.05);
        ctx.beginPath();
        ctx.moveTo(p.x - r * 0.72, p.y - r * 0.2);
        ctx.lineTo(p.x + r * 0.1, p.y + r * 0.15);
        ctx.lineTo(p.x + r * 0.68, p.y - r * 0.28);
        ctx.stroke();
      }
    }
    return;
  }

  // MIST & SMOKE: Translucent continuous atmospheric vapor wash (Soft Mist or Heavy Haze)
  if (tool === 'smoke') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.76);
    const isHeavy = session.stampStyle === 'flat';
    const jitter = r * (0.15 + scatterRandomness * 0.38);
    const jx = (nextRand(session) - 0.5) * jitter;
    const jy = (nextRand(session) - 0.5) * jitter;
    const rx = Math.max(2.5, r * (isHeavy ? 1.15 : 1.38));
    const ry = Math.max(1.8, r * (isHeavy ? 0.96 : 0.64));
    const mistAlpha = clamp((isHeavy ? 0.14 : 0.085) * (0.55 + pressure * 0.55), 0.035, 0.22);
    const driftRot = (nextRand(session) - 0.5) * 0.45;
    const toneA = shiftRgbTone(rgb, isHeavy ? -12 : 10);

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, Math.max(rx, ry) * 1.35 + 10);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(symAngles[idx] + driftRot);
      ctx.scale(1, Math.max(0.35, ry / Math.max(1, rx)));
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      grad.addColorStop(0, `rgba(${toneA.r},${toneA.g},${toneA.b},${mistAlpha.toFixed(3)})`);
      grad.addColorStop(0.54, `rgba(${rgb.r},${rgb.g},${rgb.b},${(mistAlpha * 0.46).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (isHeavy) {
        stampWorldTexturedDab(
          ctx,
          cx,
          cy,
          rx * 0.88,
          ry * 0.88,
          symAngles[idx] + driftRot,
          0.86,
          rgb,
          'pastel',
          2,
          mistAlpha * 0.72
        );
      }
    }
    return;
  }

  // SOLID SHAPES: Solid Circle, Solid Square, or Solid Triangle (Shapes)
  if (tool === 'geoShapes') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.78);
    const isSquare = session.stampStyle === 'flat';
    const isTri = session.stampStyle === 'textured';
    const sizeJitter = 1 + (nextRand(session) - 0.5) * scatterRandomness * 0.45;
    const sr = Math.max(4, r * 0.86 * sizeJitter);
    const rot = isSquare
      ? (nextRand(session) - 0.5) * scatterRandomness * 0.45
      : isTri
      ? (nextRand(session) - 0.5) * scatterRandomness * 0.65
      : 0;
    const jx = (nextRand(session) - 0.5) * r * scatterRandomness * 0.9;
    const jy = (nextRand(session) - 0.5) * r * scatterRandomness * 0.9;

    for (const p of symPts) {
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, sr * 1.45 + 6);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`;
      ctx.beginPath();
      if (isSquare) {
        ctx.roundRect(-sr * 0.82, -sr * 0.82, sr * 1.64, sr * 1.64, Math.max(1.5, sr * 0.1));
      } else if (isTri) {
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
          const vx = Math.cos(a) * sr;
          const vy = Math.sin(a) * sr;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
      } else {
        ctx.arc(0, 0, sr * 0.9, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    }
    return;
  }

  // OUTLINE SHAPES: Circle Ring, Square Frame, or Triangle Frame (Shapes)
  if (tool === 'outlineShapes') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.78);
    const isSquare = session.stampStyle === 'flat';
    const isTri = session.stampStyle === 'textured';
    const sizeJitter = 1 + (nextRand(session) - 0.5) * scatterRandomness * 0.4;
    const sr = Math.max(4.5, r * 0.88 * sizeJitter);
    const strokeW = Math.max(1.8, sr * 0.16);
    const rot = (nextRand(session) - 0.5) * scatterRandomness * 0.85;
    const jx = (nextRand(session) - 0.5) * r * scatterRandomness * 0.85;
    const jy = (nextRand(session) - 0.5) * r * scatterRandomness * 0.85;

    for (const p of symPts) {
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, sr * 1.45 + strokeW + 6);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`;
      ctx.lineWidth = strokeW;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (isSquare) {
        ctx.roundRect(-sr * 0.78, -sr * 0.78, sr * 1.56, sr * 1.56, Math.max(1.5, sr * 0.1));
      } else if (isTri) {
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
          const vx = Math.cos(a) * sr * 0.96;
          const vy = Math.sin(a) * sr * 0.96;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
      } else {
        ctx.arc(0, 0, sr * 0.86, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  // HEARTS & GEMS: Classic Heart, Pennant Flag, or Faceted Gem (Shapes)
  if (tool === 'hearts') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.8);
    const isBanner = session.stampStyle === 'flat';
    const isGem = session.stampStyle === 'textured';
    const sizeJitter = 1 + (nextRand(session) - 0.5) * scatterRandomness * 0.42;
    const sr = Math.max(5, r * 0.88 * sizeJitter);
    const rot = (nextRand(session) - 0.5) * scatterRandomness * 0.7;
    const jx = (nextRand(session) - 0.5) * r * scatterRandomness * 0.85;
    const jy = (nextRand(session) - 0.5) * r * scatterRandomness * 0.85;
    const hi = shiftRgbTone(rgb, 56);
    const dark = shiftRgbTone(rgb, -34);

    for (const p of symPts) {
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, sr * 1.55 + 8);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);

      if (isBanner) {
        // Stylized vertical notched pennant / ribbon badge
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`;
        ctx.beginPath();
        ctx.moveTo(-sr * 0.64, -sr * 0.9);
        ctx.lineTo(sr * 0.64, -sr * 0.9);
        ctx.lineTo(sr * 0.64, sr * 0.92);
        ctx.lineTo(0, sr * 0.48);
        ctx.lineTo(-sr * 0.64, sr * 0.92);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `rgba(${hi.r},${hi.g},${hi.b},0.48)`;
        ctx.lineWidth = Math.max(1.1, sr * 0.08);
        ctx.stroke();
      } else if (isGem) {
        // Cut faceted jewel diamond
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.95)`;
        ctx.beginPath();
        ctx.moveTo(-sr * 0.56, -sr * 0.72);
        ctx.lineTo(sr * 0.56, -sr * 0.72);
        ctx.lineTo(sr * 0.96, -sr * 0.22);
        ctx.lineTo(0, sr * 0.92);
        ctx.lineTo(-sr * 0.96, -sr * 0.22);
        ctx.closePath();
        ctx.fill();

        // Top crown highlight facet
        ctx.fillStyle = `rgba(${hi.r},${hi.g},${hi.b},0.45)`;
        ctx.beginPath();
        ctx.moveTo(-sr * 0.56, -sr * 0.72);
        ctx.lineTo(sr * 0.56, -sr * 0.72);
        ctx.lineTo(sr * 0.36, -sr * 0.22);
        ctx.lineTo(-sr * 0.36, -sr * 0.22);
        ctx.closePath();
        ctx.fill();

        // Facet lines
        ctx.strokeStyle = `rgba(${dark.r},${dark.g},${dark.b},0.48)`;
        ctx.lineWidth = Math.max(1, sr * 0.075);
        ctx.beginPath();
        ctx.moveTo(-sr * 0.96, -sr * 0.22);
        ctx.lineTo(sr * 0.96, -sr * 0.22);
        ctx.moveTo(-sr * 0.36, -sr * 0.22);
        ctx.lineTo(0, sr * 0.92);
        ctx.moveTo(sr * 0.36, -sr * 0.22);
        ctx.lineTo(0, sr * 0.92);
        ctx.stroke();
      } else {
        // Smooth symmetric Bézier heart
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`;
        ctx.beginPath();
        ctx.moveTo(0, sr * 0.86);
        ctx.bezierCurveTo(-sr * 1.18, sr * 0.2, -sr * 1.08, -sr * 0.84, -sr * 0.44, -sr * 0.84);
        ctx.bezierCurveTo(-sr * 0.14, -sr * 0.84, 0, -sr * 0.56, 0, -sr * 0.42);
        ctx.bezierCurveTo(0, -sr * 0.56, sr * 0.14, -sr * 0.84, sr * 0.44, -sr * 0.84);
        ctx.bezierCurveTo(sr * 1.08, -sr * 0.84, sr * 1.18, sr * 0.2, 0, sr * 0.86);
        ctx.closePath();
        ctx.fill();

        // Subtle curved highlight glint on upper-left lobe
        ctx.strokeStyle = `rgba(${hi.r},${hi.g},${hi.b},0.46)`;
        ctx.lineWidth = Math.max(1.2, sr * 0.11);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-sr * 0.44, -sr * 0.34, sr * 0.24, Math.PI * 1.05, Math.PI * 1.55);
        ctx.stroke();
      }
      ctx.restore();
    }
    return;
  }

  // SYMBOLS & ARROWS: Directional Arrow, Crescent Moon, or Lightning Bolt (Shapes)
  if (tool === 'arrows') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.8);
    const isMoon = session.stampStyle === 'flat';
    const isBolt = session.stampStyle === 'textured';
    const sizeJitter = 1 + (nextRand(session) - 0.5) * scatterRandomness * 0.38;
    const sr = Math.max(5, r * 0.92 * sizeJitter);
    const rotJitter = (nextRand(session) - 0.5) * scatterRandomness * 0.65;
    const jx = (nextRand(session) - 0.5) * r * scatterRandomness * 0.8;
    const jy = (nextRand(session) - 0.5) * r * scatterRandomness * 0.8;

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, sr * 1.55 + 8);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(isMoon || isBolt ? rotJitter : symAngles[idx] + rotJitter * 0.25);
      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`;

      if (isMoon) {
        // Crisp crescent moon via two arcs
        ctx.beginPath();
        ctx.arc(0, 0, sr * 0.86, 0.45, Math.PI * 2 - 0.45, false);
        ctx.arc(sr * 0.36, -sr * 0.08, sr * 0.72, Math.PI * 2 - 0.72, 0.72, true);
        ctx.closePath();
        ctx.fill();
      } else if (isBolt) {
        // Sharp comic lightning bolt
        ctx.beginPath();
        ctx.moveTo(sr * 0.16, -sr * 0.96);
        ctx.lineTo(-sr * 0.58, sr * 0.08);
        ctx.lineTo(-sr * 0.04, sr * 0.08);
        ctx.lineTo(-sr * 0.24, sr * 0.96);
        ctx.lineTo(sr * 0.58, -sr * 0.14);
        ctx.lineTo(sr * 0.04, -sr * 0.14);
        ctx.closePath();
        ctx.fill();
      } else {
        // Bold directional arrow pointing along stroke
        ctx.beginPath();
        ctx.moveTo(-sr * 0.9, -sr * 0.24);
        ctx.lineTo(sr * 0.08, -sr * 0.24);
        ctx.lineTo(sr * 0.08, -sr * 0.66);
        ctx.lineTo(sr * 0.95, 0);
        ctx.lineTo(sr * 0.08, sr * 0.66);
        ctx.lineTo(sr * 0.08, sr * 0.24);
        ctx.lineTo(-sr * 0.9, sr * 0.24);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    return;
  }

  // HALFTONE & DOTS: Polka Dots, Comic Screen, or Confetti Mix (Patterns)
  if (tool === 'halftone') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.78);
    const isComic = session.stampStyle === 'flat';
    const isConfetti = session.stampStyle === 'textured';

    if (isConfetti) {
      const count = 7 + Math.floor(scatterRandomness * 5);
      const dots: { ox: number; oy: number; dr: number; toneDelta: number; alpha: number }[] = [];
      for (let i = 0; i < count; i++) {
        const a = nextRand(session) * Math.PI * 2;
        const dist = Math.sqrt(nextRand(session)) * r * (0.95 + scatterRandomness * 0.45);
        dots.push({
          ox: Math.cos(a) * dist,
          oy: Math.sin(a) * dist,
          dr: Math.max(2.2, r * (0.12 + nextRand(session) * 0.2)),
          toneDelta: (nextRand(session) - 0.5) * 48,
          alpha: 0.8 + nextRand(session) * 0.2,
        });
      }
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r * 1.9 + 8);
        for (const d of dots) {
          const t = shiftRgbTone(rgb, d.toneDelta);
          ctx.fillStyle = `rgba(${t.r},${t.g},${t.b},${d.alpha})`;
          ctx.beginPath();
          ctx.arc(p.x + d.ox, p.y + d.oy, d.dr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    // Polka Dots or Graduated Comic Halftone Screen
    const gridN = isComic ? 5 : 3;
    const step = (r * 1.85) / gridN;
    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.55 + 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(isComic ? Math.PI / 4 : 0);
      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.94)`;
      for (let gx = 0; gx < gridN; gx++) {
        for (let gy = 0; gy < gridN; gy++) {
          const ox = (gx - (gridN - 1) * 0.5) * step + (gy % 2 === 1 && !isComic ? step * 0.38 : 0);
          const oy = (gy - (gridN - 1) * 0.5) * step;
          const distNorm = Math.hypot(ox, oy) / Math.max(1, r * 1.05);
          if (isComic && distNorm > 1.02) continue;
          const dotR = isComic
            ? Math.max(1.2, step * 0.44 * clamp(1.12 - distNorm * 0.78, 0.22, 1))
            : Math.max(2.2, step * 0.34);
          ctx.beginPath();
          ctx.arc(ox, oy, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    return;
  }

  // STRIPES & WAVES: Parallel Stripes, Chevron Zigzag, or Scallop Waves (Patterns)
  if (tool === 'stripes') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.76);
    const isChevron = session.stampStyle === 'flat';
    const isScallop = session.stampStyle === 'textured';

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.7 + 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.94)`;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (isScallop) {
        // Classic overlapping Seigaiha scallop wave arcs
        const waveR = Math.max(4, r * 0.48);
        const lineW = Math.max(1.3, r * 0.085);
        ctx.lineWidth = lineW;
        const rows = [
          { x: -waveR * 0.52, y: -waveR * 0.75 },
          { x: -waveR * 0.52, y: waveR * 0.75 },
          { x: waveR * 0.38, y: 0 },
        ];
        for (const w of rows) {
          for (const mult of [1, 0.62, 0.28]) {
            ctx.beginPath();
            ctx.arc(w.x, w.y, waveR * mult, -Math.PI * 0.52, Math.PI * 0.52);
            ctx.stroke();
          }
        }
      } else if (isChevron) {
        // Bold repeating V-chevron zigzag bars
        const bands = 4;
        const bandStep = (r * 1.6) / bands;
        ctx.lineWidth = Math.max(1.6, bandStep * 0.42);
        for (let b = 0; b < bands; b++) {
          const xOff = (b - (bands - 1) * 0.5) * bandStep;
          ctx.beginPath();
          ctx.moveTo(xOff - bandStep * 0.32, -r * 0.9);
          ctx.lineTo(xOff + bandStep * 0.32, -r * 0.45);
          ctx.lineTo(xOff - bandStep * 0.32, 0);
          ctx.lineTo(xOff + bandStep * 0.32, r * 0.45);
          ctx.lineTo(xOff - bandStep * 0.32, r * 0.9);
          ctx.stroke();
        }
      } else {
        // Clean parallel stripes along the stroke direction
        const bars = 4;
        const barStep = (r * 1.65) / bars;
        ctx.lineWidth = Math.max(1.8, barStep * 0.46);
        for (let b = 0; b < bars; b++) {
          const yOff = (b - (bars - 1) * 0.5) * barStep;
          ctx.beginPath();
          ctx.moveTo(-r * 0.8, yOff);
          ctx.lineTo(r * 0.8, yOff);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    return;
  }

  // GRID & CHECKER: Checkerboard, Graph Grid, or Argyle Lattice (Patterns)
  if (tool === 'gridPattern') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.76);
    const isGraph = session.stampStyle === 'flat';
    const isArgyle = session.stampStyle === 'textured';

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.7 + 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);

      if (isGraph) {
        // Crisp 3×3 windowpane graph grid
        const lines = 4;
        const span = r * 1.64;
        const step = span / (lines - 1);
        ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.9)`;
        ctx.lineWidth = Math.max(1.2, r * 0.085);
        for (let i = 0; i < lines; i++) {
          const pos = -span * 0.5 + i * step;
          ctx.beginPath();
          ctx.moveTo(-span * 0.5, pos);
          ctx.lineTo(span * 0.5, pos);
          ctx.moveTo(pos, -span * 0.5);
          ctx.lineTo(pos, span * 0.5);
          ctx.stroke();
        }
      } else if (isArgyle) {
        // Classic argyle diamonds + subtle cross-stitch accent
        const dx = r * 0.62;
        const dy = r * 0.82;
        const hi = shiftRgbTone(rgb, 56);
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.9)`;
        const diamonds = [
          { x: -dx * 0.55, y: 0 },
          { x: dx * 0.55, y: 0 },
        ];
        for (const dm of diamonds) {
          ctx.beginPath();
          ctx.moveTo(dm.x, dm.y - dy * 0.82);
          ctx.lineTo(dm.x + dx * 0.52, dm.y);
          ctx.lineTo(dm.x, dm.y + dy * 0.82);
          ctx.lineTo(dm.x - dx * 0.52, dm.y);
          ctx.closePath();
          ctx.fill();
        }
        ctx.strokeStyle = `rgba(${hi.r},${hi.g},${hi.b},0.75)`;
        ctx.lineWidth = Math.max(1, r * 0.065);
        ctx.setLineDash([Math.max(2, r * 0.14), Math.max(1.5, r * 0.1)]);
        ctx.beginPath();
        ctx.moveTo(-dx, -dy * 0.72);
        ctx.lineTo(dx, dy * 0.72);
        ctx.moveTo(-dx, dy * 0.72);
        ctx.lineTo(dx, -dy * 0.72);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        // Crisp 3×3 alternating checkerboard
        const cell = (r * 1.62) / 3;
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.95)`;
        for (let gx = 0; gx < 3; gx++) {
          for (let gy = 0; gy < 3; gy++) {
            if ((gx + gy) % 2 !== 0) continue;
            ctx.fillRect(-r * 0.81 + gx * cell, -r * 0.81 + gy * cell, cell, cell);
          }
        }
      }
      ctx.restore();
    }
    return;
  }

  // HATCH & DECO: Crosshatch, Art Deco Fan, or Spiral Scroll (Patterns)
  if (tool === 'hatch') {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.76);
    const isDeco = session.stampStyle === 'flat';
    const isSpiral = session.stampStyle === 'textured';

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.7 + 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(isSpiral ? (nextRand(session) - 0.5) * scatterRandomness * 1.4 : symAngles[idx]);
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.92)`;
      ctx.lineCap = 'round';

      if (isSpiral) {
        // Crisp coiled Archimedean spiral scroll
        ctx.lineWidth = Math.max(1.4, r * 0.11);
        const turns = 2.6;
        const segs = 42;
        ctx.beginPath();
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const a = t * turns * Math.PI * 2;
          const rad = r * 0.88 * t;
          const sx = Math.cos(a) * rad;
          const sy = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      } else if (isDeco) {
        // Layered Art Deco sunburst fan with radial ribs
        ctx.lineWidth = Math.max(1.2, r * 0.08);
        const baseY = r * 0.55;
        for (const mult of [1.0, 0.68, 0.36]) {
          ctx.beginPath();
          ctx.arc(0, baseY, r * 1.05 * mult, Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
        }
        for (let ray = 0; ray < 7; ray++) {
          const a = Math.PI * 1.15 + (ray / 6) * (Math.PI * 0.7);
          ctx.beginPath();
          ctx.moveTo(0, baseY);
          ctx.lineTo(Math.cos(a) * r * 1.05, baseY + Math.sin(a) * r * 1.05);
          ctx.stroke();
        }
      } else {
        // Pen-and-ink diagonal crosshatch mesh
        const lines = 5;
        const span = r * 1.56;
        const step = span / (lines - 1);
        ctx.lineWidth = Math.max(1.0, r * 0.075);
        for (const angle of [Math.PI / 4, -Math.PI / 4]) {
          ctx.save();
          ctx.rotate(angle);
          for (let i = 0; i < lines; i++) {
            const pos = -span * 0.5 + i * step;
            const halfLen = Math.sqrt(Math.max(0.1, r * r * 0.88 - pos * pos * 0.55));
            ctx.beginPath();
            ctx.moveTo(-halfLen, pos);
            ctx.lineTo(halfLen, pos);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      ctx.restore();
    }
    return;
  }

  // AIRBRUSH: Soft Cone, Flow Airbrush (Gaussian), Velvety Fine Mist, and Organic Spatter nozzle modes
  if (tool === 'airbrush') {
    const spread = clamp(session.nozzleSpread, 0.1, 1);
    const radiusScale = 0.55 + spread * 0.95;
    const r = Math.max(2, size * 0.55 * radiusScale * (0.72 + pressure * 0.36));

    if (session.brushFlavor === 'flow-airbrush') {
      // Flow Airbrush: silky 5-stop Gaussian falloff velvet mist with zero hard rings
      const coreAlpha = clamp((0.085 + pressure * 0.085) * (1.1 - spread * 0.28), 0.03, 0.16);
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r * 1.15 + 4);
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.12);
        grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${coreAlpha.toFixed(3)})`);
        grad.addColorStop(0.24, `rgba(${rgb.r},${rgb.g},${rgb.b},${(coreAlpha * 0.78).toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(${rgb.r},${rgb.g},${rgb.b},${(coreAlpha * 0.42).toFixed(3)})`);
        grad.addColorStop(0.76, `rgba(${rgb.r},${rgb.g},${rgb.b},${(coreAlpha * 0.14).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.12, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (session.nozzleMode === 'cone') {
      const coreAlpha = clamp((0.12 - spread * 0.05) * (0.55 + pressure * 0.65), 0.028, 0.14);
      const midStop = clamp(0.18 + (1 - spread) * 0.42, 0.18, 0.6);
      const jitter = r * scatterRandomness * 0.18;
      const jx = (nextRand(session) - 0.5) * jitter;
      const jy = (nextRand(session) - 0.5) * jitter;

      for (const p of symPts) {
        expandBoundsForPoint(session, p.x + jx, p.y + jy, r + 4);
        const grad = ctx.createRadialGradient(p.x + jx, p.y + jy, 0, p.x + jx, p.y + jy, r);
        grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${coreAlpha.toFixed(3)})`);
        grad.addColorStop(midStop, `rgba(${rgb.r},${rgb.g},${rgb.b},${(coreAlpha * 0.48).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x + jx, p.y + jy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (session.nozzleMode === 'mist') {
      // Velvety aerosol fine mist: soft radial cloud + world-locked fine paper-grain mist
      const veilAlpha = clamp((0.08 + pressure * 0.09) * (1.15 - spread * 0.35), 0.035, 0.18);
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r * 1.2 + 4);
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 1.12);
        grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${(veilAlpha * 0.55).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${rgb.r},${rgb.g},${rgb.b},${(veilAlpha * 0.24).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.12, 0, Math.PI * 2);
        ctx.fill();

        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          r * 1.05,
          r * 1.05,
          0,
          0.88,
          rgb,
          'pastel',
          1,
          veilAlpha * 0.85
        );
      }
    } else {
      // Organic airbrush spatter: subtle soft mist aura + irregular fine aerosol droplets
      const dropletCount = Math.max(5, Math.min(20, Math.round(5 + spread * 12)));
      const droplets: { ox: number; oy: number; rx: number; ry: number; rot: number; a: number }[] = [];
      for (let i = 0; i < dropletCount; i++) {
        const angle = nextRand(session) * Math.PI * 2;
        const dist = Math.pow(nextRand(session), 0.62) * r * (0.95 + scatterRandomness * 0.5);
        const dr = Math.max(0.55, (0.45 + Math.pow(nextRand(session), 2.3) * 2.6) * (0.42 + size * 0.011));
        const a = clamp(0.16 + nextRand(session) * 0.44 * pressure, 0.1, 0.62);
        droplets.push({
          ox: Math.cos(angle) * dist,
          oy: Math.sin(angle) * dist,
          rx: dr * (0.85 + nextRand(session) * 0.45),
          ry: dr * (0.7 + nextRand(session) * 0.35),
          rot: nextRand(session) * Math.PI,
          a,
        });
      }
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r * 1.55 + 6);
        for (const d of droplets) {
          ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${d.a.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(p.x + d.ox, p.y + d.oy, d.rx, d.ry, d.rot, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    return;
  }

  // CALLIGRAPHY INK: Chisel Nib, Bamboo Brush, Manga G-Pen, or Tattoo Inker (Draw)
  if (tool === 'ink') {
    const isTattoo = session.brushFlavor === 'tattoo-inker';
    const isBamboo = !isTattoo && session.stampStyle === 'flat';
    const isGPen = !isTattoo && session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, isTattoo ? 0.56 : isBamboo ? 0.35 : 0.45);
    const wet = session.wetness;

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.8 + 4);
      ctx.save();
      ctx.translate(p.x, p.y);

      if (isTattoo) {
        // Tattoo Inker: bold saturated round needle core + subtle skin-pore micro-stipple bleed halo
        const outerR = Math.max(1.6, r * 1.22);
        const halo = ctx.createRadialGradient(0, 0, Math.max(0.4, r * 0.48), 0, 0, outerR);
        halo.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.94)`);
        halo.addColorStop(0.58, `rgba(${rgb.r},${rgb.g},${rgb.b},0.72)`);
        halo.addColorStop(0.82, `rgba(${rgb.r},${rgb.g},${rgb.b},0.22)`);
        halo.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, outerR, 0, Math.PI * 2);
        ctx.fill();

        // Subtle organic ink-pore stipple along the perimeter
        const dotCount = Math.max(2, Math.min(6, Math.round(r * 0.45)));
        for (let d = 0; d < dotCount; d++) {
          const ang = nextRand(session) * Math.PI * 2;
          const dist = r * (0.62 + nextRand(session) * 0.56);
          const dr = Math.max(0.45, r * (0.1 + nextRand(session) * 0.14));
          ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${(0.18 + nextRand(session) * 0.28).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist, dr, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (isBamboo) {
        // Expressive sumi-e bamboo brush with pressure swell & subtle dry flying-white streaks on light touches
        ctx.rotate(symAngles[idx]);
        const swell = 0.65 + pressure * 0.85;
        const rx = Math.max(0.8, r * (1.15 + wet * 0.18));
        const ry = Math.max(0.6, r * 0.72 * swell * (1 + fanFactor * 0.3));
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.94)`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Subtle split-bristle dry ink hairs when pressure is light
        if (pressure < 0.48) {
          const splitCount = 3;
          ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.62)`;
          for (let s = 0; s < splitCount; s++) {
            const sy = ((s / (splitCount - 1)) * 2 - 1) * ry * 0.95;
            ctx.beginPath();
            ctx.ellipse((nextRand(session) - 0.5) * rx * 0.5, sy, rx * 0.75, Math.max(0.5, ry * 0.16), 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (isGPen) {
        // Razor-sharp manga G-pen nib with crisp center + micro paper ink tooth
        ctx.rotate(symAngles[idx]);
        const rx = Math.max(0.6, r * 0.95);
        const ry = Math.max(0.55, r * (0.48 + pressure * 0.55));
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.98)`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        if (nextRand(session) < 0.45) {
          ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.48)`;
          ctx.beginPath();
          ctx.arc((nextRand(session) - 0.5) * rx * 1.1, (nextRand(session) - 0.5) * ry * 1.4, Math.max(0.5, r * 0.16), 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Classic 35° fixed-angle calligraphy chisel nib (thick downstrokes, razor cross-strokes)
        const nibAngle = -0.62 + (session.sPenAzimuthEnabled && session.pointerType === 'pen' ? session.tiltAzimuthRad * 0.35 : 0);
        ctx.rotate(nibAngle);
        const wNib = Math.max(1.2, r * 1.65);
        const hNib = Math.max(0.55, r * (0.2 + pressure * 0.12));
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`;
        ctx.beginPath();
        ctx.roundRect(-wNib * 0.5, -hNib * 0.5, wNib, hNib, Math.min(hNib * 0.45, 1.5));
        ctx.fill();
      }
      ctx.restore();
    }
    return;
  }

  // ALCOHOL MARKER: Continuous Chisel Tip, Flexible Brush Marker, Highlighter, or Vintage Marker
  if (tool === 'marker') {
    const isVintage = session.brushFlavor === 'vintage-marker';
    const isBrushNib = !isVintage && session.stampStyle === 'flat';
    const isHighlighter = !isVintage && session.stampStyle === 'textured';
    const r = computeTaperedRadius(
      session,
      pressure,
      distanceAlongStroke,
      isVintage ? 0.92 : isBrushNib ? 0.54 : 0.78
    );

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.85 + 4);
      ctx.save();
      ctx.translate(p.x, p.y);

      if (isVintage) {
        // Vintage Marker: bold flat horizontal felt chisel block (crisp flat ends, rich matte vintage ink)
        const nibAngle =
          session.sPenAzimuthEnabled && session.pointerType === 'pen' ? session.tiltAzimuthRad * 0.25 : 0;
        ctx.rotate(nibAngle);
        const wBar = Math.max(2, r * 1.9);
        const hBar = Math.max(1.6, r * 0.26);
        const feltTooth = 0.84 + 0.16 * paperTooth(p.x, p.y, 0.55);
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${(0.82 * feltTooth).toFixed(3)})`;
        ctx.beginPath();
        ctx.roundRect(-wBar * 0.5, -hBar * 0.5, wBar, hBar, Math.min(0.8, hBar * 0.2));
        ctx.fill();
      } else if (isBrushNib) {
        // Flexible Copic-style alcohol brush nib aligned smoothly to stroke
        ctx.rotate(symAngles[idx]);
        const rx = Math.max(1.2, r * 0.96);
        const ry = Math.max(0.9, r * (0.42 + pressure * 0.56));
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.28)`);
        grad.addColorStop(0.8, `rgba(${rgb.r},${rgb.g},${rgb.b},0.25)`);
        grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (isHighlighter) {
        // Wide luminous squared-off chisel highlighter bar (seamless continuous tint)
        ctx.rotate(-0.22);
        const wBar = Math.max(2, r * 0.42);
        const hBar = Math.max(3, r * 1.95);
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.16)`;
        ctx.beginPath();
        ctx.roundRect(-wBar * 0.5, -hBar * 0.5, wBar, hBar, Math.min(2, wBar * 0.25));
        ctx.fill();
      } else {
        // Fixed 34° beveled alcohol chisel nib — smooth continuous sweep with zero box outline stripes
        const nibAngle =
          -0.58 + (session.sPenAzimuthEnabled && session.pointerType === 'pen' ? session.tiltAzimuthRad * 0.35 : 0);
        ctx.rotate(nibAngle);
        const wTip = Math.max(2, r * 1.58);
        const hTip = Math.max(1.6, r * 0.46);
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.24)`;
        ctx.beginPath();
        ctx.roundRect(-wTip * 0.5, -hTip * 0.5, wTip, hTip, Math.max(1.2, hTip * 0.35));
        ctx.fill();
      }
      ctx.restore();
    }
    return;
  }

  // SOFT PASTEL: World-locked chalk tooth (Chalk Stick, Chalk Pastel Block, Buttery Oil Pastel, or Velvet Blend)
  if (tool === 'pastel') {
    const isChalkBlock = session.brushFlavor === 'chalk-pastel';
    const isOilPastel = !isChalkBlock && session.stampStyle === 'flat';
    const isVelvet = !isChalkBlock && session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.66) * (1 + fanFactor * 0.32);

    if (isChalkBlock) {
      // Chalk Pastel: blocky square artist pastel stick with bold pigment & crisp white paper-tooth skips
      const rx = Math.max(2, r * 1.04);
      const ry = Math.max(2, r * 1.04);
      const pBucket = clamp(Math.round(pressure * 2.4), 0, 3);
      const flow = clamp(0.62 + pressure * 0.32, 0.48, 0.94);

      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, rx * 1.55 + 6);
        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          rx,
          ry,
          -0.08 + (nextRand(session) - 0.5) * 0.08,
          0.34,
          rgb,
          'pastel',
          pBucket,
          flow,
          'square'
        );

        // Crumbly dry pastel edge flecks
        const crumbCount = Math.max(2, Math.min(6, Math.round(r * 0.16)));
        for (let c = 0; c < crumbCount; c++) {
          const ex = p.x + (nextRand(session) - 0.5) * rx * 2.35;
          const ey = p.y + (nextRand(session) - 0.5) * ry * 2.35;
          if (paperTooth(ex, ey, 0.38) < 0.45) continue;
          const cr = Math.max(0.6, r * (0.04 + nextRand(session) * 0.08));
          ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${(0.32 + nextRand(session) * 0.44).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(ex, ey, cr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    const pBucket = clamp(Math.round(pressure * 4), 0, 4);
    const kind: DryMediaKind = isOilPastel ? 'oilPastel' : 'pastel';
    const rx = isOilPastel ? Math.max(2, r * 1.24) : Math.max(1.8, r * (isVelvet ? 1.32 : 1.08));
    const ry = isOilPastel ? Math.max(1.4, r * 0.64) : Math.max(1.8, r * (isVelvet ? 1.28 : 1.0));
    const flow = clamp(
      (isOilPastel ? 0.72 : isVelvet ? 0.26 : 0.52) * (0.58 + pressure * 0.48),
      0.16,
      0.92
    );

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, Math.max(rx, ry) + 6);
      stampWorldTexturedDab(
        ctx,
        p.x,
        p.y,
        rx,
        ry,
        isOilPastel ? symAngles[idx] : 0,
        isVelvet ? 0.76 : isOilPastel ? 0.26 : 0.46,
        rgb,
        kind,
        pBucket,
        flow
      );
    }
    return;
  }

  // GOUACHE MATTE: Velvety continuous Opaque Flat, Creamy Round, Paper-Tooth Dry Scrub, or Color Builder
  if (tool === 'gouache') {
    const isColorBuilder = session.brushFlavor === 'color-builder';
    const isRound = !isColorBuilder && session.stampStyle === 'flat';
    const isDryScrub = !isColorBuilder && session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.64) * (1 + fanFactor * 0.36);
    const wet = session.wetness;
    const matteLight = shiftRgbTone(rgb, 12);
    const matteShadow = shiftRgbTone(rgb, -14);
    const pBucket = clamp(Math.round((0.2 + pressure * 0.8) * 4), 0, 4);

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.85 + 6);

      if (isColorBuilder) {
        // Color Builder: lush soft-edged painterly buildup dab with velvety organic edge & concentric brush flow
        const buildFlow = clamp(0.18 + pressure * 0.26, 0.14, 0.46);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(symAngles[idx] + (nextRand(session) - 0.5) * 0.35);
        const grad = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.12);
        grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${(buildFlow * 1.15).toFixed(3)})`);
        grad.addColorStop(0.58, `rgba(${rgb.r},${rgb.g},${rgb.b},${(buildFlow * 0.92).toFixed(3)})`);
        grad.addColorStop(0.84, `rgba(${matteLight.r},${matteLight.g},${matteLight.b},${(buildFlow * 0.48).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.12, r * 1.02, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Soft world-locked painterly grain keeps organic sculpted edge character as pigment builds
        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          Math.max(2, r * 1.04),
          Math.max(2, r * 0.96),
          symAngles[idx],
          0.52,
          rgb,
          'gouacheDry',
          clamp(pBucket + 1, 1, 4),
          buildFlow * 0.82
        );
      } else if (isDryScrub) {
        // World-locked dry-brush gouache tooth catching raised paper peaks
        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          Math.max(2, r * 1.28),
          Math.max(1.6, r * 0.72),
          symAngles[idx],
          0.38,
          rgb,
          'gouacheDry',
          pBucket,
          clamp(0.44 + pressure * 0.42 + wet * 0.1, 0.3, 0.92)
        );
      } else if (isRound) {
        // Velvety opaque poster round with soft feathered paint edge (zero outline ring seams)
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(symAngles[idx]);
        const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.96);
        grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`);
        grad.addColorStop(0.84, `rgba(${rgb.r},${rgb.g},${rgb.b},0.94)`);
        grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.96, r * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Seamless sculpted flat gouache ribbon with soft bristle sheen (no boxy rectangle steps)
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(symAngles[idx]);
        const rx = Math.max(1.5, r * 0.56);
        const ry = Math.max(2, r * (1.12 + fanFactor * 0.25));
        const bodyGrad = ctx.createLinearGradient(0, -ry, 0, ry);
        bodyGrad.addColorStop(0, `rgba(${matteLight.r},${matteLight.g},${matteLight.b},0.92)`);
        bodyGrad.addColorStop(0.22, `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`);
        bodyGrad.addColorStop(0.78, `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`);
        bodyGrad.addColorStop(1, `rgba(${matteShadow.r},${matteShadow.g},${matteShadow.b},0.92)`);
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    return;
  }

  // PALETTE KNIFE: Continuous Sculpted Impasto Blade, Broken Dry Scrape, or Trowel Ridge
  if (tool === 'paletteKnife') {
    const isScrape = session.stampStyle === 'flat';
    const isTrowel = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72) * (1 + fanFactor * 0.28);
    const wet = session.wetness;
    const ridgeLight = shiftRgbTone(rgb, 34);
    const ridgeShadow = shiftRgbTone(rgb, -38);
    const pBucket = clamp(Math.round(pressure * 3.5), 0, 4);

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 2.1 + 6);

      if (isScrape) {
        // Organic steel-scraped dry knife drag catching paper texture peaks
        stampWorldTexturedDab(
          ctx,
          p.x,
          p.y,
          Math.max(1.6, r * 0.42),
          Math.max(3, r * 1.45),
          symAngles[idx],
          0.22,
          rgb,
          'gouacheDry',
          pBucket,
          clamp(0.55 + wet * 0.3, 0.42, 0.9)
        );
      } else {
        // Continuous butter-thick beveled impasto sweep with smooth longitudinal paint ridge
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(symAngles[idx]);
        const bladeHalfW = Math.max(1.6, r * (isTrowel ? 0.42 : 0.34));
        const bladeHalfH = Math.max(3, r * (isTrowel ? 1.15 : 1.05));

        const bodyGrad = ctx.createLinearGradient(0, -bladeHalfH, 0, bladeHalfH);
        bodyGrad.addColorStop(0, `rgba(${ridgeLight.r},${ridgeLight.g},${ridgeLight.b},0.94)`);
        bodyGrad.addColorStop(0.14, `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`);
        bodyGrad.addColorStop(0.86, `rgba(${rgb.r},${rgb.g},${rgb.b},0.95)`);
        bodyGrad.addColorStop(1, `rgba(${ridgeShadow.r},${ridgeShadow.g},${ridgeShadow.b},0.92)`);

        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, bladeHalfW, bladeHalfH, 0, 0, Math.PI * 2);
        ctx.fill();

        // Subtle sculpted paint bead along upper/lower edges of the steel blade (flows seamlessly!)
        ctx.fillStyle = `rgba(${ridgeLight.r},${ridgeLight.g},${ridgeLight.b},${isTrowel ? 0.58 : 0.42})`;
        ctx.beginPath();
        ctx.ellipse(0, -bladeHalfH * 0.86, bladeHalfW * 0.85, Math.max(0.9, r * 0.08), 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(${ridgeShadow.r},${ridgeShadow.g},${ridgeShadow.b},${isTrowel ? 0.48 : 0.34})`;
        ctx.beginPath();
        ctx.ellipse(0, bladeHalfH * 0.88, bladeHalfW * 0.85, Math.max(0.9, r * 0.075), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    return;
  }

  // WATER & RIPPLES: Shimmer Ripples (caustics), Ocean Foam, or glossy 3D Wet Droplets (Nature)
  if (tool === 'waterSurface') {
    const isFoam = session.stampStyle === 'flat';
    const isDroplets = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.68);
    const deepWater = shiftRgbTone(rgb, -46);
    const causticBright = {
      r: Math.min(255, Math.round(rgb.r * 0.42 + 240 * 0.58)),
      g: Math.min(255, Math.round(rgb.g * 0.42 + 252 * 0.58)),
      b: Math.min(255, Math.round(rgb.b * 0.35 + 255 * 0.65)),
    };

    if (isDroplets) {
      // Photorealistic 3D glossy liquid water droplets with cast shadow, dark meniscus, bottom caustic glow, & pinpoint glint
      const dropCount = 2 + Math.floor(nextRand(session) * (2 + scatterRandomness * 3));
      const beads: { ox: number; oy: number; br: number; elong: number; rot: number }[] = [];
      for (let i = 0; i < dropCount; i++) {
        const isPrimary = i === 0;
        const a = nextRand(session) * Math.PI * 2;
        const d = isPrimary ? nextRand(session) * r * 0.22 : r * (0.45 + nextRand(session) * (0.55 + scatterRandomness * 0.4));
        beads.push({
          ox: Math.cos(a) * d,
          oy: Math.sin(a) * d,
          br: Math.max(2.4, r * (isPrimary ? 0.34 + nextRand(session) * 0.22 : 0.1 + nextRand(session) * 0.18)),
          elong: 1 + nextRand(session) * 0.28,
          rot: nextRand(session) * Math.PI,
        });
      }

      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r * 2.0 + 10);
        for (const b of beads) {
          const bx = p.x + b.ox;
          const by = p.y + b.oy;
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(b.rot);

          // 1. Offset soft dark contact shadow underneath water droplet
          ctx.fillStyle = `rgba(${deepWater.r},${deepWater.g},${deepWater.b},0.34)`;
          ctx.beginPath();
          ctx.ellipse(b.br * 0.16, b.br * 0.22, b.br * b.elong * 0.98, b.br * 0.92, 0, 0, Math.PI * 2);
          ctx.fill();

          // 2. Translucent refractive liquid dome body
          const domeGrad = ctx.createRadialGradient(-b.br * 0.25, -b.br * 0.25, b.br * 0.08, b.br * 0.1, b.br * 0.1, b.br * b.elong);
          domeGrad.addColorStop(0, `rgba(${causticBright.r},${causticBright.g},${causticBright.b},0.22)`);
          domeGrad.addColorStop(0.55, `rgba(${rgb.r},${rgb.g},${rgb.b},0.28)`);
          domeGrad.addColorStop(0.86, `rgba(${causticBright.r},${causticBright.g},${causticBright.b},0.56)`);
          domeGrad.addColorStop(1, `rgba(${deepWater.r},${deepWater.g},${deepWater.b},0.55)`);
          ctx.fillStyle = domeGrad;
          ctx.beginPath();
          ctx.ellipse(0, 0, b.br * b.elong, b.br, 0, 0, Math.PI * 2);
          ctx.fill();

          // 3. Refracted bright caustic crescent along bottom-right edge
          ctx.strokeStyle = `rgba(255,255,255,0.72)`;
          ctx.lineWidth = Math.max(0.8, b.br * 0.14);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, b.br * 0.72, 0.2, Math.PI * 0.68);
          ctx.stroke();

          // 4. Crisp dark meniscus outline
          ctx.strokeStyle = `rgba(${deepWater.r},${deepWater.g},${deepWater.b},0.48)`;
          ctx.lineWidth = Math.max(0.65, b.br * 0.075);
          ctx.beginPath();
          ctx.ellipse(0, 0, b.br * b.elong, b.br, 0, 0, Math.PI * 2);
          ctx.stroke();

          // 5. Razor-sharp white specular pinpoint highlight at top-left
          ctx.fillStyle = 'rgba(255,255,255,0.95)';
          ctx.beginPath();
          ctx.ellipse(-b.br * 0.32, -b.br * 0.3, b.br * 0.24, b.br * 0.15, -0.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      return;
    }

    if (isFoam) {
      // OCEAN FOAM: Translucent aqua swell + lacy white seafoam froth clusters & micro bubbles
      const foamRings: { ox: number; oy: number; fr: number; solid: boolean }[] = [];
      const count = Math.max(7, Math.min(14, Math.round(8 + r * 0.12)));
      for (let i = 0; i < count; i++) {
        const a = nextRand(session) * Math.PI * 2;
        const d = Math.pow(nextRand(session), 0.62) * r * (0.95 + scatterRandomness * 0.35);
        foamRings.push({
          ox: Math.cos(a) * d * 1.35,
          oy: Math.sin(a) * d * 0.62,
          fr: Math.max(1.5, r * (0.08 + nextRand(session) * 0.2)),
          solid: nextRand(session) < 0.42,
        });
      }

      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        expandBoundsForPoint(session, p.x, p.y, r * 2.0 + 10);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(symAngles[idx]);

        // Translucent oceanic swell bed
        const swellGrad = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r * 1.25);
        swellGrad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.34)`);
        swellGrad.addColorStop(0.65, `rgba(${deepWater.r},${deepWater.g},${deepWater.b},0.2)`);
        swellGrad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = swellGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.35, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();

        // Lacy seafoam rings & white froth beads
        for (const fr of foamRings) {
          if (fr.solid) {
            ctx.fillStyle = `rgba(248,253,255,${0.48 + nextRand(session) * 0.34})`;
            ctx.beginPath();
            ctx.arc(fr.ox, fr.oy, fr.fr * 0.72, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.strokeStyle = `rgba(255,255,255,${0.56 + nextRand(session) * 0.32})`;
            ctx.lineWidth = Math.max(0.9, fr.fr * 0.32);
            ctx.beginPath();
            ctx.arc(fr.ox, fr.oy, fr.fr, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      return;
    }

    // SHIMMER RIPPLES: Translucent liquid bed + undulating caustic light ribbons + sunlit specular glints
    const waveCount = Math.max(4, Math.min(8, Math.round(4 + r * 0.06)));
    const waves: {
      y: number;
      len: number;
      amp: number;
      thick: number;
      bright: boolean;
      glintX: number;
    }[] = [];
    for (let i = 0; i < waveCount; i++) {
      const frac = waveCount === 1 ? 0 : (i / (waveCount - 1)) * 2 - 1;
      waves.push({
        y: frac * r * 0.68 + (nextRand(session) - 0.5) * r * 0.14,
        len: r * (0.95 + nextRand(session) * 0.85),
        amp: r * (0.06 + nextRand(session) * 0.11) * (nextRand(session) > 0.5 ? 1 : -1),
        thick: Math.max(1, r * (0.045 + nextRand(session) * 0.065)),
        bright: i % 2 === 0 || nextRand(session) < 0.55,
        glintX: (nextRand(session) - 0.5) * r * 0.8,
      });
    }

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 2.1 + 10);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);

      // Translucent shimmering liquid body
      const liquidGrad = ctx.createRadialGradient(0, 0, r * 0.06, 0, 0, r * 1.25);
      liquidGrad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.34)`);
      liquidGrad.addColorStop(0.65, `rgba(${deepWater.r},${deepWater.g},${deepWater.b},0.22)`);
      liquidGrad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
      ctx.fillStyle = liquidGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.32, r * 0.78, 0, 0, Math.PI * 2);
      ctx.fill();

      // Undulating dark wave troughs & luminous caustic reflection webs
      ctx.lineCap = 'round';
      for (const wv of waves) {
        // Dark trough shadow slightly below the bright crest
        ctx.strokeStyle = `rgba(${deepWater.r},${deepWater.g},${deepWater.b},0.34)`;
        ctx.lineWidth = wv.thick * 1.15;
        ctx.beginPath();
        ctx.moveTo(-wv.len * 0.5, wv.y + wv.thick * 0.7);
        ctx.bezierCurveTo(-wv.len * 0.18, wv.y - wv.amp, wv.len * 0.18, wv.y + wv.amp * 1.2, wv.len * 0.5, wv.y + wv.thick * 0.5);
        ctx.stroke();

        // Luminous rippling caustic crest
        ctx.strokeStyle = wv.bright
          ? `rgba(${causticBright.r},${causticBright.g},${causticBright.b},0.72)`
          : `rgba(255,255,255,0.52)`;
        ctx.lineWidth = wv.thick;
        ctx.beginPath();
        ctx.moveTo(-wv.len * 0.5, wv.y);
        ctx.bezierCurveTo(-wv.len * 0.18, wv.y - wv.amp, wv.len * 0.18, wv.y + wv.amp, wv.len * 0.5, wv.y);
        ctx.stroke();

        // Crisp water sparkle reflection glint
        if (wv.bright) {
          ctx.fillStyle = 'rgba(255,255,255,0.88)';
          ctx.beginPath();
          ctx.ellipse(wv.glintX, wv.y, Math.max(1.5, wv.len * 0.11), Math.max(0.7, wv.thick * 0.45), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    return;
  }

  // FLOWERS & PETALS: Wild Blossom, Rose Cluster, or Falling Petals (Nature)
  if (tool === 'flowers') {
    const isRose = session.stampStyle === 'flat';
    const isPetals = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.7);
    const petalLight = shiftRgbTone(rgb, 42);
    const petalShadow = shiftRgbTone(rgb, -36);
    const rotBase = nextRand(session) * Math.PI * 2;
    const jx = (nextRand(session) - 0.5) * r * (0.28 + scatterRandomness * 0.65);
    const jy = (nextRand(session) - 0.5) * r * (0.28 + scatterRandomness * 0.65);

    if (isPetals) {
      const pCount = 3 + Math.floor(scatterRandomness * 3);
      const petals: { ox: number; oy: number; pr: number; rot: number; toneDelta: number }[] = [];
      for (let i = 0; i < pCount; i++) {
        const a = nextRand(session) * Math.PI * 2;
        const d = nextRand(session) * r * (0.9 + scatterRandomness * 0.5);
        petals.push({
          ox: Math.cos(a) * d,
          oy: Math.sin(a) * d,
          pr: Math.max(2.5, r * (0.22 + nextRand(session) * 0.24)),
          rot: nextRand(session) * Math.PI * 2,
          toneDelta: (nextRand(session) - 0.4) * 32,
        });
      }
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r * 2.0 + 8);
        for (const pt of petals) {
          const tCol = shiftRgbTone(rgb, pt.toneDelta);
          const tHi = shiftRgbTone(tCol, 36);
          ctx.save();
          ctx.translate(p.x + pt.ox, p.y + pt.oy);
          ctx.rotate(pt.rot);
          const g = ctx.createLinearGradient(-pt.pr, 0, pt.pr, 0);
          g.addColorStop(0, `rgba(${tCol.r},${tCol.g},${tCol.b},0.9)`);
          g.addColorStop(1, `rgba(${tHi.r},${tHi.g},${tHi.b},0.85)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(-pt.pr * 0.75, 0);
          ctx.bezierCurveTo(-pt.pr * 0.2, -pt.pr * 0.72, pt.pr * 0.75, -pt.pr * 0.55, pt.pr * 0.85, 0);
          ctx.bezierCurveTo(pt.pr * 0.75, pt.pr * 0.55, -pt.pr * 0.2, pt.pr * 0.72, -pt.pr * 0.75, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      return;
    }

    for (const p of symPts) {
      const cx = p.x + jx;
      const cy = p.y + jy;
      expandBoundsForPoint(session, cx, cy, r * 1.8 + 8);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotBase);

      if (isRose) {
        // Layered swirled concentric garden rose petals
        const rings = [
          { count: 6, rad: r * 0.84, w: r * 0.52, tone: petalLight, alpha: 0.92, offset: 0 },
          { count: 5, rad: r * 0.58, w: r * 0.42, tone: rgb, alpha: 0.94, offset: 0.55 },
          { count: 4, rad: r * 0.34, w: r * 0.3, tone: petalShadow, alpha: 0.96, offset: 1.1 },
        ];
        for (const ring of rings) {
          for (let i = 0; i < ring.count; i++) {
            const a = (i / ring.count) * Math.PI * 2 + ring.offset;
            ctx.save();
            ctx.rotate(a);
            ctx.fillStyle = `rgba(${ring.tone.r},${ring.tone.g},${ring.tone.b},${ring.alpha})`;
            ctx.beginPath();
            ctx.ellipse(ring.rad * 0.45, 0, ring.rad * 0.52, ring.w * 0.58, 0.22, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = `rgba(${petalShadow.r},${petalShadow.g},${petalShadow.b},0.35)`;
            ctx.lineWidth = Math.max(0.7, r * 0.03);
            ctx.stroke();
            ctx.restore();
          }
        }
        // Tight dark central rosebud core
        const deepCore = shiftRgbTone(rgb, -56);
        ctx.fillStyle = `rgba(${deepCore.r},${deepCore.g},${deepCore.b},0.94)`;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Classic 5-petal wild blossom with shaded cupped petals + golden pollen stamen core
        const petals = 5;
        for (let i = 0; i < petals; i++) {
          const a = (i / petals) * Math.PI * 2;
          ctx.save();
          ctx.rotate(a);
          const pGrad = ctx.createLinearGradient(0, 0, r * 0.95, 0);
          pGrad.addColorStop(0, `rgba(${petalShadow.r},${petalShadow.g},${petalShadow.b},0.94)`);
          pGrad.addColorStop(0.45, `rgba(${rgb.r},${rgb.g},${rgb.b},0.95)`);
          pGrad.addColorStop(1, `rgba(${petalLight.r},${petalLight.g},${petalLight.b},0.94)`);
          ctx.fillStyle = pGrad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(r * 0.22, -r * 0.48, r * 0.88, -r * 0.45, r * 0.96, -r * 0.06);
          ctx.quadraticCurveTo(r * 0.82, 0, r * 0.96, r * 0.06);
          ctx.bezierCurveTo(r * 0.88, r * 0.45, r * 0.22, r * 0.48, 0, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        // Warm golden pollen center + stamen speckles
        ctx.fillStyle = 'rgba(250, 204, 21, 0.96)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(180, 83, 9, 0.72)';
        for (let s = 0; s < 5; s++) {
          const sa = (s / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(sa) * r * 0.11, Math.sin(sa) * r * 0.11, Math.max(0.8, r * 0.038), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
    return;
  }

  // RAIN & MIST: Driving Rain, Splash Rings, or Soft Mist (Nature)
  if (tool === 'rain') {
    const isSplash = session.stampStyle === 'flat';
    const isMist = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.7);
    const brightRain = shiftRgbTone(rgb, 56);

    if (isSplash) {
      // Elliptical perspective puddle splash rings + tiny upward splash droplets
      const jx = (nextRand(session) - 0.5) * r * (0.4 + scatterRandomness * 0.8);
      const jy = (nextRand(session) - 0.5) * r * (0.4 + scatterRandomness * 0.8);
      const ringR = r * (0.45 + nextRand(session) * 0.45);
      for (const p of symPts) {
        const cx = p.x + jx;
        const cy = p.y + jy;
        expandBoundsForPoint(session, cx, cy, ringR * 1.6 + 8);
        // Outer fading ripple ring
        ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.34)`;
        ctx.lineWidth = Math.max(0.9, ringR * 0.055);
        ctx.beginPath();
        ctx.ellipse(cx, cy, ringR, ringR * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
        // Crisp inner bright ripple ring
        ctx.strokeStyle = `rgba(${brightRain.r},${brightRain.g},${brightRain.b},0.72)`;
        ctx.lineWidth = Math.max(0.8, ringR * 0.05);
        ctx.beginPath();
        ctx.ellipse(cx, cy, ringR * 0.58, ringR * 0.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        // Rebound crown splash droplet above center
        ctx.fillStyle = `rgba(${brightRain.r},${brightRain.g},${brightRain.b},0.85)`;
        ctx.beginPath();
        ctx.ellipse(cx, cy - ringR * 0.32, Math.max(1.1, ringR * 0.07), Math.max(1.8, ringR * 0.14), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (isMist) {
      // Soft atmospheric misty rain veil + micro drizzle flecks
      const jx = (nextRand(session) - 0.5) * r * 0.5;
      const jy = (nextRand(session) - 0.5) * r * 0.5;
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x + jx, p.y + jy, r * 1.5 + 8);
        const grad = ctx.createRadialGradient(p.x + jx, p.y + jy, 0, p.x + jx, p.y + jy, r * 1.35);
        grad.addColorStop(0, `rgba(${brightRain.r},${brightRain.g},${brightRain.b},0.16)`);
        grad.addColorStop(0.65, `rgba(${rgb.r},${rgb.g},${rgb.b},0.09)`);
        grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x + jx, p.y + jy, r * 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    // DRIVING RAIN: Slanted glistening raindrop streaks
    const streakCount = Math.max(4, Math.min(11, Math.round(4 + r * 0.08)));
    const slant = 1.24 + (nextRand(session) - 0.5) * 0.08; // natural ~71° rain fall angle
    const streaks: { ox: number; oy: number; len: number; thick: number; a: number }[] = [];
    for (let i = 0; i < streakCount; i++) {
      const a = nextRand(session) * Math.PI * 2;
      const d = nextRand(session) * r * (0.95 + scatterRandomness * 0.55);
      streaks.push({
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        len: r * (0.45 + nextRand(session) * 0.72),
        thick: Math.max(0.75, r * (0.02 + nextRand(session) * 0.024)),
        a: 0.34 + nextRand(session) * 0.44,
      });
    }
    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 2.1 + 8);
      for (const st of streaks) {
        const sx = p.x + st.ox;
        const sy = p.y + st.oy;
        const ex = sx + Math.cos(slant) * st.len;
        const ey = sy + Math.sin(slant) * st.len;
        const g = ctx.createLinearGradient(sx, sy, ex, ey);
        g.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        g.addColorStop(0.7, `rgba(${rgb.r},${rgb.g},${rgb.b},${st.a * 0.72})`);
        g.addColorStop(1, `rgba(${brightRain.r},${brightRain.g},${brightRain.b},${st.a})`);
        ctx.strokeStyle = g;
        ctx.lineWidth = st.thick;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }
    return;
  }

  // SKIN & PORES: Soft Pores, Freckles, or Stipple Blush (Animal / Portrait)
  if (tool === 'skin') {
    const isFreckles = session.stampStyle === 'flat';
    const isBlush = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const poreShadow = shiftRgbTone(rgb, -28);
    const poreLight = shiftRgbTone(rgb, 24);
    const count = isFreckles
      ? Math.max(4, Math.min(10, Math.round(4 + r * 0.07)))
      : isBlush
      ? Math.max(10, Math.min(20, Math.round(10 + r * 0.2)))
      : Math.max(10, Math.min(18, Math.round(10 + r * 0.2)));

    const dots: { ox: number; oy: number; dr: number; a: number; toneDelta: number }[] = [];
    for (let i = 0; i < count; i++) {
      const a = nextRand(session) * Math.PI * 2;
      const d = Math.pow(nextRand(session), isBlush ? 0.45 : 0.6) * r * (0.95 + scatterRandomness * 0.35);
      dots.push({
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        dr: isFreckles
          ? Math.max(1.2, r * (0.045 + nextRand(session) * 0.085))
          : isBlush
          ? Math.max(1.8, r * (0.09 + nextRand(session) * 0.16))
          : Math.max(0.85, r * (0.025 + nextRand(session) * 0.032)),
        a: isFreckles ? 0.28 + nextRand(session) * 0.42 : isBlush ? 0.045 + nextRand(session) * 0.065 : 0.18 + nextRand(session) * 0.22,
        toneDelta: (nextRand(session) - 0.5) * 30,
      });
    }

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 1.55 + 6);
      if (isBlush) {
        // Single soft blush radial glow + lightweight powdery stipple dots (0 inner-loop gradients)
        const baseGlow = ctx.createRadialGradient(p.x, p.y, r * 0.08, p.x, p.y, r * 1.25);
        baseGlow.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.12)`);
        baseGlow.addColorStop(0.65, `rgba(${rgb.r},${rgb.g},${rgb.b},0.05)`);
        baseGlow.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
        ctx.fillStyle = baseGlow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const dt of dots) {
        const dx = p.x + dt.ox;
        const dy = p.y + dt.oy;
        if (isFreckles) {
          const fTone = shiftRgbTone(rgb, dt.toneDelta - 14);
          ctx.fillStyle = `rgba(${fTone.r},${fTone.g},${fTone.b},${dt.a})`;
          ctx.beginPath();
          ctx.ellipse(dx, dy, dt.dr * 1.15, dt.dr * 0.88, dt.toneDelta, 0, Math.PI * 2);
          ctx.fill();
        } else if (isBlush) {
          ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${dt.a})`;
          ctx.beginPath();
          ctx.arc(dx, dy, dt.dr * 1.35, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Subtle micro-pore dimple + micro skin highlight rim
          ctx.fillStyle = `rgba(${poreShadow.r},${poreShadow.g},${poreShadow.b},${dt.a})`;
          ctx.beginPath();
          ctx.arc(dx, dy, dt.dr, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(${poreLight.r},${poreLight.g},${poreLight.b},${dt.a * 0.6})`;
          ctx.beginPath();
          ctx.arc(dx - dt.dr * 0.45, dy - dt.dr * 0.45, dt.dr * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    return;
  }

  // RIBBONS & SWIRLS: Silk Ribbon, Double Streamer, or Curly Trim (Shapes)
  if (tool === 'ribbons') {
    const isDouble = session.stampStyle === 'flat';
    const isCurly = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.62);
    const phase = distanceAlongStroke * (0.045 / Math.max(0.45, r * 0.04));
    const twistScale = isCurly ? 0.55 + Math.abs(Math.sin(phase * 1.5)) * 0.65 : 0.24 + Math.abs(Math.cos(phase)) * 0.92;
    const isFlipped = Math.cos(phase) < 0;
    const sheenLight = shiftRgbTone(rgb, isFlipped ? 18 : 54);
    const foldDark = shiftRgbTone(rgb, isFlipped ? -48 : -24);

    for (let idx = 0; idx < symPts.length; idx++) {
      const p = symPts[idx];
      expandBoundsForPoint(session, p.x, p.y, r * 1.7 + 6);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(symAngles[idx]);

      if (isDouble) {
        // Twin parallel festive ribbons with satin sheen
        const offset = r * 0.54;
        const bandH = Math.max(2, r * 0.46 * (0.65 + 0.35 * twistScale));
        const bandW = Math.max(2, r * 0.58);
        for (const side of [-1, 1]) {
          const by = side * offset;
          const g = ctx.createLinearGradient(0, by - bandH * 0.5, 0, by + bandH * 0.5);
          g.addColorStop(0, `rgba(${foldDark.r},${foldDark.g},${foldDark.b},0.92)`);
          g.addColorStop(0.45, `rgba(${sheenLight.r},${sheenLight.g},${sheenLight.b},0.96)`);
          g.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0.92)`);
          ctx.fillStyle = g;
          ctx.fillRect(-bandW * 0.5, by - bandH * 0.5, bandW, bandH);
        }
      } else if (isCurly) {
        // Scalloped decorative ruffled ribbon edge
        const scallopY = Math.sin(phase * 2.2) * r * 0.42;
        const g = ctx.createLinearGradient(0, -r * 0.9, 0, r * 0.9);
        g.addColorStop(0, `rgba(${sheenLight.r},${sheenLight.g},${sheenLight.b},0.92)`);
        g.addColorStop(0.5, `rgba(${rgb.r},${rgb.g},${rgb.b},0.94)`);
        g.addColorStop(1, `rgba(${foldDark.r},${foldDark.g},${foldDark.b},0.92)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, scallopY, Math.max(1.8, r * 0.36), Math.max(2, r * 0.62 * twistScale), 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Shaded 3D flowing satin silk ribbon with smooth sinusoidal twist
        const ribH = Math.max(2.2, r * 1.55 * twistScale);
        const ribW = Math.max(2.4, r * 0.55);
        const g = ctx.createLinearGradient(0, -ribH * 0.5, 0, ribH * 0.5);
        g.addColorStop(0, `rgba(${foldDark.r},${foldDark.g},${foldDark.b},0.94)`);
        g.addColorStop(0.32, `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`);
        g.addColorStop(0.52, `rgba(${sheenLight.r},${sheenLight.g},${sheenLight.b},0.98)`);
        g.addColorStop(0.75, `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`);
        g.addColorStop(1, `rgba(${foldDark.r},${foldDark.g},${foldDark.b},0.94)`);
        ctx.fillStyle = g;
        ctx.fillRect(-ribW * 0.5, -ribH * 0.5, ribW, ribH);
      }
      ctx.restore();
    }
    return;
  }

  // COMIC CALLOUTS: Speech Bubble, Thought Cloud, or Action Burst (Shapes)
  if (tool === 'speechBubble') {
    const isThought = session.stampStyle === 'flat';
    const isBurst = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.86);
    const fillInterior = {
      r: Math.min(255, Math.round(rgb.r * 0.14 + 255 * 0.86)),
      g: Math.min(255, Math.round(rgb.g * 0.14 + 255 * 0.86)),
      b: Math.min(255, Math.round(rgb.b * 0.14 + 255 * 0.86)),
    };
    const strokeW = Math.max(1.5, r * 0.085);

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 1.65 + 8);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`;
      ctx.lineWidth = strokeW;

      if (isBurst) {
        // Jagged 12-point comic action starburst
        const spikes = 12;
        ctx.fillStyle = `rgba(${fillInterior.r},${fillInterior.g},${fillInterior.b},0.94)`;
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI * 0.5;
          const isOuter = i % 2 === 0;
          const rad = r * (isOuter ? 1.15 : 0.62);
          const vx = Math.cos(a) * rad * 1.12;
          const vy = Math.sin(a) * rad * 0.86;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (isThought) {
        // Fluffy multi-lobe comic thought cloud + trailing thought dots
        const lobes = [
          { x: -r * 0.52, y: -r * 0.04, rad: r * 0.34 },
          { x: -r * 0.24, y: -r * 0.34, rad: r * 0.36 },
          { x: r * 0.22, y: -r * 0.34, rad: r * 0.36 },
          { x: r * 0.54, y: -r * 0.04, rad: r * 0.34 },
          { x: r * 0.26, y: r * 0.24, rad: r * 0.34 },
          { x: -r * 0.22, y: r * 0.24, rad: r * 0.34 },
        ];
        // Outer stroke pass then crisp interior fill so cloud perimeter stays clean
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`;
        for (const lb of lobes) {
          ctx.beginPath();
          ctx.arc(lb.x, lb.y, lb.rad + strokeW, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${fillInterior.r},${fillInterior.g},${fillInterior.b},0.96)`;
        for (const lb of lobes) {
          ctx.beginPath();
          ctx.arc(lb.x, lb.y, lb.rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.05, r * 0.52, r * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();

        // Trailing thought dots
        const trailDots = [
          { x: -r * 0.44, y: r * 0.68, rad: r * 0.13 },
          { x: -r * 0.64, y: r * 0.92, rad: r * 0.085 },
        ];
        for (const td of trailDots) {
          ctx.fillStyle = `rgba(${fillInterior.r},${fillInterior.g},${fillInterior.b},0.96)`;
          ctx.beginPath();
          ctx.arc(td.x, td.y, td.rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        // Classic outlined comic speech balloon with pointed dialogue tail
        const rx = r * 0.98;
        const ry = r * 0.66;
        ctx.fillStyle = `rgba(${fillInterior.r},${fillInterior.g},${fillInterior.b},0.95)`;
        ctx.beginPath();
        ctx.moveTo(-rx * 0.25, ry * 0.92);
        ctx.lineTo(-rx * 0.62, ry * 1.48);
        ctx.lineTo(-rx * 0.02, ry * 0.98);
        ctx.bezierCurveTo(rx * 0.66, ry * 1.02, rx * 1.04, ry * 0.56, rx, 0);
        ctx.bezierCurveTo(rx, -ry * 0.62, rx * 0.55, -ry, 0, -ry);
        ctx.bezierCurveTo(-rx * 0.58, -ry, -rx, -ry * 0.62, -rx, 0);
        ctx.bezierCurveTo(-rx, ry * 0.48, -rx * 0.68, ry * 0.82, -rx * 0.25, ry * 0.92);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
    return;
  }

  // FIRE & EMBERS: Licking Flame, Glowing Embers, or Heat Sparks (FX)
  if (tool === 'fire') {
    const isEmbers = session.stampStyle === 'flat';
    const isSparks = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.64);
    const outerFire = {
      r: Math.min(255, Math.round(rgb.r * 0.45 + 225 * 0.55)),
      g: Math.min(255, Math.round(rgb.g * 0.35 + 64 * 0.65)),
      b: Math.min(255, Math.round(rgb.b * 0.3 + 12 * 0.7)),
    };
    const midFire = {
      r: Math.min(255, Math.round(rgb.r * 0.3 + 255 * 0.7)),
      g: Math.min(255, Math.round(rgb.g * 0.35 + 158 * 0.65)),
      b: Math.min(255, Math.round(rgb.b * 0.25 + 24 * 0.75)),
    };

    if (isEmbers) {
      const eCount = Math.min(6, 4 + Math.floor(scatterRandomness * 3));
      const embers: { ox: number; oy: number; er: number; elong: number; rot: number }[] = [];
      for (let i = 0; i < eCount; i++) {
        const a = nextRand(session) * Math.PI * 2;
        const d = Math.pow(nextRand(session), 0.58) * r * (1.1 + scatterRandomness * 0.45);
        embers.push({
          ox: Math.cos(a) * d,
          oy: Math.sin(a) * d,
          er: Math.max(1.5, r * (0.06 + nextRand(session) * 0.14)),
          elong: 1.2 + nextRand(session) * 1.1,
          rot: -Math.PI * 0.5 + (nextRand(session) - 0.5) * 0.9,
        });
      }
      const outerHaloFill = `rgba(${outerFire.r},${outerFire.g},${outerFire.b},0.22)`;
      const innerHaloFill = `rgba(${midFire.r},${midFire.g},${midFire.b},0.48)`;
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r * 2.0 + 10);
        for (const em of embers) {
          const ex = p.x + em.ox;
          const ey = p.y + em.oy;
          // Layered translucent ember glow (avoids inner-loop radial gradient churn)
          ctx.fillStyle = outerHaloFill;
          ctx.beginPath();
          ctx.arc(ex, ey, em.er * 2.7, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = innerHaloFill;
          ctx.beginPath();
          ctx.arc(ex, ey, em.er * 1.45, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.translate(ex, ey);
          ctx.rotate(em.rot);
          ctx.fillStyle = 'rgba(255, 250, 224, 0.95)';
          ctx.beginPath();
          ctx.ellipse(0, 0, em.er * em.elong * 0.65, em.er * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      return;
    }

    if (isSparks) {
      const sCount = 6 + Math.floor(scatterRandomness * 6);
      const sparks: { ox: number; oy: number; len: number; ang: number; thick: number }[] = [];
      for (let i = 0; i < sCount; i++) {
        const a = nextRand(session) * Math.PI * 2;
        const d = nextRand(session) * r * (1.1 + scatterRandomness * 0.5);
        sparks.push({
          ox: Math.cos(a) * d,
          oy: Math.sin(a) * d,
          len: r * (0.28 + nextRand(session) * 0.55),
          ang: -Math.PI * 0.5 + (nextRand(session) - 0.5) * 1.1,
          thick: Math.max(0.8, r * (0.025 + nextRand(session) * 0.03)),
        });
      }
      for (const p of symPts) {
        expandBoundsForPoint(session, p.x, p.y, r * 2.1 + 10);
        for (const sp of sparks) {
          const sx = p.x + sp.ox;
          const sy = p.y + sp.oy;
          const ex = sx + Math.cos(sp.ang) * sp.len;
          const ey = sy + Math.sin(sp.ang) * sp.len;
          const g = ctx.createLinearGradient(sx, sy, ex, ey);
          g.addColorStop(0, `rgba(${outerFire.r},${outerFire.g},${outerFire.b},0)`);
          g.addColorStop(0.55, `rgba(${midFire.r},${midFire.g},${midFire.b},0.82)`);
          g.addColorStop(1, 'rgba(255,252,230,0.98)');
          ctx.strokeStyle = g;
          ctx.lineWidth = sp.thick;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
      }
      return;
    }

    // LICKING FLAME: Layered fluid plasma flame tongues with radiant orange halo & white-hot core
    const flicker = (nextRand(session) - 0.5) * r * 0.45;
    const tilt = (nextRand(session) - 0.5) * 0.36;
    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 2.1 + 12);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(tilt);

      // Radiant warm fire aura
      const aura = ctx.createRadialGradient(0, -r * 0.12, r * 0.08, 0, -r * 0.12, r * 1.45);
      aura.addColorStop(0, `rgba(${midFire.r},${midFire.g},${midFire.b},0.34)`);
      aura.addColorStop(0.55, `rgba(${outerFire.r},${outerFire.g},${outerFire.b},0.2)`);
      aura.addColorStop(1, `rgba(${outerFire.r},${outerFire.g},${outerFire.b},0)`);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, r * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Outer crimson-orange licking flame tongue
      const drawFlameTongue = (scaleW: number, scaleH: number, sway: number, fill: string) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(0, r * 0.52 * scaleH);
        ctx.bezierCurveTo(-r * 0.72 * scaleW, r * 0.34 * scaleH, -r * 0.58 * scaleW, -r * 0.38 * scaleH, sway, -r * 1.18 * scaleH);
        ctx.bezierCurveTo(r * 0.52 * scaleW, -r * 0.42 * scaleH, r * 0.74 * scaleW, r * 0.32 * scaleH, 0, r * 0.52 * scaleH);
        ctx.closePath();
        ctx.fill();
      };

      drawFlameTongue(1.0, 1.0, flicker, `rgba(${outerFire.r},${outerFire.g},${outerFire.b},0.76)`);
      drawFlameTongue(0.68, 0.76, flicker * 0.65, `rgba(${midFire.r},${midFire.g},${midFire.b},0.84)`);
      drawFlameTongue(0.38, 0.48, flicker * 0.3, 'rgba(255, 250, 215, 0.92)');
      ctx.restore();
    }
    return;
  }

  // BOKEH & LENS: Soft Bokeh, Hex Flare, or Rim Dust (FX)
  if (tool === 'bokeh') {
    const isHex = session.stampStyle === 'flat';
    const isDust = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const rimBright = shiftRgbTone(rgb, 56);
    const count = isDust ? 6 + Math.floor(scatterRandomness * 5) : 1 + (scatterRandomness > 0.35 && nextRand(session) > 0.48 ? 1 : 0);
    const orbs: { ox: number; oy: number; br: number; rot: number; a: number }[] = [];
    for (let i = 0; i < count; i++) {
      const a = nextRand(session) * Math.PI * 2;
      const d = i === 0 && !isDust ? nextRand(session) * r * 0.35 : nextRand(session) * r * (1.05 + scatterRandomness * 0.6);
      orbs.push({
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        br: isDust
          ? Math.max(1.5, r * (0.06 + nextRand(session) * 0.16))
          : Math.max(4, r * (0.42 + nextRand(session) * 0.46)),
        rot: nextRand(session) * Math.PI,
        a: isDust ? 0.25 + nextRand(session) * 0.42 : 0.22 + nextRand(session) * 0.24,
      });
    }

    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 2.2 + 10);
      for (const orb of orbs) {
        const ox = p.x + orb.ox;
        const oy = p.y + orb.oy;
        ctx.save();
        ctx.translate(ox, oy);
        if (isHex) {
          ctx.rotate(orb.rot);
          ctx.beginPath();
          for (let s = 0; s < 6; s++) {
            const sa = (s / 6) * Math.PI * 2;
            const vx = Math.cos(sa) * orb.br;
            const vy = Math.sin(sa) * orb.br;
            if (s === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
          const hg = ctx.createRadialGradient(0, 0, orb.br * 0.1, 0, 0, orb.br);
          hg.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${orb.a * 0.65})`);
          hg.addColorStop(0.82, `rgba(${rimBright.r},${rimBright.g},${rimBright.b},${orb.a * 1.15})`);
          hg.addColorStop(1, `rgba(${rimBright.r},${rimBright.g},${rimBright.b},${orb.a * 1.45})`);
          ctx.fillStyle = hg;
          ctx.fill();
          ctx.strokeStyle = `rgba(255,255,255,${orb.a * 0.95})`;
          ctx.lineWidth = Math.max(0.8, orb.br * 0.065);
          ctx.stroke();
        } else if (isDust) {
          const dg = ctx.createRadialGradient(0, 0, 0, 0, 0, orb.br * 1.45);
          dg.addColorStop(0, `rgba(255,255,255,${orb.a * 1.25})`);
          dg.addColorStop(0.45, `rgba(${rimBright.r},${rimBright.g},${rimBright.b},${orb.a * 0.72})`);
          dg.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
          ctx.fillStyle = dg;
          ctx.beginPath();
          ctx.arc(0, 0, orb.br * 1.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Creamy photographic bokeh orb with luminous bright edge ring
          const bg = ctx.createRadialGradient(0, 0, orb.br * 0.1, 0, 0, orb.br);
          bg.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${orb.a * 0.52})`);
          bg.addColorStop(0.78, `rgba(${rgb.r},${rgb.g},${rgb.b},${orb.a * 0.72})`);
          bg.addColorStop(0.94, `rgba(${rimBright.r},${rimBright.g},${rimBright.b},${orb.a * 1.45})`);
          bg.addColorStop(1, `rgba(${rimBright.r},${rimBright.g},${rimBright.b},0)`);
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(0, 0, orb.br, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    return;
  }

  // PAINT SPLATTER: Fine Mist Flick, Heavy Drips, or Action Splash (FX)
  if (tool === 'splatter') {
    const isDrips = session.stampStyle === 'flat';
    const isSplash = session.stampStyle === 'textured';
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.72);
    const darkSplatter = shiftRgbTone(rgb, -24);

    if (isDrips) {
      // Heavy paint blob with downward gravity drip trail & bulbous drip tip
      const mainR = Math.max(3, r * (0.26 + nextRand(session) * 0.24));
      const hasDrip = nextRand(session) < 0.76;
      const dripLen = hasDrip ? r * (0.7 + nextRand(session) * 1.45) : 0;
      const dripW = Math.max(1.6, mainR * (0.28 + nextRand(session) * 0.22));
      const jx = (nextRand(session) - 0.5) * r * (0.35 + scatterRandomness * 0.6);
      const jy = (nextRand(session) - 0.5) * r * (0.35 + scatterRandomness * 0.6);

      for (const p of symPts) {
        const cx = p.x + jx;
        const cy = p.y + jy;
        expandBoundsForPoint(session, cx, cy + dripLen * 0.5, Math.max(mainR, dripLen) + 10);
        ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.94)`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, mainR * 1.08, mainR * 0.94, 0, 0, Math.PI * 2);
        ctx.fill();

        if (hasDrip) {
          ctx.strokeStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.94)`;
          ctx.lineWidth = dripW;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(cx, cy + mainR * 0.4);
          ctx.lineTo(cx, cy + dripLen);
          ctx.stroke();

          ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},0.96)`;
          ctx.beginPath();
          ctx.ellipse(cx, cy + dripLen, dripW * 0.72, dripW * 0.96, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    if (isSplash) {
      // Natural directional brush-flick streaks flying along the stroke trajectory
      const flickCount = 5 + Math.floor(scatterRandomness * 6);
      const flicks: {
        perpOff: number;
        alongOff: number;
        angOff: number;
        rx: number;
        ry: number;
        a: number;
        dark: boolean;
      }[] = [];
      for (let i = 0; i < flickCount; i++) {
        const isStreak = nextRand(session) < 0.45;
        const rx = isStreak
          ? Math.max(1.8, r * (0.14 + nextRand(session) * 0.28))
          : Math.max(0.75, r * (0.03 + nextRand(session) * 0.08));
        const ry = isStreak ? Math.max(0.75, rx * (0.22 + nextRand(session) * 0.22)) : rx * (0.78 + nextRand(session) * 0.3);
        flicks.push({
          perpOff: (nextRand(session) - 0.5) * r * (1.45 + scatterRandomness * 0.9),
          alongOff: (nextRand(session) - 0.35) * r * (1.2 + scatterRandomness * 0.8),
          angOff: (nextRand(session) - 0.5) * (0.42 + scatterRandomness * 0.48),
          rx,
          ry,
          a: clamp(0.46 + nextRand(session) * 0.44, 0.32, 0.92),
          dark: nextRand(session) < 0.28,
        });
      }
      for (let idx = 0; idx < symPts.length; idx++) {
        const p = symPts[idx];
        const baseA = symAngles[idx];
        const dx = Math.cos(baseA);
        const dy = Math.sin(baseA);
        const px = -dy;
        const py = dx;
        expandBoundsForPoint(session, p.x, p.y, r * 2.1 + 10);
        for (const fl of flicks) {
          const col = fl.dark ? darkSplatter : rgb;
          const fx = p.x + dx * fl.alongOff + px * fl.perpOff;
          const fy = p.y + dy * fl.alongOff + py * fl.perpOff;
          ctx.fillStyle = `rgba(${col.r},${col.g},${col.b},${fl.a.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(fx, fy, fl.rx, fl.ry, baseA + fl.angOff, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    // FINE MIST FLICK: Crisp varied spray-flick droplets & micro ink specks
    const speckCount = Math.max(12, Math.min(34, Math.round(14 + r * 0.32 + scatterRandomness * 10)));
    const specks: { ox: number; oy: number; sr: number; dark: boolean; a: number }[] = [];
    for (let i = 0; i < speckCount; i++) {
      const a = nextRand(session) * Math.PI * 2;
      const d = Math.pow(nextRand(session), 0.56) * r * (1.1 + scatterRandomness * 0.65);
      const isBig = nextRand(session) < 0.16;
      specks.push({
        ox: Math.cos(a) * d,
        oy: Math.sin(a) * d,
        sr: isBig
          ? Math.max(1.8, r * (0.065 + nextRand(session) * 0.08))
          : Math.max(0.65, r * (0.016 + nextRand(session) * 0.036)),
        dark: nextRand(session) < 0.25,
        a: clamp(0.55 + nextRand(session) * 0.42, 0.4, 0.96),
      });
    }
    for (const p of symPts) {
      expandBoundsForPoint(session, p.x, p.y, r * 2.1 + 8);
      for (const sp of specks) {
        const col = sp.dark ? darkSplatter : rgb;
        ctx.fillStyle = `rgba(${col.r},${col.g},${col.b},${sp.a})`;
        ctx.beginPath();
        ctx.arc(p.x + sp.ox, p.y + sp.oy, sp.sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }
}

function stampPointWithMultiOrientation(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  x: number,
  y: number,
  pressure: number,
  distanceAlongStroke: number,
  strokeAngle = session.lastAngle
): void {
  if (
    session.multiColorEnabled &&
    session.multiColorOrientation === 'vertical' &&
    session.multiColors.length >= 2 &&
    session.tool !== 'eraser'
  ) {
    const r = computeTaperedRadius(session, pressure, distanceAlongStroke, 0.5);
    const lanes = Math.min(session.multiColors.length, 6);
    const perpX = -Math.sin(strokeAngle);
    const perpY = Math.cos(strokeAngle);
    const origSize = session.size;
    const laneSizeScale = clamp(1.35 / Math.sqrt(lanes), 0.42, 0.85);
    session.size = Math.max(1.5, origSize * laneSizeScale);
    try {
      for (let lane = 0; lane < lanes; lane++) {
        const frac01 = lanes <= 1 ? 0.5 : lane / (lanes - 1);
        const signed = frac01 * 2 - 1; // -1..+1 across brush width
        const off = signed * r * 0.72;
        const laneHex = resolveSideBySideColor(session, frac01);
        stampSinglePoint(
          ctx,
          session,
          x + perpX * off,
          y + perpY * off,
          pressure,
          distanceAlongStroke,
          strokeAngle,
          laneHex
        );
      }
    } finally {
      session.size = origSize;
    }
    return;
  }

  stampSinglePoint(ctx, session, x, y, pressure, distanceAlongStroke, strokeAngle);
}

interface DiscreteStampRule {
  spacing: number;
  maxPerStroke: number;
}

/**
 * Returns true arc-length spacing (and single-tap limit for Comic Callouts) for discrete motif
 * stamps so dragging slowly never piles overlapping icons on top of each other, while continuous
 * trails stay smooth without abruptly stopping mid-stroke.
 */
function getDiscreteStampRule(
  tool: Exclude<ToolType, 'fill' | 'blend'>,
  stampStyle: BrushStampStyle,
  r: number,
  scatterRandomness: number
): DiscreteStampRule | null {
  const safeR = Math.max(1.2, r);
  const spreadAdj = 1 - scatterRandomness * 0.12;
  const UNLIMITED = Number.POSITIVE_INFINITY;

  switch (tool) {
    case 'speechBubble':
      // Single-placement comic callout: 1 crisp stamp per tap/stroke, never repeats on drag
      return { spacing: Number.POSITIVE_INFINITY, maxPerStroke: 1 };
    case 'arrows':
      return { spacing: Math.max(20, safeR * 2.1), maxPerStroke: UNLIMITED };
    case 'hearts':
      return { spacing: Math.max(18, safeR * 1.95 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'geoShapes':
    case 'outlineShapes':
      return { spacing: Math.max(16, safeR * 1.85 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'flowers':
      return stampStyle === 'textured'
        ? { spacing: Math.max(14, safeR * 1.5 * spreadAdj), maxPerStroke: UNLIMITED }
        : { spacing: Math.max(18, safeR * 1.9 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'splatter':
      return stampStyle === 'classic'
        ? { spacing: Math.max(16, safeR * 1.65 * spreadAdj), maxPerStroke: UNLIMITED }
        : { spacing: Math.max(20, safeR * 2.0 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'bubbles':
      return stampStyle === 'textured'
        ? { spacing: Math.max(14, safeR * 1.55 * spreadAdj), maxPerStroke: UNLIMITED }
        : { spacing: Math.max(18, safeR * 1.95 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'stars':
      return { spacing: Math.max(16, safeR * 1.85 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'sparkles':
      return stampStyle === 'textured'
        ? { spacing: Math.max(14, safeR * 1.55 * spreadAdj), maxPerStroke: UNLIMITED }
        : { spacing: Math.max(16, safeR * 1.85 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'bokeh':
      return { spacing: Math.max(18, safeR * 1.9 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'feathers':
      return { spacing: Math.max(18, safeR * 1.85 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'leaves':
      return { spacing: Math.max(14, safeR * 1.6 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'snow':
      return stampStyle === 'flat'
        ? { spacing: Math.max(18, safeR * 1.95 * spreadAdj), maxPerStroke: UNLIMITED }
        : { spacing: Math.max(14, safeR * 1.45 * spreadAdj), maxPerStroke: UNLIMITED };
    case 'rain':
      if (stampStyle === 'flat') {
        return { spacing: Math.max(20, safeR * 2.05 * spreadAdj), maxPerStroke: UNLIMITED };
      }
      if (stampStyle === 'classic') {
        return { spacing: Math.max(14, safeR * 1.5 * spreadAdj), maxPerStroke: UNLIMITED };
      }
      return null;
    case 'waterSurface':
      return stampStyle === 'textured'
        ? { spacing: Math.max(18, safeR * 1.85 * spreadAdj), maxPerStroke: UNLIMITED }
        : null;
    case 'spots':
      return { spacing: Math.max(16, safeR * 1.7 * spreadAdj), maxPerStroke: UNLIMITED };
    default:
      return null;
  }
}

export function stampInitialPoint(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession
): void {
  // For Follow Stroke & Flow Curve geometric patterns, wait a few pixels of drag so the
  // initial cap aligns cleanly to your stroke angle with zero misaligned 0° ghost dot.
  // (Single taps with no drag are cleanly stamped in finishStrokeTaper on pointerup.)
  if (
    isGeometricTileTool(session.tool, session.stampStyle) &&
    session.patternPlacement !== 'fixed'
  ) {
    session.patternOrigin = { x: session.lastPoint.x, y: session.lastPoint.y };
    session.patternAngleLocked = false;
    session.geoPatternHasPainted = false;
    session.flowSmoothedAngle = null;
    session.lastFlowEdges = null;
    return;
  }

  // Wait a tiny drag for directional Arrows so the first arrow points along your stroke
  // instead of sideways at 0° (pure taps still stamp cleanly in finishStrokeTaper).
  if (session.tool === 'arrows') {
    session.strokeStampCount = 0;
    session.nextStampDist = 6;
    return;
  }

  stampPointWithMultiOrientation(
    ctx,
    session,
    session.lastPoint.x,
    session.lastPoint.y,
    session.lastPoint.pressure,
    0,
    session.lastAngle
  );

  const initR = computeTaperedRadius(session, session.lastPoint.pressure, 0, 0.5);
  const discreteRule = getDiscreteStampRule(
    session.tool,
    session.stampStyle,
    initR,
    session.scatterRandomness
  );
  if (discreteRule) {
    session.strokeStampCount = 1;
    session.nextStampDist = discreteRule.spacing;
  }
}

function rasterizeQuadraticSpan(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  p0: { x: number; y: number },
  ctrl: { x: number; y: number },
  p2: { x: number; y: number },
  pStart: number,
  pEnd: number,
  distStart: number
): number {
  const approxLen =
    Math.hypot(ctrl.x - p0.x, ctrl.y - p0.y) + Math.hypot(p2.x - ctrl.x, p2.y - ctrl.y);

  if (approxLen < 0.05) return 0;

  const hasCustomShader =
    session.tool !== 'eraser' &&
    Boolean(
      session.shaderParams &&
        (session.shaderParams.enabled ||
          session.shaderParams.tipImageDataUrl ||
          session.shaderParams.proceduralTipId ||
          session.shaderParams.tipShape !== 'default')
    );

  if (
    !hasCustomShader &&
    (((session.tool === 'pen' || session.tool === 'brush') && session.stampStyle !== 'textured') ||
      (session.tool === 'eraser' && session.eraserStyle === 'hard'))
  ) {
    const rStart = computeTaperedRadius(session, pStart, distStart, 0.5);
    const rEnd = computeTaperedRadius(session, pEnd, distStart + approxLen, 0.5);
    const minLocalR = Math.min(rStart, rEnd);
    const segStep = Math.max(1.2, Math.min(4.5, minLocalR * 0.85));
    const steps = Math.max(1, Math.min(220, Math.ceil(approxLen / segStep)));

    let prevX = p0.x;
    let prevY = p0.y;
    let prevR = rStart;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const inv = 1 - t;
      const sx = inv * inv * p0.x + 2 * inv * t * ctrl.x + t * t * p2.x;
      const sy = inv * inv * p0.y + 2 * inv * t * ctrl.y + t * t * p2.y;
      const sp = pStart + (pEnd - pStart) * t;
      const distHere = distStart + approxLen * t;
      const sr = computeTaperedRadius(session, sp, distHere, 0.5);
      const segAngle =
        Math.hypot(sx - prevX, sy - prevY) > 0.2
          ? Math.atan2(sy - prevY, sx - prevX)
          : session.lastAngle;
      session.lastAngle = segAngle;
      const drawAngle = resolveStylusAngle(session, segAngle);
      const spanAlpha = computeStylusSpanAlpha(session, sp);
      if (i % 3 === 0) session.stampIndex += 1;

      if (spanAlpha < 0.995) {
        ctx.save();
        ctx.globalAlpha *= spanAlpha;
      }
      drawCapsuleSpan(
        ctx,
        session,
        prevX,
        prevY,
        prevR,
        sx,
        sy,
        sr,
        distHere,
        drawAngle,
        session.tool === 'eraser',
        sp
      );
      if (spanAlpha < 0.995) {
        ctx.restore();
      }
      prevX = sx;
      prevY = sy;
      prevR = sr;
    }
    return approxLen;
  }

  if (
    session.tool === 'hair' ||
    session.tool === 'oil' ||
    session.tool === 'acrylic' ||
    session.tool === 'light'
  ) {
    const rStart = computeTaperedRadius(session, pStart, distStart, 0.5);
    const rEnd = computeTaperedRadius(session, pEnd, distStart + approxLen, 0.5);
    const segStep = Math.max(2.0, Math.min(6.0, Math.min(rStart, rEnd) * 0.65));
    const steps = Math.max(1, Math.min(180, Math.ceil(approxLen / segStep)));

    let prevX = p0.x;
    let prevY = p0.y;
    let prevR = rStart;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const inv = 1 - t;
      const sx = inv * inv * p0.x + 2 * inv * t * ctrl.x + t * t * p2.x;
      const sy = inv * inv * p0.y + 2 * inv * t * ctrl.y + t * t * p2.y;
      const sp = pStart + (pEnd - pStart) * t;
      const distHere = distStart + approxLen * t;
      const sr = computeTaperedRadius(session, sp, distHere, 0.5);
      const segAngle =
        Math.hypot(sx - prevX, sy - prevY) > 0.2
          ? Math.atan2(sy - prevY, sx - prevX)
          : session.lastAngle;
      session.lastAngle = segAngle;
      const drawAngle = resolveStylusAngle(session, segAngle);
      const spanAlpha = computeStylusSpanAlpha(session, sp);
      if (i % 3 === 0) session.stampIndex += 1;

      if (spanAlpha < 0.995) {
        ctx.save();
        ctx.globalAlpha *= spanAlpha;
      }
      drawMultiFilamentSpan(ctx, session, prevX, prevY, prevR, sx, sy, sr, drawAngle, distHere, sp);
      if (spanAlpha < 0.995) {
        ctx.restore();
      }
      prevX = sx;
      prevY = sy;
      prevR = sr;
    }
    return approxLen;
  }

  // Seamless world-space geometric pattern & architectural material painting
  if (isGeometricTileTool(session.tool, session.stampStyle)) {
    const rStart = computeTaperedRadius(session, pStart, distStart, 0.5);
    const rEnd = computeTaperedRadius(session, pEnd, distStart + approxLen, 0.5);
    const minLocalR = Math.min(rStart, rEnd);
    const segStep = Math.max(2.0, Math.min(8.0, minLocalR * 0.75));
    const steps = Math.max(1, Math.min(180, Math.ceil(approxLen / segStep)));

    let prevX = p0.x;
    let prevY = p0.y;
    let prevR = rStart;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const inv = 1 - t;
      const sx = inv * inv * p0.x + 2 * inv * t * ctrl.x + t * t * p2.x;
      const sy = inv * inv * p0.y + 2 * inv * t * ctrl.y + t * t * p2.y;
      const sp = pStart + (pEnd - pStart) * t;
      const distHere = distStart + approxLen * t;
      const sr = computeTaperedRadius(session, sp, distHere, 0.5);
      const spanAlpha = computeStylusSpanAlpha(session, sp);

      if (spanAlpha < 0.995) {
        ctx.save();
        ctx.globalAlpha *= spanAlpha;
      }
      drawGeometricTileSpan(ctx, session, prevX, prevY, prevR, sx, sy, sr, distHere);
      if (spanAlpha < 0.995) {
        ctx.restore();
      }
      prevX = sx;
      prevY = sy;
      prevR = sr;
    }
    return approxLen;
  }

  // Continuous parallel stripes ribbon along stroke curve
  if (session.tool === 'stripes' && session.stampStyle === 'classic') {
    const rStart = computeTaperedRadius(session, pStart, distStart, 0.5);
    const rEnd = computeTaperedRadius(session, pEnd, distStart + approxLen, 0.5);
    const segStep = Math.max(2.0, Math.min(6.0, Math.min(rStart, rEnd) * 0.65));
    const steps = Math.max(1, Math.min(180, Math.ceil(approxLen / segStep)));

    let prevX = p0.x;
    let prevY = p0.y;
    let prevR = rStart;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const inv = 1 - t;
      const sx = inv * inv * p0.x + 2 * inv * t * ctrl.x + t * t * p2.x;
      const sy = inv * inv * p0.y + 2 * inv * t * ctrl.y + t * t * p2.y;
      const sp = pStart + (pEnd - pStart) * t;
      const distHere = distStart + approxLen * t;
      const sr = computeTaperedRadius(session, sp, distHere, 0.5);
      const segAngle =
        Math.hypot(sx - prevX, sy - prevY) > 0.2
          ? Math.atan2(sy - prevY, sx - prevX)
          : session.lastAngle;
      session.lastAngle = segAngle;
      drawParallelStripesSpan(ctx, session, prevX, prevY, prevR, sx, sy, sr, segAngle, distHere);
      prevX = sx;
      prevY = sy;
      prevR = sr;
    }
    return approxLen;
  }

  // Arc-length locked interlocking path geometry (Chains, Barbed Wire, Iron Picket Rail, Rope, Braid, Stitch)
  if (isPathGeometricTool(session.tool, session.stampStyle)) {
    const stepSize = getPathGeometricStep(session.tool, session.stampStyle, session.size);
    if (session.nextGeoDist <= 0) {
      session.nextGeoDist = distStart + stepSize;
    }
    const sampleSteps = Math.max(2, Math.min(240, Math.ceil(approxLen / Math.max(1.5, stepSize * 0.25))));
    let prevX = p0.x;
    let prevY = p0.y;
    let accum = distStart;

    for (let i = 1; i <= sampleSteps; i++) {
      const t = i / sampleSteps;
      const inv = 1 - t;
      const sx = inv * inv * p0.x + 2 * inv * t * ctrl.x + t * t * p2.x;
      const sy = inv * inv * p0.y + 2 * inv * t * ctrl.y + t * t * p2.y;
      const segD = Math.hypot(sx - prevX, sy - prevY);
      if (segD > 0.05) {
        accum += segD;
        while (accum >= session.nextGeoDist) {
          const overshoot = accum - session.nextGeoDist;
          const backT = clamp(1 - overshoot / segD, 0, 1);
          const nx = prevX + (sx - prevX) * backT;
          const ny = prevY + (sy - prevY) * backT;
          const segAngle = Math.atan2(sy - prevY, sx - prevX);
          session.lastAngle = segAngle;
          stampGeometricPathNode(ctx, session, nx, ny, segAngle, session.nextGeoDist);
          session.nextGeoDist += stepSize;
        }
        prevX = sx;
        prevY = sy;
      }
    }
    return approxLen;
  }

  // Stamp-based textured & elemental media: Pencil, Crayon, Charcoal, Airbrush, Fur, Grass, Water, Bubbles, Sparkles, Stars, Clouds, Leaves
  const rStart = computeTaperedRadius(session, pStart, distStart, 0.5);
  const rEnd = computeTaperedRadius(session, pEnd, distStart + approxLen, 0.5);
  const minLocalR = Math.max(0.8, Math.min(rStart, rEnd));

  // True arc-length accumulated spacing + per-stroke repetition caps for discrete motif/object stamps
  const discreteRule = getDiscreteStampRule(
    session.tool,
    session.stampStyle,
    minLocalR,
    session.scatterRandomness
  );
  if (discreteRule) {
    if (session.strokeStampCount >= discreteRule.maxPerStroke) {
      return approxLen;
    }
    if (session.nextStampDist <= 0) {
      session.nextStampDist = distStart + discreteRule.spacing;
    }
    const sampleSteps = Math.max(
      2,
      Math.min(140, Math.ceil(approxLen / Math.max(2.0, discreteRule.spacing * 0.25)))
    );
    let prevX = p0.x;
    let prevY = p0.y;
    let accum = distStart;

    for (let i = 1; i <= sampleSteps; i++) {
      const t = i / sampleSteps;
      const inv = 1 - t;
      const sx = inv * inv * p0.x + 2 * inv * t * ctrl.x + t * t * p2.x;
      const sy = inv * inv * p0.y + 2 * inv * t * ctrl.y + t * t * p2.y;
      const segD = Math.hypot(sx - prevX, sy - prevY);
      if (segD > 0.05) {
        accum += segD;
        while (
          accum >= session.nextStampDist &&
          session.strokeStampCount < discreteRule.maxPerStroke
        ) {
          const overshoot = accum - session.nextStampDist;
          const backT = clamp(1 - overshoot / segD, 0, 1);
          const nx = prevX + (sx - prevX) * backT;
          const ny = prevY + (sy - prevY) * backT;
          const sp = pStart + (pEnd - pStart) * t;
          const segAngle = Math.atan2(sy - prevY, sx - prevX);
          session.lastAngle = segAngle;
          const drawAngle = resolveStylusAngle(session, segAngle);
          const spanAlpha = computeStylusSpanAlpha(session, sp);
          if (spanAlpha < 0.995) {
            ctx.save();
            ctx.globalAlpha *= spanAlpha;
          }
          stampPointWithMultiOrientation(
            ctx,
            session,
            nx,
            ny,
            sp,
            session.nextStampDist,
            drawAngle
          );
          if (spanAlpha < 0.995) {
            ctx.restore();
          }
          session.strokeStampCount += 1;
          const curR = Math.max(0.8, computeTaperedRadius(session, sp, session.nextStampDist, 0.5));
          const nextRule = getDiscreteStampRule(
            session.tool,
            session.stampStyle,
            curR,
            session.scatterRandomness
          );
          session.nextStampDist += nextRule ? nextRule.spacing : discreteRule.spacing;
        }
        prevX = sx;
        prevY = sy;
      }
      if (session.strokeStampCount >= discreteRule.maxPerStroke) {
        break;
      }
    }
    return accum > distStart ? accum - distStart : approxLen;
  }

  const needsCpuPixelTooth = Boolean(
    hasCustomShader &&
      session.shaderParams &&
      (session.smoothedVelocity ?? 0) <= 0.45 &&
      (((session.shaderParams.grainDepth ?? 0) > 0.28 && session.size >= 20) ||
        (session.shaderParams.dualBrushEnabled &&
          session.shaderParams.dualCombineMode === 'colorBurn'))
  );
  const spacing = hasCustomShader && session.shaderParams
    ? needsCpuPixelTooth
      ? Math.max(1.8, minLocalR * 2 * Math.max(0.11, clamp(session.shaderParams.spacing, 0.04, 1.25)))
      : Math.max(1.0, minLocalR * 2 * Math.max(0.055, clamp(session.shaderParams.spacing, 0.04, 1.25)))
    : session.tool === 'speechBubble'
      ? Math.max(28, minLocalR * 2.35)
      : session.tool === 'bubbles' ||
        session.tool === 'stars' ||
        session.tool === 'sparkles' ||
        session.tool === 'bokeh' ||
        session.tool === 'flowers' ||
        session.tool === 'geoShapes' ||
        session.tool === 'outlineShapes' ||
        session.tool === 'hearts' ||
        session.tool === 'arrows'
      ? Math.max(16, minLocalR * (1.82 - session.scatterRandomness * 0.3))
      : session.tool === 'halftone' || session.tool === 'gridPattern' || session.tool === 'hatch'
      ? Math.max(14, minLocalR * 1.42)
      : session.tool === 'stripes'
      ? Math.max(11, minLocalR * 1.08)
      : session.tool === 'feathers' || session.tool === 'spots' || session.tool === 'splatter'
      ? Math.max(14, minLocalR * 1.44)
      : session.tool === 'brick' || session.tool === 'scales'
      ? Math.max(10, minLocalR * 1.12)
      : session.tool === 'leaves' || session.tool === 'snow' || session.tool === 'rain'
      ? Math.max(13, minLocalR * 1.28)
      : session.tool === 'foliage'
      ? Math.max(4.0, minLocalR * 0.46)
      : session.tool === 'stone' || session.tool === 'leather' || session.tool === 'fire'
      ? Math.max(8, minLocalR * 0.86)
      : session.tool === 'bark' || session.tool === 'wood' || session.tool === 'fabric'
      ? Math.max(8, minLocalR * 0.82)
      : session.tool === 'waterSurface'
      ? session.stampStyle === 'textured'
        ? Math.max(14, minLocalR * 1.38)
        : Math.max(8, minLocalR * 0.72)
      : session.tool === 'metal'
      ? Math.max(3.0, minLocalR * 0.4)
      : session.tool === 'paletteKnife'
      ? Math.max(1.6, minLocalR * 0.16)
      : session.tool === 'clouds' || session.tool === 'smoke'
      ? Math.max(4.2, minLocalR * 0.34)
      : session.tool === 'sand' || session.tool === 'skin'
      ? Math.max(7.5, minLocalR * 0.74)
      : session.tool === 'water'
      ? Math.max(
          session.stampStyle === 'textured' ? 3 : 2.4,
          minLocalR *
            ((minLocalR > 32
              ? clamp(0.26 + ((minLocalR - 32) / 90) * 0.12, 0.26, 0.38)
              : 0.24) +
              (session.stampStyle === 'textured' ? 0.04 : 0))
        )
      : session.tool === 'grass'
      ? Math.max(7.5, minLocalR * 0.96)
      : session.tool === 'fur'
      ? Math.max(2.4, minLocalR * 0.34)
      : session.tool === 'ink' || session.tool === 'marker'
      ? session.brushFlavor === 'vintage-marker'
        ? Math.max(0.85, minLocalR * 0.1)
        : Math.max(1.0, minLocalR * 0.14)
      : session.tool === 'ribbons'
      ? Math.max(1.5, minLocalR * 0.24)
      : session.tool === 'gouache'
      ? Math.max(1.4, minLocalR * 0.18)
      : session.tool === 'pencil'
      ? session.stampStyle === 'textured'
        ? Math.max(2.6, minLocalR * 0.54)
        : session.stampStyle === 'fine'
        ? Math.max(0.6, minLocalR * 0.16)
        : Math.max(0.8, minLocalR * 0.22)
      : session.tool === 'pen' && session.stampStyle === 'textured'
      ? Math.max(3.2, minLocalR * 0.82)
      : session.tool === 'crayon' || session.tool === 'charcoal' || session.tool === 'pastel'
      ? Math.max(1.8, minLocalR * 0.24)
      : session.tool === 'airbrush'
      ? Math.max(1.8, session.size * 0.16 * (0.5 + session.nozzleSpread * 0.55))
      : session.tool === 'eraser'
      ? session.eraserStyle === 'soft'
        ? Math.max(1.6, minLocalR * 0.24)
        : session.eraserStyle === 'kneaded'
        ? Math.max(2.0, minLocalR * 0.26)
        : Math.max(1.4, minLocalR * 0.24)
      : session.tool === 'brush'
      ? Math.max(1.0, minLocalR * 0.22)
      : Math.max(0.8, minLocalR * 0.22);

  const isHeavyStampTool =
    session.tool === 'bark' ||
    session.tool === 'waterSurface' ||
    session.tool === 'sand' ||
    session.tool === 'fire' ||
    session.tool === 'splatter' ||
    session.tool === 'skin' ||
    session.tool === 'rain' ||
    session.tool === 'flowers' ||
    (session.tool === 'water' && minLocalR > 32);
  const maxSteps =
    hasCustomShader && needsCpuPixelTooth
      ? 24
      : hasCustomShader
      ? (session.shaderParams?.grainDepth ?? 0) > 0.16 || session.shaderParams?.dualBrushEnabled
        ? 28
        : 44
      : isHeavyStampTool
      ? 36
      : 64;
  const steps = Math.max(1, Math.min(maxSteps, Math.ceil(approxLen / spacing)));
  let prevX = p0.x;
  let prevY = p0.y;
  const isGlazeShader = Boolean(hasCustomShader && session.shaderParams?.strokeGlazeMode);

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const sx = inv * inv * p0.x + 2 * inv * t * ctrl.x + t * t * p2.x;
    const sy = inv * inv * p0.y + 2 * inv * t * ctrl.y + t * t * p2.y;
    const sp = pStart + (pEnd - pStart) * t;
    const segAngle =
      Math.hypot(sx - prevX, sy - prevY) > 0.2
        ? Math.atan2(sy - prevY, sx - prevX)
        : session.lastAngle;
    session.lastAngle = segAngle;
    const drawAngle = resolveStylusAngle(session, segAngle);
    const spanAlpha = isGlazeShader ? 1 : computeStylusSpanAlpha(session, sp);
    if (spanAlpha < 0.995) {
      ctx.save();
      ctx.globalAlpha *= spanAlpha;
    }
    stampPointWithMultiOrientation(ctx, session, sx, sy, sp, distStart + approxLen * t, drawAngle);
    if (spanAlpha < 0.995) {
      ctx.restore();
    }
    prevX = sx;
    prevY = sy;
  }

  return approxLen;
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

  // Smooth Samsung S Pen Tilt, Azimuth & Barrel Roll sensors
  if (session.pointerType === 'pen' && stylusSample) {
    const tiltMetrics = computeSPenTiltMetrics(stylusSample.tiltX, stylusSample.tiltY);
    session.smoothedTiltMag = session.smoothedTiltMag * 0.62 + tiltMetrics.tiltMag * 0.38;
    if (tiltMetrics.tiltDeg > 10) {
      // Smooth angular wrap interpolation for compass azimuth
      const delta = Math.atan2(
        Math.sin(tiltMetrics.azimuthRad - session.tiltAzimuthRad),
        Math.cos(tiltMetrics.azimuthRad - session.tiltAzimuthRad)
      );
      session.tiltAzimuthRad += delta * 0.45;
    }
    if (Number.isFinite(stylusSample.twist)) {
      session.barrelTwistRad = (stylusSample.twist * Math.PI) / 180;
    }
  }

  // On-canvas pigment pickup & color mixing when painting over wet (or dry, when mixDryPaint is enabled) strokes
  // Uses physically-based 7-band Kubelka-Munk spectral mixing when pigmentMixing is active (Blue + Yellow = Green)
  if (session.mixSpeed > 0.05 && !session.multiColorEnabled && wetSampleHex) {
    const isWatercolor = session.tool === 'water';
    const toolPickupScale = isWatercolor ? 0.65 : 1;
    const curvedMix = Math.pow(session.mixSpeed, 1.15);
    const pickupStrength = clamp(
      (0.04 + curvedMix * (0.38 + session.smoothedPressure * 0.34)) * toolPickupScale,
      0.03,
      0.74
    );
    const reloadStrength = isWatercolor
      ? clamp(0.18 - curvedMix * 0.08, 0.06, 0.18)
      : clamp(0.18 - curvedMix * 0.14, 0.03, 0.18);
    const mixer =
      session.pigmentMixing || isWatercolor ? mixKubelkaMunkHex : mixHexColors;
    session.activeColor = mixer(session.activeColor, wetSampleHex, pickupStrength);
    session.activeColor = mixer(session.activeColor, session.color, reloadStrength);
  } else if (
    session.mixSpeed > 0.05 &&
    !session.multiColorEnabled &&
    !wetSampleHex &&
    session.activeColor !== session.color
  ) {
    // Cleanly replenish back toward loaded brush color when moving onto unpainted canvas
    const mixer =
      session.pigmentMixing || session.tool === 'water' ? mixKubelkaMunkHex : mixHexColors;
    session.activeColor = mixer(session.activeColor, session.color, 0.22);
  }

  // Global Motion Filtering (Tremor Assist): only engage rolling-window damping when explicitly enabled
  let filteredX = rawX;
  let filteredY = rawY;
  if (session.motionFiltering > 0.02) {
    const windowSize = Math.max(3, Math.round(3 + session.motionFiltering * 7));
    session.motionWindow.push({ x: rawX, y: rawY });
    if (session.motionWindow.length > windowSize) {
      session.motionWindow.shift();
    }
    let sumX = 0;
    let sumY = 0;
    let sumW = 0;
    for (let i = 0; i < session.motionWindow.length; i++) {
      const w = i + 1;
      sumX += session.motionWindow[i].x * w;
      sumY += session.motionWindow[i].y * w;
      sumW += w;
    }
    const avgX = sumX / sumW;
    const avgY = sumY / sumW;
    const blendFactor = clamp(0.35 + session.motionFiltering * 0.55, 0, 0.9);
    filteredX = rawX * (1 - blendFactor) + avgX * blendFactor;
    filteredY = rawY * (1 - blendFactor) + avgY * blendFactor;
  }

  // Pull-String Rope Stabilization (Lazy-Mouse): keeps the brush nib anchored until the pointer
  // pulls the virtual string taut beyond activeRopeRadius, completely absorbing micro-jitter & tremor
  // while preserving crisp intentional corners. In 'fast-strokes' mode, swift sweeps shorten the
  // pull-string dynamically so brisk sketching stays glued under your stylus.
  session.ropeRawX = filteredX;
  session.ropeRawY = filteredY;
  let targetX = filteredX;
  let targetY = filteredY;

  const rawDtRope = timestamp - session.lastPoint.timestamp;
  const dtRope = clamp(rawDtRope > 0 ? rawDtRope : 8, 3, 48);
  const fastSpeedNorm =
    session.stabilizerMode === 'fast-strokes'
      ? clamp((Math.hypot(filteredX - session.lastPoint.x, filteredY - session.lastPoint.y) / dtRope - 0.35) / 1.25, 0, 1)
      : 0;
  const activeRopeRadius =
    session.ropeRadius > 0.5
      ? session.ropeRadius * (1 - fastSpeedNorm * 0.68)
      : 0;

  if (activeRopeRadius > 0.5) {
    const rdx = filteredX - session.ropeX;
    const rdy = filteredY - session.ropeY;
    const rDist = Math.hypot(rdx, rdy);
    if (rDist <= activeRopeRadius) {
      // Rope is slack inside dead-zone: hold the nib completely steady
      return;
    }
    const pullRatio = (rDist - activeRopeRadius) / rDist;
    session.ropeX += rdx * pullRatio;
    session.ropeY += rdy * pullRatio;
    session.ropePulled = true;
    targetX = session.ropeX;
    targetY = session.ropeY;
  } else {
    session.ropeX = filteredX;
    session.ropeY = filteredY;
  }

  // Frame-rate-invariant StreamLine smoothing:
  // - 'constant': steady, even smoothing at every drawing speed (clean inking & line art)
  // - 'fast-strokes': dynamically releases lag on swift flicks so sketching stays ultra-snappy
  const rawStepDist = Math.hypot(targetX - session.lastPoint.x, targetY - session.lastPoint.y);
  const dtPre = dtRope;
  const instantSpeedPre = rawStepDist / dtPre; // canvas px per ms
  const s = clamp(session.streamline, 0, 1);
  const baseLag = s <= 0.01 ? 0 : clamp(Math.pow(s, 0.88) * 0.86, 0, 0.88);
  const effectiveLag =
    session.stabilizerMode === 'fast-strokes'
      ? baseLag * (1 - clamp((instantSpeedPre - 0.28) / 1.05, 0, 1) * 0.82)
      : baseLag;

  let x = targetX;
  let y = targetY;
  if (effectiveLag > 0.005) {
    // Normalize decay to a 16.67ms (60Hz) reference step so 240Hz coalesced samples smooth identically
    const dtNorm = clamp(dtPre / 16.67, 0.2, 2.5);
    const keepWeight = Math.pow(effectiveLag, dtNorm);
    x = session.lastPoint.x * keepWeight + targetX * (1 - keepWeight);
    y = session.lastPoint.y * keepWeight + targetY * (1 - keepWeight);
  }

  const dx = x - session.lastPoint.x;
  const dy = y - session.lastPoint.y;
  const dist = Math.hypot(dx, dy);
  const minStep = 0.35 + session.motionFiltering * 2.0;
  if (dist < minStep) return;

  const rawDt = timestamp - session.lastPoint.timestamp;
  const dt = clamp(rawDt > 0 ? rawDt : 4, 2, 48);
  const instantVel = Math.min(6.5, dist / dt);
  session.smoothedVelocity = session.smoothedVelocity * 0.72 + instantVel * 0.28;

  let targetPressure: number;
  if (session.pointerType === 'pen') {
    if (session.sPenPressureEnabled) {
      // Hold previous pressure on Android Chromium coalesced events that sporadically report 0
      if (rawPressure <= 0.001) {
        targetPressure = session.smoothedPressure;
      } else {
        const hwP = normalizeSPenHardwarePressure(rawPressure);
        const curved = evaluateSPenPressureCurve(hwP, session.sPenPressureCurve);
        targetPressure = clamp(0.16 + curved * 0.84, 0.16, 1.0);
      }
    } else {
      targetPressure = 0.88;
    }
  } else {
    const velocityDrop = session.smoothedVelocity * (0.06 + session.taper * 0.22);
    targetPressure = clamp(0.92 - velocityDrop, 0.22 + (1 - session.taper) * 0.48, 0.95);
  }

  // Snappy real-nib response for S Pen so light flicks and fast sketching register immediately
  const newPressure =
    session.pointerType === 'pen'
      ? session.smoothedPressure * 0.35 + targetPressure * 0.65
      : session.smoothedPressure * 0.6 + targetPressure * 0.4;

  // Centripetal Cubic Catmull-Rom Spline (alpha = 0.5) interpolating (x, y, pressure, tiltMag, velocity)
  // across the rolling 4-node ring with zero trailing tail lag, zero cusps, and zero overshoot on corners.
  const prevNode: CatmullRomNode =
    session.catmullRing.length > 0
      ? session.catmullRing[session.catmullRing.length - 1]
      : {
          x: session.lastPoint.x,
          y: session.lastPoint.y,
          pressure: session.lastPoint.pressure,
          tiltMag: session.smoothedTiltMag,
          velocity: session.smoothedVelocity,
        };
  const nextNode: CatmullRomNode = {
    x,
    y,
    pressure: newPressure,
    tiltMag: session.smoothedTiltMag,
    velocity: session.smoothedVelocity,
  };

  // Build 4 centripetal control nodes [c0, c1=prevNode, c2=nextNode, c3=projected forward]
  const c0: CatmullRomNode =
    session.catmullRing.length >= 2
      ? session.catmullRing[session.catmullRing.length - 2]
      : {
          x: prevNode.x - dx,
          y: prevNode.y - dy,
          pressure: prevNode.pressure,
          tiltMag: prevNode.tiltMag,
          velocity: prevNode.velocity,
        };
  const c1 = prevNode;
  const c2 = nextNode;
  // Reflect smoothly beyond c2 with damped inertia so live stroke reaches the exact tip with 0px lag
  const c3: CatmullRomNode = {
    x: c2.x + dx * 0.92,
    y: c2.y + dy * 0.92,
    pressure: c2.pressure,
    tiltMag: c2.tiltMag,
    velocity: c2.velocity,
  };

  // Centripetal knot spacing (alpha = 0.5 -> dt = dist^0.5) guarantees cusp-free, overshoot-free curves
  const d01 = Math.max(0.01, Math.hypot(c1.x - c0.x, c1.y - c0.y));
  const d12 = Math.max(0.01, Math.hypot(c2.x - c1.x, c2.y - c1.y));
  const d23 = Math.max(0.01, Math.hypot(c3.x - c2.x, c3.y - c2.y));
  const t0 = 0;
  const t1 = t0 + Math.sqrt(d01);
  const t2 = t1 + Math.sqrt(d12);
  const t3 = t2 + Math.sqrt(d23);

  const evalCatmull = (u: number): CatmullRomNode => {
    const t = t1 + (t2 - t1) * u;
    const inv10 = 1 / Math.max(1e-5, t1 - t0);
    const inv21 = 1 / Math.max(1e-5, t2 - t1);
    const inv32 = 1 / Math.max(1e-5, t3 - t2);
    const inv20 = 1 / Math.max(1e-5, t2 - t0);
    const inv31 = 1 / Math.max(1e-5, t3 - t1);

    const a1x = ((t1 - t) * c0.x + (t - t0) * c1.x) * inv10;
    const a1y = ((t1 - t) * c0.y + (t - t0) * c1.y) * inv10;
    const a2x = ((t2 - t) * c1.x + (t - t1) * c2.x) * inv21;
    const a2y = ((t2 - t) * c1.y + (t - t1) * c2.y) * inv21;
    const a3x = ((t3 - t) * c2.x + (t - t2) * c3.x) * inv32;
    const a3y = ((t3 - t) * c2.y + (t - t2) * c3.y) * inv32;

    const b1x = ((t2 - t) * a1x + (t - t0) * a2x) * inv20;
    const b1y = ((t2 - t) * a1y + (t - t0) * a2y) * inv20;
    const b2x = ((t3 - t) * a2x + (t - t1) * a3x) * inv31;
    const b2y = ((t3 - t) * a2y + (t - t1) * a3y) * inv31;

    const cx = ((t2 - t) * b1x + (t - t1) * b2x) * inv21;
    const cy = ((t2 - t) * b1y + (t - t1) * b2y) * inv21;

    // Smoothstep Hermite interpolation for pressure, tilt, and velocity across the cubic span
    const sU = u * u * (3 - 2 * u);
    return {
      x: cx,
      y: cy,
      pressure: clamp(c1.pressure + (c2.pressure - c1.pressure) * sU, 0.05, 1.0),
      tiltMag: clamp(c1.tiltMag + (c2.tiltMag - c1.tiltMag) * sU, 0, 1),
      velocity: Math.max(0, c1.velocity + (c2.velocity - c1.velocity) * sU),
    };
  };

  // Adaptive cubic subdivision: fast wide sweeps get 2-3 cubic sub-spans; tight micro-moves stay 1 span
  const subDivs = session.shaderParams?.enabled
    ? dist > 60
      ? 2
      : 1
    : dist > 44
    ? 2
    : 1;
  let totalSpanLen = 0;
  let subStart = c1;

  for (let sIdx = 1; sIdx <= subDivs; sIdx++) {
    const uEnd = sIdx / subDivs;
    const uMid = (sIdx - 0.5) / subDivs;
    const subEnd = sIdx === subDivs ? c2 : evalCatmull(uEnd);
    const subOnCurveMid = evalCatmull(uMid);
    // Exact quadratic Bezier control point passing through subOnCurveMid at t = 0.5:
    // Q(0.5) = 0.25*P0 + 0.5*Ctrl + 0.25*P2 => Ctrl = 2*Mid - 0.5*(P0 + P2)
    const ctrl = {
      x: 2 * subOnCurveMid.x - 0.5 * (subStart.x + subEnd.x),
      y: 2 * subOnCurveMid.y - 0.5 * (subStart.y + subEnd.y),
    };

    session.smoothedTiltMag = subEnd.tiltMag;
    session.smoothedVelocity = subEnd.velocity;
    const segDx = subEnd.x - subStart.x;
    const segDy = subEnd.y - subStart.y;
    if (Math.hypot(segDx, segDy) > 0.05) {
      session.lastAngle = Math.atan2(segDy, segDx);
    }

    const subLen = rasterizeQuadraticSpan(
      ctx,
      session,
      subStart,
      ctrl,
      subEnd,
      subStart.pressure,
      subEnd.pressure,
      session.totalDistance + totalSpanLen
    );
    totalSpanLen += subLen;
    subStart = subEnd;
  }

  session.lastVelocity = { vx: dx, vy: dy };
  session.totalDistance += totalSpanLen;
  session.lastMid = { x, y };
  session.lastPoint = { x, y, pressure: newPressure, timestamp };
  session.smoothedPressure = newPressure;
  session.catmullRing.push(nextNode);
  if (session.catmullRing.length > 4) {
    session.catmullRing.shift();
  }

  // Only keep the initial anchor point (used by Perspective Snap Assist) to prevent
  // unbounded memory/GC growth during very long continuous shading strokes.
  if (session.recordedPoints.length === 0) {
    session.recordedPoints.push({
      x,
      y,
      p: newPressure,
      t: timestamp,
      color: session.tool === 'oil' ? session.activeColor : undefined,
      tiltMag: session.smoothedTiltMag,
      azimuth: session.tiltAzimuthRad,
      twist: session.barrelTwistRad,
    });
  }
}

export function finishStrokeTaper(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession
): void {
  // Single tap on directional Arrows (without dragging) stamps one crisp arrow cleanly
  if (session.tool === 'arrows' && session.strokeStampCount === 0) {
    stampPointWithMultiOrientation(
      ctx,
      session,
      session.lastPoint.x,
      session.lastPoint.y,
      session.lastPoint.pressure,
      0,
      session.lastAngle
    );
    session.strokeStampCount = 1;
    return;
  }

  // For Follow / Flow geometric patterns: if the user did a single tap (or <4px micro-tap),
  // stamp the clean geometric dab at touch-down; for Flow Curve strokes, close the end with a soft rounded cap.
  if (isGeometricTileTool(session.tool, session.stampStyle)) {
    if (!session.geoPatternHasPainted) {
      stampSinglePoint(
        ctx,
        session,
        session.lastPoint.x,
        session.lastPoint.y,
        session.lastPoint.pressure,
        0,
        0
      );
      return;
    }
    if (
      session.patternPlacement === 'flow' &&
      session.flowSmoothedAngle !== null &&
      typeof DOMMatrix !== 'undefined'
    ) {
      const rEnd = computeTaperedRadius(
        session,
        session.lastPoint.pressure,
        session.totalDistance,
        0.5
      );
      const quantizedDist = Math.floor(session.totalDistance / 48) * 48;
      const activeHex = resolvePaintColor(
        session,
        quantizedDist,
        Math.floor(session.totalDistance / 48)
      );
      const pattern = getGeometricCanvasPattern(
        ctx,
        session.tool,
        session.stampStyle,
        activeHex,
        session.size,
        session.patternScale
      );
      if (pattern && typeof pattern.setTransform === 'function') {
        const symPts = getSymmetryPoints(
          session.lastPoint.x,
          session.lastPoint.y,
          session.canvasWidth,
          session.canvasHeight,
          session.symmetry
        );
        const symAngles = getSymmetryAngles(session.flowSmoothedAngle, session.symmetry);
        const manualDeg = (session.patternAngleRad * 180) / Math.PI;
        ctx.save();
        for (let i = 0; i < symPts.length; i++) {
          const p = symPts[i];
          const a = symAngles[i];
          pattern.setTransform(
            new DOMMatrix()
              .translate(p.x, p.y)
              .rotate((a * 180) / Math.PI)
              .translate(-session.totalDistance, 0)
              .rotate(manualDeg)
          );
          ctx.fillStyle = pattern;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.5, rEnd), a - Math.PI * 0.5, a + Math.PI * 0.5);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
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

/**
 * Renders a zero-commit predicted ink extension using PointerEvent.getPredictedEvents()
 * directly onto the viewport display canvas (never mutating the committed layer or live
 * stroke buffer). Erased automatically on the next frame before real hardware samples arrive,
 * reducing perceived stylus-to-photon latency under 10ms on 60–120Hz displays.
 */
export function renderPredictedStrokeTip(
  dctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  predictedPoints: PredictedCanvasPoint[],
  viewportScale: number
): void {
  if (
    predictedPoints.length === 0 ||
    session.tool === 'eraser' ||
    session.tool === 'speechBubble' ||
    session.tool === 'arrows' ||
    isGeometricTileTool(session.tool, session.stampStyle) ||
    isPathGeometricTool(session.tool, session.stampStyle)
  ) {
    return;
  }

  // Clamp prediction horizon so erratic OS predictions never overshoot past ~1.5x brush width + 48px
  const maxReach = Math.max(48, session.size * 2.4);
  const r = computeTaperedRadius(
    session,
    session.smoothedPressure,
    session.totalDistance,
    0.5
  );
  const lineWidth = Math.max(1, r * 2 * viewportScale);
  const strokeColor = resolvePaintColor(session, session.totalDistance, session.stampIndex);

  dctx.save();
  dctx.globalCompositeOperation = 'source-over';
  dctx.globalAlpha = clamp(session.opacity * 0.68, 0.08, 0.85);
  dctx.strokeStyle = strokeColor;
  dctx.lineWidth = lineWidth;
  dctx.lineCap = 'round';
  dctx.lineJoin = 'round';

  const anchorX = session.lastPoint.x;
  const anchorY = session.lastPoint.y;
  const symOrigin = getSymmetryPoints(
    anchorX,
    anchorY,
    session.canvasWidth,
    session.canvasHeight,
    session.symmetry
  );

  // Pre-clamp predicted canvas path points once
  const clampedPts: { x: number; y: number }[] = [];
  let accum = 0;
  let px = anchorX;
  let py = anchorY;
  for (let i = 0; i < Math.min(3, predictedPoints.length); i++) {
    const pt = predictedPoints[i];
    const seg = Math.hypot(pt.x - px, pt.y - py);
    if (seg < 0.5) continue;
    if (accum + seg > maxReach) {
      const rem = maxReach - accum;
      if (rem > 0.5) {
        const ratio = rem / seg;
        clampedPts.push({ x: px + (pt.x - px) * ratio, y: py + (pt.y - py) * ratio });
      }
      break;
    }
    clampedPts.push({ x: pt.x, y: pt.y });
    accum += seg;
    px = pt.x;
    py = pt.y;
  }

  if (clampedPts.length > 0) {
    for (let s = 0; s < symOrigin.length; s++) {
      dctx.beginPath();
      dctx.moveTo(symOrigin[s].x * viewportScale, symOrigin[s].y * viewportScale);
      for (let i = 0; i < clampedPts.length; i++) {
        const sp = getSymmetryPoints(
          clampedPts[i].x,
          clampedPts[i].y,
          session.canvasWidth,
          session.canvasHeight,
          session.symmetry
        )[s];
        dctx.lineTo(sp.x * viewportScale, sp.y * viewportScale);
      }
      dctx.stroke();
    }
  }

  dctx.restore();
}

function renderParametricPoints(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  points: VectorPoint[]
): void {
  if (points.length === 0) return;
  const first = points[0];
  session.lastPoint = { x: first.x, y: first.y, pressure: first.p, timestamp: 0 };
  session.lastMid = { x: first.x, y: first.y };
  session.lastRaw = { x: first.x, y: first.y };
  if (first.color) session.activeColor = first.color;
  if (first.tiltMag !== undefined) session.smoothedTiltMag = first.tiltMag;
  if (first.azimuth !== undefined) session.tiltAzimuthRad = first.azimuth;
  if (first.twist !== undefined) session.barrelTwistRad = first.twist;

  if (points.length === 1) {
    stampInitialPoint(ctx, session);
    return;
  }

  session.lastAngle = Math.atan2(points[1].y - first.y, points[1].x - first.x);
  stampInitialPoint(ctx, session);

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (curr.color) session.activeColor = curr.color;
    if (curr.tiltMag !== undefined) session.smoothedTiltMag = curr.tiltMag;
    if (curr.azimuth !== undefined) session.tiltAzimuthRad = curr.azimuth;
    if (curr.twist !== undefined) session.barrelTwistRad = curr.twist;
    const p2 =
      i === points.length - 1
        ? { x: curr.x, y: curr.y }
        : { x: (prev.x + curr.x) * 0.5, y: (prev.y + curr.y) * 0.5 };
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    if (Math.hypot(dx, dy) > 0.1) {
      session.lastAngle = Math.atan2(dy, dx);
    }
    const spanLen = rasterizeQuadraticSpan(
      ctx,
      session,
      session.lastMid,
      prev,
      p2,
      prev.p,
      curr.p,
      session.totalDistance
    );
    session.totalDistance += spanLen;
    session.lastMid = p2;
    session.lastPoint = { x: curr.x, y: curr.y, pressure: curr.p, timestamp: i * 8 };
  }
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
  fixedSeed = 1001
): ActiveStrokeSession {
  const session = createStrokeSession(
    tool,
    color,
    settings,
    x0,
    y0,
    0.84,
    'touch',
    1000,
    canvasWidth,
    canvasHeight,
    symmetry,
    fixedSeed
  );
  const dist = Math.hypot(x1 - x0, y1 - y0);
  if (dist < 1) {
    stampInitialPoint(ctx, session);
    return session;
  }
  const steps = Math.max(2, Math.min(260, Math.ceil(dist / Math.max(3, settings.size * 0.35))));
  const pts: VectorPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const endTaper =
      session.taper > 0.15 && t > 0.88
        ? clamp(0.86 - ((t - 0.88) / 0.12) * session.taper * 0.72, 0.1, 0.9)
        : 0.86;
    pts.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, p: endTaper });
  }
  renderParametricPoints(ctx, session, pts);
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
  fixedSeed = 2001
): ActiveStrokeSession {
  const safeR = Math.max(2, radius);
  const session = createStrokeSession(
    tool,
    color,
    settings,
    cx + safeR,
    cy,
    0.84,
    'touch',
    2000,
    canvasWidth,
    canvasHeight,
    symmetry,
    fixedSeed
  );
  const origTaper = session.taper;
  session.taper = origTaper * 0.15;

  const circumference = 2 * Math.PI * safeR;
  const steps = Math.max(
    48,
    Math.min(320, Math.ceil(circumference / Math.max(3, settings.size * 0.35)))
  );
  const pts: VectorPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(angle) * safeR,
      y: cy + Math.sin(angle) * safeR,
      p: 0.86,
    });
  }
  renderParametricPoints(ctx, session, pts);
  session.taper = origTaper;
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
  fixedSeed = 2501
): ActiveStrokeSession {
  const safeRx = Math.max(2, rx);
  const safeRy = Math.max(2, ry);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const startX = cx + safeRx * cosA;
  const startY = cy + safeRx * sinA;

  const session = createStrokeSession(
    tool,
    color,
    settings,
    startX,
    startY,
    0.84,
    'touch',
    2500,
    canvasWidth,
    canvasHeight,
    symmetry,
    fixedSeed
  );
  const origTaper = session.taper;
  session.taper = origTaper * 0.15;

  const approxCircum =
    Math.PI * (3 * (safeRx + safeRy) - Math.sqrt((3 * safeRx + safeRy) * (safeRx + 3 * safeRy)));
  const steps = Math.max(
    52,
    Math.min(340, Math.ceil(approxCircum / Math.max(3, settings.size * 0.35)))
  );

  const pts: VectorPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const lx = Math.cos(t) * safeRx;
    const ly = Math.sin(t) * safeRy;
    pts.push({
      x: cx + lx * cosA - ly * sinA,
      y: cy + lx * sinA + ly * cosA,
      p: 0.86,
    });
  }
  renderParametricPoints(ctx, session, pts);
  session.taper = origTaper;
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
  fixedSeed = 3001
): ActiveStrokeSession {
  const first = vertices[0] ?? { x: 0, y: 0 };
  const session = createStrokeSession(
    tool,
    color,
    settings,
    first.x,
    first.y,
    0.84,
    'touch',
    3000,
    canvasWidth,
    canvasHeight,
    symmetry,
    fixedSeed
  );
  if (vertices.length < 2) {
    stampInitialPoint(ctx, session);
    return session;
  }

  const origTaper = session.taper;
  session.taper = origTaper * 0.16;
  const edgeCount = closed ? vertices.length : vertices.length - 1;

  for (let e = 0; e < edgeCount; e++) {
    const a = vertices[e];
    const b = vertices[(e + 1) % vertices.length];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (segLen < 0.5) continue;

    const steps = Math.max(
      2,
      Math.min(180, Math.ceil(segLen / Math.max(3, settings.size * 0.35)))
    );
    const edgePts: VectorPoint[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      edgePts.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        p: 0.85,
      });
    }
    renderParametricPoints(ctx, session, edgePts);
  }

  session.taper = origTaper;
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
  const session = createStrokeSession(
    tool,
    color,
    settings,
    first.x,
    first.y,
    first.p,
    pointerType,
    fixedSeed,
    canvasWidth,
    canvasHeight,
    symmetry,
    fixedSeed,
    accessibilityAssist
  );
  renderParametricPoints(ctx, session, points);
  return session;
}

export function renderVectorStrokeOp(
  ctx: CanvasRenderingContext2D,
  op: VectorStrokeOp,
  canvasWidth: number,
  canvasHeight: number
): ActiveStrokeSession {
  const geom = op.geometry;

  if (geom.kind === 'line') {
    return renderLineShape(
      ctx,
      op.tool,
      op.color,
      op.settings,
      geom.x0,
      geom.y0,
      geom.x1,
      geom.y1,
      canvasWidth,
      canvasHeight,
      op.symmetry,
      op.rngSeed
    );
  }
  if (geom.kind === 'circle') {
    return renderCircleShape(
      ctx,
      op.tool,
      op.color,
      op.settings,
      geom.cx,
      geom.cy,
      geom.radius,
      canvasWidth,
      canvasHeight,
      op.symmetry,
      op.rngSeed
    );
  }
  if (geom.kind === 'oval') {
    return renderOvalShape(
      ctx,
      op.tool,
      op.color,
      op.settings,
      geom.cx,
      geom.cy,
      geom.rx,
      geom.ry,
      geom.angle,
      canvasWidth,
      canvasHeight,
      op.symmetry,
      op.rngSeed
    );
  }
  if (geom.kind === 'polygon') {
    return renderPolygonShape(
      ctx,
      op.tool,
      op.color,
      op.settings,
      geom.vertices,
      geom.closed,
      canvasWidth,
      canvasHeight,
      op.symmetry,
      op.rngSeed
    );
  }

  return renderSmoothedFreehandPoints(
    ctx,
    op.tool,
    op.color,
    op.settings,
    geom.points,
    canvasWidth,
    canvasHeight,
    op.symmetry,
    op.rngSeed
  );
}

let blendPoolCarryCanvas: HTMLCanvasElement | null = null;
let blendPoolSampleCanvas: HTMLCanvasElement | null = null;
let blendPoolBlurCanvas: HTMLCanvasElement | null = null;

/**
 * Pressure-Sensitive Wet-Carry Smudge & Soft-Blur Blend Engine:
 * - Light stylus touches create delicate, airy blending with smaller active spread and gentle feathering.
 * - Firm pressure deepens the smear carry distance, blend intensity, and active spread.
 * - Also responds organically to wet vs. dried canvas paint (wet paint melts & pulls richly).
 */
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
  },
  timestamp = performance.now()
): BlendSession {
  const diameter = Math.max(10, Math.ceil(settings.size));
  const r = diameter * 0.5;
  const blurDim = Math.max(6, Math.round(diameter * 0.28));

  if (!blendPoolCarryCanvas) blendPoolCarryCanvas = document.createElement('canvas');
  const carryCanvas = blendPoolCarryCanvas;
  if (carryCanvas.width !== diameter || carryCanvas.height !== diameter) {
    carryCanvas.width = diameter;
    carryCanvas.height = diameter;
  }

  if (!blendPoolSampleCanvas) blendPoolSampleCanvas = document.createElement('canvas');
  const sampleCanvas = blendPoolSampleCanvas;
  if (sampleCanvas.width !== diameter || sampleCanvas.height !== diameter) {
    sampleCanvas.width = diameter;
    sampleCanvas.height = diameter;
  }

  if (!blendPoolBlurCanvas) blendPoolBlurCanvas = document.createElement('canvas');
  const blurCanvas = blendPoolBlurCanvas;
  if (blurCanvas.width !== blurDim || blurCanvas.height !== blurDim) {
    blurCanvas.width = blurDim;
    blurCanvas.height = blurDim;
  }

  // Prime carry tip with initial pigment right under the pointer
  const cctx = carryCanvas.getContext('2d');
  if (cctx) {
    cctx.clearRect(0, 0, diameter, diameter);
    cctx.drawImage(ctx.canvas, x - r, y - r, diameter, diameter, 0, 0, diameter, diameter);
  }

  const sPenPressureEnabled = sPen?.pressureEnabled ?? true;
  const sPenPressureCurve = sPen?.pressureCurve ?? DEFAULT_SPEN_CURVE;
  const pressureEnabled = settings.blendPressureEnabled ?? true;
  const pressureSensitivity = pressureEnabled ? clamp(settings.blendPressure ?? 0.85, 0, 1) : 0;
  const smoothing = clamp(settings.smoothing ?? 0.25, 0, 1);
  const smoothingCurve: BlendSmoothingCurve = settings.blendSmoothingCurve
    ? {
        x1: clamp(settings.blendSmoothingCurve.x1, 0.04, 0.96),
        y1: clamp(settings.blendSmoothingCurve.y1, 0, 1),
        x2: clamp(settings.blendSmoothingCurve.x2, 0.04, 0.96),
        y2: clamp(settings.blendSmoothingCurve.y2, 0, 1),
      }
    : { ...DEFAULT_BLEND_SMOOTHING_CURVE };

  let initialPressure = 0.65;
  if (!pressureEnabled) {
    initialPressure = 0.82;
  } else if (pointerType === 'pen') {
    if (sPenPressureEnabled) {
      const hwP = rawPressure > 0.002 ? normalizeSPenHardwarePressure(rawPressure) : 0.16;
      const curved = evaluateSPenPressureCurve(hwP, sPenPressureCurve);
      initialPressure = clamp(0.1 + curved * 0.9, 0.1, 1.0);
    } else {
      initialPressure = 0.82;
    }
  } else {
    initialPressure = clamp(rawPressure > 0.01 && rawPressure !== 0.5 ? rawPressure : 0.68, 0.15, 0.95);
  }

  return {
    size: diameter,
    strength: clamp(0.18 + settings.opacity * 0.74, 0.14, 0.92),
    mode: settings.blendModeType ?? 'smudge',
    symmetry,
    canvasWidth,
    canvasHeight,
    lastX: x,
    lastY: y,
    lastTimestamp: timestamp,
    pointerType,
    pressureEnabled,
    pressureSensitivity,
    smoothing,
    smoothingCurve,
    smoothedPressure: initialPressure,
    smoothedVelocity: 0,
    sPenPressureEnabled,
    sPenPressureCurve,
    carryCanvas,
    sampleCanvas,
    blurCanvas,
    hasCarried: true,
    minX: x - r - 8,
    minY: y - r - 8,
    maxX: x + r + 8,
    maxY: y + r + 8,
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
  wetFactor = 0
): void {
  // Apply stroke path smoothing so high smoothing produces silky curved blends without hand jitter
  const pathLerp = clamp(1 - session.smoothing * 0.74, 0.22, 1);
  const targetX = session.lastX + (x - session.lastX) * pathLerp;
  const targetY = session.lastY + (y - session.lastY) * pathLerp;
  const dx = targetX - session.lastX;
  const dy = targetY - session.lastY;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.8) return;

  const nowTs = timestamp ?? session.lastTimestamp + 12;
  const dt = clamp(nowTs - session.lastTimestamp, 4, 48);
  const instantVel = Math.min(5.5, dist / dt);
  session.smoothedVelocity = session.smoothedVelocity * 0.72 + instantVel * 0.28;
  session.lastTimestamp = nowTs;

  // Evaluate stylus hardware pressure (with S Pen curve) or tactile velocity fallback when enabled
  let targetPressure = session.smoothedPressure;
  if (!session.pressureEnabled) {
    targetPressure = 0.82;
  } else if (session.pointerType === 'pen') {
    if (session.sPenPressureEnabled) {
      if (rawPressure !== undefined && rawPressure > 0.001) {
        const hwP = normalizeSPenHardwarePressure(rawPressure);
        const curved = evaluateSPenPressureCurve(hwP, session.sPenPressureCurve);
        targetPressure = clamp(0.08 + curved * 0.92, 0.08, 1.0);
      }
    } else {
      targetPressure = 0.82;
    }
  } else if (rawPressure !== undefined && rawPressure > 0.001 && Math.abs(rawPressure - 0.5) > 0.02) {
    targetPressure = clamp(rawPressure, 0.12, 1.0);
  } else {
    // Slow deliberate touch press = deeper smear; quick airy swipe = lighter feather blend
    const velDrop = clamp(session.smoothedVelocity * 0.18, 0, 0.55);
    targetPressure = clamp(0.86 - velDrop, 0.25, 0.92);
  }

  const prevP = session.smoothedPressure;
  const basePLerp = session.pointerType === 'pen' ? 0.66 : 0.42;
  const pLerp = clamp(basePLerp * (1 - session.smoothing * 0.52), 0.16, 0.8);
  const nextP = prevP * (1 - pLerp) + targetPressure * pLerp;
  session.smoothedPressure = nextP;

  const d = session.size;
  const r = d * 0.5;
  const spacing =
    session.mode === 'watercolor'
      ? Math.max(2.0, r * clamp(0.24 + (Math.max(0, r - 32) / 140) * 0.1, 0.24, 0.34))
      : Math.max(2.0, r * 0.22);
  const maxSteps = session.mode === 'watercolor' && r > 32 ? 16 : 32;
  const steps = Math.max(1, Math.min(maxSteps, Math.ceil(dist / spacing)));

  const cctx = session.carryCanvas.getContext('2d');
  const sctx = session.sampleCanvas.getContext('2d');
  const bctx = session.blurCanvas.getContext('2d');
  if (!cctx || !sctx || !bctx) return;

  const sens = session.pressureEnabled ? session.pressureSensitivity : 0;
  const wetBoost = clamp(wetFactor, 0, 1);
  const curve = session.smoothingCurve;

  // Hoist radial mask gradient creation OUTSIDE the per-step inner loop using the artist's Smoothing Curve
  // Curve evaluated from outer edge (0) -> core (1) shapes feathered vs. concentrated falloff smoothly
  const midP = (prevP + nextP) * 0.5;
  const midCurveP = evaluateSPenPressureCurve(midP, curve);
  const midPFactor = 1 - sens + sens * midCurveP;
  let hoistedMask: CanvasGradient;
  const stop25 = clamp(evaluateSPenPressureCurve(0.75, curve), 0.12, 0.98);
  const stop50 = clamp(evaluateSPenPressureCurve(0.5, curve), 0.08, 0.95);
  const stop75 = clamp(evaluateSPenPressureCurve(0.25, curve), 0.04, 0.82);

  if (session.mode === 'soften') {
    hoistedMask = sctx.createRadialGradient(r, r, r * 0.04, r, r, r);
    hoistedMask.addColorStop(0, 'rgba(0,0,0,1)');
    hoistedMask.addColorStop(0.28, `rgba(0,0,0,${clamp(stop25, 0.35, 0.98).toFixed(2)})`);
    hoistedMask.addColorStop(0.55, `rgba(0,0,0,${clamp(stop50 * 0.88, 0.12, 0.86).toFixed(2)})`);
    hoistedMask.addColorStop(0.8, `rgba(0,0,0,${clamp(stop75 * 0.6, 0.04, 0.52).toFixed(2)})`);
    hoistedMask.addColorStop(1, 'rgba(0,0,0,0)');
  } else if (session.mode === 'watercolor') {
    // Wide velvety wet-water diffusion envelope modulated by smoothing curve
    hoistedMask = sctx.createRadialGradient(r, r, r * 0.04, r, r, r);
    hoistedMask.addColorStop(0, 'rgba(0,0,0,0.96)');
    hoistedMask.addColorStop(0.35, `rgba(0,0,0,${clamp(0.42 + stop25 * 0.52, 0.4, 0.95).toFixed(2)})`);
    hoistedMask.addColorStop(0.65, `rgba(0,0,0,${clamp(0.18 + stop50 * 0.56, 0.15, 0.78).toFixed(2)})`);
    hoistedMask.addColorStop(0.86, `rgba(0,0,0,${clamp(stop75 * 0.42, 0.04, 0.38).toFixed(2)})`);
    hoistedMask.addColorStop(1, 'rgba(0,0,0,0)');
  } else {
    const innerStop = 0.04 + midPFactor * 0.08;
    hoistedMask = sctx.createRadialGradient(r, r, r * innerStop, r, r, r);
    hoistedMask.addColorStop(0, 'rgba(0,0,0,1)');
    hoistedMask.addColorStop(0.28, `rgba(0,0,0,${clamp(0.45 + stop25 * 0.52, 0.45, 0.98).toFixed(2)})`);
    hoistedMask.addColorStop(0.56, `rgba(0,0,0,${clamp(0.2 + stop50 * 0.66, 0.18, 0.88).toFixed(2)})`);
    hoistedMask.addColorStop(0.82, `rgba(0,0,0,${clamp(stop75 * 0.48, 0.04, 0.46).toFixed(2)})`);
    hoistedMask.addColorStop(1, 'rgba(0,0,0,0)');
  }

  const wcGrainMask =
    session.mode === 'watercolor' ? getWatercolorGrainMaskPattern(sctx) : null;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const cx = session.lastX + dx * t;
    const cy = session.lastY + dy * t;
    const pHere = prevP + (nextP - prevP) * t;
    const curvedP = evaluateSPenPressureCurve(pHere, curve);
    // Blend between uniform strength (sens=0) and curve-shaped pressure response (sens=1)
    const pFactor = 1 - sens + sens * curvedP;

    // Light touch -> smaller delicate spread (~0.58x); firm press -> full/slightly splayed spread (~1.12x)
    const dabScale = clamp(1 - sens * 0.44 + sens * curvedP * 0.56, 0.54, 1.14);
    const drawD = d * dabScale;
    const drawR = drawD * 0.5;

    const dstPts = getSymmetryPoints(
      cx,
      cy,
      session.canvasWidth,
      session.canvasHeight,
      session.symmetry
    );

    if (session.mode === 'soften') {
      // Pressure-sensitive Soft Blur: feather-light softening on gentle touch, deep melt on firm press
      const bw = session.blurCanvas.width;
      const bh = session.blurCanvas.height;
      const softenAlpha = clamp(
        session.strength * (0.14 + Math.pow(pFactor, 1.15) * 0.58) * (1 + wetBoost * 0.25),
        0.04,
        0.72
      );

      for (const dp of dstPts) {
        bctx.clearRect(0, 0, bw, bh);
        bctx.imageSmoothingEnabled = true;
        bctx.imageSmoothingQuality = 'medium';
        bctx.drawImage(ctx.canvas, dp.x - drawR, dp.y - drawR, drawD, drawD, 0, 0, bw, bh);

        sctx.clearRect(0, 0, d, d);
        sctx.globalCompositeOperation = 'source-over';
        sctx.globalAlpha = 1;
        sctx.imageSmoothingEnabled = true;
        sctx.imageSmoothingQuality = 'medium';
        sctx.drawImage(session.blurCanvas, 0, 0, bw, bh, 0, 0, d, d);

        sctx.globalCompositeOperation = 'destination-in';
        sctx.fillStyle = hoistedMask;
        sctx.fillRect(0, 0, d, d);

        ctx.save();
        ctx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
        ctx.globalAlpha = softenAlpha;
        ctx.drawImage(session.sampleCanvas, 0, 0, d, d, dp.x - drawR, dp.y - drawR, drawD, drawD);
        ctx.restore();

        const pad = Math.ceil(drawR + 6);
        if (dp.x - pad < session.minX) session.minX = dp.x - pad;
        if (dp.y - pad < session.minY) session.minY = dp.y - pad;
        if (dp.x + pad > session.maxX) session.maxX = dp.x + pad;
        if (dp.y + pad > session.maxY) session.maxY = dp.y + pad;
      }
      continue;
    }

    if (session.mode === 'watercolor') {
      // Water Blend: clean wet brush that re-wets, diffuses & feathers pigment across paper grain
      const bw = session.blurCanvas.width;
      const bh = session.blurCanvas.height;
      const bloomD = drawD * 1.24;
      const bloomR = bloomD * 0.5;
      const diffuseAlpha = clamp(
        session.strength * (0.22 + Math.pow(pFactor, 1.05) * 0.54) * (1 + wetBoost * 0.28),
        0.08,
        0.74
      );
      const carryPickup = clamp(0.36 + (1 - session.strength) * 0.34, 0.22, 0.72);
      const worldScale = bloomD / d;

      for (let k = 0; k < dstPts.length; k++) {
        const dp = dstPts[k];

        // 1. Sample widened surrounding pigment into soft water diffusion buffer
        bctx.clearRect(0, 0, bw, bh);
        bctx.imageSmoothingEnabled = true;
        bctx.imageSmoothingQuality = 'medium';
        bctx.drawImage(ctx.canvas, dp.x - bloomR, dp.y - bloomR, bloomD, bloomD, 0, 0, bw, bh);

        // 2. Mix diffused local pigment with a gentle whisper of carried wet pigment
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.clearRect(0, 0, d, d);
        sctx.globalCompositeOperation = 'source-over';
        sctx.globalAlpha = 1;
        sctx.imageSmoothingEnabled = true;
        sctx.imageSmoothingQuality = 'medium';
        sctx.drawImage(session.blurCanvas, 0, 0, bw, bh, 0, 0, d, d);

        sctx.globalAlpha = clamp(0.28 + session.strength * 0.24, 0.2, 0.52);
        sctx.drawImage(session.carryCanvas, 0, 0, d, d);

        // 3. Apply soft radial water-bleed envelope
        sctx.globalAlpha = 1;
        sctx.globalCompositeOperation = 'destination-in';
        sctx.fillStyle = hoistedMask;
        sctx.fillRect(0, 0, d, d);

        // 4. Modulate through world-locked cold-press paper valleys so blending preserves paper tooth!
        if (wcGrainMask) {
          if (typeof DOMMatrix !== 'undefined' && wcGrainMask.setTransform) {
            wcGrainMask.setTransform(
              new DOMMatrix()
                .translate(r - dp.x / worldScale, r - dp.y / worldScale)
                .scale(1 / worldScale, 1 / worldScale)
            );
          }
          sctx.fillStyle = wcGrainMask;
          sctx.fillRect(0, 0, d, d);
        }

        // 5. Gently feather diffused pigment onto layer (softens hard edges & blooms colors together)
        ctx.save();
        ctx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
        ctx.globalAlpha = diffuseAlpha;
        ctx.drawImage(session.sampleCanvas, 0, 0, d, d, dp.x - bloomR, dp.y - bloomR, bloomD, bloomD);
        ctx.restore();

        // 6. Exact premultiplied linear blend: carry = (1 - p) * carry + p * sampled
        //    so dragging into unpainted paper naturally dilutes and fades out instead of streaking forever
        if (k === 0) {
          cctx.save();
          cctx.globalCompositeOperation = 'destination-out';
          cctx.globalAlpha = carryPickup;
          cctx.fillStyle = '#000';
          cctx.fillRect(0, 0, d, d);
          cctx.globalCompositeOperation = 'lighter';
          cctx.globalAlpha = carryPickup;
          cctx.drawImage(session.blurCanvas, 0, 0, bw, bh, 0, 0, d, d);
          cctx.restore();
        }

        const pad = Math.ceil(bloomR + 8);
        if (dp.x - pad < session.minX) session.minX = dp.x - pad;
        if (dp.y - pad < session.minY) session.minY = dp.y - pad;
        if (dp.x + pad > session.maxX) session.maxX = dp.x + pad;
        if (dp.y + pad > session.maxY) session.maxY = dp.y + pad;
      }
      continue;
    }

    // Pressure-Sensitive Wet-Carry Smudge & Mix mode:
    const effectiveStrength = clamp(
      session.strength * (0.18 + Math.pow(pFactor, 1.18) * 0.92) * (0.86 + wetBoost * 0.34),
      0.06,
      0.95
    );
    const depositAlpha = clamp(effectiveStrength * 0.88, 0.05, 0.9);
    const pickupRate = clamp(
      1 - effectiveStrength * (0.78 + wetBoost * 0.12),
      0.08,
      0.78
    );

    for (let k = 0; k < dstPts.length; k++) {
      const dp = dstPts[k];

      sctx.clearRect(0, 0, d, d);
      sctx.globalCompositeOperation = 'source-over';
      sctx.globalAlpha = 1;
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = 'medium';
      sctx.drawImage(session.carryCanvas, 0, 0);

      sctx.globalCompositeOperation = 'destination-in';
      sctx.fillStyle = hoistedMask;
      sctx.fillRect(0, 0, d, d);

      // Paint smoothed smear onto layer at pressure-scaled spread
      ctx.save();
      ctx.globalCompositeOperation = alphaLock ? 'source-atop' : 'source-over';
      ctx.globalAlpha = depositAlpha;
      ctx.drawImage(session.sampleCanvas, 0, 0, d, d, dp.x - drawR, dp.y - drawR, drawD, drawD);
      ctx.restore();

      // Exact premultiplied linear blend: carry = (1 - pickupRate) * carry + pickupRate * canvas
      // Ensures paint-over-paint preserves full opacity while dragging onto empty paper fades naturally
      if (k === 0) {
        cctx.save();
        cctx.globalCompositeOperation = 'destination-out';
        cctx.globalAlpha = pickupRate;
        cctx.fillStyle = '#000';
        cctx.fillRect(0, 0, d, d);
        cctx.globalCompositeOperation = 'lighter';
        cctx.globalAlpha = pickupRate;
        cctx.drawImage(ctx.canvas, dp.x - drawR, dp.y - drawR, drawD, drawD, 0, 0, d, d);
        cctx.restore();
      }

      const pad = Math.ceil(drawR + 6);
      if (dp.x - pad < session.minX) session.minX = dp.x - pad;
      if (dp.y - pad < session.minY) session.minY = dp.y - pad;
      if (dp.x + pad > session.maxX) session.maxX = dp.x + pad;
      if (dp.y + pad > session.maxY) session.maxY = dp.y + pad;
    }
  }

  session.lastX = targetX;
  session.lastY = targetY;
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

/**
 * High-speed scanline flood fill (Fill Bucket & ColorDrop).
 */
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

  const fullImage = targetCtx.getImageData(0, 0, width, height);
  const data = fullImage.data;
  const startIdx = (sy * width + sx) * 4;

  const targetR = data[startIdx];
  const targetG = data[startIdx + 1];
  const targetB = data[startIdx + 2];
  const targetA = data[startIdx + 3];

  if (alphaLock && targetA === 0) return null;

  const rgb = hexToRgb(fillHex);
  const fillR = rgb.r;
  const fillG = rgb.g;
  const fillB = rgb.b;
  const fillA = Math.round(clamp(opacity, 0.01, 1) * 255);

  if (
    Math.abs(targetR - fillR) <= 2 &&
    Math.abs(targetG - fillG) <= 2 &&
    Math.abs(targetB - fillB) <= 2 &&
    Math.abs(targetA - fillA) <= 2
  ) {
    return null;
  }

  const visited = new Uint8Array(width * height);
  const filledMask = new Uint8Array(width * height);

  const matchesTarget = (pixelIndex: number): boolean => {
    const idx = pixelIndex * 4;
    if (alphaLock && data[idx + 3] === 0) return false;
    const dr = data[idx] - targetR;
    const dg = data[idx + 1] - targetG;
    const db = data[idx + 2] - targetB;
    const da = data[idx + 3] - targetA;
    return (
      Math.abs(dr) <= tolerance &&
      Math.abs(dg) <= tolerance &&
      Math.abs(db) <= tolerance &&
      Math.abs(da) <= tolerance * 1.4
    );
  };

  let minX = sx;
  let maxX = sx;
  let minY = sy;
  let maxY = sy;

  const stack = new Int32Array(width * height * 2);
  let sp = 0;
  stack[sp++] = sx;
  stack[sp++] = sy;

  while (sp > 0) {
    const cy = stack[--sp];
    let cx = stack[--sp];

    const rowOffset = cy * width;
    if (visited[rowOffset + cx]) continue;

    while (cx > 0 && !visited[rowOffset + cx - 1] && matchesTarget(rowOffset + cx - 1)) {
      cx--;
    }

    let spanAbove = false;
    let spanBelow = false;

    while (cx < width && !visited[rowOffset + cx] && matchesTarget(rowOffset + cx)) {
      const pIdx = rowOffset + cx;
      visited[pIdx] = 1;
      filledMask[pIdx] = 1;

      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;

      if (cy > 0) {
        const upIdx = (cy - 1) * width + cx;
        const upMatch = !visited[upIdx] && matchesTarget(upIdx);
        if (!spanAbove && upMatch) {
          stack[sp++] = cx;
          stack[sp++] = cy - 1;
          spanAbove = true;
        } else if (spanAbove && !upMatch) {
          spanAbove = false;
        }
      }

      if (cy < height - 1) {
        const downIdx = (cy + 1) * width + cx;
        const downMatch = !visited[downIdx] && matchesTarget(downIdx);
        if (!spanBelow && downMatch) {
          stack[sp++] = cx;
          stack[sp++] = cy + 1;
          spanBelow = true;
        } else if (spanBelow && !downMatch) {
          spanBelow = false;
        }
      }

      cx++;
    }
  }

  const rectX = Math.max(0, minX - 1);
  const rectY = Math.max(0, minY - 1);
  const rectMaxX = Math.min(width - 1, maxX + 1);
  const rectMaxY = Math.min(height - 1, maxY + 1);
  const rectW = rectMaxX - rectX + 1;
  const rectH = rectMaxY - rectY + 1;

  const before = targetCtx.getImageData(rectX, rectY, rectW, rectH);
  const after = new ImageData(new Uint8ClampedArray(before.data), rectW, rectH);
  const out = after.data;
  const alphaNorm = fillA / 255;

  for (let y = rectY; y <= rectMaxY; y++) {
    for (let x = rectX; x <= rectMaxX; x++) {
      const pIdx = y * width + x;
      const localIdx = ((y - rectY) * rectW + (x - rectX)) * 4;
      const origA = out[localIdx + 3];

      if (alphaLock && origA === 0) continue;

      if (filledMask[pIdx]) {
        if (alphaLock) {
          out[localIdx] = Math.round(fillR * alphaNorm + out[localIdx] * (1 - alphaNorm));
          out[localIdx + 1] = Math.round(fillG * alphaNorm + out[localIdx + 1] * (1 - alphaNorm));
          out[localIdx + 2] = Math.round(fillB * alphaNorm + out[localIdx + 2] * (1 - alphaNorm));
          out[localIdx + 3] = origA;
        } else if (fillA === 255) {
          out[localIdx] = fillR;
          out[localIdx + 1] = fillG;
          out[localIdx + 2] = fillB;
          out[localIdx + 3] = 255;
        } else {
          const dstA = origA / 255;
          const outA = alphaNorm + dstA * (1 - alphaNorm);
          if (outA > 0) {
            out[localIdx] = Math.round(
              (fillR * alphaNorm + out[localIdx] * dstA * (1 - alphaNorm)) / outA
            );
            out[localIdx + 1] = Math.round(
              (fillG * alphaNorm + out[localIdx + 1] * dstA * (1 - alphaNorm)) / outA
            );
            out[localIdx + 2] = Math.round(
              (fillB * alphaNorm + out[localIdx + 2] * dstA * (1 - alphaNorm)) / outA
            );
            out[localIdx + 3] = Math.round(outA * 255);
          }
        }
      } else if (!alphaLock) {
        const hasFilledNeighbor =
          (x > 0 && filledMask[pIdx - 1]) ||
          (x < width - 1 && filledMask[pIdx + 1]) ||
          (y > 0 && filledMask[pIdx - width]) ||
          (y < height - 1 && filledMask[pIdx + width]);

        if (hasFilledNeighbor && origA < 245) {
          const fringeA = alphaNorm * 0.45;
          const dstA = origA / 255;
          const outA = fringeA + dstA * (1 - fringeA);
          if (outA > 0) {
            out[localIdx] = Math.round(
              (fillR * fringeA + out[localIdx] * dstA * (1 - fringeA)) / outA
            );
            out[localIdx + 1] = Math.round(
              (fillG * fringeA + out[localIdx + 1] * dstA * (1 - fringeA)) / outA
            );
            out[localIdx + 2] = Math.round(
              (fillB * fringeA + out[localIdx + 2] * dstA * (1 - fringeA)) / outA
            );
            out[localIdx + 3] = Math.round(outA * 255);
          }
        }
      }
    }
  }

  targetCtx.putImageData(after, rectX, rectY);

  return {
    rect: { x: rectX, y: rectY, w: rectW, h: rectH },
    before,
    after,
  };
}

/**
 * Renders a crisp, centered single-stamp footprint dab preview of any brush + stamp variant
 * for the Brush Toolbox footprint tiles.
 */
export function renderBrushFootprint(
  ctx: CanvasRenderingContext2D,
  brush: BrushToolType,
  stampStyle: BrushStampStyle,
  settings: ToolSettings,
  color: string,
  w: number,
  h: number
): void {
  ctx.clearRect(0, 0, w, h);

  let previewHex = color.toUpperCase() === '#141418' ? '#ECECF4' : color;
  if (brush === 'grass') previewHex = '#58B368';
  else if (brush === 'water') previewHex = '#38BDF8';
  else if (brush === 'light') previewHex = '#FACC15';
  else if (brush === 'bubbles') previewHex = '#7DD3FC';
  else if (brush === 'sparkles') previewHex = '#FDE047';
  else if (brush === 'stars') previewHex = '#FBBF24';
  else if (brush === 'clouds') previewHex = '#E2E8F0';
  else if (brush === 'leaves') previewHex = '#4ADE80';
  else if (brush === 'foliage') previewHex = '#34D399';
  else if (brush === 'bark') previewHex = '#A17452';
  else if (brush === 'sand') previewHex = '#E5C07B';
  else if (brush === 'snow') previewHex = '#E0F2FE';
  else if (brush === 'scales') previewHex = '#2DD4BF';
  else if (brush === 'feathers') previewHex = '#F1F5F9';
  else if (brush === 'spots') previewHex = '#D99B52';
  else if (brush === 'wood') previewHex = '#B87A4B';
  else if (brush === 'stone') previewHex = '#9CA3AF';
  else if (brush === 'fabric') previewHex = '#93C5FD';
  else if (brush === 'brick') previewHex = '#D96B52';
  else if (brush === 'metal') previewHex = '#CBD5E1';
  else if (brush === 'leather') previewHex = '#A86743';
  else if (brush === 'smoke') previewHex = '#CBD5E1';
  else if (brush === 'geoShapes') previewHex = '#F472B6';
  else if (brush === 'outlineShapes') previewHex = '#38BDF8';
  else if (brush === 'hearts') previewHex = '#FB7185';
  else if (brush === 'arrows') previewHex = '#FBBF24';
  else if (brush === 'halftone') previewHex = '#A78BFA';
  else if (brush === 'stripes') previewHex = '#34D399';
  else if (brush === 'gridPattern') previewHex = '#60A5FA';
  else if (brush === 'hatch') previewHex = '#FDBA74';
  else if (brush === 'chains') previewHex = '#CBD5E1';
  else if (brush === 'fencing') previewHex = '#94A3B8';
  else if (brush === 'rope') previewHex = '#E0B078';
  else if (brush === 'lace') previewHex = '#F9A8D4';
  else if (brush === 'tileWork') previewHex = '#5EEAD4';
  else if (brush === 'metalPlate') previewHex = '#94A3B8';
  else if (brush === 'quilt') previewHex = '#F472B6';
  else if (brush === 'ink') previewHex = '#E2E8F0';
  else if (brush === 'marker') previewHex = '#38BDF8';
  else if (brush === 'pastel') previewHex = '#F9A8D4';
  else if (brush === 'gouache') previewHex = '#FB923C';
  else if (brush === 'paletteKnife') previewHex = '#F87171';
  else if (brush === 'waterSurface') previewHex = '#0EA5E9';
  else if (brush === 'flowers') previewHex = '#FB7185';
  else if (brush === 'rain') previewHex = '#93C5FD';
  else if (brush === 'skin') previewHex = '#E8A88A';
  else if (brush === 'ribbons') previewHex = '#C084FC';
  else if (brush === 'speechBubble') previewHex = '#E2E8F0';
  else if (brush === 'fire') previewHex = '#F97316';
  else if (brush === 'bokeh') previewHex = '#FDE047';
  else if (brush === 'splatter') previewHex = '#A78BFA';

  const cx = w * 0.5;
  const cy = brush === 'grass' ? h * 0.78 : h * 0.5;
  const minDim = Math.min(w, h);

  // Phase 4: Custom .ABR tip or Brush Studio shader footprint preview
  const sp = settings.shaderParams;
  if (sp && (sp.enabled || sp.tipImageDataUrl || sp.proceduralTipId || sp.tipShape !== 'default')) {
    const previewR = minDim * 0.38;
    const rgb = hexToRgb(previewHex);
    const dummySession = createStrokeSession(
      brush,
      previewHex,
      { ...settings, size: previewR * 2 },
      cx,
      cy,
      0.85,
      'pen',
      0,
      w,
      h,
      'off',
      42
    );
    renderShaderBrushStamp(
      ctx,
      dummySession,
      { ...sp, scatter: 0, sizeJitter: 0, opacityJitter: 0, angleJitter: 0 },
      [{ x: cx, y: cy }],
      [0],
      0.9,
      previewR * 2,
      previewHex,
      rgb
    );
    return;
  }

  const isGeoTile = isGeometricTileTool(brush, stampStyle);
  const isGeoPath = isPathGeometricTool(brush, stampStyle);

  const stampSize =
    isGeoTile
      ? minDim * 0.78
      : isGeoPath
      ? brush === 'fencing'
        ? minDim * 0.44
        : minDim * 0.48
      : brush === 'airbrush' || brush === 'water'
      ? minDim * 0.58
      : brush === 'clouds' || brush === 'smoke' || brush === 'waterSurface' || brush === 'fire'
      ? minDim * 0.44
      : brush === 'bubbles' ||
        brush === 'stars' ||
        brush === 'sparkles' ||
        brush === 'bokeh' ||
        brush === 'splatter' ||
        brush === 'flowers' ||
        brush === 'rain' ||
        brush === 'speechBubble' ||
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
      ? minDim * 0.38
      : brush === 'grass'
      ? minDim * 0.34
      : brush === 'bark' ||
        brush === 'sand' ||
        brush === 'skin' ||
        brush === 'wood' ||
        brush === 'stone' ||
        brush === 'fabric' ||
        brush === 'metal' ||
        brush === 'leather' ||
        brush === 'fur'
      ? minDim * 0.42
      : brush === 'pen' || brush === 'pencil' || brush === 'ink' || brush === 'ribbons'
      ? minDim * 0.46
      : minDim * 0.52;

  const previewSettings: ToolSettings = {
    ...settings,
    stampStyle,
    nozzleMode:
      brush === 'airbrush'
        ? stampStyle === 'flat'
          ? 'mist'
          : stampStyle === 'textured'
          ? 'spatter'
          : 'cone'
        : settings.nozzleMode,
    size: stampSize,
    opacity: 1,
    taper: 0,
    thinness: 0,
    scatterRandomness:
      stampStyle === 'textured'
        ? Math.max(0.55, settings.scatterRandomness)
        : Math.min(0.45, Math.max(0.2, settings.scatterRandomness)),
  };

  const session = createStrokeSession(
    brush,
    previewHex,
    previewSettings,
    cx,
    cy,
    0.88,
    'pen',
    100,
    w,
    h,
    'off',
    900 + (stampStyle === 'flat' ? 17 : stampStyle === 'textured' ? 37 : 0)
  );
  session.lastAngle = -0.35;

  // Seamless geometric tiles look cleanest as a crisp circular swatch showing multiple repeating cells
  if (isGeoTile) {
    stampSinglePoint(ctx, session, cx, cy, 0.95, 0, 0);
    return;
  }

  // Interlocking path-following patterns (Chains, Barbed Wire, Iron Picket, Rope, Parallel Stripes)
  // look sharpest as a short crisp horizontal mini-span across the footprint badge
  if (isGeoPath) {
    const startX = w * 0.14;
    const endX = w * 0.86;
    session.lastPoint = { x: startX, y: cy, pressure: 0.9, timestamp: 100 };
    session.lastMid = { x: startX, y: cy };
    session.lastRaw = { x: startX, y: cy };
    session.lastAngle = 0;
    stampInitialPoint(ctx, session);
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      renderStrokeSegment(ctx, session, startX + ((endX - startX) * i) / steps, cy, 0.9, 100 + i * 12);
    }
    return;
  }

  // Filament brushes (hair, oil, acrylic, light) look sharpest with a compact micro-dab stroke showing their full cross-section
  if (brush === 'oil' || brush === 'acrylic' || brush === 'hair' || brush === 'light') {
    const dx = Math.cos(-0.35) * (minDim * 0.22);
    const dy = Math.sin(-0.35) * (minDim * 0.22);
    const r = stampSize * 0.42;
    drawMultiFilamentSpan(ctx, session, cx - dx, cy - dy, r, cx + dx, cy + dy, r, -0.35, 40);
    return;
  }

  // Soft translucent media (airbrush, water, marker, pastel, clouds, smoke, charcoal, skin) benefit from layered dabs at center for crisp legibility
  const repeat =
    brush === 'airbrush'
      ? 4
      : brush === 'water' ||
        brush === 'marker' ||
        brush === 'clouds' ||
        brush === 'smoke' ||
        brush === 'charcoal' ||
        brush === 'skin' ||
        brush === 'waterSurface'
      ? 3
      : 1;

  for (let i = 0; i < repeat; i++) {
    stampSinglePoint(ctx, session, cx, cy, 0.9, 60 + i * 12, -0.35);
  }
}

/* ─── Phase 4: Brush Studio Shader & Custom .ABR Tip Renderer (120Hz Cached) ─── */

const customTipImageCache = new Map<string, HTMLImageElement>();
const tintedTipCache = new Map<string, HTMLCanvasElement>();
const MAX_TINTED_TIP_CACHE = 48;
let shaderGrainScratchCanvas: HTMLCanvasElement | null = null;
let shaderGpuScratchCanvas: HTMLCanvasElement | null = null;
const grainPatternCache = new Map<string, HTMLCanvasElement>();

export function preloadCustomBrushTip(
  dataUrl: string,
  onReady?: () => void
): HTMLImageElement | null {
  if (!dataUrl || typeof Image === 'undefined') return null;
  const cached = customTipImageCache.get(dataUrl);
  if (cached) {
    if (onReady) {
      if (cached.complete && cached.naturalWidth > 0) {
        onReady();
      } else {
        cached.addEventListener('load', onReady, { once: true });
      }
    }
    return cached;
  }
  const img = new Image();
  if (onReady) {
    img.addEventListener('load', onReady, { once: true });
  }
  img.src = dataUrl;
  customTipImageCache.set(dataUrl, img);
  if (customTipImageCache.size > 64) {
    const oldest = customTipImageCache.keys().next().value;
    if (oldest) customTipImageCache.delete(oldest);
  }
  return img;
}

function getTintedCustomTipCanvas(dataUrl: string, hexColor: string): HTMLCanvasElement | null {
  const img = preloadCustomBrushTip(dataUrl);
  if (!img || !img.complete || img.naturalWidth === 0) return null;

  const key = `${dataUrl.slice(0, 64)}:${dataUrl.length}:${hexColor}`;
  const hit = tintedTipCache.get(key);
  if (hit) return hit;

  const w = Math.min(224, img.naturalWidth);
  const h = Math.min(224, img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tctx = c.getContext('2d');
  if (!tctx) return null;

  tctx.drawImage(img, 0, 0, w, h);
  tctx.globalCompositeOperation = 'source-in';
  tctx.fillStyle = hexColor;
  tctx.fillRect(0, 0, w, h);

  tintedTipCache.set(key, c);
  if (tintedTipCache.size > MAX_TINTED_TIP_CACHE) {
    const oldestKey = tintedTipCache.keys().next().value;
    if (oldestKey) {
      const oldCanvas = tintedTipCache.get(oldestKey);
      if (oldCanvas) {
        oldCanvas.width = 0;
        oldCanvas.height = 0;
      }
      tintedTipCache.delete(oldestKey);
    }
  }
  return c;
}

function getTintedProceduralTipCanvas(
  tipId: ProceduralTipId,
  hexColor: string
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const external = getExternalBrushTipCanvas(tipId);
  const key = external ? `ext:${tipId}:${hexColor}` : `proc:${tipId}:${hexColor}`;
  const hit = tintedTipCache.get(key);
  if (hit) return hit;

  const src = external ?? getProceduralTipCanvas(tipId, 512);
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tctx = c.getContext('2d');
  if (!tctx) return null;

  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(src, 0, 0, w, h);
  tctx.globalCompositeOperation = 'source-in';
  tctx.fillStyle = hexColor;
  tctx.fillRect(0, 0, w, h);

  tintedTipCache.set(key, c);
  if (tintedTipCache.size > MAX_TINTED_TIP_CACHE) {
    const oldestKey = tintedTipCache.keys().next().value;
    if (oldestKey) {
      const oldCanvas = tintedTipCache.get(oldestKey);
      if (oldCanvas) {
        oldCanvas.width = 0;
        oldCanvas.height = 0;
      }
      tintedTipCache.delete(oldestKey);
    }
  }
  return c;
}

const grainCanvasCache = new Map<string, HTMLCanvasElement>();
const grainElevationCache = new Map<string, { size: number; data: Float32Array }>();
let dualTipScratchCanvas: HTMLCanvasElement | null = null;

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-5) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Returns a normalized 0..1 elevation heightfield (`0` = deep valley, `1` = high peak)
 * for either the global canvas paper, a custom user grain image, or a procedural grain ID.
 */
function resolveGrainElevationField(
  sp: BrushShaderParams
): { size: number; data: Float32Array } | null {
  if (typeof document === 'undefined') return null;

  // Global canvas paper tooth override when enabled per brush or globally
  const globalPaper = getGlobalCanvasPaperState();
  const useGlobalPaper =
    globalPaper.mode !== 'smooth' &&
    (sp.useCanvasPaperGrain || (globalPaper.useAsBrushGrain && (sp.grainDepth ?? 0) > 0.08));

  if (useGlobalPaper) {
    const data = getPaperHeightfield(globalPaper.mode);
    const size = Math.round(Math.sqrt(data.length));
    if (size > 0 && size * size === data.length) {
      return { size, data };
    }
  }

  if (sp.grainImageDataUrl) {
    const key = `img:${sp.grainImageDataUrl.slice(0, 64)}:${sp.grainImageDataUrl.length}`;
    const hit = grainElevationCache.get(key);
    if (hit) return hit;

    const img = preloadCustomBrushTip(sp.grainImageDataUrl);
    if (img && img.complete && img.naturalWidth > 0) {
      const size = 256;
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const gctx = c.getContext('2d', { willReadFrequently: true });
      if (!gctx) return null;
      gctx.drawImage(img, 0, 0, size, size);
      const px = gctx.getImageData(0, 0, size, size).data;
      const data = new Float32Array(size * size);
      for (let i = 0; i < data.length; i++) {
        const off = i * 4;
        // Alpha mask preferred (white-on-black photo grains), else luminance
        const a = px[off + 3] / 255;
        const lum = (0.299 * px[off] + 0.587 * px[off + 1] + 0.114 * px[off + 2]) / 255;
        data[i] = a < 0.99 ? a : lum;
      }
      const entry = { size, data };
      grainElevationCache.set(key, entry);
      if (grainElevationCache.size > 20) {
        const oldest = grainElevationCache.keys().next().value;
        if (oldest) grainElevationCache.delete(oldest);
      }
      return entry;
    }
  }

  const grainId: SeamlessGrainId | undefined = sp.grainTextureId;
  if (grainId) {
    const key = `proc:${grainId}`;
    const hit = grainElevationCache.get(key);
    if (hit) return hit;

    const src = getSeamlessGrainCanvas(grainId, 256);
    const size = 256;
    const gctx = src.getContext('2d', { willReadFrequently: true });
    if (gctx) {
      const px = gctx.getImageData(0, 0, size, size).data;
      const data = new Float32Array(size * size);
      for (let i = 0; i < data.length; i++) {
        // Procedural seamless grain canvas encodes alpha as paper tooth elevation
        data[i] = px[i * 4 + 3] / 255;
      }
      const entry = { size, data };
      grainElevationCache.set(key, entry);
      return entry;
    }
  }

  // Fallback to default cold-press paper heightfield if grainDepth is explicitly raised
  if (globalPaper.mode !== 'smooth') {
    const data = getPaperHeightfield(globalPaper.mode);
    const size = Math.round(Math.sqrt(data.length));
    if (size > 0 && size * size === data.length) {
      return { size, data };
    }
  }

  // Keep reference to cached canvas map clean
  if (grainCanvasCache.size > 32) {
    grainCanvasCache.clear();
  }
  return null;
}

function getSecondaryDualTipCanvas(
  sp: BrushShaderParams,
  hexColor: string
): HTMLCanvasElement | null {
  if (!sp.dualBrushEnabled) return null;
  if (sp.dualTipImageDataUrl) {
    return getTintedCustomTipCanvas(sp.dualTipImageDataUrl, hexColor);
  }
  if (sp.dualTipId) {
    return getTintedProceduralTipCanvas(sp.dualTipId, hexColor);
  }
  return null;
}

function drawProceduralShaderTip(
  ctx: CanvasRenderingContext2D,
  tipShape: BrushTipShapeId,
  radius: number,
  hardness: number,
  grainDepth: number,
  grainScale: number,
  rgb: { r: number; g: number; b: number },
  session: ActiveStrokeSession
): void {
  const safeR = Math.max(0.75, radius);

  if (tipShape === 'chisel') {
    const hw = safeR;
    const hh = safeR * 0.34;
    const grad = ctx.createRadialGradient(0, 0, Math.max(0.5, safeR * hardness * 0.72), 0, 0, safeR);
    grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},1)`);
    grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},${hardness > 0.9 ? 0.92 : 0})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(-hw, -hh, hw * 2, hh * 2, Math.max(1, hh * 0.45));
    } else {
      ctx.rect(-hw, -hh, hw * 2, hh * 2);
    }
    ctx.fill();
    return;
  }

  if (tipShape === 'bristle') {
    const count = clamp(Math.round(7 + safeR * 0.35), 7, 22);
    for (let i = 0; i < count; i++) {
      const t = (i / Math.max(1, count - 1)) * 2 - 1;
      const bx = (nextRand(session) - 0.5) * safeR * 0.45;
      const by = t * safeR * 0.82 + (nextRand(session) - 0.5) * safeR * 0.16;
      const br = Math.max(0.8, safeR * (0.14 + nextRand(session) * 0.14));
      const a = 0.45 + nextRand(session) * 0.55;
      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(bx, by, br * 1.45, br * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (tipShape === 'charcoal') {
    const grains = clamp(Math.round(16 + safeR * 0.9 * (0.6 + grainScale * 0.5)), 16, 56);
    for (let i = 0; i < grains; i++) {
      const ang = nextRand(session) * Math.PI * 2;
      const dist = Math.sqrt(nextRand(session)) * safeR;
      const gx = Math.cos(ang) * dist;
      const gy = Math.sin(ang) * dist;
      const edgeFade = 1 - (dist / safeR) * (1 - hardness * 0.65);
      const gr = Math.max(0.7, safeR * (0.08 + nextRand(session) * 0.14) / Math.max(0.5, grainScale * 0.8));
      const alpha = clamp(edgeFade * (0.38 + nextRand(session) * 0.55), 0.08, 0.95);
      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha.toFixed(3)})`;
      ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 1.7);
    }
    return;
  }

  if (tipShape === 'cloud') {
    const puffs = 5;
    for (let i = 0; i < puffs; i++) {
      const ang = (i / puffs) * Math.PI * 2 + nextRand(session) * 0.6;
      const dist = i === 0 ? 0 : safeR * (0.28 + nextRand(session) * 0.28);
      const px = Math.cos(ang) * dist;
      const py = Math.sin(ang) * dist;
      const pr = safeR * (0.48 + nextRand(session) * 0.25);
      const g = ctx.createRadialGradient(px, py, 0, px, py, pr);
      g.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${(0.28 + hardness * 0.22).toFixed(3)})`);
      g.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (tipShape === 'spatter') {
    const drops = clamp(Math.round(8 + safeR * 0.4), 8, 28);
    for (let i = 0; i < drops; i++) {
      const ang = nextRand(session) * Math.PI * 2;
      const dist = Math.pow(nextRand(session), 0.65) * safeR * 1.15;
      const dr = Math.max(0.8, safeR * (0.06 + nextRand(session) * 0.16));
      const a = 0.5 + nextRand(session) * 0.5;
      ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist, dr, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Default / Round radial shader tip with smooth hardness falloff + isolated offscreen grain bite
  const innerR = safeR * clamp(hardness * 0.88, 0.01, 0.94);

  if (grainDepth > 0.06 && typeof document !== 'undefined') {
    const dim = Math.max(4, Math.min(256, Math.ceil(safeR * 2) + 2));
    if (!shaderGrainScratchCanvas) {
      shaderGrainScratchCanvas = document.createElement('canvas');
    }
    if (shaderGrainScratchCanvas.width !== dim || shaderGrainScratchCanvas.height !== dim) {
      shaderGrainScratchCanvas.width = dim;
      shaderGrainScratchCanvas.height = dim;
    }
    const sctx = shaderGrainScratchCanvas.getContext('2d');
    if (sctx) {
      const half = dim * 0.5;
      const scratchR = Math.min(safeR, half - 0.5);
      const scratchInnerR = scratchR * clamp(hardness * 0.88, 0.01, 0.94);
      sctx.clearRect(0, 0, dim, dim);
      const grad = sctx.createRadialGradient(half, half, scratchInnerR, half, half, scratchR);
      grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},1)`);
      grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},${hardness >= 0.98 ? 0.96 : 0})`);
      sctx.globalCompositeOperation = 'source-over';
      sctx.fillStyle = grad;
      sctx.beginPath();
      sctx.arc(half, half, scratchR, 0, Math.PI * 2);
      sctx.fill();

      const toothCount = clamp(Math.round(8 + scratchR * 0.45 * grainDepth), 6, 30);
      sctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < toothCount; i++) {
        const ang = nextRand(session) * Math.PI * 2;
        const dist = Math.sqrt(nextRand(session)) * scratchR * 0.92;
        const tr = Math.max(0.6, (scratchR * 0.12) / Math.max(0.4, grainScale));
        sctx.fillStyle = `rgba(0,0,0,${(grainDepth * 0.52).toFixed(3)})`;
        sctx.beginPath();
        sctx.arc(half + Math.cos(ang) * dist, half + Math.sin(ang) * dist, tr, 0, Math.PI * 2);
        sctx.fill();
      }
      sctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(shaderGrainScratchCanvas, -safeR, -safeR, safeR * 2, safeR * 2);
      return;
    }
  }

  const grad = ctx.createRadialGradient(0, 0, innerR, 0, 0, safeR);
  grad.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},1)`);
  grad.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},${hardness >= 0.98 ? 0.96 : 0})`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, safeR, 0, Math.PI * 2);
  ctx.fill();
}

function renderShaderBrushStamp(
  ctx: CanvasRenderingContext2D,
  session: ActiveStrokeSession,
  sp: BrushShaderParams,
  symPts: { x: number; y: number }[],
  symAngles: number[],
  pressure: number,
  distanceAlongStroke: number,
  activeHex: string,
  rgb: { r: number; g: number; b: number }
): void {
  const baseRadius = Math.max(0.75, session.size * 0.5);
  const pSize = clamp(sp.pressureSize ?? 0.72, 0, 1);
  const pOp = clamp(sp.pressureOpacity ?? 0.25, 0, 1);
  const tiltSizeAmt = clamp(sp.tiltSize ?? 0, 0, 1);
  const tiltAngleAmt = clamp(sp.tiltAngle ?? 0, 0, 1);
  const velSizeAmt = clamp(sp.velocityToSize ?? sp.velocitySize ?? 0, -1, 1);
  const velDryBreak = clamp(sp.velocityToDryBreak ?? 0, 0, 1);
  const dwellBleed = clamp(sp.dwellBleed ?? 0, 0, 1);
  const glazeMode = Boolean(sp.strokeGlazeMode);
  const fadeRate = clamp(sp.fadeRate ?? 0, 0, 1);
  const gamma = clamp(sp.pressureCurveGamma ?? 1, 0.25, 4);
  const safePressure = clamp(pressure, 0.04, 1);
  const curvedPressure = Math.pow(safePressure, gamma);

  const pressureSizeScale =
    typeof sp.minSize === 'number'
      ? clamp(sp.minSize, 0.04, 1) + (1 - clamp(sp.minSize, 0.04, 1)) * curvedPressure
      : 1 - pSize + pSize * clamp(curvedPressure, 0.06, 1);

  const tiltMag = clamp(session.smoothedTiltMag ?? 0, 0, 1);
  const tiltSizeScale = 1 + tiltSizeAmt * tiltMag * 1.15;
  const velNorm = clamp((session.smoothedVelocity ?? 0) / 1.8, 0, 1);
  const velocitySizeScale = clamp(1 + velSizeAmt * velNorm * 0.62, 0.38, 1.55);
  const dwellFactor =
    dwellBleed > 0.01 && velNorm < 0.28 ? 1 + dwellBleed * (1 - velNorm / 0.28) * 0.1 : 1;

  const taperFactor =
    session.taper > 0.02 && distanceAlongStroke < session.size * 1.4
      ? clamp(0.38 + (distanceAlongStroke / Math.max(1, session.size * 1.4)) * 0.62, 0.28, 1)
      : 1;
  const fadeDist = Math.max(40, session.size * (12 - fadeRate * 8.5));
  const fadeScale =
    fadeRate > 0.01 ? clamp(1 - (distanceAlongStroke / fadeDist) * fadeRate, 0.06, 1) : 1;
  const sizeJitterScale =
    sp.sizeJitter > 0.005 ? 1 - sp.sizeJitter * 0.68 * nextRand(session) : 1;
  const stampR = Math.max(
    0.85,
    baseRadius *
      pressureSizeScale *
      tiltSizeScale *
      velocitySizeScale *
      dwellFactor *
      taperFactor *
      sizeJitterScale
  );

  const pressureAlphaScale = sp.pressureToOpacityCurve
    ? clamp(
        sp.pressureToOpacityCurve[0] +
          (sp.pressureToOpacityCurve[1] - sp.pressureToOpacityCurve[0]) * curvedPressure,
        0.04,
        1
      )
    : 1 - pOp + pOp * clamp(safePressure, 0.12, 1);
  const opacityJitterScale =
    sp.opacityJitter > 0.005 ? 1 - sp.opacityJitter * 0.72 * nextRand(session) : 1;
  const drySkipAtten =
    velDryBreak > 0.2 && velNorm > 0.72 && nextRand(session) < velDryBreak * (velNorm - 0.72) * 0.85
      ? 0.52
      : 1;

  const grainDepth = clamp(sp.grainDepth ?? 0.12, 0, 1);
  const grainDepthMin = clamp(sp.grainDepthMin ?? 0, 0, grainDepth);
  const grainScale = clamp(sp.grainScale ?? 1, 0.4, 2.8);
  const grainMode = sp.grainMode ?? 'texturized';
  const grainMovement = clamp(sp.grainMovement ?? 0.5, 0, 1);
  const grainZoomMode = sp.grainZoomMode ?? 'cropped';
  const grainFollowAngle = Boolean(sp.grainFollowStrokeAngle);
  const grainOffsetJitter = clamp(sp.grainOffsetJitter ?? 0.45, 0, 1);
  const toothSoftness = clamp(sp.toothSoftness ?? 0.36, 0.02, 1);
  const grainContrast = clamp(sp.grainContrast ?? 1.2, 0.4, 3);
  const grainBrightness = clamp(sp.grainBrightness ?? 0, -0.5, 0.5);
  const wetness = clamp(session.wetness ?? 0, 0, 1);

  const effectiveGrainDepth = clamp(grainDepth + velDryBreak * velNorm * 0.38, 0, 1);
  const useGpuGrainPattern = effectiveGrainDepth > 0.14 && Boolean(sp.grainTextureId);
  const useCpuTooth =
    velNorm <= 0.3 &&
    effectiveGrainDepth > 0.28 &&
    (stampR >= 10 || wetness > 0.45);
  const elevationField = useCpuTooth ? resolveGrainElevationField(sp) : null;
  const dualTipCanvas = getSecondaryDualTipCanvas(sp, activeHex);
  const dualCombineMode = sp.dualCombineMode ?? 'multiply';
  const dualScale = clamp(sp.dualScale ?? 1.0, 0.35, 2.2);
  const dualScatter = clamp(sp.dualScatter ?? 0.12, 0, 1);
  const dualSpacing = clamp(sp.dualSpacing ?? 0.2, 0.05, 1.2);
  const useCpuColorBurn =
    Boolean(dualTipCanvas) && dualCombineMode === 'colorBurn' && velNorm <= 0.3;

  let shouldStampDual = Boolean(dualTipCanvas);
  if (dualTipCanvas && distanceAlongStroke > 0) {
    const dualStepPx = Math.max(2, session.size * dualSpacing);
    if (distanceAlongStroke < session.nextDualDist) {
      shouldStampDual = false;
    } else {
      session.nextDualDist = distanceAlongStroke + dualStepPx;
    }
  } else if (dualTipCanvas) {
    session.nextDualDist = Math.max(2, session.size * dualSpacing);
  }

  const finalAlpha = glazeMode
    ? 1
    : clamp(pressureAlphaScale * opacityJitterScale * fadeScale * drySkipAtten, 0.04, 1);

  const staticAngleRad = ((sp.angle || 0) * Math.PI) / 180;
  const isFixedNib = sp.nibAngleMode === 'fixedAngle';
  const jitterAngleRad =
    !isFixedNib && sp.angleJitter > 0.005 ? (nextRand(session) * 2 - 1) * Math.PI * sp.angleJitter : 0;
  const tiltAzimuthOffset =
    !isFixedNib && tiltAngleAmt > 0.01 && tiltMag > 0.04 ? (session.tiltAzimuthRad ?? 0) * tiltAngleAmt : 0;
  const roundness = clamp(sp.roundness ?? 1, 0.15, 1);
  const scatterOffset =
    sp.scatter > 0.005 ? (nextRand(session) * 2 - 1) * stampR * 2.4 * sp.scatter : 0;

  const tipCanvas = sp.tipImageDataUrl
    ? getTintedCustomTipCanvas(sp.tipImageDataUrl, activeHex)
    : sp.proceduralTipId
    ? getTintedProceduralTipCanvas(sp.proceduralTipId, activeHex)
    : null;

  const needsCpuScratch = Boolean(
    typeof document !== 'undefined' && (elevationField || (useCpuColorBurn && shouldStampDual))
  );
  const needsGpuScratch = Boolean(
    typeof document !== 'undefined' &&
      !needsCpuScratch &&
      ((dualTipCanvas && shouldStampDual) || useGpuGrainPattern)
  );

  for (let i = 0; i < symPts.length; i++) {
    const pt = symPts[i];
    const segAngle = symAngles[i] ?? 0;
    const perpX = -Math.sin(segAngle);
    const perpY = Math.cos(segAngle);
    const sx = pt.x + perpX * scatterOffset;
    const sy = pt.y + perpY * scatterOffset;
    const totalAngle = isFixedNib
      ? staticAngleRad
      : (sp.followStrokeAngle ? segAngle : 0) + staticAngleRad + jitterAngleRad + tiltAzimuthOffset;

    expandBoundsForPoint(session, sx, sy, stampR + 8);

    if (needsCpuScratch || needsGpuScratch) {
      const SCRATCH_CAP = 200;
      const dim = Math.max(8, Math.min(SCRATCH_CAP, Math.ceil(stampR * 2.25) + 4));
      let scratch: HTMLCanvasElement;
      let sctx: CanvasRenderingContext2D | null;
      if (needsCpuScratch) {
        if (!shaderGrainScratchCanvas) {
          shaderGrainScratchCanvas = document.createElement('canvas');
          shaderGrainScratchCanvas.width = SCRATCH_CAP;
          shaderGrainScratchCanvas.height = SCRATCH_CAP;
        }
        scratch = shaderGrainScratchCanvas;
        sctx = scratch.getContext('2d', { willReadFrequently: true });
      } else {
        if (!shaderGpuScratchCanvas) {
          shaderGpuScratchCanvas = document.createElement('canvas');
          shaderGpuScratchCanvas.width = SCRATCH_CAP;
          shaderGpuScratchCanvas.height = SCRATCH_CAP;
        }
        scratch = shaderGpuScratchCanvas;
        sctx = scratch.getContext('2d');
      }

      if (sctx) {
        const half = dim * 0.5;
        sctx.clearRect(0, 0, dim, dim);

        sctx.save();
        sctx.translate(half, half);
        sctx.rotate(totalAngle);
        if (roundness < 0.995) sctx.scale(1, roundness);
        sctx.globalCompositeOperation = 'source-over';
        if (tipCanvas) {
          const aspect = tipCanvas.height / Math.max(1, tipCanvas.width);
          const drawW = Math.min(dim - 2, stampR * 2);
          const drawH = drawW * aspect;
          sctx.drawImage(tipCanvas, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        } else {
          drawProceduralShaderTip(
            sctx,
            sp.tipShape === 'custom' ? 'round' : sp.tipShape,
            Math.min(stampR, half - 1),
            clamp(sp.hardness ?? 0.82, 0, 1),
            0,
            grainScale,
            rgb,
            session
          );
        }
        sctx.restore();

        if (dualTipCanvas && shouldStampDual) {
          const dualR = Math.min(half - 1, stampR * dualScale);
          const dualJitterX = (nextRand(session) * 2 - 1) * stampR * 0.85 * dualScatter;
          const dualJitterY = (nextRand(session) * 2 - 1) * stampR * 0.85 * dualScatter;
          const dualAng = totalAngle + (nextRand(session) * 2 - 1) * Math.PI * 0.5 * dualScatter;
          const daspect = dualTipCanvas.height / Math.max(1, dualTipCanvas.width);

          if (!useCpuColorBurn) {
            sctx.save();
            sctx.globalCompositeOperation =
              dualCombineMode === 'subtract' ? 'destination-out' : 'destination-in';
            if (dualCombineMode === 'subtract') {
              sctx.globalAlpha = 0.85;
            }
            sctx.translate(half + dualJitterX, half + dualJitterY);
            sctx.rotate(dualAng);
            sctx.drawImage(dualTipCanvas, -dualR, -dualR * daspect, dualR * 2, dualR * 2 * daspect);
            sctx.restore();
          } else {
            if (!dualTipScratchCanvas) {
              dualTipScratchCanvas = document.createElement('canvas');
              dualTipScratchCanvas.width = SCRATCH_CAP;
              dualTipScratchCanvas.height = SCRATCH_CAP;
            }
            const dctx = dualTipScratchCanvas.getContext('2d', { willReadFrequently: true });
            if (dctx) {
              dctx.clearRect(0, 0, dim, dim);
              dctx.save();
              dctx.translate(half + dualJitterX, half + dualJitterY);
              dctx.rotate(dualAng);
              dctx.drawImage(dualTipCanvas, -dualR, -dualR * daspect, dualR * 2, dualR * 2 * daspect);
              dctx.restore();

              const pImg = sctx.getImageData(0, 0, dim, dim);
              const dImg = dctx.getImageData(0, 0, dim, dim);
              const pd = pImg.data;
              const dd = dImg.data;
              for (let pIdx = 3; pIdx < pd.length; pIdx += 4) {
                const pa = pd[pIdx];
                if (pa === 0) continue;
                const a1 = pa / 255;
                const a2 = dd[pIdx] / 255;
                const combined = a2 <= 0.01 ? 0 : Math.max(0, 1 - (1 - a1) / Math.max(0.08, a2)) * a2;
                pd[pIdx] = Math.round(clamp(combined, 0, 1) * 255);
              }
              sctx.putImageData(pImg, 0, 0);
            }
          }
        }

        if (needsCpuScratch && elevationField && useCpuTooth) {
          const img = sctx.getImageData(0, 0, dim, dim);
          const d = img.data;
          const field = elevationField.data;
          const fSize = elevationField.size;
          const fMask = fSize - 1;
          const isPow2 = (fSize & fMask) === 0;

          const basePeriod =
            grainZoomMode === 'followSize'
              ? Math.max(24, stampR * 3.8)
              : Math.max(48, 256 / grainScale);
          const texelsPerPx = fSize / basePeriod;

          const jitterU = session.grainOffsetX * grainOffsetJitter * fSize;
          const jitterV = session.grainOffsetY * grainOffsetJitter * fSize;

          const dragFactor = grainMode === 'moving' ? grainMovement : 1;
          const originX = grainMode === 'moving' ? sx * dragFactor : sx;
          const originY = grainMode === 'moving' ? sy * dragFactor : sy;

          const rotGrain = grainMode === 'moving' && grainFollowAngle;
          const cosG = rotGrain ? Math.cos(-segAngle) : 1;
          const sinG = rotGrain ? Math.sin(-segAngle) : 0;

          const activeDepth = clamp(
            grainDepthMin + (effectiveGrainDepth - grainDepthMin) * (1 - safePressure * 0.42 + velDryBreak * velNorm * 0.42),
            0,
            1
          );
          const dryThreshold = clamp(1 - safePressure * 1.12 + velDryBreak * velNorm * 0.58, -0.08, 0.94);
          const softHalf = Math.max(0.03, toothSoftness * 0.45);
          const wetBlend = smoothstepRange(0.32, 0.85, wetness);

          for (let py = 0; py < dim; py++) {
            const ly = py - half;
            const rowOff = py * dim * 4;
            for (let px = 0; px < dim; px++) {
              const aIdx = rowOff + px * 4 + 3;
              const rawAlpha = d[aIdx];
              if (rawAlpha === 0) continue;

              const lx = px - half;
              const rx = rotGrain ? lx * cosG - ly * sinG : lx;
              const ry = rotGrain ? lx * sinG + ly * cosG : ly;

              const u = (originX + rx) * texelsPerPx + jitterU;
              const v = (originY + ry) * texelsPerPx + jitterV;
              let gx = Math.floor(u);
              let gy = Math.floor(v);
              if (isPow2) {
                gx &= fMask;
                gy &= fMask;
              } else {
                gx = ((gx % fSize) + fSize) % fSize;
                gy = ((gy % fSize) + fSize) % fSize;
              }

              let g = field[gy * fSize + gx];
              g = clamp((g - 0.5) * grainContrast + 0.5 + grainBrightness, 0, 1);

              const dryDeposit = smoothstepRange(dryThreshold - softHalf, dryThreshold + softHalf, g);
              const valleyPool = clamp(0.32 + (1 - g) * 0.85, 0.25, 1.15);
              const targetDeposit = dryDeposit * (1 - wetBlend) + valleyPool * wetBlend;

              const toothFactor = clamp(1 - activeDepth + activeDepth * targetDeposit, 0, 1);
              d[aIdx] = Math.round(rawAlpha * toothFactor);
            }
          }
          sctx.putImageData(img, 0, 0);
        } else if (useGpuGrainPattern && sp.grainTextureId) {
          let grainImg = grainPatternCache.get(sp.grainTextureId);
          if (!grainImg) {
            grainImg = getSeamlessGrainCanvas(sp.grainTextureId, 128);
            grainPatternCache.set(sp.grainTextureId, grainImg);
          }
          const dragFactor = grainMode === 'moving' ? grainMovement : 1;
          const offX = -(((sx * dragFactor + session.grainOffsetX * grainOffsetJitter * 128) % 128) + 128) % 128;
          const offY = -(((sy * dragFactor + session.grainOffsetY * grainOffsetJitter * 128) % 128) + 128) % 128;
          const grainAlpha = clamp(
            grainDepthMin + (effectiveGrainDepth - grainDepthMin) * (0.95 - safePressure * 0.45 + velDryBreak * velNorm * 0.4),
            0.05,
            0.78
          );
          const pat = sctx.createPattern(grainImg, 'repeat');
          if (pat) {
            sctx.save();
            sctx.globalCompositeOperation = 'destination-out';
            sctx.globalAlpha = grainAlpha;
            sctx.translate(offX, offY);
            sctx.fillStyle = pat;
            sctx.fillRect(-offX, -offY, dim, dim);
            sctx.restore();
          }
        }

        ctx.save();
        ctx.globalAlpha *= finalAlpha;
        ctx.drawImage(scratch, 0, 0, dim, dim, sx - half, sy - half, dim, dim);
        ctx.restore();
        continue;
      }
    }

    ctx.save();
    ctx.globalAlpha *= finalAlpha;
    ctx.translate(sx, sy);
    ctx.rotate(totalAngle);
    if (roundness < 0.995) {
      ctx.scale(1, roundness);
    }

    if (tipCanvas) {
      const drawW = stampR * 2;
      const aspect = tipCanvas.height / Math.max(1, tipCanvas.width);
      const drawH = drawW * aspect;
      ctx.drawImage(tipCanvas, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    } else {
      drawProceduralShaderTip(
        ctx,
        sp.tipShape === 'custom' ? 'round' : sp.tipShape,
        stampR,
        clamp(sp.hardness ?? 0.82, 0, 1),
        grainDepth,
        grainScale,
        rgb,
        session
      );
    }
    ctx.restore();
  }
}


