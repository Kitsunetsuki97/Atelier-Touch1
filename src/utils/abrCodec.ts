import {
  BrushShaderParams,
  BrushToolType,
  CustomBrushPreset,
  DEFAULT_BRUSH_SHADER_PARAMS,
  ToolSettings,
} from '../types/studio';
import { renderBrushFootprint } from './brushEngine';
import { DEFAULT_TOOL_SETTINGS } from './storage';

/**
 * Hardened User-Initiated Local `.abr` Binary Brush Codec
 *
 * Supports local decoding of user-supplied `.abr` files without bundling any
 * third-party copyrighted brush assets:
 *  - Legacy v1 / v2 and modern v6.1 / v6.2 / v10 `8BIM` block layouts (`samp` & `desc`).
 *  - 8-bit and 16-bit sampled tip planes with raw and PackBits RLE row decoding.
 *  - Safely clips and zero-pads any PackBits row that overflows or underflows its
 *    declared row width instead of throwing a parse error.
 *  - Recursively parses `Brsh` Action Descriptors for diameter, spacing, hardness,
 *    angle, roundness, name, and `bVTy` dynamic mappings (fade, pressure, tilt).
 */

export interface DecodedAbrPack {
  packName: string;
  version: number;
  brushes: CustomBrushPreset[];
}

export interface AbrBrushMetadata {
  name?: string;
  sampledDataId?: string;
  diameter?: number;
  spacing?: number;
  hardness?: number;
  angle?: number;
  roundness?: number;
  pressureSize?: number;
  pressureOpacity?: number;
  tiltSize?: number;
  tiltAngle?: number;
  fadeRate?: number;
}

const MAX_TIP_DIM = 4096;
const MAX_IMPORT_BRUSHES = 64;
const MAX_DESC_DEPTH = 12;

function clampUnit(value: number, min = 0, max = 1): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/* ─── PackBits RLE Helpers ─── */

function encodePackBitsRow(row: Uint8Array): Uint8Array {
  const len = row.length;
  if (len === 0) return new Uint8Array(0);
  const out: number[] = [];
  let i = 0;

  while (i < len) {
    let runLen = 1;
    while (i + runLen < len && runLen < 128 && row[i + runLen] === row[i]) {
      runLen++;
    }
    if (runLen >= 3) {
      out.push((257 - runLen) & 0xff);
      out.push(row[i]);
      i += runLen;
    } else {
      const litStart = i;
      let litLen = 0;
      while (i < len && litLen < 128) {
        if (i + 2 < len && row[i] === row[i + 1] && row[i] === row[i + 2]) {
          break;
        }
        i++;
        litLen++;
      }
      if (litLen > 0) {
        out.push((litLen - 1) & 0xff);
        for (let k = 0; k < litLen; k++) {
          out.push(row[litStart + k]);
        }
      }
    }
  }
  return new Uint8Array(out);
}

/**
 * Safely decode a single PackBits RLE row into `dest[destOffset .. destOffset + expectedLen)`.
 * Any overflowing run/literal is clipped to `expectedLen`, and any shortfall is zero-padded.
 */
function decodePackBitsRow(
  src: Uint8Array,
  startOffset: number,
  byteCount: number,
  dest: Uint8Array,
  destOffset: number,
  expectedLen: number
): void {
  if (expectedLen <= 0 || destOffset >= dest.length) return;
  const outEnd = Math.min(dest.length, destOffset + expectedLen);
  let outPos = destOffset;
  let pos = Math.max(0, startOffset);
  const end = Math.min(src.length, pos + Math.max(0, byteCount));

  while (pos < end && outPos < outEnd) {
    const raw = src[pos++];
    const header = raw > 127 ? raw - 256 : raw;
    if (header >= 0) {
      const literalCount = header + 1;
      const availableSrc = end - pos;
      const availableDest = outEnd - outPos;
      const copyCount = Math.max(0, Math.min(literalCount, availableSrc, availableDest));
      for (let i = 0; i < copyCount; i++) {
        dest[outPos++] = src[pos++];
      }
      // If a literal overran destination width, stop cleanly without throwing
      if (literalCount > availableDest) {
        break;
      }
    } else if (header !== -128) {
      const repeatCount = 1 - header;
      if (pos >= end) break;
      const value = src[pos++];
      const writeCount = Math.min(repeatCount, outEnd - outPos);
      for (let i = 0; i < writeCount; i++) {
        dest[outPos++] = value;
      }
    }
  }

  // Zero-pad any remaining bytes when a row ends short
  if (outPos < outEnd) {
    dest.fill(0, outPos, outEnd);
  }
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let s = '';
  const start = Math.max(0, offset);
  const end = Math.min(bytes.length, start + Math.max(0, length));
  for (let i = start; i < end; i++) {
    s += String.fromCharCode(bytes[i]);
  }
  return s;
}

