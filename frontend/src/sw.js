/**
 * Service Worker – fifaLoyer PWA
 *
 * Stratégies :
 *   - App Shell (index.html + assets) : Cache First (vitesse)
 *   - API /api/ : Network First avec fallback cache (fraîcheur)
 *   - Polices & images statiques : Cache First (longue durée)
 *   - Push notifications → déjà implémenté
 */
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';

// ── Mise à jour immédiate lors d'un rechargement forcé ────────────────────────
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// ── App Shell : précache de tous les assets Vite ──────────────────────────────
cleanupOutdatedCaches();
const manifeste = self.__WB_MANIFEST;
precacheAndRoute(manifeste || []);

const BASE_SCOPE = self.registration?.scope || new URL('/app/', self.location.origin).href;

function urlDansScope(chemin) {
  const scope = self.registration?.scope || BASE_SCOPE;
  const scopePath = new URL(scope).pathname;
  if (!chemin || chemin === '/') return scope;
  if (/^https?:\/\//i.test(chemin)) return chemin;
  if (chemin.startsWith(scopePath)) return new URL(chemin, self.location.origin).href;
  return new URL(chemin.replace(/^\/+/, ''), scope).href;
}

// SPA : toutes les navigations (sauf /api/) retournent index.html depuis le cache
if (manifeste?.length) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL(new URL(BASE_SCOPE).pathname + 'index.html'), {
      denylist: [/^\/api/],
    }),
  );
}

// ── API Django : Network First (données fraîches si réseau, sinon cache) ──────
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/'),
  new NetworkFirst({
    cacheName: 'fifaloyer-api-v1',
    networkTimeoutSeconds: 6,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 120,
        maxAgeSeconds: 60 * 60 * 24 * 7, // 7 jours
        purgeOnQuotaError: true,
      }),
    ],
  }),
);

// ── Polices Google / CDN : Cache First longue durée ──────────────────────────
registerRoute(
  ({ request }) => request.destination === 'font',
  new CacheFirst({
    cacheName: 'fifaloyer-fonts-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  }),
);

// ── Images statiques : Stale-While-Revalidate ────────────────────────────────
registerRoute(
  ({ request }) => request.destination === 'image',
  new StaleWhileRevalidate({
    cacheName: 'fifaloyer-images-v1',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 }),
    ],
  }),
);

// ── Push notifications ────────────────────────────────────────────────────────
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let donnees = {};
  try {
    donnees = event.data.json();
  } catch {
    donnees = { titre: 'fifaLoyer', message: event.data.text(), lien: '/' };
  }
  const titre = donnees.titre || 'fifaLoyer';
  const options = {
    body: donnees.message || '',
    icon: urlDansScope('icones/icone-192.png'),
    badge: urlDansScope('icones/icone-96.png'),
    image: donnees.image || undefined,
    data: { lien: donnees.lien || '/' },
    vibrate: [100, 50, 100],
    actions: donnees.actions || [],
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
      // Réutiliser un onglet existant si possible
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate?.(cible);
          return client.focus();
        }
      }
      return self.clients.openWindow(cible);
    }),
  );
});

