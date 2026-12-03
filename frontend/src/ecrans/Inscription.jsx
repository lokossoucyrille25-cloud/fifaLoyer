import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Bouton, Champ } from '../composants/ui.jsx';
import { useAuth } from '../contexte.jsx';
import { ErreurReseau } from '../lib/api.js';
import { normaliserTel } from '../lib/format.js';

export default function Inscription() {
  const { utilisateur, sInscrire } = useAuth();
  const navigate = useNavigate();
  const [nomComplet, setNomComplet] = useState('');
  const [telephone, setTelephone] = useState('');
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [erreurs, setErreurs] = useState({});
  const [erreurGlobale, setErreurGlobale] = useState('');
  const [attente, setAttente] = useState(false);

  if (utilisateur) return <Navigate to={utilisateur.role === 'proprietaire' ? '/proprio' : '/'} replace />;

  async function valider(evenement) {
    evenement?.preventDefault();
    if (attente) return;

    const nouvelles = {};
    const nom = nomComplet.trim();
    const chiffres = normaliserTel(telephone);
    if (nom.length < 2) nouvelles.nom = 'Saisissez votre nom complet.';
    if (chiffres.length !== 10) nouvelles.telephone = 'Saisissez un numéro valide à 10 chiffres (ex : 01 96 00 00 00).';
    if (motDePasse.length < 6) nouvelles.motDePasse = 'Le mot de passe doit avoir au moins 6 caractères.';
    if (confirmation !== motDePasse) nouvelles.confirmation = 'Les deux mots de passe doivent être identiques.';
    setErreurs(nouvelles);
    setErreurGlobale('');
    if (Object.keys(nouvelles).length) return;

    setAttente(true);
    try {
      await sInscrire({
        nom_complet: nom,
        telephone: chiffres,
        email: email.trim(),
        mot_de_passe: motDePasse,
      });
      navigate('/proprio', { replace: true });
    } catch (e) {
      setErreurGlobale(
        e instanceof ErreurReseau
          ? 'La création de compte demande du réseau. Réessayez quand vous êtes connecté.'
          : e.message,
      );
      setAttente(false);
    }
  }

  return (
    <div className="page-auth">
      <form className="connexion" onSubmit={valider}>
      <div className="logo">
        <img src={`${import.meta.env.BASE_URL || '/app/'}icones/icone-192.png`} alt="Logo fifaLoyer" className="logo-img" />
      </div>
      <div className="colonne" style={{ gap: 6 }}>
        <h1 className="grand-titre" style={{ marginTop: 0 }}>Créer un compte</h1>
        <p className="discret">Inscription réservée aux propriétaires pour gérer vos logements et locataires.</p>
      </div>
      <div className="colonne" style={{ gap: 14 }}>
        <Champ
          libelle="Nom complet"
          autoComplete="name"
          placeholder="Ex : Kossi Mensah"
          value={nomComplet}
          onChange={(e) => setNomComplet(e.target.value)}
          erreur={erreurs.nom}
        />
        <Champ
          libelle="Numéro de téléphone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="Ex : 01 96 00 00 00"
          value={telephone}
          onChange={(e) => setTelephone(e.target.value)}
          erreur={erreurs.telephone}
          aide="C'est votre identifiant de connexion."
        />
        <Champ
          libelle="E-mail (facultatif)"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="Ex : kossi@exemple.com"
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
      </div>
      {erreurGlobale && <div className="erreur-formulaire" role="alert">{erreurGlobale}</div>}
      <div className="colonne">
        <Bouton
          onClick={valider}
          enCours={attente}
          desactive={!nomComplet || !telephone || !motDePasse || !confirmation}
        >
          Créer mon compte propriétaire
        </Bouton>
        <Link to="/connexion" className="lien-vert lien-bouton">
          Déjà inscrit ? Se connecter
        </Link>
      </div>
    </form>
    </div>
  );
}
