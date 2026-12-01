import { Ecran } from '../../composants/Ecran.jsx';
import { IcTelecharger } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, ImageProtegee, LigneInfo, Vide } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { enregistrer, obtenirPdfDocument } from '../../lib/fichiers.js';
import { fcfa, jourMoisAnnee, nombre } from '../../lib/format.js';

export default function Bail() {
  const etat = useDonnees('/bail/');
  const etatsLieux = useDonnees('/bail/etats-lieux/');

  return (
    <Ecran titre="Mon bail" retour="/profil" aide>
      {etat.statut === 404 ? (
        <Vide titre="Aucun bail actif" texte="Votre propriétaire ne vous a pas encore attribué de logement." />
      ) : (
        <Etat etat={etat}>
        {(b) => (
          <>
            <Carte className="compacte">
              <h2>Logement</h2>
              <LigneInfo libelle="Logement" valeur={b.logement.nom} />
              <LigneInfo libelle="Ville" valeur={b.logement.ville} />
              <LigneInfo libelle="Début du bail" valeur={jourMoisAnnee(b.date_debut)} />
              {b.date_fin && <LigneInfo libelle="Date de fin" valeur={jourMoisAnnee(b.date_fin)} />}
            </Carte>
            <Carte className="compacte">
              <h2>Ce que vous payez</h2>
              <LigneInfo libelle="Loyer mensuel" valeur={`${fcfa(b.loyer)} FCFA`} />
              <LigneInfo libelle="Dépôt de garantie (caution)" valeur={`${fcfa(b.caution || 0)} FCFA`} />
              <LigneInfo libelle="Électricité" valeur={`${nombre(b.prix_kwh)} FCFA / kWh`} />
              <LigneInfo libelle="Eau" valeur={`${nombre(b.prix_m3)} FCFA / m³`} />
              <LigneInfo libelle="Autres charges" valeur={`${fcfa(b.autres_charges)} FCFA`} />
            </Carte>
            {(!b.actif || (b.caution_retenue || 0) > 0) && (
              <Carte className="compacte">
                <h2>Décompte de caution</h2>
                <LigneInfo libelle="Caution versée" valeur={`${fcfa(b.caution || 0)} FCFA`} />
                <LigneInfo libelle="Retenue appliquée" valeur={`${fcfa(b.caution_retenue || 0)} FCFA`} ton={b.caution_retenue > 0 ? 'rouge' : undefined} />
                {b.motif_retenue && <span className="discret">Motif : {b.motif_retenue}</span>}
                <hr className="sep" />
                {b.complement_caution_du > 0 ? (
                  <LigneInfo libelle="Complément dû" valeur={`${fcfa(b.complement_caution_du)} FCFA`} fort />
                ) : (
                  <LigneInfo libelle="Net à restituer" valeur={`${fcfa(b.caution_a_restituer || 0)} FCFA`} fort />
                )}
              </Carte>
            )}
            <Carte className="compacte">
              <h2>Échéance et retard</h2>
              <LigneInfo libelle="À payer avant le" valeur={`${b.jour_echeance} de chaque mois`} />
              <LigneInfo libelle="Délai de grâce" valeur={b.delai_grace ? `${b.delai_grace} jour${b.delai_grace > 1 ? 's' : ''}` : 'Aucun'} />
              <LigneInfo libelle="Pénalité" valeur={b.penalite_par_jour ? `${fcfa(b.penalite_par_jour)} FCFA par jour` : 'Aucune'} />
              {b.penalite_par_jour > 0 && (
                <LigneInfo libelle="Plafond de pénalité" valeur={b.plafond_penalite ? `${fcfa(b.plafond_penalite)} FCFA` : 'Aucun'} />
              )}
            </Carte>
            <Bouton
              variante="secondaire"
              onClick={async () =>
                enregistrer(
                  await obtenirPdfDocument(`contrat-${b.id}`, '/bail/contrat/', 'le contrat de bail'),
                  `contrat-${b.logement.code}.pdf`,
                )
              }
            >
              <IcTelecharger taille={20} />
              Télécharger le contrat (PDF)
            </Bouton>

            {etatsLieux.donnees?.length > 0 && (
              <>
                <h2 className="titre-section">États des lieux</h2>
                {etatsLieux.donnees.map((edl) => (
                  <Carte key={edl.id} className="compacte">
                    <div className="entre">
                      <strong>{edl.type_libelle}</strong>
                      <span className="petit">{jourMoisAnnee(edl.date)}</span>
                    </div>
                    {edl.observations && <span className="discret">{edl.observations}</span>}
                    {edl.photos?.map((ph) => (
                      <div key={ph.id} className="colonne">
                        <ImageProtegee chemin={ph.url} alt={ph.legende || `Photo ${edl.type_libelle}`} />
                        {ph.legende && <span className="petit">{ph.legende}</span>}
                      </div>
                    ))}
                  </Carte>
                ))}
              </>
            )}

            <p className="petit centre">Ces conditions sont fixées par votre propriétaire.</p>
          </>
        )}
        </Etat>
      )}
    </Ecran>
  );
}
