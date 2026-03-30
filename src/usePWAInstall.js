/**
 * Production-grade PWA install-state hook.
 *
 * Architecture: MULTI-SIGNAL DETECTION
 * Any ONE reliable signal confirming installation → show "Open".
 *
 * Signal priority (first true = installed):
 *   1. display-mode: standalone         — definitive; app IS running as PWA
 *   2. sessionStorage flag             — set on previous standalone load;
 *                                        survives cookie-clear within same browser
 *   3. localStorage flag               — persists across page reloads;
 *                                        survives most cookie-clear scenarios
 *   4. navigator.serviceWorker.controller — VitePWA SW is active;
 *                                        survives cookie-clear and re-registers
 *                                        before React renders (injected in <head>)
 *
 * What survives Chrome "Clear cookies / site data":
 *   ✓  SW registration     — must be manually unregisterd via DevTools
 *   ✓  localStorage         — NOT cleared by cookie-only clear
 *                            — IS cleared when "Cookies and site data" is checked
 *   ✗  sessionStorage        — IS cleared with site data (same Web Storage API)
 *   ✗  display-mode          — becomes false if SW was unregistered
 *
 * The cookie-clear failure path (all storage cleared, SW unregistered):
 *   VitePWA re-injects SW registration in <head> → SW re-registers on next load.
 *   The SW controller becomes active BEFORE React renders.
 *   Our hook sees hasSWController()=true in the useState initializer and
 *   immediately returns "installed". This is the key race-condition fix.
 *
 * If ALL signals fail (genuinely not installed, or user cleared everything):
 *   → beforeinstallprompt fires → "installable" → correct "Install" button.
 *
 * State machine (upgrade-only, locked per page session):
 *   not-installed → installable → installed  (one-way per tab)
 *
 * installedLockRef lasts the React component tree lifetime.
 * All persisted stores survive page reloads.
 */

import { useEffect, useState, useRef, useCallback } from "react";

// ── Storage ─────────────────────────────────────────────────────────────────

const LS_KEY = "__pwa_installed_v6";
const SS_KEY = "__pwa_standalone_v6";

const isInstalledLS  = () => localStorage.getItem(LS_KEY) === "1";
const setInstalledLS = () => localStorage.setItem(LS_KEY, "1");

const isStandaloneSS  = () => sessionStorage.getItem(SS_KEY) === "1";
const setStandaloneSS = () => sessionStorage.setItem(SS_KEY, "1");

// ── Display-mode detection ──────────────────────────────────────────────────

const isDisplayStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  navigator.standalone === true;

// ── SW presence ──────────────────────────────────────────────────────────────

/**
 * True when VitePWA's Workbox SW is the active controller for this page.
 *
 * VitePWA injects SW registration into <head> before any JS runs, so the SW
 * is usually active before our useState initializer runs. This means the SW
 * controller is a reliable signal even in the "cookie cleared" race window.
 *
 * After cookie clear + reload:
 *   1. VitePWA's injected script re-runs → SW re-registers
 *   2. SW activates → navigator.serviceWorker.controller is set
 *   3. React renders → useState initializer runs → hasSWController() = true
 *   4. → "installed" shown immediately (no flash of "Install")
 */
const hasSWController = () =>
  "serviceWorker" in navigator && !!navigator.serviceWorker.controller;

// ── OS-level async verify ───────────────────────────────────────────────────

