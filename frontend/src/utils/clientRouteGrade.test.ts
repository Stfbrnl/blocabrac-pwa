import { describe, it, expect } from 'vitest';
import { resumerCotations, formaterDoubleCotation, compterReussites } from './clientRouteGrade';
import { colorGrades } from '../config/gymConfig';

const ordre = colorGrades.map((c) => c.value);
const libelle = (valeur: string): string =>
  colorGrades.find((c) => c.value === valeur)?.label ?? valeur;

describe('clientRouteGrade — le consensus de la communauté', () => {
  it("ne compte que les avis RÉELLEMENT exprimés, jamais les ascensions muettes", () => {
    // ⚠️ Un consensus annonce son dénominateur : compter le silence d'un grimpeur comme un
    // avis gonflerait le nombre affiché sans que rien ne le signale.
    const resume = resumerCotations(
      [
        { proposed_grade: 'bleu' },
        { proposed_grade: null },
        {},
        { proposed_grade: '' },
        { proposed_grade: 'bleu' },
      ],
      ordre
    );
    expect(resume.nombreAvis).toBe(2);
    expect(resume.detail).toEqual({ bleu: 2 });
    expect(resume.majoritaires).toEqual(['bleu']);
  });

  it('rend un consensus vide quand personne ne s’est prononcé', () => {
    const resume = resumerCotations([{ proposed_grade: null }, {}], ordre);
    expect(resume.nombreAvis).toBe(0);
    expect(resume.majoritaires).toEqual([]);
    expect(resume.detail).toEqual({});
  });

  it('rend la couleur la plus proposée', () => {
    const resume = resumerCotations(
      [
        { proposed_grade: 'bleu' },
        { proposed_grade: 'bleu' },
        { proposed_grade: 'bleu' },
        { proposed_grade: 'violet' },
        { proposed_grade: 'rouge' },
      ],
      ordre
    );
    expect(resume.nombreAvis).toBe(5);
    expect(resume.majoritaires).toEqual(['bleu']);
    expect(resume.detail).toEqual({ bleu: 3, violet: 1, rouge: 1 });
  });

  it("ne tranche PAS une égalité parfaite, et la rend dans l'ordre des couleurs de la salle", () => {
    // L'égalité est l'état normal, pas un cas limite (même doctrine que les ex æquo des
    // classements). Les deux couleurs sont rendues, du plus facile au plus dur.
    const resume = resumerCotations(
      [{ proposed_grade: 'rouge' }, { proposed_grade: 'bleu' }],
      ordre
    );
    expect(resume.majoritaires).toEqual(['bleu', 'rouge']);
  });

  it("garde un avis portant une couleur hors vocabulaire, en le rangeant en fin", () => {
    // Le masquer perdrait un avis en silence — et c'est exactement ce qu'un champ de texte
    // libre avait produit en production sur `boulders.difficulty` (« noire », « Rouge »).
    const resume = resumerCotations(
      [{ proposed_grade: 'Rouge' }, { proposed_grade: 'bleu' }],
      ordre
    );
    expect(resume.nombreAvis).toBe(2);
    expect(resume.majoritaires).toEqual(['bleu', 'Rouge']);
  });
});

describe('clientRouteGrade — les deux cotations, étiquetées, sans arbitrage', () => {
  it("affiche la seule cotation du créateur quand personne n'a encore donné son avis", () => {
    const texte = formaterDoubleCotation(
      { creatorName: 'Léa M.', creatorGrade: 'rose', consensus: resumerCotations([], ordre) },
      libelle
    );
    expect(texte).toBe('proposée par Léa M. : Rose (7B+-8A)');
  });

  it("affiche LES DEUX quand elles divergent, sans moyenne et sans trancher", () => {
    const consensus = resumerCotations(
      Array.from({ length: 10 }, () => ({ proposed_grade: 'bleu' })),
      ordre
    );
    const texte = formaterDoubleCotation(
      { creatorName: 'Léa M.', creatorGrade: 'rose', consensus },
      libelle
    );
    // Les deux parts sont présentes, chacune étiquetée, et le nombre d'avis est annoncé.
    expect(texte).toContain('proposée par Léa M. : Rose (7B+-8A)');
    expect(texte).toContain('10 avis : Bleu (4C-5A+)');
    // Aucune moyenne, aucune cotation « officielle » : rien ne prétend arbitrer.
    expect(texte).not.toMatch(/moyenne|officielle|réelle/i);
  });

  it('accorde le singulier sur un avis unique', () => {
    const consensus = resumerCotations([{ proposed_grade: 'noir' }], ordre);
    const texte = formaterDoubleCotation(
      { creatorName: 'Sam', creatorGrade: 'noir', consensus },
      libelle
    );
    expect(texte).toContain('1 avis :');
    expect(texte).not.toContain('1 avis s');
  });

  it("joint les couleurs d'une égalité par « ou », jamais par une moyenne", () => {
    const consensus = resumerCotations(
      [{ proposed_grade: 'violet' }, { proposed_grade: 'bleu' }],
      ordre
    );
    const texte = formaterDoubleCotation(
      { creatorName: 'Sam', creatorGrade: 'bleu', consensus },
      libelle
    );
    expect(texte).toContain('2 avis : Bleu (4C-5A+) ou Violet (5B-5C+)');
  });
});

describe('clientRouteGrade — les répétitions', () => {
  it('ne compte que les réussites déclarées', () => {
    expect(
      compterReussites([{ success: true }, { success: false }, {}, { success: true }])
    ).toBe(2);
    expect(compterReussites([])).toBe(0);
  });
});
