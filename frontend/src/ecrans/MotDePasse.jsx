import { useState } from 'react';
import { Ecran } from '../composants/Ecran.jsx';
import { IcCoche } from '../composants/icones.jsx';
import { Bouton, Carte, Champ } from '../composants/ui.jsx';
import { useAuth } from '../contexte.jsx';
import { useReseau } from '../hooks.js';
import { post } from '../lib/api.js';

export default function MotDePasse() {
  const { utilisateur } = useAuth();
  const enLigne = useReseau();
  const estProprio = utilisateur?.role === 'proprietaire';
  const retour = estProprio ? '/proprio/profil' : '/profil';

  const [ancien, setAncien] = useState('');
  const [nouveau, setNouveau] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [erreurs, setErreurs] = useState({});
  const [modifie, setModifie] = useState(false);

  async function enregistrer() {
    const nouvelles = {};
    if (!ancien) nouvelles.ancien = 'Saisissez votre mot de passe actuel.';
    if (nouveau.length < 6) nouvelles.nouveau = 'Le nouveau mot de passe doit avoir au moins 6 caractères.';
    if (confirmation !== nouveau) nouvelles.confirmation = 'Les deux mots de passe doivent être identiques.';
    setErreurs(nouvelles);
    if (Object.keys(nouvelles).length) return;

    await post('/auth/mot-de-passe/', { ancien, nouveau });
    setModifie(true);
  }

  if (modifie) {
    return (
      <Ecran titre="Mot de passe" retour={retour} aide={!estProprio}>
        <div className="confirmation">
          <div className="rond-coche"><IcCoche taille={30} /></div>
          <h2 style={{ fontSize: 20 }}>Mot de passe modifié</h2>
          <p className="discret">Votre nouveau mot de passe est actif dès maintenant.</p>
        </div>
        <Bouton to={retour}>Retour au profil</Bouton>
      </Ecran>
    );
  }

  return (
    <Ecran
      titre="Changer mon mot de passe"
      retour={retour}
      aide={!estProprio}
      pied={
        <Bouton onClick={enregistrer} desactive={!enLigne || !ancien || !nouveau || !confirmation}>
          Enregistrer le mot de passe
        </Bouton>
      }
    >
      <Carte>
        <Champ
          libelle="Mot de passe actuel"
          type="password"
          autoComplete="current-password"
          value={ancien}
          onChange={(e) => setAncien(e.target.value)}
          erreur={erreurs.ancien}
        />
        <Champ
          libelle="Nouveau mot de passe"
          type="password"
          autoComplete="new-password"
          value={nouveau}
          onChange={(e) => setNouveau(e.target.value)}
          erreur={erreurs.nouveau}
          aide="6 caractères minimum."
        />
        <Champ
          libelle="Confirmer le nouveau mot de passe"
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          erreur={erreurs.confirmation}
        />
      </Carte>
    </Ecran>
  );
}
