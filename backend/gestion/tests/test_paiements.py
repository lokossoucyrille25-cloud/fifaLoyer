import json

from django.test import override_settings

from comptes.models import User
from gestion.models import Facture, Logement, Paiement
from gestion.services import paiements
from gestion.services.prestataires import signer

from .base import BaseTest, image_test


def webhook(client, paiement, statut="reussi", montant=None):
    corps = json.dumps(
        {
            "reference": paiement.reference,
            "statut": statut,
            "montant": paiement.montant if montant is None else montant,
            "transaction_id": "TX-123",
        }
    ).encode()
    return client.post(
        "/api/paiements/webhook/", data=corps, content_type="application/json",
        HTTP_X_SIGNATURE=signer(corps),
    )


@override_settings(PRESTATAIRE_PAIEMENT="simule")
class InitierPaiementTest(BaseTest):
    def setUp(self):
        super().setUp()
        self.facture = self.valider_les_deux()
        self.client_locataire = self.client_de(self.mariam)

    def payer(self, facture=None, operateur="mtn"):
        return self.client_locataire.post(
            f"/api/factures/{(facture or self.facture).pk}/payer/",
            {"operateur": operateur, "numero_mobile": "01 97 12 34 56"},
            format="json",
        )

    def test_payer_cree_un_paiement_du_montant_de_la_facture(self):
        reponse = self.payer()
        self.assertEqual(reponse.status_code, 201)
        donnees = reponse.json()
        self.assertEqual(donnees["montant"], 107200)
        self.assertEqual(donnees["statut"], "initie")
        self.assertEqual(donnees["numero_mobile"], "0197123456")
        self.assertRegex(donnees["reference"], r"^MM-\d{4}-\d{4}$")

    def test_une_facture_non_publiee_ne_se_paie_pas(self):
        brouillon = Facture.objects.get(pk=self.facture.pk)
        brouillon.publiee = False
        brouillon.save()
        # le locataire ne la voit même plus
        self.assertEqual(self.payer(brouillon).status_code, 404)

    def test_pas_de_second_paiement_tant_que_le_premier_est_actif(self):
        self.assertEqual(self.payer().status_code, 201)
        second = self.payer(operateur="moov")
        self.assertEqual(second.status_code, 409)
        self.assertEqual(Paiement.objects.count(), 1)

    def test_apres_une_annulation_on_peut_repayer(self):
        paiement_id = self.payer().json()["id"]
        annulation = self.client_locataire.post(f"/api/paiements/{paiement_id}/annuler/")
        self.assertEqual(annulation.status_code, 200)
        self.assertEqual(self.payer().status_code, 201)

    def test_numero_mobile_invalide(self):
        reponse = self.client_locataire.post(
            f"/api/factures/{self.facture.pk}/payer/",
            {"operateur": "mtn", "numero_mobile": "12"}, format="json",
        )
        self.assertEqual(reponse.status_code, 400)

    def test_operateur_inconnu(self):
        self.assertEqual(self.payer(operateur="visa").status_code, 400)

    def test_le_proprietaire_ne_peut_pas_payer(self):
        reponse = self.client_de(self.proprio).post(
            f"/api/factures/{self.facture.pk}/payer/",
            {"operateur": "mtn", "numero_mobile": "0197123456"}, format="json",
        )
        self.assertEqual(reponse.status_code, 403)

    def test_la_penalite_du_jour_est_comprise_dans_le_montant(self):
        en_retard = self.facture_en_retard(60)
        paiement = paiements.initier(en_retard, Paiement.MTN, "0197123456")
        self.assertEqual(paiement.montant, en_retard.base + 20000)  # plafond atteint


