import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcMessage } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, Onglets } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { lienWhatsapp } from '../../lib/format.js';

const SUJETS = [
  { id: 'releve', libelle: 'Problème de relevé' },
  { id: 'paiement', libelle: 'Problème de paiement' },
  { id: 'autre', libelle: 'Autre' },
];

function debut(sujet, nom, logement) {
  const presentation = `Bonjour, c'est ${nom} (${logement}).`;
  if (sujet === 'releve') return `${presentation} J'ai un problème avec mon relevé de compteur : `;
  if (sujet === 'paiement') return `${presentation} J'ai un problème avec le paiement de mon loyer : `;
  return `${presentation} `;
}

function Formulaire({ moi }) {
  const [params] = useSearchParams();
  const nom = moi.utilisateur.nom_complet;
  const logement = moi.bail?.logement?.court || 'Locataire';
  const depart = SUJETS.some((s) => s.id === params.get('sujet')) ? params.get('sujet') : 'releve';

  const [sujet, setSujet] = useState(depart);
  const [texte, setTexte] = useState(debut(depart, nom, logement));

  // si le locataire a déjà commencé à écrire, on ne touche qu'à la phrase d'introduction
  function changerSujet(nouveau) {
    const ancienDebut = debut(sujet, nom, logement);
    setTexte((t) => (t.startsWith(ancienDebut) ? debut(nouveau, nom, logement) + t.slice(ancienDebut.length) : t));
    setSujet(nouveau);
  }

  const proprio = moi.proprietaire;
  if (!proprio) {
    return (
      <Ecran titre="Besoin d'aide ?" retour="/">
        <Carte>
          <strong>Aucun propriétaire associé</strong>
          <span className="discret">Votre propriétaire apparaîtra ici dès qu'un logement vous sera attribué.</span>
        </Carte>
      </Ecran>
    );
  }
  return (
    <Ecran
      titre="Besoin d'aide ?"
      retour="/"
      pied={
        <>
          <Bouton href={lienWhatsapp(proprio.whatsapp, texte.trim())}>
            <IcMessage taille={20} />
            Écrire sur WhatsApp
          </Bouton>
          <p className="petit centre">WhatsApp s'ouvre avec le message prêt, vous n'avez plus qu'à l'envoyer.</p>
        </>
      }
    >
      <p className="discret">
        Écrivez directement à votre propriétaire, {proprio.nom_complet}. Choisissez le sujet, complétez le message si
        besoin.
      </p>
      <Onglets options={SUJETS} valeur={sujet} onChange={changerSujet} etiquette="Sujet" />
      <Carte>
        <label className="champ">
          <span>Votre message</span>
          <textarea className="zone-texte" rows={6} value={texte} onChange={(e) => setTexte(e.target.value)} />
        </label>
      </Carte>
    </Ecran>
  );
}

export default function Aide() {
  const moi = useDonnees('/moi/');
  if (moi.donnees) return <Formulaire moi={moi.donnees} />;
  return (
    <Ecran titre="Besoin d'aide ?" retour="/">
      <Etat etat={moi} />
    </Ecran>
  );
}
