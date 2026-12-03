import { Link } from 'react-router-dom';
import { ActionFacture } from '../../composants/ActionFacture.jsx';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCloche, IcEclair, IcGoutte, IcSuivant } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, LigneInfo, Pastille } from '../../composants/ui.jsx';
import { useDonnees, useFileReleves } from '../../hooks.js';
import { fcfa, jourMois, joursRestants, majuscule, moisCourantIso, nomMois } from '../../lib/format.js';

// La facture à mettre en avant : la plus ancienne qui reste à payer, sinon la dernière
function facturePrincipale(factures) {
  const impayee = [...factures].reverse().find((f) => f.statut !== 'payee');
  return impayee || factures[0] || null;
}

function Texte({ facture }) {
  if (facture.statut === 'payee') return `Payée le ${jourMois(facture.payee_le)}. Merci !`;
  if (facture.statut === 'en_verification') return 'Votre propriétaire vérifie votre paiement.';
  if (facture.statut === 'en_retard') {
    const pen = facture.penalite ? `, pénalité de ${fcfa(facture.penalite)} FCFA comprise` : '';
    return `En retard de ${facture.jours_de_retard} jour${facture.jours_de_retard > 1 ? 's' : ''}${pen}`;
  }
  const reste = joursRestants(facture.date_echeance);
  const quand = reste === 0 ? "aujourd'hui" : reste === 1 ? 'demain' : `dans ${reste} jours`;
  return `Loyer et charges, à régler avant le ${jourMois(facture.date_echeance)} (${quand})`;
}

