import { ErreurApi, ErreurReseau, envoyerFormulaire, etatReseau, lireSession } from './api.js';
import * as db from './db.js';

// Les relevés sont d'abord écrits sur le téléphone (IndexedDB), puis envoyés quand
// le réseau est là. Le client_uuid permet au serveur d'ignorer un envoi rejoué.

const abonnes = new Set();
const prevenir = () => abonnes.forEach((fn) => fn());

export function suivreFile(fn) {
  abonnes.add(fn);
  return () => abonnes.delete(fn);
}

export function nouvelUuid() {
  // crypto.randomUUID n'existe pas en HTTP hors localhost, getRandomValues si
  const o = crypto.getRandomValues(new Uint8Array(16));
  o[6] = (o[6] & 0x0f) | 0x40;
  o[8] = (o[8] & 0x3f) | 0x80;
  const h = [...o].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export async function enfiler({ type, mois, nouvelIndex, ancienIndex, photo, note = '' }) {
  const entree = {
    client_uuid: nouvelUuid(),
    utilisateur_id: lireSession()?.utilisateur?.id,
    type,
    mois,
    nouvel_index: nouvelIndex,
    ancien_index: ancienIndex,
    photo,
    note,
    saisi_le: new Date().toISOString(),
    statut: 'en_attente', // en_attente -> envoye | rejete
    tentatives: 0,
  };
  await db.ecrire('releves', entree);
  prevenir();
  synchroniser(); // sans attendre : l'écran suivant s'affiche tout de suite
  return entree;
}

export async function lireEntree(uuid) {
  return db.lire('releves', uuid);
}

export async function entrees() {
  const id = lireSession()?.utilisateur?.id;
  const toutes = await db.tout('releves');
  return toutes
    .filter((e) => e.utilisateur_id === id)
    .sort((a, b) => b.saisi_le.localeCompare(a.saisi_le));
}

export async function nombreEnAttente() {
  return (await entrees()).filter((e) => e.statut === 'en_attente').length;
}

let enCours = null;

export function synchroniser() {
  enCours ??= envoyerTout().finally(() => {
    enCours = null;
  });
  return enCours;
}

async function envoyerTout() {
  const id = lireSession()?.utilisateur?.id;
  if (!id) return;
  const aEnvoyer = (await entrees()).filter((e) => e.statut === 'en_attente').reverse();

  for (const entree of aEnvoyer) {
    const formulaire = new FormData();
    formulaire.append('client_uuid', entree.client_uuid);
    formulaire.append('type', entree.type);
    formulaire.append('mois', entree.mois);
    formulaire.append('nouvel_index', String(entree.nouvel_index));
    formulaire.append('saisi_le', entree.saisi_le);
    if (entree.note) formulaire.append('note', entree.note);
    formulaire.append('photo', entree.photo, 'compteur.jpg');

    try {
      const releve = await envoyerFormulaire('/releves/', formulaire);
      await db.ecrire('releves', {
        ...entree,
        statut: 'envoye',
        releve_id: releve.id,
        statut_serveur: releve.statut,
        envoye_le: new Date().toISOString(),
      });
    } catch (erreur) {
      if (erreur instanceof ErreurReseau) break; // toujours hors ligne, on réessaiera
      if (erreur instanceof ErreurApi && (erreur.statut >= 500 || erreur.statut === 401)) break;
      // le serveur a répondu mais refuse ce relevé : inutile de le renvoyer
      await db.ecrire('releves', {
        ...entree,
        statut: 'rejete',
        erreur: erreur.message,
        tentatives: entree.tentatives + 1,
      });
    }
    prevenir();
  }
  await nettoyer();
  prevenir();
}

// on garde les relevés envoyés un mois pour afficher leur statut
async function nettoyer() {
  const limite = Date.now() - 30 * 24 * 3600 * 1000;
  for (const e of await db.tout('releves')) {
    if (e.statut !== 'en_attente' && new Date(e.saisi_le).getTime() < limite) {
      await db.supprimer('releves', e.client_uuid);
    }
  }
}

let demarre = false;

// à appeler une fois au lancement de l'application
export function demarrerSynchronisation() {
  if (demarre || typeof window === 'undefined') return;
  demarre = true;
  window.addEventListener('online', synchroniser);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && etatReseau.lire()) synchroniser();
  });
  setInterval(async () => {
    if (etatReseau.lire() && (await nombreEnAttente()) > 0) synchroniser();
  }, 20000);
  synchroniser();
}
