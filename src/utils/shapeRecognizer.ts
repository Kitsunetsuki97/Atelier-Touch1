export interface Point2D {
  x: number;
  y: number;
}

export type RecognizedShape =
  | {
      kind: 'line';
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      label: string;
    }
  | {
      kind: 'arc';
      x0: number;
      y0: number;
      cx: number;
      cy: number;
      x1: number;
      y1: number;
      /** Signed perpendicular height of Bezier control point divided by chord length */
      bulgeRatio: number;
      /** Parallel offset of Bezier control point along chord from midpoint divided by chord length */
      alongRatio: number;
      label: string;
    }
  | {
      kind: 'circle';
      cx: number;
      cy: number;
      radius: number;
      label: string;
    }
  | {
      kind: 'oval';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      angle: number;
      label: string;
    }
  | {
      kind: 'triangle';
      vertices: [Point2D, Point2D, Point2D];
      label: string;
    }
  | {
      kind: 'square';
      vertices: [Point2D, Point2D, Point2D, Point2D];
      isSquare: boolean;
      label: string;
    }
  | {
      kind: 'polygon';
      vertices: Point2D[];
      label: string;
    };

export interface TransformedShapeResult {
  shape: RecognizedShape;
  constraintStepKey: string | null;
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function clampVal(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function snapAngle15Deg(angleRad: number): { rad: number; deg: number } {
  const step = Math.PI / 12; // 15°
  const snappedIdx = Math.round(angleRad / step);
  const rad = snappedIdx * step;
  const deg = (((snappedIdx * 15) % 360) + 360) % 360;
  return { rad, deg };
}

function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

function polylineLength(pts: Point2D[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += dist(pts[i - 1], pts[i]);
  }
  return len;
}

function resamplePolyline(pts: Point2D[], count: number): Point2D[] {
  if (pts.length < 2) return pts.slice();
  const total = polylineLength(pts);
  if (total < 1e-3) return [pts[0]];

  const step = total / (count - 1);
  const out: Point2D[] = [{ ...pts[0] }];
  let accum = 0;
  let prev = pts[0];

  for (let i = 1; i < pts.length; i++) {
    const curr = pts[i];
    let segLen = dist(prev, curr);
    while (accum + segLen >= step && out.length < count) {
      const remain = step - accum;
      const ratio = segLen > 1e-6 ? remain / segLen : 0;
      const np = {
        x: prev.x + (curr.x - prev.x) * ratio,
        y: prev.y + (curr.y - prev.y) * ratio,
      };
      out.push(np);
      prev = np;
      segLen = dist(prev, curr);
      accum = 0;
    }
    accum += segLen;
    prev = curr;
  }

  while (out.length < count) {
    out.push({ ...pts[pts.length - 1] });
  }
  return out;
}

function rdpSimplify(pts: Point2D[], epsilon: number): Point2D[] {
  if (pts.length <= 2) return pts.slice();
  let maxDist = 0;
  let splitIdx = 0;
  const start = pts[0];
  const end = pts[pts.length - 1];

  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointToSegmentDist(pts[i], start, end);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSimplify(pts.slice(0, splitIdx + 1), epsilon);
    const right = rdpSimplify(pts.slice(splitIdx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [start, end];
}

function extractClosedCorners(
  resampled: Point2D[],
  bboxDiag: number,
  epsilonFactor: number
): Point2D[] {
  const start = resampled[0];
  let farIdx = Math.floor(resampled.length / 2);
  let farDist = -1;
  for (let i = 1; i < resampled.length; i++) {
    const d = dist(start, resampled[i]);
    if (d > farDist) {
      farDist = d;
      farIdx = i;
    }
  }

  const eps = bboxDiag * epsilonFactor;
  const firstHalf = rdpSimplify(resampled.slice(0, farIdx + 1), eps);
  const secondHalf = rdpSimplify([...resampled.slice(farIdx), resampled[0]], eps);
  const corners = [...firstHalf.slice(0, -1), ...secondHalf.slice(0, -1)];

  const minEdge = bboxDiag * 0.14;
  let changed = true;
  let guard = 0;
  while (changed && corners.length > 3 && guard < 16) {
    changed = false;
    guard++;

    for (let i = 0; i < corners.length; i++) {
      const next = (i + 1) % corners.length;
      if (dist(corners[i], corners[next]) < minEdge) {
        corners[i] = {
          x: (corners[i].x + corners[next].x) * 0.5,
          y: (corners[i].y + corners[next].y) * 0.5,
        };
        corners.splice(next, 1);
        changed = true;
        break;
      }
    }
    if (changed) continue;

    let flattestIdx = -1;
    let maxCos = Math.cos((26 * Math.PI) / 180);
    for (let i = 0; i < corners.length; i++) {
      const prev = corners[(i - 1 + corners.length) % corners.length];
      const curr = corners[i];
      const next = corners[(i + 1) % corners.length];
      const v1x = curr.x - prev.x;
      const v1y = curr.y - prev.y;
      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      if (l1 < 1e-4 || l2 < 1e-4) continue;
      const cosTurn = (v1x * v2x + v1y * v2y) / (l1 * l2);
      if (cosTurn > maxCos) {
        maxCos = cosTurn;
        flattestIdx = i;
      }
    }
    if (flattestIdx >= 0) {
      corners.splice(flattestIdx, 1);
      changed = true;
    }
  }

  return corners;
}

function meanDistToPolygon(pts: Point2D[], vertices: Point2D[]): number {
  let sum = 0;
  const n = vertices.length;
  for (const p of pts) {
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const d = pointToSegmentDist(p, vertices[i], vertices[(i + 1) % n]);
      if (d < best) best = d;
    }
    sum += best;
  }
  return sum / Math.max(1, pts.length);
}

/**
 * Fits a clean single-arch quadratic Bezier curve to an open freehand curve.
 * Uses exact closed-form least-squares for the quadratic control point and rejects
 * S-curves, zigzags, or sharp V-kinks.
 */
function fitSmoothArc(
  rawPoints: Point2D[],
  pathLen: number,
  startEndDist: number
): Extract<RecognizedShape, { kind: 'arc' }> | null {
  if (startEndDist < 30 || startEndDist < pathLen * 0.34) return null;

  const resampled = resamplePolyline(rawPoints, 48);
  const n = resampled.length;
  if (n < 12) return null;

  const p0 = resampled[0];
  const p1 = resampled[n - 1];
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const chordLen = Math.hypot(dx, dy);
  if (chordLen < 28) return null;

  const tx = dx / chordLen;
  const ty = dy / chordLen;
  const nx = -ty;
  const ny = tx;

  let maxPosH = 0;
  let maxNegH = 0;
  for (let i = 2; i < n - 2; i++) {
    const rx = resampled[i].x - p0.x;
    const ry = resampled[i].y - p0.y;
    const h = rx * nx + ry * ny;
    if (h > maxPosH) maxPosH = h;
    if (-h > maxNegH) maxNegH = -h;
  }

  const dominantPeak = Math.max(maxPosH, maxNegH);
  const minorPeak = Math.min(maxPosH, maxNegH);

  // Must have clear curve bulge and stay consistently on one side of the chord (no S-waves)
  if (dominantPeak < Math.max(9, chordLen * 0.06)) return null;
  if (minorPeak > dominantPeak * 0.25) return null;

  // Reject sharp V-corners by inspecting turn angles on a coarse 10-segment skeleton
  const coarse = resamplePolyline(resampled, 11);
  let sharpestCos = 1;
  for (let i = 1; i < coarse.length - 1; i++) {
    const ax = coarse[i].x - coarse[i - 1].x;
    const ay = coarse[i].y - coarse[i - 1].y;
    const bx = coarse[i + 1].x - coarse[i].x;
    const by = coarse[i + 1].y - coarse[i].y;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (la < 1e-4 || lb < 1e-4) continue;
    const c = (ax * bx + ay * by) / (la * lb);
    if (c < sharpestCos) sharpestCos = c;
  }
  if (sharpestCos < 0.08) return null; // >85° sudden kink is a corner, not a smooth curve

  // Closed-form least squares quadratic Bezier control point C:
  // B(t) = (1-t)^2 P0 + 2(1-t)t C + t^2 P1
  let sumW2 = 0;
  let sumWx = 0;
  let sumWy = 0;
  for (let i = 1; i < n - 1; i++) {
    const t = i / (n - 1);
    const omt = 1 - t;
    const w = 2 * omt * t;
    const rx = resampled[i].x - omt * omt * p0.x - t * t * p1.x;
    const ry = resampled[i].y - omt * omt * p0.y - t * t * p1.y;
    sumW2 += w * w;
    sumWx += w * rx;
    sumWy += w * ry;
  }
  if (sumW2 < 1e-5) return null;

  const cx = sumWx / sumW2;
  const cy = sumWy / sumW2;

  // Validate fit residuals against the quadratic Bezier curve
  let errSum = 0;
  let maxErr = 0;
  for (let i = 1; i < n - 1; i++) {
    const t = i / (n - 1);
    const omt = 1 - t;
    const bx = omt * omt * p0.x + 2 * omt * t * cx + t * t * p1.x;
    const by = omt * omt * p0.y + 2 * omt * t * cy + t * t * p1.y;
    const e = Math.hypot(resampled[i].x - bx, resampled[i].y - by);
    errSum += e;
    if (e > maxErr) maxErr = e;
  }

  const meanNormErr = errSum / (n - 2) / Math.max(1, pathLen);
  const maxNormErr = maxErr / Math.max(1, pathLen);
  if (meanNormErr > 0.052 || maxNormErr > 0.125) return null;

  const midX = (p0.x + p1.x) * 0.5;
  const midY = (p0.y + p1.y) * 0.5;
  const relCx = cx - midX;
  const relCy = cy - midY;
  const bulgeRatio = clampVal((relCx * nx + relCy * ny) / chordLen, -1.8, 1.8);
  const alongRatio = clampVal((relCx * tx + relCy * ty) / chordLen, -0.36, 0.36);

  return {
    kind: 'arc',
    x0: p0.x,
    y0: p0.y,
    cx: midX + tx * alongRatio * chordLen + nx * bulgeRatio * chordLen,
    cy: midY + ty * alongRatio * chordLen + ny * bulgeRatio * chordLen,
    x1: p1.x,
    y1: p1.y,
    bulgeRatio,
    alongRatio,
    label: 'Arc',
  };
}

function fitOrientedOval(
  resampled: Point2D[],
  bboxDiag: number
): {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  angle: number;
  aspect: number;
  normErr: number;
} {
  const n = resampled.length;
  let cx = 0;
  let cy = 0;
  for (const p of resampled) {
    cx += p.x;
    cy += p.y;
  }
  cx /= n;
  cy /= n;

  // 2x2 covariance matrix for principal ellipse axis orientation
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of resampled) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  sxx /= n;
  syy /= n;
  sxy /= n;

  let angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  // Snap nearly horizontal / vertical ovals to clean 0° or 90°
  const quarter = Math.PI / 2;
  const nearestAxis = Math.round(angle / quarter) * quarter;
  if (Math.abs(angle - nearestAxis) < (12 * Math.PI) / 180) {
    angle = nearestAxis;
  }

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  for (const p of resampled) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const u = dx * cos + dy * sin;
    const v = -dx * sin + dy * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  // Refine center from rotated bounding extents so asymmetric hand speed doesn't bias center
  const shiftU = (minU + maxU) * 0.5;
  const shiftV = (minV + maxV) * 0.5;
  cx += shiftU * cos - shiftV * sin;
  cy += shiftU * sin + shiftV * cos;

  const rx = Math.max(8, (maxU - minU) * 0.5);
  const ry = Math.max(8, (maxV - minV) * 0.5);

  // Measure mean radial distance to the fitted ellipse perimeter
  let errSum = 0;
  for (const p of resampled) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const u = dx * cos + dy * sin;
    const v = -dx * sin + dy * cos;
    const theta = Math.atan2(v / ry, u / rx);
    const ex = Math.cos(theta) * rx;
    const ey = Math.sin(theta) * ry;
    errSum += Math.hypot(u - ex, v - ey);
  }

  const normErr = errSum / n / Math.max(1, bboxDiag);
  const aspect = Math.min(rx, ry) / Math.max(rx, ry);

  return { cx, cy, rx, ry, angle, aspect, normErr };
}

function buildCleanOrientedQuad(
  resampled: Point2D[],
  corners: Point2D[]
): { vertices: [Point2D, Point2D, Point2D, Point2D]; isSquare: boolean } {
  let bestAngle = 0;
  let longest = -1;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    const len = dist(a, b);
    if (len > longest) {
      longest = len;
      bestAngle = Math.atan2(b.y - a.y, b.x - a.x);
    }
  }

