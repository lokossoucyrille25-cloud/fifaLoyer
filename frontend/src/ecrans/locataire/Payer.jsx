import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { Bouton, Carte, Champ, Etat, LigneInfo } from '../../composants/ui.jsx';
import { useAuth } from '../../contexte.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { afficherTel, fcfa, moisAnnee, normaliserTel } from '../../lib/format.js';
import { ecrireMoyen, lireMoyen } from '../../lib/moyen.js';
import { OPERATEURS } from '../../lib/statuts.js';

function Formulaire({ facture, dispos }) {
  const navigate = useNavigate();
  const enLigne = useReseau();
  const { utilisateur } = useAuth();
  const moyen = lireMoyen();
  const disponibles = dispos ? OPERATEURS.filter((o) => dispos[o.id]) : OPERATEURS;
  const [operateur, setOperateur] = useState(moyen.operateur || disponibles[0]?.id || 'mtn');
  const [numero, setNumero] = useState(moyen.numero || afficherTel(utilisateur.telephone));
  const [erreur, setErreur] = useState('');

  const operateurActif = dispos && !dispos[operateur] ? (disponibles[0]?.id || '') : operateur;
  const aucunDisponible = Boolean(dispos && disponibles.length === 0);

  async function payer() {
    if (!operateurActif) {
      setErreur("Aucun opérateur Mobile Money n'est activé pour le moment.");
      return;
    }
    const chiffres = normaliserTel(numero);
    if (chiffres.length !== 10) {
      setErreur('Saisissez votre numéro Mobile Money, 10 chiffres (ex : 01 97 00 00 00).');
      return;
    }
    setErreur('');
    const paiement = await post(`/factures/${facture.id}/payer/`, {
      operateur: operateurActif,
      numero_mobile: chiffres,
    });
    ecrireMoyen({ operateur: operateurActif, numero: afficherTel(chiffres) });
    navigate(`/paiement/${paiement.id}`, { replace: true });
  }

  return (
    <Ecran
      titre="Payer mon loyer"
      retour={`/factures/${facture.id}`}
      pied={
        <>
          <Bouton onClick={payer} desactive={!enLigne || aucunDisponible}>
            Payer {fcfa(facture.total)} FCFA
          </Bouton>
          <p className="petit centre">
            {enLigne
              ? "Une demande de confirmation par code PIN arrive sur votre téléphone : vous saisirez votre code secret chez l'opérateur."
              : 'Le paiement demande une connexion. Réessayez quand le réseau est revenu.'}
          </p>
        </>
      }
    >
      <Carte>
        <div className="etiquette">Montant à payer</div>
        <div className="montant moyen">{fcfa(facture.total)} <small>FCFA</small></div>
        <LigneInfo libelle={`Loyer et charges de ${moisAnnee(facture.mois)}`} valeur={`${fcfa(facture.total - facture.penalite)} FCFA`} />
        {facture.penalite > 0 && <LigneInfo libelle="Pénalité de retard" valeur={`${fcfa(facture.penalite)} FCFA`} ton="rouge" />}
        <span className="petit">Le paiement se fait en une seule fois, pour le montant total de la facture.</span>
      </Carte>

      {aucunDisponible && (
        <div className="carte-alerte" role="alert">
          Aucun moyen Mobile Money n'est activé pour ce logement. Contactez votre propriétaire via le bouton d'aide.
        </div>
      )}

      <h2 className="titre-section">Opérateur</h2>
      <div className="colonne" role="radiogroup" aria-label="Opérateur Mobile Money">
        {OPERATEURS.map((o) => {
          const indisponible = Boolean(dispos && !dispos[o.id]);
          const actif = !indisponible && operateurActif === o.id;
          return (
            <label key={o.id} className={`choix${actif ? ' actif' : ''}${indisponible ? ' desactive' : ''}`}>
              <span className="plein">
                <span>{o.nom}</span>
                {indisponible && (
                  <span className="petit" style={{ display: 'block' }}>
                    Indisponible pour le moment
                  </span>
                )}
              </span>
              <input
                type="radio"
                name="operateur"
                checked={actif}
                disabled={indisponible}
                onChange={() => setOperateur(o.id)}
              />
            </label>
          );
        })}
      </div>

      <Champ
        libelle="Votre numéro Mobile Money"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={numero}
        onChange={(e) => setNumero(e.target.value)}
        erreur={erreur}
        aide="Le numéro qui recevra la demande de confirmation par code PIN."
      />
    </Ecran>
  );
}

export default function Payer() {
  const { factureId } = useParams();
  const etat = useDonnees(`/factures/${factureId}/`);
  const moi = useDonnees('/moi/');
  const f = etat.donnees;

  // un paiement est déjà en cours, ou la facture est réglée : inutile de repayer
  if (f?.statut === 'payee') return <Navigate to={`/factures/${f.id}`} replace />;
  if (f?.paiement && ['initie', 'preuve_soumise'].includes(f.paiement.statut)) {
    return <Navigate to={`/paiement/${f.paiement.id}`} replace />;
  }
  if (f) return <Formulaire facture={f} dispos={moi.donnees?.proprietaire?.operateurs_paiement} />;

  return (
    <Ecran titre="Payer mon loyer" retour="/factures">
      <Etat etat={etat} />
    </Ecran>
  );
}
