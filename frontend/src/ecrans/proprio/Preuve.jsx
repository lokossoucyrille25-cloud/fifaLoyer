import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCoche, IcTelecharger } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, Feuille, ImageProtegee, LigneInfo, Pastille } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { enregistrer, obtenirPdf } from '../../lib/fichiers.js';
import { afficherTel, fcfa, jourMoisAnnee, majuscule, moisAnnee } from '../../lib/format.js';

// Ce que dit l'opérateur (ou le numéro bénéficiaire en transfert direct)
function Operateur({ p }) {
  if (p.mode === 'direct') {
    return (
      <div className="carte-alerte" role="status">
        <strong>Transfert direct attendu sur {p.numero_destinataire_affiche || 'votre numéro'}</strong>
        <div>
          Vérifiez sur votre téléphone (SMS {p.operateur_libelle}) que vous avez bien reçu {fcfa(p.montant)} FCFA avant
          de confirmer.
        </div>
      </div>
    );
  }
  if (p.prestataire_statut === 'confirme') {
    return (
      <div className="carte-verte carte" role="status">
        <strong>{p.operateur_libelle} confirme le paiement</strong>
        <span style={{ fontSize: 13 }}>
          {fcfa(p.montant)} FCFA · réf. {p.prestataire_reference || p.reference}
          {p.prestataire_recu_le && ` · ${jourMoisAnnee(p.prestataire_recu_le)}`}
        </span>
      </div>
    );
  }
  if (p.prestataire_statut === 'ecart') {
    return (
      <div className="carte-rouge" role="alert">
        <strong>Montant différent annoncé par l'opérateur</strong>
        <span>Ne confirmez pas avant d'avoir contacté votre locataire : le montant reçu n'est pas celui de la facture.</span>
      </div>
    );
  }
  if (p.prestataire_statut === 'echoue') {
    return <div className="carte-rouge" role="alert"><strong>L'opérateur indique que le paiement a échoué</strong></div>;
  }
  return (
    <div className="carte-alerte" role="status">
      L'opérateur n'a pas encore confirmé ce paiement. Vous pourrez le valider dès que sa confirmation arrive.
    </div>
  );
}

