import { Link } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { BoutonDeconnexion } from '../../composants/Deconnexion.jsx';
import { IcSuivant } from '../../composants/icones.jsx';
import { useAuth } from '../../contexte.jsx';
import { useDonnees } from '../../hooks.js';
import { initiales } from '../../lib/format.js';

export default function Profil() {
  const { utilisateur } = useAuth();
  const moi = useDonnees('/moi/');
  const logement = moi.donnees?.bail?.logement;
  const nonLues = moi.donnees?.non_lues || 0;

  const rubriques = [
    ['/profil/infos', 'Informations personnelles'],
    ['/profil/mot-de-passe', 'Changer mon mot de passe'],
    ['/profil/bail', 'Mon bail et mes tarifs'],
    ['/incidents', 'Signaler une panne / travaux'],
    ['/profil/historique', 'Historique des paiements'],
    ['/profil/rappels', 'Rappels et notifications', nonLues ? `${nonLues} non lue${nonLues > 1 ? 's' : ''}` : null],
    ['/profil/moyens', 'Moyen de paiement'],
  ];

  return (
    <Ecran titre="Mon profil" nav="locataire" aide>
      <div className="rangee" style={{ gap: 14 }}>
        <div className="avatar grand">{initiales(utilisateur.nom_complet)}</div>
        <div className="plein">
          <strong style={{ fontSize: 18 }}>{utilisateur.nom_complet}</strong>
          <div className="discret">{utilisateur.telephone_affiche}</div>
          {logement && <div className="discret">{logement.nom} · {logement.ville}</div>}
        </div>
      </div>

      <div className="grille-items">
        {rubriques.map(([vers, titre, info]) => (
          <Link key={vers} to={vers} className="item-liste">
            <span className="plein"><strong>{titre}</strong></span>
            {info && <span className="petit">{info}</span>}
            <IcSuivant taille={18} />
          </Link>
        ))}
      </div>

      <BoutonDeconnexion />
    </Ecran>
  );
}
