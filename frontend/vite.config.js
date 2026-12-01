import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import vitePwaFallback from './scripts/vite-pwa-fallback.js';

const api = process.env.VITE_PROXY_API || 'http://localhost:8000';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'generateSW',
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'favicon.png',
        'logo.png',
        'icones/*.png',
        'sw-push.js',
      ],
      manifest: {
        name: 'fifaLoyer – Gestion de loyer',
        short_name: 'fifaLoyer',
        description: 'Payez votre loyer, suivez vos charges et saisissez vos relevés de compteur, même sans réseau.',
        lang: 'fr',
        theme_color: '#0E5A49',
        background_color: '#F6F3EC',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'any',
        start_url: '/?source=pwa',
        scope: '/',
        id: '/fifaloyer',
        categories: ['finance', 'utilities'],
        icons: [
          { src: '/icones/icone-72.png',  sizes: '72x72',   type: 'image/png' },
          { src: '/icones/icone-96.png',  sizes: '96x96',   type: 'image/png' },
          { src: '/icones/icone-128.png', sizes: '128x128', type: 'image/png' },
          { src: '/icones/icone-144.png', sizes: '144x144', type: 'image/png' },
          { src: '/icones/icone-152.png', sizes: '152x152', type: 'image/png' },
          { src: '/icones/icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icones/icone-384.png', sizes: '384x384', type: 'image/png' },
          { src: '/icones/icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icones/icone-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icones/icone-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          {
            name: 'Mes factures',
            short_name: 'Factures',
            url: '/factures',
            icons: [{ src: '/icones/icone-96.png', sizes: '96x96' }],
          },
          {
            name: 'Mes charges',
            short_name: 'Charges',
            url: '/charges',
            icons: [{ src: '/icones/icone-96.png', sizes: '96x96' }],
          },
        ],
        screenshots: [],
      },
      // Désactiver le build Workbox interne (ERR_DLOPEN_FAILED sur Windows)
      // Notre plugin vitePwaFallback prend le relais pour générer sw.js
      selfDestroying: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api/, /^\/admin/],
        importScripts: ['/sw-push.js'],
      },
      devOptions: {
        enabled: true,
        type: 'module',
      },
    }),
    // Plugin de secours qui génère sw.js sans Rollup (pur Node.js + Workbox CDN)
    vitePwaFallback(),
  ],
  server: { port: 5173, proxy: { '/api': api } },
  preview: { port: 4173, proxy: { '/api': api } },
  test: { environment: 'node', include: ['src/**/*.test.js'] },
});
