from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from comptes import telephone as tel
from comptes.models import User

from . import calcul
from .models import (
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
from .services import releves as service_releves


def initiales(nom):
    return "".join(mot[0] for mot in nom.split()[:2]).upper()


class PersonneSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nom_complet = serializers.CharField()
    initiales = serializers.SerializerMethodField()
    telephone = serializers.CharField()
    telephone_affiche = serializers.SerializerMethodField()
    whatsapp = serializers.SerializerMethodField()

    def get_initiales(self, u):
        return initiales(u.nom_complet)

    def get_telephone_affiche(self, u):
        return tel.afficher(u.telephone)

    def get_whatsapp(self, u):
        return tel.pour_whatsapp(u.telephone)


class ProprietaireContactSerializer(PersonneSerializer):
    operateurs_paiement = serializers.SerializerMethodField()

    def get_operateurs_paiement(self, u):
        bruts = u.comptes_paiement or {}
        return {op: len((bruts.get(op) or "").strip()) == 10 for op in ("mtn", "moov", "celtiis")}


class LogementSerializer(serializers.ModelSerializer):
    court = serializers.CharField(read_only=True)

    class Meta:
        model = Logement
        fields = ["id", "code", "nom", "court", "ville"]


class LogementProprioSerializer(serializers.ModelSerializer):
    court = serializers.CharField(read_only=True)
    bail_actif = serializers.SerializerMethodField()

    class Meta:
        model = Logement
        fields = [
            "id", "code", "nom", "nom_court", "court", "ville",
            "index_initial_elec", "index_initial_eau", "bail_actif",
        ]
        extra_kwargs = {
            "index_initial_elec": {"min_value": 0, "required": False},
            "index_initial_eau": {"min_value": 0, "required": False},
        }

    def validate_code(self, valeur):
        code = valeur.strip()
        if not code:
            raise serializers.ValidationError("Saisissez un code de logement (ex : 2B).")
        proprio = self.context.get("proprietaire")
        if proprio is not None:
            existants = Logement.objects.filter(proprietaire=proprio, code__iexact=code)
            if self.instance is not None:
                existants = existants.exclude(pk=self.instance.pk)
            if existants.exists():
                raise serializers.ValidationError("Vous avez déjà un logement avec ce code.")
        return code

    def validate_nom(self, valeur):
        nom = valeur.strip()
        if not nom:
            raise serializers.ValidationError("Saisissez le nom du logement.")
        return nom

    def validate_nom_court(self, valeur):
        return (valeur or "").strip()

    def validate_ville(self, valeur):
        return (valeur or "").strip()

    def get_bail_actif(self, logement):
        actifs = getattr(logement, "baux_actifs", None)
        if actifs is not None:
            bail = actifs[0] if actifs else None
        else:
            bail = logement.baux.filter(actif=True).select_related("locataire").first()
        if not bail:
            return None
        return {
            "id": bail.pk,
            "locataire_id": bail.locataire_id,
            "locataire": bail.locataire.nom_complet,
            "loyer": bail.loyer,
        }


class LocataireProprioSerializer(PersonneSerializer):
    email = serializers.EmailField(read_only=True)
    bail_actif = serializers.SerializerMethodField()

    def get_bail_actif(self, utilisateur):
        actifs = getattr(utilisateur, "baux_actifs_proprio", None)
        if actifs is not None:
            bail = actifs[0] if actifs else None
        else:
            proprio = self.context.get("proprietaire")
            qs = utilisateur.baux.filter(actif=True)
            if proprio is not None:
                qs = qs.filter(logement__proprietaire=proprio)
            bail = qs.select_related("logement").first()
        if not bail:
            return None
        return {
            "id": bail.pk,
            "logement_id": bail.logement_id,
            "logement": bail.logement.court,
            "loyer": bail.loyer,
        }


CHAMPS_CONDITIONS = [
    "loyer", "caution", "prix_kwh", "prix_m3", "autres_charges",
    "jour_echeance", "delai_grace", "penalite_par_jour", "plafond_penalite",
]


class BailSerializer(serializers.ModelSerializer):
    logement = LogementSerializer(read_only=True)
    locataire = PersonneSerializer(read_only=True)
    caution_a_restituer = serializers.IntegerField(read_only=True)
    complement_caution_du = serializers.IntegerField(read_only=True)

    class Meta:
        model = Bail
        fields = [
            "id", "logement", "locataire", "date_debut", "date_fin", "actif",
            "caution_retenue", "motif_retenue", "caution_a_restituer", "complement_caution_du",
        ] + CHAMPS_CONDITIONS


class BailConditionsSerializer(serializers.ModelSerializer):
    class Meta:
        model = Bail
        fields = CHAMPS_CONDITIONS
        extra_kwargs = {"plafond_penalite": {"required": False, "allow_null": True}}


class BailCreationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Bail
        fields = ["logement", "locataire", "date_debut"] + CHAMPS_CONDITIONS
        extra_kwargs = {
            "plafond_penalite": {"required": False, "allow_null": True},
            "date_debut": {"required": False},
        }

    def validate_logement(self, logement):
        proprio = self.context.get("proprietaire")
        if proprio is not None and logement.proprietaire_id != proprio.pk:
            raise serializers.ValidationError("Ce logement ne vous appartient pas.")
        if Bail.objects.filter(logement=logement, actif=True).exists():
            raise serializers.ValidationError("Ce logement a déjà un bail actif.")
        return logement

    def validate_locataire(self, locataire):
        proprio = self.context.get("proprietaire")
        if locataire.role != User.LOCATAIRE:
            raise serializers.ValidationError("Ce compte n'est pas un compte locataire.")
        if proprio is not None:
            rattache = (
                locataire.cree_par_id == proprio.pk
                or locataire.baux.filter(logement__proprietaire=proprio).exists()
            )
            if not rattache:
                raise serializers.ValidationError("Ce locataire n'est pas rattaché à votre compte.")
        if Bail.objects.filter(locataire=locataire, actif=True).exists():
            raise serializers.ValidationError("Ce locataire a déjà un bail actif.")
        return locataire

    def validate_loyer(self, valeur):
        if valeur <= 0:
            raise serializers.ValidationError("Le loyer doit être supérieur à 0.")
        return valeur


class ReleveSerializer(serializers.ModelSerializer):
    consommation = serializers.DecimalField(max_digits=10, decimal_places=1, read_only=True)
    unite = serializers.CharField(read_only=True)
    montant_estime = serializers.SerializerMethodField()
    prix_actuel = serializers.SerializerMethodField()
    locataire = serializers.SerializerMethodField()
    logement = serializers.SerializerMethodField()
    photo_url = serializers.SerializerMethodField()
    conflit = serializers.SerializerMethodField()

    class Meta:
        model = Releve
        fields = [
            "id", "type", "mois", "ancien_index", "nouvel_index", "consommation", "unite",
            "statut", "raison_conflit", "client_uuid", "saisi_le", "recu_le", "note_locataire",
            "note_proprio", "montant", "prix_unitaire", "montant_estime", "prix_actuel",
            "valide_le", "locataire", "logement", "photo_url", "conflit",
        ]

    def get_montant_estime(self, r):
        if r.statut == Releve.VALIDE:
            return r.montant
        if r.consommation < 0:
            return None
        return calcul.montant_conso(r.consommation, r.bail.prix_unitaire(r.type))

    def get_prix_actuel(self, r):
        return r.bail.prix_unitaire(r.type)

    def get_locataire(self, r):
        return PersonneSerializer(r.bail.locataire).data

    def get_logement(self, r):
        return LogementSerializer(r.bail.logement).data

    def get_photo_url(self, r):
        return f"/api/releves/{r.pk}/photo/"

    def get_conflit(self, r):
        if r.statut != Releve.EN_CONFLIT:
            return None
        if r.raison_conflit == Releve.DEJA_VALIDE:
            valide = Releve.objects.filter(
                bail=r.bail, type=r.type, mois=r.mois, statut=Releve.VALIDE
            ).first()
            return {
                "raison": r.raison_conflit,
                "index_valide": valide.nouvel_index if valide else None,
                "valide_le": valide.valide_le if valide else None,
            }
        return {"raison": r.raison_conflit, "index_valide": r.ancien_index, "valide_le": None}


class ReleveCreationSerializer(serializers.Serializer):
    client_uuid = serializers.UUIDField()
    type = serializers.ChoiceField(choices=Releve.TYPES)
    mois = serializers.DateField()
    nouvel_index = serializers.DecimalField(max_digits=10, decimal_places=1, min_value=0)
    saisi_le = serializers.DateTimeField(required=False)
    note = serializers.CharField(required=False, allow_blank=True, max_length=500)
    photo = serializers.ImageField()

    def validate_photo(self, photo):
        if photo.size > settings.TAILLE_MAX_IMAGE:
            raise serializers.ValidationError("La photo est trop lourde (8 Mo maximum).")
        return photo

    def validate_mois(self, mois):
        courant = timezone.localdate().replace(day=1)
        if mois.replace(day=1) > courant:
            raise serializers.ValidationError("On ne peut pas saisir un relevé pour un mois à venir.")
        return mois


class PaiementResumeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Paiement
        fields = ["id", "mode", "statut", "prestataire_statut", "reference", "operateur"]


class FactureSerializer(serializers.ModelSerializer):
    statut = serializers.SerializerMethodField()
    penalite = serializers.SerializerMethodField()
    total = serializers.SerializerMethodField()
    jours_de_retard = serializers.SerializerMethodField()
    dernier_jour_sans_penalite = serializers.SerializerMethodField()
    debut_penalites = serializers.SerializerMethodField()
    locataire = serializers.SerializerMethodField()
    logement = serializers.SerializerMethodField()
    conditions = serializers.SerializerMethodField()
    paiement = serializers.SerializerMethodField()

    class Meta:
        model = Facture
        fields = [
            "id", "bail_id", "numero", "mois", "date_echeance", "statut", "publiee", "loyer", "electricite",
            "eau", "autres", "charges_communes", "penalite", "total", "conso_elec", "conso_eau",
            "jours_de_retard", "dernier_jour_sans_penalite", "debut_penalites", "locataire",
            "logement", "conditions", "paiement", "payee_le",
        ]

    def get_statut(self, f):
        return f.statut_affiche()

    def get_penalite(self, f):
        return f.penalite_actuelle()

    def get_total(self, f):
        return f.total()

    def get_jours_de_retard(self, f):
        return f.jours_de_retard()

    def get_dernier_jour_sans_penalite(self, f):
        return calcul.dernier_jour_sans_penalite(f.date_echeance, f.bail.delai_grace)

    def get_debut_penalites(self, f):
        return calcul.debut_penalites(f.date_echeance, f.bail.delai_grace)

    def get_locataire(self, f):
        return PersonneSerializer(f.bail.locataire).data

    def get_logement(self, f):
        return LogementSerializer(f.bail.logement).data

    def get_conditions(self, f):
        b = f.bail
        return {
            "prix_kwh": b.prix_kwh,
            "prix_m3": b.prix_m3,
            "delai_grace": b.delai_grace,
            "penalite_par_jour": b.penalite_par_jour,
            "plafond_penalite": b.plafond_penalite,
        }

    def get_paiement(self, f):
        # le paiement en cours ou abouti ; les tentatives annulées ne comptent pas
        actifs = [p for p in f.paiements.all() if p.statut in Paiement.ACTIFS]
        return PaiementResumeSerializer(actifs[0]).data if actifs else None


class PaiementSerializer(serializers.ModelSerializer):
    operateur_libelle = serializers.CharField(source="get_operateur_display", read_only=True)
    facture_id = serializers.IntegerField(read_only=True)
    facture_numero = serializers.CharField(source="facture.numero", read_only=True)
    mois = serializers.DateField(source="facture.mois", read_only=True)
    # le numéro de réception du propriétaire reste caché au locataire
    numero_destinataire = serializers.SerializerMethodField()
    numero_destinataire_affiche = serializers.SerializerMethodField()
    locataire = serializers.SerializerMethodField()
    logement = serializers.SerializerMethodField()
    preuve_url = serializers.SerializerMethodField()
    demande_expire_dans = serializers.SerializerMethodField()
    demande_expiree = serializers.BooleanField(read_only=True)
    loyer_base = serializers.IntegerField(source="facture.base", read_only=True)

    class Meta:
        model = Paiement
        fields = [
            "id", "facture_id", "facture_numero", "mois", "mode", "operateur", "operateur_libelle",
            "numero_mobile", "numero_destinataire", "numero_destinataire_affiche",
            "montant", "loyer_base", "reference", "statut", "prestataire_statut",
            "prestataire_reference", "prestataire_recu_le", "preuve_url", "preuve_envoyee_le",
            "motif_refus", "note", "cree_le", "valide_le", "demande_expire_dans", "demande_expiree",
            "locataire", "logement",
        ]

    def _est_proprio(self):
        requete = self.context.get("request")
        return bool(requete and requete.user.is_authenticated and requete.user.est_proprietaire)

    def get_numero_destinataire(self, p):
        return p.numero_destinataire if self._est_proprio() else ""

    def get_numero_destinataire_affiche(self, p):
        if self._est_proprio() and p.numero_destinataire:
            return tel.afficher(p.numero_destinataire)
        return ""

    def get_locataire(self, p):
        return PersonneSerializer(p.facture.bail.locataire).data

    def get_logement(self, p):
        return LogementSerializer(p.facture.bail.logement).data

    def get_preuve_url(self, p):
        return f"/api/paiements/{p.pk}/preuve-image/" if p.preuve else None

    def get_demande_expire_dans(self, p):
        if p.mode == Paiement.MODE_DIRECT or p.statut != Paiement.INITIE or p.prestataire_statut != Paiement.PS_EN_ATTENTE:
            return None
        ecoule = (timezone.now() - p.demande_envoyee_le).total_seconds()
        return max(0, int(settings.DUREE_DEMANDE_PIN - ecoule))


class PaiementCreationSerializer(serializers.Serializer):
    operateur = serializers.ChoiceField(choices=Paiement.OPERATEURS_MOBILE)
    numero_mobile = serializers.CharField(max_length=20)


class PaiementHorsLigneSerializer(serializers.Serializer):
    operateur = serializers.ChoiceField(choices=Paiement.OPERATEURS, default=Paiement.ESPECES)
    note = serializers.CharField(required=False, allow_blank=True, max_length=300)


class PhotoEtatDesLieuxSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = PhotoEtatDesLieux
        fields = ["id", "legende", "url", "cree_le"]

    def get_url(self, photo):
        return f"/api/etats-lieux/photos/{photo.pk}/"


class EtatDesLieuxSerializer(serializers.ModelSerializer):
    type_libelle = serializers.CharField(source="get_type_display", read_only=True)
    photos = PhotoEtatDesLieuxSerializer(many=True, read_only=True)

    class Meta:
        model = EtatDesLieux
        fields = ["id", "type", "type_libelle", "date", "observations", "photos", "cree_le"]


class IncidentSerializer(serializers.ModelSerializer):
    categorie_libelle = serializers.CharField(source="get_categorie_display", read_only=True)
    statut_libelle = serializers.CharField(source="get_statut_display", read_only=True)
    photo_url = serializers.SerializerMethodField()
    locataire = serializers.SerializerMethodField()
    logement = serializers.SerializerMethodField()

    class Meta:
        model = Incident
        fields = [
            "id", "bail_id", "categorie", "categorie_libelle", "titre", "description",
            "statut", "statut_libelle", "note_proprio", "cout_reparation",
            "photo_url", "locataire", "logement", "cree_le", "resolu_le",
        ]

    def get_photo_url(self, incident):
        return f"/api/incidents/{incident.pk}/photo/" if incident.photo else None

    def get_locataire(self, incident):
        return PersonneSerializer(incident.bail.locataire).data

    def get_logement(self, incident):
        return LogementSerializer(incident.bail.logement).data


class IncidentCreationSerializer(serializers.Serializer):
    bail_id = serializers.IntegerField(required=False)
    categorie = serializers.ChoiceField(choices=Incident.CATEGORIES, default=Incident.AUTRE)
    titre = serializers.CharField(max_length=120)
    description = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    photo = serializers.ImageField(required=False, allow_null=True)

    def validate_titre(self, valeur):
        titre = valeur.strip()
        if not titre:
            raise serializers.ValidationError("Décrivez brièvement le problème.")
        return titre

    def validate_photo(self, photo):
        if photo and photo.size > settings.TAILLE_MAX_IMAGE:
            raise serializers.ValidationError("La photo est trop lourde (8 Mo maximum).")
        return photo


class IncidentMajSerializer(serializers.Serializer):
    statut = serializers.ChoiceField(choices=Incident.STATUTS, required=False)
    note_proprio = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    cout_reparation = serializers.IntegerField(min_value=0, required=False)


class PartChargeCommuneSerializer(serializers.ModelSerializer):
    bail_id = serializers.IntegerField(read_only=True)
    logement = serializers.CharField(source="bail.logement.court", read_only=True)
    locataire = serializers.CharField(source="bail.locataire.nom_complet", read_only=True)

    class Meta:
        model = PartChargeCommune
        fields = ["id", "bail_id", "logement", "locataire", "montant"]


class ChargeCommuneSerializer(serializers.ModelSerializer):
    repartition_libelle = serializers.CharField(source="get_repartition_display", read_only=True)
    parts = PartChargeCommuneSerializer(many=True, read_only=True)

    class Meta:
        model = ChargeCommune
        fields = ["id", "mois", "libelle", "montant_total", "repartition", "repartition_libelle", "parts", "cree_le"]


class ChargeCommuneCreationSerializer(serializers.Serializer):
    mois = serializers.DateField()
    libelle = serializers.CharField(max_length=120)
    montant_total = serializers.IntegerField(min_value=1)
    repartition = serializers.ChoiceField(choices=ChargeCommune.REPARTITIONS, default=ChargeCommune.EGALE)
    baux_ids = serializers.ListField(child=serializers.IntegerField(), required=False)

    def validate_libelle(self, valeur):
        lib = valeur.strip()
        if not lib:
            raise serializers.ValidationError("Indiquez un libellé pour la charge commune.")
        return lib


class AbonnementPushSerializer(serializers.Serializer):
    endpoint = serializers.URLField(max_length=500)
    p256dh = serializers.CharField(max_length=255)
    auth = serializers.CharField(max_length=255)


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "type", "titre", "message", "lien", "lue", "cree_le"]


def contexte_releve(bail, mois):
    """Ce dont le téléphone a besoin pour saisir un relevé, même sans réseau."""
    sortie = {"mois": mois}
    for type_ in (Releve.ELEC, Releve.EAU):
        dernier = service_releves.dernier_releve_valide(bail, type_, avant_mois=mois)
        deja = (
            Releve.objects.filter(bail=bail, type=type_, mois=mois)
            .exclude(statut__in=[Releve.REFUSE, Releve.REMPLACE])
            .order_by("-saisi_le")
            .first()
        )
        sortie[type_] = {
            "dernier_index": dernier.nouvel_index if dernier else bail.logement.index_initial(type_),
            "dernier_releve_mois": dernier.mois if dernier else None,
            "prix": bail.prix_unitaire(type_),
            "unite": "kWh" if type_ == Releve.ELEC else "m³",
            "deja": (
                {"id": deja.pk, "statut": deja.statut, "nouvel_index": deja.nouvel_index}
                if deja
                else None
            ),
        }
    return sortie
