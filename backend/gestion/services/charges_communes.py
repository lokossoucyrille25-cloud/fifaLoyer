from django.db import transaction

from ..erreurs import ErreurMetier
from ..models import Bail, ChargeCommune, Facture, PartChargeCommune
from . import factures, formats, notifications


def calculer_parts(baux, montant_total, repartition):
    """Calcule la quote-part exacte (en FCFA entiers) dont la somme égale montant_total."""
    baux = list(baux)
    if not baux:
        raise ErreurMetier("Sélectionnez au moins un bail actif.", code="aucun_bail", statut=400)
    if montant_total <= 0:
        raise ErreurMetier("Le montant total doit être positif.", code="montant_invalide", statut=400)

    n = len(baux)
    if repartition == ChargeCommune.LOYER:
        total_loyers = sum(b.loyer for b in baux)
        if total_loyers > 0:
            bruts = [(b, (montant_total * b.loyer) // total_loyers, (montant_total * b.loyer) % total_loyers) for b in baux]
            reste = montant_total - sum(m for _, m, _ in bruts)
            ordre = sorted(range(n), key=lambda i: bruts[i][2], reverse=True)
            montants = [m for _, m, _ in bruts]
            for idx in ordre[:reste]:
                montants[idx] += 1
            return list(zip(baux, montants))

    base = montant_total // n
    reste = montant_total % n
    return [(b, base + (1 if i < reste else 0)) for i, b in enumerate(baux)]


@transaction.atomic
def creer(proprietaire, mois, libelle, montant_total, repartition=ChargeCommune.EGALE, baux_ids=None):
    mois = mois.replace(day=1)
    qs = Bail.objects.filter(logement__proprietaire=proprietaire, actif=True).select_related(
        "logement", "locataire"
    )
    if baux_ids:
        qs = qs.filter(pk__in=baux_ids)
    baux = list(qs.order_by("logement__code"))
    if not baux:
        raise ErreurMetier("Aucun bail actif correspondant.", code="aucun_bail", statut=400)

    for bail in baux:
        facture = Facture.objects.filter(bail=bail, mois=mois).first()
        if facture and factures.verrouillee(facture):
            raise ErreurMetier(
                f"La facture de {bail.logement.court} ({mois:%m/%Y}) est déjà payée ou en cours de paiement.",
                code="facture_verrouillee",
            )

    charge = ChargeCommune.objects.create(
        proprietaire=proprietaire,
        mois=mois,
        libelle=libelle.strip(),
        montant_total=montant_total,
        repartition=repartition,
    )
    reparties = calculer_parts(baux, montant_total, repartition)
    PartChargeCommune.objects.bulk_create(
        [PartChargeCommune(charge=charge, bail=bail, montant=part) for bail, part in reparties]
    )

    for bail, part in reparties:
        factures.synchroniser(bail, mois)
        notifications.notifier(
            bail.locataire,
            "facture",
            f"Charge commune ajoutée : {charge.libelle}",
            f"Une quote-part de {formats.fcfa(part)} FCFA ({charge.libelle}) a été répartie sur {formats.nom_mois(mois)}.",
            lien="/charges",
        )
    return charge


@transaction.atomic
def supprimer(charge):
    mois = charge.mois
    baux = [part.bail for part in charge.parts.select_related("bail__logement")]
    for bail in baux:
        facture = Facture.objects.filter(bail=bail, mois=mois).first()
        if facture and factures.verrouillee(facture):
            raise ErreurMetier(
                f"Impossible de supprimer cette charge : la facture de {bail.logement.court} est verrouillée.",
                code="facture_verrouillee",
            )
    charge.delete()
    for bail in baux:
        factures.synchroniser(bail, mois)
