const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];
const NBSP = ' ';

const grouper = (texte) => texte.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);

export function fcfa(montant) {
  return grouper(String(Math.round(Number(montant) || 0)));
}

// 80 -> "80", 9.5 -> "9,5", 4298 -> "4 298"
export function nombre(valeur) {
  const v = Math.round((Number(valeur) || 0) * 10) / 10;
  const [entier, decimale] = String(v).split('.');
  return decimale ? `${grouper(entier)},${decimale}` : grouper(entier);
}

// les dates venues de l'API sont "AAAA-MM-JJ" : on les lit en heure locale, sans décalage de fuseau
export function dateLocale(iso) {
  const [a, m, j] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, j);
}

export const nomMois = (iso) => MOIS[dateLocale(iso).getMonth()];
export const moisAnnee = (iso) => `${nomMois(iso)} ${dateLocale(iso).getFullYear()}`;
export const jourMois = (iso) => `${dateLocale(iso).getDate()} ${nomMois(iso)}`;
export const jourMoisAnnee = (iso) => `${jourMois(iso)} ${dateLocale(iso).getFullYear()}`;
export const majuscule = (texte) => (texte ? texte[0].toUpperCase() + texte.slice(1) : '');

export function joursRestants(iso, maintenant = new Date()) {
  const aujourdhui = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  return Math.round((dateLocale(iso) - aujourdhui) / 86400000);
}

export function depuis(dateHeure, maintenant = new Date()) {
  const d = new Date(dateHeure);
  const jour = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const ecart = Math.round((jour(maintenant) - jour(d)) / 86400000);
  if (ecart <= 0) return "aujourd'hui";
  if (ecart === 1) return 'hier';
  if (ecart < 7) return `il y a ${ecart} jours`;
  return `le ${d.getDate()} ${MOIS[d.getMonth()]}`;
}

export function moisCourantIso(maintenant = new Date()) {
  return `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, '0')}-01`;
}

export function decalerMois(iso, n) {
  const d = dateLocale(iso);
  const total = d.getFullYear() * 12 + d.getMonth() + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

export const initiales = (nom) =>
  String(nom || '').split(/\s+/).filter(Boolean).slice(0, 2).map((m) => m[0].toUpperCase()).join('');

export function estimation(ancien, nouvel, prix) {
  const conso = Math.round((Number(nouvel) - Number(ancien)) * 10) / 10;
  return { conso, montant: Math.round(conso * Number(prix)) };
}

// en % par rapport au mois d'avant ; null s'il n'y a rien à comparer
export function variation(actuel, precedent) {
  if (!precedent) return null;
  return Math.round(((actuel - precedent) / precedent) * 100);
}

export function normaliserTel(valeur) {
  let n = String(valeur || '').replace(/\D/g, '');
  if (n.startsWith('00229')) n = n.slice(5);
  else if (n.startsWith('229') && n.length > 10) n = n.slice(3);
  if (n.length === 8 && !n.startsWith('01')) n = `01${n}`;
  return n;
}

export function afficherTel(valeur) {
  const n = normaliserTel(valeur);
  return n.length === 10 ? n.replace(/(\d{2})(?=\d)/g, '$1 ') : n;
}

export function lienWhatsapp(numeroInternational, texte) {
  return `https://wa.me/${numeroInternational}?text=${encodeURIComponent(texte)}`;
}
