"""Backend de stockage persistant sur Vercel Blob pour les fichiers médias Django.

Utilisé automatiquement quand la variable d'environnement `BLOB_READ_WRITE_TOKEN`
est définie (indispensable en production Vercel car le disque y est éphémère).
"""
import mimetypes
import os
import uuid
from urllib.parse import quote

import requests
from django.core.files.base import ContentFile
from django.core.files.storage import Storage
from django.utils.deconstruct import deconstructible

BLOB_API_BASE = "https://blob.vercel-storage.com"
BLOB_API_VERSION = "7"


def _store_id_depuis_token(token):
    # Format officiel : vercel_blob_rw_<storeId>_<secret>
    morceaux = (token or "").split("_")
    if len(morceaux) >= 4 and morceaux[0] == "vercel" and morceaux[1] == "blob":
        return morceaux[3]
    return ""


@deconstructible
class VercelBlobStorage(Storage):
    """Stocke et lit les médias Django via l'API REST Vercel Blob."""

    def __init__(self, token=None, base_url=None, access="public"):
        self.token = token if token is not None else os.environ.get("BLOB_READ_WRITE_TOKEN", "")
        self.access = access
        if base_url is not None:
            self.base_url = base_url.rstrip("/")
        else:
            env_url = os.environ.get("VERCEL_BLOB_BASE_URL", "").strip().rstrip("/")
            if env_url:
                self.base_url = env_url
            else:
                store_id = _store_id_depuis_token(self.token)
                self.base_url = (
                    f"https://{store_id}.public.blob.vercel-storage.com" if store_id else ""
                )

    def _headers(self, extra=None):
        entetes = {
            "Authorization": f"Bearer {self.token}",
            "x-api-version": BLOB_API_VERSION,
        }
        if extra:
            entetes.update(extra)
        return entetes

    def _normaliser_nom(self, name):
        return name.replace("\\", "/").lstrip("/")

    def get_available_name(self, name, max_length=None):
        """Rend chaque nom unique sans requêtes réseau préalables superflues."""
        nom = self._normaliser_nom(name)
        dossier, _, fichier = nom.rpartition("/")
        racine, ext = os.path.splitext(fichier)
        suffixe = uuid.uuid4().hex[:8]
        candidat = f"{racine}_{suffixe}{ext}"
        complet = f"{dossier}/{candidat}" if dossier else candidat
        if max_length and len(complet) > max_length:
            trop = len(complet) - max_length
            racine_courte = racine[: max(1, len(racine) - trop)]
            complet = f"{dossier}/{racine_courte}_{suffixe}{ext}" if dossier else f"{racine_courte}_{suffixe}{ext}"
        return complet

    def _chercher_url_par_liste(self, name):
        nom = self._normaliser_nom(name)
        resp = requests.get(
            BLOB_API_BASE,
            params={"prefix": nom, "limit": 5},
            headers=self._headers(),
            timeout=10,
        )
        resp.raise_for_status()
        for blob in resp.json().get("blobs", []):
            if blob.get("pathname") == nom and blob.get("url"):
                return blob["url"]
        raise FileNotFoundError(f"Fichier introuvable sur Vercel Blob : {nom}")

    def _url_blob(self, name):
        if name.startswith(("http://", "https://")):
            return name
        nom = self._normaliser_nom(name)
        if self.base_url:
            return f"{self.base_url}/{quote(nom, safe='/')}"
        return self._chercher_url_par_liste(nom)

    def _save(self, name, content):
        if not self.token:
            raise ValueError("La variable BLOB_READ_WRITE_TOKEN est requise pour Vercel Blob.")
        nom = self._normaliser_nom(name)
        if hasattr(content, "seek"):
            content.seek(0)
        donnees = content.read()
        type_mime = getattr(content, "content_type", None) or mimetypes.guess_type(nom)[0] or "application/octet-stream"
        resp = requests.put(
            f"{BLOB_API_BASE}/{quote(nom, safe='/')}",
            data=donnees,
            headers=self._headers(
                {
                    "x-content-type": type_mime,
                    "x-vercel-blob-access": self.access,
                    "x-add-random-suffix": "0",
                    "x-allow-overwrite": "1",
                }
            ),
            timeout=25,
        )
        resp.raise_for_status()
        corps = resp.json()
        return corps.get("pathname") or nom

    def _open(self, name, mode="rb"):
        url = self._url_blob(name)
        resp = requests.get(url, timeout=15)
        if resp.status_code == 404:
            # Fallback via l'API de listing si l'URL directe diffère
            url = self._chercher_url_par_liste(name)
            resp = requests.get(url, timeout=15)
        if resp.status_code == 404:
            raise FileNotFoundError(f"Fichier introuvable sur Vercel Blob : {name}")
        resp.raise_for_status()
        return ContentFile(resp.content, name=name)

    def delete(self, name):
        if not name or not self.token:
            return
        try:
            url = self._url_blob(name)
        except FileNotFoundError:
            return
        resp = requests.post(
            f"{BLOB_API_BASE}/delete",
            json={"urls": [url]},
            headers=self._headers({"Content-Type": "application/json"}),
            timeout=10,
        )
        if resp.status_code != 404:
            resp.raise_for_status()

    def exists(self, name):
        try:
            url = self._url_blob(name)
        except FileNotFoundError:
            return False
        resp = requests.head(url, timeout=8)
        return resp.status_code == 200

    def size(self, name):
        url = self._url_blob(name)
        resp = requests.head(url, timeout=8)
        if resp.status_code == 404:
            raise FileNotFoundError(f"Fichier introuvable sur Vercel Blob : {name}")
        resp.raise_for_status()
        return int(resp.headers.get("Content-Length") or 0)

    def url(self, name):
        return self._url_blob(name)
