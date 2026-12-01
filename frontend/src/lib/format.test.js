import { describe, expect, it } from 'vitest';
import {
  afficherTel, decalerMois, depuis, estimation, fcfa, initiales, jourMois, joursRestants,
  lienWhatsapp, moisCourantIso, nombre, nomMois, normaliserTel, variation,
} from './format.js';

// les milliers sont séparés par une espace insécable : on compare avec une espace normale
const simple = (texte) => texte.replace(/\s/g, ' ');

describe('montants', () => {
  it('sépare les milliers des FCFA', () => {
    expect(simple(fcfa(107200))).toBe('107 200');
    expect(simple(fcfa(950))).toBe('950');
  });

  it('arrondit et ignore les valeurs vides', () => {
    expect(simple(fcfa(1234.6))).toBe('1 235');
    expect(fcfa(null)).toBe('0');
    expect(fcfa(undefined)).toBe('0');
  });

  it('écrit les index avec une virgule', () => {
    expect(nombre(80)).toBe('80');
    expect(nombre(9.5)).toBe('9,5');
    expect(simple(nombre(4298))).toBe('4 298');
    expect(simple(nombre(1781.64))).toBe('1 781,6');
  });
});

describe('dates', () => {
  it('lit une date AAAA-MM-JJ sans décalage de fuseau', () => {
    expect(jourMois('2026-11-30')).toBe('30 novembre');
    expect(nomMois('2026-01-01')).toBe('janvier');
  });

  it('compte les jours restants avant une échéance', () => {
    const aujourdhui = new Date(2026, 10, 29, 15, 30);
    expect(joursRestants('2026-11-30', aujourdhui)).toBe(1);
    expect(joursRestants('2026-11-29', aujourdhui)).toBe(0);
    expect(joursRestants('2026-11-27', aujourdhui)).toBe(-2);
  });

  it("dit depuis quand, en mots simples", () => {
    const maintenant = new Date(2026, 10, 29, 12);
    expect(depuis(new Date(2026, 10, 29, 8), maintenant)).toBe("aujourd'hui");
    expect(depuis(new Date(2026, 10, 28, 23), maintenant)).toBe('hier');
    expect(depuis(new Date(2026, 10, 26, 9), maintenant)).toBe('il y a 3 jours');
    expect(depuis(new Date(2026, 10, 1, 9), maintenant)).toBe('le 1 novembre');
  });

  it('donne le premier jour du mois courant', () => {
    expect(moisCourantIso(new Date(2026, 10, 29))).toBe('2026-11-01');
  });

  it("passe d'un mois à l'autre, d'une année à l'autre", () => {
    expect(decalerMois('2026-01-01', -1)).toBe('2025-12-01');
    expect(decalerMois('2026-11-01', 2)).toBe('2027-01-01');
    expect(decalerMois('2026-11-01', 0)).toBe('2026-11-01');
  });
});

describe('estimation de la consommation', () => {
  it('ne garde pas les erreurs de virgule flottante', () => {
    // 4231,6 - 4218 vaut 13.599999999999909 en JavaScript
    expect(estimation(4218, 4231.6, 140)).toEqual({ conso: 13.6, montant: 1904 });
  });

  it('reste négative quand le nouvel index est plus bas', () => {
    expect(estimation(100, 90, 140).conso).toBe(-10);
  });
});

describe('variation', () => {
  it('compare au mois précédent', () => {
    expect(variation(12400, 13900)).toBe(-11);
    expect(variation(15000, 10000)).toBe(50);
  });

  it("renvoie null s'il n'y a rien à comparer", () => {
    expect(variation(500, 0)).toBeNull();
  });
});

describe('numéros de téléphone', () => {
  it.each([
    ['01 97 12 34 56', '0197123456'],
    ['+229 01 97 12 34 56', '0197123456'],
    ['00229 0197123456', '0197123456'],
    ['97123456', '0197123456'],
    ['+229 01 92 16 04', '01921604'],
  ])('normalise %s', (saisi, attendu) => {
    expect(normaliserTel(saisi)).toBe(attendu);
  });

  it('affiche par groupes de deux chiffres', () => {
    expect(afficherTel('0197123456')).toBe('01 97 12 34 56');
  });

  it('prépare le lien WhatsApp avec le message encodé', () => {
    const lien = lienWhatsapp('2290197123456', "Bonjour, c'est Mariam & fils");
    expect(lien.startsWith('https://wa.me/2290197123456?text=')).toBe(true);
    expect(decodeURIComponent(lien.split('text=')[1])).toBe("Bonjour, c'est Mariam & fils");
    expect(lien).not.toContain('&fils');
  });
});

describe('initiales', () => {
  it('prend les deux premiers mots', () => {
    expect(initiales('Mariam Adjovi Koffi')).toBe('MA');
    expect(initiales('serge')).toBe('S');
    expect(initiales('')).toBe('');
  });
});
