import { del, get, post } from './api.js';

function urlBase64EnUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const sortie = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    sortie[i] = raw.charCodeAt(i);
  }
  return sortie;
}

export function pushSupporte() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

async function obtenirServiceWorker() {
  const existant = await navigator.serviceWorker.getRegistration();
  if (existant) return existant;
  const delai = new Promise((_, rejeter) =>
    setTimeout(
      () =>
        rejeter(
          new Error(
            'Le service worker de notifications n’est pas encore prêt sur ce navigateur (rechargez la page ou utilisez HTTPS / localhost).',
          ),
        ),
      4000,
    ),
  );
  return Promise.race([navigator.serviceWorker.ready, delai]);
}

export async function etatPush() {
  const serveur = await get('/notifications/push/');
  if (!pushSupporte()) {
    return { supporte: false, permission: 'unsupported', abonneNavigateur: false, ...serveur };
  }
  let abonneNavigateur = false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    abonneNavigateur = Boolean(sub);
  } catch {
    abonneNavigateur = false;
  }
  return {
    supporte: true,
    permission: window.Notification.permission,
    abonneNavigateur,
    ...serveur,
  };
}

export async function activerPush() {
  if (!pushSupporte()) {
    throw new Error('Votre navigateur ne prend pas en charge les notifications Web Push.');
  }
  const permission = await window.Notification.requestPermission();
  if (permission === 'denied') {
    throw new Error('Les notifications ont été refusées dans les paramètres de votre navigateur.');
  }
  if (permission !== 'granted') {
    throw new Error('Autorisation de notification annulée.');
  }

  const { cle_publique } = await get('/notifications/push/');
  const reg = await obtenirServiceWorker();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64EnUint8Array(cle_publique),
    });
  }
  const json = sub.toJSON();
  return post('/notifications/push/', {
    endpoint: json.endpoint,
    p256dh: json.keys?.p256dh || '',
    auth: json.keys?.auth || '',
  });
}

export async function desactiverPush() {
  let endpoint = '';
  if (pushSupporte()) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        endpoint = sub.endpoint;
        await sub.unsubscribe();
      }
    } catch {
      endpoint = '';
    }
  }
  return del('/notifications/push/', endpoint ? { endpoint } : {});
}
