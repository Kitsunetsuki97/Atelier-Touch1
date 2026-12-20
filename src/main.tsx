import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OpeningSplash } from './components/OpeningSplash.tsx';
import './index.css';

if (import.meta.env.PROD) {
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
  // Self-heal browsers that previously cached a dev service worker (dev-sw.js)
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
  metaTheme.setAttribute('content', initialBoot.theme === 'dark' ? '#111217' : '#ECEEF2');
}

type AppComponent = React.ComponentType<{ skipOpeningSplash?: boolean }>;

function RootBootstrap() {
  const [AppComp, setAppComp] = useState<AppComponent | null>(null);
  const [appSettled, setAppSettled] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  // Let the lightweight splash paint and begin moving before parsing/mounting the full studio
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      import('./App.tsx')
        .then((mod) => {
          if (!cancelled) setAppComp(() => mod.default);
        })
        .catch((err) => {
          console.error('Failed to load Atelier Touch:', err);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // Wait two painted frames + brief settle window so exit fade never collides with App mount work
  useEffect(() => {
    if (!AppComp) return;
    let raf1 = 0;
    let raf2 = 0;
    let settleTimer = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        settleTimer = window.setTimeout(() => {
          setAppSettled(true);
        }, 120);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.clearTimeout(settleTimer);
    };
  }, [AppComp]);

  const handleSplashComplete = useCallback(() => {
    setSplashDone(true);
  }, []);

  const showSplash = !splashDone || !appSettled;

  return (
    <ErrorBoundary>
      {AppComp ? <AppComp skipOpeningSplash /> : null}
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
