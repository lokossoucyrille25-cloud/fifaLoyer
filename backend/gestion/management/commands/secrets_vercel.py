import secrets

from django.core.management.base import BaseCommand
from django.core.management.utils import get_random_secret_key

from gestion.services.webpush import _generer_paire_vapid


class Command(BaseCommand):
    help = "Génère les clés secrètes prêtes à coller dans les variables d'environnement Vercel."

    def handle(self, *args, **options):
        secret_django = get_random_secret_key()
        cron_secret = secrets.token_hex(32)
        vapid_pub, vapid_priv = _generer_paire_vapid()
        vapid_priv_une_ligne = vapid_priv.strip().replace("\n", "\\n")

        self.stdout.write("# Copiez ces variables dans Vercel -> Settings -> Environment Variables\n")
        self.stdout.write(f"DJANGO_SECRET_KEY={secret_django}")
        self.stdout.write(f"CRON_SECRET={cron_secret}")
        self.stdout.write(f"VAPID_PUBLIC_KEY={vapid_pub}")
        self.stdout.write(f"VAPID_PRIVATE_KEY={vapid_priv_une_ligne}")
