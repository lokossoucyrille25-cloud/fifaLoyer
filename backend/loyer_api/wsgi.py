import os
import sys
from pathlib import Path

# S'assurer que le dossier backend est dans sys.path (requis sur Vercel serverless)
BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "loyer_api.settings")

application = get_wsgi_application()

# Alias pour le runtime Python Vercel (@vercel/python)
app = application
handler = application
