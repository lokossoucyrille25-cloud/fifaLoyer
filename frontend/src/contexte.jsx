import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { connexion, deconnexion, ecrireSession, inscription, lireSession, prechauffer, surSession } from './lib/api.js';
import { demarrerSynchronisation, nombreEnAttente } from './lib/sync.js';

const ContexteAuth = createContext(null);
const ContexteToast = createContext(() => {});

export const useAuth = () => useContext(ContexteAuth);
export const useToast = () => useContext(ContexteToast);

export function Fournisseurs({ children }) {
  const [session, setSession] = useState(lireSession);
  const [toast, setToast] = useState(null);
  const minuteur = useRef();

  useEffect(() => surSession(setSession), []);

  useEffect(() => {
    if (!session) return;
    demarrerSynchronisation();
    if (navigator.onLine) prechauffer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.utilisateur?.id]);

  const afficher = useCallback((texte, ton = 'info') => {
    clearTimeout(minuteur.current);
    setToast({ texte, ton, id: Date.now() });
    minuteur.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const auth = useMemo(
    () => ({
      utilisateur: session?.utilisateur ?? null,
      seConnecter: (telephone, motDePasse) => connexion(telephone, motDePasse),
      sInscrire: (donnees) => inscription(donnees),
      // des relevés non envoyés seraient perdus : l'écran demande confirmation avant
      relevesEnAttente: nombreEnAttente,
      seDeconnecter: () => deconnexion(),
      mettreAJour: (utilisateur) => {
        const actuelle = lireSession();
        if (actuelle) ecrireSession({ ...actuelle, utilisateur: { ...actuelle.utilisateur, ...utilisateur } });
      },
    }),
    [session],
  );

  return (
    <ContexteAuth.Provider value={auth}>
      <ContexteToast.Provider value={afficher}>
        {children}
        {toast && (
          <div key={toast.id} className={`toast ${toast.ton}`} role="status">
            {toast.texte}
          </div>
        )}
      </ContexteToast.Provider>
    </ContexteAuth.Provider>
  );
}
