import uuid

from comptes.models import User
from gestion.models import Bail, Facture, Logement, Releve

from .base import BaseTest, image_test


class InscriptionProprietaireTest(BaseTest):
    def test_inscription_cree_un_proprietaire_et_connecte(self):
        reponse = self.client.post(
            "/api/auth/inscription/",
            {
                "nom_complet": "  Kossi Mensah  ",
                "telephone": "+229 01 96 55 44 33",
                "email": "",
                "mot_de_passe": "secret123",
            },
            content_type="application/json",
        )
        self.assertEqual(reponse.status_code, 201)
        donnees = reponse.json()
        self.assertIn("access", donnees)
        self.assertIn("refresh", donnees)
        self.assertEqual(donnees["utilisateur"]["role"], "proprietaire")
        self.assertEqual(donnees["utilisateur"]["telephone"], "0196554433")
        self.assertEqual(donnees["utilisateur"]["nom_complet"], "Kossi Mensah")

        moi = self.client.get("/api/moi/", HTTP_AUTHORIZATION=f"Bearer {donnees['access']}")
        self.assertEqual(moi.status_code, 200)
        self.assertEqual(moi.json()["nb_logements"], 0)

    def test_inscription_refuse_doublon_telephone(self):
        reponse = self.client.post(
            "/api/auth/inscription/",
            {
                "nom_complet": "Doublon",
                "telephone": "01 96 00 11 22",
                "mot_de_passe": "secret123",
            },
            content_type="application/json",
        )
        self.assertEqual(reponse.status_code, 400)
        self.assertIn("telephone", reponse.json())

    def test_inscription_refuse_numero_ou_mot_de_passe_invalide(self):
        mauvais_num = self.client.post(
            "/api/auth/inscription/",
            {"nom_complet": "Test", "telephone": "123", "mot_de_passe": "secret123"},
            content_type="application/json",
        )
        self.assertEqual(mauvais_num.status_code, 400)

        mauvais_mdp = self.client.post(
            "/api/auth/inscription/",
            {"nom_complet": "Test", "telephone": "0196554411", "mot_de_passe": "123"},
            content_type="application/json",
        )
        self.assertEqual(mauvais_mdp.status_code, 400)

    def test_rafraichir_jeton_utilisateur_supprime_renvoie_401(self):
        reponse = self.client.post(
            "/api/auth/inscription/",
            {"nom_complet": "Temporaire", "telephone": "0196554422", "mot_de_passe": "secret123"},
            content_type="application/json",
        )
        refresh = reponse.json()["refresh"]
        User.objects.filter(telephone="0196554422").delete()
        rafraichi = self.client.post(
            "/api/auth/rafraichir/",
            {"refresh": refresh},
            content_type="application/json",
        )
        self.assertEqual(rafraichi.status_code, 401)


