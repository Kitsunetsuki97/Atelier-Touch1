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
  const s = Math.min(1.35, Math.max(0.72, rawScale));
  const leftPx = `calc(var(--studio-edge-gap, 10px) + env(safe-area-inset-left, 0px) + ${insetLeft}px)`;
  const rightPx = `calc(var(--studio-edge-gap, 10px) + env(safe-area-inset-right, 0px) + ${insetRight}px)`;
  const centerX =
    insetLeft > 0 || insetRight > 0
      ? `calc(${insetLeft}px + (100% - ${insetLeft + insetRight}px) / 2)`
      : '50%';

  switch (layout.dock) {
    case 'top-left':
      return {
        position: 'fixed',
        top: 'calc(var(--studio-edge-gap, 10px) + env(safe-area-inset-top, 0px))',
        left: leftPx,
        transform: `scale(${s})`,
        transformOrigin: 'top left',
      };
    case 'top-center':
      return {
        position: 'fixed',
        top: 'calc(var(--studio-edge-gap, 10px) + env(safe-area-inset-top, 0px))',
        left: centerX,
        transform: `translateX(-50%) scale(${s})`,
        transformOrigin: 'top center',
      };
    case 'top-right':
      return {
        position: 'fixed',
        top: 'calc(var(--studio-edge-gap, 10px) + env(safe-area-inset-top, 0px))',
        right: rightPx,
        transform: `scale(${s})`,
        transformOrigin: 'top right',
      };
    case 'left-center':
      return {
        position: 'fixed',
        top: '50%',
        left: leftPx,
        transform: `translateY(-50%) scale(${s})`,
        transformOrigin: 'center left',
      };
    case 'right-center':
      return {
        position: 'fixed',
        top: '50%',
        right: rightPx,
        transform: `translateY(-50%) scale(${s})`,
        transformOrigin: 'center right',
      };
    case 'bottom-left':
      return {
        position: 'fixed',
        bottom: 'calc(var(--studio-edge-gap, 12px) + env(safe-area-inset-bottom, 0px))',
        left: leftPx,
        transform: `scale(${s})`,
        transformOrigin: 'bottom left',
      };
    case 'bottom-center':
      return {
        position: 'fixed',
        bottom: 'env(safe-area-inset-bottom, 0px)',
        left: centerX,
        transform: `translateX(-50%) scale(${s})`,
        transformOrigin: 'bottom center',
      };
    case 'bottom-right':
      return {
        position: 'fixed',
        bottom: 'calc(var(--studio-edge-gap, 12px) + env(safe-area-inset-bottom, 0px))',
        right: rightPx,
        transform: `scale(${s})`,
        transformOrigin: 'bottom right',
      };
    case 'free':
    default: {
      const xPct = (Math.min(0.94, Math.max(0.06, layout.x)) * 100).toFixed(2);
      const yPct = (Math.min(0.93, Math.max(0.07, layout.y)) * 100).toFixed(2);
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

  const edgeX = Math.min(72, viewportW * 0.16);
  const edgeY = Math.min(76, viewportH * 0.14);

  const nearLeft = clientX <= edgeX;
  const nearRight = clientX >= viewportW - edgeX;
  const nearTop = clientY <= edgeY;
  const nearBottom = clientY >= viewportH - edgeY;
  const nearMidX = Math.abs(clientX - viewportW * 0.5) <= Math.min(90, viewportW * 0.2);
  const nearMidY = Math.abs(clientY - viewportH * 0.5) <= Math.min(95, viewportH * 0.18);

  if (nearTop && nearLeft) return 'top-left';
  if (nearTop && nearRight) return 'top-right';
  if (nearTop && nearMidX) return 'top-center';
  if (nearBottom && nearLeft) return 'bottom-left';
  if (nearBottom && nearRight) return 'bottom-right';
  if (nearBottom && nearMidX) return 'bottom-center';
  if (nearLeft && nearMidY) return 'left-center';
  if (nearRight && nearMidY) return 'right-center';

  return 'free';
}

export const DOCK_ANCHOR_LABELS: Record<FloatingDockAnchor, string> = {
  'top-left': 'Top Left',
  'top-center': 'Top Center',
  'top-right': 'Top Right',
  'left-center': 'Left Edge',
  'right-center': 'Right Edge',
  'bottom-left': 'Bottom Left',
  'bottom-center': 'Bottom Center',
  'bottom-right': 'Bottom Right',
  free: 'Free Float',
};
