import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcAppareil } from '../../composants/icones.jsx';
import { Bouton, Carte, Champ, Etat, ImageProtegee, Onglets, Vide } from '../../composants/ui.jsx';
import { useToast } from '../../contexte.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { del, envoyerFormulaire } from '../../lib/api.js';
import { jourMoisAnnee } from '../../lib/format.js';
import { reduire } from '../../lib/image.js';

const TYPES = [
  { id: 'entree', libelle: "État des lieux d'entrée" },
  { id: 'sortie', libelle: 'État des lieux de sortie' },
];

function aujourdHuiIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function EtatsLieux() {
  const { id } = useParams();
  const afficher = useToast();
  const enLigne = useReseau();
  const bail = useDonnees(`/proprio/baux/${id}/`);
  const etats = useDonnees(`/proprio/baux/${id}/etats-lieux/`);
  const [onglet, setOnglet] = useState('entree');
  const [dateEtat, setDateEtat] = useState(aujourdHuiIso);
  const [observations, setObservations] = useState('');
  const [legende, setLegende] = useState('');
  const [fichiers, setFichiers] = useState([]);

  const actuel = etats.donnees?.find((e) => e.type === onglet) || null;

  useEffect(() => {
    setDateEtat(actuel?.date || aujourdHuiIso());
    setObservations(actuel?.observations || '');
    setLegende('');
    setFichiers([]);
  }, [onglet, actuel?.id, actuel?.date, actuel?.observations]);

  async function choisirPhotos(e) {
    const liste = Array.from(e.target.files || []);
    if (!liste.length) return;
    const reduites = await Promise.all(liste.map((f) => reduire(f)));
    setFichiers(reduites);
  }

  async function enregistrer() {
    const fd = new FormData();
    fd.append('type', onglet);
    if (dateEtat) fd.append('date', dateEtat);
    fd.append('observations', observations);
    if (legende.trim()) fd.append('legende', legende.trim());
    for (const f of fichiers) {
      fd.append('photos', f, 'etat-lieux.jpg');
    }
    await envoyerFormulaire(`/proprio/baux/${id}/etats-lieux/`, fd);
    setFichiers([]);
    setLegende('');
    afficher('État des lieux enregistré');
    await etats.recharger();
  }

  async function supprimerPhoto(photoId) {
    await del(`/etats-lieux/photos/${photoId}/`);
    afficher('Photo supprimée');
    await etats.recharger();
  }

  return (
    <Ecran titre="États des lieux" retour={`/proprio/locataires/${id}`}>
      <Etat etat={bail}>
        {(b) => (
          <Carte className="compacte">
            <strong>{b.logement.nom}</strong>
            <span className="discret">
              {b.locataire.nom_complet} · depuis le {jourMoisAnnee(b.date_debut)}
            </span>
          </Carte>
        )}
      </Etat>

      <Onglets options={TYPES} valeur={onglet} onChange={setOnglet} etiquette="Type d'état des lieux" />

      <Carte>
        <h2>{onglet === 'entree' ? "À l'entrée du locataire" : 'À la sortie du locataire'}</h2>
        <Champ
          libelle="Date du constat"
          type="date"
          value={dateEtat}
          onChange={(e) => setDateEtat(e.target.value)}
        />
        <label className="champ">
          <span>Observations générales</span>
          <textarea
            className="zone-texte"
            rows={4}
            placeholder="État des murs, peintures, robinets, serrures, compteurs..."
            value={observations}
            onChange={(e) => setObservations(e.target.value)}
          />
        </label>
        <Champ
          libelle="Légende des photos ajoutées (facultatif)"
          placeholder="Ex : Salon, cuisine, salle d'eau..."
          value={legende}
          onChange={(e) => setLegende(e.target.value)}
        />
        <label className="zone-photo" style={{ cursor: 'pointer' }}>
          <div className="vignette"><IcAppareil taille={24} /></div>
          <span className="plein">
            <strong>
              {fichiers.length
                ? `${fichiers.length} photo${fichiers.length > 1 ? 's' : ''} prête${fichiers.length > 1 ? 's' : ''}`
                : 'Ajouter des photos (entrée / sortie)'}
            </strong>
            <span className="petit">Vous pouvez sélectionner une ou plusieurs images</span>
          </span>
          <input type="file" accept="image/*" multiple className="fichier-cache" onChange={choisirPhotos} />
        </label>
        <Bouton onClick={enregistrer} desactive={!enLigne}>
          Enregistrer cet état des lieux
        </Bouton>
      </Carte>

      <h2 className="titre-section">Photos enregistrées</h2>
      <Etat etat={etats}>
        {() =>
          actuel?.photos?.length ? (
            actuel.photos.map((ph) => (
              <Carte key={ph.id} className="compacte">
                <ImageProtegee chemin={ph.url} alt={ph.legende || 'Photo état des lieux'} />
                <div className="entre">
                  <span className="discret">{ph.legende || `Ajoutée le ${jourMoisAnnee(ph.cree_le)}`}</span>
                  <Bouton
                    variante="petit rouge"
                    desactive={!enLigne}
                    onClick={() => supprimerPhoto(ph.id)}
                  >
                    Supprimer
                  </Bouton>
                </div>
              </Carte>
            ))
          ) : (
            <Vide
              titre="Aucune photo enregistrée"
              texte="Ajoutez des photos à l'entrée et à la sortie pour justifier d'éventuelles retenues sur caution."
            />
          )
        }
      </Etat>
    </Ecran>
  );
}