function Corps({ p }) {
  const [resultat, setResultat] = useState(null);
  const [refus, setRefus] = useState(false);
  const [motif, setMotif] = useState('');
  const [secours, setSecours] = useState(false);
  const [noteSecours, setNoteSecours] = useState('');

  if (resultat) {
    return (
      <>
        <div className="confirmation">
          <div className={`rond-coche${resultat.rond ? ` ${resultat.rond}` : ''}`}><IcCoche taille={30} /></div>
          <h2 style={{ fontSize: 20 }}>{resultat.titre}</h2>
          <p className="discret">{resultat.texte}</p>
        </div>
        <Bouton to="/proprio">Retour aux loyers</Bouton>
      </>
    );
  }

  async function confirmer() {
    await post(`/paiements/${p.id}/confirmer/`);
    setResultat({ titre: 'Paiement confirmé', texte: 'Le locataire est prévenu et reçoit sa quittance.' });
  }

  async function validerSecours() {
    await post(`/paiements/${p.id}/valider-manuellement/`, { note: noteSecours.trim() });
    setSecours(false);
    setResultat({
      titre: 'Paiement débloqué et confirmé',
      texte: 'La quittance a été générée et le locataire est notifié.',
    });
  }

  async function refuser() {
    await post(`/paiements/${p.id}/refuser/`, { motif: motif.trim() });
    setRefus(false);
    setResultat({ titre: 'Capture refusée', texte: 'Le locataire peut renvoyer une autre capture.', rond: 'ambre' });
  }

  const aVerifier = p.statut === 'preuve_soumise';
  const peutDebloquer =
    p.statut === 'initie' || (aVerifier && p.mode !== 'direct' && p.prestataire_statut !== 'confirme');
  return (
    <>
      <Carte>
        <div className="entre">
          <span className="etiquette">{majuscule(moisAnnee(p.mois))}</span>
          <Pastille statut={p.statut === 'confirme' ? 'paye' : aVerifier ? 'en_verification' : 'a_payer'} />
        </div>
        <div className="montant moyen">{fcfa(p.montant)} <small>FCFA</small></div>
        <LigneInfo libelle="Locataire" valeur={p.locataire.nom_complet} />
        <LigneInfo libelle="Logement" valeur={p.logement.court} />
        <LigneInfo libelle={p.operateur_libelle} valeur={afficherTel(p.numero_mobile)} />
        {p.numero_destinataire_affiche && (
          <LigneInfo libelle="Reçu sur" valeur={p.numero_destinataire_affiche} />
        )}
        <LigneInfo libelle="Référence" valeur={p.reference} />
        {p.note && <LigneInfo libelle="Note" valeur={p.note} />}
      </Carte>

      <Operateur p={p} />

      {p.preuve_url ? (
        <>
          <h2 className="titre-section">Capture du locataire</h2>
          <ImageProtegee chemin={p.preuve_url} alt={`Capture d'écran de ${p.locataire.nom_complet}`} />
        </>
      ) : (
        !aVerifier && p.statut !== 'confirme' && <p className="discret">Le locataire n'a pas encore envoyé de capture.</p>
      )}

      {aVerifier && (
        <>
          <Bouton
            onClick={confirmer}
            desactive={p.mode !== 'direct' && p.prestataire_statut !== 'confirme'}
          >
            Confirmer le paiement
          </Bouton>
          <Bouton variante="secondaire" onClick={() => setRefus(true)}>Refuser la capture</Bouton>
        </>
      )}

      {peutDebloquer && (
        <Bouton variante="ambre" onClick={() => setSecours(true)}>
          Débloquer / Valider manuellement
        </Bouton>
      )}

      {p.statut === 'confirme' && (
        <Bouton variante="secondaire" onClick={async () => enregistrer(await obtenirPdf(p.id), `quittance-${p.facture_numero}.pdf`)}>
          <IcTelecharger taille={20} />
          Télécharger la quittance
        </Bouton>
      )}

      {secours && (
        <Feuille titre="Validation de secours" onFermer={() => setSecours(false)}>
          <p className="discret">
            Si le webhook opérateur n'est pas arrivé mais que vous confirmez avoir bien reçu {fcfa(p.montant)} FCFA
            (Mobile Money ou espèces), vous pouvez débloquer et valider ce paiement immédiatement.
          </p>
          <label className="champ">
            <span>Note interne (facultatif)</span>
            <textarea
              className="zone-texte"
              rows={2}
              placeholder="Ex : SMS reçu manuellement / payé en espèces"
              value={noteSecours}
              onChange={(e) => setNoteSecours(e.target.value)}
            />
          </label>
          <Bouton onClick={validerSecours}>Confirmer et débloquer</Bouton>
          <Bouton variante="secondaire" onClick={() => setSecours(false)}>Annuler</Bouton>
        </Feuille>
      )}

      {refus && (
        <Feuille titre="Refuser la capture" onFermer={() => setRefus(false)}>
          <label className="champ">
            <span>Motif (facultatif)</span>
            <textarea
              className="zone-texte"
              rows={3}
              placeholder="Ex : la capture ne montre pas le montant."
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
            />
          </label>
          <Bouton variante="danger" onClick={refuser}>Refuser la capture</Bouton>
          <Bouton variante="secondaire" onClick={() => setRefus(false)}>Annuler</Bouton>
        </Feuille>
      )}
    </>
  );
}

export default function Preuve() {
  const { id } = useParams();
  const etat = useDonnees(`/paiements/${id}/`);
  return (
    <Ecran titre="Paiement à vérifier" retour="/proprio">
      <Etat etat={etat}>{(p) => <Corps p={p} />}</Etat>
    </Ecran>
  );
}
