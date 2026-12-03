import { Link } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcDocument } from '../../composants/icones.jsx';
import { Etat, Vide } from '../../composants/ui.jsx';
import { useAuth } from '../../contexte.jsx';
import { useDonnees } from '../../hooks.js';
import { fcfa, jourMoisAnnee, majuscule, moisAnnee } from '../../lib/format.js';

export default function Historique() {
  const { utilisateur } = useAuth();
  const estProprio = utilisateur?.role === 'proprietaire';
  const etat = useDonnees('/paiements/?etat=confirmes');

  return (
    <Ecran
      titre={estProprio ? 'Historique des encaissements' : 'Historique des paiements'}
      retour={estProprio ? '/proprio/profil' : '/profil'}
      aide={!estProprio}
    >
      <Etat etat={etat}>
        {(paiements) =>
          paiements.length ? (
            <div className="grille-items">
              {paiements.map((p) => (
                <Link
                  key={p.id}
                  to={estProprio ? `/proprio/quittance/${p.id}` : `/quittance/${p.id}`}
                  className="item-liste"
                >
                  <span className="rond-icone"><IcDocument taille={18} /></span>
                  <span className="plein">
                    <strong>
                      {estProprio ? `${p.locataire.nom_complet} · ${p.logement.court}` : majuscule(moisAnnee(p.mois))}
                    </strong>
                    <span className="petit">
                      {estProprio ? `${majuscule(moisAnnee(p.mois))} · ` : ''}
                      {p.operateur_libelle} · payé le {jourMoisAnnee(p.valide_le)}
                    </span>
                  </span>
                  <strong style={{ fontSize: 14 }}>{fcfa(p.montant)} FCFA</strong>
                </Link>
              ))}
            </div>
          ) : (
            <Vide
              titre={estProprio ? 'Aucun encaissement pour le moment' : 'Aucun paiement pour le moment'}
              texte={
                estProprio
                  ? 'Les loyers confirmés apparaîtront ici avec leur quittance.'
                  : 'Vos loyers payés apparaîtront ici, avec leur quittance.'
              }
            />
          )
        }
      </Etat>
    </Ecran>
  );
}
