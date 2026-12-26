import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OpeningSplash } from './components/OpeningSplash.tsx';
import { isCapacitorNative } from './utils/nativeAndroid.ts';
import App from './App.tsx';
import './index.css';

const runningInNativeCapacitor = isCapacitorNative();

if (import.meta.env.PROD && !runningInNativeCapacitor) {
  try {
    registerSW({
      immediate: true,
      onRegisterError(err) {
        console.warn('Service worker registration skipped:', err);
      },
    });
  } catch (err) {
    console.warn('Service worker unavailable:', err);
  }
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  // Self-heal dev browsers and native Capacitor APKs that previously registered a service worker
  navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
    .catch(() => {});
  if (typeof caches !== 'undefined') {
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .catch(() => {});
  }
}

window.addEventListener('vite:preloadError', (event) => {
  const key = 'atelier_preload_reloaded';
  try {
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      event.preventDefault();
      window.location.reload();
    }
  } catch {
    // Ignore storage access errors in restricted iframes
  }
});

function readInitialBootPrefs(): { theme: 'light' | 'dark'; reduceMotion: boolean } {
  let themeMode: 'system' | 'light' | 'dark' = 'system';
  let reduceMotion = false;
  try {
    const raw = window.localStorage.getItem('atelier_interface_prefs_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as {
        themeMode?: 'system' | 'light' | 'dark';
        reduceMotion?: boolean;
      };
      if (parsed.themeMode === 'light' || parsed.themeMode === 'dark' || parsed.themeMode === 'system') {
        themeMode = parsed.themeMode;
      }
      if (parsed.reduceMotion) reduceMotion = true;
    }
  } catch {
    // Ignore storage access errors in restricted iframes
  }
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolvedTheme: 'light' | 'dark' =
    themeMode === 'system' ? (prefersDark ? 'dark' : 'light') : themeMode;
  return { theme: resolvedTheme, reduceMotion };
}

const initialBoot = readInitialBootPrefs();
document.documentElement.dataset.theme = initialBoot.theme;
const metaTheme = document.querySelector('meta[name="theme-color"]');
if (metaTheme) {
  metaTheme.setAttribute('content', initialBoot.theme === 'dark' ? '#121215' : '#ECEEF2');
}

function RootBootstrap() {
  const [appSettled, setAppSettled] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    let settleTimer = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        settleTimer = window.setTimeout(() => {
          try {
            sessionStorage.removeItem('atelier_preload_reloaded');
          } catch {
            // Ignore storage access errors in restricted iframes
          }
          setAppSettled(true);
        }, 120);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.clearTimeout(settleTimer);
    };
  }, []);

  const handleSplashComplete = useCallback(() => {
    setSplashDone(true);
  }, []);

  const showSplash = !splashDone || !appSettled;

  return (
    <ErrorBoundary>
      <App skipOpeningSplash />
      <OpeningSplash
        visible={showSplash}
        reduceMotion={initialBoot.reduceMotion}
        onComplete={handleSplashComplete}
      />
    </ErrorBoundary>
  );
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(<RootBootstrap />);
}
