import type { PaperTextureMode } from '../../types/studio';

/**
 * CC0 Paper Heightmap Asset Manifest & Graceful Fallback Loader.
 *
 * Drop local CC0 grayscale heightmaps (PNG / WebP, e.g., from ambientCG,
 * Poly Haven, or Krita CC0 bundles) into `public/textures/papers/` and register
 * their filenames below. When no external file is present (or while loading),
 * the engine seamlessly falls back to multi-octave fiber procedural heightfields.
 */

export interface PaperAssetManifestEntry {
  id: PaperTextureMode;
  label: string;
  description: string;
  /** Optional relative URL under /public (e.g. '/textures/papers/cold-press-height.webp') */
  localHeightmapUrl?: string;
  /** Optional attribution note if a CC0 asset file is installed locally */
  licenseNote: string;
  /** Recommended tile world size in canvas pixels */
  tileWorldSize: number;
  /** Default Sobel relief slope multiplier for tactile raking-light shading */
  reliefStrength: number;
  /** Default brush tooth contrast when used as global canvas paper grain */
  defaultToothContrast: number;
  /** Default brush tooth softness (0 = crisp chalky breaks, 1 = soft rag falloff) */
  defaultToothSoftness: number;
}

export const PAPER_ASSET_MANIFEST: Record<PaperTextureMode, PaperAssetManifestEntry> = {
  smooth: {
    id: 'smooth',
    label: 'Smooth Bristol',
    description: 'Fine hot-pressed plate finish for ink & precise markers',
    licenseNote: 'Procedural multi-octave fallback (CC0-ready slot)',
    tileWorldSize: 512,
    reliefStrength: 0.28,
    defaultToothContrast: 1.0,
    defaultToothSoftness: 0.5,
  },
  'hot-press': {
    id: 'hot-press',
    label: 'Hot-Press Rag',
    description: 'Silky pressed cotton paper with subtle micro-tooth',
    licenseNote: 'Procedural multi-octave fallback (CC0-ready slot)',
    tileWorldSize: 512,
    reliefStrength: 0.6,
    defaultToothContrast: 1.15,
    defaultToothSoftness: 0.48,
  },
  'cold-press': {
    id: 'cold-press',
    label: 'Cold-Press Watercolor',
    description: 'Balanced cotton rag valleys for pigment granulation & dry drag',
    localHeightmapUrl: '/textures/papers/cold-press-watercolor.png',
    licenseNote: 'Bundled seamless CC0-safe heightmap texture',
    tileWorldSize: 512,
    reliefStrength: 1.45,
    defaultToothContrast: 1.35,
    defaultToothSoftness: 0.36,
  },
  'rough-watercolor': {
    id: 'rough-watercolor',
    label: 'Rough Cotton Rag',
    description: 'Deep sculpted valleys for expressive dry-brush & pooling washes',
    localHeightmapUrl: '/textures/papers/rough-cotton-rag.png',
    licenseNote: 'Bundled seamless CC0-safe heightmap texture',
    tileWorldSize: 512,
    reliefStrength: 2.05,
    defaultToothContrast: 1.55,
    defaultToothSoftness: 0.28,
  },
  sketch: {
    id: 'sketch',
    label: 'Fine Sketchbook',
    description: 'Subtle drafting tooth tuned for graphite & colored pencil',
    localHeightmapUrl: '/textures/papers/fine-sketchbook.png',
    licenseNote: 'Bundled seamless CC0-safe heightmap texture',
    tileWorldSize: 512,
    reliefStrength: 0.95,
    defaultToothContrast: 1.25,
    defaultToothSoftness: 0.34,
  },
  'canvas-weave': {
    id: 'canvas-weave',
    label: 'Stretched Linen Canvas',
    description: 'Orthogonal warp/weft thread weave with organic slub variation',
    localHeightmapUrl: '/textures/papers/linen-canvas-weave.png',
    licenseNote: 'Bundled seamless CC0-safe heightmap texture',
    tileWorldSize: 512,
    reliefStrength: 1.85,
    defaultToothContrast: 1.45,
    defaultToothSoftness: 0.32,
  },
  'laid-charcoal': {
    id: 'laid-charcoal',
    label: 'Laid Charcoal Paper',
    description: 'Parallel laid ribs and chain lines built for charcoal & pastel',
    localHeightmapUrl: '/textures/papers/laid-charcoal-paper.png',
    licenseNote: 'Bundled seamless CC0-safe heightmap texture',
    tileWorldSize: 512,
    reliefStrength: 1.7,
    defaultToothContrast: 1.5,
    defaultToothSoftness: 0.3,
  },
};

