import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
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

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