function alphaMaskToTipDataUrl(alpha: Uint8Array, width: number, height: number): string | null {
  if (width <= 0 || height <= 0) return null;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  try {
    const sctx = srcCanvas.getContext('2d');
    if (!sctx) return null;

    const img = sctx.createImageData(width, height);
    const d = img.data;
    let maxAlpha = 0;
    for (let i = 0; i < width * height; i++) {
      const a = alpha[i] ?? 0;
      if (a > maxAlpha) maxAlpha = a;
      const off = i * 4;
      d[off] = 255;
      d[off + 1] = 255;
      d[off + 2] = 255;
      d[off + 3] = a;
    }
    if (maxAlpha < 4) return null;
    sctx.putImageData(img, 0, 0);

    // Fit inside max 256x256 square for fast stamping and compact IndexedDB storage
    const maxDim = 256;
    if (width <= maxDim && height <= maxDim) {
      return srcCanvas.toDataURL('image/png');
    }
    const scale = Math.min(maxDim / width, maxDim / height);
    const outW = Math.max(8, Math.round(width * scale));
    const outH = Math.max(8, Math.round(height * scale));
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    try {
      const octx = outCanvas.getContext('2d');
      if (!octx) return srcCanvas.toDataURL('image/png');
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(srcCanvas, 0, 0, outW, outH);
      return outCanvas.toDataURL('image/png');
    } finally {
      outCanvas.width = 0;
      outCanvas.height = 0;
    }
  } finally {
    srcCanvas.width = 0;
    srcCanvas.height = 0;
  }
}

function decodeSampledBitmapAt(
  bytes: Uint8Array,
  view: DataView,
  headerOffset: number,
  blockEnd: number
): { width: number; height: number; alpha: Uint8Array } | null {
  if (headerOffset < 0 || headerOffset + 19 > blockEnd || headerOffset + 19 > bytes.length) {
    return null;
  }
  const top = view.getInt32(headerOffset, false);
  const left = view.getInt32(headerOffset + 4, false);
  const bottom = view.getInt32(headerOffset + 8, false);
  const right = view.getInt32(headerOffset + 12, false);
  const depth = view.getUint16(headerOffset + 16, false);
  const compression = bytes[headerOffset + 18];

  const width = right - left;
  const height = bottom - top;
  if (width <= 0 || height <= 0 || width > MAX_TIP_DIM || height > MAX_TIP_DIM) return null;
  if (depth !== 8 && depth !== 16) return null;
  if (compression !== 0 && compression !== 1) return null;

  const bytesPerPixel = depth === 16 ? 2 : 1;
  const rowBytes = width * bytesPerPixel;
  let pos = headerOffset + 19;

  const rawRows = new Uint8Array(rowBytes * height);
  const safeEnd = Math.min(bytes.length, blockEnd);
  if (compression === 0) {
    const safeAvailable = safeEnd - pos;
    if (safeAvailable < rowBytes) return null;
    const copyLen = Math.min(rawRows.length, safeAvailable);
    rawRows.set(bytes.subarray(pos, pos + copyLen));
  } else {
    if (pos + height * 2 > safeEnd) return null;
    const rowCounts = new Uint16Array(height);
    for (let y = 0; y < height; y++) {
      rowCounts[y] = view.getUint16(pos, false);
      pos += 2;
    }
    for (let y = 0; y < height; y++) {
      const declaredCount = rowCounts[y];
      if (pos >= safeEnd) {
        // Remaining rows stay zero-padded
        break;
      }
      const clampedCount = Math.min(declaredCount, safeEnd - pos);
      decodePackBitsRow(bytes, pos, clampedCount, rawRows, y * rowBytes, rowBytes);
      pos += declaredCount;
    }
  }

  const alpha = new Uint8Array(width * height);
  if (depth === 8) {
    alpha.set(rawRows);
  } else {
    // Downsample 16-bit big-endian plane to 8-bit alpha
    for (let i = 0; i < width * height; i++) {
      alpha[i] = rawRows[i * 2];
    }
  }
  return { width, height, alpha };
}

