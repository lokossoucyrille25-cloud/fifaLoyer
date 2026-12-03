import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Bouton, Champ } from '../composants/ui.jsx';
import { useAuth } from '../contexte.jsx';
import { ErreurReseau } from '../lib/api.js';

export default function Connexion() {
  const { utilisateur, seConnecter } = useAuth();
  const navigate = useNavigate();
  const [telephone, setTelephone] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState('');
  const [attente, setAttente] = useState(false);

  if (utilisateur) return <Navigate to={utilisateur.role === 'proprietaire' ? '/proprio' : '/'} replace />;

  async function valider(evenement) {
    evenement?.preventDefault();
    if (attente) return;
    setErreur('');
    setAttente(true);
    try {
      const u = await seConnecter(telephone, motDePasse);
      navigate(u.role === 'proprietaire' ? '/proprio' : '/', { replace: true });
    } catch (e) {
      setErreur(
        e instanceof ErreurReseau
          ? 'La première connexion demande du réseau. Réessayez quand vous êtes connecté.'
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
        <h1 className="grand-titre" style={{ marginTop: 0 }}>Bienvenue</h1>
        <p className="discret">Connectez-vous pour gérer votre loyer et vos charges.</p>
      </div>
      <div className="colonne" style={{ gap: 14 }}>
        <Champ
          libelle="Numéro de téléphone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="Ex : 01 97 00 00 00"
          value={telephone}
          onChange={(e) => setTelephone(e.target.value)}
        />
        <Champ
          libelle="Mot de passe"
          type="password"
          autoComplete="current-password"
          value={motDePasse}
          onChange={(e) => setMotDePasse(e.target.value)}
        />
      </div>
      {erreur && <div className="erreur-formulaire" role="alert">{erreur}</div>}
      <div className="colonne">
        <Bouton onClick={valider} enCours={attente} desactive={!telephone || !motDePasse}>
          Se connecter
        </Bouton>
        <Bouton variante="secondaire" to="/inscription">
          Créer un compte propriétaire
        </Bouton>
        <p className="petit centre">Une fois connecté, l'application reste utilisable sans réseau.</p>
      </div>
    </form>
    </div>
  );
}
