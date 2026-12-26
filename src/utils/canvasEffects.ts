import { DirtyRect } from '../types/studio';
import { clamp, hsvToRgb, rgbToHsv } from './color';

export type CanvasPixelEffect =
  | { kind: 'invert' }
  | { kind: 'darken'; amount: number } // 0.05..0.6
  | { kind: 'lighten'; amount: number } // 0.05..0.6
  | { kind: 'adjust'; brightness: number; contrast: number; saturation: number; hue: number }
  | { kind: 'grayscale' }
  | { kind: 'sepia' }
  | { kind: 'gradient-map'; stops: string[]; intensity: number } // 0..1 luminance gradient remapping
  | { kind: 'blur'; radius: number } // 1..28 studio units
  | { kind: 'relief-hq'; depth: number; lightAngle: number; gloss: number } // 3D puffy embossed relief
  | { kind: 'oil-paint'; radius: number; intensity: number } // Kuwahara painterly oil impasto
  | { kind: 'oil-varnish'; warmth: number; canvasGrain: number; impasto: number } // Gallery linen, impasto light & warm dammar varnish
  | { kind: 'sketchbook-paper'; paperTooth: number; fluffyEdge: number; warmth: number }; // Fluffy pencil paper tooth, dust edge softness & warm sketchbook tone

// Reusable pooled scratch canvas & typed buffers for zero-churn filter previews
let effectWorkCanvas: HTMLCanvasElement | null = null;
function getPooledEffectWorkCanvas(w: number, h: number): HTMLCanvasElement {
  if (!effectWorkCanvas) {
    effectWorkCanvas = document.createElement('canvas');
  }
  if (effectWorkCanvas.width !== w || effectWorkCanvas.height !== h) {
    effectWorkCanvas.width = w;
    effectWorkCanvas.height = h;
  }
  return effectWorkCanvas;
}

let blurFloatCap = 0;
let blurFloatBufA = new Float32Array(0);
let blurFloatBufB = new Float32Array(0);
function ensureBlurFloatBuffers(len: number): void {
  if (len <= blurFloatCap) return;
  blurFloatCap = len;
  blurFloatBufA = new Float32Array(len);
  blurFloatBufB = new Float32Array(len);
}

let reliefCap = 0;
let reliefHeightA = new Float32Array(0);
let reliefHeightB = new Float32Array(0);
function ensureReliefBuffers(pxCount: number): void {
  if (pxCount <= reliefCap) return;
  reliefCap = pxCount;
  reliefHeightA = new Float32Array(pxCount);
  reliefHeightB = new Float32Array(pxCount);
}

let oilOutCap = 0;
let oilOutBuf = new Uint8ClampedArray(0);
let oilSatCap = 0;
let oilSatR = new Float64Array(0);
let oilSatG = new Float64Array(0);
let oilSatB = new Float64Array(0);
let oilSatL = new Float64Array(0);
let oilSatL2 = new Float64Array(0);
let oilSatW = new Float64Array(0);
function ensureOilBuffers(dataLen: number, satLen: number): void {
  if (dataLen > oilOutCap) {
    oilOutCap = dataLen;
    oilOutBuf = new Uint8ClampedArray(dataLen);
  }
  if (satLen > oilSatCap) {
    oilSatCap = satLen;
    oilSatR = new Float64Array(satLen);
    oilSatG = new Float64Array(satLen);
    oilSatB = new Float64Array(satLen);
    oilSatL = new Float64Array(satLen);
    oilSatL2 = new Float64Array(satLen);
    oilSatW = new Float64Array(satLen);
  }
}

/**
 * Checks whether an ImageData buffer contains any non-transparent pixels.
 */
export function hasVisiblePixels(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 0) return true;
  }
  return false;
}

/**
 * Separable O(W*H) sliding-window box blur on premultiplied RGBA buffers.
 * Running 3 passes produces a true Gaussian blur with zero dependency on `ctx.filter`
 * (which fails silently on several mobile WebViews and Safari builds) and zero dark halos
 * around transparent strokes.
 */
function boxBlurHorizontal(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  radius: number
): void {
  const diam = radius * 2 + 1;
  const inv = 1 / diam;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumA = 0;

    // Prime sliding window at x = 0 (clamped at border)
    const firstR = src[rowOff];
    const firstG = src[rowOff + 1];
    const firstB = src[rowOff + 2];
    const firstA = src[rowOff + 3];
    sumR = firstR * (radius + 1);
    sumG = firstG * (radius + 1);
    sumB = firstB * (radius + 1);
    sumA = firstA * (radius + 1);

    for (let k = 1; k <= radius; k++) {
      const cx = k < w ? k : w - 1;
      const idx = rowOff + cx * 4;
      sumR += src[idx];
      sumG += src[idx + 1];
      sumB += src[idx + 2];
      sumA += src[idx + 3];
    }

    for (let x = 0; x < w; x++) {
      const outIdx = rowOff + x * 4;
      dst[outIdx] = sumR * inv;
      dst[outIdx + 1] = sumG * inv;
      dst[outIdx + 2] = sumB * inv;
      dst[outIdx + 3] = sumA * inv;

      const addX = x + radius + 1 < w ? x + radius + 1 : w - 1;
      const subX = x - radius > 0 ? x - radius : 0;
      const addIdx = rowOff + addX * 4;
      const subIdx = rowOff + subX * 4;

      sumR += src[addIdx] - src[subIdx];
      sumG += src[addIdx + 1] - src[subIdx + 1];
      sumB += src[addIdx + 2] - src[subIdx + 2];
      sumA += src[addIdx + 3] - src[subIdx + 3];
    }
  }
}

