import uuid

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q
from django.utils import timezone

from . import calcul


class Logement(models.Model):
    proprietaire = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="logements"
    )
    code = models.CharField(max_length=10)
    nom = models.CharField(max_length=80)
    nom_court = models.CharField(max_length=40, blank=True)
    ville = models.CharField(max_length=80, blank=True)
    # index des compteurs à l'arrivée du premier locataire
    index_initial_elec = models.DecimalField(max_digits=10, decimal_places=1, default=0)
    index_initial_eau = models.DecimalField(max_digits=10, decimal_places=1, default=0)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(fields=["proprietaire", "code"], name="code_logement_unique")
        ]

    def __str__(self):
        return self.nom

    @property
    def court(self):
        return self.nom_court or self.nom

    def index_initial(self, type_releve):
        return self.index_initial_elec if type_releve == Releve.ELEC else self.index_initial_eau


class Bail(models.Model):
    logement = models.ForeignKey(Logement, on_delete=models.CASCADE, related_name="baux")
    locataire = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="baux"
    )
    loyer = models.PositiveIntegerField()
    prix_kwh = models.PositiveIntegerField(default=0)
    prix_m3 = models.PositiveIntegerField(default=0)
    autres_charges = models.PositiveIntegerField(default=0)
    jour_echeance = models.PositiveSmallIntegerField(
        default=30, validators=[MinValueValidator(1), MaxValueValidator(31)]
    )
    delai_grace = models.PositiveSmallIntegerField(default=3)
    penalite_par_jour = models.PositiveIntegerField(default=0)
    # vide = pas de plafond
    plafond_penalite = models.PositiveIntegerField(null=True, blank=True)
    caution = models.PositiveIntegerField(default=0)
    caution_retenue = models.PositiveIntegerField(default=0)
    motif_retenue = models.TextField(blank=True)
    date_debut = models.DateField(default=timezone.localdate)
    date_fin = models.DateField(null=True, blank=True)
    actif = models.BooleanField(default=True)

    class Meta:
        ordering = ["logement__code"]
        constraints = [
            models.UniqueConstraint(
                fields=["logement"], condition=Q(actif=True), name="un_bail_actif_par_logement"
            )
        ]

    def __str__(self):
        return f"{self.locataire.nom_complet} - {self.logement.court}"

    def prix_unitaire(self, type_releve):
        return self.prix_kwh if type_releve == Releve.ELEC else self.prix_m3

    @property
    def caution_a_restituer(self):
        return max(0, self.caution - self.caution_retenue)

    @property
    def complement_caution_du(self):
        return max(0, self.caution_retenue - self.caution)


class Releve(models.Model):
    ELEC = "elec"
    EAU = "eau"
    TYPES = [(ELEC, "Électricité"), (EAU, "Eau")]

    EN_ATTENTE = "en_attente"
    VALIDE = "valide"
    REFUSE = "refuse"
    EN_CONFLIT = "en_conflit"
    REMPLACE = "remplace"
    STATUTS = [
        (EN_ATTENTE, "À valider"),
        (VALIDE, "Validé"),
        (REFUSE, "Refusé"),
        (EN_CONFLIT, "En conflit"),
        (REMPLACE, "Remplacé"),
    ]

    DEJA_VALIDE = "deja_valide"
    INDEX_INFERIEUR = "index_inferieur"

    bail = models.ForeignKey(Bail, on_delete=models.CASCADE, related_name="releves")
    type = models.CharField(max_length=5, choices=TYPES)
    mois = models.DateField()
    ancien_index = models.DecimalField(max_digits=10, decimal_places=1)
    nouvel_index = models.DecimalField(max_digits=10, decimal_places=1)
    photo = models.ImageField(upload_to="releves/%Y/%m/")
    statut = models.CharField(max_length=12, choices=STATUTS, default=EN_ATTENTE)
    raison_conflit = models.CharField(max_length=20, blank=True)
    # identifiant généré sur le téléphone : évite les doublons si l'envoi est rejoué
    client_uuid = models.UUIDField(unique=True, default=uuid.uuid4)
    saisi_le = models.DateTimeField(default=timezone.now)
    recu_le = models.DateTimeField(auto_now_add=True)
    note_locataire = models.TextField(blank=True)
    note_proprio = models.TextField(blank=True)
    prix_unitaire = models.PositiveIntegerField(null=True, blank=True)
    montant = models.PositiveIntegerField(null=True, blank=True)
    valide_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-saisi_le"]
        indexes = [models.Index(fields=["bail", "type", "mois", "statut"])]

    def __str__(self):
        return f"{self.get_type_display()} {self.mois:%m/%Y} - {self.bail}"

    @property
    def consommation(self):
        return self.nouvel_index - self.ancien_index

    @property
    def unite(self):
        return "kWh" if self.type == self.ELEC else "m³"


