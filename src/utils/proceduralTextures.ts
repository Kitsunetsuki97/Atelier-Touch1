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
  | 'flatBristle'
  | 'filbertBristle'
  | 'fanBrush'
  | 'dryGouacheDrag'
  | 'charcoalChunk'
  | 'graphitePencilCore'
  | 'watercolorBloom'
  | 'inkSplatterSpray'
  | 'stippleGrainCluster'
  | 'softCloudPuff'
  | 'foliageLeafCluster'
  | 'grassFurTufts'
  | 'halftoneScreenDot'
  | 'hatchingStamp';

export type SeamlessGrainId =
  | 'coldPressWatercolor'
  | 'roughCottonRag'
  | 'stretchedCanvasWeave'
  | 'fineToothSketchbook'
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
  { id: 'softAirbrush', label: 'Soft Airbrush' },
  { id: 'crispInkNib', label: 'Crisp Ink Nib' },
  { id: 'chiselCalligraphy', label: 'Chisel Calligraphy' },
  { id: 'chiselMarker', label: 'Chisel Marker' },
  { id: 'flatBristle', label: 'Flat Bristle' },
  { id: 'filbertBristle', label: 'Filbert Bristle' },
  { id: 'fanBrush', label: 'Fan Brush' },
  { id: 'dryGouacheDrag', label: 'Dry Gouache Drag' },
  { id: 'charcoalChunk', label: 'Charcoal Chunk' },
  { id: 'graphitePencilCore', label: 'Graphite Core' },
  { id: 'watercolorBloom', label: 'Watercolor Bloom' },
  { id: 'inkSplatterSpray', label: 'Ink Splatter' },
  { id: 'stippleGrainCluster', label: 'Stipple Cluster' },
  { id: 'softCloudPuff', label: 'Cloud Puff' },
  { id: 'foliageLeafCluster', label: 'Leaf Cluster' },
  { id: 'grassFurTufts', label: 'Grass & Fur Tufts' },
  { id: 'halftoneScreenDot', label: 'Halftone Dots' },
  { id: 'hatchingStamp', label: 'Hatching Stamp' },
];

export const SEAMLESS_GRAIN_CATALOG: SeamlessGrainMeta[] = [
  { id: 'coldPressWatercolor', label: 'Cold-Press Paper' },
  { id: 'roughCottonRag', label: 'Rough Cotton Rag' },
  { id: 'stretchedCanvasWeave', label: 'Canvas Weave' },
  { id: 'fineToothSketchbook', label: 'Fine-Tooth Sketch' },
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
  let minDist = 10;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const jx = hashGrid2D(cx, cy, cells, seed);
      const jy = hashGrid2D(cx, cy, cells, seed + 7919);
      const px = cx + jx;
      const py = cy + jy;
      const dist = Math.hypot(px - gx, py - gy);
      if (dist < minDist) minDist = dist;
    }
  }
  return clamp01(minDist);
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

/* ─── 17 Procedural Brush Tip Generators (512×512 Alpha Maps) ─── */

