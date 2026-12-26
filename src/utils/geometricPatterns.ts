import { BrushStampStyle, ToolType } from '../types/studio';
import { clamp, hexToRgb } from './color';

function shiftTone(
  rgb: { r: number; g: number; b: number },
  delta: number
): { r: number; g: number; b: number } {
  return {
    r: clamp(Math.round(rgb.r + delta), 0, 255),
    g: clamp(Math.round(rgb.g + delta), 0, 255),
    b: clamp(Math.round(rgb.b + delta), 0, 255),
  };
}

function rgbStr(rgb: { r: number; g: number; b: number }): string {
  return `rgb(${rgb.r},${rgb.g},${rgb.b})`;
}

/**
 * Tools & stamp variants that paint as seamless, world-space geometric tiles.
 * Painting back-and-forth or at any brush size stays mathematically aligned
 * with crisp, size-appropriate cell proportions and zero overlap mud.
 */
export function isGeometricTileTool(
  tool: ToolType,
  stampStyle: BrushStampStyle
): boolean {
  if (
    tool === 'brick' ||
    tool === 'fabric' ||
    tool === 'gridPattern' ||
    tool === 'tileWork' ||
    tool === 'metalPlate' ||
    tool === 'quilt' ||
    tool === 'lace'
  ) {
    return true;
  }
  if (tool === 'fencing') return stampStyle === 'classic'; // Chain-Link Fence
  if (tool === 'halftone') return stampStyle !== 'textured'; // Polka Dots & Comic Screen
  if (tool === 'stripes') return stampStyle !== 'classic'; // Chevron Zigzag & Scallop Waves
  if (tool === 'hatch') return stampStyle !== 'textured'; // Crosshatch & Art Deco Fan
  return false;
}

/**
 * Tools & stamp variants that paint as geometrically locked continuous paths
 * (exact arc-length spacing & interlocking link/rail geometry at every size).
 */
export function isPathGeometricTool(
  tool: ToolType,
  stampStyle: BrushStampStyle
): boolean {
  if (tool === 'chains' || tool === 'rope') return true;
  if (tool === 'fencing' && (stampStyle === 'flat' || stampStyle === 'textured')) return true;
  if (tool === 'stripes' && stampStyle === 'classic') return true;
  return false;
}

/**
 * Harmonic bucketed tile pitch so geometric patterns stay crisp and appropriately
 * proportioned at EVERY brush size—from tiny 12px detail brushes and toolbox
 * previews up to 500px full-wall brushes—while remaining phase-locked across
 * nearby brush sizes.
 */
export function computeGeometricTilePitch(brushSize: number): number {
  if (brushSize <= 20) return 14;
  if (brushSize <= 38) return 20;
  if (brushSize <= 72) return 30;
  if (brushSize <= 125) return 42;
  if (brushSize <= 215) return 56;
  if (brushSize <= 345) return 70;
  return 86;
}

interface CachedTileEntry {
  canvas: HTMLCanvasElement;
  lastUsed: number;
}

const MAX_TILE_CACHE = 40;
let tileUseClock = 0;
const tileCanvasCache = new Map<string, CachedTileEntry>();
const patternByCtx = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern>>();

function evictOldestTileIfNeeded(): void {
  if (tileCanvasCache.size < MAX_TILE_CACHE) return;
  let oldestKey: string | null = null;
  let oldestTick = Infinity;
  for (const [k, v] of tileCanvasCache) {
    if (v.lastUsed < oldestTick) {
      oldestTick = v.lastUsed;
      oldestKey = k;
    }
  }
  if (oldestKey) {
    const entry = tileCanvasCache.get(oldestKey);
    if (entry) {
      entry.canvas.width = 0;
      entry.canvas.height = 0;
    }
    tileCanvasCache.delete(oldestKey);
  }
}

