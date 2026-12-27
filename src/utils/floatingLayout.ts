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
  const s = Math.min(1.85, Math.max(0.72, rawScale));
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
        bottom: edgePadBottom,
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

export interface DockCollisionInput {
  viewportWidth: number;
  insetLeft: number;
  insetRight: number;
  displayScale: number;
  compactPhone: boolean;
  edgeGapPx: number;
  dockLayout: FloatingWidgetLayout;
  colorsLayout: FloatingWidgetLayout;
  layersLayout: FloatingWidgetLayout;
  layersVisible: boolean;
  dryClusterWidthPx?: number;
}

export interface DockCollisionPlan {
  effectiveDockScale: number;
  scaledDockW: number;
  scaledDockH: number;
  /** Exact left offset (relative to insetLeft) when bottom-center dock is shifted/centered safely */
  dockLeftOffsetPx: number | null;
  /** Bottom offset in px (above safe-area-inset-bottom) when Colors lifts above the dock */
  liftColorsBottomPx: number | null;
  /** Bottom offset in px (above safe-area-inset-bottom) when bottom-corner Layers lifts above the dock */
  liftLayersBottomPx: number | null;
  /** Whether watercolor Dry/Pause buttons should float cleanly above the right side of the dock */
  floatDryAboveDock: boolean;
  /** Total bottom-edge vertical clearance needed on the left side (for StudioRailSliders) */
  leftBottomClearancePx: number;
  /** Total bottom-edge vertical clearance needed on the right side (for StudioRailSliders) */
  rightBottomClearancePx: number;
}

/**
 * Computes collision-free horizontal shifting, safe scale clamping, and automatic corner-orb
 * lifting so an enlarged bottom Tool Bar NEVER overlaps the Colors orb, Layers orb, Dry controls,
 * or screen edges — and reports exact bottom clearance for the vertical brush resize sliders.
 */
