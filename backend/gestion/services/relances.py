from urllib.parse import quote

from django.utils import timezone

from comptes import telephone as tel

from .. import calcul
from ..erreurs import ErreurMetier
from ..models import Facture, Relance
from . import formats, notifications


def _pluriel(n, mot):
    return f"{n} {mot}{'s' if n > 1 else ''}"


def messages(facture, aujourdhui=None):
    """Les textes proposés au propriétaire. Retard et dernier avis n'existent qu'une fois l'échéance passée."""
    aujourdhui = aujourdhui or timezone.localdate()
    bail = facture.bail
    prenom = bail.locataire.prenom
    mois = formats.nom_mois(facture.mois)
    retard = facture.jours_de_retard(aujourdhui)
    penalite = facture.penalite_actuelle(aujourdhui)
    debut = calcul.debut_penalites(facture.date_echeance, bail.delai_grace)
    verbe = "était attendu" if retard else "est attendu"

    liste = [
        {
            "modele": Relance.AMICAL,
            "libelle": "Rappel amical",
            "message": (
                f"Bonjour {prenom}, petit rappel : le loyer de {mois} "
                f"({formats.fcfa(facture.base)} FCFA) {verbe} le {facture.date_echeance.day}. "
                "Vous pouvez payer dans l'application. Merci !"
            ),
        }
    ]
    if retard > 0:
        texte = (
            f"Bonjour {prenom}, votre loyer de {mois} ({formats.fcfa(facture.base)} FCFA) "
            f"est en retard de {_pluriel(retard, 'jour')}."
        )
        if bail.penalite_par_jour and penalite:
            texte += (
                f" Une pénalité de {formats.fcfa(bail.penalite_par_jour)} FCFA par jour "
                f"s'applique depuis le {formats.jour_mois(debut)} : "
                f"{formats.fcfa(penalite)} FCFA à ce jour."
            )
        elif bail.penalite_par_jour:
            texte += (
                f" Une pénalité de {formats.fcfa(bail.penalite_par_jour)} FCFA par jour "
                f"s'appliquera à partir du {formats.jour_mois(debut)}."
            )
        texte += " Merci de régler dans l'application."
        liste.append({"modele": Relance.RETARD, "libelle": "Retard", "message": texte})

        pen_texte = ", pénalités comprises" if penalite else ""
        liste.append(
            {
                "modele": Relance.DERNIER_AVIS,
                "libelle": "Dernier avis",
                "message": (
                    f"Bonjour {prenom}, dernier avis : le loyer de {mois} reste impayé "
                    f"({formats.fcfa(facture.total(aujourdhui))} FCFA{pen_texte}). "
                    "Merci de payer sans attendre ou de me contacter aujourd'hui."
                ),
            }
        )
    return liste


def lien_whatsapp(telephone, message):
    # wa.me ouvre WhatsApp avec le message prêt, depuis le numéro de celui qui l'ouvre
    return f"https://wa.me/{tel.pour_whatsapp(telephone)}?text={quote(message)}"


def relancer(facture, modele, par):
    if not facture.publiee or facture.statut == Facture.PAYEE:
        raise ErreurMetier("Cette facture n'a pas besoin de relance.", code="statut_invalide")
    choix = {m["modele"]: m for m in messages(facture)}
    if modele not in choix:
        raise ErreurMetier("Ce modèle de message n'est pas disponible.", code="modele_invalide", statut=400)

    texte = choix[modele]["message"]
    relance = Relance.objects.create(facture=facture, modele=modele, message=texte, envoyee_par=par)
    notifications.notifier(
        facture.bail.locataire,
        "relance",
        f"Message de votre propriétaire : loyer de {formats.nom_mois(facture.mois)} à régler",
        texte,
        lien=f"/factures/{facture.pk}",
    )
    return relance, lien_whatsapp(facture.bail.locataire.telephone, texte)
