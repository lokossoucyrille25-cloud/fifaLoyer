import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcAppareil, IcCoche, IcImage } from '../../composants/icones.jsx';
import { Bouton, Carte, Champ, Etat, LigneInfo, Onglets, Vide } from '../../composants/ui.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { envoyerFormulaire } from '../../lib/api.js';
import { estimation, fcfa, nombre, nomMois } from '../../lib/format.js';
import { reduire } from '../../lib/image.js';
import { nouvelUuid } from '../../lib/sync.js';

const TYPES = [
  { id: 'elec', libelle: 'Électricité' },
  { id: 'eau', libelle: 'Eau' },
];

function Formulaire({ baux, bailInitial }) {
  const enLigne = useReseau();
  const [params, setParams] = useSearchParams();
  const type = params.get('type') === 'eau' ? 'eau' : 'elec';
  const [bailId, setBailId] = useState(
    () => (baux.some((b) => String(b.id) === bailInitial) ? bailInitial : String(baux[0]?.id ?? '')),
  );
  const ctxEtat = useDonnees(bailId ? `/releves/contexte/?bail=${bailId}` : null);

  const [index, setIndex] = useState('');
  const [photo, setPhoto] = useState(null);
  const [erreurs, setErreurs] = useState({});
  const [envoye, setEnvoye] = useState(null);
  const entreeAppareil = useRef();
  const entreeGalerie = useRef();

  useEffect(() => {
    setIndex('');
    setPhoto(null);
    setErreurs({});
  }, [type, bailId]);

  const apercu = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => apercu && URL.revokeObjectURL(apercu), [apercu]);

  function choisir(evenement) {
    const fichier = evenement.target.files?.[0];
    if (fichier) {
      setPhoto(fichier);
      setErreurs((e) => ({ ...e, photo: undefined }));
    }
    evenement.target.value = '';
  }

  if (envoye) {
    const conflit = envoye.statut === 'en_conflit';
    const autre = envoye.type === 'elec' ? 'eau' : 'elec';
    return (
      <>
        <div className="confirmation">
          <div className={`rond-coche${conflit ? ' ambre' : ''}`}><IcCoche taille={30} /></div>
          <h2 style={{ fontSize: 20 }}>
            {conflit ? 'Relevé déjà validé ce mois-ci' : 'Relevé enregistré et validé'}
          </h2>
          <p className="discret">
            {conflit
              ? 'Un autre relevé était déjà validé pour ce compteur. Choisissez lequel conserver.'
              : 'Le montant a été ajouté à la facture du locataire.'}
          </p>
        </div>
        <Carte className="compacte">
          <LigneInfo libelle="Locataire" valeur={envoye.locataire.nom_complet} />
          <LigneInfo libelle="Compteur" valeur={envoye.type === 'elec' ? 'Électricité' : 'Eau'} />
          <LigneInfo libelle="Nouvel index" valeur={`${nombre(envoye.nouvel_index)} ${envoye.unite}`} />
          <LigneInfo libelle="Consommation" valeur={`${nombre(envoye.consommation)} ${envoye.unite}`} />
        </Carte>
        {conflit && (
          <Bouton to={`/proprio/releves/${envoye.id}`}>Arbitrer ce relevé</Bouton>
        )}
        <Bouton
          variante={conflit ? 'secondaire' : 'primaire'}
          onClick={() => {
            setEnvoye(null);
            setParams({ bail: bailId, type: autre }, { replace: true });
          }}
        >
          Saisir le relevé {autre === 'elec' ? "d'électricité" : "d'eau"}
        </Bouton>
        <Bouton variante="secondaire" to="/proprio/releves">Retour aux relevés</Bouton>
      </>
    );
  }

  const ctx = ctxEtat.donnees;
  const donnees = ctx?.[type];
  const valeur = Number(index.replace(',', '.'));
  const indexValide = index !== '' && Number.isFinite(valeur);
  const calcul = donnees && indexValide ? estimation(donnees.dernier_index, valeur, donnees.prix) : null;
  const valide = donnees?.deja?.statut === 'valide';

  async function enregistrer() {
    if (!ctx || !donnees) return;
    const nouvelles = {};
    if (!indexValide) nouvelles.index = "Saisissez l'index affiché sur le compteur.";
    else if (valeur < donnees.dernier_index) {
      nouvelles.index = `L'index ne peut pas être inférieur au précédent (${nombre(donnees.dernier_index)}).`;
    }
    if (!photo) nouvelles.photo = 'La photo du compteur est obligatoire.';
    setErreurs(nouvelles);
    if (Object.keys(nouvelles).length) return;

    const reduite = await reduire(photo);
    const formulaire = new FormData();
    formulaire.append('client_uuid', nouvelUuid());
    formulaire.append('bail', bailId);
    formulaire.append('type', type);
    formulaire.append('mois', ctx.mois);
    formulaire.append('nouvel_index', String(valeur));
    formulaire.append('photo', reduite, 'compteur.jpg');
    const cree = await envoyerFormulaire('/releves/', formulaire);
    setEnvoye(cree);
  }

  return (
    <>
      <Carte className="compacte">
        <label className="champ">
          <span>Locataire & logement</span>
          <select value={bailId} onChange={(e) => setBailId(e.target.value)}>
            {baux.map((b) => (
              <option key={b.id} value={b.id}>
                {b.locataire.nom_complet} · {b.logement.court}
              </option>
            ))}
          </select>
        </label>
      </Carte>

      <Onglets
        options={TYPES}
        valeur={type}
        onChange={(t) => setParams({ bail: bailId, type: t }, { replace: true })}
        etiquette="Compteur"
      />

      <Etat etat={ctxEtat}>
        {() => (
          <>
            {valide && (
              <div className="carte-alerte">
                Un relevé {type === 'elec' ? "d'électricité" : "d'eau"} est déjà validé pour {nomMois(ctx.mois)} (index{' '}
                {nombre(donnees.deja.nouvel_index)}). Si vous envoyez celui-ci, vous pourrez choisir de le remplacer.
              </div>
            )}

            <Carte>
              <div className="entre">
                <div>
                  <div className="etiquette">Index précédent</div>
                  <div className="valeur-forte">
                    {donnees.dernier_releve_mois ? `Relevé de ${nomMois(donnees.dernier_releve_mois)}` : 'Index de départ'}
                  </div>
                </div>
                <div style={{ fontSize: 22, fontWeight: 800 }}>
                  {nombre(donnees.dernier_index)} <small style={{ fontSize: 13 }}>{donnees.unite}</small>
                </div>
              </div>
              <Champ
                libelle="Nouvel index"
                inputMode="decimal"
                placeholder={`Ex : ${nombre(donnees.dernier_index + 10)}`}
                value={index}
                onChange={(e) => setIndex(e.target.value)}
                erreur={erreurs.index}
              />
              {calcul && calcul.conso >= 0 && (
                <div>
                  <div className="valeur-forte">Consommation : {nombre(calcul.conso)} {donnees.unite}</div>
                  <div className="discret">
                    Montant : {nombre(calcul.conso)} {donnees.unite} × {fcfa(donnees.prix)} FCFA ={' '}
                    <strong style={{ color: 'var(--encre)' }}>{fcfa(calcul.montant)} FCFA</strong>
                  </div>
                </div>
              )}
            </Carte>

            <Carte>
              <div className="entre">
                <h2>Photo du compteur</h2>
                <span className="petit">(obligatoire)</span>
              </div>
              <div className="zone-photo">
                {apercu ? <img src={apercu} alt="Photo du compteur" /> : <span className="vignette"><IcImage /></span>}
                <div className="plein colonne" style={{ gap: 2, flex: 1 }}>
                  <strong style={{ fontSize: 14 }}>{photo ? 'Photo ajoutée' : 'Aucune photo'}</strong>
                  <span className="petit">Le compteur et l'index doivent être bien lisibles.</span>
                </div>
              </div>
              {erreurs.photo && (
                <div className="champ">
                  <small className="erreur">{erreurs.photo}</small>
                </div>
              )}
              <input ref={entreeAppareil} type="file" accept="image/*" capture="environment" className="fichier-cache" onChange={choisir} tabIndex={-1} />
              <input ref={entreeGalerie} type="file" accept="image/*" className="fichier-cache" onChange={choisir} tabIndex={-1} />
              <Bouton variante="secondaire" onClick={() => entreeAppareil.current.click()}>
                <IcAppareil taille={20} />
                {photo ? 'Reprendre la photo' : 'Prendre la photo'}
              </Bouton>
              <button type="button" className="lien-vert lien-bouton" onClick={() => entreeGalerie.current.click()}>
                Choisir une photo déjà prise
              </button>
            </Carte>

            <Bouton onClick={enregistrer} desactive={!enLigne}>
              Enregistrer et valider le relevé
            </Bouton>
          </>
        )}
      </Etat>
    </>
  );
}

export default function NouveauReleveProprio() {
  const [params] = useSearchParams();
  const etat = useDonnees('/proprio/baux/');

  return (
    <Ecran titre="Saisir un relevé" retour="/proprio/releves">
      <Etat etat={etat}>
        {(baux) =>
          baux.length ? (
            <Formulaire baux={baux} bailInitial={params.get('bail') || ''} />
          ) : (
            <Vide
              titre="Aucun bail actif"
              texte="Attribuez d'abord un bail à un locataire avant de saisir un relevé."
            />
          )
        }
      </Etat>
    </Ecran>
  );
}
