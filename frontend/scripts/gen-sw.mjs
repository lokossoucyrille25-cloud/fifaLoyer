// Script de génération du Service Worker Workbox (sans Rollup/Vite)
// Appelé après `npm run build` pour compléter la partie SW.
import { generateSW } from 'workbox-build';

const { count, size } = await generateSW({
  swDest: 'dist/sw.js',
  globDirectory: 'dist',
  globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
  navigateFallback: '/index.html',
  navigateFallbackDenylist: [/^\/api/, /^\/admin/],
  importScripts: ['/sw-push.js'],
  runtimeCaching: [
    {
      urlPattern: /^https?:\/\/[^/]+\/api\/.*/i,
      handler: 'NetworkFirst',
      options: {
        cacheName: 'loyer-api-v1',
        networkTimeoutSeconds: 6,
        expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 7, purgeOnQuotaError: true },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    {
      urlPattern: /\.woff2?$/i,
      handler: 'CacheFirst',
      options: {
        cacheName: 'loyer-fonts-v1',
        expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    {
      urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp)$/i,
      handler: 'StaleWhileRevalidate',
      options: {
        cacheName: 'loyer-images-v1',
        expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
  ],
});

console.log(`✅ SW généré : ${count} fichiers précachés (${(size / 1024).toFixed(1)} KB)`);
