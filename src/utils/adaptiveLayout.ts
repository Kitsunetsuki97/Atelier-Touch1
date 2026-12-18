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

export type DisplayTier =
  | 'phone-compact'
  | 'phone-standard'
  | 'phone-large'
  | 'phone-landscape'
  | 'tablet'
  | 'desktop';

export interface DisplayMetrics {
  tier: DisplayTier;
  width: number;
  height: number;
  uiScale: number;
  displayScale: number;
  btnSizePx: number;
  iconSizePx: number;
  dockSlotW: number;
  dockSlotH: number;
  railSizeH: number;
  railOpacityH: number;
  edgeGapPx: number;
  panelMaxW: number;
  panelMaxHDvh: number;
  isLandscapePhone: boolean;
  isCompactPhone: boolean;
}

export interface AdaptiveWorkspaceProfile {
  formFactor: DetectedFormFactor;
  effectiveMode: Exclude<WorkspaceLayoutMode, 'auto'>;
  label: string;
  showDesktopSideRail: boolean;
  canvasPadX: number;
  canvasPadY: number;
  compactChrome: boolean;
  displayScale: number;
  metrics: DisplayMetrics;
}

function clampNum(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Computes responsive display sizing covering modern phones (last 5-6 years):
 * - Compact phones: 360x640-375x812 (Galaxy S base, iPhone SE 2/3, iPhone 12/13 mini)
 * - Standard phones: 384x854-412x915 (iPhone 12-16/Pro, Pixel 6-9, Galaxy S+)
 * - Large phones: 420x915-456x998 (iPhone Pro Max/Plus, Galaxy Ultra, Pixel Pro XL)
 * - Landscape phones: height <= 500px (640x360 through 956x440)
 * - Foldables & tablets: minSide >= 600px
 * - Desktop: wide viewports
 */
export function computeDisplayMetrics(width: number, height: number): DisplayMetrics {
  const safeW = Math.max(280, Math.round(width || 390));
  const safeH = Math.max(280, Math.round(height || 844));
  const minSide = Math.min(safeW, safeH);
  const maxSide = Math.max(safeW, safeH);
  const isLandscape = safeW > safeH;

  if (safeH <= 500 && isLandscape && safeW < 1080) {
    const hFactor = clampNum(safeH / 412, 0.78, 0.92);
    return {
      tier: 'phone-landscape',
      width: safeW,
      height: safeH,
      uiScale: Number(hFactor.toFixed(3)),
      displayScale: Number(clampNum(hFactor, 0.78, 0.9).toFixed(3)),
      btnSizePx: Math.round(clampNum(safeH * 0.088, 32, 38)),
      iconSizePx: Math.round(clampNum(safeH * 0.044, 16, 19)),
      dockSlotW: Math.round(clampNum(safeH * 0.09, 34, 40)),
      dockSlotH: Math.round(clampNum(safeH * 0.116, 42, 50)),
      railSizeH: Math.round(clampNum(safeH * 0.255, 76, 112)),
      railOpacityH: Math.round(clampNum(safeH * 0.225, 68, 98)),
      edgeGapPx: 6,
      panelMaxW: Math.min(360, safeW - 24),
      panelMaxHDvh: 88,
      isLandscapePhone: true,
      isCompactPhone: true,
    };
  }

  if (minSide < 600 && maxSide < 1040 && !isLandscape) {
    if (safeW < 385 || safeH <= 700) {
      const s = clampNum(Math.min(safeW / 390, safeH / 760), 0.84, 0.93);
      return {
        tier: 'phone-compact',
        width: safeW,
        height: safeH,
        uiScale: Number(s.toFixed(3)),
        displayScale: Number(clampNum(s, 0.84, 0.92).toFixed(3)),
        btnSizePx: safeW < 368 ? 36 : 38,
        iconSizePx: 18,
        dockSlotW: safeW < 368 ? 36 : 38,
        dockSlotH: safeH <= 680 ? 48 : 52,
        railSizeH: safeH <= 680 ? 102 : 118,
        railOpacityH: safeH <= 680 ? 90 : 104,
        edgeGapPx: 7,
        panelMaxW: Math.min(336, safeW - 14),
        panelMaxHDvh: safeH <= 680 ? 80 : 76,
        isLandscapePhone: false,
        isCompactPhone: true,
      };
    }

    if (safeW < 420) {
      const s = clampNum(safeW / 402, 0.93, 1.0);
      return {
        tier: 'phone-standard',
        width: safeW,
        height: safeH,
        uiScale: Number(s.toFixed(3)),
        displayScale: Number(clampNum(s, 0.92, 0.99).toFixed(3)),
        btnSizePx: 41,
        iconSizePx: 19,
        dockSlotW: 41,
        dockSlotH: 56,
        railSizeH: 132,
        railOpacityH: 118,
        edgeGapPx: 9,
        panelMaxW: Math.min(360, safeW - 18),
        panelMaxHDvh: 76,
        isLandscapePhone: false,
        isCompactPhone: false,
      };
    }

    // Large portrait phones: 420–599px (iPhone Pro Max / Plus, Galaxy Ultra, Pixel Pro XL)
    const s = clampNum(safeW / 430, 1.0, 1.06);
    return {
      tier: 'phone-large',
      width: safeW,
      height: safeH,
      uiScale: Number(s.toFixed(3)),
      displayScale: Number(clampNum(s, 1.0, 1.05).toFixed(3)),
      btnSizePx: 44,
      iconSizePx: 21,
      dockSlotW: 45,
      dockSlotH: 60,
      railSizeH: 146,
      railOpacityH: 128,
      edgeGapPx: 11,
      panelMaxW: Math.min(392, safeW - 20),
      panelMaxHDvh: 76,
      isLandscapePhone: false,
      isCompactPhone: false,
    };
  }

  const detected = detectDeviceFormFactor(safeW, safeH);
  if (detected === 'tablet') {
    return {
      tier: 'tablet',
      width: safeW,
      height: safeH,
      uiScale: 1,
      displayScale: 1,
      btnSizePx: 44,
      iconSizePx: 21,
      dockSlotW: 48,
      dockSlotH: 64,
      railSizeH: 156,
      railOpacityH: 138,
      edgeGapPx: 12,
      panelMaxW: 360,
      panelMaxHDvh: 78,
      isLandscapePhone: false,
      isCompactPhone: false,
    };
  }

  return {
    tier: 'desktop',
    width: safeW,
    height: safeH,
    uiScale: 1,
    displayScale: 1,
    btnSizePx: 44,
    iconSizePx: 20,
    dockSlotW: 48,
    dockSlotH: 64,
    railSizeH: 156,
    railOpacityH: 138,
    edgeGapPx: 12,
    panelMaxW: 360,
    panelMaxHDvh: 80,
    isLandscapePhone: false,
    isCompactPhone: false,
  };
}

/**
 * Syncs live display sizing tokens onto <html> so all floating chrome, menus,
 * toolbars, sliders, and popovers scale cohesively across phone generations.
 */
export function applyDisplayMetricsCssVars(metrics: DisplayMetrics): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.deviceTier = metrics.tier;
  root.style.setProperty('--studio-ui-scale', String(metrics.uiScale));
  root.style.setProperty('--studio-display-scale', String(metrics.displayScale));
  root.style.setProperty('--studio-btn-size', `${metrics.btnSizePx}px`);
  root.style.setProperty('--studio-icon-size', `${metrics.iconSizePx}px`);
  root.style.setProperty('--studio-dock-slot-w', `${metrics.dockSlotW}px`);
  root.style.setProperty('--studio-dock-slot-h', `${metrics.dockSlotH}px`);
  root.style.setProperty('--studio-rail-size-h', `${metrics.railSizeH}px`);
  root.style.setProperty('--studio-rail-opacity-h', `${metrics.railOpacityH}px`);
  root.style.setProperty('--studio-edge-gap', `${metrics.edgeGapPx}px`);
  root.style.setProperty('--studio-panel-max-w', `${metrics.panelMaxW}px`);
  root.style.setProperty('--studio-panel-max-h', `${metrics.panelMaxHDvh}dvh`);
}