async function pollRelatedApps(signal) {
  if (typeof navigator.getInstalledRelatedApps !== "function") return false;
  for (let i = 0; i < 60; i++) {
    if (signal.aborted) return false;
    try {
      if ((await navigator.getInstalledRelatedApps()).length > 0) return true;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

// ── Hook ─────────────────────────────────────────────────────────────────────

export default function usePWAInstall() {
  const installedLockRef  = useRef(false);
  const deferredPromptRef  = useRef(null);
  const abortRef          = useRef(null);
  const mountedRef        = useRef(true);

  // ── Initial state (synchronous, lazy init — runs on EVERY mount) ───────────
  //
  // Check priority — any ONE true → "installed":
  //   1. display-mode      — definitive when true
  //   2. sessionStorage    — seen standalone this session
  //   3. localStorage      — installed in a prior session
  //   4. SW controller     — VitePWA SW is active (VitePWA re-registers
  //                          on every page load before React renders)
  const [state, setState] = useState(() => {
    if (isDisplayStandalone()) return "installed";
    if (isStandaloneSS())      return "installed";
    if (isInstalledLS())        return "installed";
    if (hasSWController())     return "installed"; // SW re-registered before React
    return "not-installed";
  });

  // ── lockInstalled — write to persistent stores ─────────────────────────────
  const lockInstalled = useCallback(() => {
    if (installedLockRef.current) return;
    installedLockRef.current = true;
    setInstalledLS();
    setState("installed");
  }, []);

  // ── mark standalone seen ──────────────────────────────────────────────────
  const markStandaloneSeen = useCallback(() => {
    setStandaloneSS();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    abortRef.current   = new AbortController();
    const { signal }   = abortRef.current;

    let isActive = true;

    // Already locked from init (standalone / SW controller was true) → done.
    if (installedLockRef.current) return;

    // If display-mode became true after initial render (e.g., SW took control
    // mid-load), lock immediately.
    if (isDisplayStandalone()) {
      markStandaloneSeen();
      lockInstalled();
      return;
    }

    // Async OS-level verify (max 30s).
    // Only UPGRADES state — never downgrades on false.
    pollRelatedApps(signal).then((osInstalled) => {
      if (!isActive || signal.aborted || installedLockRef.current) return;
      if (osInstalled) lockInstalled();
    });

    // ── beforeinstallprompt ───────────────────────────────────────────────
    const onBeforeInstallPrompt = (e) => {
      e.preventDefault();
      deferredPromptRef.current = e;
      if (!installedLockRef.current) setState("installable");
    };

    // ── appinstalled ──────────────────────────────────────────────────────
    const onAppInstalled = () => {
      deferredPromptRef.current = null;
      lockInstalled();
    };

    // ── visibilitychange ──────────────────────────────────────────────────
    // Catches: opened PWA from another tab, or opened from home screen and
    // switched back to browser tab where display-mode may now be correct.
    const onVisibilityChange = () => {
      if (document.hidden || !isActive || installedLockRef.current) return;
      if (isDisplayStandalone()) {
        markStandaloneSeen();
        lockInstalled();
      }
    };

    // ── storage event: cross-tab sync ─────────────────────────────────────
    // Another tab called lockInstalled() → update this tab immediately.
    const onStorage = (e) => {
      if (!isActive || installedLockRef.current) return;
      if (e.key === LS_KEY && e.newValue === "1") lockInstalled();
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("storage", onStorage);

    return () => {
      isActive       = false;
      mountedRef.current = false;
      abortRef.current?.abort();
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("storage", onStorage);
    };
    // lockInstalled / markStandaloneSeen are useCallback-stable (empty deps).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── installApp ─────────────────────────────────────────────────────────
  const installApp = useCallback(() => {
    if (installedLockRef.current) {
      window.location.href = "/app";
      return;
    }

    const prompt = deferredPromptRef.current;

    if (!prompt) {
      // No prompt available. Safe fallback: navigate to /app.
      // This handles the Chrome Desktop false-negative case.
      window.location.href = "/app";
      return;
    }

    deferredPromptRef.current = null;

    prompt.prompt();

    prompt.userChoice.then(({ outcome }) => {
      if (outcome === "accepted") {
        lockInstalled();
      } else {
        setState(isInstalledLS() ? "installed" : "not-installed");
      }
    });
  }, [lockInstalled]);

  const canInstall   = state === "installable";
  const isInstalled  = state === "installed";
  const isStandalone = isDisplayStandalone();

  return { installApp, state, canInstall, isInstalled, isStandalone };
}