function boxBlurVertical(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  radius: number
): void {
  const diam = radius * 2 + 1;
  const inv = 1 / diam;
  const stride = w * 4;

  for (let x = 0; x < w; x++) {
    const colOff = x * 4;
    const firstR = src[colOff];
    const firstG = src[colOff + 1];
    const firstB = src[colOff + 2];
    const firstA = src[colOff + 3];

    let sumR = firstR * (radius + 1);
    let sumG = firstG * (radius + 1);
    let sumB = firstB * (radius + 1);
    let sumA = firstA * (radius + 1);

    for (let k = 1; k <= radius; k++) {
      const cy = k < h ? k : h - 1;
      const idx = cy * stride + colOff;
      sumR += src[idx];
      sumG += src[idx + 1];
      sumB += src[idx + 2];
      sumA += src[idx + 3];
    }

    for (let y = 0; y < h; y++) {
      const outIdx = y * stride + colOff;
      dst[outIdx] = sumR * inv;
      dst[outIdx + 1] = sumG * inv;
      dst[outIdx + 2] = sumB * inv;
      dst[outIdx + 3] = sumA * inv;

      const addY = y + radius + 1 < h ? y + radius + 1 : h - 1;
      const subY = y - radius > 0 ? y - radius : 0;
      const addIdx = addY * stride + colOff;
      const subIdx = subY * stride + colOff;

      sumR += src[addIdx] - src[subIdx];
      sumG += src[addIdx + 1] - src[subIdx + 1];
      sumB += src[addIdx + 2] - src[subIdx + 2];
      sumA += src[addIdx + 3] - src[subIdx + 3];
    }
  }
}

function applyPureJsGaussianBlur(
  canvas: HTMLCanvasElement,
  radiusUnits: number
): void {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || width === 0 || height === 0) return;

  // Scale radius proportionally to canvas resolution so "6px" is clearly visible on 2400x3200 HD canvases
  const resScale = Math.max(1, Math.min(width, height) / 900);
  const fullRadius = clamp(Math.round(radiusUnits * resScale), 1, 96);

  // Downsample working buffer for large HD canvases so 3-pass Gaussian blur stays snappy (<30ms) on mobile
  const maxWorkDim = fullRadius >= 14 ? 720 : fullRadius >= 7 ? 960 : 1200;
  const downScale = Math.min(1, maxWorkDim / Math.max(width, height));
  const workW = Math.max(2, Math.round(width * downScale));
  const workH = Math.max(2, Math.round(height * downScale));
  const workR = Math.max(1, Math.round(fullRadius * downScale));

  const work = getPooledEffectWorkCanvas(workW, workH);
  const wctx = work.getContext('2d', { willReadFrequently: true });
  if (!wctx) return;

  wctx.clearRect(0, 0, workW, workH);
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  wctx.drawImage(canvas, 0, 0, workW, workH);

  const img = wctx.getImageData(0, 0, workW, workH);
  const data = img.data;
  const len = data.length;

  // Convert to premultiplied float buffers to avoid dark fringing on transparent edges
  ensureBlurFloatBuffers(len);
  const bufA = blurFloatBufA;
  const bufB = blurFloatBufB;
  for (let i = 0; i < len; i += 4) {
    const a = data[i + 3] / 255;
    bufA[i] = data[i] * a;
    bufA[i + 1] = data[i + 1] * a;
    bufA[i + 2] = data[i + 2] * a;
    bufA[i + 3] = data[i + 3];
  }

  // 2–3 passes of separable box blur approximates true Gaussian cleanly
  const passR = Math.max(1, Math.round(workR * 0.65));
  for (let pass = 0; pass < 3; pass++) {
    boxBlurHorizontal(bufA, bufB, workW, workH, passR);
    boxBlurVertical(bufB, bufA, workW, workH, passR);
  }

  // Un-premultiply back into ImageData
  for (let i = 0; i < len; i += 4) {
    const a = bufA[i + 3];
    if (a <= 0.5) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
    } else {
      const invA = 255 / a;
      data[i] = clamp(Math.round(bufA[i] * invA), 0, 255);
      data[i + 1] = clamp(Math.round(bufA[i + 1] * invA), 0, 255);
      data[i + 2] = clamp(Math.round(bufA[i + 2] * invA), 0, 255);
      data[i + 3] = clamp(Math.round(a), 0, 255);
    }
  }

  wctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(work, 0, 0, width, height);
  ctx.restore();
}

function boxBlurScalarHorizontal(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  radius: number
): void {
  const inv = 1 / (radius * 2 + 1);
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    let sum = src[rowOff] * (radius + 1);
    for (let k = 1; k <= radius; k++) {
      sum += src[rowOff + (k < w ? k : w - 1)];
    }
    for (let x = 0; x < w; x++) {
      dst[rowOff + x] = sum * inv;
      const addX = x + radius + 1 < w ? x + radius + 1 : w - 1;
      const subX = x - radius > 0 ? x - radius : 0;
      sum += src[rowOff + addX] - src[rowOff + subX];
    }
  }
}

