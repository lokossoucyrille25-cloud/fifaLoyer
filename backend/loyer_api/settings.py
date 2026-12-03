import os
import sys
from datetime import timedelta
from pathlib import Path
from urllib.parse import urlparse

from .bdd import charger_env, config_bdd

BASE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BASE_DIR.parent

# Charge .env.local / .env générés par `neon link` / `neon env pull`
charger_env(
    [
        BASE_DIR / ".env.local",
        BASE_DIR / ".env",
        ROOT_DIR / ".env.local",
        ROOT_DIR / ".env",
    ]
)

EN_VERCEL = bool(os.environ.get("VERCEL"))
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-seulement-a-changer-en-production")

# En local : DEBUG=True par défaut. Sur Vercel : False par défaut.
DEBUG = os.environ.get("DJANGO_DEBUG", "0" if EN_VERCEL else "1") == "1"


def _liste_env(nom, defaut=""):
    brute = os.environ.get(nom, defaut)
    return [item.strip() for item in brute.split(",") if item.strip()]


ALLOWED_HOSTS = _liste_env(
    "DJANGO_ALLOWED_HOSTS",
    "localhost,127.0.0.1,.vercel.app,.vercel.internal",
)
for var_hote in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
    hote = os.environ.get(var_hote, "").strip()
    if hote and hote not in ALLOWED_HOSTS:
        ALLOWED_HOSTS.append(hote)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "comptes",
    "gestion",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "loyer_api.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "loyer_api.wsgi.application"

# Base de données : PostgreSQL par défaut (Neon via DATABASE_URL[_UNPOOLED] ou Postgres local).
DATABASES = config_bdd(BASE_DIR)

AUTH_USER_MODEL = "comptes.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 6}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
]

if "test" in sys.argv:
    # les tests créent beaucoup d'utilisateurs : on évite le hachage lent
    PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]

LANGUAGE_CODE = "fr-fr"
TIME_ZONE = "Africa/Porto-Novo"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
WHITENOISE_USE_FINDERS = EN_VERCEL

# Stockage des médias : Vercel Blob en prod si configuré, sinon disque local (/tmp/media en serverless)
BLOB_READ_WRITE_TOKEN = os.environ.get("BLOB_READ_WRITE_TOKEN", "").strip()
if EN_VERCEL:
    MEDIA_ROOT = Path("/tmp/media")
else:
    MEDIA_ROOT = BASE_DIR / "media"
try:
    MEDIA_ROOT.mkdir(parents=True, exist_ok=True)
except OSError:
    pass

STORAGES = {
    "default": {
        "BACKEND": (
            "loyer_api.storage.VercelBlobStorage"
            if BLOB_READ_WRITE_TOKEN
            else "django.core.files.storage.FileSystemStorage"
        )
    },
    "staticfiles": {
        "BACKEND": (
            "whitenoise.storage.CompressedStaticFilesStorage"
            if EN_VERCEL
            else "django.contrib.staticfiles.storage.StaticFilesStorage"
        )
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Photos de compteur et captures : on refuse tout ce qui dépasse 8 Mo (côté Vercel : <= 4,5 Mo)
TAILLE_MAX_IMAGE = 8 * 1024 * 1024
DATA_UPLOAD_MAX_MEMORY_SIZE = 12 * 1024 * 1024

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_THROTTLE_RATES": {"connexion": "10/min", "inscription": "10/min"},
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "COERCE_DECIMAL_TO_STRING": False,
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=30),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=30),
}

CORS_ALLOWED_ORIGINS = _liste_env(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://localhost:3000,http://127.0.0.1:3000",
)
for var_hote in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
    hote = os.environ.get(var_hote, "").strip()
    if hote:
        origine = f"https://{hote}"
        if origine not in CORS_ALLOWED_ORIGINS:
            CORS_ALLOWED_ORIGINS.append(origine)

if EN_VERCEL:
    CORS_ALLOWED_ORIGIN_REGEXES = [r"^https://.*\.vercel\.app$"]
if os.environ.get("CORS_ALLOW_ALL", "0") == "1":
    CORS_ALLOW_ALL_ORIGINS = True

