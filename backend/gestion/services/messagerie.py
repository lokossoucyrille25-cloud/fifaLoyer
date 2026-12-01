import logging

import requests
from django.conf import settings

from comptes import telephone as tel

LOGGER = logging.getLogger(__name__)


def envoyer_whatsapp_ou_sms(destinataire, titre, message):
    """Envoie un rappel hors application via WhatsApp Cloud API, passerelle SMS, ou journal dev."""
    numero = tel.pour_whatsapp(getattr(destinataire, "telephone", ""))
    if not numero:
        return None

    corps = f"{titre}\n\n{message}".strip()
    token = getattr(settings, "WHATSAPP_TOKEN", "").strip()
    phone_id = getattr(settings, "WHATSAPP_PHONE_NUMBER_ID", "").strip()
    if token and phone_id:
        api_base = getattr(settings, "WHATSAPP_API_URL", "https://graph.facebook.com/v21.0").rstrip("/")
        url = f"{api_base}/{phone_id}/messages"
        try:
            reponse = requests.post(
                url,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                json={
                    "messaging_product": "whatsapp",
                    "to": numero,
                    "type": "text",
                    "text": {"preview_url": False, "body": corps},
                },
                timeout=10,
            )
            if reponse.ok:
                return "whatsapp"
            LOGGER.warning("WhatsApp API a répondu %s : %s", reponse.status_code, reponse.text[:200])
        except requests.RequestException as exc:
            LOGGER.warning("Erreur réseau WhatsApp API : %s", exc)
        return None

    sms_url = getattr(settings, "SMS_WEBHOOK_URL", "").strip()
    if sms_url:
        entetes = {"Content-Type": "application/json"}
        sms_key = getattr(settings, "SMS_API_KEY", "").strip()
        if sms_key:
            entetes["Authorization"] = f"Bearer {sms_key}"
        try:
            reponse = requests.post(
                sms_url,
                headers=entetes,
                json={"to": f"+{numero}", "titre": titre, "message": corps},
                timeout=10,
            )
            if reponse.ok:
                return "sms"
            LOGGER.warning("Passerelle SMS a répondu %s : %s", reponse.status_code, reponse.text[:200])
        except requests.RequestException as exc:
            LOGGER.warning("Erreur réseau passerelle SMS : %s", exc)
        return None

    LOGGER.info("WhatsApp/SMS non configuré (dev) -> +%s | %s", numero, titre)
    return None
