import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCoche, IcMessage } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, LigneInfo, Onglets } from '../../composants/ui.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { post } from '../../lib/api.js';
import { fcfa, majuscule, moisAnnee } from '../../lib/format.js';

function Corps({ apercu }) {
  const enLigne = useReseau();
  const { facture, messages, expediteur } = apercu;
  const [modele, setModele] = useState(messages[0].modele);
  const [envoye, setEnvoye] = useState(null);
  const choisi = messages.find((m) => m.modele === modele);

  async function envoyer() {
    setEnvoye(await post(`/factures/${facture.id}/relancer/`, { modele }));
  }

  if (envoye) {
    return (
      <>
        <div className="confirmation">
          <div className="rond-coche"><IcCoche taille={30} /></div>
          <h2 style={{ fontSize: 20 }}>Relance envoyée</h2>
          <p className="discret">{facture.locataire.nom_complet} a reçu le message dans l'application.</p>
        </div>
        <div className="bulle envoyee">{envoye.message}</div>
        <Bouton href={envoye.lien_whatsapp}>
          <IcMessage taille={20} />
          Envoyer aussi sur WhatsApp
        </Bouton>
        <p className="petit centre">
          WhatsApp s'ouvre avec le message prêt, depuis votre numéro {expediteur.telephone_affiche}.
        </p>
        <Bouton variante="secondaire" to="/proprio">Retour aux loyers</Bouton>
      </>
    );
  }

  return (
    <>
      <Carte className="compacte">
        <LigneInfo libelle="Locataire" valeur={facture.locataire.nom_complet} />
        <LigneInfo libelle={`Loyer de ${majuscule(moisAnnee(facture.mois))}`} valeur={`${fcfa(facture.total)} FCFA`} />
        {facture.jours_de_retard > 0 && (
          <LigneInfo libelle="Retard" valeur={`${facture.jours_de_retard} jour${facture.jours_de_retard > 1 ? 's' : ''}`} ton="rouge" />
        )}
      </Carte>

      <h2 className="titre-section">Choisissez le message</h2>
      <Onglets
        options={messages.map((m) => ({ id: m.modele, libelle: m.libelle }))}
        valeur={modele}
        onChange={setModele}
        etiquette="Modèle de message"
      />
      <div className="bulle">{choisi.message}</div>
      <p className="petit">
        Le message est envoyé dans l'application du locataire. Vous pourrez ensuite l'envoyer aussi par WhatsApp, depuis
        votre propre numéro.
      </p>
      <Bouton onClick={envoyer} desactive={!enLigne}>Envoyer la relance</Bouton>
    </>
  );
}

export default function Relance() {
  const { id } = useParams();
  const etat = useDonnees(`/factures/${id}/relance-apercu/`);
  return (
    <Ecran titre="Relancer le locataire" retour="/proprio">
      <Etat etat={etat}>{(a) => <Corps apercu={a} />}</Etat>
    </Ecran>
  );
}
