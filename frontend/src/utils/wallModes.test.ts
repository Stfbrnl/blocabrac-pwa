import { describe, it, expect } from 'vitest';
import {
  SECTION_POSITIONS,
  VOIES_OUVERTES_DEFAUT,
  estPositionValide,
  sectionKey,
  nomSection,
  libelleSection,
  normaliserConfigMurs,
  voiesOuvertesSurLeMur,
  presentationDuMur,
  estUnPan,
  sectionsDuMur,
  photoCouranteDeSection,
  sectionsPretes,
  raisonTracageImpossible,
  mursAVoiesOuvertes,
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
        voies_ouvertes: false,
        sections: [
          { position: 'droit', photo_public_id: 'photo-reta-droit-1' },
          { position: 'gauche', photo_public_id: 'photo-reta-gauche-1' },
          { position: 'centre', photo_public_id: 'photo-reta-centre-1' },
        ],
      },
      'Dévers 40°': {
        voies_ouvertes: true,
        sections: [{ position: 'centre', photo_public_id: 'photo-40-1' }],
      },
      // ⚠️ Le Güllich a ses voies OUVERTES et garde ses blocs : c'est le cas que l'ancien
      // modèle rendait impossible, et celui qui doit exister dans le jeu de données — sinon
      // aucun test ne peut exprimer le défaut qu'on vient de corriger.
      'Güllich': {
        voies_ouvertes: true,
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
      walls: { Dalle: { voies_ouvertes: false, sections: [{ position: 'centre', photo_public_id: '' }] } },
    });
    expect(photoCouranteDeSection(config, 'Dalle', 'centre')).toBeNull();
  });

  it("n'ouvre les voies que sur la valeur `true`, et un mur absent garde le défaut fermé", () => {
    // ⚠️ Les quatre formes qu'un script ou une saisie pourraient laisser là : aucune n'ouvre
    // les voies. Une conversion en booléen en aurait ouvert trois.
    const config = normaliserConfigMurs({
      walls: {
        Dalle: { voies_ouvertes: 'oui', sections: [] },
        'Dévers 15°': { voies_ouvertes: 1, sections: [] },
        'Dévers 30°': { voies_ouvertes: {}, sections: [] },
        Güllich: { voies_ouvertes: true, sections: [] },
      },
    });
    expect(voiesOuvertesSurLeMur(config, 'Dalle')).toBe(false);
    expect(voiesOuvertesSurLeMur(config, 'Dévers 15°')).toBe(false);
    expect(voiesOuvertesSurLeMur(config, 'Dévers 30°')).toBe(false);
    expect(voiesOuvertesSurLeMur(config, 'Güllich')).toBe(true);
    expect(voiesOuvertesSurLeMur(config, 'Mur jamais déclaré')).toBe(VOIES_OUVERTES_DEFAUT);
    expect(VOIES_OUVERTES_DEFAUT).toBe(false);
  });

  it("ne garde AUCUNE trace d'un ancien champ `mode` relu depuis la base", () => {
    // ⚠️ Clause d'ABSENCE : le document de production n'existe pas encore, mais si un `mode`
    // réapparaissait un jour (script, reprise de sauvegarde), il ne doit rien gouverner.
    const config = normaliserConfigMurs({
      walls: { 'Dévers 40°': { mode: 'spray', sections: [] } },
    });
    expect(voiesOuvertesSurLeMur(config, 'Dévers 40°')).toBe(false);
    expect(config.walls['Dévers 40°']).not.toHaveProperty('mode');
    expect(Object.keys(config.walls['Dévers 40°']).sort()).toEqual(['sections', 'voies_ouvertes']);
  });
});

