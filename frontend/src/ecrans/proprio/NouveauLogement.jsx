import { useState } from 'react';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCoche } from '../../composants/icones.jsx';
import { Bouton, Carte, Champ, LigneInfo } from '../../composants/ui.jsx';
import { useReseau } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { enTexte } from '../../lib/bail.js';

export function FormulaireLogement({ initial = null, onValider, libelleBouton, extra = null }) {
  const enLigne = useReseau();
  const [nom, setNom] = useState(initial?.nom || '');
  const [code, setCode] = useState(initial?.code || '');
  const [nomCourt, setNomCourt] = useState(initial?.nom_court || '');
  const [ville, setVille] = useState(initial?.ville || '');
  const [indexElec, setIndexElec] = useState(initial ? enTexte(initial.index_initial_elec) : '0');
  const [indexEau, setIndexEau] = useState(initial ? enTexte(initial.index_initial_eau) : '0');
  const [erreurs, setErreurs] = useState({});

  async function enregistrer() {
    const nouvelles = {};
    const elec = Number(indexElec.trim().replace(',', '.') || '0');
    const eau = Number(indexEau.trim().replace(',', '.') || '0');
    if (!nom.trim()) nouvelles.nom = 'Saisissez le nom du logement.';
    if (!code.trim()) nouvelles.code = 'Saisissez un code court (ex : 2B).';
    else if (code.trim().length > 10) nouvelles.code = '10 caractères maximum.';
    if (Number.isNaN(elec) || elec < 0) nouvelles.elec = 'Saisissez un index positif ou nul.';
    if (Number.isNaN(eau) || eau < 0) nouvelles.eau = 'Saisissez un index positif ou nul.';
    setErreurs(nouvelles);
    if (Object.keys(nouvelles).length) return;

    await onValider({
      nom: nom.trim(),
      code: code.trim(),
      nom_court: nomCourt.trim(),
      ville: ville.trim(),
      index_initial_elec: elec,
      index_initial_eau: eau,
    });
  }

  return (
    <>
      <Carte>
        <Champ
          libelle="Nom du logement"
          placeholder="Ex : Appartement 2B"
          value={nom}
          onChange={(e) => setNom(e.target.value)}
          erreur={erreurs.nom}
        />
        <Champ
          libelle="Code court"
          placeholder="Ex : 2B"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          erreur={erreurs.code}
          aide="Unique par bien. Sert à numéroter les factures (ex : 2026-11-2B)."
        />
        <Champ
          libelle="Nom court (facultatif)"
          placeholder="Ex : Appt 2B"
          value={nomCourt}
          onChange={(e) => setNomCourt(e.target.value)}
        />
        <Champ
          libelle="Ville (facultatif)"
          placeholder="Ex : Cotonou"
          value={ville}
          onChange={(e) => setVille(e.target.value)}
        />
        <Champ
          libelle="Index initial électricité (kWh)"
          inputMode="decimal"
          value={indexElec}
          onChange={(e) => setIndexElec(e.target.value)}
          erreur={erreurs.elec}
        />
        <Champ
          libelle="Index initial eau (m³)"
          inputMode="decimal"
          value={indexEau}
          onChange={(e) => setIndexEau(e.target.value)}
          erreur={erreurs.eau}
        />
      </Carte>
      {extra}
      <Bouton onClick={enregistrer} desactive={!enLigne || !nom.trim() || !code.trim()}>
        {libelleBouton}
      </Bouton>
    </>
  );
}

export default function NouveauLogement() {
  const [cree, setCree] = useState(null);

  if (cree) {
    return (
      <Ecran titre="Logement ajouté" retour="/proprio/locataires?onglet=logements">
        <div className="confirmation">
          <div className="rond-coche"><IcCoche taille={30} /></div>
          <h2 style={{ fontSize: 20 }}>Logement créé</h2>
          <p className="discret">Vous pouvez maintenant lui attribuer un locataire et un bail.</p>
        </div>
        <Carte className="compacte">
          <LigneInfo libelle="Logement" valeur={cree.nom} />
          <LigneInfo libelle="Code" valeur={cree.code} />
          {cree.ville && <LigneInfo libelle="Ville" valeur={cree.ville} />}
        </Carte>
        <Bouton to={`/proprio/baux/nouveau?logement=${cree.id}`}>Attribuer un bail sur ce logement</Bouton>
        <Bouton variante="secondaire" to="/proprio/locataires?onglet=logements">Voir mes logements</Bouton>
      </Ecran>
    );
  }

  return (
    <Ecran titre="Ajouter un logement" retour="/proprio/locataires?onglet=logements">
      <FormulaireLogement
        libelleBouton="Créer le logement"
        onValider={async (corps) => setCree(await post('/proprio/logements/', corps))}
      />
    </Ecran>
  );
}