/* ─── Structured Action Descriptor (`8BIMdesc`) Parser ─── */

class DescriptorCursor {
  pos: number;
  constructor(
    public readonly bytes: Uint8Array,
    public readonly view: DataView,
    start: number,
    public readonly end: number
  ) {
    this.pos = Math.max(0, start);
  }

  remaining(): number {
    return this.end - this.pos;
  }

  readUint32(): number | null {
    if (this.pos + 4 > this.end) return null;
    const v = this.view.getUint32(this.pos, false);
    this.pos += 4;
    return v;
  }

  readInt32(): number | null {
    if (this.pos + 4 > this.end) return null;
    const v = this.view.getInt32(this.pos, false);
    this.pos += 4;
    return v;
  }

  readDouble(): number | null {
    if (this.pos + 8 > this.end) return null;
    const v = this.view.getFloat64(this.pos, false);
    this.pos += 8;
    return v;
  }

  readBool(): boolean | null {
    if (this.pos + 1 > this.end) return null;
    return this.bytes[this.pos++] !== 0;
  }

  readAsciiFixed(len: number): string | null {
    if (len < 0 || this.pos + len > this.end) return null;
    const s = readAscii(this.bytes, this.pos, len);
    this.pos += len;
    return s;
  }

  readIdOrKey(): string | null {
    const len = this.readUint32();
    if (len === null) return null;
    const actualLen = len === 0 ? 4 : len;
    if (actualLen > 256) return null;
    return this.readAsciiFixed(actualLen);
  }

  readUnicodeString(): string | null {
    const charCount = this.readUint32();
    if (charCount === null || charCount > 4096 || this.pos + charCount * 2 > this.end) {
      return null;
    }
    let out = '';
    for (let i = 0; i < charCount; i++) {
      const code = this.view.getUint16(this.pos + i * 2, false);
      if (code >= 32 && code < 0xd800) out += String.fromCharCode(code);
    }
    this.pos += charCount * 2;
    return out.trim();
  }
}

type DescObject = {
  classId: string;
  props: Record<string, unknown>;
};

function readDescValue(cur: DescriptorCursor, typeCode: string, depth: number): unknown {
  if (depth > MAX_DESC_DEPTH || cur.remaining() <= 0) return undefined;
  switch (typeCode) {
    case 'Objc':
    case 'GlbO':
      return readDescObject(cur, depth + 1);
    case 'VlLs': {
      const count = cur.readUint32();
      if (count === null || count > 2000) return undefined;
      const list: unknown[] = [];
      for (let i = 0; i < count; i++) {
        const itemType = cur.readAsciiFixed(4);
        if (!itemType) break;
        const val = readDescValue(cur, itemType, depth + 1);
        if (val !== undefined) list.push(val);
      }
      return list;
    }
    case 'doub':
      return cur.readDouble();
    case 'UntF': {
      const unit = cur.readAsciiFixed(4);
      const val = cur.readDouble();
      if (unit === null || val === null) return undefined;
      return { unit, val };
    }
    case 'TEXT':
      return cur.readUnicodeString();
    case 'enum': {
      const enumType = cur.readIdOrKey();
      const enumVal = cur.readIdOrKey();
      if (enumType === null || enumVal === null) return undefined;
      return { enumType, enumVal };
    }
    case 'long':
    case 'comp':
      return cur.readInt32();
    case 'bool':
      return cur.readBool();
    case 'tdta':
    case 'alis':
    case 'Pth ': {
      const len = cur.readUint32();
      if (len === null || len > cur.remaining()) return undefined;
      cur.pos += len;
      return null;
    }
    case 'type':
    case 'GlbC': {
      const className = cur.readUnicodeString();
      const classId = cur.readIdOrKey();
      if (className === null || classId === null) return undefined;
      return null;
    }
    case 'UnFl': {
      const unit = cur.readAsciiFixed(4);
      const count = cur.readUint32();
      if (unit === null || count === null || count > 4096 || cur.pos + count * 8 > cur.end) {
        return undefined;
      }
      cur.pos += count * 8;
      return null;
    }
    case 'larg': {
      if (cur.remaining() < 8) return undefined;
      cur.pos += 8;
      return null;
    }
    case 'name':
      return cur.readUnicodeString();
    case 'Idnt':
    case 'indx':
      return cur.readInt32();
    case 'Clss': {
      const className = cur.readUnicodeString();
      const classId = cur.readIdOrKey();
      if (className === null || classId === null) return undefined;
      return null;
    }
    case 'prop': {
      const className = cur.readUnicodeString();
      const classId = cur.readIdOrKey();
      const keyId = cur.readIdOrKey();
      if (className === null || classId === null || keyId === null) return undefined;
      return null;
    }
    case 'Enmr': {
      const className = cur.readUnicodeString();
      const classId = cur.readIdOrKey();
      const enumType = cur.readIdOrKey();
      const enumVal = cur.readIdOrKey();
      if (className === null || classId === null || enumType === null || enumVal === null) {
        return undefined;
      }
      return null;
    }
    case 'rele': {
      const className = cur.readUnicodeString();
      const classId = cur.readIdOrKey();
      const value = cur.readInt32();
      if (className === null || classId === null || value === null) return undefined;
      return null;
    }
    case 'obj ': {
      const count = cur.readUint32();
      if (count === null || count > 256) return undefined;
      for (let i = 0; i < count; i++) {
        const refType = cur.readAsciiFixed(4);
        if (!refType) return undefined;
        if (readDescValue(cur, refType, depth + 1) === undefined) return undefined;
      }
      return null;
    }
    default:
      return undefined;
  }
}

