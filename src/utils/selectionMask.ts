import { SelectionRegion } from '../types/studio';

/**
 * Traces the inner geometric shape of a SelectionRegion on a CanvasRenderingContext2D.
 */
export function traceSelectionInnerShape(
  ctx: CanvasRenderingContext2D,
  selection: SelectionRegion
): boolean {
  if (selection.kind === 'freehand') {
    if (selection.points.length < 3) return false;
    ctx.moveTo(selection.points[0].x, selection.points[0].y);
    for (let i = 1; i < selection.points.length; i++) {
      ctx.lineTo(selection.points[i].x, selection.points[i].y);
    }
    ctx.closePath();
    return true;
  }

  if (selection.kind === 'rectangle') {
    if (Math.abs(selection.w) < 2 || Math.abs(selection.h) < 2) return false;
    ctx.rect(selection.x, selection.y, selection.w, selection.h);
    return true;
  }

  if (selection.rx < 2 || selection.ry < 2) return false;
  ctx.ellipse(selection.cx, selection.cy, selection.rx, selection.ry, 0, 0, Math.PI * 2);
  ctx.closePath();
  return true;
}

/**
 * Applies a canvas clipping mask matching the SelectionRegion (respecting inverted selections).
 * Must be called between ctx.save() and ctx.restore().
 */
export function applySelectionClip(
  ctx: CanvasRenderingContext2D,
  selection: SelectionRegion | null,
  canvasWidth: number,
  canvasHeight: number
): boolean {
  if (!selection) return false;
  ctx.beginPath();
  if (selection.inverted) {
    ctx.rect(0, 0, canvasWidth, canvasHeight);
  }
  const ok = traceSelectionInnerShape(ctx, selection);
  if (!ok) return false;
  ctx.clip(selection.inverted ? 'evenodd' : 'nonzero');
  return true;
}

/**
 * Generates an SVG path string representing the selection outline in canvas coordinates.
 */
export function selectionToOutlineSvgPath(selection: SelectionRegion): string {
  if (selection.kind === 'freehand') {
    if (selection.points.length < 2) return '';
    const cmds = selection.points.map(
      (p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
    );
    return `${cmds.join(' ')} Z`;
  }

  if (selection.kind === 'rectangle') {
    const x = selection.x.toFixed(1);
    const y = selection.y.toFixed(1);
    const x2 = (selection.x + selection.w).toFixed(1);
    const y2 = (selection.y + selection.h).toFixed(1);
    return `M ${x} ${y} L ${x2} ${y} L ${x2} ${y2} L ${x} ${y2} Z`;
  }

  const { cx, cy, rx, ry } = selection;
  const x0 = (cx - rx).toFixed(1);
  const x1 = (cx + rx).toFixed(1);
  const cyStr = cy.toFixed(1);
  const rxStr = rx.toFixed(1);
  const ryStr = ry.toFixed(1);
  return `M ${x0} ${cyStr} A ${rxStr} ${ryStr} 0 1 0 ${x1} ${cyStr} A ${rxStr} ${ryStr} 0 1 0 ${x0} ${cyStr} Z`;
}