export function computeDockCollisionLayout(input: DockCollisionInput): DockCollisionPlan {
  const {
    viewportWidth,
    insetLeft,
    insetRight,
    displayScale,
    compactPhone,
    edgeGapPx,
    dockLayout,
    colorsLayout,
    layersLayout,
    layersVisible,
    dryClusterWidthPx = 0,
  } = input;

  const safeDisplayScale = Number.isFinite(displayScale) && displayScale > 0 ? displayScale : 1;
  const availW = Math.max(260, Math.round(viewportWidth - insetLeft - insetRight));
  const gap = Math.max(5, Math.round(edgeGapPx || 6));

  // Unscaled dock capsule dimensions matching FloatingToolbar.tsx breakpoints
  const baseDockW = compactPhone
    ? viewportWidth >= 400
      ? 274
      : 242
    : viewportWidth >= 640
    ? 312
    : viewportWidth >= 400
    ? 258
    : 234;
  const baseDockH = compactPhone
    ? viewportWidth >= 400
      ? 60
      : 54
    : viewportWidth >= 640
    ? 70
    : 60;

  const rawDockScale = Math.min(1.85, Math.max(0.72, (dockLayout.scale || 1) * safeDisplayScale));
  const colorsScale = Math.min(1.85, Math.max(0.72, (colorsLayout.scale || 1) * safeDisplayScale));
  const layersScale = Math.min(1.85, Math.max(0.72, (layersLayout.scale || 1) * safeDisplayScale));

  const colorsW = 54 * colorsScale;
  const colorsH = 54 * colorsScale;
  const layersW = 48 * layersScale;
  const layersH = 48 * layersScale;

  const colorsBottomLeft = colorsLayout.dock === 'bottom-left';
  const colorsBottomRight = colorsLayout.dock === 'bottom-right';
  const layersBottomLeft = layersVisible && layersLayout.dock === 'bottom-left';
  const layersBottomRight = layersVisible && layersLayout.dock === 'bottom-right';

  // Default non-bottom-center dock clearance
  if (dockLayout.dock !== 'bottom-center') {
    const leftBase = Math.max(
      colorsBottomLeft ? gap + colorsH + 14 : gap + 14,
      layersBottomLeft ? gap + layersH + 14 : gap + 14
    );
    const rightBase = Math.max(
      colorsBottomRight ? gap + colorsH + 14 : gap + 14,
      layersBottomRight ? gap + layersH + 14 : gap + 14
    );
    return {
      effectiveDockScale: rawDockScale,
      scaledDockW: baseDockW * rawDockScale,
      scaledDockH: baseDockH * rawDockScale,
      dockLeftOffsetPx: null,
      liftColorsBottomPx: null,
      liftLayersBottomPx: null,
      floatDryAboveDock: false,
      leftBottomClearancePx: Math.ceil(leftBase),
      rightBottomClearancePx: Math.ceil(rightBase),
    };
  }

  // Never allow the horizontal bottom dock to clip off the left/right viewport edges
  const maxDockW = Math.max(200, availW - gap * 2 - 4);
  const effectiveDockScale = Math.min(rawDockScale, maxDockW / baseDockW);
  const scaledDockW = baseDockW * effectiveDockScale;
  const scaledDockH = baseDockH * effectiveDockScale;

  const orbClearanceGap = 10;
  const leftOccW = Math.max(colorsBottomLeft ? colorsW : 0, layersBottomLeft ? layersW : 0);
  const rightOccW = Math.max(colorsBottomRight ? colorsW : 0, layersBottomRight ? layersW : 0);

  const leftMinX = leftOccW > 0 ? gap + leftOccW + orbClearanceGap : gap;
  const rightMaxX = rightOccW > 0 ? availW - gap - rightOccW - orbClearanceGap : availW - gap;
  const betweenCornersW = rightMaxX - leftMinX;

  const clampedX = Number.isFinite(dockLayout.x) ? Math.min(1, Math.max(0, dockLayout.x)) : 0.5;
  const naturalLeft = gap + (availW - gap * 2) * clampedX - scaledDockW * clampedX;

  let dockLeftOffsetPx: number;
  let liftColorsBottomPx: number | null = null;
  let liftLayersBottomPx: number | null = null;

  if (scaledDockW <= betweenCornersW) {
    // Fits cleanly on the same row — shift gently away from occupied corner(s) into open space
    dockLeftOffsetPx = Math.round(
      Math.min(Math.max(naturalLeft, leftMinX), rightMaxX - scaledDockW)
    );
  } else {
    // Dock is generously sized beyond single-row room with corner orbs:
    // keep the dock centered horizontally and lift bottom-corner orb(s) cleanly above the dock.
    const centeredLeft = (availW - scaledDockW) / 2;
    dockLeftOffsetPx = Math.round(
      Math.min(Math.max(centeredLeft, gap), Math.max(gap, availW - gap - scaledDockW))
    );
    const liftedBottom = Math.ceil(gap + scaledDockH + 12);
    if (colorsBottomLeft || colorsBottomRight) {
      liftColorsBottomPx = liftedBottom;
    }
    if (layersBottomLeft || layersBottomRight) {
      liftLayersBottomPx = liftedBottom;
    }
  }

  // Decide whether Dry/Pause buttons fit inline to the right of the dock or should float above it
  const scaledDryW = dryClusterWidthPx > 0 ? (dryClusterWidthPx + 10) * Math.min(1.15, effectiveDockScale) : 0;
  const dockRightEdge = dockLeftOffsetPx + scaledDockW;
  const availableRightOfDock =
    (liftColorsBottomPx !== null || liftLayersBottomPx !== null ? availW - gap : rightMaxX) -
    dockRightEdge;
  const floatDryAboveDock =
    dryClusterWidthPx > 0 &&
    (liftColorsBottomPx !== null || scaledDryW > availableRightOfDock);

  // Compute exact bottom vertical clearance for left & right vertical StudioRailSliders
  const dockFootprintBottom = gap + scaledDockH + 14;
  const leftOrbTop =
    (colorsBottomLeft ? (liftColorsBottomPx ?? gap) + colorsH + 12 : 0) ||
    (layersBottomLeft ? (liftLayersBottomPx ?? gap) + layersH + 12 : 0);
  const rightOrbTop =
    (colorsBottomRight ? (liftColorsBottomPx ?? gap) + colorsH + 12 : 0) ||
    (layersBottomRight ? (liftLayersBottomPx ?? gap) + layersH + 12 : 0);

  const dockReachesLeftEdge = dockLeftOffsetPx < 54;
  const dockReachesRightEdge = dockRightEdge > availW - 54;

  const leftBottomClearancePx = Math.ceil(
    Math.max(
      leftOrbTop,
      dockReachesLeftEdge ? dockFootprintBottom : gap + 18
    )
  );
  const rightBottomClearancePx = Math.ceil(
    Math.max(
      rightOrbTop,
      dockReachesRightEdge ? dockFootprintBottom : gap + 18,
      floatDryAboveDock && dockRightEdge > availW - 96 ? dockFootprintBottom + 46 : 0
    )
  );

  return {
    effectiveDockScale: Number(effectiveDockScale.toFixed(3)),
    scaledDockW: Math.round(scaledDockW),
    scaledDockH: Math.round(scaledDockH),
    dockLeftOffsetPx,
    liftColorsBottomPx,
    liftLayersBottomPx,
    floatDryAboveDock,
    leftBottomClearancePx,
    rightBottomClearancePx,
  };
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
