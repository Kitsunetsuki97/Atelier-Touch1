import { LayerMeta, SymmetryMode, VectorInkPoint, VectorInkStroke } from '../types/studio';
import { clamp } from './color';

/**
 * Phase 3: Pressure-Sensitive Vector Ink Engine
 *
 * Generates smooth variable-width ribbon polygons from raw stylus/touch samples using
 * Catmull-Rom spline resampling, perpendicular normal offset rails, pressure & tip taper
 * modulation, and Ramer-Douglas-Peucker simplification.
 *
 * Strokes remain resolution-independent forever — they re-render crisply on 2x upscale,
 * support non-destructive line-weight rescaling & recoloring, vector stroke erasing,
 * and direct standalone SVG export.
 */

interface SampledRibbonPoint {
  x: number;
  y: number;
  radius: number;
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    const ox = px - ax;
    const oy = py - ay;
    return ox * ox + oy * oy;
  }
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ox = px - projX;
  const oy = py - projY;
  return ox * ox + oy * oy;
}

/**
 * Ramer-Douglas-Peucker polyline simplification that also preserves significant
 * pressure transitions so expressive ink swells stay faithful while keeping JSON compact.
 */
export function simplifyVectorPoints(
  points: VectorInkPoint[],
  epsilon = 0.85
): VectorInkPoint[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));

  const epsSq = epsilon * epsilon;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end <= start + 1) continue;

    const a = points[start];
    const b = points[end];
    let maxScore = 0;
    let splitIdx = -1;

    for (let i = start + 1; i < end; i++) {
      const p = points[i];
      const distSq = pointToSegmentDistSq(p.x, p.y, a.x, a.y, b.x, b.y);
      const t = (i - start) / (end - start);
      const interpP = a.pressure + (b.pressure - a.pressure) * t;
      const pDelta = Math.abs(p.pressure - interpP);
      // Combine geometric deviation + pressure deviation
      const score = distSq + (pDelta * 9.0) * (pDelta * 9.0);
      if (score > maxScore) {
        maxScore = score;
        splitIdx = i;
      }
    }

    if (splitIdx >= 0 && maxScore > epsSq) {
      keep[splitIdx] = 1;
      stack.push([start, splitIdx], [splitIdx, end]);
    }
  }

  const out: VectorInkPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) {
      const p = points[i];
      out.push({
        x: Math.round(p.x * 100) / 100,
        y: Math.round(p.y * 100) / 100,
        pressure: Math.round(clamp(p.pressure, 0.05, 1) * 1000) / 1000,
      });
    }
  }
  return out;
}

/**
 * Light Chaikin / Gaussian smoothing pass on stroke coordinates & pressure
 * controlled by the brush's streamline parameter.
 */
