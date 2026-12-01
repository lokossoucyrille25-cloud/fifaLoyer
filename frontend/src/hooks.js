import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ErreurReseau, etatReseau, get, lireCache } from './lib/api.js';
import { entrees, suivreFile } from './lib/sync.js';

export function useReseau() {
  return useSyncExternalStore(etatReseau.suivre, etatReseau.lire);
}

// Affiche tout de suite ce qui est gardé sur le téléphone, puis met à jour depuis le serveur.
export function useDonnees(chemin, { intervalle = 0 } = {}) {
  const [etat, setEtat] = useState({ donnees: null, chargement: true, erreur: null, horsLigne: false });
  const courant = useRef(chemin);

  const rafraichir = useCallback(async () => {
    if (!chemin) return null;
    try {
      const donnees = await get(chemin);
      if (courant.current !== chemin) return null;
      setEtat({ donnees, chargement: false, erreur: null, horsLigne: false });
      return donnees;
    } catch (erreur) {
      if (courant.current !== chemin) return null;
      if (erreur instanceof ErreurReseau) {
        setEtat((s) => ({ ...s, chargement: false, horsLigne: true }));
      } else {
        setEtat((s) => ({ ...s, chargement: false, erreur: erreur.message, statut: erreur.statut }));
      }
      return null;
    }
  }, [chemin]);

  useEffect(() => {
    courant.current = chemin;
    let fini = false;
    if (!chemin) {
      setEtat({ donnees: null, chargement: false, erreur: null, horsLigne: false });
      return undefined;
    }
    setEtat({ donnees: null, chargement: true, erreur: null, horsLigne: false });
    lireCache(chemin).then((cache) => {
      if (fini || !cache) return;
      setEtat((s) => (s.donnees ? s : { ...s, donnees: cache.donnees, chargement: false }));
    });
    rafraichir();
    const minuteur = intervalle ? setInterval(rafraichir, intervalle) : null;
    window.addEventListener('online', rafraichir);
    return () => {
      fini = true;
      if (minuteur) clearInterval(minuteur);
      window.removeEventListener('online', rafraichir);
    };
  }, [chemin, intervalle, rafraichir]);

  return { ...etat, recharger: rafraichir };
}

// Les relevés saisis sur ce téléphone (envoyés ou pas encore)
export function useFileReleves() {
  const [liste, setListe] = useState([]);
  useEffect(() => {
    let vivant = true;
    const charger = () => entrees().then((l) => vivant && setListe(l));
    charger();
    const arreter = suivreFile(charger);
    return () => {
      vivant = false;
      arreter();
    };
  }, []);
  return liste;
}
