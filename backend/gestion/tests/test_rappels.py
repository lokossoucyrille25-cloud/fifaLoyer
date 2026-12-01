from datetime import timedelta

from gestion.models import Notification
from gestion.services import rappels

from .base import BaseTest


class RappelsAutomatiquesTest(BaseTest):
    def setUp(self):
        super().setUp()
        self.facture = self.facture_en_retard(-10)  # échéance dans 10 jours
        self.mois_facture = self.facture.mois

    def test_rappel_trois_jours_avant_l_echeance(self):
        jour = self.facture.date_echeance - timedelta(days=3)
        self.assertEqual(rappels.envoyer(jour), 1)
        notif = Notification.objects.get(destinataire=self.mariam, type="rappel")
        self.assertIn("3 jours", notif.titre)

    def test_le_meme_rappel_n_est_pas_envoye_deux_fois(self):
        jour = self.facture.date_echeance - timedelta(days=3)
        rappels.envoyer(jour)
        self.assertEqual(rappels.envoyer(jour), 0)
        self.assertEqual(Notification.objects.filter(destinataire=self.mariam, type="rappel").count(), 1)

    def test_rappel_le_jour_de_l_echeance(self):
        rappels.envoyer(self.facture.date_echeance)
        self.assertTrue(
            Notification.objects.filter(destinataire=self.mariam, titre__contains="aujourd'hui").exists()
        )

    def test_avis_quand_la_penalite_commence(self):
        premier_jour = self.facture.date_echeance + timedelta(days=self.bail.delai_grace + 1)
        rappels.envoyer(premier_jour)
        self.assertTrue(Notification.objects.filter(destinataire=self.mariam, type="retard").exists())

    def test_pas_de_rappel_pour_une_facture_payee(self):
        self.facture.statut = "payee"
        self.facture.save()
        self.assertEqual(rappels.envoyer(self.facture.date_echeance), 0)

    def test_le_locataire_peut_couper_les_rappels_de_loyer(self):
        self.mariam.preferences = {**self.mariam.preferences, "rappel_loyer": False}
        self.mariam.save()
        rappels.envoyer(self.facture.date_echeance - timedelta(days=3))
        self.assertFalse(Notification.objects.filter(destinataire=self.mariam).exists())

    def test_rappel_des_releves_a_partir_du_25(self):
        from django.utils import timezone

        aujourdhui = timezone.localdate()
        le_24 = aujourdhui.replace(day=24)
        le_25 = aujourdhui.replace(day=25)
        self.assertEqual(rappels.envoyer(le_24), 0)
        rappels.envoyer(le_25)
        self.assertTrue(Notification.objects.filter(destinataire=self.mariam, type="rappel_releve").exists())

    def test_pas_de_rappel_de_releve_si_tout_est_deja_saisi(self):
        from django.utils import timezone

        self.saisir("elec", 4298)
        self.saisir("eau", 200)
        rappels.envoyer(timezone.localdate().replace(day=26))
        self.assertFalse(Notification.objects.filter(destinataire=self.mariam, type="rappel_releve").exists())
