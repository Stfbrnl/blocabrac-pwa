import { describe, it, expect } from 'vitest';
import {
  NOM_VOIE_MAX,
  NOTE_VOIE_MAX,
  NOTE_ASCENSION_MAX,
  PRISES_PAR_PAN_MAX,
  PANS_PAR_VOIE_MAX,
  validerVoie,
  construireVoie,
  ascensionDocId,
  validerAscension,
  construireAscension,
  type SaisieVoie,
  type SaisieAscension,
} from './clientRouteWrites';
import type { ClientRoutePan } from './clientRoutes';
import { colorGrades } from '../config/gymConfig';

const couleurs = colorGrades.map((c) => c.value);

function panValide(wall = 'Dévers 40°', position: 'gauche' | 'centre' | 'droit' = 'centre'): ClientRoutePan {
  const prises = Array.from({ length: 12 }, (_, i) => ({ x: 0.05 + i * 0.07, y: 0.9 - i * 0.06 }));
  return {
    wall,
    position,
    photo_public_id: 'spray-1',
    start_holds: prises.slice(0, 2),
    holds: prises.slice(2, 10),
    end_holds: prises.slice(10),
  };
}

function saisieValide(surcharge: Partial<SaisieVoie> = {}): SaisieVoie {
  return {
    name: 'La traversée du mardi',
    proposed_grade: 'bleu',
    movement_note: 'Crochet de talon sur la grosse prise bleue.',
    course_only: false,
    pans: [panValide()],
    ...surcharge,
  };
}

describe('clientRouteWrites — contrôle de saisie d’une voie', () => {
  it('accepte une saisie complète', () => {
    expect(validerVoie(saisieValide(), couleurs)).toEqual({ ok: true, erreurs: [] });
  });

  it('exige un nom', () => {
    const verdict = validerVoie(saisieValide({ name: '   ' }), couleurs);
    expect(verdict.ok).toBe(false);
    expect(verdict.erreurs.join(' ')).toContain('nom');
  });

  it('refuse un nom au-delà du plafond, le même que celui des règles', () => {
    const verdict = validerVoie(saisieValide({ name: 'x'.repeat(NOM_VOIE_MAX + 1) }), couleurs);
    expect(verdict.ok).toBe(false);
    expect(validerVoie(saisieValide({ name: 'x'.repeat(NOM_VOIE_MAX) }), couleurs).ok).toBe(true);
  });

  it('refuse une note de mouvement au-delà du plafond', () => {
    expect(validerVoie(saisieValide({ movement_note: 'n'.repeat(NOTE_VOIE_MAX) }), couleurs).ok).toBe(true);
    expect(validerVoie(saisieValide({ movement_note: 'n'.repeat(NOTE_VOIE_MAX + 1) }), couleurs).ok).toBe(false);
  });

  it('REFUSE une cotation hors des couleurs de la salle, sans la normaliser', () => {
    // Même doctrine qu'une `difficulty` hors de `colorGrades` : explicite ou refus. La
    // production porte déjà sept blocs à « noire » / « Rouge » — et ce champ-ci est écrit par
    // les clients, donc à l'échelle de la salle.
    for (const faux of ['noire', 'Rouge', 'mystere', '', '7a']) {
      const verdict = validerVoie(saisieValide({ proposed_grade: faux }), couleurs);
      expect(verdict.ok, `cotation refusée : ${faux}`).toBe(false);
      expect(verdict.erreurs.join(' ')).toContain('cotation');
    }
  });

  it('accepte les huit couleurs canoniques, et seulement elles', () => {
    expect(couleurs).toHaveLength(8);
    for (const couleur of couleurs) {
      expect(validerVoie(saisieValide({ proposed_grade: couleur }), couleurs).ok, couleur).toBe(true);
    }
  });

  it("accepte UN SEUL départ et UNE SEULE arrivée — les seuils de l'ouvreur ne se recopient pas", () => {
    // ⚠️ Le formulaire d'ouvreur exige au moins 2 départs et 2 arrivées. Un départ une main
    // ou une arrivée une main sont légitimes sur une voie client : le seuil 1 est délibéré.
    const pan = panValide();
    const uneMain: ClientRoutePan = {
      ...pan,
      start_holds: [pan.start_holds[0]],
      end_holds: [pan.end_holds[0]],
    };
    expect(validerVoie(saisieValide({ pans: [uneMain] }), couleurs).ok).toBe(true);
  });

  it('exige au moins un départ et au moins une arrivée', () => {
    const pan = panValide();
    const sansDepart = validerVoie(
      saisieValide({ pans: [{ ...pan, start_holds: [] }] }),
      couleurs
    );
    expect(sansDepart.ok).toBe(false);
    expect(sansDepart.erreurs.join(' ')).toContain('départ');

    const sansArrivee = validerVoie(saisieValide({ pans: [{ ...pan, end_holds: [] }] }), couleurs);
    expect(sansArrivee.ok).toBe(false);
    expect(sansArrivee.erreurs.join(' ')).toContain('arrivée');
  });

  it("compte le départ et l'arrivée sur TOUTE la voie, pas sur chaque pan", () => {
    // Une voie inter-murs démarre sur un pan et finit sur l'autre : exiger un départ sur
    // chaque pan rendrait la traversée impossible à saisir.
    const depart = panValide('Güllich', 'droit');
    const arrivee = panValide('Réta Adultes', 'gauche');
    const voie = saisieValide({
      pans: [
        { ...depart, end_holds: [] },
        { ...arrivee, start_holds: [] },
      ],
    });
    expect(validerVoie(voie, couleurs).ok).toBe(true);
  });

  it('exige au moins un pan', () => {
    const verdict = validerVoie(saisieValide({ pans: [] }), couleurs);
    expect(verdict.ok).toBe(false);
    expect(verdict.erreurs.join(' ')).toContain('prises');
  });

  it('refuse plus de pans que le plafond', () => {
    const trop = Array.from({ length: PANS_PAR_VOIE_MAX + 1 }, () => panValide());
    expect(validerVoie(saisieValide({ pans: trop }), couleurs).ok).toBe(false);
  });

  it('refuse plus de prises par pan que le plafond, et accepte le plafond exact', () => {
    const faire = (n: number): ClientRoutePan => {
      const prises = Array.from({ length: n }, (_, i) => ({ x: (i % 10) / 10, y: (i % 7) / 7 }));
      return { ...panValide(), start_holds: prises.slice(0, 1), holds: prises.slice(1, n - 1), end_holds: prises.slice(n - 1) };
    };
    expect(validerVoie(saisieValide({ pans: [faire(PRISES_PAR_PAN_MAX)] }), couleurs).ok).toBe(true);
    expect(validerVoie(saisieValide({ pans: [faire(PRISES_PAR_PAN_MAX + 1)] }), couleurs).ok).toBe(false);
  });

  it('refuse une prise hors de la photo', () => {
    const pan = panValide();
    const dehors: ClientRoutePan = { ...pan, holds: [...pan.holds, { x: 1.4, y: 0.5 }] };
    const verdict = validerVoie(saisieValide({ pans: [dehors] }), couleurs);
    expect(verdict.ok).toBe(false);
    expect(verdict.erreurs.join(' ')).toContain('hors de la photo');
  });

  it("refuse un pan sans photo de référence", () => {
    const sansPhoto: ClientRoutePan = { ...panValide(), photo_public_id: '' };
    expect(validerVoie(saisieValide({ pans: [sansPhoto] }), couleurs).ok).toBe(false);
  });
});

