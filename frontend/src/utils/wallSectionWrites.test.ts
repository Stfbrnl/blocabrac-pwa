import { describe, it, expect } from 'vitest';
import {
  construirePatchVoiesOuvertes,
  construirePatchSections,
  appliquerPhotoSection,
  ajouterSection,
  retirerSection,
} from './wallSectionWrites';
import { normaliserConfigMurs, photoCouranteDeSection, type SectionConfig } from './wallModes';
import { estVoieVivante, type ClientRoute } from './clientRoutes';

const sectionsReta = (): SectionConfig[] => [
  { position: 'gauche', photo_public_id: 'reta-g-1', photo_updated_at: '2026-12-01T10:00:00.000Z' },
  { position: 'centre', photo_public_id: 'reta-c-1', photo_updated_at: '2026-12-01T10:00:00.000Z' },
  { position: 'droit', photo_public_id: 'reta-d-1', photo_updated_at: '2026-12-01T10:00:00.000Z' },
];

describe('wallSectionWrites — 🔴 un patch ne touche QUE la configuration des murs', () => {
  it("ne porte qu'une clé `walls`, et le seul mur visé", () => {
    // 🔴 La clause du §8 rendue exécutable : si un patch de remise à zéro portait une clé
    // vers les voies, l'ancre photo ne serait pas l'ancre.
    const patchs = [
      construirePatchVoiesOuvertes('Dévers 40°', true),
      construirePatchVoiesOuvertes('Dévers 40°', false),
      construirePatchSections('Réta Adultes', sectionsReta()),
      construirePatchSections('Réta Adultes', appliquerPhotoSection(sectionsReta(), 'gauche', 'reta-g-2', 'now')),
    ];
    for (const patch of patchs) {
      expect(Object.keys(patch)).toEqual(['walls']);
      expect(Object.keys(patch.walls)).toHaveLength(1);
      const serialise = JSON.stringify(patch);
      for (const interdit of ['client_routes', 'client_route_ascents', 'classement_profiles', 'colorCounts', 'badges', 'season']) {
        expect(serialise, interdit).not.toContain(interdit);
      }
    }
  });

  it("ne décrit jamais la carte entière des murs — un autre mur ne peut pas être écrasé", () => {
    const patch = construirePatchVoiesOuvertes('Dalle', true);
    expect(patch.walls['Dalle']).toEqual({ voies_ouvertes: true });
    expect(patch.walls['Dévers 40°']).toBeUndefined();
    // Un patch de capacité ne touche pas les sections, un patch de sections ne touche pas la
    // capacité : les deux se posent par `merge: true` sans se défaire l'un l'autre.
    expect('sections' in patch.walls['Dalle']).toBe(false);
    expect('voies_ouvertes' in construirePatchSections('Dalle', []).walls['Dalle']).toBe(false);
  });

  it("🔴 n'écrit JAMAIS l'absence de blocs, ni rien qui ressemble à un mode stocké", () => {
    // Clause d'ABSENCE, et c'est tout le chantier : la présentation se dérive du nombre de
    // blocs actifs. Un champ stocké qui la décrirait pourrait être posé à tort puis oublié —
    // c'est exactement ce que l'ancien `mode: 'spray'` faisait.
    for (const patch of [
      construirePatchVoiesOuvertes('Dalle', true),
      construirePatchVoiesOuvertes('Dalle', false),
      construirePatchSections('Dalle', sectionsReta()),
    ]) {
      const serialise = JSON.stringify(patch);
      for (const interdit of ['mode', 'spray', 'presentation', 'is_active', 'boulders', 'blocs']) {
        expect(serialise, interdit).not.toContain(interdit);
      }
    }
    // ⚠️ Et le patch de capacité ne porte QUE cette clé : deux clés voudraient dire que la
    // seconde décision a été recollée à la première.
    expect(Object.keys(construirePatchVoiesOuvertes('Dalle', true).walls['Dalle'])).toEqual([
      'voies_ouvertes',
    ]);
  });
});

