import { describe, it, expect } from 'vitest';
import { normaliserConfigMurs, type MursConfig } from './wallModes';
import {
  estVoieVivante,
  filtrerVoiesDuMur,
  resumeTrajet,
  voiesDuCreateur,
  panDeDepart,
  panDArrivee,
  type ClientRoute,
  type ClientRoutePan,
  type RouteHold,
} from './clientRoutes';

// ⚠️ 🔴 LE JEU D'ESSAI PORTE DOUZE PRISES, PAS QUATRE (§2 bis du plan) : un décor minimal ne
// peut exprimer aucun défaut de densité, d'ordre ni de multiplicité. Un problème de spray
// emploie dix à douze prises, quinze au grand maximum.
function douzePrises(): RouteHold[] {
  return Array.from({ length: 12 }, (_, i) => ({
    x: 0.1 + (i % 4) * 0.2,
    y: 0.9 - Math.floor(i / 4) * 0.3,
  }));
}

function pan(
  wall: string,
  position: 'gauche' | 'centre' | 'droit',
  photo: string
): ClientRoutePan {
  const prises = douzePrises();
  return {
    wall,
    position,
    photo_public_id: photo,
    start_holds: prises.slice(0, 2),
    holds: prises.slice(2, 10),
    end_holds: prises.slice(10),
  };
}

// Salle d'essai : un mur à TROIS sections (le Réta, qui ne tient pas sur une photo), un mur
// d'un seul tenant (le 40°, en mode spray), et un mur voisin du Réta (le Güllich) — c'est
// cette topologie qui rend exprimables les deux quantificateurs du §2.
function config(photos: Partial<Record<string, string>> = {}): MursConfig {
  return normaliserConfigMurs({
    walls: {
      'Güllich': {
        mode: 'normal',
        sections: [{ position: 'droit', photo_public_id: photos['Güllich|droit'] ?? 'gul-droit-1' }],
      },
      'Réta Adultes': {
        mode: 'normal',
        sections: [
          { position: 'gauche', photo_public_id: photos['Réta Adultes|gauche'] ?? 'reta-g-1' },
          { position: 'centre', photo_public_id: photos['Réta Adultes|centre'] ?? 'reta-c-1' },
          { position: 'droit', photo_public_id: photos['Réta Adultes|droit'] ?? 'reta-d-1' },
        ],
      },
      'Dévers 40°': {
        voies_ouvertes: true,
        sections: [{ position: 'centre', photo_public_id: photos['Dévers 40°|centre'] ?? 'spray-1' }],
      },
    },
  });
}

function voie(partielle: Partial<ClientRoute> & { id: string; pans: ClientRoutePan[] }): ClientRoute {
  return {
    wall: partielle.pans[0]?.wall ?? 'Dévers 40°',
    name: 'Ligne du mardi',
    created_by: 'grimpeur-1',
    creator_name: 'Léa M.',
    proposed_grade: 'bleu',
    movement_note: null,
    course_only: false,
    is_active: true,
    ...partielle,
  };
}

const voieSpray = () => voie({ id: 'v-spray', pans: [pan('Dévers 40°', 'centre', 'spray-1')] });
const voieRetaGauche = () =>
  voie({ id: 'v-reta-g', pans: [pan('Réta Adultes', 'gauche', 'reta-g-1')] });
const voieRetaDroit = () =>
  voie({ id: 'v-reta-d', pans: [pan('Réta Adultes', 'droit', 'reta-d-1')] });
// 🔴 La voie inter-murs : elle DÉMARRE sur le Güllich droit et FINIT sur le Réta gauche.
const voieInterMurs = () =>
  voie({
    id: 'v-inter',
    pans: [pan('Güllich', 'droit', 'gul-droit-1'), pan('Réta Adultes', 'gauche', 'reta-g-1')],
  });

