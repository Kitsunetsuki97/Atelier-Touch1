import { ViewportTransform } from '../types/studio';

export interface Point {
  x: number;
  y: number;
}

/**
 * Transforms a canvas-space point (cx, cy) into stage-local CSS pixels,
 * applying scale, rotation around canvas origin (0,0), and translation (vp.x, vp.y).
 * Matches ctx.translate(vp.x, vp.y); ctx.rotate(vp.rotation); ctx.scale(vp.scale, vp.scale);
 */
export function canvasToStage(cx: number, cy: number, vp: ViewportTransform): Point {
  const rot = vp.rotation || 0;
  const sx = cx * vp.scale;
  const sy = cy * vp.scale;
  if (rot === 0) {
    return { x: vp.x + sx, y: vp.y + sy };
  }
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return {
    x: vp.x + sx * cos - sy * sin,
    y: vp.y + sx * sin + sy * cos,
  };
}

/**
 * Inverse of canvasToStage: converts a stage-local CSS pixel point into canvas coordinates.
 */
export function stageToCanvas(stageX: number, stageY: number, vp: ViewportTransform): Point {
  const dx = stageX - vp.x;
  const dy = stageY - vp.y;
  const rot = vp.rotation || 0;
  if (rot === 0) {
    return { x: dx / vp.scale, y: dy / vp.scale };
  }
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  return {
    x: (dx * cos - dy * sin) / vp.scale,
    y: (dx * sin + dy * cos) / vp.scale,
  };
}

/**
 * Converts a browser client coordinate (e.clientX, e.clientY) into canvas coordinates.
 */
export function clientToCanvasPoint(
  clientX: number,
  clientY: number,
  stageRect: { left: number; top: number },
  vp: ViewportTransform
): Point {
  return stageToCanvas(clientX - stageRect.left, clientY - stageRect.top, vp);
}

/**
 * Converts a canvas point into browser client coordinates (for fixed-position overlays).
 */
export function canvasToClientPoint(
  cx: number,
  cy: number,
  stageRect: { left: number; top: number },
  vp: ViewportTransform
): Point {
  const local = canvasToStage(cx, cy, vp);
  return {
    x: stageRect.left + local.x,
    y: stageRect.top + local.y,
  };
}

/**
 * Converts a delta vector in screen/client pixels into canvas-space delta, accounting for scale and rotation.
 */
export function screenDeltaToCanvasDelta(
  dxScreen: number,
  dyScreen: number,
  vp: ViewportTransform
): Point {
  const rot = vp.rotation || 0;
  if (rot === 0) {
    return { x: dxScreen / vp.scale, y: dyScreen / vp.scale };
  }
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  return {
    x: (dxScreen * cos - dyScreen * sin) / vp.scale,
    y: (dxScreen * sin + dyScreen * cos) / vp.scale,
  };
}

/**
 * Computes CSS transform matching the exact order translate -> rotate -> scale with transformOrigin '0 0'.
 */
export function viewportToCssTransform(
  vp: ViewportTransform,
  offsetX = 0,
  offsetY = 0
): string {
  const rotDeg = ((vp.rotation || 0) * 180) / Math.PI;
  return `translate3d(${offsetX + vp.x}px, ${offsetY + vp.y}px, 0) rotate(${rotDeg}deg) scale(${vp.scale})`;
}

/**
 * Normalizes an angle in radians to the [-PI, PI] range.
 */
export function normalizeAngleRad(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Computes a new ViewportTransform that zooms and/or rotates around a stage-local focal point.
 */
export function transformViewportAroundFocal(
  vp: ViewportTransform,
  prevStageFocalX: number,
  prevStageFocalY: number,
  nextStageFocalX: number,
  nextStageFocalY: number,
  nextScale: number,
  nextRotation: number
): ViewportTransform {
  const canvasFocal = stageToCanvas(prevStageFocalX, prevStageFocalY, vp);
  const cos = Math.cos(nextRotation);
  const sin = Math.sin(nextRotation);
  const sx = canvasFocal.x * nextScale;
  const sy = canvasFocal.y * nextScale;
  return {
    scale: nextScale,
    rotation: nextRotation,
    x: nextStageFocalX - (sx * cos - sy * sin),
    y: nextStageFocalY - (sx * sin + sy * cos),
  };
}
