import JSZip from 'jszip';
import {
  BrushShaderParams,
  BrushToolType,
  CustomBrushPreset,
  DEFAULT_BRUSH_SHADER_PARAMS,
  ToolSettings,
} from '../types/studio';
import { decodeAbrFile } from './abrCodec';
import { renderBrushFootprint } from './brushEngine';
import type { ProceduralTipId, SeamlessGrainId } from './brushes';
import { DEFAULT_TOOL_SETTINGS, parseImportedBrushPayload } from './storage';

/**
 * Universal multi-format brush codec for Atelier Touch.
 * Supports importing & detecting:
 *   - Adobe Photoshop: .abr (v1, v2, v6+)
 *   - Procreate:       .brush, .brushset (ZIP containers with Shape.png / Grain.png)
 *   - GIMP:            .gbr (v1/v2 binary), .gih (image hose), .vbr (parametric text)
 *   - MyPaint:         .myb (JSON brush definition)
 *   - Krita:           .kpp (PNG with embedded XML preset chunk)
 *   - Clip Studio:     .sut (SQLite sub-tool with carved PNG brush tips)
 *   - Atelier JSON:    .json, .brush.json, .brushset.json, .brushlibrary, .atelierbrush
 *   - Archives:        .zip (recursively extracts all supported brush files)
 *   - Image stamps:    .png, .jpg, .jpeg, .webp, .bmp, .gif
 */

import {
  SUPPORTED_BRUSH_EXTENSIONS,
  BRUSH_FILE_ACCEPT,
  BRUSH_FORMAT_SUMMARY,
  getFileExtension,
  isSupportedBrushFilename,
  getBrushFormatLabel,
  cleanBrushPackName,
  sanitizeImportedBrushName,
  assignCleanImportedBrushNames,
} from './brushFormatUtils';

export {
  SUPPORTED_BRUSH_EXTENSIONS,
  BRUSH_FILE_ACCEPT,
  BRUSH_FORMAT_SUMMARY,
  getFileExtension,
  isSupportedBrushFilename,
  getBrushFormatLabel,
  cleanBrushPackName,
  sanitizeImportedBrushName,
  assignCleanImportedBrushNames,
};

export interface DecodedBrushPack {
  packName: string;
  formatLabel: string;
  sourceSubtitle: string;
  brushes: CustomBrushPreset[];
}

