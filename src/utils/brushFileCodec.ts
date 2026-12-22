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
} from './brushFormatUtils';

export {
  SUPPORTED_BRUSH_EXTENSIONS,
  BRUSH_FILE_ACCEPT,
  BRUSH_FORMAT_SUMMARY,
  getFileExtension,
  isSupportedBrushFilename,
  getBrushFormatLabel,
  cleanBrushPackName,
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
    streamline?: number;
    taper?: number;
    pressureSize?: number;
    pressureOpacity?: number;
    pigmentMixing?: boolean;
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
    hardness: overrides?.hardness ?? 0.9,
    grainDepth: overrides?.grainDepth ?? (overrides?.grainImageDataUrl ? 0.28 : 0.08),
    grainScale: 1,
    sizeJitter: overrides?.sizeJitter ?? 0.05,
    opacityJitter: overrides?.opacityJitter ?? 0.04,
    angleJitter: overrides?.angleJitter ?? 0.06,
    scatter: overrides?.scatter ?? 0,
    pressureSize: overrides?.pressureSize ?? 0.72,
    pressureOpacity: overrides?.pressureOpacity ?? 0.35,
    tipShape: tipDataUrl ? 'custom' : 'round',
    tipImageDataUrl: tipDataUrl || undefined,
    tipSourceName: name,
    ...(overrides?.grainImageDataUrl ? { grainImageDataUrl: overrides.grainImageDataUrl } : {}),
  };
  const settings: ToolSettings = {
    ...DEFAULT_TOOL_SETTINGS[baseTool],
    size: overrides?.size ?? 44,
    opacity: overrides?.opacity ?? 0.92,
    taper: overrides?.taper ?? 0.42,
    streamline: overrides?.streamline ?? 0.25,
    pigmentMixing: overrides?.pigmentMixing ?? true,
    shaderParams,
  };
  return {
    id: `cb-${idPrefix}-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim().slice(0, 42) || `Brush ${index + 1}`,
    baseTool,
    settings,
    createdAt: Date.now() + index,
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
): string | null {
  if (width <= 0 || height <= 0 || width > 4096 || height > 4096) return null;
  const src = document.createElement('canvas');
  src.width = width;
  src.height = height;
  const sctx = src.getContext('2d');
  if (!sctx) return null;

  try {
    const img = sctx.createImageData(width, height);
    const d = img.data;
    let maxAlpha = 0;

    // For opaque RGB tips, infer background polarity from the 4 corners
    let invertOpaqueLum = true;
    if (!isGrayscale && width > 0 && height > 0) {
      const cornerIdx = [
        0,
        (width - 1) * 4,
        (height - 1) * width * 4,
        ((height - 1) * width + (width - 1)) * 4,
      ];
      let lumSum = 0;
      for (let c = 0; c < cornerIdx.length; c++) {
        const off = cornerIdx[c];
        const r = rgba[off] ?? 0;
        const g = rgba[off + 1] ?? 0;
        const b = rgba[off + 2] ?? 0;
        lumSum += 0.299 * r + 0.587 * g + 0.114 * b;
      }
      invertOpaqueLum = lumSum / cornerIdx.length >= 128;
    }

    for (let i = 0; i < width * height; i++) {
      const off = i * 4;
      if (isGrayscale) {
        const a = rgba[i] ?? 0;
        if (a > maxAlpha) maxAlpha = a;
        d[off] = 255;
        d[off + 1] = 255;
        d[off + 2] = 255;
        d[off + 3] = a;
      } else {
        const r = rgba[off] ?? 0;
        const g = rgba[off + 1] ?? 0;
        const b = rgba[off + 2] ?? 0;
        const a = rgba[off + 3] ?? 255;
        // Convert RGB luminance * alpha into a crisp white-alpha stamp tip
        const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
        const effectiveA = a < 250 ? a : invertOpaqueLum ? 255 - lum : lum;
        const finalA = Math.max(0, Math.min(255, effectiveA));
        if (finalA > maxAlpha) maxAlpha = finalA;
        d[off] = 255;
        d[off + 1] = 255;
        d[off + 2] = 255;
        d[off + 3] = finalA;
      }
    }

    if (maxAlpha < 4) return null;
    sctx.putImageData(img, 0, 0);
    return downscaleCanvasToDataUrl(src, 224);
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

/* ─── GIMP .GBR Binary Brush Decoder (v1 & v2) ─── */

function decodeGbrAtOffset(
  bytes: Uint8Array,
  startOffset: number,
  fallbackName: string,
  index: number
): { preset: CustomBrushPreset; bytesRead: number } | null {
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
  const tipDataUrl = rgbaToAlphaTipDataUrl(pixels, width, height, bpp === 1);
  if (!tipDataUrl) return null;

  return {
    preset: makePresetFromTip(tipDataUrl, name, 'gbr', index, { spacing }),
    bytesRead: headerSize + pixelBytes,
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

function decodeGihPack(buffer: ArrayBuffer, filename: string): DecodedBrushPack {
  const bytes = new Uint8Array(buffer);
  const packName = cleanBrushPackName(filename);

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

  const brushes: CustomBrushPreset[] = [];
  let cursor = pos;
  while (cursor + 28 < bytes.length && brushes.length < 32) {
    const res = decodeGbrAtOffset(
      bytes,
      cursor,
      `${packName} ${brushes.length + 1}`,
      brushes.length
    );
    if (!res) break;
    brushes.push(res.preset);
    cursor += res.bytesRead;
  }

  if (brushes.length === 0) {
    throw new Error('No readable brush frames found inside .gih file');
  }
  return {
    packName,
    formatLabel: 'GIH',
    sourceSubtitle: `GIMP Hose .GIH (${brushes.length} frames)`,
    brushes,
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

/* ─── MyPaint .MYB JSON Brush Decoder ─── */

function decodeMybPack(text: string, filename: string): DecodedBrushPack {
  const parsed = JSON.parse(text) as {
    comment?: string;
    group?: string;
    settings?: Record<string, { base_value?: number }>;
  };
  if (!parsed || typeof parsed !== 'object' || !parsed.settings) {
    throw new Error('Not a valid MyPaint .myb brush');
  }
  const packName = cleanBrushPackName(filename);
  const s = parsed.settings;
  const radiusLog = s.radius_logarithmic?.base_value ?? 2.2;
  const size = Math.max(4, Math.min(220, Math.round(Math.exp(radiusLog) * 2)));
  const hardness = Math.max(0.08, Math.min(1, s.hardness?.base_value ?? 0.78));
  const opacity = Math.max(0.08, Math.min(1, s.opaque?.base_value ?? 0.92));
  const dabsPerRadius = s.dabs_per_basic_radius?.base_value ?? 2.4;
  const spacing = Math.max(0.05, Math.min(0.85, 1 / Math.max(1.2, dabsPerRadius)));
  const offsetRandom = s.offset_by_random?.base_value ?? 0;
  const scatter = Math.max(0, Math.min(1, offsetRandom * 0.45));
  const elliptical = s.elliptical_dab_ratio?.base_value ?? 1;
  const roundness = Math.max(0.2, Math.min(1, 1 / Math.max(1, elliptical)));
  const angle = s.elliptical_dab_angle?.base_value ?? 0;
  const tracking = s.slow_tracking?.base_value ?? 0;
  const streamline = Math.max(0, Math.min(0.95, tracking / 8));

  const tipCanvas = document.createElement('canvas');
  tipCanvas.width = 128;
  tipCanvas.height = 128;
  let tipDataUrl = '';
  try {
    const ctx = tipCanvas.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.translate(64, 64);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.scale(1, roundness);
      const r = 54;
      const g = ctx.createRadialGradient(0, 0, r * hardness * 0.8, 0, 0, r);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    tipDataUrl = tipCanvas.toDataURL('image/png');
  } finally {
    tipCanvas.width = 0;
    tipCanvas.height = 0;
  }

  const preset = makePresetFromTip(tipDataUrl, packName, 'myb', 0, {
    baseTool: scatter > 0.35 ? 'pastel' : 'brush',
    size,
    opacity,
    hardness,
    spacing,
    scatter,
    roundness,
    angle,
    streamline,
    pigmentMixing: true,
  });

  return {
    packName,
    formatLabel: 'MYB',
    sourceSubtitle: `MyPaint .MYB`,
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

async function decodeKppPack(buffer: ArrayBuffer, filename: string): Promise<DecodedBrushPack> {
  const bytes = new Uint8Array(buffer);
  const packName = cleanBrushPackName(filename);
  const tipDataUrl = await imageBytesToBrushTipDataUrl(bytes, 'image/png', 224);

  // Extract optional Krita XML preset hint for spacing/size
  let size = 44;
  let opacity = 0.92;
  try {
    const ascii = new TextDecoder('latin1').decode(bytes);
    const sizeMatch = ascii.match(/BrushSize[^>]*>([0-9.]+)</i) || ascii.match(/diameter["']?\s*[:=]\s*["']?([0-9.]+)/i);
    if (sizeMatch) {
      const v = Number.parseFloat(sizeMatch[1]);
      if (Number.isFinite(v) && v >= 1 && v <= 500) size = Math.round(v);
    }
    const opMatch = ascii.match(/opacity["']?\s*[:=]\s*["']?([0-9.]+)/i);
    if (opMatch) {
      const v = Number.parseFloat(opMatch[1]);
      if (Number.isFinite(v) && v > 0.05 && v <= 1) opacity = v;
    }
  } catch {
    // Ignore metadata hints
  }

  return {
    packName,
    formatLabel: 'KRITA',
    sourceSubtitle: 'Krita .KPP preset',
    brushes: [makePresetFromTip(tipDataUrl, packName, 'kpp', 0, { size, opacity })],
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
      grainUrl = await imageBytesToBrushTipDataUrl(grainBytes, mime, 192);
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

const MAX_ZIP_ENTRIES = 500;
const MAX_ZIP_UNCOMPRESSED_BYTES = 60 * 1024 * 1024;

async function decodeZipOrProcreatePack(
  buffer: ArrayBuffer,
  filename: string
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
        throw new Error('Brush archive exceeds the 60 MB uncompressed size limit');
      }
    }
  }
  let cumulativeBytes = 0;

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
      if (brushes.length >= 48) break;
      const folderLabel = folder
        ? cleanBrushPackName(folder.replace(/\/$/, '').split('/').pop() || `${packName} ${idx + 1}`)
        : packName;
      const safeLabel = /^[0-9a-f-]{16,}$/i.test(folderLabel) ? `${packName} ${idx + 1}` : folderLabel;
      const preset = await decodeProcreateBrushFolder(zip, folder, safeLabel, idx);
      if (preset) {
        brushes.push(preset);
        idx++;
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

  // 2. Fallback: recursively decode any supported brush files inside the ZIP (e.g. .abr, .gbr, .myb, .kpp, .json, .png)
  for (const f of entries) {
    if (brushes.length >= 48) break;
    const innerExt = getFileExtension(f.name);
    if (!innerExt || innerExt === 'zip' || innerExt === 'txt' || innerExt === 'md') continue;
    if (!isSupportedBrushFilename(f.name)) continue;
    try {
      const innerBuf = await f.async('arraybuffer');
      cumulativeBytes += innerBuf.byteLength;
      if (cumulativeBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
        throw new Error('Brush archive exceeds the 60 MB uncompressed size limit');
      }
      const innerDecoded = await decodeAnyBrushBuffer(innerBuf, f.name);
      for (const b of innerDecoded.brushes) {
        if (brushes.length >= 48) break;
        brushes.push(b);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('60 MB uncompressed')) {
        throw err;
      }
      continue;
    }
  }

  if (brushes.length === 0) {
    throw new Error('No supported brush files or tips found inside this archive');
  }

  return {
    packName,
    formatLabel: ext === 'brushset' ? 'BRUSHSET' : ext === 'brush' ? 'PROCREATE' : 'ZIP',
    sourceSubtitle: `Archive (${brushes.length} brush${brushes.length === 1 ? '' : 'es'})`,
    brushes,
  };
}

/* ─── Universal Entrypoint for ANY Brush File ─── */

export async function decodeAnyBrushBuffer(
  buffer: ArrayBuffer,
  filename: string,
  mimeType?: string
): Promise<DecodedBrushPack> {
  const bytes = new Uint8Array(buffer);
  const ext = getFileExtension(filename);
  const packName = cleanBrushPackName(filename);

  // Detect PKZIP magic bytes (`PK\x03\x04`) even if extension is .brush/.brushset/.zip
  const isZipMagic =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05);

  if (ext === 'abr') {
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

  if (ext === 'gbr') {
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

  if (ext === 'sut') {
    return decodeSutPack(buffer, filename);
  }

  // Image stamp / tip files (SVG excluded for security)
  const isImageExt = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'].includes(ext);
  const isImageMime = Boolean(
    mimeType && mimeType.startsWith('image/') && !/svg/i.test(mimeType)
  );
  if (isImageExt || isImageMime) {
    const mime =
      mimeType && mimeType.startsWith('image/') && !/svg/i.test(mimeType)
        ? mimeType
        : ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'webp'
        ? 'image/webp'
        : 'image/png';
    const tipUrl = await imageBytesToBrushTipDataUrl(bytes, mime, 224);
    return {
      packName,
      formatLabel: getBrushFormatLabel(filename),
      sourceSubtitle: `Image brush tip (.${ext || 'png'})`,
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

  throw new Error(`Unsupported brush file format (${getBrushFormatLabel(filename)})`);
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
