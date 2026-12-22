import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OpeningSplash } from './components/OpeningSplash.tsx';
import { isCapacitorNative } from './utils/nativeAndroid.ts';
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

type AppComponent = React.ComponentType<{ skipOpeningSplash?: boolean }>;

function RootBootstrap() {
  const [AppComp, setAppComp] = useState<AppComponent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [appSettled, setAppSettled] = useState(false);
  const [splashDone, setSplashDone] = useState(false);

  // Start loading the full studio on the first painted frame so the splash animates immediately
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    const rafId = window.requestAnimationFrame(() => {
      import('./App.tsx')
        .then((mod) => {
          if (!cancelled) setAppComp(() => mod.default);
        })
        .catch((err) => {
          console.error('Failed to load Atelier Touch:', err);
          if (!cancelled) {
            setLoadError(
              err instanceof Error && err.message
                ? err.message
                : 'Unable to load the studio bundle.'
            );
          }
        });
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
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
  }, [AppComp]);

  const handleSplashComplete = useCallback(() => {
    setSplashDone(true);
  }, []);

  const handleRetryLoad = useCallback(() => {
    window.location.reload();
  }, []);

  const showSplash = !loadError && (!splashDone || !appSettled);

  return (
    <ErrorBoundary>
      {AppComp ? <AppComp skipOpeningSplash /> : null}
      {loadError ? (
        <div
          role="alert"
          className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#121215] text-[#F4F4F5]"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#1B1B20] p-6 text-center shadow-2xl">
            <h1 className="text-lg font-semibold tracking-tight mb-2">
              Couldn&apos;t open the studio
            </h1>
            <p className="text-sm text-[#A1A1AA] mb-5">{loadError}</p>
            <button
              type="button"
              onClick={handleRetryLoad}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#E85D3F] hover:bg-[#d85033] px-5 py-2.5 text-sm font-semibold text-white transition cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}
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
