import { ErreurReseau, recupererFichier } from './api.js';
import * as db from './db.js';

const cleFichier = (id) => `quittance-${id}`;

// Le PDF est gardé sur le téléphone après le premier téléchargement : il s'ouvre ensuite sans réseau
export async function obtenirPdf(id) {
  return obtenirPdfDocument(cleFichier(id), `/paiements/${id}/quittance/`, "la quittance");
}

export async function obtenirPdfDocument(cle, chemin, libelle = 'le document') {
  try {
    const pdf = await recupererFichier(chemin);
    await db.ecrire('fichiers', pdf, cle);
    return pdf;
  } catch (erreur) {
    const garde = await db.lire('fichiers', cle);
    if (garde) return garde;
    if (erreur instanceof ErreurReseau) {
      throw new Error(`Pas de réseau, et ${libelle} n'est pas encore sur ce téléphone. Réessayez avec du réseau.`);
    }
    throw erreur;
  }
}

export async function telechargerExportCsv(annee) {
  const suffixe = annee ? `?annee=${annee}` : '';
  const blob = await recupererFichier(`/proprio/export/${suffixe}`);
  enregistrer(blob, `loyers-export-${annee || 'complet'}.csv`);
}

export function enregistrer(blob, nom) {
  const url = URL.createObjectURL(blob);
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nom;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
