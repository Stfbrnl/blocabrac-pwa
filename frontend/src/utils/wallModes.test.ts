import { describe, it, expect } from 'vitest';
import {
  SECTION_POSITIONS,
  WALL_MODE_DEFAUT,
  estPositionValide,
  sectionKey,
  nomSection,
  libelleSection,
  normaliserConfigMurs,
  modeDuMur,
  sectionsDuMur,
  photoCouranteDeSection,
  sectionsPretes,
  raisonTracageImpossible,
  mursEnModeSpray,
  positionsDisponibles,
  toutesSectionsPretes,
  CONFIG_MURS_VIDE,
} from './wallModes';

// ⚠️ Fabriques, jamais une constante partagée : un test qui mute un fixture de module rend
// les suivants incapables d'échouer (le décor devient un autre test).
const configTroisSections = () =>
  normaliserConfigMurs({
    walls: {
      'Réta Adultes': {
        mode: 'normal',
        sections: [
          { position: 'droit', photo_public_id: 'photo-reta-droit-1' },
          { position: 'gauche', photo_public_id: 'photo-reta-gauche-1' },
          { position: 'centre', photo_public_id: 'photo-reta-centre-1' },
        ],
      },
      'Dévers 40°': {
        mode: 'spray',
        sections: [{ position: 'centre', photo_public_id: 'photo-40-1' }],
      },
      'Güllich': {
        mode: 'normal',
        sections: [{ position: 'droit', photo_public_id: null }],
      },
    },
  });

describe('wallModes — vocabulaire et identité des sections', () => {
  it('le vocabulaire des positions est clos et ordonné de gauche à droite', () => {
    // ⚠️ Taille d'abord : un vocabulaire amputé passerait vert en ne vérifiant que ce qui reste.
    expect(SECTION_POSITIONS).toHaveLength(3);
    expect([...SECTION_POSITIONS]).toEqual(['gauche', 'centre', 'droit']);
  });

  it('refuse une position hors vocabulaire', () => {
    expect(estPositionValide('gauche')).toBe(true);
    expect(estPositionValide('milieu')).toBe(false);
    expect(estPositionValide('Gauche')).toBe(false);
    expect(estPositionValide(undefined)).toBe(false);
  });

  it("dérive l'identité d'une section du mur et de sa position", () => {
    expect(sectionKey('Güllich', 'gauche')).toBe('Güllich|gauche');
    expect(sectionKey('Güllich', 'gauche')).toBe(sectionKey('Güllich', 'gauche'));
    expect(sectionKey('Güllich', 'gauche')).not.toBe(sectionKey('Güllich', 'droit'));
  });

  it("nomme une section comme on en parle dans la salle", () => {
    expect(nomSection('Réta Adultes', 'centre')).toBe('Réta Adultes centre');
  });

  it("n'annonce la position que si le mur a plusieurs sections", () => {
    const config = configTroisSections();
    expect(libelleSection(config, 'Réta Adultes', 'centre')).toBe('Réta Adultes centre');
    // Mur d'un seul tenant : « Dévers 40° centre » est du bruit, personne ne dit ça.
    expect(libelleSection(config, 'Dévers 40°', 'centre')).toBe('Dévers 40°');
  });
});

describe('wallModes — lecture défensive du document', () => {
  it("rend une configuration vide sur une donnée absente ou d'une autre forme", () => {
    expect(normaliserConfigMurs(undefined)).toEqual(CONFIG_MURS_VIDE);
    expect(normaliserConfigMurs(null)).toEqual(CONFIG_MURS_VIDE);
    expect(normaliserConfigMurs('spray')).toEqual(CONFIG_MURS_VIDE);
    expect(normaliserConfigMurs({ walls: 'tout' })).toEqual(CONFIG_MURS_VIDE);
  });

  it('range les sections de gauche à droite, quel que soit leur ordre stocké', () => {
    const sections = sectionsDuMur(configTroisSections(), 'Réta Adultes');
    expect(sections).toHaveLength(3);
    expect(sections.map((s) => s.position)).toEqual(['gauche', 'centre', 'droit']);
  });

  it('écarte une position inconnue et une position en double', () => {
    const config = normaliserConfigMurs({
      walls: {
        Dalle: {
          mode: 'normal',
          sections: [
            { position: 'gauche', photo_public_id: 'a' },
            { position: 'milieu', photo_public_id: 'b' },
            { position: 'gauche', photo_public_id: 'c' },
          ],
        },
      },
    });
    const sections = sectionsDuMur(config, 'Dalle');
    // Une section en double par position rendrait `sectionKey` ambiguë : elle se perd ici.
    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({ position: 'gauche', photo_public_id: 'a' });
  });

  it("traite une chaîne vide de photo comme une absence de photo", () => {
    const config = normaliserConfigMurs({
      walls: { Dalle: { mode: 'normal', sections: [{ position: 'centre', photo_public_id: '' }] } },
    });
    expect(photoCouranteDeSection(config, 'Dalle', 'centre')).toBeNull();
  });

  it("ramène un mode inconnu au défaut, et un mur absent du document garde le défaut", () => {
    const config = normaliserConfigMurs({
      walls: { Dalle: { mode: 'panoramique', sections: [] } },
    });
    expect(modeDuMur(config, 'Dalle')).toBe(WALL_MODE_DEFAUT);
    expect(modeDuMur(config, 'Mur jamais déclaré')).toBe(WALL_MODE_DEFAUT);
    expect(WALL_MODE_DEFAUT).toBe('normal');
  });
});