  const quarterTurn = Math.PI / 2;
  const nearestAxis = Math.round(bestAngle / quarterTurn) * quarterTurn;
  if (Math.abs(bestAngle - nearestAxis) < (14 * Math.PI) / 180) {
    bestAngle = nearestAxis;
  }

  const cos = Math.cos(bestAngle);
  const sin = Math.sin(bestAngle);

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  for (const p of resampled) {
    const u = p.x * cos + p.y * sin;
    const v = -p.x * sin + p.y * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  let w = maxU - minU;
  let h = maxV - minV;
  const cu = (minU + maxU) * 0.5;
  const cv = (minV + maxV) * 0.5;

  const aspect = w > 1 && h > 1 ? Math.min(w, h) / Math.max(w, h) : 1;
  const isSquare = aspect >= 0.8;
  if (isSquare) {
    const side = (w + h) * 0.5;
    w = side;
    h = side;
  }

  const hw = w * 0.5;
  const hh = h * 0.5;
  const localCorners: [number, number][] = [
    [cu - hw, cv - hh],
    [cu + hw, cv - hh],
    [cu + hw, cv + hh],
    [cu - hw, cv + hh],
  ];

  const world = localCorners.map(([u, v]) => ({
    x: u * cos - v * sin,
    y: u * sin + v * cos,
  })) as [Point2D, Point2D, Point2D, Point2D];

  return { vertices: world, isSquare };
}

function polygonCentroid(vertices: Point2D[]): Point2D {
  if (vertices.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const v of vertices) {
    sx += v.x;
    sy += v.y;
  }
  return { x: sx / vertices.length, y: sy / vertices.length };
}

function buildRegularPolygonVertices(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  startAngle: number
): Point2D[] {
  const out: Point2D[] = [];
  for (let i = 0; i < sides; i++) {
    const a = startAngle + (i / sides) * Math.PI * 2;
    out.push({
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius,
    });
  }
  return out;
}

/**
 * Procreate-style QuickShape recognizer:
 * Analyzes a completed freehand stroke and recognizes clean Straight Lines,
 * Smooth Curves / Arcs, Circles, Ovals (including angled ellipses),
 * Squares/Rectangles, Triangles, and clean 5–6 sided Polygons.
 */
export function recognizeDrawnShape(rawPoints: Point2D[]): RecognizedShape | null {
  if (rawPoints.length < 6) return null;

  const pathLen = polylineLength(rawPoints);
  if (pathLen < 38) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of rawPoints) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const bboxW = maxX - minX;
  const bboxH = maxY - minY;
  const bboxDiag = Math.hypot(bboxW, bboxH);
  if (bboxDiag < 26) return null;

