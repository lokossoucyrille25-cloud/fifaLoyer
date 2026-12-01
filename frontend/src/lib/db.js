import { openDB } from 'idb';

let ouverture;

function bd() {
  if (!ouverture) {
    ouverture = openDB('loyer', 1, {
      upgrade(db) {
        db.createObjectStore('cache'); // réponses de l'API, pour lire sans réseau
        db.createObjectStore('releves', { keyPath: 'client_uuid' }); // file d'envoi des relevés
        db.createObjectStore('fichiers'); // quittances déjà téléchargées
      },
    });
  }
  return ouverture;
}

export async function lire(magasin, cle) {
  return (await bd()).get(magasin, cle);
}

export async function ecrire(magasin, valeur, cle) {
  const db = await bd();
  return cle === undefined ? db.put(magasin, valeur) : db.put(magasin, valeur, cle);
}

export async function supprimer(magasin, cle) {
  return (await bd()).delete(magasin, cle);
}

export async function tout(magasin) {
  return (await bd()).getAll(magasin);
}

export async function vider(magasin) {
  return (await bd()).clear(magasin);
}
