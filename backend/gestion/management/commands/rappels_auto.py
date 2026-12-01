from datetime import date

from django.core.management.base import BaseCommand, CommandError

from gestion.services import rappels


class Command(BaseCommand):
    help = "Envoie les rappels automatiques du jour. À lancer une fois par jour (cron)."

    def add_arguments(self, parser):
        parser.add_argument("--date", help="AAAA-MM-JJ, pour tester un autre jour")

    def handle(self, *args, **options):
        jour = None
        if options["date"]:
            try:
                jour = date.fromisoformat(options["date"])
            except ValueError:
                raise CommandError("Format attendu : AAAA-MM-JJ")
        total = rappels.envoyer(jour)
        self.stdout.write(f"{total} rappel(s) envoyé(s).")
