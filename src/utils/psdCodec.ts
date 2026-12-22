import { BlendMode, LayerMeta, getMaxRasterLayers } from '../types/studio';
import { clamp } from './color';

/**
 * Phase 3: Adobe Photoshop (.PSD) Binary Encoder & Decoder
 *
 * Standards-compliant PSD v1 (8BPS) 8-bit RGBA codec with PackBits RLE compression,
 * per-layer tight bounding boxes, Unicode (`luni`) layer names, blend modes, opacity,
 * visibility flags, clipping mask bits, and full merged composite preview image.
 *
 * Opens natively in Adobe Photoshop, Photopea, Procreate, Clip Studio Paint, Krita,
 * and Affinity Photo — 100% offline with zero external dependencies.
 */

export interface PsdExportLayerInput {
  meta: LayerMeta;
  canvas: HTMLCanvasElement;
}

export interface DecodedPsdLayer {
  name: string;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  clipped: boolean;
  canvas: HTMLCanvasElement;
}

export interface DecodedPsdDocument {
  title: string;
  width: number;
  height: number;
  layers: DecodedPsdLayer[];
  trimmedCount?: number;
}

const BLEND_TO_PSD_KEY: Record<BlendMode, string> = {
  'source-over': 'norm',
  multiply: 'mul ',
  'color-burn': 'idiv',
  screen: 'scrn',
  overlay: 'over',
  'soft-light': 'sLit',
  darken: 'dark',
  lighten: 'lite',
  'color-dodge': 'div ',
  difference: 'diff',
};

const PSD_KEY_TO_BLEND: Record<string, BlendMode> = {
  norm: 'source-over',
  pass: 'source-over',
  'mul ': 'multiply',
  lbrn: 'color-burn',
  idiv: 'color-burn',
  scrn: 'screen',
  lddg: 'screen',
  over: 'overlay',
  sLit: 'soft-light',
  hLit: 'overlay',
  dark: 'darken',
  lite: 'lighten',
  'div ': 'color-dodge',
  diff: 'difference',
  smud: 'difference',
};

/* ─── PackBits RLE Compression & Decompression ─── */

function encodePackBitsRow(row: Uint8Array): Uint8Array {
  const len = row.length;
  if (len === 0) return new Uint8Array(0);
  const out: number[] = [];
  let i = 0;

  while (i < len) {
    // Check for a run of identical bytes (min length 3)
    let runLen = 1;
    while (i + runLen < len && runLen < 128 && row[i + runLen] === row[i]) {
      runLen++;
    }
    if (runLen >= 3) {
      out.push((257 - runLen) & 0xff);
      out.push(row[i]);
      i += runLen;
    } else {
      // Literal run until next >=3-byte repeat or max 128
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
      const val = pos < end ? src[pos++] : 0;
      for (let i = 0; i < count && outPos < outEnd; i++) {
        dest[outPos++] = val;
      }
    }
  }
}

/* ─── Binary Growable Buffer Writer ─── */

class BinaryWriter {
  private chunks: Uint8Array[] = [];
  private total = 0;

  get length(): number {
    return this.total;
  }

  writeBytes(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.total += bytes.length;
  }

  writeUint8(v: number): void {
    const b = new Uint8Array(1);
    b[0] = v & 0xff;
    this.writeBytes(b);
  }

  writeInt16(v: number): void {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setInt16(0, v, false);
    this.writeBytes(b);
  }

  writeUint16(v: number): void {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, v, false);
    this.writeBytes(b);
  }

  writeInt32(v: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setInt32(0, v, false);
    this.writeBytes(b);
  }

  writeUint32(v: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v >>> 0, false);
    this.writeBytes(b);
  }

  writeAscii(str: string): void {
    const b = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      b[i] = str.charCodeAt(i) & 0x7f;
    }
    this.writeBytes(b);
  }

  writeZeros(count: number): void {
    if (count > 0) this.writeBytes(new Uint8Array(count));
  }

  toUint8Array(): Uint8Array {
    const out = new Uint8Array(this.total);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    return out;
  }
}

