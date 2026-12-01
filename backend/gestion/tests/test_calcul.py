from datetime import date
from decimal import Decimal

from django.test import SimpleTestCase

from gestion import calcul
from gestion.services import formats


class CalculTest(SimpleTestCase):
    def test_echeance_le_30_tombe_le_28_en_fevrier(self):
        self.assertEqual(calcul.echeance_du_mois(date(2027, 2, 1), 30), date(2027, 2, 28))

    def test_echeance_le_30_tombe_le_29_en_annee_bissextile(self):
        self.assertEqual(calcul.echeance_du_mois(date(2028, 2, 1), 30), date(2028, 2, 29))

    def test_echeance_normale(self):
        self.assertEqual(calcul.echeance_du_mois(date(2026, 11, 1), 30), date(2026, 11, 30))

    def test_pas_de_penalite_pendant_le_delai_de_grace(self):
        echeance = date(2026, 11, 30)
        for jour in (date(2026, 11, 29), date(2026, 11, 30), date(2026, 12, 3)):
            self.assertEqual(calcul.penalite(echeance, 3, 2000, 20000, jour), 0)

    def test_la_penalite_commence_le_lendemain_de_la_grace(self):
        echeance = date(2026, 11, 30)
        self.assertEqual(calcul.penalite(echeance, 3, 2000, 20000, date(2026, 12, 4)), 2000)
        self.assertEqual(calcul.debut_penalites(echeance, 3), date(2026, 12, 4))

    def test_sept_jours_de_retard_avec_trois_jours_de_grace(self):
        # le cas du mock-up : 7 jours de retard, 3 de grâce, 2 000 par jour -> 8 000
        echeance = date(2026, 11, 20)
        self.assertEqual(calcul.penalite(echeance, 3, 2000, 20000, date(2026, 11, 27)), 8000)

    def test_le_plafond_limite_la_penalite(self):
        echeance = date(2026, 1, 1)
        self.assertEqual(calcul.penalite(echeance, 3, 2000, 20000, date(2026, 3, 1)), 20000)

    def test_sans_plafond_la_penalite_continue_de_monter(self):
        echeance = date(2026, 1, 1)
        self.assertEqual(calcul.penalite(echeance, 0, 1000, None, date(2026, 1, 31)), 30000)

    def test_penalite_a_zero_si_le_proprietaire_n_en_fixe_pas(self):
        self.assertEqual(calcul.penalite(date(2026, 1, 1), 3, 0, None, date(2026, 6, 1)), 0)

    def test_montant_de_consommation(self):
        self.assertEqual(calcul.montant_conso(Decimal("80"), 155), 12400)
        self.assertEqual(calcul.montant_conso(Decimal("9"), 380), 3420)

    def test_montant_arrondi_au_franc_superieur_a_la_moitie(self):
        self.assertEqual(calcul.montant_conso(Decimal("0.5"), 3), 2)
        self.assertEqual(calcul.montant_conso(Decimal("89.7"), 155), 13904)

    def test_decaler_mois(self):
        self.assertEqual(calcul.decaler_mois(date(2026, 1, 1), -1), date(2025, 12, 1))
        self.assertEqual(calcul.decaler_mois(date(2026, 11, 1), 3), date(2027, 2, 1))
        self.assertEqual(calcul.decaler_mois(date(2026, 11, 1), 0), date(2026, 11, 1))


class FormatsTest(SimpleTestCase):
    def test_montants_avec_espace_insecable(self):
        self.assertEqual(formats.fcfa(107200), "107 200")

    def test_nombre_sans_decimale_inutile(self):
        self.assertEqual(formats.nombre(Decimal("80.0")), "80")
        self.assertEqual(formats.nombre(Decimal("9.5")), "9,5")
        self.assertEqual(formats.nombre(Decimal("4298.0")), "4 298")

    def test_dates_en_francais(self):
        self.assertEqual(formats.jour_mois(date(2026, 12, 4)), "4 décembre")
        self.assertEqual(formats.mois_annee(date(2026, 8, 1)), "août 2026")
