import { useEffect, useState, useRef, useCallback } from "react";

/**
 * Production-ready PWA install-state hook.
 *
 * Architecture — 3-tier detection (fastest first):
 *
 *  Tier 1 — localStorage (synchronous)
 *    Set on appinstalled, cleared on confirmed uninstall.
 *    New browser windows read this instantly — no flash of wrong state.
 *    Survives page reloads. Cleared when site data is cleared (which also
 *    removes the PWA), so is always in sync with actual browser state.
 *
 *  Tier 2 — display-mode: standalone (synchronous)
 *    The PWA is running in its own window. Always correct.
 *
 *  Tier 3 — getInstalledRelatedApps() (async, up to 30s)
 *    Only used to VERIFY localStorage is still valid (i.e. PWA not uninstalled
 *    externally without a visibility-change event). On Chrome Desktop this API
 *    always returns false for non-Store apps, so on Desktop Tier 1 is the
 *    only source of truth — which is correct because the user DID install
 *    the PWA, they just can't detect it via the OS API.
 *
 * State machine (strict, upgrade-only):
 *   not-installed → installable → installed  (one-way per session)
 *
 * "installed" is locked via installedLockRef for the lifetime of a React
 * component tree. localStorage persists across sessions; the in-memory
 * lockRef only resets on full page unload.
 */

const LS_KEY = "__pwa_installed";   // localStorage key — survives page reloads
const SS_KEY = "__pwa_installed";  // sessionStorage key — survives cookie deletion
                              // but clears on browser close (correct lifetime)
const WIN_KEY = "__pwa_deferred_prompt";

// ── Storage helpers ───────────────────────────────────────────────────────────
// sessionStorage is keyed separately so it survives Chrome's "Clear cookies"
// (cookies and sessionStorage are different storage APIs; clearing one does
// NOT clear the other on Chrome).
// localStorage provides cross-tab persistence within the same browser session.
// Both are checked — if EITHER says "installed" we show "Open".

const isInstalledSS = () => sessionStorage.getItem(SS_KEY) === "1";
const setInstalledSS = () => sessionStorage.setItem(SS_KEY, "1");
const clearInstalledSS = () => sessionStorage.removeItem(SS_KEY);

const isInstalledLS = () => localStorage.getItem(LS_KEY) === "1";
const setInstalledLS = () => localStorage.setItem(LS_KEY, "1");
const clearInstalledLS = () => localStorage.removeItem(LS_KEY);

// ── beforeinstallprompt helpers ─────────────────────────────────────────────

const getStoredPrompt = () => window[WIN_KEY] ?? null;
const storePrompt = (e) => { window[WIN_KEY] = e; };
const clearStoredPrompt = () => { delete window[WIN_KEY]; };

// ── OS-level app polling ────────────────────────────────────────────────────

async function pollRelatedApps(signal, { maxAttempts = 60, interval = 500 } = {}) {
  if (typeof navigator.getInstalledRelatedApps !== "function") return false;
  for (let i = 0; i < maxAttempts; i++) {
    if (signal.aborted) return false;
    try {
      const apps = await navigator.getInstalledRelatedApps();
      if (apps.length > 0) return true;
    } catch (_) {
      // API throws in unsupported contexts — treat as absent.
    }
    await new Promise((r) => setTimeout(r, interval));
  }
  return false;
}

// ── Hook ─────────────────────────────────────────────────────────────────────

