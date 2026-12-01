import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './contexte.jsx';
import Connexion from './ecrans/Connexion.jsx';
import Inscription from './ecrans/Inscription.jsx';
import MotDePasse from './ecrans/MotDePasse.jsx';
import Accueil from './ecrans/locataire/Accueil.jsx';
import Aide from './ecrans/locataire/Aide.jsx';
import Bail from './ecrans/locataire/Bail.jsx';
import Charges from './ecrans/locataire/Charges.jsx';
import FactureDetail from './ecrans/locataire/FactureDetail.jsx';
import Factures from './ecrans/locataire/Factures.jsx';
import Historique from './ecrans/locataire/Historique.jsx';
import IncidentsLocataire from './ecrans/locataire/Incidents.jsx';
import Infos from './ecrans/locataire/Infos.jsx';
import Moyens from './ecrans/locataire/Moyens.jsx';
import PaiementSuivi from './ecrans/locataire/PaiementSuivi.jsx';
import Payer from './ecrans/locataire/Payer.jsx';
import Profil from './ecrans/locataire/Profil.jsx';
import Quittance from './ecrans/locataire/Quittance.jsx';
import Rappels from './ecrans/locataire/Rappels.jsx';
import Releve, { ReleveEnvoye } from './ecrans/locataire/Releve.jsx';
import ReleveConflit from './ecrans/locataire/ReleveConflit.jsx';
import BilanProprio from './ecrans/proprio/Bilan.jsx';
import ChargesCommunes from './ecrans/proprio/ChargesCommunes.jsx';
import EtatsLieux from './ecrans/proprio/EtatsLieux.jsx';
import FactureDetailProprio from './ecrans/proprio/FactureDetail.jsx';
import IncidentDetail from './ecrans/proprio/IncidentDetail.jsx';
import IncidentsProprio from './ecrans/proprio/Incidents.jsx';
import Locataires from './ecrans/proprio/Locataires.jsx';
import LogementDetail from './ecrans/proprio/LogementDetail.jsx';
import Loyers from './ecrans/proprio/Loyers.jsx';
import MoyensReception from './ecrans/proprio/MoyensReception.jsx';
import NouveauBail from './ecrans/proprio/NouveauBail.jsx';
import NouveauLocataire from './ecrans/proprio/NouveauLocataire.jsx';
import NouveauLogement from './ecrans/proprio/NouveauLogement.jsx';
import NouveauReleveProprio from './ecrans/proprio/NouveauReleve.jsx';
import Preuve from './ecrans/proprio/Preuve.jsx';
import ProfilProprio from './ecrans/proprio/Profil.jsx';
import Relance from './ecrans/proprio/Relance.jsx';
import ReleveDetail from './ecrans/proprio/ReleveDetail.jsx';
import Releves from './ecrans/proprio/Releves.jsx';
import Tarifs from './ecrans/proprio/Tarifs.jsx';

// Les liens des notifications envoyées par le serveur pointent vers ces chemins
const ECRANS_LOCATAIRE = [
  ['/', Accueil],
  ['/charges', Charges],
  ['/releve', Releve],
  ['/releve/envoye/:uuid', ReleveEnvoye],
  ['/releves/:id/conflit', ReleveConflit],
  ['/factures', Factures],
  ['/factures/:id', FactureDetail],
  ['/payer/:factureId', Payer],
  ['/paiement/:id', PaiementSuivi],
  ['/quittance/:paiementId', Quittance],
  ['/profil', Profil],
  ['/profil/infos', Infos],
  ['/profil/mot-de-passe', MotDePasse],
  ['/profil/bail', Bail],
  ['/incidents', IncidentsLocataire],
  ['/profil/historique', Historique],
  ['/profil/rappels', Rappels],
  ['/profil/moyens', Moyens],
  ['/aide', Aide],
];

const ECRANS_PROPRIO = [
  ['/proprio', Loyers],
  ['/proprio/locataires', Locataires],
  ['/proprio/locataires/nouveau', NouveauLocataire],
  ['/proprio/locataires/:id', Tarifs],
  ['/proprio/baux/:id/etats-lieux', EtatsLieux],
  ['/proprio/logements/nouveau', NouveauLogement],
  ['/proprio/logements/:id', LogementDetail],
  ['/proprio/baux/nouveau', NouveauBail],
  ['/proprio/releves', Releves],
  ['/proprio/releves/nouveau', NouveauReleveProprio],
  ['/proprio/releves/:id', ReleveDetail],
  ['/proprio/paiements/:id', Preuve],
  ['/proprio/factures/:id', FactureDetailProprio],
  ['/proprio/factures/:id/relance', Relance],
  ['/proprio/incidents', IncidentsProprio],
  ['/proprio/incidents/:id', IncidentDetail],
  ['/proprio/charges-communes', ChargesCommunes],
  ['/proprio/bilan', BilanProprio],
  ['/proprio/profil', ProfilProprio],
  ['/proprio/profil/infos', Infos],
  ['/proprio/profil/mot-de-passe', MotDePasse],
  ['/proprio/profil/paiements', MoyensReception],
  ['/proprio/profil/historique', Historique],
  ['/proprio/profil/notifications', Rappels],
  ['/proprio/quittance/:paiementId', Quittance],
];

const accueilDe = (utilisateur) => (utilisateur.role === 'proprietaire' ? '/proprio' : '/');

function Prive({ role, children }) {
  const { utilisateur } = useAuth();
  if (!utilisateur) return <Navigate to="/connexion" replace />;
  if (utilisateur.role !== role) return <Navigate to={accueilDe(utilisateur)} replace />;
  return children;
}

export default function Application() {
  const { utilisateur } = useAuth();
  const routes = (liste, role) =>
    liste.map(([chemin, Ecran]) => (
      <Route
        key={chemin}
        path={chemin}
        element={
          <Prive role={role}>
            <Ecran />
          </Prive>
        }
      />
    ));

  return (
    <Routes>
      <Route path="/connexion" element={<Connexion />} />
      <Route path="/inscription" element={<Inscription />} />
      {routes(ECRANS_LOCATAIRE, 'locataire')}
      {routes(ECRANS_PROPRIO, 'proprietaire')}
      <Route path="*" element={<Navigate to={utilisateur ? accueilDe(utilisateur) : '/connexion'} replace />} />
    </Routes>
  );
}