describe('wallModes — photo courante et disponibilité', () => {
  it("rend la photo courante d'une section, et null pour une section sans photo", () => {
    const config = configTroisSections();
    // ⚠️ LES TROIS POSITIONS, pas seulement la première : interrogée sur une seule, cette
    // assertion reste verte face à une implémentation qui ignorerait la position et rendrait
    // la photo du premier pan du mur — c'est-à-dire face à une ancre posée sur le MUR. Trouvé
    // en cassant volontairement `photoCouranteDeSection` : la casse ne rougissait pas ici.
    expect(photoCouranteDeSection(config, 'Réta Adultes', 'gauche')).toBe('photo-reta-gauche-1');
    expect(photoCouranteDeSection(config, 'Réta Adultes', 'centre')).toBe('photo-reta-centre-1');
    expect(photoCouranteDeSection(config, 'Réta Adultes', 'droit')).toBe('photo-reta-droit-1');
    expect(photoCouranteDeSection(config, 'Güllich', 'droit')).toBeNull();
    expect(photoCouranteDeSection(config, 'Güllich', 'gauche')).toBeNull();
    expect(photoCouranteDeSection(config, 'Mur inconnu', 'centre')).toBeNull();
  });

  it('ne retient comme prêtes que les sections photographiées', () => {
    const config = configTroisSections();
    expect(sectionsPretes(config, 'Réta Adultes')).toHaveLength(3);
    expect(sectionsPretes(config, 'Güllich')).toHaveLength(0);
  });

  it("dit POURQUOI on ne peut pas tracer, et se taît quand on peut", () => {
    const config = configTroisSections();
    expect(raisonTracageImpossible(config, 'Réta Adultes')).toBeNull();
    expect(raisonTracageImpossible(config, 'Güllich')).toContain('photo de référence');
    expect(raisonTracageImpossible(config, 'Mur jamais déclaré')).toContain('Aucune section');
  });

  it("liste les murs en mode spray dans l'ordre du circuit, pas dans celui du document", () => {
    const circuit = ['Grotte Adultes', 'Güllich', 'Dévers 40°', 'Dalle'];
    expect(mursEnModeSpray(configTroisSections(), circuit)).toEqual(['Dévers 40°']);
    expect(mursEnModeSpray(CONFIG_MURS_VIDE, circuit)).toEqual([]);
  });

  it('propose les positions encore libres', () => {
    const config = configTroisSections();
    expect(positionsDisponibles(config, 'Réta Adultes')).toEqual([]);
    expect(positionsDisponibles(config, 'Dévers 40°')).toEqual(['gauche', 'droit']);
    expect(positionsDisponibles(config, 'Mur neuf')).toEqual(['gauche', 'centre', 'droit']);
  });

  it('énumère toutes les sections prêtes de la salle, circuit puis gauche-droite', () => {
    const circuit = ['Güllich', 'Réta Adultes', 'Dévers 40°'];
    const sections = toutesSectionsPretes(configTroisSections(), circuit);
    // Taille d'abord : le Güllich n'a pas de photo, il ne doit rien apporter.
    expect(sections).toHaveLength(4);
    expect(sections.map((s) => `${s.wall}|${s.position}`)).toEqual([
      'Réta Adultes|gauche',
      'Réta Adultes|centre',
      'Réta Adultes|droit',
      'Dévers 40°|centre',
    ]);
  });
});
