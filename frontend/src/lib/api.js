import * as db from './db.js';

const BASE = import.meta.env?.VITE_API_URL || '/api';
const DELAI = 15000;

export class ErreurApi extends Error {
  constructor(statut, message, code) {
    super(message);
    this.statut = statut;
    this.code = code;
  }
}

export class ErreurReseau extends Error {
  constructor() {
    super('Pas de réseau pour le moment.');
  }
}

// ---- session (jetons + utilisateur) ----
const memoire = new Map();
const stockage =
  typeof localStorage !== 'undefined'
    ? localStorage
    : { getItem: (k) => memoire.get(k) ?? null, setItem: (k, v) => memoire.set(k, v), removeItem: (k) => memoire.delete(k) };

const CLE_SESSION = 'loyer.session';
const abonnesSession = new Set();

export function lireSession() {
  try {
    return JSON.parse(stockage.getItem(CLE_SESSION)) || null;
  } catch {
    return null;
  }
}

export function ecrireSession(session) {
  if (session) stockage.setItem(CLE_SESSION, JSON.stringify(session));
  else stockage.removeItem(CLE_SESSION);
  abonnesSession.forEach((fn) => fn(session));
}

export function surSession(fn) {
  abonnesSession.add(fn);
  return () => abonnesSession.delete(fn);
}

// ---- état du réseau ----
let enLigne = typeof navigator === 'undefined' ? true : navigator.onLine;
const abonnesReseau = new Set();

function changerEtat(valeur) {
  if (valeur === enLigne) return;
  enLigne = valeur;
  abonnesReseau.forEach((fn) => fn());
}

export const etatReseau = {
  lire: () => enLigne,
  suivre(fn) {
    abonnesReseau.add(fn);
    return () => abonnesReseau.delete(fn);
  },
};

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => changerEtat(true));
  window.addEventListener('offline', () => changerEtat(false));
}

// ---- requêtes ----
function messageDepuis(donnees, statut) {
  if (!donnees) return `Erreur ${statut}`;
  if (typeof donnees.detail === 'string') return donnees.detail;
  const premier = Object.values(donnees)[0];
  const texte = Array.isArray(premier) ? premier[0] : premier;
  return typeof texte === 'string' ? texte : `Erreur ${statut}`;
}

async function appel(methode, chemin, { corps, formulaire, jeton } = {}) {
  const entetes = {};
  if (jeton) entetes.Authorization = `Bearer ${jeton}`;
  let contenu;
  if (formulaire) contenu = formulaire;
  else if (corps !== undefined) {
    entetes['Content-Type'] = 'application/json';
    contenu = JSON.stringify(corps);
  }

  let reponse;
  try {
    reponse = await fetch(`${BASE}${chemin}`, {
      method: methode,
      headers: entetes,
      body: contenu,
      signal: AbortSignal.timeout(DELAI),
    });
  } catch {
    changerEtat(false);
    throw new ErreurReseau();
  }
  changerEtat(true);
  return reponse;
}

let rafraichissement = null;

async function rafraichirJeton() {
  const session = lireSession();
  if (!session?.refresh) return false;
  // un seul rafraîchissement à la fois, même si plusieurs requêtes échouent ensemble
  rafraichissement ??= (async () => {
    const reponse = await appel('POST', '/auth/rafraichir/', { corps: { refresh: session.refresh } });
    if (!reponse.ok) {
      if (reponse.status === 401) ecrireSession(null);
      return false;
    }
    const donnees = await reponse.json();
    ecrireSession({ ...session, access: donnees.access, refresh: donnees.refresh || session.refresh });
    return true;
  })().finally(() => {
    rafraichissement = null;
  });
  return rafraichissement;
}

async function requete(methode, chemin, options = {}) {
  let reponse = await appel(methode, chemin, { ...options, jeton: lireSession()?.access });
  if (reponse.status === 401 && lireSession()?.refresh && (await rafraichirJeton())) {
    reponse = await appel(methode, chemin, { ...options, jeton: lireSession()?.access });
  }
  return reponse;
}

