import { PaperTextureMode } from '../types/studio';
import { hexToRgb } from './color';
import {
  PAPER_ASSET_MANIFEST,
  getExternalPaperHeightmap,
  subscribePaperHeightmapLoaded,
} from '../assets/textures/paperManifest';

export const PAPER_TILE_SIZE = 256;
export const PAPER_DOCUMENT_TILE_SCALE = 0.85;
export const PAPER_DOCUMENT_REPEAT_PX = PAPER_TILE_SIZE * PAPER_DOCUMENT_TILE_SCALE;

const tileCache = new Map<PaperTextureMode, HTMLCanvasElement>();
const reliefTileCache = new Map<PaperTextureMode, HTMLCanvasElement>();
const heightfieldCache = new Map<PaperTextureMode, Float32Array>();
const patternCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<PaperTextureMode, { tile: HTMLCanvasElement; pattern: CanvasPattern }>
>();
const reliefPatternCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<PaperTextureMode, { tile: HTMLCanvasElement; pattern: CanvasPattern }>
>();
let cachedPatternMatrix: DOMMatrix | null = null;

// Global active canvas paper state bridged into brushEngine for "Use Canvas Paper as Brush Grain"
let activeCanvasPaperMode: PaperTextureMode = 'smooth';
let activeCanvasPaperAsBrushGrain = false;

export function setGlobalCanvasPaperState(mode: PaperTextureMode, useAsBrushGrain: boolean): void {
  activeCanvasPaperMode = mode;
  activeCanvasPaperAsBrushGrain = useAsBrushGrain;
}

export function getGlobalCanvasPaperState(): {
  mode: PaperTextureMode;
  useAsBrushGrain: boolean;
} {
  return {
    mode: activeCanvasPaperMode,
    useAsBrushGrain: activeCanvasPaperAsBrushGrain,
  };
}

// Automatically invalidate cached tiles when a local CC0 heightmap finishes loading
subscribePaperHeightmapLoaded((mode) => {
  tileCache.delete(mode);
  reliefTileCache.delete(mode);
  heightfieldCache.delete(mode);
});

function hash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) * (1 / 4294967295);
}

/** Fast power-of-2 seamless value noise using bitwise wrap instead of modulo */
function valueNoisePow2(x: number, y: number, period: number): number {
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

  const a = hash2d(x0, y0);
  const b = hash2d(x1, y0);
  const c = hash2d(x0, y1);
  const d = hash2d(x1, y1);

  const top = a + (b - a) * u;
  const bot = c + (d - c) * u;
  return top + (bot - top) * v;
}

/**
 * Generates or returns the cached normalized 0..1 elevation heightfield
 * (0.0 = deep paper valley, 1.0 = high paper peak) for any PaperTextureMode.
 * Uses any loaded CC0 external heightmap from `paperManifest.ts` first, and
 * falls back cleanly to multi-octave fiber procedural synthesis.
 */