  const first = rawPoints[0];
  const last = rawPoints[rawPoints.length - 1];
  const startEndDist = dist(first, last);

  // 1. Straight Line detection (tight threshold so gentle deliberate curves promote to Smooth Arc)
  if (startEndDist > pathLen * 0.88 && startEndDist > 34) {
    let maxDev = 0;
    for (const p of rawPoints) {
      const d = pointToSegmentDist(p, first, last);
      if (d > maxDev) maxDev = d;
    }
    if (maxDev < Math.max(10, startEndDist * 0.082)) {
      return {
        kind: 'line',
        x0: first.x,
        y0: first.y,
        x1: last.x,
        y1: last.y,
        label: 'Line',
      };
    }
  }

  // 2. Closed shape detection: Circle, Oval, Triangle, Square / Rectangle, Pentagon / Hexagon
  const isClosed =
    startEndDist < Math.max(64, bboxDiag * 0.46) && pathLen > bboxDiag * 1.82;

  if (!isClosed) {
    // 2b. Open Smooth Arc / Curve detection (quadratic Bezier arch)
    const arc = fitSmoothArc(rawPoints, pathLen, startEndDist);
    if (arc) return arc;

    // Fallback: looser straight line if user drew a slightly wobbly long straight line
    if (startEndDist > pathLen * 0.8 && startEndDist > 42) {
      let maxDev = 0;
      for (const p of rawPoints) {
        const d = pointToSegmentDist(p, first, last);
        if (d > maxDev) maxDev = d;
      }
      if (maxDev < Math.max(15, startEndDist * 0.13)) {
        return {
          kind: 'line',
          x0: first.x,
          y0: first.y,
          x1: last.x,
          y1: last.y,
          label: 'Line',
        };
      }
    }
    return null;
  }

