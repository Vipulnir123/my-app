/**
 * Standalone Service Worker — persistent install-state cache.
 *
 * Registered independently of the VitePWA Workbox SW (which handles asset caching).
 * This SW only persists install state in its Cache API.
 *
 * Why Cache API? Survives "Clear cookies / site data" in Chrome.
 * Only DevTools → Application → Clear Storage removes it.
 *
 * Communication via MessageChannel:
 *   Page ──GET_INSTALL_STATE──> SW  ──{ installed }──> Page
 *   Page ──SET_INSTALL_STATE──> SW  ──(broadcast)──> all clients
 */

const CACHE_NAME = "__pwa_install_state__";
const CACHE_KEY  = "state";

async function openCache() {
  return caches.open(CACHE_NAME);
}

async function getState() {
  try {
    const cache = await openCache();
    const resp  = await cache.match(CACHE_KEY);
    if (!resp) return null;
    const json = await resp.json();
    return json.installed === true;
  } catch {
    return null;
  }
}

async function putState(installed) {
  try {
    const cache = await openCache();
    await cache.put(
      CACHE_KEY,
      new Response(JSON.stringify({ installed }), {
        headers: { "Content-Type": "application/json" },
      })
    );
  } catch {
    // Non-fatal.
  }
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("message", (e) => {
  const { type } = e.data;

  if (type === "GET_INSTALL_STATE") {
    getState().then((installed) => e.ports[0].postMessage({ installed }));
    return;
  }

  if (type === "SET_INSTALL_STATE") {
    const { installed } = e.data;
    putState(installed).then(() => {
      // Broadcast updated state to ALL controlled clients immediately.
      self.clients.matchAll({ type: "window" }).then((clients) => {
        clients.forEach((c) => c.postMessage({ type: "INSTALL_STATE_CHANGED", installed }));
      });
    });
  }
});
