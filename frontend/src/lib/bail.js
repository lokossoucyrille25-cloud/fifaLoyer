export const CHAMPS_BAIL = [
  ['loyer', 'Loyer mensuel (FCFA)', 'Montant du loyer, sans les charges.'],
  ['prix_kwh', 'Prix du kWh (FCFA)', "Appliqué à la consommation d'électricité relevée."],
  ['prix_m3', "Prix du m³ d'eau (FCFA)", "Appliqué à la consommation d'eau relevée."],
  ['autres_charges', 'Autres charges (FCFA par mois)', "Ordures, gardiennage… Mettez 0 s'il n'y en a pas."],
  ['jour_echeance', "Jour d'échéance", 'Le loyer est à payer avant ce jour du mois (de 1 à 28).'],
  ['delai_grace', 'Délai de grâce (jours)', 'Jours de retard sans pénalité.'],
  ['penalite_par_jour', 'Pénalité par jour de retard (FCFA)', 'Ajoutée automatiquement après le délai de grâce. 0 pour ne pas en appliquer.'],
  ['plafond_penalite', 'Plafond de la pénalité (FCFA)', 'Laissez vide pour ne pas plafonner.'],
];

export const enTexte = (v) => (v === null || v === undefined ? '' : String(v).replace('.', ','));

export function valeursInitialesBail(bail = null) {
  if (bail) {
    return {
      ...Object.fromEntries(CHAMPS_BAIL.map(([cle]) => [cle, enTexte(bail[cle])])),
      caution: enTexte(bail.caution ?? 0),
    };
  }
  return {
    loyer: '',
    caution: '0',
    prix_kwh: '150',
    prix_m3: '400',
    autres_charges: '0',
    jour_echeance: '28',
    delai_grace: '3',
    penalite_par_jour: '0',
    plafond_penalite: '',
  };
}

export function validerConditionsBail(valeurs, { loyerObligatoire = false } = {}) {
  const corps = {};
  const erreurs = {};
  for (const [cle, libelle] of CHAMPS_BAIL) {
    const brut = String(valeurs[cle] ?? '').trim().replace(/\s/g, '').replace(',', '.');
    if (cle === 'plafond_penalite' && brut === '') {
      corps[cle] = null;
      continue;
    }
    const n = Number(brut);
    if (brut === '' || Number.isNaN(n) || n < 0 || !Number.isInteger(n)) {
      erreurs[cle] = `Saisissez un nombre entier pour « ${libelle} ».`;
      continue;
    }
    corps[cle] = n;
  }
  if (valeurs.caution !== undefined) {
    const brutCaution = String(valeurs.caution ?? '').trim().replace(/\s/g, '').replace(',', '.');
    if (brutCaution === '') {
      corps.caution = 0;
    } else {
      const c = Number(brutCaution);
      if (Number.isNaN(c) || c < 0 || !Number.isInteger(c)) {
        erreurs.caution = 'Saisissez un nombre entier pour « Dépôt de garantie (caution) ».';
      } else {
        corps.caution = c;
      }
    }
  }
  if (loyerObligatoire && !erreurs.loyer && corps.loyer <= 0) {
    erreurs.loyer = 'Le loyer doit être supérieur à 0.';
  }
  if (!erreurs.jour_echeance && (corps.jour_echeance < 1 || corps.jour_echeance > 28)) {
    erreurs.jour_echeance = "Le jour d'échéance doit être entre 1 et 28.";
  }
  return { corps, erreurs };
}