export function getPaperHeightfield(mode: PaperTextureMode): Float32Array {
  const external = getExternalPaperHeightmap(mode);
  if (external && external.length === PAPER_TILE_SIZE * PAPER_TILE_SIZE) {
    return external;
  }

  const cached = heightfieldCache.get(mode);
  if (cached) return cached;

  if (external && external.length > 0) {
    const srcSide = Math.round(Math.sqrt(external.length));
    if (srcSide > 1 && srcSide * srcSide === external.length) {
      const resampled = new Float32Array(PAPER_TILE_SIZE * PAPER_TILE_SIZE);
      const scale = srcSide / PAPER_TILE_SIZE;
      for (let y = 0; y < PAPER_TILE_SIZE; y++) {
        const sy = y * scale;
        const y0 = Math.floor(sy) % srcSide;
        const y1 = (y0 + 1) % srcSide;
        const fy = sy - Math.floor(sy);
        const row0 = y0 * srcSide;
        const row1 = y1 * srcSide;
        const dstRow = y * PAPER_TILE_SIZE;
        for (let x = 0; x < PAPER_TILE_SIZE; x++) {
          const sx = x * scale;
          const x0 = Math.floor(sx) % srcSide;
          const x1 = (x0 + 1) % srcSide;
          const fx = sx - Math.floor(sx);
          const top = external[row0 + x0] + (external[row0 + x1] - external[row0 + x0]) * fx;
          const bot = external[row1 + x0] + (external[row1 + x1] - external[row1 + x0]) * fx;
          resampled[dstRow + x] = top + (bot - top) * fy;
        }
      }
      heightfieldCache.set(mode, resampled);
      return resampled;
    }
  }

  const size = PAPER_TILE_SIZE;
  const field = new Float32Array(size * size);

  if (mode === 'smooth') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const fine = valueNoisePow2(x * 0.25, y * 0.25, 64);
        const micro = hash2d(x, y);
        field[row + x] = 0.72 + (fine - 0.5) * 0.14 + (micro - 0.5) * 0.08;
      }
    }
  } else if (mode === 'hot-press') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const rag = valueNoisePow2(x * 0.0625, y * 0.0625, 16);
        const fine = valueNoisePow2(x * 0.125, y * 0.125, 32);
        const fiber = valueNoisePow2(x * 0.25, y * 0.25, 64);
        const micro = hash2d(x, y);
        field[row + x] = rag * 0.25 + fine * 0.35 + fiber * 0.25 + micro * 0.15;
      }
    }
  } else if (mode === 'cold-press') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const macro = valueNoisePow2(x * 0.03125, y * 0.03125, 8);
        const coarse = valueNoisePow2(x * 0.0625, y * 0.0625, 16);
        const medium = valueNoisePow2(x * 0.125, y * 0.125, 32);
        const fine = valueNoisePow2(x * 0.25, y * 0.25, 64);
        const fiberA = valueNoisePow2(x * 0.0625 + y * 0.03125, y * 0.25, 64);
        const micro = hash2d(x, y);
        field[row + x] =
          macro * 0.2 + coarse * 0.3 + medium * 0.22 + fine * 0.13 + fiberA * 0.09 + micro * 0.06;
      }
    }
  } else if (mode === 'rough-watercolor') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const macro = valueNoisePow2(x * 0.03125, y * 0.03125, 8);
        const coarse = valueNoisePow2(x * 0.0625, y * 0.0625, 16);
        const medium = valueNoisePow2(x * 0.125, y * 0.125, 32);
        const fine = valueNoisePow2(x * 0.25, y * 0.25, 64);
        const micro = hash2d(x, y);
        const raw = macro * 0.32 + coarse * 0.33 + medium * 0.2 + fine * 0.1 + micro * 0.05;
        // Sculpted deep valleys via S-curve
        field[row + x] = raw * raw * (3 - 2 * raw);
      }
    }
  } else if (mode === 'sketch') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      const laid = Math.sin((y / size) * Math.PI * 64) * 0.035;
      for (let x = 0; x < size; x++) {
        const med = valueNoisePow2(x * 0.125, y * 0.125, 32);
        const fine = valueNoisePow2(x * 0.25, y * 0.25, 64);
        const micro = hash2d(x, y);
        field[row + x] = Math.max(0, Math.min(1, med * 0.4 + fine * 0.38 + micro * 0.22 + laid));
      }
    }
  } else if (mode === 'laid-charcoal') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      // Classic laid paper horizontal ribs (high frequency) + slight fiber wobble
      const rib = 0.5 + 0.5 * Math.sin((y / size) * Math.PI * 2 * 44);
      const ribSharp = Math.pow(rib, 0.72);
      for (let x = 0; x < size; x++) {
        // Subtle vertical chain lines spaced periodically across tile
        const chainPhase = Math.sin((x / size) * Math.PI * 2 * 8);
        const chain = chainPhase > 0.9 ? (chainPhase - 0.9) * 1.8 : 0;
        const rag = valueNoisePow2(x * 0.0625, y * 0.0625, 16);
        const tooth = valueNoisePow2(x * 0.25, y * 0.25, 64);
        const micro = hash2d(x, y);
        const h = ribSharp * 0.42 + rag * 0.22 + tooth * 0.22 + micro * 0.14 - chain * 0.18;
        field[row + x] = Math.max(0, Math.min(1, h));
      }
    }
  } else if (mode === 'canvas-weave') {
    const period = 8;
    for (let y = 0; y < size; y++) {
      const row = y * size;
      const wy = (y & 7) / period;
      const weft = Math.sin(wy * Math.PI);
      const cy = y >> 3;
      for (let x = 0; x < size; x++) {
        const wx = (x & 7) / period;
        const warp = Math.sin(wx * Math.PI);
        const checker = (((x >> 3) + cy) & 1) === 0;
        const thread = checker ? warp * 0.76 + weft * 0.24 : weft * 0.76 + warp * 0.24;
        const slub = (valueNoisePow2(x * 0.0625, y * 0.0625, 16) - 0.5) * 0.18;
        const fiber = (valueNoisePow2(x * 0.25, y * 0.25, 64) - 0.5) * 0.1;
        const micro = (hash2d(x, y) - 0.5) * 0.08;
        field[row + x] = Math.max(0, Math.min(1, 0.14 + thread * 0.78 + slub + fiber + micro));
      }
    }
  }

  // Normalize contrast gently so every heightmap spans cleanly from valleys (0) to peaks (1)
  if (mode !== 'smooth') {
    let minV = 1;
    let maxV = 0;
    for (let i = 0; i < field.length; i++) {
      if (field[i] < minV) minV = field[i];
      if (field[i] > maxV) maxV = field[i];
    }
    const span = maxV - minV;
    if (span > 0.05) {
      for (let i = 0; i < field.length; i++) {
        field[i] = (field[i] - minV) / span;
      }
    }
  }

  heightfieldCache.set(mode, field);
  return field;
}

