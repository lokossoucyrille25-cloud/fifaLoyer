from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone

from . import telephone as tel


def preferences_par_defaut():
    return {
        "rappel_loyer": True,
        "rappel_releve": True,
        "nouvelle_facture": True,
        "paiement_recu": True,
        "email": False,
        "whatsapp": False,
    }


def comptes_paiement_par_defaut():
    return {
        "mtn": "0159299198",
        "moov": "0164921604",
        "celtiis": "0141672526",
    }


class GestionnaireUtilisateurs(BaseUserManager):
    use_in_migrations = True

    def create_user(self, telephone, password=None, **champs):
        telephone = tel.normaliser(telephone)
        if not telephone:
            raise ValueError("Le numéro de téléphone est obligatoire")
        utilisateur = self.model(telephone=telephone, **champs)
        utilisateur.set_password(password)
        utilisateur.save(using=self._db)
        return utilisateur

    def create_superuser(self, telephone, password=None, **champs):
        champs.setdefault("is_staff", True)
        champs.setdefault("is_superuser", True)
        champs.setdefault("role", User.PROPRIETAIRE)
        return self.create_user(telephone, password, **champs)


class User(AbstractBaseUser, PermissionsMixin):
    LOCATAIRE = "locataire"
    PROPRIETAIRE = "proprietaire"
    ROLES = [(LOCATAIRE, "Locataire"), (PROPRIETAIRE, "Propriétaire")]

    telephone = models.CharField(max_length=15, unique=True)
    nom_complet = models.CharField(max_length=120)
    email = models.EmailField(blank=True)
    role = models.CharField(max_length=15, choices=ROLES, default=LOCATAIRE)
    preferences = models.JSONField(default=preferences_par_defaut, blank=True)
    comptes_paiement = models.JSONField(default=comptes_paiement_par_defaut, blank=True)
    cree_par = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="locataires_crees"
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_creation = models.DateTimeField(default=timezone.now)

    USERNAME_FIELD = "telephone"
    REQUIRED_FIELDS = ["nom_complet"]

    objects = GestionnaireUtilisateurs()

    def __str__(self):
        return f"{self.nom_complet} ({self.telephone})"

    @property
    def prenom(self):
        return self.nom_complet.split()[0] if self.nom_complet else ""

    @property
    def est_proprietaire(self):
        return self.role == self.PROPRIETAIRE