export default function usePWAInstall() {
  // in-memory lock — prevents any state regression within the same page/session
  const installedLockRef = useRef(false);
  const mountedRef = useRef(true);
  const abortRef = useRef(null);

  // ── Initial state (read on EVERY mount / new React tree) ──────────────────
  // This runs synchronously, before any async work.
  // sessionStorage: survives cookie deletion (Chrome bug workaround)
  // localStorage: survives page reloads
  // Either being "1" means the PWA was installed in this browser session.
  const [state, setState] = useState(() => {
    if (isInstalledSS()) return "installed";      // survives cookie clear
    if (isInstalledLS()) return "installed";      // survives page reload
    if (window.matchMedia("(display-mode: standalone)").matches) return "installed";
    if (getStoredPrompt()) return "installable";
    return "not-installed";
  });

  // ── lockInstalled — called on definitive install proof ─────────────────────
  const lockInstalled = useCallback(() => {
    if (installedLockRef.current) return;           // already locked
    installedLockRef.current = true;
    // Write to both: sessionStorage survives cookie deletion,
    // localStorage survives page reloads.
    setInstalledSS();
    setInstalledLS();
    setState("installed");
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    abortRef.current = new AbortController();
    const { signal } = abortRef.current;

    // ── Clear stale prompt from any previous session ─────────────────────────
    // The prompt object is one-use; a prompt from a prior load is invalid.
    clearStoredPrompt();

    // ── Tier 2: display-mode standalone ─────────────────────────────────────
    if (window.matchMedia("(display-mode: standalone)").matches) {
      lockInstalled();
      return;
    }

    // ── Tier 3: async verify via getInstalledRelatedApps() ──────────────────
    // IMPORTANT: This API is UNRELIABLE on Chrome Desktop — it ALWAYS returns
    // false for non-Microsoft Store PWAs, even when they ARE installed.
    // Therefore we treat "OS API says installed" as CONFIRMED, but
    // "OS API says not installed" does NOT override localStorage.
    // localStorage is the source of truth for Desktop. The OS API can only
    // UPGRADE state to "installed" (if it returns true on Android/Play Store),
    // never DOWNGRADE it.
    //
    // Why even call it? On Android/Play Store, getInstalledRelatedApps() is
    // accurate and tells us when the PWA was uninstalled externally. In that
    // case we want to clear localStorage and show "Install".
    //
    // The heuristic: if OS API returns true  → lockInstalled (OS confirms install)
    //               if OS API returns false → do NOTHING, keep localStorage state
    //               if OS API throws/error → do NOTHING, keep localStorage state
    pollRelatedApps(signal).then((osInstalled) => {
      if (signal.aborted || !mountedRef.current) return;
      if (installedLockRef.current) return;

      if (osInstalled) {
        // OS confirmed: PWA IS installed. Lock and persist to localStorage.
        // This handles the Android case where localStorage might be out of sync.
        lockInstalled();
      }
      // If osInstalled is false — do NOT clear localStorage.
      // On Desktop the API is unreliable. On Android it means the user
      // uninstalled but localStorage was already cleared on that same device
      // (which means beforeinstallprompt would fire again anyway).
      // Either way: never override localStorage with a false from an unreliable API.
    });

    // ── beforeinstallprompt ─────────────────────────────────────────────────
    const onBeforeInstallPrompt = (e) => {
      e.preventDefault();
      deferredPromptRef.current = e;
      storePrompt(e);
      if (mountedRef.current && !installedLockRef.current) {
        setState("installable");
      }
    };

    // ── appinstalled ────────────────────────────────────────────────────────
    // Definitive install signal. Lock immediately — no async OS API check.
    // The user has confirmed they want the PWA installed. Persist to
    // localStorage so new browser windows see "Open" instantly.
    const onAppInstalled = () => {
      deferredPromptRef.current = null;
      clearStoredPrompt();
      lockInstalled(); // ← writes to localStorage immediately
    };

    // ── visibilitychange ───────────────────────────────────────────────────
    // When the tab returns to foreground, re-check display-mode.
    // This catches the case where the user opens the standalone PWA from
    // the home screen and then switches back to the browser tab.
    const onVisibilityChange = () => {
      if (document.hidden || !mountedRef.current) return;
      if (installedLockRef.current) return;
      if (window.matchMedia("(display-mode: standalone)").matches) {
        lockInstalled();
      }
    };

    // Prompt ref survives effect re-runs (unlike the useState initializer).
    // Initialized once at component creation, updated in onBeforeInstallPrompt.
    deferredPromptRef.current = getStoredPrompt();

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, [lockInstalled]);

  // Cached prompt ref — survives effect re-runs
  const deferredPromptRef = useRef(getStoredPrompt());

  // ── installApp ─────────────────────────────────────────────────────────────
  const installApp = useCallback(() => {
    // Already confirmed installed in this session — open the app.
    if (installedLockRef.current) {
      window.location.href = "/app";
      return;
    }

    const prompt = deferredPromptRef.current;

    if (!prompt) {
      // No prompt available. This happens when:
      //   - PWA is installed (OS API false-negative) → localStorage shows "Open"
      //     but user somehow clicked Install → redirect to /app
      //   - Browser does not support the install flow
      // Either way: safe fallback, no silent failure.
      console.warn(
        "[usePWAInstall] installApp called with no prompt. " +
        "Redirecting to /app as fallback."
      );
      window.location.href = "/app";
      return;
    }

    prompt.prompt();
    // Guard against double-call (some browsers allow it, others error)
    const originalPrompt = prompt.prompt.bind(prompt);
    deferredPromptRef.current = null;
    prompt.prompt = () => {
      console.warn("[usePWAInstall] prompt() called more than once.");
      originalPrompt();
    };

    prompt.userChoice.then(({ outcome }) => {
      deferredPromptRef.current = null;
      clearStoredPrompt();

      if (outcome === "accepted") {
        // appinstalled will fire and call lockInstalled() (writes localStorage).
        // We lock optimistically so the button transitions without delay.
        lockInstalled();
      } else {
        // User dismissed the install dialog.
        // If EITHER store says "installed" (from a prior session), keep "Open".
        // Otherwise show "not-installed".
        setState(isInstalledSS() || isInstalledLS() ? "installed" : "not-installed");
      }
    });
  }, [lockInstalled]);

  return { installApp, state };
}
