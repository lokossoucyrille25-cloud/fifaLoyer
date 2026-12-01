from decimal import Decimal

NBSP = " "
MOIS = [
    "janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre",
]


def fcfa(montant):
    return f"{int(montant):,}".replace(",", NBSP)


def nombre(valeur):
    """80.0 -> '80', 9.5 -> '9,5', 4298.0 -> '4 298'"""
    d = Decimal(valeur).quantize(Decimal("0.1"))
    entier, _, decimale = f"{d:f}".partition(".")
    entier = f"{int(entier):,}".replace(",", NBSP)
    return entier if decimale in ("", "0") else f"{entier},{decimale}"


def nom_mois(d):
    return MOIS[d.month - 1]


def mois_annee(d):
    return f"{MOIS[d.month - 1]} {d.year}"


def jour_mois(d):
    return f"{d.day} {MOIS[d.month - 1]}"


def jour_mois_annee(d):
    return f"{d.day} {MOIS[d.month - 1]} {d.year}"
