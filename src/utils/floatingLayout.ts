import React from 'react';
import { FloatingDockAnchor, FloatingWidgetLayout } from '../types/studio';

/**
 * Computes fixed positioning, transform, and scale origin for any docked or free-floating widget.
 */
export function getFloatingWidgetStyle(
  layout: FloatingWidgetLayout,
  insetLeft = 0,
  insetRight = 0,
  displayScale = 1
): React.CSSProperties {
  const rawScale = (layout.scale || 1) * (Number.isFinite(displayScale) && displayScale > 0 ? displayScale : 1);
  const s = Math.min(1.7, Math.max(0.72, rawScale));
  const leftPx = `calc(var(--studio-edge-gap, 10px) + env(safe-area-inset-left, 0px) + ${insetLeft}px)`;
  const rightPx = `calc(var(--studio-edge-gap, 10px) + env(safe-area-inset-right, 0px) + ${insetRight}px)`;

  const clampedX = Number.isFinite(layout.x) ? Math.min(1, Math.max(0, layout.x)) : 0.5;
  const clampedY = Number.isFinite(layout.y) ? Math.min(1, Math.max(0, layout.y)) : 0.5;
  const xOriginPct = (clampedX * 100).toFixed(2);
  const yOriginPct = (clampedY * 100).toFixed(2);
  const edgePadH = `calc(var(--studio-edge-gap, 8px) + env(safe-area-inset-left, 0px) + ${insetLeft}px)`;
  const edgePadRight = `calc(var(--studio-edge-gap, 8px) + env(safe-area-inset-right, 0px) + ${insetRight}px)`;
  const slideLeft = `calc(${edgePadH} + (100% - (${edgePadH}) - (${edgePadRight})) * ${clampedX.toFixed(4)})`;
  const edgePadTop = 'calc(var(--studio-edge-gap, 10px) + env(safe-area-inset-top, 0px))';
  const edgePadBottom = 'calc(var(--studio-edge-gap, 12px) + env(safe-area-inset-bottom, 0px))';
  const slideTop = `calc(${edgePadTop} + (100% - (${edgePadTop}) - (${edgePadBottom})) * ${clampedY.toFixed(4)})`;

  switch (layout.dock) {
    case 'top-left':
      return {
        position: 'fixed',
        top: edgePadTop,
        left: leftPx,
        transform: `scale(${s})`,
        transformOrigin: 'top left',
      };
    case 'top-center':
      return {
        position: 'fixed',
        top: edgePadTop,
        left: slideLeft,
        transform: `translateX(-${xOriginPct}%) scale(${s})`,
        transformOrigin: `${xOriginPct}% 0%`,
      };
    case 'top-right':
      return {
        position: 'fixed',
        top: edgePadTop,
        right: rightPx,
        transform: `scale(${s})`,
        transformOrigin: 'top right',
      };
    case 'left-center':
      return {
        position: 'fixed',
        top: slideTop,
        left: leftPx,
        transform: `translateY(-${yOriginPct}%) scale(${s})`,
        transformOrigin: `0% ${yOriginPct}%`,
      };
    case 'right-center':
      return {
        position: 'fixed',
        top: slideTop,
        right: rightPx,
        transform: `translateY(-${yOriginPct}%) scale(${s})`,
        transformOrigin: `100% ${yOriginPct}%`,
      };
    case 'bottom-left':
      return {
        position: 'fixed',
        bottom: edgePadBottom,
        left: leftPx,
        transform: `scale(${s})`,
        transformOrigin: 'bottom left',
      };
    case 'bottom-center':
      return {
        position: 'fixed',
        bottom: 'env(safe-area-inset-bottom, 0px)',
        left: slideLeft,
        transform: `translateX(-${xOriginPct}%) scale(${s})`,
        transformOrigin: `${xOriginPct}% 100%`,
      };
    case 'bottom-right':
      return {
        position: 'fixed',
        bottom: edgePadBottom,
        right: rightPx,
        transform: `scale(${s})`,
        transformOrigin: 'bottom right',
      };
    case 'free':
    default: {
      const xPct = (Math.min(0.94, Math.max(0.06, clampedX)) * 100).toFixed(2);
      const yPct = (Math.min(0.93, Math.max(0.07, clampedY)) * 100).toFixed(2);
      return {
        position: 'fixed',
        left: `${xPct}%`,
        top: `${yPct}%`,
        transform: `translate(-50%, -50%) scale(${s})`,
        transformOrigin: 'center center',
      };
    }
  }
}

/**
 * Returns true when an anchor locks a widget flush to a single edge where it can slide freely.
 */
export function isEdgeSlideAnchor(
  anchor: FloatingDockAnchor
): anchor is 'top-center' | 'bottom-center' | 'left-center' | 'right-center' {
  return (
    anchor === 'top-center' ||
    anchor === 'bottom-center' ||
    anchor === 'left-center' ||
    anchor === 'right-center'
  );
}

/**
 * Returns a magnetic dock anchor if (clientX, clientY) is near a corner or edge, otherwise 'free'.
 */
export function detectNearestDockAnchor(
  clientX: number,
  clientY: number,
  viewportW: number,
  viewportH: number,
  snapEnabled: boolean
): FloatingDockAnchor {
  if (!snapEnabled) return 'free';

  const edgeX = Math.min(64, viewportW * 0.14);
  const edgeY = Math.min(68, viewportH * 0.12);

  const nearLeft = clientX <= edgeX;
  const nearRight = clientX >= viewportW - edgeX;
  const nearTop = clientY <= edgeY;
  const nearBottom = clientY >= viewportH - edgeY;

  if (nearTop && nearLeft) return 'top-left';
  if (nearTop && nearRight) return 'top-right';
  if (nearTop) return 'top-center';
  if (nearBottom && nearLeft) return 'bottom-left';
  if (nearBottom && nearRight) return 'bottom-right';
  if (nearBottom) return 'bottom-center';
  if (nearLeft) return 'left-center';
  if (nearRight) return 'right-center';

  return 'free';
}

export const DOCK_ANCHOR_LABELS: Record<FloatingDockAnchor, string> = {
  'top-left': 'Top Left',
  'top-center': 'Top Edge',
  'top-right': 'Top Right',
  'left-center': 'Left Edge',
  'right-center': 'Right Edge',
  'bottom-left': 'Bottom Left',
  'bottom-center': 'Bottom Edge',
  'bottom-right': 'Bottom Right',
  free: 'Free Float',
};
