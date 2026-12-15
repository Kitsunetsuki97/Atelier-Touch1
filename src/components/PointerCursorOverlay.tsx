import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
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

interface SpringRenderState {
  diameter: number;
  tiltBoost: number;
  toolPulse: number; // 0 -> 1 expanding ripple on tool switch
  sizeFlash: number; // 1 -> 0 brief accent highlight on size change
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

/**
 * Isolated, rAF-throttled live brush cursor, S Pen Air View hover ring, and
 * Finger Offset pointer overlay with smooth spring-interpolated size and tool
 * switch transitions. Driven imperatively via ref so pointermove events at
 * 60-120Hz never re-render the main App component tree.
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
  const [cursor, setCursor] = useState<ActivePointerCursor | null>(null);
  const pendingRef = useRef<ActivePointerCursor | null | undefined>(undefined);
  const rafRef = useRef<number | null>(null);
  const cursorVisibleRef = useRef<boolean>(false);
  cursorVisibleRef.current = Boolean(cursor && cursor.visible);

  // Brief centered preview when switching tools while pointer is off-canvas
  // (e.g. tapping a dock slot, brush library item, or using a tablet)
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
  const rawTiltInfo =
    cursor && cursor.pointerType === 'pen'
      ? computeSPenTiltMetrics(cursor.tiltX ?? 0, cursor.tiltY ?? 0)
      : { tiltDeg: 0, tiltMag: 0, azimuthRad: 0 };
  const targetTiltBoost =
    cursor &&
    cursor.pointerType === 'pen' &&
    interfacePrefs.sPenTiltEnabled &&
    rawTiltInfo.tiltMag > 0.03
      ? 1 + rawTiltInfo.tiltMag * interfacePrefs.sPenTiltStrength * 1.2
      : 1;

  // Spring physics state kept in refs so the rAF loop runs smoothly without
  // re-creating effects on every animation frame.
  const springRef = useRef({
    diameter: targetBaseDiameter,
    diameterVel: 0,
    targetDiameter: targetBaseDiameter,
    tiltBoost: targetTiltBoost,
    tiltVel: 0,
    targetTiltBoost: targetTiltBoost,
    toolPulseStart: 0,
    sizeFlashStart: 0,
    lastTime: 0,
  });
  const springRafRef = useRef<number | null>(null);
  const [animState, setAnimState] = useState<SpringRenderState>({
    diameter: targetBaseDiameter,
    tiltBoost: targetTiltBoost,
    toolPulse: 0,
    sizeFlash: 0,
  });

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

  const ensureSpringRunning = () => {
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
      } else {
        // Snappy lightly-damped spring (zeta ~ 0.87, settles cleanly in ~170ms)
        const stiffness = 380;
        const damping = 34;

        const dAcc = (s.targetDiameter - s.diameter) * stiffness - s.diameterVel * damping;
        s.diameterVel += dAcc * dt;
        s.diameter = Math.max(2, s.diameter + s.diameterVel * dt);

        const tAcc = (s.targetTiltBoost - s.tiltBoost) * 320 - s.tiltVel * 32;
        s.tiltVel += tAcc * dt;
        s.tiltBoost = Math.max(1, s.tiltBoost + s.tiltVel * dt);
      }

      // Tool-switch expanding echo ripple (280ms ease-out)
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

      // Brief highlight glow on size changes (240ms fade-out)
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

      if (dSettled) {
        s.diameter = s.targetDiameter;
        s.diameterVel = 0;
      }
      if (tSettled) {
        s.tiltBoost = s.targetTiltBoost;
        s.tiltVel = 0;
      }

      setAnimState({
        diameter: s.diameter,
        tiltBoost: s.tiltBoost,
        toolPulse,
        sizeFlash,
      });

      if (dSettled && tSettled && toolPulse === 0 && sizeFlash === 0) {
        springRafRef.current = null;
      } else {
        springRafRef.current = requestAnimationFrame(step);
      }
    };

    springRafRef.current = requestAnimationFrame(step);
  };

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
          setCursor((prev) => (prev === null ? prev : null));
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
              setCursor(latest);
            }
          });
        }
      },
    }),
    []
  );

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

  // Dismiss transient preview if overlay becomes disabled (transform/selection/eyedropper)
  useEffect(() => {
    if (disabled) {
      clearTransientTimers();
      setTransientStage('hidden');
      setHoverBadge(null);
    }
  }, [disabled]);

  // Smoothly spring diameter & tilt whenever brush size, zoom, or stylus tilt changes
  const prevSizeRef = useRef<number>(currentToolSetting.size);
  useEffect(() => {
    const s = springRef.current;
    const sizeChanged = Math.abs(prevSizeRef.current - currentToolSetting.size) > 0.01;
    prevSizeRef.current = currentToolSetting.size;

    const diameterDelta = Math.abs(s.targetDiameter - targetBaseDiameter);
    const tiltDelta = Math.abs(s.targetTiltBoost - targetTiltBoost);

    s.targetDiameter = targetBaseDiameter;
    s.targetTiltBoost = targetTiltBoost;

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

    if (diameterDelta > 0.05 || tiltDelta > 0.003 || sizeChanged) {
      ensureSpringRunning();
    }
  }, [activeTool, currentToolSetting.size, disabled, targetBaseDiameter, targetTiltBoost]);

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
    interfacePrefs.showBrushCursor,
    targetBaseDiameter,
  ]);

  const hasRopeGuide = Boolean(
    cursor &&
      !cursor.isHovering &&
      cursor.ropeRadiusPx &&
      cursor.ropeRadiusPx > 1 &&
      typeof cursor.ropeAnchorX === 'number' &&
      typeof cursor.ropeAnchorY === 'number'
  );

  const showLiveCursor = Boolean(
    !disabled &&
      cursor &&
      cursor.visible &&
      (interfacePrefs.showBrushCursor ||
        fingerPointer.enabled ||
        hasRopeGuide ||
        (cursor.pointerType === 'pen' && cursor.isHovering && interfacePrefs.sPenHoverPreview)) &&
      !(activeTool === 'fill' && !fingerPointer.enabled)
  );

  const showTransientCenter = !disabled && !showLiveCursor && transientStage !== 'hidden';

  if (!showLiveCursor && !showTransientCenter) {
    return null;
  }

  const isEraser = activeTool === 'eraser';
  const isBlend = activeTool === 'blend';
  const isFill = activeTool === 'fill';

  const isSPenHover = Boolean(
    cursor &&
      cursor.pointerType === 'pen' &&
      cursor.isHovering &&
      interfacePrefs.sPenHoverPreview
  );

  const rx = Math.min(280, (animState.diameter / 2) * animState.tiltBoost);
  const ry = Math.min(280, animState.diameter / 2);
  const azimuthDeg = (rawTiltInfo.azimuthRad * 180) / Math.PI;
  const showTiltEllipse = Boolean(
    showLiveCursor &&
      cursor &&
      cursor.pointerType === 'pen' &&
      interfacePrefs.sPenTiltEnabled &&
      rawTiltInfo.tiltMag > 0.04
  );

  const showCursorShape =
    !isFill && (showTransientCenter || interfacePrefs.showBrushCursor || isSPenHover);

  const baseColorTintOpacity =
    isSPenHover && interfacePrefs.sPenHoverColorPreview && !isEraser && !isBlend && !isFill
      ? Math.min(0.28, Math.max(0.08, currentToolSetting.opacity * 0.28))
      : 0;
  const pulseEase = animState.toolPulse > 0 ? 1 - Math.pow(1 - animState.toolPulse, 3) : 0;
  const flashBoost =
    !isEraser && !isBlend && !isFill
      ? Math.max(
          animState.sizeFlash * 0.14,
          animState.toolPulse > 0 ? (1 - pulseEase) * 0.2 : 0
        )
      : 0;
  const effectiveFillOpacity = Math.min(
    0.34,
    showTransientCenter && !isEraser && !isBlend && !isFill
      ? Math.max(0.18, currentToolSetting.opacity * 0.24)
      : baseColorTintOpacity + flashBoost
  );

  const primaryStroke = interfacePrefs.highContrastCursor
    ? '#FFFFFF'
    : isEraser
    ? 'rgba(255, 224, 218, 0.96)'
    : isBlend
    ? 'rgba(165, 228, 255, 0.96)'
    : isSPenHover
    ? 'rgba(232, 93, 63, 0.95)'
    : animState.sizeFlash > 0.15
    ? 'rgba(255, 244, 240, 0.98)'
    : 'rgba(255, 255, 255, 0.92)';

  const pulseStroke = isEraser
    ? 'rgba(248, 165, 148, 0.9)'
    : isBlend
    ? 'rgba(125, 211, 252, 0.9)'
    : 'rgba(232, 93, 63, 0.9)';

  const strokeDash = isEraser
    ? '5 3.5'
    : isBlend && currentToolSetting.blendModeType === 'watercolor'
    ? '1.8 3.2'
    : isBlend && currentToolSetting.blendModeType === 'soften'
    ? '2.5 3'
    : undefined;

  const ropeDist =
    hasRopeGuide &&
    cursor &&
    cursor.ropeAnchorX !== undefined &&
    cursor.ropeAnchorY !== undefined
      ? Math.hypot(cursor.ropeAnchorX - cursor.tipX, cursor.ropeAnchorY - cursor.tipY)
      : 0;
  const ropeIsTaut =
    hasRopeGuide && cursor !== null && ropeDist >= (cursor.ropeRadiusPx ?? 0) * 0.85;

  const activeTipX = showLiveCursor && cursor ? cursor.tipX : window.innerWidth / 2;
  const activeTipY = showLiveCursor && cursor ? cursor.tipY : window.innerHeight / 2;
  const badgeText = showLiveCursor ? hoverBadge : transientBadge;

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-40 transition-opacity duration-200 ease-out ${
        showTransientCenter && transientStage === 'leaving' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {showLiveCursor && cursor && fingerPointer.enabled && cursor.pointerType !== 'pen' && (
        <>
          <svg className="absolute inset-0 w-full h-full">
            <line
              x1={cursor.fingerX}
              y1={cursor.fingerY}
              x2={cursor.tipX}
              y2={cursor.tipY}
              stroke="rgba(232, 93, 63, 0.78)"
              strokeWidth="1.25"
              strokeDasharray="4 4"
            />
          </svg>
          <div
            className="absolute w-10 h-10 -ml-5 -mt-5 rounded-full border border-white/30 bg-white/8"
            style={{ transform: `translate3d(${cursor.fingerX}px, ${cursor.fingerY}px, 0)` }}
          />
        </>
      )}

      {/* Live Pull-String Rope Stabilization Guide (Nib -> Taut String -> Pointer Handle) */}
      {showLiveCursor &&
        hasRopeGuide &&
        cursor &&
        cursor.ropeAnchorX !== undefined &&
        cursor.ropeAnchorY !== undefined &&
        cursor.ropeRadiusPx !== undefined && (
          <svg className="absolute inset-0 w-full h-full overflow-visible">
            <circle
              cx={cursor.tipX}
              cy={cursor.tipY}
              r={cursor.ropeRadiusPx}
              fill="none"
              stroke="rgba(0, 0, 0, 0.34)"
              strokeWidth="2.4"
              strokeDasharray="4 4"
            />
            <circle
              cx={cursor.tipX}
              cy={cursor.tipY}
              r={cursor.ropeRadiusPx}
              fill="none"
              stroke={ropeIsTaut ? 'rgba(232, 93, 63, 0.55)' : 'rgba(255, 255, 255, 0.38)'}
              strokeWidth="1.15"
              strokeDasharray="4 4"
            />
            {ropeDist > 1.5 && (
              <>
                <line
                  x1={cursor.tipX}
                  y1={cursor.tipY}
                  x2={cursor.ropeAnchorX}
                  y2={cursor.ropeAnchorY}
                  stroke="rgba(0, 0, 0, 0.55)"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <line
                  x1={cursor.tipX}
                  y1={cursor.tipY}
                  x2={cursor.ropeAnchorX}
                  y2={cursor.ropeAnchorY}
                  stroke={ropeIsTaut ? '#E85D3F' : 'rgba(244, 244, 246, 0.86)'}
                  strokeWidth="1.65"
                  strokeLinecap="round"
                />
              </>
            )}
            <circle
              cx={cursor.tipX}
              cy={cursor.tipY}
              r="2.4"
              fill="#FFFFFF"
              stroke="#121215"
              strokeWidth="1.2"
            />
            <circle
              cx={cursor.ropeAnchorX}
              cy={cursor.ropeAnchorY}
              r="3.8"
              fill="#E85D3F"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
          </svg>
        )}

      {/* Fixed-origin SVG anchored at (tipX, tipY) so spring radius changes never jitter layout */}
      <svg
        width="2"
        height="2"
        viewBox="-1 -1 2 2"
        className="absolute top-0 left-0 overflow-visible will-change-transform"
        style={{
          transform: `translate3d(${activeTipX - 1}px, ${activeTipY - 1}px, 0)`,
        }}
      >
        {showCursorShape && (
          <g transform={showTiltEllipse ? `rotate(${azimuthDeg.toFixed(1)} 0 0)` : undefined}>
            {/* Expanding echo ripple ring when switching tools */}
            {animState.toolPulse > 0 && (
              <ellipse
                cx={0}
                cy={0}
                rx={Math.max(4, rx * (0.86 + pulseEase * 0.42))}
                ry={Math.max(4, ry * (0.86 + pulseEase * 0.42))}
                fill="none"
                stroke={pulseStroke}
                strokeWidth={Math.max(0.8, 2.2 * (1 - pulseEase))}
                strokeOpacity={Math.max(0, (1 - pulseEase) * 0.72)}
              />
            )}

            {/* Subtle color tint wash (S Pen hover preview, transient tool morph, or size flash) */}
            {effectiveFillOpacity > 0.005 && (
              <ellipse
                cx={0}
                cy={0}
                rx={rx}
                ry={ry}
                fill={color}
                fillOpacity={effectiveFillOpacity}
              />
            )}

            {/* Subtle soft inner halo for Blend / Smudge / Blur tools */}
            {isBlend && (
              <ellipse
                cx={0}
                cy={0}
                rx={rx}
                ry={ry}
                fill="rgba(125, 211, 252, 0.14)"
                fillOpacity={showTransientCenter ? 0.9 : 0.55}
              />
            )}

            {/* Subtle translucent lift wash for Eraser during transient preview */}
            {isEraser && showTransientCenter && (
              <ellipse cx={0} cy={0} rx={rx} ry={ry} fill="rgba(255, 255, 255, 0.14)" />
            )}

            {/* Outer dark contrast casing */}
            <ellipse
              cx={0}
              cy={0}
              rx={rx}
              ry={ry}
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

            {/* Primary inner brush ring */}
            <ellipse
              cx={0}
              cy={0}
              rx={rx}
              ry={ry}
              fill="none"
              stroke={primaryStroke}
              strokeWidth={
                interfacePrefs.highContrastCursor
                  ? '1.75'
                  : animState.sizeFlash > 0.1
                  ? '1.45'
                  : '1.15'
              }
              strokeDasharray={strokeDash}
              className="transition-[stroke] duration-150 ease-out"
            />

            {/* S Pen azimuth indicator tick */}
            {showTiltEllipse && interfacePrefs.sPenAzimuthEnabled && (
              <line
                x1={rx}
                y1={0}
                x2={rx + 7}
                y2={0}
                stroke="#E85D3F"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            )}
          </g>
        )}

        {/* Fill tool transient switch diamond reticle */}
        {isFill && showTransientCenter && (
          <g>
            {animState.toolPulse > 0 && (
              <circle
                cx={0}
                cy={0}
                r={12 + pulseEase * 14}
                fill="none"
                stroke="#E85D3F"
                strokeWidth={Math.max(0.8, 2 * (1 - pulseEase))}
                strokeOpacity={Math.max(0, (1 - pulseEase) * 0.75)}
              />
            )}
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

        {/* Precision center crosshair (Finger Offset, High Contrast, or S Pen Air View) */}
        {showLiveCursor &&
          (fingerPointer.enabled || interfacePrefs.highContrastCursor || isSPenHover) && (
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
              <circle cx={0} cy={0} r="1.75" fill="#E85D3F" />
            </>
          )}
      </svg>

      {/* Compact floating size / tool badge tucked cleanly beneath the animated preview ring */}
      {badgeText && (
        <div
          className="absolute top-0 left-0 will-change-transform"
          style={{
            transform: `translate3d(${activeTipX}px, ${
              activeTipY + (isFill ? 22 : Math.min(280, ry) + 14)
            }px, 0) translateX(-50%)`,
          }}
        >
          <div className="px-2.5 py-1 rounded-lg bg-[#16161B]/90 border border-white/14 backdrop-blur-md shadow-lg text-[11px] font-mono tabular-nums text-[#F4F4F6] whitespace-nowrap">
            {badgeText}
          </div>
        </div>
      )}
    </div>
  );
});
