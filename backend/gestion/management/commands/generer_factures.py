from django.core.management.base import BaseCommand, CommandError

from comptes.models import User
from gestion.services import factures


class Command(BaseCommand):
    help = "Crée ou met à jour les factures du mois pour tous les baux actifs."

    def add_arguments(self, parser):
        parser.add_argument("--mois", help="AAAA-MM (par défaut : le mois en cours)")

    def handle(self, *args, **options):
        mois = factures.mois_courant()
        if options["mois"]:
            try:
                annee, numero = options["mois"].split("-")
                mois = mois.replace(year=int(annee), month=int(numero))
            except ValueError:
                raise CommandError("Format attendu : AAAA-MM")

        proprietaires = User.objects.filter(role=User.PROPRIETAIRE)
        for proprietaire in proprietaires:
            factures.assurer_factures(proprietaire, mois)
        self.stdout.write(f"Factures de {mois:%m/%Y} à jour pour {proprietaires.count()} propriétaire(s).")
