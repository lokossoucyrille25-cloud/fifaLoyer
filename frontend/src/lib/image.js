// Réduit la photo avant de la garder : une photo de téléphone fait 3 à 6 Mo, 1280 px suffisent
// pour lire un compteur et l'envoi reste rapide en 3G.
export async function reduire(fichier, { cote = 1280, qualite = 0.72 } = {}) {
  if (!fichier.type.startsWith('image/')) return fichier;
  try {
    const bitmap = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
    const echelle = Math.min(1, cote / Math.max(bitmap.width, bitmap.height));
    const toile = document.createElement('canvas');
    toile.width = Math.round(bitmap.width * echelle);
    toile.height = Math.round(bitmap.height * echelle);
    toile.getContext('2d').drawImage(bitmap, 0, 0, toile.width, toile.height);
    bitmap.close?.();
    const reduit = await new Promise((resolve) => toile.toBlob(resolve, 'image/jpeg', qualite));
    return reduit && reduit.size < fichier.size ? reduit : fichier;
  } catch {
    return fichier;
  }
}
