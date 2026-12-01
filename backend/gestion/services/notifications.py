import logging

from django.core.mail import send_mail

from ..models import Notification
from . import messagerie, webpush

LOGGER = logging.getLogger(__name__)

# type de notification -> préférence du locataire qui peut la couper
PREFERENCE_PAR_TYPE = {
    "rappel": "rappel_loyer",
    "retard": "rappel_loyer",
    "rappel_releve": "rappel_releve",
    "facture": "nouvelle_facture",
    "paiement": "paiement_recu",
}


def notifier(destinataire, type_, titre, message, lien="", cle=""):
    preference = PREFERENCE_PAR_TYPE.get(type_)
    if preference and not destinataire.preferences.get(preference, True):
        return None
    if cle and Notification.objects.filter(destinataire=destinataire, cle=cle).exists():
        return None

    notification = Notification.objects.create(
        destinataire=destinataire, type=type_, titre=titre, message=message, lien=lien, cle=cle
    )
    if destinataire.preferences.get("email") and destinataire.email:
        send_mail(titre, message, None, [destinataire.email], fail_silently=True)
    try:
        webpush.envoyer(destinataire, titre, message, lien=lien)
    except Exception as exc:
        LOGGER.warning("Erreur notification push : %s", exc)
    if destinataire.preferences.get("whatsapp") and destinataire.telephone:
        try:
            messagerie.envoyer_whatsapp_ou_sms(destinataire, titre, message)
        except Exception as exc:
            LOGGER.warning("Erreur notification WhatsApp/SMS : %s", exc)
    return notification
