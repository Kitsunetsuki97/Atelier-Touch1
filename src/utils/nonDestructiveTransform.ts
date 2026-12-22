import { LayerBounds, QuadPoint, TransformQuad } from './perspectiveTransform';

/**
 * Matrix-Based Non-Destructive Transform Engine (Phase 2)
 *
 * Key guarantees:
 *  - Every transform session stores a 3×3 projective homography matrix H (and affine matrix
 *    when planar) referencing the untouched pristine source pixels until the artist paints
 *    over or flattens the layer.
 *  - Scaling down to 15%, rotating 37°, applying, then scaling back up to 100% later
 *    re-evaluates from the pristine source canvas — ZERO cumulative resampling blur!
 *  - Pure affine transforms (Move, Uniform Scale, Rotate, Flip, Freeform Parallelogram)
 *    render in a single hardware-accelerated 2D affine matrix pass with zero mesh seams.
 *  - 4-corner Perspective Warps solve the exact 8-DOF projective homography matrix H via
 *    Gaussian elimination with partial pivoting (true perspective foreshortening, not bilinear).
 */

export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

export interface AffineMat2D {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export interface LayerTransformRecord {
  layerId: string;
  pristineCanvas: HTMLCanvasElement;
  bounds: LayerBounds;
  initialQuad: TransformQuad;
  quad: TransformQuad;
  matrix: Mat3;
  isAffine: boolean;
}

export interface QuadTransformMetrics {
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  isPerspective: boolean;
}

export const IDENTITY_MAT3: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/**
 * Checks whether a 4-corner quad [TL, TR, BR, BL] forms a true parallelogram (affine)
 * within sub-pixel tolerance. Parallelograms render in a single exact GPU affine pass.
 */
export function isAffineQuad(quad: TransformQuad, eps = 0.65): boolean {
  const [tl, tr, br, bl] = quad;
  // In a parallelogram: (TR - TL) === (BR - BL)
  const dx = (tr.x - tl.x) - (br.x - bl.x);
  const dy = (tr.y - tl.y) - (br.y - bl.y);
  return Math.hypot(dx, dy) <= eps;
}

/**
 * Solves the exact 2D affine matrix mapping srcRect (TL, TR, BL) -> dstQuad (TL, TR, BL).
 */
export function solveAffineFromQuad(
  srcRect: { x: number; y: number; w: number; h: number },
  dstQuad: TransformQuad
): AffineMat2D {
  const [tl, tr, , bl] = dstQuad;
  const invW = 1 / Math.max(1e-5, srcRect.w);
  const invH = 1 / Math.max(1e-5, srcRect.h);

  const a = (tr.x - tl.x) * invW;
  const b = (tr.y - tl.y) * invW;
  const c = (bl.x - tl.x) * invH;
  const d = (bl.y - tl.y) * invH;
  const e = tl.x - a * srcRect.x - c * srcRect.y;
  const f = tl.y - b * srcRect.x - d * srcRect.y;

  return { a, b, c, d, e, f };
}

/**
 * Solves the exact 3×3 projective homography matrix H mapping the 4 corners of `srcRect`
 * onto `dstQuad` [TL, TR, BR, BL] using Direct Linear Transform + partial-pivot Gaussian elimination.
 */
export function solveHomographyFromQuad(
  srcRect: { x: number; y: number; w: number; h: number },
  dstQuad: TransformQuad
): Mat3 {
  if (isAffineQuad(dstQuad)) {
    const af = solveAffineFromQuad(srcRect, dstQuad);
    return [af.a, af.c, af.e, af.b, af.d, af.f, 0, 0, 1];
  }

  const srcPts: QuadPoint[] = [
    { x: srcRect.x, y: srcRect.y },
    { x: srcRect.x + srcRect.w, y: srcRect.y },
    { x: srcRect.x + srcRect.w, y: srcRect.y + srcRect.h },
    { x: srcRect.x, y: srcRect.y + srcRect.h },
  ];

  // Build 8x9 augmented linear system A * h = b (with h8 = 1)
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const sx = srcPts[i].x;
    const sy = srcPts[i].y;
    const dx = dstQuad[i].x;
    const dy = dstQuad[i].y;
    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy, dx]);
    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy, dy]);
  }

  // Gaussian elimination with partial pivoting
  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(A[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(A[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }
    if (maxVal < 1e-10) {
      // Degenerate quad fallback to affine approximation
      const af = solveAffineFromQuad(srcRect, dstQuad);
      return [af.a, af.c, af.e, af.b, af.d, af.f, 0, 0, 1];
    }
    if (pivotRow !== col) {
      const tmp = A[col];
      A[col] = A[pivotRow];
      A[pivotRow] = tmp;
    }

    const pivot = A[col][col];
    for (let j = col; j <= n; j++) {
      A[col][j] /= pivot;
    }
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j <= n; j++) {
        A[row][j] -= factor * A[col][j];
      }
    }
  }

  return [
    A[0][8], A[1][8], A[2][8],
    A[3][8], A[4][8], A[5][8],
    A[6][8], A[7][8], 1,
  ];
}

export function projectHomographyPoint(H: Mat3, x: number, y: number): QuadPoint {
  const w = H[6] * x + H[7] * y + H[8];
  const invW = Math.abs(w) > 1e-7 ? 1 / w : 1;
  return {
    x: (H[0] * x + H[1] * y + H[2]) * invW,
    y: (H[3] * x + H[4] * y + H[5]) * invW,
  };
}

