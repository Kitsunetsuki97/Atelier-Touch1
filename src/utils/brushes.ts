import {
  AirbrushNozzleMode,
  BrushLibraryCollection,
  BrushSetCollection,
  BrushStampStyle,
  BrushToolType,
  CustomBrushPreset,
  DEFAULT_BRUSH_SHADER_PARAMS,
  ToolSettings,
  ToolType,
} from '../types/studio';
import type { TipGlyphKind, ToolFamilyId } from '../components/AccordionToolGlyphs';

/**
 * Unified Brush Presets, Procedural Stamps & Seamless Grain Textures.
 *
 * Single source of truth combining:
 *  1. Procedural 512×512 brush-tip stamps & seamless paper/grain generators
 *  2. Calibrated PDF stroke family presets & size ranges
 *  3. Default brush library builders derived directly from SKETCHES_STROKE_FAMILIES
 */

/* ═══ SECTION 1: PROCEDURAL STAMPS & GRAIN TEXTURES ═══ */

/**
 * Deterministic Procedural Brush-Tip & Seamless Paper Grain Synthesizer.
 *
 * All textures are generated purely in code using seeded PRNGs and periodic
 * (toroidal) noise functions at 512×512 grayscale alpha maps, cached lazily
 * per ID so every brush renders identically across sessions with zero external
 * bitmaps or third-party assets.
 */

export type ProceduralTipId =
  | 'softAirbrush'
  | 'crispInkNib'
  | 'chiselCalligraphy'
  | 'chiselMarker'
  | 'bulletFeltTip'
  | 'sableBrushPen'
  | 'flatBristle'
  | 'filbertBristle'
  | 'dryBristleRake'
  | 'roundPainterly'
  | 'paletteKnifeBlade'
  | 'charcoalChunk'
  | 'softPastelBlock'
  | 'oilPastelStub'
  | 'conteBar'
  | 'sharpGraphitePoint'
  | 'graphitePencilCore'
  | 'flatGraphiteBlade'
  | 'velvetGraphiteSide'
  | 'toothShadingStump'
  | 'fluffyGraphiteTip'
  | 'fluffyWaxTip'
  | 'watercolorBloom'
  | 'wcSoftCloud'
  | 'wcGranulationPuddle'
  | 'grainSprayCluster'
  | 'splatterFlick';

export type SeamlessGrainId =
  | 'coldPressWatercolor'
  | 'roughCottonRag'
  | 'stretchedCanvasWeave'
  | 'fineToothSketchbook'
  | 'fluffySketchTooth'
  | 'laidCharcoalPaper'
  | 'noiseSpeckleGrit'
  | 'comicHalftoneScreen'
  | 'crossHatchFiber';

export interface ProceduralTipMeta {
  id: ProceduralTipId;
  label: string;
}

export interface SeamlessGrainMeta {
  id: SeamlessGrainId;
  label: string;
}

export const PROCEDURAL_TIP_CATALOG: ProceduralTipMeta[] = [
  { id: 'softAirbrush', label: 'Soft Round' },
  { id: 'crispInkNib', label: 'Hard Round' },
  { id: 'sharpGraphitePoint', label: 'Sharp Graphite Point' },
  { id: 'graphitePencilCore', label: 'Graphite Pencil' },
  { id: 'flatGraphiteBlade', label: 'Flat Carpenter Lead' },
  { id: 'velvetGraphiteSide', label: 'Velvet Shading Lead' },
  { id: 'toothShadingStump', label: 'Tooth Shading Pad' },
  { id: 'fluffyGraphiteTip', label: 'Fluffy Graphite Cluster' },
  { id: 'fluffyWaxTip', label: 'Fluffy Colored Wax' },
  { id: 'sableBrushPen', label: 'Sable Brush Pen' },
  { id: 'chiselCalligraphy', label: 'Italic Chisel' },
  { id: 'chiselMarker', label: 'Marker Chisel' },
  { id: 'bulletFeltTip', label: 'Bullet Felt' },
  { id: 'charcoalChunk', label: 'Fractured Charcoal' },
  { id: 'softPastelBlock', label: 'Soft Pastel Wedge' },
  { id: 'oilPastelStub', label: 'Oil Pastel Stub' },
  { id: 'conteBar', label: 'Conté Chalk Bar' },
  { id: 'roundPainterly', label: 'Painterly Round' },
  { id: 'flatBristle', label: 'Flat Bristle' },
  { id: 'filbertBristle', label: 'Filbert Bristle' },
  { id: 'dryBristleRake', label: 'Dry Bristle Rake' },
  { id: 'paletteKnifeBlade', label: 'Palette Knife' },
  { id: 'watercolorBloom', label: 'Watercolor Wash' },
  { id: 'wcSoftCloud', label: 'Watercolor Bloom' },
  { id: 'wcGranulationPuddle', label: 'Granulating Wash' },
  { id: 'grainSprayCluster', label: 'Atomized Spray' },
  { id: 'splatterFlick', label: 'Paint Splatter' },
];

export const SEAMLESS_GRAIN_CATALOG: SeamlessGrainMeta[] = [
  { id: 'coldPressWatercolor', label: 'Cold-Press Paper' },
  { id: 'roughCottonRag', label: 'Rough Cotton Rag' },
  { id: 'stretchedCanvasWeave', label: 'Canvas Weave' },
  { id: 'fineToothSketchbook', label: 'Fine-Tooth Sketch' },
  { id: 'fluffySketchTooth', label: 'Fluffy Sketchbook Tooth' },
  { id: 'laidCharcoalPaper', label: 'Laid Charcoal' },
  { id: 'noiseSpeckleGrit', label: 'Speckle Grit' },
  { id: 'comicHalftoneScreen', label: 'Comic Halftone' },
  { id: 'crossHatchFiber', label: 'Cross-Hatch Fiber' },
];

const DEFAULT_TEXTURE_SIZE = 512;

/* ─── Deterministic Seeded PRNG & Periodic Noise Math ─── */

export function hashStringSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashGrid2D(ix: number, iy: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  let h = (wx * 374761393 + wy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Toroidal value noise tiling cleanly across [0, period). */
function periodicValueNoise(x: number, y: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);

  const v00 = hashGrid2D(ix, iy, period, seed);
  const v10 = hashGrid2D(ix + 1, iy, period, seed);
  const v01 = hashGrid2D(ix, iy + 1, period, seed);
  const v11 = hashGrid2D(ix + 1, iy + 1, period, seed);

  const a = v00 + (v10 - v00) * fx;
  const b = v01 + (v11 - v01) * fx;
  return a + (b - a) * fy;
}

/** Seamless multi-octave toroidal fBM in [0, 1]. */
function periodicFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number,
  persistence = 0.52
): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += amp * periodicValueNoise(u * period, v * period, period, seed + o * 1013);
    norm += amp;
    amp *= persistence;
    period *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Seamless toroidal Worley (cellular) noise returning nearest distance in [0, ~1]. */
function periodicWorley(u: number, v: number, cells: number, seed: number): number {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let minDistSq = 100;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const jx = hashGrid2D(cx, cy, cells, seed);
      const jy = hashGrid2D(cx, cy, cells, seed + 7919);
      const rx = cx + jx - gx;
      const ry = cy + jy - gy;
      const distSq = rx * rx + ry * ry;
      if (distSq < minDistSq) minDistSq = distSq;
    }
  }
  return clamp01(Math.sqrt(minDistSq));
}

/* ─── Caches (Lazy Generation, Identical Across Sessions) ─── */

const tipCanvasCache = new Map<string, HTMLCanvasElement>();
const tipDataUrlCache = new Map<string, string>();
const grainCanvasCache = new Map<string, HTMLCanvasElement>();
const grainDataUrlCache = new Map<string, string>();

function createOffscreenCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function finalizeAlphaFromMask(
  ctx: CanvasRenderingContext2D,
  size: number,
  sample: (nx: number, ny: number, u: number, v: number) => number
): void {
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const inv = 1 / size;
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) * inv;
    const ny = v * 2 - 1;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * inv;
      const nx = u * 2 - 1;
      const a = Math.round(clamp01(sample(nx, ny, u, v)) * 255);
      const idx = (y * size + x) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Converts an opaque black-on-transparent drawing canvas into pure white RGB + alpha. */
