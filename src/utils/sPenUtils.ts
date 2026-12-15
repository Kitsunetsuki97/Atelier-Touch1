import { SPenPressureCurve } from '../types/studio';
import { clamp } from './color';
import { triggerNativeHaptic } from './nativeAndroid';

export interface SPenCurvePreset {
  id: string;
  label: string;
  desc: string;
  curve: SPenPressureCurve;
}

// Natural Paper default: responds immediately to feather-light S Pen contact and reaches full weight comfortably
export const DEFAULT_SPEN_CURVE: SPenPressureCurve = {
  x1: 0.14,
  y1: 0.44,
  x2: 0.44,
  y2: 0.9,
};

export const SPEN_CURVE_PRESETS: SPenCurvePreset[] = [
  {
    id: 'natural',
    label: 'Natural',
    desc: 'Mirrors real pen & pencil on paper — light touch registers right away',
    curve: { x1: 0.14, y1: 0.44, x2: 0.44, y2: 0.9 },
  },
  {
    id: 'feather',
    label: 'Feather',
    desc: 'Ultra-sensitive effortless sketching with minimal hand force',
    curve: { x1: 0.08, y1: 0.62, x2: 0.34, y2: 0.96 },
  },
  {
    id: 'linear',
    label: 'Balanced',
    desc: '1:1 linear calibrated S Pen pressure response',
    curve: { x1: 0.28, y1: 0.28, x2: 0.72, y2: 0.72 },
  },
  {
    id: 'firm',
    label: 'Firm Ink',
    desc: 'Fine hairline on light strokes; press firmly for bold weight',
    curve: { x1: 0.52, y1: 0.16, x2: 0.8, y2: 0.62 },
  },
];

/**
 * Calibrates raw Android Chrome / Samsung Wacom EMR S Pen PointerEvent.pressure (which typically
 * spans ~0.01 for a whisper-light touch up to ~0.72 for a firm push on Galaxy glass) into a
 * responsive 0..1 studio force scale so light strokes never require hard screen pressing.
 */
export function normalizeSPenHardwarePressure(rawPressure: number): number {
  if (!Number.isFinite(rawPressure) || rawPressure <= 0) return 0;
  // Reaches 100% comfortably at ~70% physical sensor saturation instead of forcing nib-bending pressure
  return clamp(rawPressure / 0.7, 0, 1);
}

function cubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

/**
 * Evaluates y(x) on the user's cubic Bezier S Pen Pressure Curve from (0,0) -> (x1,y1) -> (x2,y2) -> (1,1).
 */
export function evaluateSPenPressureCurve(
  rawPressure: number,
  curve: SPenPressureCurve = DEFAULT_SPEN_CURVE
): number {
  const targetX = clamp(rawPressure, 0, 1);
  if (targetX <= 0.001) return 0;
  if (targetX >= 0.999) return 1;

  const x1 = clamp(curve.x1, 0.02, 0.98);
  const y1 = clamp(curve.y1, 0, 1);
  const x2 = clamp(curve.x2, 0.02, 0.98);
  const y2 = clamp(curve.y2, 0, 1);

  // Binary search for parameter t where bezierX(t) === targetX (monotonically increasing for x1,x2 in [0,1])
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) * 0.5;
    const bx = cubicBezier(0, x1, x2, 1, mid);
    if (bx < targetX) lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) * 0.5;
  return clamp(cubicBezier(0, y1, y2, 1, t), 0, 1);
}

/**
 * Extracts normalized tilt magnitude (0..1), tilt degrees (0..90), and compass azimuth angle (radians)
 * from Samsung S Pen PointerEvent tiltX / tiltY values.
 */
export function computeSPenTiltMetrics(tiltX: number, tiltY: number): {
  tiltDeg: number;
  tiltMag: number;
  azimuthRad: number;
} {
  const tx = Number.isFinite(tiltX) ? tiltX : 0;
  const ty = Number.isFinite(tiltY) ? tiltY : 0;
  const tiltDeg = Math.min(90, Math.hypot(tx, ty));
  // Keep normal upright handwriting grip (0..28 deg) true to brush size;
  // engage tilt shading smoothly when intentionally tilting past 28..72 deg on S Pen
  const tiltMag = clamp((tiltDeg - 28) / 44, 0, 1);
  const azimuthRad = Math.atan2(ty, tx);
  return { tiltDeg, tiltMag, azimuthRad };
}

/**
 * Triggers a subtle Android/Samsung haptic tap via native Capacitor Haptics when installed as an APK,
 * falling back to navigator.vibrate in mobile web browsers.
 */
export function triggerSPenHaptic(enabled: boolean, pattern: number | number[] = 12): void {
  if (!enabled) return;
  try {
    const intensity =
      typeof pattern === 'number' && pattern >= 18 ? 'medium' : 'light';
    if (triggerNativeHaptic(intensity)) {
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore restricted vibration contexts
  }
}

/**
 * Detects whether a PointerEvent corresponds to the Samsung S Pen side barrel button.
 * Android Chrome & Samsung Internet report BUTTON_STYLUS_PRIMARY as button === 5 / buttons & 32,
 * and some One UI WebViews report it as secondary button === 2 / buttons & 2 on pointerType === 'pen'.
 */
export function isSPenBarrelButtonDown(e: {
  pointerType: string;
  button?: number;
  buttons?: number;
}): boolean {
  if (e.pointerType !== 'pen') return false;
  const buttons = e.buttons ?? 0;
  const button = e.button ?? -1;
  return (buttons & 32) !== 0 || (buttons & 2) !== 0 || button === 5 || button === 2;
}
