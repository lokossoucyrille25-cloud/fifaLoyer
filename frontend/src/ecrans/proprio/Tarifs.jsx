import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcSuivant, IcTelecharger } from '../../composants/icones.jsx';
import { Bouton, Carte, Champ, Etat, Feuille, LigneInfo, Pastille } from '../../composants/ui.jsx';
import { useToast } from '../../contexte.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { patch, post } from '../../lib/api.js';
import { CHAMPS_BAIL, valeursInitialesBail, validerConditionsBail } from '../../lib/bail.js';
import { enregistrer, obtenirPdfDocument } from '../../lib/fichiers.js';
import { fcfa, jourMoisAnnee, majuscule, moisAnnee } from '../../lib/format.js';

function aujourdHuiIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function Formulaire({ bail, recharger }) {
  const afficher = useToast();
  const navigate = useNavigate();
  const enLigne = useReseau();
  const [valeurs, setValeurs] = useState(() => valeursInitialesBail(bail));
  const [erreurs, setErreurs] = useState({});
  const [cloture, setCloture] = useState(false);
  const [dateFin, setDateFin] = useState(aujourdHuiIso);
  const [cautionRetenue, setCautionRetenue] = useState('0');
  const [motifRetenue, setMotifRetenue] = useState('');
  const facturesBail = useDonnees(!bail.actif ? `/factures/?bail=${bail.id}` : null);

  async function sauvegarder() {
    const { corps, erreurs: nouvelles } = validerConditionsBail(valeurs);
    setErreurs(nouvelles);
    if (Object.keys(nouvelles).length) return;

    await patch(`/proprio/baux/${bail.id}/`, corps);
    afficher('Tarifs enregistrés');
    await recharger();
  }

  const retenueNum = Math.max(0, Number.parseInt(String(cautionRetenue || '0').replace(/\s/g, ''), 10) || 0);
  const cautionInitiale = bail.caution || 0;
  const aRestituer = Math.max(0, cautionInitiale - retenueNum);
  const complementDu = Math.max(0, retenueNum - cautionInitiale);

  async function cloturer() {
    await post(`/proprio/baux/${bail.id}/cloturer/`, {
      date_fin: dateFin,
      caution_retenue: retenueNum,
      motif_retenue: motifRetenue.trim(),
    });
    setCloture(false);
    afficher('Bail clôturé');
    navigate('/proprio/locataires?onglet=archives', { replace: true });
  }

  async function telechargerContrat() {
    enregistrer(
      await obtenirPdfDocument(`contrat-${bail.id}`, `/proprio/baux/${bail.id}/contrat/`, 'le contrat de bail'),
      `contrat-${bail.logement.code}.pdf`,
    );
  }

  return (
    <>
      <Carte className="compacte">
        <div className="entre">
          <h2>{bail.actif ? 'Bail actif' : 'Bail clôturé (archive)'}</h2>
          <Pastille libelle={bail.actif ? 'Actif' : 'Clôturé'} ton={bail.actif ? 'vert' : 'gris'} />
        </div>
        <LigneInfo libelle="Locataire" valeur={bail.locataire.nom_complet} />
        <LigneInfo libelle="Téléphone" valeur={bail.locataire.telephone_affiche} />
        <LigneInfo libelle="Logement" valeur={bail.logement.nom} />
        <LigneInfo libelle="Début du bail" valeur={jourMoisAnnee(bail.date_debut)} />
        {bail.date_fin && <LigneInfo libelle="Date de fin" valeur={jourMoisAnnee(bail.date_fin)} />}
        <div className="colonne">
          {bail.actif && (
            <Bouton variante="secondaire" to={`/proprio/releves/nouveau?bail=${bail.id}`}>
              Saisir un relevé de compteur
            </Bouton>
          )}
          <Bouton variante="secondaire" to={`/proprio/baux/${bail.id}/etats-lieux`}>
            États des lieux (entrée / sortie)
          </Bouton>
          <Bouton variante="secondaire" onClick={telechargerContrat}>
            <IcTelecharger taille={20} />
            Télécharger le contrat de bail (PDF)
          </Bouton>
        </div>
      </Carte>

      {!bail.actif ? (
        <>
          <Carte className="compacte">
            <h2>Décompte de caution</h2>
            <LigneInfo libelle="Caution versée" valeur={`${fcfa(bail.caution || 0)} FCFA`} />
            <LigneInfo
              libelle="Retenue appliquée"
              valeur={`${fcfa(bail.caution_retenue || 0)} FCFA`}
              ton={bail.caution_retenue > 0 ? 'rouge' : undefined}
            />
            {bail.motif_retenue && <span className="discret">Motif : {bail.motif_retenue}</span>}
            <hr className="sep" />
            {bail.complement_caution_du > 0 ? (
              <LigneInfo libelle="Complément dû par le locataire" valeur={`${fcfa(bail.complement_caution_du)} FCFA`} fort />
            ) : (
              <LigneInfo libelle="Net restitué au locataire" valeur={`${fcfa(bail.caution_a_restituer || 0)} FCFA`} fort />
            )}
          </Carte>

          <Carte className="compacte">
            <h2>Conditions du bail archivé</h2>
            <LigneInfo libelle="Loyer mensuel" valeur={`${fcfa(bail.loyer)} FCFA`} />
            <LigneInfo libelle="Électricité / Eau" valeur={`${bail.prix_kwh} / ${bail.prix_m3} FCFA`} />
            <LigneInfo libelle="Autres charges" valeur={`${fcfa(bail.autres_charges)} FCFA`} />
          </Carte>

          {facturesBail.donnees?.length > 0 && (
            <>
              <h2 className="titre-section">Historique des factures</h2>
              {facturesBail.donnees.map((f) => (
                <Link key={f.id} to={`/proprio/factures/${f.id}`} className="item-liste">
                  <span className="plein">
                    <strong>{majuscule(moisAnnee(f.mois))}</strong>
                    <span className="petit">{f.numero} · {fcfa(f.total)} FCFA</span>
                  </span>
                  <Pastille statut={f.statut === 'payee' ? 'paye' : f.statut} />
                  <IcSuivant taille={18} />
                </Link>
              ))}
            </>
          )}
        </>
      ) : (
        <>
          <Carte>
            <h2>Conditions de ce locataire</h2>
            <Champ
              libelle="Dépôt de garantie / Caution (FCFA)"
              aide="Somme versée à l'entrée et restituable à la sortie."
              inputMode="decimal"
              value={valeurs.caution ?? '0'}
              erreur={erreurs.caution}
              onChange={(e) => setValeurs((v) => ({ ...v, caution: e.target.value }))}
            />
            {CHAMPS_BAIL.map(([cle, libelle, aide]) => (
              <Champ
                key={cle}
                libelle={libelle}
                aide={aide}
                inputMode="decimal"
                value={valeurs[cle]}
                erreur={erreurs[cle]}
                onChange={(e) => setValeurs((v) => ({ ...v, [cle]: e.target.value }))}
              />
            ))}
          </Carte>
          <p className="petit">
            Le loyer, les charges et l'échéance changent pour la facture du mois tant qu'elle n'est pas publiée. Les prix
            du kWh et du m³ valent pour les relevés validés à partir de maintenant. Les pénalités de retard suivent
            toujours les conditions actuelles.
          </p>
          <Bouton onClick={sauvegarder} desactive={!enLigne}>Enregistrer les tarifs</Bouton>
          <Bouton variante="danger" onClick={() => setCloture(true)} desactive={!enLigne}>
            Clôturer le bail
          </Bouton>
        </>
      )}

      {cloture && (
        <Feuille titre="Clôturer ce bail ?" onFermer={() => setCloture(false)}>
          <p className="discret">
            Le logement {bail.logement.nom} deviendra libre pour un nouveau locataire. Les factures et quittances de{' '}
            {bail.locataire.nom_complet} restent archivées.
          </p>
          <Champ
            libelle="Date de fin / sortie"
            type="date"
            value={dateFin}
            onChange={(e) => setDateFin(e.target.value)}
          />
          <Champ
            libelle="Retenue sur caution (FCFA)"
            aide={`Caution enregistrée : ${fcfa(cautionInitiale)} FCFA`}
            inputMode="numeric"
            value={cautionRetenue}
            onChange={(e) => setCautionRetenue(e.target.value)}
          />
          <label className="champ">
            <span>Motif de la retenue (facultatif)</span>
            <textarea
              className="zone-texte"
              rows={2}
              placeholder="Ex : Réparation robinet, peinture ou impayés..."
              value={motifRetenue}
              onChange={(e) => setMotifRetenue(e.target.value)}
            />
          </label>
          <Carte className="carte-douce compacte">
            <LigneInfo libelle="Caution versée" valeur={`${fcfa(cautionInitiale)} FCFA`} />
            <LigneInfo libelle="Retenue" valeur={`${fcfa(retenueNum)} FCFA`} />
            {complementDu > 0 ? (
              <LigneInfo libelle="Complément dû par le locataire" valeur={`${fcfa(complementDu)} FCFA`} fort />
            ) : (
              <LigneInfo libelle="Net à restituer" valeur={`${fcfa(aRestituer)} FCFA`} fort />
            )}
          </Carte>
          <Bouton variante="danger" onClick={cloturer}>Confirmer la clôture</Bouton>
          <Bouton variante="secondaire" onClick={() => setCloture(false)}>Annuler</Bouton>
        </Feuille>
      )}
    </>
  );
}

export default function Tarifs() {
  const { id } = useParams();
  const etat = useDonnees(`/proprio/baux/${id}/`);
  return (
    <Ecran titre="Détails du bail" retour="/proprio/locataires">
      <Etat etat={etat}>{(bail) => <Formulaire key={bail.id} bail={bail} recharger={etat.recharger} />}</Etat>
    </Ecran>
  );
}