async function lireJson(reponse) {
  let donnees = null;
  try {
    donnees = await reponse.json();
  } catch {
    // pas de corps JSON
  }
  if (!reponse.ok) throw new ErreurApi(reponse.status, messageDepuis(donnees, reponse.status), donnees?.code);
  return donnees;
}

const cleCache = (chemin) => `${lireSession()?.utilisateur?.id ?? 0}|${chemin}`;

export async function lireCache(chemin) {
  return db.lire('cache', cleCache(chemin));
}

// GET : le résultat est gardé pour pouvoir être relu hors connexion
export async function get(chemin) {
  const donnees = await lireJson(await requete('GET', chemin));
  await db.ecrire('cache', { donnees, date: Date.now() }, cleCache(chemin));
  return donnees;
}

export const post = async (chemin, corps) => lireJson(await requete('POST', chemin, { corps: corps ?? {} }));
export const patch = async (chemin, corps) => lireJson(await requete('PATCH', chemin, { corps }));
export const del = async (chemin, corps) => lireJson(await requete('DELETE', chemin, corps !== undefined ? { corps } : {}));
export const envoyerFormulaire = async (chemin, formulaire) =>
  lireJson(await requete('POST', chemin, { formulaire }));

// images protégées et PDF : on passe par fetch pour joindre le jeton
export async function recupererFichier(chemin) {
  // le serveur donne des liens complets (/api/...), alors que requete() ajoute déjà le préfixe
  const reponse = await requete('GET', chemin.replace(/^\/api(?=\/)/, ''));
  if (!reponse.ok) throw new ErreurApi(reponse.status, `Fichier indisponible (${reponse.status})`);
  return reponse.blob();
}

export async function connexion(telephone, motDePasse) {
  const donnees = await lireJson(
    await appel('POST', '/auth/connexion/', { corps: { telephone, mot_de_passe: motDePasse } }),
  );
  ecrireSession({ access: donnees.access, refresh: donnees.refresh, utilisateur: donnees.utilisateur });
  return donnees.utilisateur;
}

export async function inscription({ nom_complet, telephone, email, mot_de_passe }) {
  const donnees = await lireJson(
    await appel('POST', '/auth/inscription/', {
      corps: { nom_complet, telephone, email, mot_de_passe },
    }),
  );
  ecrireSession({ access: donnees.access, refresh: donnees.refresh, utilisateur: donnees.utilisateur });
  return donnees.utilisateur;
}

// Les données utiles hors connexion, chargées juste après la connexion
export async function prechauffer() {
  const session = lireSession();
  if (!session) return;
  const communs = ['/moi/', '/notifications/'];
  const chemins =
    session.utilisateur.role === 'proprietaire'
      ? [
          ...communs,
          '/proprio/tableau/',
          '/proprio/baux/',
          '/proprio/locataires/',
          '/proprio/logements/',
          '/releves/?etat=a_valider',
          '/releves/?etat=valides',
          '/paiements/?etat=a_verifier',
        ]
      : [...communs, '/bail/', '/charges/', '/releves/contexte/', '/factures/', '/paiements/?etat=confirmes'];
  await Promise.allSettled(chemins.map(get));
  if (session.utilisateur.role === 'proprietaire') {
    const baux = (await lireCache('/proprio/baux/'))?.donnees || [];
    await Promise.allSettled(baux.map((b) => get(`/proprio/baux/${b.id}/`)));
  } else {
    // les dernières factures et quittances, pour ouvrir leur détail sans réseau
    const factures = (await lireCache('/factures/'))?.donnees || [];
    const payes = (await lireCache('/paiements/?etat=confirmes'))?.donnees || [];
    await Promise.allSettled([
      ...factures.slice(0, 6).map((f) => get(`/factures/${f.id}/`)),
      ...payes.slice(0, 6).map((p) => get(`/paiements/${p.id}/`)),
    ]);
  }
}

export async function deconnexion() {
  ecrireSession(null);
  await db.vider('cache');
}
