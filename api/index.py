import os
import sys
from pathlib import Path
from urllib.parse import unquote

# Ajouter le dossier backend au sys.path (requis sur Vercel serverless)
CURRENT_DIR = Path(__file__).resolve().parent
ROOT_DIR = CURRENT_DIR.parent
BACKEND_DIR = ROOT_DIR / "backend"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "loyer_api.settings")

from django.core.wsgi import get_wsgi_application

_django_app = get_wsgi_application()


class VercelPathFixMiddleware:
    """Restaure PATH_INFO quand une réécriture Vercel pointe vers /api/index.py."""

    def __init__(self, wsgi_app):
        self.wsgi_app = wsgi_app

    def __call__(self, environ, start_response):
        path_info = environ.get("PATH_INFO", "")
        if path_info in ("/api/index.py", "/api/index"):
            original = (
                environ.get("HTTP_X_REWRITE_URL")
                or environ.get("HTTP_X_ORIGINAL_URL")
                or environ.get("REQUEST_URI")
                or environ.get("RAW_URI")
                or ""
            )
            if original:
                chemin = unquote(original.split("?", 1)[0])
                if chemin and chemin not in ("/api/index.py", "/api/index"):
                    environ["PATH_INFO"] = chemin
        return self.wsgi_app(environ, start_response)


# Points d'entrée attendus par @vercel/python
app = VercelPathFixMiddleware(_django_app)
application = app
handler = app
