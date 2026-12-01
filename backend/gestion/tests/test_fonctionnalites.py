import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch

from django.test import override_settings
from django.utils import timezone
from pywebpush import WebPushException

from comptes.models import User
from gestion.models import AbonnementPush, Bail, ChargeCommune, EtatDesLieux, Facture, Incident, Logement, Notification, Paiement
from gestion.services import notifications, rappels

from .base import BaseTest, image_test


class NouvellesFonctionnalitesTests(BaseTest):
    def _autre_locataire_et_bail(self, nom="Kossi D.", tel="0197000099", code="2C", loyer=170000):
        loc = User.objects.create_user(tel, "secret123", nom_complet=nom)
        log = Logement.objects.create(
            proprietaire=self.proprio,
            code=code,
            nom=f"Logement {code}",
            nom_court=f"Appt {code}",
            ville="Cotonou",
            index_initial_elec=100,
            index_initial_eau=50,
        )
        bail = Bail.objects.create(
            logement=log,
            locataire=loc,
            loyer=loyer,
            prix_kwh=155,
            prix_m3=400,
            autres_charges=5000,
            jour_echeance=31,
            caution=loyer * 2,
            date_debut=timezone.localdate(),
        )
        return loc, log, bail

    def test_paiement_especes_et_deblocage_secours(self):
        facture = self.valider_les_deux()
        loc_client = self.client_de(self.mariam)
        proprio_client = self.client_de(self.proprio)

        # Le locataire ne peut pas initier "especes" ni enregistrer un règlement hors ligne
        r_refus = loc_client.post(
            f"/api/factures/{facture.pk}/payer/",
            {"operateur": "especes", "numero_mobile": "0197123456"},
            format="json",
        )
        self.assertEqual(r_refus.status_code, 400)
        r_interdit = loc_client.post(
            f"/api/factures/{facture.pk}/enregistrer-paiement/",
            {"operateur": "especes"},
            format="json",
        )
        self.assertEqual(r_interdit.status_code, 403)

        # Cas 1 : enregistrement en espèces par le propriétaire
        r_especes = proprio_client.post(
            f"/api/factures/{facture.pk}/enregistrer-paiement/",
            {"operateur": "especes", "note": "Reçu en main propre"},
            format="json",
        )
        self.assertEqual(r_especes.status_code, 201)
        data = r_especes.json()
        self.assertEqual(data["mode"], Paiement.MODE_HORS_LIGNE)
        self.assertEqual(data["operateur"], Paiement.ESPECES)
        self.assertEqual(data["statut"], Paiement.CONFIRME)
        facture.refresh_from_db()
        self.assertEqual(facture.statut, Facture.PAYEE)
        # Quittance téléchargeable
        r_quittance = loc_client.get(f"/api/paiements/{data['id']}/quittance/")
        self.assertEqual(r_quittance.status_code, 200)
        self.assertTrue(r_quittance.content.startswith(b"%PDF-"))

        # Cas 2 : paiement Mobile Money bloqué en INITIE -> validation de secours
        _, _, bail2 = self._autre_locataire_et_bail()
        loc2 = bail2.locataire
        self.saisir("elec", 120, bail=bail2, valider=True)
        self.saisir("eau", 60, bail=bail2, valider=True)
        f2 = Facture.objects.get(bail=bail2, mois=self.mois)
        r_init = self.client_de(loc2).post(
            f"/api/factures/{f2.pk}/payer/",
            {"operateur": "mtn", "numero_mobile": "0197000099"},
            format="json",
        )
        self.assertEqual(r_init.status_code, 201)
        p2_id = r_init.json()["id"]

        # Locataire interdit
        self.assertEqual(
            self.client_de(loc2).post(f"/api/paiements/{p2_id}/valider-manuellement/").status_code,
            403,
        )
        # Propriétaire débloque
        r_debloque = proprio_client.post(
            f"/api/paiements/{p2_id}/valider-manuellement/",
            {"note": "SMS MTN reçu hors webhook"},
            format="json",
        )
        self.assertEqual(r_debloque.status_code, 200)
        self.assertEqual(r_debloque.json()["statut"], Paiement.CONFIRME)
        f2.refresh_from_db()
        self.assertEqual(f2.statut, Facture.PAYEE)

    def test_web_push_abonnement_envoi_et_suppression_410(self):
        with tempfile.TemporaryDirectory() as tmp:
            with override_settings(BASE_DIR=Path(tmp), VAPID_PUBLIC_KEY="", VAPID_PRIVATE_KEY=""):
                loc_client = self.client_de(self.mariam)
                etat = loc_client.get("/api/notifications/push/")
                self.assertEqual(etat.status_code, 200)
                self.assertTrue(len(etat.json()["cle_publique"]) > 40)
                self.assertFalse(etat.json()["actif"])

                r_sub = loc_client.post(
                    "/api/notifications/push/",
                    {
                        "endpoint": "https://push.exemple/sub/1",
                        "p256dh": "cle-p256dh",
                        "auth": "cle-auth",
                    },
                    format="json",
                )
                self.assertEqual(r_sub.status_code, 201)
                self.assertTrue(r_sub.json()["actif"])
                self.assertEqual(AbonnementPush.objects.filter(utilisateur=self.mariam).count(), 1)

                with patch("gestion.services.webpush.webpush") as mock_push:
                    notifications.notifier(self.mariam, "facture", "Test Push", "Message push", lien="/factures")
                    mock_push.assert_called_once()
                    args = mock_push.call_args.kwargs
                    self.assertEqual(args["subscription_info"]["endpoint"], "https://push.exemple/sub/1")

                # 410 Gone nettoie l'abonnement expiré
                rep_410 = MagicMock()
                rep_410.status_code = 410
                with patch(
                    "gestion.services.webpush.webpush",
                    side_effect=WebPushException("Gone", response=rep_410),
                ):
                    notifications.notifier(self.mariam, "facture", "Test 410", "Expiré")
                self.assertEqual(AbonnementPush.objects.filter(utilisateur=self.mariam).count(), 0)

                r_del = loc_client.delete("/api/notifications/push/", {"endpoint": "https://push.exemple/sub/1"}, format="json")
                self.assertEqual(r_del.status_code, 200)

    def test_whatsapp_et_sms_automatique(self):
        loc_client = self.client_de(self.mariam)
        r_patch = loc_client.patch("/api/moi/", {"preferences": {"whatsapp": True}}, format="json")
        self.assertEqual(r_patch.status_code, 200)
        self.assertTrue(r_patch.json()["utilisateur"]["preferences"]["whatsapp"])
        self.mariam.refresh_from_db()

        from datetime import date
        from gestion.models import Facture as FactureModele
        # Date fixe avant le 25 du mois pour tester uniquement le rappel loyer J-3
        jour_test = date(2026, 11, 10)
        FactureModele.objects.create(
            bail=self.bail,
            mois=date(2026, 11, 1),
            numero="2026-11-2B",
            loyer=self.bail.loyer,
            electricite=0,
            eau=0,
            autres=self.bail.autres_charges,
            date_echeance=date(2026, 11, 13),
            publiee=True,
            publiee_le=timezone.now(),
        )

        mock_ok = MagicMock()
        mock_ok.ok = True
        with override_settings(
            WHATSAPP_TOKEN="token-wa",
            WHATSAPP_PHONE_NUMBER_ID="123456789",
            WHATSAPP_API_URL="https://graph.facebook.com/v21.0",
        ), patch("gestion.services.messagerie.requests.post", return_value=mock_ok) as mock_post:
            nb = rappels.envoyer(jour_test)
            self.assertEqual(nb, 1)
            mock_post.assert_called_once()
            self.assertIn("/123456789/messages", mock_post.call_args.args[0])
            corps_json = mock_post.call_args.kwargs["json"]
            self.assertEqual(corps_json["to"], "2290197123456")

        with override_settings(
            WHATSAPP_TOKEN="",
            WHATSAPP_PHONE_NUMBER_ID="",
            SMS_WEBHOOK_URL="https://sms.exemple/envoyer",
            SMS_API_KEY="cle-sms",
        ), patch("gestion.services.messagerie.requests.post", return_value=mock_ok) as mock_sms:
            notifications.notifier(self.mariam, "rappel", "Alerte SMS", "Corps SMS")
            mock_sms.assert_called_once()
            self.assertEqual(mock_sms.call_args.args[0], "https://sms.exemple/envoyer")
            self.assertEqual(mock_sms.call_args.kwargs["json"]["to"], "+2290197123456")

    def test_caution_etats_des_lieux_cloture_et_archives(self):
        proprio_client = self.client_de(self.proprio)
        loc_client = self.client_de(self.mariam)

        # Définir une caution
        r_maj = proprio_client.patch(f"/api/proprio/baux/{self.bail.pk}/", {"caution": 170000}, format="json")
        self.assertEqual(r_maj.status_code, 200)
        self.assertEqual(r_maj.json()["caution"], 170000)

        # État des lieux d'entrée avec 2 photos
        r_edl = proprio_client.post(
            f"/api/proprio/baux/{self.bail.pk}/etats-lieux/",
            {
                "type": EtatDesLieux.ENTREE,
                "observations": "Peinture neuve, robinet OK",
                "legende": "Salon",
                "photos": [image_test("salon1.jpg"), image_test("salon2.jpg")],
            },
            format="multipart",
        )
        self.assertEqual(r_edl.status_code, 201)
        photos = r_edl.json()["photos"]
        self.assertEqual(len(photos), 2)

        # Visible par locataire, protégé contre tiers
        self.assertEqual(loc_client.get("/api/bail/etats-lieux/").status_code, 200)
        self.assertEqual(loc_client.get(photos[0]["url"]).status_code, 200)
        tiers, _, _ = self._autre_locataire_et_bail()
        self.assertEqual(self.client_de(tiers).get(photos[0]["url"]).status_code, 404)

        # Clôture avec retenue sur caution
        r_cloture = proprio_client.post(
            f"/api/proprio/baux/{self.bail.pk}/cloturer/",
            {"caution_retenue": 45000, "motif_retenue": "Remplacement serrure"},
            format="json",
        )
        self.assertEqual(r_cloture.status_code, 200)
        clos = r_cloture.json()
        self.assertFalse(clos["actif"])
        self.assertEqual(clos["caution_retenue"], 45000)
        self.assertEqual(clos["caution_a_restituer"], 125000)
        self.assertEqual(clos["complement_caution_du"], 0)

        # Archive : liste par défaut ne contient plus le bail clôturé, ?etat=clotures le retourne
        self.assertEqual(len(proprio_client.get("/api/proprio/baux/").json()), 1)  # seulement tiers
        archives = proprio_client.get("/api/proprio/baux/?etat=clotures").json()
        self.assertEqual(len(archives), 1)
        self.assertEqual(archives[0]["id"], self.bail.pk)
        # Le détail et le contrat d'un bail archivé restent accessibles
        self.assertEqual(proprio_client.get(f"/api/proprio/baux/{self.bail.pk}/").status_code, 200)
        self.assertEqual(proprio_client.get(f"/api/proprio/baux/{self.bail.pk}/contrat/").status_code, 200)

        # Cas retenue > caution -> complément dû
        self.bail.refresh_from_db()
        self.bail.caution_retenue = 200000
        self.bail.save(update_fields=["caution_retenue"])
        self.assertEqual(self.bail.caution_a_restituer, 0)
        self.assertEqual(self.bail.complement_caution_du, 30000)

    def test_facture_et_contrat_pdf(self):
        proprio_client = self.client_de(self.proprio)
        loc_client = self.client_de(self.mariam)

        # Brouillon non publié -> 404 pour locataire, ok pour proprio
        facture = self.valider_les_deux()
        r_pdf_loc = loc_client.get(f"/api/factures/{facture.pk}/pdf/")
        self.assertEqual(r_pdf_loc.status_code, 200)
        self.assertEqual(r_pdf_loc["Content-Type"], "application/pdf")
        self.assertTrue(r_pdf_loc.content.startswith(b"%PDF-"))

        r_pdf_proprio = proprio_client.get(f"/api/factures/{facture.pk}/pdf/")
        self.assertEqual(r_pdf_proprio.status_code, 200)
        self.assertTrue(r_pdf_proprio.content.startswith(b"%PDF-"))

        r_contrat_loc = loc_client.get("/api/bail/contrat/")
        self.assertEqual(r_contrat_loc.status_code, 200)
        self.assertTrue(r_contrat_loc.content.startswith(b"%PDF-"))

        r_contrat_proprio = proprio_client.get(f"/api/proprio/baux/{self.bail.pk}/contrat/")
        self.assertEqual(r_contrat_proprio.status_code, 200)
        self.assertTrue(r_contrat_proprio.content.startswith(b"%PDF-"))

    def test_incidents_cycle_complet(self):
        loc_client = self.client_de(self.mariam)
        proprio_client = self.client_de(self.proprio)

        r_cree = loc_client.post(
            "/api/incidents/",
            {
                "categorie": Incident.PLOMBERIE,
                "titre": "Fuite d'eau cuisine",
                "description": "Le tuyau sous l'évier goutte",
                "photo": image_test("fuite.jpg"),
            },
            format="multipart",
        )
        self.assertEqual(r_cree.status_code, 201)
        inc = r_cree.json()
        self.assertEqual(inc["statut"], Incident.SIGNALE)
        self.assertTrue(inc["photo_url"])
        self.assertTrue(
            Notification.objects.filter(destinataire=self.proprio, type="incident").exists()
        )
        self.assertEqual(proprio_client.get(inc["photo_url"]).status_code, 200)

        # Locataire ne peut pas changer le statut
        self.assertEqual(
            loc_client.patch(f"/api/incidents/{inc['id']}/", {"statut": Incident.RESOLU}, format="json").status_code,
            403,
        )

        # Propriétaire résout avec coût
        r_maj = proprio_client.patch(
            f"/api/incidents/{inc['id']}/",
            {"statut": Incident.RESOLU, "cout_reparation": 18500, "note_proprio": "Joint remplacé"},
            format="json",
        )
        self.assertEqual(r_maj.status_code, 200)
        self.assertEqual(r_maj.json()["statut"], Incident.RESOLU)
        self.assertEqual(r_maj.json()["cout_reparation"], 18500)
        self.assertIsNotNone(r_maj.json()["resolu_le"])

    def test_charges_communes_et_bilan_export_csv(self):
        loc2, _, bail2 = self._autre_locataire_et_bail(loyer=170000)
        proprio_client = self.client_de(self.proprio)
        loc_client = self.client_de(self.mariam)

        # Répartition proportionnelle au loyer : 85000 (1/3) et 170000 (2/3) sur 30000 -> 10000 et 20000
        r_cc = proprio_client.post(
            "/api/proprio/charges-communes/",
            {
                "mois": self.mois.isoformat(),
                "libelle": "Gardiennage + Vidange",
                "montant_total": 30000,
                "repartition": ChargeCommune.LOYER,
                "baux_ids": [self.bail.pk, bail2.pk],
            },
            format="json",
        )
        self.assertEqual(r_cc.status_code, 201)
        parts = {p["bail_id"]: p["montant"] for p in r_cc.json()["parts"]}
        self.assertEqual(parts[self.bail.pk], 10000)
        self.assertEqual(parts[bail2.pk], 20000)

        # Les factures du mois intègrent charges_communes
        f1 = Facture.objects.get(bail=self.bail, mois=self.mois)
        f2 = Facture.objects.get(bail=bail2, mois=self.mois)
        self.assertEqual(f1.charges_communes, 10000)
        self.assertEqual(f2.charges_communes, 20000)

        # Visible sur /api/charges/ du locataire
        r_charges = loc_client.get("/api/charges/")
        self.assertEqual(r_charges.status_code, 200)
        self.assertEqual(r_charges.json()["serie"][-1]["charges_communes"], 10000)
        self.assertEqual(len(r_charges.json()["details_communs"]), 1)

        # Suppression de charge commune avant verrouillage remet à 0
        r_del = proprio_client.delete(f"/api/proprio/charges-communes/{r_cc.json()['id']}/")
        self.assertEqual(r_del.status_code, 204)
        f1.refresh_from_db()
        self.assertEqual(f1.charges_communes, 0)

        # Recréer une charge égale (10001 -> 5001 et 5000), publier & encaisser f1
        proprio_client.post(
            "/api/proprio/charges-communes/",
            {
                "mois": self.mois.isoformat(),
                "libelle": "Eau cour commune",
                "montant_total": 10001,
                "repartition": ChargeCommune.EGALE,
            },
            format="json",
        )
        f1 = self.valider_les_deux()
        self.assertEqual(f1.charges_communes, 5001)
        proprio_client.post(f"/api/factures/{f1.pk}/enregistrer-paiement/", {"operateur": "virement"}, format="json")
        # Ajouter un incident avec coût sur l'année
        Incident.objects.create(
            bail=self.bail,
            signale_par=self.mariam,
            categorie=Incident.ELECTRICITE,
            titre="Disjoncteur",
            statut=Incident.RESOLU,
            cout_reparation=12000,
            resolu_le=timezone.now(),
        )

        # Bilan annuel
        annee = self.mois.year
        r_bilan = proprio_client.get(f"/api/proprio/bilan/?annee={annee}")
        self.assertEqual(r_bilan.status_code, 200)
        bilan = r_bilan.json()
        self.assertEqual(bilan["taux_occupation"], 100)
        self.assertEqual(bilan["total_encaisse"], f1.total())
        self.assertEqual(bilan["total_depenses"], 12000)
        self.assertEqual(bilan["revenu_net"], f1.total() - 12000)
        self.assertEqual(len(bilan["mois"]), 12)

        # Export CSV (UTF-8 BOM + séparateur ;)
        r_csv = proprio_client.get(f"/api/proprio/export/?annee={annee}")
        self.assertEqual(r_csv.status_code, 200)
        self.assertTrue(r_csv.content.startswith(b"\xef\xbb\xbf"))
        texte_csv = r_csv.content.decode("utf-8-sig")
        self.assertIn("Charges communes (FCFA);", texte_csv)
        self.assertIn(f1.numero, texte_csv)
        self.assertIn("Virement bancaire", texte_csv)