function smoothInputPoints(points: VectorInkPoint[], streamline: number): VectorInkPoint[] {
  if (points.length <= 2 || streamline <= 0.02) return points;
  const passes = streamline > 0.6 ? 2 : 1;
  const weight = clamp(streamline * 0.42, 0.05, 0.4);
  let cur = points;

  for (let pass = 0; pass < passes; pass++) {
    const next: VectorInkPoint[] = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++) {
      const prev = cur[i - 1];
      const curr = cur[i];
      const nxt = cur[i + 1];
      next.push({
        x: curr.x * (1 - weight) + ((prev.x + nxt.x) * 0.5) * weight,
        y: curr.y * (1 - weight) + ((prev.y + nxt.y) * 0.5) * weight,
        pressure: curr.pressure * (1 - weight) + ((prev.pressure + nxt.pressure) * 0.5) * weight,
      });
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

/**
 * Catmull-Rom spline resampling with cumulative arc-length taper modulation.
 */
function sampleVectorSpline(stroke: VectorInkStroke): SampledRibbonPoint[] {
  const pts = smoothInputPoints(stroke.points, stroke.streamline);
  const baseRadius = Math.max(0.6, stroke.baseSize * 0.5);

  if (pts.length === 0) return [];
  if (pts.length === 1) {
    const r = Math.max(0.5, baseRadius * clamp(pts[0].pressure, 0.15, 1));
    return [{ x: pts[0].x, y: pts[0].y, radius: r }];
  }

  // First resample along Catmull-Rom segments
  const rawSamples: { x: number; y: number; pressure: number; dist: number }[] = [];
  let totalDist = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(1, Math.min(28, Math.ceil(segLen / 3.5)));

    for (let s = 0; s < steps; s++) {
      if (i > 0 && s === 0) continue;
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;

      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const pressure = p1.pressure + (p2.pressure - p1.pressure) * t;

      if (rawSamples.length > 0) {
        const prev = rawSamples[rawSamples.length - 1];
        totalDist += Math.hypot(x - prev.x, y - prev.y);
      }
      rawSamples.push({ x, y, pressure, dist: totalDist });
    }
  }

  const last = pts[pts.length - 1];
  if (rawSamples.length > 0) {
    const prev = rawSamples[rawSamples.length - 1];
    totalDist += Math.hypot(last.x - prev.x, last.y - prev.y);
  }
  rawSamples.push({ x: last.x, y: last.y, pressure: last.pressure, dist: totalDist });

  // Apply organic tip taper at start and end based on arc length
  const taperRatio = clamp(stroke.taper, 0, 1);
  const taperLen = Math.min(totalDist * 0.28, Math.max(12, stroke.baseSize * 2.4 * taperRatio));

  return rawSamples.map((s) => {
    let taperFactor = 1;
    if (taperRatio > 0.02 && taperLen > 0.5 && totalDist > 2) {
      const startFrac = clamp(s.dist / taperLen, 0, 1);
      const endFrac = clamp((totalDist - s.dist) / taperLen, 0, 1);
      const edge = Math.min(startFrac, endFrac);
      // Smoothstep easing for crisp calligraphy needle tips
      const smoothEdge = edge * edge * (3 - 2 * edge);
      taperFactor = (1 - taperRatio * 0.86) + taperRatio * 0.86 * smoothEdge;
    }
    const pCurve = Math.pow(clamp(s.pressure, 0.05, 1), 0.92);
    const radius = Math.max(0.35, baseRadius * (0.12 + 0.88 * pCurve) * taperFactor);
    return { x: s.x, y: s.y, radius };
  });
}

/**
 * Converts a pressure-variable vector stroke into a closed outline polygon (left rail +
 * rounded end cap + reversed right rail + rounded start cap).
 */
export function buildVariableWidthOutline(stroke: VectorInkStroke): { x: number; y: number }[] {
  const samples = sampleVectorSpline(stroke);
  if (samples.length === 0) return [];

  if (samples.length === 1) {
    const c = samples[0];
    const poly: { x: number; y: number }[] = [];
    const segs = 14;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      poly.push({ x: c.x + Math.cos(a) * c.radius, y: c.y + Math.sin(a) * c.radius });
    }
    return poly;
  }

  const left: { x: number; y: number }[] = [];
  const right: { x: number; y: number }[] = [];
  let prevNx = 0;
  let prevNy = -1;

  for (let i = 0; i < samples.length; i++) {
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(samples.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    let nx: number;
    let ny: number;
    if (len < 1e-4) {
      nx = prevNx;
      ny = prevNy;
    } else {
      dx /= len;
      dy /= len;
      nx = -dy;
      ny = dx;
      prevNx = nx;
      prevNy = ny;
    }

    const r = samples[i].radius;
    left.push({ x: samples[i].x + nx * r, y: samples[i].y + ny * r });
    right.push({ x: samples[i].x - nx * r, y: samples[i].y - ny * r });
  }

  // Semicircular end cap around last sample
  const end = samples[samples.length - 1];
  const endPrev = samples[samples.length - 2];
  const endAngle = Math.atan2(end.y - endPrev.y, end.x - endPrev.x);
  const endCap: { x: number; y: number }[] = [];
  const capSteps = 5;
  for (let i = 1; i < capSteps; i++) {
    const a = endAngle + Math.PI * 0.5 - (i / capSteps) * Math.PI;
    endCap.push({ x: end.x + Math.cos(a) * end.radius, y: end.y + Math.sin(a) * end.radius });
  }

  // Semicircular start cap around first sample
  const start = samples[0];
  const startNext = samples[1];
  const startAngle = Math.atan2(startNext.y - start.y, startNext.x - start.x);
  const startCap: { x: number; y: number }[] = [];
  for (let i = 1; i < capSteps; i++) {
    const a = startAngle - Math.PI * 0.5 - (i / capSteps) * Math.PI;
    startCap.push({
      x: start.x + Math.cos(a) * start.radius,
      y: start.y + Math.sin(a) * start.radius,
    });
  }

  right.reverse();
  return [...left, ...endCap, ...right, ...startCap];
}

/**
 * Renders a single pressure-sensitive vector ink stroke onto a 2D canvas context.
 */
export function renderVectorInkStroke(
  ctx: CanvasRenderingContext2D,
  stroke: VectorInkStroke
): void {
  const poly = buildVariableWidthOutline(stroke);
  if (poly.length < 3) return;

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = clamp(stroke.opacity, 0.01, 1);
  ctx.fillStyle = stroke.color;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) {
    ctx.lineTo(poly[i].x, poly[i].y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Re-renders an entire vector ink layer cleanly at the backing canvas's native resolution.
 */
export function renderVectorLayerToCanvas(
  strokes: VectorInkStroke[],
  canvas: HTMLCanvasElement
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < strokes.length; i++) {
    renderVectorInkStroke(ctx, strokes[i]);
  }
}

/**
 * Generates symmetry-mirrored copies of a vector stroke when Symmetry Assist is active.
 */
export function expandSymmetryVectorStrokes(
  stroke: VectorInkStroke,
  symmetry: SymmetryMode,
  width: number,
  height: number
): VectorInkStroke[] {
  if (symmetry === 'off') return [stroke];

  const makeCopy = (
    suffix: string,
    transform: (pt: VectorInkPoint) => VectorInkPoint
  ): VectorInkStroke => ({
    ...stroke,
    id: `${stroke.id}-${suffix}`,
    points: stroke.points.map(transform),
  });

  if (symmetry === 'vertical') {
    return [stroke, makeCopy('mx', (p) => ({ ...p, x: width - p.x }))];
  }
  if (symmetry === 'horizontal') {
    return [stroke, makeCopy('my', (p) => ({ ...p, y: height - p.y }))];
  }
  if (symmetry === 'quadrant') {
    return [
      stroke,
      makeCopy('mx', (p) => ({ ...p, x: width - p.x })),
      makeCopy('my', (p) => ({ ...p, y: height - p.y })),
      makeCopy('mxy', (p) => ({ ...p, x: width - p.x, y: height - p.y })),
    ];
  }
  // Radial 8-way mandala around canvas center
  const cx = width * 0.5;
  const cy = height * 0.5;
  const out: VectorInkStroke[] = [stroke];
  for (let k = 1; k < 8; k++) {
    const angle = (k * Math.PI * 2) / 8;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    out.push(
      makeCopy(`r${k}`, (p) => {
        const dx = p.x - cx;
        const dy = p.y - cy;
        return {
          ...p,
          x: cx + dx * cos - dy * sin,
          y: cy + dx * sin + dy * cos,
        };
      })
    );
  }
  return out;
}

/**
 * Vector Stroke Eraser: removes any vector stroke whose segments intersect the eraser path.
 * Returns the remaining strokes plus whether anything was erased.
 */
export function eraseIntersectingVectorStrokes(
  strokes: VectorInkStroke[],
  eraserPoints: { x: number; y: number }[],
  eraserRadius: number
): { remaining: VectorInkStroke[]; erasedCount: number } {
  if (strokes.length === 0 || eraserPoints.length === 0) {
    return { remaining: strokes, erasedCount: 0 };
  }

  let erasedCount = 0;
  const remaining: VectorInkStroke[] = [];

  for (let si = 0; si < strokes.length; si++) {
    const stroke = strokes[si];
    const threshold = eraserRadius + stroke.baseSize * 0.45;
    const threshSq = threshold * threshold;
    let hit = false;

    const pts = stroke.points;
    if (pts.length === 1) {
      for (let ei = 0; ei < eraserPoints.length; ei++) {
        const dx = pts[0].x - eraserPoints[ei].x;
        const dy = pts[0].y - eraserPoints[ei].y;
        if (dx * dx + dy * dy <= threshSq) {
          hit = true;
          break;
        }
      }
    } else {
      for (let ei = 0; ei < eraserPoints.length && !hit; ei++) {
        const ep = eraserPoints[ei];
        for (let pi = 0; pi < pts.length - 1; pi++) {
          const d2 = pointToSegmentDistSq(
            ep.x,
            ep.y,
            pts[pi].x,
            pts[pi].y,
            pts[pi + 1].x,
            pts[pi + 1].y
          );
          if (d2 <= threshSq) {
            hit = true;
            break;
          }
        }
      }
    }

    if (hit) {
      erasedCount++;
    } else {
      remaining.push(stroke);
    }
  }

  return { remaining, erasedCount };
}

/**
 * Non-destructively scales stroke widths on a vector layer (e.g. thicken or refine ink line art).
 */
export function scaleVectorStrokeWidths(
  strokes: VectorInkStroke[],
  multiplier: number
): VectorInkStroke[] {
  return strokes.map((s) => ({
    ...s,
    baseSize: clamp(Math.round(s.baseSize * multiplier * 10) / 10, 1, 220),
  }));
}

/**
 * Non-destructively recolors all ink strokes on a vector layer.
 */
export function recolorVectorStrokes(
  strokes: VectorInkStroke[],
  nextColor: string
): VectorInkStroke[] {
  return strokes.map((s) => ({ ...s, color: nextColor }));
}

/**
 * Resolution-independent coordinate scaling (e.g. when upscaling canvas 2× with zero pixelation).
 */
export function rescaleVectorStrokeCoordinates(
  strokes: VectorInkStroke[],
  scaleX: number,
  scaleY: number
): VectorInkStroke[] {
  const sizeScale = (scaleX + scaleY) * 0.5;
  return strokes.map((s) => ({
    ...s,
    baseSize: s.baseSize * sizeScale,
    points: s.points.map((p) => ({
      ...p,
      x: p.x * scaleX,
      y: p.y * scaleY,
    })),
  }));
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Exports all visible vector ink layers into a crisp, standards-compliant standalone SVG document.
 */
export function exportVectorLayersToSvg(
  layers: LayerMeta[],
  width: number,
  height: number,
  background?: string
): string {
  const lines: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
  ];

  if (background && background !== 'transparent') {
    lines.push(`  <rect width="100%" height="100%" fill="${escapeXml(background)}" />`);
  }

  for (const layer of layers) {
    if (layer.kind !== 'vector' || !layer.visible) continue;
    const strokes = layer.vectorStrokes ?? [];
    if (strokes.length === 0) continue;
    const safeId = escapeXml(layer.id);
    const safeName = escapeXml(layer.name);
    const blendAttr =
      layer.blendMode && layer.blendMode !== 'source-over'
        ? ` style="mix-blend-mode: ${escapeXml(layer.blendMode)}"`
        : '';
    lines.push(
      `  <g id="${safeId}" data-name="${safeName}" opacity="${clamp(layer.opacity, 0, 1).toFixed(3)}"${blendAttr}>`
    );
    for (const stroke of strokes) {
      const poly = buildVariableWidthOutline(stroke);
      if (poly.length < 3) continue;
      let d = `M ${poly[0].x.toFixed(1)} ${poly[0].y.toFixed(1)}`;
      for (let i = 1; i < poly.length; i++) {
        d += ` L ${poly[i].x.toFixed(1)} ${poly[i].y.toFixed(1)}`;
      }
      d += ' Z';
      lines.push(
        `    <path d="${d}" fill="${escapeXml(stroke.color)}" fill-opacity="${clamp(stroke.opacity, 0, 1).toFixed(3)}" />`
      );
    }
    lines.push(`  </g>`);
  }

  lines.push(`</svg>`);
  return lines.join('\n');
}