function boxBlurScalarVertical(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  radius: number
): void {
  const inv = 1 / (radius * 2 + 1);
  for (let x = 0; x < w; x++) {
    let sum = src[x] * (radius + 1);
    for (let k = 1; k <= radius; k++) {
      sum += src[(k < h ? k : h - 1) * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      const addY = y + radius + 1 < h ? y + radius + 1 : h - 1;
      const subY = y - radius > 0 ? y - radius : 0;
      sum += src[addY * w + x] - src[subY * w + x];
    }
  }
}

/**
 * Relief HQ Filter: Raises painted strokes into smooth 3D embossed / puffy volume using a
 * multi-pass heightfield derived from alpha + luminance with directional Blinn-Phong lighting
 * and glossy specular highlights.
 */
function applyReliefHqFilter(
  canvas: HTMLCanvasElement,
  depthUnits: number,
  lightAngleDeg: number,
  gloss: number,
  isPreview = false
): void {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || width === 0 || height === 0) return;

  const maxWorkDim = isPreview ? 820 : 1440;
  const downScale = Math.min(1, maxWorkDim / Math.max(width, height));
  const w = Math.max(4, Math.round(width * downScale));
  const h = Math.max(4, Math.round(height * downScale));

  const work = getPooledEffectWorkCanvas(w, h);
  const wctx = work.getContext('2d', { willReadFrequently: true });
  if (!wctx) return;

  wctx.clearRect(0, 0, w, h);
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  wctx.drawImage(canvas, 0, 0, w, h);

  const img = wctx.getImageData(0, 0, w, h);
  const d = img.data;
  const pxCount = w * h;

  ensureReliefBuffers(pxCount);
  const heightA = reliefHeightA;
  const heightB = reliefHeightB;

  // Heightfield combines alpha dome + subtle internal luminance relief
  for (let i = 0; i < pxCount; i++) {
    const o = i * 4;
    const a = d[o + 3] / 255;
    if (a <= 0.005) {
      heightA[i] = 0;
    } else {
      const lum = (d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114) / 255;
      heightA[i] = a * (0.82 + lum * 0.18);
    }
  }

  const resScale = Math.max(0.65, Math.min(w, h) / 720);
  const passR = clamp(Math.round(depthUnits * 0.55 * resScale), 1, 22);
  for (let p = 0; p < 3; p++) {
    boxBlurScalarHorizontal(heightA, heightB, w, h, passR);
    boxBlurScalarVertical(heightB, heightA, w, h, passR);
  }

  const rad = (lightAngleDeg * Math.PI) / 180;
  const lx = Math.cos(rad) * 0.72;
  const ly = Math.sin(rad) * 0.72;
  const lz = 0.694;
  // Halfway vector between Light L and View V=(0,0,1)
  const hxRaw = lx;
  const hyRaw = ly;
  const hzRaw = lz + 1;
  const hLen = Math.hypot(hxRaw, hyRaw, hzRaw) || 1;
  const hx = hxRaw / hLen;
  const hy = hyRaw / hLen;
  const hz = hzRaw / hLen;

  const slopeScale = 3.2 + (depthUnits / 24) * 7.5;
  const glossClamped = clamp(gloss, 0, 1);

  for (let y = 0; y < h; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y + 1 < h ? y + 1 : h - 1;
    const row = y * w;
    const rowUp = ym1 * w;
    const rowDn = yp1 * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      const o = idx * 4;
      const alpha = d[o + 3];
      if (alpha === 0) continue;

      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x + 1 < w ? x + 1 : w - 1;

      // Smooth 3x3 Sobel gradient on the blurred heightfield
      const gx =
        heightA[rowUp + xp1] +
        2 * heightA[row + xp1] +
        heightA[rowDn + xp1] -
        (heightA[rowUp + xm1] + 2 * heightA[row + xm1] + heightA[rowDn + xm1]);
      const gy =
        heightA[rowDn + xm1] +
        2 * heightA[rowDn + x] +
        heightA[rowDn + xp1] -
        (heightA[rowUp + xm1] + 2 * heightA[rowUp + x] + heightA[rowUp + xp1]);

      const nxRaw = -gx * slopeScale;
      const nyRaw = -gy * slopeScale;
      const nzRaw = 1.0;
      const nLen = Math.hypot(nxRaw, nyRaw, nzRaw) || 1;
      const nx = nxRaw / nLen;
      const ny = nyRaw / nLen;
      const nz = nzRaw / nLen;

      const dotNL = nx * lx + ny * ly + nz * lz;
      const wrapDiffuse = clamp((dotNL + 0.42) / 1.42, 0, 1);
      // Soft ambient occlusion near silhouette perimeter + rich directional shading
      const ao = 0.72 + 0.28 * clamp(heightA[idx] * 1.25, 0, 1);
      const shade = (0.48 + wrapDiffuse * 0.74) * ao;

      const dotNH = Math.max(0, nx * hx + ny * hy + nz * hz);
      const spec = Math.pow(dotNH, 18) * glossClamped * 145;
      // Subtle rim bounce light on opposite bevel edge
      const rim = Math.pow(clamp(1 - nz, 0, 1), 1.6) * 24;

      d[o] = clamp(Math.round(d[o] * shade + spec + rim), 0, 255);
      d[o + 1] = clamp(Math.round(d[o + 1] * shade + spec + rim), 0, 255);
      d[o + 2] = clamp(Math.round(d[o + 2] * shade + spec + rim), 0, 255);
    }
  }

  wctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(work, 0, 0, width, height);
  ctx.restore();
}

/**
 * Oil Paint Filter: Fast O(1)-per-pixel integral-image 4-quadrant Kuwahara painterly filter
 * paired with subtle impasto ridge highlights for classic brushed oil-paint texture.
 */
