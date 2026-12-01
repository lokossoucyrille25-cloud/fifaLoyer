import { describe, expect, it } from 'vitest';
import { valeursInitialesBail, validerConditionsBail } from './bail.js';

describe('bail', () => {
  it('prépare les valeurs par défaut pour un nouveau bail', () => {
    const valeurs = valeursInitialesBail();
    expect(valeurs.loyer).toBe('');
    expect(valeurs.jour_echeance).toBe('28');
    expect(valeurs.plafond_penalite).toBe('');
  });

  it('reprend les conditions d’un bail existant', () => {
    const valeurs = valeursInitialesBail({
      loyer: 85000,
      prix_kwh: 155,
      prix_m3: 400,
      autres_charges: 5000,
      jour_echeance: 25,
      delai_grace: 3,
      penalite_par_jour: 2000,
      plafond_penalite: null,
    });
    expect(valeurs.loyer).toBe('85000');
    expect(valeurs.plafond_penalite).toBe('');
  });

  it('valide des conditions correctes avec plafond vide', () => {
    const { corps, erreurs } = validerConditionsBail(
      {
        loyer: '90 000',
        prix_kwh: '150',
        prix_m3: '400',
        autres_charges: '0',
        jour_echeance: '28',
        delai_grace: '3',
        penalite_par_jour: '1000',
        plafond_penalite: '',
      },
      { loyerObligatoire: true },
    );
    expect(erreurs).toEqual({});
    expect(corps).toEqual({
      loyer: 90000,
      prix_kwh: 150,
      prix_m3: 400,
      autres_charges: 0,
      jour_echeance: 28,
      delai_grace: 3,
      penalite_par_jour: 1000,
      plafond_penalite: null,
    });
  });

  it('rejette un loyer nul si obligatoire et un jour hors limites', () => {
    const { erreurs } = validerConditionsBail(
      {
        loyer: '0',
        prix_kwh: '150',
        prix_m3: '400',
        autres_charges: '0',
        jour_echeance: '31',
        delai_grace: '3',
        penalite_par_jour: '0',
        plafond_penalite: '',
      },
      { loyerObligatoire: true },
    );
    expect(erreurs.loyer).toBeDefined();
    expect(erreurs.jour_echeance).toBeDefined();
  });

  it('valide la caution lorsqu’elle est fournie', () => {
    const { corps, erreurs } = validerConditionsBail(
      {
        loyer: '85 000',
        caution: '170 000',
        prix_kwh: '150',
        prix_m3: '400',
        autres_charges: '0',
        jour_echeance: '28',
        delai_grace: '3',
        penalite_par_jour: '0',
        plafond_penalite: '',
      },
      { loyerObligatoire: true },
    );
    expect(erreurs).toEqual({});
    expect(corps.caution).toBe(170000);
  });
});
