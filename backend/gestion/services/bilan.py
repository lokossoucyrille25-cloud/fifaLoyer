import csv
from datetime import date
from io import StringIO

from django.db.models import Q

from ..models import Bail, Facture, Incident, Logement, Paiement
from . import formats

MOIS_COURTS = [
    "", "Jan", "Fév", "Mar", "Avr", "Mai", "Juin",
    "Juil", "Août", "Sep", "Oct", "Nov", "Déc",
]


def bilan_annuel(proprietaire, annee):
    total_logements = Logement.objects.filter(proprietaire=proprietaire).count()
    logements_occupes = (
        Bail.objects.filter(logement__proprietaire=proprietaire, actif=True)
        .values("logement_id")
        .distinct()
        .count()
    )
    taux_occupation = round((logements_occupes / total_logements) * 100) if total_logements else 0

    factures = list(
        Facture.objects.filter(bail__logement__proprietaire=proprietaire, mois__year=annee)
        .select_related("bail__logement")
    )
    incidents = list(
        Incident.objects.filter(bail__logement__proprietaire=proprietaire).filter(
            Q(resolu_le__year=annee) | Q(resolu_le__isnull=True, cree_le__year=annee)
        )
    )

    mois_data = []
    for m in range(1, 13):
        f_mois = [f for f in factures if f.mois.month == m]
        attendu = sum(f.total() for f in f_mois if f.publiee or f.statut == Facture.PAYEE)
        encaisse = sum(f.total() for f in f_mois if f.statut == Facture.PAYEE)
        impaye = max(0, attendu - encaisse)
        depenses = sum(
            inc.cout_reparation
            for inc in incidents
            if (inc.resolu_le.month if inc.resolu_le else inc.cree_le.month) == m
        )
        mois_data.append(
            {
                "mois": f"{annee}-{m:02d}",
                "numero": m,
                "libelle": MOIS_COURTS[m],
                "attendu": attendu,
                "encaisse": encaisse,
                "impaye": impaye,
                "depenses": depenses,
                "net": encaisse - depenses,
            }
        )

    total_attendu = sum(item["attendu"] for item in mois_data)
    total_encaisse = sum(item["encaisse"] for item in mois_data)
    total_impaye = sum(item["impaye"] for item in mois_data)
    total_depenses = sum(item["depenses"] for item in mois_data)

    return {
        "annee": annee,
        "total_logements": total_logements,
        "logements_occupes": logements_occupes,
        "taux_occupation": taux_occupation,
        "total_attendu": total_attendu,
        "total_encaisse": total_encaisse,
        "total_impaye": total_impaye,
        "total_depenses": total_depenses,
        "revenu_net": total_encaisse - total_depenses,
        "nb_quittances": sum(1 for f in factures if f.statut == Facture.PAYEE),
        "mois": mois_data,
    }


def export_csv(proprietaire, annee=None):
    qs = (
        Facture.objects.filter(bail__logement__proprietaire=proprietaire)
        .filter(Q(publiee=True) | Q(statut=Facture.PAYEE))
        .select_related("bail__logement", "bail__locataire")
        .prefetch_related("paiements")
        .order_by("-mois", "bail__logement__code")
    )
    if annee is not None:
        qs = qs.filter(mois__year=annee)

    tampon = StringIO()
    ecrivain = csv.writer(tampon, delimiter=";")
    ecrivain.writerow(
        [
            "Période",
            "Numéro",
            "Logement",
            "Locataire",
            "Loyer (FCFA)",
            "Électricité (FCFA)",
            "Eau (FCFA)",
            "Autres charges (FCFA)",
            "Charges communes (FCFA)",
            "Pénalité (FCFA)",
            "Total (FCFA)",
            "Statut",
            "Payée le",
            "Moyen de paiement",
            "Référence paiement",
        ]
    )

    for facture in qs:
        paiement_confirme = next(
            (p for p in facture.paiements.all() if p.statut == Paiement.CONFIRME), None
        )
        statut_affiche = facture.statut_affiche()
        statut_lib = (
            "En retard" if statut_affiche == Facture.EN_RETARD else facture.get_statut_display()
        )
        ecrivain.writerow(
            [
                formats.mois_annee(facture.mois).capitalize(),
                facture.numero,
                facture.bail.logement.nom,
                facture.bail.locataire.nom_complet,
                facture.loyer,
                facture.electricite,
                facture.eau,
                facture.autres,
                facture.charges_communes,
                facture.penalite_actuelle(),
                facture.total(),
                statut_lib,
                formats.jour_mois_annee(facture.payee_le.date()) if facture.payee_le else "",
                paiement_confirme.get_operateur_display() if paiement_confirme else "",
                paiement_confirme.reference if paiement_confirme else "",
            ]
        )
    return tampon.getvalue().encode("utf-8-sig")