function applyOilPaintFilter(
  canvas: HTMLCanvasElement,
  radiusUnits: number,
  intensity: number,
  isPreview = false
): void {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || width === 0 || height === 0) return;

  const maxWorkDim = isPreview ? 680 : 1200;
  const downScale = Math.min(1, maxWorkDim / Math.max(width, height));
  const w = Math.max(4, Math.round(width * downScale));
  const h = Math.max(4, Math.round(height * downScale));

  const work = getPooledEffectWorkCanvas(w, h);
  const wctx = work.getContext('2d', { willReadFrequently: true });
  if (!wctx) return;

  wctx.clearRect(0, 0, w, h);
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  wctx.drawImage(canvas, 0, 0, w, h);

  const img = wctx.getImageData(0, 0, w, h);
  const src = img.data;
  const sw = w + 1;
  const satLen = sw * (h + 1);
  ensureOilBuffers(src.length, satLen);
  const out = oilOutBuf.subarray(0, src.length);
  out.fill(0);

  // Build (w+1)x(h+1) summed-area tables for R, G, B, Lum, Lum^2, and Weight (alpha>0)
  const satR = oilSatR;
  const satG = oilSatG;
  const satB = oilSatB;
  const satL = oilSatL;
  const satL2 = oilSatL2;
  const satW = oilSatW;
  satR.fill(0, 0, sw);
  satG.fill(0, 0, sw);
  satB.fill(0, 0, sw);
  satL.fill(0, 0, sw);
  satL2.fill(0, 0, sw);
  satW.fill(0, 0, sw);

  for (let y = 1; y <= h; y++) {
    let rowR = 0;
    let rowG = 0;
    let rowB = 0;
    let rowL = 0;
    let rowL2 = 0;
    let rowW = 0;
    const srcRow = (y - 1) * w;
    const satRow = y * sw;
    const prevRow = (y - 1) * sw;
    for (let x = 1; x <= w; x++) {
      const o = (srcRow + (x - 1)) * 4;
      const a = src[o + 3] / 255;
      const r = src[o] * a;
      const g = src[o + 1] * a;
      const b = src[o + 2] * a;
      const lum = (src[o] * 0.299 + src[o + 1] * 0.587 + src[o + 2] * 0.114) * a;
      rowR += r;
      rowG += g;
      rowB += b;
      rowL += lum;
      rowL2 += lum * lum;
      rowW += a;

      const idx = satRow + x;
      const up = prevRow + x;
      satR[idx] = satR[up] + rowR;
      satG[idx] = satG[up] + rowG;
      satB[idx] = satB[up] + rowB;
      satL[idx] = satL[up] + rowL;
      satL2[idx] = satL2[up] + rowL2;
      satW[idx] = satW[up] + rowW;
    }
  }

  const r = clamp(Math.round(radiusUnits * Math.max(0.7, downScale * 1.45)), 2, 11);
  const blendStrength = clamp(0.45 + intensity * 0.55, 0.35, 1);
  const impastoBoost = clamp(intensity, 0, 1) * 0.38;

  const queryRect = (
    sat: Float64Array,
    x0: number,
    y0: number,
    x1: number,
    y1: number
  ): number => {
    const r1 = (y1 + 1) * sw;
    const r0 = y0 * sw;
    return sat[r1 + (x1 + 1)] - sat[r0 + (x1 + 1)] - sat[r1 + x0] + sat[r0 + x0];
  };

  for (let y = 0; y < h; y++) {
    const yMin = y - r > 0 ? y - r : 0;
    const yMax = y + r < h ? y + r : h - 1;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const o = (rowOff + x) * 4;
      const alpha = src[o + 3];
      if (alpha === 0) continue;

      const xMin = x - r > 0 ? x - r : 0;
      const xMax = x + r < w ? x + r : w - 1;

      let bestVar = Number.POSITIVE_INFINITY;
      let bestR = src[o];
      let bestG = src[o + 1];
      let bestB = src[o + 2];

      // 4 overlapping Kuwahara quadrants around (x, y)
      const qBounds: [number, number, number, number][] = [
        [xMin, yMin, x, y],
        [x, yMin, xMax, y],
        [xMin, y, x, yMax],
        [x, y, xMax, yMax],
      ];

      for (let q = 0; q < 4; q++) {
        const [qx0, qy0, qx1, qy1] = qBounds[q];
        const wSum = queryRect(satW, qx0, qy0, qx1, qy1);
        if (wSum <= 0.01) continue;
        const meanL = queryRect(satL, qx0, qy0, qx1, qy1) / wSum;
        const meanL2 = queryRect(satL2, qx0, qy0, qx1, qy1) / wSum;
        const variance = Math.max(0, meanL2 - meanL * meanL);
        if (variance < bestVar) {
          bestVar = variance;
          bestR = queryRect(satR, qx0, qy0, qx1, qy1) / wSum;
          bestG = queryRect(satG, qx0, qy0, qx1, qy1) / wSum;
          bestB = queryRect(satB, qx0, qy0, qx1, qy1) / wSum;
        }
      }

      // Subtle impasto brush-ridge relief along paint luminance transitions
      let ridge = 0;
      if (impastoBoost > 0.02 && x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        const oL = o - 4;
        const oU = o - w * 4;
        const lCur = src[o] * 0.299 + src[o + 1] * 0.587 + src[o + 2] * 0.114;
        const lLeft = src[oL] * 0.299 + src[oL + 1] * 0.587 + src[oL + 2] * 0.114;
        const lUp = src[oU] * 0.299 + src[oU + 1] * 0.587 + src[oU + 2] * 0.114;
        ridge = clamp(((lCur - lLeft) + (lCur - lUp)) * impastoBoost, -26, 26);
      }

      out[o] = clamp(Math.round(src[o] * (1 - blendStrength) + bestR * blendStrength + ridge), 0, 255);
      out[o + 1] = clamp(
        Math.round(src[o + 1] * (1 - blendStrength) + bestG * blendStrength + ridge),
        0,
        255
      );
      out[o + 2] = clamp(
        Math.round(src[o + 2] * (1 - blendStrength) + bestB * blendStrength + ridge),
        0,
        255
      );
      out[o + 3] = alpha;
    }
  }

  img.data.set(out);
  wctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(work, 0, 0, width, height);
  ctx.restore();
}

