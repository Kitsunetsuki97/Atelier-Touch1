import type { ProceduralTipId } from '../../utils/brushes';

/**
 * CC0 Brush Tip Asset Manifest & Graceful Fallback Loader.
 *
 * Drop local CC0 grayscale alpha PNG/WebP brush tip maps (e.g., from Krita
 * CC0 bundles or original studio scans) into `public/textures/tips/` and set
 * `localTipUrl` below. When no local file is present, the brush engine falls
 * back to our deterministic 512×512 procedural tip synthesizer.
 */

export interface BrushTipAssetManifestEntry {
  id: ProceduralTipId;
  label: string;
  /** Optional relative URL under /public (e.g. '/textures/tips/flat-bristle.webp') */
  localTipUrl?: string;
  licenseNote: string;
}

export const BRUSH_TIP_ASSET_MANIFEST: Record<ProceduralTipId, BrushTipAssetManifestEntry> = {
  softAirbrush: {
    id: 'softAirbrush',
    label: 'Soft Round',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  crispInkNib: {
    id: 'crispInkNib',
    label: 'Hard Round',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  chiselCalligraphy: {
    id: 'chiselCalligraphy',
    label: 'Italic Chisel',
    licenseNote: 'Procedural 512px oblique italic nib synthesizer',
  },
  chiselMarker: {
    id: 'chiselMarker',
    label: 'Marker Chisel',
    licenseNote: 'Procedural 512px alcohol marker chisel synthesizer',
  },
  bulletFeltTip: {
    id: 'bulletFeltTip',
    label: 'Bullet Felt',
    licenseNote: 'Procedural 512px dome felt nib synthesizer',
  },
  sableBrushPen: {
    id: 'sableBrushPen',
    label: 'Sable Brush Pen',
    licenseNote: 'Procedural 512px pointed sable ink brush synthesizer',
  },
  roundPainterly: {
    id: 'roundPainterly',
    label: 'Painterly Round',
    licenseNote: 'Procedural 512px loaded round bristle synthesizer',
  },
  flatBristle: {
    id: 'flatBristle',
    label: 'Flat Bristle',
    licenseNote: 'Procedural 512px hog-bristle flat rake synthesizer',
  },
  filbertBristle: {
    id: 'filbertBristle',
    label: 'Filbert Bristle',
    licenseNote: 'Procedural 512px domed cat-tongue filbert synthesizer',
  },
  dryBristleRake: {
    id: 'dryBristleRake',
    label: 'Dry Bristle Rake',
    licenseNote: 'Procedural 512px splayed dry-bristle fan synthesizer',
  },
  paletteKnifeBlade: {
    id: 'paletteKnifeBlade',
    label: 'Palette Knife',
    licenseNote: 'Procedural 512px beveled steel impasto blade synthesizer',
  },
  charcoalChunk: {
    id: 'charcoalChunk',
    label: 'Fractured Charcoal',
    licenseNote: 'Procedural 512px craggy vine charcoal synthesizer',
  },
  softPastelBlock: {
    id: 'softPastelBlock',
    label: 'Soft Pastel Wedge',
    licenseNote: 'Procedural 512px pillowed chalk wedge synthesizer',
  },
  oilPastelStub: {
    id: 'oilPastelStub',
    label: 'Oil Pastel Stub',
    licenseNote: 'Procedural 512px ridged waxy oil pastel synthesizer',
  },
  conteBar: {
    id: 'conteBar',
    label: 'Conté Chalk Bar',
    licenseNote: 'Procedural 512px square-cut mineral chalk synthesizer',
  },
  sharpGraphitePoint: {
    id: 'sharpGraphitePoint',
    label: 'Sharp Graphite Point',
    licenseNote: 'Procedural 512px sharpened faceted graphite lead synthesizer',
  },
  graphitePencilCore: {
    id: 'graphitePencilCore',
    label: 'Graphite Pencil',
    licenseNote: 'Procedural 512px graphite synthesizer',
  },
  flatGraphiteBlade: {
    id: 'flatGraphiteBlade',
    label: 'Flat Carpenter Lead',
    licenseNote: 'Procedural 512px beveled flat carpenter graphite synthesizer',
  },
  velvetGraphiteSide: {
    id: 'velvetGraphiteSide',
    label: 'Velvet Shading Lead',
    licenseNote: 'Procedural 512px side-of-lead velvet graphite synthesizer',
  },
  toothShadingStump: {
    id: 'toothShadingStump',
    label: 'Tooth Shading Pad',
    licenseNote: 'Procedural 512px dry paper-tooth graphite shader synthesizer',
  },
  fluffyGraphiteTip: {
    id: 'fluffyGraphiteTip',
    label: 'Fluffy Graphite Cluster',
    licenseNote: 'Procedural 512px porous fluffy graphite crumb & dust-halo synthesizer',
  },
  fluffyWaxTip: {
    id: 'fluffyWaxTip',
    label: 'Fluffy Colored Wax',
    licenseNote: 'Procedural 512px creamy porous colored-pencil cluster synthesizer',
  },
  watercolorBloom: {
    id: 'watercolorBloom',
    label: 'Watercolor Wash',
    licenseNote: 'Procedural 512px multi-lobed watercolor puddle synthesizer',
  },
  wcSoftCloud: {
    id: 'wcSoftCloud',
    label: 'Watercolor Bloom',
    licenseNote: 'Procedural 512px cauliflower wet-on-wet bloom synthesizer',
  },
  wcGranulationPuddle: {
    id: 'wcGranulationPuddle',
    label: 'Granulating Wash',
    licenseNote: 'Procedural 512px sedimentary pigment wash synthesizer',
  },
  grainSprayCluster: {
    id: 'grainSprayCluster',
    label: 'Atomized Spray',
    licenseNote: 'Procedural 512px micro-droplet mist synthesizer',
  },
  splatterFlick: {
    id: 'splatterFlick',
    label: 'Paint Splatter',
    licenseNote: 'Procedural 512px multi-droplet paint flick synthesizer',
  },
};

const loadedTipCanvases = new Map<ProceduralTipId, HTMLCanvasElement>();
const attemptedTipUrls = new Set<string>();
const tipReadyListeners = new Set<(id: ProceduralTipId) => void>();

export function subscribeBrushTipLoaded(listener: (id: ProceduralTipId) => void): () => void {
  tipReadyListeners.add(listener);
  return () => tipReadyListeners.delete(listener);
}

export function getExternalBrushTipCanvas(id: ProceduralTipId): HTMLCanvasElement | null {
  return loadedTipCanvases.get(id) ?? null;
}

/**
 * Ensures any imported brush tip image is a clean white-RGB alpha mask so
 * `source-in` tinting in the brush engine never stamps opaque background boxes.
 * Preserves existing transparency; converts opaque grayscale images automatically
 * (detecting dark-on-white vs white-on-black polarity from corner pixels).
 */
function normalizeTipCanvasAlpha(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const total = size * size;
  let hasTransparency = false;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] < 245) {
      hasTransparency = true;
      break;
    }
  }
  if (hasTransparency) return;

  const corners = [
    0,
    (size - 1) * 4,
    (size - 1) * size * 4,
    ((size - 1) * size + (size - 1)) * 4,
  ];
  let cornerLumSum = 0;
  for (const off of corners) {
    cornerLumSum += (0.299 * d[off] + 0.587 * d[off + 1] + 0.114 * d[off + 2]) / 255;
  }
  const invert = cornerLumSum / corners.length > 0.5;

  for (let i = 0; i < total; i++) {
    const off = i * 4;
    const rawLum = (0.299 * d[off] + 0.587 * d[off + 1] + 0.114 * d[off + 2]) / 255;
    const val = invert ? 1 - rawLum : rawLum;
    const alpha = Math.max(0, Math.min(1, (val - 0.06) / 0.9));
    d[off] = 255;
    d[off + 1] = 255;
    d[off + 2] = 255;
    d[off + 3] = Math.round(alpha * 255);
  }
  ctx.putImageData(img, 0, 0);
}

