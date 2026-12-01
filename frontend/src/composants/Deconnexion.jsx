import { useState } from 'react';
import { useAuth } from '../contexte.jsx';
import { Bouton, Feuille } from './ui.jsx';

export function BoutonDeconnexion({ variante = 'secondaire', children = 'Se déconnecter', ...reste }) {
  const { relevesEnAttente, seDeconnecter } = useAuth();
  const [ouvert, setOuvert] = useState(false);
  const [enAttente, setEnAttente] = useState(0);

  async function demander() {
    setEnAttente(await relevesEnAttente());
    setOuvert(true);
  }

  return (
    <>
      <Bouton variante={variante} onClick={demander} {...reste}>
        {children}
      </Bouton>
      {ouvert && (
        <Feuille titre="Se déconnecter ?" onFermer={() => setOuvert(false)}>
          <p className="discret">
            {enAttente > 0
              ? `${enAttente} relevé${enAttente > 1 ? 's ne sont' : " n'est"} pas encore envoyé${enAttente > 1 ? 's' : ''}. Ils partiront à votre prochaine connexion, avec du réseau.`
              : 'Les données gardées sur ce téléphone pour le mode hors connexion seront effacées.'}
          </p>
          <Bouton variante="danger" onClick={seDeconnecter}>Se déconnecter</Bouton>
          <Bouton variante="secondaire" onClick={() => setOuvert(false)}>Rester connecté</Bouton>
        </Feuille>
      )}
    </>
  );
}
