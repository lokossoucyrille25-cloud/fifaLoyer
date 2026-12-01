import random

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status

from comptes import telephone as tel

from ..erreurs import ErreurMetier
from ..models import Facture, Paiement
from . import formats, notifications
from .prestataires import obtenir_prestataire


def _nouvelle_reference(mois, prefixe="MM"):
    debut = f"{prefixe}-{mois:%y%m}-"
    while True:
        reference = f"{debut}{random.randint(0, 9999):04d}"
        if not Paiement.objects.filter(reference=reference).exists():
            return reference


def _finaliser_facture_payee(paiement, maintenant=None):
    facture = paiement.facture
    maintenant = maintenant or timezone.now()
    # la pénalité est figée à ce qui a été payé
    facture.penalite = max(0, paiement.montant - facture.base)
    facture.statut = Facture.PAYEE
    facture.payee_le = maintenant
    facture.save(update_fields=["penalite", "statut", "payee_le"])

    notifications.notifier(
        facture.bail.locataire,
        "paiement",
        "Paiement bien reçu",
        f"Votre loyer de {formats.nom_mois(facture.mois)} est payé. Votre quittance est disponible.",
        lien=f"/quittance/{paiement.pk}",
    )
    return paiement


def _contacter_prestataire(paiement):
    try:
        paiement.prestataire_reference = obtenir_prestataire().demander_paiement(paiement)
    except Exception as erreur:
        paiement.statut = Paiement.ECHOUE
        paiement.save(update_fields=["statut"])
        raise ErreurMetier(
            "Impossible de joindre l'opérateur pour le moment. Réessayez dans un instant.",
            code="prestataire_indisponible",
            statut=status.HTTP_502_BAD_GATEWAY,
        ) from erreur
    paiement.demande_envoyee_le = timezone.now()
    paiement.save(update_fields=["prestataire_reference", "demande_envoyee_le"])


def initier(facture, operateur, numero_mobile):
    numero = tel.normaliser_10(numero_mobile)
    if len(numero) != 10:
        raise ErreurMetier("Numéro Mobile Money invalide.", code="numero_invalide", statut=400)

    mode = Paiement.MODE_DIRECT if settings.PRESTATAIRE_PAIEMENT == "direct" else Paiement.MODE_OPERATEUR
    destinataire = ""

    with transaction.atomic():
        facture = Facture.objects.select_for_update().select_related("bail__logement__proprietaire").get(pk=facture.pk)
        if not facture.publiee:
            raise ErreurMetier("Cette facture n'est pas encore disponible.", code="non_publiee")
        if facture.statut == Facture.PAYEE:
            raise ErreurMetier("Cette facture est déjà payée.", code="deja_payee")
        if facture.paiements.filter(statut__in=Paiement.ACTIFS).exists():
            raise ErreurMetier(
                "Un paiement est déjà en cours pour cette facture.", code="paiement_en_cours"
            )
        comptes = facture.bail.logement.proprietaire.comptes_paiement or {}
        destinataire = (comptes.get(operateur) or "").strip()
        if len(destinataire) != 10:
            libelle = dict(Paiement.OPERATEURS).get(operateur, operateur)
            raise ErreurMetier(
                f"Cet opérateur ({libelle}) n'est pas disponible pour le moment.",
                code="destinataire_manquant",
                statut=400,
            )
        try:
            paiement = Paiement.objects.create(
                facture=facture,
                mode=mode,
                operateur=operateur,
                numero_mobile=numero,
                numero_destinataire=destinataire,
                montant=facture.total(),  # pénalité du jour comprise
                reference=_nouvelle_reference(facture.mois),
            )
        except IntegrityError:
            raise ErreurMetier(
                "Un paiement est déjà en cours pour cette facture.", code="paiement_en_cours"
            )

    _contacter_prestataire(paiement)
    return paiement


def renvoyer_demande(paiement):
    if paiement.mode == Paiement.MODE_DIRECT:
        raise ErreurMetier(
            "Effectuez le transfert vers le numéro indiqué puis envoyez la capture d'écran.",
            code="mode_direct",
            statut=400,
        )
    if paiement.statut != Paiement.INITIE or paiement.prestataire_statut != Paiement.PS_EN_ATTENTE:
        raise ErreurMetier("La demande ne peut plus être renvoyée.", code="statut_invalide")
    if (timezone.now() - paiement.demande_envoyee_le).total_seconds() < 10:
        raise ErreurMetier(
            "Patientez quelques secondes avant de renvoyer la demande.",
            code="trop_tot",
            statut=status.HTTP_429_TOO_MANY_REQUESTS,
        )
    _contacter_prestataire(paiement)
    return paiement


