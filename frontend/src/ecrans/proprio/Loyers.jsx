import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCloche, IcDroite, IcGauche, IcSuivant } from '../../composants/icones.jsx';
import { Avatar, Bouton, Carte, Etat, Pastille, Vide } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { decalerMois, fcfa, majuscule, moisAnnee, moisCourantIso } from '../../lib/format.js';

function Action({ ligne, recharger }) {
  const { action, facture_id: id, paiement_id: paiement } = ligne;
  if (action === 'publier') {
    return (
      <Bouton
        variante="petit neutre"
        onClick={async () => {
          await post(`/factures/${id}/publier/`);
          await recharger();
        }}
      >
        Publier
      </Bouton>
    );
  }
  if (action === 'verifier') return <Bouton variante="petit alerte" to={`/proprio/paiements/${paiement}`}>Vérifier</Bouton>;
  if (action === 'relancer') return <Bouton variante="petit rouge" to={`/proprio/factures/${id}/relance`}>Relancer</Bouton>;
  if (action === 'paye') return <Bouton variante="petit neutre" to={`/proprio/paiements/${paiement}`}>Voir</Bouton>;
  return <Bouton variante="petit neutre" to={`/proprio/factures/${id}/relance`}>Relancer</Bouton>;
}

function Tableau({ t, recharger }) {
  const part = t.attendu ? Math.round((t.encaisse / t.attendu) * 100) : 0;
  const premierAVerifier = t.lignes.find((l) => l.action === 'verifier');

  return (
    <>
      <Carte className="carte-verte">
        <span style={{ fontSize: 13, fontWeight: 700 }}>Encaissé ce mois-ci</span>
        <div className="montant">{fcfa(t.encaisse)} <small>FCFA</small></div>
        <div className="progression" role="img" aria-label={`${part} % encaissé`}><div style={{ width: `${part}%` }} /></div>
        <div style={{ fontSize: 13, fontWeight: 500 }}>
          sur {fcfa(t.attendu)} FCFA attendus · {t.nb_payes} loyer{t.nb_payes > 1 ? 's' : ''} payé{t.nb_payes > 1 ? 's' : ''} sur {t.nb_factures}
        </div>
      </Carte>

      {t.a_verifier > 0 && premierAVerifier && (
        <Link to={`/proprio/paiements/${premierAVerifier.paiement_id}`} className="lien-carte ambre">
          <span className="plein">{t.a_verifier} paiement{t.a_verifier > 1 ? 's' : ''} à vérifier</span>
          <IcSuivant taille={18} />
        </Link>
      )}
      {t.releves_a_valider > 0 && (
        <Link to="/proprio/releves" className="lien-carte ambre">
          <span className="plein">{t.releves_a_valider} relevé{t.releves_a_valider > 1 ? 's' : ''} à valider</span>
          <IcSuivant taille={18} />
        </Link>
      )}
      {t.incidents_ouverts > 0 && (
        <Link to="/proprio/incidents" className="lien-carte ambre">
          <span className="plein">{t.incidents_ouverts} panne{t.incidents_ouverts > 1 ? 's' : ''} ou travaux en cours</span>
          <IcSuivant taille={18} />
        </Link>
      )}

      <div className="onglets">
        <Link to="/proprio/bilan" className="chip">Bilan annuel &amp; CSV</Link>
        <Link to="/proprio/charges-communes" className="chip">Charges communes</Link>
        <Link to="/proprio/incidents" className="chip">
          Pannes{t.incidents_ouverts > 0 ? ` (${t.incidents_ouverts})` : ''}
        </Link>
      </div>

      <h2 className="titre-section">Loyers du mois</h2>
      {t.lignes.length === 0 && (
        <>
          <Vide titre="Aucune facture pour ce mois" texte="Elles apparaissent dès qu'un locataire a un bail actif." />
          <div className="actions-ligne">
            <Bouton to="/proprio/logements/nouveau">Ajouter un logement</Bouton>
            <Bouton variante="secondaire" to="/proprio/locataires/nouveau">Ajouter un locataire</Bouton>
          </div>
        </>
      )}
      {t.lignes.length > 0 && (
        <div className="grille-items large">
          {t.lignes.map((l) => (
            <div key={l.facture_id} className="ligne-loyer">
              <Link to={`/proprio/factures/${l.facture_id}`} className="ligne-loyer-lien">
                <Avatar texte={l.initiales} />
                <div className="plein">
                  <strong>{l.locataire}</strong>
                  <span className="petit">{l.logement} · {fcfa(l.total)} FCFA</span>
                  {l.jours_de_retard > 0 && l.action !== 'paye' && (
                    <span className="petit" style={{ color: 'var(--rouge-texte)', fontWeight: 600 }}>
                      {l.jours_de_retard} jour{l.jours_de_retard > 1 ? 's' : ''} de retard
                    </span>
                  )}
                </div>
              </Link>
              <div className="droite">
                <Pastille statut={!l.publiee ? 'brouillon' : l.statut === 'payee' ? 'paye' : l.statut} />
                <Action ligne={l} recharger={recharger} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export default function Loyers() {
  const courant = moisCourantIso();
  const [mois, setMois] = useState(courant);
  const moi = useDonnees('/moi/');
  // le mois en cours est gardé sur le téléphone (sans paramètre), les autres demandent du réseau
  const etat = useDonnees(mois === courant ? '/proprio/tableau/' : `/proprio/tableau/?mois=${mois.slice(0, 7)}`);

  const cloche = (
    <Link to="/proprio/profil/notifications" className="bouton-rond" aria-label="Notifications">
      <IcCloche taille={20} />
      {moi.donnees?.non_lues > 0 && <span className="pastille-nombre">{moi.donnees.non_lues}</span>}
    </Link>
  );

  return (
    <Ecran titre="Loyers" sousTitre="Votre suivi du mois" nav="proprio" actionEntete={cloche}>
      <div className="navigation-mois">
        <button type="button" className="bouton-rond" aria-label="Mois précédent" onClick={() => setMois(decalerMois(mois, -1))}>
          <IcGauche taille={20} />
        </button>
        <strong>{majuscule(moisAnnee(mois))}</strong>
        <button
          type="button"
          className="bouton-rond"
          aria-label="Mois suivant"
          disabled={mois >= courant}
          onClick={() => setMois(decalerMois(mois, 1))}
          style={mois >= courant ? { opacity: 0.4 } : undefined}
        >
          <IcDroite taille={20} />
        </button>
      </div>
      <Etat etat={etat}>{(t) => <Tableau t={t} recharger={etat.recharger} />}</Etat>
    </Ecran>
  );
}
