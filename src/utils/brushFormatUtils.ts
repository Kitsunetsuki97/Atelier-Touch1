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

/**
 * Intentionally empty so mobile OS file pickers (Android SAF / Samsung My Files / iOS Files)
 * do not grey out custom brush extensions (.bundle, .brush, .brushset, .abr, .kpp, .sut, .gbr)
 * that lack registered system MIME types. `decodeAnyBrushFile` validates files by magic bytes
 * and extension after selection.
 */
export const BRUSH_FILE_ACCEPT = '';

export const BRUSH_FORMAT_SUMMARY =
  '.bundle · .abr · .brush · .brushset · .kpp · .gbr · .gih · .vbr · .myb · .sut · .skbrushes · .json · .zip · .png';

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

interface NamableBrushLike {
  name: string;
  baseTool: string;
  settings: {
    size?: number;
    opacity?: number;
    wetness?: number;
    shaderParams?: {
      hardness?: number;
      roundness?: number;
      grainDepth?: number;
      scatter?: number;
      angleJitter?: number;
      spacing?: number;
      tipSourceName?: string;
      kritaPresetRole?: string;
    };
  };
}

const GENERIC_BRUSH_BASE_NAMES = new Set([
  '',
  'brush',
  'brushes',
  'imported',
  'imported brush',
  'imported brushes',
  'custom',
  'custom brush',
  'preset',
  'tip',
  'stamp',
  'untitled',
  'new brush',
  'pack',
]);

const BASE_TOOL_FALLBACK_NAMES: Record<string, string> = {
  pencil: 'Graphite Pencil',
  pen: 'Fine Pen',
  ink: 'Ink Nib',
  marker: 'Chisel Marker',
  charcoal: 'Charcoal Stick',
  pastel: 'Soft Pastel',
  crayon: 'Wax Crayon',
  oil: 'Oil Bristle',
  acrylic: 'Acrylic Flat',
  gouache: 'Gouache Brush',
  water: 'Watercolor Wash',
  airbrush: 'Soft Airbrush',
  paletteKnife: 'Palette Knife',
  splatter: 'Splatter Stamp',
  brush: 'Studio Brush',
};

const EXTRA_STUDIO_QUALIFIERS = [
  'Soft',
  'Fine',
  'Broad',
  'Classic',
  'Studio',
  'Smooth',
  'Crisp',
  'Textured',
  'Expressive',
  'Tapered',
  'Delicate',
  'Bold',
  'Flowing',
  'Velvet',
  'Rich',
  'Light',
  'Deep',
  'Airy',
  'Dense',
  'Sharp',
  'Gentle',
  'Organic',
  'Raw',
  'Pure',
  'Sheer',
  'Muted',
  'Lively',
  'Warm',
  'Silky',
  'Rough',
  'Dusty',
  'Misty',
  'Brisk',
  'Loose',
  'Sleek',
  'Subtle',
  'Dynamic',
  'Fine Tip',
  'Wide Tip',
  'Soft Edge',
  'Hard Edge',
  'Dry Edge',
  'Wet Edge',
  'Sketch',
  'Detail',
  'Wash',
  'Glaze',
  'Stroke',
  'Grain',
  'Blend',
];

