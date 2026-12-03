import hmac
import mimetypes
from datetime import date

from django.conf import settings
from django.db import IntegrityError, connection, transaction
from django.db.models import Prefetch, Q
from django.http import FileResponse, HttpResponse
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from comptes.models import User
from comptes.serializers import CreationCompteSerializer, UtilisateurSerializer

from . import calcul
from .erreurs import ErreurMetier
from .models import (
    AbonnementPush,
    Bail,
    ChargeCommune,
    EtatDesLieux,
    Facture,
    Incident,
    Logement,
    Notification,
    Paiement,
    PartChargeCommune,
    PhotoEtatDesLieux,
    Releve,
)
from .permissions import EstLocataire, EstProprietaire
from .serializers import (
    AbonnementPushSerializer,
    BailConditionsSerializer,
    BailCreationSerializer,
    BailSerializer,
    ChargeCommuneCreationSerializer,
    ChargeCommuneSerializer,
    EtatDesLieuxSerializer,
    FactureSerializer,
    IncidentCreationSerializer,
    IncidentMajSerializer,
    IncidentSerializer,
    LocataireProprioSerializer,
    LogementProprioSerializer,
    NotificationSerializer,
    PaiementCreationSerializer,
    PaiementHorsLigneSerializer,
    PaiementSerializer,
    PersonneSerializer,
    ProprietaireContactSerializer,
    ReleveCreationSerializer,
    ReleveSerializer,
    contexte_releve,
    initiales,
)
from .services import bilan as service_bilan
from .services import charges_communes as service_charges
from .services import factures as service_factures
from .services import formats, notifications
from .services import paiements as service_paiements
from .services import pdf as service_pdf
from .services import quittance as service_quittance
from .services import rappels as service_rappels
from .services import relances as service_relances
from .services import releves as service_releves
from .services import webpush as service_webpush
from .services.prestataires import obtenir_prestataire


def baux_visibles(utilisateur):
    baux = Bail.objects.select_related("logement", "locataire")
    if utilisateur.est_proprietaire:
        return baux.filter(logement__proprietaire=utilisateur)
    return baux.filter(locataire=utilisateur)


def bail_du_locataire(utilisateur):
    bail = baux_visibles(utilisateur).filter(actif=True).first()
    if bail is None:
        raise NotFound("Aucun bail actif pour ce compte.")
    return bail


def lire_mois(texte):
    """'2026-11' -> 2026-11-01. Sans paramètre, le mois en cours."""
    if not texte:
        return service_factures.mois_courant()
    try:
        annee, mois = texte.split("-")[:2]
        return date(int(annee), int(mois), 1)
    except (ValueError, TypeError):
        raise ErreurMetier("Mois invalide, format attendu : AAAA-MM.", code="mois_invalide", statut=400)


def envoyer_fichier(champ):
    type_mime = mimetypes.guess_type(champ.name)[0] or "image/jpeg"
    reponse = FileResponse(champ.open("rb"), content_type=type_mime)
    reponse["Cache-Control"] = "private, max-age=3600"
    return reponse


def verifier_image(image, requise=False):
    if image is None:
        if requise:
            raise ErreurMetier("Ajoutez la capture d'écran.", code="image_manquante", statut=400)
        return None
    if image.size > settings.TAILLE_MAX_IMAGE:
        raise ErreurMetier("L'image est trop lourde (8 Mo maximum).", code="image_trop_lourde", statut=400)
    from PIL import Image

    try:
        Image.open(image).verify()
    except Exception:
        raise ErreurMetier("Ce fichier n'est pas une image valide.", code="image_invalide", statut=400)
    image.seek(0)
    return image


class MoiView(APIView):
    def get(self, request):
        u = request.user
        sortie = {
            "utilisateur": UtilisateurSerializer(u).data,
            "non_lues": Notification.objects.filter(destinataire=u, lue=False).count(),
        }
        if u.est_proprietaire:
            sortie["nb_logements"] = u.logements.count()
        else:
            bail = baux_visibles(u).filter(actif=True).first()
            if bail:
                sortie["bail"] = BailSerializer(bail).data
                sortie["proprietaire"] = ProprietaireContactSerializer(bail.logement.proprietaire).data
            else:
                sortie["bail"] = None
                sortie["proprietaire"] = ProprietaireContactSerializer(u.cree_par).data if u.cree_par else None
        return Response(sortie)

    def patch(self, request):
        donnees = UtilisateurSerializer(request.user, data=request.data, partial=True)
        donnees.is_valid(raise_exception=True)
        donnees.save()
        return self.get(request)


