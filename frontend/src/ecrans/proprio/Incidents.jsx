import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcSuivant } from '../../composants/icones.jsx';
import { Bouton, Carte, Champ, Etat, Feuille, Onglets, Pastille, Vide } from '../../composants/ui.jsx';
import { useToast } from '../../contexte.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { depuis, fcfa } from '../../lib/format.js';

const FILTRES = [
  { id: 'tous', libelle: 'Tous' },
  { id: 'signale', libelle: 'Signalés' },
  { id: 'en_cours', libelle: 'En cours' },
  { id: 'resolu', libelle: 'Résolus' },
];

const CATEGORIES = [
  { id: 'plomberie', libelle: 'Plomberie / Eau' },
  { id: 'electricite', libelle: 'Électricité' },
  { id: 'serrurerie', libelle: 'Serrurerie / Bâtiment' },
  { id: 'autre', libelle: 'Autre' },
];

export default function IncidentsProprio() {
  const afficher = useToast();
  const enLigne = useReseau();
  const [filtre, setFiltre] = useState('tous');
  const [nouveau, setNouveau] = useState(false);
  const [bailId, setBailId] = useState('');
  const [categorie, setCategorie] = useState('plomberie');
  const [titre, setTitre] = useState('');
  const [description, setDescription] = useState('');

  const incidents = useDonnees('/incidents/');
  const baux = useDonnees('/proprio/baux/');

  async function creer() {
    const cible = bailId || String(baux.donnees?.[0]?.id || '');
    if (!cible) {
      afficher('Aucun bail actif disponible.', 'erreur');
      return;
    }
    if (!titre.trim()) {
      afficher('Saisissez un titre.', 'erreur');
      return;
    }
    await post('/incidents/', {
      bail_id: Number(cible),
      categorie,
      titre: titre.trim(),
      description: description.trim(),
    });
    setNouveau(false);
    setTitre('');
    setDescription('');
    afficher('Travaux / incident ajouté');
    await incidents.recharger();
  }

  return (
    <Ecran titre="Pannes & travaux" retour="/proprio">
      <Onglets options={FILTRES} valeur={filtre} onChange={setFiltre} etiquette="Statut des signalements" />

      {baux.donnees?.length > 0 && (
        <Bouton variante="secondaire" desactive={!enLigne} onClick={() => setNouveau(true)}>
          Ajouter un signalement / travaux
        </Bouton>
      )}

      <Etat etat={incidents}>
        {(liste) => {
          const affiches = filtre === 'tous' ? liste : liste.filter((i) => i.statut === filtre);
          if (!affiches.length) {
            return (
              <Vide
                titre="Aucun signalement"
                texte="Les pannes déclarées par vos locataires et vos suivis de travaux s'affichent ici."
              />
            );
          }
          return (
            <div className="grille-items">
              {affiches.map((inc) => (
                <Link key={inc.id} to={`/proprio/incidents/${inc.id}`} className="item-liste">
                  <span className="plein">
                    <strong>{inc.titre}</strong>
                    <span className="petit">
                      {inc.logement.court} · {inc.locataire.nom_complet} · {inc.categorie_libelle}
                    </span>
                    <span className="petit">
                      {depuis(inc.cree_le)}
                      {inc.cout_reparation > 0 ? ` · Coût : ${fcfa(inc.cout_reparation)} FCFA` : ''}
                    </span>
                  </span>
                  <Pastille statut={inc.statut} />
                  <IcSuivant taille={18} />
                </Link>
              ))}
            </div>
          );
        }}
      </Etat>

      {nouveau && (
        <Feuille titre="Nouveau suivi de travaux" onFermer={() => setNouveau(false)}>
          <label className="champ">
            <span>Logement / locataire</span>
            <select
              value={bailId || String(baux.donnees?.[0]?.id || '')}
              onChange={(e) => setBailId(e.target.value)}
            >
              {(baux.donnees || []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.logement.court} — {b.locataire.nom_complet}
                </option>
              ))}
            </select>
          </label>
          <label className="champ">
            <span>Catégorie</span>
            <select value={categorie} onChange={(e) => setCategorie(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.libelle}</option>
              ))}
            </select>
          </label>
          <Champ
            libelle="Intitulé"
            placeholder="Ex : Remplacement pompe à eau"
            value={titre}
            onChange={(e) => setTitre(e.target.value)}
          />
          <label className="champ">
            <span>Détails</span>
            <textarea
              className="zone-texte"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <Bouton onClick={creer}>Enregistrer</Bouton>
          <Bouton variante="secondaire" onClick={() => setNouveau(false)}>Annuler</Bouton>
        </Feuille>
      )}
    </Ecran>
  );
}
