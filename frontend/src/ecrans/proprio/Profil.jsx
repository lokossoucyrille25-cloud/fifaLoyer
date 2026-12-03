import { Link } from 'react-router-dom';
import { BoutonDeconnexion } from '../../composants/Deconnexion.jsx';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcSuivant } from '../../composants/icones.jsx';
import { useAuth } from '../../contexte.jsx';
import { useDonnees } from '../../hooks.js';
import { initiales } from '../../lib/format.js';

export default function ProfilProprio() {
  const { utilisateur } = useAuth();
  const moi = useDonnees('/moi/');
  const nbLogements = moi.donnees?.nb_logements;
  const nonLues = moi.donnees?.non_lues || 0;

  const rubriques = [
    ['/proprio/profil/infos', 'Informations personnelles'],
    ['/proprio/profil/mot-de-passe', 'Changer mon mot de passe'],
    ['/proprio/profil/paiements', 'Numéros de réception Mobile Money'],
    ['/proprio/bilan', 'Tableau de bord annuel & Export CSV'],
    ['/proprio/charges-communes', 'Répartition des charges communes'],
    ['/proprio/incidents', 'Signalements de pannes / travaux'],
    ['/proprio/locataires?onglet=archives', 'Archives des anciens baux'],
    ['/proprio/profil/historique', 'Historique des encaissements'],
    ['/proprio/profil/notifications', 'Notifications', nonLues ? `${nonLues} non lue${nonLues > 1 ? 's' : ''}` : null],
  ];

  return (
    <Ecran titre="Mon profil" nav="proprio">
      <div className="rangee" style={{ gap: 14 }}>
        <div className="avatar grand">{initiales(utilisateur.nom_complet)}</div>
        <div className="plein">
          <strong style={{ fontSize: 18 }}>{utilisateur.nom_complet}</strong>
          <div className="discret">{utilisateur.telephone_affiche}</div>
          {nbLogements !== undefined && (
            <div className="discret">
              {nbLogements} logement{nbLogements > 1 ? 's' : ''}
            </div>
          )}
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
