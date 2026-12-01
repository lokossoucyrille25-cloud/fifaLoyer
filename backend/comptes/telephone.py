import re


def normaliser(valeur):
    """Garde les chiffres, enlève l'indicatif 229, complète les anciens numéros à 8 chiffres."""
    chiffres = re.sub(r"\D", "", valeur or "")
    if chiffres.startswith("00229"):
        chiffres = chiffres[5:]
    elif chiffres.startswith("229") and len(chiffres) > 10:
        chiffres = chiffres[3:]
    if len(chiffres) == 8:
        chiffres = "01" + chiffres
    return chiffres


def normaliser_10(valeur):
    """Normalise un numéro complet sans compléter un 01xx tronqué."""
    chiffres = re.sub(r"\D", "", valeur or "")
    if chiffres.startswith("00229"):
        chiffres = chiffres[5:]
    elif chiffres.startswith("229") and len(chiffres) > 10:
        chiffres = chiffres[3:]
    if len(chiffres) == 8 and not chiffres.startswith("01"):
        chiffres = "01" + chiffres
    return chiffres


def afficher(valeur):
    n = normaliser(valeur)
    if len(n) != 10:
        return n
    return " ".join(n[i : i + 2] for i in range(0, 10, 2))


def pour_whatsapp(valeur):
    n = normaliser(valeur)
    return "229" + n if n else ""
