/**
 * Plugin Vite : génère dist/sw.js en pur Node.js, sans Rollup.
 * Contournement du blocage Windows Defender sur rollup-win32-x64-msvc.node
 * qui empêche vite-plugin-pwa@2 de terminer son closeBundle.
 *
 * Ce plugin :
 *  1. Collecte la liste des fichiers précachés depuis dist/
 *  2. Écrit dist/sw.js avec les URLs + revision hash inline
 *  3. Met à jour dist/index.html pour pointer vers sw.js
 */
import { createHash } from 'crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { isAbsolute, join, relative, resolve } from 'path';

// Patterns de fichiers à précacher
const GLOB_EXTENSIONS = /\.(js|css|html|svg|png|woff2)$/i;
// Patterns à exclure du précache (SW lui-même et bundles workbox non utilisés)
const IGNORE = /(?:^|[\\/])(sw\.js|sw-push\.js|workbox-[^\\/]+\.js)$/i;

function hashFile(filePath) {
  const content = readFileSync(filePath);
  return createHash('md5').update(content).digest('hex').slice(0, 8);
}

function copierSousDossier(srcDir, destDir, ignorerNom) {
  mkdirSync(destDir, { recursive: true });
  for (const name of readdirSync(srcDir)) {
    if (ignorerNom && name === ignorerNom) continue;
    const src = join(srcDir, name);
    const dest = join(destDir, name);
    if (statSync(src).isDirectory()) {
      copierSousDossier(src, dest, null);
    } else {
      copyFileSync(src, dest);
    }
  }
}

function normaliserBase(rawBase = '/') {
  let base = rawBase || '/';
  if (!base.startsWith('/')) base = `/${base}`;
  if (!base.endsWith('/')) base = `${base}/`;
  return base;
}

function collectAssets(dir, base = dir, urlBase = '/') {
  const entries = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      entries.push(...collectAssets(full, base, urlBase));
    } else if (GLOB_EXTENSIONS.test(name) && !IGNORE.test(full)) {
      const url = `${urlBase}${relative(base, full).replace(/\\/g, '/')}`;
      entries.push({ url, revision: hashFile(full) });
    }
  }
  return entries;
}

export default function vitePwaFallback() {
  let rootDir = process.cwd();
  let outDir = 'dist';
  let basePath = '/app/';

  return {
    name: 'vite-pwa-fallback',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      rootDir = config.root || process.cwd();
      outDir = config.build?.outDir || 'dist';
      basePath = normaliserBase(config.base || '/app/');
    },
    closeBundle: {
      sequential: true,
      order: 'post',
      handler() {
        const distDir = isAbsolute(outDir) ? outDir : resolve(rootDir, outDir);

        let assets;
        try {
          assets = collectAssets(distDir, distDir, basePath);
        } catch {
          // dist/ n'existe pas encore en mode dev
          return;
        }

        const precacheEntries = JSON.stringify(assets, null, 2);
        const indexUrl = `${basePath}index.html`;

        // Service Worker complet généré en pur JS (pas de Rollup)
        const swContent = `
/**
 * Service Worker – fifaLoyer PWA (généré automatiquement)
 * Stratégies Workbox via CDN (sans Rollup)
 */
importScripts('https://storage.googleapis.com/workbox-cdn/releases/7.3.0/workbox-sw.js');

workbox.setConfig({ debug: false });

const { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } = workbox.precaching;
const { NavigationRoute, registerRoute } = workbox.routing;
const { NetworkFirst, CacheFirst, StaleWhileRevalidate } = workbox.strategies;
const { CacheableResponsePlugin } = workbox.cacheableResponse;
const { ExpirationPlugin } = workbox.expiration;

function scopeSw() {
  return self.registration?.scope || new URL('${basePath}', self.location.origin).href;
}

function urlDansScope(chemin) {
  const scope = scopeSw();
  const scopePath = new URL(scope).pathname;
  if (!chemin || chemin === '/') return scope;
  if (/^https?:\\/\\//i.test(chemin)) return chemin;
  if (chemin.startsWith(scopePath)) return new URL(chemin, self.location.origin).href;
  return new URL(chemin.replace(/^\\/+/, ''), scope).href;
}

// Mise à jour immédiate
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Précache de l'App Shell
cleanupOutdatedCaches();
precacheAndRoute(${precacheEntries});

// SPA fallback
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('${indexUrl}'), {
    denylist: [/^\\/api/],
  })
);

// API : Network First
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'fifaloyer-api-v1',
    networkTimeoutSeconds: 6,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 604800, purgeOnQuotaError: true }),
    ],
  })
);

// Polices : Cache First
registerRoute(
  ({ request }) => request.destination === 'font',
  new CacheFirst({
    cacheName: 'fifaloyer-fonts-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 31536000 }),
    ],
  })
);

// Images : Stale-While-Revalidate
registerRoute(
  ({ request }) => request.destination === 'image',
  new StaleWhileRevalidate({
    cacheName: 'fifaloyer-images-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 2592000 }),
    ],
  })
);

// Push notifications
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let donnees = {};
  try { donnees = event.data.json(); }
  catch { donnees = { titre: 'fifaLoyer', message: event.data.text(), lien: '/' }; }
  const titre = donnees.titre || 'fifaLoyer';
  const options = {
    body: donnees.message || '',
    icon: urlDansScope('icones/icone-192.png'),
    badge: urlDansScope('icones/icone-96.png'),
    data: { lien: donnees.lien || '/' },
    vibrate: [100, 50, 100],
    tag: donnees.tag || 'fifaloyer-notif',
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(titre, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const cible = urlDansScope(event.notification.data?.lien || '/');
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate?.(cible);
          return client.focus();
        }
      }
      return self.clients.openWindow(cible);
    })
  );
});
`.trimStart();

        writeFileSync(join(distDir, 'sw.js'), swContent, 'utf8');
        console.log(`✅ sw.js généré : ${assets.length} fichiers précachés`);

        // Si l'app est montée sous un sous-chemin (ex. /app/), dupliquer aussi dist/* -> dist/app/*
        // afin que Vercel serve directement les assets statiques sans dépendre d'une réécriture par service.
        const sousChemin = basePath.replace(/^\/+|\/+$/g, '');
        if (sousChemin) {
          const premierSegment = sousChemin.split('/')[0];
          const cible = join(distDir, sousChemin);
          rmSync(cible, { recursive: true, force: true });
          copierSousDossier(distDir, cible, premierSegment);
          console.log(`✅ Assets également copiés sous dist/${sousChemin}/`);
        }
      },
    },
  };
}
