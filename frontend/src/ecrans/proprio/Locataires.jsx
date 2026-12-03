import { Link, useSearchParams } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcSuivant } from '../../composants/icones.jsx';
import { Avatar, Bouton, Etat, Onglets, Pastille, Vide } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { fcfa, jourMoisAnnee } from '../../lib/format.js';

const ONGLETS = [
  { id: 'locataires', libelle: 'Locataires' },
  { id: 'logements', libelle: 'Logements' },
  { id: 'archives', libelle: 'Archives' },
];

export default function Locataires() {
  const [params, setParams] = useSearchParams();
  const brute = params.get('onglet');
  const onglet = brute === 'logements' || brute === 'archives' ? brute : 'locataires';
  const locataires = useDonnees('/proprio/locataires/');
  const logements = useDonnees('/proprio/logements/');
  const archives = useDonnees(onglet === 'archives' ? '/proprio/baux/?etat=clotures' : null);

  return (
    <Ecran titre="Locataires & biens" sousTitre="Gérez vos logements, locataires et archives" nav="proprio">
      <Onglets
        options={ONGLETS}
        valeur={onglet}
        onChange={(o) => setParams(o === 'locataires' ? {} : { onglet: o }, { replace: true })}
        etiquette="Gestion"
      />

      {onglet === 'locataires' ? (
        <>
          <div className="actions-ligne">
            <Bouton to="/proprio/locataires/nouveau">Ajouter un locataire</Bouton>
            <Bouton variante="secondaire" to="/proprio/baux/nouveau">Attribuer un bail</Bouton>
          </div>
          <Etat etat={locataires}>
            {(liste) =>
              liste.length ? (
                <div className="grille-items">
                  {liste.map((l) => (
                    <Link
                      key={l.id}
                      to={l.bail_actif ? `/proprio/locataires/${l.bail_actif.id}` : `/proprio/baux/nouveau?locataire=${l.id}`}
                      className="item-liste"
                    >
                      <Avatar texte={l.initiales} />
                      <span className="plein">
                        <strong>{l.nom_complet}</strong>
                        <span className="petit">
                          {l.bail_actif
                            ? `${l.bail_actif.logement} · loyer ${fcfa(l.bail_actif.loyer)} FCFA`
                            : `${l.telephone_affiche} · sans logement attribué`}
                        </span>
                      </span>
                      <Pastille
                        libelle={l.bail_actif ? 'Bail actif' : 'Sans bail'}
                        ton={l.bail_actif ? 'vert' : 'ambre'}
                      />
                      <IcSuivant taille={18} />
                    </Link>
                  ))}
                </div>
              ) : (
                <Vide
                  titre="Aucun locataire"
                  texte="Ajoutez votre premier locataire puis attribuez-lui un logement et un bail."
                />
              )
            }
          </Etat>
        </>
      ) : onglet === 'logements' ? (
        <>
          <Bouton to="/proprio/logements/nouveau">Ajouter un logement</Bouton>
          <Etat etat={logements}>
            {(liste) =>
              liste.length ? (
                <div className="grille-items">
                  {liste.map((g) => (
                    <Link
                      key={g.id}
                      to={`/proprio/logements/${g.id}`}
                      className="item-liste"
                    >
                      <span className="plein">
                        <strong>{g.nom}</strong>
                        <span className="petit">
                          Code {g.code}{g.ville ? ` · ${g.ville}` : ''}
                          {g.bail_actif ? ` · occupé par ${g.bail_actif.locataire}` : ''}
                        </span>
                      </span>
                      <Pastille
                        libelle={g.bail_actif ? 'Occupé' : 'Libre'}
                        ton={g.bail_actif ? 'vert' : 'ambre'}
                      />
                      <IcSuivant taille={18} />
                    </Link>
                  ))}
                </div>
              ) : (
                <Vide
                  titre="Aucun logement"
                  texte="Ajoutez un appartement, un studio ou une villa pour pouvoir y attribuer un bail."
                />
              )
            }
          </Etat>
        </>
      ) : (
        <Etat etat={archives}>
          {(liste) =>
            liste.length ? (
              liste.map((b) => (
                <Link key={b.id} to={`/proprio/locataires/${b.id}`} className="item-liste">
                  <Avatar texte={b.locataire.initiales} />
                  <span className="plein">
                    <strong>{b.locataire.nom_complet}</strong>
                    <span className="petit">
                      {b.logement.court} · du {jourMoisAnnee(b.date_debut)}
                      {b.date_fin ? ` au ${jourMoisAnnee(b.date_fin)}` : ''}
                    </span>
                    {b.caution > 0 && (
                      <span className="petit">
                        Caution restituée : {fcfa(b.caution_a_restituer)} FCFA
                      </span>
                    )}
                  </span>
                  <Pastille libelle="Clôturé" ton="gris" />
                  <IcSuivant taille={18} />
                </Link>
              ))
            ) : (
              <Vide
                titre="Aucun bail clôturé"
                texte="Lorsque vous clôturez un bail, tout son historique et son décompte de caution sont archivés ici."
              />
            )
          }
        </Etat>
      )}
    </Ecran>
  );
}
