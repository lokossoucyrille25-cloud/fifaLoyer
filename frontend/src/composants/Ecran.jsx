import { Link, NavLink, useLocation } from 'react-router-dom';
import { useReseau } from '../hooks.js';
import { IcAide, IcAppareil, IcEclair, IcFacture, IcGroupe, IcMaison, IcProfil, IcRetour } from './icones.jsx';

const ONGLETS = {
  locataire: [
    { vers: '/', libelle: 'Accueil', Icone: IcMaison, actif: (c) => c === '/' },
    { vers: '/charges', libelle: 'Charges', Icone: IcEclair, actif: (c) => c.startsWith('/charges') || c.startsWith('/releve') },
    { vers: '/factures', libelle: 'Factures', Icone: IcFacture, actif: (c) => c.startsWith('/factures') },
    { vers: '/profil', libelle: 'Profil', Icone: IcProfil, actif: (c) => c.startsWith('/profil') },
  ],
  proprio: [
    { vers: '/proprio', libelle: 'Loyers', Icone: IcMaison, actif: (c) => c === '/proprio' || c.startsWith('/proprio/factures') || c.startsWith('/proprio/paiements') },
    { vers: '/proprio/locataires', libelle: 'Locataires', Icone: IcGroupe, actif: (c) => c.startsWith('/proprio/locataires') || c.startsWith('/proprio/logements') || c.startsWith('/proprio/baux') },
    { vers: '/proprio/releves', libelle: 'Relevés', Icone: IcAppareil, actif: (c) => c.startsWith('/proprio/releves') },
    { vers: '/proprio/profil', libelle: 'Profil', Icone: IcProfil, actif: (c) => c.startsWith('/proprio/profil') || c.startsWith('/proprio/quittance') },
  ],
};

const BASE_ASSETS = import.meta.env.BASE_URL || '/app/';

function NavBas({ type }) {
  const { pathname } = useLocation();
  return (
    <nav className="nav" aria-label="Navigation principale">
      <div className="nav-marque">
        <img src={`${BASE_ASSETS}icones/icone-192.png`} alt="" className="logo-nav" />
        <div className="nav-marque-texte">
          <strong>fifaLoyer</strong>
          <span>{type === 'proprio' ? 'Espace propriétaire' : 'Espace locataire'}</span>
        </div>
      </div>
      <div className="nav-liens">
        {ONGLETS[type].map(({ vers, libelle, Icone, actif }) => (
          <NavLink key={vers} to={vers} className={actif(pathname) ? 'actif' : ''} end>
            <Icone />
            <span>{libelle}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

// Structure commune : en-tête (compact avec retour, ou grand), contenu qui défile,
// barre d'action en bas, navigation (barre en bas sur mobile, panneau latéral sur desktop),
// et le bouton d'aide du locataire.
export function Ecran({ titre, sousTitre, retour, nav, pied, aide, actionEntete, sansEntete, children }) {
  const enLigne = useReseau();
  return (
    <div className={`ecran${nav ? ' avec-nav' : ''}`}>
      {!enLigne && (
        <div className="bandeau-hors-ligne" role="status">
          Hors connexion : vous pouvez continuer, tout sera envoyé au retour du réseau.
        </div>
      )}
      {!sansEntete &&
        (retour ? (
          <header className="entete">
            <div className="entete-interieur">
              <Link to={retour} className="retour" aria-label="Retour">
                <IcRetour />
              </Link>
              <h1>{titre}</h1>
            </div>
          </header>
        ) : (
          <header className="entete-grand">
            <div className="entete-interieur entre">
              <div>
                <h1>{titre}</h1>
                {sousTitre && <p>{sousTitre}</p>}
              </div>
              {actionEntete}
            </div>
          </header>
        ))}
      <div className={`zone${aide ? ' avec-aide' : ''}`}>
        <main className="contenu">
          <div className="contenu-interieur">{children}</div>
        </main>
        {aide && (
          <Link to="/aide" className="fab" aria-label="Aide : écrire à mon propriétaire">
            <IcAide taille={24} />
            <span className="fab-texte">Aide</span>
          </Link>
        )}
      </div>
      {pied && (
        <div className="pied">
          <div className="pied-interieur">{pied}</div>
        </div>
      )}
      {nav && <NavBas type={nav} />}
    </div>
  );
}