function readDescObject(cur: DescriptorCursor, depth: number): DescObject | null {
  if (depth > MAX_DESC_DEPTH) return null;
  // Object header: Unicode class name + class ID + property count
  const className = cur.readUnicodeString();
  if (className === null) return null;
  const classId = cur.readIdOrKey();
  if (classId === null) return null;
  const count = cur.readUint32();
  if (count === null || count > 256) return null;

  const props: Record<string, unknown> = {};
  for (let i = 0; i < count; i++) {
    const key = cur.readIdOrKey();
    const typeCode = cur.readAsciiFixed(4);
    if (!key || !typeCode) break;
    const value = readDescValue(cur, typeCode, depth + 1);
    if (value === undefined) break;
    if (value === null) continue;
    props[key] = value;
  }
  return { classId, props };
}

function asNumericValue(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw && typeof raw === 'object' && 'val' in raw) {
    const v = (raw as { val: unknown }).val;
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return undefined;
}

function parseBvTyDynamic(raw: unknown): {
  mode: number;
  amount: number;
} | null {
  if (!raw || typeof raw !== 'object' || !('props' in raw)) return null;
  const obj = raw as DescObject;
  const mode = asNumericValue(obj.props.bVTy);
  const jitter = asNumericValue(obj.props.jitter);
  if (mode === undefined) return null;
  return {
    mode: Math.round(mode),
    amount: jitter !== undefined ? clampUnit(jitter / 100, 0, 1) : 0.72,
  };
}

function extractBrushMetaFromDescObject(obj: DescObject): AbrBrushMetadata {
  const meta: AbrBrushMetadata = {};
  if (typeof obj.props['Nm  '] === 'string' && obj.props['Nm  '].trim()) {
    meta.name = obj.props['Nm  '].trim().slice(0, 32);
  }
  if (typeof obj.props.sampledData === 'string' && obj.props.sampledData.trim()) {
    meta.sampledDataId = obj.props.sampledData.trim();
  }

  const brsh = obj.props.Brsh as DescObject | undefined;
  if (brsh && typeof brsh === 'object' && 'props' in brsh) {
    const bp = brsh.props;
    if (typeof bp.sampledData === 'string' && bp.sampledData.trim()) {
      meta.sampledDataId = bp.sampledData.trim();
    }
    const dmtr = asNumericValue(bp.Dmtr);
    if (dmtr !== undefined) meta.diameter = Math.max(4, Math.min(220, dmtr));

    const spcn = asNumericValue(bp.Spcn);
    if (spcn !== undefined) meta.spacing = clampUnit(spcn / 100, 0.05, 1.2);

    const hrdn = asNumericValue(bp.Hrdn);
    if (hrdn !== undefined) meta.hardness = clampUnit(hrdn / 100, 0, 1);

    const angl = asNumericValue(bp.Angl);
    if (angl !== undefined) meta.angle = Math.max(-180, Math.min(180, angl));

    const rndn = asNumericValue(bp.Rndn);
    if (rndn !== undefined) meta.roundness = clampUnit(rndn / 100, 0.15, 1);
  }

  // `bVTy` mappings: 1 = Fade, 2 = Pen Pressure, 3 = Pen Tilt
  const szDyn = parseBvTyDynamic(obj.props.szVr);
  if (szDyn) {
    if (szDyn.mode === 1) meta.fadeRate = Math.max(meta.fadeRate ?? 0, 0.35 + szDyn.amount * 0.45);
    else if (szDyn.mode === 2) meta.pressureSize = Math.max(0.25, szDyn.amount);
    else if (szDyn.mode === 3) meta.tiltSize = Math.max(0.25, szDyn.amount);
  }

  const opDyn = parseBvTyDynamic(obj.props.opVr);
  if (opDyn) {
    if (opDyn.mode === 1) meta.fadeRate = Math.max(meta.fadeRate ?? 0, 0.3 + opDyn.amount * 0.5);
    else if (opDyn.mode === 2) meta.pressureOpacity = Math.max(0.2, opDyn.amount);
  }

  const anDyn = parseBvTyDynamic(obj.props.angleDynamics);
  if (anDyn && anDyn.mode === 3) {
    meta.tiltAngle = Math.max(0.25, anDyn.amount);
  }

  return meta;
}