  const resampled = resamplePolyline(rawPoints, 76);

  // Candidate A: Oriented Oval & Circle
  const oval = fitOrientedOval(resampled, bboxDiag);
  const meanR = (oval.rx + oval.ry) * 0.5;
  let circleErrSum = 0;
  for (const p of resampled) {
    circleErrSum += Math.abs(Math.hypot(p.x - oval.cx, p.y - oval.cy) - meanR);
  }
  const circleNormErr = circleErrSum / resampled.length / bboxDiag;
  const circleValid = meanR > 16 && oval.aspect >= 0.83 && circleNormErr < 0.085;
  const ovalValid =
    Math.min(oval.rx, oval.ry) > 10 &&
    oval.aspect >= 0.18 &&
    oval.aspect < 0.83 &&
    oval.normErr < 0.082;

  // Candidate B, C & D: Polygon corners (Triangle / Square / Rectangle / 5-6 sided Polygon)
  let bestTriangle: { vertices: [Point2D, Point2D, Point2D]; err: number } | null = null;
  let bestQuad: {
    vertices: [Point2D, Point2D, Point2D, Point2D];
    isSquare: boolean;
    err: number;
  } | null = null;
  let bestPoly: { vertices: Point2D[]; err: number } | null = null;

  for (const epsFactor of [0.064, 0.084, 0.106]) {
    const corners = extractClosedCorners(resampled, bboxDiag, epsFactor);

    if (corners.length === 3) {
      const triVerts: [Point2D, Point2D, Point2D] = [corners[0], corners[1], corners[2]];
      const e0 = dist(triVerts[0], triVerts[1]);
      const e1 = dist(triVerts[1], triVerts[2]);
      const e2 = dist(triVerts[2], triVerts[0]);
      if (Math.min(e0, e1, e2) > bboxDiag * 0.2) {
        const err = meanDistToPolygon(resampled, triVerts) / bboxDiag;
        if (!bestTriangle || err < bestTriangle.err) {
          bestTriangle = { vertices: triVerts, err };
        }
      }
    } else if (corners.length === 4) {
      const quad = buildCleanOrientedQuad(resampled, corners);
      const err = meanDistToPolygon(resampled, quad.vertices) / bboxDiag;
      if (!bestQuad || err < bestQuad.err) {
        bestQuad = { ...quad, err };
      }
    } else if (corners.length === 5 || corners.length === 6) {
      let minSide = Infinity;
      for (let i = 0; i < corners.length; i++) {
        minSide = Math.min(minSide, dist(corners[i], corners[(i + 1) % corners.length]));
      }
      if (minSide > bboxDiag * 0.17) {
        const err = meanDistToPolygon(resampled, corners) / bboxDiag;
        if (!bestPoly || err < bestPoly.err) {
          bestPoly = { vertices: corners, err };
        }
      }
    }
  }

