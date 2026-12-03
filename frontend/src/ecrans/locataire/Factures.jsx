import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ecran } from '../../composants/Ecran.jsx';
import { IcSuivant } from '../../composants/icones.jsx';
import { Etat, Onglets, Pastille, Vide } from '../../composants/ui.jsx';
import { useDonnees } from '../../hooks.js';
import { fcfa, majuscule, nomMois } from '../../lib/format.js';

const ONGLETS = [
  { id: 'toutes', libelle: 'Toutes' },
  { id: 'a_payer', libelle: 'À payer' },
  { id: 'payees', libelle: 'Payées' },
];

const filtres = {
  toutes: () => true,
  a_payer: (f) => f.statut !== 'payee',
  payees: (f) => f.statut === 'payee',
};

export default function Factures() {
  const etat = useDonnees('/factures/');
  const [onglet, setOnglet] = useState('toutes');

  return (
    <Ecran titre="Mes factures" nav="locataire" aide>
      <Onglets options={ONGLETS} valeur={onglet} onChange={setOnglet} etiquette="Filtrer les factures" />
      <Etat etat={etat}>
        {(factures) => {
          const liste = factures.filter(filtres[onglet]);
          if (!liste.length) {
            return <Vide titre="Aucune facture ici" texte="Les factures apparaissent après la validation de vos relevés." />;
          }
          return (
            <div className="grille-items">
              {liste.map((f) => (
                <Link key={f.id} to={`/factures/${f.id}`} className="item-liste">
                  <span className="plein">
                    <strong>{majuscule(nomMois(f.mois))} {f.mois.slice(0, 4)}</strong>
                    <span className="petit">{f.numero} · {fcfa(f.total)} FCFA</span>
                  </span>
                  <Pastille statut={f.statut} />
                  <IcSuivant taille={18} />
                </Link>
              ))}
            </div>
          );
        }}
      </Etat>
    </Ecran>
  );
}
