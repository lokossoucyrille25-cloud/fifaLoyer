"""Génère toutes les icônes PWA, favicons et le logo d'accueil fifaLoyer depuis les visuels sources."""
import base64
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw

SCRIPTS = Path(__file__).resolve().parent
ASSETS = SCRIPTS / "assets"
PUBLIC = SCRIPTS.parent / "public"
DOSSIER = PUBLIC / "icones"

SOURCE_PRINCIPAL = ASSETS / "logo-principal.jpg"
SOURCE_MASKABLE = ASSETS / "logo-maskable.jpg"


def arrondir(image, taille, ratio_rayon=0.22):
    img = image.convert("RGBA").resize((taille, taille), Image.Resampling.LANCZOS)
    ss = 4
    grand = taille * ss
    masque = Image.new("L", (grand, grand), 0)
    d = ImageDraw.Draw(masque)
    d.rounded_rectangle([0, 0, grand - 1, grand - 1], radius=max(4, int(grand * ratio_rayon)), fill=255)
    img.putalpha(masque.resize((taille, taille), Image.Resampling.LANCZOS))
    return img


def plein(image, taille):
    return image.convert("RGBA").resize((taille, taille), Image.Resampling.LANCZOS)


def ecrire_favicon_svg(img_png):
    tampon = BytesIO()
    img_png.save(tampon, format="PNG", optimize=True)
    b64 = base64.b64encode(tampon.getvalue()).decode("ascii")
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        f'<image width="64" height="64" href="data:image/png;base64,{b64}"/>'
        "</svg>"
    )
    (PUBLIC / "favicon.svg").write_text(svg, encoding="utf-8")


if __name__ == "__main__":
    DOSSIER.mkdir(parents=True, exist_ok=True)
    principal = Image.open(SOURCE_PRINCIPAL)
    maskable = Image.open(SOURCE_MASKABLE)

    for taille in (72, 96, 128, 144, 152, 192, 384, 512):
        arrondir(principal, taille).save(DOSSIER / f"icone-{taille}.png", optimize=True)

    for taille in (192, 512):
        plein(maskable, taille).save(DOSSIER / f"icone-maskable-{taille}.png", optimize=True)

    plein(maskable, 180).save(DOSSIER / "apple-touch-icon.png", optimize=True)
    plein(maskable, 512).save(DOSSIER / "splash-512.png", optimize=True)
    plein(principal, 512).save(PUBLIC / "logo.png", optimize=True)

    fav32 = arrondir(principal, 32, ratio_rayon=0.22)
    fav32.save(PUBLIC / "favicon.png", optimize=True)
    arrondir(principal, 64, ratio_rayon=0.22).save(DOSSIER / "favicon-64.png", optimize=True)
    ecrire_favicon_svg(arrondir(principal, 64, ratio_rayon=0.22))

    print("Icônes et favicon fifaLoyer générés dans", PUBLIC)
