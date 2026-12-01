import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcCoche, IcTelecharger } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, LigneInfo } from '../../composants/ui.jsx';
import { useAuth } from '../../contexte.jsx';
import { useDonnees } from '../../hooks.js';
import { enregistrer, obtenirPdf } from '../../lib/fichiers.js';
import { afficherTel, fcfa, jourMoisAnnee, majuscule, moisAnnee } from '../../lib/format.js';

function Recu({ p, estProprio }) {
  // on la prépare dès l'ouverture, pour qu'elle soit disponible hors connexion
  useEffect(() => {
    if (p.statut === 'confirme') obtenirPdf(p.id).catch(() => {});
  }, [p.id, p.statut]);

  if (p.statut !== 'confirme') {
    return (
      <Carte>
        <strong>La quittance n'est pas encore disponible</strong>
        <span className="discret">
          {estProprio
            ? 'Elle est générée une fois le paiement confirmé.'
            : 'Elle est délivrée dès que votre propriétaire a confirmé le paiement.'}
        </span>
        <Bouton to={estProprio ? `/proprio/paiements/${p.id}` : `/paiement/${p.id}`}>
          {estProprio ? 'Voir le paiement' : 'Suivre mon paiement'}
        </Bouton>
      </Carte>
    );
  }

  return (
    <>
      <div className="confirmation">
        <div className="rond-coche"><IcCoche taille={30} /></div>
        <h2 style={{ fontSize: 20 }}>Loyer payé</h2>
        <p className="discret">{majuscule(moisAnnee(p.mois))} · {fcfa(p.montant)} FCFA</p>
      </div>
      <Carte className="compacte">
        <LigneInfo libelle="Facture" valeur={p.facture_numero} />
        <LigneInfo libelle="Logement" valeur={p.logement.court} />
        <LigneInfo libelle="Locataire" valeur={p.locataire.nom_complet} />
        <LigneInfo libelle="Payé le" valeur={jourMoisAnnee(p.valide_le)} />
        <LigneInfo libelle="Opérateur" valeur={p.operateur_libelle} />
        <LigneInfo libelle="Numéro" valeur={afficherTel(p.numero_mobile)} />
        <LigneInfo libelle="Référence" valeur={p.reference} />
        <hr className="sep" />
        <LigneInfo libelle="Montant payé" valeur={`${fcfa(p.montant)} FCFA`} fort />
      </Carte>
      <Bouton onClick={async () => enregistrer(await obtenirPdf(p.id), `quittance-${p.facture_numero}.pdf`)}>
        <IcTelecharger taille={20} />
        Télécharger la quittance (PDF)
      </Bouton>
      {estProprio ? (
        <Bouton variante="secondaire" to={`/proprio/paiements/${p.id}`}>
          Voir la capture du paiement
        </Bouton>
      ) : (
        <Bouton variante="secondaire" to="/">Retour à l'accueil</Bouton>
      )}
    </>
  );
}

export default function Quittance() {
  const { paiementId } = useParams();
  const { utilisateur } = useAuth();
  const estProprio = utilisateur?.role === 'proprietaire';
  const etat = useDonnees(`/paiements/${paiementId}/`);

  return (
    <Ecran
      titre="Quittance"
      retour={estProprio ? '/proprio/profil/historique' : '/factures'}
      aide={!estProprio}
    >
      <Etat etat={etat}>{(p) => <Recu p={p} estProprio={estProprio} />}</Etat>
    </Ecran>
  );
}
