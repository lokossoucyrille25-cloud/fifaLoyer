import os
import subprocess
import sys
import tempfile
from pathlib import Path

from django.apps import apps
from django.conf import settings
from django.core.management import BaseCommand, CommandError, call_command
from django.core.management.color import no_style
from django.db import OperationalError, connection, transaction

from comptes.models import User


class Command(BaseCommand):
    help = "Migre la base PostgreSQL cible puis importe les données de backend/db.sqlite3."

    def add_arguments(self, parser):
        parser.add_argument(
            "--forcer",
            action="store_true",
            help="Importe même si la base PostgreSQL contient déjà des utilisateurs.",
        )

    def handle(self, *args, **options):
        moteur = settings.DATABASES["default"]["ENGINE"]
        if "postgresql" not in moteur:
            raise CommandError("La base active n'est pas PostgreSQL (retirez DJANGO_SQLITE=1).")

        source_sqlite = Path(settings.BASE_DIR) / "db.sqlite3"
        if not source_sqlite.is_file():
            raise CommandError(f"Fichier SQLite introuvable : {source_sqlite}")

        try:
            connection.ensure_connection()
        except OperationalError as exc:
            raise CommandError(
                "Connexion PostgreSQL impossible. Vérifiez POSTGRES_DB / POSTGRES_USER / "
                f"POSTGRES_PASSWORD ou DATABASE_URL dans .env ({exc})."
            )

        call_command("migrate", interactive=False, verbosity=1)

        if User.objects.exists() and not options["forcer"]:
            raise CommandError(
                "La base PostgreSQL contient déjà des comptes. Ajoutez --forcer pour importer quand même."
            )

        env_sqlite = os.environ.copy()
        env_sqlite["DJANGO_SQLITE"] = "1"

        with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tmp:
            chemin_export = Path(tmp.name)

        try:
            resultat = subprocess.run(
                [
                    sys.executable,
                    str(Path(settings.BASE_DIR) / "manage.py"),
                    "dumpdata",
                    "--natural-foreign",
                    "--natural-primary",
                    "--exclude",
                    "contenttypes",
                    "--exclude",
                    "auth.permission",
                    "-o",
                    str(chemin_export),
                ],
                env=env_sqlite,
                capture_output=True,
                text=True,
                check=False,
            )
            if resultat.returncode != 0:
                raise CommandError(f"Échec de l'export SQLite : {resultat.stderr or resultat.stdout}")

            with transaction.atomic():
                call_command("loaddata", str(chemin_export), verbosity=1)
                requetes_seq = connection.ops.sequence_reset_sql(no_style(), apps.get_models())
                if requetes_seq:
                    with connection.cursor() as curseur:
                        for sql in requetes_seq:
                            curseur.execute(sql)
        finally:
            chemin_export.unlink(missing_ok=True)

        self.stdout.write(self.style.SUCCESS("Données SQLite importées dans PostgreSQL avec succès."))
