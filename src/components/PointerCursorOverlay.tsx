import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  FingerPointerConfig,
  InterfacePrefs,
  TOOL_DESCRIPTIONS,
  ToolSettings,
  ToolType,
} from '../types/studio';
import { computeSPenTiltMetrics } from '../utils/sPenUtils';

export interface ActivePointerCursor {
  fingerX: number;
  fingerY: number;
  tipX: number;
  tipY: number;
  visible: boolean;
  pointerType?: string;
  isHovering?: boolean;
  pressure?: number;
  tiltX?: number;
  tiltY?: number;
  twist?: number;
  ropeAnchorX?: number;
  ropeAnchorY?: number;
  ropeRadiusPx?: number;
}

export interface PointerCursorOverlayHandle {
  update: (cursor: ActivePointerCursor | null) => void;
}

interface PointerCursorOverlayProps {
  disabled: boolean;
  activeTool: ToolType;
  color: string;
  currentToolSetting: ToolSettings;
  viewportScale: number;
  fingerPointer: FingerPointerConfig;
  interfacePrefs: InterfacePrefs;
}

interface CursorModeSnapshot {
  visible: boolean;
  isHovering: boolean;
  pointerType: string;
  hasRopeGuide: boolean;
}

interface SpringAnimSnapshot {
  diameter: number;
  tiltBoost: number;
  nibScale: number;
  pressureScale: number;
  pressureOpacity: number;
  touchPulse: number;
  toolPulse: number;
  sizeFlash: number;
}

const EMPTY_MODE: CursorModeSnapshot = {
  visible: false,
  isHovering: false,
  pointerType: '',
  hasRopeGuide: false,
};

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function formatSizeLabel(size: number): string {
  return size < 10 ? `${size.toFixed(1)} px` : `${Math.round(size)} px`;
}

function getToolDisplayName(tool: ToolType, settings: ToolSettings): string {
  if (tool === 'blend') {
    if (settings.blendModeType === 'watercolor') return 'Water Blend';
    if (settings.blendModeType === 'grain') return 'Grain Rub';
    if (settings.blendModeType === 'stipple') return 'Stipple';
    return settings.blendModeType === 'soften' ? 'Blur' : 'Smudge';
  }
  if (tool === 'eraser') {
    if (settings.eraserStyle === 'soft') return 'Soft Eraser';
    if (settings.eraserStyle === 'kneaded') return 'Kneaded Eraser';
    if (settings.eraserStyle === 'textured') return 'Textured Eraser';
    return 'Eraser';
  }
  return TOOL_DESCRIPTIONS[tool]?.label ?? tool;
}

function computeHasRopeGuide(cursor: ActivePointerCursor | null): boolean {
  return Boolean(
    cursor &&
      cursor.visible &&
      !cursor.isHovering &&
      cursor.ropeRadiusPx &&
      cursor.ropeRadiusPx > 1 &&
      typeof cursor.ropeAnchorX === 'number' &&
      typeof cursor.ropeAnchorY === 'number'
  );
}

/**
 * Isolated, rAF-throttled live brush cursor, S Pen Air View hover ring, and
 * Finger Offset pointer overlay with smooth spring-interpolated size, touch-down
 * nib scale, live pressure ring, and tool switch transitions. Driven imperatively
 * via DOM/SVG refs so 60-120Hz pointermove & spring frames cause zero React re-renders.
 */
export const PointerCursorOverlay = forwardRef<
  PointerCursorOverlayHandle,
  PointerCursorOverlayProps
