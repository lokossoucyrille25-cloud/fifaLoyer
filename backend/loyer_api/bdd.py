"""Configuration PostgreSQL (local & Neon Lakebase) pour Django.

Gère automatiquement :
- le chargement des fichiers `.env.local` et `.env` (sans écraser l'environnement réel) ;
- l'utilisation de PostgreSQL par défaut (via `DATABASE_URL` pour Neon/cloud ou
  `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_HOST` en local) ;
- la sélection de la connexion directe (`DATABASE_URL_UNPOOLED`) pour les migrations
  et commandes d'administration, et de la connexion poolée (`DATABASE_URL`) pour le trafic web ;
- la compatibilité PgBouncer (`DISABLE_SERVER_SIDE_CURSORS`) et SSL avec Neon ;
- l'isolation des tests locaux (`manage.py test`) et l'export ponctuel (`DJANGO_SQLITE=1`).
"""
import os
import sys
from pathlib import Path

COMMANDES_DIRECTES = frozenset(
    {
        "migrate",
        "makemigrations",
        "sqlmigrate",
        "showmigrations",
        "dbshell",
        "inspectdb",
        "flush",
        "loaddata",
        "dumpdata",
        "importer_sqlite",
    }
)


def _nettoyer_valeur(brute):
    val = brute.strip()
    if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
        val = val[1:-1]
    return val


def charger_env(chemins, cible=None):
    """Charge des fichiers dotenv sans écraser les variables déjà définies."""
    env = os.environ if cible is None else cible
    for chemin in chemins:
        fichier = Path(chemin)
        if not fichier.is_file():
            continue
        try:
            lignes = fichier.read_text(encoding="utf-8").splitlines()
        except OSError:
            continue
        for ligne in lignes:
            propre = ligne.strip()
            if not propre or propre.startswith("#"):
                continue
            if propre.startswith("export "):
                propre = propre[7:].strip()
            if "=" not in propre:
                continue
            cle, _, valeur = propre.partition("=")
            cle = cle.strip()
            if cle:
                env.setdefault(cle, _nettoyer_valeur(valeur))


def est_commande_directe(argv=None):
    args = sys.argv if argv is None else argv
    return any(arg in COMMANDES_DIRECTES for arg in args[1:])


def config_bdd(base_dir, env=None, argv=None):
    """Construit le dictionnaire Django DATABASES (PostgreSQL par défaut)."""
    environ = os.environ if env is None else env
    args = sys.argv if argv is None else argv

    if environ.get("DJANGO_SQLITE") == "1":
        return {
            "default": {
                "ENGINE": "django.db.backends.sqlite3",
                "NAME": Path(base_dir) / "db.sqlite3",
            }
        }

    if "test" in args and environ.get("TEST_USE_POSTGRES") != "1":
        return {
            "default": {
                "ENGINE": "django.db.backends.sqlite3",
                "NAME": Path(base_dir) / "db.sqlite3",
            }
        }

    url_pooled = (
        environ.get("DATABASE_URL")
        or environ.get("POSTGRES_URL")
        or environ.get("POSTGRES_PRISMA_URL")
        or ""
    ).strip()
    url_directe = (
        environ.get("DATABASE_URL_UNPOOLED")
        or environ.get("POSTGRES_URL_NON_POOLING")
        or url_pooled
    ).strip()

    directe = est_commande_directe(args)
    url_choisie = url_directe if directe else url_pooled
    conn_max_age = 0 if directe else int(environ.get("DB_CONN_MAX_AGE", "60"))

    if url_choisie:
        import dj_database_url

        est_local = "localhost" in url_choisie or "127.0.0.1" in url_choisie
        config = dj_database_url.parse(
            url_choisie,
            conn_max_age=conn_max_age,
            conn_health_checks=True,
            ssl_require=not est_local,
        )
        # Requis avec le pooler PgBouncer (-pooler) de Neon en mode transaction
        if "-pooler" in config.get("HOST", "") or "-pooler" in url_choisie:
            config["DISABLE_SERVER_SIDE_CURSORS"] = True
        return {"default": config}

    return {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": environ.get("POSTGRES_DB") or "loyer",
            "USER": environ.get("POSTGRES_USER") or "postgres",
            "PASSWORD": environ.get("POSTGRES_PASSWORD", ""),
            "HOST": environ.get("POSTGRES_HOST") or "localhost",
            "PORT": environ.get("POSTGRES_PORT") or "5432",
            "CONN_MAX_AGE": conn_max_age,
            "CONN_HEALTH_CHECKS": True,
        }
    }
