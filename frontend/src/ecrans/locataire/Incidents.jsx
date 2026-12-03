import { useState } from 'react';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcAppareil } from '../../composants/icones.jsx';
import { Bouton, Carte, Champ, Etat, ImageProtegee, Pastille, Vide } from '../../composants/ui.jsx';
import { useToast } from '../../contexte.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { envoyerFormulaire } from '../../lib/api.js';
import { depuis, fcfa } from '../../lib/format.js';
import { reduire } from '../../lib/image.js';

const CATEGORIES = [
  { id: 'plomberie', libelle: 'Plomberie / Eau' },
  { id: 'electricite', libelle: 'Électricité' },
  { id: 'serrurerie', libelle: 'Serrurerie / Bâtiment' },
  { id: 'autre', libelle: 'Autre' },
];

export default function IncidentsLocataire() {
  const afficher = useToast();
  const enLigne = useReseau();
  const etat = useDonnees('/incidents/');
  const [categorie, setCategorie] = useState('plomberie');
  const [titre, setTitre] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState(null);
  const [apercu, setApercu] = useState(null);

  async function choisirPhoto(e) {
    const fichier = e.target.files?.[0];
    if (!fichier) return;
    const reduite = await reduire(fichier);
    setPhoto(reduite);
    setApercu(URL.createObjectURL(reduite));
  }

  async function soumettre() {
    if (!titre.trim()) {
      afficher('Décrivez brièvement la panne.', 'erreur');
      return;
    }
    const fd = new FormData();
    fd.append('categorie', categorie);
    fd.append('titre', titre.trim());
    fd.append('description', description.trim());
    if (photo) fd.append('photo', photo, 'panne.jpg');

    await envoyerFormulaire('/incidents/', fd);
    setTitre('');
    setDescription('');
    setPhoto(null);
    setApercu(null);
    afficher('Signalement envoyé au propriétaire');
    await etat.recharger();
  }

  return (
    <Ecran titre="Pannes & travaux" retour="/profil" aide>
      <div className="grille-web hero-gauche">
        <Carte>
          <h2>Signaler un problème</h2>
          <label className="champ">
            <span>Catégorie</span>
            <select value={categorie} onChange={(e) => setCategorie(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.libelle}</option>
              ))}
            </select>
          </label>
          <Champ
            libelle="Titre court"
            placeholder="Ex : Fuite sous l'évier de la cuisine"
            value={titre}
            onChange={(e) => setTitre(e.target.value)}
          />
          <label className="champ">
            <span>Détails (facultatif)</span>
            <textarea
              className="zone-texte"
              rows={3}
              placeholder="Précisez l'urgence ou l'endroit exact..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          <label className="zone-photo" style={{ cursor: 'pointer' }}>
            {apercu ? (
              <img src={apercu} alt="Aperçu du problème" />
            ) : (
              <div className="vignette"><IcAppareil taille={24} /></div>
            )}
            <span className="plein">
              <strong>{photo ? 'Photo prête' : 'Ajouter une photo (facultatif)'}</strong>
              <span className="petit">Utile pour montrer l'état au propriétaire</span>
            </span>
            <input type="file" accept="image/*" className="fichier-cache" onChange={choisirPhoto} />
          </label>

          <Bouton onClick={soumettre} desactive={!enLigne}>
            Envoyer le signalement
          </Bouton>
        </Carte>

        <div className="colonne" style={{ gap: 12 }}>
          <h2 className="titre-section">Mes signalements</h2>
          <Etat etat={etat}>
            {(liste) =>
              liste.length ? (
                liste.map((inc) => (
                  <Carte key={inc.id} className="compacte">
                    <div className="entre">
                      <strong>{inc.titre}</strong>
                      <Pastille statut={inc.statut} />
                    </div>
                    <div className="petit">{inc.categorie_libelle} · {depuis(inc.cree_le)}</div>
                    {inc.description && <p className="discret">{inc.description}</p>}
                    {inc.photo_url && <ImageProtegee chemin={inc.photo_url} alt={inc.titre} />}
                    {inc.note_proprio && (
                      <div className="bulle">
                        <strong>Note du propriétaire :</strong> {inc.note_proprio}
                      </div>
                    )}
                    {inc.cout_reparation > 0 && (
                      <div className="petit">Coût de réparation enregistré : {fcfa(inc.cout_reparation)} FCFA</div>
                    )}
                  </Carte>
                ))
              ) : (
                <Vide titre="Aucun signalement" texte="Vous n'avez déclaré aucune panne pour le moment." />
              )
            }
          </Etat>
        </div>
      </div>
    </Ecran>
  );
}
