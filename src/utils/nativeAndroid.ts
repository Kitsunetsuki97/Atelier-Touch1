export interface AtelierNativeBridgeInterface {
  isAvailable(): boolean;
  getEngineInfo(): string;
  setSystemBarStyle(theme: string): void;
  minimizeApp(): void;
  triggerHaptic(style: string): boolean;
  saveBase64File(base64Data: string, fileName: string, openShareSheet: boolean): string;
  ensureDocumentsDir(relPath: string): boolean;
  listDocumentsDir(relPath: string): string;
  readDocumentsFileBase64(relPath: string, maxBytes: number): string;
  initCanvas(width: number, height: number): void;
  createLayer(): number;
  destroyLayer(layerId: number): boolean;
  clearLayer(layerId: number): boolean;
  beginStroke(
    layerId: number,
    argb: number,
    size: number,
    opacity: number,
    hardness: number,
    spacing: number,
    isEraser: boolean,
    x: number,
    y: number,
    pressure: number,
    tilt: number,
    timestampMs: number
  ): boolean;
  moveStroke(
    x: number,
    y: number,
    pressure: number,
    tilt: number,
    timestampMs: number
  ): number;
  endStroke(): void;
  getStatsJson(): string;
}

declare global {
  interface Window {
    AtelierNative?: AtelierNativeBridgeInterface;
    __atelierHandleBack?: () => boolean;
  }
}

export function getAtelierNativeBridge(): AtelierNativeBridgeInterface | null {
  if (typeof window === 'undefined') return null;
  return window.AtelierNative ?? null;
}

export function isNativeCppAndroid(): boolean {
  return getAtelierNativeBridge() !== null;
}

/**
 * Returns true when running inside the native Android C++/NDK shell.
 * Retained under the existing name so UI callers keep working unchanged.
 */
export function isCapacitorNative(): boolean {
  return isNativeCppAndroid();
}

export function isNativeAndroid(): boolean {
  return isNativeCppAndroid();
}

/**
 * Configures native Android status/navigation bar styling via the C++/NDK shell bridge.
 */
export async function initNativeAndroidChrome(theme: 'dark' | 'light' = 'dark'): Promise<void> {
  const bridge = getAtelierNativeBridge();
  if (!bridge) return;
  try {
    bridge.setSystemBarStyle(theme);
  } catch {
    // Ignore when native bridge method is unavailable
  }
}

/**
 * Hooks the Android system back button / predictive-back gesture exposed by MainActivity.
 * If `onBack()` returns `true`, the app consumed the back press (e.g. closed a popover or modal).
 * Otherwise, MainActivity minimizes the app cleanly instead of discarding canvas state.
 */
export function registerAndroidBackButton(onBack: () => boolean): () => void {
  if (!isNativeAndroid() || typeof window === 'undefined') return () => {};
  const handler = () => {
    try {
      return Boolean(onBack());
    } catch {
      return false;
    }
  };
  window.__atelierHandleBack = handler;
  return () => {
    if (window.__atelierHandleBack === handler) {
      delete window.__atelierHandleBack;
    }
  };
}

/**
 * Fires `onResume` whenever the native Android Activity returns to the foreground.
 */
export function registerAppResumeListener(onResume: () => void): () => void {
  if (!isNativeAndroid() || typeof window === 'undefined') return () => {};
  const listener = () => onResume();
  window.addEventListener('atelier:resume', listener);
  return () => {
    window.removeEventListener('atelier:resume', listener);
  };
}

/**
 * Triggers native linear-motor Android haptics via the Android bridge.
 * Returns true if handled natively so callers can skip web navigator.vibrate fallback.
 */
export function triggerNativeHaptic(style: 'light' | 'medium' = 'light'): boolean {
  const bridge = getAtelierNativeBridge();
  if (!bridge) return false;
  try {
    return bridge.triggerHaptic(style);
  } catch {
    return false;
  }
}

/**
 * Decodes base64 and writes PNG files atomically in C++20/NDK, then optionally launches
 * the native Android FileProvider share sheet. Returns null on web/desktop previews.
 */
export async function exportNativePng(
  dataUrl: string,
  fileName: string,
  openShareSheet: boolean
): Promise<{ ok: boolean; shared: boolean; path?: string } | null> {
  const bridge = getAtelierNativeBridge();
  if (!bridge) return null;

  try {
    const raw = bridge.saveBase64File(dataUrl, fileName, openShareSheet);
    const parsed = JSON.parse(raw) as { ok?: boolean; shared?: boolean; path?: string };
    return {
      ok: Boolean(parsed.ok),
      shared: Boolean(parsed.shared),
      path: typeof parsed.path === 'string' ? parsed.path : undefined,
    };
  } catch {
    return { ok: false, shared: openShareSheet };
  }
}