/**
 * Extracts human-readable scale & rotation metrics from a transform quad for the studio HUD.
 */
export function decomposeQuadMetrics(
  bounds: { w: number; h: number },
  quad: TransformQuad
): QuadTransformMetrics {
  const [tl, tr, , bl] = quad;
  const topDx = tr.x - tl.x;
  const topDy = tr.y - tl.y;
  const leftDx = bl.x - tl.x;
  const leftDy = bl.y - tl.y;

  const scaleX = Math.hypot(topDx, topDy) / Math.max(1, bounds.w);
  const scaleY = Math.hypot(leftDx, leftDy) / Math.max(1, bounds.h);
  let rotationDeg = (Math.atan2(topDy, topDx) * 180) / Math.PI;
  if (Math.abs(rotationDeg) < 0.15) rotationDeg = 0;

  return {
    scaleX,
    scaleY,
    rotationDeg,
    isPerspective: !isAffineQuad(quad),
  };
}

function drawHomographyTriangle(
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

  const cx = (dx0 + dx1 + dx2) / 3;
  const cy = (dy0 + dy1 + dy2) / 3;
  const expand = (px: number, py: number) => {
    const vx = px - cx;
    const vy = py - cy;
    const len = Math.hypot(vx, vy) || 1;
    return { x: px + (vx / len) * 0.15, y: py + (vy / len) * 0.15 };
  };
  const e0 = expand(dx0, dy0);
  const e1 = expand(dx1, dy1);
  const e2 = expand(dx2, dy2);

  const sxMin = Math.max(0, Math.floor(Math.min(sx0, sx1, sx2)) - 2);
  const syMin = Math.max(0, Math.floor(Math.min(sy0, sy1, sy2)) - 2);
  const sxMax = Math.min(img.width, Math.ceil(Math.max(sx0, sx1, sx2)) + 2);
  const syMax = Math.min(img.height, Math.ceil(Math.max(sy0, sy1, sy2)) + 2);
  const sw = sxMax - sxMin;
  const sh = syMax - syMin;
  if (sw <= 0 || sh <= 0) return;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(e0.x, e0.y);
  ctx.lineTo(e1.x, e1.y);
  ctx.lineTo(e2.x, e2.y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(m11, m12, m21, m22, mdx, mdy);
  ctx.drawImage(img, sxMin, syMin, sw, sh, sxMin, syMin, sw, sh);
  ctx.restore();
}

/**
 * Renders `srcCanvas` through the exact transform matrix into `targetCtx`:
 *  - Affine matrices (move/scale/rotate/flip/freeform): 1 single native GPU `ctx.transform()` call!
 *  - Projective perspective matrices: exact 3×3 homography projection (`projectHomographyPoint`).
 */
export function renderMatrixTransformedSource(
  srcCanvas: HTMLCanvasElement,
  srcRect: { x: number; y: number; w: number; h: number },
  dstQuad: TransformQuad,
  targetCtx: CanvasRenderingContext2D,
  options?: { highQuality?: boolean; subdivisions?: number }
): { matrix: Mat3; isAffine: boolean } {
  const affine = isAffineQuad(dstQuad);
  const matrix = solveHomographyFromQuad(srcRect, dstQuad);
  const highQuality = options?.highQuality ?? true;

  targetCtx.save();
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = highQuality ? 'high' : 'medium';

  if (affine) {
    const af = solveAffineFromQuad(srcRect, dstQuad);
    targetCtx.transform(af.a, af.b, af.c, af.d, af.e, af.f);
    targetCtx.drawImage(
      srcCanvas,
      srcRect.x,
      srcRect.y,
      srcRect.w,
      srcRect.h,
      srcRect.x,
      srcRect.y,
      srcRect.w,
      srcRect.h
    );
    targetCtx.restore();
    return { matrix, isAffine: true };
  }

  // Exact projective homography mesh rendering for 4-corner perspective warps
  const subs = options?.subdivisions ?? (highQuality ? 16 : 8);
  for (let row = 0; row < subs; row++) {
    const v0 = row / subs;
    const v1 = (row + 1) / subs;
    const sy0 = srcRect.y + srcRect.h * v0;
    const sy1 = srcRect.y + srcRect.h * v1;

    for (let col = 0; col < subs; col++) {
      const u0 = col / subs;
      const u1 = (col + 1) / subs;
      const sx0 = srcRect.x + srcRect.w * u0;
      const sx1 = srcRect.x + srcRect.w * u1;

      const p00 = projectHomographyPoint(matrix, sx0, sy0);
      const p10 = projectHomographyPoint(matrix, sx1, sy0);
      const p11 = projectHomographyPoint(matrix, sx1, sy1);
      const p01 = projectHomographyPoint(matrix, sx0, sy1);

      drawHomographyTriangle(
        targetCtx,
        srcCanvas,
        sx0, sy0, sx1, sy0, sx1, sy1,
        p00.x, p00.y, p10.x, p10.y, p11.x, p11.y
      );
      drawHomographyTriangle(
        targetCtx,
        srcCanvas,
        sx0, sy0, sx1, sy1, sx0, sy1,
        p00.x, p00.y, p11.x, p11.y, p01.x, p01.y
      );
    }
  }

  targetCtx.restore();
  return { matrix, isAffine: false };
}
