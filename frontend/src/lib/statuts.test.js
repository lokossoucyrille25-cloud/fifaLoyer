import { describe, expect, it } from 'vitest';
import { infoStatut, nomOperateur } from './statuts.js';

describe('statuts', () => {
  it('donne un libellé et une couleur à chaque statut de facture', () => {
    expect(infoStatut('a_payer')).toEqual({ libelle: 'À payer', ton: 'ambre' });
    expect(infoStatut('en_verification').libelle).toBe('En vérification');
    expect(infoStatut('payee').ton).toBe('vert');
    expect(infoStatut('en_retard').ton).toBe('rouge');
  });

  it('couvre les statuts de relevé', () => {
    expect(infoStatut('en_attente').libelle).toBe('À valider');
    expect(infoStatut('en_conflit').ton).toBe('rouge');
  });

  it("affiche tel quel un statut qu'on ne connaît pas", () => {
    expect(infoStatut('inconnu')).toEqual({ libelle: 'inconnu', ton: 'gris' });
  });

  it('retrouve le nom des opérateurs', () => {
    expect(nomOperateur('moov')).toBe('Moov Money');
    expect(nomOperateur('celtiis')).toBe('Celtiis Cash');
    expect(nomOperateur('especes')).toBe('Espèces');
    expect(nomOperateur('virement')).toBe('Virement bancaire');
    expect(nomOperateur('autre')).toBe('autre');
  });

  it('couvre les statuts de signalements', () => {
    expect(infoStatut('signale')).toEqual({ libelle: 'Signalé', ton: 'rouge' });
    expect(infoStatut('en_cours')).toEqual({ libelle: 'En cours', ton: 'ambre' });
    expect(infoStatut('resolu')).toEqual({ libelle: 'Résolu', ton: 'vert' });
  });
});
