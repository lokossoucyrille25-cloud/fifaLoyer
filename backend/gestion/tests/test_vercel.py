import importlib.util
import os
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch

from django.conf import settings
from django.core.files.base import ContentFile
from django.test import override_settings

from gestion.models import Facture
from gestion.services import webpush
from loyer_api.bdd import charger_env, config_bdd
from loyer_api.storage import VercelBlobStorage

from .base import BaseTest


class VercelTests(BaseTest):
    def test_sante_publique(self):
        client = self.client_de(None)
        client.force_authenticate(None)
        resp = client.get("/api/sante/")
        self.assertEqual(resp.status_code, 200)
        donnees = resp.json()
        self.assertTrue(donnees["ok"])
        self.assertEqual(donnees["stockage"], "local")

    @override_settings(CRON_SECRET="mon-secret-cron")
    def test_cron_taches_securise(self):
        client = self.client_de(None)
        client.force_authenticate(None)

        # Sans en-tête -> 401
        self.assertEqual(client.get("/api/cron/taches/").status_code, 401)
        # Mauvais secret -> 401
        self.assertEqual(
            client.get("/api/cron/taches/", HTTP_AUTHORIZATION="Bearer faux").status_code,
            401,
        )

        # Secret valide -> crée les factures du mois et exécute les rappels
        resp = client.get("/api/cron/taches/", HTTP_AUTHORIZATION="Bearer mon-secret-cron")
        self.assertEqual(resp.status_code, 200)
        corps = resp.json()
        self.assertTrue(corps["ok"])
        self.assertGreaterEqual(corps["proprietaires"], 1)
        self.assertTrue(Facture.objects.filter(bail=self.bail, mois=self.mois).exists())

    @override_settings(VAPID_PUBLIC_KEY="pub_test", VAPID_PRIVATE_KEY="ligne1\\nligne2")
    def test_vapid_normalise_retours_ligne(self):
        pub, priv = webpush.cles_vapid()
        self.assertEqual(pub, "pub_test")
        self.assertEqual(priv, "ligne1\nligne2")

    @patch("loyer_api.storage.requests")
    def test_vercel_blob_storage(self, mock_requests):
        stockage = VercelBlobStorage(token="vercel_blob_rw_abc123store_secret")
        self.assertEqual(stockage.base_url, "https://abc123store.public.blob.vercel-storage.com")

        def faux_put(url, data=None, headers=None, timeout=None):
            resp = MagicMock()
            resp.json.return_value = {"pathname": url.split("https://blob.vercel-storage.com/")[-1]}
            return resp

        mock_requests.put.side_effect = faux_put

        nom = stockage.save("releves/2026/12/test.jpg", ContentFile(b"img-bytes"))
        self.assertTrue(nom.startswith("releves/2026/12/test_"))
        mock_requests.put.assert_called_once()

        get_resp = MagicMock(status_code=200, content=b"img-bytes")
        mock_requests.get.return_value = get_resp
        with stockage.open(nom, "rb") as f:
            self.assertEqual(f.read(), b"img-bytes")

        head_resp = MagicMock(status_code=200, headers={"Content-Length": "9"})
        mock_requests.head.return_value = head_resp
        self.assertTrue(stockage.exists(nom))
        self.assertEqual(stockage.size(nom), 9)

        del_resp = MagicMock(status_code=200)
        mock_requests.post.return_value = del_resp
        stockage.delete(nom)
        mock_requests.post.assert_called_once()

    def test_wsgi_middleware_restaure_path_info(self):
        from loyer_api.wsgi import VercelPathFixMiddleware

        appele = {}

        def faux_wsgi(environ, start_response):
            appele["path"] = environ["PATH_INFO"]
            return [b"ok"]

        mw = VercelPathFixMiddleware(faux_wsgi)
        mw({"PATH_INFO": "/loyer_api/wsgi.py", "REQUEST_URI": "/api/factures/?bail=1"}, lambda *_: None)
        self.assertEqual(appele["path"], "/api/factures/")

    def test_config_bdd_neon_pooled_et_direct(self):
        # Par défaut (sans DATABASE_URL ni DJANGO_SQLITE), PostgreSQL est utilisé
        cfg_defaut = config_bdd(settings.BASE_DIR, env={}, argv=["manage.py", "runserver"])["default"]
        self.assertEqual(cfg_defaut["ENGINE"], "django.db.backends.postgresql")
        self.assertEqual(cfg_defaut["NAME"], "loyer")
        self.assertEqual(cfg_defaut["USER"], "postgres")
        self.assertEqual(cfg_defaut["HOST"], "localhost")

        env_neon = {
            "DATABASE_URL": "postgresql://u:p@ep-abc-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require",
            "DATABASE_URL_UNPOOLED": "postgresql://u:p@ep-abc.eu-central-1.aws.neon.tech/neondb?sslmode=require",
        }

        # Trafic HTTP : URL poolée + DISABLE_SERVER_SIDE_CURSORS + SSL
        cfg_http = config_bdd(settings.BASE_DIR, env=env_neon, argv=["manage.py", "runserver"])["default"]
        self.assertEqual(cfg_http["ENGINE"], "django.db.backends.postgresql")
        self.assertIn("-pooler", cfg_http["HOST"])
        self.assertTrue(cfg_http["DISABLE_SERVER_SIDE_CURSORS"])
        self.assertEqual(cfg_http["OPTIONS"].get("sslmode"), "require")

        # Migration : URL directe sans -pooler et conn_max_age=0
        cfg_mig = config_bdd(settings.BASE_DIR, env=env_neon, argv=["manage.py", "migrate"])["default"]
        self.assertNotIn("-pooler", cfg_mig["HOST"])
        self.assertEqual(cfg_mig["CONN_MAX_AGE"], 0)
        self.assertFalse(cfg_mig["DISABLE_SERVER_SIDE_CURSORS"])

        # Opt-in SQLite explicite pour export
        cfg_sqlite = config_bdd(settings.BASE_DIR, env={"DJANGO_SQLITE": "1"}, argv=["manage.py", "dumpdata"])["default"]
        self.assertEqual(cfg_sqlite["ENGINE"], "django.db.backends.sqlite3")

        # Tests locaux isolés sur SQLite sauf TEST_USE_POSTGRES=1
        cfg_test = config_bdd(settings.BASE_DIR, env=env_neon, argv=["manage.py", "test"])["default"]
        self.assertEqual(cfg_test["ENGINE"], "django.db.backends.sqlite3")

    def test_charger_env_sans_ecraser(self):
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / ".env"
            f.write_text(
                '# commentaire\nDATABASE_URL="postgresql://from-file"\nEXISTANTE="nouvelle"\n',
                encoding="utf-8",
            )
            env = {"EXISTANTE": "deja-la"}
            charger_env([f], cible=env)
            self.assertEqual(env["DATABASE_URL"], "postgresql://from-file")
            self.assertEqual(env["EXISTANTE"], "deja-la")

    def test_vercel_json_multi_services_et_bindings(self):
        import json

        vercel_path = Path(settings.ROOT_DIR) / "vercel.json"
        cfg = json.loads(vercel_path.read_text(encoding="utf-8"))

        self.assertEqual(set(cfg["services"].keys()), {"frontend", "backend"})
        self.assertNotIn("app", cfg["services"])
        self.assertNotIn("rewrites", cfg["services"]["frontend"])

        bindings = cfg["services"]["backend"].get("bindings", [])
        self.assertEqual(
            bindings,
            [
                {
                    "type": "service",
                    "service": "frontend",
                    "format": "url",
                    "env": "FRONTEND_URL",
                }
            ],
        )

        redirects = cfg.get("redirects", [])
        self.assertIn({"source": "/", "destination": "/app/", "permanent": False}, redirects)

        rewrites = cfg["rewrites"]
        sources = [r["source"] for r in rewrites]
        self.assertIn("/api/(.*)", sources)
        self.assertIn("/api", sources)
        self.assertIn("/app/assets/(.*)", sources)
        self.assertIn("/app/icones/(.*)", sources)
        self.assertIn("/app/(.*)", sources)
        self.assertIn("/app", sources)
        # Ni l'admin Django ni le catch-all root ne doivent être exposés publiquement
        self.assertNotIn("/admin", sources)
        self.assertNotIn("/admin/(.*)", sources)
        self.assertNotIn("/static/(.*)", sources)
        self.assertNotIn("/(.*)", sources)

        par_source = {r["source"]: r["destination"] for r in rewrites}
        self.assertEqual(par_source["/app"], {"service": "frontend", "path": "/index.html"})
        self.assertEqual(par_source["/app/(.*)"], {"service": "frontend", "path": "/index.html"})

    @patch("loyer_api.services.requests.get")
    def test_service_binding_frontend_url(self, mock_get):
        from loyer_api.services import url_frontend, verifier_frontend

        mock_get.return_value = MagicMock(status_code=200)
        with patch.dict(os.environ, {"FRONTEND_URL": "https://frontend-internal.vercel.app"}):
            self.assertEqual(url_frontend(), "https://frontend-internal.vercel.app/")
            self.assertEqual(
                url_frontend("/manifest.webmanifest"),
                "https://frontend-internal.vercel.app/manifest.webmanifest",
            )
            res = self.client.get("/api/sante/?verifier_frontend=1")
            self.assertEqual(res.status_code, 200)
            self.assertEqual(
                res.json()["frontend"],
                {"binde": True, "prefixe": "/app", "joignable": True, "statut": 200},
            )
            mock_get.assert_called_once_with("https://frontend-internal.vercel.app/", timeout=2.0)

        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("FRONTEND_URL", None)
            with self.settings(FRONTEND_URL=""):
                self.assertEqual(url_frontend(), "")
                self.assertEqual(
                    verifier_frontend(),
                    {"binde": False, "joignable": None, "statut": None},
                )