class Facture(models.Model):
    A_PAYER = "a_payer"
    EN_VERIFICATION = "en_verification"
    PAYEE = "payee"
    EN_RETARD = "en_retard"  # jamais stocké : calculé à l'affichage
    STATUTS = [(A_PAYER, "À payer"), (EN_VERIFICATION, "En vérification"), (PAYEE, "Payée")]

    bail = models.ForeignKey(Bail, on_delete=models.CASCADE, related_name="factures")
    mois = models.DateField()
    numero = models.CharField(max_length=30)
    loyer = models.PositiveIntegerField(default=0)
    electricite = models.PositiveIntegerField(default=0)
    eau = models.PositiveIntegerField(default=0)
    autres = models.PositiveIntegerField(default=0)
    charges_communes = models.PositiveIntegerField(default=0)
    penalite = models.PositiveIntegerField(default=0)
    conso_elec = models.DecimalField(max_digits=10, decimal_places=1, default=0)
    conso_eau = models.DecimalField(max_digits=10, decimal_places=1, default=0)
    date_echeance = models.DateField()
    statut = models.CharField(max_length=16, choices=STATUTS, default=A_PAYER)
    publiee = models.BooleanField(default=False)
    publiee_le = models.DateTimeField(null=True, blank=True)
    payee_le = models.DateTimeField(null=True, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-mois"]
        constraints = [
            models.UniqueConstraint(fields=["bail", "mois"], name="une_facture_par_bail_et_mois")
        ]

    def __str__(self):
        return f"{self.numero} ({self.bail.locataire.nom_complet})"

    @property
    def base(self):
        return self.loyer + self.electricite + self.eau + self.autres + self.charges_communes

    def penalite_actuelle(self, aujourdhui=None):
        # tant que la facture n'est pas réglée, la pénalité suit le calendrier
        if self.statut != self.A_PAYER:
            return self.penalite
        aujourdhui = aujourdhui or timezone.localdate()
        b = self.bail
        return calcul.penalite(
            self.date_echeance, b.delai_grace, b.penalite_par_jour, b.plafond_penalite, aujourdhui
        )

    def total(self, aujourdhui=None):
        return self.base + self.penalite_actuelle(aujourdhui)

    def jours_de_retard(self, aujourdhui=None):
        if self.statut == self.PAYEE:
            return 0
        return calcul.jours_de_retard(self.date_echeance, aujourdhui or timezone.localdate())

    def statut_affiche(self, aujourdhui=None):
        if self.statut == self.A_PAYER and self.jours_de_retard(aujourdhui) > 0:
            return self.EN_RETARD
        return self.statut


class Paiement(models.Model):
    MTN = "mtn"
    MOOV = "moov"
    CELTIIS = "celtiis"
    ESPECES = "especes"
    VIREMENT = "virement"
    OPERATEURS_MOBILE = [(MTN, "MTN MoMo"), (MOOV, "Moov Money"), (CELTIIS, "Celtiis Cash")]
    OPERATEURS = OPERATEURS_MOBILE + [(ESPECES, "Espèces"), (VIREMENT, "Virement bancaire")]

    MODE_DIRECT = "direct"
    MODE_OPERATEUR = "operateur"
    MODE_HORS_LIGNE = "hors_ligne"
    MODES = [
        (MODE_DIRECT, "Transfert direct"),
        (MODE_OPERATEUR, "Agrégateur"),
        (MODE_HORS_LIGNE, "Règlement hors application"),
    ]

    INITIE = "initie"  # demande de PIN envoyée, en attente de la capture
    PREUVE_SOUMISE = "preuve_soumise"
    CONFIRME = "confirme"
    ECHOUE = "echoue"
    ANNULE = "annule"
    STATUTS = [
        (INITIE, "Initié"),
        (PREUVE_SOUMISE, "Preuve envoyée"),
        (CONFIRME, "Confirmé"),
        (ECHOUE, "Échoué"),
        (ANNULE, "Annulé"),
    ]
    ACTIFS = [INITIE, PREUVE_SOUMISE, CONFIRME]

    PS_EN_ATTENTE = "en_attente"
    PS_CONFIRME = "confirme"
    PS_ECHOUE = "echoue"
    PS_ECART = "ecart"  # le prestataire annonce un autre montant que celui attendu
    STATUTS_PRESTATAIRE = [
        (PS_EN_ATTENTE, "En attente"),
        (PS_CONFIRME, "Confirmé"),
        (PS_ECHOUE, "Échoué"),
        (PS_ECART, "Montant différent"),
    ]

    facture = models.ForeignKey(Facture, on_delete=models.CASCADE, related_name="paiements")
    mode = models.CharField(max_length=10, choices=MODES, default=MODE_DIRECT)
    operateur = models.CharField(max_length=10, choices=OPERATEURS)
    numero_mobile = models.CharField(max_length=15)
    numero_destinataire = models.CharField(max_length=15, blank=True)
    montant = models.PositiveIntegerField()
    reference = models.CharField(max_length=20, unique=True)
    statut = models.CharField(max_length=15, choices=STATUTS, default=INITIE)
    prestataire_statut = models.CharField(
        max_length=10, choices=STATUTS_PRESTATAIRE, default=PS_EN_ATTENTE
    )
    prestataire_reference = models.CharField(max_length=60, blank=True)
    prestataire_recu_le = models.DateTimeField(null=True, blank=True)
    demande_envoyee_le = models.DateTimeField(default=timezone.now)
    preuve = models.ImageField(upload_to="preuves/%Y/%m/", null=True, blank=True)
    preuve_envoyee_le = models.DateTimeField(null=True, blank=True)
    motif_refus = models.TextField(blank=True)
    note = models.TextField(blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)
    valide_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-cree_le"]
        constraints = [
            # une facture ne se paie qu'une fois, en totalité
            models.UniqueConstraint(
                fields=["facture"],
                condition=Q(statut__in=["initie", "preuve_soumise", "confirme"]),
                name="un_paiement_actif_par_facture",
            )
        ]

    def __str__(self):
        return self.reference

    @property
    def demande_expiree(self):
        if self.mode == self.MODE_DIRECT:
            return False
        if self.statut != self.INITIE or self.prestataire_statut != self.PS_EN_ATTENTE:
            return False
        ecoule = (timezone.now() - self.demande_envoyee_le).total_seconds()
        return ecoule > settings.DUREE_DEMANDE_PIN


class Notification(models.Model):
    destinataire = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications"
    )
    type = models.CharField(max_length=20)
    titre = models.CharField(max_length=120)
    message = models.TextField()
    lien = models.CharField(max_length=120, blank=True)
    # sert à ne pas envoyer deux fois le même rappel automatique
    cle = models.CharField(max_length=80, blank=True, default="")
    lue = models.BooleanField(default=False)
    cree_le = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-cree_le", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["destinataire", "cle"], condition=~Q(cle=""), name="notification_cle_unique"
            )
        ]

    def __str__(self):
        return f"{self.titre} -> {self.destinataire}"