describe('clientRoutes — appartenance et résumé du trajet', () => {
  it("fait appartenir une voie inter-murs au mur du DÉPART, jamais aux deux", () => {
    const route = voieInterMurs();
    expect(route.wall).toBe('Güllich');
    expect(panDeDepart(route)?.wall).toBe('Güllich');
    expect(panDArrivee(route)?.wall).toBe('Réta Adultes');
    // L'afficher sur les deux murs la compterait deux fois dans toute liste.
    expect(filtrerVoiesDuMur([route], config(), 'Güllich')).toHaveLength(1);
    expect(filtrerVoiesDuMur([route], config(), 'Réta Adultes')).toHaveLength(0);
  });

  it("annonce l'arrivée d'une voie inter-murs, sinon le grimpeur ne trouve pas la fin", () => {
    const resume = resumeTrajet(voieInterMurs(), config());
    expect(resume).not.toBeNull();
    expect(resume?.depart).toBe('Güllich');
    expect(resume?.arrivee).toBe('Réta Adultes gauche');
    expect(resume?.interMurs).toBe(true);
    expect(resume?.multiSections).toBe(true);
  });

  it("n'annonce ni traversée ni multi-sections sur une voie ordinaire", () => {
    const resume = resumeTrajet(voieSpray(), config());
    expect(resume?.depart).toBe('Dévers 40°');
    expect(resume?.arrivee).toBe('Dévers 40°');
    expect(resume?.interMurs).toBe(false);
    expect(resume?.multiSections).toBe(false);
  });
});

describe('clientRoutes — la péremption par la photo', () => {
  it("tient pour vivante une voie dont la photo est encore celle de sa section", () => {
    expect(estVoieVivante(voieSpray(), config())).toBe(true);
  });

  it("tient pour morte une voie dont la photo n'est plus la courante", () => {
    const apresRemiseAZero = config({ 'Dévers 40°|centre': 'spray-2' });
    expect(estVoieVivante(voieSpray(), apresRemiseAZero)).toBe(false);
    expect(filtrerVoiesDuMur([voieSpray()], apresRemiseAZero, 'Dévers 40°')).toHaveLength(0);
  });

  it("tient pour morte une voie dont la section n'a plus de photo du tout", () => {
    const sansPhoto = normaliserConfigMurs({
      walls: { 'Dévers 40°': { voies_ouvertes: true, sections: [{ position: 'centre', photo_public_id: null }] } },
    });
    expect(estVoieVivante(voieSpray(), sansPhoto)).toBe(false);
  });

  it("tient pour morte une voie dont la section a disparu du document", () => {
    expect(estVoieVivante(voieSpray(), normaliserConfigMurs({ walls: {} }))).toBe(false);
  });

  it("tient pour morte une voie sans aucun pan (document abîmé)", () => {
    expect(estVoieVivante(voie({ id: 'v-vide', pans: [] }), config())).toBe(false);
  });

  it("garde la voie périmée dans l'historique de son créateur, étiquetée morte", () => {
    // ⚠️ Les DEUX assertions du §8, pas la première seule : une voie périmée n'est jamais
    // supprimée, elle ne s'affiche plus. Son créateur doit pouvoir la retrouver.
    const apresRemiseAZero = config({ 'Dévers 40°|centre': 'spray-2' });
    const historique = voiesDuCreateur([voieSpray()], apresRemiseAZero, 'grimpeur-1');
    expect(historique).toHaveLength(1);
    expect(historique[0].vivante).toBe(false);
    expect(historique[0].route.id).toBe('v-spray');
  });

  it("ne mêle pas les voies d'un autre créateur à l'historique", () => {
    const autre = voie({ id: 'v-autre', created_by: 'grimpeur-2', pans: [pan('Dévers 40°', 'centre', 'spray-1')] });
    const historique = voiesDuCreateur([voieSpray(), autre], config(), 'grimpeur-1');
    expect(historique).toHaveLength(1);
    expect(historique[0].route.created_by).toBe('grimpeur-1');
  });
});