@override_settings(PRESTATAIRE_PAIEMENT="simule")
class WebhookTest(BaseTest):
    def setUp(self):
        super().setUp()
        self.facture = self.valider_les_deux()
        self.paiement = paiements.initier(self.facture, Paiement.MTN, "0197123456")

    def test_mauvaise_signature_refusee(self):
        reponse = self.client.post(
            "/api/paiements/webhook/", data=b'{"reference": "x"}', content_type="application/json",
            HTTP_X_SIGNATURE="sha256=faux",
        )
        self.assertEqual(reponse.status_code, 400)

    def test_confirmation_de_l_operateur(self):
        self.assertEqual(webhook(self.client, self.paiement).status_code, 200)
        self.paiement.refresh_from_db()
        self.assertEqual(self.paiement.prestataire_statut, Paiement.PS_CONFIRME)
        self.assertEqual(self.paiement.prestataire_reference, "TX-123")

    def test_le_meme_message_recu_deux_fois_ne_change_rien(self):
        webhook(self.client, self.paiement)
        self.paiement.refresh_from_db()
        recu_le = self.paiement.prestataire_recu_le
        webhook(self.client, self.paiement)
        self.paiement.refresh_from_db()
        self.assertEqual(self.paiement.prestataire_recu_le, recu_le)

    def test_echec_cote_operateur_libere_la_facture(self):
        webhook(self.client, self.paiement, statut="echec")
        self.paiement.refresh_from_db()
        self.assertEqual(self.paiement.statut, Paiement.ECHOUE)
        nouveau = paiements.initier(self.facture, Paiement.CELTIIS, "0197123456")
        self.assertEqual(nouveau.statut, Paiement.INITIE)

    def test_montant_different_bloque_la_validation(self):
        webhook(self.client, self.paiement, montant=50000)
        self.paiement.refresh_from_db()
        self.assertEqual(self.paiement.prestataire_statut, Paiement.PS_ECART)
        with self.assertRaises(Exception):
            paiements.soumettre_preuve(self.paiement, image_test())

    def test_reference_inconnue(self):
        corps = json.dumps({"reference": "MM-0000-0000", "statut": "reussi", "montant": 1}).encode()
        reponse = self.client.post(
            "/api/paiements/webhook/", data=corps, content_type="application/json",
            HTTP_X_SIGNATURE=signer(corps),
        )
        self.assertEqual(reponse.status_code, 404)


@override_settings(PRESTATAIRE_PAIEMENT="simule")
class ParcoursDePaiementTest(BaseTest):
    def setUp(self):
        super().setUp()
        self.facture = self.valider_les_deux()
        self.paiement = paiements.initier(self.facture, Paiement.MTN, "0197123456")
        self.locataire = self.client_de(self.mariam)
        self.proprietaire = self.client_de(self.proprio)

    def envoyer_preuve(self):
        return self.locataire.post(
            f"/api/paiements/{self.paiement.pk}/preuve/", {"image": image_test("capture.jpg")},
            format="multipart",
        )

    def test_pas_de_preuve_avant_la_confirmation_de_l_operateur(self):
        reponse = self.envoyer_preuve()
        self.assertEqual(reponse.status_code, 409)
        self.assertEqual(reponse.json()["detail"][:12], "L'opérateur ")

    def test_un_fichier_qui_n_est_pas_une_image_est_refuse(self):
        webhook(self.client, self.paiement)
        from django.core.files.uploadedfile import SimpleUploadedFile

        faux = SimpleUploadedFile("virus.jpg", b"pas une image", content_type="image/jpeg")
        reponse = self.locataire.post(
            f"/api/paiements/{self.paiement.pk}/preuve/", {"image": faux}, format="multipart"
        )
        self.assertEqual(reponse.status_code, 400)

    def test_parcours_complet_jusqu_a_la_quittance(self):
        webhook(self.client, self.paiement)
        self.assertEqual(self.envoyer_preuve().status_code, 200)

        self.facture.refresh_from_db()
        self.assertEqual(self.facture.statut, Facture.EN_VERIFICATION)

        a_verifier = self.proprietaire.get("/api/paiements/?etat=a_verifier").json()
        self.assertEqual(len(a_verifier), 1)

        reponse = self.proprietaire.post(f"/api/paiements/{self.paiement.pk}/confirmer/")
        self.assertEqual(reponse.status_code, 200)
        self.facture.refresh_from_db()
        self.assertEqual(self.facture.statut, Facture.PAYEE)
        self.assertIsNotNone(self.facture.payee_le)

        pdf = self.locataire.get(f"/api/paiements/{self.paiement.pk}/quittance/")
        self.assertEqual(pdf.status_code, 200)
        self.assertEqual(pdf["Content-Type"], "application/pdf")
        self.assertTrue(pdf.content.startswith(b"%PDF"))

    def test_pas_de_quittance_avant_la_confirmation(self):
        reponse = self.locataire.get(f"/api/paiements/{self.paiement.pk}/quittance/")
        self.assertEqual(reponse.status_code, 409)

    def test_le_proprietaire_ne_confirme_pas_sans_preuve(self):
        webhook(self.client, self.paiement)
        reponse = self.proprietaire.post(f"/api/paiements/{self.paiement.pk}/confirmer/")
        self.assertEqual(reponse.status_code, 409)

    def test_un_locataire_ne_peut_pas_se_confirmer_lui_meme(self):
        webhook(self.client, self.paiement)
        self.envoyer_preuve()
        reponse = self.locataire.post(f"/api/paiements/{self.paiement.pk}/confirmer/")
        self.assertEqual(reponse.status_code, 403)

    def test_preuve_refusee_le_locataire_peut_en_renvoyer_une(self):
        webhook(self.client, self.paiement)
        self.envoyer_preuve()
        refus = self.proprietaire.post(
            f"/api/paiements/{self.paiement.pk}/refuser/", {"motif": "Capture illisible"}, format="json"
        )
        self.assertEqual(refus.status_code, 200)
        self.paiement.refresh_from_db()
        self.facture.refresh_from_db()
        self.assertEqual(self.paiement.statut, Paiement.INITIE)
        self.assertEqual(self.paiement.motif_refus, "Capture illisible")
        self.assertFalse(self.paiement.preuve)
        self.assertEqual(self.facture.statut, Facture.A_PAYER)

        self.assertEqual(self.envoyer_preuve().status_code, 200)
        self.paiement.refresh_from_db()
        self.assertEqual(self.paiement.statut, Paiement.PREUVE_SOUMISE)
        self.assertEqual(self.paiement.motif_refus, "")

    def test_on_ne_peut_pas_annuler_apres_la_confirmation_de_l_operateur(self):
        webhook(self.client, self.paiement)
        reponse = self.locataire.post(f"/api/paiements/{self.paiement.pk}/annuler/")
        self.assertEqual(reponse.status_code, 409)

    @override_settings(CONFIRMATION_AUTO=True)
    def test_confirmation_automatique_si_activee(self):
        webhook(self.client, self.paiement)
        self.assertEqual(self.envoyer_preuve().status_code, 200)
        self.facture.refresh_from_db()
        self.assertEqual(self.facture.statut, Facture.PAYEE)

    def test_les_preuves_ne_sont_pas_visibles_par_un_autre_proprietaire(self):
        webhook(self.client, self.paiement)
        self.envoyer_preuve()
        autre = User.objects.create_user("0196009999", "x12345", nom_complet="Autre", role=User.PROPRIETAIRE)
        Logement.objects.create(proprietaire=autre, code="Z1", nom="Z1")
        client = self.client_de(autre)
        self.assertEqual(client.get(f"/api/paiements/{self.paiement.pk}/").status_code, 404)
        self.assertEqual(client.get(f"/api/paiements/{self.paiement.pk}/preuve-image/").status_code, 404)

    def test_la_preuve_est_servie_au_locataire_et_au_proprietaire(self):
        webhook(self.client, self.paiement)
        self.envoyer_preuve()
        url = f"/api/paiements/{self.paiement.pk}/preuve-image/"
        self.assertEqual(self.locataire.get(url).status_code, 200)
        self.assertEqual(self.proprietaire.get(url).status_code, 200)
        self.assertEqual(self.client.get(url).status_code, 401)


