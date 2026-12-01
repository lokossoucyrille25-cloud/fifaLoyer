import { useState } from 'react';
import { Ecran } from '../../composants/Ecran.jsx';
import { Bouton, Carte, Champ } from '../../composants/ui.jsx';
import { useAuth, useToast } from '../../contexte.jsx';
import { useReseau } from '../../hooks.js';
import { patch } from '../../lib/api.js';
import { afficherTel, normaliserTel } from '../../lib/format.js';
import { OPERATEURS } from '../../lib/statuts.js';

export default function MoyensReception() {
  const { utilisateur, mettreAJour } = useAuth();
  const afficher = useToast();
  const enLigne = useReseau();
  const initiaux = utilisateur.comptes_paiement || {};

  const [valeurs, setValeurs] = useState(() =>
    Object.fromEntries(
      OPERATEURS.map((o) => [o.id, initiaux[o.id] ? afficherTel(initiaux[o.id]) : '']),
    ),
  );
  const [erreurs, setErreurs] = useState({});

  async function enregistrer() {
    const nouvelles = {};
    const corps = {};
    for (const o of OPERATEURS) {
      const brut = valeurs[o.id].trim();
      if (!brut) {
        corps[o.id] = '';
        continue;
      }
      const chiffres = normaliserTel(brut);
      if (chiffres.length !== 10) {
        nouvelles[o.id] = `Saisissez un numéro ${o.nom} complet à 10 chiffres (ex : 01 97 00 00 00).`;
        continue;
      }
      corps[o.id] = chiffres;
    }
    setErreurs(nouvelles);
    if (Object.keys(nouvelles).length) return;

    const reponse = await patch('/moi/', { comptes_paiement: corps });
    mettreAJour(reponse.utilisateur);
    setValeurs(
      Object.fromEntries(
        OPERATEURS.map((o) => [
          o.id,
          reponse.utilisateur.comptes_paiement?.[o.id]
            ? afficherTel(reponse.utilisateur.comptes_paiement[o.id])
            : '',
        ]),
      ),
    );
    afficher('Numéros de réception enregistrés');
  }

  return (
    <Ecran
      titre="Numéros de réception"
      retour="/proprio/profil"
      pied={<Bouton onClick={enregistrer} desactive={!enLigne}>Enregistrer</Bouton>}
    >
      <p className="discret">
        Ces numéros restent cachés aux locataires et servent à activer les opérateurs et recevoir les loyers. Laissez
        un opérateur vide pour le désactiver.
      </p>
      {!valeurs.moov.trim() && (
        <div className="carte-alerte" role="status">
          Moov Money est désactivé tant qu'un numéro complet à 10 chiffres n'est pas saisi.
        </div>
      )}
      <Carte>
        {OPERATEURS.map((o) => (
          <Champ
            key={o.id}
            libelle={o.nom}
            type="tel"
            inputMode="tel"
            placeholder="Ex : 01 97 00 00 00 (laisser vide pour désactiver)"
            value={valeurs[o.id]}
            erreur={erreurs[o.id]}
            onChange={(e) => setValeurs((v) => ({ ...v, [o.id]: e.target.value }))}
          />
        ))}
      </Carte>
    </Ecran>
  );
}
