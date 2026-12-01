from urllib.parse import quote

from gestion.models import Facture, Notification, Relance
from gestion.services import formats, relances

from .base import BaseTest


class MessagesDeRelanceTest(BaseTest):
    def test_avant_l_echeance_il_n_y_a_que_le_rappel_amical(self):
        facture = self.valider_les_deux()
        modeles = [m["modele"] for m in relances.messages(facture)]
        self.assertEqual(modeles, ["amical"])

    def test_facture_en_retard_propose_les_trois_modeles(self):
        facture = self.facture_en_retard(7)
        modeles = [m["modele"] for m in relances.messages(facture)]
        self.assertEqual(modeles, ["amical", "retard", "dernier_avis"])

    def test_le_message_de_retard_donne_les_jours_et_la_penalite(self):
        facture = self.facture_en_retard(7)
        retard = next(m for m in relances.messages(facture) if m["modele"] == "retard")["message"]
        self.assertIn("Bonjour Mariam", retard)
        self.assertIn("en retard de 7 jours", retard)
        self.assertIn(f"{formats.fcfa(8000)} FCFA à ce jour", retard)

    def test_le_dernier_avis_inclut_les_penalites(self):
        facture = self.facture_en_retard(7)
        dernier = next(m for m in relances.messages(facture) if m["modele"] == "dernier_avis")["message"]
        self.assertIn(formats.fcfa(facture.base + 8000), dernier)
        self.assertIn("pénalités comprises", dernier)

    def test_retard_pendant_le_delai_de_grace_annonce_la_penalite_a_venir(self):
        facture = self.facture_en_retard(2)
        retard = next(m for m in relances.messages(facture) if m["modele"] == "retard")["message"]
        self.assertIn("s'appliquera à partir du", retard)


class RelancerTest(BaseTest):
    def test_relancer_cree_la_notification_et_le_lien_whatsapp(self):
        facture = self.facture_en_retard(7)
        reponse = self.client_de(self.proprio).post(
            f"/api/factures/{facture.pk}/relancer/", {"modele": "retard"}, format="json"
        )
        self.assertEqual(reponse.status_code, 201)
        donnees = reponse.json()
        self.assertTrue(donnees["lien_whatsapp"].startswith("https://wa.me/2290197123456?text="))
        self.assertIn(quote(donnees["message"]), donnees["lien_whatsapp"])
        self.assertEqual(Relance.objects.filter(facture=facture).count(), 1)
        notif = Notification.objects.get(destinataire=self.mariam, type="relance")
        self.assertEqual(notif.message, donnees["message"])

    def test_modele_indisponible_avant_l_echeance(self):
        facture = self.valider_les_deux()
        reponse = self.client_de(self.proprio).post(
            f"/api/factures/{facture.pk}/relancer/", {"modele": "dernier_avis"}, format="json"
        )
        self.assertEqual(reponse.status_code, 400)

    def test_pas_de_relance_pour_une_facture_payee(self):
        facture = self.facture_en_retard(7)
        facture.statut = Facture.PAYEE
        facture.save()
        reponse = self.client_de(self.proprio).post(
            f"/api/factures/{facture.pk}/relancer/", {"modele": "amical"}, format="json"
        )
        self.assertEqual(reponse.status_code, 409)

    def test_un_locataire_ne_peut_pas_relancer(self):
        facture = self.facture_en_retard(7)
        reponse = self.client_de(self.mariam).post(
            f"/api/factures/{facture.pk}/relancer/", {"modele": "amical"}, format="json"
        )
        self.assertEqual(reponse.status_code, 403)

    def test_apercu_pour_le_proprietaire(self):
        facture = self.facture_en_retard(7)
        reponse = self.client_de(self.proprio).get(f"/api/factures/{facture.pk}/relance-apercu/")
        self.assertEqual(reponse.status_code, 200)
        donnees = reponse.json()
        self.assertEqual(len(donnees["messages"]), 3)
        self.assertEqual(donnees["expediteur"]["telephone"], "0196001122")
