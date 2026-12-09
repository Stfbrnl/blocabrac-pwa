import { describe, it, expect } from 'vitest';
import {
  RAYON_RELATIF,
  LARGEUR_IMAGE_STOCKEE,
  QUALITE_IMAGE_STOCKEE,
  rayonMarqueur,
  epaisseurTrace,
} from './holdMarkers';

describe('holdMarkers — le rayon est relatif, comme les positions', () => {
  it("rend EXACTEMENT 15 px à 800 px de large, la valeur historique", () => {
    // ⚠️ À la résolution d'avant, rien ne change : les annotations déjà cuites en base
    // restent cohérentes avec elles-mêmes, et il n'y a rien à migrer.
    expect(rayonMarqueur(800)).toBe(15);
  });

  it("GRANDIT avec la largeur de l'image — c'est le défaut mécanique que le chantier ferme", () => {
    // 🔴 Avec un rayon absolu, doubler la largeur divisait par deux la taille apparente des
    // cercles : relever la résolution aurait rendu les annotations de l'ouvreur deux fois
    // moins visibles, soit un correctif qui dégrade ce qu'il visait à améliorer.
    expect(rayonMarqueur(1600)).toBe(30);
    expect(rayonMarqueur(1600)).toBe(2 * rayonMarqueur(800));
    expect(rayonMarqueur(400)).toBe(Math.round(rayonMarqueur(800) / 2));
  });

  it('garde la taille APPARENTE constante quelle que soit la résolution', () => {
    // La propriété qui compte vraiment : le rayon rapporté à la largeur ne bouge pas, à
    // l'arrondi au pixel près (c'est bien un arrondi, pas une dérive : l'écart est borné par
    // un demi-pixel quelle que soit la largeur, et il décroît donc en proportion).
    for (const largeur of [320, 400, 800, 1000, 1600, 2400]) {
      expect(Math.abs(rayonMarqueur(largeur) - largeur * RAYON_RELATIF), `largeur ${largeur}`)
        .toBeLessThanOrEqual(0.5);
    }
  });

  it('garde une marque visible sur une vignette, et ne plante sur aucune entrée absurde', () => {
    expect(rayonMarqueur(40)).toBeGreaterThanOrEqual(4);
    expect(rayonMarqueur(0)).toBe(15);
    expect(rayonMarqueur(-100)).toBe(15);
    expect(rayonMarqueur(Number.NaN)).toBe(15);
  });

  it("dérive l'épaisseur du tracé du même ratio", () => {
    // Un trait d'épaisseur fixe aurait exactement le même défaut que le rayon fixe : ce qui
    // est affirmé ici est donc la PROPORTIONNALITÉ, à l'arrondi au pixel près.
    expect(epaisseurTrace(1600) / epaisseurTrace(800)).toBeGreaterThan(1.8);
    expect(epaisseurTrace(1600) / epaisseurTrace(800)).toBeLessThan(2.2);
    expect(epaisseurTrace(100)).toBeGreaterThanOrEqual(2);
  });
});

describe('holdMarkers — la résolution de stockage', () => {
  it("est relevée au-dessus des 800 px historiques", () => {
    // §2 bis : le pointage est un défaut EXISTANT, signalé sur les blocs d'ouvreur aussi —
    // douze marques parmi cent prises se lisent bien, mais désigner la bonne parmi cent
    // voisines sur un téléphone est un autre geste.
    expect(LARGEUR_IMAGE_STOCKEE).toBeGreaterThan(800);
    expect(LARGEUR_IMAGE_STOCKEE).toBe(1600);
  });

  it("ne touche pas à la qualité JPEG : c'est la résolution qui manquait, pas la compression", () => {
    // Monter les deux ferait dépasser le plafond de 2 Mo d'imageStorage.ts.
    expect(QUALITE_IMAGE_STOCKEE).toBe(0.7);
  });
});
