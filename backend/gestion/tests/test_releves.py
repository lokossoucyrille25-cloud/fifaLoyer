import uuid
from decimal import Decimal

from gestion import calcul
from gestion.models import Facture, Notification, Paiement, Releve
from gestion.services import paiements, releves

from .base import BaseTest, image_test


class SaisieDeReleveTest(BaseTest):
    def test_premier_releve_part_de_l_index_initial_du_logement(self):
        releve = self.saisir(Releve.ELEC, 4298)
        self.assertEqual(releve.statut, Releve.EN_ATTENTE)
        self.assertEqual(releve.ancien_index, Decimal("4218"))
        self.assertEqual(releve.consommation, Decimal("80"))

    def test_l_index_valide_du_mois_dernier_sert_de_depart(self):
        mois_dernier = calcul.decaler_mois(self.mois, -1)
        self.saisir(Releve.ELEC, 4250, mois=mois_dernier, valider=True)
        releve = self.saisir(Releve.ELEC, 4300)
        self.assertEqual(releve.ancien_index, Decimal("4250"))

    def test_le_meme_envoi_rejoue_ne_cree_pas_de_doublon(self):
        client = self.client_de(self.mariam)
        envoi = {
            "client_uuid": str(uuid.uuid4()), "type": "elec", "mois": self.mois.isoformat(),
            "nouvel_index": "4298",
        }
        premier = client.post("/api/releves/", {**envoi, "photo": image_test()}, format="multipart")
        second = client.post("/api/releves/", {**envoi, "photo": image_test()}, format="multipart")
        self.assertEqual(premier.status_code, 201)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(premier.json()["id"], second.json()["id"])
        self.assertEqual(Releve.objects.count(), 1)

    def test_mois_a_venir_refuse(self):
        mois_suivant = calcul.decaler_mois(self.mois, 1)
        reponse = self.client_de(self.mariam).post(
            "/api/releves/",
            {"client_uuid": str(uuid.uuid4()), "type": "eau", "mois": mois_suivant.isoformat(),
             "nouvel_index": "200", "photo": image_test()},
            format="multipart",
        )
        self.assertEqual(reponse.status_code, 400)

    def test_sans_photo_pas_de_releve(self):
        reponse = self.client_de(self.mariam).post(
            "/api/releves/",
            {"client_uuid": str(uuid.uuid4()), "type": "eau", "mois": self.mois.isoformat(),
             "nouvel_index": "200"},
            format="multipart",
        )
        self.assertEqual(reponse.status_code, 400)
        self.assertIn("photo", reponse.json())

    def test_le_proprietaire_est_prevenu_d_un_nouveau_releve(self):
        self.saisir(Releve.ELEC, 4298)
        self.assertTrue(
            Notification.objects.filter(destinataire=self.proprio, type="releve").exists()
        )


class ValidationTest(BaseTest):
    def test_validation_calcule_le_montant_avec_le_tarif_du_bail(self):
        releve = self.saisir(Releve.ELEC, 4298, valider=True)
        self.assertEqual(releve.statut, Releve.VALIDE)
        self.assertEqual(releve.montant, 12400)  # 80 kWh x 155
        self.assertEqual(releve.prix_unitaire, 155)

    def test_la_facture_n_est_publiee_qu_avec_les_deux_releves(self):
        self.saisir(Releve.ELEC, 4298, valider=True)
        facture = Facture.objects.get(bail=self.bail, mois=self.mois)
        self.assertFalse(facture.publiee)
        self.assertEqual(facture.electricite, 12400)

        self.saisir(Releve.EAU, 200, valider=True)
        facture.refresh_from_db()
        self.assertTrue(facture.publiee)
        self.assertEqual(facture.eau, 4800)  # 12 m3 x 400
        self.assertEqual(facture.base, 85000 + 12400 + 4800 + 5000)

    def test_le_locataire_est_prevenu_quand_la_facture_est_publiee(self):
        self.valider_les_deux()
        self.assertTrue(
            Notification.objects.filter(destinataire=self.mariam, type="facture").exists()
        )

    def test_le_changement_de_tarif_avant_validation_est_pris_en_compte(self):
        releve = self.saisir(Releve.ELEC, 4298)
        self.bail.prix_kwh = 170
        self.bail.save()
        releves.valider(releve)
        releve.refresh_from_db()
        self.assertEqual(releve.montant, 80 * 170)

    def test_valider_deux_fois_est_refuse(self):
        releve = self.saisir(Releve.ELEC, 4298, valider=True)
        reponse = self.client_de(self.proprio).post(f"/api/releves/{releve.pk}/valider/")
        self.assertEqual(reponse.status_code, 409)

    def test_un_locataire_ne_peut_pas_valider(self):
        releve = self.saisir(Releve.ELEC, 4298)
        reponse = self.client_de(self.mariam).post(f"/api/releves/{releve.pk}/valider/")
        self.assertEqual(reponse.status_code, 403)

    def test_impossible_de_valider_quand_la_facture_est_payee(self):
        facture = self.valider_les_deux()
        facture.statut = Facture.PAYEE
        facture.save()
        autre = self.saisir(Releve.EAU, 205)  # conflit : l'eau est déjà validée
        self.assertEqual(autre.statut, Releve.EN_CONFLIT)
        reponse = self.client_de(self.proprio).post(
            f"/api/releves/{autre.pk}/resoudre/", {"choix": "remplacer"}, format="json"
        )
        self.assertEqual(reponse.status_code, 409)

    def test_refus_avec_motif_previent_le_locataire(self):
        releve = self.saisir(Releve.EAU, 200)
        reponse = self.client_de(self.proprio).post(
            f"/api/releves/{releve.pk}/refuser/", {"motif": "Photo floue"}, format="json"
        )
        self.assertEqual(reponse.status_code, 200)
        releve.refresh_from_db()
        self.assertEqual(releve.statut, Releve.REFUSE)
        notif = Notification.objects.filter(destinataire=self.mariam, type="releve").last()
        self.assertIn("Photo floue", notif.message)

    def test_un_autre_proprietaire_ne_voit_pas_le_releve(self):
        from comptes.models import User

        autre = User.objects.create_user("0196009999", "x12345", nom_complet="Autre", role=User.PROPRIETAIRE)
        releve = self.saisir(Releve.ELEC, 4298)
        self.assertEqual(self.client_de(autre).get(f"/api/releves/{releve.pk}/").status_code, 404)


