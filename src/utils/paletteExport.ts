import { describeColor } from './colorNames';
import { StudioPalette } from './colorStudio';

export interface PaletteSwatchExportEntry {
  name: string;
  hex: string;
  rgb: [number, number, number];
}

export interface AtelierPaletteExportPayload {
  format: 'atelier-touch-palette';
  version: 1;
  name: string;
  exportedAt: string;
  swatches: PaletteSwatchExportEntry[];
  palettes?: Array<{
    name: string;
    swatches: PaletteSwatchExportEntry[];
  }>;
}

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [20, 20, 24];
  return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

function normalizeHex(hex: string): string {
  const [r, g, b] = parseHexToRgb(hex);
  const toHex = (v: number) => v.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function buildSwatchExportEntries(hexColors: string[]): PaletteSwatchExportEntry[] {
  const seen = new Set<string>();
  const entries: PaletteSwatchExportEntry[] = [];
  for (const raw of hexColors) {
    const hex = normalizeHex(raw);
    if (seen.has(hex)) continue;
    seen.add(hex);
    const info = describeColor(hex);
    entries.push({
      name: info.name,
      hex,
      rgb: parseHexToRgb(hex),
    });
  }
  return entries;
}

/**
 * Encodes swatches into a standard Adobe Color Swatch (.ACO) binary buffer
 * containing both Version 1 (RGB16 compatibility) and Version 2 (RGB16 + UTF-16BE names).
 */
export function encodeAcoPalette(entries: PaletteSwatchExportEntry[]): Uint8Array {
  const count = Math.min(entries.length, 65535);
  const v1Size = 4 + count * 10;
  let v2Size = 4;
  for (let i = 0; i < count; i++) {
    const nameLen = Math.min(entries[i].name.length, 255);
    v2Size += 10 + 4 + (nameLen + 1) * 2;
  }

  const buffer = new ArrayBuffer(v1Size + v2Size);
  const view = new DataView(buffer);
  let offset = 0;

  // Version 1 section
  view.setUint16(offset, 1, false);
  offset += 2;
  view.setUint16(offset, count, false);
  offset += 2;
  for (let i = 0; i < count; i++) {
    const [r, g, b] = entries[i].rgb;
    view.setUint16(offset, 0, false); // Color space 0 = RGB
    offset += 2;
    view.setUint16(offset, r * 257, false);
    offset += 2;
    view.setUint16(offset, g * 257, false);
    offset += 2;
    view.setUint16(offset, b * 257, false);
    offset += 2;
    view.setUint16(offset, 0, false);
    offset += 2;
  }

  // Version 2 section (includes UTF-16BE swatch names + NUL terminator)
  view.setUint16(offset, 2, false);
  offset += 2;
  view.setUint16(offset, count, false);
  offset += 2;
  for (let i = 0; i < count; i++) {
    const entry = entries[i];
    const [r, g, b] = entry.rgb;
    const safeName = entry.name.slice(0, 255);
    view.setUint16(offset, 0, false);
    offset += 2;
    view.setUint16(offset, r * 257, false);
    offset += 2;
    view.setUint16(offset, g * 257, false);
    offset += 2;
    view.setUint16(offset, b * 257, false);
    offset += 2;
    view.setUint16(offset, 0, false);
    offset += 2;
    view.setUint32(offset, safeName.length + 1, false);
    offset += 4;
    for (let c = 0; c < safeName.length; c++) {
      view.setUint16(offset, safeName.charCodeAt(c), false);
      offset += 2;
    }
    view.setUint16(offset, 0, false); // NUL terminator
    offset += 2;
  }

  return new Uint8Array(buffer);
}

export function encodeJsonPalette(
  name: string,
  entries: PaletteSwatchExportEntry[],
  extraPalettes?: StudioPalette[]
): string {
  const payload: AtelierPaletteExportPayload = {
    format: 'atelier-touch-palette',
    version: 1,
    name: name.trim() || 'Atelier Palette',
    exportedAt: new Date().toISOString(),
    swatches: entries,
    ...(extraPalettes && extraPalettes.length > 0
      ? {
          palettes: extraPalettes.map((p) => ({
            name: p.label,
            swatches: buildSwatchExportEntries(p.colors),
          })),
        }
      : {}),
  };
  return JSON.stringify(payload, null, 2);
}

function sanitizePaletteFilename(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'atelier-palette';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadPaletteAsAco(name: string, hexColors: string[]): boolean {
  const entries = buildSwatchExportEntries(hexColors);
  if (entries.length === 0) return false;
  const bytes = encodeAcoPalette(entries);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
  triggerBlobDownload(blob, `${sanitizePaletteFilename(name)}.aco`);
  return true;
}

export function downloadPaletteAsJson(
  name: string,
  hexColors: string[],
  extraPalettes?: StudioPalette[]
): boolean {
  const entries = buildSwatchExportEntries(hexColors);
  if (entries.length === 0 && (!extraPalettes || extraPalettes.length === 0)) return false;
  const jsonText = encodeJsonPalette(name, entries, extraPalettes);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizePaletteFilename(name)}.json`);
  return true;
}