/**
 * Traditional Oil Painting Post-Processing ("Oil Varnish"):
 * Unifies digital brushwork with raking studio impasto edge relief, organic Belgian linen
 * canvas warp/weft grain (stronger in thin shadows, subtler in thick impasto highlights),
 * warm golden dammar varnish harmonization, and gentle satin micro-contrast.
 */
function applyOilVarnishFilter(
  canvas: HTMLCanvasElement,
  warmth: number,
  canvasGrain: number,
  impasto: number,
  previewMode = false
): void {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || width < 2 || height < 2) return;

  const wAmt = clamp(warmth, 0, 1);
  const gAmt = clamp(canvasGrain, 0, 1);
  const iAmt = clamp(impasto, 0, 1);
  if (wAmt <= 0.005 && gAmt <= 0.005 && iAmt <= 0.005) return;

  const maxDim = previewMode ? 960 : Math.max(width, height);
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const sw = Math.max(2, Math.round(width * scale));
  const sh = Math.max(2, Math.round(height * scale));

  const work = getPooledEffectWorkCanvas(sw, sh);
  const wctx = work.getContext('2d', { willReadFrequently: true });
  if (!wctx) return;

  wctx.setTransform(1, 0, 0, 1, 0, 0);
  wctx.clearRect(0, 0, sw, sh);
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  wctx.drawImage(canvas, 0, 0, sw, sh);

  const img = wctx.getImageData(0, 0, sw, sh);
  const src = img.data;
  const pxCount = sw * sh;
  ensureReliefBuffers(pxCount);
  const lumBuf = reliefHeightA;

  // Build normalized luminance + paint thickness buffer for raking impasto relief
  for (let i = 0; i < pxCount; i++) {
    const o = i * 4;
    const a = src[o + 3] / 255;
    if (a <= 0.004) {
      lumBuf[i] = 0;
    } else {
      const l = (src[o] * 0.299 + src[o + 1] * 0.587 + src[o + 2] * 0.114) / 255;
      // Brighter thick opaque paint sits slightly higher than thin dark glazes
      lumBuf[i] = (0.35 + l * 0.65) * a;
    }
  }

  // Scale linen thread frequency relative to canvas dimensions for consistent museum weave
  const weaveFreq = (Math.PI * 2) / Math.max(3.2, Math.min(6.4, Math.max(sw, sh) / 240));
  const invW = 1 / Math.max(1, sw - 1);
  const invH = 1 / Math.max(1, sh - 1);

  for (let y = 0; y < sh; y++) {
    const rowOff = y * sw;
    const yPrev = y > 0 ? y - 1 : 0;
    const yNext = y < sh - 1 ? y + 1 : sh - 1;
    const ny = y * invH * 2 - 1;

    // Slight organic thread slub variation along weft rows
    const weftWave = Math.sin(y * weaveFreq + Math.sin(y * 0.09) * 0.65);

    for (let x = 0; x < sw; x++) {
      const idx = rowOff + x;
      const o = idx * 4;
      const alpha = src[o + 3];
      if (alpha === 0) continue;

      let r = src[o];
      let g = src[o + 1];
      let b = src[o + 2];
      const lNorm = (r * 0.299 + g * 0.587 + b * 0.114) / 255;

      // 1. Raking top-left gallery studio impasto ridge lighting
      if (iAmt > 0.005) {
        const xPrev = x > 0 ? x - 1 : 0;
        const xNext = x < sw - 1 ? x + 1 : sw - 1;
        const gx = lumBuf[rowOff + xNext] - lumBuf[rowOff + xPrev];
        const gy = lumBuf[yNext * sw + x] - lumBuf[yPrev * sw + x];
        // Lit from top-left (-0.707, -0.707)
        const dot = (-gx * 0.707 - gy * 0.707) * 3.1;
        const ridge = clamp(dot, -1, 1) * iAmt * 26;
        if (ridge > 0) {
          r += ridge * 1.06;
          g += ridge * 0.99;
          b += ridge * 0.88;
        } else {
          r += ridge * 0.92;
          g += ridge * 0.96;
          b += ridge * 1.05;
        }
      }

      // 2. Woven Belgian linen canvas grain (stronger in thin darks/midtones, softer in thick highlights)
      if (gAmt > 0.005) {
        const warpWave = Math.sin(x * weaveFreq + Math.cos(x * 0.08) * 0.65);
        // Interlocking plain-weave over/under cross + subtle fine fiber tooth
        const checker = ((Math.floor(x * 0.35) + Math.floor(y * 0.35)) & 1) === 0 ? 1 : -1;
        const weave = warpWave * 0.52 + weftWave * 0.48 + warpWave * weftWave * 0.28 * checker;
        const microHash =
          Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const grainJitter = (microHash - Math.floor(microHash) - 0.5) * 0.38;
        // Thick bright impasto fills canvas valleys; dark thin glazes reveal more linen weave
        const thicknessAtten = 1 - lNorm * 0.52;
        const delta = (weave * 0.75 + grainJitter) * gAmt * 19 * thicknessAtten;
        r += delta * 1.02;
        g += delta;
        b += delta * 0.95;
      }

      // 3. Warm golden dammar varnish + gentle satin S-curve contrast + subtle gallery edge vignette
      if (wAmt > 0.005) {
        const sc = 1 + wAmt * 0.14;
        // Satin varnish deepens darks cleanly & enriches midtone saturation
        r = (r - 124) * sc + 124;
        g = (g - 124) * sc + 124;
        b = (b - 124) * sc + 124;

        // Warm amber glaze strongest through midtones/highlights, deep umber in shadows
        const midWeight = 0.45 + 0.55 * (1 - Math.abs(lNorm * 2 - 1));
        r += wAmt * (12.5 * midWeight + 3.5);
        g += wAmt * (4.8 * midWeight + 1.2);
        b -= wAmt * (11.0 * midWeight + 2.5);

        // Very subtle classical gallery corner softening
        const nx = x * invW * 2 - 1;
        const dist2 = nx * nx + ny * ny;
        const vig = 1 - clamp((dist2 - 0.55) * 0.11 * wAmt, 0, 0.14);
        r *= vig;
        g *= vig;
        b *= vig;
      }

      src[o] = clamp(Math.round(r), 0, 255);
      src[o + 1] = clamp(Math.round(g), 0, 255);
      src[o + 2] = clamp(Math.round(b), 0, 255);
    }
  }

  wctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(work, 0, 0, width, height);
  ctx.restore();
}

