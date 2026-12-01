import { useState } from 'react';
import { Ecran } from '../../composants/Ecran.jsx';
import { Bouton, Carte, Champ } from '../../composants/ui.jsx';
import { useAuth, useToast } from '../../contexte.jsx';
import { useReseau } from '../../hooks.js';
import { patch } from '../../lib/api.js';

export default function Infos() {
  const { utilisateur, mettreAJour } = useAuth();
  const afficher = useToast();
  const enLigne = useReseau();
  const estProprio = utilisateur.role === 'proprietaire';
  const [nom, setNom] = useState(utilisateur.nom_complet);
  const [email, setEmail] = useState(utilisateur.email || '');
  const [erreurs, setErreurs] = useState({});

  async function enregistrer() {
    if (nom.trim().length < 2) {
      setErreurs({ nom: 'Saisissez votre nom complet.' });
      return;
    }
    setErreurs({});
    const reponse = await patch('/moi/', { nom_complet: nom.trim(), email: email.trim() });
    mettreAJour(reponse.utilisateur);
    afficher('Informations enregistrées');
  }

  return (
    <Ecran
      titre="Informations personnelles"
      retour={estProprio ? '/proprio/profil' : '/profil'}
      pied={<Bouton onClick={enregistrer} desactive={!enLigne}>Enregistrer</Bouton>}
    >
      <Carte>
        <Champ libelle="Nom complet" value={nom} onChange={(e) => setNom(e.target.value)} erreur={erreurs.nom} autoComplete="name" />
        <Champ
          libelle="E-mail (facultatif)"
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erreur={erreurs.email}
          aide="Pour recevoir vos rappels par e-mail, si vous activez cette option."
          autoComplete="email"
        />
        <Champ
          libelle="Numéro de téléphone"
          value={utilisateur.telephone_affiche}
          disabled
          aide={
            estProprio
              ? "C'est votre identifiant de connexion."
              : "C'est votre identifiant de connexion. Pour le changer, contactez votre propriétaire."
          }
        />
      </Carte>
    </Ecran>
  );
}
