from django.contrib.auth import authenticate
from django.db import IntegrityError
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView

from .models import User
from .serializers import ConnexionSerializer, CreationCompteSerializer, UtilisateurSerializer


def reponse_session(utilisateur, statut=status.HTTP_200_OK):
    jetons = RefreshToken.for_user(utilisateur)
    return Response(
        {
            "access": str(jetons.access_token),
            "refresh": str(jetons),
            "utilisateur": UtilisateurSerializer(utilisateur).data,
        },
        status=statut,
    )


class ConnexionView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "connexion"

    def post(self, request):
        donnees = ConnexionSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        utilisateur = authenticate(
            request,
            telephone=donnees.validated_data["telephone"],
            password=donnees.validated_data["mot_de_passe"],
        )
        if utilisateur is None:
            return Response(
                {"detail": "Numéro ou mot de passe incorrect."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        return reponse_session(utilisateur)


class InscriptionView(APIView):
    """Inscription publique réservée aux propriétaires."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "inscription"

    def post(self, request):
        donnees = CreationCompteSerializer(data=request.data)
        donnees.is_valid(raise_exception=True)
        try:
            utilisateur = donnees.creer_utilisateur(role=User.PROPRIETAIRE)
        except IntegrityError:
            return Response(
                {"telephone": ["Un compte existe déjà avec ce numéro de téléphone."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return reponse_session(utilisateur, statut=status.HTTP_201_CREATED)


class RafraichirJetonView(TokenRefreshView):
    def post(self, request, *args, **kwargs):
        try:
            return super().post(request, *args, **kwargs)
        except User.DoesNotExist:
            return Response(
                {"detail": "Session expirée, veuillez vous reconnecter."},
                status=status.HTTP_401_UNAUTHORIZED,
            )


class ChangerMotDePasseView(APIView):
    def post(self, request):
        ancien = request.data.get("ancien", "")
        nouveau = request.data.get("nouveau", "")
        if not request.user.check_password(ancien):
            return Response({"detail": "L'ancien mot de passe est incorrect."}, status=400)
        if len(nouveau) < 6:
            return Response({"detail": "Le nouveau mot de passe doit avoir au moins 6 caractères."}, status=400)
        request.user.set_password(nouveau)
        request.user.save(update_fields=["password"])
        return Response({"ok": True})