/**
 * Traditional Pencil & Sketchbook Paper Finish ("Pencil Paper"):
 * Unifies digital pencil & colored-pencil strokes by embedding them into multi-scale
 * cotton sketchbook paper tooth (micro-valleys gently lift graphite like real tooth),
 * softening harsh digital stroke edges with a subtle fluffy graphite-dust bloom, and
 * harmonizing colors with a warm archival cream sketchbook cast.
 */
function applySketchbookPaperFilter(
  canvas: HTMLCanvasElement,
  paperTooth: number,
  fluffyEdge: number,
  warmth: number,
  previewMode = false
): void {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || width < 2 || height < 2) return;

  const tAmt = clamp(paperTooth, 0, 1);
  const fAmt = clamp(fluffyEdge, 0, 1);
  const wAmt = clamp(warmth, 0, 1);
  if (tAmt <= 0.005 && fAmt <= 0.005 && wAmt <= 0.005) return;

  const maxDim = previewMode ? 960 : Math.max(width, height);
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const sw = Math.max(2, Math.round(width * scale));
  const sh = Math.max(2, Math.round(height * scale));

  const work = getPooledEffectWorkCanvas(sw, sh);
  const wctx = work.getContext('2d', { willReadFrequently: true });
  if (!wctx) return;

  wctx.setTransform(1, 0, 0, 1, 0, 0);
  wctx.clearRect(0, 0, sw, sh);
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  wctx.drawImage(canvas, 0, 0, sw, sh);

  // Subtle fluffy dust micro-bloom along stroke edges before paper tooth embossing
  if (fAmt > 0.04) {
    const softCopy = document.createElement('canvas');
    softCopy.width = sw;
    softCopy.height = sh;
    const sctx = softCopy.getContext('2d');
    if (sctx) {
      sctx.drawImage(work, 0, 0);
      applyPureJsGaussianBlur(softCopy, Math.max(1, Math.round(1 + fAmt * 2.2)));
      wctx.save();
      wctx.globalAlpha = clamp(fAmt * 0.34, 0.02, 0.36);
      wctx.drawImage(softCopy, 0, 0);
      wctx.restore();
    }
    softCopy.width = 0;
    softCopy.height = 0;
  }

  const img = wctx.getImageData(0, 0, sw, sh);
  const src = img.data;
  const freqScale = Math.max(0.5, Math.min(1.6, Math.max(sw, sh) / 960));

  for (let y = 0; y < sh; y++) {
    const rowOff = y * sw;
    const fy = y / freqScale;
    const fiberRow = Math.sin(fy * 0.42 + Math.sin(fy * 0.11) * 1.4) * 0.5 + 0.5;
    for (let x = 0; x < sw; x++) {
      const o = (rowOff + x) * 4;
      const alpha = src[o + 3];
      if (alpha === 0) continue;

      let r = src[o];
      let g = src[o + 1];
      let b = src[o + 2];

      // 1. Multi-scale cotton sketchbook tooth (dimpled valleys catch paper lightness through graphite)
      if (tAmt > 0.005) {
        const fx = x / freqScale;
        const h1 = Math.sin(Math.floor(fx * 0.5) * 12.9898 + Math.floor(fy * 0.5) * 78.233) * 43758.5453;
        const coarseCell = h1 - Math.floor(h1);
        const h2 = Math.sin(x * 29.137 + y * 91.741) * 28411.3917;
        const microTooth = h2 - Math.floor(h2);
        const fiberCol = Math.sin(fx * 0.37 + Math.cos(fy * 0.19) * 1.3) * 0.5 + 0.5;
        const paperHeight = coarseCell * 0.42 + microTooth * 0.38 + (fiberRow * 0.5 + fiberCol * 0.5) * 0.2;

        // Deep paper valleys break up solid digital strokes with subtle warm-cream grain specks
        const valley = clamp((0.46 - paperHeight) * 2.1, 0, 1);
        const peak = clamp((paperHeight - 0.56) * 2.0, 0, 1);
        const lNorm = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        // Darker/midtone graphite strokes show the strongest paper valley breakup
        const strokeWeight = 0.38 + (1 - lNorm) * 0.62;
        const lift = valley * tAmt * 34 * strokeWeight;
        const bite = peak * tAmt * 11 * strokeWeight;
        r += lift * 1.02 - bite;
        g += lift * 0.99 - bite;
        b += lift * 0.92 - bite;
      }

      // 2. Fluffy natural pastel softening (gently reduces harsh digital black & oversaturation)
      if (fAmt > 0.005) {
        const luma = r * 0.299 + g * 0.587 + b * 0.114;
        const desat = fAmt * 0.12;
        r = r + (luma - r) * desat;
        g = g + (luma - g) * desat;
        b = b + (luma - b) * desat;
        // Soft graphite matte black lift (real pencil darks are velvety charcoal, never #000000)
        const shadowLift = fAmt * 14 * (1 - luma / 255);
        r += shadowLift;
        g += shadowLift * 0.98;
        b += shadowLift * 0.94;
      }

      // 3. Warm archival cream sketchbook paper harmonization
      if (wAmt > 0.005) {
        const lNorm = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const warmWeight = 0.4 + 0.6 * lNorm;
        r += wAmt * 9.5 * warmWeight;
        g += wAmt * 5.2 * warmWeight;
        b -= wAmt * 7.8 * warmWeight;
      }

      src[o] = clamp(Math.round(r), 0, 255);
      src[o + 1] = clamp(Math.round(g), 0, 255);
      src[o + 2] = clamp(Math.round(b), 0, 255);
    }
  }

  wctx.putImageData(img, 0, 0);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(work, 0, 0, width, height);
  ctx.restore();
}

