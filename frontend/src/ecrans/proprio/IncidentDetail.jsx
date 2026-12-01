import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { Bouton, Carte, Champ, Etat, ImageProtegee, LigneInfo, Pastille } from '../../composants/ui.jsx';
import { useToast } from '../../contexte.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { patch } from '../../lib/api.js';
import { depuis, jourMoisAnnee } from '../../lib/format.js';

const STATUTS = [
  { id: 'signale', libelle: 'Signalé' },
  { id: 'en_cours', libelle: 'En cours' },
  { id: 'resolu', libelle: 'Résolu' },
];

function Corps({ inc, recharger }) {
  const afficher = useToast();
  const enLigne = useReseau();
  const [statut, setStatut] = useState(inc.statut);
  const [cout, setCout] = useState(String(inc.cout_reparation ?? 0));
  const [note, setNote] = useState(inc.note_proprio || '');

  useEffect(() => {
    setStatut(inc.statut);
    setCout(String(inc.cout_reparation ?? 0));
    setNote(inc.note_proprio || '');
  }, [inc.id, inc.statut, inc.cout_reparation, inc.note_proprio]);

  async function enregistrer() {
    const coutNum = Math.max(0, Number.parseInt(String(cout || '0').replace(/\s/g, ''), 10) || 0);
    await patch(`/incidents/${inc.id}/`, {
      statut,
      cout_reparation: coutNum,
      note_proprio: note.trim(),
    });
    afficher('Signalement mis à jour — locataire informé');
    await recharger();
  }

  return (
    <>
      <Carte className="compacte">
        <div className="entre">
          <strong>{inc.titre}</strong>
          <Pastille statut={inc.statut} />
        </div>
        <LigneInfo libelle="Logement" valeur={inc.logement.nom} />
        <LigneInfo libelle="Locataire" valeur={inc.locataire.nom_complet} />
        <LigneInfo libelle="Téléphone" valeur={inc.locataire.telephone_affiche} />
        <LigneInfo libelle="Catégorie" valeur={inc.categorie_libelle} />
        <LigneInfo libelle="Signalé" valeur={depuis(inc.cree_le)} />
        {inc.resolu_le && <LigneInfo libelle="Résolu le" valeur={jourMoisAnnee(inc.resolu_le)} />}
        {inc.description && <p className="discret">{inc.description}</p>}
      </Carte>

      {inc.photo_url && (
        <>
          <h2 className="titre-section">Photo jointe</h2>
          <ImageProtegee chemin={inc.photo_url} alt={inc.titre} />
        </>
      )}

      <Carte>
        <h2>Suivi de l'intervention</h2>
        <label className="champ">
          <span>Avancement</span>
          <select value={statut} onChange={(e) => setStatut(e.target.value)}>
            {STATUTS.map((s) => (
              <option key={s.id} value={s.id}>{s.libelle}</option>
            ))}
          </select>
        </label>
        <Champ
          libelle="Coût des réparations (FCFA)"
          aide="Pris en compte dans votre bilan annuel."
          inputMode="numeric"
          value={cout}
          onChange={(e) => setCout(e.target.value)}
        />
        <label className="champ">
          <span>Note pour le locataire (facultatif)</span>
          <textarea
            className="zone-texte"
            rows={3}
            placeholder="Ex : Plombier prévu demain à 10h..."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <Bouton onClick={enregistrer} desactive={!enLigne}>
          Mettre à jour
        </Bouton>
      </Carte>
    </>
  );
}

export default function IncidentDetail() {
  const { id } = useParams();
  const etat = useDonnees(`/incidents/${id}/`);
  return (
    <Ecran titre="Détail du signalement" retour="/proprio/incidents">
      <Etat etat={etat}>{(inc) => <Corps inc={inc} recharger={etat.recharger} />}</Etat>
    </Ecran>
  );
}
