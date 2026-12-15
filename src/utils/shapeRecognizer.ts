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
    };

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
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

/**
 * Procreate-style QuickShape recognizer:
 * Analyzes a completed freehand stroke and recognizes clean Straight Lines,
 * Circles, Ovals (including angled ellipses), Squares/Rectangles, and Triangles.
 */
export function recognizeDrawnShape(rawPoints: Point2D[]): RecognizedShape | null {
  if (rawPoints.length < 6) return null;

  const pathLen = polylineLength(rawPoints);
  if (pathLen < 42) return null;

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
  if (bboxDiag < 28) return null;

  const first = rawPoints[0];
  const last = rawPoints[rawPoints.length - 1];
  const startEndDist = dist(first, last);

  // 1. Straight Line detection
  if (startEndDist > pathLen * 0.8 && startEndDist > 36) {
    let maxDev = 0;
    for (const p of rawPoints) {
      const d = pointToSegmentDist(p, first, last);
      if (d > maxDev) maxDev = d;
    }
    if (maxDev < Math.max(14, startEndDist * 0.13)) {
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

  // 2. Closed shape detection: Circle, Oval, Triangle, Square / Rectangle
  const isClosed =
    startEndDist < Math.max(64, bboxDiag * 0.48) && pathLen > bboxDiag * 1.82;
  if (!isClosed) return null;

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

  // Candidate B & C: Polygon corners (Triangle / Square / Rectangle)
  let bestTriangle: { vertices: [Point2D, Point2D, Point2D]; err: number } | null = null;
  let bestQuad: {
    vertices: [Point2D, Point2D, Point2D, Point2D];
    isSquare: boolean;
    err: number;
  } | null = null;

  for (const epsFactor of [0.068, 0.088, 0.108]) {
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
      score: circleNormErr * 0.94,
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
      score: oval.normErr * 0.96,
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

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => a.score - b.score);
  return candidates[0].shape;
}