/**
 * Applies a color/tone pixel effect directly onto an ImageData copy (pure, non-destructive).
 */
export function computeColorEffectImageData(
  before: ImageData,
  effect: Exclude<
    CanvasPixelEffect,
    | { kind: 'blur' }
    | { kind: 'relief-hq' }
    | { kind: 'oil-paint' }
    | { kind: 'oil-varnish' }
    | { kind: 'sketchbook-paper' }
  >
): ImageData {
  const after = new ImageData(new Uint8ClampedArray(before.data), before.width, before.height);
  const d = after.data;

  if (effect.kind === 'invert') {
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = 255 - d[i];
      d[i + 1] = 255 - d[i + 1];
      d[i + 2] = 255 - d[i + 2];
    }
  } else if (effect.kind === 'darken') {
    const factor = 1 - clamp(effect.amount, 0.05, 0.7);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = Math.round(d[i] * factor);
      d[i + 1] = Math.round(d[i + 1] * factor);
      d[i + 2] = Math.round(d[i + 2] * factor);
    }
  } else if (effect.kind === 'lighten') {
    const amt = clamp(effect.amount, 0.05, 0.7);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = Math.round(d[i] + (255 - d[i]) * amt);
      d[i + 1] = Math.round(d[i + 1] + (255 - d[i + 1]) * amt);
      d[i + 2] = Math.round(d[i + 2] + (255 - d[i + 2]) * amt);
    }
  } else if (effect.kind === 'grayscale') {
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const lum = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
      d[i] = lum;
      d[i + 1] = lum;
      d[i + 2] = lum;
    }
  } else if (effect.kind === 'sepia') {
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      // Add subtle warm umber lift so even dark ink lines warm visibly into sepia
      d[i] = clamp(Math.round(r * 0.393 + g * 0.769 + b * 0.189 + 22), 0, 255);
      d[i + 1] = clamp(Math.round(r * 0.349 + g * 0.686 + b * 0.168 + 12), 0, 255);
      d[i + 2] = clamp(Math.round(r * 0.272 + g * 0.534 + b * 0.131), 0, 255);
    }
  } else if (effect.kind === 'adjust') {
    const brightOffset = effect.brightness * 2.25; // -135..+135
    const contrastFactor =
      (259 * (effect.contrast * 2.2 + 255)) / (255 * (259 - effect.contrast * 2.2));
    const satMul = 1 + effect.saturation / 100; // 0..2
    const hueShift = effect.hue; // -180..+180
    const doHsv = Math.abs(hueShift) > 0.5 || Math.abs(effect.saturation) > 0.5;

    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      let r = clamp(d[i] + brightOffset, 0, 255);
      let g = clamp(d[i + 1] + brightOffset, 0, 255);
      let b = clamp(d[i + 2] + brightOffset, 0, 255);

      if (Math.abs(effect.contrast) > 0.5) {
        r = clamp(contrastFactor * (r - 128) + 128, 0, 255);
        g = clamp(contrastFactor * (g - 128) + 128, 0, 255);
        b = clamp(contrastFactor * (b - 128) + 128, 0, 255);
      }

      if (doHsv) {
        const hsv = rgbToHsv({ r, g, b });
        const nextRgb = hsvToRgb({
          h: (hsv.h + hueShift + 360) % 360,
          s: clamp(hsv.s * satMul, 0, 1),
          v: hsv.v,
        });
        r = nextRgb.r;
        g = nextRgb.g;
        b = nextRgb.b;
      }

      d[i] = Math.round(r);
      d[i + 1] = Math.round(g);
      d[i + 2] = Math.round(b);
    }
  } else if (effect.kind === 'gradient-map') {
    const parseHex = (hex: string): [number, number, number] => {
      const clean = hex.replace('#', '');
      const full =
        clean.length === 3
          ? clean
              .split('')
              .map((c) => c + c)
              .join('')
          : clean.padEnd(6, '0').slice(0, 6);
      const n = parseInt(full, 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    };
    const stops = (effect.stops.length >= 2 ? effect.stops : ['#0D1117', '#F4F4F6']).map(parseHex);
    const segCount = stops.length - 1;
    // Build a 256-entry LUT for ultra-fast real-time preview on mobile canvases
    const lutR = new Uint8Array(256);
    const lutG = new Uint8Array(256);
    const lutB = new Uint8Array(256);
    for (let v = 0; v < 256; v++) {
      const t = v / 255;
      const scaled = t * segCount;
      const idx = Math.min(segCount - 1, Math.floor(scaled));
      const frac = scaled - idx;
      const c0 = stops[idx];
      const c1 = stops[idx + 1];
      lutR[v] = Math.round(c0[0] + (c1[0] - c0[0]) * frac);
      lutG[v] = Math.round(c0[1] + (c1[1] - c0[1]) * frac);
      lutB[v] = Math.round(c0[2] + (c1[2] - c0[2]) * frac);
    }
    const mix = clamp(effect.intensity, 0, 1);
    const invMix = 1 - mix;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const luma = clamp(Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b), 0, 255);
      d[i] = Math.round(r * invMix + lutR[luma] * mix);
      d[i + 1] = Math.round(g * invMix + lutG[luma] * mix);
      d[i + 2] = Math.round(b * invMix + lutB[luma] * mix);
    }
  }

  return after;
}

