import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "skipWaiting",
      includeAssets: ["favicon.svg", "icon.svg", "icons.svg"],
      manifest: {
        name: "My App",
        short_name: "App",
        id: "my-app",
        start_url: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#000000",
        description: "A production PWA with custom install flow.",
        icons: [
          {
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
        prefer_related_applications: false,
      },
      devOptions: {
        enabled: false,
      },
      // VitePWA generates a full Workbox-based SW and injects registration.
      // No import.meta issues — the SW code is bundled by Vite's build pipeline.
      workbox: {
        // Navigation: network-first so the shell is always fresh and SPA routes
        // never 404 offline.
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/\/api\//],

        // Static assets: cache-first for instant loads, background revalidation
        // keeps the cache fresh for the next visit.
        runtimeCaching: [
          {
            // Google Fonts stylesheets — cache for 1 year (they version by URL)
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "google-fonts-stylesheets",
              expiration: { maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Google Fonts webfonts — cache-first since they don't change often
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "google-fonts-webfonts",
              expiration: { maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Wikimedia images (used in the demo UI)
            urlPattern: /^https:\/\/upload\.wikimedia\.org\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "external-images",
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