class Relance(models.Model):
    AMICAL = "amical"
    RETARD = "retard"
    DERNIER_AVIS = "dernier_avis"
    MODELES = [(AMICAL, "Rappel amical"), (RETARD, "Retard"), (DERNIER_AVIS, "Dernier avis")]

    facture = models.ForeignKey(Facture, on_delete=models.CASCADE, related_name="relances")
    modele = models.CharField(max_length=15, choices=MODELES)
    message = models.TextField()
    envoyee_par = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-cree_le"]


class EtatDesLieux(models.Model):
    ENTREE = "entree"
    SORTIE = "sortie"
    TYPES = [(ENTREE, "Entrée"), (SORTIE, "Sortie")]

    bail = models.ForeignKey(Bail, on_delete=models.CASCADE, related_name="etats_des_lieux")
    type = models.CharField(max_length=10, choices=TYPES)
    date = models.DateField(default=timezone.localdate)
    observations = models.TextField(blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["date", "id"]
        constraints = [
            models.UniqueConstraint(fields=["bail", "type"], name="un_etat_des_lieux_par_type_et_bail")
        ]

    def __str__(self):
        return f"État des lieux ({self.get_type_display()}) - {self.bail}"


class PhotoEtatDesLieux(models.Model):
    etat = models.ForeignKey(EtatDesLieux, on_delete=models.CASCADE, related_name="photos")
    image = models.ImageField(upload_to="etats_lieux/%Y/%m/")
    legende = models.CharField(max_length=120, blank=True)
    cree_le = models.DateTimeField(auto_now_add=True)


class Incident(models.Model):
    PLOMBERIE = "plomberie"
    ELECTRICITE = "electricite"
    SERRURERIE = "serrurerie"
    AUTRE = "autre"
    CATEGORIES = [
        (PLOMBERIE, "Plomberie / Eau"),
        (ELECTRICITE, "Électricité"),
        (SERRURERIE, "Serrurerie / Bâtiment"),
        (AUTRE, "Autre"),
    ]

    SIGNALE = "signale"
    EN_COURS = "en_cours"
    RESOLU = "resolu"
    STATUTS = [
        (SIGNALE, "Signalé"),
        (EN_COURS, "En cours"),
        (RESOLU, "Résolu"),
    ]

    bail = models.ForeignKey(Bail, on_delete=models.CASCADE, related_name="incidents")
    signale_par = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="incidents"
    )
    categorie = models.CharField(max_length=20, choices=CATEGORIES, default=AUTRE)
    titre = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    photo = models.ImageField(upload_to="incidents/%Y/%m/", null=True, blank=True)
    statut = models.CharField(max_length=15, choices=STATUTS, default=SIGNALE)
    note_proprio = models.TextField(blank=True)
    cout_reparation = models.PositiveIntegerField(default=0)
    cree_le = models.DateTimeField(auto_now_add=True)
    resolu_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-cree_le"]

    def __str__(self):
        return f"{self.titre} ({self.bail})"


class ChargeCommune(models.Model):
    EGALE = "egale"
    LOYER = "loyer"
    REPARTITIONS = [
        (EGALE, "À parts égales"),
        (LOYER, "Proportionnelle au loyer"),
    ]

    proprietaire = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="charges_communes"
    )
    mois = models.DateField()
    libelle = models.CharField(max_length=120)
    montant_total = models.PositiveIntegerField()
    repartition = models.CharField(max_length=10, choices=REPARTITIONS, default=EGALE)
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-mois", "-cree_le"]

    def __str__(self):
        return f"{self.libelle} ({self.mois:%m/%Y})"


class PartChargeCommune(models.Model):
    charge = models.ForeignKey(ChargeCommune, on_delete=models.CASCADE, related_name="parts")
    bail = models.ForeignKey(Bail, on_delete=models.CASCADE, related_name="parts_charges_communes")
    montant = models.PositiveIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["charge", "bail"], name="une_part_par_charge_et_bail")
        ]


class AbonnementPush(models.Model):
    utilisateur = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="abonnements_push"
    )
    endpoint = models.URLField(max_length=500, unique=True)
    p256dh = models.CharField(max_length=255)
    auth = models.CharField(max_length=255)
    cree_le = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Push {self.utilisateur}"