>(function PointerCursorOverlay(
  {
    disabled,
    activeTool,
    color,
    currentToolSetting,
    viewportScale,
    fingerPointer,
    interfacePrefs,
  },
  ref
) {
  const [cursorMode, setCursorMode] = useState<CursorModeSnapshot>(EMPTY_MODE);
  const cursorModeRef = useRef<CursorModeSnapshot>(EMPTY_MODE);
  const cursorDataRef = useRef<ActivePointerCursor | null>(null);
  const pendingRef = useRef<ActivePointerCursor | null | undefined>(undefined);
  const rafRef = useRef<number | null>(null);
  const cursorVisibleRef = useRef<boolean>(false);
  cursorVisibleRef.current = cursorMode.visible;

  // Brief centered preview when switching tools while pointer is off-canvas
  const [transientStage, setTransientStage] = useState<'hidden' | 'visible' | 'leaving'>('hidden');
  const [transientBadge, setTransientBadge] = useState<string | null>(null);
  const transientFadeTimerRef = useRef<number | null>(null);
  const transientHideTimerRef = useRef<number | null>(null);

  // Subtle on-cursor floating badge during hover tool-switch / keyboard size step
  const [hoverBadge, setHoverBadge] = useState<string | null>(null);
  const hoverBadgeTimerRef = useRef<number | null>(null);

  const targetBaseDiameter = Math.max(
    3,
    Math.min(560, currentToolSetting.size * viewportScale)
  );

  // Spring physics state & latest snapshot kept in refs so rAF runs with 0 React re-renders
  const springRef = useRef({
    diameter: targetBaseDiameter,
    diameterVel: 0,
    targetDiameter: targetBaseDiameter,
    tiltBoost: 1,
    tiltVel: 0,
    targetTiltBoost: 1,
    nibScale: 1,
    nibScaleVel: 0,
    targetNibScale: 1,
    pressureScale: 0.34,
    pressureScaleVel: 0,
    targetPressureScale: 0.34,
    pressureOpacity: 0,
    pressureOpacityVel: 0,
    targetPressureOpacity: 0,
    touchPulseStart: 0,
    toolPulseStart: 0,
    sizeFlashStart: 0,
    lastTime: 0,
  });
  const animRef = useRef<SpringAnimSnapshot>({
    diameter: targetBaseDiameter,
    tiltBoost: 1,
    nibScale: 1,
    pressureScale: 0.34,
    pressureOpacity: 0,
    touchPulse: 0,
    toolPulse: 0,
    sizeFlash: 0,
  });
  const springRafRef = useRef<number | null>(null);
  const prevContactRef = useRef<{ visible: boolean; pressed: boolean }>({
    visible: false,
    pressed: false,
  });

  // Direct DOM / SVG element refs updated at 60-120fps without reconciliation
  const anchorSvgRef = useRef<SVGSVGElement | null>(null);
  const nibGroupRef = useRef<SVGGElement | null>(null);
  const touchPulseRef = useRef<SVGEllipseElement | null>(null);
  const toolPulseRef = useRef<SVGEllipseElement | null>(null);
  const tintWashRef = useRef<SVGEllipseElement | null>(null);
  const blendHaloRef = useRef<SVGEllipseElement | null>(null);
  const eraserWashRef = useRef<SVGEllipseElement | null>(null);
  const outerRingRef = useRef<SVGEllipseElement | null>(null);
  const innerRingRef = useRef<SVGEllipseElement | null>(null);
  const pressureGroupRef = useRef<SVGGElement | null>(null);
  const pressureFillRef = useRef<SVGEllipseElement | null>(null);
  const pressureDarkRef = useRef<SVGEllipseElement | null>(null);
  const pressureAccentRef = useRef<SVGEllipseElement | null>(null);
  const azimuthLineRef = useRef<SVGLineElement | null>(null);
  const fillPulseCircleRef = useRef<SVGCircleElement | null>(null);
  const crosshairGroupRef = useRef<SVGGElement | null>(null);
  const fingerLineRef = useRef<SVGLineElement | null>(null);
  const fingerRingRef = useRef<HTMLDivElement | null>(null);
  const ropeCircleDarkRef = useRef<SVGCircleElement | null>(null);
  const ropeCircleAccentRef = useRef<SVGCircleElement | null>(null);
  const ropeLineDarkRef = useRef<SVGLineElement | null>(null);
  const ropeLineAccentRef = useRef<SVGLineElement | null>(null);
  const ropeNibDotRef = useRef<SVGCircleElement | null>(null);
  const ropeAnchorDotRef = useRef<SVGCircleElement | null>(null);
  const badgeContainerRef = useRef<HTMLDivElement | null>(null);

  // Latest React props kept in ref for imperative rAF access
  const propsRef = useRef({
    disabled,
    activeTool,
    color,
    currentToolSetting,
    fingerPointer,
    interfacePrefs,
    transientStage,
    hoverBadge,
    transientBadge,
  });
  propsRef.current = {
    disabled,
    activeTool,
    color,
    currentToolSetting,
    fingerPointer,
    interfacePrefs,
    transientStage,
    hoverBadge,
    transientBadge,
  };

  const clearTransientTimers = () => {
    if (transientFadeTimerRef.current !== null) {
      window.clearTimeout(transientFadeTimerRef.current);
      transientFadeTimerRef.current = null;
    }
    if (transientHideTimerRef.current !== null) {
      window.clearTimeout(transientHideTimerRef.current);
      transientHideTimerRef.current = null;
    }
  };

  const syncDomFromRefs = useCallback(() => {
    const p = propsRef.current;
    const cursor = cursorDataRef.current;
    const anim = animRef.current;
    const mode = cursorModeRef.current;

    const showLiveCursor = Boolean(
      !p.disabled &&
        cursor &&
        cursor.visible &&
        (p.interfacePrefs.showBrushCursor ||
          p.fingerPointer.enabled ||
          mode.hasRopeGuide ||
          (cursor.pointerType === 'pen' && cursor.isHovering && p.interfacePrefs.sPenHoverPreview)) &&
        !(p.activeTool === 'fill' && !p.fingerPointer.enabled)
    );
    const showTransientCenter = !p.disabled && !showLiveCursor && p.transientStage !== 'hidden';
    if (!showLiveCursor && !showTransientCenter) return;

    const isEraser = p.activeTool === 'eraser';
    const isBlend = p.activeTool === 'blend';
    const isFill = p.activeTool === 'fill';

    const isSPenHover = Boolean(
      cursor &&
        cursor.pointerType === 'pen' &&
        cursor.isHovering &&
        p.interfacePrefs.sPenHoverPreview
    );

    const rawTiltInfo =
      cursor && cursor.pointerType === 'pen'
        ? computeSPenTiltMetrics(cursor.tiltX ?? 0, cursor.tiltY ?? 0)
        : { tiltDeg: 0, tiltMag: 0, azimuthRad: 0 };
    const showTiltEllipse = Boolean(
      showLiveCursor &&
        cursor &&
        cursor.pointerType === 'pen' &&
        p.interfacePrefs.sPenTiltEnabled &&
        rawTiltInfo.tiltMag > 0.04
    );
    const azimuthDeg = (rawTiltInfo.azimuthRad * 180) / Math.PI;

    const rx = Math.min(280, (anim.diameter / 2) * anim.tiltBoost);
    const ry = Math.min(280, anim.diameter / 2);
    const nibScale = showLiveCursor ? anim.nibScale : 1;
    const pressureRx = Math.max(1.5, rx * anim.pressureScale);
    const pressureRy = Math.max(1.5, ry * anim.pressureScale);
    const showPressureRing = showLiveCursor && anim.pressureOpacity > 0.015;

    const activeTipX = showLiveCursor && cursor ? cursor.tipX : window.innerWidth / 2;
    const activeTipY = showLiveCursor && cursor ? cursor.tipY : window.innerHeight / 2;

    if (anchorSvgRef.current) {
      anchorSvgRef.current.style.transform = `translate3d(${activeTipX - 1}px, ${activeTipY - 1}px, 0)`;
    }

    if (nibGroupRef.current) {
      if (showTiltEllipse) {
        nibGroupRef.current.setAttribute(
          'transform',
          `scale(${nibScale.toFixed(4)}) rotate(${azimuthDeg.toFixed(1)} 0 0)`
        );
      } else if (nibScale !== 1) {
        nibGroupRef.current.setAttribute('transform', `scale(${nibScale.toFixed(4)})`);
      } else {
        nibGroupRef.current.removeAttribute('transform');
      }
    }

    const pulseStroke = isEraser
      ? 'rgba(248, 165, 148, 0.9)'
      : isBlend
      ? 'rgba(125, 211, 252, 0.9)'
      : 'rgba(232, 93, 63, 0.9)';

    const touchPulseEase = anim.touchPulse > 0 ? 1 - Math.pow(1 - anim.touchPulse, 3) : 0;
    if (touchPulseRef.current) {
      if (showLiveCursor && anim.touchPulse > 0) {
        const factor = 0.92 + touchPulseEase * 0.38;
        touchPulseRef.current.style.display = '';
        touchPulseRef.current.setAttribute('rx', (Math.max(5.5, rx) * factor).toFixed(2));
        touchPulseRef.current.setAttribute('ry', (Math.max(5.5, ry) * factor).toFixed(2));
        touchPulseRef.current.setAttribute('stroke', pulseStroke);
        touchPulseRef.current.setAttribute(
          'stroke-width',
          Math.max(0.75, 1.9 * (1 - touchPulseEase)).toFixed(2)
        );
        touchPulseRef.current.setAttribute(
          'stroke-opacity',
          Math.max(0, (1 - touchPulseEase) * 0.62).toFixed(3)
        );
      } else {
        touchPulseRef.current.style.display = 'none';
      }
    }

    const pulseEase = anim.toolPulse > 0 ? 1 - Math.pow(1 - anim.toolPulse, 3) : 0;
    if (toolPulseRef.current) {
      if (anim.toolPulse > 0) {
        const factor = 0.86 + pulseEase * 0.42;
        toolPulseRef.current.style.display = '';
        toolPulseRef.current.setAttribute('rx', Math.max(4, rx * factor).toFixed(2));
        toolPulseRef.current.setAttribute('ry', Math.max(4, ry * factor).toFixed(2));
        toolPulseRef.current.setAttribute('stroke', pulseStroke);
        toolPulseRef.current.setAttribute(
          'stroke-width',
          Math.max(0.8, 2.2 * (1 - pulseEase)).toFixed(2)
        );
        toolPulseRef.current.setAttribute(
          'stroke-opacity',
          Math.max(0, (1 - pulseEase) * 0.72).toFixed(3)
        );
      } else {
        toolPulseRef.current.style.display = 'none';
      }
    }

    if (fillPulseCircleRef.current) {
      if (isFill && showTransientCenter && anim.toolPulse > 0) {
        fillPulseCircleRef.current.style.display = '';
        fillPulseCircleRef.current.setAttribute('r', (12 + pulseEase * 14).toFixed(2));
        fillPulseCircleRef.current.setAttribute(
          'stroke-width',
          Math.max(0.8, 2 * (1 - pulseEase)).toFixed(2)
        );
        fillPulseCircleRef.current.setAttribute(
          'stroke-opacity',
          Math.max(0, (1 - pulseEase) * 0.75).toFixed(3)
        );
      } else {
        fillPulseCircleRef.current.style.display = 'none';
      }
    }

    const baseColorTintOpacity =
      isSPenHover && p.interfacePrefs.sPenHoverColorPreview && !isEraser && !isBlend && !isFill
        ? Math.min(0.28, Math.max(0.08, p.currentToolSetting.opacity * 0.28))
        : 0;
    const flashBoost =
      !isEraser && !isBlend && !isFill
        ? Math.max(anim.sizeFlash * 0.14, anim.toolPulse > 0 ? (1 - pulseEase) * 0.2 : 0)
        : 0;
    const effectiveFillOpacity = Math.min(
      0.34,
      showTransientCenter && !isEraser && !isBlend && !isFill
        ? Math.max(0.18, p.currentToolSetting.opacity * 0.24)
        : baseColorTintOpacity + flashBoost
    );

    if (tintWashRef.current) {
      if (effectiveFillOpacity > 0.005) {
        tintWashRef.current.style.display = '';
        tintWashRef.current.setAttribute('rx', rx.toFixed(2));
        tintWashRef.current.setAttribute('ry', ry.toFixed(2));
        tintWashRef.current.setAttribute('fill', p.color);
        tintWashRef.current.setAttribute('fill-opacity', effectiveFillOpacity.toFixed(3));
      } else {
        tintWashRef.current.style.display = 'none';
      }
    }

    const rxStr = rx.toFixed(2);
    const ryStr = ry.toFixed(2);

    if (blendHaloRef.current) {
      blendHaloRef.current.setAttribute('rx', rxStr);
      blendHaloRef.current.setAttribute('ry', ryStr);
    }
    if (eraserWashRef.current) {
      eraserWashRef.current.setAttribute('rx', rxStr);
      eraserWashRef.current.setAttribute('ry', ryStr);
    }
    if (outerRingRef.current) {
      outerRingRef.current.setAttribute('rx', rxStr);
      outerRingRef.current.setAttribute('ry', ryStr);
    }
    if (innerRingRef.current) {
      const primaryStroke = p.interfacePrefs.highContrastCursor
        ? '#FFFFFF'
        : isEraser
        ? 'rgba(255, 224, 218, 0.96)'
        : isBlend
        ? 'rgba(165, 228, 255, 0.96)'
        : isSPenHover
        ? 'rgba(232, 93, 63, 0.95)'
        : anim.sizeFlash > 0.15
        ? 'rgba(255, 244, 240, 0.98)'
        : 'rgba(255, 255, 255, 0.92)';
      innerRingRef.current.setAttribute('rx', rxStr);
      innerRingRef.current.setAttribute('ry', ryStr);
      innerRingRef.current.setAttribute('stroke', primaryStroke);
      innerRingRef.current.setAttribute(
        'stroke-width',
        p.interfacePrefs.highContrastCursor ? '1.75' : anim.sizeFlash > 0.1 ? '1.45' : '1.15'
      );
    }

    if (pressureGroupRef.current) {
      if (showPressureRing) {
        const pRxStr = pressureRx.toFixed(2);
        const pRyStr = pressureRy.toFixed(2);
        pressureGroupRef.current.style.display = '';
        pressureGroupRef.current.setAttribute('opacity', anim.pressureOpacity.toFixed(3));
        if (pressureFillRef.current) {
          pressureFillRef.current.setAttribute('rx', pRxStr);
          pressureFillRef.current.setAttribute('ry', pRyStr);
        }
        if (pressureDarkRef.current) {
          pressureDarkRef.current.setAttribute('rx', pRxStr);
          pressureDarkRef.current.setAttribute('ry', pRyStr);
        }
        if (pressureAccentRef.current) {
          pressureAccentRef.current.setAttribute('rx', pRxStr);
          pressureAccentRef.current.setAttribute('ry', pRyStr);
        }
      } else {
        pressureGroupRef.current.style.display = 'none';
      }
    }

    if (azimuthLineRef.current) {
      if (showTiltEllipse && p.interfacePrefs.sPenAzimuthEnabled) {
        azimuthLineRef.current.style.display = '';
        azimuthLineRef.current.setAttribute('x1', rxStr);
        azimuthLineRef.current.setAttribute('x2', (rx + 7).toFixed(2));
      } else {
        azimuthLineRef.current.style.display = 'none';
      }
    }

    if (crosshairGroupRef.current) {
      if (nibScale !== 1) {
        crosshairGroupRef.current.setAttribute('transform', `scale(${nibScale.toFixed(4)})`);
      } else {
        crosshairGroupRef.current.removeAttribute('transform');
      }
    }

    if (showLiveCursor && cursor && p.fingerPointer.enabled && cursor.pointerType !== 'pen') {
      if (fingerLineRef.current) {
        fingerLineRef.current.setAttribute('x1', cursor.fingerX.toFixed(1));
        fingerLineRef.current.setAttribute('y1', cursor.fingerY.toFixed(1));
        fingerLineRef.current.setAttribute('x2', cursor.tipX.toFixed(1));
        fingerLineRef.current.setAttribute('y2', cursor.tipY.toFixed(1));
      }
      if (fingerRingRef.current) {
        fingerRingRef.current.style.transform = `translate3d(${cursor.fingerX}px, ${cursor.fingerY}px, 0) scale(${nibScale.toFixed(4)})`;
      }
    }

    if (
      showLiveCursor &&
      mode.hasRopeGuide &&
      cursor &&
      cursor.ropeAnchorX !== undefined &&
      cursor.ropeAnchorY !== undefined &&
      cursor.ropeRadiusPx !== undefined
    ) {
      const tipXStr = cursor.tipX.toFixed(1);
      const tipYStr = cursor.tipY.toFixed(1);
      const anchorXStr = cursor.ropeAnchorX.toFixed(1);
      const anchorYStr = cursor.ropeAnchorY.toFixed(1);
      const radiusStr = cursor.ropeRadiusPx.toFixed(1);
      const ropeDist = Math.hypot(
        cursor.ropeAnchorX - cursor.tipX,
        cursor.ropeAnchorY - cursor.tipY
      );
      const ropeIsTaut = ropeDist >= cursor.ropeRadiusPx * 0.85;

      if (ropeCircleDarkRef.current) {
        ropeCircleDarkRef.current.setAttribute('cx', tipXStr);
        ropeCircleDarkRef.current.setAttribute('cy', tipYStr);
        ropeCircleDarkRef.current.setAttribute('r', radiusStr);
      }
      if (ropeCircleAccentRef.current) {
        ropeCircleAccentRef.current.setAttribute('cx', tipXStr);
        ropeCircleAccentRef.current.setAttribute('cy', tipYStr);
        ropeCircleAccentRef.current.setAttribute('r', radiusStr);
        ropeCircleAccentRef.current.setAttribute(
          'stroke',
          ropeIsTaut ? 'rgba(232, 93, 63, 0.55)' : 'rgba(255, 255, 255, 0.38)'
        );
      }
      const showRopeTether = ropeDist > 1.5;
      if (ropeLineDarkRef.current) {
        ropeLineDarkRef.current.style.display = showRopeTether ? '' : 'none';
        if (showRopeTether) {
          ropeLineDarkRef.current.setAttribute('x1', tipXStr);
          ropeLineDarkRef.current.setAttribute('y1', tipYStr);
          ropeLineDarkRef.current.setAttribute('x2', anchorXStr);
          ropeLineDarkRef.current.setAttribute('y2', anchorYStr);
        }
      }
      if (ropeLineAccentRef.current) {
        ropeLineAccentRef.current.style.display = showRopeTether ? '' : 'none';
        if (showRopeTether) {
          ropeLineAccentRef.current.setAttribute('x1', tipXStr);
          ropeLineAccentRef.current.setAttribute('y1', tipYStr);
          ropeLineAccentRef.current.setAttribute('x2', anchorXStr);
          ropeLineAccentRef.current.setAttribute('y2', anchorYStr);
          ropeLineAccentRef.current.setAttribute(
            'stroke',
            ropeIsTaut ? '#E85D3F' : 'rgba(244, 244, 246, 0.86)'
          );
        }
      }
      if (ropeNibDotRef.current) {
        ropeNibDotRef.current.setAttribute('cx', tipXStr);
        ropeNibDotRef.current.setAttribute('cy', tipYStr);
        ropeNibDotRef.current.setAttribute('r', (2.4 * nibScale).toFixed(2));
      }
      if (ropeAnchorDotRef.current) {
        ropeAnchorDotRef.current.setAttribute('cx', anchorXStr);
        ropeAnchorDotRef.current.setAttribute('cy', anchorYStr);
      }
    }

    if (badgeContainerRef.current) {
      badgeContainerRef.current.style.transform = `translate3d(${activeTipX}px, ${
        activeTipY + (isFill ? 22 : Math.min(280, ry * nibScale) + 14)
      }px, 0) translateX(-50%)`;
    }
  }, []);

  const ensureSpringRunning = useCallback(() => {
    if (springRafRef.current !== null) return;
    springRef.current.lastTime = performance.now();

    const step = (now: number) => {
      const s = springRef.current;
      const dt = Math.min(0.032, Math.max(0.001, (now - s.lastTime) / 1000));
      s.lastTime = now;

      const reduced = prefersReducedMotion();

      if (reduced) {
        s.diameter = s.targetDiameter;
        s.diameterVel = 0;
        s.tiltBoost = s.targetTiltBoost;
        s.tiltVel = 0;
        s.nibScale = s.targetNibScale;
        s.nibScaleVel = 0;
        s.pressureScale = s.targetPressureScale;
        s.pressureScaleVel = 0;
        s.pressureOpacity = s.targetPressureOpacity;
        s.pressureOpacityVel = 0;
      } else {
        const dAcc = (s.targetDiameter - s.diameter) * 380 - s.diameterVel * 34;
        s.diameterVel += dAcc * dt;
        s.diameter = Math.max(2, s.diameter + s.diameterVel * dt);

        const tAcc = (s.targetTiltBoost - s.tiltBoost) * 320 - s.tiltVel * 32;
        s.tiltVel += tAcc * dt;
        s.tiltBoost = Math.max(1, s.tiltBoost + s.tiltVel * dt);

        const nAcc = (s.targetNibScale - s.nibScale) * 440 - s.nibScaleVel * 27;
        s.nibScaleVel += nAcc * dt;
        s.nibScale = Math.max(0.35, Math.min(1.45, s.nibScale + s.nibScaleVel * dt));

        const pAcc = (s.targetPressureScale - s.pressureScale) * 380 - s.pressureScaleVel * 25;
        s.pressureScaleVel += pAcc * dt;
        s.pressureScale = Math.max(0.14, Math.min(1.35, s.pressureScale + s.pressureScaleVel * dt));

        const oAcc =
          (s.targetPressureOpacity - s.pressureOpacity) * 340 - s.pressureOpacityVel * 34;
        s.pressureOpacityVel += oAcc * dt;
        s.pressureOpacity = clamp01(s.pressureOpacity + s.pressureOpacityVel * dt);
      }

      let touchPulse = 0;
      if (!reduced && s.touchPulseStart > 0) {
        const elapsed = now - s.touchPulseStart;
        if (elapsed < 250) {
          touchPulse = Math.max(0.001, elapsed / 250);
        } else {
          s.touchPulseStart = 0;
        }
      } else {
        s.touchPulseStart = 0;
      }

      let toolPulse = 0;
      if (!reduced && s.toolPulseStart > 0) {
        const elapsed = now - s.toolPulseStart;
        if (elapsed < 280) {
          toolPulse = Math.max(0.001, elapsed / 280);
        } else {
          s.toolPulseStart = 0;
        }
      } else {
        s.toolPulseStart = 0;
      }

      let sizeFlash = 0;
      if (!reduced && s.sizeFlashStart > 0) {
        const elapsed = now - s.sizeFlashStart;
        if (elapsed < 240) {
          sizeFlash = 1 - elapsed / 240;
        } else {
          s.sizeFlashStart = 0;
        }
      } else {
        s.sizeFlashStart = 0;
      }

      const dSettled =
        Math.abs(s.targetDiameter - s.diameter) < 0.12 && Math.abs(s.diameterVel) < 0.4;
      const tSettled =
        Math.abs(s.targetTiltBoost - s.tiltBoost) < 0.003 && Math.abs(s.tiltVel) < 0.01;
      const nSettled =
        Math.abs(s.targetNibScale - s.nibScale) < 0.002 && Math.abs(s.nibScaleVel) < 0.015;
      const pSettled =
        Math.abs(s.targetPressureScale - s.pressureScale) < 0.002 &&
        Math.abs(s.pressureScaleVel) < 0.015;
      const oSettled =
        Math.abs(s.targetPressureOpacity - s.pressureOpacity) < 0.004 &&
        Math.abs(s.pressureOpacityVel) < 0.02;

      if (dSettled) {
        s.diameter = s.targetDiameter;
        s.diameterVel = 0;
      }
      if (tSettled) {
        s.tiltBoost = s.targetTiltBoost;
        s.tiltVel = 0;
      }
      if (nSettled) {
        s.nibScale = s.targetNibScale;
        s.nibScaleVel = 0;
      }
      if (pSettled) {
        s.pressureScale = s.targetPressureScale;
        s.pressureScaleVel = 0;
      }
      if (oSettled) {
        s.pressureOpacity = s.targetPressureOpacity;
        s.pressureOpacityVel = 0;
      }

      animRef.current = {
        diameter: s.diameter,
        tiltBoost: s.tiltBoost,
        nibScale: s.nibScale,
        pressureScale: s.pressureScale,
        pressureOpacity: s.pressureOpacity,
        touchPulse,
        toolPulse,
        sizeFlash,
      };
      syncDomFromRefs();

      if (
        dSettled &&
        tSettled &&
        nSettled &&
        pSettled &&
        oSettled &&
        touchPulse === 0 &&
        toolPulse === 0 &&
        sizeFlash === 0
      ) {
        springRafRef.current = null;
      } else {
        springRafRef.current = requestAnimationFrame(step);
      }
    };

    springRafRef.current = requestAnimationFrame(step);
  }, [syncDomFromRefs]);

  const updateContactAndTiltSprings = useCallback(
    (latest: ActivePointerCursor | null) => {
      const p = propsRef.current;
      const s = springRef.current;

      const rawTiltInfo =
        latest && latest.pointerType === 'pen'
          ? computeSPenTiltMetrics(latest.tiltX ?? 0, latest.tiltY ?? 0)
          : { tiltDeg: 0, tiltMag: 0, azimuthRad: 0 };
      const targetTiltBoost =
        latest &&
        latest.pointerType === 'pen' &&
        p.interfacePrefs.sPenTiltEnabled &&
        rawTiltInfo.tiltMag > 0.03
          ? 1 + rawTiltInfo.tiltMag * p.interfacePrefs.sPenTiltStrength * 1.2
          : 1;

      const isPressedNow = Boolean(latest && latest.visible && !latest.isHovering);
      const normalizedPressure = isPressedNow
        ? clamp01(typeof latest?.pressure === 'number' && latest.pressure > 0 ? latest.pressure : 0.62)
        : 0;
      const targetPressureScale = isPressedNow
        ? 0.28 + Math.pow(normalizedPressure, 0.85) * 0.72
        : 0.34;
      const targetPressureOpacity = isPressedNow ? 1 : 0;

      const isVisibleNow = Boolean(!p.disabled && latest && latest.visible);
      const wasVisible = prevContactRef.current.visible;
      const wasPressed = prevContactRef.current.pressed;
      prevContactRef.current = { visible: isVisibleNow, pressed: isVisibleNow && isPressedNow };

      const tiltDelta = Math.abs(s.targetTiltBoost - targetTiltBoost);
      const pDelta = Math.abs(s.targetPressureScale - targetPressureScale);
      const oDelta = Math.abs(s.targetPressureOpacity - targetPressureOpacity);
      s.targetTiltBoost = targetTiltBoost;
      s.targetPressureScale = targetPressureScale;
      s.targetPressureOpacity = targetPressureOpacity;
      s.targetNibScale = 1;

      if (!isVisibleNow) {
        s.nibScale = 1;
        s.nibScaleVel = 0;
        s.pressureScale = 0.24;
        s.pressureScaleVel = 0;
        s.pressureOpacity = 0;
        s.pressureOpacityVel = 0;
        s.touchPulseStart = 0;
        animRef.current = {
          ...animRef.current,
          nibScale: 1,
          pressureScale: 0.24,
          pressureOpacity: 0,
          touchPulse: 0,
        };
        return;
      }

      const justTouchedDown = isPressedNow && !wasPressed;
      const justLiftedToHover = !isPressedNow && wasPressed;

      if (justTouchedDown) {
        if (prefersReducedMotion()) {
          s.nibScale = 1;
          s.nibScaleVel = 0;
          s.pressureScale = targetPressureScale;
          s.pressureScaleVel = 0;
          s.pressureOpacity = 1;
          s.pressureOpacityVel = 0;
        } else if (!wasVisible) {
          s.nibScale = 0.64;
          s.nibScaleVel = 4.4;
          s.pressureScale = 0.2;
          s.pressureScaleVel = 3.8;
          s.pressureOpacity = 0.15;
          s.pressureOpacityVel = 4.5;
          s.touchPulseStart = performance.now();
        } else {
          s.nibScale = 0.88;
          s.nibScaleVel = 2.9;
          s.pressureScale = 0.24;
          s.pressureScaleVel = 3.6;
          s.pressureOpacity = 0.2;
          s.pressureOpacityVel = 4.5;
          s.touchPulseStart = performance.now();
        }
        ensureSpringRunning();
        return;
      }

      if (justLiftedToHover) {
        if (!prefersReducedMotion()) {
          s.nibScaleVel += 1.6;
        }
        ensureSpringRunning();
        return;
      }

      if (pDelta > 0.004 || oDelta > 0.01 || tiltDelta > 0.003) {
        ensureSpringRunning();
      }
    },
    [ensureSpringRunning]
  );

  const commitModeSnapshot = useCallback((nextMode: CursorModeSnapshot) => {
    const prev = cursorModeRef.current;
    if (
      prev.visible === nextMode.visible &&
      prev.isHovering === nextMode.isHovering &&
      prev.pointerType === nextMode.pointerType &&
      prev.hasRopeGuide === nextMode.hasRopeGuide
    ) {
      return;
    }
    cursorModeRef.current = nextMode;
    setCursorMode(nextMode);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      update(next: ActivePointerCursor | null) {
        if (next === null) {
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          pendingRef.current = undefined;
          cursorDataRef.current = null;
          updateContactAndTiltSprings(null);
          commitModeSnapshot(EMPTY_MODE);
          return;
        }
        if (next.visible) {
          clearTransientTimers();
          setTransientStage((prev) => (prev === 'hidden' ? prev : 'hidden'));
        }
        pendingRef.current = next;
        if (rafRef.current === null) {
          rafRef.current = requestAnimationFrame(() => {
            rafRef.current = null;
            if (pendingRef.current !== undefined) {
              const latest = pendingRef.current;
              pendingRef.current = undefined;
              cursorDataRef.current = latest;
              const nextMode: CursorModeSnapshot = latest
                ? {
                    visible: Boolean(latest.visible),
                    isHovering: Boolean(latest.isHovering),
                    pointerType: latest.pointerType ?? '',
                    hasRopeGuide: computeHasRopeGuide(latest),
                  }
                : EMPTY_MODE;
              updateContactAndTiltSprings(latest);
              commitModeSnapshot(nextMode);
              syncDomFromRefs();
            }
          });
        }
      },
    }),
    [commitModeSnapshot, syncDomFromRefs, updateContactAndTiltSprings]
  );

  // Sync DOM attributes after React mounts/updates structural subtrees
  useLayoutEffect(() => {
    syncDomFromRefs();
  });

  // Cleanup all animation frames and timers on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (springRafRef.current !== null) cancelAnimationFrame(springRafRef.current);
      clearTransientTimers();
      if (hoverBadgeTimerRef.current !== null) {
        window.clearTimeout(hoverBadgeTimerRef.current);
      }
    };
  }, []);

  // Dismiss transient preview & reset springs if overlay becomes disabled
  useEffect(() => {
    if (disabled) {
      clearTransientTimers();
      setTransientStage('hidden');
      setHoverBadge(null);
      updateContactAndTiltSprings(null);
    } else if (cursorDataRef.current) {
      updateContactAndTiltSprings(cursorDataRef.current);
    }
  }, [disabled, updateContactAndTiltSprings]);

  // Smoothly spring diameter whenever brush size or zoom changes
  const prevSizeRef = useRef<number>(currentToolSetting.size);
  useEffect(() => {
    const s = springRef.current;
    const sizeChanged = Math.abs(prevSizeRef.current - currentToolSetting.size) > 0.01;
    prevSizeRef.current = currentToolSetting.size;

    const diameterDelta = Math.abs(s.targetDiameter - targetBaseDiameter);
    s.targetDiameter = targetBaseDiameter;

    if (sizeChanged && activeTool !== 'fill') {
      s.sizeFlashStart = performance.now();
      if (cursorVisibleRef.current && !disabled) {
        setHoverBadge(formatSizeLabel(currentToolSetting.size));
        if (hoverBadgeTimerRef.current !== null) {
          window.clearTimeout(hoverBadgeTimerRef.current);
        }
        hoverBadgeTimerRef.current = window.setTimeout(() => {
          setHoverBadge(null);
          hoverBadgeTimerRef.current = null;
        }, 560);
      }
    }

    if (diameterDelta > 0.05 || sizeChanged) {
      ensureSpringRunning();
    }
  }, [activeTool, currentToolSetting.size, disabled, ensureSpringRunning, targetBaseDiameter]);

  // Trigger smooth tool-switch morph ripple + transient centered preview if off-canvas
  const prevToolKeyRef = useRef<string>(
    `${activeTool}:${currentToolSetting.blendModeType ?? ''}:${currentToolSetting.eraserStyle ?? ''}`
  );
  useEffect(() => {
    const nextKey = `${activeTool}:${currentToolSetting.blendModeType ?? ''}:${
      currentToolSetting.eraserStyle ?? ''
    }`;
    if (prevToolKeyRef.current === nextKey) return;
    prevToolKeyRef.current = nextKey;

    if (disabled) return;

    const s = springRef.current;
    s.toolPulseStart = performance.now();
    s.targetDiameter = targetBaseDiameter;
    ensureSpringRunning();

    const label = getToolDisplayName(activeTool, currentToolSetting);
    const badgeText =
      activeTool === 'fill' ? label : `${label} · ${formatSizeLabel(currentToolSetting.size)}`;

    if (cursorVisibleRef.current) {
      setHoverBadge(badgeText);
      if (hoverBadgeTimerRef.current !== null) {
        window.clearTimeout(hoverBadgeTimerRef.current);
      }
      hoverBadgeTimerRef.current = window.setTimeout(() => {
        setHoverBadge(null);
        hoverBadgeTimerRef.current = null;
      }, 720);
    } else if (interfacePrefs.showBrushCursor) {
      clearTransientTimers();
      setTransientBadge(badgeText);
      setTransientStage('visible');
      transientFadeTimerRef.current = window.setTimeout(() => {
        setTransientStage('leaving');
        transientFadeTimerRef.current = null;
      }, 560);
      transientHideTimerRef.current = window.setTimeout(() => {
        setTransientStage('hidden');
        setTransientBadge(null);
        transientHideTimerRef.current = null;
      }, 800);
    }
  }, [
    activeTool,
    currentToolSetting,
    disabled,
    ensureSpringRunning,
    interfacePrefs.showBrushCursor,
    targetBaseDiameter,
  ]);

  const showLiveCursor = Boolean(
    !disabled &&
      cursorMode.visible &&
      (interfacePrefs.showBrushCursor ||
        fingerPointer.enabled ||
        cursorMode.hasRopeGuide ||
        (cursorMode.pointerType === 'pen' &&
          cursorMode.isHovering &&
          interfacePrefs.sPenHoverPreview)) &&
      !(activeTool === 'fill' && !fingerPointer.enabled)
  );

  const showTransientCenter = !disabled && !showLiveCursor && transientStage !== 'hidden';

  if (!showLiveCursor && !showTransientCenter) {
    return null;
  }

  const isEraser = activeTool === 'eraser';
  const isBlend = activeTool === 'blend';
  const isFill = activeTool === 'fill';
  const isPressedNow = Boolean(showLiveCursor && !cursorMode.isHovering);

  const isSPenHover = Boolean(
    cursorMode.visible &&
      cursorMode.pointerType === 'pen' &&
      cursorMode.isHovering &&
      interfacePrefs.sPenHoverPreview
  );

  const showCursorShape =
    !isFill && (showTransientCenter || interfacePrefs.showBrushCursor || isSPenHover);

  const primaryStroke = interfacePrefs.highContrastCursor
    ? '#FFFFFF'
    : isEraser
    ? 'rgba(255, 224, 218, 0.96)'
    : isBlend
    ? 'rgba(165, 228, 255, 0.96)'
    : isSPenHover
    ? 'rgba(232, 93, 63, 0.95)'
    : 'rgba(255, 255, 255, 0.92)';

  const pressureStroke = interfacePrefs.highContrastCursor
    ? '#FFFFFF'
    : isEraser
    ? 'rgba(252, 165, 165, 0.95)'
    : isBlend
    ? 'rgba(125, 211, 252, 0.95)'
    : 'rgba(232, 93, 63, 0.95)';

  const strokeDash = isEraser
    ? '5 3.5'
    : isBlend && currentToolSetting.blendModeType === 'watercolor'
    ? '1.8 3.2'
    : isBlend && (currentToolSetting.blendModeType === 'grain' || currentToolSetting.blendModeType === 'stipple')
    ? '1.2 2.8'
    : isBlend && currentToolSetting.blendModeType === 'soften'
    ? '2.5 3'
    : undefined;

  const badgeText = showLiveCursor ? hoverBadge : transientBadge;

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-40 transition-opacity duration-200 ease-out ${
        showTransientCenter && transientStage === 'leaving' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {showLiveCursor && fingerPointer.enabled && cursorMode.pointerType !== 'pen' && (
        <>
          <svg className="absolute inset-0 w-full h-full">
            <line
              ref={fingerLineRef}
              x1={0}
              y1={0}
              x2={0}
              y2={0}
              stroke="rgba(232, 93, 63, 0.78)"
              strokeWidth="1.25"
              strokeDasharray="4 4"
            />
          </svg>
          <div
            ref={fingerRingRef}
            className="absolute w-10 h-10 -ml-5 -mt-5 rounded-full border border-black/30 bg-black/[0.05] shadow-[0_0_0_1px_rgba(255,255,255,0.65)] will-change-transform"
          />
        </>
      )}

      {/* Live Pull-String Rope Stabilization Guide (Nib -> Taut String -> Pointer Handle) */}
      {showLiveCursor && cursorMode.hasRopeGuide && (
        <svg className="absolute inset-0 w-full h-full overflow-visible">
          <circle
            ref={ropeCircleDarkRef}
            cx={0}
            cy={0}
            r={1}
            fill="none"
            stroke="rgba(0, 0, 0, 0.34)"
            strokeWidth="2.4"
            strokeDasharray="4 4"
          />
          <circle
            ref={ropeCircleAccentRef}
            cx={0}
            cy={0}
            r={1}
            fill="none"
            stroke="rgba(255, 255, 255, 0.38)"
            strokeWidth="1.15"
            strokeDasharray="4 4"
          />
          <line
            ref={ropeLineDarkRef}
            x1={0}
            y1={0}
            x2={0}
            y2={0}
            stroke="rgba(0, 0, 0, 0.55)"
            strokeWidth="3.2"
            strokeLinecap="round"
            style={{ display: 'none' }}
          />
          <line
            ref={ropeLineAccentRef}
            x1={0}
            y1={0}
            x2={0}
            y2={0}
            stroke="rgba(244, 244, 246, 0.86)"
            strokeWidth="1.65"
            strokeLinecap="round"
            style={{ display: 'none' }}
          />
          <circle
            ref={ropeNibDotRef}
            cx={0}
            cy={0}
            r={2.4}
            fill="#FFFFFF"
            stroke="#121215"
            strokeWidth="1.2"
          />
          <circle
            ref={ropeAnchorDotRef}
            cx={0}
            cy={0}
            r="3.8"
            fill="#E85D3F"
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />
        </svg>
      )}

      {/* Fixed-origin SVG anchored at (tipX, tipY) so spring radius & scale changes never jitter layout */}
      <svg
        ref={anchorSvgRef}
        width="2"
        height="2"
        viewBox="-1 -1 2 2"
        className="absolute top-0 left-0 overflow-visible will-change-transform"
      >
        {showCursorShape && (
          <g ref={nibGroupRef}>
            {/* Crisp touch-down contact spring ripple */}
            <ellipse
              ref={touchPulseRef}
              cx={0}
              cy={0}
              rx={4}
              ry={4}
              fill="none"
              style={{ display: 'none' }}
            />

            {/* Expanding echo ripple ring when switching tools */}
            <ellipse
              ref={toolPulseRef}
              cx={0}
              cy={0}
              rx={4}
              ry={4}
              fill="none"
              style={{ display: 'none' }}
            />

            {/* Subtle color tint wash (S Pen hover preview, transient tool morph, or size flash) */}
            <ellipse
              ref={tintWashRef}
              cx={0}
              cy={0}
              rx={4}
              ry={4}
              fill={color}
              style={{ display: 'none' }}
            />

            {/* Subtle soft inner halo for Blend / Smudge / Blur tools */}
            {isBlend && (
              <ellipse
                ref={blendHaloRef}
                cx={0}
                cy={0}
                rx={4}
                ry={4}
                fill="rgba(125, 211, 252, 0.14)"
                fillOpacity={showTransientCenter ? 0.9 : 0.55}
              />
            )}

            {/* Subtle translucent lift wash for Eraser during transient preview */}
            {isEraser && showTransientCenter && (
              <ellipse
                ref={eraserWashRef}
                cx={0}
                cy={0}
                rx={4}
                ry={4}
                fill="rgba(255, 255, 255, 0.14)"
              />
            )}

            {/* Outer dark contrast casing */}
            <ellipse
              ref={outerRingRef}
              cx={0}
              cy={0}
              rx={4}
              ry={4}
              fill="none"
              stroke={
                interfacePrefs.highContrastCursor
                  ? 'rgba(0, 0, 0, 0.92)'
                  : 'rgba(0, 0, 0, 0.54)'
              }
              strokeWidth={interfacePrefs.highContrastCursor ? '3.5' : '2.2'}
              strokeDasharray={strokeDash}
              className="transition-[stroke] duration-150 ease-out"
            />

            {/* Primary inner brush nib ring */}
            <ellipse
              ref={innerRingRef}
              cx={0}
              cy={0}
              rx={4}
              ry={4}
              fill="none"
              stroke={primaryStroke}
              strokeWidth={interfacePrefs.highContrastCursor ? '1.75' : '1.15'}
              strokeDasharray={strokeDash}
              className="transition-[stroke] duration-150 ease-out"
            />

            {/* Spring-animated live pressure ring (blooms on touch-down & tracks stylus/touch force) */}
            <g ref={pressureGroupRef} style={{ display: 'none' }}>
              {!isEraser && !isBlend && (
                <ellipse
                  ref={pressureFillRef}
                  cx={0}
                  cy={0}
                  rx={4}
                  ry={4}
                  fill={color}
                  fillOpacity={0.14}
                />
              )}
              <ellipse
                ref={pressureDarkRef}
                cx={0}
                cy={0}
                rx={4}
                ry={4}
                fill="none"
                stroke="rgba(0, 0, 0, 0.48)"
                strokeWidth="2.4"
              />
              <ellipse
                ref={pressureAccentRef}
                cx={0}
                cy={0}
                rx={4}
                ry={4}
                fill="none"
                stroke={pressureStroke}
                strokeWidth="1.25"
              />
            </g>

            {/* S Pen azimuth indicator tick */}
            {cursorMode.pointerType === 'pen' &&
              interfacePrefs.sPenTiltEnabled &&
              interfacePrefs.sPenAzimuthEnabled && (
                <line
                  ref={azimuthLineRef}
                  x1={4}
                  y1={0}
                  x2={11}
                  y2={0}
                  stroke="#E85D3F"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  style={{ display: 'none' }}
                />
              )}
          </g>
        )}

        {/* Fill tool transient switch diamond reticle */}
        {isFill && showTransientCenter && (
          <g>
            <circle
              ref={fillPulseCircleRef}
              cx={0}
              cy={0}
              r={12}
              fill="none"
              stroke="#E85D3F"
              style={{ display: 'none' }}
            />
            <rect
              x={-8}
              y={-8}
              width={16}
              height={16}
              transform="rotate(45)"
              fill={color}
              fillOpacity={0.35}
              stroke="rgba(0,0,0,0.65)"
              strokeWidth="2.4"
            />
            <rect
              x={-8}
              y={-8}
              width={16}
              height={16}
              transform="rotate(45)"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.2"
            />
          </g>
        )}

        {/* Precision center nib pointer / crosshair (scales smoothly with touch-down spring) */}
        {showLiveCursor &&
          (fingerPointer.enabled || interfacePrefs.highContrastCursor || isSPenHover || isPressedNow) && (
            <g ref={crosshairGroupRef}>
              {(fingerPointer.enabled || interfacePrefs.highContrastCursor || isSPenHover) && (
                <>
                  <line
                    x1={-6}
                    y1={0}
                    x2={6}
                    y2={0}
                    stroke={interfacePrefs.highContrastCursor ? '#000000' : '#E85D3F'}
                    strokeWidth={interfacePrefs.highContrastCursor ? '2.5' : '1'}
                  />
                  <line
                    x1={0}
                    y1={-6}
                    x2={0}
                    y2={6}
                    stroke={interfacePrefs.highContrastCursor ? '#000000' : '#E85D3F'}
                    strokeWidth={interfacePrefs.highContrastCursor ? '2.5' : '1'}
                  />
                  {interfacePrefs.highContrastCursor && (
                    <>
                      <line x1={-5} y1={0} x2={5} y2={0} stroke="#FFFFFF" strokeWidth="1.25" />
                      <line x1={0} y1={-5} x2={0} y2={5} stroke="#FFFFFF" strokeWidth="1.25" />
                    </>
                  )}
                </>
              )}
              <circle
                cx={0}
                cy={0}
                r={isPressedNow ? '2.1' : '1.75'}
                fill="#E85D3F"
                stroke={isPressedNow ? 'rgba(255, 255, 255, 0.85)' : 'none'}
                strokeWidth={isPressedNow ? '0.9' : '0'}
              />
            </g>
          )}
      </svg>

      {/* Compact floating size / tool badge tucked cleanly beneath the animated preview ring */}
      {badgeText && (
        <div
          ref={badgeContainerRef}
          className="absolute top-0 left-0 will-change-transform"
        >
          <div className="px-2.5 py-1 rounded-lg bg-white/95 border border-black/12 shadow-lg text-[11px] font-mono tabular-nums text-[#141418] whitespace-nowrap">
            {badgeText}
          </div>
        </div>
      )}
    </div>
  );
});
