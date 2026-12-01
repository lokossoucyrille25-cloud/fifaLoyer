import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcAppareil, IcCoche, IcImage } from '../../composants/icones.jsx';
import { Bouton, Carte, Champ, Etat, LigneInfo, Onglets, Pastille, Vide } from '../../composants/ui.jsx';
import { useDonnees, useFileReleves, useReseau } from '../../hooks.js';
import { estimation, fcfa, jourMois, nombre, nomMois } from '../../lib/format.js';
import { reduire } from '../../lib/image.js';
import { enfiler } from '../../lib/sync.js';

const TYPES = [
  { id: 'elec', libelle: 'Électricité' },
  { id: 'eau', libelle: 'Eau' },
];

function Formulaire({ ctx }) {
  const navigate = useNavigate();
  const enLigne = useReseau();
  const [params, setParams] = useSearchParams();
  const type = params.get('type') === 'eau' ? 'eau' : 'elec';
  const file = useFileReleves();

  const [index, setIndex] = useState('');
  const [photo, setPhoto] = useState(null);
  const [erreurs, setErreurs] = useState({});
  const [attente, setAttente] = useState(false);
  const entreeAppareil = useRef();
  const entreeGalerie = useRef();

  // on repart d'un formulaire vide quand on change de compteur
  useEffect(() => {
    setIndex('');
    setPhoto(null);
    setErreurs({});
  }, [type]);

  const donnees = ctx[type];
  const valeur = Number(index.replace(',', '.'));
  const indexValide = index !== '' && Number.isFinite(valeur);
  const calcul = indexValide ? estimation(donnees.dernier_index, valeur, donnees.prix) : null;
  const dejaEnFile = file.find((e) => e.type === type && e.mois === ctx.mois && e.statut === 'en_attente');
  const valide = donnees.deja?.statut === 'valide';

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

  async function enregistrer() {
    const nouvelles = {};
    if (!indexValide) nouvelles.index = 'Saisissez l\'index affiché sur le compteur.';
    else if (valeur < donnees.dernier_index) {
      nouvelles.index = `L'index ne peut pas être inférieur au précédent (${nombre(donnees.dernier_index)}).`;
    }
    if (!photo) nouvelles.photo = 'La photo du compteur est obligatoire.';
    setErreurs(nouvelles);
    if (Object.keys(nouvelles).length) return;

    setAttente(true);
    try {
      const reduite = await reduire(photo);
      const entree = await enfiler({
        type,
        mois: ctx.mois,
        nouvelIndex: valeur,
        ancienIndex: donnees.dernier_index,
        photo: reduite,
      });
      navigate(`/releve/envoye/${entree.client_uuid}`);
    } finally {
      setAttente(false);
    }
  }

  return (
    <Ecran
      titre="Saisir un relevé"
      retour="/charges"
      aide
      pied={
        <>
          <p className="petit centre">
            Enregistré tout de suite sur votre téléphone. Le tarif est celui fixé par votre propriétaire.
          </p>
          <Bouton onClick={enregistrer} enCours={attente} desactive={valide}>
            Enregistrer le relevé
          </Bouton>
        </>
      }
    >
      {!enLigne && (
        <div className="carte-alerte">
          Hors connexion : le relevé reste sur votre téléphone et part dès que le réseau revient.
        </div>
      )}
      <Onglets options={TYPES} valeur={type} onChange={(t) => setParams({ type: t }, { replace: true })} etiquette="Compteur" />

      {valide && (
        <div className="carte-alerte">
          Le relevé {type === 'elec' ? "d'électricité" : "d'eau"} de {nomMois(ctx.mois)} est déjà validé (index{' '}
          {nombre(donnees.deja.nouvel_index)}). Il ne peut plus être modifié.
        </div>
      )}
      {!valide && donnees.deja?.statut === 'en_attente' && (
        <div className="carte-alerte">
          Un relevé (index {nombre(donnees.deja.nouvel_index)}) attend déjà la validation de votre propriétaire.
        </div>
      )}
      {dejaEnFile && (
        <div className="carte-alerte">Un relevé de ce compteur est en attente d'envoi sur ce téléphone.</div>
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
          disabled={valide}
          onChange={(e) => setIndex(e.target.value)}
          erreur={erreurs.index}
        />
        {calcul && calcul.conso >= 0 && (
          <div>
            <div className="valeur-forte">Consommation : {nombre(calcul.conso)} {donnees.unite}</div>
            <div className="discret">
              Estimation : {nombre(calcul.conso)} {donnees.unite} × {fcfa(donnees.prix)} FCFA ={' '}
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
        <Bouton variante="secondaire" onClick={() => entreeAppareil.current.click()} desactive={valide}>
          <IcAppareil taille={20} />
          {photo ? 'Reprendre la photo' : 'Prendre la photo'}
        </Bouton>
        <button type="button" className="lien-vert lien-bouton" onClick={() => entreeGalerie.current.click()} disabled={valide}>
          Choisir une photo déjà prise
        </button>
      </Carte>
    </Ecran>
  );
}

export default function Releve() {
  const etat = useDonnees('/releves/contexte/');
  if (etat.donnees) return <Formulaire ctx={etat.donnees} />;
  return (
    <Ecran titre="Saisir un relevé" retour="/charges" aide>
      {etat.statut === 404 ? (
        <Vide titre="Aucun bail actif" texte="Vous pourrez saisir vos relevés dès qu'un logement vous sera attribué." />
      ) : (
        <Etat etat={etat} />
      )}
    </Ecran>
  );
}

// Écran affiché juste après l'enregistrement : il suit l'état du relevé
export function ReleveEnvoye() {
  const { uuid } = useParams();
  const file = useFileReleves();
  const entree = file.find((e) => e.client_uuid === uuid);
  const serveur = useDonnees(entree?.releve_id ? `/releves/${entree.releve_id}/` : null);

  const statut = serveur.donnees?.statut || entree?.statut_serveur;
  const attente = entree?.statut === 'en_attente';
  const rejete = entree?.statut === 'rejete';
  const conflit = statut === 'en_conflit';
  const consommation = entree ? Math.round((entree.nouvel_index - entree.ancien_index) * 10) / 10 : 0;
  const unite = entree?.type === 'elec' ? 'kWh' : 'm³';

  let titre = 'Relevé enregistré';
  let pastille = <Pastille libelle="En attente d'envoi" ton="ambre" />;
  let consigne = "Pas de réseau pour le moment. Votre relevé est gardé sur votre téléphone et partira tout seul au retour de la connexion.";
  if (entree && !attente) {
    pastille = <Pastille libelle="Envoyé" ton="vert" />;
    consigne = 'Votre propriétaire va comparer l\'index avec la photo, puis valider le relevé.';
    if (statut === 'valide') {
      pastille = <Pastille statut="valide" />;
      consigne = 'Votre relevé est validé : le montant est ajouté à votre facture.';
    }
    if (statut === 'refuse') {
      pastille = <Pastille statut="refuse" />;
      consigne = 'Votre propriétaire demande un nouveau relevé.';
    }
    if (conflit) {
      pastille = <Pastille statut="en_conflit" />;
      consigne = "Votre relevé n'a pas été pris en compte : un relevé est déjà validé pour ce compteur.";
    }
  }
  if (rejete) {
    titre = 'Relevé non envoyé';
    pastille = <Pastille libelle="Refusé" ton="rouge" />;
    consigne = entree.erreur;
  }

  if (!entree) {
    return (
      <Ecran titre="Relevé" retour="/charges" aide>
        <Carte><strong>Relevé introuvable sur ce téléphone.</strong><Bouton to="/charges">Retour au suivi des charges</Bouton></Carte>
      </Ecran>
    );
  }

  return (
    <Ecran titre="Mon relevé" retour="/charges" aide>
      <div className="confirmation">
        <div className={`rond-coche${rejete || conflit ? ' rouge' : attente ? ' ambre' : ''}`}><IcCoche taille={30} /></div>
        <h2 style={{ fontSize: 20 }}>{titre}</h2>
        <p className="discret">Vous pouvez fermer l'application.</p>
      </div>
      <Carte>
        <div className="entre"><span className="etiquette">Statut</span>{pastille}</div>
        <p className="discret">{consigne}</p>
      </Carte>
      <Carte className="compacte">
        <LigneInfo libelle="Compteur" valeur={entree.type === 'elec' ? 'Électricité' : 'Eau'} />
        <LigneInfo libelle="Nouvel index" valeur={`${nombre(entree.nouvel_index)} ${unite}`} />
        <LigneInfo libelle="Consommation" valeur={`${nombre(consommation)} ${unite}`} />
        <LigneInfo libelle="Photo" valeur="Jointe" />
        <LigneInfo libelle="Saisi le" valeur={jourMois(entree.saisi_le)} />
      </Carte>
      {conflit && serveur.donnees && <Bouton variante="secondaire" to={`/releves/${serveur.donnees.id}/conflit`}>Voir ce qui s'est passé</Bouton>}
      <Bouton to="/charges">Retour au suivi des charges</Bouton>
      <Bouton variante="secondaire" to={`/releve?type=${entree.type}`}>Saisir un autre relevé</Bouton>
    </Ecran>
  );
}
