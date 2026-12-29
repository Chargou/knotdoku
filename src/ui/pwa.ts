export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
    return;
  }
  // Tauri/Android builds already bundle the app; the service worker is for the
  // GitHub Pages/PWA web target.
  if ('__TAURI_INTERNALS__' in window || 'KnotdokuNative' in window) {
    return;
  }
  const base = import.meta.env.BASE_URL;
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {
      // Offline caching is an enhancement; the app still runs online.
    });
  });
}