function buildGeometricTileCanvas(
  tool: ToolType,
  stampStyle: BrushStampStyle,
  colorHex: string,
  pitch: number
): HTMLCanvasElement {
  const rgb = hexToRgb(colorHex);
  const hi = shiftTone(rgb, 48);
  const bright = shiftTone(rgb, 88);
  const midHi = shiftTone(rgb, 24);
  const midDark = shiftTone(rgb, -24);
  const dark = shiftTone(rgb, -46);
  const deep = shiftTone(rgb, -72);

  const canvas = document.createElement('canvas');

  // Helper to initialize tile size & return 2D context
  const setup = (w: number, h: number): CanvasRenderingContext2D => {
    canvas.width = Math.max(8, Math.round(w));
    canvas.height = Math.max(8, Math.round(h));
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return ctx;
  };

  // =========================================================================
  // 1. FENCING: Chain-Link Wire Mesh (classic)
  // =========================================================================
  if (tool === 'fencing' && stampStyle === 'classic') {
    const S = pitch;
    const ctx = setup(S, S);
    const wireW = Math.max(1.5, S * 0.115);
    const hiW = Math.max(0.75, wireW * 0.36);

    const drawDiagonalStrand = (
      x0: number,
      y0: number,
      x1: number,
      y1: number
    ) => {
      // Dark underside groove
      ctx.strokeStyle = rgbStr(deep);
      ctx.lineWidth = wireW + Math.max(1, wireW * 0.45);
      ctx.lineCap = 'square';
      ctx.beginPath();
      ctx.moveTo(x0 + wireW * 0.18, y0 + wireW * 0.18);
      ctx.lineTo(x1 + wireW * 0.18, y1 + wireW * 0.18);
      ctx.stroke();

      // Main galvanized steel wire body
      ctx.strokeStyle = rgbStr(rgb);
      ctx.lineWidth = wireW;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      // Bright metallic ridge highlight
      ctx.strokeStyle = rgbStr(bright);
      ctx.lineWidth = hiW;
      ctx.beginPath();
      ctx.moveTo(x0 - wireW * 0.16, y0 - wireW * 0.16);
      ctx.lineTo(x1 - wireW * 0.16, y1 - wireW * 0.16);
      ctx.stroke();
    };

    // Draw +45° wires across tile (including wrapped corners)
    drawDiagonalStrand(-S * 0.25, -S * 0.25, S * 1.25, S * 1.25);
    // Draw -45° wires across tile
    drawDiagonalStrand(-S * 0.25, S * 1.25, S * 1.25, -S * 0.25);

    // Draw interlocking wire-twist knuckles at intersections (0,0) wrapped & (S/2, S/2)
    const knots = [
      { x: 0, y: 0 },
      { x: S, y: 0 },
      { x: 0, y: S },
      { x: S, y: S },
      { x: S * 0.5, y: S * 0.5 },
    ];
    for (const k of knots) {
      // Subtle twist overlap collar
      ctx.strokeStyle = rgbStr(deep);
      ctx.lineWidth = wireW * 1.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(k.x - wireW * 0.65, k.y - wireW * 0.65);
      ctx.lineTo(k.x + wireW * 0.65, k.y + wireW * 0.65);
      ctx.stroke();

      ctx.strokeStyle = rgbStr(hi);
      ctx.lineWidth = wireW * 0.85;
      ctx.beginPath();
      ctx.moveTo(k.x - wireW * 0.58, k.y - wireW * 0.58);
      ctx.lineTo(k.x + wireW * 0.58, k.y + wireW * 0.58);
      ctx.stroke();
    }
    return canvas;
  }

  // =========================================================================
  // 2. MESH & LACE: Fishnet Mesh, Hex Wire, Eyelet Lace
  // =========================================================================
  if (tool === 'lace') {
    if (stampStyle === 'flat') {
      // Hexagonal Wire Netting / Grille
      const W = Math.max(12, Math.round(pitch * 1.05));
      const H = Math.max(20, Math.round(W * Math.sqrt(3)));
      const ctx = setup(W, H);
      const wireW = Math.max(1.2, W * 0.08);
      const centers = [
        { x: 0, y: 0 },
        { x: W, y: 0 },
        { x: 0, y: H },
        { x: W, y: H },
        { x: W * 0.5, y: H * 0.5 },
        { x: W * 0.5, y: -H * 0.5 },
        { x: W * 0.5, y: H * 1.5 },
      ];
      const traceHex = (cx: number, cy: number) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy - H / 3);
        ctx.lineTo(cx + W * 0.5, cy - H / 6);
        ctx.lineTo(cx + W * 0.5, cy + H / 6);
        ctx.lineTo(cx, cy + H / 3);
        ctx.lineTo(cx - W * 0.5, cy + H / 6);
        ctx.lineTo(cx - W * 0.5, cy - H / 6);
        ctx.closePath();
      };
      ctx.lineJoin = 'round';
      ctx.strokeStyle = rgbStr(dark);
      ctx.lineWidth = wireW + Math.max(0.8, wireW * 0.4);
      for (const c of centers) {
        traceHex(c.x, c.y);
        ctx.stroke();
      }
      ctx.strokeStyle = rgbStr(rgb);
      ctx.lineWidth = wireW;
      for (const c of centers) {
        traceHex(c.x, c.y);
        ctx.stroke();
      }
      ctx.strokeStyle = rgbStr(hi);
      ctx.lineWidth = Math.max(0.6, wireW * 0.32);
      for (const c of centers) {
        traceHex(c.x - wireW * 0.14, c.y - wireW * 0.14);
        ctx.stroke();
      }
      return canvas;
    }

    if (stampStyle === 'textured') {
      // Geometric Eyelet Lace Doily Mesh
      const S = Math.max(16, Math.round(pitch * 1.15));
      const ctx = setup(S, S);
      const lw = Math.max(1.1, S * 0.055);
      ctx.strokeStyle = rgbStr(rgb);
      ctx.fillStyle = rgbStr(rgb);
      ctx.lineWidth = lw;

      // Outer diamond lattice
      ctx.beginPath();
      ctx.moveTo(0, S * 0.5);
      ctx.lineTo(S * 0.5, 0);
      ctx.lineTo(S, S * 0.5);
      ctx.lineTo(S * 0.5, S);
      ctx.closePath();
      ctx.stroke();

      // Delicate scalloped petal arcs around center and corners
      const centers = [
        { x: S * 0.5, y: S * 0.5 },
        { x: 0, y: 0 },
        { x: S, y: 0 },
        { x: 0, y: S },
        { x: S, y: S },
      ];
      const petalR = S * 0.16;
      for (const c of centers) {
        ctx.strokeStyle = rgbStr(hi);
        ctx.lineWidth = Math.max(0.9, lw * 0.85);
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2;
          ctx.beginPath();
          ctx.arc(
            c.x + Math.cos(a) * petalR * 0.85,
            c.y + Math.sin(a) * petalR * 0.85,
            petalR * 0.58,
            0,
            Math.PI * 2
          );
          ctx.stroke();
        }
        // Center eyelet ring
        ctx.strokeStyle = rgbStr(rgb);
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(c.x, c.y, petalR * 0.52, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Picot dots at midpoints
      const dots = [
        { x: S * 0.25, y: S * 0.25 },
        { x: S * 0.75, y: S * 0.25 },
        { x: S * 0.25, y: S * 0.75 },
        { x: S * 0.75, y: S * 0.75 },
      ];
      ctx.fillStyle = rgbStr(bright);
      for (const d of dots) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, Math.max(1.0, S * 0.045), 0, Math.PI * 2);
        ctx.fill();
      }
      return canvas;
    }

    // Classic Fishnet Mesh (diamond grid with crisp reinforced knots)
    const S = Math.max(12, Math.round(pitch * 0.92));
    const ctx = setup(S, S);
    const lw = Math.max(1.0, S * 0.068);
    ctx.strokeStyle = rgbStr(rgb);
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(-S * 0.2, -S * 0.2);
    ctx.lineTo(S * 1.2, S * 1.2);
    ctx.moveTo(-S * 0.2, S * 1.2);
    ctx.lineTo(S * 1.2, -S * 0.2);
    ctx.stroke();

    const knotR = Math.max(1.3, lw * 0.95);
    const knots = [
      { x: 0, y: 0 },
      { x: S, y: 0 },
      { x: 0, y: S },
      { x: S, y: S },
      { x: S * 0.5, y: S * 0.5 },
    ];
    ctx.fillStyle = rgbStr(dark);
    for (const k of knots) {
      ctx.beginPath();
      ctx.arc(k.x, k.y, knotR * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = rgbStr(hi);
    for (const k of knots) {
      ctx.beginPath();
      ctx.arc(k.x, k.y, knotR * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  }

  // =========================================================================
  // 3. TILE & PARQUET: Herringbone, 3D Parquet, Glass Mosaic (Material)
  // =========================================================================
  if (tool === 'tileWork') {
    if (stampStyle === 'flat') {
      // 3D Tumbling-Block Isometric Parquet Cubes
      const W = Math.max(14, Math.round(pitch * 1.15));
      const H = Math.max(24, Math.round(W * Math.sqrt(3)));
      const ctx = setup(W, H);
      const grout = Math.max(0.9, W * 0.045);

      const drawCube = (cx: number, cy: number) => {
        const top = { x: cx, y: cy - H / 3 };
        const ur = { x: cx + W * 0.5, y: cy - H / 6 };
        const lr = { x: cx + W * 0.5, y: cy + H / 6 };
        const bot = { x: cx, y: cy + H / 3 };
        const ll = { x: cx - W * 0.5, y: cy + H / 6 };
        const ul = { x: cx - W * 0.5, y: cy - H / 6 };

        // Top face (lit)
        ctx.fillStyle = rgbStr(hi);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ul.x, ul.y);
        ctx.lineTo(top.x, top.y);
        ctx.lineTo(ur.x, ur.y);
        ctx.closePath();
        ctx.fill();

        // Left face (base midtone)
        ctx.fillStyle = rgbStr(rgb);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ul.x, ul.y);
        ctx.lineTo(ll.x, ll.y);
        ctx.lineTo(bot.x, bot.y);
        ctx.closePath();
        ctx.fill();

        // Right face (deep shadow)
        ctx.fillStyle = rgbStr(dark);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ur.x, ur.y);
        ctx.lineTo(lr.x, lr.y);
        ctx.lineTo(bot.x, bot.y);
        ctx.closePath();
        ctx.fill();

        // Crisp bevel seams
        ctx.strokeStyle = rgbStr(deep);
        ctx.lineWidth = grout;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(ur.x, ur.y);
        ctx.lineTo(lr.x, lr.y);
        ctx.lineTo(bot.x, bot.y);
        ctx.lineTo(ll.x, ll.y);
        ctx.lineTo(ul.x, ul.y);
        ctx.closePath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ul.x, ul.y);
        ctx.moveTo(cx, cy);
        ctx.lineTo(ur.x, ur.y);
        ctx.moveTo(cx, cy);
        ctx.lineTo(bot.x, bot.y);
        ctx.stroke();
      };

      const centers = [
        { x: 0, y: 0 },
        { x: W, y: 0 },
        { x: 0, y: H },
        { x: W, y: H },
        { x: W * 0.5, y: H * 0.5 },
        { x: W * 0.5, y: -H * 0.5 },
        { x: W * 0.5, y: H * 1.5 },
      ];
      for (const c of centers) drawCube(c.x, c.y);
      return canvas;
    }

    if (stampStyle === 'textured') {
      // Square Glazed Glass Mosaic Tiles (3×3 subtle tonal grid)
      const cell = Math.max(6, Math.round(pitch * 0.45));
      const S = cell * 3;
      const ctx = setup(S, S);
      const gap = Math.max(1.2, Math.round(cell * 0.14));
      const tones = [0, 22, -16, -24, 14, 30, 12, -20, 4];

      for (let gx = 0; gx < 3; gx++) {
        for (let gy = 0; gy < 3; gy++) {
          const x = gx * cell + gap * 0.5;
          const y = gy * cell + gap * 0.5;
          const w = cell - gap;
          const t = shiftTone(rgb, tones[gy * 3 + gx]);
          const bevelHi = shiftTone(t, 44);
          const bevelLo = shiftTone(t, -36);

          ctx.fillStyle = rgbStr(t);
          ctx.beginPath();
          ctx.roundRect(x, y, w, w, Math.max(1, w * 0.12));
          ctx.fill();

          // Glossy top-left tile bevel highlight
          ctx.fillStyle = rgbStr(bevelHi);
          ctx.fillRect(x + w * 0.12, y + w * 0.1, w * 0.76, Math.max(1, w * 0.16));

          // Bottom edge shade
          ctx.fillStyle = rgbStr(bevelLo);
          ctx.fillRect(x + w * 0.12, y + w * 0.8, w * 0.76, Math.max(1, w * 0.12));
        }
      }
      return canvas;
    }

    // Classic 90° Interlocking Herringbone Tile Bond (4u × 4u exact mathematical cover)
    const u = Math.max(5, Math.round(pitch * 0.36));
    const S = u * 4;
    const ctx = setup(S, S);
    const gap = Math.max(1.2, u * 0.15);

    const drawPlank = (x: number, y: number, w: number, h: number, toneShift: number) => {
      const t = shiftTone(rgb, toneShift);
      const tHi = shiftTone(t, 28);
      const tLo = shiftTone(t, -32);
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          const px = x + ox + gap * 0.5;
          const py = y + oy + gap * 0.5;
          const pw = w - gap;
          const ph = h - gap;
          if (px + pw < 0 || px > S || py + ph < 0 || py > S) continue;
          ctx.fillStyle = rgbStr(t);
          ctx.fillRect(px, py, pw, ph);
          ctx.fillStyle = rgbStr(tHi);
          ctx.fillRect(px, py, pw, Math.max(1, Math.min(pw, ph) * 0.18));
          ctx.strokeStyle = rgbStr(tLo);
          ctx.lineWidth = Math.max(0.75, gap * 0.55);
          ctx.strokeRect(px, py, pw, ph);
        }
      }
    };

    const hShifts = [10, -14, 18, -8];
    const vShifts = [-18, 14, -10, 22];
    for (let k = 0; k < 4; k++) {
      drawPlank(k * u, k * u, 2 * u, u, hShifts[k]);
      drawPlank(k * u, (k + 1) * u, u, 2 * u, vShifts[k]);
    }
    return canvas;
  }

  // =========================================================================
  // 4. METAL PLATE: Diamond Plate, Perforated Steel, Corrugated (Material)
  // =========================================================================
  if (tool === 'metalPlate') {
    if (stampStyle === 'flat') {
      // Industrial Perforated Steel Grid (staggered circular punch holes)
      const S = Math.max(14, Math.round(pitch * 0.88));
      const ctx = setup(S, S);

      // Metallic sheet surface with subtle brushed gradient
      const grad = ctx.createLinearGradient(0, 0, S, S);
      grad.addColorStop(0, rgbStr(midHi));
      grad.addColorStop(0.5, rgbStr(rgb));
      grad.addColorStop(1, rgbStr(midDark));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, S, S);

      const holeR = Math.max(2.1, S * 0.21);
      const holes = [
        { x: S * 0.25, y: S * 0.25 },
        { x: S * 0.75, y: S * 0.75 },
      ];
      for (const h of holes) {
        // Metallic rim highlight on bottom-right of punched bevel
        ctx.strokeStyle = rgbStr(bright);
        ctx.lineWidth = Math.max(1, S * 0.055);
        ctx.beginPath();
        ctx.arc(h.x + holeR * 0.08, h.y + holeR * 0.08, holeR * 1.04, 0, Math.PI * 2);
        ctx.stroke();

        // Dark recessed rim on top-left
        ctx.strokeStyle = rgbStr(deep);
        ctx.lineWidth = Math.max(1, S * 0.055);
        ctx.beginPath();
        ctx.arc(h.x - holeR * 0.06, h.y - holeR * 0.06, holeR * 1.02, 0, Math.PI * 2);
        ctx.stroke();

        // Punch clean transparent hole
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(h.x, h.y, holeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      return canvas;
    }

    if (stampStyle === 'textured') {
      // Corrugated Galvanized Metal Sheet
      const S = Math.max(12, Math.round(pitch * 0.65));
      const ctx = setup(S, S);
      const grad = ctx.createLinearGradient(0, 0, S, 0);
      grad.addColorStop(0.0, rgbStr(deep));
      grad.addColorStop(0.18, rgbStr(midDark));
      grad.addColorStop(0.38, rgbStr(hi));
      grad.addColorStop(0.5, rgbStr(bright));
      grad.addColorStop(0.64, rgbStr(rgb));
      grad.addColorStop(0.86, rgbStr(dark));
      grad.addColorStop(1.0, rgbStr(deep));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, S, S);
      return canvas;
    }

    // Classic Industrial Steel Diamond Tread Plate
    const S = Math.max(16, Math.round(pitch * 0.95));
    const ctx = setup(S, S);
    ctx.fillStyle = rgbStr(rgb);
    ctx.fillRect(0, 0, S, S);

    const drawLug = (cx: number, cy: number, angle: number) => {
      const len = S * 0.34;
      const wid = S * 0.11;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);

      // Dark drop shadow under lug
      ctx.fillStyle = rgbStr(deep);
      ctx.beginPath();
      ctx.moveTo(-len + wid * 0.35, wid * 0.35);
      ctx.quadraticCurveTo(wid * 0.35, -wid + wid * 0.35, len + wid * 0.35, wid * 0.35);
      ctx.quadraticCurveTo(wid * 0.35, wid + wid * 0.35, -len + wid * 0.35, wid * 0.35);
      ctx.fill();

      // Main raised steel lug
      ctx.fillStyle = rgbStr(hi);
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.quadraticCurveTo(0, -wid, len, 0);
      ctx.quadraticCurveTo(0, wid, -len, 0);
      ctx.fill();

      // Bright crest ridge
      ctx.strokeStyle = rgbStr(bright);
      ctx.lineWidth = Math.max(0.8, wid * 0.36);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-len * 0.62, -wid * 0.18);
      ctx.lineTo(len * 0.62, -wid * 0.18);
      ctx.stroke();

      ctx.restore();
    };

    // Alternating perpendicular raised diamond treads
    drawLug(S * 0.25, S * 0.25, Math.PI / 4);
    drawLug(S * 0.75, S * 0.75, Math.PI / 4);
    drawLug(S * 0.75, S * 0.25, -Math.PI / 4);
    drawLug(S * 0.25, S * 0.75, -Math.PI / 4);
    return canvas;
  }

  // =========================================================================
  // 5. QUILT & WEAVE: Diamond Quilt, Basket Weave, Houndstooth (Material)
  // =========================================================================
  if (tool === 'quilt') {
    if (stampStyle === 'flat') {
      // Interlocking Basket Weave / Carbon Fiber Blocks
      const B = Math.max(10, Math.round(pitch * 0.68));
      const S = B * 2;
      const ctx = setup(S, S);
      const gap = Math.max(1, B * 0.08);
      const slat = B * 0.5;

      const drawHorizBlock = (bx: number, by: number) => {
        for (let r = 0; r < 2; r++) {
          const y = by + r * slat + gap * 0.5;
          const h = slat - gap;
          const g = ctx.createLinearGradient(bx, y, bx + B, y);
          g.addColorStop(0, rgbStr(dark));
          g.addColorStop(0.22, rgbStr(rgb));
          g.addColorStop(0.5, rgbStr(hi));
          g.addColorStop(0.78, rgbStr(rgb));
          g.addColorStop(1, rgbStr(dark));
          ctx.fillStyle = g;
          ctx.fillRect(bx + gap * 0.4, y, B - gap * 0.8, h);
        }
      };

      const drawVertBlock = (bx: number, by: number) => {
        for (let c = 0; c < 2; c++) {
          const x = bx + c * slat + gap * 0.5;
          const w = slat - gap;
          const g = ctx.createLinearGradient(x, by, x, by + B);
          g.addColorStop(0, rgbStr(deep));
          g.addColorStop(0.22, rgbStr(midDark));
          g.addColorStop(0.5, rgbStr(midHi));
          g.addColorStop(0.78, rgbStr(midDark));
          g.addColorStop(1, rgbStr(deep));
          ctx.fillStyle = g;
          ctx.fillRect(x, by + gap * 0.4, w, B - gap * 0.8);
        }
      };

      ctx.fillStyle = rgbStr(deep);
      ctx.fillRect(0, 0, S, S);
      drawHorizBlock(0, 0);
      drawHorizBlock(B, B);
      drawVertBlock(B, 0);
      drawVertBlock(0, B);
      return canvas;
    }

    if (stampStyle === 'textured') {
      // Classic Geometric Houndstooth Textile Pattern (4u × 4u exact periodic tile)
      const u = Math.max(3, Math.round(pitch * 0.28));
      const S = u * 4;
      const ctx = setup(S, S);
      ctx.fillStyle = rgbStr(rgb);

      // Solid quadrant (0,0) -> (2u, 2u)
      ctx.fillRect(0, 0, 2 * u, 2 * u);

      // Top-right mixed quadrant [2u..4u, 0..2u]
      ctx.beginPath();
      ctx.moveTo(2 * u, 0);
      ctx.lineTo(3 * u, 0);
      ctx.lineTo(2 * u, u);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(4 * u, 0);
      ctx.lineTo(4 * u, u);
      ctx.lineTo(3 * u, 2 * u);
      ctx.lineTo(2 * u, 2 * u);
      ctx.closePath();
      ctx.fill();

      // Bottom-left mixed quadrant [0..2u, 2u..4u]
      ctx.beginPath();
      ctx.moveTo(0, 2 * u);
      ctx.lineTo(u, 2 * u);
      ctx.lineTo(0, 3 * u);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(2 * u, 2 * u);
      ctx.lineTo(2 * u, 3 * u);
      ctx.lineTo(u, 4 * u);
      ctx.lineTo(0, 4 * u);
      ctx.closePath();
      ctx.fill();

      return canvas;
    }

    // Classic Padded Diamond Quilting with Tufted Buttons
    const S = Math.max(16, Math.round(pitch * 1.05));
    const ctx = setup(S, S);

    // Soft padded diamond puff shading
    ctx.fillStyle = rgbStr(rgb);
    ctx.fillRect(0, 0, S, S);
    const puffs = [
      { x: S * 0.5, y: S * 0.5 },
      { x: 0, y: 0 },
      { x: S, y: 0 },
      { x: 0, y: S },
      { x: S, y: S },
    ];
    for (const pf of puffs) {
      const g = ctx.createRadialGradient(
        pf.x - S * 0.08,
        pf.y - S * 0.08,
        S * 0.02,
        pf.x,
        pf.y,
        S * 0.44
      );
      g.addColorStop(0, rgbStr(hi));
      g.addColorStop(0.62, rgbStr(rgb));
      g.addColorStop(1, rgbStr(dark));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(pf.x, pf.y - S * 0.5);
      ctx.lineTo(pf.x + S * 0.5, pf.y);
      ctx.lineTo(pf.x, pf.y + S * 0.5);
      ctx.lineTo(pf.x - S * 0.5, pf.y);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp recessed crease & dashed saddle-stitch seams
    ctx.strokeStyle = rgbStr(deep);
    ctx.lineWidth = Math.max(1.2, S * 0.055);
    ctx.beginPath();
    ctx.moveTo(0, S * 0.5);
    ctx.lineTo(S * 0.5, 0);
    ctx.lineTo(S, S * 0.5);
    ctx.lineTo(S * 0.5, S);
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = rgbStr(bright);
    ctx.lineWidth = Math.max(0.9, S * 0.036);
    ctx.setLineDash([Math.max(2, S * 0.09), Math.max(1.8, S * 0.075)]);
    ctx.beginPath();
    ctx.moveTo(0, S * 0.5);
    ctx.lineTo(S * 0.5, 0);
    ctx.lineTo(S, S * 0.5);
    ctx.lineTo(S * 0.5, S);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);

    // Tufted button pins at diamond vertices
    const buttons = [
      { x: S * 0.5, y: 0 },
      { x: S * 0.5, y: S },
      { x: 0, y: S * 0.5 },
      { x: S, y: S * 0.5 },
    ];
    const btnR = Math.max(1.8, S * 0.085);
    for (const b of buttons) {
      ctx.fillStyle = rgbStr(deep);
      ctx.beginPath();
      ctx.arc(b.x, b.y, btnR * 1.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgbStr(hi);
      ctx.beginPath();
      ctx.arc(b.x - btnR * 0.16, b.y - btnR * 0.16, btnR * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  }

  // =========================================================================
  // 6. BRICK & TILE (Upgraded to seamless world-space geometric masonry!)
  // =========================================================================
  if (tool === 'brick') {
    if (stampStyle === 'textured') {
      // Seamless Honeycomb Hex Tile
      const W = Math.max(14, Math.round(pitch * 1.05));
      const H = Math.max(24, Math.round(W * Math.sqrt(3)));
      const ctx = setup(W, H);
      const mortar = Math.max(1.3, W * 0.085);
      const centers = [
        { x: 0, y: 0, shift: 12 },
        { x: W, y: 0, shift: 12 },
        { x: 0, y: H, shift: 12 },
        { x: W, y: H, shift: 12 },
        { x: W * 0.5, y: H * 0.5, shift: -14 },
        { x: W * 0.5, y: -H * 0.5, shift: -14 },
        { x: W * 0.5, y: H * 1.5, shift: -14 },
      ];
      for (const c of centers) {
        const t = shiftTone(rgb, c.shift);
        ctx.fillStyle = rgbStr(t);
        ctx.strokeStyle = rgbStr(deep);
        ctx.lineWidth = mortar;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - H / 3);
        ctx.lineTo(c.x + W * 0.5, c.y - H / 6);
        ctx.lineTo(c.x + W * 0.5, c.y + H / 6);
        ctx.lineTo(c.x, c.y + H / 3);
        ctx.lineTo(c.x - W * 0.5, c.y + H / 6);
        ctx.lineTo(c.x - W * 0.5, c.y - H / 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Top inner bevel highlight
        ctx.strokeStyle = rgbStr(shiftTone(t, 36));
        ctx.lineWidth = Math.max(0.8, mortar * 0.55);
        ctx.beginPath();
        ctx.moveTo(c.x - W * 0.34, c.y - H * 0.11);
        ctx.lineTo(c.x, c.y - H * 0.25);
        ctx.lineTo(c.x + W * 0.34, c.y - H * 0.11);
        ctx.stroke();
      }
      return canvas;
    }

    if (stampStyle === 'flat') {
      // Seamless Fitted Street Cobblestones
      const W = Math.max(18, Math.round(pitch * 1.45));
      const H = Math.max(14, Math.round(pitch * 1.05));
      const ctx = setup(W, H);
      const mortar = Math.max(1.3, pitch * 0.08);
      const stones = [
        { x: 0.04, y: 0.05, w: 0.44, h: 0.42, shift: 14 },
        { x: 0.52, y: 0.04, w: 0.44, h: 0.44, shift: -16 },
        { x: -0.22, y: 0.53, w: 0.44, h: 0.42, shift: -8 },
        { x: 0.26, y: 0.52, w: 0.48, h: 0.43, shift: 18 },
        { x: 0.78, y: 0.53, w: 0.44, h: 0.42, shift: -8 },
      ];
      for (const st of stones) {
        const sx = st.x * W;
        const sy = st.y * H;
        const sw = st.w * W;
        const sh = st.h * H;
        const t = shiftTone(rgb, st.shift);
        ctx.fillStyle = rgbStr(t);
        ctx.strokeStyle = rgbStr(deep);
        ctx.lineWidth = mortar;
        ctx.beginPath();
        ctx.roundRect(sx, sy, sw, sh, Math.max(2.5, sh * 0.36));
        ctx.fill();
        ctx.stroke();

        // Top cobblestone highlight ridge
        ctx.fillStyle = rgbStr(shiftTone(t, 34));
        ctx.beginPath();
        ctx.roundRect(
          sx + sw * 0.16,
          sy + sh * 0.14,
          sw * 0.64,
          Math.max(1.2, sh * 0.2),
          sh * 0.12
        );
        ctx.fill();
      }
      return canvas;
    }

    // Classic Running-Bond Architectural Brick Wall (2-course seamless tile)
    const bw = Math.max(14, Math.round(pitch * 1.15));
    const bh = Math.max(7, Math.round(bw * 0.5));
    const W = bw * 2;
    const H = bh * 2;
    const ctx = setup(W, H);
    const mortar = Math.max(1.2, bh * 0.14);

    const bricks = [
      { x: 0, y: 0, shift: 12 },
      { x: bw, y: 0, shift: -14 },
      { x: -bw * 0.5, y: bh, shift: -6 },
      { x: bw * 0.5, y: bh, shift: 18 },
      { x: bw * 1.5, y: bh, shift: -6 },
    ];
    for (const b of bricks) {
      const t = shiftTone(rgb, b.shift);
      const px = b.x + mortar * 0.5;
      const py = b.y + mortar * 0.5;
      const pw = bw - mortar;
      const ph = bh - mortar;
      ctx.fillStyle = rgbStr(t);
      ctx.fillRect(px, py, pw, ph);
      // Top bevel light
      ctx.fillStyle = rgbStr(shiftTone(t, 32));
      ctx.fillRect(px, py, pw, Math.max(1, ph * 0.18));
      // Bottom shade
      ctx.fillStyle = rgbStr(shiftTone(t, -34));
      ctx.fillRect(px, py + ph - Math.max(1, ph * 0.16), pw, Math.max(1, ph * 0.16));
    }
    return canvas;
  }

  // =========================================================================
  // 7. WOVEN FABRIC (Upgraded to seamless interlaced world-space weave!)
  // =========================================================================
  if (tool === 'fabric') {
    if (stampStyle === 'flat') {
      // Classic 2/1 Diagonal Denim Twill Weave
      const u = Math.max(3, Math.round(pitch * 0.24));
      const S = u * 4;
      const ctx = setup(S, S);
      ctx.fillStyle = rgbStr(midDark);
      ctx.fillRect(0, 0, S, S);
      // Diagonal twill ribs
      for (let k = -4; k <= 8; k += 2) {
        ctx.strokeStyle = rgbStr(hi);
        ctx.lineWidth = Math.max(1.2, u * 0.72);
        ctx.beginPath();
        ctx.moveTo(k * u, 0);
        ctx.lineTo((k + 4) * u, S);
        ctx.stroke();

        ctx.strokeStyle = rgbStr(deep);
        ctx.lineWidth = Math.max(0.8, u * 0.34);
        ctx.beginPath();
        ctx.moveTo((k + 1) * u, 0);
        ctx.lineTo((k + 5) * u, S);
        ctx.stroke();
      }
      return canvas;
    }

    if (stampStyle === 'textured') {
      // Seamless Interlocking Sweater Knit Stitch V-Loops
      const W = Math.max(10, Math.round(pitch * 0.55));
      const H = Math.max(10, Math.round(W * 0.85));
      const ctx = setup(W, H);
      const yarnW = Math.max(1.6, W * 0.25);

      const drawStitch = (ox: number, oy: number) => {
        ctx.lineCap = 'round';
        // Dark seam shadow
        ctx.strokeStyle = rgbStr(deep);
        ctx.lineWidth = yarnW + Math.max(1, yarnW * 0.35);
        ctx.beginPath();
        ctx.moveTo(ox + W * 0.16, oy + H * 0.1);
        ctx.lineTo(ox + W * 0.46, oy + H * 0.92);
        ctx.moveTo(ox + W * 0.84, oy + H * 0.1);
        ctx.lineTo(ox + W * 0.54, oy + H * 0.92);
        ctx.stroke();

        // Left V yarn leg (lit)
        ctx.strokeStyle = rgbStr(hi);
        ctx.lineWidth = yarnW;
        ctx.beginPath();
        ctx.moveTo(ox + W * 0.16, oy + H * 0.1);
        ctx.lineTo(ox + W * 0.46, oy + H * 0.92);
        ctx.stroke();

        // Right V yarn leg (midtone)
        ctx.strokeStyle = rgbStr(rgb);
        ctx.lineWidth = yarnW;
        ctx.beginPath();
        ctx.moveTo(ox + W * 0.84, oy + H * 0.1);
        ctx.lineTo(ox + W * 0.54, oy + H * 0.92);
        ctx.stroke();
      };
      drawStitch(0, -H);
      drawStitch(0, 0);
      drawStitch(0, H);
      return canvas;
    }

    // Classic Interlaced Linen Warp & Weft Plain Weave
    const cell = Math.max(6, Math.round(pitch * 0.38));
    const S = cell * 2;
    const ctx = setup(S, S);
    const threadW = Math.max(2, cell * 0.62);
    const off = (cell - threadW) * 0.5;

    // Horizontal weft bands
    ctx.fillStyle = rgbStr(midDark);
    ctx.fillRect(0, off, S, threadW);
    ctx.fillRect(0, cell + off, S, threadW);

    // Vertical warp bands
    ctx.fillStyle = rgbStr(rgb);
    ctx.fillRect(off, 0, threadW, S);
    ctx.fillRect(cell + off, 0, threadW, S);

    // Over-under alternating crossings with lit thread crest
    ctx.fillStyle = rgbStr(hi);
    ctx.fillRect(off, off, threadW, threadW); // warp over weft at (0,0)
    ctx.fillRect(cell + off, cell + off, threadW, threadW); // warp over weft at (1,1)

    ctx.fillStyle = rgbStr(midHi);
    ctx.fillRect(cell, off, cell, threadW); // weft over warp at (1,0)
    ctx.fillRect(0, cell + off, cell, threadW); // weft over warp at (0,1)
    return canvas;
  }

  // =========================================================================
  // 8. GRID & CHECKER: Checkerboard, Graph Grid, Argyle Lattice (Patterns)
  // =========================================================================
  if (tool === 'gridPattern') {
    if (stampStyle === 'flat') {
      // Precision Architectural Graph Grid (major + minor crisp lines)
      const cell = Math.max(7, Math.round(pitch * 0.45));
      const S = cell * 2;
      const ctx = setup(S, S);
      // Minor inner crosshair
      ctx.strokeStyle = rgbStr(midDark);
      ctx.lineWidth = Math.max(0.85, cell * 0.08);
      ctx.beginPath();
      ctx.moveTo(cell, 0);
      ctx.lineTo(cell, S);
      ctx.moveTo(0, cell);
      ctx.lineTo(S, cell);
      ctx.stroke();

      // Major grid borders
      ctx.strokeStyle = rgbStr(rgb);
      ctx.lineWidth = Math.max(1.3, cell * 0.14);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(S, 0);
      ctx.moveTo(0, 0);
      ctx.lineTo(0, S);
      ctx.stroke();
      return canvas;
    }

    if (stampStyle === 'textured') {
      // Seamless Geometric Argyle Diamond Lattice with Cross-Stitch
      const W = Math.max(14, Math.round(pitch * 0.92));
      const H = Math.max(18, Math.round(W * 1.32));
      const ctx = setup(W, H);

      // Primary diamond
      ctx.fillStyle = rgbStr(rgb);
      ctx.beginPath();
      ctx.moveTo(W * 0.5, 0);
      ctx.lineTo(W, H * 0.5);
      ctx.lineTo(W * 0.5, H);
      ctx.lineTo(0, H * 0.5);
      ctx.closePath();
      ctx.fill();

      // Subtle darker corner quarter-diamonds for classic two-tone harlequin depth
      ctx.fillStyle = rgbStr(dark);
      const corners = [
        [
          [0, 0],
          [W * 0.5, 0],
          [0, H * 0.5],
        ],
        [
          [W, 0],
          [W * 0.5, 0],
          [W, H * 0.5],
        ],
        [
          [0, H],
          [W * 0.5, H],
          [0, H * 0.5],
        ],
        [
          [W, H],
          [W * 0.5, H],
          [W, H * 0.5],
        ],
      ];
      for (const tri of corners) {
        ctx.beginPath();
        ctx.moveTo(tri[0][0], tri[0][1]);
        ctx.lineTo(tri[1][0], tri[1][1]);
        ctx.lineTo(tri[2][0], tri[2][1]);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp bright argyle diagonal over-stitch lines
      ctx.strokeStyle = rgbStr(bright);
      ctx.lineWidth = Math.max(1.0, W * 0.058);
      ctx.setLineDash([Math.max(2, W * 0.14), Math.max(1.6, W * 0.1)]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, H);
      ctx.moveTo(W, 0);
      ctx.lineTo(0, H);
      ctx.stroke();
      ctx.setLineDash([]);
      return canvas;
    }

    // Classic Razor-Sharp Checkerboard (2×2 tile)
    const cell = Math.max(6, Math.round(pitch * 0.48));
    const S = cell * 2;
    const ctx = setup(S, S);
    ctx.fillStyle = rgbStr(rgb);
    ctx.fillRect(0, 0, cell, cell);
    ctx.fillRect(cell, cell, cell, cell);
    return canvas;
  }

  // =========================================================================
  // 9. HALFTONE & DOTS: Polka Dots & 45° Comic Ben-Day Screen (Patterns)
  // =========================================================================
  if (tool === 'halftone') {
    if (stampStyle === 'flat') {
      // Classic 45° Staggered Comic Halftone Screen
      const S = Math.max(10, Math.round(pitch * 0.56));
      const ctx = setup(S, S);
      const dotR = Math.max(1.6, S * 0.24);
      ctx.fillStyle = rgbStr(rgb);
      const pts = [
        { x: 0, y: 0 },
        { x: S, y: 0 },
        { x: 0, y: S },
        { x: S, y: S },
        { x: S * 0.5, y: S * 0.5 },
      ];
      for (const p of pts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
      return canvas;
    }

    // Classic Staggered Polka Dots
    const S = Math.max(14, Math.round(pitch * 0.88));
    const ctx = setup(S, S);
    const dotR = Math.max(2.2, S * 0.21);
    ctx.fillStyle = rgbStr(rgb);
    const pts = [
      { x: S * 0.25, y: S * 0.25 },
      { x: S * 0.75, y: S * 0.75 },
    ];
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  }

  // =========================================================================
  // 10. STRIPES & WAVES: Chevron Zigzag & Seigaiha Scallop Waves (Patterns)
  // =========================================================================
  if (tool === 'stripes') {
    if (stampStyle === 'textured') {
      // Seamless Overlapping Seigaiha Japanese Scallop Waves
      const W = Math.max(16, Math.round(pitch * 1.1));
      const H = W;
      const ctx = setup(W, H);
      const R = W * 0.5;
      const lw = Math.max(1.2, W * 0.068);

      const drawWave = (cx: number, cy: number) => {
        // Occlude waves behind cleanly while keeping gaps transparent
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = rgbStr(rgb);
        ctx.lineWidth = lw;
        for (const mult of [0.94, 0.62, 0.3]) {
          ctx.beginPath();
          ctx.arc(cx, cy, R * mult, 0, Math.PI * 2);
          ctx.stroke();
        }
      };

      // Paint strictly back-to-front across 3 rows so tile wraps seamlessly
      drawWave(0, 0);
      drawWave(W, 0);
      drawWave(W * 0.5, H * 0.5);
      drawWave(0, H);
      drawWave(W, H);
      return canvas;
    }

    // Bold Repeating Geometric V-Chevron Zigzag
    const W = Math.max(14, Math.round(pitch * 0.92));
    const H = Math.max(10, Math.round(W * 0.65));
    const ctx = setup(W, H);
    const lw = Math.max(1.6, H * 0.28);
    ctx.strokeStyle = rgbStr(rgb);
    ctx.lineWidth = lw;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';

    for (const oy of [-H, 0, H]) {
      ctx.beginPath();
      ctx.moveTo(-W * 0.5, oy + H * 0.75);
      ctx.lineTo(0, oy + H * 0.25);
      ctx.lineTo(W * 0.5, oy + H * 0.75);
      ctx.lineTo(W, oy + H * 0.25);
      ctx.lineTo(W * 1.5, oy + H * 0.75);
      ctx.stroke();
    }
    return canvas;
  }

  // =========================================================================
  // 11. HATCH & DECO: Seamless Crosshatch & Art Deco Sunburst Fan (Patterns)
  // =========================================================================
  if (tool === 'hatch') {
    if (stampStyle === 'flat') {
      // Seamless Interlocking Golden-Age Art Deco Sunburst Fans
      const W = Math.max(18, Math.round(pitch * 1.18));
      const H = W;
      const ctx = setup(W, H);
      const R = W * 0.5;
      const lw = Math.max(1.1, W * 0.058);

      const drawFan = (cx: number, cy: number) => {
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(cx, cy, R, Math.PI, 0, false);
        ctx.lineTo(cx + R, cy + R * 0.2);
        ctx.lineTo(cx - R, cy + R * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Radial Art Deco rays
        ctx.strokeStyle = rgbStr(midHi);
        ctx.lineWidth = Math.max(0.85, lw * 0.72);
        for (let i = 1; i <= 5; i++) {
          const a = Math.PI + (i / 6) * Math.PI;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * R * 0.94, cy + Math.sin(a) * R * 0.94);
          ctx.stroke();
        }

        // Outer & inner sunburst arcs
        ctx.strokeStyle = rgbStr(rgb);
        ctx.lineWidth = lw;
        for (const mult of [0.94, 0.64, 0.32]) {
          ctx.beginPath();
          ctx.arc(cx, cy, R * mult, Math.PI, 0, false);
          ctx.stroke();
        }
      };

      drawFan(0, 0);
      drawFan(W, 0);
      drawFan(W * 0.5, H * 0.5);
      drawFan(0, H);
      drawFan(W, H);
      drawFan(W * 0.5, H * 1.5);
      return canvas;
    }

    // Seamless Pen-and-Ink Engraving Diagonal Crosshatch
    const S = Math.max(10, Math.round(pitch * 0.48));
    const ctx = setup(S, S);
    const lw = Math.max(1.0, S * 0.11);
    ctx.strokeStyle = rgbStr(rgb);
    ctx.lineWidth = lw;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(-S * 0.25, -S * 0.25);
    ctx.lineTo(S * 1.25, S * 1.25);
    ctx.moveTo(-S * 0.25, S * 1.25);
    ctx.lineTo(S * 1.25, -S * 0.25);
    ctx.stroke();
    return canvas;
  }

  // Fallback solid tile
  const ctx = setup(16, 16);
  ctx.fillStyle = rgbStr(rgb);
  ctx.fillRect(0, 0, 16, 16);
  return canvas;
}

/**
 * Returns a cached CanvasPattern for seamless geometric painting at a crisp,
 * size-appropriate harmonic tile pitch scaled by optional patternScale (0.5..2.0).
 */
export function getGeometricCanvasPattern(
  ctx: CanvasRenderingContext2D,
  tool: ToolType,
  stampStyle: BrushStampStyle,
  colorHex: string,
  brushSize: number,
  patternScale = 1
): CanvasPattern | null {
  const safeScale = clamp(patternScale || 1, 0.5, 2.0);
  const pitch = Math.max(10, Math.round(computeGeometricTilePitch(brushSize) * safeScale));
  const key = `${tool}|${stampStyle}|${colorHex.toUpperCase()}|${pitch}`;

  let ctxMap = patternByCtx.get(ctx);
  if (ctxMap) {
    const existing = ctxMap.get(key);
    if (existing) {
      const tileEntry = tileCanvasCache.get(key);
      if (tileEntry) tileEntry.lastUsed = ++tileUseClock;
      if (typeof existing.setTransform === 'function' && typeof DOMMatrix !== 'undefined') {
        existing.setTransform(new DOMMatrix());
      }
      return existing;
    }
  } else {
    ctxMap = new Map();
    patternByCtx.set(ctx, ctxMap);
  }

  let tileEntry = tileCanvasCache.get(key);
  if (!tileEntry) {
    evictOldestTileIfNeeded();
    const canvas = buildGeometricTileCanvas(tool, stampStyle, colorHex, pitch);
    tileEntry = { canvas, lastUsed: ++tileUseClock };
    tileCanvasCache.set(key, tileEntry);
  } else {
    tileEntry.lastUsed = ++tileUseClock;
  }

  const pattern = ctx.createPattern(tileEntry.canvas, 'repeat');
  if (pattern) {
    if (ctxMap.size > 48) ctxMap.clear();
    ctxMap.set(key, pattern);
  }
  return pattern;
}

/**
 * Exact geometric step spacing along a stroke path for interlocking ribbon/link
 * brushes (Chains, Barbed Wire, Iron Picket Rail, Rope, Braid, Stitched Seam).
 */
export function getPathGeometricStep(
  tool: ToolType,
  stampStyle: BrushStampStyle,
  brushSize: number
): number {
  const s = Math.max(8, brushSize);
  if (tool === 'chains') {
    if (stampStyle === 'textured') return Math.max(5.5, s * 0.54); // Bead chain balls
    if (stampStyle === 'flat') return Math.max(6.5, s * 0.56); // Heavy curb links
    return Math.max(7, s * 0.62); // Cable chain alternating links
  }
  if (tool === 'fencing') {
    if (stampStyle === 'flat') return Math.max(12, s * 0.72); // Barbed wire barbs
    return Math.max(9, s * 0.44); // Iron picket posts
  }
  if (tool === 'rope') {
    if (stampStyle === 'textured') return Math.max(6.5, s * 0.46); // Stitched seam stitches
    if (stampStyle === 'flat') return Math.max(6, s * 0.42); // Braided cord chevrons
    return Math.max(5.5, s * 0.36); // Twisted 3-strand rope segments
  }
  return Math.max(8, s * 0.5);
}

/**
 * Renders a single geometrically interlocking node (plus connecting rail/wire
 * back to previous node when applicable) for Chains, Barbed Wire, Iron Picket
 * Rail, Rope, Braid, and Stitched Seam.
 */
export function drawPathGeometricNode(
  ctx: CanvasRenderingContext2D,
  tool: ToolType,
  stampStyle: BrushStampStyle,
  cx: number,
  cy: number,
  angle: number,
  brushSize: number,
  colorHex: string,
  nodeIndex: number,
  prevPt?: { x: number; y: number }
): void {
  const rgb = hexToRgb(colorHex);
  const hi = shiftTone(rgb, 56);
  const bright = shiftTone(rgb, 102);
  const dark = shiftTone(rgb, -42);
  const deep = shiftTone(rgb, -76);
  const r = Math.max(4, brushSize * 0.5);

  ctx.save();

  // =========================================================================
  // CHAINS: Cable Chain, Curb Link, Bead Chain
  // =========================================================================
  if (tool === 'chains') {
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    if (stampStyle === 'textured') {
      // Precision Metallic Ball-Bead Chain with connector spacer bar
      const beadR = Math.max(2.2, r * 0.48);
      const pinLen = beadR * 1.35;
      // Connecting pin rod behind bead
      ctx.strokeStyle = rgbStr(dark);
      ctx.lineWidth = Math.max(1.2, beadR * 0.36);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-pinLen, 0);
      ctx.lineTo(pinLen, 0);
      ctx.stroke();

      // 3D metallic sphere bead
      const g = ctx.createRadialGradient(
        -beadR * 0.32,
        -beadR * 0.32,
        beadR * 0.08,
        0,
        0,
        beadR
      );
      g.addColorStop(0, rgbStr(bright));
      g.addColorStop(0.35, rgbStr(hi));
      g.addColorStop(0.72, rgbStr(rgb));
      g.addColorStop(1, rgbStr(deep));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, beadR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = rgbStr(deep);
      ctx.lineWidth = Math.max(0.8, beadR * 0.14);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (stampStyle === 'flat') {
      // Heavy Beveled Cuban / Curb Interlocking Chain Link
      const linkLen = r * 0.92;
      const linkWid = r * 0.56;
      const thick = Math.max(2.0, r * 0.28);
      const tilt = nodeIndex % 2 === 0 ? 0.24 : -0.24;
      ctx.rotate(tilt);

      // Dark outer bevel border
      ctx.strokeStyle = rgbStr(deep);
      ctx.lineWidth = thick + Math.max(1.2, thick * 0.35);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.roundRect(-linkLen * 0.5, -linkWid * 0.5, linkLen, linkWid, linkWid * 0.48);
      ctx.stroke();

      // Main metallic flat face
      ctx.strokeStyle = rgbStr(rgb);
      ctx.lineWidth = thick;
      ctx.beginPath();
      ctx.roundRect(-linkLen * 0.5, -linkWid * 0.5, linkLen, linkWid, linkWid * 0.48);
      ctx.stroke();

      // Bright chamfered top specular highlight
      ctx.strokeStyle = rgbStr(bright);
      ctx.lineWidth = Math.max(0.85, thick * 0.34);
      ctx.beginPath();
      ctx.roundRect(
        -linkLen * 0.46,
        -linkWid * 0.46,
        linkLen * 0.92,
        linkWid * 0.92,
        linkWid * 0.44
      );
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Classic Cable Chain: Alternating Open Oval Link & Edge-On Interlocking Bar
    const isFlatOval = nodeIndex % 2 === 0;
    if (isFlatOval) {
      const rx = r * 0.82;
      const ry = r * 0.44;
      const wireW = Math.max(1.8, r * 0.24);

      // Dark outline for crisp separation
      ctx.strokeStyle = rgbStr(deep);
      ctx.lineWidth = wireW + Math.max(1.1, wireW * 0.38);
      ctx.beginPath();
      ctx.roundRect(-rx, -ry, rx * 2, ry * 2, ry);
      ctx.stroke();

      // Main metallic link body
      ctx.strokeStyle = rgbStr(rgb);
      ctx.lineWidth = wireW;
      ctx.beginPath();
      ctx.roundRect(-rx, -ry, rx * 2, ry * 2, ry);
      ctx.stroke();

      // Upper specular glint
      ctx.strokeStyle = rgbStr(bright);
      ctx.lineWidth = Math.max(0.8, wireW * 0.32);
      ctx.beginPath();
      ctx.moveTo(-rx * 0.52, -ry);
      ctx.lineTo(rx * 0.52, -ry);
      ctx.stroke();
    } else {
      // Edge-on vertical interlocking link pin
      const halfL = r * 0.72;
      const barH = Math.max(2.2, r * 0.28);

      ctx.fillStyle = rgbStr(deep);
      ctx.beginPath();
      ctx.roundRect(-halfL - 1, -barH * 0.68, (halfL + 1) * 2, barH * 1.36, barH * 0.68);
      ctx.fill();

      const g = ctx.createLinearGradient(0, -barH * 0.55, 0, barH * 0.55);
      g.addColorStop(0, rgbStr(bright));
      g.addColorStop(0.45, rgbStr(hi));
      g.addColorStop(0.75, rgbStr(rgb));
      g.addColorStop(1, rgbStr(dark));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-halfL, -barH * 0.5, halfL * 2, barH, barH * 0.5);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // =========================================================================
  // FENCING (Path-Following): Barbed Wire (flat) & Iron Picket Rail (textured)
  // =========================================================================
  if (tool === 'fencing') {
    if (stampStyle === 'flat') {
      // Twisted Twin-Strand Barbed Wire
      const wireW = Math.max(1.3, r * 0.13);
      if (prevPt) {
        const dx = cx - prevPt.x;
        const dy = cy - prevPt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.5) {
          const perpX = -dy / dist;
          const perpY = dx / dist;
          const amp = Math.max(1.4, r * 0.13);
          const steps = Math.max(4, Math.min(18, Math.ceil(dist / Math.max(3, wireW * 2))));

          for (const phase of [0, Math.PI]) {
            ctx.strokeStyle = phase === 0 ? rgbStr(deep) : rgbStr(rgb);
            ctx.lineWidth = wireW;
            ctx.lineCap = 'round';
            ctx.beginPath();
            for (let i = 0; i <= steps; i++) {
              const t = i / steps;
              const wave = Math.sin(t * Math.PI * 2 + phase) * amp;
              const wx = prevPt.x + dx * t + perpX * wave;
              const wy = prevPt.y + dy * t + perpY * wave;
              if (i === 0) ctx.moveTo(wx, wy);
              else ctx.lineTo(wx, wy);
            }
            ctx.stroke();

            if (phase !== 0) {
              ctx.strokeStyle = rgbStr(bright);
              ctx.lineWidth = Math.max(0.65, wireW * 0.35);
              ctx.stroke();
            }
          }
        }
      }

      // Sharp 4-Point Coiled Barb Cluster at node
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      const barbLen = r * 0.62;
      const coilR = Math.max(1.8, r * 0.18);

      // Razor spikes (X-pair)
      ctx.strokeStyle = rgbStr(deep);
      ctx.lineWidth = Math.max(1.4, wireW * 1.05);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(-barbLen * 0.55, -barbLen);
      ctx.lineTo(barbLen * 0.55, barbLen);
      ctx.moveTo(barbLen * 0.55, -barbLen);
      ctx.lineTo(-barbLen * 0.55, barbLen);
      ctx.stroke();

      ctx.strokeStyle = rgbStr(hi);
      ctx.lineWidth = Math.max(0.85, wireW * 0.58);
      ctx.beginPath();
      ctx.moveTo(-barbLen * 0.52, -barbLen * 0.96);
      ctx.lineTo(barbLen * 0.52, barbLen * 0.96);
      ctx.moveTo(barbLen * 0.52, -barbLen * 0.96);
      ctx.lineTo(-barbLen * 0.52, barbLen * 0.96);
      ctx.stroke();

      // Wrapped wire knot coil around cable
      ctx.fillStyle = rgbStr(rgb);
      ctx.strokeStyle = rgbStr(deep);
      ctx.lineWidth = Math.max(0.8, wireW * 0.45);
      for (const ox of [-coilR * 0.65, 0, coilR * 0.65]) {
        ctx.beginPath();
        ctx.ellipse(ox, 0, coilR * 0.42, coilR * 1.15, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // Wrought-Iron Picket Fence Rail (continuous top/bottom rails + vertical spear pickets)
    const picketH = r * 1.75;
    const postW = Math.max(1.8, r * 0.16);
    const railOff = picketH * 0.34;
    const perpX = -Math.sin(angle);
    const perpY = Math.cos(angle);

    // Draw connecting horizontal crossbars from previous post to current post
    if (prevPt) {
      ctx.strokeStyle = rgbStr(deep);
      ctx.lineWidth = postW * 1.18;
      ctx.lineCap = 'round';
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(prevPt.x + perpX * railOff * sgn, prevPt.y + perpY * railOff * sgn);
        ctx.lineTo(cx + perpX * railOff * sgn, cy + perpY * railOff * sgn);
        ctx.stroke();
      }
      ctx.strokeStyle = rgbStr(rgb);
      ctx.lineWidth = postW * 0.78;
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(prevPt.x + perpX * railOff * sgn, prevPt.y + perpY * railOff * sgn);
        ctx.lineTo(cx + perpX * railOff * sgn, cy + perpY * railOff * sgn);
        ctx.stroke();
      }
    }

    // Vertical wrought-iron picket bar + spear finial at top
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = rgbStr(deep);
    ctx.fillRect(-postW * 0.62, -picketH * 0.46, postW * 1.24, picketH * 0.96);
    ctx.fillStyle = rgbStr(rgb);
    ctx.fillRect(-postW * 0.44, -picketH * 0.46, postW * 0.88, picketH * 0.96);
    ctx.fillStyle = rgbStr(hi);
    ctx.fillRect(-postW * 0.38, -picketH * 0.46, Math.max(0.7, postW * 0.28), picketH * 0.96);

    // Diamond finial spearhead on top of picket
    const tipTop = -picketH * 0.62;
    const tipBase = -picketH * 0.34;
    const tipMid = (tipTop + tipBase) * 0.5;
    const tipW = postW * 1.15;
    ctx.fillStyle = rgbStr(rgb);
    ctx.strokeStyle = rgbStr(deep);
    ctx.lineWidth = Math.max(0.8, postW * 0.22);
    ctx.beginPath();
    ctx.moveTo(0, tipTop);
    ctx.lineTo(tipW, tipMid);
    ctx.lineTo(0, tipBase);
    ctx.lineTo(-tipW, tipMid);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // =========================================================================
  // ROPE & STITCH: Twisted Rope, Braided Cord, Stitched Seam
  // =========================================================================
  if (tool === 'rope') {
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    if (stampStyle === 'textured') {
      // Tailored Double-Stitched Sewing Seam
      const trackHalf = r * 0.44;
      const stitchLen = r * 0.52;
      const stitchW = Math.max(1.5, r * 0.16);

      for (const sgn of [-1, 1]) {
        const yOff = sgn * trackHalf;
        // Subtle fabric pinhole dimples at stitch ends
        ctx.fillStyle = rgbStr(deep);
        ctx.beginPath();
        ctx.arc(-stitchLen * 0.52, yOff, Math.max(0.9, stitchW * 0.45), 0, Math.PI * 2);
        ctx.arc(stitchLen * 0.52, yOff, Math.max(0.9, stitchW * 0.45), 0, Math.PI * 2);
        ctx.fill();

        // Thread shadow
        ctx.strokeStyle = rgbStr(deep);
        ctx.lineWidth = stitchW + Math.max(0.8, stitchW * 0.35);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-stitchLen * 0.48, yOff + stitchW * 0.14);
        ctx.lineTo(stitchLen * 0.48, yOff + stitchW * 0.14);
        ctx.stroke();

        // Crisp slanted thread stitch
        ctx.strokeStyle = rgbStr(rgb);
        ctx.lineWidth = stitchW;
        ctx.beginPath();
        ctx.moveTo(-stitchLen * 0.48, yOff);
        ctx.lineTo(stitchLen * 0.48, yOff);
        ctx.stroke();

        // Thread highlight sheen
        ctx.strokeStyle = rgbStr(bright);
        ctx.lineWidth = Math.max(0.65, stitchW * 0.34);
        ctx.beginPath();
        ctx.moveTo(-stitchLen * 0.38, yOff - stitchW * 0.15);
        ctx.lineTo(stitchLen * 0.38, yOff - stitchW * 0.15);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (stampStyle === 'flat') {
      // Interlocking 3-Plait Braided Cord (alternating chevron plait lobes)
      const isUpper = nodeIndex % 2 === 0;
      const lobeLen = r * 0.88;
      const lobeWid = r * 0.36;
      const yShift = isUpper ? -r * 0.24 : r * 0.24;
      const tilt = isUpper ? 0.46 : -0.46;

      ctx.translate(0, yShift);
      ctx.rotate(tilt);

      ctx.fillStyle = rgbStr(deep);
      ctx.beginPath();
      ctx.ellipse(0, 0, lobeLen * 0.62, lobeWid * 1.15, 0, 0, Math.PI * 2);
      ctx.fill();

      const g = ctx.createLinearGradient(0, -lobeWid, 0, lobeWid);
      g.addColorStop(0, rgbStr(hi));
      g.addColorStop(0.5, rgbStr(rgb));
      g.addColorStop(1, rgbStr(dark));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, 0, lobeLen * 0.56, lobeWid * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Classic Twisted 3-Strand Helical Nautical Rope
    const segW = r * 0.52;
    const segH = r * 0.82;

    // Dark helical twist groove outline
    ctx.fillStyle = rgbStr(deep);
    ctx.beginPath();
    ctx.ellipse(0, 0, segW * 0.72, segH * 0.98, 0.48, 0, Math.PI * 2);
    ctx.fill();

    // Lit cylindrical hemp/rope strand
    const g = ctx.createLinearGradient(-segW * 0.6, -segH * 0.6, segW * 0.6, segH * 0.6);
    g.addColorStop(0, rgbStr(bright));
    g.addColorStop(0.32, rgbStr(hi));
    g.addColorStop(0.68, rgbStr(rgb));
    g.addColorStop(1, rgbStr(dark));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, segW * 0.58, segH * 0.84, 0.48, 0, Math.PI * 2);
    ctx.fill();

    // Subtle twisted fiber grain ridge
    ctx.strokeStyle = rgbStr(hi);
    ctx.lineWidth = Math.max(0.7, r * 0.06);
    ctx.beginPath();
    ctx.moveTo(-segW * 0.2, -segH * 0.52);
    ctx.lineTo(segW * 0.2, segH * 0.52);
    ctx.stroke();

    ctx.restore();
    return;
  }

  ctx.restore();
}

export type SketchesPatternId =
  | 'solid100'
  | 'charcoal80'
  | 'gray60'
  | 'gray40'
  | 'pale20'
  | 'whiteSpeckle'
  | 'sparseDust'
  | 'scratchedDistress'
  | 'grungeSplatter'
  | 'marbledWash'
  | 'hatchVert'
  | 'hatchHoriz'
  | 'hatchDiagSlash'
  | 'hatchDiagBack'
  | 'fineDotMatrix'
  | 'sketchHoriz'
  | 'sketchVert'
  | 'sketchDiagSlash'
  | 'sketchDiagBack'
  | 'mediumDots'
  | 'seigaihaWaves'
  | 'stippleClusters'
  | 'dottedSeigaiha'
  | 'concentricHex'
  | 'dottedStarLattice'
  | 'hollowRings'
  | 'largePolka'
  | 'staggeredMedDots'
  | 'tightDots'
  | 'fineHalftone';

export interface SketchesPatternSwatch {
  id: SketchesPatternId;
  label: string;
  row: number;
  baseTool: ToolType;
  stampStyle: BrushStampStyle;
}

export const SKETCHES_PATTERN_SWATCHES: SketchesPatternSwatch[] = [
  { id: 'solid100', label: 'Solid 100%', row: 1, baseTool: 'acrylic', stampStyle: 'classic' },
  { id: 'charcoal80', label: 'Charcoal 80%', row: 1, baseTool: 'acrylic', stampStyle: 'classic' },
  { id: 'gray60', label: 'Medium 60%', row: 1, baseTool: 'acrylic', stampStyle: 'classic' },
  { id: 'gray40', label: 'Light 40%', row: 1, baseTool: 'acrylic', stampStyle: 'classic' },
  { id: 'pale20', label: 'Pale 20%', row: 1, baseTool: 'acrylic', stampStyle: 'classic' },
  { id: 'whiteSpeckle', label: 'Fine Speckle', row: 2, baseTool: 'charcoal', stampStyle: 'textured' },
  { id: 'sparseDust', label: 'Sparse Dust', row: 2, baseTool: 'charcoal', stampStyle: 'textured' },
  { id: 'scratchedDistress', label: 'Scratched', row: 2, baseTool: 'charcoal', stampStyle: 'textured' },
  { id: 'grungeSplatter', label: 'Grunge Splatter', row: 2, baseTool: 'splatter', stampStyle: 'textured' },
  { id: 'marbledWash', label: 'Marbled Wash', row: 2, baseTool: 'water', stampStyle: 'textured' },
  { id: 'hatchVert', label: 'Vertical Hatch', row: 3, baseTool: 'hatch', stampStyle: 'classic' },
  { id: 'hatchHoriz', label: 'Horizontal Hatch', row: 3, baseTool: 'hatch', stampStyle: 'classic' },
  { id: 'hatchDiagSlash', label: 'Diagonal /', row: 3, baseTool: 'hatch', stampStyle: 'classic' },
  { id: 'hatchDiagBack', label: 'Diagonal \\', row: 3, baseTool: 'hatch', stampStyle: 'classic' },
  { id: 'fineDotMatrix', label: 'Fine Dot Matrix', row: 3, baseTool: 'halftone', stampStyle: 'classic' },
  { id: 'sketchHoriz', label: 'Dense Horiz', row: 4, baseTool: 'hatch', stampStyle: 'flat' },
  { id: 'sketchVert', label: 'Dense Vert', row: 4, baseTool: 'hatch', stampStyle: 'flat' },
  { id: 'sketchDiagSlash', label: 'Dense Diag /', row: 4, baseTool: 'hatch', stampStyle: 'flat' },
  { id: 'sketchDiagBack', label: 'Dense Diag \\', row: 4, baseTool: 'hatch', stampStyle: 'flat' },
  { id: 'mediumDots', label: 'Medium Dots', row: 4, baseTool: 'halftone', stampStyle: 'classic' },
  { id: 'seigaihaWaves', label: 'Wave Scales', row: 5, baseTool: 'scales', stampStyle: 'classic' },
  { id: 'stippleClusters', label: 'Stipple Clusters', row: 5, baseTool: 'pastel', stampStyle: 'textured' },
  { id: 'dottedSeigaiha', label: 'Dotted Arcs', row: 5, baseTool: 'scales', stampStyle: 'flat' },
  { id: 'concentricHex', label: 'Dotted Hex', row: 5, baseTool: 'gridPattern', stampStyle: 'classic' },
  { id: 'dottedStarLattice', label: 'Star Lattice', row: 5, baseTool: 'lace', stampStyle: 'classic' },
  { id: 'hollowRings', label: 'Hollow Rings', row: 6, baseTool: 'outlineShapes', stampStyle: 'classic' },
  { id: 'largePolka', label: 'Large Polka', row: 6, baseTool: 'halftone', stampStyle: 'flat' },
  { id: 'staggeredMedDots', label: 'Staggered Dots', row: 6, baseTool: 'halftone', stampStyle: 'flat' },
  { id: 'tightDots', label: 'Tight Dots', row: 6, baseTool: 'halftone', stampStyle: 'flat' },
  { id: 'fineHalftone', label: 'Fine Halftone', row: 6, baseTool: 'halftone', stampStyle: 'flat' },
];

const sketchesPatternTileCache = new Map<string, HTMLCanvasElement>();
const sketchesPatternGrainUrlCache = new Map<SketchesPatternId, string>();

function makePatternRng(seedVal: number): () => number {
  let s = seedVal >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawSeigaihaTile(
  ctx: CanvasRenderingContext2D,
  size: number,
  ink: string,
  dotted: boolean
): void {
  const cols = 4;
  const rows = 8;
  const w = size / cols;
  const h = size / rows;
  const maxR = w * 0.56;
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  for (let row = -1; row <= rows + 1; row++) {
    const offset = row % 2 === 0 ? 0 : w * 0.5;
    for (let col = -1; col <= cols + 1; col++) {
      const cx = col * w + offset;
      const cy = row * h + h;
      for (let ring = 3; ring >= 1; ring--) {
        const r = (maxR * ring) / 3;
        if (dotted) {
          const count = Math.max(5, Math.round(ring * 5));
          for (let i = 0; i <= count; i++) {
            const a = Math.PI + (Math.PI * i) / count;
            ctx.beginPath();
            ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.max(0.85, size * 0.012), 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.lineWidth = Math.max(1.8, size * 0.036);
          ctx.beginPath();
          ctx.arc(cx, cy, r, Math.PI, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
  }
}

export function renderSketchesPatternTile(
  id: SketchesPatternId,
  inkColor = '#141418',
  size = 128
): HTMLCanvasElement {
  const key = `${id}|${inkColor}|${size}`;
  const cached = sketchesPatternTileCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = inkColor;
  ctx.strokeStyle = inkColor;

  const rng = makePatternRng(id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 17));

  if (id === 'solid100') {
    ctx.fillRect(0, 0, size, size);
  } else if (id === 'charcoal80' || id === 'gray60' || id === 'gray40' || id === 'pale20') {
    ctx.globalAlpha = id === 'charcoal80' ? 0.8 : id === 'gray60' ? 0.6 : id === 'gray40' ? 0.4 : 0.2;
    ctx.fillRect(0, 0, size, size);
    ctx.globalAlpha = 1;
  } else if (id === 'whiteSpeckle') {
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'destination-out';
    const count = Math.round((size * size) * 0.065);
    for (let i = 0; i < count; i++) {
      const r = 0.55 + rng() * 1.15;
      ctx.globalAlpha = 0.45 + rng() * 0.55;
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  } else if (id === 'sparseDust') {
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'destination-out';
    const count = Math.max(8, Math.round((size * size) * 0.0022));
    for (let i = 0; i < count; i++) {
      ctx.globalAlpha = 0.72 + rng() * 0.28;
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 0.55 + rng() * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  } else if (id === 'scratchedDistress') {
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    for (let i = 0; i < 42; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const ang = -Math.PI * 0.36 + (rng() - 0.5) * 0.45;
      const len = size * (0.08 + rng() * 0.38);
      ctx.globalAlpha = 0.4 + rng() * 0.55;
      ctx.lineWidth = 0.5 + rng() * 1.25;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(ang) * len * 0.5, y - Math.sin(ang) * len * 0.5);
      ctx.lineTo(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len * 0.5);
      ctx.stroke();
    }
    for (let i = 0; i < 36; i++) {
      ctx.globalAlpha = 0.5 + rng() * 0.5;
      ctx.beginPath();
      ctx.arc(rng() * size, rng() * size, 0.5 + rng() * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  } else if (id === 'grungeSplatter') {
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 110; i++) {
      const big = rng() > 0.84;
      const r = big ? size * (0.025 + rng() * 0.055) : 0.7 + rng() * 2.2;
      ctx.globalAlpha = big ? 0.52 + rng() * 0.42 : 0.35 + rng() * 0.55;
      ctx.beginPath();
      ctx.ellipse(
        rng() * size,
        rng() * size,
        r * (0.7 + rng() * 0.7),
        r * (0.6 + rng() * 0.8),
        rng() * Math.PI,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  } else if (id === 'marbledWash') {
    for (let i = 0; i < 24; i++) {
      const cx = rng() * size;
      const cy = rng() * size;
      const rad = size * (0.2 + rng() * 0.38);
      const grad = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
      grad.addColorStop(0, inkColor);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.18 + rng() * 0.24;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = Math.max(1.2, size * 0.03);
    for (let i = 0; i < 10; i++) {
      const y = rng() * size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.3, y + (rng() - 0.5) * size * 0.35, size * 0.7, y + (rng() - 0.5) * size * 0.35, size, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = inkColor;
  } else if (id === 'hatchVert' || id === 'sketchVert') {
    const step = id === 'sketchVert' ? Math.max(4, size / 24) : Math.max(7, size / 14);
    ctx.lineWidth = id === 'sketchVert' ? Math.max(1.2, size * 0.014) : Math.max(1.1, size * 0.013);
    for (let x = step * 0.5; x < size; x += step) {
      ctx.beginPath();
      if (id === 'sketchVert') {
        ctx.moveTo(x + (rng() - 0.5) * 1.4, 0);
        for (let y = 0; y <= size; y += 16) {
          ctx.lineTo(x + (rng() - 0.5) * 2.1, y);
        }
      } else {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, size);
      }
      ctx.stroke();
    }
  } else if (id === 'hatchHoriz' || id === 'sketchHoriz') {
    const step = id === 'sketchHoriz' ? Math.max(4, size / 24) : Math.max(7, size / 14);
    ctx.lineWidth = id === 'sketchHoriz' ? Math.max(1.2, size * 0.014) : Math.max(1.1, size * 0.013);
    for (let y = step * 0.5; y < size; y += step) {
      ctx.beginPath();
      if (id === 'sketchHoriz') {
        ctx.moveTo(0, y + (rng() - 0.5) * 1.4);
        for (let x = 0; x <= size; x += 16) {
          ctx.lineTo(x, y + (rng() - 0.5) * 2.1);
        }
      } else {
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
      }
      ctx.stroke();
    }
  } else if (
    id === 'hatchDiagSlash' ||
    id === 'hatchDiagBack' ||
    id === 'sketchDiagSlash' ||
    id === 'sketchDiagBack'
  ) {
    const back = id === 'hatchDiagBack' || id === 'sketchDiagBack';
    const sketchy = id === 'sketchDiagSlash' || id === 'sketchDiagBack';
    const step = sketchy ? Math.max(5, size / 20) : Math.max(8, size / 12);
    ctx.lineWidth = sketchy ? Math.max(1.2, size * 0.015) : Math.max(1.15, size * 0.014);
    for (let i = -size; i <= size * 2; i += step) {
      ctx.beginPath();
      const jitter = sketchy ? (rng() - 0.5) * 2.2 : 0;
      if (back) {
        ctx.moveTo(i + jitter, 0);
        ctx.lineTo(i + size - jitter, size);
      } else {
        ctx.moveTo(i + jitter, size);
        ctx.lineTo(i + size - jitter, 0);
      }
      ctx.stroke();
    }
  } else if (id === 'fineDotMatrix' || id === 'mediumDots') {
    const step = id === 'fineDotMatrix' ? size / 16 : size / 8;
    const rad = id === 'fineDotMatrix' ? Math.max(1, step * 0.2) : Math.max(1.8, step * 0.24);
    for (let y = step * 0.5; y < size; y += step) {
      for (let x = step * 0.5; x < size; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (id === 'seigaihaWaves' || id === 'dottedSeigaiha') {
    drawSeigaihaTile(ctx, size, inkColor, id === 'dottedSeigaiha');
  } else if (id === 'stippleClusters') {
    for (let c = 0; c < 18; c++) {
      const cx = rng() * size;
      const cy = rng() * size;
      const clusterR = size * (0.05 + rng() * 0.09);
      for (let d = 0; d < 14; d++) {
        const a = rng() * Math.PI * 2;
        const dist = rng() * clusterR;
        ctx.beginPath();
        ctx.arc(
          (cx + Math.cos(a) * dist + size) % size,
          (cy + Math.sin(a) * dist + size) % size,
          0.9 + rng() * 1.6,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
  } else if (id === 'concentricHex') {
    const cell = size / 3;
    const dx = cell;
    const dy = cell * 0.866;
    for (let row = -1; row <= 5; row++) {
      const off = row % 2 === 0 ? 0 : dx * 0.5;
      for (let col = -1; col <= 4; col++) {
        const cx = col * dx + off;
        const cy = row * dy;
        for (let ring = 1; ring <= 2; ring++) {
          const rr = ring * cell * 0.22;
          for (let k = 0; k < 6; k++) {
            const a = (Math.PI / 3) * k;
            const x0 = cx + Math.cos(a) * rr;
            const y0 = cy + Math.sin(a) * rr;
            const a2 = (Math.PI / 3) * ((k + 1) % 6);
            const x1 = cx + Math.cos(a2) * rr;
            const y1 = cy + Math.sin(a2) * rr;
            const steps = ring + 1;
            for (let s = 0; s < steps; s++) {
              const t = s / steps;
              ctx.beginPath();
              ctx.arc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, Math.max(0.9, size * 0.013), 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      }
    }
  } else if (id === 'dottedStarLattice') {
    const step = size / 4;
    for (let y = 0; y <= size; y += step) {
      for (let x = 0; x <= size; x += step) {
        const r = step * 0.44;
        for (let k = 0; k < 8; k++) {
          const a = (Math.PI / 4) * k;
          for (let s = 1; s <= 3; s++) {
            const d = (r * s) / 3;
            ctx.beginPath();
            ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, Math.max(0.85, size * 0.012), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  } else if (id === 'hollowRings') {
    const step = size / 5;
    ctx.lineWidth = Math.max(2, size * 0.032);
    for (let row = 0; row <= 5; row++) {
      const off = row % 2 === 0 ? 0 : step * 0.5;
      for (let col = -1; col <= 5; col++) {
        ctx.beginPath();
        ctx.arc(col * step + off, row * step * 0.92, step * 0.34, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (id === 'largePolka') {
    const step = size / 4;
    for (let row = 0; row <= 4; row++) {
      const off = row % 2 === 0 ? 0 : step * 0.5;
      for (let col = -1; col <= 4; col++) {
        ctx.beginPath();
        ctx.arc(col * step + off, row * step, step * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (id === 'staggeredMedDots' || id === 'tightDots' || id === 'fineHalftone') {
    const div = id === 'staggeredMedDots' ? 6 : id === 'tightDots' ? 9 : 14;
    const step = size / div;
    const radRatio = id === 'staggeredMedDots' ? 0.26 : id === 'tightDots' ? 0.31 : 0.29;
    for (let row = 0; row <= div; row++) {
      const off = row % 2 === 0 ? 0 : step * 0.5;
      for (let col = -1; col <= div; col++) {
        ctx.beginPath();
        ctx.arc(col * step + off, row * step, Math.max(0.95, step * radRatio), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  sketchesPatternTileCache.set(key, canvas);
  return canvas;
}

export function getSketchesPatternGrainDataUrl(id: SketchesPatternId): string {
  const cached = sketchesPatternGrainUrlCache.get(id);
  if (cached) return cached;
  const src = renderSketchesPatternTile(id, '#FFFFFF', 256);
  const out = document.createElement('canvas');
  out.width = 256;
  out.height = 256;
  const octx = out.getContext('2d');
  if (!octx) return '';
  octx.fillStyle = '#000000';
  octx.fillRect(0, 0, 256, 256);
  octx.drawImage(src, 0, 0);
  const url = out.toDataURL('image/png');
  sketchesPatternGrainUrlCache.set(id, url);
  return url;
}

const sketchesCanvasPatternCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<string, CanvasPattern | null>
>();

export function getSketchesPatternFillPattern(
  ctx: CanvasRenderingContext2D,
  id: SketchesPatternId,
  inkColor: string,
  size = 96
): CanvasPattern | null {
  let byKey = sketchesCanvasPatternCache.get(ctx);
  if (!byKey) {
    byKey = new Map();
    sketchesCanvasPatternCache.set(ctx, byKey);
  }
  const key = `${id}|${inkColor}|${size}`;
  if (byKey.has(key)) return byKey.get(key) ?? null;
  const tile = renderSketchesPatternTile(id, inkColor, size);
  const pat = ctx.createPattern(tile, 'repeat');
  if (byKey.size > 32) {
    const oldest = byKey.keys().next().value;
    if (oldest) byKey.delete(oldest);
  }
  byKey.set(key, pat);
  return pat;
}
