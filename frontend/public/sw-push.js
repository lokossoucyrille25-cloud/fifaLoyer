/**
 * sw-push.js — Code push injecté dans le service worker Workbox généré
 * Ce fichier est chargé via importScripts() dans le SW final.
 */

function scopeSw() {
  return self.registration?.scope || new URL('/app/', self.location.origin).href;
}

function urlDansScope(chemin) {
  const scope = scopeSw();
  const basePath = new URL(scope).pathname;
  if (!chemin || chemin === '/') return scope;
  if (/^https?:\/\//i.test(chemin)) return chemin;
  if (chemin.startsWith(basePath)) return new URL(chemin, self.location.origin).href;
  return new URL(chemin.replace(/^\/+/, ''), scope).href;
}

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
    }),
  );
});