def annuler(paiement):
    if paiement.statut != Paiement.INITIE or (
        paiement.mode != Paiement.MODE_DIRECT and paiement.prestataire_statut != Paiement.PS_EN_ATTENTE
    ):
        raise ErreurMetier(
            "Ce paiement ne peut plus être annulé : l'opérateur l'a déjà traité.", code="statut_invalide"
        )
    paiement.statut = Paiement.ANNULE
    paiement.save(update_fields=["statut"])
    return paiement


@transaction.atomic
def enregistrer_confirmation(reference, reussi, montant, reference_prestataire=""):
    """Appelé par le webhook du prestataire quand le client a (ou n'a pas) validé son PIN."""
    paiement = (
        Paiement.objects.select_for_update()
        .select_related("facture__bail__locataire", "facture__bail__logement__proprietaire")
        .filter(reference=reference)
        .first()
    )
    if paiement is None:
        raise ErreurMetier("Référence inconnue.", code="reference_inconnue", statut=404)
    if paiement.prestataire_statut != Paiement.PS_EN_ATTENTE:
        return paiement  # le prestataire peut renvoyer le même message

    locataire = paiement.facture.bail.locataire
    proprietaire = paiement.facture.bail.logement.proprietaire
    paiement.prestataire_recu_le = timezone.now()
    if reference_prestataire:
        paiement.prestataire_reference = reference_prestataire

    if not reussi:
        paiement.prestataire_statut = Paiement.PS_ECHOUE
        if paiement.statut == Paiement.INITIE:
            paiement.statut = Paiement.ECHOUE
        notifications.notifier(
            locataire,
            "paiement",
            "Paiement non abouti",
            "L'opérateur n'a pas validé le paiement. Vous pouvez réessayer.",
            lien=f"/factures/{paiement.facture_id}",
        )
    elif int(montant) != paiement.montant:
        paiement.prestataire_statut = Paiement.PS_ECART
        notifications.notifier(
            proprietaire,
            "paiement",
            "Montant différent reçu de l'opérateur",
            f"{locataire.nom_complet} : {formats.fcfa(montant)} FCFA reçus pour "
            f"{formats.fcfa(paiement.montant)} attendus (réf. {paiement.reference}).",
            lien="/proprio",
        )
    else:
        paiement.prestataire_statut = Paiement.PS_CONFIRME
        if paiement.statut == Paiement.ANNULE:
            # le client a annulé de son côté mais l'argent est parti : on rouvre le paiement
            # s'il n'y en a pas d'autre sur la facture
            autre = paiement.facture.paiements.filter(statut__in=Paiement.ACTIFS).exists()
            if not autre:
                paiement.statut = Paiement.INITIE
        notifications.notifier(
            locataire,
            "paiement",
            "Paiement confirmé par l'opérateur",
            f"{paiement.get_operateur_display()} a confirmé {formats.fcfa(paiement.montant)} FCFA. "
            "Envoyez maintenant la capture d'écran du message de validation.",
            lien=f"/paiement/{paiement.pk}",
        )
    paiement.save()
    return paiement


def soumettre_preuve(paiement, image):
    if paiement.statut != Paiement.INITIE:
        raise ErreurMetier("Ce paiement n'attend pas de preuve.", code="statut_invalide")
    if paiement.mode != Paiement.MODE_DIRECT and paiement.prestataire_statut != Paiement.PS_CONFIRME:
        raise ErreurMetier(
            "L'opérateur n'a pas encore confirmé votre paiement. Réessayez dans un instant.",
            code="operateur_en_attente",
        )
    with transaction.atomic():
        if paiement.preuve:
            paiement.preuve.delete(save=False)
        paiement.preuve = image
        paiement.preuve_envoyee_le = timezone.now()
        paiement.motif_refus = ""
        paiement.statut = Paiement.PREUVE_SOUMISE
        paiement.save()
        paiement.facture.statut = Facture.EN_VERIFICATION
        paiement.facture.save(update_fields=["statut"])

    bail = paiement.facture.bail
    notifications.notifier(
        bail.logement.proprietaire,
        "paiement",
        "Preuve de paiement à vérifier",
        f"{bail.locataire.nom_complet} · {bail.logement.court} : "
        f"{formats.fcfa(paiement.montant)} FCFA, réf. {paiement.reference}.",
        lien=f"/proprio/paiements/{paiement.pk}",
    )
    if settings.CONFIRMATION_AUTO:
        confirmer(paiement)
    return paiement