@override_settings(PRESTATAIRE_PAIEMENT="simule")
class PenaliteFigeeTest(BaseTest):
    # pas de facture du mois en cours ici, pour que la facture en retard puisse tomber dans n'importe quel mois
    def test_la_penalite_est_figee_au_montant_paye(self):
        en_retard = self.facture_en_retard(7)
        # 7 jours de retard, 3 de grâce : 4 jours x 2 000
        paiement = paiements.initier(en_retard, Paiement.MTN, "0197123456")
        self.assertEqual(paiement.montant, en_retard.base + 8000)
        webhook(self.client, paiement)
        paiement.refresh_from_db()
        paiements.soumettre_preuve(paiement, image_test())
        paiements.confirmer(paiement)
        en_retard.refresh_from_db()
        self.assertEqual(en_retard.penalite, 8000)
        self.assertEqual(en_retard.total(), paiement.montant)


@override_settings(PRESTATAIRE_PAIEMENT="direct")
class DirectPaiementTest(BaseTest):
    def setUp(self):
        super().setUp()
        self.facture = self.valider_les_deux()
        self.locataire = self.client_de(self.mariam)
        self.proprietaire = self.client_de(self.proprio)

    def test_numeros_reception_caches_au_locataire_dans_moi(self):
        donnees = self.locataire.get("/api/moi/").json()
        self.assertNotIn("comptes_paiement", donnees["proprietaire"])
        self.assertEqual(
            donnees["proprietaire"]["operateurs_paiement"],
            {"mtn": True, "moov": True, "celtiis": True},
        )

    def test_paiement_direct_mtn_et_celtiis_jusqu_a_la_quittance(self):
        # Si un opérateur est désactivé par le propriétaire -> refusé proprement
        self.proprio.comptes_paiement = {"mtn": "0159299198", "moov": "", "celtiis": "0141672526"}
        self.proprio.save(update_fields=["comptes_paiement"])
        moov = self.locataire.post(
            f"/api/factures/{self.facture.pk}/payer/",
            {"operateur": "moov", "numero_mobile": "0197123456"},
            format="json",
        )
        self.assertEqual(moov.status_code, 400)

        # MTN configuré -> enregistré en base vers 0159299198 mais caché au locataire
        rep = self.locataire.post(
            f"/api/factures/{self.facture.pk}/payer/",
            {"operateur": "mtn", "numero_mobile": "01 97 12 34 56"},
            format="json",
        )
        self.assertEqual(rep.status_code, 201)
        p = rep.json()
        self.assertEqual(p["mode"], "direct")
        self.assertEqual(p["numero_destinataire"], "")
        self.assertEqual(p["numero_destinataire_affiche"], "")
        self.assertEqual(Paiement.objects.get(pk=p["id"]).numero_destinataire, "0159299198")

        # Le locataire peut annuler et passer à Celtiis (0141672526)
        self.assertEqual(self.locataire.post(f"/api/paiements/{p['id']}/annuler/").status_code, 200)
        rep2 = self.locataire.post(
            f"/api/factures/{self.facture.pk}/payer/",
            {"operateur": "celtiis", "numero_mobile": "01 97 12 34 56"},
            format="json",
        )
        self.assertEqual(rep2.status_code, 201)
        p2 = rep2.json()
        self.assertEqual(p2["numero_destinataire"], "")
        # Le propriétaire voit bien son numéro destinataire sur le détail du paiement
        vue_proprio = self.proprietaire.get(f"/api/paiements/{p2['id']}/").json()
        self.assertEqual(vue_proprio["numero_destinataire"], "0141672526")
        self.assertEqual(vue_proprio["numero_destinataire_affiche"], "01 41 67 25 26")

        # Soumission directe de la capture d'écran sans webhook préalable
        preuve = self.locataire.post(
            f"/api/paiements/{p2['id']}/preuve/",
            {"image": image_test("recu.jpg")},
            format="multipart",
        )
        self.assertEqual(preuve.status_code, 200)
        self.assertEqual(preuve.json()["statut"], "preuve_soumise")

        # Le propriétaire confirme après réception sur son téléphone
        conf = self.proprietaire.post(f"/api/paiements/{p2['id']}/confirmer/")
        self.assertEqual(conf.status_code, 200)
        self.assertEqual(conf.json()["statut"], "confirme")

        pdf = self.locataire.get(f"/api/paiements/{p2['id']}/quittance/")
        self.assertEqual(pdf.status_code, 200)
        self.assertTrue(pdf.content.startswith(b"%PDF"))

    def test_proprio_rejette_numero_moov_incomplet_et_enregistre_numero_complet(self):
        incomplet = self.proprietaire.patch(
            "/api/moi/",
            {"comptes_paiement": {"mtn": "0159299198", "moov": "01 92 16 04", "celtiis": "0141672526"}},
            format="json",
        )
        self.assertEqual(incomplet.status_code, 400)

        valide = self.proprietaire.patch(
            "/api/moi/",
            {"comptes_paiement": {"mtn": "0159299198", "moov": "01 92 16 04 00", "celtiis": "0141672526"}},
            format="json",
        )
        self.assertEqual(valide.status_code, 200)
        self.assertEqual(valide.json()["utilisateur"]["comptes_paiement"]["moov"], "0192160400")

        rep = self.locataire.post(
            f"/api/factures/{self.facture.pk}/payer/",
            {"operateur": "moov", "numero_mobile": "0197123456"},
            format="json",
        )
        self.assertEqual(rep.status_code, 201)
        self.assertEqual(rep.json()["numero_destinataire"], "")
        self.assertEqual(Paiement.objects.get(pk=rep.json()["id"]).numero_destinataire, "0192160400")


class ModePinSecretProprioTest(BaseTest):
    def test_mode_pin_par_defaut_garde_numero_proprio_cache(self):
        facture = self.valider_les_deux()
        locataire = self.client_de(self.mariam)
        proprietaire = self.client_de(self.proprio)

        rep = locataire.post(
            f"/api/factures/{facture.pk}/payer/",
            {"operateur": "mtn", "numero_mobile": "01 97 12 34 56"},
            format="json",
        )
        self.assertEqual(rep.status_code, 201)
        donnees = rep.json()
        self.assertEqual(donnees["mode"], "operateur")
        self.assertEqual(donnees["numero_destinataire"], "")
        self.assertEqual(donnees["numero_destinataire_affiche"], "")
        self.assertIsNotNone(donnees["demande_expire_dans"])

        vue_proprio = proprietaire.get(f"/api/paiements/{donnees['id']}/").json()
        self.assertEqual(vue_proprio["numero_destinataire"], "0159299198")
