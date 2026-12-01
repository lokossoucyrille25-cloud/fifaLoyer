from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class UtilisateurAdmin(UserAdmin):
    ordering = ("nom_complet",)
    list_display = ("nom_complet", "telephone", "role", "is_active")
    list_filter = ("role", "is_active")
    search_fields = ("nom_complet", "telephone")
    fieldsets = (
        (None, {"fields": ("telephone", "password")}),
        ("Profil", {"fields": ("nom_complet", "email", "role", "preferences")}),
        ("Droits", {"fields": ("is_active", "is_staff", "is_superuser")}),
    )
    add_fieldsets = (
        (None, {"classes": ("wide",), "fields": ("telephone", "nom_complet", "role", "password1", "password2")}),
    )
