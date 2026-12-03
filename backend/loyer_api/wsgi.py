import os
import sys
from pathlib import Path
from urllib.parse import unquote

# S'assurer que le dossier backend est dans sys.path (requis sur Vercel serverless)
BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "loyer_api.settings")

_django_app = get_wsgi_application()


class VercelPathFixMiddleware:
    """Restaure PATH_INFO si une réécriture Vercel pointe vers le module WSGI."""

    def __init__(self, wsgi_app):
        self.wsgi_app = wsgi_app

    def __call__(self, environ, start_response):
        path_info = environ.get("PATH_INFO", "")
        if path_info in ("/loyer_api/wsgi.py", "/api/index.py", "/api/index"):
            original = (
                environ.get("HTTP_X_REWRITE_URL")
                or environ.get("HTTP_X_ORIGINAL_URL")
                or environ.get("REQUEST_URI")
                or environ.get("RAW_URI")
                or ""
            )
            if original:
                chemin = unquote(original.split("?", 1)[0])
                if chemin and chemin not in ("/loyer_api/wsgi.py", "/api/index.py", "/api/index"):
                    environ["PATH_INFO"] = chemin
        return self.wsgi_app(environ, start_response)


# Alias attendus par Django et le runtime Python Vercel
application = VercelPathFixMiddleware(_django_app)
app = application
handler = application