CSRF_TRUSTED_ORIGINS = _liste_env("DJANGO_CSRF_ORIGINS") + [
    o for o in CORS_ALLOWED_ORIGINS if o.startswith(("http://", "https://"))
]
if EN_VERCEL and "https://*.vercel.app" not in CSRF_TRUSTED_ORIGINS:
    CSRF_TRUSTED_ORIGINS.append("https://*.vercel.app")

# Binding Vercel Services : URL interne du service frontend + préfixe public (/app)
FRONTEND_URL = os.environ.get("FRONTEND_URL", "").strip().rstrip("/")
_prefixe_frontend = os.environ.get("FRONTEND_PUBLIC_PATH", "/app").strip("/")
FRONTEND_PUBLIC_PATH = f"/{_prefixe_frontend}" if _prefixe_frontend else "/"

if FRONTEND_URL:
    _frontend_parse = urlparse(FRONTEND_URL)
    if _frontend_parse.hostname and _frontend_parse.hostname not in ALLOWED_HOSTS:
        ALLOWED_HOSTS.append(_frontend_parse.hostname)
    if _frontend_parse.scheme in ("http", "https") and _frontend_parse.netloc:
        _origine_frontend = f"{_frontend_parse.scheme}://{_frontend_parse.netloc}"
        if _origine_frontend not in CORS_ALLOWED_ORIGINS:
            CORS_ALLOWED_ORIGINS.append(_origine_frontend)
        if _origine_frontend not in CSRF_TRUSTED_ORIGINS:
            CSRF_TRUSTED_ORIGINS.append(_origine_frontend)

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    USE_X_FORWARDED_HOST = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True

# Paiement Mobile Money : "simule" (demande de PIN simulée en dev / webhook),
# "direct" (transfert manuel), ou un agrégateur réel dans gestion/services/prestataires.py
PRESTATAIRE_PAIEMENT = os.environ.get("PRESTATAIRE_PAIEMENT", "simule")
PRESTATAIRE_SECRET = os.environ.get("PRESTATAIRE_SECRET", "secret-de-dev")
DUREE_DEMANDE_PIN = 120  # secondes avant que la demande de PIN expire
# Si True, la facture passe à "Payée" sans validation du propriétaire dès que
# l'opérateur a confirmé et que la capture est envoyée
CONFIRMATION_AUTO = os.environ.get("CONFIRMATION_AUTO", "0") == "1"

EMAIL_BACKEND = os.environ.get("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "fifaLoyer <fifaloyer@localhost>")

# Secret utilisé par les tâches planifiées Vercel Cron (Authorization: Bearer <CRON_SECRET>)
CRON_SECRET = os.environ.get("CRON_SECRET", "")

# Notifications Web Push (VAPID). En développement, les clés sont générées automatiquement
# dans BASE_DIR / ".vapid_dev.json" si VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY ne sont pas fournies.
VAPID_PUBLIC_KEY = os.environ.get("VAPID_PUBLIC_KEY", "")
VAPID_PRIVATE_KEY = os.environ.get("VAPID_PRIVATE_KEY", "")
VAPID_CLAIMS_SUB = os.environ.get("VAPID_CLAIMS_SUB", "mailto:contact@fifaloyer.local")

# Envoi automatique WhatsApp Business Cloud API / passerelle SMS (optionnels)
WHATSAPP_TOKEN = os.environ.get("WHATSAPP_TOKEN", "")
WHATSAPP_PHONE_NUMBER_ID = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "")
WHATSAPP_API_URL = os.environ.get("WHATSAPP_API_URL", "https://graph.facebook.com/v21.0")
SMS_WEBHOOK_URL = os.environ.get("SMS_WEBHOOK_URL", "")
SMS_API_KEY = os.environ.get("SMS_API_KEY", "")

if EN_VERCEL:
    LOGGING = {
        "version": 1,
        "disable_existing_loggers": False,
        "handlers": {"console": {"class": "logging.StreamHandler"}},
        "root": {"handlers": ["console"], "level": "INFO"},
    }