describe('wallSectionWrites — remise à zéro par la photo', () => {
  it("remplace la photo d'UNE section et laisse les deux autres intactes", () => {
    const apres = appliquerPhotoSection(sectionsReta(), 'gauche', 'reta-g-2', '2026-12-09T18:00:00.000Z');
    expect(apres).toHaveLength(3);
    expect(apres.map((s) => s.photo_public_id)).toEqual(['reta-g-2', 'reta-c-1', 'reta-d-1']);
    expect(apres[0].photo_updated_at).toBe('2026-12-09T18:00:00.000Z');
    expect(apres[1].photo_updated_at).toBe('2026-12-01T10:00:00.000Z');
  });

  it('crée la section si elle n’existait pas encore, et garde l’ordre gauche-droite', () => {
    const apres = appliquerPhotoSection([], 'droit', 'p-1', 'now');
    expect(apres).toEqual([{ position: 'droit', photo_public_id: 'p-1', photo_updated_at: 'now' }]);
    const deux = appliquerPhotoSection(apres, 'gauche', 'p-2', 'now');
    expect(deux.map((s) => s.position)).toEqual(['gauche', 'droit']);
  });

  it("PÉRIME les voies de la section repeinte, et SEULEMENT elles — bout à bout", () => {
    // Le bout-à-bout du chantier : poser une photo, relire la configuration comme le fait
    // l'écran, et constater quelles voies sortent de l'affichage. Aucun document de voie n'a
    // été touché entre les deux.
    const voie = (position: 'gauche' | 'centre', photo: string): ClientRoute => ({
      id: `v-${position}`,
      wall: 'Réta Adultes',
      name: 'Ligne',
      created_by: 'u',
      creator_name: 'N',
      proposed_grade: 'bleu',
      pans: [
        {
          wall: 'Réta Adultes',
          position,
          photo_public_id: photo,
          start_holds: [{ x: 0.1, y: 0.9 }],
          holds: [],
          end_holds: [{ x: 0.9, y: 0.1 }],
        },
      ],
    });
    const voieGauche = voie('gauche', 'reta-g-1');
    const voieCentre = voie('centre', 'reta-c-1');

    const avant = normaliserConfigMurs({
      walls: { 'Réta Adultes': { mode: 'normal', sections: sectionsReta() } },
    });
    expect(estVoieVivante(voieGauche, avant)).toBe(true);
    expect(estVoieVivante(voieCentre, avant)).toBe(true);

    const patch = construirePatchSections(
      'Réta Adultes',
      appliquerPhotoSection(sectionsReta(), 'gauche', 'reta-g-2', 'now')
    );
    const apres = normaliserConfigMurs(patch);
    expect(photoCouranteDeSection(apres, 'Réta Adultes', 'gauche')).toBe('reta-g-2');
    expect(estVoieVivante(voieGauche, apres)).toBe(false);
    expect(estVoieVivante(voieCentre, apres)).toBe(true);
  });
});

describe('wallSectionWrites — déclarer et retirer une section', () => {
  it('déclare une section SANS photo, état normal et intermédiaire', () => {
    const apres = ajouterSection([], 'centre');
    expect(apres).toEqual([{ position: 'centre', photo_public_id: null, photo_updated_at: null }]);
  });

  it("n'ajoute pas deux fois la même position", () => {
    const apres = ajouterSection(ajouterSection([], 'centre'), 'centre');
    expect(apres).toHaveLength(1);
  });

  it("n'écrase pas la photo d'une section déjà déclarée", () => {
    const apres = ajouterSection(sectionsReta(), 'gauche');
    expect(apres).toHaveLength(3);
    expect(apres[0].photo_public_id).toBe('reta-g-1');
  });

  it('retire une section sans toucher les autres', () => {
    const apres = retirerSection(sectionsReta(), 'centre');
    expect(apres.map((s) => s.position)).toEqual(['gauche', 'droit']);
  });

  it("retirer une section périme ses voies, puisqu'elle n'a plus de photo courante", () => {
    const patch = construirePatchSections('Réta Adultes', retirerSection(sectionsReta(), 'centre'));
    const apres = normaliserConfigMurs(patch);
    expect(photoCouranteDeSection(apres, 'Réta Adultes', 'centre')).toBeNull();
  });
});
