import base64
import json
import logging
import os
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from django.conf import settings
from py_vapid import Vapid02
from pywebpush import WebPushException, webpush

from ..models import AbonnementPush

LOGGER = logging.getLogger(__name__)


def _generer_paire_vapid():
    vapid = Vapid02()
    vapid.generate_keys()
    raw_pub = vapid.public_key.public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )
    pub_b64 = base64.urlsafe_b64encode(raw_pub).rstrip(b"=").decode("ascii")
    priv_pem = vapid.private_pem().decode("utf-8")
    return pub_b64, priv_pem


def cles_vapid():
    pub = getattr(settings, "VAPID_PUBLIC_KEY", "").strip()
    priv = getattr(settings, "VAPID_PRIVATE_KEY", "").strip().replace("\\n", "\n")
    if pub and priv:
        return pub, priv

    dossier = Path("/tmp") if os.environ.get("VERCEL") else Path(settings.BASE_DIR)
    fichier = dossier / ".vapid_dev.json"
    if fichier.exists():
        try:
            donnees = json.loads(fichier.read_text(encoding="utf-8"))
            if donnees.get("public_key") and donnees.get("private_key"):
                return donnees["public_key"], donnees["private_key"]
        except (OSError, ValueError):
            pass

    if os.environ.get("VERCEL"):
        LOGGER.warning(
            "VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY absentes en production : "
            "les abonnements Web Push risquent d'être invalidés au redémarrage."
        )
    pub, priv = _generer_paire_vapid()
    try:
        fichier.write_text(
            json.dumps({"public_key": pub, "private_key": priv}, indent=2),
            encoding="utf-8",
        )
    except OSError:
        LOGGER.warning("Impossible d'enregistrer %s", fichier)
    return pub, priv


def cle_publique():
    pub, _ = cles_vapid()
    return pub


def abonner(utilisateur, endpoint, p256dh, auth):
    abonnement, _ = AbonnementPush.objects.update_or_create(
        endpoint=endpoint,
        defaults={"utilisateur": utilisateur, "p256dh": p256dh, "auth": auth},
    )
    return abonnement


def desabonner(utilisateur, endpoint=""):
    qs = AbonnementPush.objects.filter(utilisateur=utilisateur)
    if endpoint:
        qs = qs.filter(endpoint=endpoint)
    supprimes, _ = qs.delete()
    return supprimes


def envoyer(utilisateur, titre, message, lien=""):
    abonnements = list(utilisateur.abonnements_push.all())
    if not abonnements:
        return 0

    _, priv = cles_vapid()
    claims = {"sub": getattr(settings, "VAPID_CLAIMS_SUB", "mailto:contact@fifaloyer.local")}
    charge = json.dumps({"titre": titre, "message": message, "lien": lien or "/"})
    envoyes = 0

    for abo in abonnements:
        info = {
            "endpoint": abo.endpoint,
            "keys": {"p256dh": abo.p256dh, "auth": abo.auth},
        }
        try:
            webpush(
                subscription_info=info,
                data=charge,
                vapid_private_key=priv,
                vapid_claims=claims,
                ttl=3600,
            )
            envoyes += 1
        except WebPushException as exc:
            code = exc.response.status_code if exc.response is not None else None
            if code in (404, 410):
                abo.delete()
            else:
                LOGGER.warning("Échec Web Push (%s) : %s", code, exc)
        except Exception as exc:
            LOGGER.warning("Erreur Web Push inattendue : %s", exc)
    return envoyes
