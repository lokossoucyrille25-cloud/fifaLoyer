/**
 * sw-push.js — Code push injecté dans le service worker Workbox généré
 * Ce fichier est chargé via importScripts() dans le SW final.
 */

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
    icon: '/icones/icone-192.png',
    badge: '/icones/icone-96.png',
    data: { lien: donnees.lien || '/' },
    vibrate: [100, 50, 100],
    tag: donnees.tag || 'fifaloyer-notif',
    renotify: true,
  };
  event.waitUntil(self.registration.showNotification(titre, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const lien = event.notification.data?.lien || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate?.(lien);
          return client.focus();
        }
      }
      return self.clients.openWindow(lien);
    }),
  );
});
