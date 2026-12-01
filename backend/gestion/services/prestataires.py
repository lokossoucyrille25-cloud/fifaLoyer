"""Branchement du prestataire de paiement Mobile Money.

Pour de vrais paiements (MTN MoMo, Moov Money, Celtiis Cash) il faut passer par
un agrégateur : c'est lui qui envoie la demande de PIN sur le téléphone du client
et qui nous prévient quand c'est validé. On ne branche ici que le prestataire
"simulé", utilisable pour développer et faire la démo.

Pour en ajouter un vrai :
  1. écrire une classe avec `demander_paiement(paiement)` (appel à l'API du
     prestataire, renvoie son identifiant de transaction) et
     `lire_webhook(corps, entetes)` (vérifie la signature du prestataire et
     renvoie le dict normalisé, voir PrestataireSimule) ;
  2. l'ajouter dans PRESTATAIRES ;
  3. mettre PRESTATAIRE_PAIEMENT=<son nom> dans l'environnement.
Le format du webhook et de la signature dépend de chaque prestataire, il faut
suivre sa documentation.
"""
import hashlib
import hmac
import json
import time

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

from ..erreurs import ErreurMetier


def signer(corps):
    secret = settings.PRESTATAIRE_SECRET.encode()
    return "sha256=" + hmac.new(secret, corps, hashlib.sha256).hexdigest()


class PrestataireDirect:
    """Transfert direct Mobile Money vers le numéro du propriétaire + vérification par capture."""

    nom = "direct"

    def demander_paiement(self, paiement):
        return f"DIR-{paiement.reference}"

    def lire_webhook(self, corps, entetes):
        raise ErreurMetier("Aucun webhook actif en mode transfert direct.", code="mode_direct", statut=400)


class PrestataireSimule:
    """Ne contacte personne. En démo, la validation du PIN se simule avec
    /api/dev/paiements/<id>/valider-pin/ ou en postant sur le webhook."""

    nom = "simule"

    def demander_paiement(self, paiement):
        return f"SIM-{paiement.reference}-{int(time.time())}"

    def lire_webhook(self, corps, entetes):
        recue = entetes.get("X-Signature", "")
        if not hmac.compare_digest(recue, signer(corps)):
            raise ErreurMetier("Signature invalide.", code="signature_invalide", statut=400)
        try:
            donnees = json.loads(corps)
            return {
                "reference": donnees["reference"],
                "reussi": donnees.get("statut") == "reussi",
                "montant": int(donnees["montant"]),
                "reference_prestataire": str(donnees.get("transaction_id", "")),
            }
        except (ValueError, KeyError, TypeError):
            raise ErreurMetier("Corps du webhook illisible.", code="webhook_invalide", statut=400)


PRESTATAIRES = {"direct": PrestataireDirect, "simule": PrestataireSimule}


def obtenir_prestataire():
    classe = PRESTATAIRES.get(settings.PRESTATAIRE_PAIEMENT)
    if classe is None:
        raise ImproperlyConfigured(
            f"Prestataire de paiement inconnu : {settings.PRESTATAIRE_PAIEMENT!r}"
        )
    return classe()
