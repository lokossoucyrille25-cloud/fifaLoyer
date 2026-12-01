"""Calculs purs (sans base de données) : montants, échéances, pénalités."""
import calendar
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal


def montant_conso(consommation, prix):
    brut = Decimal(consommation) * Decimal(prix)
    return int(brut.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def echeance_du_mois(mois, jour):
    # un bail avec échéance le 30 tombe le 28 ou 29 en février
    dernier_jour = calendar.monthrange(mois.year, mois.month)[1]
    return date(mois.year, mois.month, min(jour, dernier_jour))


def jours_de_retard(echeance, aujourdhui):
    return max(0, (aujourdhui - echeance).days)


def jours_de_penalite(echeance, grace, aujourdhui):
    return max(0, (aujourdhui - echeance).days - grace)


def dernier_jour_sans_penalite(echeance, grace):
    return echeance + timedelta(days=grace)


def debut_penalites(echeance, grace):
    return echeance + timedelta(days=grace + 1)


def penalite(echeance, grace, par_jour, plafond, aujourdhui):
    montant = jours_de_penalite(echeance, grace, aujourdhui) * par_jour
    if plafond is not None:
        montant = min(montant, plafond)
    return montant


def decaler_mois(mois, n):
    """Premier jour du mois situé n mois avant (n < 0) ou après (n > 0)."""
    total = mois.year * 12 + (mois.month - 1) + n
    return date(total // 12, total % 12 + 1, 1)
