import { FloatingLayoutConfig, WorkspaceLayoutMode } from '../types/studio';

/**
 * Adaptive Layouts & Auto Device Scaling for Android Phones, Tablets & Desktop/Web PWAs.
 *
 * Automatically inspects viewport dimensions, device pixel ratio, and touch ergonomics
 * to compute an optimal overlay scale across compact/standard/large/landscape phones,
 * tablets, and desktop screens, while allowing optional manual scale overrides.
 */

export type DetectedFormFactor = 'phone-portrait' | 'phone-landscape' | 'tablet' | 'desktop';

export type DisplayTier =
  | 'phone-compact'
  | 'phone-standard'
  | 'phone-large'
  | 'phone-landscape'
  | 'tablet'
  | 'desktop';

export interface DisplayScaleOptions {
  autoDeviceScale?: boolean;
  overlayScaleOverride?: number;
  devicePixelRatio?: number;
  coarsePointer?: boolean;
}

export interface DisplayMetrics {
  tier: DisplayTier;
  width: number;
  height: number;
  uiScale: number;
  displayScale: number;
  autoComputedScale: number;
  appliedMultiplier: number;
  isAutoScaled: boolean;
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
  scaleSummary: string;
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

function getTierDisplayName(tier: DisplayTier): string {
  switch (tier) {
    case 'phone-compact':
      return 'Compact Phone';
    case 'phone-standard':
      return 'Standard Phone';
    case 'phone-large':
      return 'Large Phone';
    case 'phone-landscape':
      return 'Phone Landscape';
    case 'tablet':
      return 'Tablet';
    default:
      return 'Desktop';
  }
}

function computeAutoErgonomicAdjustment(
  tier: DisplayTier,
  dpr: number,
  coarsePointer: boolean,
  height: number
): number {
  let factor = 1;
  // Compact high-DPI phones stay crisp and roomy; large/tall touch phones and tablets
  // get a slight ergonomic lift so tool bars and resize sliders feel effortless to hit.
  if (tier === 'phone-compact' && dpr >= 3) {
    factor *= 0.98;
  } else if (tier === 'phone-standard' && coarsePointer && height >= 840) {
    factor *= 1.03;
  } else if (tier === 'phone-large' && coarsePointer) {
    factor *= 1.04;
  } else if (tier === 'tablet' && coarsePointer) {
    factor *= 1.02;
  } else if (tier === 'desktop' && !coarsePointer && dpr >= 2) {
    factor *= 0.98;
  }
  return factor;
}

function applyOverlayScaleMultiplier(
  base: Omit<DisplayMetrics, 'autoComputedScale' | 'appliedMultiplier' | 'isAutoScaled' | 'scaleSummary'>,
  autoDeviceScale: boolean,
  overlayScaleOverride: number,
  dpr: number,
  coarsePointer: boolean
): DisplayMetrics {
  const autoAdjust = computeAutoErgonomicAdjustment(base.tier, dpr, coarsePointer, base.height);
  const autoScale = Number(clampNum(base.displayScale * autoAdjust, 0.84, 1.16).toFixed(3));
  const multiplier = autoDeviceScale
    ? autoAdjust
    : clampNum(overlayScaleOverride || 1, 0.8, 1.35);

  const finalUiScale = Number(clampNum(base.uiScale * multiplier, 0.8, 1.38).toFixed(3));
  const finalDisplayScale = Number(clampNum(base.displayScale * multiplier, 0.8, 1.38).toFixed(3));
  const pct = Math.round(finalDisplayScale * 100);
  const tierName = getTierDisplayName(base.tier);

  return {
    ...base,
    uiScale: finalUiScale,
    displayScale: finalDisplayScale,
    autoComputedScale: autoScale,
    appliedMultiplier: Number(multiplier.toFixed(3)),
    isAutoScaled: autoDeviceScale,
    btnSizePx: Math.round(clampNum(base.btnSizePx * multiplier, 34, 56)),
    iconSizePx: Math.round(clampNum(base.iconSizePx * multiplier, 17, 28)),
    dockSlotW: Math.round(clampNum(base.dockSlotW * multiplier, 32, 56)),
    dockSlotH: Math.round(clampNum(base.dockSlotH * multiplier, 50, 114)),
    railSizeH: Math.round(clampNum(base.railSizeH * multiplier, 76, 224)),
    railOpacityH: Math.round(clampNum(base.railOpacityH * multiplier, 68, 200)),
    edgeGapPx: Math.round(clampNum(base.edgeGapPx * (0.65 + multiplier * 0.35), 5, 14)),
    scaleSummary: `${autoDeviceScale ? 'Auto' : 'Manual'} · ${tierName} · ${pct}%`,
  };
}

/**
 * Computes responsive display sizing covering modern phones, tablets, and desktops:
 * - Compact phones: 360x640-375x812 (Galaxy S base, iPhone SE 2/3, iPhone 12/13 mini)
 * - Standard phones: 384x854-412x915 (iPhone 12-16/Pro, Pixel 6-9, Galaxy S+/Ultra default dp)
 * - Large phones: 420x915-456x998 (iPhone Pro Max/Plus, Galaxy Ultra, Pixel Pro XL)
 * - Landscape phones: height <= 500px (640x360 through 956x440)
 * - Foldables & tablets: minSide >= 600px
 * - Desktop: wide viewports
 */
export function computeDisplayMetrics(
  width: number,
  height: number,
  options?: DisplayScaleOptions
): DisplayMetrics {
  const safeW = Math.max(280, Math.round(width || 390));
  const safeH = Math.max(280, Math.round(height || 844));
  const minSide = Math.min(safeW, safeH);
  const maxSide = Math.max(safeW, safeH);
  const isLandscape = safeW > safeH;
  const autoDeviceScale = options?.autoDeviceScale ?? true;
  const overlayScaleOverride = options?.overlayScaleOverride ?? 1;
  const dpr =
    options?.devicePixelRatio ??
    (typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
      ? window.devicePixelRatio
      : 1);
  const coarsePointer =
    options?.coarsePointer ??
    (typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches);

  if (safeH <= 500 && isLandscape && safeW < 1080) {
    const hFactor = clampNum(safeH / 380, 0.86, 0.98);
    return applyOverlayScaleMultiplier(
      {
        tier: 'phone-landscape',
        width: safeW,
        height: safeH,
        uiScale: Number(hFactor.toFixed(3)),
        displayScale: Number(clampNum(hFactor, 0.85, 0.96).toFixed(3)),
        btnSizePx: Math.round(clampNum(safeH * 0.096, 34, 42)),
        iconSizePx: Math.round(clampNum(safeH * 0.052, 18, 22)),
        dockSlotW: Math.round(clampNum(safeH * 0.094, 34, 40)),
        dockSlotH: Math.round(clampNum(safeH * 0.15, 52, 64)),
        railSizeH: Math.round(clampNum(safeH * 0.25, 78, 112)),
        railOpacityH: Math.round(clampNum(safeH * 0.22, 70, 98)),
        edgeGapPx: 6,
        panelMaxW: Math.min(380, safeW - 20),
        panelMaxHDvh: 88,
        isLandscapePhone: true,
        isCompactPhone: true,
      },
      autoDeviceScale,
      overlayScaleOverride,
      dpr,
      coarsePointer
    );
  }

  if (minSide < 600 && maxSide < 1040 && !isLandscape) {
    if (safeW < 385 || safeH <= 700) {
      const s = clampNum(Math.min(safeW / 385, safeH / 740), 0.9, 0.96);
      return applyOverlayScaleMultiplier(
        {
          tier: 'phone-compact',
          width: safeW,
          height: safeH,
          uiScale: Number(s.toFixed(3)),
          displayScale: Number(clampNum(s, 0.9, 0.95).toFixed(3)),
          btnSizePx: safeW < 368 ? 39 : 41,
          iconSizePx: 20,
          dockSlotW: safeW < 368 ? 34 : 36,
          dockSlotH: safeH <= 680 ? 58 : 64,
          railSizeH: safeH <= 680 ? 104 : 118,
          railOpacityH: safeH <= 680 ? 92 : 104,
          edgeGapPx: 6,
          panelMaxW: Math.min(352, safeW - 12),
          panelMaxHDvh: safeH <= 680 ? 84 : 80,
          isLandscapePhone: false,
          isCompactPhone: true,
        },
        autoDeviceScale,
        overlayScaleOverride,
        dpr,
        coarsePointer
      );
    }

    if (safeW < 420) {
      const isTallFlagship = safeW >= 400 && safeH >= 840;
      const baseScale = isTallFlagship ? 1.0 : clampNum(safeW / 408, 0.95, 0.99);
      return applyOverlayScaleMultiplier(
        {
          tier: 'phone-standard',
          width: safeW,
          height: safeH,
          uiScale: Number(baseScale.toFixed(3)),
          displayScale: Number(baseScale.toFixed(3)),
          btnSizePx: isTallFlagship ? 44 : 42,
          iconSizePx: isTallFlagship ? 22 : 21,
          dockSlotW: isTallFlagship ? 41 : 38,
          dockSlotH: isTallFlagship ? 74 : 68,
          railSizeH: isTallFlagship
            ? Math.round(clampNum(safeH * 0.172, 148, 176))
            : Math.round(clampNum(safeH * 0.155, 124, 148)),
          railOpacityH: isTallFlagship
            ? Math.round(clampNum(safeH * 0.15, 130, 156))
            : Math.round(clampNum(safeH * 0.138, 110, 132)),
          edgeGapPx: 6,
          panelMaxW: Math.min(388, safeW - 14),
          panelMaxHDvh: 82,
          isLandscapePhone: false,
          isCompactPhone: false,
        },
        autoDeviceScale,
        overlayScaleOverride,
        dpr,
        coarsePointer
      );
    }

    // Large portrait phones: 420–599px (iPhone Pro Max / Plus, Galaxy Ultra, Pixel Pro XL)
    const s = clampNum(safeW / 425, 1.0, 1.05);
    return applyOverlayScaleMultiplier(
      {
        tier: 'phone-large',
        width: safeW,
        height: safeH,
        uiScale: Number(s.toFixed(3)),
        displayScale: Number(clampNum(s, 1.0, 1.04).toFixed(3)),
        btnSizePx: 44,
        iconSizePx: 22,
        dockSlotW: 42,
        dockSlotH: 76,
        railSizeH: Math.round(clampNum(safeH * 0.176, 154, 184)),
        railOpacityH: Math.round(clampNum(safeH * 0.155, 136, 164)),
        edgeGapPx: 7,
        panelMaxW: Math.min(416, safeW - 16),
        panelMaxHDvh: 82,
        isLandscapePhone: false,
        isCompactPhone: false,
      },
      autoDeviceScale,
      overlayScaleOverride,
      dpr,
      coarsePointer
    );
  }

  const detected = detectDeviceFormFactor(safeW, safeH);
  if (detected === 'tablet') {
    return applyOverlayScaleMultiplier(
      {
        tier: 'tablet',
        width: safeW,
        height: safeH,
        uiScale: 1.04,
        displayScale: 1.04,
        btnSizePx: 46,
        iconSizePx: 22,
        dockSlotW: 44,
        dockSlotH: 92,
        railSizeH: 166,
        railOpacityH: 148,
        edgeGapPx: 10,
        panelMaxW: 392,
        panelMaxHDvh: 80,
        isLandscapePhone: false,
        isCompactPhone: false,
      },
      autoDeviceScale,
      overlayScaleOverride,
      dpr,
      coarsePointer
    );
  }

  return applyOverlayScaleMultiplier(
    {
      tier: 'desktop',
      width: safeW,
      height: safeH,
      uiScale: 1.02,
      displayScale: 1.02,
      btnSizePx: 44,
      iconSizePx: 21,
      dockSlotW: 42,
      dockSlotH: 88,
      railSizeH: 164,
      railOpacityH: 146,
      edgeGapPx: 10,
      panelMaxW: 396,
      panelMaxHDvh: 82,
      isLandscapePhone: false,
      isCompactPhone: false,
    },
    autoDeviceScale,
    overlayScaleOverride,
    dpr,
    coarsePointer
  );
}

/**
 * Syncs live display sizing tokens onto <html> so all floating chrome, menus,
 * toolbars, sliders, and popovers scale cohesively across devices.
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
  desktopRailEnabled = true,
  scaleOptions?: DisplayScaleOptions
): AdaptiveWorkspaceProfile {
  const metrics = computeDisplayMetrics(width, height, scaleOptions);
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
      canvasPadX: isLandscape ? 46 : isCompact ? 18 : 22,
      canvasPadY: isLandscape ? 36 : isCompact ? 54 : 58,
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
        dock: rightHandInterface ? 'top-left' : 'top-right',
        x: rightHandInterface ? 0.1 : 0.9,
        y: 0.08,
        scale: 1,
      },
      colors: {
        dock: 'bottom-left',
        x: 0.1,
        y: 0.92,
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
