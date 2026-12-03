import { useState } from 'react';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcAppareil } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, LigneInfo, Onglets, Vide } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { fcfa, majuscule, moisAnnee, nomMois, variation } from '../../lib/format.js';

const TYPES = [
  { id: 'electricite', libelle: 'Électricité' },
  { id: 'eau', libelle: 'Eau' },
  { id: 'autres', libelle: 'Autres' },
  { id: 'charges_communes', libelle: 'Communes' },
];
const TITRES = {
  electricite: 'Électricité ce mois-ci',
  eau: 'Eau ce mois-ci',
  autres: 'Autres charges ce mois-ci',
  charges_communes: 'Charges communes ce mois-ci',
};
// le type côté relevé n'a pas le même nom que le poste de la facture
const TYPE_RELEVE = { electricite: 'elec', eau: 'eau' };

export default function Charges() {
  const etat = useDonnees('/charges/');
  const [onglet, setOnglet] = useState('electricite');

  return (
    <Ecran titre="Suivi des charges" sousTitre={etat.donnees && majuscule(moisAnnee(etat.donnees.mois))} nav="locataire" aide>
      {etat.statut === 404 ? (
        <Vide titre="Aucun bail actif" texte="Le suivi des charges apparaîtra dès qu'un logement vous sera attribué." />
      ) : (
        <Etat etat={etat}>
        {({ serie, releves, mois, details_communs: detailsCommuns }) => {
          const valeurs = serie.map((m) => m[onglet] || 0);
          const actuel = valeurs.at(-1);
          const precedent = valeurs.at(-2);
          const max = Math.max(...valeurs, 1);
          const v = variation(actuel, precedent);
          const mois0 = nomMois(serie.at(-2).mois);
          const note =
            v === null ? 'Pas de mois précédent à comparer'
            : v === 0 ? `Identique à ${mois0}`
            : `${Math.abs(v)} % de ${v < 0 ? 'moins' : 'plus'} qu'en ${mois0}`;
          const enAttente = releves.find((r) => r.type === TYPE_RELEVE[onglet] && r.statut === 'en_attente');
          const derniere = serie.at(-1);
          const total =
            derniere.electricite +
            derniere.eau +
            derniere.autres +
            (derniere.charges_communes || 0);

          return (
            <>
              <Onglets options={TYPES} valeur={onglet} onChange={setOnglet} etiquette="Type de charge" />
              <div className="grille-web hero-gauche">
                <Carte>
                  <div>
                    <div className="etiquette">{TITRES[onglet]}</div>
                    <div className="montant moyen">{fcfa(actuel)} <small>FCFA</small></div>
                    <div className="valeur-forte" style={{ fontSize: 13, color: v > 0 ? 'var(--ambre-texte)' : 'var(--vert)' }}>
                      {note}
                    </div>
                    {enAttente && (
                      <div className="petit" style={{ marginTop: 4 }}>
                        Un relevé est en attente de validation : le montant sera mis à jour.
                      </div>
                    )}
                  </div>
                  <div className="barres" role="img" aria-label="Évolution sur 5 mois">
                    {valeurs.map((x, i) => (
                      <div key={serie[i].mois} className={`barre${i === valeurs.length - 1 ? ' courant' : ''}`}>
                        <span>{fcfa(x)}</span>
                        <div style={{ height: Math.max(4, Math.round((x / max) * 90)) }} />
                      </div>
                    ))}
                  </div>
                  <div className="mois-barres">
                    {serie.map((m, i) => (
                      <span key={m.mois} className={i === serie.length - 1 ? 'courant' : ''}>
                        {majuscule(nomMois(m.mois)).slice(0, 4)}{nomMois(m.mois).length > 4 ? '.' : ''}
                      </span>
                    ))}
                  </div>
                </Carte>

                <div className="colonne" style={{ gap: 14 }}>
                  <Carte className="compacte">
                    <h2>Total des charges de {nomMois(mois)}</h2>
                    <LigneInfo libelle="Électricité" valeur={`${fcfa(derniere.electricite)} FCFA`} />
                    <LigneInfo libelle="Eau" valeur={`${fcfa(derniere.eau)} FCFA`} />
                    <LigneInfo libelle="Autres charges" valeur={`${fcfa(derniere.autres)} FCFA`} />
                    {(derniere.charges_communes || 0) > 0 && (
                      <LigneInfo libelle="Charges communes" valeur={`${fcfa(derniere.charges_communes)} FCFA`} />
                    )}
                    <hr className="sep" />
                    <div className="ligne-info" style={{ fontSize: 15, fontWeight: 800 }}>
                      <span>Total</span>
                      <span style={{ color: 'var(--vert)' }}>{fcfa(total)} FCFA</span>
                    </div>
                  </Carte>

                  {detailsCommuns?.length > 0 && (
                    <Carte className="compacte">
                      <h2>Détail des charges communes</h2>
                      {detailsCommuns.map((p) => (
                        <LigneInfo
                          key={p.id}
                          libelle={`${p.libelle} (${nomMois(p.mois)})`}
                          valeur={`${fcfa(p.montant)} FCFA`}
                        />
                      ))}
                    </Carte>
                  )}

                  <Bouton to="/releve">
                    <IcAppareil taille={20} />
                    Saisir un relevé de compteur
                  </Bouton>
                </div>
              </div>
            </>
          );
        }}
        </Etat>
      )}
    </Ecran>
  );
}
