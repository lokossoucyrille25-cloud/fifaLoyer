import { useState } from 'react';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcDroite, IcGauche, IcTelecharger } from '../../composants/icones.jsx';
import { Bouton, Carte, Etat, LigneInfo } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { telechargerExportCsv } from '../../lib/fichiers.js';
import { fcfa } from '../../lib/format.js';

export default function BilanProprio() {
  const anneeActuelle = new Date().getFullYear();
  const [annee, setAnnee] = useState(anneeActuelle);
  const etat = useDonnees(`/proprio/bilan/?annee=${annee}`);

  return (
    <Ecran titre="Bilan annuel" sousTitre="Encaissements, occupation et export comptable" retour="/proprio">
      <div className="navigation-mois">
        <button
          type="button"
          className="bouton-rond"
          aria-label="Année précédente"
          onClick={() => setAnnee((a) => a - 1)}
        >
          <IcGauche taille={20} />
        </button>
        <strong>Année {annee}</strong>
        <button
          type="button"
          className="bouton-rond"
          aria-label="Année suivante"
          disabled={annee >= anneeActuelle}
          style={annee >= anneeActuelle ? { opacity: 0.4 } : undefined}
          onClick={() => setAnnee((a) => a + 1)}
        >
          <IcDroite taille={20} />
        </button>
      </div>

      <Etat etat={etat}>
        {(b) => {
          const maxMois = Math.max(...b.mois.map((m) => Math.max(m.attendu, m.encaisse)), 1);
          return (
            <>
              <Carte className="carte-verte">
                <span style={{ fontSize: 13, fontWeight: 700 }}>Encaissé en {b.annee}</span>
                <div className="montant">{fcfa(b.total_encaisse)} <small>FCFA</small></div>
                <div style={{ fontSize: 13, fontWeight: 500 }}>
                  sur {fcfa(b.total_attendu)} FCFA facturés · {b.nb_quittances} quittance{b.nb_quittances > 1 ? 's' : ''}
                </div>
              </Carte>

              <div className="grille-kpi">
                <div className="carte-kpi">
                  <span className="etiquette">Taux d'occupation</span>
                  <strong>{b.taux_occupation} %</strong>
                  <span className="petit">{b.logements_occupes} / {b.total_logements} logements</span>
                </div>
                <div className="carte-kpi">
                  <span className="etiquette">Revenu net</span>
                  <strong style={{ color: 'var(--vert)' }}>{fcfa(b.revenu_net)} F</strong>
                  <span className="petit">Dépenses : {fcfa(b.total_depenses)} FCFA</span>
                </div>
                <div className="carte-kpi">
                  <span className="etiquette">Reste à encaisser</span>
                  <strong style={{ color: b.total_impaye > 0 ? 'var(--rouge-texte)' : 'var(--encre)' }}>
                    {fcfa(b.total_impaye)} F
                  </strong>
                  <span className="petit">Sur factures publiées</span>
                </div>
                <div className="carte-kpi">
                  <span className="etiquette">Travaux / Pannes</span>
                  <strong>{fcfa(b.total_depenses)} F</strong>
                  <span className="petit">Total enregistré en {b.annee}</span>
                </div>
              </div>

              <Carte>
                <div className="entre">
                  <h2>Évolution mensuelle</h2>
                  <span className="petit">Vert : encaissé · Gris : attendu</span>
                </div>
                <div className="barres-annuelles" role="img" aria-label={`Encaissements mensuels ${b.annee}`}>
                  {b.mois.map((m) => (
                    <div key={m.mois} className="barre-an">
                      <div className="col">
                        <div
                          className="col-attendu"
                          style={{ height: m.attendu ? Math.max(4, Math.round((m.attendu / maxMois) * 100)) : 0 }}
                        />
                        <div
                          className="col-encaisse"
                          style={{ height: m.encaisse ? Math.max(4, Math.round((m.encaisse / maxMois) * 100)) : 0 }}
                        />
                      </div>
                      <span>{m.libelle}</span>
                    </div>
                  ))}
                </div>
              </Carte>

              <Bouton onClick={() => telechargerExportCsv(b.annee)}>
                <IcTelecharger taille={20} />
                Exporter l'année {b.annee} (CSV / Excel)
              </Bouton>

              <Carte className="compacte">
                <h2>Détail mois par mois</h2>
                {b.mois
                  .filter((m) => m.attendu > 0 || m.encaisse > 0 || m.depenses > 0)
                  .map((m) => (
                    <LigneInfo
                      key={m.mois}
                      libelle={`${m.libelle} ${b.annee}`}
                      valeur={`${fcfa(m.encaisse)} / ${fcfa(m.attendu)} FCFA`}
                    />
                  ))}
                {b.mois.every((m) => m.attendu === 0 && m.encaisse === 0 && m.depenses === 0) && (
                  <span className="discret">Aucune facture enregistrée pour {b.annee}.</span>
                )}
              </Carte>
            </>
          );
        }}
      </Etat>
    </Ecran>
  );
}