  if (!bestQuad) {
    const roughCorners = extractClosedCorners(resampled, bboxDiag, 0.06);
    if (roughCorners.length >= 4 && roughCorners.length <= 6) {
      const quad = buildCleanOrientedQuad(resampled, roughCorners);
      const err = meanDistToPolygon(resampled, quad.vertices) / bboxDiag;
      if (err < 0.056) {
        bestQuad = { ...quad, err };
      }
    }
  }

  const candidates: { score: number; shape: RecognizedShape }[] = [];

  if (circleValid) {
    candidates.push({
      score: circleNormErr * 0.92,
      shape: {
        kind: 'circle',
        cx: oval.cx,
        cy: oval.cy,
        radius: meanR,
        label: 'Circle',
      },
    });
  } else if (ovalValid) {
    candidates.push({
      score: oval.normErr * 0.95,
      shape: {
        kind: 'oval',
        cx: oval.cx,
        cy: oval.cy,
        rx: oval.rx,
        ry: oval.ry,
        angle: oval.angle,
        label: 'Oval',
      },
    });
  }

  if (bestTriangle && bestTriangle.err < 0.086) {
    candidates.push({
      score: bestTriangle.err,
      shape: {
        kind: 'triangle',
        vertices: bestTriangle.vertices,
        label: 'Triangle',
      },
    });
  }

