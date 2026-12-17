import { PaperTextureMode } from '../types/studio';

const PAPER_TILE_SIZE = 256;

const tileCache = new Map<PaperTextureMode, HTMLCanvasElement>();
const reliefTileCache = new Map<PaperTextureMode, HTMLCanvasElement>();
const patternCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<PaperTextureMode, CanvasPattern>
>();
const reliefPatternCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<PaperTextureMode, CanvasPattern>
>();
let cachedPatternMatrix: DOMMatrix | null = null;

function hash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) * (1 / 4294967295);
}

/** Fast power-of-2 seamless value noise using bitwise wrap instead of modulo */
function valueNoisePow2(x: number, y: number, period: number): number {
  const xi = x | 0;
  const yi = y | 0;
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

let sharedHeightBuf: Float32Array | null = null;

/**
 * Generates and caches a seamless 256×256 light-neutral texture tile designed
 * to composite cleanly via `multiply` & `color-burn` on light paper, plus
 * a companion 50%-gray relief tile for crisp `soft-light` highlight tooth.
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
  const mask = size - 1;
  const baseTile = document.createElement('canvas');
  baseTile.width = size;
  baseTile.height = size;
  const bctx = baseTile.getContext('2d');

  const reliefTile = document.createElement('canvas');
  reliefTile.width = size;
  reliefTile.height = size;
  const rctx = reliefTile.getContext('2d');

  if (!bctx || !rctx) return null;

  if (!sharedHeightBuf) {
    sharedHeightBuf = new Float32Array(size * size);
  }
  const heightField = sharedHeightBuf;

  const baseImg = bctx.createImageData(size, size);
  const reliefImg = rctx.createImageData(size, size);
  const bData = baseImg.data;
  const rData = reliefImg.data;

  // Pass 1: Build seamless power-of-2 scalar heightfield once
  if (mode === 'hot-press') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      const y16 = y * 0.0625;
      const y8 = y * 0.125;
      const y4 = y * 0.25;
      for (let x = 0; x < size; x++) {
        const rag = valueNoisePow2(x * 0.0625, y16, 16);
        const fine = valueNoisePow2(x * 0.125, y8, 32);
        const fiber = valueNoisePow2(x * 0.25, y4, 64);
        const micro = hash2d(x, y);
        heightField[row + x] = rag * 0.25 + fine * 0.35 + fiber * 0.25 + micro * 0.15;
      }
    }
  } else if (mode === 'cold-press') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      const y32 = y * 0.03125;
      const y16 = y * 0.0625;
      const y8 = y * 0.125;
      const y4 = y * 0.25;
      for (let x = 0; x < size; x++) {
        const macro = valueNoisePow2(x * 0.03125, y32, 8);
        const coarse = valueNoisePow2(x * 0.0625, y16, 16);
        const medium = valueNoisePow2(x * 0.125, y8, 32);
        const fine = valueNoisePow2(x * 0.25, y4, 64);
        const micro = hash2d(x, y);
        heightField[row + x] =
          macro * 0.22 + coarse * 0.34 + medium * 0.24 + fine * 0.13 + micro * 0.07;
      }
    }
  } else if (mode === 'rough-watercolor') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      const y32 = y * 0.03125;
      const y16 = y * 0.0625;
      const y8 = y * 0.125;
      const y4 = y * 0.25;
      for (let x = 0; x < size; x++) {
        const macro = valueNoisePow2(x * 0.03125, y32, 8);
        const coarse = valueNoisePow2(x * 0.0625, y16, 16);
        const medium = valueNoisePow2(x * 0.125, y8, 32);
        const fine = valueNoisePow2(x * 0.25, y4, 64);
        const micro = hash2d(x, y);
        heightField[row + x] =
          macro * 0.32 + coarse * 0.34 + medium * 0.2 + fine * 0.09 + micro * 0.05;
      }
    }
  } else if (mode === 'sketch') {
    for (let y = 0; y < size; y++) {
      const row = y * size;
      const y4 = y * 0.25;
      const laid = Math.sin((y / size) * Math.PI * 64) * 3.5;
      for (let x = 0; x < size; x++) {
        const fine = hash2d(x, y);
        const med = valueNoisePow2(x * 0.25, y4, 64);
        const fiber = valueNoisePow2(x * 0.0625, y4, 64) * 10 - 5;
        const lum = 239 + (med - 0.5) * 26 + (fine - 0.5) * 18 + laid + fiber;
        const rel = 128 + (med - 0.5) * 38 + (fine - 0.5) * 22 + laid * 1.5;

        const v = lum < 150 ? 150 : lum > 255 ? 255 : (lum + 0.5) | 0;
        const idx = (row + x) * 4;
        bData[idx] = v;
        bData[idx + 1] = v > 148 ? v - 1 : 147;
        bData[idx + 2] = v > 146 ? v - 3 : 143;
        bData[idx + 3] = 255;

        const rv = rel < 30 ? 30 : rel > 245 ? 245 : (rel + 0.5) | 0;
        rData[idx] = rv;
        rData[idx + 1] = rv;
        rData[idx + 2] = rv;
        rData[idx + 3] = 255;
      }
    }
    bctx.putImageData(baseImg, 0, 0);
    rctx.putImageData(reliefImg, 0, 0);
    tileCache.set(mode, baseTile);
    reliefTileCache.set(mode, reliefTile);
    return { baseTile, reliefTile };
  } else if (mode === 'canvas-weave') {
    const period = 8;
    for (let y = 0; y < size; y++) {
      const row = y * size;
      const wy = (y & 7) / period;
      const weft = Math.sin(wy * Math.PI);
      const y16 = y * 0.0625;
      const cy = y >> 3;
      for (let x = 0; x < size; x++) {
        const wx = (x & 7) / period;
        const warp = Math.sin(wx * Math.PI);
        const checker = (((x >> 3) + cy) & 1) === 0;
        const thread = checker ? warp * 0.72 + weft * 0.28 : weft * 0.72 + warp * 0.28;
        const slub = valueNoisePow2(x * 0.0625, y16, 16) * 12 - 6;
        const micro = (hash2d(x, y) - 0.5) * 10;
        const lum = 224 + thread * 31 + slub + micro;
        const rel = 104 + thread * 54 + slub;

        const v = lum < 150 ? 150 : lum > 255 ? 255 : (lum + 0.5) | 0;
        const idx = (row + x) * 4;
        bData[idx] = v;
        bData[idx + 1] = v > 148 ? v - 1 : 147;
        bData[idx + 2] = v > 146 ? v - 3 : 143;
        bData[idx + 3] = 255;

        const rv = rel < 30 ? 30 : rel > 245 ? 245 : (rel + 0.5) | 0;
        rData[idx] = rv;
        rData[idx + 1] = rv;
        rData[idx + 2] = rv;
        rData[idx + 3] = 255;
      }
    }
    bctx.putImageData(baseImg, 0, 0);
    rctx.putImageData(reliefImg, 0, 0);
    tileCache.set(mode, baseTile);
    reliefTileCache.set(mode, reliefTile);
    return { baseTile, reliefTile };
  }

  // Pass 2: Compute raking directional emboss directly from neighboring cached heightfield samples
  const off = mode === 'rough-watercolor' ? 2 : 1;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    const nyRow = ((y + off) & mask) * size;
    for (let x = 0; x < size; x++) {
      const i = row + x;
      const nx = (x + off) & mask;
      const rawPit = heightField[i];
      const nextRaw = heightField[nyRow + nx];

      let lum = 248;
      let reliefLum = 128;
      if (mode === 'hot-press') {
        const emboss = (rawPit - nextRaw) * 26;
        lum = 243 + (rawPit - 0.5) * 18 + emboss;
        reliefLum = 128 + (rawPit - 0.5) * 32 + emboss * 1.4;
      } else if (mode === 'cold-press') {
        const emboss = (rawPit - nextRaw) * 62;
        lum = 234 + (rawPit - 0.5) * 38 + emboss;
        reliefLum = 128 + (rawPit - 0.5) * 56 + emboss * 1.65;
      } else {
        const pit = rawPit * rawPit * (3 - 2 * rawPit);
        const emboss = (rawPit - nextRaw) * 86;
        lum = 225 + (pit - 0.5) * 56 + emboss;
        reliefLum = 128 + (pit - 0.5) * 82 + emboss * 1.9;
      }

      const v = lum < 150 ? 150 : lum > 255 ? 255 : (lum + 0.5) | 0;
      const idx = i * 4;
      bData[idx] = v;
      bData[idx + 1] = v > 148 ? v - 1 : 147;
      bData[idx + 2] = v > 146 ? v - 3 : 143;
      bData[idx + 3] = 255;

      const rv = reliefLum < 30 ? 30 : reliefLum > 245 ? 245 : (reliefLum + 0.5) | 0;
      rData[idx] = rv;
      rData[idx + 1] = rv;
      rData[idx + 2] = rv;
      rData[idx + 3] = 255;
    }
  }

  bctx.putImageData(baseImg, 0, 0);
  rctx.putImageData(reliefImg, 0, 0);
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

function applyPatternScale(pattern: CanvasPattern, scale: number): void {
  if (typeof DOMMatrix === 'undefined' || !pattern.setTransform) return;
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
}

function getCachedPattern(
  ctx: CanvasRenderingContext2D,
  cache: WeakMap<CanvasRenderingContext2D, Map<PaperTextureMode, CanvasPattern>>,
  mode: PaperTextureMode,
  tile: HTMLCanvasElement
): CanvasPattern | null {
  let ctxMap = cache.get(ctx);
  if (!ctxMap) {
    ctxMap = new Map<PaperTextureMode, CanvasPattern>();
    cache.set(ctx, ctxMap);
  }
  let pattern = ctxMap.get(mode);
  if (!pattern) {
    const created = ctx.createPattern(tile, 'repeat');
    if (!created) return null;
    pattern = created;
    ctxMap.set(mode, pattern);
  }
  return pattern;
}

export function isDarkPaperHex(bg: string): boolean {
  if (!bg.startsWith('#') || bg.length < 7) return false;
  const r = parseInt(bg.slice(1, 3), 16);
  const g = parseInt(bg.slice(3, 5), 16);
  const b = parseInt(bg.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 95;
}

/**
 * Draws the seamless paper texture tile across the target rectangle.
 * `strength` controls opacity (0..1); automatically picks `multiply` on light
 * paper and `soft-light` on dark paper so grain stays crisp without muddying darks.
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
 * Procreate / DrifterStudio-style dual-pass top paper texture overlay drawn ABOVE
 * artwork layers so every paint wash underneath interacts with the paper grain:
 *  1) Valley depth pass (`multiply` + subtle `color-burn` on watercolor papers)
 *  2) Paper tooth relief pass (`soft-light`) for tactile highlights on paper peaks
 * When `skipHeavyBlendPasses` is true (during interactive Canvas2D strokes/gestures),
 * only the hardware-fast `multiply` pass runs; full dual-pass renders automatically on lift.
 */
export function drawWatercolorPaperTopPass(
  ctx: CanvasRenderingContext2D,
  mode: PaperTextureMode,
  background: string,
  width: number,
  height: number,
  grainStrength = 0.75,
  tileScale = 1,
  skipHeavyBlendPasses = false
): void {
  if (mode === 'smooth' || background === 'transparent' || grainStrength <= 0.005) return;
  const tiles = ensurePaperTiles(mode);
  if (!tiles) return;

  const basePattern = getCachedPattern(ctx, patternCache, mode, tiles.baseTile);
  const reliefPattern = skipHeavyBlendPasses
    ? null
    : getCachedPattern(ctx, reliefPatternCache, mode, tiles.reliefTile);
  if (!basePattern) return;

  const dark = isDarkPaperHex(background);
  const clampedStrength = Math.max(0, Math.min(1.4, grainStrength));
  const isWatercolorRag =
    mode === 'cold-press' || mode === 'rough-watercolor' || mode === 'hot-press';

  applyPatternScale(basePattern, tileScale);

  // Pass 1: Multiply + subtle Color Burn tooth pass so paint darkens into valleys
  ctx.save();
  ctx.globalCompositeOperation = dark && !skipHeavyBlendPasses ? 'soft-light' : 'multiply';
  ctx.globalAlpha = dark
    ? Math.min(0.4, clampedStrength * 0.28)
    : Math.min(0.72, clampedStrength * (mode === 'rough-watercolor' ? 0.56 : 0.46));
  ctx.fillStyle = basePattern;
  ctx.fillRect(0, 0, width, height);

  if (!skipHeavyBlendPasses && !dark && isWatercolorRag && clampedStrength > 0.12) {
    ctx.globalCompositeOperation = 'color-burn';
    ctx.globalAlpha = Math.min(
      0.32,
      clampedStrength * (mode === 'rough-watercolor' ? 0.26 : mode === 'cold-press' ? 0.2 : 0.12)
    );
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();

  // Pass 2: Soft-light paper peak highlights so washes keep crisp tactile grain
  if (reliefPattern) {
    applyPatternScale(reliefPattern, tileScale);
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = Math.min(
      0.58,
      clampedStrength * (mode === 'rough-watercolor' ? 0.44 : 0.34)
    );
    ctx.fillStyle = reliefPattern;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}
