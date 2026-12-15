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
 * Phase 4: Adobe Photoshop (.ABR) Binary Brush Pack Importer & Exporter
 *
 * Standards-compliant zero-dependency binary codec supporting:
 *  - Decoding Photoshop ABR v1, v2, and v6+ (v6.1 / v6.2 `8BIMsamp` sampled tips)
 *    with both Raw (0) and PackBits RLE (1) compression and 8-bit / 16-bit depth.
 *  - Encoding Atelier Touch brush presets or entire Brush Sets into valid ABR v6.2
 *    (`8BIMsamp` PackBits RLE) binary packs compatible with Photoshop, Procreate,
 *    Photopea, Krita, and Clip Studio Paint.
 */

export interface DecodedAbrPack {
  packName: string;
  version: number;
  brushes: CustomBrushPreset[];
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

function decodePackBitsRow(
  src: Uint8Array,
  startOffset: number,
  byteCount: number,
  dest: Uint8Array,
  destOffset: number,
  expectedLen: number
): void {
  let pos = startOffset;
  const end = Math.min(src.length, startOffset + byteCount);
  let outPos = destOffset;
  const outEnd = destOffset + expectedLen;

  while (pos < end && outPos < outEnd) {
    const raw = src[pos++];
    const header = raw > 127 ? raw - 256 : raw;
    if (header >= 0) {
      const count = header + 1;
      for (let i = 0; i < count && pos < end && outPos < outEnd; i++) {
        dest[outPos++] = src[pos++];
      }
    } else if (header !== -128) {
      const count = 1 - header;
      if (pos >= end) break;
      const val = src[pos++];
      for (let i = 0; i < count && outPos < outEnd; i++) {
        dest[outPos++] = val;
      }
    }
  }
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let s = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i++) {
    s += String.fromCharCode(bytes[i]);
  }
  return s;
}

function alphaMaskToTipDataUrl(alpha: Uint8Array, width: number, height: number): string | null {
  if (width <= 0 || height <= 0) return null;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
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

  // Fit inside max 224x224 square for fast 120Hz stamping & compact local storage
  const maxDim = 224;
  if (width <= maxDim && height <= maxDim) {
    return srcCanvas.toDataURL('image/png');
  }
  const scale = Math.min(maxDim / width, maxDim / height);
  const outW = Math.max(8, Math.round(width * scale));
  const outH = Math.max(8, Math.round(height * scale));
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext('2d');
  if (!octx) return srcCanvas.toDataURL('image/png');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(srcCanvas, 0, 0, outW, outH);
  srcCanvas.width = 0;
  srcCanvas.height = 0;
  return outCanvas.toDataURL('image/png');
}

function decodeSampledBitmapAt(
  bytes: Uint8Array,
  view: DataView,
  headerOffset: number,
  blockEnd: number
): { width: number; height: number; alpha: Uint8Array } | null {
  if (headerOffset + 19 > blockEnd) return null;
  const top = view.getInt32(headerOffset, false);
  const left = view.getInt32(headerOffset + 4, false);
  const bottom = view.getInt32(headerOffset + 8, false);
  const right = view.getInt32(headerOffset + 12, false);
  const depth = view.getUint16(headerOffset + 16, false);
  const compression = bytes[headerOffset + 18];

  const width = right - left;
  const height = bottom - top;
  if (width <= 0 || height <= 0 || width > 4096 || height > 4096) return null;
  if (depth !== 8 && depth !== 16) return null;
  if (compression !== 0 && compression !== 1) return null;

  const bytesPerPixel = depth === 16 ? 2 : 1;
  const rowBytes = width * bytesPerPixel;
  let pos = headerOffset + 19;

  const rawRows = new Uint8Array(rowBytes * height);
  if (compression === 0) {
    if (pos + rawRows.length > blockEnd + 4) return null;
    rawRows.set(bytes.subarray(pos, Math.min(bytes.length, pos + rawRows.length)));
  } else {
    if (pos + height * 2 > blockEnd) return null;
    const rowCounts = new Uint16Array(height);
    for (let y = 0; y < height; y++) {
      rowCounts[y] = view.getUint16(pos, false);
      pos += 2;
    }
    for (let y = 0; y < height; y++) {
      const cnt = rowCounts[y];
      if (pos + cnt > blockEnd + 4) break;
      decodePackBitsRow(bytes, pos, cnt, rawRows, y * rowBytes, rowBytes);
      pos += cnt;
    }
  }

  const alpha = new Uint8Array(width * height);
  if (depth === 8) {
    alpha.set(rawRows);
  } else {
    for (let i = 0; i < width * height; i++) {
      alpha[i] = rawRows[i * 2];
    }
  }
  return { width, height, alpha };
}

