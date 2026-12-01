from django.contrib import admin

from .models import (
    AbonnementPush,
    Bail,
    ChargeCommune,
    EtatDesLieux,
    Facture,
    Incident,
    Logement,
    Notification,
    Paiement,
    PartChargeCommune,
    PhotoEtatDesLieux,
    Relance,
    Releve,
)


@admin.register(Logement)
class LogementAdmin(admin.ModelAdmin):
    list_display = ("nom", "code", "ville", "proprietaire")
    search_fields = ("nom", "code")


@admin.register(Bail)
class BailAdmin(admin.ModelAdmin):
    list_display = ("locataire", "logement", "loyer", "prix_kwh", "prix_m3", "jour_echeance", "actif")
    list_filter = ("actif",)
    search_fields = ("locataire__nom_complet", "logement__nom")


@admin.register(Releve)
class ReleveAdmin(admin.ModelAdmin):
    list_display = ("bail", "type", "mois", "nouvel_index", "statut", "saisi_le")
    list_filter = ("statut", "type")


@admin.register(Facture)
class FactureAdmin(admin.ModelAdmin):
    list_display = ("numero", "bail", "mois", "statut", "publiee")
    list_filter = ("statut", "publiee")


@admin.register(Paiement)
class PaiementAdmin(admin.ModelAdmin):
    list_display = ("reference", "facture", "montant", "operateur", "statut", "prestataire_statut")
    list_filter = ("statut", "prestataire_statut", "operateur")


admin.site.register(Notification)
admin.site.register(Relance)
admin.site.register(EtatDesLieux)
admin.site.register(PhotoEtatDesLieux)
admin.site.register(Incident)
admin.site.register(ChargeCommune)
admin.site.register(PartChargeCommune)
admin.site.register(AbonnementPush)