export function detectDeviceFormFactor(width: number, height: number): DetectedFormFactor {
  const coarse =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  const minSide = Math.min(width, height);
  const maxSide = Math.max(width, height);

  if (height <= 500 && width > height && width < 1080) {
    return 'phone-landscape';
  }
  if (minSide < 600 && maxSide < 1040) {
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
  const metrics = computeDisplayMetrics(width, height);
  const detected = detectDeviceFormFactor(width, height);
  const effectiveMode: Exclude<WorkspaceLayoutMode, 'auto'> =
    mode === 'auto'
      ? detected === 'phone-portrait' || detected === 'phone-landscape'
        ? 'phone'
        : detected
      : mode;

  if (effectiveMode === 'phone') {
    const isLandscape = width > height;
    const isCompact = metrics.tier === 'phone-compact';
    return {
      formFactor: isLandscape ? 'phone-landscape' : 'phone-portrait',
      effectiveMode: 'phone',
      label: isLandscape
        ? 'Phone Landscape'
        : isCompact
        ? 'Compact Phone'
        : metrics.tier === 'phone-large'
        ? 'Large Phone'
        : 'Phone Thumb-Zone',
      showDesktopSideRail: false,
      canvasPadX: isLandscape ? 96 : isCompact ? 50 : 62,
      canvasPadY: isLandscape ? 66 : isCompact ? 116 : 138,
      compactChrome: true,
      displayScale: metrics.displayScale,
      metrics,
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
      displayScale: metrics.displayScale,
      metrics,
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
    displayScale: metrics.displayScale,
    metrics,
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
        scale: 0.92,
      },
      colors: {
        dock: rightHandInterface ? 'top-left' : 'top-right',
        x: rightHandInterface ? 0.12 : 0.88,
        y: 0.08,
        scale: 0.94,
      },
      assist: {
        dock: 'top-center',
        x: 0.5,
        y: 0.08,
        scale: 0.92,
      },
      dock: {
        dock: 'bottom-center',
        x: 0.5,
        y: 0.92,
        scale: 0.94,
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
