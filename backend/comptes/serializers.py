from rest_framework import serializers

from . import telephone as tel
from .models import User, comptes_paiement_par_defaut, preferences_par_defaut


class ConnexionSerializer(serializers.Serializer):
    telephone = serializers.CharField()
    mot_de_passe = serializers.CharField(write_only=True)

    def validate_telephone(self, valeur):
        return tel.normaliser(valeur)


class CreationCompteSerializer(serializers.Serializer):
    """Validation partagée pour l'inscription propriétaire et l'ajout d'un locataire."""

    nom_complet = serializers.CharField(max_length=120)
    telephone = serializers.CharField()
    email = serializers.EmailField(required=False, allow_blank=True, default="")
    mot_de_passe = serializers.CharField(
        write_only=True,
        min_length=6,
        error_messages={"min_length": "Le mot de passe doit avoir au moins 6 caractères."},
    )

    def validate_nom_complet(self, valeur):
        nom = valeur.strip()
        if len(nom) < 2:
            raise serializers.ValidationError("Saisissez le nom complet.")
        return nom

    def validate_telephone(self, valeur):
        numero = tel.normaliser_10(valeur)
        if len(numero) != 10:
            raise serializers.ValidationError("Saisissez un numéro valide à 10 chiffres (ex : 01 97 00 00 00).")
        if User.objects.filter(telephone=numero).exists():
            raise serializers.ValidationError("Un compte existe déjà avec ce numéro de téléphone.")
        return numero

    def validate_email(self, valeur):
        return (valeur or "").strip()

    def creer_utilisateur(self, role, cree_par=None):
        donnees = self.validated_data
        return User.objects.create_user(
            donnees["telephone"],
            donnees["mot_de_passe"],
            nom_complet=donnees["nom_complet"],
            email=donnees.get("email", ""),
            role=role,
            cree_par=cree_par,
        )


class UtilisateurSerializer(serializers.ModelSerializer):
    telephone_affiche = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "nom_complet", "telephone", "telephone_affiche", "email", "role",
            "preferences", "comptes_paiement",
        ]
        read_only_fields = ["id", "telephone", "role"]

    def get_telephone_affiche(self, utilisateur):
        return tel.afficher(utilisateur.telephone)

    def validate_preferences(self, valeur):
        # on ne garde que les clés connues, avec des booléens
        modele = preferences_par_defaut()
        return {cle: bool(valeur.get(cle, defaut)) for cle, defaut in modele.items()}

    def validate_comptes_paiement(self, valeur):
        if not isinstance(valeur, dict):
            raise serializers.ValidationError("Format des numéros invalide.")
        defaut = comptes_paiement_par_defaut()
        sortie = {}
        noms = {"mtn": "MTN MoMo", "moov": "Moov Money", "celtiis": "Celtiis Cash"}
        for op, libelle in noms.items():
            brut = str(valeur.get(op, defaut.get(op, "")) or "").strip()
            if not brut:
                sortie[op] = ""
                continue
            numero = tel.normaliser_10(brut)
            if len(numero) != 10:
                raise serializers.ValidationError(
                    f"Le numéro {libelle} doit comporter 10 chiffres complets (ex : 01 97 00 00 00)."
                )
            sortie[op] = numero
        return sortie