function normalizeToWhiteAlpha(ctx: CanvasRenderingContext2D, size: number): void {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255;
    d[i + 1] = 255;
    d[i + 2] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/* ─── 21 Expressive Procedural Brush Tip Generators (512×512 Alpha Maps) ─── */

function synthesizeTipCanvas(tipId: ProceduralTipId, size: number): HTMLCanvasElement {
  const c = createOffscreenCanvas(size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return c;

  const seed = hashStringSeed(`tip:${tipId}`);
  const rng = createSeededRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.5;

  switch (tipId) {
    case 'softAirbrush': {
      finalizeAlphaFromMask(ctx, size, (nx, ny) => {
        const d = Math.hypot(nx, ny) / 0.92;
        if (d >= 1) return 0;
        return Math.pow(1 - d * d, 2.2);
      });
      break;
    }

    case 'crispInkNib': {
      // Clean precision fine-tip circle with smooth anti-aliased edge for technical pens & fine liners
      finalizeAlphaFromMask(ctx, size, (nx, ny) => {
        const d = Math.hypot(nx, ny);
        const edge = (0.88 - d) / 0.068;
        return smoothstep(clamp01(edge));
      });
      break;
    }

    case 'chiselCalligraphy': {
      // Sharp beveled italic calligraphy blade (elongated razor-cornered oblique diamond/bar)
      finalizeAlphaFromMask(ctx, size, (nx, ny) => {
        // Subtle chamfered blade skew so diagonal strokes snap with razor contrast
        const sx = nx - ny * 0.14;
        const ax = Math.abs(sx);
        const ay = Math.abs(ny);
        const bx = 0.9;
        const by = 0.24;
        const rad = 0.045;
        const qx = Math.max(ax - (bx - rad), 0);
        const qy = Math.max(ay - (by - rad), 0);
        const sdf = Math.hypot(qx, qy) - rad + Math.min(Math.max(ax - (bx - rad), ay - (by - rad)), 0);
        return smoothstep(clamp01((0.014 - sdf) / 0.034));
      });
      break;
    }

    case 'chiselMarker': {
      // Asymmetric beveled alcohol chisel felt slab with slight edge ink pooling & felt tooth
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const sx = nx + ny * 0.18;
        const ax = Math.abs(sx);
        const ay = Math.abs(ny);
        const bx = 0.88;
        const by = 0.3;
        const rad = 0.075;
        const qx = Math.max(ax - (bx - rad), 0);
        const qy = Math.max(ay - (by - rad), 0);
        const sdf = Math.hypot(qx, qy) - rad + Math.min(Math.max(ax - (bx - rad), ay - (by - rad)), 0);
        const fiber = (periodicFbm(u, v, 22, 2, seed + 13) - 0.5) * 0.03;
        const mask = smoothstep(clamp01((0.02 - (sdf + fiber)) / 0.048));
        if (mask <= 0) return 0;
        const edgeRich = 0.88 + 0.12 * smoothstep(clamp01((sdf + 0.1) / 0.1));
        return clamp01(mask * edgeRich);
      });
      break;
    }

    case 'bulletFeltTip': {
      // Firm slightly-flattened felt dome with micro-fibrous marker edge (distinct from crisp pen)
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const fiber = (periodicFbm(u, v, 20, 3, seed + 29) - 0.5) * 0.065;
        const d = Math.hypot(nx / 0.86, ny / 0.72) + fiber;
        const mask = smoothstep(clamp01((0.92 - d) / 0.095));
        if (mask <= 0) return 0;
        const feltRim = 0.86 + 0.14 * smoothstep(clamp01((d - 0.45) / 0.35));
        return clamp01(mask * feltRim);
      });
      break;
    }

    case 'sableBrushPen': {
      // Pointed teardrop sable ink tuft aimed along +X with subtle trailing split-hair heel at -X
      ctx.clearRect(0, 0, size, size);
      // Loaded almond/teardrop core pointing toward +X
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const xShift = nx + 0.08;
        // Narrow pointed tip at +X, fuller rounded belly at -X
        const widthEnv = xShift > 0
          ? Math.max(0.06, 0.58 * Math.pow(Math.max(0, 1 - xShift / 0.86), 0.72))
          : Math.max(0.06, 0.58 * Math.sqrt(Math.max(0, 1 - Math.pow(xShift / 0.72, 2))));
        const hairNoise = (periodicFbm(u, v * 2.2, 14, 3, seed + 19) - 0.5) * 0.08;
        const dy = Math.abs(ny) / widthEnv + hairNoise;
        const xMask = smoothstep(clamp01((0.86 - xShift) / 0.08)) * smoothstep(clamp01((xShift + 0.74) / 0.16));
        const yMask = smoothstep(clamp01((1.0 - dy) / 0.14));
        return clamp01(xMask * yMask);
      });
      // Trailing fine sable wisps at the heel (-X) for authentic brush-pen flick character
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 14; i++) {
        const t = (i / 13) * 2 - 1;
        const wy = cy + t * size * 0.24 + (rng() - 0.5) * size * 0.025;
        const wx = cx - size * (0.14 + rng() * 0.18);
        const wLen = size * (0.24 + (1 - Math.abs(t)) * 0.22 + rng() * 0.08);
        const wH = size * (0.012 + rng() * 0.018);
        ctx.fillStyle = `rgba(255,255,255,${(0.5 + rng() * 0.42).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(wx, wy, wLen * 0.5, wH * 0.5, t * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'roundPainterly': {
      // Loaded studio round brush: organic irregular bristle tuft (NOT a sterile geometric circle)
      ctx.clearRect(0, 0, size, size);
      // Irregular loaded belly
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const warp = (periodicFbm(u, v, 7, 3, seed + 41) - 0.5) * 0.18;
        const fine = (periodicFbm(u, v, 18, 2, seed + 97) - 0.5) * 0.07;
        const d = Math.hypot(nx / 0.82, ny / 0.78) + warp + fine;
        const core = smoothstep(clamp01((0.92 - d) / 0.22));
        return clamp01(core * 0.94);
      });
      // Outer splayed bristle hairs ringing the belly
      for (let i = 0; i < 42; i++) {
        const ang = (i / 42) * Math.PI * 2 + (rng() - 0.5) * 0.12;
        const rad = size * (0.28 + rng() * 0.13);
        const hx = cx + Math.cos(ang) * rad;
        const hy = cy + Math.sin(ang) * rad;
        const hLen = size * (0.09 + rng() * 0.1);
        const hW = size * (0.018 + rng() * 0.022);
        ctx.fillStyle = `rgba(255,255,255,${(0.42 + rng() * 0.52).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(hx, hy, hLen * 0.5, hW * 0.5, ang + (rng() - 0.5) * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle internal bristle notches for tactile paint loading
      ctx.globalCompositeOperation = 'destination-out';
      for (let g = 0; g < 16; g++) {
        const gy = cy + (rng() - 0.5) * size * 0.56;
        const gx = cx + (rng() - 0.5) * size * 0.44;
        ctx.fillStyle = `rgba(0,0,0,${(0.14 + rng() * 0.24).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(gx, gy, size * (0.06 + rng() * 0.09), size * (0.008 + rng() * 0.012), (rng() - 0.5) * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'flatBristle': {
      // Wide hog-bristle flat: NARROW along stroke direction (X), WIDE perpendicular (Y)
      // so followStrokeAngle pulls 16 unmistakable crisp hog-bristle tracks across the canvas!
      ctx.clearRect(0, 0, size, size);
      const bundles = 16;
      for (let b = 0; b < bundles; b++) {
        const bt = (b + 0.5) / bundles;
        const bundleY = cy + (bt - 0.5) * size * 0.84;
        const bundleXShift = (rng() - 0.5) * size * 0.065;
        const hairs = 5 + Math.floor(rng() * 4);
        for (let h = 0; h < hairs; h++) {
          const y = bundleY + (rng() - 0.5) * size * 0.036;
          const x = cx + bundleXShift + (rng() - 0.5) * size * 0.04;
          const contactX = size * (0.22 + rng() * 0.14);
          const bristleY = size * (0.014 + rng() * 0.02);
          const alpha = 0.65 + rng() * 0.35;
          ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(x, y, contactX * 0.5, bristleY * 0.5, (rng() - 0.5) * 0.05, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Crisp carved grooves between hog-bristle clumps so bristle striations stay legible
      ctx.globalCompositeOperation = 'destination-out';
      for (let g = 0; g < 15; g++) {
        const gy = cy + ((g + 0.5) / 15 - 0.5) * size * 0.8 + (rng() - 0.5) * size * 0.018;
        const gx = cx + (rng() - 0.5) * size * 0.06;
        const gLen = size * (0.34 + rng() * 0.18);
        const gH = size * (0.008 + rng() * 0.011);
        ctx.fillStyle = `rgba(0,0,0,${(0.32 + rng() * 0.36).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(gx, gy, gLen * 0.5, gH * 0.5, (rng() - 0.5) * 0.03, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'filbertBristle': {
      // Cat's-tongue domed natural-hair filbert: WIDE arched belly along Y, tapered curved tips
      ctx.clearRect(0, 0, size, size);
      const strands = 72;
      for (let i = 0; i < strands; i++) {
        const u = (i / (strands - 1)) * 2 - 1;
        const dome = Math.sqrt(Math.max(0.04, 1 - u * u * 0.92));
        const y = cy + u * size * 0.43 + (rng() - 0.5) * size * 0.012;
        const contactX = size * (0.12 + dome * 0.32 + (rng() - 0.5) * 0.04);
        const thickY = size * (0.014 + rng() * 0.016);
        // Subtle forward arch along +X at center, swept back at outer dome edges
        const xArch = cx + (dome - 0.6) * size * 0.1 + (rng() - 0.5) * size * 0.025;
        const alpha = (0.44 + 0.56 * dome) * (0.7 + rng() * 0.3);
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(xArch, y, contactX * 0.5, thickY * 0.5, -u * 0.14 + (rng() - 0.5) * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
      // Soft oil-loaded bristle channels along outer dome
      ctx.globalCompositeOperation = 'destination-out';
      for (let g = 0; g < 12; g++) {
        const gy = cy + (rng() - 0.5) * size * 0.72;
        const gx = cx + (rng() - 0.5) * size * 0.08;
        ctx.fillStyle = `rgba(0,0,0,${(0.18 + rng() * 0.24).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(gx, gy, size * (0.16 + rng() * 0.14), size * (0.007 + rng() * 0.008), (rng() - 0.5) * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'dryBristleRake': {
      // Widely splayed, frayed dry-brush bristle forks with deep air gaps for dramatic dry streaks
      ctx.clearRect(0, 0, size, size);
      const forks = 11;
      for (let f = 0; f < forks; f++) {
        const ft = (f / (forks - 1)) * 2 - 1;
        // Intentionally irregular spacing between splayed bristle clumps
        const forkY = cy + ft * size * 0.44 + (rng() - 0.5) * size * 0.032;
        const forkX = cx + (rng() - 0.5) * size * 0.14;
        const forkWeight = 0.55 + rng() * 0.45;
        const subHairs = 3 + Math.floor(rng() * 4);
        for (let h = 0; h < subHairs; h++) {
          const hy = forkY + (rng() - 0.5) * size * 0.032;
          const hx = forkX + (rng() - 0.5) * size * 0.06;
          const hLen = size * (0.12 + rng() * 0.16);
          const hThick = size * (0.009 + rng() * 0.015);
          const alpha = clamp01(forkWeight * (0.55 + rng() * 0.45));
          ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(hx, hy, hLen * 0.5, hThick * 0.5, ft * 0.12 + (rng() - 0.5) * 0.08, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // Punch dry ragged breaks right through clumps so strokes break organically
      ctx.globalCompositeOperation = 'destination-out';
      for (let g = 0; g < 22; g++) {
        const gy = cy + (rng() - 0.5) * size * 0.88;
        const gx = cx + (rng() - 0.5) * size * 0.34;
        ctx.fillStyle = `rgba(0,0,0,${(0.45 + rng() * 0.45).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(gx, gy, size * (0.05 + rng() * 0.12), size * (0.012 + rng() * 0.022), (rng() - 0.5) * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'paletteKnifeBlade': {
      // Sharp asymmetric beveled steel trowel blade: razor-crisp wide edge along Y, thin bevel along X
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        // Tapered asymmetric knife silhouette (wider near top-middle, angled clipped heel)
        const bladeSkewX = nx + ny * 0.12;
        const edgeHalfX = ny < -0.45
          ? 0.14 * smoothstep(clamp01((ny + 0.9) / 0.45))
          : 0.14 * (1 - Math.max(0, ny - 0.55) * 1.4);
        const yMask = smoothstep(clamp01((0.9 - Math.abs(ny)) / 0.04));
        if (yMask <= 0 || edgeHalfX <= 0.01) return 0;
        const xMask = smoothstep(clamp01((edgeHalfX - Math.abs(bladeSkewX)) / 0.028));
        if (xMask <= 0) return 0;
        // Subtle scraped impasto notches along the steel blade edge
        const scrape = periodicValueNoise(u * 6, v * 28, 28, seed + 71);
        const notch = scrape < 0.24 ? 0.52 + scrape * 2.0 : 1.0;
        // Heavier ridge on leading blade edge (+X), slightly scraped drag on heel (-X)
        const bevel = bladeSkewX > 0 ? 1.0 : 0.78 + 0.22 * smoothstep(clamp01((bladeSkewX + edgeHalfX) / edgeHalfX));
        return clamp01(yMask * xMask * notch * bevel);
      });
      break;
    }

    case 'charcoalChunk': {
      // Craggy, asymmetric fractured vine charcoal stick with jagged polygonal facets & dust halo
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        // Faceted angular charcoal stick cross-section (irregular pentagon-like rock)
        const facet =
          0.14 * Math.cos(ang * 3 + 0.6) +
          0.11 * Math.sin(ang * 5 - 1.1) +
          0.07 * Math.cos(ang * 7 + 2.1);
        const macroWarp = (periodicFbm(u, v, 5, 3, seed + 19) - 0.5) * 0.24;
        const cragWarp = (periodicFbm(u, v, 13, 3, seed + 83) - 0.5) * 0.14;
        const d = Math.hypot(nx / 0.84, ny / 0.68) + facet + macroWarp + cragWarp;
        const core = smoothstep(clamp01((0.86 - d) / 0.18));
        const dustHalo = smoothstep(clamp01((1.08 - d) / 0.34)) * 0.32;
        if (core + dustHalo <= 0) return 0;
        const worley = 1 - periodicWorley(u, v, 14, seed);
        const fbm = periodicFbm(u, v, 10, 4, seed + 307);
        const grit = periodicValueNoise(u * 26, v * 26, 26, seed + 613);
        const pores = clamp01((worley * 0.48 + fbm * 0.32 + grit * 0.24 - 0.24) * 2.1);
        const dustVeil = clamp01((fbm * 0.58 + grit * 0.42 - 0.4) * 2.0);
        return clamp01(core * (0.28 + pores * 0.72) + dustHalo * dustVeil);
      });
      break;
    }

    case 'softPastelBlock': {
      // Broad dusty chalk pastel wedge: wide pillowed rectangular cushion with crumbly powdery edges
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const crumble = (periodicFbm(u, v, 9, 3, seed + 31) - 0.5) * 0.18;
        const ax = Math.abs(nx) + crumble * 0.5;
        const ay = Math.abs(ny) + crumble * 0.65;
        const bx = 0.52;
        const by = 0.86;
        const rad = 0.22;
        const qx = Math.max(ax - (bx - rad), 0);
        const qy = Math.max(ay - (by - rad), 0);
        const sdf = Math.hypot(qx, qy) - rad + Math.min(Math.max(ax - (bx - rad), ay - (by - rad)), 0);
        const body = smoothstep(clamp01((0.06 - sdf) / 0.24));
        const dust = smoothstep(clamp01((0.22 - sdf) / 0.34)) * 0.34;
        if (body + dust <= 0) return 0;
        const powder = periodicFbm(u, v, 16, 3, seed + 149);
        const micro = periodicValueNoise(u * 32, v * 32, 32, seed + 257);
        const chalkGrain = clamp01(0.45 + (powder * 0.6 + micro * 0.4 - 0.3) * 0.95);
        return clamp01(body * chalkGrain + dust * clamp01((powder - 0.32) * 1.9));
      });
      break;
    }

    case 'oilPastelStub': {
      // Chunky waxy oil-pastel stub: bold asymmetric hexagonal crayon face with heavy diagonal wax ridges
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        const stub = 0.1 * Math.cos(ang * 4 + 0.4) + 0.08 * Math.sin(ang * 2 - 0.8);
        const warp = (periodicFbm(u, v, 6, 3, seed + 61) - 0.5) * 0.18;
        const d = Math.hypot(nx / 0.86, ny / 0.72) + stub + warp;
        const body = smoothstep(clamp01((0.88 - d) / 0.1));
        if (body <= 0) return 0;
        // Chunky waxy impasto clumps & scraped valleys
        const clumps = 1 - periodicWorley(u, v, 9, seed + 193);
        const ridge = 0.5 + 0.5 * Math.sin((nx * 5.2 + ny * 3.4 + warp * 3) * Math.PI);
        const wax = clamp01((clumps * 0.58 + ridge * 0.42 - 0.18) * 1.95);
        return clamp01(body * (0.42 + wax * 0.58));
      });
      break;
    }

    case 'conteBar': {
      // Crisp square-cut Conté chalk bar: sharp flat rectangular face with chipped mineral corners
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const chip = (periodicFbm(u, v, 11, 3, seed + 77) - 0.5) * 0.085;
        const ax = Math.abs(nx);
        const ay = Math.abs(ny);
        const bx = 0.88;
        const by = 0.36;
        const rad = 0.05;
        const qx = Math.max(ax - (bx - rad), 0);
        const qy = Math.max(ay - (by - rad), 0);
        const sdf = Math.hypot(qx, qy) - rad + Math.min(Math.max(ax - (bx - rad), ay - (by - rad)), 0);
        const mask = smoothstep(clamp01((0.02 - (sdf + chip)) / 0.055));
        if (mask <= 0) return 0;
        const mineral = 1 - periodicWorley(u, v, 20, seed + 211);
        const fbm = periodicFbm(u, v, 14, 3, seed + 331);
        const grit = clamp01(0.42 + (mineral * 0.5 + fbm * 0.5 - 0.18) * 1.15);
        return clamp01(mask * grit);
      });
      break;
    }

    case 'sharpGraphitePoint': {
      // Crisp freshly-sharpened wooden pencil lead point with subtle crystalline facets & mineral micro-grit
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        const facet =
          0.032 * Math.cos(ang * 3 + 0.4) +
          0.022 * Math.sin(ang * 5 - 0.9) +
          (periodicFbm(u, v, 10, 2, seed + 29) - 0.5) * 0.07;
        const d = Math.hypot(nx / 0.84, ny / 0.82) + facet;
        const outer = smoothstep(clamp01((0.96 - d) / 0.2));
        if (outer <= 0) return 0;
        const denseCore = smoothstep(clamp01((0.56 - d) / 0.26));
        const crystal = 1 - periodicWorley(u, v, 24, seed + 109);
        const stria = periodicFbm(u * 2.0, v * 1.2, 16, 3, seed + 179);
        const fineGrit = periodicValueNoise(u * 36, v * 36, 36, seed + 263);
        const mineral = clamp01((crystal * 0.42 + stria * 0.34 + fineGrit * 0.24 - 0.16) * 1.45);
        return clamp01(outer * (denseCore * 0.56 + mineral * 0.62));
      });
      break;
    }

    case 'graphitePencilCore': {
      // Slightly worn-in sketching graphite lead core with tactile crystalline mineral tooth
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        const wear =
          0.04 * Math.sin(ang * 3 - 0.6) +
          0.025 * Math.cos(ang * 5 + 1.1) +
          (periodicFbm(u, v, 9, 3, seed + 37) - 0.5) * 0.09;
        const d = Math.hypot(nx / 0.88, ny / 0.83) + wear;
        const outer = smoothstep(clamp01((0.98 - d) / 0.26));
        if (outer <= 0) return 0;
        const innerCore = smoothstep(clamp01((0.58 - d) / 0.3));
        const aniso = periodicFbm(u * 1.8, v * 1.1, 14, 3, seed + 55);
        const tooth = 1 - periodicWorley(u, v, 22, seed + 137);
        const softGrit = periodicValueNoise(u * 32, v * 32, 32, seed + 221);
        const mineral = clamp01((aniso * 0.42 + tooth * 0.34 + softGrit * 0.24 - 0.16) * 1.42);
        return clamp01(outer * (innerCore * 0.5 + mineral * 0.68));
      });
      break;
    }

    case 'flatGraphiteBlade': {
      // Rectangular beveled carpenter / woodless flat graphite shader with worn architectural edges
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const wear = (periodicFbm(u, v, 10, 3, seed + 41) - 0.5) * 0.08;
        const ax = Math.abs(nx);
        const ay = Math.abs(ny);
        const bx = 0.9;
        const by = 0.26;
        const rad = 0.055;
        const qx = Math.max(ax - (bx - rad), 0);
        const qy = Math.max(ay - (by - rad), 0);
        const sdf = Math.hypot(qx, qy) - rad + Math.min(Math.max(ax - (bx - rad), ay - (by - rad)), 0);
        const edge = smoothstep(clamp01((0.03 - (sdf + wear)) / 0.095));
        if (edge <= 0) return 0;
        // Directional graphite striations along the broad flat face
        const stria = periodicFbm(u * 2.4, v * 0.9, 14, 3, seed + 127);
        const grit = 1 - periodicWorley(u, v, 20, seed + 239);
        const micro = periodicValueNoise(u * 30, v * 30, 30, seed + 347);
        const graphite = clamp01(0.46 + (stria * 0.44 + grit * 0.34 + micro * 0.22 - 0.22) * 1.15);
        return clamp01(edge * graphite);
      });
      break;
    }

    case 'velvetGraphiteSide': {
      // Broad asymmetric side-of-lead 8B velvet shading wedge with soft feathered shadow falloff
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        // Slightly tapered teardrop-oval profile mimicking a tilted soft 8B graphite cone
        const taper = 1 + nx * 0.16;
        const warp = (periodicFbm(u, v, 7, 3, seed + 67) - 0.5) * 0.14;
        const d = Math.hypot(nx / 0.9, (ny / (0.64 * taper))) + warp;
        if (d >= 1.02) return 0;
        const outer = Math.pow(clamp01((1.02 - d) / 0.54), 1.35);
        const core = smoothstep(clamp01((0.68 - d) / 0.42));
        const velvet = periodicFbm(u * 1.4, v * 1.4, 15, 4, seed + 173);
        const pores = 1 - periodicWorley(u, v, 18, seed + 293);
        const grain = clamp01(0.42 + (velvet * 0.52 + pores * 0.48 - 0.22) * 1.05);
        return clamp01(outer * (core * 0.52 + grain * 0.58));
      });
      break;
    }

    case 'toothShadingStump': {
      // Wide porous paper-skimming graphite shader pad with airy mineral valleys for tonal shading
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        const organic = 0.08 * Math.sin(ang * 3 + 0.5) + 0.06 * Math.cos(ang * 5 - 1.2);
        const warp = (periodicFbm(u, v, 6, 3, seed + 89) - 0.5) * 0.18;
        const d = Math.hypot(nx / 0.9, ny / 0.72) + organic + warp;
        if (d >= 1.0) return 0;
        const envelope = Math.pow(clamp01(1 - d), 1.25);
        const coarsePores = 1 - periodicWorley(u, v, 14, seed + 211);
        const midTooth = periodicFbm(u, v, 18, 3, seed + 331);
        const speckle = periodicValueNoise(u * 36, v * 36, 36, seed + 449);
        const dryGrain = clamp01((coarsePores * 0.46 + midTooth * 0.32 + speckle * 0.28 - 0.28) * 2.15);
        return clamp01(envelope * (0.2 + dryGrain * 0.8));
      });
      break;
    }

    case 'fluffyGraphiteTip': {
      // Signature porous "fluffy" digital pencil tip: organic micro-crumb graphite core
      // surrounded by an airy speckled graphite-dust halo that stays soft & tactile at all sizes.
      ctx.clearRect(0, 0, size, size);
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        const lobe =
          0.07 * Math.sin(ang * 3 + 0.7) +
          0.05 * Math.cos(ang * 5 - 1.1) +
          (periodicFbm(u, v, 7, 3, seed + 17) - 0.5) * 0.16;
        const d = Math.hypot(nx / 0.84, ny / 0.78) + lobe;
        if (d >= 1.08) return 0;
        // Soft dense core + wide feathery graphite-dust halo
        const core = Math.pow(clamp01((0.72 - d) / 0.56), 1.25);
        const halo = Math.pow(clamp01((1.08 - d) / 0.68), 1.85) * 0.52;
        const crumbs = 1 - periodicWorley(u, v, 20, seed + 131);
        const powder = periodicFbm(u, v, 16, 4, seed + 241);
        const fineDust = periodicValueNoise(u * 44, v * 44, 44, seed + 373);
        const porousCore = clamp01((crumbs * 0.44 + powder * 0.34 + fineDust * 0.22 - 0.19) * 1.85);
        const airyDust = clamp01((crumbs * 0.36 + powder * 0.32 + fineDust * 0.32 - 0.34) * 2.25);
        return clamp01(core * (0.34 + porousCore * 0.66) + halo * airyDust);
      });
      // Scatter delicate outer graphite dust crumbs for authentic fluffy perimeter
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 68; i++) {
        const a = rng() * Math.PI * 2;
        const rad = size * (0.14 + Math.pow(rng(), 0.78) * 0.34);
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        const falloff = clamp01(1 - rad / (size * 0.5));
        const rx = size * (0.008 + Math.pow(rng(), 1.8) * 0.028);
        const ry = rx * (0.65 + rng() * 0.5);
        const alpha = clamp01((0.18 + rng() * 0.55) * (0.3 + falloff * 0.7));
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'fluffyWaxTip': {
      // Creamy porous colored-pencil wax cluster: plush velvety center with feathery pigment grain
      // designed for layered storybook / colored-pencil glazing without hard digital borders.
      ctx.clearRect(0, 0, size, size);
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        const organic =
          0.06 * Math.cos(ang * 3 - 0.5) +
          0.04 * Math.sin(ang * 4 + 1.3) +
          (periodicFbm(u, v, 6, 3, seed + 43) - 0.5) * 0.14;
        const d = Math.hypot(nx / 0.88, ny / 0.82) + organic;
        if (d >= 1.06) return 0;
        const pillow = Math.pow(clamp01((0.92 - d) / 0.64), 1.3);
        const bloom = Math.pow(clamp01((1.06 - d) / 0.58), 2.1) * 0.42;
        const waxCells = 1 - periodicWorley(u, v, 16, seed + 173);
        const grain = periodicFbm(u, v, 14, 3, seed + 281);
        const micro = periodicValueNoise(u * 38, v * 38, 38, seed + 401);
        const creamyTooth = clamp01((waxCells * 0.42 + grain * 0.36 + micro * 0.22 - 0.14) * 1.58);
        const edgeFluff = clamp01((grain * 0.52 + micro * 0.48 - 0.32) * 2.1);
        return clamp01(pillow * (0.42 + creamyTooth * 0.58) + bloom * edgeFluff);
      });
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 48; i++) {
        const a = rng() * Math.PI * 2;
        const rad = size * (0.16 + Math.pow(rng(), 0.82) * 0.31);
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        const falloff = clamp01(1 - rad / (size * 0.49));
        const rx = size * (0.011 + Math.pow(rng(), 1.7) * 0.032);
        const ry = rx * (0.7 + rng() * 0.42);
        const alpha = clamp01((0.16 + rng() * 0.46) * (0.35 + falloff * 0.65));
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'watercolorBloom': {
      // Luminous translucent wet wash puddle with authentic capillary drying edge rim
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        const lobes =
          0.13 * Math.sin(ang * 3 + 0.9) +
          0.08 * Math.cos(ang * 5 - 0.7) +
          0.05 * Math.sin(ang * 7 + 1.8);
        const macroWarp = (periodicFbm(u, v, 4, 4, seed) - 0.5) * 0.30;
        const fineWarp = (periodicFbm(u, v, 10, 3, seed + 73) - 0.5) * 0.09;
        const d = Math.hypot(nx / 0.9, ny / 0.84) + lobes + macroWarp + fineWarp;
        if (d > 0.98) return 0;
        const outerFade = smoothstep(clamp01((0.98 - d) / 0.20));
        const interiorWash = 0.56 * smoothstep(clamp01((0.96 - d) / 0.52));
        const wetEdge = Math.exp(-Math.pow((d - 0.80) / 0.13, 2)) * 0.38;
        const granNoise = periodicFbm(u, v, 14, 4, seed + 419);
        const cellFloc = 1 - periodicWorley(u, v, 18, seed + 557);
        const granulation = 0.76 + clamp01(granNoise * 0.54 + cellFloc * 0.46 - 0.14) * 0.30;
        return outerFade * clamp01((interiorWash + wetEdge) * granulation);
      });
      break;
    }

    case 'wcSoftCloud': {
      // Airy wet-on-wet cauliflower bloom cloud: wide feathered billowing radial diffusion
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        const petals = 0.18 * Math.cos(ang * 4 - 0.5) + 0.12 * Math.sin(ang * 6 + 1.2);
        const billow = (periodicFbm(u, v, 3, 4, seed + 211) - 0.5) * 0.38;
        const d = Math.hypot(nx, ny) + petals + billow;
        if (d >= 1.0) return 0;
        const softFalloff = Math.pow(clamp01(1 - d), 1.85);
        const cloudDensity = 0.54 + 0.46 * periodicFbm(u, v, 6, 3, seed + 349);
        return clamp01(softFalloff * cloudDensity);
      });
      break;
    }

    case 'wcGranulationPuddle': {
      // Sedimentary mineral watercolor wash packed with distinct flocculated pigment grains in paper valleys
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = Math.atan2(ny, nx);
        const ragged = 0.14 * Math.sin(ang * 5 + 0.4) + 0.09 * Math.cos(ang * 8 - 1.3);
        const warp = (periodicFbm(u, v, 5, 4, seed + 127) - 0.5) * 0.34;
        const d = Math.hypot(nx / 0.88, ny / 0.84) + ragged + warp;
        if (d > 0.96) return 0;
        const outer = smoothstep(clamp01((0.96 - d) / 0.22));
        const floc = 1 - periodicWorley(u, v, 24, seed + 409);
        const macro = periodicFbm(u, v, 8, 3, seed + 521);
        const speck = periodicValueNoise(u * 42, v * 42, 42, seed + 641);
        const sediment = clamp01((floc * 0.58 + macro * 0.22 + speck * 0.28 - 0.30) * 2.55);
        return clamp01(outer * (0.16 + sediment * 0.84));
      });
      break;
    }

    case 'grainSprayCluster': {
      // Atomized aerosol mist nozzle: 150+ varied micro-droplets around a soft wispy core
      ctx.clearRect(0, 0, size, size);
      // Very light inner aerosol haze so dense passes blend smoothly
      const haze = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.42);
      haze.addColorStop(0, 'rgba(255,255,255,0.22)');
      haze.addColorStop(0.55, 'rgba(255,255,255,0.08)');
      haze.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, size, size);

      const droplets = 165;
      for (let i = 0; i < droplets; i++) {
        const a = rng() * Math.PI * 2;
        // Gaussian-like radial clustering denser near nozzle center, misty at outer rim
        const rad = Math.pow(rng(), 0.72) * size * 0.46;
        const dx = cx + Math.cos(a) * rad;
        const dy = cy + Math.sin(a) * rad;
        const falloff = clamp01(1 - rad / (size * 0.48));
        const dotR = size * (0.005 + Math.pow(rng(), 2.2) * 0.022);
        const alpha = clamp01((0.25 + rng() * 0.7) * (0.35 + falloff * 0.65));
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(dx, dy, dotR, dotR * (0.75 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'splatterFlick': {
      // Expressive organic paint-flick splatter cluster: 1 irregular impact blob + oblong drops + flecks
      ctx.clearRect(0, 0, size, size);
      // Primary asymmetric impact droplet slightly off-center
      const mainX = cx + (rng() - 0.5) * size * 0.14;
      const mainY = cy + (rng() - 0.5) * size * 0.14;
      const mainR = size * 0.15;
      ctx.fillStyle = 'rgba(255,255,255,0.98)';
      ctx.beginPath();
      const lobes = 14;
      for (let i = 0; i <= lobes; i++) {
        const a = (i / lobes) * Math.PI * 2;
        const r = mainR * (0.76 + rng() * 0.46);
        const px = mainX + Math.cos(a) * r;
        const py = mainY + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // 6 medium flung paint droplets (slightly elongated radially outward like real flick impacts)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + (rng() - 0.5) * 0.7;
        const dist = size * (0.16 + rng() * 0.24);
        const px = cx + Math.cos(a) * dist;
        const py = cy + Math.sin(a) * dist;
        const rx = size * (0.042 + rng() * 0.055);
        const ry = rx * (0.55 + rng() * 0.4);
        ctx.fillStyle = `rgba(255,255,255,${(0.84 + rng() * 0.16).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, a + (rng() - 0.5) * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // 24 crisp satellite flecks & mist droplets
      for (let i = 0; i < 24; i++) {
        const a = rng() * Math.PI * 2;
        const dist = size * (0.1 + rng() * 0.37);
        const px = cx + Math.cos(a) * dist;
        const py = cy + Math.sin(a) * dist;
        const rx = size * (0.01 + rng() * 0.028);
        const ry = rx * (0.65 + rng() * 0.45);
        ctx.fillStyle = `rgba(255,255,255,${(0.68 + rng() * 0.32).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }
  }

  return c;
}

/* ─── 8 Seamless Periodic Paper Grain Generators (512×512 Tileable Maps) ─── */

function synthesizeGrainCanvas(grainId: SeamlessGrainId, size: number): HTMLCanvasElement {
  const c = createOffscreenCanvas(size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return c;

  const seed = hashStringSeed(`grain:${grainId}`);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const inv = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = y * inv;
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      let val = 0.5;

      switch (grainId) {
        case 'coldPressWatercolor': {
          // Organic multi-scale cotton peaks & deep dimpled valleys for granulation + dry-brush
          const macro = periodicFbm(u, v, 7, 4, seed);
          const valleys = 1 - periodicWorley(u, v, 24, seed + 17);
          const micro = periodicFbm(u, v, 28, 2, seed + 37);
          val = clamp01((macro * 0.48 + valleys * 0.38 + micro * 0.14 - 0.1) * 1.24);
          break;
        }
        case 'roughCottonRag': {
          // Dramatic pressed cotton valleys & coarse peaks for heavy scumbling and wet blooms
          const hills = periodicFbm(u, v, 5, 5, seed + 29, 0.58);
          const pits = 1 - periodicWorley(u, v, 17, seed + 73);
          const coarse = 1 - periodicWorley(u, v, 9, seed + 139);
          val = clamp01((hills * 0.38 + pits * 0.42 + coarse * 0.2 - 0.14) * 1.38);
          break;
        }
        case 'stretchedCanvasWeave': {
          // Smooth sinusoidal linen basket-weave with organic slub variation (no hard checkerboard seams)
          const freq = 16;
          const slubX = (periodicFbm(u, v, 6, 2, seed + 97) - 0.5) * 0.06;
          const slubY = (periodicFbm(u, v, 5, 2, seed + 113) - 0.5) * 0.06;
          const warp = 0.5 + 0.5 * Math.sin((u + slubX) * Math.PI * 2 * freq);
          const weft = 0.5 + 0.5 * Math.sin((v + slubY) * Math.PI * 2 * freq);
          const weaveMix = 0.5 + 0.5 * Math.sin((u + slubX) * Math.PI * freq) * Math.sin((v + slubY) * Math.PI * freq);
          const weave = (warp * 0.5 + weft * 0.5) * 0.65 + weaveMix * 0.35;
          const fiber = periodicFbm(u, v, 16, 3, seed + 109);
          val = clamp01((weave * 0.56 + fiber * 0.44 - 0.06) * 1.12);
          break;
        }
        case 'fineToothSketchbook': {
          // Authentic full-range fine-tooth sketchbook paper: crisp cotton fiber peaks & deep micro-valleys
          const fibers = periodicFbm(u, v, 18, 3, seed + 211);
          const pits = 1 - periodicWorley(u, v, 28, seed + 257);
          const microTooth = periodicValueNoise(u * 56, v * 56, 56, seed + 307);
          const sparkGrit = periodicValueNoise(u * 96, v * 96, 96, seed + 353);
          const raw = fibers * 0.32 + pits * 0.36 + microTooth * 0.2 + sparkGrit * 0.12;
          val = clamp01((raw - 0.19) * 1.62);
          break;
        }
        case 'fluffySketchTooth': {
          // Warm cotton-rag sketchbook tooth with distinct airy valleys and soft peak clusters
          // so graphite & colored pencil skip naturally and build velvety fluffy shading.
          const macro = periodicFbm(u, v, 10, 3, seed + 173);
          const dimples = 1 - periodicWorley(u, v, 22, seed + 229);
          const cottonFiber = periodicFbm(u * 1.6, v * 1.1, 24, 3, seed + 293);
          const microPeaks = periodicValueNoise(u * 64, v * 64, 64, seed + 367);
          const raw = macro * 0.24 + dimples * 0.38 + cottonFiber * 0.22 + microPeaks * 0.16;
          val = clamp01((raw - 0.21) * 1.72);
          break;
        }
        case 'laidCharcoalPaper': {
          // Soft organic handmade charcoal paper with subtle tooth (no horizontal comb banding)
          const waveWobble = (periodicFbm(u, v, 5, 2, seed + 389) - 0.5) * 0.04;
          const laidLines = 0.5 + 0.5 * Math.sin((v + waveWobble) * Math.PI * 2 * 18);
          const chainLines = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 6);
          const tooth = periodicFbm(u, v, 16, 3, seed + 409);
          val = clamp01((laidLines * 0.06 + chainLines * 0.05 + tooth * 0.89 - 0.03) * 1.05);
          break;
        }
        case 'noiseSpeckleGrit': {
          const speck = periodicValueNoise(u * 44, v * 44, 44, seed + 503);
          const medium = periodicValueNoise(u * 20, v * 20, 20, seed + 547);
          const clump = periodicFbm(u, v, 10, 2, seed + 601);
          val = clamp01(Math.pow(speck * 0.52 + medium * 0.28 + clump * 0.2, 1.18));
          break;
        }
        case 'comicHalftoneScreen': {
          const grid = 22;
          const gx = (u * grid) % 1;
          const gy = (v * grid) % 1;
          const dist = Math.hypot(gx - 0.5, gy - 0.5);
          val = smoothstep(clamp01((0.36 - dist) / 0.12));
          break;
        }
        case 'crossHatchFiber': {
          const f = 14;
          const diagA = 0.5 + 0.5 * Math.sin((u + v) * Math.PI * 2 * f);
          const diagB = 0.5 + 0.5 * Math.sin((u - v) * Math.PI * 2 * f);
          const lines = Math.max(Math.pow(diagA, 5), Math.pow(diagB, 5));
          const paper = periodicFbm(u, v, 12, 3, seed + 709);
          val = clamp01(lines * 0.68 + paper * 0.32);
          break;
        }
      }

      const g = Math.round(val * 255);
      const idx = (y * size + x) * 4;
      d[idx] = g;
      d[idx + 1] = g;
      d[idx + 2] = g;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ─── Public Cached API ─── */

export function getProceduralTipCanvas(
  tipId: ProceduralTipId,
  size = DEFAULT_TEXTURE_SIZE
): HTMLCanvasElement {
  const key = `${tipId}:${size}`;
  const hit = tipCanvasCache.get(key);
  if (hit) return hit;
  const built = synthesizeTipCanvas(tipId, size);
  tipCanvasCache.set(key, built);
  return built;
}

export function getProceduralTipDataUrl(
  tipId: ProceduralTipId,
  size = 256
): string {
  const key = `${tipId}:${size}`;
  const hit = tipDataUrlCache.get(key);
  if (hit) return hit;
  const url = getProceduralTipCanvas(tipId, size).toDataURL('image/png');
  tipDataUrlCache.set(key, url);
  return url;
}

export function getSeamlessGrainCanvas(
  grainId: SeamlessGrainId,
  size = DEFAULT_TEXTURE_SIZE
): HTMLCanvasElement {
  const key = `${grainId}:${size}`;
  const hit = grainCanvasCache.get(key);
  if (hit) return hit;
  const built = synthesizeGrainCanvas(grainId, size);
  grainCanvasCache.set(key, built);
  return built;
}

export function getSeamlessGrainDataUrl(
  grainId: SeamlessGrainId,
  size = 256
): string {
  const key = `${grainId}:${size}`;
  const hit = grainDataUrlCache.get(key);
  if (hit) return hit;
  const url = getSeamlessGrainCanvas(grainId, size).toDataURL('image/png');
  grainDataUrlCache.set(key, url);
  return url;
}

/**
 * Turns any square-ish texture canvas into a seamless tile using a half-offset
 * wrap with a smooth cross-fade mask across the central seams.
 */
export function makeSeamlessTileCanvas(
  source: HTMLCanvasElement,
  featherRatio = 0.28
): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  const out = createOffscreenCanvas(w);
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return source;

  const srcCtx = source.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return source;

  const srcData = srcCtx.getImageData(0, 0, w, h).data;
  const outImg = ctx.createImageData(w, h);
  const dst = outImg.data;
  const halfW = Math.floor(w / 2);
  const halfH = Math.floor(h / 2);
  const fx = Math.max(4, Math.floor(w * featherRatio * 0.5));
  const fy = Math.max(4, Math.floor(h * featherRatio * 0.5));

  for (let y = 0; y < h; y++) {
    const distY = Math.abs(y - halfH);
    const wy = distY < fy ? smoothstep(distY / fy) : 1;
    const syShift = (y + halfH) % h;
    for (let x = 0; x < w; x++) {
      const distX = Math.abs(x - halfW);
      const wx = distX < fx ? smoothstep(distX / fx) : 1;
      const sxShift = (x + halfW) % w;
      const blend = Math.min(wx, wy);

      const idxShift = (syShift * w + sxShift) * 4;
      const idxOrig = (y * w + x) * 4;
      const idxOut = idxOrig;

      dst[idxOut] = Math.round(srcData[idxOrig] * (1 - blend) + srcData[idxShift] * blend);
      dst[idxOut + 1] = Math.round(srcData[idxOrig + 1] * (1 - blend) + srcData[idxShift + 1] * blend);
      dst[idxOut + 2] = Math.round(srcData[idxOrig + 2] * (1 - blend) + srcData[idxShift + 2] * blend);
      dst[idxOut + 3] = Math.round(srcData[idxOrig + 3] * (1 - blend) + srcData[idxShift + 3] * blend);
    }
  }
  ctx.putImageData(outImg, 0, 0);
  return out;
}

/* ─── Seeded Digital Organic Variation Generator ─── */

export interface DigitalVariationParams {
  seed: number;
  roughness: number; // 0..1 organic edge wobble & dry breakup
  density: number; // 0..1 bristle count / dot fill / frequency
  contrast: number; // 0.4..2.8 alpha bite / tooth sharpness
  spread: number; // 0..1 dispersion / elongation variation
  feather: number; // 0..40 px soft edge feather
  seamless: boolean; // cross-fade grain tile edges
  invert: boolean; // invert mask polarity
}

export const DEFAULT_DIGITAL_VARIATION_PARAMS: DigitalVariationParams = {
  seed: 1042,
  roughness: 0.45,
  density: 0.58,
  contrast: 1.25,
  spread: 0.42,
  feather: 10,
  seamless: true,
  invert: false,
};

function applyMaskPostProcess(
  canvas: HTMLCanvasElement,
  mode: 'tip' | 'grain',
  params: DigitalVariationParams
): HTMLCanvasElement {
  const size = canvas.width;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const half = size * 0.5;
  const seed = (params.seed | 0) * 2654435761;
  const rough = clamp01(params.roughness);
  const contrast = Math.max(0.3, Math.min(3.2, params.contrast));
  const featherPx = Math.max(0, params.feather);
  const inv = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) * inv;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * inv;
      const idx = (y * size + x) * 4;
      let t = mode === 'grain' ? d[idx] / 255 : d[idx + 3] / 255;

      // Apply organic breakup noise controlled by roughness
      if (rough > 0.04) {
        const breakup = periodicFbm(u, v, mode === 'grain' ? 12 : 9, 3, seed + 511);
        const grit = hashGrid2D(x, y, size, seed + 997);
        const warp = breakup * 0.72 + grit * 0.28;
        if (mode === 'tip') {
          const threshold = rough * 0.46;
          t = t * clamp01((warp - threshold * 0.5) / Math.max(0.25, 1 - threshold * 0.45));
        } else {
          t = clamp01(t * (1 - rough * 0.35) + warp * (rough * 0.48));
        }
      }

      if (params.invert) t = 1 - t;
      t = clamp01((t - 0.5) * contrast + 0.5);

      if (mode === 'tip' && featherPx > 0.5) {
        const dx = x - half;
        const dy = y - half;
        const distSq = dx * dx + dy * dy;
        const outerR = half - 2;
        const innerR = Math.max(4, outerR - featherPx * 2.1);
        if (distSq > innerR * innerR) {
          const dist = Math.sqrt(distSq);
          const ef = 1 - Math.min(1, (dist - innerR) / Math.max(1, outerR - innerR));
          t *= ef * ef;
        }
      }

      const byte = Math.round(t * 255);
      // White RGB with alpha encoding so tips tint cleanly and grains match photo creator format
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = byte;
    }
  }
  ctx.putImageData(img, 0, 0);

  if (mode === 'grain' && params.seamless) {
    return makeSeamlessTileCanvas(canvas, 0.28);
  }
  return canvas;
}

export function synthesizeTipVariationCanvas(
  tipId: ProceduralTipId,
  params: DigitalVariationParams,
  size = 256
): HTMLCanvasElement {
  const c = createOffscreenCanvas(size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return c;

  const seed = hashStringSeed(`var-tip:${tipId}:${params.seed}`);
  const rng = createSeededRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const density = clamp01(params.density);
  const rough = clamp01(params.roughness);
  const spread = clamp01(params.spread);

  switch (tipId) {
    case 'flatBristle':
    case 'filbertBristle':
    case 'dryBristleRake': {
      ctx.clearRect(0, 0, size, size);
      const isDry = tipId === 'dryBristleRake';
      const isFilbert = tipId === 'filbertBristle';
      const count = Math.round((isDry ? 10 : 18) + density * (isDry ? 26 : 56));
      const bandH = size * (0.56 + spread * 0.32);
      for (let i = 0; i < count; i++) {
        const u = (i / Math.max(1, count - 1)) * 2 - 1;
        const env = isFilbert ? Math.sqrt(Math.max(0.05, 1 - u * u * 0.92)) : 1;
        const y = cy + u * bandH * 0.5 + (rng() - 0.5) * size * (0.015 + rough * 0.045);
        const contactX = size * (0.14 + env * (0.14 + spread * 0.12) + (rng() - 0.5) * 0.08);
        const thickY = size * (0.008 + (1 - density * 0.45) * 0.018 + rng() * 0.01);
        const xOff = (rng() - 0.5) * size * (0.04 + rough * 0.12);
        const alpha = (0.45 + 0.55 * env) * (0.55 + rng() * 0.45);
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(cx + xOff, y, contactX * 0.5, thickY * 0.5, (rng() - 0.5) * rough * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      if (rough > 0.1 || isDry) {
        ctx.globalCompositeOperation = 'destination-out';
        const gaps = Math.round((isDry ? 40 : 18) + rough * 80);
        for (let i = 0; i < gaps; i++) {
          const gx = cx + (rng() - 0.5) * size * 0.42;
          const gy = cy + (rng() - 0.5) * bandH * 1.08;
          ctx.fillStyle = `rgba(0,0,0,${(0.3 + rng() * 0.55).toFixed(3)})`;
          ctx.fillRect(gx, gy, size * (0.04 + rng() * 0.1), size * (0.008 + rough * 0.018));
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'charcoalChunk':
    case 'graphitePencilCore':
    case 'watercolorBloom':
    case 'crispInkNib':
    case 'chiselCalligraphy': {
      const rot = (rng() - 0.5) * (tipId === 'chiselCalligraphy' ? 0.6 : 0.9);
      const cosA = Math.cos(rot);
      const sinA = Math.sin(rot);
      const squashY =
        tipId === 'chiselCalligraphy'
          ? 0.24 + spread * 0.22
          : tipId === 'graphitePencilCore'
          ? 0.36 + spread * 0.36
          : 0.78 + spread * 0.22;
      const baseFreq = Math.round(5 + density * 14);
      const warpAmt = 0.06 + rough * 0.28;
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const rx = (nx * cosA - ny * sinA) / (0.74 + spread * 0.16);
        const ry = (nx * sinA + ny * cosA) / squashY;
        const warp = (periodicFbm(u, v, baseFreq, 4, seed) - 0.5) * warpAmt;
        const d = Math.hypot(rx, ry) + warp;
        if (tipId === 'watercolorBloom') {
          if (d > 1.0) return 0;
          const outer = smoothstep(clamp01((1.0 - d) / 0.14));
          const inner = 0.35 + density * 0.32;
          const ring = Math.exp(-Math.pow((d - 0.78) / (0.09 + rough * 0.08), 2)) * (0.45 + rough * 0.45);
          const gran = 0.72 + (periodicFbm(u, v, baseFreq + 6, 3, seed + 223) - 0.5) * (0.3 + rough * 0.5);
          return outer * clamp01((inner * 0.65 + ring) * gran);
        }
        if (tipId === 'crispInkNib') {
          return smoothstep(clamp01((0.92 - d) / (0.03 + rough * 0.06)));
        }
        if (tipId === 'chiselCalligraphy') {
          return smoothstep(clamp01((1 - d) / (0.05 + rough * 0.08)));
        }
        const edge = smoothstep(clamp01((1 - d) / (0.14 + rough * 0.12)));
        if (edge <= 0) return 0;
        const worley = 1 - periodicWorley(u, v, Math.round(8 + density * 18), seed + 37);
        const fbm = periodicFbm(u, v, baseFreq, 4, seed + 181);
        return edge * clamp01((worley * 0.55 + fbm * 0.45 - 0.15) * (1.7 + density * 0.6));
      });
      break;
    }

    default: {
      // Reuse base procedural tip scaled & rotated deterministically per seed
      const base = synthesizeTipCanvas(tipId, size);
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.translate(cx + (rng() - 0.5) * size * 0.06, cy + (rng() - 0.5) * size * 0.06);
      ctx.rotate((rng() - 0.5) * (0.35 + spread * 1.2));
      const scaleX = 0.8 + spread * 0.28;
      const scaleY = 0.76 + rng() * 0.34;
      ctx.scale(scaleX, scaleY);
      ctx.drawImage(base, -cx, -cy, size, size);
      ctx.restore();
      break;
    }
  }

  return applyMaskPostProcess(c, 'tip', params);
}

export function synthesizeGrainVariationCanvas(
  grainId: SeamlessGrainId,
  params: DigitalVariationParams,
  size = 256
): HTMLCanvasElement {
  const c = createOffscreenCanvas(size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return c;

  const seed = hashStringSeed(`var-grain:${grainId}:${params.seed}`);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const inv = 1 / size;
  const density = clamp01(params.density);
  const spread = clamp01(params.spread);
  const rough = clamp01(params.roughness);
  const freqMul = 0.55 + density * 1.35;

  for (let y = 0; y < size; y++) {
    const v = y * inv;
    for (let x = 0; x < size; x++) {
      const u = x * inv;
      let val = 0.5;

      switch (grainId) {
        case 'coldPressWatercolor': {
          const macro = periodicFbm(u, v, Math.max(3, Math.round(7 * freqMul)), 4, seed);
          const valleys = 1 - periodicWorley(u, v, Math.max(4, Math.round(20 * freqMul)), seed + 19);
          val = clamp01(macro * (0.52 + spread * 0.2) + valleys * (0.48 - spread * 0.2));
          break;
        }
        case 'roughCottonRag': {
          const hills = periodicFbm(u, v, Math.max(3, Math.round(5 * freqMul)), 5, seed + 29, 0.56 + rough * 0.14);
          const pits = 1 - periodicWorley(u, v, Math.max(4, Math.round(16 * freqMul)), seed + 73);
          val = clamp01((hills * 0.48 + pits * 0.52 - 0.08) * 1.28);
          break;
        }
        case 'stretchedCanvasWeave': {
          const freq = Math.max(6, Math.round(20 * freqMul));
          const wobble = (periodicFbm(u, v, 8, 2, seed + 91) - 0.5) * rough * 0.08;
          const warp = 0.5 + 0.5 * Math.sin((u + wobble) * Math.PI * 2 * freq);
          const weft = 0.5 + 0.5 * Math.sin((v + wobble) * Math.PI * 2 * freq);
          const checker = (Math.floor(u * freq) + Math.floor(v * freq)) % 2 === 0 ? 1 : 0;
          const weave = checker ? warp * 0.72 + weft * 0.28 : weft * 0.72 + warp * 0.28;
          const fiber = periodicFbm(u, v, Math.round(14 * freqMul), 3, seed + 109);
          val = clamp01(weave * (0.82 - rough * 0.2) + fiber * (0.18 + rough * 0.2));
          break;
        }
        case 'fineToothSketchbook': {
          const fibers = periodicFbm(u, v, Math.max(8, Math.round(18 * freqMul)), 3, seed + 211);
          const pits = 1 - periodicWorley(u, v, Math.max(12, Math.round(28 * freqMul)), seed + 257);
          const grit = hashGrid2D(x, y, size, seed + 307);
          const raw = fibers * (0.36 - rough * 0.1) + pits * (0.38 + rough * 0.06) + grit * (0.26 + rough * 0.08);
          val = clamp01((raw - 0.18) * (1.58 + rough * 0.24));
          break;
        }
        case 'fluffySketchTooth': {
          const macro = periodicFbm(u, v, Math.max(5, Math.round(10 * freqMul)), 3, seed + 173);
          const dimples = 1 - periodicWorley(u, v, Math.max(10, Math.round(22 * freqMul)), seed + 229);
          const grit = hashGrid2D(x, y, size, seed + 367);
          const raw = macro * (0.3 - rough * 0.08) + dimples * (0.44 + rough * 0.06) + grit * (0.26 + rough * 0.06);
          val = clamp01((raw - 0.2) * (1.68 + rough * 0.25));
          break;
        }
        case 'laidCharcoalPaper': {
          const ribFreq = Math.max(10, Math.round(20 * freqMul));
          const chainFreq = Math.max(2, Math.round(5 + spread * 6));
          const wobble = (periodicFbm(u, v, 6, 2, seed + 131) - 0.5) * rough * 0.04;
          const laidLines = 0.5 + 0.5 * Math.sin((v + wobble) * Math.PI * 2 * ribFreq);
          const chainLines = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * chainFreq);
          const tooth = periodicFbm(u, v, Math.max(5, Math.round(16 * freqMul)), 3, seed + 409);
          val = clamp01(laidLines * 0.1 + chainLines * 0.06 + tooth * 0.84);
          break;
        }
        case 'noiseSpeckleGrit': {
          const grit = hashGrid2D(x, y, size, seed + 503);
          const clump = periodicFbm(u, v, Math.max(4, Math.round(14 * freqMul)), 3, seed + 601);
          val = clamp01(Math.pow(grit * 0.62 + clump * 0.38, 1.0 + rough * 0.8));
          break;
        }
        case 'comicHalftoneScreen': {
          const grid = Math.max(6, Math.round(18 * freqMul));
          const gx = (u * grid) % 1;
          const gy = (v * grid) % 1;
          const dist = Math.hypot(gx - 0.5, gy - 0.5);
          const dotR = 0.24 + spread * 0.2;
          val = smoothstep(clamp01((dotR - dist) / (0.06 + rough * 0.12)));
          break;
        }
        case 'crossHatchFiber': {
          const f = Math.max(5, Math.round(12 * freqMul));
          const jitter = (periodicFbm(u, v, 8, 2, seed + 641) - 0.5) * rough * 0.06;
          const diagA = 0.5 + 0.5 * Math.sin((u + v + jitter) * Math.PI * 2 * f);
          const diagB = 0.5 + 0.5 * Math.sin((u - v - jitter) * Math.PI * 2 * f);
          const sharp = 3.2 + (1 - spread) * 4;
          const lines = Math.max(Math.pow(diagA, sharp), Math.pow(diagB, sharp));
          const paper = periodicFbm(u, v, Math.max(4, Math.round(11 * freqMul)), 3, seed + 709);
          val = clamp01(lines * 0.7 + paper * 0.3);
          break;
        }
      }

      const g = Math.round(val * 255);
      const idx = (y * size + x) * 4;
      d[idx] = g;
      d[idx + 1] = g;
      d[idx + 2] = g;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return applyMaskPostProcess(c, 'grain', params);
}



/* ═══ SECTION 2: 10 TRUE-TO-LIFE ART BRUSHES ═══ */

export interface TayasuiStrokePreset {
  id: string;
  tool: BrushToolType;
  family?: ToolFamilyId;
  label: string;
  desc: string;
  stampStyle: BrushStampStyle;
  glyph: TipGlyphKind;
  previewShape?: 'pointed' | 'reversePointed' | 'waisted' | 'doubleTaper' | 'bulbous' | 'wedge' | 'fade' | 'dilution' | 'flatChisel' | 'stipple';
  overrides: Partial<ToolSettings> & {
    shader?: Partial<typeof DEFAULT_BRUSH_SHADER_PARAMS> & {
      proceduralTipId?: ProceduralTipId;
      grainTextureId?: SeamlessGrainId;
    };
  };
}

export const TAYASUI_9_PEN_TOOLS: BrushToolType[] = [
  'pencil',
  'pastel',
  'pen',
  'ink',
  'marker',
  'acrylic',
  'oil',
  'water',
  'airbrush',
];

const CLASSIC_SET_META: Array<{
  id: string;
  familyId: ToolFamilyId;
  name: string;
  subtitle: string;
  icon: string;
}> = [
  { id: 'set-pencils', familyId: 'pencil', name: 'Pencils', subtitle: 'Soft graphite, shading pencils, carpenter blade, and charcoal.', icon: 'pencil' },
  { id: 'set-sketch-leads', familyId: 'rotring', name: 'Sketching', subtitle: 'Hard-tipped, fine-point drafting leads and sharp layout pencils.', icon: 'rotring' },
  { id: 'set-pastels', familyId: 'pastel', name: 'Pastels', subtitle: 'Vine charcoal, soft chalk, oil pastel, and conté crayon.', icon: 'pastel' },
  { id: 'set-inking', familyId: 'ink', name: 'Inking', subtitle: 'Fineliner, dip pen, brush pen, and angled calligraphy nib.', icon: 'ink' },
  { id: 'set-markers', familyId: 'marker', name: 'Markers', subtitle: 'Translucent alcohol chisel, bullet tip, and highlighter.', icon: 'marker' },
  { id: 'set-painting', familyId: 'acrylic', name: 'Painting', subtitle: 'Round brush, flat acrylic, oil filbert, dry brush, and knife.', icon: 'acrylic' },
  { id: 'set-watercolor', familyId: 'water', name: 'Watercolor', subtitle: 'Clear water pre-wet, wet-on-wet blooms, crisp wet-on-dry washes, and liner.', icon: 'water' },
  { id: 'set-airbrush', familyId: 'airbrush', name: 'Airbrush', subtitle: 'Soft feathered mist, fine grain spray, and paint splatter.', icon: 'airbrush' },
];

export const SKETCHES_STROKE_FAMILIES: { id: ToolFamilyId; presets: TayasuiStrokePreset[] }[] = [
  /* ─── 1. Pencils (Fluffy Graphite, Colored Pencil & Soft Shading) ─── */
  {
    id: 'pencil',
    presets: [
      {
        id: 'classic-pencil-fluffy',
        tool: 'pencil',
        family: 'pencil',
        label: 'Fluffy Pencil',
        desc: 'Porous graphite cluster with airy dust halo, warm paper tooth & tilt side-shading',
        stampStyle: 'textured',
        glyph: 'scallopedCircle',
        previewShape: 'fade',
        overrides: {
          size: 12,
          opacity: 0.9,
          taper: 0.28,
          thinness: 0.26,
          streamline: 0.02,
          smoothing: 0.04,
          scatterRandomness: 0.06,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'fluffyGraphiteTip',
            grainTextureId: 'fluffySketchTooth',
            spacing: 0.086,
            roundness: 0.84,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.42,
            minSize: 0.34,
            pressureSize: 0.68,
            pressureOpacity: 0.78,
            pressureCurveGamma: 1.12,
            tiltSize: 0.96,
            tiltAngle: 0.8,
            scatter: 0.075,
            sizeJitter: 0.14,
            opacityJitter: 0.18,
            angleJitter: 0.86,
            grainDepth: 0.76,
            grainContrast: 1.52,
            toothSoftness: 0.36,
            grainScale: 0.92,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-pencil-fluffy-color',
        tool: 'pencil',
        family: 'pencil',
        label: 'Fluffy Colored Pencil',
        desc: 'Creamy storybook wax colored pencil with feathery edges & buildable paper-grain glaze',
        stampStyle: 'textured',
        glyph: 'mediumCircle',
        previewShape: 'fade',
        overrides: {
          size: 16,
          opacity: 0.84,
          taper: 0.24,
          thinness: 0.22,
          streamline: 0.03,
          smoothing: 0.05,
          scatterRandomness: 0.06,
          colorRandomness: 0.03,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'fluffyWaxTip',
            grainTextureId: 'fluffySketchTooth',
            spacing: 0.094,
            roundness: 0.86,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.38,
            minSize: 0.4,
            pressureSize: 0.58,
            pressureOpacity: 0.82,
            pressureCurveGamma: 1.15,
            tiltSize: 0.92,
            tiltAngle: 0.76,
            scatter: 0.085,
            sizeJitter: 0.12,
            opacityJitter: 0.14,
            angleJitter: 0.9,
            grainDepth: 0.72,
            grainContrast: 1.46,
            toothSoftness: 0.42,
            grainScale: 0.98,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-pencil-fluffy-shader',
        tool: 'pencil',
        family: 'pencil',
        label: 'Fluffy Shade Stump',
        desc: 'Airy wide graphite-dust shader for velvety shadows and soft atmospheric tones',
        stampStyle: 'flat',
        glyph: 'wideDrop',
        previewShape: 'fade',
        overrides: {
          size: 34,
          opacity: 0.72,
          taper: 0.18,
          thinness: 0.18,
          streamline: 0.04,
          smoothing: 0.06,
          scatterRandomness: 0.1,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'fluffyGraphiteTip',
            grainTextureId: 'fluffySketchTooth',
            spacing: 0.11,
            roundness: 0.76,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.26,
            minSize: 0.44,
            pressureSize: 0.54,
            pressureOpacity: 0.86,
            pressureCurveGamma: 1.2,
            tiltSize: 1.0,
            tiltAngle: 0.84,
            scatter: 0.13,
            sizeJitter: 0.18,
            opacityJitter: 0.2,
            angleJitter: 1.0,
            grainDepth: 0.82,
            grainContrast: 1.56,
            toothSoftness: 0.48,
            grainScale: 1.12,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-pencil-2b-lead',
        tool: 'pencil',
        family: 'pencil',
        label: '2B Graphite',
        desc: 'Rich everyday sketching graphite with darker crystalline deposit and crisp tooth',
        stampStyle: 'classic',
        glyph: 'mediumCircle',
        overrides: {
          size: 7.6,
          opacity: 0.92,
          taper: 0.26,
          thinness: 0.26,
          streamline: 0,
          smoothing: 0.02,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'graphitePencilCore',
            grainTextureId: 'fineToothSketchbook',
            spacing: 0.058,
            roundness: 0.86,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.68,
            minSize: 0.32,
            pressureSize: 0.68,
            pressureOpacity: 0.62,
            tiltSize: 0.84,
            tiltAngle: 0.76,
            grainDepth: 0.72,
            grainContrast: 1.44,
            toothSoftness: 0.28,
            grainScale: 0.86,
          },
        },
      },
      {
        id: 'classic-pencil-4b',
        tool: 'pencil',
        family: 'pencil',
        label: '4B Soft Graphite',
        desc: 'Dark expressive drawing graphite that stays crisp on point and widens smoothly when tilted',
        stampStyle: 'classic',
        glyph: 'mediumCircle',
        overrides: {
          size: 9.2,
          opacity: 0.94,
          taper: 0.24,
          thinness: 0.24,
          streamline: 0,
          smoothing: 0.02,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'graphitePencilCore',
            grainTextureId: 'fineToothSketchbook',
            spacing: 0.06,
            roundness: 0.82,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.6,
            minSize: 0.34,
            pressureSize: 0.68,
            pressureOpacity: 0.66,
            tiltSize: 0.92,
            tiltAngle: 0.8,
            grainDepth: 0.7,
            grainContrast: 1.42,
            toothSoftness: 0.3,
            grainScale: 0.92,
          },
        },
      },
      {
        id: 'classic-pencil-2b',
        tool: 'pencil',
        family: 'pencil',
        label: '2B Soft Sketch',
        desc: 'Creamy medium-soft shading lead for responsive hatching and mid-tone modeling',
        stampStyle: 'classic',
        glyph: 'mediumCircle',
        previewShape: 'fade',
        overrides: {
          size: 11,
          opacity: 0.88,
          taper: 0.26,
          thinness: 0.28,
          streamline: 0.02,
          smoothing: 0.04,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'graphitePencilCore',
            grainTextureId: 'fineToothSketchbook',
            spacing: 0.052,
            roundness: 0.84,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.62,
            minSize: 0.32,
            pressureSize: 0.66,
            pressureOpacity: 0.62,
            tiltSize: 0.84,
            tiltAngle: 0.74,
            grainDepth: 0.4,
            grainContrast: 1.26,
            toothSoftness: 0.44,
          },
        },
      },
      {
        id: 'classic-pencil-6b',
        tool: 'pencil',
        family: 'pencil',
        label: '6B Shading',
        desc: 'Soft broad velvety graphite lead that widens richly when tilted',
        stampStyle: 'classic',
        glyph: 'taperedDrop',
        previewShape: 'fade',
        overrides: {
          size: 18,
          opacity: 0.86,
          taper: 0.22,
          thinness: 0.24,
          streamline: 0.04,
          smoothing: 0.05,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'graphitePencilCore',
            grainTextureId: 'laidCharcoalPaper',
            spacing: 0.06,
            roundness: 0.74,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.5,
            minSize: 0.36,
            pressureSize: 0.64,
            pressureOpacity: 0.68,
            tiltSize: 1.0,
            tiltAngle: 0.82,
            grainDepth: 0.46,
            grainContrast: 1.26,
            toothSoftness: 0.42,
          },
        },
      },
      {
        id: 'classic-pencil-velvet-8b',
        tool: 'pencil',
        family: 'pencil',
        label: '8B Velvet Graphite',
        desc: 'Deep buttery dark-lead shader for lush tonal gradients and soft core shadows',
        stampStyle: 'classic',
        glyph: 'wideDrop',
        previewShape: 'fade',
        overrides: {
          size: 26,
          opacity: 0.78,
          taper: 0.18,
          thinness: 0.2,
          streamline: 0.05,
          smoothing: 0.06,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'velvetGraphiteSide',
            grainTextureId: 'coldPressWatercolor',
            spacing: 0.065,
            roundness: 0.76,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.34,
            minSize: 0.4,
            pressureSize: 0.62,
            pressureOpacity: 0.76,
            tiltSize: 1.0,
            tiltAngle: 0.86,
            grainDepth: 0.54,
            grainContrast: 1.34,
            toothSoftness: 0.46,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-pencil-flat-shader',
        tool: 'pencil',
        family: 'pencil',
        label: 'Flat Carpenter',
        desc: 'Beveled rectangular woodless graphite blade for crisp tonal planes and chisel shading',
        stampStyle: 'flat',
        glyph: 'broadChisel',
        previewShape: 'flatChisel',
        overrides: {
          size: 24,
          opacity: 0.84,
          taper: 0.1,
          thinness: 0.12,
          streamline: 0.06,
          smoothing: 0.06,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'flatGraphiteBlade',
            grainTextureId: 'laidCharcoalPaper',
            spacing: 0.048,
            roundness: 0.94,
            nibAngleMode: 'fixedAngle',
            followStrokeAngle: false,
            angle: -34,
            hardness: 0.72,
            minSize: 0.44,
            pressureSize: 0.48,
            pressureOpacity: 0.64,
            tiltSize: 0.65,
            grainDepth: 0.44,
            grainContrast: 1.3,
            toothSoftness: 0.4,
          },
        },
      },
      {
        id: 'classic-pencil-tooth-shader',
        tool: 'pencil',
        family: 'pencil',
        label: 'Grain Shader',
        desc: 'Airy dry-skimming graphite shader that catches coarse paper peaks for soft texture',
        stampStyle: 'textured',
        glyph: 'scallopedCircle',
        previewShape: 'fade',
        overrides: {
          size: 32,
          opacity: 0.74,
          taper: 0.16,
          thinness: 0.16,
          streamline: 0.04,
          smoothing: 0.05,
          scatterRandomness: 0.02,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'toothShadingStump',
            grainTextureId: 'roughCottonRag',
            spacing: 0.072,
            roundness: 0.8,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.38,
            minSize: 0.46,
            pressureSize: 0.56,
            pressureOpacity: 0.74,
            tiltSize: 0.94,
            tiltAngle: 0.75,
            angleJitter: 0.32,
            grainDepth: 0.64,
            grainContrast: 1.44,
            toothSoftness: 0.34,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-sketch-charcoal',
        tool: 'charcoal',
        family: 'pencil',
        label: 'Sketch Charcoal',
        desc: 'Sharp fractured compressed charcoal stick for energetic gesture drawings and dark shading',
        stampStyle: 'classic',
        glyph: 'hatchedCircle',
        overrides: {
          size: 16,
          opacity: 0.9,
          taper: 0.26,
          thinness: 0.25,
          streamline: 0,
          smoothing: 0.02,
          scatterRandomness: 0.03,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'charcoalChunk',
            grainTextureId: 'laidCharcoalPaper',
            spacing: 0.055,
            roundness: 0.72,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.66,
            minSize: 0.34,
            pressureSize: 0.66,
            pressureOpacity: 0.5,
            tiltSize: 0.82,
            angleJitter: 0.22,
            grainDepth: 0.44,
            grainContrast: 1.3,
            toothSoftness: 0.42,
          },
        },
      },
    ],
  },

  /* ─── 1b. Sketching (Hard-Tipped & Fine) ─── */
  {
    id: 'rotring',
    presets: [
      {
        id: 'classic-technical-lead',
        tool: 'pencil',
        family: 'rotring',
        label: 'Technical Lead',
        desc: 'Fine 0.3mm mechanical draft lead for precise line construction',
        stampStyle: 'fine',
        glyph: 'filledDot',
        overrides: {
          size: 2.6,
          opacity: 0.88,
          taper: 0.12,
          thinness: 0.15,
          streamline: 0.42,
          smoothing: 0.42,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'sharpGraphitePoint',
            grainTextureId: 'fineToothSketchbook',
            spacing: 0.052,
            roundness: 0.96,
            hardness: 0.88,
            minSize: 0.56,
            pressureSize: 0.38,
            pressureOpacity: 0.48,
            tiltSize: 0.35,
            grainDepth: 0.68,
            grainContrast: 1.48,
            toothSoftness: 0.24,
            grainScale: 0.66,
          },
        },
      },
      {
        id: 'classic-pencil-2h',
        tool: 'pencil',
        family: 'rotring',
        label: '2H Hard Graphite',
        desc: 'Crisp hard layout graphite pencil for light construction lines and sharp detail',
        stampStyle: 'fine',
        glyph: 'filledDot',
        overrides: {
          size: 3.8,
          opacity: 0.74,
          taper: 0.26,
          thinness: 0.32,
          streamline: 0.04,
          smoothing: 0.04,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'sharpGraphitePoint',
            grainTextureId: 'fineToothSketchbook',
            spacing: 0.055,
            roundness: 0.94,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.84,
            minSize: 0.36,
            pressureSize: 0.56,
            pressureOpacity: 0.62,
            tiltSize: 0.56,
            tiltAngle: 0.62,
            grainDepth: 0.8,
            grainContrast: 1.56,
            toothSoftness: 0.22,
            grainScale: 0.72,
          },
        },
      },
      {
        id: 'classic-pencil',
        tool: 'pencil',
        family: 'rotring',
        label: 'HB Pencil',
        desc: 'Balanced everyday sharpened graphite pencil with crisp paper tooth and tilt shading',
        stampStyle: 'classic',
        glyph: 'smallCircle',
        overrides: {
          size: 5.4,
          opacity: 0.88,
          taper: 0.28,
          thinness: 0.3,
          streamline: 0.02,
          smoothing: 0.03,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'sharpGraphitePoint',
            grainTextureId: 'fineToothSketchbook',
            spacing: 0.056,
            roundness: 0.9,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.78,
            minSize: 0.32,
            pressureSize: 0.64,
            pressureOpacity: 0.58,
            tiltSize: 0.72,
            tiltAngle: 0.68,
            grainDepth: 0.76,
            grainContrast: 1.5,
            toothSoftness: 0.25,
            grainScale: 0.78,
          },
        },
      },
      {
        id: 'classic-pencil-b',
        tool: 'pencil',
        family: 'rotring',
        label: 'B Classic Graphite',
        desc: 'Smooth all-purpose sharpened drawing pencil with lively graphite grain and tonal control',
        stampStyle: 'classic',
        glyph: 'smallCircle',
        overrides: {
          size: 6.4,
          opacity: 0.9,
          taper: 0.28,
          thinness: 0.28,
          streamline: 0.02,
          smoothing: 0.03,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'sharpGraphitePoint',
            grainTextureId: 'fineToothSketchbook',
            spacing: 0.058,
            roundness: 0.88,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.74,
            minSize: 0.32,
            pressureSize: 0.66,
            pressureOpacity: 0.6,
            tiltSize: 0.78,
            tiltAngle: 0.72,
            grainDepth: 0.74,
            grainContrast: 1.46,
            toothSoftness: 0.26,
            grainScale: 0.82,
          },
        },
      },
    ],
  },

  /* ─── 2. Charcoal & Pastel ─── */
  {
    id: 'pastel',
    presets: [
      {
        id: 'classic-charcoal',
        tool: 'charcoal',
        family: 'pastel',
        label: 'Vine Charcoal',
        desc: 'Craggy fractured vine charcoal stick with smoky dusty edges',
        stampStyle: 'classic',
        glyph: 'scallopedCircle',
        overrides: {
          size: 34,
          opacity: 0.82,
          taper: 0.22,
          thinness: 0.2,
          streamline: 0,
          smoothing: 0.02,
          scatterRandomness: 0.06,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'charcoalChunk',
            grainTextureId: 'laidCharcoalPaper',
            spacing: 0.068,
            roundness: 0.88,
            hardness: 0.56,
            minSize: 0.4,
            pressureSize: 0.6,
            pressureOpacity: 0.66,
            tiltSize: 0.94,
            grainDepth: 0.62,
            grainContrast: 1.42,
            toothSoftness: 0.38,
            angleJitter: 0.55,
            sizeJitter: 0.14,
            velocityToDryBreak: 0.38,
          },
        },
      },
      {
        id: 'classic-soft-pastel',
        tool: 'pastel',
        family: 'pastel',
        label: 'Soft Pastel',
        desc: 'Broad pillowed chalk pastel wedge with velvety powdery crumble',
        stampStyle: 'classic',
        glyph: 'largeCircle',
        previewShape: 'fade',
        overrides: {
          size: 42,
          opacity: 0.8,
          taper: 0.16,
          thinness: 0.16,
          streamline: 0.04,
          smoothing: 0.06,
          scatterRandomness: 0.04,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'softPastelBlock',
            grainTextureId: 'roughCottonRag',
            spacing: 0.065,
            roundness: 0.96,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.44,
            minSize: 0.48,
            pressureSize: 0.52,
            pressureOpacity: 0.68,
            tiltSize: 0.96,
            grainDepth: 0.54,
            grainContrast: 1.34,
            angleJitter: 0.14,
          },
        },
      },
      {
        id: 'classic-oil-pastel',
        tool: 'pastel',
        family: 'pastel',
        label: 'Oil Pastel',
        desc: 'Chunky ridged waxy pastel stub with thick impasto clumps and canvas skips',
        stampStyle: 'classic',
        glyph: 'octagon',
        overrides: {
          size: 32,
          opacity: 0.96,
          taper: 0.1,
          thinness: 0.12,
          streamline: 0.03,
          smoothing: 0.05,
          scatterRandomness: 0.03,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0.12,
          shader: {
            enabled: true,
            proceduralTipId: 'oilPastelStub',
            grainTextureId: 'stretchedCanvasWeave',
            spacing: 0.062,
            roundness: 0.9,
            hardness: 0.82,
            minSize: 0.58,
            pressureSize: 0.42,
            pressureOpacity: 0.3,
            tiltSize: 0.72,
            angleJitter: 0.28,
            grainDepth: 0.44,
            grainContrast: 1.42,
            velocityToDryBreak: 0.55,
          },
        },
      },
      {
        id: 'classic-conte-crayon',
        tool: 'pastel',
        family: 'pastel',
        label: 'Conté Crayon',
        desc: 'Square-cut mineral chalk bar with chipped edges for angular hatching',
        stampStyle: 'classic',
        glyph: 'chamferSquare',
        previewShape: 'flatChisel',
        overrides: {
          size: 26,
          opacity: 0.88,
          taper: 0.12,
          thinness: 0.14,
          streamline: 0.04,
          smoothing: 0.06,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'conteBar',
            grainTextureId: 'laidCharcoalPaper',
            spacing: 0.055,
            roundness: 0.92,
            angle: -28,
            nibAngleMode: 'fixedAngle',
            followStrokeAngle: false,
            hardness: 0.78,
            minSize: 0.52,
            pressureSize: 0.48,
            pressureOpacity: 0.56,
            tiltSize: 0.8,
            grainDepth: 0.48,
            grainContrast: 1.34,
          },
        },
      },
    ],
  },

  /* ─── 3. Inking ─── */
  {
    id: 'ink',
    presets: [
      {
        id: 'classic-fineliner',
        tool: 'pen',
        family: 'ink',
        label: 'Fineliner',
        desc: 'Clean uniform technical pen for razor-crisp outlines',
        stampStyle: 'fine',
        glyph: 'filledDot',
        overrides: {
          size: 4,
          opacity: 1,
          taper: 0,
          thinness: 0,
          streamline: 0.5,
          smoothing: 0.48,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'crispInkNib',
            spacing: 0.035,
            roundness: 1,
            hardness: 0.96,
            minSize: 0.92,
            pressureSize: 0.08,
            pressureOpacity: 0,
            grainDepth: 0,
          },
        },
      },
      {
        id: 'classic-dip-pen',
        tool: 'ink',
        family: 'ink',
        label: 'Dip Pen',
        desc: 'Expressive high-taper comic nib with silky pressure curves',
        stampStyle: 'classic',
        glyph: 'taperedDrop',
        previewShape: 'doubleTaper',
        overrides: {
          size: 12,
          opacity: 1,
          taper: 0.72,
          thinness: 0.78,
          streamline: 0.48,
          smoothing: 0.48,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'crispInkNib',
            spacing: 0.028,
            roundness: 0.98,
            hardness: 0.95,
            minSize: 0.08,
            pressureSize: 0.92,
            pressureOpacity: 0.02,
            pressureCurveGamma: 1.28,
            grainDepth: 0,
          },
        },
      },
      {
        id: 'classic-brush-pen',
        tool: 'ink',
        family: 'ink',
        label: 'Brush Pen',
        desc: 'Pointed sable ink brush tuft with sweeping tapered flicks and trailing wisps',
        stampStyle: 'classic',
        glyph: 'wideDrop',
        previewShape: 'doubleTaper',
        overrides: {
          size: 26,
          opacity: 1,
          taper: 0.84,
          thinness: 0.84,
          streamline: 0.54,
          smoothing: 0.52,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0.15,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'sableBrushPen',
            spacing: 0.032,
            roundness: 0.94,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.92,
            minSize: 0.06,
            pressureSize: 0.96,
            pressureOpacity: 0.06,
            pressureCurveGamma: 1.38,
            velocityToDryBreak: 0.24,
            grainDepth: 0,
          },
        },
      },
      {
        id: 'classic-calligraphy',
        tool: 'ink',
        family: 'ink',
        label: 'Calligraphy Nib',
        desc: 'Razor-beveled fixed-angle italic blade for dramatic thick-and-thin lettering',
        stampStyle: 'classic',
        glyph: 'broadChisel',
        previewShape: 'flatChisel',
        overrides: {
          size: 24,
          opacity: 1,
          taper: 0.34,
          thinness: 0.32,
          streamline: 0.46,
          smoothing: 0.46,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'chiselCalligraphy',
            spacing: 0.024,
            roundness: 0.88,
            angle: -38,
            nibAngleMode: 'fixedAngle',
            followStrokeAngle: false,
            hardness: 0.96,
            minSize: 0.56,
            pressureSize: 0.44,
            pressureOpacity: 0.04,
            grainDepth: 0,
          },
        },
      },
    ],
  },

  /* ─── 4. Markers ─── */
  {
    id: 'marker',
    presets: [
      {
        id: 'classic-marker',
        tool: 'marker',
        family: 'marker',
        label: 'Chisel Marker',
        desc: 'Angled translucent alcohol chisel felt tip with crisp beveled stroke ends',
        stampStyle: 'classic',
        glyph: 'broadChisel',
        previewShape: 'flatChisel',
        overrides: {
          size: 36,
          opacity: 0.66,
          taper: 0.04,
          thinness: 0.05,
          streamline: 0.3,
          smoothing: 0.32,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'chiselMarker',
            grainTextureId: 'fineToothSketchbook',
            spacing: 0.036,
            roundness: 0.94,
            angle: -34,
            nibAngleMode: 'fixedAngle',
            followStrokeAngle: false,
            hardness: 0.92,
            minSize: 0.88,
            pressureSize: 0.1,
            pressureOpacity: 0.08,
            grainDepth: 0.08,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-bullet-marker',
        tool: 'marker',
        family: 'marker',
        label: 'Bullet Marker',
        desc: 'Juicy dome-cut felt nib with subtle ink-rich rim for comic fills',
        stampStyle: 'classic',
        glyph: 'mediumCircle',
        overrides: {
          size: 24,
          opacity: 0.78,
          taper: 0.06,
          thinness: 0.08,
          streamline: 0.28,
          smoothing: 0.3,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'bulletFeltTip',
            grainTextureId: 'fineToothSketchbook',
            spacing: 0.042,
            roundness: 0.94,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.86,
            minSize: 0.8,
            pressureSize: 0.2,
            pressureOpacity: 0.12,
            grainDepth: 0.07,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-highlighter',
        tool: 'marker',
        family: 'marker',
        label: 'Highlighter',
        desc: 'Extra-wide razor-flat translucent chisel bar for crisp color blocking',
        stampStyle: 'classic',
        glyph: 'smallChisel',
        previewShape: 'flatChisel',
        overrides: {
          size: 58,
          opacity: 0.34,
          taper: 0,
          thinness: 0,
          streamline: 0.38,
          smoothing: 0.38,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'chiselCalligraphy',
            spacing: 0.04,
            roundness: 0.88,
            angle: -16,
            nibAngleMode: 'fixedAngle',
            followStrokeAngle: false,
            hardness: 0.94,
            minSize: 0.95,
            pressureSize: 0.04,
            pressureOpacity: 0.04,
            grainDepth: 0,
            strokeGlazeMode: true,
          },
        },
      },
    ],
  },

  /* ─── 5. Painting ─── */
  {
    id: 'acrylic',
    presets: [
      {
        id: 'classic-round',
        tool: 'brush',
        family: 'acrylic',
        label: 'Round Brush',
        desc: 'Loaded studio painterly round with subtle flared bristle edges and taper',
        stampStyle: 'classic',
        glyph: 'largeCircle',
        previewShape: 'doubleTaper',
        overrides: {
          size: 30,
          opacity: 0.96,
          taper: 0.44,
          thinness: 0.38,
          streamline: 0.3,
          smoothing: 0.34,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0.18,
          wetness: 0.22,
          shader: {
            enabled: true,
            proceduralTipId: 'roundPainterly',
            spacing: 0.042,
            roundness: 0.96,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.8,
            minSize: 0.22,
            pressureSize: 0.78,
            pressureOpacity: 0.26,
            angleJitter: 0.12,
            grainDepth: 0,
          },
        },
      },
      {
        id: 'classic-acrylic',
        tool: 'acrylic',
        family: 'acrylic',
        label: 'Flat Acrylic',
        desc: 'Wide hog-bristle flat rake pulling crisp parallel bristle tracks across linen',
        stampStyle: 'classic',
        glyph: 'squareBox',
        previewShape: 'flatChisel',
        overrides: {
          size: 44,
          opacity: 0.98,
          taper: 0.12,
          thinness: 0.12,
          streamline: 0.24,
          smoothing: 0.28,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0.5,
          wetness: 0.24,
          mixSpeed: 0.3,
          shader: {
            enabled: true,
            proceduralTipId: 'flatBristle',
            grainTextureId: 'stretchedCanvasWeave',
            spacing: 0.044,
            roundness: 1,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.88,
            minSize: 0.58,
            pressureSize: 0.42,
            pressureOpacity: 0.16,
            grainDepth: 0.3,
            grainContrast: 1.4,
            impastoDepth: 0.36,
          },
        },
      },
      {
        id: 'classic-oil',
        tool: 'oil',
        family: 'acrylic',
        label: 'Oil Filbert',
        desc: 'Domed cat’s-tongue natural-hair filbert with creamy Kubelka-Munk pickup and impasto ridges',
        stampStyle: 'classic',
        glyph: 'leafEye',
        overrides: {
          size: 44,
          opacity: 0.95,
          taper: 0.18,
          thinness: 0.16,
          streamline: 0.32,
          smoothing: 0.36,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0.46,
          wetness: 0.74,
          mixSpeed: 0.58,
          pigmentMixing: true,
          shader: {
            enabled: true,
            proceduralTipId: 'filbertBristle',
            grainTextureId: 'stretchedCanvasWeave',
            spacing: 0.048,
            roundness: 0.96,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.82,
            minSize: 0.46,
            pressureSize: 0.54,
            pressureOpacity: 0.22,
            grainDepth: 0.28,
            grainContrast: 1.34,
            impastoDepth: 0.56,
          },
        },
      },
      {
        id: 'classic-oil-impasto',
        tool: 'oil',
        family: 'acrylic',
        label: 'Impasto Bristle',
        desc: 'Heavy hog-bristle flat loaded with thick sculptural oil paint, bristle streaks, and 3D ridges',
        stampStyle: 'classic',
        glyph: 'squareBox',
        previewShape: 'flatChisel',
        overrides: {
          size: 52,
          opacity: 0.98,
          taper: 0.14,
          thinness: 0.12,
          streamline: 0.24,
          smoothing: 0.28,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0.64,
          wetness: 0.78,
          mixSpeed: 0.64,
          pigmentMixing: true,
          shader: {
            enabled: true,
            proceduralTipId: 'flatBristle',
            grainTextureId: 'stretchedCanvasWeave',
            spacing: 0.044,
            roundness: 0.98,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.88,
            minSize: 0.52,
            pressureSize: 0.48,
            pressureOpacity: 0.16,
            grainDepth: 0.34,
            grainContrast: 1.42,
            impastoDepth: 0.84,
          },
        },
      },
      {
        id: 'classic-oil-glaze',
        tool: 'oil',
        family: 'acrylic',
        label: 'Oil Glaze',
        desc: 'Translucent linseed-oil glazing and scumbling filbert for luminous color shifts over underpainting',
        stampStyle: 'classic',
        glyph: 'leafEye',
        overrides: {
          size: 56,
          opacity: 0.44,
          taper: 0.22,
          thinness: 0.18,
          streamline: 0.34,
          smoothing: 0.38,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0.32,
          wetness: 0.58,
          mixSpeed: 0.34,
          pigmentMixing: true,
          shader: {
            enabled: true,
            proceduralTipId: 'filbertBristle',
            grainTextureId: 'stretchedCanvasWeave',
            spacing: 0.048,
            roundness: 0.94,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.62,
            minSize: 0.42,
            pressureSize: 0.56,
            pressureOpacity: 0.38,
            grainDepth: 0.22,
            grainContrast: 1.24,
            impastoDepth: 0.12,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-dry-brush',
        tool: 'acrylic',
        family: 'acrylic',
        label: 'Dry Brush',
        desc: 'Splayed frayed bristle rake carving dramatic broken dry-brush streaks',
        stampStyle: 'classic',
        glyph: 'diagonalHatch',
        overrides: {
          size: 48,
          opacity: 0.92,
          taper: 0.18,
          thinness: 0.22,
          streamline: 0.02,
          smoothing: 0.04,
          scatterRandomness: 0.02,
          colorRandomness: 0,
          bristleSpread: 0.68,
          wetness: 0.04,
          shader: {
            enabled: true,
            proceduralTipId: 'dryBristleRake',
            grainTextureId: 'roughCottonRag',
            spacing: 0.052,
            roundness: 1,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.9,
            minSize: 0.48,
            pressureSize: 0.52,
            pressureOpacity: 0.42,
            grainDepth: 0.52,
            grainContrast: 1.42,
            velocityToDryBreak: 0.7,
            dilutionFade: 0.26,
          },
        },
      },
      {
        id: 'classic-palette-knife',
        tool: 'acrylic',
        family: 'acrylic',
        label: 'Palette Knife',
        desc: 'Razor-edged beveled steel trowel blade with crisp impasto ridges and scrapes',
        stampStyle: 'classic',
        glyph: 'wedgeTriangle',
        previewShape: 'flatChisel',
        overrides: {
          size: 52,
          opacity: 0.98,
          taper: 0.06,
          thinness: 0.1,
          streamline: 0.06,
          smoothing: 0.08,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0.06,
          wetness: 0.36,
          mixSpeed: 0.44,
          pigmentMixing: true,
          shader: {
            enabled: true,
            proceduralTipId: 'paletteKnifeBlade',
            grainTextureId: 'stretchedCanvasWeave',
            spacing: 0.032,
            roundness: 1,
            angle: 14,
            nibAngleMode: 'followStroke',
            followStrokeAngle: true,
            hardness: 0.95,
            minSize: 0.72,
            pressureSize: 0.3,
            pressureOpacity: 0.14,
            grainDepth: 0.26,
            grainContrast: 1.32,
            velocityToDryBreak: 0.42,
            impastoDepth: 0.72,
          },
        },
      },
    ],
  },

  /* ─── 6. Watercolor ─── */
  {
    id: 'water',
    presets: [
      {
        id: 'classic-wc-clear-water',
        tool: 'water',
        family: 'water',
        label: 'Clear Water',
        desc: 'Pure clean water wash to pre-wet dry paper for seamless wet-on-wet blooms',
        stampStyle: 'classic',
        glyph: 'tallDroplet',
        previewShape: 'fade',
        overrides: {
          size: 72,
          opacity: 0.72,
          taper: 0.14,
          thinness: 0.14,
          streamline: 0.34,
          smoothing: 0.36,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0.96,
          mixSpeed: 0,
          pigmentMixing: false,
          shader: {
            enabled: true,
            clearWaterMode: true,
            proceduralTipId: 'wcSoftCloud',
            grainTextureId: 'coldPressWatercolor',
            spacing: 0.085,
            roundness: 0.96,
            hardness: 0.28,
            minSize: 0.44,
            pressureSize: 0.56,
            pressureOpacity: 0.45,
            angleJitter: 1.0,
            grainDepth: 0.24,
            grainContrast: 1.18,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-wc-water-lift',
        tool: 'water',
        family: 'water',
        label: 'Water Lift',
        desc: 'Thirsty damp sable brush that gently lifts pigment back toward white paper with soft organic edges',
        stampStyle: 'classic',
        glyph: 'tallDroplet',
        previewShape: 'fade',
        overrides: {
          size: 46,
          opacity: 0.68,
          taper: 0.22,
          thinness: 0.2,
          streamline: 0.34,
          smoothing: 0.36,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0.72,
          mixSpeed: 0,
          pigmentMixing: false,
          shader: {
            enabled: true,
            waterLiftMode: true,
            proceduralTipId: 'wcSoftCloud',
            grainTextureId: 'coldPressWatercolor',
            spacing: 0.08,
            roundness: 0.94,
            hardness: 0.34,
            minSize: 0.38,
            pressureSize: 0.62,
            pressureOpacity: 0.56,
            angleJitter: 0.95,
            grainDepth: 0.34,
            grainContrast: 1.24,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-watercolor',
        tool: 'water',
        family: 'water',
        label: 'Wet Wash',
        desc: 'Crisp controlled washes on dry paper that bloom & swirl softly into wet areas',
        stampStyle: 'classic',
        glyph: 'droplet',
        previewShape: 'fade',
        overrides: {
          size: 54,
          opacity: 0.58,
          taper: 0.18,
          thinness: 0.16,
          streamline: 0.32,
          smoothing: 0.36,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0.85,
          granulationDensity: 0.42,
          wetEdgeBleedRadius: 0.50,
          mixSpeed: 0.62,
          pigmentMixing: true,
          shader: {
            enabled: true,
            proceduralTipId: 'watercolorBloom',
            grainTextureId: 'coldPressWatercolor',
            spacing: 0.088,
            roundness: 0.92,
            hardness: 0.48,
            minSize: 0.38,
            pressureSize: 0.62,
            pressureOpacity: 0.52,
            angleJitter: 0.9,
            grainDepth: 0.40,
            grainContrast: 1.34,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-wc-bloom',
        tool: 'water',
        family: 'water',
        label: 'Soft Bloom',
        desc: 'Billowing wet-on-wet cauliflower watercolor bloom with feathered organic tendrils',
        stampStyle: 'classic',
        glyph: 'tallDroplet',
        previewShape: 'fade',
        overrides: {
          size: 78,
          opacity: 0.46,
          taper: 0.14,
          thinness: 0.14,
          streamline: 0.34,
          smoothing: 0.38,
          scatterRandomness: 0.05,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0.96,
          granulationDensity: 0.30,
          wetEdgeBleedRadius: 0.88,
          mixSpeed: 0.72,
          pigmentMixing: true,
          shader: {
            enabled: true,
            proceduralTipId: 'wcSoftCloud',
            grainTextureId: 'coldPressWatercolor',
            spacing: 0.098,
            roundness: 0.96,
            hardness: 0.16,
            minSize: 0.44,
            pressureSize: 0.56,
            pressureOpacity: 0.62,
            angleJitter: 1.0,
            grainDepth: 0.32,
            grainContrast: 1.24,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-wc-granulation',
        tool: 'water',
        family: 'water',
        label: 'Granulation',
        desc: 'Sedimentary mineral watercolor packed with flocculated pigment grains',
        stampStyle: 'classic',
        glyph: 'dottedCluster',
        previewShape: 'fade',
        overrides: {
          size: 48,
          opacity: 0.66,
          taper: 0.18,
          thinness: 0.18,
          streamline: 0.3,
          smoothing: 0.34,
          scatterRandomness: 0.03,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0.88,
          granulationDensity: 0.92,
          wetEdgeBleedRadius: 0.58,
          mixSpeed: 0.58,
          pigmentMixing: true,
          shader: {
            enabled: true,
            proceduralTipId: 'wcGranulationPuddle',
            grainTextureId: 'roughCottonRag',
            spacing: 0.082,
            roundness: 0.9,
            hardness: 0.40,
            minSize: 0.42,
            pressureSize: 0.58,
            pressureOpacity: 0.5,
            angleJitter: 0.95,
            grainDepth: 0.74,
            grainContrast: 1.56,
            toothSoftness: 0.30,
            strokeGlazeMode: true,
          },
        },
      },
      {
        id: 'classic-wc-liner',
        tool: 'water',
        family: 'water',
        label: 'Detail Liner',
        desc: 'Damp pointed sable brush for delicate botanical lines and washes',
        stampStyle: 'classic',
        glyph: 'wideDropRight',
        previewShape: 'doubleTaper',
        overrides: {
          size: 16,
          opacity: 0.86,
          taper: 0.54,
          thinness: 0.56,
          streamline: 0.46,
          smoothing: 0.46,
          scatterRandomness: 0,
          colorRandomness: 0,
          bristleSpread: 0,
          wetness: 0.38,
          granulationDensity: 0.18,
          wetEdgeBleedRadius: 0.14,
          mixSpeed: 0.32,
          pigmentMixing: true,
          shader: {
            enabled: true,
            proceduralTipId: 'crispInkNib',
            grainTextureId: 'coldPressWatercolor',
            spacing: 0.04,
            roundness: 0.96,
            hardness: 0.80,
            minSize: 0.24,
            pressureSize: 0.76,
            pressureOpacity: 0.24,
            grainDepth: 0.16,
            grainContrast: 1.18,
            toothSoftness: 0.48,
            strokeGlazeMode: true,
          },
        },
      },
    ],
  },

  /* ─── 7. Airbrush ─── */
  {
    id: 'airbrush',
    presets: [
      {
        id: 'classic-airbrush',
        tool: 'airbrush',
        family: 'airbrush',
        label: 'Soft Airbrush',
        desc: 'Silky feathered mist cone for seamless atmospheric gradients',
        stampStyle: 'classic',
        glyph: 'mediumCircle',
        previewShape: 'fade',
        overrides: {
          size: 86,
          opacity: 0.62,
          taper: 0.14,
          thinness: 0.14,
          streamline: 0.3,
          smoothing: 0.34,
          nozzleMode: 'cone',
          nozzleSpread: 0.55,
          scatterRandomness: 0,
          colorRandomness: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'softAirbrush',
            spacing: 0.08,
            roundness: 1,
            hardness: 0.08,
            minSize: 0.44,
            pressureSize: 0.52,
            pressureOpacity: 0.68,
            grainDepth: 0,
          },
        },
      },
      {
        id: 'classic-grain-spray',
        tool: 'airbrush',
        family: 'airbrush',
        label: 'Grain Spray',
        desc: 'Atomized fine-droplet spray nozzle adding authentic aerosol and film speckle',
        stampStyle: 'classic',
        glyph: 'stippleDots',
        previewShape: 'fade',
        overrides: {
          size: 76,
          opacity: 0.76,
          taper: 0.12,
          thinness: 0.12,
          streamline: 0.24,
          smoothing: 0.28,
          nozzleMode: 'cone',
          nozzleSpread: 0.65,
          scatterRandomness: 0.14,
          colorRandomness: 0,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'grainSprayCluster',
            grainTextureId: 'noiseSpeckleGrit',
            spacing: 0.12,
            roundness: 1,
            hardness: 0.34,
            minSize: 0.42,
            pressureSize: 0.52,
            pressureOpacity: 0.5,
            angleJitter: 1.0,
            sizeJitter: 0.24,
            grainDepth: 0.44,
            grainContrast: 1.36,
            grainScale: 1.15,
            toothSoftness: 0.42,
          },
        },
      },
      {
        id: 'classic-splatter',
        tool: 'airbrush',
        family: 'airbrush',
        label: 'Splatter',
        desc: 'Organic multi-droplet paint flicks and irregular flecks for raw media energy',
        stampStyle: 'classic',
        glyph: 'softStar',
        previewShape: 'stipple',
        overrides: {
          size: 46,
          opacity: 0.92,
          taper: 0,
          thinness: 0,
          streamline: 0,
          smoothing: 0.02,
          nozzleMode: 'cone',
          nozzleSpread: 0.9,
          scatterRandomness: 0.78,
          colorRandomness: 0.04,
          wetness: 0,
          shader: {
            enabled: true,
            proceduralTipId: 'splatterFlick',
            spacing: 0.56,
            roundness: 0.94,
            hardness: 0.92,
            minSize: 0.34,
            pressureSize: 0.66,
            pressureOpacity: 0.24,
            scatter: 0.82,
            sizeJitter: 0.85,
            opacityJitter: 0.32,
            angleJitter: 1.0,
            grainDepth: 0,
          },
        },
      },
    ],
  },
];

export const TAYASUI_STROKE_PRESETS: Record<string, TayasuiStrokePreset[]> = (() => {
  const grouped: Record<string, TayasuiStrokePreset[]> = {};
  for (const fam of SKETCHES_STROKE_FAMILIES) {
    for (const preset of fam.presets) {
      if (!grouped[preset.tool]) grouped[preset.tool] = [];
      grouped[preset.tool].push(preset);
    }
  }
  return grouped;
})();

export interface VariantSizeRange {
  minSizePx: number;
  maxSizePx: number;
}

export const VARIANT_SIZE_RANGES: Record<string, VariantSizeRange> = {
  // Sketching & Fluffy Pencils
  'classic-pencil-fluffy': { minSizePx: 2, maxSizePx: 150 },
  'classic-pencil-fluffy-color': { minSizePx: 2.5, maxSizePx: 180 },
  'classic-pencil-fluffy-shader': { minSizePx: 6, maxSizePx: 240 },
  'classic-pencil-2h': { minSizePx: 0.8, maxSizePx: 64 },
  'classic-pencil': { minSizePx: 1, maxSizePx: 84 },
  'classic-pencil-b': { minSizePx: 1.2, maxSizePx: 92 },
  'classic-pencil-2b-lead': { minSizePx: 1.4, maxSizePx: 100 },
  'classic-pencil-4b': { minSizePx: 1.8, maxSizePx: 115 },
  'classic-pencil-2b': { minSizePx: 1.5, maxSizePx: 105 },
  'classic-pencil-6b': { minSizePx: 3, maxSizePx: 130 },
  'classic-pencil-velvet-8b': { minSizePx: 4, maxSizePx: 170 },
  'classic-pencil-flat-shader': { minSizePx: 4, maxSizePx: 160 },
  'classic-pencil-tooth-shader': { minSizePx: 6, maxSizePx: 200 },
  'classic-technical-lead': { minSizePx: 0.6, maxSizePx: 28 },
  'classic-sketch-charcoal': { minSizePx: 3, maxSizePx: 120 },
  // Charcoal & Pastel
  'classic-charcoal': { minSizePx: 4, maxSizePx: 160 },
  'classic-soft-pastel': { minSizePx: 6, maxSizePx: 200 },
  'classic-oil-pastel': { minSizePx: 6, maxSizePx: 160 },
  'classic-conte-crayon': { minSizePx: 4, maxSizePx: 140 },
  // Inking
  'classic-fineliner': { minSizePx: 0.8, maxSizePx: 36 },
  'classic-dip-pen': { minSizePx: 1.2, maxSizePx: 84 },
  'classic-brush-pen': { minSizePx: 2, maxSizePx: 120 },
  'classic-calligraphy': { minSizePx: 2, maxSizePx: 110 },
  // Markers
  'classic-marker': { minSizePx: 6, maxSizePx: 160 },
  'classic-bullet-marker': { minSizePx: 3, maxSizePx: 120 },
  'classic-highlighter': { minSizePx: 12, maxSizePx: 240 },
  // Painting
  'classic-round': { minSizePx: 2, maxSizePx: 180 },
  'classic-acrylic': { minSizePx: 6, maxSizePx: 240 },
  'classic-oil': { minSizePx: 6, maxSizePx: 240 },
  'classic-oil-impasto': { minSizePx: 8, maxSizePx: 260 },
  'classic-oil-glaze': { minSizePx: 10, maxSizePx: 280 },
  'classic-dry-brush': { minSizePx: 8, maxSizePx: 260 },
  'classic-palette-knife': { minSizePx: 8, maxSizePx: 240 },
  // Watercolor
  'classic-wc-clear-water': { minSizePx: 14, maxSizePx: 420 },
  'classic-watercolor': { minSizePx: 8, maxSizePx: 320 },
  'classic-wc-bloom': { minSizePx: 14, maxSizePx: 380 },
  'classic-wc-granulation': { minSizePx: 8, maxSizePx: 300 },
  'classic-wc-liner': { minSizePx: 2, maxSizePx: 96 },
  // Airbrush
  'classic-airbrush': { minSizePx: 10, maxSizePx: 420 },
  'classic-grain-spray': { minSizePx: 12, maxSizePx: 380 },
  'classic-splatter': { minSizePx: 4, maxSizePx: 140 },
  // Blend modes
  'blend:smudge': { minSizePx: 10, maxSizePx: 180 },
  'blend:soften': { minSizePx: 10, maxSizePx: 180 },
  'blend:watercolor': { minSizePx: 10, maxSizePx: 180 },
  'blend:stipple': { minSizePx: 8, maxSizePx: 180 },
  'blend:grain': { minSizePx: 8, maxSizePx: 240 },
};

export function geometricDefaultSize(min: number, max: number): number {
  const safeMin = Math.max(0.5, min);
  const safeMax = Math.max(safeMin, max);
  const geo = Math.sqrt(safeMin * safeMax);
  return geo < 10 ? Math.round(geo * 10) / 10 : Math.round(geo);
}

export function sliderToBrushSize(t: number, min: number, max: number): number {
  const c = Math.max(0, Math.min(1, t));
  const safeMin = Math.max(0.5, min);
  const safeMax = Math.max(safeMin, max);
  const raw =
    safeMax / safeMin >= 8
      ? safeMin * Math.pow(safeMax / safeMin, c)
      : safeMin + c * (safeMax - safeMin);
  if (raw < 10) {
    return Math.max(safeMin, Math.min(safeMax, Math.round(raw * 10) / 10));
  }
  return Math.max(safeMin, Math.min(safeMax, Math.round(raw)));
}

export function brushSizeToSlider(size: number, min: number, max: number): number {
  const safeMin = Math.max(0.5, min);
  const safeMax = Math.max(safeMin, max);
  if (safeMax <= safeMin) return 0;
  const clamped = Math.max(safeMin, Math.min(safeMax, size));
  if (safeMax / safeMin >= 8) {
    return Math.max(0, Math.min(1, Math.log(clamped / safeMin) / Math.log(safeMax / safeMin)));
  }
  return Math.max(0, Math.min(1, (clamped - safeMin) / (safeMax - safeMin)));
}

export function getVariantSizeRange(variantKey: string | undefined): VariantSizeRange | null {
  if (!variantKey) return null;
  return VARIANT_SIZE_RANGES[variantKey] ?? null;
}

export function materializeTayasuiStrokeSettings(
  preset: TayasuiStrokePreset,
  base: ToolSettings
): ToolSettings {
  const { shader, ...rest } = preset.overrides;
  const range = VARIANT_SIZE_RANGES[preset.id];
  return {
    ...base,
    ...rest,
    ...(range ? { minSizePx: range.minSizePx, maxSizePx: range.maxSizePx } : {}),
    stampStyle: preset.stampStyle,
    shaderParams: {
      ...DEFAULT_BRUSH_SHADER_PARAMS,
      ...(shader ?? {}),
      enabled: shader?.enabled ?? true,
    },
  };
}

/* ═══ SECTION 3: CLASSIC DEFAULT BRUSH LIBRARY ═══ */

export const DEFAULT_STUDIO_LIBRARY_ID = 'lib-classic-essentials-v9';

export function buildStudioBrushLibrary(
  defaultToolSettings: Record<ToolType, ToolSettings>
): BrushLibraryCollection {
  const customBrushes: Record<string, CustomBrushPreset> = {};
  const sets: BrushSetCollection[] = [];

  for (let idx = 0; idx < CLASSIC_SET_META.length; idx++) {
    const meta = CLASSIC_SET_META[idx];
    const fam = SKETCHES_STROKE_FAMILIES[idx];
    if (!fam) continue;
    const brushIds: string[] = [];
    for (const preset of fam.presets) {
      const base = defaultToolSettings[preset.tool] ?? defaultToolSettings.brush;
      const settings = materializeTayasuiStrokeSettings(preset, base);
      customBrushes[preset.id] = {
        id: preset.id,
        name: preset.label,
        baseTool: preset.tool,
        settings: {
          ...settings,
          multiColors: [...settings.multiColors],
        },
        createdAt: 1,
        sourceKind: 'builtin',
      };
      brushIds.push(preset.id);
    }
    sets.push({
      id: meta.id,
      name: meta.name,
      subtitle: meta.subtitle,
      icon: meta.icon,
      isDefault: true,
      brushIds,
    });
  }

  return {
    id: DEFAULT_STUDIO_LIBRARY_ID,
    name: 'Classic Brushes',
    isDefault: true,
    sets,
    customBrushes,
    createdAt: 1,
  };
}

export function buildDefaultBrushLibraries(
  defaultToolSettings: Record<ToolType, ToolSettings>
): BrushLibraryCollection[] {
  return [buildStudioBrushLibrary(defaultToolSettings)];
}