class ConflitDeReleveTest(BaseTest):
    def test_un_releve_tardif_ne_remplace_pas_le_releve_valide(self):
        valide = self.saisir(Releve.ELEC, 4298, valider=True)
        tardif = self.saisir(Releve.ELEC, 4262)
        self.assertEqual(tardif.statut, Releve.EN_CONFLIT)
        self.assertEqual(tardif.raison_conflit, Releve.DEJA_VALIDE)
        valide.refresh_from_db()
        self.assertEqual(valide.statut, Releve.VALIDE)
        self.assertEqual(valide.nouvel_index, Decimal("4298"))

    def test_conflit_visible_dans_l_api_avec_l_index_valide(self):
        self.saisir(Releve.ELEC, 4298, valider=True)
        tardif = self.saisir(Releve.ELEC, 4262)
        donnees = self.client_de(self.mariam).get(f"/api/releves/{tardif.pk}/").json()
        self.assertEqual(donnees["statut"], "en_conflit")
        self.assertEqual(donnees["conflit"]["index_valide"], 4298)

    def test_locataire_et_proprietaire_sont_prevenus(self):
        self.saisir(Releve.ELEC, 4298, valider=True)
        self.saisir(Releve.ELEC, 4262)
        self.assertTrue(Notification.objects.filter(destinataire=self.mariam, type="conflit").exists())
        self.assertTrue(Notification.objects.filter(destinataire=self.proprio, type="conflit").exists())

    def test_index_inferieur_au_dernier_releve_valide(self):
        mois_dernier = calcul.decaler_mois(self.mois, -1)
        self.saisir(Releve.ELEC, 4300, mois=mois_dernier, valider=True)
        releve = self.saisir(Releve.ELEC, 4100)
        self.assertEqual(releve.statut, Releve.EN_CONFLIT)
        self.assertEqual(releve.raison_conflit, Releve.INDEX_INFERIEUR)

    def test_resoudre_en_gardant_le_releve_valide(self):
        self.saisir(Releve.ELEC, 4298, valider=True)
        tardif = self.saisir(Releve.ELEC, 4262)
        reponse = self.client_de(self.proprio).post(
            f"/api/releves/{tardif.pk}/resoudre/", {"choix": "garder"}, format="json"
        )
        self.assertEqual(reponse.status_code, 200)
        tardif.refresh_from_db()
        self.assertEqual(tardif.statut, Releve.REFUSE)

    def test_resoudre_en_remplacant_recalcule_la_facture(self):
        self.saisir(Releve.EAU, 200, valider=True)
        ancien = self.saisir(Releve.ELEC, 4298, valider=True)
        nouveau = self.saisir(Releve.ELEC, 4268)
        reponse = self.client_de(self.proprio).post(
            f"/api/releves/{nouveau.pk}/resoudre/", {"choix": "remplacer"}, format="json"
        )
        self.assertEqual(reponse.status_code, 200)
        ancien.refresh_from_db()
        nouveau.refresh_from_db()
        self.assertEqual(ancien.statut, Releve.REMPLACE)
        self.assertEqual(nouveau.statut, Releve.VALIDE)
        facture = Facture.objects.get(bail=self.bail, mois=self.mois)
        self.assertEqual(facture.electricite, 50 * 155)

    def test_un_index_trop_bas_ne_peut_pas_remplacer(self):
        mois_dernier = calcul.decaler_mois(self.mois, -1)
        self.saisir(Releve.ELEC, 4300, mois=mois_dernier, valider=True)
        bas = self.saisir(Releve.ELEC, 4100)
        reponse = self.client_de(self.proprio).post(
            f"/api/releves/{bas.pk}/resoudre/", {"choix": "remplacer"}, format="json"
        )
        self.assertEqual(reponse.status_code, 409)

    def test_valider_un_releve_en_attente_met_les_autres_envois_de_cote(self):
        premier = self.saisir(Releve.EAU, 200)
        second = self.saisir(Releve.EAU, 201)
        releves.valider(second)
        premier.refresh_from_db()
        self.assertEqual(premier.statut, Releve.REMPLACE)


class FactureVerrouilleeTest(BaseTest):
    def test_un_paiement_en_cours_empeche_de_changer_la_facture(self):
        facture = self.valider_les_deux()
        paiements.initier(facture, Paiement.MTN, "0197123456")
        conflit = self.saisir(Releve.ELEC, 4299)
        self.assertEqual(conflit.statut, Releve.EN_CONFLIT)
        with self.assertRaises(Exception):
            releves.resoudre_conflit(conflit, "remplacer")
        facture.refresh_from_db()
        self.assertEqual(facture.electricite, 12400)