function parseAbrDescriptors(
  bytes: Uint8Array,
  view: DataView,
  secStart: number,
  secEnd: number
): AbrBrushMetadata[] {
  const results: AbrBrushMetadata[] = [];
  if (secStart + 4 <= secEnd) {
    try {
      const cur = new DescriptorCursor(bytes, view, secStart + 4, secEnd);
      const root = readDescObject(cur, 0);
      const list = root?.props?.Brsh;
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item && typeof item === 'object' && 'props' in item) {
            results.push(extractBrushMetaFromDescObject(item as DescObject));
          }
        }
      }
    } catch {
      // Fall through to lightweight fallback scan below
    }
  }

  if (results.length > 0) return results;

  // Fallback scan strictly for `Nm  TEXT` entries if root descriptor version is non-standard
  for (let k = secStart; k + 12 < secEnd; k++) {
    if (
      bytes[k] === 0x4e && // 'N'
      bytes[k + 1] === 0x6d && // 'm'
      bytes[k + 2] === 0x20 &&
      bytes[k + 3] === 0x20 &&
      bytes[k + 4] === 0x54 && // 'T'
      bytes[k + 5] === 0x45 && // 'E'
      bytes[k + 6] === 0x58 && // 'X'
      bytes[k + 7] === 0x54 // 'T'
    ) {
      const strLen = view.getUint32(k + 8, false);
      if (strLen > 0 && strLen < 80 && k + 12 + strLen * 2 <= secEnd) {
        let nm = '';
        for (let c = 0; c < strLen; c++) {
          const code = view.getUint16(k + 12 + c * 2, false);
          if (code >= 32 && code < 0xd800) nm += String.fromCharCode(code);
        }
        if (nm.trim()) results.push({ name: nm.trim().slice(0, 32) });
      }
    }
  }
  return results;
}

