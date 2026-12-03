import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcAppareil, IcEclair, IcGoutte, IcSuivant } from '../../composants/icones.jsx';
import { Bouton, Etat, Onglets, Pastille, Vide } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { majuscule, nombre, nomMois } from '../../lib/format.js';

const ONGLETS = [
  { id: 'a_valider', libelle: 'À valider' },
  { id: 'valides', libelle: 'Validés' },
];

export default function Releves() {
  const [onglet, setOnglet] = useState('a_valider');
  const etat = useDonnees(`/releves/?etat=${onglet}`);

  return (
    <Ecran titre="Relevés" sousTitre="Comparez l'index avec la photo" nav="proprio">
      <Bouton to="/proprio/releves/nouveau">
        <IcAppareil taille={20} />
        Saisir un relevé
      </Bouton>
      <Onglets options={ONGLETS} valeur={onglet} onChange={setOnglet} etiquette="Relevés" />
      <Etat etat={etat}>
        {(releves) =>
          releves.length ? (
            <div className="grille-items">
              {releves.map((r) => (
                <Link key={r.id} to={`/proprio/releves/${r.id}`} className="item-liste">
                  <span className="rond-icone">{r.type === 'elec' ? <IcEclair taille={18} /> : <IcGoutte taille={18} />}</span>
                  <span className="plein">
                    <strong>{r.locataire.nom_complet}</strong>
                    <span className="petit">
                      {r.type === 'elec' ? 'Électricité' : 'Eau'} · {majuscule(nomMois(r.mois))} · {nombre(r.consommation)} {r.unite}
                    </span>
                  </span>
                  <Pastille statut={r.statut} />
                  <IcSuivant taille={18} />
                </Link>
              ))}
            </div>
          ) : (
            <Vide
              titre={onglet === 'a_valider' ? 'Aucun relevé à valider' : 'Aucun relevé validé'}
              texte={onglet === 'a_valider' ? 'Les relevés saisis par vos locataires arriveront ici.' : undefined}
            />
          )
        }
      </Etat>
    </Ecran>
  );
}
