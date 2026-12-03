"""Résolution et appels internes via les Vercel Service Bindings (FRONTEND_URL)."""

import os
from urllib.parse import urljoin

import requests
from django.conf import settings


def url_frontend(chemin: str = "") -> str:
    """Retourne l'URL interne du service frontend injectée par Vercel (FRONTEND_URL)."""
    base = (getattr(settings, "FRONTEND_URL", "") or os.environ.get("FRONTEND_URL", "")).strip().rstrip("/")
    if not base:
        return ""
    propre = chemin.lstrip("/")
    return urljoin(f"{base}/", propre)


def verifier_frontend(timeout: float = 2.0) -> dict:
    """Vérifie la joignabilité du service frontend via son binding interne FRONTEND_URL."""
    cible = url_frontend()
    if not cible:
        return {"binde": False, "joignable": None, "statut": None}
    try:
        reponse = requests.get(cible, timeout=timeout)
        return {
            "binde": True,
            "joignable": 200 <= reponse.status_code < 400,
            "statut": reponse.status_code,
        }
    except requests.RequestException:
        return {"binde": True, "joignable": False, "statut": None}
