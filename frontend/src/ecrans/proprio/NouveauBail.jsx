import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCoche } from '../../composants/icones.jsx';
import { Bouton, Carte, Champ, Etat, LigneInfo } from '../../composants/ui.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { CHAMPS_BAIL, valeursInitialesBail, validerConditionsBail } from '../../lib/bail.js';

function aujourdHuiIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function Formulaire({ logementsLibres, locatairesLibres, logementInitial, locataireInitial }) {
  const enLigne = useReseau();
  const [logementId, setLogementId] = useState(
    () => (logementsLibres.some((l) => String(l.id) === logementInitial) ? logementInitial : String(logementsLibres[0]?.id ?? '')),
  );
  const [locataireId, setLocataireId] = useState(
    () => (locatairesLibres.some((t) => String(t.id) === locataireInitial) ? locataireInitial : String(locatairesLibres[0]?.id ?? '')),
  );
  const [dateDebut, setDateDebut] = useState(aujourdHuiIso);
  const [valeurs, setValeurs] = useState(() => valeursInitialesBail());
  const [erreurs, setErreurs] = useState({});
  const [cree, setCree] = useState(null);

  if (cree) {
    return (
      <>
        <div className="confirmation">
          <div className="rond-coche"><IcCoche taille={30} /></div>
          <h2 style={{ fontSize: 20 }}>Bail attribué</h2>
          <p className="discret">Votre locataire peut maintenant voir son bail et saisir ses relevés.</p>
        </div>
        <Carte className="compacte">
          <LigneInfo libelle="Locataire" valeur={cree.locataire.nom_complet} />
          <LigneInfo libelle="Logement" valeur={cree.logement.nom} />
        </Carte>
        <Bouton to="/proprio">Voir les loyers du mois</Bouton>
        <Bouton variante="secondaire" to="/proprio/locataires">Retour aux locataires</Bouton>
      </>
    );
  }

  if (!logementsLibres.length || !locatairesLibres.length) {
    return (
      <>
        {!logementsLibres.length && (
          <Carte>
            <strong>Aucun logement libre</strong>
            <span className="discret">
              Créez d'abord un logement disponible avant d'attribuer un bail.
            </span>
            <Bouton to="/proprio/logements/nouveau">Ajouter un logement</Bouton>
          </Carte>
        )}
        {!locatairesLibres.length && (
          <Carte>
            <strong>Aucun locataire sans bail</strong>
            <span className="discret">
              Ajoutez un locataire pour pouvoir lui attribuer un logement.
            </span>
            <Bouton to="/proprio/locataires/nouveau">Ajouter un locataire</Bouton>
          </Carte>
        )}
      </>
    );
  }

  async function enregistrer() {
    const { corps, erreurs: nouvelles } = validerConditionsBail(valeurs, { loyerObligatoire: true });
    if (!logementId) nouvelles.logement = 'Choisissez un logement.';
    if (!locataireId) nouvelles.locataire = 'Choisissez un locataire.';
    if (!dateDebut) nouvelles.date_debut = 'Saisissez la date de début.';
    setErreurs(nouvelles);
    if (Object.keys(nouvelles).length) return;

    const reponse = await post('/proprio/baux/', {
      logement: Number(logementId),
      locataire: Number(locataireId),
      date_debut: dateDebut,
      ...corps,
    });
    setCree(reponse);
  }

  return (
    <>
      <Carte>
        <label className="champ">
          <span>Logement libre</span>
          <select value={logementId} onChange={(e) => setLogementId(e.target.value)} aria-invalid={erreurs.logement ? 'true' : undefined}>
            {logementsLibres.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nom} ({l.code})
              </option>
            ))}
          </select>
          {erreurs.logement && <small className="erreur">{erreurs.logement}</small>}
        </label>

        <label className="champ">
          <span>Locataire</span>
          <select value={locataireId} onChange={(e) => setLocataireId(e.target.value)} aria-invalid={erreurs.locataire ? 'true' : undefined}>
            {locatairesLibres.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nom_complet} ({t.telephone_affiche})
              </option>
            ))}
          </select>
          {erreurs.locataire && <small className="erreur">{erreurs.locataire}</small>}
        </label>

        <Champ
          libelle="Date de début du bail"
          type="date"
          value={dateDebut}
          onChange={(e) => setDateDebut(e.target.value)}
          erreur={erreurs.date_debut}
        />
      </Carte>

      <Carte>
        <h2>Tarifs et conditions</h2>
        <Champ
          libelle="Dépôt de garantie / Caution (FCFA)"
          aide="Somme versée à l'entrée et restituable en fin de bail (0 si aucune)."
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

      <Bouton onClick={enregistrer} desactive={!enLigne}>Créer le bail</Bouton>
    </>
  );
}

export default function NouveauBail() {
  const [params] = useSearchParams();
  const logements = useDonnees('/proprio/logements/');
  const locataires = useDonnees('/proprio/locataires/');

  const pret = logements.donnees && locataires.donnees;
  const etatCombine = pret
    ? { ...logements, donnees: true }
    : logements.erreur
      ? logements
      : locataires.erreur
        ? locataires
        : { ...logements, donnees: null };

  return (
    <Ecran titre="Attribuer un bail" retour="/proprio/locataires">
      <Etat etat={etatCombine}>
        {() => (
          <Formulaire
            logementsLibres={logements.donnees.filter((l) => !l.bail_actif)}
            locatairesLibres={locataires.donnees.filter((t) => !t.bail_actif)}
            logementInitial={params.get('logement') || ''}
            locataireInitial={params.get('locataire') || ''}
          />
        )}
      </Etat>
    </Ecran>
  );
}