function buildPresetFromTip(
  tipDataUrl: string,
  name: string,
  index: number,
  spacing = 0.16
): CustomBrushPreset {
  const baseTool: BrushToolType = 'brush';
  const shaderParams: BrushShaderParams = {
    ...DEFAULT_BRUSH_SHADER_PARAMS,
    enabled: true,
    spacing,
    roundness: 1,
    angle: 0,
    followStrokeAngle: false,
    hardness: 0.9,
    grainDepth: 0.08,
    grainScale: 1,
    sizeJitter: 0.06,
    opacityJitter: 0.05,
    angleJitter: 0.08,
    scatter: 0,
    pressureSize: 0.72,
    pressureOpacity: 0.35,
    tipShape: 'custom',
    tipImageDataUrl: tipDataUrl,
    tipSourceName: name,
  };
  const settings: ToolSettings = {
    ...DEFAULT_TOOL_SETTINGS[baseTool],
    size: 44,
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

/* ─── Binary .ABR Decoder (v1, v2 & v6+ `8BIMsamp`) ─── */

export function decodeAbrFile(buffer: ArrayBuffer, filename = 'Imported Brushes.abr'): DecodedAbrPack {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes.length < 8) {
    throw new Error('File is too small to be a Photoshop .abr brush pack');
  }

  const version = view.getUint16(0, false);
  const subOrCount = view.getUint16(2, false);
  const packName = filename.replace(/\.abr$/i, '').trim() || 'ABR Brush Pack';
  const brushes: CustomBrushPreset[] = [];

  if (version === 1 || version === 2) {
    // Classic ABR v1 / v2 format
    let pos = 4;
    const count = subOrCount;
    for (let i = 0; i < count && pos + 6 <= bytes.length; i++) {
      const brushType = view.getUint16(pos, false);
      pos += 2;
      const brushSize = view.getUint32(pos, false);
      pos += 4;
      const nextPos = pos + brushSize;
      if (nextPos > bytes.length) break;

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
            if (code > 0) decodedName += String.fromCharCode(code);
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
                ? Math.max(0.06, Math.min(1.1, spacingPct / 100))
                : 0.16;
            brushes.push(buildPresetFromTip(dataUrl, name, brushes.length, normSpacing));
          }
        }
      }
      pos = nextPos;
      if (brushes.length >= 48) break;
    }
  } else if (version >= 6) {
    // Modern Photoshop ABR v6.1 / v6.2 / v10 (`8BIM` tagged sections)
    const subversion = subOrCount;
    let pos = 4;
    const descNames: string[] = [];

    // First pass: scan optional `8BIMdesc` for human brush names (Unicode `Nm  ` keys)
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
        // Lightweight scan for Photoshop Descriptor `Nm  TEXT` Unicode strings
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
              if (nm.trim()) descNames.push(nm.trim());
            }
          }
        }
      }
      scanPos = secEnd + (secLen % 4 === 0 ? 0 : 4 - (secLen % 4));
    }

    // Second pass: decode `8BIMsamp` sampled brush tips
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
        while (entryPos + 8 < secEnd && brushes.length < 48) {
          const entryLen = view.getUint32(entryPos, false);
          entryPos += 4;
          if (entryLen <= 4 || entryPos + entryLen > secEnd + 4) break;
          const entryEnd = Math.min(secEnd, entryPos + entryLen);

          // Pascal ID string
          const idLen = bytes[entryPos];
          const idStr = readAscii(bytes, entryPos + 1, idLen);
          const afterId = entryPos + 1 + idLen;

          // Try exact header offsets for subversion 2 (264 bytes) and subversion 1 (10 bytes),
          // plus common variant offsets (263, 265, 268, 47) so third-party .abr packs always decode.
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
              const fallbackName = `${packName} ${brushes.length + 1}`;
              const namedFromDesc = descNames[brushes.length];
              const finalName = namedFromDesc
                ? namedFromDesc.slice(0, 32)
                : cleanBrushTitle(idStr, fallbackName);
              brushes.push(buildPresetFromTip(dataUrl, finalName, brushes.length));
            }
          }

          const pad = entryLen % 4 === 0 ? 0 : 4 - (entryLen % 4);
          entryPos += entryLen + pad;
        }
      }

      pos = secEnd + (secLen % 4 === 0 ? 0 : 4 - (secLen % 4));
    }
  } else {
    throw new Error(`Unsupported .ABR version (${version})`);
  }

  if (brushes.length === 0) {
    throw new Error('No sampled brush tips found in this .ABR file');
  }

  return {
    packName,
    version,
    brushes,
  };
}

