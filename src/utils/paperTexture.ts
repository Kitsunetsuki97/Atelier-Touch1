import { PaperTextureMode } from '../types/studio';

const tileCache = new Map<PaperTextureMode, HTMLCanvasElement>();
const patternCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<PaperTextureMode, CanvasPattern>
>();

function hash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise2d(x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2d(x0, y0);
  const b = hash2d(x1, y0);
  const c = hash2d(x0, y1);
  const d = hash2d(x1, y1);

  const top = a + (b - a) * u;
  const bot = c + (d - c) * u;
  return top + (bot - top) * v;
}

/**
 * Generates and caches a seamless 256×256 light-neutral texture tile designed
 * to composite cleanly via `multiply` on any light or mid-tone paper color,
 * and subtly via `soft-light` / `overlay` on dark papers.
 */
export function getPaperTextureTile(mode: PaperTextureMode): HTMLCanvasElement | null {
  if (mode === 'smooth') return null;
  const cached = tileCache.get(mode);
  if (cached) return cached;

  const size = 256;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const ctx = tile.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let lum = 248;

      if (mode === 'cold-press') {
        // Seamless multi-octave cold-press cotton-rag watercolor dimples + directional relief
        const coarse = valueNoise2d(x / 16, y / 16, size / 16);
        const medium = valueNoise2d(x / 8, y / 8, size / 8);
        const fine = valueNoise2d(x / 4, y / 4, size / 4);
        const micro = hash2d(x, y);
        const pit = coarse * 0.44 + medium * 0.32 + fine * 0.16 + micro * 0.08;

        const nextCoarse = valueNoise2d((x + 2) / 16, (y + 2) / 16, size / 16);
        const nextMedium = valueNoise2d((x + 1) / 8, (y + 1) / 8, size / 8);
        const nextFine = valueNoise2d((x + 1) / 4, (y + 1) / 4, size / 4);
        const nextPit = nextCoarse * 0.48 + nextMedium * 0.34 + nextFine * 0.18;
        const emboss = (pit - nextPit) * 44;
        lum = 236 + (pit - 0.5) * 32 + emboss;
      } else if (mode === 'sketch') {
        // Fine fibrous drawing pad tooth with subtle horizontal laid grain
        const fine = hash2d(x, y);
        const med = valueNoise2d(x / 4, y / 4, size / 4);
        const laid = Math.sin((y / size) * Math.PI * 64) * 3.5;
        const fiber = valueNoise2d(x / 18, y / 3, size / 3) * 10 - 5;
        lum = 239 + (med - 0.5) * 26 + (fine - 0.5) * 18 + laid + fiber;
      } else if (mode === 'canvas-weave') {
        // Crisp woven linen canvas threads (warp + weft)
        const period = 8;
        const wx = (x % period) / period;
        const wy = (y % period) / period;
        const warp = Math.sin(wx * Math.PI);
        const weft = Math.sin(wy * Math.PI);
        const checker = (Math.floor(x / period) + Math.floor(y / period)) % 2 === 0;
        const thread = checker ? warp * 0.72 + weft * 0.28 : weft * 0.72 + warp * 0.28;
        const slub = valueNoise2d(x / 12, y / 12, Math.round(size / 12)) * 12 - 6;
        const micro = (hash2d(x, y) - 0.5) * 10;
        lum = 224 + thread * 31 + slub + micro;
      }

      const v = Math.max(165, Math.min(255, Math.round(lum)));
      const idx = (y * size + x) * 4;
      data[idx] = v;
      data[idx + 1] = Math.max(162, v - 1);
      data[idx + 2] = Math.max(158, v - 3);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  tileCache.set(mode, tile);
  return tile;
}

function isDarkHex(bg: string): boolean {
  if (!bg.startsWith('#') || bg.length < 7) return false;
  const r = parseInt(bg.slice(1, 3), 16);
  const g = parseInt(bg.slice(3, 5), 16);
  const b = parseInt(bg.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 95;
}

/**
 * Draws the seamless paper texture tile across the target rectangle.
 * `strength` controls opacity (0..1); automatically picks `multiply` on light
 * paper and `soft-light` on dark paper so grain stays crisp without muddying darks.
 */
export function drawPaperTextureOverlay(
  ctx: CanvasRenderingContext2D,
  mode: PaperTextureMode,
  background: string,
  width: number,
  height: number,
  strength = 0.72,
  tileScale = 1
): void {
  if (mode === 'smooth' || background === 'transparent') return;
  const tile = getPaperTextureTile(mode);
  if (!tile) return;

  let ctxMap = patternCache.get(ctx);
  if (!ctxMap) {
    ctxMap = new Map<PaperTextureMode, CanvasPattern>();
    patternCache.set(ctx, ctxMap);
  }
  let pattern = ctxMap.get(mode);
  if (!pattern) {
    const created = ctx.createPattern(tile, 'repeat');
    if (!created) return;
    pattern = created;
    ctxMap.set(mode, pattern);
  }

  ctx.save();
  ctx.globalCompositeOperation = isDarkHex(background) ? 'soft-light' : 'multiply';
  ctx.globalAlpha = isDarkHex(background) ? Math.min(0.45, strength * 0.55) : strength;
  if (typeof DOMMatrix !== 'undefined' && pattern.setTransform) {
    pattern.setTransform(new DOMMatrix().scale(tileScale, tileScale));
  }
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}