function makePresetFromTip(
  tipDataUrl: string,
  name: string,
  idPrefix: string,
  index: number,
  overrides?: {
    baseTool?: BrushToolType;
    spacing?: number;
    size?: number;
    opacity?: number;
    hardness?: number;
    grainDepth?: number;
    grainImageDataUrl?: string;
    scatter?: number;
    sizeJitter?: number;
    opacityJitter?: number;
    angleJitter?: number;
    roundness?: number;
    angle?: number;
    followStrokeAngle?: boolean;
    nibAngleMode?: BrushShaderParams['nibAngleMode'];
    streamline?: number;
    smoothing?: number;
    taper?: number;
    thinness?: number;
    minSize?: number;
    pressureSize?: number;
    pressureOpacity?: number;
    pressureCurveGamma?: number;
    tiltSize?: number;
    tiltAngle?: number;
    velocityToSize?: number;
    velocityToDryBreak?: number;
    dwellBleed?: number;
    strokeGlazeMode?: boolean;
    fadeRate?: number;
    wetness?: number;
    mixSpeed?: number;
    pigmentMixing?: boolean;
    proceduralTipId?: ProceduralTipId;
    grainTextureId?: SeamlessGrainId;
    grainScale?: number;
    grainContrast?: number;
    grainBrightness?: number;
    toothSoftness?: number;
    grainMode?: BrushShaderParams['grainMode'];
    kritaPresetRole?: BrushShaderParams['kritaPresetRole'];
    iconDataUrl?: string;
    sourceKind?: CustomBrushPreset['sourceKind'];
  }
): CustomBrushPreset {
  const baseTool: BrushToolType = overrides?.baseTool ?? 'brush';
  const shaderParams: BrushShaderParams = {
    ...DEFAULT_BRUSH_SHADER_PARAMS,
    enabled: true,
    spacing: overrides?.spacing ?? 0.16,
    roundness: overrides?.roundness ?? 1,
    angle: overrides?.angle ?? 0,
    followStrokeAngle: overrides?.followStrokeAngle ?? false,
    nibAngleMode: overrides?.nibAngleMode ?? (overrides?.followStrokeAngle ? 'followStroke' : 'fixedAngle'),
    hardness: overrides?.hardness ?? 0.9,
    grainDepth: overrides?.grainDepth ?? (overrides?.grainImageDataUrl || overrides?.grainTextureId ? 0.28 : 0.08),
    grainScale: overrides?.grainScale ?? 1,
    ...(overrides?.grainContrast !== undefined ? { grainContrast: overrides.grainContrast } : {}),
    ...(overrides?.grainBrightness !== undefined ? { grainBrightness: overrides.grainBrightness } : {}),
    ...(overrides?.toothSoftness !== undefined ? { toothSoftness: overrides.toothSoftness } : {}),
    ...(overrides?.grainMode ? { grainMode: overrides.grainMode } : {}),
    ...(overrides?.kritaPresetRole ? { kritaPresetRole: overrides.kritaPresetRole } : {}),
    sizeJitter: overrides?.sizeJitter ?? 0.05,
    opacityJitter: overrides?.opacityJitter ?? 0.04,
    angleJitter: overrides?.angleJitter ?? 0.06,
    scatter: overrides?.scatter ?? 0,
    minSize: overrides?.minSize,
    pressureSize: overrides?.pressureSize ?? 0.72,
    pressureOpacity: overrides?.pressureOpacity ?? 0.35,
    pressureCurveGamma: overrides?.pressureCurveGamma ?? 1,
    tiltSize: overrides?.tiltSize ?? 0,
    tiltAngle: overrides?.tiltAngle ?? 0,
    velocityToSize: overrides?.velocityToSize ?? 0,
    velocityToDryBreak: overrides?.velocityToDryBreak ?? 0,
    dwellBleed: overrides?.dwellBleed ?? 0,
    strokeGlazeMode: overrides?.strokeGlazeMode ?? false,
    fadeRate: overrides?.fadeRate ?? 0,
    tipShape: tipDataUrl ? 'custom' : overrides?.proceduralTipId ? 'default' : 'round',
    tipImageDataUrl: tipDataUrl || undefined,
    ...(overrides?.proceduralTipId ? { proceduralTipId: overrides.proceduralTipId } : {}),
    ...(overrides?.grainTextureId ? { grainTextureId: overrides.grainTextureId } : {}),
    tipSourceName: name,
    ...(overrides?.grainImageDataUrl ? { grainImageDataUrl: overrides.grainImageDataUrl } : {}),
  };
  const settings: ToolSettings = {
    ...DEFAULT_TOOL_SETTINGS[baseTool],
    size: overrides?.size ?? 44,
    opacity: overrides?.opacity ?? 0.92,
    taper: overrides?.taper ?? 0.42,
    ...(overrides?.thinness !== undefined ? { thinness: overrides.thinness } : {}),
    streamline: overrides?.streamline ?? 0.25,
    ...(overrides?.smoothing !== undefined ? { smoothing: overrides.smoothing } : {}),
    ...(overrides?.wetness !== undefined ? { wetness: overrides.wetness } : {}),
    ...(overrides?.mixSpeed !== undefined ? { mixSpeed: overrides.mixSpeed } : {}),
    pigmentMixing: overrides?.pigmentMixing ?? true,
    shaderParams,
  };
  return {
    id: `cb-${idPrefix}-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim().slice(0, 48) || 'Studio Brush',
    baseTool,
    settings,
    createdAt: Date.now() + index,
    sourceKind: overrides?.sourceKind ?? 'userImported',
    ...(overrides?.iconDataUrl ? { iconDataUrl: overrides.iconDataUrl } : {}),
  };
}

function readCString(bytes: Uint8Array, start: number, maxLen: number): string {
  let out = '';
  const end = Math.min(bytes.length, start + maxLen);
  for (let i = start; i < end; i++) {
    const ch = bytes[i];
    if (ch === 0) break;
    if (ch >= 32 && ch < 127) out += String.fromCharCode(ch);
  }
  return out.trim();
}

function rgbaToAlphaTipDataUrl(
  rgba: Uint8Array,
  width: number,
  height: number,
  isGrayscale: boolean
): { dataUrl: string; coverage: number } | null {
  if (width <= 0 || height <= 0 || width > 4096 || height > 4096) return null;
  const src = document.createElement('canvas');
  src.width = width;
  src.height = height;
  const sctx = src.getContext('2d');
  if (!sctx) return null;

  try {
    const totalPixels = width * height;
    const img = sctx.createImageData(width, height);
    const d = img.data;
    const rawAlpha = new Uint8Array(totalPixels);
    let maxAlpha = 0;
    let minAlpha = 255;

    if (isGrayscale) {
      // Standard GIMP .gbr 1-bpp mask: 0 = transparent, 255 = full ink.
      // Guard against inverted white-background masks by checking all 4 corners vs interior average.
      const c0 = rgba[0] ?? 0;
      const c1 = rgba[width - 1] ?? 0;
      const c2 = rgba[(height - 1) * width] ?? 0;
      const c3 = rgba[(height - 1) * width + (width - 1)] ?? 0;
      let interiorSum = 0;
      let interiorCount = 0;
      const step = Math.max(1, Math.floor(totalPixels / 256));
      for (let i = 0; i < totalPixels; i += step) {
        interiorSum += rgba[i] ?? 0;
        interiorCount++;
      }
      const avgInterior = interiorCount > 0 ? interiorSum / interiorCount : 0;
      const invertGray = c0 >= 240 && c1 >= 240 && c2 >= 240 && c3 >= 240 && avgInterior < 230;

      for (let i = 0; i < totalPixels; i++) {
        const raw = rgba[i] ?? 0;
        const a = invertGray ? 255 - raw : raw;
        rawAlpha[i] = a;
        if (a > maxAlpha) maxAlpha = a;
        if (a < minAlpha) minAlpha = a;
      }
    } else {
      // 4-bpp RGBA .gbr tip: first detect whether the alpha channel actually defines the brush silhouette
      let transparentPixels = 0;
      let borderLumSum = 0;
      let borderCount = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const off = (y * width + x) * 4;
          if ((rgba[off + 3] ?? 255) < 235) transparentPixels++;
          if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
            borderLumSum +=
              0.299 * (rgba[off] ?? 0) +
              0.587 * (rgba[off + 1] ?? 0) +
              0.114 * (rgba[off + 2] ?? 0);
            borderCount++;
          }
        }
      }
      const hasMeaningfulAlpha = transparentPixels > totalPixels * 0.04;
      const invertOpaqueLum = borderCount > 0 ? borderLumSum / borderCount >= 128 : true;

      for (let i = 0; i < totalPixels; i++) {
        const off = i * 4;
        const r = rgba[off] ?? 0;
        const g = rgba[off + 1] ?? 0;
        const b = rgba[off + 2] ?? 0;
        const a = rgba[off + 3] ?? 255;
        let effectiveA: number;
        if (hasMeaningfulAlpha) {
          effectiveA = a;
        } else {
          const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
          effectiveA = invertOpaqueLum ? 255 - lum : lum;
        }
        const clampedA = Math.max(0, Math.min(255, effectiveA));
        rawAlpha[i] = clampedA;
        if (clampedA > maxAlpha) maxAlpha = clampedA;
        if (clampedA < minAlpha) minAlpha = clampedA;
      }

      // Gently stretch opaque luminance tips so faint off-white backgrounds never stamp as gray squares
      if (!hasMeaningfulAlpha && maxAlpha - minAlpha > 24 && minAlpha > 0) {
        const span = maxAlpha - minAlpha;
        maxAlpha = 0;
        for (let i = 0; i < totalPixels; i++) {
          let stretched = Math.round(((rawAlpha[i] - minAlpha) / span) * 255);
          if (stretched < 10) stretched = 0;
          rawAlpha[i] = stretched;
          if (stretched > maxAlpha) maxAlpha = stretched;
        }
      }
    }

    if (maxAlpha < 4) return null;

    let alphaSum = 0;
    for (let i = 0; i < totalPixels; i++) {
      const off = i * 4;
      const a = rawAlpha[i];
      alphaSum += a;
      d[off] = 255;
      d[off + 1] = 255;
      d[off + 2] = 255;
      d[off + 3] = a;
    }

    sctx.putImageData(img, 0, 0);
    return {
      dataUrl: downscaleCanvasToDataUrl(src, 224),
      coverage: alphaSum / (totalPixels * 255),
    };
  } finally {
    src.width = 0;
    src.height = 0;
  }
}

function downscaleCanvasToDataUrl(src: HTMLCanvasElement, maxDim = 224): string {
  if (src.width <= maxDim && src.height <= maxDim) {
    return src.toDataURL('image/png');
  }
  const scale = Math.min(maxDim / src.width, maxDim / src.height);
  const out = document.createElement('canvas');
  out.width = Math.max(8, Math.round(src.width * scale));
  out.height = Math.max(8, Math.round(src.height * scale));
  const octx = out.getContext('2d');
  if (!octx) return src.toDataURL('image/png');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(src, 0, 0, out.width, out.height);
  src.width = 0;
  src.height = 0;
  return out.toDataURL('image/png');
}

function bytesToBlob(bytes: Uint8Array, mime: string): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer as ArrayBuffer], { type: mime });
}

/**
 * Loads an image Blob/File and converts it into a crisp white-alpha brush tip PNG data URL.
 * Automatically handles:
 *  - Transparent PNG/WebP/SVG masks (uses existing alpha channel)
 *  - Dark ink on white background (inverts luminance to alpha)
 *  - White chalk/stamp on black background (uses luminance as alpha)
 */
export async function imageBytesToBrushTipDataUrl(
  bytes: Uint8Array,
  mime = 'image/png',
  maxDim = 224
): Promise<string> {
  if (/svg/i.test(mime)) {
    throw new Error('SVG brush tips are disabled for security. Please use PNG, WebP, or JPEG.');
  }
  const blob = bytesToBlob(bytes, mime);
  const url = URL.createObjectURL(blob);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image brush tip'));
      el.src = url;
    });

    const w = Math.max(8, img.naturalWidth || maxDim);
    const h = Math.max(8, img.naturalHeight || maxDim);
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const cw = Math.max(8, Math.round(w * scale));
    const ch = Math.max(8, Math.round(h * scale));

    canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable');

    ctx.drawImage(img, 0, 0, cw, ch);
    const imgData = ctx.getImageData(0, 0, cw, ch);
    const d = imgData.data;

    let transparentPixels = 0;
    let borderLumSum = 0;
    let borderCount = 0;
    const totalPixels = cw * ch;

    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const off = (y * cw + x) * 4;
        const a = d[off + 3];
        if (a < 235) transparentPixels++;
        if (x === 0 || y === 0 || x === cw - 1 || y === ch - 1) {
          borderLumSum += 0.299 * d[off] + 0.587 * d[off + 1] + 0.114 * d[off + 2];
          borderCount++;
        }
      }
    }

    const hasMeaningfulAlpha = transparentPixels > totalPixels * 0.04;
    const avgBorderLum = borderCount > 0 ? borderLumSum / borderCount : 255;

    let minL = 255;
    let maxL = 0;
    const computedAlpha = new Uint8Array(totalPixels);

    for (let i = 0; i < totalPixels; i++) {
      const off = i * 4;
      const lum = 0.299 * d[off] + 0.587 * d[off + 1] + 0.114 * d[off + 2];
      let a: number;
      if (hasMeaningfulAlpha) {
        a = d[off + 3];
      } else if (avgBorderLum >= 128) {
        // Dark brush mark on light/white paper background
        a = 255 - lum;
      } else {
        // Light/white brush mask on dark/black background (common for alpha stamps & Procreate Shape.png)
        a = lum;
      }
      computedAlpha[i] = Math.max(0, Math.min(255, Math.round(a)));
      if (computedAlpha[i] < minL) minL = computedAlpha[i];
      if (computedAlpha[i] > maxL) maxL = computedAlpha[i];
    }

    // Gently stretch contrast on opaque non-transparent images to eliminate faint paper tint
    const stretch = !hasMeaningfulAlpha && maxL - minL > 28;
    for (let i = 0; i < totalPixels; i++) {
      const off = i * 4;
      let a = computedAlpha[i];
      if (stretch) {
        a = Math.round(((a - minL) / (maxL - minL)) * 255);
        if (a < 14) a = 0;
      }
      d[off] = 255;
      d[off + 1] = 255;
      d[off + 2] = 255;
      d[off + 3] = a;
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    URL.revokeObjectURL(url);
  }
}

/**
 * Converts a seamless paper/pattern image into an opaque grayscale heightfield PNG data URL
 * (preserving luminance tooth values for brushEngine's getCustomGrainField).
 */
async function imageBytesToGrainDataUrl(
  bytes: Uint8Array,
  mime = 'image/png',
  maxDim = 256,
  invert = false
): Promise<string> {
  if (/svg/i.test(mime)) {
    throw new Error('SVG patterns are disabled for security.');
  }
  const blob = bytesToBlob(bytes, mime);
  const url = URL.createObjectURL(blob);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode pattern image'));
      el.src = url;
    });
    const w = Math.max(8, img.naturalWidth || maxDim);
    const h = Math.max(8, img.naturalHeight || maxDim);
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const cw = Math.max(8, Math.round(w * scale));
    const ch = Math.max(8, Math.round(h * scale));

    canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas unavailable');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    const imgData = ctx.getImageData(0, 0, cw, ch);
    const d = imgData.data;

    let minL = 255;
    let maxL = 0;
    const lums = new Uint8Array(cw * ch);
    for (let i = 0; i < lums.length; i++) {
      const off = i * 4;
      let lum = Math.round(0.299 * d[off] + 0.587 * d[off + 1] + 0.114 * d[off + 2]);
      if (invert) lum = 255 - lum;
      lums[i] = lum;
      if (lum < minL) minL = lum;
      if (lum > maxL) maxL = lum;
    }

    // Gently normalize contrast if the pattern has a narrow tonal range
    const span = maxL - minL;
    const stretch = span > 16 && span < 210;
    for (let i = 0; i < lums.length; i++) {
      const off = i * 4;
      const v = stretch ? Math.round(((lums[i] - minL) / span) * 255) : lums[i];
      d[off] = v;
      d[off + 1] = v;
      d[off + 2] = v;
      d[off + 3] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    URL.revokeObjectURL(url);
  }
}

/**
 * Decodes a GIMP / Krita binary `.pat` (GPAT v1) pattern file into a grayscale heightfield PNG data URL.
 */
function decodePatToGrainDataUrl(
  buffer: ArrayBuffer,
  maxDim = 256,
  invert = false
): string | null {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = view.getUint32(0, false);
  const version = view.getUint32(4, false);
  const width = view.getUint32(8, false);
  const height = view.getUint32(12, false);
  const bpp = view.getUint32(16, false);
  const magic = readCString(bytes, 20, 4);

  if (version !== 1 || magic !== 'GPAT') return null;
  if (headerSize < 24 || headerSize > 4096) return null;
  if (width <= 0 || height <= 0 || width > 2048 || height > 2048) return null;
  if (bpp < 1 || bpp > 4) return null;

  const pixelBytes = width * height * bpp;
  if (headerSize + pixelBytes > bytes.length) return null;

  const src = document.createElement('canvas');
  src.width = width;
  src.height = height;
  const sctx = src.getContext('2d');
  if (!sctx) return null;

  try {
    const img = sctx.createImageData(width, height);
    const out = img.data;
    const total = width * height;
    const lums = new Uint8Array(total);
    let minL = 255;
    let maxL = 0;

    for (let i = 0; i < total; i++) {
      const pOff = headerSize + i * bpp;
      let lum: number;
      if (bpp === 1) {
        lum = bytes[pOff] ?? 128;
      } else if (bpp === 2) {
        const g = bytes[pOff] ?? 128;
        const a = (bytes[pOff + 1] ?? 255) / 255;
        lum = Math.round(g * a + 255 * (1 - a));
      } else if (bpp === 3) {
        lum = Math.round(
          0.299 * (bytes[pOff] ?? 0) +
            0.587 * (bytes[pOff + 1] ?? 0) +
            0.114 * (bytes[pOff + 2] ?? 0)
        );
      } else {
        const a = (bytes[pOff + 3] ?? 255) / 255;
        const baseLum =
          0.299 * (bytes[pOff] ?? 0) +
          0.587 * (bytes[pOff + 1] ?? 0) +
          0.114 * (bytes[pOff + 2] ?? 0);
        lum = Math.round(baseLum * a + 255 * (1 - a));
      }
      if (invert) lum = 255 - lum;
      lums[i] = lum;
      if (lum < minL) minL = lum;
      if (lum > maxL) maxL = lum;
    }

    const span = maxL - minL;
    const stretch = span > 16 && span < 210;
    for (let i = 0; i < total; i++) {
      const off = i * 4;
      const v = stretch ? Math.round(((lums[i] - minL) / span) * 255) : lums[i];
      out[off] = v;
      out[off + 1] = v;
      out[off + 2] = v;
      out[off + 3] = 255;
    }

    sctx.putImageData(img, 0, 0);
    return downscaleCanvasToDataUrl(src, maxDim);
  } finally {
    src.width = 0;
    src.height = 0;
  }
}

/**
 * Downscales an embedded preset icon (e.g., Krita .kpp 200x200 PNG) into a compact thumbnail data URL.
 */
async function imageBytesToIconDataUrl(
  bytes: Uint8Array,
  mime = 'image/png',
  dim = 80
): Promise<string | undefined> {
  if (/svg/i.test(mime)) return undefined;
  const blob = bytesToBlob(bytes, mime);
  const url = URL.createObjectURL(blob);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode icon'));
      el.src = url;
    });
    if (img.naturalWidth < 16 || img.naturalHeight < 16) return undefined;
    canvas = document.createElement('canvas');
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // Center-crop square thumbnail preserving aspect ratio
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) * 0.5;
    const sy = (img.naturalHeight - side) * 0.5;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, dim, dim);
    const webp = canvas.toDataURL('image/webp', 0.84);
    if (webp.startsWith('data:image/webp')) return webp;
    return canvas.toDataURL('image/png');
  } catch {
    return undefined;
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    URL.revokeObjectURL(url);
  }
}

/* ─── GIMP .GBR Binary Brush Decoder (v1 & v2) ─── */

function decodeGbrAtOffset(
  bytes: Uint8Array,
  startOffset: number,
  fallbackName: string,
  index: number
): { preset: CustomBrushPreset; bytesRead: number; coverage: number } | null {
  if (startOffset + 28 > bytes.length) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset + startOffset, bytes.length - startOffset);
  const headerSize = view.getUint32(0, false);
  const version = view.getUint32(4, false);
  const width = view.getUint32(8, false);
  const height = view.getUint32(12, false);
  const bpp = view.getUint32(16, false);

  if (version !== 1 && version !== 2) return null;
  if (headerSize < 20 || headerSize > 4096) return null;
  if (width <= 0 || height <= 0 || width > 2048 || height > 2048) return null;
  if (bpp !== 1 && bpp !== 4) return null;

  let spacing = 0.16;
  let name = fallbackName;
  let headerBytes = 20;

  if (version === 2) {
    if (headerSize < 28) return null;
    const magic = readCString(bytes, startOffset + 20, 4);
    if (magic !== 'GIMP') return null;
    const rawSpacing = view.getUint32(24, false);
    if (rawSpacing > 0 && rawSpacing <= 500) {
      spacing = Math.max(0.06, Math.min(1.2, rawSpacing / 100));
    }
    headerBytes = 28;
  }

  const nameMax = Math.max(0, headerSize - headerBytes);
  if (nameMax > 0) {
    const parsedName = readCString(bytes, startOffset + headerBytes, nameMax);
    if (parsedName) name = parsedName;
  }

  const pixelBytes = width * height * bpp;
  const dataStart = startOffset + headerSize;
  if (dataStart + pixelBytes > bytes.length) return null;

  const pixels = bytes.subarray(dataStart, dataStart + pixelBytes);
  const tipResult = rgbaToAlphaTipDataUrl(pixels, width, height, bpp === 1);
  if (!tipResult) return null;

  return {
    preset: makePresetFromTip(tipResult.dataUrl, name, 'gbr', index, { spacing }),
    bytesRead: headerSize + pixelBytes,
    coverage: tipResult.coverage,
  };
}

function decodeGbrPack(buffer: ArrayBuffer, filename: string): DecodedBrushPack {
  const bytes = new Uint8Array(buffer);
  const packName = cleanBrushPackName(filename);
  const decoded = decodeGbrAtOffset(bytes, 0, packName, 0);
  if (!decoded) {
    throw new Error('Could not read GIMP .gbr brush file');
  }
  return {
    packName,
    formatLabel: 'GBR',
    sourceSubtitle: `GIMP .GBR (${decoded.preset.name})`,
    brushes: [decoded.preset],
  };
}

/* ─── GIMP .GIH Animated Image Hose Decoder ─── */

function decodeGihFrames(
  buffer: ArrayBuffer,
  packName: string
): Array<{ preset: CustomBrushPreset; coverage: number }> {
  const bytes = new Uint8Array(buffer);

  // Locate two newlines ending the text header
  let nlCount = 0;
  let pos = 0;
  while (pos < bytes.length && pos < 4096) {
    if (bytes[pos] === 0x0a) {
      nlCount++;
      if (nlCount === 2) {
        pos++;
        break;
      }
    }
    pos++;
  }

  const frames: Array<{ preset: CustomBrushPreset; coverage: number }> = [];
  let cursor = pos;
  while (cursor + 28 < bytes.length && frames.length < 48) {
    const res = decodeGbrAtOffset(
      bytes,
      cursor,
      `${packName} ${frames.length + 1}`,
      frames.length
    );
    if (!res) break;
    frames.push({ preset: res.preset, coverage: res.coverage });
    cursor += res.bytesRead;
  }
  return frames;
}

function pickRepresentativeGihFrame(
  frames: Array<{ preset: CustomBrushPreset; coverage: number }>
): CustomBrushPreset | null {
  if (frames.length === 0) return null;
  if (frames.length === 1) return frames[0].preset;
  // Sort by ink coverage and select around the 65th percentile so pressure/random hoses
  // use a richly defined mid-heavy bristle/splatter stamp instead of an empty/tiny frame 0.
  const sorted = [...frames].sort((a, b) => a.coverage - b.coverage);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.65));
  return sorted[idx].preset;
}

function decodeGihPack(buffer: ArrayBuffer, filename: string): DecodedBrushPack {
  const packName = cleanBrushPackName(filename);
  const frames = decodeGihFrames(buffer, packName);

  if (frames.length === 0) {
    throw new Error('No readable brush frames found inside .gih file');
  }
  return {
    packName,
    formatLabel: 'GIH',
    sourceSubtitle: `GIMP Hose .GIH (${frames.length} frames)`,
    brushes: frames.map((f) => f.preset),
  };
}

/* ─── GIMP .VBR Parametric Brush Decoder ─── */

function decodeVbrPack(text: string, filename: string): DecodedBrushPack {
  const packName = cleanBrushPackName(filename);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2 || !lines[0].toUpperCase().startsWith('GIMP-VBR')) {
    throw new Error('Not a valid GIMP .vbr parametric brush');
  }
  const name = lines[2] || packName;
  const nums = lines
    .slice(3)
    .map((l) => Number.parseFloat(l))
    .filter((n) => Number.isFinite(n));
  const spacing = nums[0] ? Math.max(0.05, Math.min(1.0, nums[0] / 100)) : 0.12;
  const radius = nums[1] ? Math.max(4, Math.min(180, nums[1] * 2)) : 32;
  const hardness = nums[2] !== undefined ? Math.max(0.1, Math.min(1, nums[2])) : 0.82;
  const aspect = nums[3] ? Math.max(1, Math.min(20, nums[3])) : 1;
  const angle = nums[4] ? nums[4] : 0;

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  let tipDataUrl = '';
  try {
    const ctx = c.getContext('2d');
    if (ctx) {
      const cx = size / 2;
      const cy = size / 2;
      const rx = size * 0.42;
      const ry = rx / aspect;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, rx * hardness * 0.85, 0, 0, rx);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    tipDataUrl = c.toDataURL('image/png');
  } finally {
    c.width = 0;
    c.height = 0;
  }
  const preset = makePresetFromTip(tipDataUrl, name, 'vbr', 0, {
    spacing,
    size: radius,
    hardness,
    roundness: Math.max(0.15, 1 / aspect),
    angle,
  });
  return {
    packName,
    formatLabel: 'VBR',
    sourceSubtitle: `GIMP Parametric .VBR`,
    brushes: [preset],
  };
}

/* ─── MyPaint .MYB JSON Brush Decoder (1.x & 2.x Curve Aware) ─── */

interface MybSettingEntry {
  base_value?: number;
  inputs?: Record<string, unknown>;
}

function clampCodec(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function extractMybCurvePoints(entry: MybSettingEntry | undefined, inputKey: string): [number, number][] {
  if (!entry?.inputs || typeof entry.inputs !== 'object') return [];
  const raw = entry.inputs[inputKey];
  if (!Array.isArray(raw)) return [];
  const pts: [number, number][] = [];
  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) {
      const x = Number(item[0]);
      const y = Number(item[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
    }
  }
  return pts.sort((a, b) => a[0] - b[0]);
}

function summarizeMybCurve(pts: [number, number][]): {
  has: boolean;
  minY: number;
  maxY: number;
  span: number;
  startY: number;
  midY: number;
  endY: number;
  gamma: number;
} {
  if (pts.length === 0) {
    return { has: false, minY: 0, maxY: 0, span: 0, startY: 0, midY: 0, endY: 0, gamma: 1 };
  }
  let minY = pts[0][1];
  let maxY = pts[0][1];
  for (const [, y] of pts) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = maxY - minY;
  const startY = pts[0][1];
  const endY = pts[pts.length - 1][1];
  const midPt = pts[Math.floor(pts.length / 2)];
  const midY = midPt ? midPt[1] : (startY + endY) * 0.5;
  let gamma = 1;
  if (Math.abs(endY - startY) > 0.08) {
    const normMid = clampCodec((midY - startY) / (endY - startY), 0.12, 0.88);
    gamma = clampCodec(Math.log(normMid) / Math.log(0.5), 0.55, 2.6);
  }
  return { has: true, minY, maxY, span, startY, midY, endY, gamma };
}

function resolveMybTipAndGrain(
  label: string,
  group: string,
  stats: {
    size: number;
    hardness: number;
    opacity: number;
    smudge: number;
    scatter: number;
    ellipticalRatio: number;
    hasDirection: boolean;
  }
): {
  baseTool: BrushToolType;
  tipId: ProceduralTipId;
  grainId?: SeamlessGrainId;
  grainDepth: number;
  grainScale: number;
} {
  const hint = `${group} ${label}`.toLowerCase();

  if (/(splat|spatter|spray|flick|drip|speck)/.test(hint)) {
    return {
      baseTool: 'ink',
      tipId: 'crispInkNib',
      grainId: 'noiseSpeckleGrit',
      grainDepth: 0.34,
      grainScale: 1.1,
    };
  }
  if (/(stippl|grain|noise|sand|dust|chalk_dust|sponge)/.test(hint)) {
    return {
      baseTool: 'pastel',
      tipId: 'charcoalChunk',
      grainId: 'noiseSpeckleGrit',
      grainDepth: 0.58,
      grainScale: 1.15,
    };
  }
  if (/(leaf|foliage|tree|bush|plant|nature|moss|grass)/.test(hint)) {
    return {
      baseTool: 'brush',
      tipId: 'filbertBristle',
      grainId: 'roughCottonRag',
      grainDepth: 0.24,
      grainScale: 1,
    };
  }
  if (/(cloud|puff|smoke|steam|airbrush|soft_blur|mist|fog)/.test(hint)) {
    return {
      baseTool: 'airbrush',
      tipId: 'softAirbrush',
      grainId: 'noiseSpeckleGrit',
      grainDepth: 0.14,
      grainScale: 1.2,
    };
  }
  if (/(pencil|graphite|lead|hb|2b|4b|6b|sketch|conte|crayon|draft)/.test(hint)) {
    return {
      baseTool: 'pencil',
      tipId: 'graphitePencilCore',
      grainId: /(rough|tooth|sketch|conte)/.test(hint) ? 'roughCottonRag' : 'fineToothSketchbook',
      grainDepth: 0.62,
      grainScale: 1.2,
    };
  }
  if (/(charcoal|carbon|vine|pastel|chalk|stump|tortillon|smear_dry)/.test(hint)) {
    return {
      baseTool: /pastel|chalk/.test(hint) ? 'pastel' : 'charcoal',
      tipId: 'charcoalChunk',
      grainId: 'laidCharcoalPaper',
      grainDepth: 0.72,
      grainScale: 1.25,
    };
  }
  if (/(callig|fountain|chisel_nib|nib|italic|broad_pen)/.test(hint) || (!stats.hasDirection && stats.ellipticalRatio > 1.8 && stats.hardness > 0.7)) {
    return {
      baseTool: 'ink',
      tipId: 'chiselCalligraphy',
      grainId: 'fineToothSketchbook',
      grainDepth: 0.08,
      grainScale: 1,
    };
  }
  if (/(marker|felt|highlight|copic)/.test(hint)) {
    return {
      baseTool: 'marker',
      tipId: 'chiselMarker',
      grainId: 'fineToothSketchbook',
      grainDepth: 0.12,
      grainScale: 1.05,
    };
  }
  if (/(hatch|crosshatch|etch|engrav|crowquill)/.test(hint)) {
    return {
      baseTool: 'pen',
      tipId: 'crispInkNib',
      grainId: 'crossHatchFiber',
      grainDepth: 0.36,
      grainScale: 1.1,
    };
  }
  if (/(water|wash|wet|aquarell|bloom|glaze|sumi)/.test(hint)) {
    return {
      baseTool: 'water',
      tipId: 'watercolorBloom',
      grainId: 'coldPressWatercolor',
      grainDepth: 0.42,
      grainScale: 1.15,
    };
  }
  if (/(fan|rake|comb|bristle_dry)/.test(hint)) {
    return {
      baseTool: 'acrylic',
      tipId: 'flatBristle',
      grainId: 'stretchedCanvasWeave',
      grainDepth: 0.44,
      grainScale: 1.05,
    };
  }
  if (/(gouache|dry_brush|impasto|knife|acrylic|palette)/.test(hint)) {
    return {
      baseTool: 'acrylic',
      tipId: 'flatBristle',
      grainId: 'stretchedCanvasWeave',
      grainDepth: 0.46,
      grainScale: 1.05,
    };
  }
  if (/(oil|filbert|blender|smudge|blend|paint|fur|hair)/.test(hint) || stats.smudge >= 0.45) {
    return {
      baseTool: 'oil',
      tipId: stats.ellipticalRatio > 1.35 ? 'flatBristle' : 'filbertBristle',
      grainId: 'stretchedCanvasWeave',
      grainDepth: 0.32,
      grainScale: 1.05,
    };
  }
  if (/(ink|pen|liner|fineliner|ballpoint|biro|gpen|g-pen|manga|rapidograph|rotring|tech)/.test(hint) || stats.size <= 14) {
    return {
      baseTool: /(ballpoint|liner|tech|rapidograph|rotring)/.test(hint) ? 'pen' : 'ink',
      tipId: 'crispInkNib',
      grainId: /ballpoint|biro/.test(hint) ? 'fineToothSketchbook' : undefined,
      grainDepth: /ballpoint|biro/.test(hint) ? 0.24 : 0.03,
      grainScale: 1,
    };
  }
  if (stats.hardness < 0.35 && stats.opacity < 0.5) {
    return {
      baseTool: 'airbrush',
      tipId: 'softAirbrush',
      grainId: 'noiseSpeckleGrit',
      grainDepth: 0.12,
      grainScale: 1.15,
    };
  }
  return {
    baseTool: stats.scatter > 0.35 ? 'pastel' : 'brush',
    tipId: stats.ellipticalRatio > 1.35 ? 'flatBristle' : 'filbertBristle',
    grainId: stats.scatter > 0.35 ? 'roughCottonRag' : 'stretchedCanvasWeave',
    grainDepth: stats.scatter > 0.35 ? 0.48 : 0.24,
    grainScale: 1,
  };
}

export function decodeMybPack(text: string, filename: string): DecodedBrushPack {
  const parsed = JSON.parse(text) as {
    comment?: string;
    group?: string;
    version?: number;
    settings?: Record<string, MybSettingEntry>;
  };
  if (!parsed || typeof parsed !== 'object' || !parsed.settings) {
    throw new Error('Not a valid MyPaint .myb brush');
  }

  const packName = cleanBrushPackName(filename);
  const group = typeof parsed.group === 'string' ? parsed.group : '';
  const s = parsed.settings;

  const radEntry = s.radius_logarithmic;
  const radLogBase = radEntry?.base_value ?? 2.2;
  const radPressureCurve = summarizeMybCurve(extractMybCurvePoints(radEntry, 'pressure'));
  const maxRadLog = radLogBase + (radPressureCurve.has ? Math.max(0, radPressureCurve.maxY) : 0);
  const minRadLog = radLogBase + (radPressureCurve.has ? Math.min(0, radPressureCurve.minY) : 0);
  const size = Math.round(clampCodec(Math.exp(maxRadLog) * 2.1, 2, 220));
  const rawMinRatio =
    radPressureCurve.has && maxRadLog > minRadLog
      ? Math.exp(minRadLog) / Math.max(0.01, Math.exp(maxRadLog))
      : radPressureCurve.has && radPressureCurve.span > 0.12
      ? 0.24
      : 0.78;
  const minSize = clampCodec(rawMinRatio, 0.06, 0.94);
  const pressureSize = radPressureCurve.has
    ? clampCodec(1 - minSize + 0.12, 0.18, 0.98)
    : 0.32;
  const pressureCurveGamma = radPressureCurve.has ? radPressureCurve.gamma : 1;

  const opEntry = s.opaque;
  const opMulEntry = s.opaque_multiply;
  const baseOpaque = opEntry?.base_value ?? 0.9;
  const opMulBase = opMulEntry?.base_value ?? 1;
  const opacity = clampCodec(baseOpaque * Math.max(0.18, Math.min(1, opMulBase)), 0.08, 1);
  const opCurve = summarizeMybCurve(extractMybCurvePoints(opEntry, 'pressure'));
  const opMulCurve = summarizeMybCurve(extractMybCurvePoints(opMulEntry, 'pressure'));
  const pressureOpacity = opCurve.has || opMulCurve.has
    ? clampCodec(Math.max(opCurve.span, opMulCurve.span) * 0.75, 0.15, 0.9)
    : 0.16;

  const hardnessRaw = s.hardness?.base_value ?? 0.8;
  const antiAlias = s.anti_aliasing?.base_value ?? 1;
  const hardness = clampCodec(hardnessRaw * 0.86 + clampCodec(1 - antiAlias * 0.08, 0, 1) * 0.14, 0.06, 0.99);

  const dabsBasic = s.dabs_per_basic_radius?.base_value ?? 2.4;
  const dabsActual = s.dabs_per_actual_radius?.base_value ?? 0;
  const effectiveDabs = Math.max(dabsBasic, dabsActual);
  const spacing = clampCodec(1 / Math.max(1.15, effectiveDabs * 1.45), 0.03, 0.85);

  const ellRatio = Math.max(1, s.elliptical_dab_ratio?.base_value ?? 1);
  const roundness = clampCodec(1 / ellRatio, 0.16, 1);
  const rawAngle = s.elliptical_dab_angle?.base_value ?? 0;
  const angle = Math.abs(rawAngle) <= 180 ? rawAngle : ((rawAngle + 180) % 360) - 180;
  const dirPts = extractMybCurvePoints(s.elliptical_dab_angle, 'direction');
  const tiltDeclPts = extractMybCurvePoints(s.elliptical_dab_angle, 'tilt_declination');
  const radTiltPts = extractMybCurvePoints(radEntry, 'tilt_declination');
  const hasDirection = dirPts.length > 0;
  const nibAngleMode: BrushShaderParams['nibAngleMode'] =
    !hasDirection && ellRatio > 1.25 ? 'fixedAngle' : 'followStroke';
  const tiltAngle = tiltDeclPts.length > 0 ? clampCodec(summarizeMybCurve(tiltDeclPts).span / 90, 0.2, 0.95) : 0;
  const tiltSize = radTiltPts.length > 0 ? clampCodec(summarizeMybCurve(radTiltPts).span * 0.45, 0.18, 0.95) : 0;

  const offsetRand = s.offset_by_random?.base_value ?? 0;
  const offsetSpeed = s.offset_by_speed?.base_value ?? 0;
  const radRandPts = extractMybCurvePoints(radEntry, 'random');
  const angRandPts = extractMybCurvePoints(s.elliptical_dab_angle, 'random');
  const opRandPts = extractMybCurvePoints(opEntry, 'random');
  const scatter = clampCodec(offsetRand * 0.42 + offsetSpeed * 0.22, 0, 0.95);
  const sizeJitter = radRandPts.length > 0 ? clampCodec(summarizeMybCurve(radRandPts).span * 0.42, 0.04, 0.85) : clampCodec(offsetRand * 0.18, 0, 0.45);
  const angleJitter = angRandPts.length > 0 ? clampCodec(summarizeMybCurve(angRandPts).span / 180, 0.05, 1) : 0;
  const opacityJitter = opRandPts.length > 0 ? clampCodec(summarizeMybCurve(opRandPts).span * 0.55, 0.04, 0.8) : 0;

  const tracking = Math.max(s.slow_tracking?.base_value ?? 0, s.slow_tracking_per_dab?.base_value ?? 0);
  const streamline = clampCodec(tracking / 6.5, 0, 0.92);
  const smoothing = clampCodec(0.18 + tracking / 9.5, 0.16, 0.88);

  const smudge = clampCodec(s.smudge?.base_value ?? 0, 0, 1);
  const smudgeLen = clampCodec(s.smudge_length?.base_value ?? 0.5, 0, 1);
  const smudgeRadLog = s.smudge_radius_log?.base_value ?? 0;
  const wetness = smudge > 0.04 ? clampCodec(smudge * 0.8 + smudgeLen * 0.2 + Math.max(0, smudgeRadLog) * 0.08, 0.12, 0.96) : 0;
  const mixSpeed = smudge > 0.04 ? clampCodec(0.28 + smudge * 0.68, 0.2, 0.95) : 0;

  const radSpeed1 = summarizeMybCurve(extractMybCurvePoints(radEntry, 'speed1'));
  const radSpeed2 = summarizeMybCurve(extractMybCurvePoints(radEntry, 'speed2'));
  const opSpeed1 = summarizeMybCurve(extractMybCurvePoints(opEntry, 'speed1'));
  const opSpeed2 = summarizeMybCurve(extractMybCurvePoints(opEntry, 'speed2'));
  const velocityToSize =
    radSpeed1.has || radSpeed2.has
      ? clampCodec((Math.abs(radSpeed1.span) + Math.abs(radSpeed2.span)) * 0.28, 0, 0.72)
      : 0;
  const velocityToDryBreak =
    opSpeed1.has || opSpeed2.has
      ? clampCodec((Math.abs(opSpeed1.span) + Math.abs(opSpeed2.span)) * 0.48, 0, 0.8)
      : 0;

  const hint = `${group} ${packName}`.toLowerCase();
  const isGlazeBuildUp =
    opacity < 0.78 && /(ballpoint|biro|water|wash|marker|highlight|glaze|pastel|airbrush)/.test(hint);

  const matched = resolveMybTipAndGrain(packName, group, {
    size,
    hardness,
    opacity,
    smudge,
    scatter,
    ellipticalRatio: ellRatio,
    hasDirection,
  });

  const taper =
    radPressureCurve.has && minSize < 0.45
      ? clampCodec(0.92 - minSize * 0.55, 0.35, 0.92)
      : clampCodec(0.2 + (1 - hardness) * 0.25, 0.12, 0.62);

  const preset = makePresetFromTip('', packName, 'myb', 0, {
    baseTool: matched.baseTool,
    proceduralTipId: matched.tipId,
    grainTextureId: matched.grainId,
    grainDepth: matched.grainDepth,
    grainScale: matched.grainScale,
    size,
    opacity: 1,
    hardness,
    spacing,
    scatter,
    sizeJitter,
    angleJitter,
    opacityJitter,
    roundness,
    angle,
    nibAngleMode,
    followStrokeAngle: nibAngleMode === 'followStroke',
    streamline,
    smoothing,
    taper,
    thinness: clampCodec(1 - minSize, 0.1, 0.88),
    minSize,
    pressureSize,
    pressureOpacity,
    pressureCurveGamma,
    tiltSize,
    tiltAngle,
    velocityToSize,
    velocityToDryBreak,
    strokeGlazeMode: isGlazeBuildUp,
    wetness,
    mixSpeed,
    pigmentMixing: true,
    sourceKind: 'userImported',
  });

  return {
    packName,
    formatLabel: 'MYB',
    sourceSubtitle: group ? `MyPaint .MYB (${group})` : 'MyPaint .MYB',
    brushes: [preset],
  };
}

/* ─── Embedded PNG Carver (for Krita .KPP and Clip Studio .SUT) ─── */

function extractEmbeddedPngs(bytes: Uint8Array, maxCount = 8): Uint8Array[] {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const iend = [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
  const found: Uint8Array[] = [];
  let i = 0;

  while (i + 16 < bytes.length && found.length < maxCount) {
    let match = true;
    for (let k = 0; k < 8; k++) {
      if (bytes[i + k] !== sig[k]) {
        match = false;
        break;
      }
    }
    if (!match) {
      i++;
      continue;
    }

    let endIdx = -1;
    for (let j = i + 8; j + 8 <= bytes.length; j++) {
      let endMatch = true;
      for (let k = 0; k < 8; k++) {
        if (bytes[j + k] !== iend[k]) {
          endMatch = false;
          break;
        }
      }
      if (endMatch) {
        endIdx = j + 8;
        break;
      }
    }
    if (endIdx < 0) break;
    if (endIdx - i > 128 && endIdx - i < 8 * 1024 * 1024) {
      found.push(bytes.subarray(i, endIdx));
    }
    i = endIdx;
  }
  return found;
}

/* ─── PNG Text Chunk Reader (tEXt / iTXt / zTXt) for Krita .KPP & .BUNDLE ─── */

async function inflateZlibBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      const copy = new Uint8Array(compressed.byteLength);
      copy.set(compressed);
      void writer.write(copy);
      void writer.close();
      const out = await new Response(ds.readable).arrayBuffer();
      if (out.byteLength > 0) return new Uint8Array(out);
    } catch {
      // Try next deflate format
    }
  }
  return null;
}

function unescapeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

async function extractPngTextChunks(bytes: Uint8Array): Promise<Record<string, string>> {
  const chunks: Record<string, string> = {};
  if (
    bytes.length < 16 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return chunks;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const latin1 = new TextDecoder('latin1');
  const utf8 = new TextDecoder('utf-8');
  let pos = 8;

  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos, false);
    const type = latin1.decode(bytes.subarray(pos + 4, pos + 8));
    const dataStart = pos + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > bytes.length) break;

    if (type === 'tEXt' && length > 1 && length < 2 * 1024 * 1024) {
      const data = bytes.subarray(dataStart, dataEnd);
      const nul = data.indexOf(0);
      if (nul > 0) {
        const key = latin1.decode(data.subarray(0, nul)).toLowerCase();
        const val = utf8.decode(data.subarray(nul + 1));
        chunks[key] = val;
      }
    } else if (type === 'zTXt' && length > 3 && length < 2 * 1024 * 1024) {
      const data = bytes.subarray(dataStart, dataEnd);
      const nul = data.indexOf(0);
      if (nul > 0 && nul + 2 < data.length) {
        const key = latin1.decode(data.subarray(0, nul)).toLowerCase();
        const inflated = await inflateZlibBytes(data.subarray(nul + 2));
        if (inflated) {
          chunks[key] = utf8.decode(inflated);
        }
      }
    } else if (type === 'iTXt' && length > 5 && length < 2 * 1024 * 1024) {
      const data = bytes.subarray(dataStart, dataEnd);
      const nul1 = data.indexOf(0);
      if (nul1 > 0 && nul1 + 3 < data.length) {
        const key = latin1.decode(data.subarray(0, nul1)).toLowerCase();
        const compressed = data[nul1 + 1] === 1;
        let cursor = nul1 + 3; // skip compFlag + compMethod
        const nulLang = data.indexOf(0, cursor);
        if (nulLang >= 0) {
          cursor = nulLang + 1;
          const nulTrans = data.indexOf(0, cursor);
          if (nulTrans >= 0) {
            cursor = nulTrans + 1;
            const payload = data.subarray(cursor);
            if (compressed) {
              const inflated = await inflateZlibBytes(payload);
              if (inflated) chunks[key] = utf8.decode(inflated);
            } else {
              chunks[key] = utf8.decode(payload);
            }
          }
        }
      }
    } else if (type === 'IEND') {
      break;
    }

    pos = dataEnd + 4;
  }

  return chunks;
}

interface ParsedKritaPresetMeta {
  name: string;
  paintOp: string;
  brushType: string;
  tipFilename: string | null;
  patternFilename: string | null;
  patternEnabled: boolean;
  patternScale: number;
  patternInvert: boolean;
  size: number;
  opacity: number;
  spacing: number;
  hasExplicitSpacing: boolean;
  hardness: number;
  roundness: number;
  angle: number;
  angleJitter: number;
  fadeRate: number;
  grainDepth: number;
  wetness: number;
  mixSpeed: number;
  scatter: number;
  pressureSize: number;
  pressureOpacity: number;
  tiltSize: number;
  tiltAngle: number;
  followStrokeAngle: boolean;
  nibAngleMode: BrushShaderParams['nibAngleMode'];
  kritaPresetRole: BrushShaderParams['kritaPresetRole'];
  hasPresetXml: boolean;
}

function cleanKritaPresetDisplayName(raw: string): string {
  return raw
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function parseKritaKppMetadata(
  bytes: Uint8Array,
  fallbackName: string
): Promise<ParsedKritaPresetMeta> {
  const chunks = await extractPngTextChunks(bytes);
  const rawPreset = chunks.preset || Object.values(chunks).join('\n');
  const fallbackAscii = rawPreset ? '' : new TextDecoder('latin1').decode(bytes);
  // Double-unescape because Krita embeds brush_definition XML escaped inside <param>
  const combined = unescapeXmlEntities(unescapeXmlEntities(rawPreset || fallbackAscii));
  const hasPresetXml =
    Boolean(chunks.preset) ||
    /<Preset\b|paintopid=|brush_definition|BrushSize/i.test(combined);

  let name = cleanKritaPresetDisplayName(fallbackName);
  const presetNameMatch = combined.match(/<Preset\b[^>]*\bname=["']([^"']{1,72})["']/i);
  if (presetNameMatch?.[1]?.trim()) {
    name = cleanKritaPresetDisplayName(presetNameMatch[1]);
  }

  const paintOp =
    combined.match(/paintopid=["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? 'paintbrush';
  const brushType =
    combined.match(/<Brush\b[^>]*\btype=["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? '';

  const tipFilenameMatch =
    combined.match(/<Brush\b[^>]*\bfilename=["']([^"']+)["']/i) ??
    combined.match(/brush_definition[\s\S]{0,600}?filename=["']([^"']+)["']/i);
  const tipFilename = tipFilenameMatch?.[1]?.trim() || null;

  const patternFilenameMatch =
    combined.match(/name=["']Texture\/Pattern\/PatternFileName["'][^>]*>([^<]+)</i) ??
    combined.match(/name=["']Pattern\/PatternFileName["'][^>]*>([^<]+)</i) ??
    combined.match(/name=["']Texture\/Pattern\/Name["'][^>]*>([^<]+)</i);
  const patternFilename = patternFilenameMatch?.[1]?.trim() || null;
  const patternEnabled =
    /name=["']Texture\/Pattern\/Enabled["'][^>]*>true</i.test(combined) ||
    /name=["']Pattern\/Enabled["'][^>]*>true</i.test(combined);
  const patternInvert =
    /name=["']Texture\/Pattern\/Invert["'][^>]*>true</i.test(combined);

  const compositeOp =
    combined.match(/name=["']CompositeOp["'][^>]*>([^<]+)</i)?.[1]?.trim().toLowerCase() ?? '';
  const isEraserMode =
    compositeOp === 'erase' ||
    /name=["']EraserMode["'][^>]*>true</i.test(combined) ||
    /\beraser\b/i.test(name);

  let size = 44;
  let opacity = 0.92;
  let spacing = 0.1;
  let hasExplicitSpacing = false;
  let hardness = 0.88;
  let roundness = 1;
  let angle = 0;
  let angleJitter = 0.04;
  let fadeRate = 0;
  let grainDepth = 0;
  let patternScale = 1;
  let wetness = 0;
  let mixSpeed = 0;
  let scatter = 0;
  let pressureSize = 0.72;
  let pressureOpacity = 0.26;
  let tiltSize = 0;
  let tiltAngle = 0;
  let followStrokeAngle = false;
  let nibAngleMode: BrushShaderParams['nibAngleMode'] = 'fixedAngle';

  const readParam = (patterns: RegExp[]): number | null => {
    for (const re of patterns) {
      const m = combined.match(re);
      if (m?.[1]) {
        const v = Number.parseFloat(m[1]);
        if (Number.isFinite(v)) return v;
      }
    }
    return null;
  };

  const sz = readParam([
    /<MaskGenerator\b[^>]*\bdiameter=["']([0-9.]+)["']/i,
    /<Brush\b[^>]*\bscale=["']([0-9.]+)["']/i,
    /diameter=["']([0-9.]+)["']/i,
    /BrushSize[^>]*>([0-9.]+)</i,
    /name=["']size["'][^>]*>([0-9.]+)</i,
  ]);
  if (sz !== null && sz >= 1 && sz <= 800) {
    size = Math.round(clampCodec(sz, 3, 220));
  }

  const ratio = readParam([
    /<MaskGenerator\b[^>]*\bratio=["']([0-9.]+)["']/i,
    /\bratio=["']([0-9.]+)["']/i,
  ]);
  if (ratio !== null && ratio >= 0.08 && ratio <= 1) {
    roundness = clampCodec(ratio, 0.12, 1);
  }

  const op = readParam([
    /name=["']OpacityValue["'][^>]*>([0-9.]+)</i,
    /name=["']FlowValue["'][^>]*>([0-9.]+)</i,
    /opacity["']?\s*[:=]\s*["']?([0-9.]+)/i,
  ]);
  if (op !== null && op > 0.04 && op <= 1) opacity = op;

  const useAutoSpacing = /<Brush\b[^>]*\buseAutoSpacing=["']true["']/i.test(combined);
  const autoSpacingCoeff = readParam([
    /<Brush\b[^>]*\bautoSpacingCoeff=["']([0-9.]+)["']/i,
  ]);
  const explicitBrushSpacing = readParam([
    /<Brush\b[^>]*\bspacing=["']([0-9.]+)["']/i,
    /name=["']Spacing["'][^>]*>([0-9.]+)</i,
  ]);
  if (useAutoSpacing) {
    const coeff = autoSpacingCoeff !== null ? autoSpacingCoeff : 1;
    spacing = clampCodec(0.06 + coeff * 0.08, 0.04, 0.34);
    hasExplicitSpacing = true;
  } else if (explicitBrushSpacing !== null && explicitBrushSpacing >= 0.01 && explicitBrushSpacing <= 2) {
    spacing = clampCodec(explicitBrushSpacing, 0.03, 0.85);
    hasExplicitSpacing = true;
  }

  const maskType =
    combined.match(/<MaskGenerator\b[^>]*\btype=["']([^"']+)["']/i)?.[1]?.toLowerCase() ?? '';
  const soft = readParam([
    /softness["']?\s*[:=]\s*["']?([0-9.]+)/i,
    /hardness["']?\s*[:=]\s*["']?([0-9.]+)/i,
  ]);
  if (soft !== null) {
    hardness = clampCodec(soft > 1 ? soft / 100 : soft, 0.08, 0.99);
  }
  if (maskType === 'gaussian' || maskType === 'soft') {
    hardness = Math.min(hardness, 0.32);
  }

  const fade = readParam([
    /\bhfade=["']([0-9.]+)["']/i,
    /\bfade=["']([0-9.]+)["']/i,
    /name=["']fade["'][^>]*>([0-9.]+)</i,
  ]);
  if (fade !== null && fade >= 0 && fade <= 1) {
    fadeRate = clampCodec(1 - fade, 0, 0.82);
    if (soft === null) hardness = clampCodec(0.22 + fade * 0.76, 0.1, 0.98);
  }

  const rot = readParam([
    /<Brush\b[^>]*\bangle=["'](-?[0-9.]+)["']/i,
    /BrushRotation[^>]*>(-?[0-9.]+)</i,
  ]);
  if (rot !== null && Math.abs(rot) <= 360) {
    // Krita stores Brush angle in radians when small (< 6.3) or degrees
    angle = Math.abs(rot) <= Math.PI * 2 + 0.01 ? (rot * 180) / Math.PI : rot;
  }

  const hasDrawingAngle =
    /RotationOption[\s\S]{0,400}?(DrawingAngle|drawingangle)/i.test(combined) ||
    /name=["']RotationValue["'][\s\S]{0,200}?DrawingAngle/i.test(combined);
  const hasFuzzyRotation =
    /RotationOption[\s\S]{0,400}?(FuzzyDab|FuzzyStroke|fuzzy)/i.test(combined);
  if (hasDrawingAngle) {
    followStrokeAngle = true;
    nibAngleMode = 'followStroke';
  }
  if (hasFuzzyRotation) {
    angleJitter = 0.72;
  } else if (/(texture|splatter|spray|sponge|chalk|foliage|stamp|spatter)/i.test(name)) {
    angleJitter = 0.55;
  } else if (/(bristle|dry|rake|flat|knife)/i.test(name)) {
    followStrokeAngle = true;
    nibAngleMode = 'followStroke';
    angleJitter = 0.08;
  }

  const texScale = readParam([
    /name=["']Texture\/Pattern\/Scale["'][^>]*>([0-9.]+)</i,
  ]);
  if (texScale !== null && texScale > 0.05 && texScale <= 10) {
    patternScale = clampCodec(texScale, 0.25, 3.5);
  }

  const texStrength = readParam([
    /Texture\/Pattern\/Strength["'][^>]*>([0-9.]+)</i,
    /Texture\/Strength["'][^>]*>([0-9.]+)</i,
    /Pattern\/Strength["'][^>]*>([0-9.]+)</i,
  ]);
  if (patternEnabled || patternFilename) {
    if (texStrength !== null && texStrength >= 0 && texStrength <= 1) {
      grainDepth = clampCodec(Math.max(0.28, texStrength), 0, 0.94);
    } else {
      grainDepth = 0.52;
    }
  }

  const smudgeRate = readParam([
    /name=["']SmudgeRateValue["'][^>]*>([0-9.]+)</i,
    /SmudgeRate["'][^>]*>([0-9.]+)</i,
    /smudge_rate["']?\s*[:=]\s*["']?([0-9.]+)/i,
  ]);
  const colorRate = readParam([
    /name=["']ColorRateValue["'][^>]*>([0-9.]+)</i,
    /ColorRate["'][^>]*>([0-9.]+)</i,
  ]);
  const isColorSmudge = paintOp.includes('smudge');
  const isPureBlender =
    !isEraserMode &&
    ((isColorSmudge && colorRate !== null && colorRate <= 0.08) ||
      /\b(blender|blend[-_ ]|blur)\b/i.test(name));
  const isSmudgePainter =
    !isEraserMode && !isPureBlender && (isColorSmudge || /\bsmudge\b/i.test(name));

  if (isPureBlender) {
    wetness = clampCodec(smudgeRate ?? 0.86, 0.55, 0.96);
    mixSpeed = clampCodec(0.68 + wetness * 0.28, 0.58, 0.96);
    opacity = Math.min(opacity, 0.62);
  } else if (smudgeRate !== null && smudgeRate > 0.02 && smudgeRate <= 1) {
    wetness = clampCodec(smudgeRate, 0.18, 0.94);
    mixSpeed = clampCodec(0.28 + smudgeRate * 0.65, 0.22, 0.94);
  } else if (isSmudgePainter) {
    wetness = 0.64;
    mixSpeed = 0.68;
  }

  const scatterEnabled = /name=["']Scattering\/Enabled["'][^>]*>true</i.test(combined);
  const scatterVal = readParam([
    /name=["']ScatteringValue["'][^>]*>([0-9.]+)</i,
    /name=["']Scattering\/Scatter["'][^>]*>([0-9.]+)</i,
    /ScatteringValue["'][^>]*>([0-9.]+)</i,
  ]);
  if ((scatterEnabled || scatterVal !== null) && scatterVal !== null && scatterVal > 0.01) {
    scatter = clampCodec(scatterVal > 1 ? scatterVal / 5 : scatterVal, 0.04, 0.82);
  } else if (/(splatter|spatter|spray|stars|snow|dots|speckle)/i.test(name)) {
    scatter = Math.max(scatter, 0.42);
  }

  const hasPressure = /Pressure|sensor=["']pressure["']|UsePressure[^>]*>true/i.test(combined);
  const hasTilt = /TiltElevation|TiltDirection|sensor=["']tilt|UseTilt[^>]*>true/i.test(combined);
  if (hasPresetXml && !hasPressure) {
    pressureSize = 0.28;
    pressureOpacity = 0.1;
  } else {
    pressureSize = 0.78;
    pressureOpacity = 0.34;
  }
  if (hasTilt) {
    tiltSize = 0.55;
    tiltAngle = 0.6;
  }

  const kritaPresetRole: BrushShaderParams['kritaPresetRole'] = isEraserMode
    ? 'eraser'
    : isPureBlender
    ? 'blender'
    : isSmudgePainter
    ? 'smudge'
    : 'paint';

  return {
    name,
    paintOp,
    brushType,
    tipFilename,
    patternFilename,
    patternEnabled: patternEnabled || Boolean(patternFilename) || grainDepth > 0.12,
    patternScale,
    patternInvert,
    size,
    opacity,
    spacing,
    hasExplicitSpacing,
    hardness,
    roundness,
    angle,
    angleJitter,
    fadeRate,
    grainDepth,
    wetness,
    mixSpeed,
    scatter,
    pressureSize,
    pressureOpacity,
    tiltSize,
    tiltAngle,
    followStrokeAngle,
    nibAngleMode,
    kritaPresetRole,
    hasPresetXml,
  };
}

function buildPresetFromKritaMeta(
  meta: ParsedKritaPresetMeta,
  index: number,
  resolvedTipUrl?: string,
  resolvedGrainUrl?: string,
  tipSpacingOverride?: number,
  iconDataUrl?: string
): CustomBrushPreset {
  const hint = `${meta.name} ${meta.paintOp}`.toLowerCase();
  const matched = resolveMybTipAndGrain(meta.name, meta.paintOp || 'krita', {
    size: meta.size,
    hardness: meta.hardness,
    opacity: meta.opacity,
    smudge: meta.wetness,
    scatter: meta.scatter,
    ellipticalRatio: meta.roundness < 0.95 ? 1 / Math.max(0.15, meta.roundness) : 1,
    hasDirection: meta.followStrokeAngle,
  });

  let baseTool: BrushToolType = matched.baseTool;
  if (meta.kritaPresetRole === 'eraser') {
    baseTool = meta.hardness < 0.5 ? 'airbrush' : 'brush';
  } else if (meta.kritaPresetRole === 'blender' || meta.kritaPresetRole === 'smudge') {
    baseTool = 'oil';
  } else if (/(watercolor|water|wash|aquarelle)/.test(hint)) {
    baseTool = 'water';
  } else if (/(charcoal)/.test(hint)) {
    baseTool = 'charcoal';
  } else if (/(chalk|pastel)/.test(hint)) {
    baseTool = 'pastel';
  } else if (/(pencil|graphite|sketch|crayon)/.test(hint)) {
    baseTool = 'pencil';
  } else if (/(ink|pen|liner|callig|gpen|fineliner|comic|manga)/.test(hint)) {
    baseTool = 'ink';
  } else if (/(airbrush|soft|glow|cloud|smoke)/.test(hint)) {
    baseTool = 'airbrush';
  } else if (/(marker|chisel|highlighter)/.test(hint)) {
    baseTool = 'marker';
  } else if (/(splatter|spatter|spray|texture|stamp|sponge|foliage)/.test(hint)) {
    baseTool = 'splatter';
  } else if (meta.wetness >= 0.42 || meta.paintOp.includes('smudge')) {
    baseTool = 'oil';
  }

  const useTipUrl = resolvedTipUrl || '';
  const useProceduralTip = !useTipUrl ? matched.tipId : undefined;
  // Always prefer Krita XML preset spacing over raw .gbr header default spacing (which is often 1.0!)
  const resolvedSpacing = meta.hasExplicitSpacing
    ? meta.spacing
    : tipSpacingOverride !== undefined
    ? clampCodec(tipSpacingOverride, 0.04, 0.45)
    : meta.spacing;

  return makePresetFromTip(useTipUrl, meta.name, 'kpp', index, {
    baseTool,
    proceduralTipId: useProceduralTip,
    grainImageDataUrl: resolvedGrainUrl,
    grainTextureId: !resolvedGrainUrl && meta.grainDepth > 0.1 ? matched.grainId : undefined,
    grainDepth: resolvedGrainUrl ? Math.max(0.38, meta.grainDepth) : meta.grainDepth,
    grainScale: meta.patternScale,
    grainContrast: resolvedGrainUrl ? 1.38 : undefined,
    toothSoftness: resolvedGrainUrl ? 0.34 : undefined,
    size: meta.size,
    opacity: meta.opacity,
    spacing: resolvedSpacing,
    hardness: meta.hardness,
    roundness: meta.roundness,
    angle: meta.angle,
    angleJitter: meta.angleJitter,
    nibAngleMode: meta.nibAngleMode,
    followStrokeAngle: meta.followStrokeAngle,
    fadeRate: meta.fadeRate,
    wetness: meta.wetness,
    mixSpeed: meta.mixSpeed,
    scatter: meta.scatter,
    pressureSize: meta.pressureSize,
    pressureOpacity: meta.pressureOpacity,
    tiltSize: meta.tiltSize,
    tiltAngle: meta.tiltAngle,
    pigmentMixing: true,
    kritaPresetRole: meta.kritaPresetRole,
    iconDataUrl,
    sourceKind: 'userImported',
  });
}

async function decodeKppPack(buffer: ArrayBuffer, filename: string): Promise<DecodedBrushPack> {
  const bytes = new Uint8Array(buffer);
  const packName = cleanBrushPackName(filename);
  const meta = await parseKritaKppMetadata(bytes, packName);
  const iconDataUrl = await imageBytesToIconDataUrl(bytes, 'image/png', 80);

  // Krita .kpp PNGs are colorful 200x200 UI icon thumbnails, NOT brush tip masks.
  // If we successfully read Krita preset XML, map to a clean procedural brush tip instead of
  // stamping a square icon graphic; only fall back to the PNG pixels if no preset XML exists.
  let tipUrl: string | undefined;
  if (!meta.hasPresetXml) {
    try {
      tipUrl = await imageBytesToBrushTipDataUrl(bytes, 'image/png', 224);
    } catch {
      tipUrl = undefined;
    }
  }

  return {
    packName: meta.name || packName,
    formatLabel: 'KRITA',
    sourceSubtitle: 'Krita .KPP preset',
    brushes: [buildPresetFromKritaMeta(meta, 0, tipUrl, undefined, undefined, iconDataUrl)],
  };
}

async function decodeSutPack(buffer: ArrayBuffer, filename: string): Promise<DecodedBrushPack> {
  const bytes = new Uint8Array(buffer);
  const packName = cleanBrushPackName(filename);
  const pngs = extractEmbeddedPngs(bytes, 12);
  if (pngs.length === 0) {
    throw new Error('No readable brush tip found inside this Clip Studio .sut file');
  }
  const brushes: CustomBrushPreset[] = [];
  for (let i = 0; i < pngs.length; i++) {
    try {
      const tipUrl = await imageBytesToBrushTipDataUrl(pngs[i], 'image/png', 224);
      const label = pngs.length === 1 ? packName : `${packName} ${i + 1}`;
      brushes.push(makePresetFromTip(tipUrl, label, 'sut', i));
    } catch {
      continue;
    }
  }
  if (brushes.length === 0) {
    throw new Error('Could not convert brush tip from Clip Studio .sut file');
  }
  return {
    packName,
    formatLabel: 'CSP',
    sourceSubtitle: `Clip Studio .SUT (${brushes.length} tip${brushes.length === 1 ? '' : 's'})`,
    brushes,
  };
}

/* ─── Procreate .BRUSH / .BRUSHSET & Generic .ZIP Decoder ─── */

function extractPlistString(xml: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<key>\\s*${escaped}\\s*</key>\\s*<string>([^<]+)</string>`, 'i');
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

async function decodeProcreateBrushFolder(
  zip: JSZip,
  folderPrefix: string,
  fallbackName: string,
  index: number
): Promise<CustomBrushPreset | null> {
  const files = Object.values(zip.files).filter(
    (f) => !f.dir && f.name.startsWith(folderPrefix) && !f.name.includes('__MACOSX')
  );
  const shapeFile =
    files.find((f) => /(^|\/)Shape\.(png|jpg|jpeg|webp)$/i.test(f.name)) ||
    files.find((f) => /(^|\/)QuickLook\/Thumbnail\.(png|jpg|jpeg)$/i.test(f.name)) ||
    files.find((f) => /\.(png|jpg|jpeg|webp)$/i.test(f.name) && !/Grain\./i.test(f.name));
  const grainFile = files.find((f) => /(^|\/)Grain\.(png|jpg|jpeg|webp)$/i.test(f.name));
  const metaJson = files.find((f) => /(^|\/)Brush\.json$/i.test(f.name));
  const archiveFile = files.find((f) => /(^|\/)Brush\.archive$/i.test(f.name));

  let brushName = fallbackName;
  let customOverrides: Parameters<typeof makePresetFromTip>[4] = {};

  if (metaJson) {
    try {
      const parsed = JSON.parse(await metaJson.async('string')) as {
        name?: string;
        spacing?: number;
        size?: number;
        opacity?: number;
        hardness?: number;
        grainDepth?: number;
      };
      if (parsed.name) brushName = parsed.name;
      customOverrides = {
        spacing: parsed.spacing,
        size: parsed.size,
        opacity: parsed.opacity,
        hardness: parsed.hardness,
        grainDepth: parsed.grainDepth,
      };
    } catch {
      // Ignore
    }
  } else if (archiveFile) {
    try {
      const bytes = await archiveFile.async('uint8array');
      const ascii = new TextDecoder('latin1').decode(bytes);
      const xmlName = extractPlistString(ascii, 'name');
      if (xmlName) {
        brushName = xmlName;
      } else {
        // Scan binary plist for plausible UTF-8 name near "name" marker
        const nameIdx = ascii.indexOf('name');
        if (nameIdx >= 0) {
          const slice = ascii.slice(nameIdx + 4, nameIdx + 64);
          const candidate = slice.match(/[A-Z][A-Za-z0-9 _-]{2,28}/)?.[0]?.trim();
          if (candidate && !candidate.includes('NSKeyed')) {
            brushName = candidate;
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  let tipUrl = '';
  if (shapeFile) {
    try {
      const shapeBytes = await shapeFile.async('uint8array');
      const ext = getFileExtension(shapeFile.name);
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
      tipUrl = await imageBytesToBrushTipDataUrl(shapeBytes, mime, 224);
    } catch {
      tipUrl = '';
    }
  }

  let grainUrl: string | undefined;
  if (grainFile) {
    try {
      const grainBytes = await grainFile.async('uint8array');
      const ext = getFileExtension(grainFile.name);
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
      grainUrl = await imageBytesToGrainDataUrl(grainBytes, mime, 256);
    } catch {
      grainUrl = undefined;
    }
  }

  if (!tipUrl && !grainUrl) return null;

  return makePresetFromTip(tipUrl || grainUrl || '', brushName, 'pro', index, {
    ...customOverrides,
    ...(grainUrl ? { grainImageDataUrl: grainUrl } : {}),
  });
}

const MAX_ZIP_ENTRIES = 1500;
const MAX_ZIP_UNCOMPRESSED_BYTES = 120 * 1024 * 1024;
const MAX_BRUSHES_PER_PACK = 120;

const yieldToMain = (): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, 0));

function normalizeLookupKey(pathStr: string): string {
  return pathStr
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    ?.trim()
    .toLowerCase() || '';
}

function stripExtensionKey(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

async function decodeKritaBundle(
  entries: JSZip.JSZipObject[],
  filename: string
): Promise<DecodedBrushPack | null> {
  let packName = cleanBrushPackName(filename);

  // Extract bundle title from Krita meta.xml (Dublin Core)
  const metaXml = entries.find((f) => /(^|\/)meta\.xml$/i.test(f.name));
  if (metaXml) {
    try {
      const xml = await metaXml.async('string');
      const titleMatch =
        xml.match(/<dc:title[^>]*>([^<]+)<\/dc:title>/i) ??
        xml.match(/<title[^>]*>([^<]+)<\/title>/i);
      if (titleMatch?.[1]?.trim()) {
        packName = unescapeXmlEntities(titleMatch[1].trim()).slice(0, 40);
      }
    } catch {
      // Fall back to filename
    }
  }

  const presetEntries = entries
    .filter((f) => /\.kpp$/i.test(f.name))
    .sort((a, b) =>
      normalizeLookupKey(a.name).localeCompare(normalizeLookupKey(b.name), undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
  const tipEntries = entries.filter((f) => {
    const lower = f.name.toLowerCase();
    const isInBrushesDir = /(^|\/)brushes\//i.test(lower);
    const e = getFileExtension(lower);
    if (isInBrushesDir) {
      return ['gbr', 'gih', 'vbr', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'abr'].includes(e);
    }
    return ['gbr', 'gih', 'vbr', 'abr', 'myb'].includes(e);
  });
  const patternEntries = entries.filter((f) => {
    const lower = f.name.toLowerCase();
    const e = getFileExtension(lower);
    if (/(^|\/)patterns\//i.test(lower)) {
      return ['pat', 'png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(e);
    }
    return e === 'pat';
  });

  if (presetEntries.length === 0 && tipEntries.length === 0) {
    return null;
  }

  // Index tips & patterns by normalized basename and stem for instant preset resolution
  const tipMap = new Map<string, JSZip.JSZipObject>();
  for (const entry of tipEntries) {
    const base = normalizeLookupKey(entry.name);
    if (base) {
      tipMap.set(base, entry);
      tipMap.set(stripExtensionKey(base), entry);
    }
  }
  const patternMap = new Map<string, JSZip.JSZipObject>();
  for (const entry of patternEntries) {
    const base = normalizeLookupKey(entry.name);
    if (base) {
      patternMap.set(base, entry);
      patternMap.set(stripExtensionKey(base), entry);
    }
  }

  const decodedTipCache = new Map<string, { tipUrl: string; spacing?: number } | null>();
  const decodedPatternCache = new Map<string, string | null>();

  const resolveTipAsset = async (
    refName: string | null
  ): Promise<{ tipUrl: string; spacing?: number } | null> => {
    if (!refName) return null;
    const base = normalizeLookupKey(refName);
    const entry = tipMap.get(base) ?? tipMap.get(stripExtensionKey(base));
    if (!entry) return null;
    if (decodedTipCache.has(entry.name)) {
      return decodedTipCache.get(entry.name) ?? null;
    }
    try {
      const buf = await entry.async('arraybuffer');
      const innerExt = getFileExtension(entry.name);
      if (innerExt === 'gbr') {
        const gbr = decodeGbrPack(buf, entry.name);
        const first = gbr.brushes[0];
        const res = first?.settings.shaderParams?.tipImageDataUrl
          ? {
              tipUrl: first.settings.shaderParams.tipImageDataUrl,
              spacing: first.settings.shaderParams.spacing,
            }
          : null;
        decodedTipCache.set(entry.name, res);
        return res;
      }
      if (innerExt === 'gih') {
        const frames = decodeGihFrames(buf, cleanBrushPackName(entry.name));
        const chosen = pickRepresentativeGihFrame(frames);
        const res = chosen?.settings.shaderParams?.tipImageDataUrl
          ? {
              tipUrl: chosen.settings.shaderParams.tipImageDataUrl,
              spacing: chosen.settings.shaderParams.spacing,
            }
          : null;
        decodedTipCache.set(entry.name, res);
        return res;
      }
      if (innerExt === 'vbr') {
        const text = new TextDecoder('utf-8').decode(new Uint8Array(buf));
        const vbr = decodeVbrPack(text, entry.name);
        const first = vbr.brushes[0];
        const res = first?.settings.shaderParams?.tipImageDataUrl
          ? {
              tipUrl: first.settings.shaderParams.tipImageDataUrl,
              spacing: first.settings.shaderParams.spacing,
            }
          : null;
        decodedTipCache.set(entry.name, res);
        return res;
      }
      if (['png', 'jpg', 'jpeg', 'webp', 'bmp'].includes(innerExt)) {
        const mime =
          innerExt === 'jpg' || innerExt === 'jpeg'
            ? 'image/jpeg'
            : innerExt === 'webp'
            ? 'image/webp'
            : 'image/png';
        const tipUrl = await imageBytesToBrushTipDataUrl(new Uint8Array(buf), mime, 224);
        const res = { tipUrl };
        decodedTipCache.set(entry.name, res);
        return res;
      }
    } catch {
      // Ignore unreadable individual tip
    }
    decodedTipCache.set(entry.name, null);
    return null;
  };

  const resolvePatternAsset = async (
    refName: string | null,
    invert = false
  ): Promise<string | undefined> => {
    if (!refName) return undefined;
    const base = normalizeLookupKey(refName);
    const entry = patternMap.get(base) ?? patternMap.get(stripExtensionKey(base));
    if (!entry) return undefined;
    const cacheKey = `${entry.name}|${invert ? 1 : 0}`;
    if (decodedPatternCache.has(cacheKey)) {
      return decodedPatternCache.get(cacheKey) ?? undefined;
    }
    try {
      const buf = await entry.async('arraybuffer');
      const innerExt = getFileExtension(entry.name);
      let url: string | null = null;
      if (innerExt === 'pat') {
        url = decodePatToGrainDataUrl(buf, 256, invert);
      } else {
        const mime =
          innerExt === 'jpg' || innerExt === 'jpeg'
            ? 'image/jpeg'
            : innerExt === 'webp'
            ? 'image/webp'
            : 'image/png';
        url = await imageBytesToGrainDataUrl(new Uint8Array(buf), mime, 256, invert);
      }
      decodedPatternCache.set(cacheKey, url);
      return url ?? undefined;
    } catch {
      decodedPatternCache.set(cacheKey, null);
      return undefined;
    }
  };

  const brushes: CustomBrushPreset[] = [];

  // 1. Decode every .kpp preset and link its real tip + pattern + embedded icon from the bundle
  if (presetEntries.length > 0) {
    for (let i = 0; i < presetEntries.length && brushes.length < MAX_BRUSHES_PER_PACK; i++) {
      const entry = presetEntries[i];
      try {
        const bytes = await entry.async('uint8array');
        const fallbackName = cleanBrushPackName(entry.name);
        const [meta, iconDataUrl] = await Promise.all([
          parseKritaKppMetadata(bytes, fallbackName),
          imageBytesToIconDataUrl(bytes, 'image/png', 80),
        ]);
        const resolvedTip = await resolveTipAsset(meta.tipFilename);
        const resolvedGrain =
          meta.patternEnabled || meta.patternFilename
            ? await resolvePatternAsset(meta.patternFilename, meta.patternInvert)
            : undefined;
        brushes.push(
          buildPresetFromKritaMeta(
            meta,
            brushes.length,
            resolvedTip?.tipUrl,
            resolvedGrain,
            resolvedTip?.spacing,
            iconDataUrl
          )
        );
      } catch {
        continue;
      }
      if (i % 5 === 4) await yieldToMain();
    }
  }

  // 2. If bundle has no .kpp presets (tips-only bundle), decode its brushes/* entries cleanly
  if (brushes.length === 0 && tipEntries.length > 0) {
    for (let i = 0; i < tipEntries.length && brushes.length < MAX_BRUSHES_PER_PACK; i++) {
      const entry = tipEntries[i];
      try {
        const buf = await entry.async('arraybuffer');
        const decoded = await decodeAnyBrushBuffer(buf, entry.name);
        for (const b of decoded.brushes) {
          if (brushes.length >= MAX_BRUSHES_PER_PACK) break;
          brushes.push(b);
        }
      } catch {
        continue;
      }
      if (i % 6 === 5) await yieldToMain();
    }
  }

  if (brushes.length === 0) return null;

  return {
    packName,
    formatLabel: 'KRITA',
    sourceSubtitle: `Krita .BUNDLE (${brushes.length} brush${brushes.length === 1 ? '' : 'es'})`,
    brushes,
  };
}

async function decodeZipOrProcreatePack(
  buffer: ArrayBuffer,
  filename: string,
  depth = 0
): Promise<DecodedBrushPack> {
  const zip = await JSZip.loadAsync(buffer);
  const ext = getFileExtension(filename);
  let packName = cleanBrushPackName(filename);

  const entries = Object.values(zip.files).filter(
    (f) => !f.dir && !f.name.includes('__MACOSX') && !f.name.startsWith('.')
  );
  if (entries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`Brush archive has too many files (${entries.length} > ${MAX_ZIP_ENTRIES})`);
  }
  let declaredBytes = 0;
  for (const entry of entries) {
    const rawSize = Number((entry as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0);
    if (Number.isFinite(rawSize) && rawSize > 0) {
      declaredBytes += rawSize;
      if (declaredBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
        throw new Error('Brush archive exceeds the 120 MB uncompressed size limit');
      }
    }
  }
  let cumulativeBytes = 0;

  // 0. Detect Krita .bundle (KoResourceBundle: mimetype, paintoppresets/*.kpp, meta.xml + brushes/)
  const mimetypeEntry = entries.find((f) => /^mimetype$/i.test(f.name));
  let isKritaMimetype = false;
  if (mimetypeEntry) {
    try {
      const mimeText = (await mimetypeEntry.async('string')).trim().toLowerCase();
      isKritaMimetype = mimeText.includes('krita') || mimeText.includes('resourcebundle');
    } catch {
      isKritaMimetype = false;
    }
  }
  const hasKritaBundleStructure =
    ext === 'bundle' ||
    isKritaMimetype ||
    entries.some((f) => /(^|\/)paintoppresets\/[^/]+\.kpp$/i.test(f.name)) ||
    (entries.some((f) => /(^|\/)meta\.xml$/i.test(f.name)) &&
      entries.some((f) => /(^|\/)brushes\//i.test(f.name)));

  if (hasKritaBundleStructure) {
    const kritaPack = await decodeKritaBundle(entries, filename);
    if (kritaPack) return kritaPack;
  }

  // Check for Procreate brushset.plist
  const plistFile = entries.find((f) => /(^|\/)brushset\.plist$/i.test(f.name));
  if (plistFile) {
    try {
      const plistText = await plistFile.async('string');
      const title = extractPlistString(plistText, 'name');
      if (title) packName = title.slice(0, 40);
    } catch {
      // Ignore
    }
  }

  const brushes: CustomBrushPreset[] = [];

  // 1. Detect Procreate per-brush subfolders (containing Shape.png / Brush.archive / Brush.json)
  const brushFolders = new Set<string>();
  for (const f of entries) {
    if (/(Shape|Grain|Brush)\.(png|jpg|jpeg|webp|archive|json)$/i.test(f.name)) {
      const slash = f.name.lastIndexOf('/');
      brushFolders.add(slash >= 0 ? f.name.slice(0, slash + 1) : '');
    }
  }

  if (brushFolders.size > 0) {
    let idx = 0;
    for (const folder of brushFolders) {
      if (brushes.length >= MAX_BRUSHES_PER_PACK) break;
      const folderLabel = folder
        ? cleanBrushPackName(folder.replace(/\/$/, '').split('/').pop() || `${packName} ${idx + 1}`)
        : packName;
      const safeLabel = /^[0-9a-f-]{16,}$/i.test(folderLabel) ? `${packName} ${idx + 1}` : folderLabel;
      const preset = await decodeProcreateBrushFolder(zip, folder, safeLabel, idx);
      if (preset) {
        brushes.push(preset);
        idx++;
        if (idx % 6 === 0) await yieldToMain();
      }
    }
    if (brushes.length > 0) {
      return {
        packName,
        formatLabel: ext === 'brush' ? 'PROCREATE' : ext === 'brushset' ? 'BRUSHSET' : 'ZIP',
        sourceSubtitle:
          ext === 'brush' || ext === 'brushset'
            ? `Procreate .${ext.toUpperCase()} (${brushes.length} brush${brushes.length === 1 ? '' : 'es'})`
            : `Brush Pack ZIP (${brushes.length} brushes)`,
        brushes,
      };
    }
  }

  // 2. Fallback: recursively decode supported brush files inside the ZIP
  // Prioritize real brush formats (.bundle/.brushset/.brush/.abr/.kpp/.gbr/.gih/.vbr/.myb/.sut/.json)
  // over loose images so preview.png / cover.jpg inside downloaded packs aren't imported as bogus stamps!
  const dedicatedBrushExts = new Set([
    'abr',
    'brush',
    'brushset',
    'skbrushes',
    'bundle',
    'gbr',
    'gih',
    'vbr',
    'myb',
    'kpp',
    'sut',
    'json',
    'brushlibrary',
    'atelierbrush',
    ...(depth < 1 ? ['zip'] : []),
  ]);
  const dedicatedEntries = entries.filter((f) => dedicatedBrushExts.has(getFileExtension(f.name)));
  const imageEntries = entries.filter((f) => {
    const e = getFileExtension(f.name);
    if (!['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(e)) return false;
    // Skip obvious pack cover / preview thumbnails
    const base = normalizeLookupKey(f.name);
    return !/^(preview|thumbnail|thumb|cover|banner|icon|readme)\./i.test(base);
  });

  const orderedEntries = dedicatedEntries.length > 0 ? dedicatedEntries : imageEntries;

  for (let i = 0; i < orderedEntries.length; i++) {
    const f = orderedEntries[i];
    if (brushes.length >= MAX_BRUSHES_PER_PACK) break;
    const innerExt = getFileExtension(f.name);
    if (!innerExt || innerExt === 'txt' || innerExt === 'md') continue;
    if (innerExt === 'zip' && depth >= 1) continue;
    if (!isSupportedBrushFilename(f.name)) continue;
    try {
      const innerBuf = await f.async('arraybuffer');
      cumulativeBytes += innerBuf.byteLength;
      if (cumulativeBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
        throw new Error('Brush archive exceeds the 120 MB uncompressed size limit');
      }
      const innerDecoded =
        innerExt === 'zip' || innerExt === 'bundle' || innerExt === 'brushset' || innerExt === 'brush'
          ? await decodeZipOrProcreatePack(innerBuf, f.name, depth + 1)
          : await decodeAnyBrushBuffer(innerBuf, f.name);
      for (const b of innerDecoded.brushes) {
        if (brushes.length >= MAX_BRUSHES_PER_PACK) break;
        brushes.push(b);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('120 MB uncompressed')) {
        throw err;
      }
      continue;
    }
    if (i % 6 === 5) await yieldToMain();
  }

  if (brushes.length === 0) {
    throw new Error('No supported brush files or tips found inside this archive');
  }

  return {
    packName,
    formatLabel:
      ext === 'bundle'
        ? 'KRITA'
        : ext === 'brushset'
        ? 'BRUSHSET'
        : ext === 'brush'
        ? 'PROCREATE'
        : 'ZIP',
    sourceSubtitle: `Archive (${brushes.length} brush${brushes.length === 1 ? '' : 'es'})`,
    brushes,
  };
}

/* ─── Universal Entrypoint for ANY Brush File ─── */

function detectMagicFormat(bytes: Uint8Array):
  | 'zip'
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'gif'
  | 'bmp'
  | 'gbr'
  | 'sut'
  | 'abr'
  | null {
  if (bytes.length < 4) return null;
  // PKZIP
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) {
    return 'zip';
  }
  // PNG
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'png';
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  // GIF
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'gif';
  // BMP
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'bmp';
  // WebP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  // GIMP .gbr v2 ('GIMP' at offset 20)
  if (
    bytes.length >= 28 &&
    bytes[20] === 0x47 &&
    bytes[21] === 0x49 &&
    bytes[22] === 0x4d &&
    bytes[23] === 0x50
  ) {
    return 'gbr';
  }
  // Clip Studio .sut (SQLite 3 header)
  if (
    bytes.length >= 16 &&
    bytes[0] === 0x53 &&
    bytes[1] === 0x51 &&
    bytes[2] === 0x4c &&
    bytes[3] === 0x69 &&
    bytes[4] === 0x74 &&
    bytes[5] === 0x65
  ) {
    return 'sut';
  }
  // Photoshop .abr v6+ (version 6/7/10 + '8BIM' at offset 4)
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x00 &&
    (bytes[1] === 6 || bytes[1] === 7 || bytes[1] === 10) &&
    bytes[4] === 0x38 &&
    bytes[5] === 0x42 &&
    bytes[6] === 0x49 &&
    bytes[7] === 0x4d
  ) {
    return 'abr';
  }
  return null;
}

export async function decodeAnyBrushBuffer(
  buffer: ArrayBuffer,
  filename: string,
  mimeType?: string
): Promise<DecodedBrushPack> {
  const decoded = await decodeAnyBrushBufferRaw(buffer, filename, mimeType);
  return {
    ...decoded,
    brushes: assignCleanImportedBrushNames(decoded.brushes),
  };
}

async function decodeAnyBrushBufferRaw(
  buffer: ArrayBuffer,
  filename: string,
  mimeType?: string
): Promise<DecodedBrushPack> {
  const bytes = new Uint8Array(buffer);
  const ext = getFileExtension(filename);
  const packName = cleanBrushPackName(filename);
  const magic = detectMagicFormat(bytes);
  const isZipMagic = magic === 'zip';

  if (ext === 'abr' || magic === 'abr') {
    const abr = decodeAbrFile(buffer, filename);
    return {
      packName: abr.packName,
      formatLabel: 'ABR',
      sourceSubtitle: `Photoshop .ABR v${abr.version} (${abr.brushes.length} tip${abr.brushes.length === 1 ? '' : 's'})`,
      brushes: abr.brushes,
    };
  }

  if (
    ext === 'brush' ||
    ext === 'brushset' ||
    ext === 'skbrushes' ||
    ext === 'bundle' ||
    ext === 'zip' ||
    isZipMagic
  ) {
    if (isZipMagic) {
      return decodeZipOrProcreatePack(buffer, filename);
    }
    // JSON-encoded .brush / .brushset fallback
    const text = new TextDecoder('utf-8').decode(bytes);
    const payload = parseImportedBrushPayload(text);
    if (payload) return convertJsonPayloadToPack(payload, filename);
  }

  if (ext === 'gbr' || magic === 'gbr') {
    return decodeGbrPack(buffer, filename);
  }

  if (ext === 'gih') {
    return decodeGihPack(buffer, filename);
  }

  if (ext === 'vbr') {
    const text = new TextDecoder('utf-8').decode(bytes);
    return decodeVbrPack(text, filename);
  }

  if (ext === 'myb') {
    const text = new TextDecoder('utf-8').decode(bytes);
    return decodeMybPack(text, filename);
  }

  if (ext === 'kpp') {
    return decodeKppPack(buffer, filename);
  }

  if (ext === 'sut' || magic === 'sut') {
    return decodeSutPack(buffer, filename);
  }

  // Detect Krita .kpp even if Android stripped the extension and saved it as .png or no extension
  if (magic === 'png') {
    const pngChunks = await extractPngTextChunks(bytes);
    if (pngChunks.preset || /<Preset\b|paintopid=/i.test(Object.values(pngChunks).join(''))) {
      return decodeKppPack(buffer, filename);
    }
  }

  // Image stamp / tip files (SVG excluded for security)
  const isImageExt = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(ext);
  const isImageMagic =
    magic === 'png' || magic === 'jpeg' || magic === 'webp' || magic === 'gif' || magic === 'bmp';
  const isImageMime = Boolean(
    mimeType && mimeType.startsWith('image/') && !/svg/i.test(mimeType)
  );
  if (isImageExt || isImageMagic || isImageMime) {
    const mime =
      mimeType && mimeType.startsWith('image/') && !/svg/i.test(mimeType)
        ? mimeType
        : magic === 'jpeg' || ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : magic === 'webp' || ext === 'webp'
        ? 'image/webp'
        : magic === 'gif' || ext === 'gif'
        ? 'image/gif'
        : magic === 'bmp' || ext === 'bmp'
        ? 'image/bmp'
        : 'image/png';
    const tipUrl = await imageBytesToBrushTipDataUrl(bytes, mime, 224);
    return {
      packName,
      formatLabel: getBrushFormatLabel(filename),
      sourceSubtitle: `Image brush tip (.${ext || magic || 'png'})`,
      brushes: [makePresetFromTip(tipUrl, packName, 'img', 0)],
    };
  }

  // JSON Atelier Brush / Set / Library / MyPaint fallback
  const text = new TextDecoder('utf-8').decode(bytes);
  const trimmed = text.trim();
  if (trimmed.startsWith('{')) {
    const atelierPayload = parseImportedBrushPayload(trimmed);
    if (atelierPayload) {
      return convertJsonPayloadToPack(atelierPayload, filename);
    }
    try {
      return decodeMybPack(trimmed, filename);
    } catch {
      // fall through
    }
  }

  if (trimmed.toUpperCase().startsWith('GIMP-VBR')) {
    return decodeVbrPack(trimmed, filename);
  }

  throw new Error(
    `Unsupported brush file format (${ext ? `.${ext}` : getBrushFormatLabel(filename)})`
  );
}

function convertJsonPayloadToPack(
  payload: NonNullable<ReturnType<typeof parseImportedBrushPayload>>,
  filename: string
): DecodedBrushPack {
  const fallbackName = cleanBrushPackName(filename);
  if (payload.kind === 'brush') {
    return {
      packName: payload.brush.name || fallbackName,
      formatLabel: 'JSON',
      sourceSubtitle: 'Atelier Brush Preset',
      brushes: [payload.brush],
    };
  }
  if (payload.kind === 'set') {
    return {
      packName: payload.set.name || fallbackName,
      formatLabel: 'JSON',
      sourceSubtitle: `Brush Set (${payload.set.brushes.length} brushes)`,
      brushes: payload.set.brushes,
    };
  }
  const allBrushes = payload.library.sets.flatMap((s) => s.brushes);
  return {
    packName: payload.library.name || fallbackName,
    formatLabel: 'LIBRARY',
    sourceSubtitle: `Brush Library (${allBrushes.length} brushes)`,
    brushes: allBrushes,
  };
}

export async function decodeAnyBrushFile(file: File): Promise<DecodedBrushPack> {
  const buffer = await file.arrayBuffer();
  return decodeAnyBrushBuffer(buffer, file.name, file.type);
}

/* ─── Multi-Format Exporters (.BRUSHSET, .GBR, .PNG Tip) ─── */

async function renderBrushTipCanvas(
  preset: { name: string; baseTool: BrushToolType; settings: ToolSettings },
  size = 160
): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return c;

  const tipUrl = preset.settings.shaderParams?.tipImageDataUrl;
  if (tipUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = tipUrl;
      });
      ctx.drawImage(img, 0, 0, size, size);
      return c;
    } catch {
      // fall back to procedural footprint
    }
  }

  renderBrushFootprint(
    ctx,
    preset.baseTool,
    preset.settings.stampStyle ?? 'classic',
    preset.settings,
    '#FFFFFF',
    size,
    size
  );
  return c;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not encode PNG tip'));
    }, 'image/png');
  });
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Exports a brush or set as a multi-brush `.brushset` ZIP archive.
 * Note: metadata is written in Atelier's `Brush.json` format rather than Procreate's binary `Brush.archive`.
 */
export async function encodeBrushsetZip(
  setName: string,
  brushes: { name: string; baseTool: BrushToolType; settings: ToolSettings }[]
): Promise<Blob> {
  const zip = new JSZip();
  const ids: string[] = [];

  for (let i = 0; i < brushes.length; i++) {
    const b = brushes[i];
    const folderId = `brush-${String(i + 1).padStart(3, '0')}`;
    ids.push(folderId);
    const canvas = await renderBrushTipCanvas(b, 200);
    const pngBlob = await canvasToPngBlob(canvas);
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
    canvas.width = 0;
    canvas.height = 0;

    zip.file(`${folderId}/Shape.png`, pngBytes);
    zip.file(`${folderId}/QuickLook/Thumbnail.png`, pngBytes);
    zip.file(
      `${folderId}/Brush.json`,
      JSON.stringify(
        {
          name: b.name,
          baseTool: b.baseTool,
          size: b.settings.size,
          opacity: b.settings.opacity,
          spacing: b.settings.shaderParams?.spacing ?? 0.16,
          hardness: b.settings.shaderParams?.hardness ?? 0.9,
          grainDepth: b.settings.shaderParams?.grainDepth ?? 0.08,
        },
        null,
        2
      )
    );
  }

  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>name</key>
  <string>${escapeXml(setName)}</string>
  <key>brushes</key>
  <array>
    ${ids.map((id) => `<string>${id}</string>`).join('\n    ')}
  </array>
</dict>
</plist>`;
  zip.file('brushset.plist', plist);

  return zip.generateAsync({ type: 'blob' });
}

/**
 * Exports a single brush as a GIMP `.gbr` v2 grayscale brush binary.
 */
export async function encodeGbrBrush(preset: {
  name: string;
  baseTool: BrushToolType;
  settings: ToolSettings;
}): Promise<Blob> {
  const size = 128;
  const canvas = await renderBrushTipCanvas(preset, size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const alpha = new Uint8Array(size * size);
  if (ctx) {
    const data = ctx.getImageData(0, 0, size, size).data;
    for (let i = 0; i < size * size; i++) alpha[i] = data[i * 4 + 3];
  }
  canvas.width = 0;
  canvas.height = 0;

  const nameBytes = new TextEncoder().encode((preset.name || 'Atelier Brush').slice(0, 48));
  const headerSize = 28 + nameBytes.length + 1;
  const out = new Uint8Array(headerSize + alpha.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, headerSize, false);
  view.setUint32(4, 2, false); // version 2
  view.setUint32(8, size, false);
  view.setUint32(12, size, false);
  view.setUint32(16, 1, false); // 1 byte/pixel grayscale
  out.set([0x47, 0x49, 0x4d, 0x50], 20); // 'GIMP'
  const spacingPct = Math.max(5, Math.min(200, Math.round((preset.settings.shaderParams?.spacing ?? 0.16) * 100)));
  view.setUint32(24, spacingPct, false);
  out.set(nameBytes, 28);
  out[28 + nameBytes.length] = 0;
  out.set(alpha, headerSize);

  return new Blob([out.buffer as ArrayBuffer], { type: 'application/octet-stream' });
}

/**
 * Exports a single brush's stamp tip as a crisp transparent `.png`.
 */
export async function encodeBrushTipPng(preset: {
  name: string;
  baseTool: BrushToolType;
  settings: ToolSettings;
}): Promise<Blob> {
  const canvas = await renderBrushTipCanvas(preset, 256);
  const blob = await canvasToPngBlob(canvas);
  canvas.width = 0;
  canvas.height = 0;
  return blob;
}