export default function Accueil() {
  const moi = useDonnees('/moi/');
  const sansBail = Boolean(moi.donnees && !moi.donnees.bail);
  const factures = useDonnees('/factures/');
  const charges = useDonnees(sansBail ? null : '/charges/');
  const file = useFileReleves();
  const enAttente = file.filter((e) => e.statut === 'en_attente').length;

  const prenom = moi.donnees?.utilisateur.nom_complet.split(' ')[0];
  const logement = moi.donnees?.bail?.logement;
  const principale = factures.donnees ? facturePrincipale(factures.donnees) : null;
  const autres = (factures.donnees || []).filter((f) => f !== principale).slice(0, 2);
  const courant = charges.donnees?.serie.at(-1);
  const recus = new Set((charges.donnees?.releves || []).map((r) => r.type));
  const rappelReleves = charges.donnees && new Date().getDate() >= 25 && recus.size < 2;

  if (sansBail) {
    return (
      <Ecran sansEntete nav="locataire" aide={Boolean(moi.donnees.proprietaire)}>
        <div className="entre" style={{ alignItems: 'flex-start', paddingTop: 8 }}>
          <div className="rangee" style={{ alignItems: 'center', gap: 12 }}>
            <img src={`${import.meta.env.BASE_URL || '/app/'}icones/icone-192.png`} alt="fifaLoyer" className="logo-accueil" />
            <div>
              <p className="salut">Bonjour, {prenom || '…'}</p>
              <h1 className="grand-titre">Votre logement</h1>
            </div>
          </div>
          <Link to="/profil/rappels" className="bouton-rond" aria-label="Rappels et notifications">
            <IcCloche taille={20} />
            {moi.donnees?.non_lues > 0 && <span className="pastille-nombre">{moi.donnees.non_lues}</span>}
          </Link>
        </div>
        <Carte>
          <strong>Aucun logement attribué pour le moment</strong>
          <span className="discret">
            Votre compte est actif. Votre propriétaire doit encore vous attribuer un logement et un bail pour voir vos factures et relevés.
          </span>
        </Carte>
      </Ecran>
    );
  }

  return (
    <Ecran sansEntete nav="locataire" aide>
      <div className="entre" style={{ alignItems: 'flex-start', paddingTop: 8 }}>
        <div className="rangee" style={{ alignItems: 'center', gap: 12 }}>
          <img src={`${import.meta.env.BASE_URL || '/app/'}icones/icone-192.png`} alt="fifaLoyer" className="logo-accueil" />
          <div>
            <p className="salut">Bonjour, {prenom || '…'}</p>
            <h1 className="grand-titre">Votre logement</h1>
            <p className="discret" style={{ marginTop: 2 }}>
              {logement ? `${logement.nom} · ${logement.ville}` : ' '}
            </p>
          </div>
        </div>
        <Link to="/profil/rappels" className="bouton-rond" aria-label="Rappels et notifications">
          <IcCloche taille={20} />
          {moi.donnees?.non_lues > 0 && <span className="pastille-nombre">{moi.donnees.non_lues}</span>}
        </Link>
      </div>

      {enAttente > 0 && (
        <div className="carte-alerte" role="status">
          {enAttente} relevé{enAttente > 1 ? 's' : ''} en attente d'envoi. Il partira dès que le réseau revient.
        </div>
      )}

      <div className="grille-web hero-gauche">
        <div className="colonne" style={{ gap: 14 }}>
          <Etat etat={factures} squelettes={<div className="squelette" style={{ height: 190 }} />}>
            {() =>
              principale ? (
                <Carte className="carte-verte">
                  <div className="entre">
                    <span style={{ fontSize: 13, fontWeight: 700 }}>Loyer de {nomMois(principale.mois)}</span>
                    <Pastille statut={principale.statut} />
                  </div>
                  <div>
                    <div className="montant">
                      {fcfa(principale.total)} <small>FCFA</small>
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 500, marginTop: 2 }}>
                      <Texte facture={principale} />
                    </div>
                  </div>
                  <ActionFacture facture={principale} />
                </Carte>
              ) : (
                <Carte>
                  <strong>Pas encore de facture ce mois-ci</strong>
                  <span className="discret">
                    Votre facture apparaît dès que votre propriétaire a validé vos relevés d'électricité et d'eau.
                  </span>
                  <Bouton to="/releve">Saisir un relevé de compteur</Bouton>
                </Carte>
              )
            }
          </Etat>

          {rappelReleves && (
            <Link to="/releve" className="lien-carte ambre">
              <span className="plein">Pensez à saisir vos relevés de compteur</span>
              <IcSuivant taille={18} />
            </Link>
          )}
        </div>

        <div className="colonne" style={{ gap: 14 }}>
          <Carte className="compacte">
            <div className="entre">
              <h2>Charges de {nomMois(moisCourantIso())}</h2>
              <Link to="/charges" className="lien-vert">Voir le détail</Link>
            </div>
            {courant ? (
              <>
                <div className="rangee">
                  <span className="rond-icone"><IcEclair taille={18} /></span>
                  <span className="plein valeur-forte" style={{ fontWeight: 600, fontSize: 14 }}>Électricité</span>
                  <strong style={{ fontSize: 14 }}>{fcfa(courant.electricite)} FCFA</strong>
                </div>
                <div className="rangee">
                  <span className="rond-icone"><IcGoutte taille={18} /></span>
                  <span className="plein" style={{ fontWeight: 600, fontSize: 14 }}>Eau</span>
                  <strong style={{ fontSize: 14 }}>{fcfa(courant.eau)} FCFA</strong>
                </div>
                <LigneInfo libelle="Autres charges" valeur={`${fcfa(courant.autres)} FCFA`} />
                {(courant.charges_communes || 0) > 0 && (
                  <LigneInfo libelle="Charges communes" valeur={`${fcfa(courant.charges_communes)} FCFA`} />
                )}
              </>
            ) : (
              <div className="squelette" style={{ height: 96 }} />
            )}
          </Carte>

          <Bouton variante="secondaire" to="/incidents">
            Signaler une panne / un problème
          </Bouton>
        </div>
      </div>

      {autres.length > 0 && (
        <>
          <h2 className="titre-section">Dernières factures</h2>
          <div className="grille-items">
            {autres.map((f) => (
              <Link key={f.id} to={`/factures/${f.id}`} className="item-liste">
                <span className="plein">
                  <strong>{majuscule(nomMois(f.mois))} {f.mois.slice(0, 4)}</strong>
                  <span className="petit">{fcfa(f.total)} FCFA</span>
                </span>
                <Pastille statut={f.statut} />
              </Link>
            ))}
          </div>
        </>
      )}
    </Ecran>
  );
}
