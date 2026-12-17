export type PrecisionToolMode = 'line' | 'curve' | 'rect' | 'ellipse' | 'polygon' | 'gradient';

export type StrokeDashStyle = 'solid' | 'dashed' | 'dotted';

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CurveAnchorNode {
  id: string;
  x: number;
  y: number;
  corner: boolean;
}

export interface PrecisionToolStyle {
  strokeEnabled: boolean;
  strokeColor: string;
  strokeWidth: number;
  dashStyle: StrokeDashStyle;
  fillEnabled: boolean;
  fillColor: string;
  opacity: number; // 0.05..1
  angleSnap: boolean;
  lockAspect: boolean;
  startArrow: boolean;
  endArrow: boolean;
  curveClosed: boolean;
  cornerRadius: number; // px for rect
  polygonSides: number; // 3..12
  starMode: boolean;
  starInnerRatio: number; // 0.2..0.85
  gradientType: 'linear' | 'radial';
  gradientEndColor: string;
  gradientFadeTransparent: boolean;
  createNewLayer: boolean;
}

export type PrecisionDraftGeometry =
  | {
      kind: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
  | {
      kind: 'curve';
      nodes: CurveAnchorNode[];
    }
  | {
      kind: 'rect';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
  | {
      kind: 'ellipse';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    }
  | {
      kind: 'polygon';
      cx: number;
      cy: number;
      edgeX: number;
      edgeY: number;
    }
  | {
      kind: 'gradient';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    };

export interface PrecisionCommitPayload {
  geometry: PrecisionDraftGeometry;
  style: PrecisionToolStyle;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16) || 0;
    const g = parseInt(cleaned[1] + cleaned[1], 16) || 0;
    const b = parseInt(cleaned[2] + cleaned[2], 16) || 0;
    return [r, g, b];
  }
  if (cleaned.length >= 6) {
    const r = parseInt(cleaned.slice(0, 2), 16) || 0;
    const g = parseInt(cleaned.slice(2, 4), 16) || 0;
    const b = parseInt(cleaned.slice(4, 6), 16) || 0;
    return [r, g, b];
  }
  return [232, 93, 63];
}

export function snapPointToAngle(
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  incrementDeg = 15
): CanvasPoint {
  const dx = targetX - originX;
  const dy = targetY - originY;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.001) return { x: targetX, y: targetY };
  const incRad = (incrementDeg * Math.PI) / 180;
  const snappedAngle = Math.round(Math.atan2(dy, dx) / incRad) * incRad;
  return {
    x: originX + Math.cos(snappedAngle) * dist,
    y: originY + Math.sin(snappedAngle) * dist,
  };
}

export function constrainBoxAspect(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { x2: number; y2: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const size = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x2: x1 + (dx >= 0 ? size : -size),
    y2: y1 + (dy >= 0 ? size : -size),
  };
}

function applyStrokeDash(
  ctx: CanvasRenderingContext2D,
  dashStyle: StrokeDashStyle,
  strokeWidth: number
): void {
  const w = Math.max(1, strokeWidth);
  if (dashStyle === 'dashed') {
    ctx.setLineDash([w * 3.2, w * 2.1]);
  } else if (dashStyle === 'dotted') {
    ctx.setLineDash([Math.max(1, w * 0.15), w * 2.2]);
  } else {
    ctx.setLineDash([]);
  }
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  fromX: number,
  fromY: number,
  strokeWidth: number,
  color: string
): void {
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const headLen = Math.max(14, strokeWidth * 3.4);
  const spread = Math.PI / 6.2;

  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - headLen * Math.cos(angle - spread), tipY - headLen * Math.sin(angle - spread));
  ctx.lineTo(tipX - headLen * 0.72 * Math.cos(angle), tipY - headLen * 0.72 * Math.sin(angle));
  ctx.lineTo(tipX - headLen * Math.cos(angle + spread), tipY - headLen * Math.sin(angle + spread));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function traceCurvePath(
  ctx: CanvasRenderingContext2D,
  nodes: CurveAnchorNode[],
  closed: boolean
): void {
  const n = nodes.length;
  if (n < 2) return;

  ctx.beginPath();
  ctx.moveTo(nodes[0].x, nodes[0].y);

  const segmentCount = closed && n >= 3 ? n : n - 1;
  for (let i = 0; i < segmentCount; i += 1) {
    const p1 = nodes[i];
    const p2 = nodes[(i + 1) % n];

    const p0 =
      i === 0
        ? closed && n >= 3
          ? nodes[n - 1]
          : p1
        : nodes[i - 1];
    const p3 =
      i + 2 < n
        ? nodes[i + 2]
        : closed && n >= 3
        ? nodes[(i + 2) % n]
        : p2;

    const cp1x = p1.corner ? p1.x : p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.corner ? p1.y : p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.corner ? p2.x : p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.corner ? p2.y : p2.y - (p3.y - p1.y) / 6;

    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }

  if (closed && n >= 3) {
    ctx.closePath();
  }
}