@transaction.atomic
def confirmer(paiement):
    if paiement.statut != Paiement.PREUVE_SOUMISE:
        raise ErreurMetier("Aucune preuve à confirmer pour ce paiement.", code="statut_invalide")
    if paiement.mode != Paiement.MODE_DIRECT and paiement.prestataire_statut != Paiement.PS_CONFIRME:
        raise ErreurMetier(
            "L'opérateur n'a pas confirmé ce paiement : impossible de le valider.",
            code="operateur_en_attente",
        )
    maintenant = timezone.now()
    paiement.statut = Paiement.CONFIRME
    paiement.valide_le = maintenant
    paiement.save(update_fields=["statut", "valide_le"])
    return _finaliser_facture_payee(paiement, maintenant)


@transaction.atomic
def enregistrer_hors_ligne(facture, operateur=Paiement.ESPECES, note=""):
    """Enregistre un règlement reçu hors application (espèces, virement ou transfert direct)."""
    facture = (
        Facture.objects.select_for_update()
        .select_related("bail__locataire", "bail__logement__proprietaire")
        .get(pk=facture.pk)
    )
    if not facture.publiee:
        raise ErreurMetier("Cette facture n'est pas encore publiée.", code="non_publiee")
    if facture.statut == Facture.PAYEE:
        raise ErreurMetier("Cette facture est déjà payée.", code="deja_payee")
    if facture.paiements.filter(statut__in=Paiement.ACTIFS).exists():
        raise ErreurMetier(
            "Un paiement est déjà en cours pour cette facture. Validez-le ou annulez-le d'abord.",
            code="paiement_en_cours",
        )

    maintenant = timezone.now()
    try:
        paiement = Paiement.objects.create(
            facture=facture,
            mode=Paiement.MODE_HORS_LIGNE,
            operateur=operateur,
            numero_mobile=facture.bail.locataire.telephone,
            montant=facture.total(),
            reference=_nouvelle_reference(facture.mois, prefixe="HL"),
            statut=Paiement.CONFIRME,
            prestataire_statut=Paiement.PS_CONFIRME,
            note=(note or "").strip(),
            valide_le=maintenant,
        )
    except IntegrityError:
        raise ErreurMetier(
            "Un paiement actif existe déjà pour cette facture.",
            code="paiement_en_cours",
        )
    return _finaliser_facture_payee(paiement, maintenant)


@transaction.atomic
def valider_manuellement(paiement, note=""):
    """Validation de secours par le propriétaire si le webhook opérateur a échoué ou tardé."""
    paiement = (
        Paiement.objects.select_for_update()
        .select_related("facture__bail__locataire", "facture__bail__logement__proprietaire")
        .get(pk=paiement.pk)
    )
    if paiement.statut not in (Paiement.INITIE, Paiement.PREUVE_SOUMISE):
        raise ErreurMetier(
            "Ce paiement ne peut plus être débloqué manuellement.",
            code="statut_invalide",
        )
    maintenant = timezone.now()
    paiement.statut = Paiement.CONFIRME
    if paiement.prestataire_statut != Paiement.PS_CONFIRME:
        paiement.prestataire_statut = Paiement.PS_CONFIRME
        paiement.prestataire_recu_le = maintenant
    if note:
        paiement.note = note.strip()
    paiement.valide_le = maintenant
    paiement.save(
        update_fields=[
            "statut",
            "prestataire_statut",
            "prestataire_recu_le",
            "note",
            "valide_le",
        ]
    )
    return _finaliser_facture_payee(paiement, maintenant)


@transaction.atomic
def refuser_preuve(paiement, motif=""):
    if paiement.statut != Paiement.PREUVE_SOUMISE:
        raise ErreurMetier("Aucune preuve à refuser pour ce paiement.", code="statut_invalide")
    if paiement.preuve:
        paiement.preuve.delete(save=False)
    paiement.preuve = None
    paiement.preuve_envoyee_le = None
    paiement.motif_refus = motif
    paiement.statut = Paiement.INITIE
    paiement.save()
    paiement.facture.statut = Facture.A_PAYER
    paiement.facture.save(update_fields=["statut"])

    suite = f" Motif : {motif}" if motif else ""
    notifications.notifier(
        paiement.facture.bail.locataire,
        "paiement",
        "Preuve refusée",
        f"Votre propriétaire n'a pas accepté la capture.{suite} Vous pouvez en renvoyer une.",
        lien=f"/paiement/{paiement.pk}",
    )
    return paiement