function synthesizeTipCanvas(tipId: ProceduralTipId, size: number): HTMLCanvasElement {
  const c = createOffscreenCanvas(size);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return c;

  const seed = hashStringSeed(`tip:${tipId}`);
  const rng = createSeededRng(seed);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const rMax = size * 0.44;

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
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const rough = (periodicFbm(u, v, 14, 3, seed) - 0.5) * 0.045;
        const d = Math.hypot(nx, ny) + rough;
        const edge = (0.86 - d) / 0.035;
        return smoothstep(clamp01(edge));
      });
      break;
    }

    case 'chiselCalligraphy': {
      const cosA = Math.cos(0.58);
      const sinA = Math.sin(0.58);
      finalizeAlphaFromMask(ctx, size, (nx, ny) => {
        const rx = nx * cosA - ny * sinA;
        const ry = nx * sinA + ny * cosA;
        const d = Math.hypot(rx / 0.88, ry / 0.28);
        return smoothstep(clamp01((1 - d) / 0.06));
      });
      break;
    }

    case 'chiselMarker': {
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      const rw = size * 0.84;
      const rh = size * 0.84;
      const rx = (size - rw) * 0.5;
      const ry = (size - rh) * 0.5;
      const rad = size * 0.14;
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(rx, ry, rw, rh, rad);
      } else {
        ctx.moveTo(rx + rad, ry);
        ctx.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
        ctx.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
        ctx.arcTo(rx, ry + rh, rx, ry, rad);
        ctx.arcTo(rx, ry, rx + rw, ry, rad);
        ctx.closePath();
      }
      ctx.fill();
      break;
    }

    case 'flatBristle': {
      ctx.clearRect(0, 0, size, size);
      const count = 46;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const y = cy + (t - 0.5) * size * 0.58 + (rng() - 0.5) * (size * 0.015);
        const len = size * (0.62 + rng() * 0.22);
        const thick = size * (0.01 + rng() * 0.014);
        const xOff = (rng() - 0.5) * size * 0.08;
        const alpha = 0.58 + rng() * 0.42;
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.roundRect(cx - len * 0.5 + xOff, y - thick * 0.5, len, thick, thick * 0.5);
        ctx.fill();
      }
      // Subtle gap breaks for dry separation
      ctx.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 65; i++) {
        const gx = cx + (rng() - 0.5) * size * 0.78;
        const gy = cy + (rng() - 0.5) * size * 0.58;
        ctx.fillStyle = `rgba(0,0,0,${(0.2 + rng() * 0.55).toFixed(3)})`;
        ctx.fillRect(gx, gy, size * (0.01 + rng() * 0.04), size * 0.008);
      }
      ctx.globalCompositeOperation = 'source-over';
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'filbertBristle': {
      ctx.clearRect(0, 0, size, size);
      const strands = 54;
      for (let i = 0; i < strands; i++) {
        const u = (i / (strands - 1)) * 2 - 1;
        const env = Math.sqrt(Math.max(0, 1 - u * u * 0.92));
        const y = cy + u * size * 0.36;
        const len = size * (0.28 + env * 0.54 + (rng() - 0.5) * 0.08);
        const h = size * (0.011 + rng() * 0.015);
        const alpha = (0.45 + 0.55 * env) * (0.65 + rng() * 0.35);
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(cx + (rng() - 0.5) * size * 0.05, y, len * 0.5, h * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'fanBrush': {
      ctx.clearRect(0, 0, size, size);
      const rays = 56;
      const spread = 1.65;
      for (let i = 0; i < rays; i++) {
        const t = i / (rays - 1);
        const ang = -Math.PI * 0.5 + (t - 0.5) * spread + (rng() - 0.5) * 0.04;
        const rInner = size * 0.14;
        const rOuter = size * (0.36 + Math.cos((t - 0.5) * Math.PI) * 0.08 + (rng() - 0.5) * 0.08);
        ctx.strokeStyle = `rgba(255,255,255,${(0.45 + rng() * 0.55).toFixed(3)})`;
        ctx.lineWidth = size * (0.008 + rng() * 0.012);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * rInner, cy + size * 0.24 + Math.sin(ang) * rInner);
        ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + size * 0.24 + Math.sin(ang) * rOuter);
        ctx.stroke();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'dryGouacheDrag': {
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const rx = nx / 0.88;
        const ry = ny / 0.56;
        const shape = smoothstep(clamp01((1 - Math.hypot(rx, ry)) / 0.18));
        if (shape <= 0) return 0;
        const bands = periodicFbm(u * 0.4, v * 5.2, 8, 4, seed + 17);
        const dryBreak = periodicFbm(u * 3.5, v * 1.4, 12, 3, seed + 91);
        const mask = clamp01((bands - 0.24) * 2.1) * clamp01((dryBreak - 0.18) * 1.9);
        return shape * mask;
      });
      break;
    }

    case 'charcoalChunk': {
      const verts = 9;
      const polyAngles: number[] = [];
      const polyRadii: number[] = [];
      for (let i = 0; i < verts; i++) {
        polyAngles.push((i / verts) * Math.PI * 2);
        polyRadii.push(0.68 + rng() * 0.22);
      }
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const ang = (Math.atan2(ny, nx) + Math.PI * 2) % (Math.PI * 2);
        const seg = (ang / (Math.PI * 2)) * verts;
        const i0 = Math.floor(seg) % verts;
        const i1 = (i0 + 1) % verts;
        const frac = seg - Math.floor(seg);
        const limitR = polyRadii[i0] + (polyRadii[i1] - polyRadii[i0]) * frac;
        const d = Math.hypot(nx, ny) / limitR;
        const edge = smoothstep(clamp01((1 - d) / 0.14));
        if (edge <= 0) return 0;
        const worley = 1 - periodicWorley(u, v, 14, seed);
        const fbm = periodicFbm(u, v, 10, 4, seed + 307);
        const speckle = clamp01((worley * 0.6 + fbm * 0.4 - 0.22) * 2.15);
        return edge * speckle;
      });
      break;
    }

    case 'graphitePencilCore': {
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const d = Math.hypot(nx / 0.88, ny / 0.44);
        const core = smoothstep(clamp01((1 - d) / 0.26));
        if (core <= 0) return 0;
        const aniso = periodicFbm(u * 2.2, v * 0.85, 16, 4, seed + 55);
        const grit = periodicValueNoise(u * 42, v * 42, 42, seed + 221);
        const tooth = clamp01(aniso * 0.72 + grit * 0.35 - 0.1);
        return core * tooth;
      });
      break;
    }

    case 'watercolorBloom': {
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const warp = (periodicFbm(u, v, 5, 4, seed) - 0.5) * 0.26;
        const d = Math.hypot(nx, ny) + warp;
        if (d > 0.94) return 0;
        const outerFade = smoothstep(clamp01((0.94 - d) / 0.12));
        // Soft inner wash with classic pigment pooling ring near perimeter
        const inner = 0.42 * smoothstep(clamp01((0.9 - d) / 0.5));
        const ring = Math.exp(-Math.pow((d - 0.76) / 0.11, 2)) * 0.68;
        const granulation = 0.82 + (periodicFbm(u, v, 14, 3, seed + 419) - 0.5) * 0.34;
        return outerFade * clamp01((inner + ring) * granulation);
      });
      break;
    }

    case 'inkSplatterSpray': {
      ctx.clearRect(0, 0, size, size);
      const count = 110;
      for (let i = 0; i < count; i++) {
        const ang = rng() * Math.PI * 2;
        const dist = Math.pow(rng(), 0.72) * rMax;
        const isHero = i < 6;
        const rad = isHero
          ? size * (0.045 + rng() * 0.055)
          : size * (0.006 + Math.pow(rng(), 2.2) * 0.032);
        const px = cx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist;
        ctx.fillStyle = `rgba(255,255,255,${(0.68 + rng() * 0.32).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(px, py, rad * (0.85 + rng() * 0.45), rad, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'stippleGrainCluster': {
      ctx.clearRect(0, 0, size, size);
      const dots = 260;
      for (let i = 0; i < dots; i++) {
        const ang = rng() * Math.PI * 2;
        const dist = Math.pow(rng(), 0.62) * rMax;
        const falloff = 1 - dist / rMax;
        const rad = size * (0.005 + rng() * 0.014 * (0.45 + falloff * 0.55));
        ctx.fillStyle = `rgba(255,255,255,${clamp01(0.45 + falloff * 0.55).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'softCloudPuff': {
      finalizeAlphaFromMask(ctx, size, (nx, ny, u, v) => {
        const d = Math.hypot(nx, ny) / 0.92;
        if (d >= 1) return 0;
        const env = Math.pow(1 - d * d, 1.55);
        const fbm = periodicFbm(u, v, 4, 5, seed + 88);
        return clamp01(env * Math.pow(fbm * 1.35, 1.2));
      });
      break;
    }

    case 'foliageLeafCluster': {
      ctx.clearRect(0, 0, size, size);
      const leaves = 11;
      for (let i = 0; i < leaves; i++) {
        const ring = i < 3 ? 0.14 : 0.31;
        const ang = (i / leaves) * Math.PI * 2 + (rng() - 0.5) * 0.35;
        const dist = ring * size * (0.75 + rng() * 0.45);
        const lx = cx + Math.cos(ang) * dist;
        const ly = cy + Math.sin(ang) * dist;
        const len = size * (0.14 + rng() * 0.07);
        const wid = len * (0.44 + rng() * 0.18);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang + (rng() - 0.5) * 0.55);
        ctx.fillStyle = `rgba(255,255,255,${(0.75 + rng() * 0.25).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(-len * 0.5, 0);
        ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
        ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
        ctx.fill();
        ctx.restore();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'grassFurTufts': {
      ctx.clearRect(0, 0, size, size);
      const blades = 22;
      for (let i = 0; i < blades; i++) {
        const bx = cx + (rng() - 0.5) * size * 0.58;
        const by = cy + size * (0.28 + (rng() - 0.5) * 0.08);
        const height = size * (0.34 + rng() * 0.32);
        const bend = (rng() - 0.5) * size * 0.24;
        const wBase = size * (0.018 + rng() * 0.02);
        ctx.fillStyle = `rgba(255,255,255,${(0.68 + rng() * 0.32).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(bx - wBase * 0.5, by);
        ctx.quadraticCurveTo(bx + bend * 0.45 - wBase * 0.25, by - height * 0.55, bx + bend, by - height);
        ctx.quadraticCurveTo(bx + bend * 0.45 + wBase * 0.25, by - height * 0.55, bx + wBase * 0.5, by);
        ctx.closePath();
        ctx.fill();
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'halftoneScreenDot': {
      ctx.clearRect(0, 0, size, size);
      const step = size / 11;
      for (let row = 0; row <= 12; row++) {
        const y = row * step;
        const shift = row % 2 === 0 ? 0 : step * 0.5;
        for (let col = 0; col <= 12; col++) {
          const x = col * step + shift;
          const d = Math.hypot((x - cx) / rMax, (y - cy) / rMax);
          if (d >= 1) continue;
          const rad = step * (0.38 * (1 - d * 0.55));
          ctx.fillStyle = 'rgba(255,255,255,1)';
          ctx.beginPath();
          ctx.arc(x, y, Math.max(1.5, rad), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      normalizeToWhiteAlpha(ctx, size);
      break;
    }

    case 'hatchingStamp': {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rMax, 0, Math.PI * 2);
      ctx.clip();
      const gap = size / 16;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineCap = 'round';
      for (let i = -size; i < size * 2; i += gap) {
        ctx.lineWidth = size * (0.011 + rng() * 0.008);
        ctx.beginPath();
        ctx.moveTo(i - size * 0.35, size);
        ctx.lineTo(i + size * 0.35, 0);
        ctx.stroke();
      }
      for (let i = -size; i < size * 2; i += gap * 2) {
        ctx.lineWidth = size * 0.009;
        ctx.strokeStyle = 'rgba(255,255,255,0.68)';
        ctx.beginPath();
        ctx.moveTo(i - size * 0.35, 0);
        ctx.lineTo(i + size * 0.35, size);
        ctx.stroke();
      }
      ctx.restore();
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
          const macro = periodicFbm(u, v, 8, 4, seed);
          const valleys = 1 - periodicWorley(u, v, 24, seed + 17);
          val = clamp01(macro * 0.62 + valleys * 0.38);
          break;
        }
        case 'roughCottonRag': {
          const hills = periodicFbm(u, v, 6, 5, seed + 29, 0.58);
          const pits = 1 - periodicWorley(u, v, 18, seed + 73);
          val = clamp01((hills * 0.5 + pits * 0.5 - 0.1) * 1.25);
          break;
        }
        case 'stretchedCanvasWeave': {
          const freq = 24;
          const warp = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * freq);
          const weft = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * freq);
          const checker = (Math.floor(u * freq) + Math.floor(v * freq)) % 2 === 0 ? 1 : 0;
          const weave = checker ? warp * 0.72 + weft * 0.28 : weft * 0.72 + warp * 0.28;
          const fiber = periodicFbm(u, v, 16, 3, seed + 109);
          val = clamp01(weave * 0.78 + fiber * 0.22);
          break;
        }
        case 'fineToothSketchbook': {
          const micro = periodicFbm(u, v, 28, 3, seed + 211);
          const grain = hashGrid2D(x, y, size, seed + 307);
          val = clamp01(0.32 + micro * 0.45 + grain * 0.23);
          break;
        }
        case 'laidCharcoalPaper': {
          const laidLines = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 48);
          const chainLines = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 6);
          const tooth = periodicFbm(u, v, 18, 3, seed + 409);
          val = clamp01(laidLines * 0.42 + chainLines * 0.16 + tooth * 0.42);
          break;
        }
        case 'noiseSpeckleGrit': {
          const grit = hashGrid2D(x, y, size, seed + 503);
          const clump = periodicFbm(u, v, 16, 2, seed + 601);
          val = clamp01(Math.pow(grit * 0.65 + clump * 0.35, 1.35));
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
