import { describe, it, expect } from 'vitest';
import { registreDepuisGroupe, diffRegistre } from './courseRegistry';

describe('registreDepuisGroupe', () => {
  it('reprend l’effectif du groupe dans son ordre', () => {
    expect(registreDepuisGroupe(['u1', 'u2', 'u3'])).toEqual(['u1', 'u2', 'u3']);
  });

  it('dédoublonne', () => {
    expect(registreDepuisGroupe(['u1', 'u2', 'u1'])).toEqual(['u1', 'u2']);
  });

  it('rend une liste vide sur un groupe sans élève ou sans champ', () => {
    expect(registreDepuisGroupe([])).toEqual([]);
    expect(registreDepuisGroupe(undefined)).toEqual([]);
    expect(registreDepuisGroupe(null)).toEqual([]);
  });
});

describe('diffRegistre', () => {
  it('nomme les deux sens du changement', () => {
    expect(diffRegistre(['u1', 'u2'], ['u2', 'u3'])).toEqual({ ajoutes: ['u3'], retires: ['u1'] });
  });

  // ⚠️ Un geste sans effet doit pouvoir le DIRE : c'est ce que l'écran annonce après l'écriture.
  it('rend deux listes vides quand rien ne change', () => {
    expect(diffRegistre(['u1', 'u2'], ['u1', 'u2'])).toEqual({ ajoutes: [], retires: [] });
  });

  it('un registre jusque-là vide se remplit intégralement', () => {
    expect(diffRegistre([], ['u1', 'u2'])).toEqual({ ajoutes: ['u1', 'u2'], retires: [] });
  });
});