class ChargesView(APIView):
    """Écran Charges : les cinq derniers mois, poste par poste."""

    permission_classes = [EstLocataire]

    def get(self, request):
        bail = bail_du_locataire(request.user)
        mois = service_factures.mois_courant()
        serie = []
        for decalage in range(-4, 1):
            m = calcul.decaler_mois(mois, decalage)
            serie.append({"mois": m, **service_factures.detail_charges(bail, m)})
        recus = Releve.objects.filter(bail=bail, mois=mois).exclude(
            statut__in=[Releve.REFUSE, Releve.REMPLACE]
        )
        facture = Facture.objects.filter(bail=bail, mois=mois, publiee=True).first()
        mois_debut = calcul.decaler_mois(mois, -4)
        parts = PartChargeCommune.objects.filter(
            bail=bail, charge__mois__gte=mois_debut, charge__mois__lte=mois
        ).select_related("charge").order_by("-charge__mois", "-charge__cree_le")
        return Response(
            {
                "mois": mois,
                "serie": serie,
                "releves": [{"id": r.pk, "type": r.type, "statut": r.statut} for r in recus],
                "facture_id": facture.pk if facture else None,
                "details_communs": [
                    {
                        "id": p.pk,
                        "mois": p.charge.mois,
                        "libelle": p.charge.libelle,
                        "montant": p.montant,
                        "repartition": p.charge.get_repartition_display(),
                    }
                    for p in parts
                ],
            }
        )


class BailLocataireView(APIView):
    permission_classes = [EstLocataire]

    def get(self, request):
        return Response(BailSerializer(bail_du_locataire(request.user)).data)


class BailContratLocataireView(APIView):
    permission_classes = [EstLocataire]

    def get(self, request):
        bail = bail_du_locataire(request.user)
        reponse = HttpResponse(service_pdf.generer_contrat(bail), content_type="application/pdf")
        reponse["Content-Disposition"] = f'attachment; filename="contrat-{bail.logement.code}.pdf"'
        return reponse


class BailEtatsLieuxLocataireView(APIView):
    permission_classes = [EstLocataire]

    def get(self, request):
        bail = bail_du_locataire(request.user)
        etats = bail.etats_des_lieux.prefetch_related("photos")
        return Response(EtatDesLieuxSerializer(etats, many=True).data)


class ReleveViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = ReleveSerializer

    def get_permissions(self):
        if self.action in ("valider", "refuser", "resoudre"):
            return [EstProprietaire()]
        return [IsAuthenticated()]

    def _bail_cible(self, request, bail_id=None):
        if not request.user.est_proprietaire:
            return bail_du_locataire(request.user)
        if not bail_id:
            raise ErreurMetier("Choisissez un bail.", code="bail_requis", statut=400)
        try:
            pk = int(bail_id)
        except (TypeError, ValueError):
            raise ErreurMetier("Bail invalide.", code="bail_invalide", statut=400)
        bail = baux_visibles(request.user).filter(pk=pk, actif=True).first()
        if bail is None:
            raise NotFound("Bail introuvable.")
        return bail

    def get_queryset(self):
        releves = Releve.objects.filter(bail__in=baux_visibles(self.request.user)).select_related(
            "bail__logement", "bail__locataire"
        )
        p = self.request.query_params
        if p.get("type"):
            releves = releves.filter(type=p["type"])
        if p.get("statut"):
            releves = releves.filter(statut=p["statut"])
        if p.get("mois"):
            releves = releves.filter(mois=lire_mois(p["mois"]))
        etat = p.get("etat")
        if etat == "a_valider":
            releves = releves.filter(statut__in=[Releve.EN_ATTENTE, Releve.EN_CONFLIT])
        elif etat == "valides":
            releves = releves.filter(statut=Releve.VALIDE)
        return releves

    def create(self, request):
        bail = self._bail_cible(request, request.data.get("bail"))
        donnees = ReleveCreationSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        d = donnees.validated_data
        releve, cree = service_releves.enregistrer(
            bail, d["type"], d["mois"], d["nouvel_index"], d["photo"],
            d["client_uuid"], d.get("saisi_le"), d.get("note", ""),
            valider_auto=request.user.est_proprietaire,
        )
        return Response(self.get_serializer(releve).data, status=201 if cree else 200)

    @action(detail=False, methods=["get"])
    def contexte(self, request):
        bail = self._bail_cible(request, request.query_params.get("bail"))
        return Response(contexte_releve(bail, service_factures.mois_courant()))

    @action(detail=True, methods=["get"])
    def photo(self, request, pk=None):
        return envoyer_fichier(self.get_object().photo)

    @action(detail=True, methods=["post"])
    def valider(self, request, pk=None):
        releve = service_releves.valider(self.get_object())
        return Response(self.get_serializer(releve).data)

    @action(detail=True, methods=["post"])
    def refuser(self, request, pk=None):
        releve = service_releves.refuser(self.get_object(), request.data.get("motif", "").strip())
        return Response(self.get_serializer(releve).data)

    @action(detail=True, methods=["post"])
    def resoudre(self, request, pk=None):
        releve = service_releves.resoudre_conflit(self.get_object(), request.data.get("choix"))
        return Response(self.get_serializer(releve).data)


class FactureViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = FactureSerializer

    def get_permissions(self):
        if self.action == "payer":
            return [EstLocataire()]
        if self.action in ("publier", "relancer", "relance_apercu", "enregistrer_paiement"):
            return [EstProprietaire()]
        return [IsAuthenticated()]

    def get_queryset(self):
        u = self.request.user
        factures = Facture.objects.select_related("bail__logement", "bail__locataire").prefetch_related(
            "paiements"
        )
        if u.est_proprietaire:
            factures = factures.filter(bail__logement__proprietaire=u)
        else:
            factures = factures.filter(bail__locataire=u, publiee=True)
        if self.request.query_params.get("mois"):
            factures = factures.filter(mois=lire_mois(self.request.query_params["mois"]))
        if self.request.query_params.get("bail"):
            factures = factures.filter(bail_id=self.request.query_params["bail"])
        return factures

    @action(detail=True, methods=["post"])
    def payer(self, request, pk=None):
        donnees = PaiementCreationSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        paiement = service_paiements.initier(
            self.get_object(), donnees.validated_data["operateur"], donnees.validated_data["numero_mobile"]
        )
        return Response(PaiementSerializer(paiement, context={"request": request}).data, status=201)

    @action(detail=True, methods=["post"], url_path="enregistrer-paiement")
    def enregistrer_paiement(self, request, pk=None):
        donnees = PaiementHorsLigneSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        paiement = service_paiements.enregistrer_hors_ligne(
            self.get_object(),
            operateur=donnees.validated_data["operateur"],
            note=donnees.validated_data.get("note", ""),
        )
        return Response(PaiementSerializer(paiement, context={"request": request}).data, status=201)

    @action(detail=True, methods=["get"])
    def pdf(self, request, pk=None):
        facture = self.get_object()
        reponse = HttpResponse(service_pdf.generer_facture(facture), content_type="application/pdf")
        reponse["Content-Disposition"] = f'attachment; filename="facture-{facture.numero}.pdf"'
        return reponse

    @action(detail=True, methods=["post"])
    def publier(self, request, pk=None):
        facture = service_factures.publier(self.get_object())
        return Response(self.get_serializer(facture).data)

    @action(detail=True, methods=["get"], url_path="relance-apercu")
    def relance_apercu(self, request, pk=None):
        facture = self.get_object()
        if not facture.publiee or facture.statut == Facture.PAYEE:
            raise ErreurMetier("Cette facture n'a pas besoin de relance.", code="statut_invalide")
        return Response(
            {
                "facture": self.get_serializer(facture).data,
                "messages": service_relances.messages(facture),
                "expediteur": PersonneSerializer(request.user).data,
            }
        )

    @action(detail=True, methods=["post"])
    def relancer(self, request, pk=None):
        relance, lien = service_relances.relancer(
            self.get_object(), request.data.get("modele"), request.user
        )
        return Response(
            {"id": relance.pk, "modele": relance.modele, "message": relance.message, "lien_whatsapp": lien},
            status=201,
        )


class PaiementViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = PaiementSerializer

    def get_permissions(self):
        if self.action in ("preuve", "annuler", "renvoyer"):
            return [EstLocataire()]
        if self.action in ("confirmer", "refuser", "valider_manuellement"):
            return [EstProprietaire()]
        return [IsAuthenticated()]

    def get_queryset(self):
        u = self.request.user
        paiements = Paiement.objects.select_related(
            "facture__bail__logement", "facture__bail__locataire"
        )
        if u.est_proprietaire:
            paiements = paiements.filter(facture__bail__logement__proprietaire=u)
        else:
            paiements = paiements.filter(facture__bail__locataire=u)
        if self.request.query_params.get("etat") == "a_verifier":
            paiements = paiements.filter(statut=Paiement.PREUVE_SOUMISE)
        if self.request.query_params.get("etat") == "en_attente":
            paiements = paiements.filter(statut=Paiement.INITIE)
        if self.request.query_params.get("etat") == "confirmes":
            paiements = paiements.filter(statut=Paiement.CONFIRME)
        return paiements

    @action(detail=True, methods=["post"])
    def preuve(self, request, pk=None):
        image = verifier_image(request.FILES.get("image"), requise=True)
        paiement = service_paiements.soumettre_preuve(self.get_object(), image)
        return Response(self.get_serializer(paiement).data)

    @action(detail=True, methods=["get"], url_path="preuve-image")
    def preuve_image(self, request, pk=None):
        paiement = self.get_object()
        if not paiement.preuve:
            raise NotFound("Pas de capture pour ce paiement.")
        return envoyer_fichier(paiement.preuve)

    @action(detail=True, methods=["post"])
    def annuler(self, request, pk=None):
        return Response(self.get_serializer(service_paiements.annuler(self.get_object())).data)

    @action(detail=True, methods=["post"])
    def renvoyer(self, request, pk=None):
        return Response(self.get_serializer(service_paiements.renvoyer_demande(self.get_object())).data)

    @action(detail=True, methods=["post"])
    def confirmer(self, request, pk=None):
        return Response(self.get_serializer(service_paiements.confirmer(self.get_object())).data)

    @action(detail=True, methods=["post"], url_path="valider-manuellement")
    def valider_manuellement(self, request, pk=None):
        paiement = service_paiements.valider_manuellement(
            self.get_object(), request.data.get("note", "").strip()
        )
        return Response(self.get_serializer(paiement).data)

    @action(detail=True, methods=["post"])
    def refuser(self, request, pk=None):
        paiement = service_paiements.refuser_preuve(
            self.get_object(), request.data.get("motif", "").strip()
        )
        return Response(self.get_serializer(paiement).data)

    @action(detail=True, methods=["get"])
    def quittance(self, request, pk=None):
        paiement = self.get_object()
        if paiement.statut != Paiement.CONFIRME:
            raise ErreurMetier("La quittance sera disponible après la confirmation.", code="pas_encore")
        reponse = HttpResponse(service_quittance.generer(paiement), content_type="application/pdf")
        reponse["Content-Disposition"] = f'attachment; filename="quittance-{paiement.facture.numero}.pdf"'
        return reponse


class WebhookPaiementView(APIView):
    """Appelé par le prestataire de paiement. Pas de JWT : on vérifie sa signature."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        message = obtenir_prestataire().lire_webhook(request.body, request.headers)
        service_paiements.enregistrer_confirmation(**message)
        return Response({"ok": True})


class ValiderPinDemoView(APIView):
    """Démo seulement : fait comme si le client avait validé son PIN chez l'opérateur."""

    permission_classes = [EstLocataire]

    def post(self, request, pk):
        if settings.PRESTATAIRE_PAIEMENT != "simule":
            raise NotFound()
        paiement = Paiement.objects.filter(pk=pk, facture__bail__locataire=request.user).first()
        if paiement is None:
            raise NotFound()
        paiement = service_paiements.enregistrer_confirmation(
            paiement.reference, True, paiement.montant, f"SIM-OK-{paiement.pk}"
        )
        return Response(PaiementSerializer(paiement).data)


class NotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = NotificationSerializer

    def get_queryset(self):
        return Notification.objects.filter(destinataire=self.request.user)[:100]

    @action(detail=True, methods=["post"])
    def lue(self, request, pk=None):
        Notification.objects.filter(pk=pk, destinataire=request.user).update(lue=True)
        return Response({"ok": True})

    @action(detail=False, methods=["post"], url_path="tout-lire")
    def tout_lire(self, request):
        Notification.objects.filter(destinataire=request.user, lue=False).update(lue=True)
        return Response({"ok": True})


class TableauProprioView(APIView):
    """Écran Loyers du propriétaire."""

    permission_classes = [EstProprietaire]

    def get(self, request):
        mois = lire_mois(request.query_params.get("mois"))
        service_factures.assurer_factures(request.user, mois)
        factures = (
            Facture.objects.filter(bail__logement__proprietaire=request.user, mois=mois)
            .select_related("bail__logement", "bail__locataire")
            .prefetch_related("paiements")
        )
        lignes = []
        for f in factures:
            actif = next((p for p in f.paiements.all() if p.statut in Paiement.ACTIFS), None)
            statut = f.statut_affiche()
            if not f.publiee:
                action_proprio = "publier"
            elif f.statut == Facture.PAYEE:
                action_proprio = "paye"
            elif f.statut == Facture.EN_VERIFICATION:
                action_proprio = "verifier"
            elif statut == Facture.EN_RETARD:
                action_proprio = "relancer"
            else:
                action_proprio = "attente"
            nom = f.bail.locataire.nom_complet
            lignes.append(
                {
                    "facture_id": f.pk,
                    "bail_id": f.bail_id,
                    "locataire": nom,
                    "initiales": initiales(nom),
                    "logement": f.bail.logement.court,
                    "total": f.total(),
                    "statut": statut,
                    "publiee": f.publiee,
                    "action": action_proprio,
                    "paiement_id": actif.pk if actif else None,
                    "paiement_statut": actif.statut if actif else None,
                    "jours_de_retard": f.jours_de_retard(),
                }
            )
        encaisse = sum(f.total() for f in factures if f.statut == Facture.PAYEE)
        mes_baux = Bail.objects.filter(logement__proprietaire=request.user, actif=True)
        return Response(
            {
                "mois": mois,
                "nb_logements": request.user.logements.count(),
                "attendu": sum(f.total() for f in factures),
                "encaisse": encaisse,
                "nb_payes": sum(1 for f in factures if f.statut == Facture.PAYEE),
                "nb_factures": len(lignes),
                "a_verifier": Paiement.objects.filter(
                    statut=Paiement.PREUVE_SOUMISE, facture__bail__logement__proprietaire=request.user
                ).count(),
                "releves_a_valider": Releve.objects.filter(
                    bail__in=mes_baux, statut__in=[Releve.EN_ATTENTE, Releve.EN_CONFLIT]
                ).count(),
                "incidents_ouverts": Incident.objects.filter(
                    bail__logement__proprietaire=request.user
                )
                .exclude(statut=Incident.RESOLU)
                .count(),
                "lignes": lignes,
            }
        )


