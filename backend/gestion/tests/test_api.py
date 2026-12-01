from comptes.models import User
from gestion.models import Bail, Facture, Logement

from .base import BaseTest


class ConnexionTest(BaseTest):
    def test_connexion_avec_numero_formate(self):
        reponse = self.client.post(
            "/api/auth/connexion/",
            {"telephone": "01 97 12 34 56", "mot_de_passe": "secret123"}, content_type="application/json",
        )
        self.assertEqual(reponse.status_code, 200)
        donnees = reponse.json()
        self.assertIn("access", donnees)
        self.assertEqual(donnees["utilisateur"]["role"], "locataire")

    def test_connexion_avec_l_indicatif(self):
        reponse = self.client.post(
            "/api/auth/connexion/",
            {"telephone": "+229 01 97 12 34 56", "mot_de_passe": "secret123"},
            content_type="application/json",
        )
        self.assertEqual(reponse.status_code, 200)

    def test_mauvais_mot_de_passe(self):
        reponse = self.client.post(
            "/api/auth/connexion/",
            {"telephone": "0197123456", "mot_de_passe": "faux"}, content_type="application/json",
        )
        self.assertEqual(reponse.status_code, 401)

    def test_l_api_demande_un_jeton(self):
        self.assertEqual(self.client.get("/api/moi/").status_code, 401)

    def test_le_jeton_donne_acces_a_l_api(self):
        jetons = self.client.post(
            "/api/auth/connexion/",
            {"telephone": "0197123456", "mot_de_passe": "secret123"}, content_type="application/json",
        ).json()
        reponse = self.client.get("/api/moi/", HTTP_AUTHORIZATION=f"Bearer {jetons['access']}")
        self.assertEqual(reponse.status_code, 200)


class MoiTest(BaseTest):
    def test_locataire_recoit_son_bail_et_le_contact_du_proprietaire(self):
        donnees = self.client_de(self.mariam).get("/api/moi/").json()
        self.assertEqual(donnees["bail"]["loyer"], 85000)
        self.assertEqual(donnees["bail"]["logement"]["court"], "Appt 2B")
        self.assertEqual(donnees["proprietaire"]["whatsapp"], "2290196001122")

    def test_proprietaire_recoit_le_nombre_de_logements(self):
        donnees = self.client_de(self.proprio).get("/api/moi/").json()
        self.assertEqual(donnees["nb_logements"], 1)
        self.assertNotIn("bail", donnees)

    def test_modifier_ses_preferences(self):
        reponse = self.client_de(self.mariam).patch(
            "/api/moi/", {"preferences": {"rappel_loyer": False, "email": True, "inconnue": True}}, format="json"
        )
        self.assertEqual(reponse.status_code, 200)
        self.mariam.refresh_from_db()
        self.assertFalse(self.mariam.preferences["rappel_loyer"])
        self.assertNotIn("inconnue", self.mariam.preferences)

    def test_le_role_ne_se_change_pas_depuis_l_api(self):
        self.client_de(self.mariam).patch("/api/moi/", {"role": "proprietaire"}, format="json")
        self.mariam.refresh_from_db()
        self.assertEqual(self.mariam.role, "locataire")


class VisibiliteDesFacturesTest(BaseTest):
    def setUp(self):
        super().setUp()
        self.autre = User.objects.create_user("0197000002", "secret123", nom_complet="Serge K.")
        logement = Logement.objects.create(proprietaire=self.proprio, code="1A", nom="Appartement 1A")
        self.bail_autre = Bail.objects.create(
            logement=logement, locataire=self.autre, loyer=80000, jour_echeance=31
        )

    def test_le_locataire_ne_voit_pas_les_brouillons(self):
        self.saisir("elec", 4298, valider=True)  # une seule des deux : brouillon
        self.assertEqual(self.client_de(self.mariam).get("/api/factures/").json(), [])

    def test_le_locataire_ne_voit_pas_la_facture_d_un_autre(self):
        facture = self.valider_les_deux()
        self.assertEqual(self.client_de(self.autre).get(f"/api/factures/{facture.pk}/").status_code, 404)
        self.assertEqual(self.client_de(self.mariam).get(f"/api/factures/{facture.pk}/").status_code, 200)

    def test_le_proprietaire_voit_tous_ses_brouillons(self):
        self.saisir("elec", 4298, valider=True)
        liste = self.client_de(self.proprio).get("/api/factures/").json()
        self.assertEqual(len(liste), 1)
        self.assertFalse(liste[0]["publiee"])

    def test_statut_en_retard_calcule_a_l_affichage(self):
        facture = self.facture_en_retard(7)
        donnees = self.client_de(self.mariam).get(f"/api/factures/{facture.pk}/").json()
        self.assertEqual(donnees["statut"], "en_retard")
        self.assertEqual(donnees["jours_de_retard"], 7)
        self.assertEqual(donnees["penalite"], 8000)
        self.assertEqual(donnees["total"], facture.base + 8000)

    def test_publier_a_la_main_previent_le_locataire(self):
        self.saisir("elec", 4298, valider=True)
        facture = Facture.objects.get(bail=self.bail)
        reponse = self.client_de(self.proprio).post(f"/api/factures/{facture.pk}/publier/")
        self.assertEqual(reponse.status_code, 200)
        self.assertTrue(reponse.json()["publiee"])
        self.assertEqual(len(self.client_de(self.mariam).get("/api/factures/").json()), 1)