export function applyPixelEffectToCanvas(
  canvas: HTMLCanvasElement,
  effect: CanvasPixelEffect
): { rect: DirtyRect; before: ImageData; after: ImageData } | null {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || width === 0 || height === 0) return null;

  const rect: DirtyRect = { x: 0, y: 0, w: width, h: height };
  const before = ctx.getImageData(0, 0, width, height);

  if (!hasVisiblePixels(before.data)) return null;

  if (effect.kind === 'blur') {
    applyPureJsGaussianBlur(canvas, effect.radius);
    const after = ctx.getImageData(0, 0, width, height);
    return { rect, before, after };
  }

  if (effect.kind === 'relief-hq') {
    applyReliefHqFilter(canvas, effect.depth, effect.lightAngle, effect.gloss, false);
    const after = ctx.getImageData(0, 0, width, height);
    return { rect, before, after };
  }

  if (effect.kind === 'oil-paint') {
    applyOilPaintFilter(canvas, effect.radius, effect.intensity, false);
    const after = ctx.getImageData(0, 0, width, height);
    return { rect, before, after };
  }

  if (effect.kind === 'oil-varnish') {
    applyOilVarnishFilter(canvas, effect.warmth, effect.canvasGrain, effect.impasto, false);
    const after = ctx.getImageData(0, 0, width, height);
    return { rect, before, after };
  }

  if (effect.kind === 'sketchbook-paper') {
    applySketchbookPaperFilter(
      canvas,
      effect.paperTooth,
      effect.fluffyEdge,
      effect.warmth,
      false
    );
    const after = ctx.getImageData(0, 0, width, height);
    return { rect, before, after };
  }

  const after = computeColorEffectImageData(before, effect);
  ctx.putImageData(after, 0, 0);
  return { rect, before, after };
}

/**
 * Renders a live non-destructive preview of a CanvasPixelEffect from `sourceCanvas` onto `targetCanvas`.
 */
export function renderPixelEffectPreview(
  sourceCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  effect: CanvasPixelEffect
): boolean {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  if (width === 0 || height === 0) return false;

  const isColorEffect =
    effect.kind !== 'blur' &&
    effect.kind !== 'relief-hq' &&
    effect.kind !== 'oil-paint' &&
    effect.kind !== 'oil-varnish' &&
    effect.kind !== 'sketchbook-paper';
  const maxPreviewDim = isColorEffect ? 1080 : Math.max(width, height);
  const previewScale = Math.min(1, maxPreviewDim / Math.max(width, height));
  const pw = Math.max(2, Math.round(width * previewScale));
  const ph = Math.max(2, Math.round(height * previewScale));

  if (targetCanvas.width !== pw || targetCanvas.height !== ph) {
    targetCanvas.width = pw;
    targetCanvas.height = ph;
  }
  const tctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!tctx) return false;

  tctx.setTransform(1, 0, 0, 1, 0, 0);
  tctx.clearRect(0, 0, pw, ph);
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(sourceCanvas, 0, 0, pw, ph);

  if (effect.kind === 'blur') {
    applyPureJsGaussianBlur(targetCanvas, effect.radius);
    return true;
  }

  if (effect.kind === 'relief-hq') {
    applyReliefHqFilter(targetCanvas, effect.depth, effect.lightAngle, effect.gloss, true);
    return true;
  }

  if (effect.kind === 'oil-paint') {
    applyOilPaintFilter(targetCanvas, effect.radius, effect.intensity, true);
    return true;
  }

  if (effect.kind === 'oil-varnish') {
    applyOilVarnishFilter(targetCanvas, effect.warmth, effect.canvasGrain, effect.impasto, true);
    return true;
  }

  if (effect.kind === 'sketchbook-paper') {
    applySketchbookPaperFilter(
      targetCanvas,
      effect.paperTooth,
      effect.fluffyEdge,
      effect.warmth,
      true
    );
    return true;
  }

  const srcData = tctx.getImageData(0, 0, pw, ph);
  if (!hasVisiblePixels(srcData.data)) return false;
  const nextData = computeColorEffectImageData(srcData, effect);
  tctx.putImageData(nextData, 0, 0);
  return true;
}
