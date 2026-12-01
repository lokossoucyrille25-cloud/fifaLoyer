import calendar
from datetime import date

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from .. import calcul
from ..models import Bail, Facture, Paiement, PartChargeCommune, Releve
from . import formats, notifications


def mois_courant():
    return timezone.localdate().replace(day=1)


def _total_charges_communes(bail, mois):
    return (
        PartChargeCommune.objects.filter(bail=bail, charge__mois=mois).aggregate(
            total=Sum("montant")
        )["total"]
        or 0
    )


def releve_valide(bail, type_, mois):
    return Releve.objects.filter(bail=bail, type=type_, mois=mois, statut=Releve.VALIDE).first()


def detail_charges(bail, mois):
    """Montants d'un mois : la facture si elle existe, sinon les relevés déjà validés."""
    facture = Facture.objects.filter(bail=bail, mois=mois).first()
    if facture:
        return {
            "electricite": facture.electricite,
            "eau": facture.eau,
            "autres": facture.autres,
            "charges_communes": facture.charges_communes,
        }
    if mois != mois_courant():
        return {"electricite": 0, "eau": 0, "autres": 0, "charges_communes": 0}
    elec = releve_valide(bail, Releve.ELEC, mois)
    eau = releve_valide(bail, Releve.EAU, mois)
    return {
        "electricite": elec.montant if elec else 0,
        "eau": eau.montant if eau else 0,
        "autres": bail.autres_charges,
        "charges_communes": _total_charges_communes(bail, mois),
    }


def verrouillee(facture):
    """Une facture réglée, ou avec un paiement en cours, ne bouge plus."""
    if facture.statut != Facture.A_PAYER:
        return True
    return facture.paiements.filter(statut__in=Paiement.ACTIFS).exists()


@transaction.atomic
def synchroniser(bail, mois):
    """Crée ou met à jour la facture du mois à partir du bail et des relevés validés."""
    mois = mois.replace(day=1)
    charges_communes = _total_charges_communes(bail, mois)
    facture, _ = Facture.objects.get_or_create(
        bail=bail,
        mois=mois,
        defaults={
            "numero": f"{mois:%Y-%m}-{bail.logement.code}",
            "loyer": bail.loyer,
            "autres": bail.autres_charges,
            "charges_communes": charges_communes,
            "date_echeance": calcul.echeance_du_mois(mois, bail.jour_echeance),
        },
    )
    if verrouillee(facture):
        return facture

    elec = releve_valide(bail, Releve.ELEC, mois)
    eau = releve_valide(bail, Releve.EAU, mois)
    facture.electricite = elec.montant if elec else 0
    facture.eau = eau.montant if eau else 0
    facture.conso_elec = elec.consommation if elec else 0
    facture.conso_eau = eau.consommation if eau else 0
    facture.charges_communes = charges_communes
    if not facture.publiee:
        # tant qu'elle n'est pas publiée, elle suit les conditions du bail
        facture.loyer = bail.loyer
        facture.autres = bail.autres_charges
        facture.date_echeance = calcul.echeance_du_mois(mois, bail.jour_echeance)
    facture.save()

    # les deux relevés sont validés : le locataire peut payer
    if elec and eau and not facture.publiee:
        publier(facture)
    return facture


def publier(facture):
    if facture.publiee:
        return facture
    facture.publiee = True
    facture.publiee_le = timezone.now()
    facture.save(update_fields=["publiee", "publiee_le"])
    notifications.notifier(
        facture.bail.locataire,
        "facture",
        "Nouvelle facture disponible",
        f"Votre facture de {formats.nom_mois(facture.mois)} est disponible : "
        f"{formats.fcfa(facture.total())} FCFA, à régler avant le "
        f"{formats.jour_mois(facture.date_echeance)}.",
        lien=f"/factures/{facture.pk}",
        cle=f"facture-publiee-{facture.pk}",
    )
    return facture


def assurer_factures(proprietaire, mois):
    """Crée les brouillons manquants pour tous les baux actifs d'un propriétaire."""
    mois = mois.replace(day=1)
    if mois > mois_courant():
        return
    fin_de_mois = date(mois.year, mois.month, calendar.monthrange(mois.year, mois.month)[1])
    baux = Bail.objects.filter(logement__proprietaire=proprietaire, actif=True).select_related(
        "logement", "locataire"
    )
    for bail in baux:
        if bail.date_debut <= fin_de_mois:
            synchroniser(bail, mois)
