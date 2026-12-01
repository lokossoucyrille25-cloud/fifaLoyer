import { useState } from 'react';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCoche } from '../../composants/icones.jsx';
import { Bouton, Carte, Champ, LigneInfo } from '../../composants/ui.jsx';
import { useReseau } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { normaliserTel } from '../../lib/format.js';

export default function NouveauLocataire() {
  const enLigne = useReseau();
  const [nomComplet, setNomComplet] = useState('');
  const [telephone, setTelephone] = useState('');
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [erreurs, setErreurs] = useState({});
  const [cree, setCree] = useState(null);

  async function enregistrer() {
    const nouvelles = {};
    const nom = nomComplet.trim();
    const chiffres = normaliserTel(telephone);
    if (nom.length < 2) nouvelles.nom = 'Saisissez le nom complet du locataire.';
    if (chiffres.length !== 10) nouvelles.telephone = 'Saisissez un numéro valide à 10 chiffres (ex : 01 97 00 00 00).';
    if (motDePasse.length < 6) nouvelles.motDePasse = 'Le mot de passe doit avoir au moins 6 caractères.';
    if (confirmation !== motDePasse) nouvelles.confirmation = 'Les deux mots de passe doivent être identiques.';
    setErreurs(nouvelles);
    if (Object.keys(nouvelles).length) return;

    const reponse = await post('/proprio/locataires/', {
      nom_complet: nom,
      telephone: chiffres,
      email: email.trim(),
      mot_de_passe: motDePasse,
    });
    setCree(reponse);
  }

  if (cree) {
    return (
      <Ecran titre="Locataire ajouté" retour="/proprio/locataires">
        <div className="confirmation">
          <div className="rond-coche"><IcCoche taille={30} /></div>
          <h2 style={{ fontSize: 20 }}>Compte locataire créé</h2>
          <p className="discret">
            Communiquez ce numéro et le mot de passe choisi à votre locataire pour qu'il se connecte.
          </p>
        </div>
        <Carte className="compacte">
          <LigneInfo libelle="Locataire" valeur={cree.nom_complet} />
          <LigneInfo libelle="Téléphone" valeur={cree.telephone_affiche} />
          {cree.email && <LigneInfo libelle="E-mail" valeur={cree.email} />}
        </Carte>
        <Bouton to={`/proprio/baux/nouveau?locataire=${cree.id}`}>Attribuer un logement et un bail</Bouton>
        <Bouton variante="secondaire" to="/proprio/locataires">Retour aux locataires</Bouton>
      </Ecran>
    );
  }

  return (
    <Ecran
      titre="Ajouter un locataire"
      retour="/proprio/locataires"
      pied={
        <Bouton
          onClick={enregistrer}
          desactive={!enLigne || !nomComplet || !telephone || !motDePasse || !confirmation}
        >
          Créer le locataire
        </Bouton>
      }
    >
      <p className="discret">
        Créez le compte de votre locataire. Vous pourrez ensuite lui attribuer un logement et ses tarifs.
      </p>
      <Carte>
        <Champ
          libelle="Nom complet"
          placeholder="Ex : Mariam Adjovi"
          value={nomComplet}
          onChange={(e) => setNomComplet(e.target.value)}
          erreur={erreurs.nom}
        />
        <Champ
          libelle="Numéro de téléphone"
          type="tel"
          inputMode="tel"
          placeholder="Ex : 01 97 12 34 56"
          value={telephone}
          onChange={(e) => setTelephone(e.target.value)}
          erreur={erreurs.telephone}
          aide="Ce numéro servira d'identifiant de connexion au locataire."
        />
        <Champ
          libelle="E-mail (facultatif)"
          type="email"
          inputMode="email"
          placeholder="Ex : mariam@exemple.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Champ
          libelle="Mot de passe"
          type="password"
          autoComplete="new-password"
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
          erreur={erreurs.motDePasse}
          aide="6 caractères minimum."
        />
        <Champ
          libelle="Confirmer le mot de passe"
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