function buildPresetFromTip(
  tipDataUrl: string,
  name: string,
  index: number,
  meta: AbrBrushMetadata = {}
): CustomBrushPreset {
  const baseTool: BrushToolType = 'brush';
  const shaderParams: BrushShaderParams = {
    ...DEFAULT_BRUSH_SHADER_PARAMS,
    enabled: true,
    spacing: meta.spacing ?? 0.16,
    roundness: meta.roundness ?? 1,
    angle: meta.angle ?? 0,
    followStrokeAngle: false,
    hardness: meta.hardness ?? 0.9,
    grainDepth: 0.08,
    grainScale: 1,
    sizeJitter: 0.06,
    opacityJitter: 0.05,
    angleJitter: 0.08,
    scatter: 0,
    pressureSize: meta.pressureSize ?? 0.72,
    pressureOpacity: meta.pressureOpacity ?? 0.35,
    tiltSize: meta.tiltSize,
    tiltAngle: meta.tiltAngle,
    fadeRate: meta.fadeRate,
    tipShape: 'custom',
    tipImageDataUrl: tipDataUrl,
    tipSourceName: name,
  };
  const settings: ToolSettings = {
    ...DEFAULT_TOOL_SETTINGS[baseTool],
    size: meta.diameter ?? 44,
    opacity: 0.92,
    taper: 0.45,
    streamline: 0.25,
    pigmentMixing: true,
    shaderParams,
  };
  return {
    id: `cb-abr-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    baseTool,
    settings,
    createdAt: Date.now() + index,
    sourceKind: 'userImported',
  };
}

function cleanBrushTitle(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/^atelier-/i, '')
    .replace(/-[0-9a-f]{4,}$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
  if (!cleaned || /^[0-9a-f]{8,}$/i.test(cleaned)) return fallback;
  return cleaned.slice(0, 32);
}

/* ─── Binary .ABR Decoder (v1, v2 & v6+ `8BIMsamp` / `8BIMdesc`) ─── */

export function decodeAbrFile(buffer: ArrayBuffer, filename = 'Imported Brushes.abr'): DecodedAbrPack {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes.length < 8) {
    throw new Error('File is too small to be a valid .abr brush pack');
  }

  const version = view.getUint16(0, false);
  const subOrCount = view.getUint16(2, false);
  const packName = filename.replace(/\.abr$/i, '').trim() || 'Imported Brush Pack';
  const brushes: CustomBrushPreset[] = [];

  if (version === 1 || version === 2) {
    // Classic v1 / v2 format
    let pos = 4;
    const count = subOrCount;
    for (let i = 0; i < count && pos + 6 <= bytes.length; i++) {
      const brushType = view.getUint16(pos, false);
      pos += 2;
      const brushSize = view.getUint32(pos, false);
      pos += 4;
      const nextPos = pos + brushSize;
      if (nextPos > bytes.length || brushSize === 0) break;

      if (brushType === 2 && brushSize > 32) {
        let p = pos;
        p += 4; // misc
        const spacingPct = view.getUint16(p, false);
        p += 2;
        let name = `${packName} ${brushes.length + 1}`;
        if (version === 2 && p + 4 <= nextPos) {
          const nameLen = view.getUint32(p, false);
          p += 4;
          let decodedName = '';
          for (let c = 0; c < nameLen && p + 2 <= nextPos; c++) {
            const code = view.getUint16(p, false);
            p += 2;
            if (code >= 32 && code < 0xd800) decodedName += String.fromCharCode(code);
          }
          if (decodedName.trim()) name = decodedName.trim().slice(0, 32);
        }
        p += 1; // antialias
        p += 8; // 16-bit bounds (top, left, bottom, right)
        const bmp = decodeSampledBitmapAt(bytes, view, p, nextPos);
        if (bmp) {
          const dataUrl = alphaMaskToTipDataUrl(bmp.alpha, bmp.width, bmp.height);
          if (dataUrl) {
            const normSpacing =
              spacingPct > 0 && spacingPct <= 500
                ? clampUnit(spacingPct / 100, 0.06, 1.1)
                : 0.16;
            brushes.push(
              buildPresetFromTip(dataUrl, name, brushes.length, { spacing: normSpacing })
            );
          }
        }
      }
      pos = nextPos;
      if (brushes.length >= MAX_IMPORT_BRUSHES) break;
    }
  } else if (version >= 6) {
    // Modern v6.1 / v6.2 / v10 (`8BIM` tagged sections)
    const subversion = subOrCount;
    const descMetadata: AbrBrushMetadata[] = [];

    // First pass: extract structured `8BIMdesc` metadata if present
    const descBySampledId = new Map<string, AbrBrushMetadata>();
    let scanPos = 4;
    while (scanPos + 12 <= bytes.length) {
      const sig = readAscii(bytes, scanPos, 4);
      if (sig !== '8BIM') {
        scanPos += 1;
        continue;
      }
      const tag = readAscii(bytes, scanPos + 4, 4);
      const secLen = view.getUint32(scanPos + 8, false);
      const secStart = scanPos + 12;
      const secEnd = Math.min(bytes.length, secStart + secLen);

      if (tag === 'desc') {
        const parsed = parseAbrDescriptors(bytes, view, secStart, secEnd);
        for (const item of parsed) {
          if (item.sampledDataId) {
            descBySampledId.set(item.sampledDataId, item);
          }
          descMetadata.push(item);
        }
      }
      scanPos = secEnd + (secLen % 4 === 0 ? 0 : 4 - (secLen % 4));
    }

    // Second pass: decode `8BIMsamp` sampled brush tips
    let pos = 4;
    while (pos + 12 <= bytes.length) {
      const sig = readAscii(bytes, pos, 4);
      if (sig !== '8BIM') {
        pos += 1;
        continue;
      }
      const tag = readAscii(bytes, pos + 4, 4);
      const secLen = view.getUint32(pos + 8, false);
      const secStart = pos + 12;
      const secEnd = Math.min(bytes.length, secStart + secLen);

      if (tag === 'samp') {
        let entryPos = secStart;
        while (entryPos + 8 < secEnd && brushes.length < MAX_IMPORT_BRUSHES) {
          const entryLen = view.getUint32(entryPos, false);
          entryPos += 4;
          if (entryLen <= 4 || entryPos + entryLen > secEnd + 4) break;
          const entryEnd = Math.min(secEnd, entryPos + entryLen);

          // Pascal ID string
          const idLen = bytes[entryPos];
          const idStr = readAscii(bytes, entryPos + 1, idLen);
          const afterId = entryPos + 1 + idLen;

          const candidateOffsets =
            subversion === 1
              ? [afterId + 10, afterId + 264, afterId + 47]
              : [afterId + 264, afterId + 10, afterId + 263, afterId + 265, afterId + 47];

          let decoded: { width: number; height: number; alpha: Uint8Array } | null = null;
          for (const off of candidateOffsets) {
            decoded = decodeSampledBitmapAt(bytes, view, off, entryEnd);
            if (decoded) break;
          }

          if (decoded) {
            const dataUrl = alphaMaskToTipDataUrl(decoded.alpha, decoded.width, decoded.height);
            if (dataUrl) {
              const trimmedId = idStr.trim();
              const meta =
                descBySampledId.get(idStr) ??
                descBySampledId.get(trimmedId) ??
                descMetadata[brushes.length] ??
                {};
              const fallbackName = `${packName} ${brushes.length + 1}`;
              const finalName = meta.name
                ? meta.name.slice(0, 32)
                : cleanBrushTitle(idStr, fallbackName);
              brushes.push(buildPresetFromTip(dataUrl, finalName, brushes.length, meta));
            }
          }

          const pad = entryLen % 4 === 0 ? 0 : 4 - (entryLen % 4);
          entryPos += entryLen + pad;
        }
      }

      pos = secEnd + (secLen % 4 === 0 ? 0 : 4 - (secLen % 4));
    }
  } else {
    throw new Error(`Unsupported .abr version (${version})`);
  }

  if (brushes.length === 0) {
    throw new Error('No sampled brush tips found in this .abr file');
  }

  return {
    packName,
    version,
    brushes,
  };
}

/* ─── Binary .ABR v6.2 Encoder ─── */

async function extractBrushTipAlpha(
  preset: { name: string; baseTool: BrushToolType; settings: ToolSettings },
  size = 128
): Promise<Uint8Array> {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const alpha = new Uint8Array(size * size);
  if (!ctx) return alpha;

  const tipUrl = preset.settings.shaderParams?.tipImageDataUrl;
  if (tipUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = tipUrl;
      });
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(img, 0, 0, size, size);
    } catch {
      renderBrushFootprint(
        ctx,
        preset.baseTool,
        preset.settings.stampStyle ?? 'classic',
        preset.settings,
        '#FFFFFF',
        size,
        size
      );
    }
  } else {
    renderBrushFootprint(
      ctx,
      preset.baseTool,
      preset.settings.stampStyle ?? 'classic',
      preset.settings,
      '#FFFFFF',
      size,
      size
    );
  }

  try {
    const data = ctx.getImageData(0, 0, size, size).data;
    for (let i = 0; i < size * size; i++) {
      alpha[i] = data[i * 4 + 3];
    }
  } catch {
    // Tainted canvas or readback failure: return empty mask safely
  } finally {
    c.width = 0;
    c.height = 0;
  }
  return alpha;
}

class AbrBinaryWriter {
  private chunks: Uint8Array[] = [];
  private total = 0;

  writeBytes(arr: Uint8Array): void {
    this.chunks.push(arr);
    this.total += arr.length;
  }

  writeUint8(v: number): void {
    this.writeBytes(new Uint8Array([v & 0xff]));
  }

  writeUint16(v: number): void {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, v, false);
    this.writeBytes(b);
  }

  writeUint32(v: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v >>> 0, false);
    this.writeBytes(b);
  }

  writeInt32(v: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setInt32(0, v, false);
    this.writeBytes(b);
  }

  writeAscii(text: string): void {
    const b = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) b[i] = text.charCodeAt(i) & 0x7f;
    this.writeBytes(b);
  }

  writeUnicodeString(text: string): void {
    this.writeUint32(text.length);
    const b = new Uint8Array(text.length * 2);
    const dv = new DataView(b.buffer);
    for (let i = 0; i < text.length; i++) {
      dv.setUint16(i * 2, text.charCodeAt(i), false);
    }
    this.writeBytes(b);
  }

  writeIdOrKey(key: string): void {
    if (key.length === 4) {
      this.writeUint32(0);
    } else {
      this.writeUint32(key.length);
    }
    this.writeAscii(key);
  }

  writeZeros(count: number): void {
    if (count > 0) this.writeBytes(new Uint8Array(count));
  }

  toUint8Array(): Uint8Array {
    const out = new Uint8Array(this.total);
    let off = 0;
    for (const c of this.chunks) {
      out.set(c, off);
      off += c.length;
    }
    return out;
  }
}

export async function encodeAbrBrushPack(
  brushes: { name: string; baseTool: BrushToolType; settings: ToolSettings }[]
): Promise<Blob> {
  const tipSize = 128;
  const sampWriter = new AbrBinaryWriter();
  const usedIds = new Set<string>();
  const exportedEntries: { name: string; idStr: string; settings: ToolSettings }[] = [];

  for (let i = 0; i < brushes.length; i++) {
    const b = brushes[i];
    const alpha = await extractBrushTipAlpha(b, tipSize);

    const slug =
      b.name
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 24) || `brush-${i + 1}`;
    let idStr = `atelier-${slug}`;
    let suffix = i + 1;
    while (usedIds.has(idStr)) {
      idStr = `atelier-${slug.slice(0, 20)}-${suffix++}`;
    }
    usedIds.add(idStr);
    exportedEntries.push({ name: b.name.slice(0, 64), idStr, settings: b.settings });

    const compressedRows: Uint8Array[] = [];
    for (let y = 0; y < tipSize; y++) {
      compressedRows.push(encodePackBitsRow(alpha.subarray(y * tipSize, (y + 1) * tipSize)));
    }

    const entryWriter = new AbrBinaryWriter();
    entryWriter.writeUint8(idStr.length);
    entryWriter.writeAscii(idStr);
    entryWriter.writeZeros(264);
    entryWriter.writeInt32(0);
    entryWriter.writeInt32(0);
    entryWriter.writeInt32(tipSize);
    entryWriter.writeInt32(tipSize);
    entryWriter.writeUint16(8);
    entryWriter.writeUint8(1);
    for (let y = 0; y < tipSize; y++) {
      entryWriter.writeUint16(compressedRows[y].length);
    }
    for (let y = 0; y < tipSize; y++) {
      entryWriter.writeBytes(compressedRows[y]);
    }

    const entryBytes = entryWriter.toUint8Array();
    sampWriter.writeUint32(entryBytes.length);
    sampWriter.writeBytes(entryBytes);
    const pad = entryBytes.length % 4 === 0 ? 0 : 4 - (entryBytes.length % 4);
    sampWriter.writeZeros(pad);
  }

  // Build `8BIMdesc` section preserving full Unicode (including non-ASCII) names & sampledData IDs
  const descWriter = new AbrBinaryWriter();
  descWriter.writeUint32(16); // Descriptor version
  descWriter.writeUnicodeString('');
  descWriter.writeIdOrKey('null');
  descWriter.writeUint32(1); // root property count: Brsh list
  descWriter.writeIdOrKey('Brsh');
  descWriter.writeAscii('VlLs');
  descWriter.writeUint32(exportedEntries.length);

  for (const item of exportedEntries) {
    descWriter.writeAscii('Objc');
    descWriter.writeUnicodeString('');
    descWriter.writeIdOrKey('brushPreset');
    descWriter.writeUint32(2); // Nm  + sampledData
    descWriter.writeIdOrKey('Nm  ');
    descWriter.writeAscii('TEXT');
    descWriter.writeUnicodeString(item.name);
    descWriter.writeIdOrKey('sampledData');
    descWriter.writeAscii('TEXT');
    descWriter.writeUnicodeString(item.idStr);
  }

  const sampBytes = sampWriter.toUint8Array();
  const descBytes = descWriter.toUint8Array();
  const root = new AbrBinaryWriter();
  root.writeUint16(6);
  root.writeUint16(2);
  root.writeAscii('8BIM');
  root.writeAscii('samp');
  root.writeUint32(sampBytes.length);
  root.writeBytes(sampBytes);
  root.writeZeros(sampBytes.length % 4 === 0 ? 0 : 4 - (sampBytes.length % 4));
  root.writeAscii('8BIM');
  root.writeAscii('desc');
  root.writeUint32(descBytes.length);
  root.writeBytes(descBytes);
  root.writeZeros(descBytes.length % 4 === 0 ? 0 : 4 - (descBytes.length % 4));

  const finalBytes = root.toUint8Array();
  return new Blob([finalBytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
}
