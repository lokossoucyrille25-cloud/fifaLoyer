import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcTelecharger } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, Feuille, LigneInfo, Pastille } from '../../composants/ui.jsx';
import { useToast } from '../../contexte.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { enregistrer, obtenirPdfDocument } from '../../lib/fichiers.js';
import { fcfa, jourMoisAnnee, majuscule, moisAnnee, nombre } from '../../lib/format.js';
import { MOYENS_HORS_LIGNE } from '../../lib/statuts.js';

function Actions({ f, recharger }) {
  const afficher = useToast();
  const enLigne = useReseau();
  const p = f.paiement;
  const [horsLigne, setHorsLigne] = useState(false);
  const [operateur, setOperateur] = useState('especes');
  const [note, setNote] = useState('');

  if (!f.publiee) {
    return (
      <>
        <Bouton
          desactive={!enLigne}
          onClick={async () => {
            await post(`/factures/${f.id}/publier/`);
            afficher('Facture publiée');
            await recharger();
          }}
        >
          Publier la facture
        </Bouton>
        <Bouton variante="secondaire" to={`/proprio/releves/nouveau?bail=${f.bail_id}`}>
          Saisir un relevé
        </Bouton>
      </>
    );
  }
  if (f.statut === 'payee' && p) {
    return <Bouton to={`/proprio/paiements/${p.id}`}>Voir le paiement et la quittance</Bouton>;
  }
  if (f.statut === 'en_verification' && p) {
    return <Bouton variante="ambre" to={`/proprio/paiements/${p.id}`}>Vérifier la capture de paiement</Bouton>;
  }

  async function validerHorsLigne() {
    await post(`/factures/${f.id}/enregistrer-paiement/`, { operateur, note: note.trim() });
    setHorsLigne(false);
    setNote('');
    afficher('Paiement enregistré — quittance générée');
    await recharger();
  }

  return (
    <>
      <Bouton to={`/proprio/factures/${f.id}/relance`}>Relancer le locataire</Bouton>
      {p ? (
        <Bouton variante="ambre" to={`/proprio/paiements/${p.id}`}>
          {p.statut === 'initie' ? 'Voir / Débloquer le paiement' : 'Voir le paiement en cours'}
        </Bouton>
      ) : (
        <Bouton variante="secondaire" desactive={!enLigne} onClick={() => setHorsLigne(true)}>
          Enregistrer un paiement (espèces / virement)
        </Bouton>
      )}

      {horsLigne && (
        <Feuille titre="Enregistrer un règlement reçu" onFermer={() => setHorsLigne(false)}>
          <p className="discret">
            Utilisez cette option si {f.locataire.nom_complet} vous a réglé en espèces, par virement ou en direct hors application ({fcfa(f.total)} FCFA).
          </p>
          <label className="champ">
            <span>Moyen de paiement reçu</span>
            <select value={operateur} onChange={(e) => setOperateur(e.target.value)}>
              {MOYENS_HORS_LIGNE.map((m) => (
                <option key={m.id} value={m.id}>{m.nom}</option>
              ))}
            </select>
          </label>
          <label className="champ">
            <span>Note ou référence (facultatif)</span>
            <textarea
              className="zone-texte"
              rows={2}
              placeholder="Ex : Reçu en main propre, virement BOA..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <Bouton onClick={validerHorsLigne}>Confirmer et générer la quittance</Bouton>
          <Bouton variante="secondaire" onClick={() => setHorsLigne(false)}>Annuler</Bouton>
        </Feuille>
      )}
    </>
  );
}

function Detail({ f }) {
  const statut = !f.publiee ? 'brouillon' : f.statut === 'payee' ? 'paye' : f.statut;
  return (
    <>
      <Carte className="carte-verte">
        <div className="entre">
          <span style={{ fontSize: 13, fontWeight: 700 }}>{f.numero}</span>
          <Pastille statut={statut} />
        </div>
        <div>
          <div className="montant">{fcfa(f.total)} <small>FCFA</small></div>
          <div style={{ fontSize: 13, fontWeight: 500, marginTop: 2 }}>
            {f.statut === 'payee'
              ? `Payée le ${jourMoisAnnee(f.payee_le)}`
              : `À régler avant le ${jourMoisAnnee(f.date_echeance)}`}
            {f.jours_de_retard > 0 && f.statut !== 'payee' && ` · ${f.jours_de_retard} j de retard`}
          </div>
        </div>
      </Carte>

      {!f.publiee && (
        <div className="carte-alerte" role="status">
          Brouillon non publié : votre locataire ne voit pas encore cette facture. Elle se publie automatiquement dès
          que les relevés d'électricité et d'eau du mois sont validés.
        </div>
      )}

      <Carte className="compacte">
        <h2>Locataire</h2>
        <LigneInfo libelle="Nom" valeur={f.locataire.nom_complet} />
        <LigneInfo libelle="Téléphone" valeur={f.locataire.telephone_affiche} />
        <LigneInfo libelle="Logement" valeur={f.logement.nom} />
      </Carte>

      <Carte className="compacte">
        <h2>Détail de la facture</h2>
        <LigneInfo libelle="Loyer" valeur={`${fcfa(f.loyer)} FCFA`} />
        <LigneInfo
          libelle={`Électricité (${nombre(f.conso_elec)} kWh)`}
          valeur={`${fcfa(f.electricite)} FCFA`}
        />
        <LigneInfo libelle={`Eau (${nombre(f.conso_eau)} m³)`} valeur={`${fcfa(f.eau)} FCFA`} />
        <LigneInfo libelle="Autres charges" valeur={`${fcfa(f.autres)} FCFA`} />
        {f.charges_communes > 0 && (
          <LigneInfo libelle="Charges communes" valeur={`${fcfa(f.charges_communes)} FCFA`} />
        )}
        {f.penalite > 0 && (
          <LigneInfo libelle="Pénalité de retard" valeur={`${fcfa(f.penalite)} FCFA`} ton="rouge" />
        )}
        <hr className="sep" />
        <LigneInfo libelle="Total" valeur={`${fcfa(f.total)} FCFA`} fort />
      </Carte>

      <Bouton
        variante="secondaire"
        onClick={async () =>
          enregistrer(
            await obtenirPdfDocument(`facture-${f.id}`, `/factures/${f.id}/pdf/`, 'la facture'),
            `facture-${f.numero}.pdf`,
          )
        }
      >
        <IcTelecharger taille={20} />
        Télécharger la facture (PDF)
      </Bouton>

      <Carte className="compacte">
        <h2>Tarifs appliqués</h2>
        <LigneInfo libelle="Électricité" valeur={`${nombre(f.conditions.prix_kwh)} FCFA / kWh`} />
        <LigneInfo libelle="Eau" valeur={`${nombre(f.conditions.prix_m3)} FCFA / m³`} />
        <Bouton variante="secondaire" to={`/proprio/locataires/${f.bail_id}`}>
          Modifier les tarifs du bail
        </Bouton>
      </Carte>
    </>
  );
}

export default function FactureDetailProprio() {
  const { id } = useParams();
  const etat = useDonnees(`/factures/${id}/`);
  const f = etat.donnees;

  return (
    <Ecran
      titre={f ? majuscule(moisAnnee(f.mois)) : 'Facture'}
      retour="/proprio"
      pied={f && <Actions f={f} recharger={etat.recharger} />}
    >
      <Etat etat={etat}>{(facture) => <Detail f={facture} />}</Etat>
    </Ecran>
  );
}
