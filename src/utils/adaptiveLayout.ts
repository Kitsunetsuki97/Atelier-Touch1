import { FloatingLayoutConfig, WorkspaceLayoutMode } from '../types/studio';

/**
 * Phase 4: Adaptive Layouts for Android Phones, Tablets & Desktop/Web PWAs
 *
 * Detects the active viewport form-factor and input ergonomics (phone-portrait,
 * phone-landscape, tablet, desktop) and generates tailored thumb-zone or widescreen
 * floating dock layouts while respecting Left/Right-Hand interface preferences and
 * the strict <= 15% mobile sticky surface cap.
 */

export type DetectedFormFactor = 'phone-portrait' | 'phone-landscape' | 'tablet' | 'desktop';

export interface AdaptiveWorkspaceProfile {
  formFactor: DetectedFormFactor;
  effectiveMode: Exclude<WorkspaceLayoutMode, 'auto'>;
  label: string;
  showDesktopSideRail: boolean;
  canvasPadX: number;
  canvasPadY: number;
  compactChrome: boolean;
}

export function detectDeviceFormFactor(width: number, height: number): DetectedFormFactor {
  const coarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  const minSide = Math.min(width, height);
  const maxSide = Math.max(width, height);

  if (minSide < 600 && maxSide < 960) {
    return width >= height ? 'phone-landscape' : 'phone-portrait';
  }
  if ((coarse && maxSide <= 1366) || (width >= 600 && width < 1120)) {
    return 'tablet';
  }
  return 'desktop';
}

export function resolveAdaptiveWorkspaceProfile(
  width: number,
  height: number,
  mode: WorkspaceLayoutMode = 'auto',
  desktopRailEnabled = true
): AdaptiveWorkspaceProfile {
  const detected = detectDeviceFormFactor(width, height);
  const effectiveMode: Exclude<WorkspaceLayoutMode, 'auto'> =
    mode === 'auto'
      ? detected === 'phone-portrait' || detected === 'phone-landscape'
        ? 'phone'
        : detected
      : mode;

  if (effectiveMode === 'phone') {
    const isLandscape = width > height;
    return {
      formFactor: isLandscape ? 'phone-landscape' : 'phone-portrait',
      effectiveMode: 'phone',
      label: isLandscape ? 'Phone Landscape' : 'Phone Thumb-Zone',
      showDesktopSideRail: false,
      canvasPadX: isLandscape ? 116 : 64,
      canvasPadY: isLandscape ? 88 : 142,
      compactChrome: true,
    };
  }

  if (effectiveMode === 'tablet') {
    return {
      formFactor: 'tablet',
      effectiveMode: 'tablet',
      label: 'Tablet Studio',
      showDesktopSideRail: false,
      canvasPadX: 148,
      canvasPadY: 136,
      compactChrome: false,
    };
  }

  return {
    formFactor: 'desktop',
    effectiveMode: 'desktop',
    label: 'Desktop PWA',
    showDesktopSideRail: desktopRailEnabled && width >= 1040,
    canvasPadX: desktopRailEnabled && width >= 1040 ? 220 : 168,
    canvasPadY: 132,
    compactChrome: false,
  };
}

/**
 * Generates an ergonomic floating dock preset tailored to the active device class:
 * - Phone: Natural lower thumb-zone reach for Layers, Color, and Tool Bar
 * - Tablet: Procreate-style upper-right Layers/Color + bottom-center 5-slot dock
 * - Desktop: Clean widescreen top-right controls + bottom-center dock
 */
export function buildAdaptiveFloatingLayout(
  effectiveMode: Exclude<WorkspaceLayoutMode, 'auto'>,
  rightHandInterface = false
): FloatingLayoutConfig {
  if (effectiveMode === 'phone') {
    return {
      layers: {
        dock: rightHandInterface ? 'bottom-left' : 'bottom-right',
        x: rightHandInterface ? 0.1 : 0.9,
        y: 0.86,
        scale: 0.88,
      },
      colors: {
        dock: rightHandInterface ? 'top-left' : 'top-right',
        x: rightHandInterface ? 0.12 : 0.88,
        y: 0.08,
        scale: 0.9,
      },
      assist: {
        dock: 'top-center',
        x: 0.5,
        y: 0.08,
        scale: 0.88,
      },
      dock: {
        dock: 'bottom-center',
        x: 0.5,
        y: 0.92,
        scale: 0.9,
      },
    };
  }

  if (effectiveMode === 'tablet') {
    return {
      layers: {
        dock: rightHandInterface ? 'top-left' : 'top-right',
        x: rightHandInterface ? 0.08 : 0.92,
        y: 0.08,
        scale: 1,
      },
      colors: {
        dock: rightHandInterface ? 'bottom-left' : 'bottom-right',
        x: rightHandInterface ? 0.08 : 0.92,
        y: 0.9,
        scale: 1,
      },
      assist: {
        dock: 'top-center',
        x: 0.5,
        y: 0.08,
        scale: 1,
      },
      dock: {
        dock: 'bottom-center',
        x: 0.5,
        y: 0.92,
        scale: 1,
      },
    };
  }

  // Desktop / Web PWA
  return {
    layers: {
      dock: 'top-right',
      x: 0.92,
      y: 0.08,
      scale: 0.96,
    },
    colors: {
      dock: 'bottom-right',
      x: 0.92,
      y: 0.9,
      scale: 0.96,
    },
    assist: {
      dock: 'top-center',
      x: 0.5,
      y: 0.08,
      scale: 0.95,
    },
    dock: {
      dock: 'bottom-center',
      x: 0.5,
      y: 0.92,
      scale: 0.96,
    },
  };
}

export const WORKSPACE_MODE_OPTIONS: {
  id: WorkspaceLayoutMode;
  label: string;
  desc: string;
}[] = [
  { id: 'auto', label: 'Auto', desc: 'Adapts live to phone, tablet, or desktop viewport' },
  { id: 'phone', label: 'Phone', desc: 'Compact one-handed thumb-zone dock & controls' },
  { id: 'tablet', label: 'Tablet', desc: 'Balanced Procreate-style side rail & edge anchors' },
  { id: 'desktop', label: 'Desktop', desc: 'Widescreen PWA with docked quick-access studio rail' },
];