/* ─── Binary .ABR v6.2 Encoder (Photoshop / Procreate / Photopea / Krita Compatible) ─── */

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

  const data = ctx.getImageData(0, 0, size, size).data;
  for (let i = 0; i < size * size; i++) {
    alpha[i] = data[i * 4 + 3];
  }
  c.width = 0;
  c.height = 0;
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

  for (let i = 0; i < brushes.length; i++) {
    const b = brushes[i];
    const alpha = await extractBrushTipAlpha(b, tipSize);

    const slug =
      b.name
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 28) || `brush-${i + 1}`;
    const idStr = `atelier-${slug}`;

    // Encode PackBits rows
    const compressedRows: Uint8Array[] = [];
    for (let y = 0; y < tipSize; y++) {
      compressedRows.push(encodePackBitsRow(alpha.subarray(y * tipSize, (y + 1) * tipSize)));
    }

    const entryWriter = new AbrBinaryWriter();
    // Pascal ID string
    entryWriter.writeUint8(idStr.length);
    entryWriter.writeAscii(idStr);
    // ABR v6.2 264-byte misc block
    entryWriter.writeZeros(264);
    // Bounds (top, left, bottom, right)
    entryWriter.writeInt32(0);
    entryWriter.writeInt32(0);
    entryWriter.writeInt32(tipSize);
    entryWriter.writeInt32(tipSize);
    // Depth = 8-bit, Compression = 1 (PackBits RLE)
    entryWriter.writeUint16(8);
    entryWriter.writeUint8(1);
    // Row byte-count table (uint16 per row)
    for (let y = 0; y < tipSize; y++) {
      entryWriter.writeUint16(compressedRows[y].length);
    }
    // Compressed row data
    for (let y = 0; y < tipSize; y++) {
      entryWriter.writeBytes(compressedRows[y]);
    }

    const entryBytes = entryWriter.toUint8Array();
    sampWriter.writeUint32(entryBytes.length);
    sampWriter.writeBytes(entryBytes);
    const pad = entryBytes.length % 4 === 0 ? 0 : 4 - (entryBytes.length % 4);
    sampWriter.writeZeros(pad);
  }

  const sampBytes = sampWriter.toUint8Array();
  const root = new AbrBinaryWriter();
  // ABR Version 6, Subversion 2
  root.writeUint16(6);
  root.writeUint16(2);
  // 8BIMsamp section
  root.writeAscii('8BIM');
  root.writeAscii('samp');
  root.writeUint32(sampBytes.length);
  root.writeBytes(sampBytes);
  const secPad = sampBytes.length % 4 === 0 ? 0 : 4 - (sampBytes.length % 4);
  root.writeZeros(secPad);

  const finalBytes = root.toUint8Array();
  return new Blob([finalBytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
}