// 🔴 LES QUATRE CLAUSES DU §4 DE docs/plans/2026-12-09-CN-plan-voies-activables-par-mur.md.
//
// Ce qui se joue ici : la présentation d'un mur est-elle DÉRIVÉE du nombre de blocs actifs, ou
// STOCKÉE dans sa configuration ? Les deux implémentations donnent le même résultat sur les
// deux premiers cas. Seul le troisième les sépare.
describe('wallModes — la présentation est dérivée, jamais stockée', () => {
  // ⚠️ Fabrique, pas une constante partagée.
  const salle = () =>
    normaliserConfigMurs({
      walls: {
        'Güllich': { voies_ouvertes: true, sections: [{ position: 'centre', photo_public_id: 'p' }] },
        'Dévers 40°': { voies_ouvertes: true, sections: [{ position: 'centre', photo_public_id: 'q' }] },
        'Grande Face': { voies_ouvertes: false, sections: [] },
      },
    });

  it('① un mur à voies ouvertes qui porte des blocs présente ses BLOCS (le cas Güllich)', () => {
    // 22 blocs actifs, mesurés en production le 09/12/2026.
    expect(presentationDuMur(salle(), 'Güllich', 22)).toBe('blocs');
    // ⚠️ Et il reste proposé au traçage : la capacité ne dépend pas de la présentation.
    expect(voiesOuvertesSurLeMur(salle(), 'Güllich')).toBe(true);
    expect(estUnPan(salle(), 'Güllich', 22)).toBe(false);
  });

  it('② un mur à voies ouvertes sans aucun bloc actif présente les VOIES (le cas 40° visé)', () => {
    expect(presentationDuMur(salle(), 'Dévers 40°', 0)).toBe('voies');
    expect(estUnPan(salle(), 'Dévers 40°', 0)).toBe(true);
  });

  it('🔴 ③ un bloc réactivé fait repasser le mur en présentation de BLOCS, à configuration INCHANGÉE', () => {
    // C'est l'assertion qui distingue une présentation dérivée d'un mode stocké : avec un
    // champ stocké, les deux appels rendraient 'voies'. Et c'est la classe des blocs fantômes
    // de la grotte — un mur qui continue de renvoyer vers les voies en cachant des blocs vivants.
    const config = salle();
    expect(presentationDuMur(config, 'Dévers 40°', 0)).toBe('voies');
    expect(presentationDuMur(config, 'Dévers 40°', 1)).toBe('blocs');
    // ⚠️ La configuration n'a pas bougé : la même, lue deux fois, et toujours à voies ouvertes.
    expect(config).toEqual(salle());
    expect(voiesOuvertesSurLeMur(config, 'Dévers 40°')).toBe(true);
  });

  it("④ un mur sans voies ouvertes présente ses blocs QUOI QU'IL ARRIVE, même sans aucun bloc", () => {
    // ⚠️ Clause d'ABSENCE, et c'est l'état de six murs sur sept : la garantie du « sans rien
    // casser ». Un mur normal et vide affiche une liste vide, exactement comme avant — on ne
    // le détourne jamais vers un écran de voies qu'il n'a pas ouvertes.
    const config = salle();
    expect(presentationDuMur(config, 'Grande Face', 14)).toBe('blocs');
    expect(presentationDuMur(config, 'Grande Face', 0)).toBe('blocs');
    expect(estUnPan(config, 'Grande Face', 0)).toBe(false);
    // Et un mur totalement absent du document se comporte de même.
    expect(presentationDuMur(config, 'Mur jamais déclaré', 0)).toBe('blocs');
  });

  it('⑤ la présentation ne dépend QUE de la capacité et du compte — les quatre combinaisons', () => {
    // ⚠️ La table entière plutôt qu'un cas : une implémentation qui inverserait une branche
    // passerait trois cas sur quatre.
    const config = salle();
    expect(presentationDuMur(config, 'Güllich', 0)).toBe('voies');
    expect(presentationDuMur(config, 'Güllich', 1)).toBe('blocs');
    expect(presentationDuMur(config, 'Grande Face', 0)).toBe('blocs');
    expect(presentationDuMur(config, 'Grande Face', 1)).toBe('blocs');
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

  it("liste les murs à voies ouvertes dans l'ordre du circuit, pas dans celui du document", () => {
    const circuit = ['Grotte Adultes', 'Güllich', 'Dévers 40°', 'Dalle'];
    // ⚠️ Le Güllich en fait partie BIEN QU'IL PORTE DES BLOCS : la liste des murs où l'on peut
    // tracer ne dépend que de la capacité, jamais de la présentation. C'est cette assertion
    // qui rougit si quelqu'un y réintroduit une condition sur les blocs.
    expect(mursAVoiesOuvertes(configTroisSections(), circuit)).toEqual(['Güllich', 'Dévers 40°']);
    expect(mursAVoiesOuvertes(CONFIG_MURS_VIDE, circuit)).toEqual([]);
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