describe('clientRoutes — 🔴 les DEUX quantificateurs du §2', () => {
  it("sur un mur à plusieurs sections, changer la photo d'UNE section ne périme QUE ses voies", () => {
    // ⚠️ C'est l'assertion qui distingue une ancre posée sur la SECTION d'une ancre posée sur
    // le MUR — sans elle, les deux implémentations passent.
    const apres = config({ 'Réta Adultes|gauche': 'reta-g-2' });
    const voies = [voieRetaGauche(), voieRetaDroit()];
    const affichees = filtrerVoiesDuMur(voies, apres, 'Réta Adultes');
    // Taille d'abord, puis identité : une liste vide passerait la seule assertion d'identité.
    expect(affichees).toHaveLength(1);
    expect(affichees[0].id).toBe('v-reta-d');
    expect(estVoieVivante(voieRetaGauche(), apres)).toBe(false);
    expect(estVoieVivante(voieRetaDroit(), apres)).toBe(true);
  });

  it("une voie inter-murs meurt si N'IMPORTE LAQUELLE de ses sections est re-photographiée", () => {
    // 🔴 La seule assertion qui exerce les deux quantificateurs à la fois : l'appartenance se
    // décide sur le DÉPART, la validité sur TOUTES les sections. Une implémentation qui ne
    // regarde que la section propriétaire reste verte sans elle — et un jeu d'essai
    // mono-section ne peut pas l'exprimer.
    const route = voieInterMurs();
    expect(estVoieVivante(route, config())).toBe(true);

    // ① la section de DÉPART est re-photographiée : la voie meurt (cas facile).
    const departRefait = config({ 'Güllich|droit': 'gul-droit-2' });
    expect(estVoieVivante(route, departRefait)).toBe(false);

    // ② la section d'ARRIVÉE est re-photographiée, le départ est INTACT : la voie meurt
    // quand même. C'est le cas que l'implémentation naïve laisse passer.
    const arriveeRefaite = config({ 'Réta Adultes|gauche': 'reta-g-2' });
    expect(estVoieVivante(route, arriveeRefaite)).toBe(false);
    expect(filtrerVoiesDuMur([route], arriveeRefaite, 'Güllich')).toHaveLength(0);
  });

  it("laisse vivante une voie inter-murs quand une section qu'elle NE touche PAS change", () => {
    // Le symétrique : sans lui, une implémentation qui tuerait tout à chaque changement
    // passerait les deux assertions précédentes.
    const voisineRefaite = config({ 'Réta Adultes|droit': 'reta-d-2' });
    expect(estVoieVivante(voieInterMurs(), voisineRefaite)).toBe(true);
  });
});

describe('clientRoutes — filtres de la liste du mur', () => {
  it("écarte une voie désactivée par l'ouvreur, sans la supprimer de l'historique", () => {
    const retiree = voie({ id: 'v-retiree', is_active: false, pans: [pan('Dévers 40°', 'centre', 'spray-1')] });
    expect(filtrerVoiesDuMur([retiree], config(), 'Dévers 40°')).toHaveLength(0);
    expect(voiesDuCreateur([retiree], config(), 'grimpeur-1')).toHaveLength(1);
  });

  it("masque les voies de cours dans la liste publique, et les rend au moniteur qui les demande", () => {
    const cours = voie({ id: 'v-cours', course_only: true, pans: [pan('Dévers 40°', 'centre', 'spray-1')] });
    const voies = [voieSpray(), cours];
    expect(filtrerVoiesDuMur(voies, config(), 'Dévers 40°')).toHaveLength(1);
    const avecCours = filtrerVoiesDuMur(voies, config(), 'Dévers 40°', { inclureCoursSeulement: true });
    expect(avecCours).toHaveLength(2);
    expect(avecCours.map((v) => v.id)).toEqual(['v-spray', 'v-cours']);
  });

  it("affiche N voies pour N documents affichables, aucune perdue entre la requête et la liste", () => {
    // ⚠️ Affirmer la TAILLE avant le contenu (§8) : sans ça, une liste tronquée passe verte.
    const voies = [voieSpray(), voie({ id: 'v-2', pans: [pan('Dévers 40°', 'centre', 'spray-1')] })];
    const affichees = filtrerVoiesDuMur(voies, config(), 'Dévers 40°');
    expect(affichees).toHaveLength(voies.length);
    expect(new Set(affichees.map((v) => v.id)).size).toBe(voies.length);
  });
});
