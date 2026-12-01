import { useParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { Bouton, Carte, Etat, LigneInfo, Pastille } from '../../composants/ui.jsx';
import { useToast } from '../../contexte.jsx';
import { useDonnees } from '../../hooks.js';
import { patch } from '../../lib/api.js';
import { fcfa } from '../../lib/format.js';
import { FormulaireLogement } from './NouveauLogement.jsx';

export default function LogementDetail() {
  const { id } = useParams();
  const afficher = useToast();
  const etat = useDonnees(`/proprio/logements/${id}/`);

  return (
    <Ecran titre="Modifier le logement" retour="/proprio/locataires?onglet=logements">
      <Etat etat={etat}>
        {(logement) => (
          <>
            <Carte className="compacte">
              <div className="entre">
                <strong>Occupation</strong>
                <Pastille
                  libelle={logement.bail_actif ? 'Occupé' : 'Libre'}
                  ton={logement.bail_actif ? 'vert' : 'ambre'}
                />
              </div>
              {logement.bail_actif ? (
                <>
                  <LigneInfo libelle="Locataire" valeur={logement.bail_actif.locataire} />
                  <LigneInfo libelle="Loyer" valeur={`${fcfa(logement.bail_actif.loyer)} FCFA`} />
                  <Bouton variante="secondaire" to={`/proprio/locataires/${logement.bail_actif.id}`}>
                    Voir le bail et les tarifs
                  </Bouton>
                </>
              ) : (
                <Bouton to={`/proprio/baux/nouveau?logement=${logement.id}`}>
                  Attribuer un bail sur ce logement
                </Bouton>
              )}
            </Carte>

            <FormulaireLogement
              key={logement.id}
              initial={logement}
              libelleBouton="Enregistrer les modifications"
              onValider={async (corps) => {
                await patch(`/proprio/logements/${logement.id}/`, corps);
                afficher('Logement mis à jour');
                await etat.recharger();
              }}
            />
          </>
        )}
      </Etat>
    </Ecran>
  );
}
