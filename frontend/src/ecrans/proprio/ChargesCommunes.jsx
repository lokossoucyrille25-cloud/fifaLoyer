import { useEffect, useState } from 'react';
import { Ecran } from '../../composants/Ecran.jsx';
import { Bouton, Carte, Champ, Etat, LigneInfo, Vide } from '../../composants/ui.jsx';
import { useToast } from '../../contexte.jsx';
import { useDonnees, useReseau } from '../../hooks.js';
import { del, post } from '../../lib/api.js';
import { fcfa, majuscule, moisAnnee, moisCourantIso } from '../../lib/format.js';

export default function ChargesCommunes() {
  const afficher = useToast();
  const enLigne = useReseau();
  const charges = useDonnees('/proprio/charges-communes/');
  const baux = useDonnees('/proprio/baux/');

  const [moisYm, setMoisYm] = useState(() => moisCourantIso().slice(0, 7));
  const [libelle, setLibelle] = useState('');
  const [montant, setMontant] = useState('');
  const [repartition, setRepartition] = useState('egale');
  const [selection, setSelection] = useState([]);

  useEffect(() => {
    if (baux.donnees && selection.length === 0) {
      setSelection(baux.donnees.map((b) => b.id));
    }
  }, [baux.donnees]);

  function basculerBail(bailId) {
    setSelection((prev) =>
      prev.includes(bailId) ? prev.filter((x) => x !== bailId) : [...prev, bailId],
    );
  }

  async function creer() {
    const m = Number.parseInt(String(montant || '').replace(/\s/g, ''), 10);
    if (!libelle.trim()) {
      afficher('Saisissez le libellé de la charge.', 'erreur');
      return;
    }
    if (!m || m <= 0) {
      afficher('Saisissez un montant total positif.', 'erreur');
      return;
    }
    if (!selection.length) {
      afficher('Sélectionnez au moins un logement.', 'erreur');
      return;
    }
    await post('/proprio/charges-communes/', {
      mois: `${moisYm}-01`,
      libelle: libelle.trim(),
      montant_total: m,
      repartition,
      baux_ids: selection,
    });
    setLibelle('');
    setMontant('');
    afficher('Charge commune répartie sur les factures du mois');
    await charges.recharger();
  }

  async function supprimer(id) {
    await del(`/proprio/charges-communes/${id}/`);
    afficher('Charge commune supprimée');
    await charges.recharger();
  }

  return (
    <Ecran titre="Charges communes" retour="/proprio">
      <Carte>
        <h2>Répartir une facture commune</h2>
        <p className="discret">
          Eau partagée, gardiennage, vidange ou entretien : la somme est divisée automatiquement entre les logements choisis.
        </p>
        <Champ
          libelle="Mois concerné"
          type="month"
          value={moisYm}
          onChange={(e) => setMoisYm(e.target.value)}
        />
        <Champ
          libelle="Libellé"
          placeholder="Ex : Gardiennage, vidange fosse, compteur commun..."
          value={libelle}
          onChange={(e) => setLibelle(e.target.value)}
        />
        <Champ
          libelle="Montant total à répartir (FCFA)"
          inputMode="numeric"
          placeholder="Ex : 30000"
          value={montant}
          onChange={(e) => setMontant(e.target.value)}
        />
        <label className="champ">
          <span>Mode de répartition</span>
          <select value={repartition} onChange={(e) => setRepartition(e.target.value)}>
            <option value="egale">À parts égales entre logements</option>
            <option value="loyer">Proportionnelle au loyer</option>
          </select>
        </label>

        {baux.donnees?.length > 0 && (
          <div className="colonne">
            <span className="etiquette">Logements inclus</span>
            {baux.donnees.map((b) => (
              <label key={b.id} className={`choix${selection.includes(b.id) ? ' actif' : ''}`}>
                <input
                  type="checkbox"
                  checked={selection.includes(b.id)}
                  onChange={() => basculerBail(b.id)}
                />
                <span className="plein">
                  {b.logement.court} · {b.locataire.nom_complet}
                </span>
                <span className="petit">{fcfa(b.loyer)} FCFA</span>
              </label>
            ))}
          </div>
        )}

        <Bouton onClick={creer} desactive={!enLigne || !baux.donnees?.length}>
          Répartir la charge
        </Bouton>
      </Carte>

      <h2 className="titre-section">Historique des répartitions</h2>
      <Etat etat={charges}>
        {(liste) =>
          liste.length ? (
            liste.map((c) => (
              <Carte key={c.id} className="compacte">
                <div className="entre">
                  <strong>{c.libelle}</strong>
                  <strong>{fcfa(c.montant_total)} FCFA</strong>
                </div>
                <span className="petit">
                  {majuscule(moisAnnee(c.mois))} · {c.repartition_libelle}
                </span>
                {c.parts.map((p) => (
                  <LigneInfo
                    key={p.id}
                    libelle={`${p.logement} (${p.locataire})`}
                    valeur={`${fcfa(p.montant)} FCFA`}
                  />
                ))}
                <Bouton
                  variante="petit rouge"
                  desactive={!enLigne}
                  onClick={() => supprimer(c.id)}
                >
                  Supprimer cette répartition
                </Bouton>
              </Carte>
            ))
          ) : (
            <Vide
              titre="Aucune charge commune"
              texte="Ajoutez une dépense partagée pour la répartir automatiquement sur les factures."
            />
          )
        }
      </Etat>
    </Ecran>
  );
}
