import type {
  BrushShaderParams,
  MultiColorMode,
  MultiColorOrientation,
} from '../types/studio';
import { clamp, hexToRgb, RGB } from './color';
import { sampleKubelkaMunkPalette } from './kubelkaMunk';
import {
  ProceduralTipId,
  SeamlessGrainId,
  getProceduralTipCanvas,
  getSeamlessGrainCanvas,
} from './brushes';
import { getExternalBrushTipCanvas } from '../assets/textures/brushTipManifest';
import { get2dCtx, smoothstepRange } from './brushEngineTypes';

export const SCRATCH_CAP = 512;
const SCRATCH_TIERS = [64, 128, 256, 512] as const;
export interface GpuScratchEntry {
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

export function ensureTieredDabScratch(dim: number): GpuScratchEntry | null {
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

export function getGrainMaskPattern(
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
  const qContrast = Math.round(grainContrast * 10);
  const qBright = Math.round(grainBrightness * 10);
  const qSoft = Math.round(toothSoftness * 10);
  const qWet = Math.round(wetBlend * 6);
  const qDepth = Math.round(activeDepth * 8);
  const qThresh = Math.round(dryThreshold * 8);
  const key = `${grainId}|${qContrast}|${qBright}|${qSoft}|${qWet}|${qDepth}|${qThresh}`;

  let entry = grainMaskCache.get(key);
  if (entry) {
    // Refresh LRU order
    grainMaskCache.delete(key);
    grainMaskCache.set(key, entry);
  } else {
    const fSize = grainField.size;
    let reusableCanvas: HTMLCanvasElement | null = null;
    if (grainMaskCache.size >= 256) {
      const oldestKey = grainMaskCache.keys().next().value;
      if (oldestKey !== undefined) {
        const evicted = grainMaskCache.get(oldestKey);
        grainMaskCache.delete(oldestKey);
        if (evicted && evicted.canvas.width === fSize && evicted.canvas.height === fSize) {
          reusableCanvas = evicted.canvas;
        }
      }
    }
    const maskCanvas = reusableCanvas ?? document.createElement('canvas');
    if (maskCanvas.width !== fSize || maskCanvas.height !== fSize) {
      maskCanvas.width = fSize;
      maskCanvas.height = fSize;
    }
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
    const cVal = qContrast / 10;
    const bVal = qBright / 10;
    const softHalf = Math.max(0.03, (qSoft / 10) * 0.42);
    const tVal = qThresh / 8;
    const lowEdge = tVal - softHalf;
    const invSoftSpan = 1 / Math.max(0.001, 2 * softHalf);
    const wVal = qWet / 6;
    const dryWeight = 1 - wVal;
    const dVal = qDepth / 8;
    const baseDepth = 1 - dVal;
    const len = field.length;

    for (let i = 0; i < len; i++) {
      let g = (field[i] - 0.5) * cVal + 0.5 + bVal;
      g = g < 0 ? 0 : g > 1 ? 1 : g;
      let t = (g - lowEdge) * invSoftSpan;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const smoothDry = t * t * (3 - 2 * t);
      const dryDeposit = smoothDry * (0.18 + 0.82 * smoothDry);
      const valleyRaw = 1 - g;
      let valleyPool = 0.24 + valleyRaw * valleyRaw * 0.92;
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

export function getTintedProceduralTip(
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

export function getMultiColorProceduralTip(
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

export function getMultiColorCustomTip(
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

export function getMultiColorRadialTip(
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

export function getTintedCustomTip(dataUrl: string, hex: string): HTMLCanvasElement | null {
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

export function getGrainField(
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

export function getCustomGrainField(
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

export function drawRadialTip(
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

const radialTipCache = new Map<string, HTMLCanvasElement>();

/**
 * Returns a GPU-cached radial brush tip canvas so high-frequency dab strokes
 * blit via drawImage instead of allocating a CanvasGradient per dab.
 */
export function getCachedRadialTip(
  radius: number,
  hardness: number,
  hex: string,
  rgb: RGB
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || radius < 6 || radius > 160) return null;
  const hBucket = Math.round(clamp(hardness, 0, 1) * 20);
  const tier = radius <= 24 ? 64 : radius <= 64 ? 128 : 256;
  const key = `rad:${tier}:${hBucket}:${hex}`;
  const cached = radialTipCache.get(key);
  if (cached) {
    radialTipCache.delete(key);
    radialTipCache.set(key, cached);
    return cached;
  }
  const c = document.createElement('canvas');
  c.width = tier;
  c.height = tier;
  const ctx = get2dCtx(c, false);
  if (!ctx) return null;
  ctx.save();
  ctx.translate(tier * 0.5, tier * 0.5);
  drawRadialTip(ctx, tier * 0.5 - 1, hBucket / 20, rgb);
  ctx.restore();
  if (radialTipCache.size >= 128) {
    const oldest = radialTipCache.keys().next().value;
    if (oldest !== undefined) radialTipCache.delete(oldest);
  }
  radialTipCache.set(key, c);
  return c;
}