function encodeChannelPackBits(plane: Uint8Array, w: number, h: number): Uint8Array {
  const writer = new BinaryWriter();
  writer.writeUint16(1); // Compression = 1 (PackBits RLE)
  if (w === 0 || h === 0) return writer.toUint8Array();

  const encodedRows: Uint8Array[] = new Array(h);
  for (let y = 0; y < h; y++) {
    const rowSlice = plane.subarray(y * w, (y + 1) * w);
    encodedRows[y] = encodePackBitsRow(rowSlice);
  }
  for (let y = 0; y < h; y++) {
    writer.writeUint16(encodedRows[y].length);
  }
  for (let y = 0; y < h; y++) {
    writer.writeBytes(encodedRows[y]);
  }
  return writer.toUint8Array();
}

function findNonTransparentBounds(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): { left: number; top: number; right: number; bottom: number } {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowBase = y * width * 4;
    for (let x = 0; x < width; x++) {
      if (rgba[rowBase + x * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { left: 0, top: 0, right: 0, bottom: 0 };
  }
  return { left: minX, top: minY, right: maxX + 1, bottom: maxY + 1 };
}

/**
 * Encodes the studio document (layered stack + flattened composite) into a standard
 * Adobe Photoshop `.psd` binary Blob.
 */
export function encodePsdDocument(params: {
  width: number;
  height: number;
  layers: PsdExportLayerInput[];
  flattenedCanvas: HTMLCanvasElement;
  includeBackgroundAlpha: boolean;
}): Blob {
  const { width, height, layers, flattenedCanvas, includeBackgroundAlpha } = params;
  const writer = new BinaryWriter();

  // 1. File Header Section (26 bytes)
  writer.writeAscii('8BPS');
  writer.writeUint16(1); // Version 1 (PSD)
  writer.writeZeros(6);
  writer.writeUint16(4); // 4 channels: R, G, B, A
  writer.writeUint32(height);
  writer.writeUint32(width);
  writer.writeUint16(8); // 8 bits per channel
  writer.writeUint16(3); // Color mode: 3 = RGB

  // 2. Color Mode Data Section (empty for RGB)
  writer.writeUint32(0);

  // 3. Image Resources Section (300 DPI ResolutionInfo block 0x03ED)
  const resBlock = new BinaryWriter();
  resBlock.writeAscii('8BIM');
  resBlock.writeUint16(0x03ed); // ResolutionInfo
  resBlock.writeUint16(0); // Empty Pascal name (2 bytes)
  resBlock.writeUint32(16); // Resource data size
  resBlock.writeUint32(300 << 16); // hRes 300.0 fixed 16.16
  resBlock.writeUint16(1); // hResUnit = pixels/inch
  resBlock.writeUint16(1); // widthUnit = inches
  resBlock.writeUint32(300 << 16); // vRes 300.0 fixed 16.16
  resBlock.writeUint16(1); // vResUnit = pixels/inch
  resBlock.writeUint16(1); // heightUnit = inches
  const resBytes = resBlock.toUint8Array();
  writer.writeUint32(resBytes.length);
  writer.writeBytes(resBytes);

  // 4. Layer and Mask Information Section
  const validLayers = layers.filter((l) => l.meta.kind !== 'adjustment');
  const layerInfoWriter = new BinaryWriter();

  // Pre-read flattened composite pixels so we only mark alpha transparency when actually used
  const fctx = flattenedCanvas.getContext('2d', { willReadFrequently: true });
  const flatRgba = fctx
    ? fctx.getImageData(0, 0, width, height).data
    : new Uint8ClampedArray(width * height * 4);
  let hasFlatTransparency = false;
  if (includeBackgroundAlpha) {
    for (let i = 3; i < flatRgba.length; i += 4) {
      if (flatRgba[i] < 255) {
        hasFlatTransparency = true;
        break;
      }
    }
  }

  // Negative layer count indicates the first alpha channel in merged data represents transparency
  layerInfoWriter.writeInt16(
    hasFlatTransparency ? -validLayers.length : validLayers.length
  );

  // Pre-encode channel data for every layer so we know exact channel lengths for the Layer Records
  const encodedChannelsPerLayer: Uint8Array[][] = [];

  for (const entry of validLayers) {
    const lctx = entry.canvas.getContext('2d', { willReadFrequently: true });
    const rgba = lctx
      ? lctx.getImageData(0, 0, width, height).data
      : new Uint8ClampedArray(width * height * 4);
    const bounds = findNonTransparentBounds(rgba, width, height);
    const bw = Math.max(0, bounds.right - bounds.left);
    const bh = Math.max(0, bounds.bottom - bounds.top);
    const pixelCount = bw * bh;

    const planeA = new Uint8Array(pixelCount);
    const planeR = new Uint8Array(pixelCount);
    const planeG = new Uint8Array(pixelCount);
    const planeB = new Uint8Array(pixelCount);

    for (let y = 0; y < bh; y++) {
      const srcRow = (bounds.top + y) * width;
      const dstRow = y * bw;
      for (let x = 0; x < bw; x++) {
        const sIdx = (srcRow + bounds.left + x) * 4;
        const dIdx = dstRow + x;
        planeR[dIdx] = rgba[sIdx];
        planeG[dIdx] = rgba[sIdx + 1];
        planeB[dIdx] = rgba[sIdx + 2];
        planeA[dIdx] = rgba[sIdx + 3];
      }
    }

    const chA = encodeChannelPackBits(planeA, bw, bh);
    const chR = encodeChannelPackBits(planeR, bw, bh);
    const chG = encodeChannelPackBits(planeG, bw, bh);
    const chB = encodeChannelPackBits(planeB, bw, bh);
    encodedChannelsPerLayer.push([chA, chR, chG, chB]);

    // Write Layer Record
    layerInfoWriter.writeInt32(bounds.top);
    layerInfoWriter.writeInt32(bounds.left);
    layerInfoWriter.writeInt32(bounds.bottom);
    layerInfoWriter.writeInt32(bounds.right);
    layerInfoWriter.writeUint16(4); // 4 channels: -1 (A), 0 (R), 1 (G), 2 (B)

    const channelIds = [-1, 0, 1, 2];
    const channelDatas = [chA, chR, chG, chB];
    for (let ci = 0; ci < 4; ci++) {
      layerInfoWriter.writeInt16(channelIds[ci]);
      layerInfoWriter.writeUint32(channelDatas[ci].length);
    }

    layerInfoWriter.writeAscii('8BIM');
    layerInfoWriter.writeAscii(BLEND_TO_PSD_KEY[entry.meta.blendMode] ?? 'norm');
    layerInfoWriter.writeUint8(Math.round(clamp(entry.meta.opacity, 0, 1) * 255));
    layerInfoWriter.writeUint8(entry.meta.clipped ? 1 : 0);
    // Flags: bit 0 = transparency protected (alphaLock), bit 1 = hidden (1 = NOT visible)
    const flags = (entry.meta.alphaLock ? 1 : 0) | (entry.meta.visible ? 0 : 2);
    layerInfoWriter.writeUint8(flags);
    layerInfoWriter.writeUint8(0); // Filler

    // Extra Data Field
    const extraWriter = new BinaryWriter();
    extraWriter.writeUint32(0); // Layer mask data length
    extraWriter.writeUint32(0); // Layer blending ranges length

    // Pascal layer name padded to multiple of 4 bytes
    const rawName = (entry.meta.name || 'Layer').slice(0, 255);
    const asciiName = rawName.replace(/[^\x20-\x7e]/g, '_');
    extraWriter.writeUint8(asciiName.length);
    extraWriter.writeAscii(asciiName);
    const namePad = (4 - ((asciiName.length + 1) % 4)) % 4;
    extraWriter.writeZeros(namePad);

    // Additional Layer Info: 'luni' Unicode UTF-16BE layer name
    const uniWriter = new BinaryWriter();
    uniWriter.writeUint32(rawName.length);
    for (let i = 0; i < rawName.length; i++) {
      uniWriter.writeUint16(rawName.charCodeAt(i));
    }
    const uniBytes = uniWriter.toUint8Array();
    const uniPad = (4 - (uniBytes.length % 4)) % 4;
    extraWriter.writeAscii('8BIM');
    extraWriter.writeAscii('luni');
    extraWriter.writeUint32(uniBytes.length + uniPad);
    extraWriter.writeBytes(uniBytes);
    extraWriter.writeZeros(uniPad);

    const extraBytes = extraWriter.toUint8Array();
    layerInfoWriter.writeUint32(extraBytes.length);
    layerInfoWriter.writeBytes(extraBytes);
  }

  // Write Channel Image Data for all layers in order
  for (const chList of encodedChannelsPerLayer) {
    for (const ch of chList) {
      layerInfoWriter.writeBytes(ch);
    }
  }

  // Pad Layer Info section to even length
  if (layerInfoWriter.length % 2 !== 0) {
    layerInfoWriter.writeUint8(0);
  }
  const layerInfoBytes = layerInfoWriter.toUint8Array();

  const layerMaskSection = new BinaryWriter();
  layerMaskSection.writeUint32(layerInfoBytes.length);
  layerMaskSection.writeBytes(layerInfoBytes);
  layerMaskSection.writeUint32(0); // Global layer mask info length
  const layerMaskBytes = layerMaskSection.toUint8Array();

  writer.writeUint32(layerMaskBytes.length);
  writer.writeBytes(layerMaskBytes);

  // 5. Merged Image Data Section (4 planar PackBits RLE channels: R, G, B, A)
  const totalPx = width * height;
  const flatPlanes = [
    new Uint8Array(totalPx),
    new Uint8Array(totalPx),
    new Uint8Array(totalPx),
    new Uint8Array(totalPx),
  ];
  for (let i = 0; i < totalPx; i++) {
    const p = i * 4;
    flatPlanes[0][i] = flatRgba[p];
    flatPlanes[1][i] = flatRgba[p + 1];
    flatPlanes[2][i] = flatRgba[p + 2];
    flatPlanes[3][i] = flatRgba[p + 3];
  }

  writer.writeUint16(1); // Compression = 1 (PackBits RLE)
  const allFlatRows: Uint8Array[] = [];
  for (let ch = 0; ch < 4; ch++) {
    const plane = flatPlanes[ch];
    for (let y = 0; y < height; y++) {
      allFlatRows.push(encodePackBitsRow(plane.subarray(y * width, (y + 1) * width)));
    }
  }
  for (let i = 0; i < allFlatRows.length; i++) {
    writer.writeUint16(allFlatRows[i].length);
  }
  for (let i = 0; i < allFlatRows.length; i++) {
    writer.writeBytes(allFlatRows[i]);
  }

  const outBytes = writer.toUint8Array();
  return new Blob([outBytes.buffer as ArrayBuffer], { type: 'image/vnd.adobe.photoshop' });
}

/* ─── Binary PSD Reader ─── */

function readAscii(bytes: Uint8Array, offset: number, len: number): string {
  let s = '';
  for (let i = 0; i < len && offset + i < bytes.length; i++) {
    s += String.fromCharCode(bytes[offset + i]);
  }
  return s;
}

function decodeChannelBytes(
  bytes: Uint8Array,
  view: DataView,
  offset: number,
  w: number,
  h: number,
  depth: number
): Uint8Array {
  const pixelCount = w * h;
  const out = new Uint8Array(pixelCount);
  if (pixelCount === 0 || offset + 2 > bytes.length) return out;

  const compression = view.getUint16(offset, false);
  let pos = offset + 2;
  const bytesPerSample = depth === 16 ? 2 : 1;
  const rowByteWidth = w * bytesPerSample;

  if (compression === 0) {
    // Raw uncompressed
    for (let i = 0; i < pixelCount && pos < bytes.length; i++) {
      out[i] = bytes[pos]; // High byte of 16-bit big-endian == 8-bit equivalent
      pos += bytesPerSample;
    }
    return out;
  }

  if (compression === 1) {
    // PackBits RLE
    const rowCounts = new Uint16Array(h);
    for (let y = 0; y < h; y++) {
      rowCounts[y] = pos + 2 <= bytes.length ? view.getUint16(pos, false) : 0;
      pos += 2;
    }
    const rowBuf = new Uint8Array(rowByteWidth);
    for (let y = 0; y < h; y++) {
      const rc = Math.min(rowCounts[y], Math.max(0, bytes.length - pos));
      rowBuf.fill(0);
      decodePackBitsRow(bytes, pos, rc, rowBuf, 0, rowByteWidth);
      pos += rc;
      const dstRow = y * w;
      if (bytesPerSample === 1) {
        out.set(rowBuf, dstRow);
      } else {
        for (let x = 0; x < w; x++) {
          out[dstRow + x] = rowBuf[x * 2];
        }
      }
    }
    return out;
  }

  return out;
}

/**
 * Decodes an Adobe Photoshop `.psd` ArrayBuffer into individual editable studio layers.
 * Supports multi-layer 8-bit/16-bit RGB & Grayscale PSDs (Raw & PackBits RLE) as well
 * as flat single-layer PSDs via merged composite image fallback.
 */
export function decodePsdDocument(
  buffer: ArrayBuffer,
  filename = 'Imported PSD'
): DecodedPsdDocument {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (bytes.length < 26 || readAscii(bytes, 0, 4) !== '8BPS') {
    throw new Error('Not a valid Photoshop (.psd) file');
  }

  const version = view.getUint16(4, false);
  if (version !== 1) {
    throw new Error('PSB large-document files are not supported yet — please use standard .PSD');
  }

  const channels = view.getUint16(12, false);
  const height = view.getUint32(14, false);
  const width = view.getUint32(18, false);
  const depth = view.getUint16(22, false);
  const colorMode = view.getUint16(24, false);

  if (width <= 0 || height <= 0 || width > 8192 || height > 8192) {
    throw new Error(`Unsupported PSD dimensions (${width}×${height})`);
  }
  if (depth !== 8 && depth !== 16) {
    throw new Error(`Unsupported PSD bit depth (${depth}-bit). Use 8-bit or 16-bit RGB/Grayscale.`);
  }
  if (colorMode !== 3 && colorMode !== 1) {
    throw new Error('Only RGB and Grayscale PSD color modes are supported.');
  }

  let pos = 26;
  // Skip Color Mode Data
  if (pos + 4 > bytes.length) {
    throw new Error('Unexpected end of PSD file (Color Mode section)');
  }
  const colorModeLen = view.getUint32(pos, false);
  pos += 4 + colorModeLen;

  // Skip Image Resources
  if (pos + 4 > bytes.length) {
    throw new Error('Unexpected end of PSD file (Image Resources section)');
  }
  const imgResLen = view.getUint32(pos, false);
  pos += 4 + imgResLen;

  // Parse Layer and Mask Information Section
  if (pos + 4 > bytes.length) {
    throw new Error('Unexpected end of PSD file (Layer and Mask section)');
  }
  const layerMaskLen = view.getUint32(pos, false);
  pos += 4;
  const layerMaskEnd = Math.min(bytes.length, pos + layerMaskLen);

  const decodedLayers: DecodedPsdLayer[] = [];

  if (layerMaskLen > 4 && pos + 4 <= layerMaskEnd) {
    const layerInfoLen = view.getUint32(pos, false);
    pos += 4;
    const layerInfoEnd = Math.min(layerMaskEnd, pos + layerInfoLen);

    if (layerInfoLen > 2 && pos + 2 <= layerInfoEnd) {
      const rawLayerCount = view.getInt16(pos, false);
      pos += 2;
      const layerCount = Math.min(256, Math.abs(rawLayerCount));

      interface ParsedRecord {
        top: number;
        left: number;
        bottom: number;
        right: number;
        channels: { id: number; length: number }[];
        blendMode: BlendMode;
        opacity: number;
        clipped: boolean;
        visible: boolean;
        name: string;
        isSectionDivider: boolean;
      }

      const records: ParsedRecord[] = [];
      for (let i = 0; i < layerCount && pos + 18 <= layerInfoEnd; i++) {
        const top = view.getInt32(pos, false);
        const left = view.getInt32(pos + 4, false);
        const bottom = view.getInt32(pos + 8, false);
        const right = view.getInt32(pos + 12, false);
        const rawChCount = view.getUint16(pos + 16, false);
        const chCount = Math.min(16, rawChCount);
        pos += 18;

        const chInfos: { id: number; length: number }[] = [];
        for (let ci = 0; ci < rawChCount && pos + 6 <= layerInfoEnd; ci++) {
          const chId = view.getInt16(pos, false);
          const chLen = view.getUint32(pos + 2, false);
          if (ci < chCount) {
            chInfos.push({ id: chId, length: chLen });
          }
          pos += 6;
        }

        if (pos + 16 > layerInfoEnd) break;

        // Blend mode signature ('8BIM') + 4-byte key
        const blendKey = readAscii(bytes, pos + 4, 4);
        const blendMode = PSD_KEY_TO_BLEND[blendKey] ?? 'source-over';
        const opacity = bytes[pos + 8] / 255;
        const clipped = bytes[pos + 9] !== 0;
        const flags = bytes[pos + 10];
        const visible = (flags & 2) === 0;
        pos += 12;

        const extraLen = view.getUint32(pos, false);
        pos += 4;
        const extraEnd = Math.min(layerInfoEnd, pos + extraLen);

        let extraPos = pos;
        // Skip layer mask data
        if (extraPos + 4 <= extraEnd) {
          const maskLen = view.getUint32(extraPos, false);
          extraPos += 4 + maskLen;
        }
        // Skip blending ranges
        if (extraPos + 4 <= extraEnd) {
          const blendRangeLen = view.getUint32(extraPos, false);
          extraPos += 4 + blendRangeLen;
        }
        // Pascal string name padded to multiple of 4 bytes
        let name = `Layer ${i + 1}`;
        if (extraPos < extraEnd) {
          const nameLen = bytes[extraPos];
          if (nameLen > 0 && extraPos + 1 + nameLen <= extraEnd) {
            name = readAscii(bytes, extraPos + 1, nameLen);
          }
          const padded = Math.ceil((nameLen + 1) / 4) * 4;
          extraPos += Math.max(4, padded);
        }

        // Scan Additional Layer Information blocks for 'luni' (Unicode name) & 'lsct' (folder divider)
        let isSectionDivider = false;
        while (extraPos + 12 <= extraEnd) {
          const sig = readAscii(bytes, extraPos, 4);
          if (sig !== '8BIM' && sig !== '8B64') break;
          const key = readAscii(bytes, extraPos + 4, 4);
          const blockLen = view.getUint32(extraPos + 8, false);
          const dataStart = extraPos + 12;
          if (key === 'luni' && blockLen >= 4 && dataStart + 4 <= extraEnd) {
            const charCount = view.getUint32(dataStart, false);
            let uni = '';
            for (let c = 0; c < charCount && dataStart + 4 + c * 2 + 2 <= extraEnd; c++) {
              const code = view.getUint16(dataStart + 4 + c * 2, false);
              if (code !== 0) uni += String.fromCharCode(code);
            }
            if (uni.trim()) name = uni.trim();
          } else if (key === 'lsct' && blockLen >= 4 && dataStart + 4 <= extraEnd) {
            const divType = view.getUint32(dataStart, false);
            if (divType === 1 || divType === 2 || divType === 3) {
              isSectionDivider = true;
            }
          }
          extraPos = dataStart + blockLen + (blockLen % 2);
        }

        pos = extraEnd;
        records.push({
          top,
          left,
          bottom,
          right,
          channels: chInfos,
          blendMode,
          opacity,
          clipped,
          visible,
          name,
          isSectionDivider,
        });
      }

      // Decode pixel channel data for each record
      for (const rec of records) {
        const bw = Math.max(0, rec.right - rec.left);
        const bh = Math.max(0, rec.bottom - rec.top);
        const channelPlanes = new Map<number, Uint8Array>();

        for (const ch of rec.channels) {
          if (
            !rec.isSectionDivider &&
            bw > 0 &&
            bh > 0 &&
            (ch.id === -1 || ch.id === 0 || ch.id === 1 || ch.id === 2)
          ) {
            channelPlanes.set(ch.id, decodeChannelBytes(bytes, view, pos, bw, bh, depth));
          }
          pos += ch.length;
        }

        if (rec.isSectionDivider) continue;

        const layerCanvas = document.createElement('canvas');
        layerCanvas.width = width;
        layerCanvas.height = height;
        const lctx = layerCanvas.getContext('2d');

        if (lctx && bw > 0 && bh > 0) {
          const imgData = lctx.createImageData(bw, bh);
          const out = imgData.data;
          const pR = channelPlanes.get(0);
          const pG = colorMode === 1 ? pR : channelPlanes.get(1);
          const pB = colorMode === 1 ? pR : channelPlanes.get(2);
          const pA = channelPlanes.get(-1);
          const count = bw * bh;

          for (let px = 0; px < count; px++) {
            const o = px * 4;
            out[o] = pR ? pR[px] : 0;
            out[o + 1] = pG ? pG[px] : 0;
            out[o + 2] = pB ? pB[px] : 0;
            out[o + 3] = pA ? pA[px] : 255;
          }
          lctx.putImageData(imgData, rec.left, rec.top);
        }

        decodedLayers.push({
          name: rec.name,
          visible: rec.visible,
          opacity: clamp(rec.opacity, 0, 1),
          blendMode: rec.blendMode,
          clipped: rec.clipped,
          canvas: layerCanvas,
        });
      }
    }
  }

  // Fallback for flat PSDs with no separate layer records: decode Merged Image Data Section
  if (decodedLayers.length === 0 && layerMaskEnd + 2 < bytes.length) {
    let imgPos = layerMaskEnd;
    const compression = view.getUint16(imgPos, false);
    imgPos += 2;
    const bytesPerSample = depth === 16 ? 2 : 1;
    const pixelCount = width * height;
    const chCount = Math.min(4, channels);
    const planes: Uint8Array[] = [];
    for (let c = 0; c < chCount; c++) {
      planes.push(new Uint8Array(pixelCount));
    }

    if (compression === 0) {
      for (let c = 0; c < chCount; c++) {
        for (let i = 0; i < pixelCount && imgPos < bytes.length; i++) {
          planes[c][i] = bytes[imgPos];
          imgPos += bytesPerSample;
        }
      }
    } else if (compression === 1) {
      const totalRows = chCount * height;
      const rowCounts = new Uint16Array(totalRows);
      for (let r = 0; r < totalRows; r++) {
        rowCounts[r] = imgPos + 2 <= bytes.length ? view.getUint16(imgPos, false) : 0;
        imgPos += 2;
      }
      const rowByteW = width * bytesPerSample;
      const rowBuf = new Uint8Array(rowByteW);
      let rIdx = 0;
      for (let c = 0; c < chCount; c++) {
        for (let y = 0; y < height; y++) {
          const rc = Math.min(rowCounts[rIdx++], Math.max(0, bytes.length - imgPos));
          rowBuf.fill(0);
          decodePackBitsRow(bytes, imgPos, rc, rowBuf, 0, rowByteW);
          imgPos += rc;
          const dstRow = y * width;
          if (bytesPerSample === 1) {
            planes[c].set(rowBuf, dstRow);
          } else {
            for (let x = 0; x < width; x++) {
              planes[c][dstRow + x] = rowBuf[x * 2];
            }
          }
        }
      }
    }

    const flatCanvas = document.createElement('canvas');
    flatCanvas.width = width;
    flatCanvas.height = height;
    const fctx = flatCanvas.getContext('2d');
    if (fctx) {
      const imgData = fctx.createImageData(width, height);
      const out = imgData.data;
      for (let i = 0; i < pixelCount; i++) {
        const o = i * 4;
        if (colorMode === 1) {
          const g = planes[0]?.[i] ?? 255;
          out[o] = g;
          out[o + 1] = g;
          out[o + 2] = g;
          out[o + 3] = planes[1]?.[i] ?? 255;
        } else {
          out[o] = planes[0]?.[i] ?? 0;
          out[o + 1] = planes[1]?.[i] ?? 0;
          out[o + 2] = planes[2]?.[i] ?? 0;
          out[o + 3] = planes[3]?.[i] ?? 255;
        }
      }
      fctx.putImageData(imgData, 0, 0);
    }

    decodedLayers.push({
      name: 'Imported Layer',
      visible: true,
      opacity: 1,
      blendMode: 'source-over',
      clipped: false,
      canvas: flatCanvas,
    });
  }

  // Cap imported layers using the studio's canvas-size-aware raster layer limit
  const maxLayers = getMaxRasterLayers(width, height);
  const trimmedLayers = decodedLayers.slice(0, maxLayers);
  const trimmedCount = Math.max(0, decodedLayers.length - trimmedLayers.length);
  for (let i = maxLayers; i < decodedLayers.length; i++) {
    decodedLayers[i].canvas.width = 0;
    decodedLayers[i].canvas.height = 0;
  }
  const cleanTitle = filename.replace(/\.psd$/i, '').trim() || 'Imported PSD';

  return {
    title: cleanTitle,
    width,
    height,
    layers: trimmedLayers,
    ...(trimmedCount > 0 ? { trimmedCount } : {}),
  };
}