describe('clientRouteWrites — composition du document de voie', () => {
  it('compose un document complet, sans aucun undefined', () => {
    const doc = construireVoie({
      uid: 'grimpeur-1',
      creatorName: 'Léa M.',
      saisie: saisieValide(),
    });
    expect(doc).toEqual({
      wall: 'Dévers 40°',
      name: 'La traversée du mardi',
      created_by: 'grimpeur-1',
      creator_name: 'Léa M.',
      proposed_grade: 'bleu',
      movement_note: 'Crochet de talon sur la grosse prise bleue.',
      course_only: false,
      is_active: true,
      pans: saisieValide().pans,
    });
    // ⚠️ Firestore refuse `undefined` dans un setDoc : l'échec surgirait au pied du mur.
    expect(Object.values(doc).some((v) => v === undefined)).toBe(false);
  });

  it("rend `null` — jamais une chaîne vide — pour une note non remplie", () => {
    // `null` veut dire « absent » et laisse le repli faire son travail ; `''` prétend porter
    // une valeur. C'est la chaîne vide qui avait causé le défaut d'origine des inscriptions.
    const doc = construireVoie({
      uid: 'u',
      creatorName: 'N',
      saisie: saisieValide({ movement_note: '   ' }),
    });
    expect(doc.movement_note).toBeNull();
  });

  it('prend pour propriétaire le mur du pan de DÉPART, pas celui qu’affichait l’écran', () => {
    const doc = construireVoie({
      uid: 'u',
      creatorName: 'N',
      saisie: saisieValide({
        pans: [panValide('Güllich', 'droit'), panValide('Réta Adultes', 'gauche')],
      }),
    });
    expect(doc.wall).toBe('Güllich');
  });

  it('élague les espaces du nom et force le drapeau de cours en booléen', () => {
    const doc = construireVoie({
      uid: 'u',
      creatorName: 'N',
      saisie: saisieValide({ name: '  Ligne du soir  ', course_only: true }),
    });
    expect(doc.name).toBe('Ligne du soir');
    expect(doc.course_only).toBe(true);
    expect(doc.is_active).toBe(true);
  });

  it("🔴 NE COMPOSE AUCUN CHAMP DE POINTS, ni de score, ni de couleur consommée par un barème", () => {
    // §1 du plan : aucune voie client ne rapporte de points. La clause structurelle complète
    // (aucun chemin d'écriture n'atteint classement_profiles/colorCounts/badges/saison) vit
    // dans test/contrats/voiesClients.test.ts, qui lit les sources.
    const doc = construireVoie({ uid: 'u', creatorName: 'N', saisie: saisieValide() });
    const clefs = Object.keys(doc).join(' ');
    for (const interdit of ['points', 'score', 'colorCounts', 'season', 'badge', 'level']) {
      expect(clefs.toLowerCase(), interdit).not.toContain(interdit.toLowerCase());
    }
  });
});

