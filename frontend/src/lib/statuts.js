const STATUTS = {
  a_payer: ['À payer', 'ambre'],
  en_verification: ['En vérification', 'ambre'],
  payee: ['Payée', 'vert'],
  en_retard: ['En retard', 'rouge'],
  brouillon: ['À publier', 'gris'],
  en_attente: ['À valider', 'ambre'],
  valide: ['Validé', 'vert'],
  refuse: ['Refusé', 'rouge'],
  en_conflit: ['En conflit', 'rouge'],
  remplace: ['Remplacé', 'gris'],
  // côté propriétaire, on parle du loyer (masculin)
  paye: ['Payé', 'vert'],
  // signalements / pannes
  signale: ['Signalé', 'rouge'],
  en_cours: ['En cours', 'ambre'],
  resolu: ['Résolu', 'vert'],
};

export function infoStatut(code) {
  const [libelle, ton] = STATUTS[code] || [code, 'gris'];
  return { libelle, ton };
}

export const OPERATEURS = [
  { id: 'mtn', nom: 'MTN MoMo' },
  { id: 'moov', nom: 'Moov Money' },
  { id: 'celtiis', nom: 'Celtiis Cash' },
];

export const MOYENS_HORS_LIGNE = [
  { id: 'especes', nom: 'Espèces' },
  { id: 'virement', nom: 'Virement bancaire' },
  ...OPERATEURS,
];

export const nomOperateur = (id) => MOYENS_HORS_LIGNE.find((o) => o.id === id)?.nom || id;