export function traceRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  if (r < 0.5) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function tracePolygonPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  edgeX: number,
  edgeY: number,
  sides: number,
  starMode: boolean,
  starInnerRatio: number
): void {
  const outerR = Math.hypot(edgeX - cx, edgeY - cy);
  if (outerR < 1) return;
  const baseAngle = Math.atan2(edgeY - cy, edgeX - cx);
  const clampedSides = Math.max(3, Math.min(12, Math.round(sides)));
  const totalVerts = starMode ? clampedSides * 2 : clampedSides;
  const innerR = outerR * Math.max(0.18, Math.min(0.88, starInnerRatio));

  ctx.beginPath();
  for (let i = 0; i < totalVerts; i += 1) {
    const r = starMode && i % 2 === 1 ? innerR : outerR;
    const angle = baseAngle + (i * Math.PI * 2) / totalVerts;
    const vx = cx + Math.cos(angle) * r;
    const vy = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
}

/**
 * Renders any Precision Tool geometry directly into a canvas-space 2D context.
 * Shared by both live interactive preview and final artwork layer stamping for 100% WYSIWYG accuracy.
 */
export function renderPrecisionGeometry(
  ctx: CanvasRenderingContext2D,
  geometry: PrecisionDraftGeometry,
  style: PrecisionToolStyle,
  canvasWidth: number,
  canvasHeight: number
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = Math.max(0.05, Math.min(1, style.opacity));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (geometry.kind === 'line') {
    const dx = geometry.x2 - geometry.x1;
    const dy = geometry.y2 - geometry.y1;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) {
      ctx.restore();
      return;
    }

    // Shorten stroke slightly inside arrowheads so round caps never poke past the sharp tip
    const trimAmt = Math.max(6, style.strokeWidth * 1.4);
    const ux = dx / len;
    const uy = dy / len;
    const sx = style.startArrow && len > trimAmt * 2 ? geometry.x1 + ux * trimAmt : geometry.x1;
    const sy = style.startArrow && len > trimAmt * 2 ? geometry.y1 + uy * trimAmt : geometry.y1;
    const ex = style.endArrow && len > trimAmt * 2 ? geometry.x2 - ux * trimAmt : geometry.x2;
    const ey = style.endArrow && len > trimAmt * 2 ? geometry.y2 - uy * trimAmt : geometry.y2;

    ctx.strokeStyle = style.strokeColor;
    ctx.lineWidth = Math.max(1, style.strokeWidth);
    applyStrokeDash(ctx, style.dashStyle, style.strokeWidth);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    if (style.startArrow) {
      drawArrowHead(
        ctx,
        geometry.x1,
        geometry.y1,
        geometry.x2,
        geometry.y2,
        style.strokeWidth,
        style.strokeColor
      );
    }
    if (style.endArrow) {
      drawArrowHead(
        ctx,
        geometry.x2,
        geometry.y2,
        geometry.x1,
        geometry.y1,
        style.strokeWidth,
        style.strokeColor
      );
    }
    ctx.restore();
    return;
  }

  if (geometry.kind === 'curve') {
    if (geometry.nodes.length < 2) {
      ctx.restore();
      return;
    }
    traceCurvePath(ctx, geometry.nodes, style.curveClosed);
    if (style.fillEnabled && style.curveClosed && geometry.nodes.length >= 3) {
      ctx.fillStyle = style.fillColor;
      ctx.fill();
    }
    if (style.strokeEnabled || !style.curveClosed || !style.fillEnabled) {
      ctx.strokeStyle = style.strokeColor;
      ctx.lineWidth = Math.max(1, style.strokeWidth);
      applyStrokeDash(ctx, style.dashStyle, style.strokeWidth);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (geometry.kind === 'rect') {
    const x = Math.min(geometry.x1, geometry.x2);
    const y = Math.min(geometry.y1, geometry.y2);
    const w = Math.abs(geometry.x2 - geometry.x1);
    const h = Math.abs(geometry.y2 - geometry.y1);
    if (w < 1 && h < 1) {
      ctx.restore();
      return;
    }
    traceRoundedRectPath(ctx, x, y, w, h, style.cornerRadius);
    if (style.fillEnabled) {
      ctx.fillStyle = style.fillColor;
      ctx.fill();
    }
    if (style.strokeEnabled) {
      ctx.strokeStyle = style.strokeColor;
      ctx.lineWidth = Math.max(1, style.strokeWidth);
      applyStrokeDash(ctx, style.dashStyle, style.strokeWidth);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (geometry.kind === 'ellipse') {
    const cx = (geometry.x1 + geometry.x2) * 0.5;
    const cy = (geometry.y1 + geometry.y2) * 0.5;
    const rx = Math.abs(geometry.x2 - geometry.x1) * 0.5;
    const ry = Math.abs(geometry.y2 - geometry.y1) * 0.5;
    if (rx < 0.5 && ry < 0.5) {
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
    if (style.fillEnabled) {
      ctx.fillStyle = style.fillColor;
      ctx.fill();
    }
    if (style.strokeEnabled) {
      ctx.strokeStyle = style.strokeColor;
      ctx.lineWidth = Math.max(1, style.strokeWidth);
      applyStrokeDash(ctx, style.dashStyle, style.strokeWidth);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (geometry.kind === 'polygon') {
    tracePolygonPath(
      ctx,
      geometry.cx,
      geometry.cy,
      geometry.edgeX,
      geometry.edgeY,
      style.polygonSides,
      style.starMode,
      style.starInnerRatio
    );
    if (style.fillEnabled) {
      ctx.fillStyle = style.fillColor;
      ctx.fill();
    }
    if (style.strokeEnabled) {
      ctx.strokeStyle = style.strokeColor;
      ctx.lineWidth = Math.max(1, style.strokeWidth);
      applyStrokeDash(ctx, style.dashStyle, style.strokeWidth);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (geometry.kind === 'gradient') {
    const dist = Math.hypot(geometry.x2 - geometry.x1, geometry.y2 - geometry.y1);
    if (dist < 1) {
      ctx.restore();
      return;
    }
    const grad =
      style.gradientType === 'radial'
        ? ctx.createRadialGradient(
            geometry.x1,
            geometry.y1,
            0,
            geometry.x1,
            geometry.y1,
            dist
          )
        : ctx.createLinearGradient(geometry.x1, geometry.y1, geometry.x2, geometry.y2);

    const [sr, sg, sb] = hexToRgbTuple(style.strokeColor);
    grad.addColorStop(0, style.strokeColor);
    if (style.gradientFadeTransparent) {
      grad.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0)`);
    } else {
      grad.addColorStop(1, style.gradientEndColor);
    }

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.restore();
  }
}

export function getPrecisionToolLabel(kind: PrecisionToolMode): string {
  switch (kind) {
    case 'line':
      return 'Line';
    case 'curve':
      return 'Curve';
    case 'rect':
      return 'Rectangle';
    case 'ellipse':
      return 'Ellipse';
    case 'polygon':
      return 'Polygon';
    case 'gradient':
      return 'Gradient';
  }
}