describe('clientRouteWrites — ascension du grimpeur', () => {
  it("construit un identifiant déterministe, un par grimpeur et par voie", () => {
    expect(ascensionDocId('uid-1', 'route-9')).toBe('uid-1_route-9');
    expect(ascensionDocId('uid-1', 'route-9')).toBe(ascensionDocId('uid-1', 'route-9'));
    expect(ascensionDocId('uid-2', 'route-9')).not.toBe(ascensionDocId('uid-1', 'route-9'));
  });

  const ascension = (surcharge: Partial<SaisieAscension> = {}): SaisieAscension => ({
    success: true,
    attempts: 3,
    proposed_grade: 'violet',
    note: 'Dur pour la taille.',
    ...surcharge,
  });

  it('accepte une réussite chiffrée', () => {
    expect(validerAscension(ascension(), couleurs)).toEqual({ ok: true, erreurs: [] });
  });

  it("exige un nombre d'essais sur une réussite, et pas sur un échec", () => {
    expect(validerAscension(ascension({ attempts: null }), couleurs).ok).toBe(false);
    expect(validerAscension(ascension({ success: false, attempts: null }), couleurs).ok).toBe(true);
  });

  it("refuse un nombre d'essais nul, négatif ou fractionnaire", () => {
    expect(validerAscension(ascension({ attempts: 0 }), couleurs).ok).toBe(false);
    expect(validerAscension(ascension({ attempts: -2 }), couleurs).ok).toBe(false);
    expect(validerAscension(ascension({ attempts: 1.5 }), couleurs).ok).toBe(false);
    expect(validerAscension(ascension({ attempts: 1 }), couleurs).ok).toBe(true);
  });

  it('accepte une ascension sans cotation proposée, et refuse une cotation inconnue', () => {
    expect(validerAscension(ascension({ proposed_grade: null }), couleurs).ok).toBe(true);
    expect(validerAscension(ascension({ proposed_grade: 'noire' }), couleurs).ok).toBe(false);
  });

  it('refuse une note au-delà du plafond', () => {
    expect(validerAscension(ascension({ note: 'x'.repeat(NOTE_ASCENSION_MAX) }), couleurs).ok).toBe(true);
    expect(validerAscension(ascension({ note: 'x'.repeat(NOTE_ASCENSION_MAX + 1) }), couleurs).ok).toBe(false);
  });

  it("compose un document de faits bruts, sans aucun point", () => {
    const doc = construireAscension('uid-1', 'route-9', ascension());
    expect(doc).toEqual({
      user_id: 'uid-1',
      route_id: 'route-9',
      success: true,
      attempts: 3,
      proposed_grade: 'violet',
      note: 'Dur pour la taille.',
    });
    expect(Object.keys(doc).join(' ').toLowerCase()).not.toContain('point');
  });

  it("rend `null` pour chaque champ facultatif non rempli, jamais undefined", () => {
    const doc = construireAscension('uid-1', 'route-9', {
      success: false,
      attempts: null,
      proposed_grade: null,
      note: '  ',
    });
    expect(doc.attempts).toBeNull();
    expect(doc.proposed_grade).toBeNull();
    expect(doc.note).toBeNull();
    expect(Object.values(doc).some((v) => v === undefined)).toBe(false);
  });
});
