import { describe, it, expect } from 'vitest';
import { registreDepuisGroupe, diffRegistre } from './courseRegistry';
import { messageDeRegistre } from './courseRegistryWrites';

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

// ── Le message annoncé après une écriture de registre (utils/courseRegistryWrites.ts).
// ⚠️ Testé ici parce qu'il sort de l'application vers un humain : tout artefact destiné à être
// LU se compose dans une fonction pure, jamais en ligne dans un composant.
describe('messageDeRegistre', () => {
  it('annonce explicitement l’absence de changement', () => {
    expect(messageDeRegistre({ participants: ['u1', 'u2'], ajoutes: [], retires: [] }))
      .toBe('Registre déjà à jour : 2 participant(s), aucun changement.');
  });

  it('nomme les deux sens quand les deux ont bougé', () => {
    expect(messageDeRegistre({ participants: ['u2', 'u3'], ajoutes: ['u3'], retires: ['u1'] }))
      .toBe('Registre resynchronisé : 2 participant(s) — 1 ajouté(s), 1 retiré(s).');
  });

  it('n’annonce que le sens qui a bougé', () => {
    expect(messageDeRegistre({ participants: ['u1', 'u2'], ajoutes: ['u2'], retires: [] }))
      .toBe('Registre resynchronisé : 2 participant(s) — 1 ajouté(s).');
    expect(messageDeRegistre({ participants: ['u1'], ajoutes: [], retires: ['u2'] }))
      .toBe('Registre resynchronisé : 1 participant(s) — 1 retiré(s).');
  });
});