/**
 * Derives a real-time Sobel normal-map directional raking-light relief tile
 * directly from a normalized 0..1 heightmap (periodic wrap along tile edges).
 * Light vector points from top-left (-0.55, -0.62, 0.56) for tactile tooth embossing.
 */
export function computeSobelReliefTile(
  heightField: Float32Array,
  size: number,
  slopeStrength = 1.4
): HTMLCanvasElement {
  const mask = size - 1;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Normalized top-left studio raking light
  const lx = -0.54;
  const ly = -0.62;
  const lz = 0.57;

  for (let y = 0; y < size; y++) {
    const ym1 = ((y - 1) & mask) * size;
    const y0 = y * size;
    const yp1 = ((y + 1) & mask) * size;
    for (let x = 0; x < size; x++) {
      const xm1 = (x - 1) & mask;
      const xp1 = (x + 1) & mask;

      // 3x3 Sobel kernel with seamless toroidal wrap
      const tl = heightField[ym1 + xm1];
      const tc = heightField[ym1 + x];
      const tr = heightField[ym1 + xp1];
      const ml = heightField[y0 + xm1];
      const mr = heightField[y0 + xp1];
      const bl = heightField[yp1 + xm1];
      const bc = heightField[yp1 + x];
      const br = heightField[yp1 + xp1];

      const gx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * slopeStrength;
      const gy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * slopeStrength;

      // Surface normal (-gx, -gy, 1) normalized
      const invLen = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      const nx = -gx * invLen;
      const ny = -gy * invLen;
      const nz = invLen;

      // Lambertian shading centered at 128 neutral gray for clean `soft-light` / `overlay`
      const ndotl = nx * lx + ny * ly + nz * lz;
      const ambientOffset = (ndotl - lz) * 145;
      const hBias = (heightField[y0 + x] - 0.5) * 34;
      const lum = Math.max(24, Math.min(248, Math.round(128 + ambientOffset + hBias)));

      const idx = (y0 + x) * 4;
      d[idx] = lum;
      d[idx + 1] = lum;
      d[idx + 2] = lum;
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Generates and caches a seamless 256×256 light-neutral albedo tile (`multiply`
 * on light paper) plus a companion Sobel normal-map relief tile (`soft-light`).
 */
function ensurePaperTiles(mode: PaperTextureMode): {
  baseTile: HTMLCanvasElement;
  reliefTile: HTMLCanvasElement;
} | null {
  if (mode === 'smooth') return null;
  const cachedBase = tileCache.get(mode);
  const cachedRelief = reliefTileCache.get(mode);
  if (cachedBase && cachedRelief) {
    return { baseTile: cachedBase, reliefTile: cachedRelief };
  }

  const size = PAPER_TILE_SIZE;
  const heightField = getPaperHeightfield(mode);
  const meta = PAPER_ASSET_MANIFEST[mode];

  const baseTile = document.createElement('canvas');
  baseTile.width = size;
  baseTile.height = size;
  const bctx = baseTile.getContext('2d');
  if (!bctx) return null;

  const baseImg = bctx.createImageData(size, size);
  const bData = baseImg.data;
  const depthScale =
    mode === 'rough-watercolor'
      ? 52
      : mode === 'canvas-weave'
      ? 42
      : mode === 'laid-charcoal'
      ? 38
      : mode === 'cold-press'
      ? 36
      : 22;

  for (let i = 0; i < size * size; i++) {
    const h = heightField[i];
    const lum = Math.max(158, Math.min(255, Math.round(236 + (h - 0.5) * depthScale)));
    const idx = i * 4;
    bData[idx] = lum;
    bData[idx + 1] = lum > 152 ? lum - 1 : 151;
    bData[idx + 2] = lum > 150 ? lum - 3 : 147;
    bData[idx + 3] = 255;
  }
  bctx.putImageData(baseImg, 0, 0);

  const reliefTile = computeSobelReliefTile(heightField, size, meta.reliefStrength);

  tileCache.set(mode, baseTile);
  reliefTileCache.set(mode, reliefTile);
  return { baseTile, reliefTile };
}

export function getPaperTextureTile(mode: PaperTextureMode): HTMLCanvasElement | null {
  return ensurePaperTiles(mode)?.baseTile ?? null;
}

export function getPaperTextureTiles(mode: PaperTextureMode): {
  baseTile: HTMLCanvasElement;
  reliefTile: HTMLCanvasElement;
} | null {
  return ensurePaperTiles(mode);
}

const lastPatternScaleMap = new WeakMap<CanvasPattern, number>();

function applyPatternScale(pattern: CanvasPattern, scale: number): void {
  if (typeof DOMMatrix === 'undefined' || !pattern.setTransform) return;
  if (lastPatternScaleMap.get(pattern) === scale) return;
  if (!cachedPatternMatrix) {
    cachedPatternMatrix = new DOMMatrix();
  }
  cachedPatternMatrix.a = scale;
  cachedPatternMatrix.b = 0;
  cachedPatternMatrix.c = 0;
  cachedPatternMatrix.d = scale;
  cachedPatternMatrix.e = 0;
  cachedPatternMatrix.f = 0;
  pattern.setTransform(cachedPatternMatrix);
  lastPatternScaleMap.set(pattern, scale);
}

function getCachedPattern(
  ctx: CanvasRenderingContext2D,
  cache: WeakMap<
    CanvasRenderingContext2D,
    Map<PaperTextureMode, { tile: HTMLCanvasElement; pattern: CanvasPattern }>
  >,
  mode: PaperTextureMode,
  tile: HTMLCanvasElement
): CanvasPattern | null {
  let ctxMap = cache.get(ctx);
  if (!ctxMap) {
    ctxMap = new Map<PaperTextureMode, { tile: HTMLCanvasElement; pattern: CanvasPattern }>();
    cache.set(ctx, ctxMap);
  }
  const existing = ctxMap.get(mode);
  if (existing && existing.tile === tile) {
    return existing.pattern;
  }
  const created = ctx.createPattern(tile, 'repeat');
  if (!created) return null;
  ctxMap.set(mode, { tile, pattern: created });
  return created;
}

export function isDarkPaperHex(bg: string): boolean {
  if (!bg.startsWith('#')) return false;
  const { r, g, b } = hexToRgb(bg);
  return (r * 299 + g * 587 + b * 114) / 1000 < 95;
}

/**
 * Draws the seamless paper albedo tile beneath artwork layers.
 */
export function drawPaperTextureOverlay(
  ctx: CanvasRenderingContext2D,
  mode: PaperTextureMode,
  background: string,
  width: number,
  height: number,
  strength = 0.72,
  tileScale = 1
): void {
  if (mode === 'smooth' || background === 'transparent' || strength <= 0.005) return;
  const tiles = ensurePaperTiles(mode);
  if (!tiles) return;

  const pattern = getCachedPattern(ctx, patternCache, mode, tiles.baseTile);
  if (!pattern) return;

  const dark = isDarkPaperHex(background);
  ctx.save();
  ctx.globalCompositeOperation = dark ? 'soft-light' : 'multiply';
  ctx.globalAlpha = dark ? Math.min(0.5, strength * 0.58) : Math.min(1, strength);
  applyPatternScale(pattern, tileScale);
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Optional standalone Sobel normal-map Surface Relief Overlay drawn on top of
 * artwork layers (independently toggleable for both screen and export).
 */
export function drawSurfaceReliefOverlay(
  ctx: CanvasRenderingContext2D,
  mode: PaperTextureMode,
  background: string,
  width: number,
  height: number,
  intensity = 0.55,
  tileScale = 1
): void {
  if (mode === 'smooth' || background === 'transparent' || intensity <= 0.005) return;
  const tiles = ensurePaperTiles(mode);
  if (!tiles) return;

  const reliefPattern = getCachedPattern(ctx, reliefPatternCache, mode, tiles.reliefTile);
  if (!reliefPattern) return;

  const dark = isDarkPaperHex(background);
  applyPatternScale(reliefPattern, tileScale);
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = Math.min(dark ? 0.5 : 0.72, Math.max(0, intensity));
  ctx.fillStyle = reliefPattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Dual-pass top paper tooth overlay drawn ABOVE artwork layers so paint washes
 * interact with valleys (`multiply` + `color-burn`) and peak highlights
 * (`soft-light` Sobel normal-map relief).
 */
export function drawWatercolorPaperTopPass(
  ctx: CanvasRenderingContext2D,
  mode: PaperTextureMode,
  background: string,
  width: number,
  height: number,
  grainStrength = 0.75,
  tileScale = 1,
  skipHeavyBlendPasses = false,
  reliefIntensityOverride?: number
): void {
  if (mode === 'smooth' || background === 'transparent' || grainStrength <= 0.005) return;
  const tiles = ensurePaperTiles(mode);
  if (!tiles) return;

  const basePattern = getCachedPattern(ctx, patternCache, mode, tiles.baseTile);
  const wantRelief =
    !skipHeavyBlendPasses && (reliefIntensityOverride === undefined || reliefIntensityOverride > 0.005);
  const reliefPattern = wantRelief
    ? getCachedPattern(ctx, reliefPatternCache, mode, tiles.reliefTile)
    : null;
  if (!basePattern) return;

  const dark = isDarkPaperHex(background);
  const clampedStrength = Math.max(0, Math.min(1.4, grainStrength));
  const isWatercolorRag =
    mode === 'cold-press' || mode === 'rough-watercolor' || mode === 'hot-press';

  applyPatternScale(basePattern, tileScale);

  // Pass 1: Valley depth pass
  ctx.save();
  ctx.globalCompositeOperation = dark && !skipHeavyBlendPasses ? 'soft-light' : 'multiply';
  ctx.globalAlpha = dark
    ? Math.min(0.4, clampedStrength * 0.28)
    : Math.min(0.72, clampedStrength * (mode === 'rough-watercolor' ? 0.56 : 0.44));
  ctx.fillStyle = basePattern;
  ctx.fillRect(0, 0, width, height);

  if (!skipHeavyBlendPasses && !dark && isWatercolorRag && clampedStrength > 0.12) {
    ctx.globalCompositeOperation = 'color-burn';
    ctx.globalAlpha = Math.min(
      0.3,
      clampedStrength * (mode === 'rough-watercolor' ? 0.24 : mode === 'cold-press' ? 0.18 : 0.11)
    );
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();

  // Pass 2: Real-time Sobel normal-map directional raking-light relief
  if (reliefPattern) {
    applyPatternScale(reliefPattern, tileScale);
    const alpha =
      reliefIntensityOverride !== undefined
        ? Math.min(0.75, Math.max(0, reliefIntensityOverride))
        : Math.min(0.58, clampedStrength * (mode === 'rough-watercolor' ? 0.46 : 0.36));
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = alpha;
    ctx.fillStyle = reliefPattern;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