class LocataireProprioViewSet(
    mixins.ListModelMixin, mixins.CreateModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet
):
    permission_classes = [EstProprietaire]

    def get_queryset(self):
        u = self.request.user
        return (
            User.objects.filter(role=User.LOCATAIRE)
            .filter(Q(cree_par=u) | Q(baux__logement__proprietaire=u))
            .distinct()
            .prefetch_related(
                Prefetch(
                    "baux",
                    queryset=Bail.objects.filter(actif=True, logement__proprietaire=u).select_related("logement"),
                    to_attr="baux_actifs_proprio",
                )
            )
            .order_by("nom_complet", "id")
        )

    def get_serializer_class(self):
        if self.action == "create":
            return CreationCompteSerializer
        return LocataireProprioSerializer

    def get_serializer_context(self):
        contexte = super().get_serializer_context()
        contexte["proprietaire"] = self.request.user
        return contexte

    def create(self, request, *args, **kwargs):
        donnees = CreationCompteSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        try:
            utilisateur = donnees.creer_utilisateur(role=User.LOCATAIRE, cree_par=request.user)
        except IntegrityError:
            raise ErreurMetier(
                "Un compte existe déjà avec ce numéro de téléphone.",
                code="telephone_utilise",
                statut=status.HTTP_400_BAD_REQUEST,
            )
        sortie = LocataireProprioSerializer(utilisateur, context={"proprietaire": request.user})
        return Response(sortie.data, status=status.HTTP_201_CREATED)


class LogementProprioViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [EstProprietaire]
    serializer_class = LogementProprioSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        return (
            Logement.objects.filter(proprietaire=self.request.user)
            .prefetch_related(
                Prefetch(
                    "baux",
                    queryset=Bail.objects.filter(actif=True).select_related("locataire"),
                    to_attr="baux_actifs",
                )
            )
            .order_by("code")
        )

    def get_serializer_context(self):
        contexte = super().get_serializer_context()
        contexte["proprietaire"] = self.request.user
        return contexte

    def _enregistrer(self, serializer, **champs):
        try:
            serializer.save(**champs)
        except IntegrityError:
            raise ErreurMetier(
                "Vous avez déjà un logement avec ce code.",
                code="code_utilise",
                statut=status.HTTP_400_BAD_REQUEST,
            )

    def perform_create(self, serializer):
        self._enregistrer(serializer, proprietaire=self.request.user)

    def perform_update(self, serializer):
        self._enregistrer(serializer)


class BailProprioViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [EstProprietaire]
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_queryset(self):
        qs = baux_visibles(self.request.user)
        if self.action == "list":
            etat = self.request.query_params.get("etat")
            if etat == "clotures":
                return qs.filter(actif=False).order_by("-date_fin", "-id")
            if etat == "tous":
                return qs.order_by("-actif", "logement__code", "-id")
            return qs.filter(actif=True)
        if self.action in ("retrieve", "contrat", "etats_lieux"):
            return qs
        return qs.filter(actif=True)

    def get_serializer_class(self):
        if self.action == "create":
            return BailCreationSerializer
        if self.action == "partial_update":
            return BailConditionsSerializer
        return BailSerializer

    def get_serializer_context(self):
        contexte = super().get_serializer_context()
        contexte["proprietaire"] = self.request.user
        return contexte

    def create(self, request, *args, **kwargs):
        donnees = BailCreationSerializer(data=request.data, context=self.get_serializer_context())
        donnees.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                bail = donnees.save()
        except IntegrityError:
            raise ErreurMetier("Ce logement a déjà un bail actif.", code="bail_actif")
        service_factures.assurer_factures(request.user, service_factures.mois_courant())
        return Response(BailSerializer(bail).data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        bail = self.get_object()
        donnees = BailConditionsSerializer(bail, data=request.data, partial=True)
        donnees.is_valid(raise_exception=True)
        bail = donnees.save()
        # le brouillon du mois suit les nouvelles conditions (une facture publiée ne bouge pas)
        service_factures.synchroniser(bail, service_factures.mois_courant())
        return Response(BailSerializer(bail).data)

    @action(detail=True, methods=["post"])
    def cloturer(self, request, pk=None):
        bail = self.get_object()
        if bail.factures.filter(statut=Facture.EN_VERIFICATION).exists():
            raise ErreurMetier(
                "Vérifiez d'abord le paiement en attente avant de clôturer ce bail.",
                code="paiement_en_verification",
            )
        retenue_brute = request.data.get("caution_retenue", 0)
        if retenue_brute in ("", None):
            retenue = 0
        else:
            try:
                retenue = int(retenue_brute)
            except (TypeError, ValueError):
                raise ErreurMetier("Retenue sur caution invalide.", code="caution_invalide", statut=400)
            if retenue < 0:
                raise ErreurMetier("La retenue sur caution doit être positive ou nulle.", code="caution_invalide", statut=400)

        date_fin_brute = request.data.get("date_fin")
        if date_fin_brute:
            try:
                date_fin = date.fromisoformat(str(date_fin_brute))
            except ValueError:
                raise ErreurMetier("Date de fin invalide.", code="date_invalide", statut=400)
        else:
            date_fin = timezone.localdate()

        motif = (request.data.get("motif_retenue") or "").strip()
        with transaction.atomic():
            bail.actif = False
            bail.date_fin = date_fin
            bail.caution_retenue = retenue
            bail.motif_retenue = motif
            bail.save(update_fields=["actif", "date_fin", "caution_retenue", "motif_retenue"])
            Facture.objects.filter(bail=bail, publiee=False, statut=Facture.A_PAYER).exclude(
                paiements__statut__in=Paiement.ACTIFS
            ).delete()

        if bail.caution > 0 or bail.caution_retenue > 0:
            notifications.notifier(
                bail.locataire,
                "bail",
                "Bail clôturé — décompte de caution",
                f"Votre bail ({bail.logement.court}) est clôturé. Caution à restituer : "
                f"{formats.fcfa(bail.caution_a_restituer)} FCFA.",
                lien="/bail",
            )
        return Response(BailSerializer(bail).data)

    @action(detail=True, methods=["get"])
    def contrat(self, request, pk=None):
        bail = self.get_object()
        reponse = HttpResponse(service_pdf.generer_contrat(bail), content_type="application/pdf")
        reponse["Content-Disposition"] = f'attachment; filename="contrat-{bail.logement.code}.pdf"'
        return reponse

    @action(detail=True, methods=["get", "post"], url_path="etats-lieux")
    def etats_lieux(self, request, pk=None):
        bail = self.get_object()
        if request.method == "GET":
            etats = bail.etats_des_lieux.prefetch_related("photos")
            return Response(EtatDesLieuxSerializer(etats, many=True).data)

        type_etat = request.data.get("type")
        if type_etat not in (EtatDesLieux.ENTREE, EtatDesLieux.SORTIE):
            raise ErreurMetier(
                "Type d'état des lieux invalide (entree ou sortie).",
                code="type_invalide",
                statut=400,
            )

        date_brute = request.data.get("date")
        date_etat = None
        if date_brute:
            try:
                date_etat = date.fromisoformat(str(date_brute))
            except ValueError:
                raise ErreurMetier("Date d'état des lieux invalide.", code="date_invalide", statut=400)

        fichiers = list(request.FILES.getlist("photos"))
        if "photo" in request.FILES:
            fichiers.append(request.FILES["photo"])
        for img in fichiers:
            verifier_image(img, requise=False)

        legende = (request.data.get("legende") or "").strip()[:120]
        with transaction.atomic():
            etat, cree = EtatDesLieux.objects.get_or_create(
                bail=bail,
                type=type_etat,
                defaults={
                    "date": date_etat or timezone.localdate(),
                    "observations": (request.data.get("observations") or "").strip(),
                },
            )
            if not cree:
                champs = []
                if date_etat is not None:
                    etat.date = date_etat
                    champs.append("date")
                if "observations" in request.data:
                    etat.observations = (request.data.get("observations") or "").strip()
                    champs.append("observations")
                if champs:
                    etat.save(update_fields=champs)
            for img in fichiers:
                PhotoEtatDesLieux.objects.create(etat=etat, image=img, legende=legende)

        etat = EtatDesLieux.objects.prefetch_related("photos").get(pk=etat.pk)
        return Response(EtatDesLieuxSerializer(etat).data, status=201 if cree or fichiers else 200)


class PhotoEtatDesLieuxView(APIView):
    permission_classes = [IsAuthenticated]

    def _photo_autorisee(self, request, pk):
        photo = PhotoEtatDesLieux.objects.select_related("etat__bail__logement").filter(pk=pk).first()
        if photo is None:
            raise NotFound("Photo introuvable.")
        bail = photo.etat.bail
        if bail.logement.proprietaire_id != request.user.pk and bail.locataire_id != request.user.pk:
            raise NotFound("Photo introuvable.")
        return photo

    def get(self, request, pk):
        return envoyer_fichier(self._photo_autorisee(request, pk).image)

    def delete(self, request, pk):
        photo = self._photo_autorisee(request, pk)
        if not request.user.est_proprietaire or photo.etat.bail.logement.proprietaire_id != request.user.pk:
            raise NotFound("Photo introuvable.")
        if photo.image:
            photo.image.delete(save=False)
        photo.delete()
        return Response({"ok": True})


class IncidentViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = IncidentSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]

    def get_permissions(self):
        if self.action == "partial_update":
            return [EstProprietaire()]
        return [IsAuthenticated()]

    def get_queryset(self):
        qs = Incident.objects.filter(bail__in=baux_visibles(self.request.user)).select_related(
            "bail__logement", "bail__locataire"
        )
        statut = self.request.query_params.get("statut")
        if statut:
            qs = qs.filter(statut=statut)
        bail_id = self.request.query_params.get("bail")
        if bail_id:
            qs = qs.filter(bail_id=bail_id)
        return qs

    def create(self, request, *args, **kwargs):
        donnees = IncidentCreationSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        d = donnees.validated_data
        photo = verifier_image(d.get("photo"), requise=False)

        if request.user.est_proprietaire:
            bail_id = d.get("bail_id") or request.data.get("bail")
            if not bail_id:
                raise ErreurMetier("Choisissez un logement / bail.", code="bail_requis", statut=400)
            bail = baux_visibles(request.user).filter(pk=bail_id).first()
            if bail is None:
                raise NotFound("Bail introuvable.")
        else:
            bail = bail_du_locataire(request.user)

        incident = Incident.objects.create(
            bail=bail,
            signale_par=request.user,
            categorie=d["categorie"],
            titre=d["titre"],
            description=d.get("description", "").strip(),
            photo=photo,
        )
        if not request.user.est_proprietaire:
            notifications.notifier(
                bail.logement.proprietaire,
                "incident",
                f"Panne signalée · {bail.logement.court}",
                f"{bail.locataire.nom_complet} : {incident.titre}",
                lien=f"/proprio/incidents/{incident.pk}",
            )
        return Response(self.get_serializer(incident).data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        incident = self.get_object()
        donnees = IncidentMajSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        d = donnees.validated_data
        if "statut" in d:
            incident.statut = d["statut"]
            incident.resolu_le = timezone.now() if d["statut"] == Incident.RESOLU else None
        if "note_proprio" in d:
            incident.note_proprio = d["note_proprio"].strip()
        if "cout_reparation" in d:
            incident.cout_reparation = d["cout_reparation"]
        incident.save()

        notifications.notifier(
            incident.bail.locataire,
            "incident",
            f"Signalement : {incident.get_statut_display()}",
            f"{incident.titre} · Statut : {incident.get_statut_display()}.",
            lien="/incidents",
        )
        return Response(self.get_serializer(incident).data)

    @action(detail=True, methods=["get"])
    def photo(self, request, pk=None):
        incident = self.get_object()
        if not incident.photo:
            raise NotFound("Pas de photo pour ce signalement.")
        return envoyer_fichier(incident.photo)


class ChargeCommuneViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [EstProprietaire]
    serializer_class = ChargeCommuneSerializer

    def get_queryset(self):
        return ChargeCommune.objects.filter(proprietaire=self.request.user).prefetch_related(
            "parts__bail__logement", "parts__bail__locataire"
        )

    def create(self, request, *args, **kwargs):
        donnees = ChargeCommuneCreationSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        d = donnees.validated_data
        charge = service_charges.creer(
            request.user,
            d["mois"],
            d["libelle"],
            d["montant_total"],
            repartition=d["repartition"],
            baux_ids=d.get("baux_ids"),
        )
        charge = self.get_queryset().get(pk=charge.pk)
        return Response(self.get_serializer(charge).data, status=status.HTTP_201_CREATED)

    def destroy(self, request, *args, **kwargs):
        service_charges.supprimer(self.get_object())
        return Response(status=status.HTTP_204_NO_CONTENT)


class PushView(APIView):
    permission_classes = [IsAuthenticated]

    def _etat(self, utilisateur):
        nb = AbonnementPush.objects.filter(utilisateur=utilisateur).count()
        return {
            "cle_publique": service_webpush.cle_publique(),
            "actif": nb > 0,
            "nb_appareils": nb,
        }

    def get(self, request):
        return Response(self._etat(request.user))

    def post(self, request):
        donnees = AbonnementPushSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        d = donnees.validated_data
        service_webpush.abonner(request.user, d["endpoint"], d["p256dh"], d["auth"])
        return Response({"ok": True, **self._etat(request.user)}, status=status.HTTP_201_CREATED)

    def delete(self, request):
        endpoint = request.data.get("endpoint") or request.query_params.get("endpoint", "")
        service_webpush.desabonner(request.user, endpoint=endpoint)
        return Response({"ok": True, **self._etat(request.user)})


class BilanProprioView(APIView):
    permission_classes = [EstProprietaire]

    def get(self, request):
        brute = request.query_params.get("annee")
        if brute:
            try:
                annee = int(brute)
            except ValueError:
                raise ErreurMetier("Année invalide.", code="annee_invalide", statut=400)
        else:
            annee = timezone.localdate().year
        return Response(service_bilan.bilan_annuel(request.user, annee))


class ExportProprioView(APIView):
    permission_classes = [EstProprietaire]

    def get(self, request):
        brute = request.query_params.get("annee")
        annee = None
        if brute:
            try:
                annee = int(brute)
            except ValueError:
                raise ErreurMetier("Année invalide.", code="annee_invalide", statut=400)
        donnees = service_bilan.export_csv(request.user, annee=annee)
        reponse = HttpResponse(donnees, content_type="text/csv; charset=utf-8")
        suffixe = str(annee) if annee else "complet"
        reponse["Content-Disposition"] = f'attachment; filename="loyers-export-{suffixe}.csv"'
        return reponse


class SanteView(APIView):
    """Point de contrôle (santé API + base de données) pour Vercel."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        from loyer_api.services import url_frontend, verifier_frontend

        db_cfg = settings.DATABASES["default"]
        moteur = db_cfg["ENGINE"].rsplit(".", 1)[-1]
        hote = str(db_cfg.get("HOST") or "")
        hebergeur_bdd = "neon" if "neon.tech" in hote else ("local" if "sqlite" in moteur else "postgres")
        stockage = "vercel_blob" if getattr(settings, "BLOB_READ_WRITE_TOKEN", "") else "local"
        push_configure = bool(
            getattr(settings, "VAPID_PUBLIC_KEY", "").strip()
            and getattr(settings, "VAPID_PRIVATE_KEY", "").strip()
        )
        frontend_info = {
            "binde": bool(url_frontend()),
            "prefixe": getattr(settings, "FRONTEND_PUBLIC_PATH", "/app"),
        }
        if request.query_params.get("verifier_frontend") == "1":
            etat = verifier_frontend()
            frontend_info.update({"joignable": etat["joignable"], "statut": etat["statut"]})

        try:
            connection.ensure_connection()
        except Exception:
            return Response(
                {
                    "ok": False,
                    "bdd": "erreur",
                    "hebergeur_bdd": hebergeur_bdd,
                    "stockage": stockage,
                    "push_configure": push_configure,
                    "frontend": frontend_info,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(
            {
                "ok": True,
                "bdd": moteur,
                "hebergeur_bdd": hebergeur_bdd,
                "stockage": stockage,
                "push_configure": push_configure,
                "frontend": frontend_info,
            }
        )


class CronTachesView(APIView):
    """Tâches planifiées quotidiennes appelées par Vercel Cron (Bearer CRON_SECRET)."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        secret = getattr(settings, "CRON_SECRET", "")
        recu = request.headers.get("Authorization", "")
        if not secret or not hmac.compare_digest(recu, f"Bearer {secret}"):
            return Response({"detail": "Non autorisé."}, status=status.HTTP_401_UNAUTHORIZED)

        mois = service_factures.mois_courant()
        proprietaires = User.objects.filter(role=User.PROPRIETAIRE)
        nb_proprios = 0
        for proprio in proprietaires:
            service_factures.assurer_factures(proprio, mois)
            nb_proprios += 1
        rappels_envoyes = service_rappels.envoyer()
        return Response(
            {
                "ok": True,
                "mois": mois.strftime("%Y-%m"),
                "proprietaires": nb_proprios,
                "rappels_envoyes": rappels_envoyes,
            }
        )
