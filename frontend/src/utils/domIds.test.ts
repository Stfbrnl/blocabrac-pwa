import { describe, it, expect } from 'vitest';
import { identifiantDepuis } from './domIds';

describe('identifiantDepuis', () => {
  it('ne laisse AUCUN espace, sur les vrais noms de murs de la salle', () => {
    // 🔴 Le défaut réel : un identifiant à espace est lu par `aria-labelledby` comme DEUX
    // identifiants, dont aucun n'existe — sept murs, sept champs sans nom accessible.
    const murs = ['Dévers 40°', 'Réta Adultes', 'Grande Face', 'Dalle', 'Güllich'];
    expect(murs).toHaveLength(5);
    for (const mur of murs) {
      const id = identifiantDepuis('ajout', mur);
      expect(id, mur).not.toMatch(/\s/);
      // Et il reste un identifiant HTML valide : commence par une lettre, pas de caractère
      // que `querySelector` ou `getElementById` liraient de travers.
      expect(id, mur).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });

  it('est INJECTIF : deux murs voisins ne partagent jamais un identifiant', () => {
    // ⚠️ Le risque symétrique de l'espace : une normalisation qui JETTE de l'information
    // (retirer les accents, écraser la ponctuation) rend « Dévers 40° » et « Dévers 40 »
    // identiques — un seul nom accessible pour deux champs, et le filet resterait vert.
    const proches = ['Dévers 40°', 'Dévers 40', 'Devers 40', 'devers-40', 'Dévers  40°'];
    const ids = new Set(proches.map((m) => identifiantDepuis('ajout', m)));
    expect(ids.size).toBe(proches.length);
  });

  it('distingue deux préfixes sur la même donnée', () => {
    const mur = 'Dévers 40°';
    expect(identifiantDepuis('ajout', mur)).not.toBe(identifiantDepuis('photo', mur));
  });

  it('rend un identifiant utilisable même sur une donnée vide', () => {
    expect(identifiantDepuis('ajout', '')).toBe('ajout-');
    expect(identifiantDepuis('ajout', '')).toMatch(/^[a-z][a-z0-9-]*$/);
  });
});
