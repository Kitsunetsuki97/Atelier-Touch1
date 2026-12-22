/**
 * Lightweight, zero-dependency brush file format constants and filename helpers.
 * Kept separate from `brushFileCodec.ts` so folder watching and UI accept filters
 * do not pull binary codecs (`abrCodec`, `jszip`, etc.) into the initial bundle.
 */

export const SUPPORTED_BRUSH_EXTENSIONS = [
  'abr',
  'brush',
  'brushset',
  'skbrushes',
  'gbr',
  'gih',
  'vbr',
  'myb',
  'kpp',
  'bundle',
  'sut',
  'json',
  'brushlibrary',
  'atelierbrush',
  'zip',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'bmp',
  'gif',
] as const;

export const BRUSH_FILE_ACCEPT = [
  '.abr',
  '.brush',
  '.brushset',
  '.skbrushes',
  '.gbr',
  '.gih',
  '.vbr',
  '.myb',
  '.kpp',
  '.bundle',
  '.sut',
  '.json',
  '.brushlibrary',
  '.atelierbrush',
  '.zip',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.bmp',
  '.gif',
  'application/json',
  'application/zip',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/bmp',
  'image/gif',
].join(',');

export const BRUSH_FORMAT_SUMMARY =
  '.abr · .brush · .brushset · .skbrushes · .bundle · .gbr · .gih · .vbr · .myb · .kpp · .sut · .json · .zip · .png';

export function getFileExtension(filename: string): string {
  const clean = filename.split('?')[0].split('#')[0].toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot >= 0 ? clean.slice(dot + 1) : '';
}

export function isSupportedBrushFilename(filename: string): boolean {
  const ext = getFileExtension(filename);
  return (SUPPORTED_BRUSH_EXTENSIONS as readonly string[]).includes(ext);
}

export function getBrushFormatLabel(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.brushlibrary.json') || lower.endsWith('.brushlibrary')) return 'LIBRARY';
  if (lower.endsWith('.brushset.json') || lower.endsWith('.brushset')) return 'BRUSHSET';
  if (lower.endsWith('.atelierbrush')) return 'ATELIER';
  const ext = getFileExtension(lower);
  switch (ext) {
    case 'abr':
      return 'ABR';
    case 'brush':
      return 'PROCREATE';
    case 'gbr':
      return 'GBR';
    case 'gih':
      return 'GIH';
    case 'vbr':
      return 'VBR';
    case 'myb':
      return 'MYB';
    case 'kpp':
    case 'bundle':
      return 'KRITA';
    case 'skbrushes':
      return 'SKETCHBOOK';
    case 'sut':
      return 'CSP';
    case 'zip':
      return 'ZIP';
    case 'json':
      return 'JSON';
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'webp':
    case 'bmp':
    case 'gif':
      return ext.toUpperCase();
    default:
      return 'BRUSH';
  }
}

export function cleanBrushPackName(filename: string): string {
  const base = filename
    .split('/')
    .pop()
    ?.split('\\')
    .pop() || 'Imported Brush';
  return (
    base
      .replace(/\.(brushlibrary|brushset|brush|atelierbrush)\.json$/i, '')
      .replace(/\.[a-z0-9]{2,12}$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim()
      .slice(0, 40) || 'Imported Brush'
  );
}
