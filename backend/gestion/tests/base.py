import io
import shutil
import tempfile
import uuid
from datetime import timedelta
from decimal import Decimal

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from comptes.models import User
from gestion import calcul
from gestion.models import Bail, Facture, Logement, Releve
from gestion.services import factures, releves

DOSSIER_MEDIA = tempfile.mkdtemp(prefix="loyer-tests-")


def image_test(nom="photo.jpg"):
    tampon = io.BytesIO()
    Image.new("RGB", (40, 30), "gray").save(tampon, "JPEG")
    return SimpleUploadedFile(nom, tampon.getvalue(), content_type="image/jpeg")


@override_settings(MEDIA_ROOT=DOSSIER_MEDIA)
class BaseTest(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(DOSSIER_MEDIA, ignore_errors=True)

    def setUp(self):
        self.proprio = User.objects.create_user(
            "0196001122", "secret123", nom_complet="Propriétaire Test", role=User.PROPRIETAIRE
        )
        self.mariam = User.objects.create_user("0197123456", "secret123", nom_complet="Mariam A.")
        self.logement = Logement.objects.create(
            proprietaire=self.proprio, code="2B", nom="Appartement 2B", nom_court="Appt 2B",
            ville="Cotonou", index_initial_elec=4218, index_initial_eau=188,
        )
        # échéance le 31 : toujours en fin de mois, donc jamais en retard dans un test du mois en cours
        self.bail = Bail.objects.create(
            logement=self.logement, locataire=self.mariam, loyer=85000, prix_kwh=155, prix_m3=400,
            autres_charges=5000, jour_echeance=31, delai_grace=3, penalite_par_jour=2000,
            plafond_penalite=20000, date_debut=timezone.localdate() - timedelta(days=200),
        )
        self.mois = factures.mois_courant()

    def client_de(self, utilisateur):
        client = APIClient()
        client.force_authenticate(utilisateur)
        return client

    def saisir(self, type_=Releve.ELEC, index=4298, mois=None, bail=None, valider=False):
        releve, _ = releves.enregistrer(
            bail or self.bail, type_, mois or self.mois, Decimal(index), image_test(), uuid.uuid4(),
            timezone.now(),
        )
        if valider:
            releves.valider(releve)
            releve.refresh_from_db()
        return releve

    def valider_les_deux(self, elec=4298, eau=200):
        self.saisir(Releve.ELEC, elec, valider=True)
        self.saisir(Releve.EAU, eau, valider=True)
        return Facture.objects.get(bail=self.bail, mois=self.mois)

    def facture_en_retard(self, jours_de_retard, bail=None):
        """Facture publiée d'un mois passé, échue depuis `jours_de_retard` jours."""
        bail = bail or self.bail
        echeance = timezone.localdate() - timedelta(days=jours_de_retard)
        mois = echeance.replace(day=1)
        return Facture.objects.create(
            bail=bail, mois=mois, numero=f"{mois:%Y-%m}-{bail.logement.code}", loyer=bail.loyer,
            electricite=9300, eau=4000, autres=bail.autres_charges, date_echeance=echeance,
            publiee=True, publiee_le=timezone.now(),
        )