function resolvePreferredTipSize(): number {
  const mem = typeof navigator !== 'undefined' ? (navigator as { deviceMemory?: number }).deviceMemory : undefined;
  if (typeof mem === 'number' && mem > 0 && mem < 4) return 256;
  return 512;
}

export function registerLocalBrushTip(
  id: ProceduralTipId,
  url: string,
  size = resolvePreferredTipSize()
): void {
  if (typeof window === 'undefined' || !url || attemptedTipUrls.has(url)) return;
  attemptedTipUrls.add(url);
  BRUSH_TIP_ASSET_MANIFEST[id].localTipUrl = url;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const c = document.createElement('canvas');
    try {
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        c.width = 0;
        c.height = 0;
        return;
      }
      ctx.drawImage(img, 0, 0, size, size);
      normalizeTipCanvasAlpha(ctx, size);
      loadedTipCanvases.set(id, c);
      tipReadyListeners.forEach((cb) => cb(id));
    } catch {
      c.width = 0;
      c.height = 0;
    }
  };
  img.onerror = () => {
    attemptedTipUrls.delete(url);
  };
  img.src = url;
}

export function preloadConfiguredBrushTips(): void {
  if (typeof window === 'undefined') return;
  (Object.keys(BRUSH_TIP_ASSET_MANIFEST) as ProceduralTipId[]).forEach((id) => {
    const entry = BRUSH_TIP_ASSET_MANIFEST[id];
    if (entry.localTipUrl) {
      registerLocalBrushTip(id, entry.localTipUrl);
    }
  });
}
