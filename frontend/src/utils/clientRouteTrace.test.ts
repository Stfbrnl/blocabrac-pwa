import { describe, it, expect } from 'vitest';
import {
  construireTrace,
  pointsAbsolus,
  nombreDePrises,
  prisesMarquees,
} from './clientRouteTrace';
import type { ClientRoutePan, RouteHold } from './clientRoutes';

function panAvec(
  start: RouteHold[],
  holds: RouteHold[],
  end: RouteHold[]
): ClientRoutePan {
  return {
    wall: 'Dévers 40°',
    position: 'centre',
    photo_public_id: 'spray-1',
    start_holds: start,
    holds,
    end_holds: end,
  };
}

// Douze prises, pas quatre : c'est l'ordre de grandeur réel d'un problème de spray.
const douze = Array.from({ length: 12 }, (_, i) => ({ x: 0.05 + i * 0.07, y: 0.95 - i * 0.07 }));
const panDense = () => panAvec(douze.slice(0, 2), douze.slice(2, 10), douze.slice(10));

describe('clientRouteTrace — le tracé suit l’ordre de marquage', () => {
  it('relie départ, intermédiaires dans leur ordre, puis arrivée', () => {
    const trace = construireTrace(panDense());
    expect(trace).toHaveLength(12);
    expect(trace).toEqual(douze);
  });

  it("rend DEUX tracés différents pour les mêmes prises marquées dans deux ordres différents", () => {
    // 🔴 L'assertion portante : sans elle, une implémentation qui relierait les prises par
    // position (de bas en haut, par exemple) passerait inaperçue. L'ordre de marquage EST de
    // la donnée dès qu'un trait relie les prises.
    const memesPrises = douze.slice(2, 10);
    const dansLOrdre = panAvec(douze.slice(0, 2), memesPrises, douze.slice(10));
    const aLEnvers = panAvec(douze.slice(0, 2), [...memesPrises].reverse(), douze.slice(10));

    const a = construireTrace(dansLOrdre);
    const b = construireTrace(aLEnvers);
    // Même ENSEMBLE de prises…
    expect(new Set(a.map((p) => `${p.x},${p.y}`))).toEqual(new Set(b.map((p) => `${p.x},${p.y}`)));
    expect(a).toHaveLength(b.length);
    // …et pourtant deux SÉQUENCES distinctes.
    expect(a).not.toEqual(b);
    expect(a[2]).not.toEqual(b[2]);
  });

  it("garde un tracé lisible quand la voie n'a qu'un départ et qu'une arrivée", () => {
    const trace = construireTrace(panAvec([{ x: 0.2, y: 0.9 }], [], [{ x: 0.8, y: 0.1 }]));
    expect(trace).toEqual([
      { x: 0.2, y: 0.9 },
      { x: 0.8, y: 0.1 },
    ]);
  });
});

describe('clientRouteTrace — les coordonnées sont relatives', () => {
  it('marque les MÊMES prises à deux largeurs d’écran différentes', () => {
    // ⚠️ Affirmer sur DEUX largeurs, pas une (§8) : une implémentation qui stockerait des
    // pixels passerait une assertion à une seule largeur.
    const trace = construireTrace(panDense());
    const petit = pointsAbsolus(trace, 400, 600);
    const grand = pointsAbsolus(trace, 1600, 2400);

    expect(petit).toHaveLength(12);
    expect(grand).toHaveLength(12);
    // Le rapport des deux rendus est exactement le rapport des largeurs, prise par prise.
    for (let i = 0; i < trace.length; i++) {
      expect(grand[i].x).toBeCloseTo(petit[i].x * 4, 6);
      expect(grand[i].y).toBeCloseTo(petit[i].y * 4, 6);
      // Et la position relative est conservée des deux côtés.
      expect(petit[i].x / 400).toBeCloseTo(trace[i].x, 6);
      expect(grand[i].x / 1600).toBeCloseTo(trace[i].x, 6);
    }
  });
});

describe('clientRouteTrace — vue à plat du pan', () => {
  it('compte toutes les prises marquées, les trois rôles confondus', () => {
    expect(nombreDePrises(panDense())).toBe(12);
    expect(nombreDePrises(panAvec([], [], []))).toBe(0);
  });

  it('étiquette chaque prise de son rôle et de son rang dans la séquence', () => {
    const marquees = prisesMarquees(panDense());
    expect(marquees).toHaveLength(12);
    expect(marquees.map((m) => m.role)).toEqual([
      'start', 'start',
      'hold', 'hold', 'hold', 'hold', 'hold', 'hold', 'hold', 'hold',
      'end', 'end',
    ]);
    expect(marquees.map((m) => m.rang)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    // Le dessin et le tracé lisent la même séquence : ils ne peuvent pas diverger.
    expect(marquees.map((m) => m.point)).toEqual(construireTrace(panDense()));
  });
});
