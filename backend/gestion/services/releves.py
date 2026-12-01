from django.db import IntegrityError, transaction
from django.utils import timezone

from .. import calcul
from ..erreurs import ErreurMetier
from ..models import Facture, Releve
from . import factures, formats, notifications


def dernier_releve_valide(bail, type_, avant_mois=None):
    """Dernier relevé validé du compteur (le compteur appartient au logement, pas au bail)."""
    valides = Releve.objects.filter(
        bail__logement=bail.logement, type=type_, statut=Releve.VALIDE
    )
    if avant_mois:
        valides = valides.filter(mois__lt=avant_mois)
    return valides.order_by("-mois", "-valide_le").first()


def dernier_index(bail, type_, avant_mois=None):
    dernier = dernier_releve_valide(bail, type_, avant_mois)
    if dernier:
        return dernier.nouvel_index
    return bail.logement.index_initial(type_)


def _libelle(releve):
    return "d'électricité" if releve.type == Releve.ELEC else "d'eau"


def enregistrer(
    bail, type_, mois, nouvel_index, photo, client_uuid, saisi_le, note="", valider_auto=False
):
    """Reçoit un relevé (souvent saisi hors ligne). Ne remplace jamais un relevé validé."""
    existant = Releve.objects.filter(client_uuid=client_uuid).first()
    if existant:
        return existant, False

    mois = mois.replace(day=1)
    ancien = dernier_index(bail, type_, avant_mois=mois)
    raison = ""
    if Releve.objects.filter(bail=bail, type=type_, mois=mois, statut=Releve.VALIDE).exists():
        raison = Releve.DEJA_VALIDE
    elif nouvel_index < ancien:
        raison = Releve.INDEX_INFERIEUR

    if valider_auto and raison == Releve.INDEX_INFERIEUR:
        raise ErreurMetier(
            "Le nouvel index est plus petit que le dernier relevé validé.",
            code="index_inferieur",
            statut=400,
        )

    try:
        with transaction.atomic():
            releve = Releve.objects.create(
                bail=bail,
                type=type_,
                mois=mois,
                ancien_index=ancien,
                nouvel_index=nouvel_index,
                photo=photo,
                statut=Releve.EN_CONFLIT if raison else Releve.EN_ATTENTE,
                raison_conflit=raison,
                client_uuid=client_uuid,
                saisi_le=saisi_le or timezone.now(),
                note_locataire=note,
            )
            if valider_auto and not raison:
                return _valider(releve), True
    except IntegrityError:
        # deux envois du même relevé en même temps
        return Releve.objects.get(client_uuid=client_uuid), False

    proprietaire = bail.logement.proprietaire
    qui = f"{bail.locataire.nom_complet} · {bail.logement.court}"
    if raison:
        if not valider_auto:
            notifications.notifier(
                bail.locataire,
                "conflit",
                f"Relevé {_libelle(releve)} en conflit",
                "Touchez pour voir ce qui s'est passé.",
                lien=f"/releves/{releve.pk}/conflit",
            )
        notifications.notifier(
            proprietaire,
            "conflit",
            f"Relevé en conflit : {qui}",
            f"Relevé {_libelle(releve)} de {formats.nom_mois(mois)} à arbitrer.",
            lien=f"/proprio/releves/{releve.pk}",
        )
    else:
        notifications.notifier(
            proprietaire,
            "releve",
            "Nouveau relevé à valider",
            f"{qui} : relevé {_libelle(releve)} de {formats.nom_mois(mois)}.",
            lien=f"/proprio/releves/{releve.pk}",
        )
    return releve, True


def _facture_verrouillee(releve):
    facture = Facture.objects.filter(bail=releve.bail, mois=releve.mois).first()
    return facture is not None and factures.verrouillee(facture)


@transaction.atomic
def _valider(releve):
    if _facture_verrouillee(releve):
        raise ErreurMetier(
            "La facture de ce mois est déjà réglée ou en cours de règlement : on ne peut plus la modifier.",
            code="facture_verrouillee",
        )
    ancien = dernier_index(releve.bail, releve.type, avant_mois=releve.mois)
    if releve.nouvel_index < ancien:
        raise ErreurMetier(
            "Le nouvel index est plus petit que le dernier relevé validé.", code="index_inferieur"
        )
    if Releve.objects.filter(
        bail=releve.bail, type=releve.type, mois=releve.mois, statut=Releve.VALIDE
    ).exclude(pk=releve.pk).exists():
        raise ErreurMetier("Un relevé est déjà validé pour ce compteur ce mois-ci.", code="deja_valide")

    prix = releve.bail.prix_unitaire(releve.type)
    releve.ancien_index = ancien
    releve.prix_unitaire = prix
    releve.montant = calcul.montant_conso(releve.nouvel_index - ancien, prix)
    releve.statut = Releve.VALIDE
    releve.raison_conflit = ""
    releve.valide_le = timezone.now()
    releve.save()

    # les autres envois en attente pour ce compteur et ce mois n'ont plus lieu d'être
    Releve.objects.filter(
        bail=releve.bail, type=releve.type, mois=releve.mois, statut=Releve.EN_ATTENTE
    ).exclude(pk=releve.pk).update(statut=Releve.REMPLACE)

    factures.synchroniser(releve.bail, releve.mois)
    unite = releve.unite
    notifications.notifier(
        releve.bail.locataire,
        "releve",
        "Relevé validé",
        f"Votre relevé {_libelle(releve)} de {formats.nom_mois(releve.mois)} est validé : "
        f"{formats.nombre(releve.consommation)} {unite}, {formats.fcfa(releve.montant)} FCFA.",
        lien="/charges",
    )
    return releve


def valider(releve):
    if releve.statut != Releve.EN_ATTENTE:
        raise ErreurMetier("Ce relevé n'est pas en attente de validation.", code="statut_invalide")
    return _valider(releve)


@transaction.atomic
def refuser(releve, motif=""):
    if releve.statut not in (Releve.EN_ATTENTE, Releve.EN_CONFLIT):
        raise ErreurMetier("Ce relevé ne peut plus être refusé.", code="statut_invalide")
    releve.statut = Releve.REFUSE
    releve.note_proprio = motif
    releve.save(update_fields=["statut", "note_proprio"])
    suite = f" Motif : {motif}" if motif else ""
    notifications.notifier(
        releve.bail.locataire,
        "releve",
        "Nouveau relevé demandé",
        f"Votre propriétaire demande un nouveau relevé {_libelle(releve)} de "
        f"{formats.nom_mois(releve.mois)}.{suite}",
        lien="/releve",
    )
    return releve


@transaction.atomic
def resoudre_conflit(releve, choix):
    if releve.statut != Releve.EN_CONFLIT:
        raise ErreurMetier("Ce relevé n'est pas en conflit.", code="statut_invalide")
    if choix == "garder":
        return refuser(releve, "Le relevé déjà validé est conservé.")
    if choix == "remplacer":
        if releve.raison_conflit != Releve.DEJA_VALIDE:
            raise ErreurMetier(
                "Ce relevé a un index trop bas : il ne peut pas remplacer le précédent.",
                code="remplacement_impossible",
            )
        Releve.objects.filter(
            bail=releve.bail, type=releve.type, mois=releve.mois, statut=Releve.VALIDE
        ).update(statut=Releve.REMPLACE)
        return _valider(releve)
    raise ErreurMetier("Choix inconnu.", code="choix_invalide", statut=400)
