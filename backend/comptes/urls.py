from django.urls import path

from .views import ChangerMotDePasseView, ConnexionView, InscriptionView, RafraichirJetonView

urlpatterns = [
    path("auth/connexion/", ConnexionView.as_view()),
    path("auth/inscription/", InscriptionView.as_view()),
    path("auth/rafraichir/", RafraichirJetonView.as_view()),
    path("auth/mot-de-passe/", ChangerMotDePasseView.as_view()),
]
