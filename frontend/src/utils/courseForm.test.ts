import { describe, it, expect } from 'vitest';
import { selectionDepuisIds, contenuAEcrire, estSeanceSansContenu } from './courseForm';

describe('selectionDepuisIds', () => {
  const catalogue = [{ id: 'a', nom: 'A' }, { id: 'b', nom: 'B' }, { id: 'c', nom: 'C' }];

  it('rend les éléments désignés, dans l’ordre des identifiants', () => {
    expect(selectionDepuisIds(catalogue, ['c', 'a'])).toEqual([{ id: 'c', nom: 'C' }, { id: 'a', nom: 'A' }]);
  });

  it('écarte une référence morte sans faire échouer le reste', () => {
    expect(selectionDepuisIds(catalogue, ['a', 'disparu', 'b'])).toEqual([
      { id: 'a', nom: 'A' }, { id: 'b', nom: 'B' },
    ]);
  });

  it('rend une liste vide sur une liste absente', () => {
    expect(selectionDepuisIds(catalogue, undefined)).toEqual([]);
    expect(selectionDepuisIds(catalogue, null)).toEqual([]);
    expect(selectionDepuisIds(catalogue, [])).toEqual([]);
  });

  // ⚠️ LE DÉFAUT ③ EN UNE LIGNE : le catalogue vide est ce que `fetchCourse` recevait quand il
  // relisait l'état React capturé dans sa fermeture. La fonction, elle, ne peut rien inventer —
  // c'est l'APPELANT qui doit lui passer le catalogue chargé, et `contenuAEcrire` qui empêche
  // que le résultat vide soit écrit.
  it('sur un catalogue vide, ne peut rien rendre — d’où la seconde garde', () => {
    expect(selectionDepuisIds([], ['a', 'b'])).toEqual([]);
  });
});

describe('contenuAEcrire', () => {
  it('écrit les deux champs quand la sélection a été chargée', () => {
    expect(contenuAEcrire(true, ['e1'], ['m1'])).toEqual({ exercises: ['e1'], miniCompetitions: ['m1'] });
  });

  it('écrit un contenu vide quand il est vraiment vide et chargé', () => {
    expect(contenuAEcrire(true, [], [])).toEqual({ exercises: [], miniCompetitions: [] });
  });

  // ⚠️ La propriété qui compte : AUCUNE clé, pas une clé à `[]`. Un `[]` détruirait la valeur
  // stockée, et une séance vidée serait ensuite indiscernable d'une séance créée vide.
  it('n’écrit AUCUNE des deux clés quand la sélection n’a pas été chargée', () => {
    const resultat = contenuAEcrire(false, [], []);
    expect(Object.keys(resultat)).toEqual([]);
    expect('exercises' in resultat).toBe(false);
    expect('miniCompetitions' in resultat).toBe(false);
  });
});

describe('estSeanceSansContenu', () => {
  it('vrai seulement si les deux listes sont vides', () => {
    expect(estSeanceSansContenu([], [])).toBe(true);
    expect(estSeanceSansContenu(['e1'], [])).toBe(false);
    expect(estSeanceSansContenu([], ['m1'])).toBe(false);
    expect(estSeanceSansContenu(['e1'], ['m1'])).toBe(false);
  });
});