  if (bestQuad && bestQuad.err < 0.086) {
    candidates.push({
      score: bestQuad.err,
      shape: {
        kind: 'square',
        vertices: bestQuad.vertices,
        isSquare: bestQuad.isSquare,
        label: bestQuad.isSquare ? 'Square' : 'Rectangle',
      },
    });
  }

  // Only promote 5-6 sided polygon when it beats circle/oval noticeably (crisp straight edges)
  if (bestPoly && bestPoly.err < 0.045) {
    const sideCount = bestPoly.vertices.length;
    candidates.push({
      score: bestPoly.err * 1.12,
      shape: {
        kind: 'polygon',
        vertices: bestPoly.vertices,
        label: sideCount === 5 ? 'Pentagon' : 'Hexagon',
      },
    });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => a.score - b.score);
  return candidates[0].shape;
}

/**
 * Live Procreate-style post-snap adjustment:
 * - Dragging stretches/rotates lines & smooth arcs from their start anchor, or scales/rotates
 *   circles, ovals, and polygons around their center.
 * - Holding a second finger (`constrained = true`) locks lines/arcs/polygons to 15° increments,
 *   turns arcs into symmetric circular arcs, ovals into perfect circles, rectangles into squares,
 *   and triangles/polygons into regular shapes.
 */