class TableauProprietaireTest(BaseTest):
    def test_totaux_du_mois(self):
        self.valider_les_deux()
        donnees = self.client_de(self.proprio).get("/api/proprio/tableau/").json()
        self.assertEqual(donnees["attendu"], 107200)
        self.assertEqual(donnees["encaisse"], 0)
        self.assertEqual(donnees["nb_factures"], 1)
        self.assertEqual(donnees["lignes"][0]["action"], "attente")

    def test_un_locataire_n_a_pas_acces(self):
        self.assertEqual(self.client_de(self.mariam).get("/api/proprio/tableau/").status_code, 403)

    def test_les_brouillons_sont_crees_automatiquement(self):
        donnees = self.client_de(self.proprio).get("/api/proprio/tableau/").json()
        self.assertEqual(donnees["lignes"][0]["action"], "publier")

    def test_mois_invalide(self):
        reponse = self.client_de(self.proprio).get("/api/proprio/tableau/?mois=abc")
        self.assertEqual(reponse.status_code, 400)


class ConditionsDuBailTest(BaseTest):
    def test_le_proprietaire_modifie_les_conditions(self):
        reponse = self.client_de(self.proprio).patch(
            f"/api/proprio/baux/{self.bail.pk}/",
            {"loyer": 90000, "prix_kwh": 170, "penalite_par_jour": 1500, "plafond_penalite": None},
            format="json",
        )
        self.assertEqual(reponse.status_code, 200)
        self.bail.refresh_from_db()
        self.assertEqual(self.bail.loyer, 90000)
        self.assertEqual(self.bail.prix_kwh, 170)
        self.assertIsNone(self.bail.plafond_penalite)

    def test_le_brouillon_suit_les_nouvelles_conditions(self):
        self.saisir("elec", 4298, valider=True)
        self.client_de(self.proprio).patch(
            f"/api/proprio/baux/{self.bail.pk}/", {"loyer": 90000}, format="json"
        )
        self.assertEqual(Facture.objects.get(bail=self.bail).loyer, 90000)

    def test_une_facture_publiee_garde_son_loyer(self):
        facture = self.valider_les_deux()
        self.client_de(self.proprio).patch(
            f"/api/proprio/baux/{self.bail.pk}/", {"loyer": 90000}, format="json"
        )
        facture.refresh_from_db()
        self.assertEqual(facture.loyer, 85000)

    def test_jour_d_echeance_hors_limites(self):
        reponse = self.client_de(self.proprio).patch(
            f"/api/proprio/baux/{self.bail.pk}/", {"jour_echeance": 45}, format="json"
        )
        self.assertEqual(reponse.status_code, 400)

    def test_un_locataire_ne_modifie_pas_son_bail(self):
        reponse = self.client_de(self.mariam).patch(
            f"/api/proprio/baux/{self.bail.pk}/", {"loyer": 1}, format="json"
        )
        self.assertEqual(reponse.status_code, 403)


class ChargesEtContexteTest(BaseTest):
    def test_charges_sur_cinq_mois(self):
        self.saisir("elec", 4298, valider=True)
        donnees = self.client_de(self.mariam).get("/api/charges/").json()
        self.assertEqual(len(donnees["serie"]), 5)
        courant = donnees["serie"][-1]
        self.assertEqual(courant["electricite"], 12400)
        self.assertEqual(courant["autres"], 5000)

    def test_contexte_de_saisie(self):
        donnees = self.client_de(self.mariam).get("/api/releves/contexte/").json()
        self.assertEqual(donnees["elec"]["dernier_index"], 4218)
        self.assertEqual(donnees["eau"]["prix"], 400)
        self.assertIsNone(donnees["elec"]["deja"])

    def test_contexte_signale_un_releve_deja_valide(self):
        self.saisir("elec", 4298, valider=True)
        donnees = self.client_de(self.mariam).get("/api/releves/contexte/").json()
        self.assertEqual(donnees["elec"]["deja"]["statut"], "valide")

    def test_notifications(self):
        self.valider_les_deux()
        client = self.client_de(self.mariam)
        liste = client.get("/api/notifications/").json()
        self.assertGreaterEqual(len(liste), 3)
        self.assertEqual(client.get("/api/moi/").json()["non_lues"], len(liste))
        client.post("/api/notifications/tout-lire/")
        self.assertEqual(client.get("/api/moi/").json()["non_lues"], 0)
