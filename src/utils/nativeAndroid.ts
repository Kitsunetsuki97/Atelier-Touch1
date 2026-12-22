import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

export function isCapacitorNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/**
 * Configures native Android status bar styling to match Atelier Touch's active theme.
 */
export async function initNativeAndroidChrome(theme: 'dark' | 'light' = 'dark'): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    const isDark = theme === 'dark';
    await StatusBar.setOverlaysWebView({ overlay: true });
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: isDark ? '#121215' : '#ECEEF2' });
  } catch {
    // Ignore on platforms where StatusBar plugin is unavailable
  }
}

/**
 * Hooks the Android system back button / gesture.
 * If `onBack()` returns `true`, the app consumed the back press (e.g. closed a popover or modal).
 * Otherwise, minimizes the app cleanly instead of discarding canvas state.
 */
export function registerAndroidBackButton(onBack: () => boolean): () => void {
  if (!isNativeAndroid()) return () => {};

  let disposed = false;
  let removeHandle: (() => Promise<void>) | null = null;

  CapacitorApp.addListener('backButton', () => {
    const handled = onBack();
    if (!handled) {
      void CapacitorApp.minimizeApp();
    }
  })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removeHandle = () => handle.remove();
      }
    })
    .catch(() => {
      // Ignore if listener registration fails
    });

  return () => {
    disposed = true;
    if (removeHandle) {
      void removeHandle();
      removeHandle = null;
    }
  };
}

/**
 * Fires `onResume` whenever the native Capacitor app returns to the foreground.
 */
export function registerAppResumeListener(onResume: () => void): () => void {
  if (!isCapacitorNative()) return () => {};

  let disposed = false;
  let removeHandle: (() => Promise<void>) | null = null;

  CapacitorApp.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      onResume();
    }
  })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removeHandle = () => handle.remove();
      }
    })
    .catch(() => {
      // Ignore if listener registration fails
    });

  return () => {
    disposed = true;
    if (removeHandle) {
      void removeHandle();
      removeHandle = null;
    }
  };
}

/**
 * Triggers native linear-motor Android haptics when running inside Capacitor.
 * Returns true if handled natively so callers can skip web navigator.vibrate fallback.
 */
export function triggerNativeHaptic(style: 'light' | 'medium' = 'light'): boolean {
  if (!isCapacitorNative()) return false;
  void Haptics.impact({
    style: style === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light,
  }).catch(() => {});
  return true;
}

/**
 * Saves or shares a PNG data URL natively on Android via Capacitor Filesystem + Share.
 * Returns { ok, location } or null if not running in native Capacitor.
 */
export async function exportNativePng(
  dataUrl: string,
  fileName: string,
  openShareSheet: boolean
): Promise<{ ok: boolean; shared: boolean; path?: string } | null> {
  if (!isCapacitorNative()) return null;

  const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const rawLeaf = fileName.replace(/\\/g, '/').split('/').pop() ?? 'artwork';
  const cleanedBase = rawLeaf
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120) || 'artwork';
  const safeName = cleanedBase.toLowerCase().endsWith('.png') ? cleanedBase : `${cleanedBase}.png`;

  if (openShareSheet) {
    try {
      const written = await Filesystem.writeFile({
        path: `AtelierShare/${safeName}`,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true,
      });
      await Share.share({
        title: 'Atelier Touch Artwork',
        text: safeName,
        files: [written.uri],
        dialogTitle: 'Share Artwork',
      });
      return { ok: true, shared: true, path: written.uri };
    } catch {
      return { ok: false, shared: true };
    }
  }

  // Save directly into Documents/AtelierTouch on Android; fall back to Cache + Share sheet if restricted
  try {
    const saved = await Filesystem.writeFile({
      path: `AtelierTouch/${safeName}`,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
    return { ok: true, shared: false, path: saved.uri };
  } catch {
    try {
      const cached = await Filesystem.writeFile({
        path: `AtelierShare/${safeName}`,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true,
      });
      await Share.share({
        title: 'Save Atelier Touch Artwork',
        files: [cached.uri],
        dialogTitle: 'Save or Share Artwork',
      });
      return { ok: true, shared: true, path: cached.uri };
    } catch {
      return { ok: false, shared: false };
    }
  }
}