export function transformSnappedShape(
  base: RecognizedShape,
  dragStart: Point2D,
  current: Point2D,
  constrained: boolean
): TransformedShapeResult {
  if (base.kind === 'line') {
    const dx = current.x - base.x0;
    const dy = current.y - base.y0;
    const len = Math.max(8, Math.hypot(dx, dy));
    if (constrained) {
      const snapped = snapAngle15Deg(Math.atan2(dy, dx));
      return {
        shape: {
          kind: 'line',
          x0: base.x0,
          y0: base.y0,
          x1: base.x0 + Math.cos(snapped.rad) * len,
          y1: base.y0 + Math.sin(snapped.rad) * len,
          label: `Line · ${snapped.deg}°`,
        },
        constraintStepKey: `line-${snapped.deg}`,
      };
    }
    return {
      shape: {
        kind: 'line',
        x0: base.x0,
        y0: base.y0,
        x1: current.x,
        y1: current.y,
        label: 'Line',
      },
      constraintStepKey: null,
    };
  }

  if (base.kind === 'arc') {
    const dx = current.x - base.x0;
    const dy = current.y - base.y0;
    const chordLen = Math.max(14, Math.hypot(dx, dy));
    let rawAngle = Math.atan2(dy, dx);
    let deg: number | null = null;
    if (constrained) {
      const snapped = snapAngle15Deg(rawAngle);
      rawAngle = snapped.rad;
      deg = snapped.deg;
    }
    const tx = Math.cos(rawAngle);
    const ty = Math.sin(rawAngle);
    const nx = -ty;
    const ny = tx;
    const x1 = base.x0 + tx * chordLen;
    const y1 = base.y0 + ty * chordLen;
    const midX = (base.x0 + x1) * 0.5;
    const midY = (base.y0 + y1) * 0.5;
    // In constrained mode, symmetrize into a clean circular arch
    const along = constrained ? 0 : base.alongRatio;
    const bulge = constrained
      ? Math.sign(base.bulgeRatio || 1) * clampVal(Math.abs(base.bulgeRatio), 0.18, 1.0)
      : base.bulgeRatio;
    const cx = midX + tx * along * chordLen + nx * bulge * chordLen;
    const cy = midY + ty * along * chordLen + ny * bulge * chordLen;
    return {
      shape: {
        kind: 'arc',
        x0: base.x0,
        y0: base.y0,
        cx,
        cy,
        x1,
        y1,
        bulgeRatio: bulge,
        alongRatio: along,
        label: constrained && deg !== null ? `Arc · ${deg}°` : 'Arc',
      },
      constraintStepKey: constrained && deg !== null ? `arc-${deg}` : null,
    };
  }

  if (base.kind === 'circle') {
    const center = { x: base.cx, y: base.cy };
    const startDist = Math.max(12, dist(center, dragStart));
    const currDist = Math.max(8, dist(center, current));
    const rawR = Math.max(8, base.radius * (currDist / startDist));
    if (constrained) {
      const snappedR = Math.max(10, Math.round(rawR / 10) * 10);
      return {
        shape: {
          kind: 'circle',
          cx: base.cx,
          cy: base.cy,
          radius: snappedR,
          label: `Circle · ${snappedR}px`,
        },
        constraintStepKey: `circle-${snappedR}`,
      };
    }
    return {
      shape: {
        kind: 'circle',
        cx: base.cx,
        cy: base.cy,
        radius: rawR,
        label: 'Circle',
      },
      constraintStepKey: null,
    };
  }

  if (base.kind === 'oval') {
    const center = { x: base.cx, y: base.cy };
    const startDist = Math.max(12, dist(center, dragStart));
    const currDist = Math.max(8, dist(center, current));
    const scale = clampVal(currDist / startDist, 0.18, 6);
    const startAng = Math.atan2(dragStart.y - center.y, dragStart.x - center.x);
    const currAng = Math.atan2(current.y - center.y, current.x - center.x);
    const dAng = currAng - startAng;

    if (constrained) {
      const radius = Math.max(8, ((base.rx + base.ry) * 0.5) * scale);
      return {
        shape: {
          kind: 'circle',
          cx: base.cx,
          cy: base.cy,
          radius,
          label: 'Circle',
        },
        constraintStepKey: 'oval-to-circle',
      };
    }
    return {
      shape: {
        kind: 'oval',
        cx: base.cx,
        cy: base.cy,
        rx: Math.max(6, base.rx * scale),
        ry: Math.max(6, base.ry * scale),
        angle: base.angle + dAng,
        label: 'Oval',
      },
      constraintStepKey: null,
    };
  }

  // Polygons: triangle, square/rectangle, pentagon/hexagon
  const verts = base.vertices;
  const center = polygonCentroid(verts);
  const startDist = Math.max(12, dist(center, dragStart));
  const currDist = Math.max(8, dist(center, current));
  const scale = clampVal(currDist / startDist, 0.18, 6);
  const startAng = Math.atan2(dragStart.y - center.y, dragStart.x - center.x);
  const currAng = Math.atan2(current.y - center.y, current.x - center.x);
  const dAng = currAng - startAng;

  if (constrained) {
    let meanR = 0;
    for (const v of verts) {
      meanR += dist(center, v);
    }
    meanR = Math.max(10, (meanR / Math.max(1, verts.length)) * scale);

    if (base.kind === 'square') {
      const baseEdgeAng = Math.atan2(verts[1].y - verts[0].y, verts[1].x - verts[0].x);
      const snapped = snapAngle15Deg(baseEdgeAng + dAng);
      const halfSide = meanR / Math.SQRT2;
      const cos = Math.cos(snapped.rad);
      const sin = Math.sin(snapped.rad);
      const corners: [number, number][] = [
        [-halfSide, -halfSide],
        [halfSide, -halfSide],
        [halfSide, halfSide],
        [-halfSide, halfSide],
      ];
      const nextVerts = corners.map(([u, v]) => ({
        x: center.x + u * cos - v * sin,
        y: center.y + u * sin + v * cos,
      })) as [Point2D, Point2D, Point2D, Point2D];
      return {
        shape: {
          kind: 'square',
          vertices: nextVerts,
          isSquare: true,
          label: `Square · ${snapped.deg}°`,
        },
        constraintStepKey: `square-${snapped.deg}`,
      };
    }

    const baseFirstAng = Math.atan2(verts[0].y - center.y, verts[0].x - center.x);
    const snapped = snapAngle15Deg(baseFirstAng + dAng);
    const regVerts = buildRegularPolygonVertices(
      center.x,
      center.y,
      meanR,
      verts.length,
      snapped.rad
    );
    if (base.kind === 'triangle') {
      return {
        shape: {
          kind: 'triangle',
          vertices: regVerts as [Point2D, Point2D, Point2D],
          label: `Equilateral · ${snapped.deg}°`,
        },
        constraintStepKey: `tri-${snapped.deg}`,
      };
    }
    return {
      shape: {
        kind: 'polygon',
        vertices: regVerts,
        label: `${base.label} · ${snapped.deg}°`,
      },
      constraintStepKey: `poly-${verts.length}-${snapped.deg}`,
    };
  }

  const cos = Math.cos(dAng);
  const sin = Math.sin(dAng);
  const transformedVerts = verts.map((v) => {
    const rx = (v.x - center.x) * scale;
    const ry = (v.y - center.y) * scale;
    return {
      x: center.x + rx * cos - ry * sin,
      y: center.y + rx * sin + ry * cos,
    };
  });

  if (base.kind === 'triangle') {
    return {
      shape: {
        kind: 'triangle',
        vertices: transformedVerts as [Point2D, Point2D, Point2D],
        label: base.label,
      },
      constraintStepKey: null,
    };
  }
  if (base.kind === 'square') {
    return {
      shape: {
        kind: 'square',
        vertices: transformedVerts as [Point2D, Point2D, Point2D, Point2D],
        isSquare: base.isSquare,
        label: base.label,
      },
      constraintStepKey: null,
    };
  }
  return {
    shape: {
      kind: 'polygon',
      vertices: transformedVerts,
      label: base.label,
    },
    constraintStepKey: null,
  };
}