function toCleanTitleWords(input: string): string {
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      // Preserve intentional mixed/upper acronyms like HB, Gpen, Ink
      if (/^[A-Z]{2,3}$/.test(word)) return word;
      if (/[A-Z]/.test(word.slice(1)) && /^[A-Z]/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function inferDescriptiveBrushName(brush: NamableBrushLike): string {
  const sp = brush.settings.shaderParams;
  const role = sp?.kritaPresetRole;
  const hardness = sp?.hardness ?? 0.85;
  const roundness = sp?.roundness ?? 1;
  const grain = sp?.grainDepth ?? 0;
  const scatter = sp?.scatter ?? 0;
  const wetness = brush.settings.wetness ?? 0;
  const size = brush.settings.size ?? 40;

  if (role === 'eraser') {
    return hardness < 0.45 ? 'Soft Eraser' : 'Clean Eraser';
  }
  if (role === 'blender') {
    return hardness < 0.45 ? 'Soft Blender' : 'Knife Blender';
  }
  if (role === 'smudge') {
    return grain > 0.25 ? 'Textured Smudge' : 'Painterly Smudge';
  }
  if (scatter > 0.28) return 'Splatter Texture';
  if (grain > 0.4) {
    if (brush.baseTool === 'pencil') return 'Grainy Pencil';
    if (brush.baseTool === 'charcoal') return 'Rough Charcoal';
    if (brush.baseTool === 'pastel') return 'Chalk Grain';
    return 'Textured Brush';
  }
  if (wetness > 0.5) return 'Wet Painter';
  if (roundness < 0.65) return 'Flat Bristle';
  if (hardness < 0.35) return 'Soft Airbrush';
  if (size <= 12) return 'Fine Liner';

  return BASE_TOOL_FALLBACK_NAMES[brush.baseTool] || 'Studio Brush';
}

function inferBrushQualifiers(brush: NamableBrushLike): string[] {
  const sp = brush.settings.shaderParams;
  const candidates: string[] = [];
  const hardness = sp?.hardness ?? 0.85;
  const roundness = sp?.roundness ?? 1;
  const grain = sp?.grainDepth ?? 0;
  const scatter = sp?.scatter ?? 0;
  const wetness = brush.settings.wetness ?? 0;
  const opacity = brush.settings.opacity ?? 0.92;
  const size = brush.settings.size ?? 40;
  const angleJitter = sp?.angleJitter ?? 0;

  if (sp?.kritaPresetRole === 'eraser') candidates.push('Eraser');
  if (sp?.kritaPresetRole === 'blender') candidates.push('Blender');
  if (sp?.kritaPresetRole === 'smudge') candidates.push('Smudge');
  if (hardness <= 0.38) candidates.push('Soft');
  else if (hardness >= 0.9) candidates.push('Hard');
  if (size <= 14) candidates.push('Fine');
  else if (size >= 68) candidates.push('Broad');
  if (roundness <= 0.72) candidates.push('Flat');
  if (grain >= 0.32) candidates.push('Textured');
  if (scatter >= 0.22) candidates.push('Scatter');
  if (wetness >= 0.45) candidates.push('Wet');
  if (opacity <= 0.58) candidates.push('Light');
  if (angleJitter >= 0.35) candidates.push('Organic');

  return candidates;
}

/**
 * Strips all numbers, numbered/lettered ordering prefixes, and stray punctuation from an
 * imported brush name, translating common pencil grades (e.g. 2B/4B -> Soft, 2H -> Hard)
 * into clean words so no digits ever appear in the final brush name.
 */
export function sanitizeImportedBrushName(
  rawName: string,
  brush?: NamableBrushLike
): string {
  let cleaned = (rawName || '')
    .replace(/\.(brushlibrary|brushset|brush|atelierbrush)\.json$/i, '')
    .replace(/\.[a-z0-9]{2,6}$/i, '')
    // Strip leading ordering prefixes like "a) ", "b)_", "01) ", "02 - ", "#3 "
    .replace(/^\s*(?:[a-z]|[0-9]+)\s*[).]\s*/i, '')
    .replace(/^\s*#?[0-9]+\s*[-_:]\s*/i, '')
    // Remove version markers like v2, _v3.1, -v4 before splitting separators
    .replace(/(?:^|[\s_-])v[0-9]+(?:\.[0-9]+)?(?=$|[\s_.-])/gi, ' ')
    // Replace separators with spaces so word-boundary matches work on snake_case names
    .replace(/[-_/.:+]+/g, ' ')
    // Translate common graphite pencil grades into natural words before removing digits
    .replace(/\b[2-9]b\b/gi, 'Soft')
    .replace(/\b[2-9]h\b/gi, 'Hard')
    // Remove all digits strictly
    .replace(/[0-9]+/g, ' ')
    // Clean empty brackets/parens and stray punctuation left behind
    .replace(/[()[\]{}#*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Remove trailing/leading lone connector words or stray single letters left from stripped numbers
  cleaned = cleaned
    .replace(/\b(?:no|num|nr)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Collapse immediately repeated words (e.g. "Soft Soft Pencil" -> "Soft Pencil")
  const dedupedWords: string[] = [];
  for (const word of cleaned.split(' ').filter(Boolean)) {
    const prev = dedupedWords[dedupedWords.length - 1];
    if (!prev || prev.toLowerCase() !== word.toLowerCase()) {
      dedupedWords.push(word);
    }
  }
  cleaned = toCleanTitleWords(dedupedWords.join(' '));

  if (!cleaned || GENERIC_BRUSH_BASE_NAMES.has(cleaned.toLowerCase())) {
    cleaned = brush ? inferDescriptiveBrushName(brush) : 'Studio Brush';
  }

  // Final hard guarantee: never allow any digit 0-9 to survive
  return cleaned.replace(/[0-9]/g, '').replace(/\s+/g, ' ').trim().slice(0, 44) || 'Studio Brush';
}

/**
 * Assigns clean, unique, number-free names to every brush in an imported pack.
 * Collisions are resolved using natural artist qualifiers inferred from each brush's
 * own tip/texture/dynamics rather than numeric suffixes.
 */
export function assignCleanImportedBrushNames<T extends NamableBrushLike>(brushes: T[]): T[] {
  const used = new Set<string>();

  return brushes.map((brush) => {
    const base = sanitizeImportedBrushName(brush.name, brush);
    let finalName = base;

    if (used.has(finalName.toLowerCase())) {
      const baseWords = new Set(base.toLowerCase().split(/\s+/));
      const qualifierPool = [
        ...inferBrushQualifiers(brush),
        ...EXTRA_STUDIO_QUALIFIERS,
      ];

      let resolved: string | null = null;
      for (const q of qualifierPool) {
        if (baseWords.has(q.toLowerCase())) continue;
        const candidate = `${base} ${q}`.slice(0, 44).trim();
        if (!used.has(candidate.toLowerCase())) {
          resolved = candidate;
          break;
        }
      }

      if (!resolved) {
        // Double-qualifier fallback for giant packs (>50 identical base names) — still zero digits
        outer: for (let a = 0; a < EXTRA_STUDIO_QUALIFIERS.length; a++) {
          for (let b = a + 1; b < EXTRA_STUDIO_QUALIFIERS.length; b++) {
            const candidate = `${base} ${EXTRA_STUDIO_QUALIFIERS[a]} ${EXTRA_STUDIO_QUALIFIERS[b]}`
              .slice(0, 44)
              .trim();
            if (!used.has(candidate.toLowerCase())) {
              resolved = candidate;
              break outer;
            }
          }
        }
      }

      finalName = (resolved ?? base).replace(/[0-9]/g, '').replace(/\s+/g, ' ').trim();
    }

    used.add(finalName.toLowerCase());
    const sp = brush.settings.shaderParams;
    return {
      ...brush,
      name: finalName,
      ...(sp
        ? {
            settings: {
              ...brush.settings,
              shaderParams: {
                ...sp,
                tipSourceName: finalName,
              },
            },
          }
        : {}),
    };
  });
}

