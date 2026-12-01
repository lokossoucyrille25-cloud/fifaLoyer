from django.urls import include, path
from rest_framework.routers import SimpleRouter

from . import views

routeur = SimpleRouter()
routeur.register("releves", views.ReleveViewSet, basename="releve")
routeur.register("factures", views.FactureViewSet, basename="facture")
routeur.register("paiements", views.PaiementViewSet, basename="paiement")
routeur.register("notifications", views.NotificationViewSet, basename="notification")
routeur.register("incidents", views.IncidentViewSet, basename="incident")
routeur.register("proprio/baux", views.BailProprioViewSet, basename="bail-proprio")
routeur.register("proprio/locataires", views.LocataireProprioViewSet, basename="locataire-proprio")
routeur.register("proprio/logements", views.LogementProprioViewSet, basename="logement-proprio")
routeur.register("proprio/charges-communes", views.ChargeCommuneViewSet, basename="charge-commune-proprio")

urlpatterns = [
    path("moi/", views.MoiView.as_view()),
    path("bail/", views.BailLocataireView.as_view()),
    path("bail/contrat/", views.BailContratLocataireView.as_view()),
    path("bail/etats-lieux/", views.BailEtatsLieuxLocataireView.as_view()),
    path("charges/", views.ChargesView.as_view()),
    path("notifications/push/", views.PushView.as_view()),
    path("etats-lieux/photos/<int:pk>/", views.PhotoEtatDesLieuxView.as_view()),
    path("proprio/tableau/", views.TableauProprioView.as_view()),
    path("proprio/bilan/", views.BilanProprioView.as_view()),
    path("proprio/export/", views.ExportProprioView.as_view()),
    path("sante/", views.SanteView.as_view()),
    path("cron/taches/", views.CronTachesView.as_view()),
    path("paiements/webhook/", views.WebhookPaiementView.as_view()),
    path("dev/paiements/<int:pk>/valider-pin/", views.ValiderPinDemoView.as_view()),
    path("", include(routeur.urls)),
]
