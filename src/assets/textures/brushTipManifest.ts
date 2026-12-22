import type { ProceduralTipId } from '../../utils/proceduralTextures';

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
    label: 'Soft Airbrush',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  crispInkNib: {
    id: 'crispInkNib',
    label: 'Crisp Ink Nib',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  chiselCalligraphy: {
    id: 'chiselCalligraphy',
    label: 'Chisel Calligraphy',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  chiselMarker: {
    id: 'chiselMarker',
    label: 'Chisel Marker',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  flatBristle: {
    id: 'flatBristle',
    label: 'Flat Bristle',
    localTipUrl: '/textures/tips/flat-bristle.png',
    licenseNote: 'Bundled CC0-safe bristle stamp',
  },
  filbertBristle: {
    id: 'filbertBristle',
    label: 'Filbert Bristle',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  fanBrush: {
    id: 'fanBrush',
    label: 'Fan Brush',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  dryGouacheDrag: {
    id: 'dryGouacheDrag',
    label: 'Dry Gouache Drag',
    localTipUrl: '/textures/tips/dry-gouache-drag.png',
    licenseNote: 'Bundled CC0-safe dry gouache stamp',
  },
  charcoalChunk: {
    id: 'charcoalChunk',
    label: 'Charcoal Chunk',
    localTipUrl: '/textures/tips/charcoal-chunk.png',
    licenseNote: 'Bundled CC0-safe charcoal stamp',
  },
  graphitePencilCore: {
    id: 'graphitePencilCore',
    label: 'Graphite Core',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  watercolorBloom: {
    id: 'watercolorBloom',
    label: 'Watercolor Bloom',
    localTipUrl: '/textures/tips/watercolor-bloom.png',
    licenseNote: 'Bundled CC0-safe watercolor bloom stamp',
  },
  inkSplatterSpray: {
    id: 'inkSplatterSpray',
    label: 'Ink Splatter',
    localTipUrl: '/textures/tips/ink-splatter-spray.png',
    licenseNote: 'Bundled CC0-safe ink splatter stamp',
  },
  stippleGrainCluster: {
    id: 'stippleGrainCluster',
    label: 'Stipple Cluster',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  softCloudPuff: {
    id: 'softCloudPuff',
    label: 'Cloud Puff',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  foliageLeafCluster: {
    id: 'foliageLeafCluster',
    label: 'Leaf Cluster',
    localTipUrl: '/textures/tips/foliage-leaf-cluster.png',
    licenseNote: 'Bundled CC0-safe botanical leaf stamp',
  },
  grassFurTufts: {
    id: 'grassFurTufts',
    label: 'Grass & Fur Tufts',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  halftoneScreenDot: {
    id: 'halftoneScreenDot',
    label: 'Halftone Dots',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
  },
  hatchingStamp: {
    id: 'hatchingStamp',
    label: 'Hatching Stamp',
    licenseNote: 'Procedural 512px fallback (CC0-ready slot)',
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
