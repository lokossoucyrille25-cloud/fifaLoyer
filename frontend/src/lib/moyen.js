// Opérateur et numéro habituels du locataire, gardés sur son téléphone pour préremplir le paiement
const CLE = 'loyer.moyen';

export function lireMoyen() {
  try {
    return JSON.parse(localStorage.getItem(CLE)) || {};
  } catch {
    return {};
  }
}

export function ecrireMoyen(moyen) {
  try {
    localStorage.setItem(CLE, JSON.stringify(moyen));
  } catch {
    // stockage indisponible : on ne retient simplement rien
  }
}
