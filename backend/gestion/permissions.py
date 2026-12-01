from rest_framework.permissions import BasePermission

from comptes.models import User


class EstLocataire(BasePermission):
    message = "Réservé aux locataires."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.role == User.LOCATAIRE)


class EstProprietaire(BasePermission):
    message = "Réservé aux propriétaires."

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.role == User.PROPRIETAIRE)
