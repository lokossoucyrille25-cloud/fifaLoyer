from rest_framework import status
from rest_framework.exceptions import APIException


class ErreurMetier(APIException):
    """Règle de gestion non respectée. Par défaut on répond 409."""

    status_code = status.HTTP_409_CONFLICT

    def __init__(self, message, code="erreur_metier", statut=None):
        super().__init__(detail=message, code=code)
        self.code = code
        if statut:
            self.status_code = statut
