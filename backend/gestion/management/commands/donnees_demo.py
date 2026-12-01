import uuid
from datetime import datetime, timedelta
from io import BytesIO

from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction
from django.test import override_settings
from django.utils import timezone
from PIL import Image, ImageDraw, ImageFont

from comptes.models import User
from gestion import calcul
from gestion.models import Bail, Facture, Logement, Paiement, Releve
from gestion.services import factures, paiements, rappels, releves

MOT_DE_PASSE = "demo1234"
NUMEROS_DEMO = ["0196001122", "0197123456", "0197000002", "0197000003", "0197000004", "0197000005"]


def fausse_image(texte):
    image = Image.new("RGB", (640, 480), "#2b2f2d")
    dessin = ImageDraw.Draw(image)
    dessin.rectangle((100, 150, 540, 330), fill="#d9d4c4", outline="#888888", width=5)
    dessin.text((130, 210), texte, fill="#111111", font=ImageFont.load_default(size=56))
    tampon = BytesIO()
    image.save(tampon, "JPEG", quality=80)
    return ContentFile(tampon.getvalue(), name="demo.jpg")


class Command(BaseCommand):
    help = "Crée un jeu de données de démonstration (un propriétaire, cinq locataires)."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="supprime d'abord les comptes de démo")

    @transaction.atomic
    def handle(self, *args, **options):
        if options["reset"]:
            User.objects.filter(telephone__in=NUMEROS_DEMO).delete()
        if User.objects.filter(telephone__in=NUMEROS_DEMO).exists():
            self.stdout.write("Les données de démo existent déjà (utilisez --reset pour repartir de zéro).")
            return

        aujourdhui = timezone.localdate()
        mois = aujourdhui.replace(day=1)
        proprio = User.objects.create_user(
            "0196001122", MOT_DE_PASSE, nom_complet="Propriétaire Démo", role=User.PROPRIETAIRE,
            comptes_paiement={"mtn": "0196001122", "moov": "0196001122", "celtiis": "0196001122"},
        )

        def locataire(telephone, nom, code, nom_logement, court, **bail):
            u = User.objects.create_user(telephone, MOT_DE_PASSE, nom_complet=nom)
            logement = Logement.objects.create(
                proprietaire=proprio, code=code, nom=nom_logement, nom_court=court, ville="Cotonou"
            )
            valeurs = {"autres_charges": 5000, "jour_echeance": 30, "delai_grace": 3,
                       "penalite_par_jour": 2000, "plafond_penalite": 20000}
            valeurs.update(bail)
            return Bail.objects.create(logement=logement, locataire=u, **valeurs)

        mariam = locataire("0197123456", "Mariam A.", "2B", "Appartement 2B", "Appt 2B",
                           loyer=85000, prix_kwh=155, prix_m3=400, date_debut=calcul.decaler_mois(mois, -4))
        serge = locataire("0197000002", "Serge K.", "1A", "Appartement 1A", "Appt 1A",
                          loyer=80000, prix_kwh=140, prix_m3=380, autres_charges=2500,
                          date_debut=calcul.decaler_mois(mois, -1))
        brice = locataire("0197000003", "Brice D.", "V3", "Villa 3", "Villa 3",
                          loyer=100000, prix_kwh=160, prix_m3=420, autres_charges=0,
                          date_debut=calcul.decaler_mois(mois, -1))
        flore = locataire("0197000004", "Flore H.", "S4", "Studio 4", "Studio 4",
                          loyer=70000, prix_kwh=125, prix_m3=350, autres_charges=2200,
                          date_debut=calcul.decaler_mois(mois, -1))

        # Yves est en retard de 7 jours aujourd'hui : on cale son échéance en conséquence
        echeance_yves = aujourdhui - timedelta(days=7)
        mois_yves = echeance_yves.replace(day=1)
        yves = locataire("0197000005", "Yves T.", "5C", "Appartement 5C", "Appt 5C",
                         loyer=92000, prix_kwh=155, prix_m3=400, jour_echeance=echeance_yves.day,
                         date_debut=calcul.decaler_mois(mois_yves, -1))

        # historique de Mariam : quatre loyers payés avec le détail du mock-up
        historique = [
            (-4, 9800, 4300, Paiement.MTN, 29),
            (-3, 10600, 4400, Paiement.MOOV, 30),
            (-2, 11200, 4500, Paiement.MTN, 28),
            (-1, 13900, 4600, Paiement.MTN, 29),
        ]
        for decalage, elec, eau, operateur, jour in historique:
            self.facture_payee(mariam, calcul.decaler_mois(mois, decalage), elec, eau, operateur, jour)

        # index de départ des compteurs : un relevé validé le mois précédent
        for bail, elec, eau in [(serge, 2450, 303), (brice, 5120, 410), (flore, 1980, 95)]:
            self.ancrer(bail, calcul.decaler_mois(mois, -1), elec, eau)
        self.ancrer(yves, calcul.decaler_mois(mois_yves, -1), 3640, 240)
        # Mariam : le relevé validé du mois dernier fixe l'index de départ de ce mois-ci
        self.ancrer_mariam(mariam, calcul.decaler_mois(mois, -1), 4218, 188)

        # novembre (mois en cours)
        self.saisir(mariam, Releve.ELEC, mois, 4298, valider=True)
        self.saisir(mariam, Releve.EAU, mois, 200, valider=True)
        # relevé fait hors ligne puis arrivé après la validation : il part en conflit
        self.saisir(mariam, Releve.ELEC, mois, 4262)

        self.saisir(serge, Releve.EAU, mois, 312)  # à valider par le propriétaire

        with override_settings(PRESTATAIRE_PAIEMENT="simule"):
            for bail, elec, eau, operateur in [(brice, 5215, 424, Paiement.MOOV), (flore, 2060, 103, Paiement.MTN)]:
                self.saisir(bail, Releve.ELEC, mois, elec, valider=True)
                self.saisir(bail, Releve.EAU, mois, eau, valider=True)
                facture = factures.synchroniser(bail, mois)
                paiement = paiements.initier(facture, operateur, bail.locataire.telephone)
                paiements.enregistrer_confirmation(paiement.reference, True, paiement.montant, "SIM-DEMO")
                paiement.refresh_from_db()
                paiements.soumettre_preuve(paiement, fausse_image(f"{paiement.montant} FCFA"))
                if bail is brice:
                    paiements.confirmer(paiement)

        self.saisir(yves, Releve.ELEC, mois_yves, 3700, valider=True)
        self.saisir(yves, Releve.EAU, mois_yves, 250, valider=True)

        rappels.envoyer(aujourdhui)
        self.stdout.write(self.style.SUCCESS("Données de démo créées."))
        self.stdout.write(f"Mot de passe de tous les comptes : {MOT_DE_PASSE}")
        self.stdout.write("Propriétaire : 01 96 00 11 22")
        for bail in (mariam, serge, brice, flore, yves):
            self.stdout.write(f"{bail.locataire.nom_complet:10} : {bail.locataire.telephone}")

    def ancrer(self, bail, mois, elec, eau):
        for type_, index in ((Releve.ELEC, elec), (Releve.EAU, eau)):
            Releve.objects.create(
                bail=bail, type=type_, mois=mois, ancien_index=index - 10, nouvel_index=index,
                photo=fausse_image(str(index)), statut=Releve.VALIDE, client_uuid=uuid.uuid4(),
                prix_unitaire=bail.prix_unitaire(type_), montant=0, valide_le=timezone.now(),
            )

    def ancrer_mariam(self, bail, mois, elec, eau):
        # mêmes montants que la facture du mois dernier (13 900 et 4 600 FCFA)
        for type_, index, ancien in ((Releve.ELEC, elec, "4128.3"), (Releve.EAU, eau, "176.5")):
            Releve.objects.create(
                bail=bail, type=type_, mois=mois, ancien_index=ancien, nouvel_index=index,
                photo=fausse_image(str(index)), statut=Releve.VALIDE, client_uuid=uuid.uuid4(),
                prix_unitaire=bail.prix_unitaire(type_), montant=13900 if type_ == Releve.ELEC else 4600,
                valide_le=timezone.now(),
            )

    def saisir(self, bail, type_, mois, index, valider=False):
        releve, _ = releves.enregistrer(
            bail, type_, mois, index, fausse_image(str(index)), uuid.uuid4(),
            timezone.now() - timedelta(days=1),
        )
        if valider:
            releves.valider(releve)
        return releve

    def facture_payee(self, bail, mois, elec, eau, operateur, jour):
        payee_le = timezone.make_aware(datetime(mois.year, mois.month, jour, 10, 0))
        facture = Facture.objects.create(
            bail=bail, mois=mois, numero=f"{mois:%Y-%m}-{bail.logement.code}", loyer=bail.loyer,
            electricite=elec, eau=eau, autres=bail.autres_charges, statut=Facture.PAYEE, publiee=True,
            publiee_le=payee_le - timedelta(days=5), payee_le=payee_le,
            date_echeance=calcul.echeance_du_mois(mois, bail.jour_echeance),
        )
        paiement = Paiement.objects.create(
            facture=facture, operateur=operateur, numero_mobile=bail.locataire.telephone,
            montant=facture.base, reference=f"MM-{mois:%y%m}-{facture.pk:04d}", statut=Paiement.CONFIRME,
            prestataire_statut=Paiement.PS_CONFIRME,
        )
        Paiement.objects.filter(pk=paiement.pk).update(cree_le=payee_le, valide_le=payee_le)
