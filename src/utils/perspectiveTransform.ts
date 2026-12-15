import { PerspectiveGuideState } from '../types/studio';

export interface QuadPoint {
  x: number;
  y: number;
}

export type TransformQuad = [QuadPoint, QuadPoint, QuadPoint, QuadPoint]; // TL, TR, BR, BL

export interface LayerBounds {
  x: number;
  y: number;
  w: number;
  h: number;
  isEmpty: boolean;
}

/**
 * Finds the tight bounding box of non-transparent pixels on a layer canvas so the
 * Scale / Perspective transform handles hug the user's artwork accurately.
 */
export function findLayerContentBounds(canvas: HTMLCanvasElement): LayerBounds {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w === 0 || h === 0) {
    return { x: 0, y: 0, w, h, isEmpty: true };
  }

  const data = ctx.getImageData(0, 0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  // Step by 2px for ultra-fast scan on 2400x3200 canvases, then pad slightly
  const step = w > 1800 ? 2 : 1;
  for (let y = 0; y < h; y += step) {
    const row = y * w;
    for (let x = 0; x < w; x += step) {
      if (data[(row + x) * 4 + 3] > 2) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { x: 0, y: 0, w, h, isEmpty: true };
  }

  const pad = step * 2;
  const rx = Math.max(0, minX - pad);
  const ry = Math.max(0, minY - pad);
  const rMaxX = Math.min(w, maxX + pad + 1);
  const rMaxY = Math.min(h, maxY + pad + 1);

  return {
    x: rx,
    y: ry,
    w: Math.max(24, rMaxX - rx),
    h: Math.max(24, rMaxY - ry),
    isEmpty: false,
  };
}

function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  sx0: number,
  sy0: number,
  sx1: number,
  sy1: number,
  sx2: number,
  sy2: number,
  dx0: number,
  dy0: number,
  dx1: number,
  dy1: number,
  dx2: number,
  dy2: number
): void {
  const denom = sx0 * (sy1 - sy2) - sy0 * (sx1 - sx2) + (sx1 * sy2 - sx2 * sy1);
  if (Math.abs(denom) < 1e-6) return;

  const m11 = (dx0 * (sy1 - sy2) - sy0 * (dx1 - dx2) + (dx1 * sy2 - dx2 * sy1)) / denom;
  const m12 = (dy0 * (sy1 - sy2) - sy0 * (dy1 - dy2) + (dy1 * sy2 - dy2 * sy1)) / denom;
  const m21 = (sx0 * (dx1 - dx2) - dx0 * (sx1 - sx2) + (sx1 * dx2 - sx2 * dx1)) / denom;
  const m22 = (sx0 * (dy1 - dy2) - dy0 * (sx1 - sx2) + (sx1 * dy2 - sx2 * dy1)) / denom;
  const mdx =
    (sx0 * (sy1 * dx2 - sy2 * dx1) -
      sy0 * (sx1 * dx2 - sx2 * dx1) +
      dx0 * (sx1 * sy2 - sx2 * sy1)) /
    denom;
  const mdy =
    (sx0 * (sy1 * dy2 - sy2 * dy1) -
      sy0 * (sx1 * dy2 - sx2 * dy1) +
      dy0 * (sx1 * sy2 - sx2 * sy1)) /
    denom;

  // Slightly expand clip triangle by ~0.5px outward from centroid to prevent hairline seams
  const cx = (dx0 + dx1 + dx2) / 3;
  const cy = (dy0 + dy1 + dy2) / 3;
  const expand = (px: number, py: number) => {
    const vx = px - cx;
    const vy = py - cy;
    const len = Math.hypot(vx, vy) || 1;
    return { x: px + (vx / len) * 0.65, y: py + (vy / len) * 0.65 };
  };
  const e0 = expand(dx0, dy0);
  const e1 = expand(dx1, dy1);
  const e2 = expand(dx2, dy2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(e0.x, e0.y);
  ctx.lineTo(e1.x, e1.y);
  ctx.lineTo(e2.x, e2.y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(m11, m12, m21, m22, mdx, mdy);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/**
 * Renders `srcRect` from `srcCanvas` warped smoothly into any 4-corner quadrilateral `quad`
 * using a subdivided bilinear/projective triangle mesh (supports uniform scale, free stretch,
 * rotation, and 4-corner perspective distortion cleanly on HTML5 Canvas).
 */
export function renderQuadWarpedCanvas(
  srcCanvas: HTMLCanvasElement,
  srcRect: { x: number; y: number; w: number; h: number },
  quad: TransformQuad,
  targetCtx: CanvasRenderingContext2D,
  subdivisions = 10
): void {
  const [tl, tr, br, bl] = quad;
  const bilerp = (u: number, v: number): QuadPoint => {
    const topX = tl.x + (tr.x - tl.x) * u;
    const topY = tl.y + (tr.y - tl.y) * u;
    const botX = bl.x + (br.x - bl.x) * u;
    const botY = bl.y + (br.y - bl.y) * u;
    return {
      x: topX + (botX - topX) * v,
      y: topY + (botY - topY) * v,
    };
  };

  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';

  for (let row = 0; row < subdivisions; row++) {
    const v0 = row / subdivisions;
    const v1 = (row + 1) / subdivisions;
    const sy0 = srcRect.y + srcRect.h * v0;
    const sy1 = srcRect.y + srcRect.h * v1;

    for (let col = 0; col < subdivisions; col++) {
      const u0 = col / subdivisions;
      const u1 = (col + 1) / subdivisions;
      const sx0 = srcRect.x + srcRect.w * u0;
      const sx1 = srcRect.x + srcRect.w * u1;

      const p00 = bilerp(u0, v0);
      const p10 = bilerp(u1, v0);
      const p11 = bilerp(u1, v1);
      const p01 = bilerp(u0, v1);

      drawTexturedTriangle(
        targetCtx,
        srcCanvas,
        sx0,
        sy0,
        sx1,
        sy0,
        sx1,
        sy1,
        p00.x,
        p00.y,
        p10.x,
        p10.y,
        p11.x,
        p11.y
      );
      drawTexturedTriangle(
        targetCtx,
        srcCanvas,
        sx0,
        sy0,
        sx1,
        sy1,
        sx0,
        sy1,
        p00.x,
        p00.y,
        p11.x,
        p11.y,
        p01.x,
        p01.y
      );
    }
  }

  targetCtx.restore();
}

/**
 * Computes the locked direction angle when Perspective Snap Assist is active.
 * Projects the user's stroke onto the nearest vanishing-point ray or axis!
 */
export function lockPerspectiveStrokeAxis(
  startX: number,
  startY: number,
  currX: number,
  currY: number,
  guide: PerspectiveGuideState,
  canvasWidth: number,
  canvasHeight: number
): { ux: number; uy: number } | null {
  const dx = currX - startX;
  const dy = currY - startY;
  const len = Math.hypot(dx, dy);
  if (len < 10) return null;

  const ux = dx / len;
  const uy = dy / len;

  const candidateDirs: { ux: number; uy: number }[] = [];

  if (guide.mode === 'isometric') {
    const angles = [Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6];
    for (const a of angles) {
      candidateDirs.push({ ux: Math.cos(a), uy: Math.sin(a) });
    }
  } else {
    const vps: { x: number; y: number }[] = [];
    if (guide.mode === '1pt') {
      vps.push({ x: guide.vp1.x * canvasWidth, y: guide.horizonY * canvasHeight });
      // 1-point also supports true horizontal & vertical walls
      candidateDirs.push({ ux: 1, uy: 0 }, { ux: 0, uy: 1 });
    } else if (guide.mode === '2pt') {
      vps.push(
        { x: guide.vp1.x * canvasWidth, y: guide.horizonY * canvasHeight },
        { x: guide.vp2.x * canvasWidth, y: guide.horizonY * canvasHeight }
      );
      // 2-point supports true verticals
      candidateDirs.push({ ux: 0, uy: 1 });
    } else if (guide.mode === '3pt') {
      vps.push(
        { x: guide.vp1.x * canvasWidth, y: guide.horizonY * canvasHeight },
        { x: guide.vp2.x * canvasWidth, y: guide.horizonY * canvasHeight },
        { x: guide.vp3.x * canvasWidth, y: guide.vp3.y * canvasHeight }
      );
    }

    for (const vp of vps) {
      const vx = vp.x - startX;
      const vy = vp.y - startY;
      const vLen = Math.hypot(vx, vy);
      if (vLen > 4) {
        candidateDirs.push({ ux: vx / vLen, uy: vy / vLen });
      }
    }
  }

  let bestDir: { ux: number; uy: number } | null = null;
  let bestAbsDot = -1;

  for (const dir of candidateDirs) {
    const dot = Math.abs(ux * dir.ux + uy * dir.uy);
    if (dot > bestAbsDot) {
      bestAbsDot = dot;
      bestDir = dir;
    }
  }

  return bestDir;
}
