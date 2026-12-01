"""Régénère toutes les icônes PWA de fifaLoyer dans public/. Demande Pillow (pip install Pillow)."""
from pathlib import Path

from PIL import Image, ImageDraw

VERT = (14, 90, 73)
CREME = (246, 243, 236)
AMBRE = (244, 166, 58)
PUBLIC = Path(__file__).resolve().parent.parent / "public"
DOSSIER = PUBLIC / "icones"


def dessiner(taille, maskable=False, rayon=None):
    if maskable:
        image = Image.new("RGBA", (taille, taille), VERT)
    else:
        image = Image.new("RGBA", (taille, taille), (0, 0, 0, 0))
    d = ImageDraw.Draw(image)
    if not maskable:
        r = rayon if rayon is not None else int(taille * 0.22)
        d.rounded_rectangle([0, 0, taille - 1, taille - 1], radius=r, fill=VERT)

    echelle = 0.80 if maskable else 1.0
    u = (taille * echelle) / 512.0
    marge = (taille * (1.0 - echelle)) / 2.0

    # Maison fifaLoyer : toit, façade, porte et poignée ambre
    d.polygon(
        [
            (marge + 256 * u, marge + 118 * u),
            (marge + 96 * u, marge + 262 * u),
            (marge + 416 * u, marge + 262 * u),
        ],
        fill=CREME,
    )
    d.rectangle([marge + 140 * u, marge + 252 * u, marge + 372 * u, marge + 394 * u], fill=CREME)
    d.rectangle([marge + 226 * u, marge + 296 * u, marge + 286 * u, marge + 394 * u], fill=VERT)
    d.ellipse([marge + 268 * u, marge + 336 * u, marge + 278 * u, marge + 346 * u], fill=AMBRE)
    return image


if __name__ == "__main__":
    DOSSIER.mkdir(parents=True, exist_ok=True)
    for taille in (72, 96, 128, 144, 152, 192, 384, 512):
        dessiner(taille).save(DOSSIER / f"icone-{taille}.png")
    for taille in (192, 512):
        dessiner(taille, maskable=True).save(DOSSIER / f"icone-maskable-{taille}.png")
    dessiner(180, rayon=0).save(DOSSIER / "apple-touch-icon.png")
    dessiner(32, rayon=5).save(PUBLIC / "favicon.png")
    print("Icônes fifaLoyer écrites dans", DOSSIER)
