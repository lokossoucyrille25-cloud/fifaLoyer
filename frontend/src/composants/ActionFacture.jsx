import { Bouton } from './ui.jsx';

// Le bouton principal d'une facture selon l'endroit où en est le paiement
export function ActionFacture({ facture, variante = 'ambre' }) {
  const p = facture.paiement;
  if (facture.statut === 'payee') {
    return p ? (
      <Bouton variante={variante} to={`/quittance/${p.id}`}>Voir la quittance</Bouton>
    ) : null;
  }
  if (p?.statut === 'initie') return <Bouton variante={variante} to={`/paiement/${p.id}`}>Continuer le paiement</Bouton>;
  if (p?.statut === 'preuve_soumise') return <Bouton variante={variante} to={`/paiement/${p.id}`}>Suivre mon paiement</Bouton>;
  return <Bouton variante={variante} to={`/payer/${facture.id}`}>Payer le loyer</Bouton>;
}
