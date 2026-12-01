import { useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcMessage } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, LigneInfo, Pastille } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { jourMoisAnnee, lienWhatsapp, nombre, nomMois } from '../../lib/format.js';

function Contenu({ releve, moi }) {
  const nomCompteur = releve.type === 'elec' ? 'électricité' : 'eau';
  const unite = releve.unite;
  const conflit = releve.conflit;

  if (!conflit) {
    return (
      <Carte>
        <div className="entre"><strong>Ce relevé n'est plus en conflit</strong><Pastille statut={releve.statut} /></div>
        <Bouton to="/charges">Retour au suivi des charges</Bouton>
      </Carte>
    );
  }

  const explication =
    conflit.raison === 'deja_valide'
      ? `Votre propriétaire a déjà validé l'index ${nombre(conflit.index_valide)} ${unite} pour ce compteur en ${nomMois(releve.mois)}. Votre relevé n'a pas remplacé le relevé validé : votre propriétaire va décider lequel garder.`
      : `L'index saisi (${nombre(releve.nouvel_index)} ${unite}) est inférieur au dernier index validé (${nombre(conflit.index_valide)} ${unite}). Un compteur ne revient pas en arrière : vérifiez la photo, ou écrivez à votre propriétaire.`;

  const message =
    `Bonjour, c'est ${moi.utilisateur.nom_complet} (${moi.bail.logement.court}). ` +
    `Mon relevé d'${nomCompteur} de ${nomMois(releve.mois)} ` +
    `(index ${nombre(releve.nouvel_index)} ${unite}) est en conflit avec l'index ${nombre(conflit.index_valide)} déjà enregistré. `;

  return (
    <>
      <div className="carte-alerte" role="status">{explication}</div>
      <Carte className="compacte">
        <LigneInfo libelle="Compteur" valeur={nomCompteur[0].toUpperCase() + nomCompteur.slice(1)} />
        <LigneInfo libelle="Votre index" valeur={`${nombre(releve.nouvel_index)} ${unite}`} />
        <LigneInfo libelle="Index déjà enregistré" valeur={`${nombre(conflit.index_valide)} ${unite}`} />
        {conflit.valide_le && <LigneInfo libelle="Validé le" valeur={jourMoisAnnee(conflit.valide_le)} />}
      </Carte>
      <p className="discret">
        Votre relevé est gardé tel quel, avec sa photo. Votre propriétaire sera prévenu et vous répondra.
      </p>
      <Bouton href={lienWhatsapp(moi.proprietaire.whatsapp, message)}>
        <IcMessage taille={20} />
        Écrire à mon propriétaire
      </Bouton>
      <Bouton variante="secondaire" to="/charges">Retour au suivi des charges</Bouton>
    </>
  );
}

export default function ReleveConflit() {
  const { id } = useParams();
  const releve = useDonnees(`/releves/${id}/`);
  const moi = useDonnees('/moi/');
  return (
    <Ecran titre="Relevé en conflit" retour="/charges" aide>
      <Etat etat={releve.donnees && moi.donnees ? releve : { ...releve, donnees: null }}>
        {() => <Contenu releve={releve.donnees} moi={moi.donnees} />}
      </Etat>
    </Ecran>
  );
}
