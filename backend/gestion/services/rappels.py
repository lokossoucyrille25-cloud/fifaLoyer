"""Rappels automatiques dans l'application (à lancer une fois par jour : commande rappels_auto)."""
import calendar

from django.utils import timezone

from .. import calcul
from ..models import Bail, Facture, Releve
from . import formats, notifications

JOUR_RAPPEL_RELEVE = 25


def _rappels_loyer(aujourdhui):
    envoyes = 0
    a_payer = Facture.objects.filter(
        publiee=True, statut=Facture.A_PAYER, bail__actif=True
    ).select_related("bail__locataire")
    for facture in a_payer:
        bail = facture.bail
        reste = (facture.date_echeance - aujourdhui).days
        mois = formats.nom_mois(facture.mois)
        lien = f"/factures/{facture.pk}"
        envoyee = None

        if reste == 3:
            envoyee = notifications.notifier(
                bail.locataire, "rappel", "Loyer à payer dans 3 jours",
                f"Votre loyer de {mois} ({formats.fcfa(facture.total(aujourdhui))} FCFA) "
                f"est à régler avant le {formats.jour_mois(facture.date_echeance)}.",
                lien=lien, cle=f"rappel-j3-{facture.pk}",
            )
        elif reste == 0:
            envoyee = notifications.notifier(
                bail.locataire, "rappel", "Loyer à payer aujourd'hui",
                f"Votre loyer de {mois} ({formats.fcfa(facture.total(aujourdhui))} FCFA) arrive à échéance aujourd'hui.",
                lien=lien, cle=f"rappel-j0-{facture.pk}",
            )
        elif bail.penalite_par_jour and aujourdhui == calcul.debut_penalites(
            facture.date_echeance, bail.delai_grace
        ):
            envoyee = notifications.notifier(
                bail.locataire, "retard", "Une pénalité de retard s'applique",
                f"Votre loyer de {mois} n'est pas réglé. Une pénalité de "
                f"{formats.fcfa(bail.penalite_par_jour)} FCFA par jour s'ajoute depuis aujourd'hui.",
                lien=lien, cle=f"retard-{facture.pk}",
            )
        envoyes += 1 if envoyee else 0
    return envoyes


def _rappels_releves(aujourdhui):
    if aujourdhui.day < JOUR_RAPPEL_RELEVE:
        return 0
    mois = aujourdhui.replace(day=1)
    envoyes = 0
    for bail in Bail.objects.filter(actif=True).select_related("locataire"):
        recus = set(
            Releve.objects.filter(bail=bail, mois=mois)
            .exclude(statut__in=[Releve.REFUSE, Releve.REMPLACE])
            .values_list("type", flat=True)
        )
        if {Releve.ELEC, Releve.EAU} <= recus:
            continue
        envoyee = notifications.notifier(
            bail.locataire, "rappel_releve", "Relevés de compteur à saisir",
            "Pensez à saisir vos relevés d'eau et d'électricité avant la fin du mois.",
            lien="/releve", cle=f"releve-{bail.pk}-{mois:%Y-%m}",
        )
        envoyes += 1 if envoyee else 0
    return envoyes


def envoyer(aujourdhui=None):
    aujourdhui = aujourdhui or timezone.localdate()
    return _rappels_loyer(aujourdhui) + _rappels_releves(aujourdhui)