const loadedHeightmaps = new Map<PaperTextureMode, Float32Array>();
const customLoadedModes = new Set<PaperTextureMode>();
const attemptedUrls = new Set<string>();
const readyListeners = new Set<(mode: PaperTextureMode) => void>();

export function subscribePaperHeightmapLoaded(
  listener: (mode: PaperTextureMode) => void
): () => void {
  readyListeners.add(listener);
  return () => readyListeners.delete(listener);
}

/**
 * Returns an externally loaded CC0 heightmap if one was registered & loaded,
 * otherwise `null` so callers fall back immediately to procedural synthesis.
 */
export function getExternalPaperHeightmap(mode: PaperTextureMode): Float32Array | null {
  return loadedHeightmaps.get(mode) ?? null;
}

export function isCustomPaperHeightmapLoaded(mode: PaperTextureMode): boolean {
  return customLoadedModes.has(mode);
}

function decodeImageToHeightfield(img: HTMLImageElement, targetSize: number): Float32Array | null {
  const c = document.createElement('canvas');
  c.width = targetSize;
  c.height = targetSize;
  try {
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, targetSize, targetSize);
    const data = ctx.getImageData(0, 0, targetSize, targetSize).data;
    const field = new Float32Array(targetSize * targetSize);
    let minV = 1;
    let maxV = 0;
    for (let i = 0; i < field.length; i++) {
      const off = i * 4;
      const lum = (0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2]) / 255;
      field[i] = lum;
      if (lum < minV) minV = lum;
      if (lum > maxV) maxV = lum;
    }
    const span = maxV - minV;
    if (span > 0.08) {
      const inv = 1 / span;
      for (let i = 0; i < field.length; i++) {
        field[i] = (field[i] - minV) * inv;
      }
    }
    return field;
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

/**
 * Registers a local CC0 grayscale `.png`/`.webp` heightmap URL at runtime and
 * converts it into a normalized 0..1 Float32Array elevation map when loaded.
 */
export function registerLocalPaperHeightmap(
  mode: PaperTextureMode,
  url: string,
  targetSize = 256
): void {
  if (typeof window === 'undefined' || !url || attemptedUrls.has(url)) return;
  attemptedUrls.add(url);
  PAPER_ASSET_MANIFEST[mode].localHeightmapUrl = url;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const field = decodeImageToHeightfield(img, targetSize);
      if (!field) return;
      loadedHeightmaps.set(mode, field);
      readyListeners.forEach((cb) => cb(mode));
    } catch {
      // Keep procedural fallback silently on decode error
    }
  };
  img.onerror = () => {
    attemptedUrls.delete(url);
  };
  img.src = url;
}

/**
 * Loads a user-selected local CC0 grayscale paper texture file (.png/.webp/.jpg)
 * directly into the specified paper slot with zero server upload or CORS issues.
 */
export function registerLocalPaperFile(
  mode: PaperTextureMode,
  file: File,
  targetSize = 256
): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !file) {
      resolve(false);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const field = decodeImageToHeightfield(img, targetSize);
        if (!field) {
          resolve(false);
          return;
        }
        loadedHeightmaps.set(mode, field);
        customLoadedModes.add(mode);
        PAPER_ASSET_MANIFEST[mode].licenseNote = `Custom local texture: ${file.name}`;
        readyListeners.forEach((cb) => cb(mode));
        resolve(true);
      } catch {
        resolve(false);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(false);
    };
    img.src = objectUrl;
  });
}

/** Preloads any entries in `PAPER_ASSET_MANIFEST` that specify a `localHeightmapUrl`. */
export function preloadConfiguredPaperHeightmaps(): void {
  if (typeof window === 'undefined') return;
  (Object.keys(PAPER_ASSET_MANIFEST) as PaperTextureMode[]).forEach((mode) => {
    const entry = PAPER_ASSET_MANIFEST[mode];
    if (entry.localHeightmapUrl) {
      registerLocalPaperHeightmap(mode, entry.localHeightmapUrl);
    }
  });
}