class GestionProprietaireTest(BaseTest):
    def test_proprio_ajoute_un_locataire_sans_email_et_le_locataire_se_connecte(self):
        client_proprio = self.client_de(self.proprio)
        reponse = client_proprio.post(
            "/api/proprio/locataires/",
            {
                "nom_complet": "Afi Kouassi",
                "telephone": "01 97 88 77 66",
                "mot_de_passe": "passe2026",
            },
            format="json",
        )
        self.assertEqual(reponse.status_code, 201)
        locataire = reponse.json()
        self.assertEqual(locataire["telephone"], "0197887766")
        self.assertEqual(locataire["email"], "")
        self.assertIsNone(locataire["bail_actif"])

        # le locataire peut se connecter et /api/moi/ répond 200 même sans bail
        connexion = self.client.post(
            "/api/auth/connexion/",
            {"telephone": "0197887766", "mot_de_passe": "passe2026"},
            content_type="application/json",
        )
        self.assertEqual(connexion.status_code, 200)
        jeton = connexion.json()["access"]
        moi = self.client.get("/api/moi/", HTTP_AUTHORIZATION=f"Bearer {jeton}")
        self.assertEqual(moi.status_code, 200)
        self.assertIsNone(moi.json()["bail"])
        self.assertEqual(moi.json()["proprietaire"]["id"], self.proprio.pk)

    def test_un_locataire_ne_cree_pas_de_locataire_ni_logement(self):
        client_loc = self.client_de(self.mariam)
        self.assertEqual(
            client_loc.post(
                "/api/proprio/locataires/",
                {"nom_complet": "X", "telephone": "0197111111", "mot_de_passe": "secret123"},
                format="json",
            ).status_code,
            403,
        )
        self.assertEqual(
            client_loc.post(
                "/api/proprio/logements/",
                {"code": "9Z", "nom": "Studio 9Z"},
                format="json",
            ).status_code,
            403,
        )

    def test_proprio_cree_logement_et_attribue_bail(self):
        client = self.client_de(self.proprio)
        loc_rep = client.post(
            "/api/proprio/locataires/",
            {
                "nom_complet": "Benoit D.",
                "telephone": "01 97 22 33 44",
                "email": "benoit@exemple.com",
                "mot_de_passe": "secret123",
            },
            format="json",
        )
        self.assertEqual(loc_rep.status_code, 201)
        locataire_id = loc_rep.json()["id"]

        log_rep = client.post(
            "/api/proprio/logements/",
            {
                "code": "3C",
                "nom": "Appartement 3C",
                "nom_court": "Appt 3C",
                "ville": "Cotonou",
                "index_initial_elec": 100,
                "index_initial_eau": 25,
            },
            format="json",
        )
        self.assertEqual(log_rep.status_code, 201)
        logement_id = log_rep.json()["id"]
        self.assertIsNone(log_rep.json()["bail_actif"])

        # doublon de code refusé pour le même propriétaire
        doublon = client.post(
            "/api/proprio/logements/",
            {"code": "3c", "nom": "Autre"},
            format="json",
        )
        self.assertEqual(doublon.status_code, 400)

        bail_rep = client.post(
            "/api/proprio/baux/",
            {
                "logement": logement_id,
                "locataire": locataire_id,
                "loyer": 95000,
                "prix_kwh": 160,
                "prix_m3": 420,
                "autres_charges": 3000,
                "jour_echeance": 28,
                "delai_grace": 3,
                "penalite_par_jour": 1500,
                "plafond_penalite": None,
            },
            format="json",
        )
        self.assertEqual(bail_rep.status_code, 201)
        bail_id = bail_rep.json()["id"]
        self.assertTrue(Facture.objects.filter(bail_id=bail_id, mois=self.mois).exists())

        # le logement est maintenant occupé : impossible d'y attribuer un second bail actif
        autre_loc = client.post(
            "/api/proprio/locataires/",
            {"nom_complet": "Autre", "telephone": "01 97 33 44 55", "mot_de_passe": "secret123"},
            format="json",
        ).json()["id"]
        conflit = client.post(
            "/api/proprio/baux/",
            {
                "logement": logement_id,
                "locataire": autre_loc,
                "loyer": 80000,
                "prix_kwh": 150,
                "prix_m3": 400,
                "autres_charges": 0,
                "jour_echeance": 28,
                "delai_grace": 3,
                "penalite_par_jour": 0,
            },
            format="json",
        )
        self.assertEqual(conflit.status_code, 400)

        # isolation entre propriétaires
        autre_proprio = User.objects.create_user(
            "0196998877", "secret123", nom_complet="Autre Proprio", role=User.PROPRIETAIRE
        )
        client_autre = self.client_de(autre_proprio)
        self.assertEqual(client_autre.get("/api/proprio/locataires/").json(), [])
        self.assertEqual(client_autre.get("/api/proprio/logements/").json(), [])
        # un autre propriétaire ne peut pas attribuer un bail sur un bien/locataire qui ne lui appartient pas
        intrus = client_autre.post(
            "/api/proprio/baux/",
            {
                "logement": logement_id,
                "locataire": autre_loc,
                "loyer": 80000,
                "prix_kwh": 150,
                "prix_m3": 400,
                "autres_charges": 0,
                "jour_echeance": 28,
                "delai_grace": 3,
                "penalite_par_jour": 0,
            },
            format="json",
        )
        self.assertEqual(intrus.status_code, 400)
        # mais il peut utiliser le même code de logement pour ses propres biens
        meme_code = client_autre.post(
            "/api/proprio/logements/",
            {"code": "3C", "nom": "Mon 3C"},
            format="json",
        )
        self.assertEqual(meme_code.status_code, 201)

    def test_lister_et_modifier_logements_et_cloturer_bail(self):
        client = self.client_de(self.proprio)
        libre = client.post(
            "/api/proprio/logements/",
            {"code": "L1", "nom": "Studio L1", "ville": "Porto-Novo"},
            format="json",
        )
        self.assertEqual(libre.status_code, 201)
        libre_id = libre.json()["id"]

        # lister quand il y a un logement occupé et un logement libre ne plante pas
        liste = client.get("/api/proprio/logements/")
        self.assertEqual(liste.status_code, 200)
        par_code = {g["code"]: g for g in liste.json()}
        self.assertIsNotNone(par_code["2B"]["bail_actif"])
        self.assertIsNone(par_code["L1"]["bail_actif"])

        # modification d'un logement
        modif = client.patch(
            f"/api/proprio/logements/{libre_id}/",
            {"nom": "Studio L1 Rénové", "index_initial_elec": 50},
            format="json",
        )
        self.assertEqual(modif.status_code, 200)
        self.assertEqual(modif.json()["nom"], "Studio L1 Rénové")

        # impossible de prendre un code déjà utilisé par un autre logement du propriétaire
        conflit_code = client.patch(
            f"/api/proprio/logements/{libre_id}/",
            {"code": "2B"},
            format="json",
        )
        self.assertEqual(conflit_code.status_code, 400)

        # création d'un brouillon puis clôture du bail
        self.saisir(Releve.ELEC, 4298, valider=True)
        self.assertTrue(Facture.objects.filter(bail=self.bail, publiee=False).exists())

        cloture = client.post(f"/api/proprio/baux/{self.bail.pk}/cloturer/")
        self.assertEqual(cloture.status_code, 200)
        self.bail.refresh_from_db()
        self.assertFalse(self.bail.actif)
        self.assertFalse(Facture.objects.filter(bail=self.bail, publiee=False).exists())

        # le logement redevient libre
        par_code_apres = {g["code"]: g for g in client.get("/api/proprio/logements/").json()}
        self.assertIsNone(par_code_apres["2B"]["bail_actif"])

    def test_cloture_bloquee_si_paiement_en_verification(self):
        facture = self.valider_les_deux()
        facture.statut = Facture.EN_VERIFICATION
        facture.save(update_fields=["statut"])
        reponse = self.client_de(self.proprio).post(f"/api/proprio/baux/{self.bail.pk}/cloturer/")
        self.assertEqual(reponse.status_code, 409)

    def test_proprio_saisit_et_valide_releve_pour_locataire(self):
        client = self.client_de(self.proprio)
        ctx = client.get(f"/api/releves/contexte/?bail={self.bail.pk}")
        self.assertEqual(ctx.status_code, 200)
        self.assertEqual(ctx.json()["elec"]["dernier_index"], 4218)

        # saisie d'un index inférieur refusée
        bas = client.post(
            "/api/releves/",
            {
                "client_uuid": str(uuid.uuid4()),
                "bail": self.bail.pk,
                "type": "elec",
                "mois": self.mois.isoformat(),
                "nouvel_index": "4000",
                "photo": image_test(),
            },
            format="multipart",
        )
        self.assertEqual(bas.status_code, 400)

        # saisie valide : validée immédiatement et montant calculé
        elec = client.post(
            "/api/releves/",
            {
                "client_uuid": str(uuid.uuid4()),
                "bail": self.bail.pk,
                "type": "elec",
                "mois": self.mois.isoformat(),
                "nouvel_index": "4298",
                "photo": image_test(),
            },
            format="multipart",
        )
        self.assertEqual(elec.status_code, 201)
        self.assertEqual(elec.json()["statut"], "valide")
        self.assertEqual(elec.json()["montant"], 12400)

        # saisie de l'eau dans la foulée : publie la facture
        eau = client.post(
            "/api/releves/",
            {
                "client_uuid": str(uuid.uuid4()),
                "bail": self.bail.pk,
                "type": "eau",
                "mois": self.mois.isoformat(),
                "nouvel_index": "200",
                "photo": image_test(),
            },
            format="multipart",
        )
        self.assertEqual(eau.status_code, 201)
        self.assertEqual(eau.json()["statut"], "valide")
        facture = Facture.objects.get(bail=self.bail, mois=self.mois)
        self.assertTrue(facture.publiee)

        # un autre propriétaire n'accède pas à ce bail
        autre = User.objects.create_user(
            "0196776655", "secret123", nom_complet="Autre Proprio", role=User.PROPRIETAIRE
        )
        self.assertEqual(
            self.client_de(autre).get(f"/api/releves/contexte/?bail={self.bail.pk}").status_code,
            404,
        )
