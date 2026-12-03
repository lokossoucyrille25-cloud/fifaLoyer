import { useParams } from 'react-router-dom';
import { ActionFacture } from '../../composants/ActionFacture.jsx';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcTelecharger } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, LigneInfo, Pastille } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { enregistrer, obtenirPdfDocument } from '../../lib/fichiers.js';
import { fcfa, jourMois, jourMoisAnnee, majuscule, moisAnnee, nombre } from '../../lib/format.js';

function Avis({ facture }) {
  const c = facture.conditions;
  if (facture.statut === 'payee' || facture.statut === 'en_verification' || !c.penalite_par_jour) return null;

  const plafond = c.plafond_penalite ? `, dans la limite de ${fcfa(c.plafond_penalite)} FCFA` : '';
  if (facture.statut === 'en_retard' && facture.penalite > 0) {
    return (
      <div className="carte-rouge" role="alert">
        <strong>Pénalité de retard : {fcfa(facture.penalite)} FCFA</strong>
        <span>
          {facture.jours_de_retard} jour{facture.jours_de_retard > 1 ? 's' : ''} de retard. {fcfa(c.penalite_par_jour)} FCFA
          s'ajoutent chaque jour{plafond}.
        </span>
      </div>
    );
  }
  if (facture.statut === 'en_retard') {
    return (
      <div className="carte-alerte" role="status">
        Vous êtes dans le délai de grâce jusqu'au {jourMois(facture.dernier_jour_sans_penalite)}. Ensuite,{' '}
        {fcfa(c.penalite_par_jour)} FCFA s'ajoutent chaque jour.
      </div>
    );
  }
  return (
    <p className="discret">
      Une pénalité de {fcfa(c.penalite_par_jour)} FCFA par jour s'applique après le{' '}
      {jourMois(facture.dernier_jour_sans_penalite)}.
    </p>
  );
}

function Detail({ facture }) {
  return (
    <>
      <div className="grille-web hero-gauche">
        <div className="colonne" style={{ gap: 14 }}>
          <Carte className="carte-verte">
            <div className="entre">
              <span style={{ fontSize: 13, fontWeight: 700 }}>{facture.numero}</span>
              <Pastille statut={facture.statut} />
            </div>
            <div>
              <div className="montant">{fcfa(facture.total)} <small>FCFA</small></div>
              <div style={{ fontSize: 13, fontWeight: 500, marginTop: 2 }}>
                {facture.statut === 'payee'
                  ? `Payée le ${jourMoisAnnee(facture.payee_le)}`
                  : `À régler avant le ${jourMoisAnnee(facture.date_echeance)}`}
              </div>
            </div>
          </Carte>
          <Avis facture={facture} />
        </div>

        <Carte className="compacte">
          <h2>Détail</h2>
          <LigneInfo libelle="Loyer" valeur={`${fcfa(facture.loyer)} FCFA`} />
          <LigneInfo
            libelle={`Électricité (${nombre(facture.conso_elec)} kWh)`}
            valeur={`${fcfa(facture.electricite)} FCFA`}
          />
          <LigneInfo libelle={`Eau (${nombre(facture.conso_eau)} m³)`} valeur={`${fcfa(facture.eau)} FCFA`} />
          <LigneInfo libelle="Autres charges" valeur={`${fcfa(facture.autres)} FCFA`} />
          {facture.charges_communes > 0 && (
            <LigneInfo libelle="Charges communes" valeur={`${fcfa(facture.charges_communes)} FCFA`} />
          )}
          {facture.penalite > 0 && (
            <LigneInfo libelle="Pénalité de retard" valeur={`${fcfa(facture.penalite)} FCFA`} ton="rouge" />
          )}
          <hr className="sep" />
          <LigneInfo libelle="Total" valeur={`${fcfa(facture.total)} FCFA`} fort />
        </Carte>
      </div>

      <div className="grille-web hero-gauche">
        <Carte className="compacte">
          <h2>Tarifs appliqués</h2>
          <LigneInfo libelle="Électricité" valeur={`${nombre(facture.conditions.prix_kwh)} FCFA / kWh`} />
          <LigneInfo libelle="Eau" valeur={`${nombre(facture.conditions.prix_m3)} FCFA / m³`} />
          <span className="petit">Fixés par votre propriétaire.</span>
        </Carte>

        <Bouton
          variante="secondaire"
          onClick={async () =>
            enregistrer(
              await obtenirPdfDocument(`facture-${facture.id}`, `/factures/${facture.id}/pdf/`, 'la facture'),
              `facture-${facture.numero}.pdf`,
            )
          }
        >
          <IcTelecharger taille={20} />
          Télécharger la facture (PDF)
        </Bouton>
      </div>
    </>
  );
}

export default function FactureDetail() {
  const { id } = useParams();
  const etat = useDonnees(`/factures/${id}/`);
  const facture = etat.donnees;

  return (
    <Ecran
      titre={facture ? majuscule(moisAnnee(facture.mois)) : 'Facture'}
      retour="/factures"
      aide
      pied={facture && <ActionFacture facture={facture} variante="primaire" />}
    >
      <Etat etat={etat}>{(f) => <Detail facture={f} />}</Etat>
    </Ecran>
  );
}
