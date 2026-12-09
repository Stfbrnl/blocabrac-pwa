// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 bis :
// le tracé semi-transparent qui relie la progression d'une voie client.
//
// 🔴 LE TRACÉ TRANSFORME UNE LISTE EN SÉQUENCE. Sur un bloc d'ouvreur, `start_holds` et
// `end_holds` sont des ENSEMBLES : l'ordre de clic ne veut rien dire. Dès qu'on relie les
// prises par une ligne, **l'ordre de marquage devient de la donnée** — le créateur marque
// dans l'ordre où l'on grimpe, et le tracé se DÉRIVE de cette séquence. Aucune donnée de
// plus, aucune interface de plus qu'un dessin à main levée aurait coûtés.
//
// ⚠️ ET LA RÈGLE DU JEU SE TRANCHE DANS LE TEXTE, PAS DANS LE CODE : **les prises sont la
// règle, le tracé est l'intention.** Un grimpeur qui emploie les prises autorisées dans un
// autre ordre a fait la voie. La phrase vit dans l'interface (ClientRoutes.tsx) et dans le
// topo ; sans elle, la première discussion au pied du mur portera sur « est-ce que ça
// compte ». Même partage que la cotation et l'anecdote d'ouvreur : l'une contraint, l'autre
// raconte.
//
// ⚠️ Module PUR : aucun import Firestore, aucun accès au DOM.
import type { ClientRoutePan, RouteHold } from './clientRoutes';

export interface PointAbsolu {
  x: number;
  y: number;
}

// Séquence du tracé : départ, puis les intermédiaires DANS L'ORDRE DE MARQUAGE, puis
// l'arrivée. Deux voies aux mêmes prises marquées dans des ordres différents rendent donc
// deux tracés différents — c'est l'assertion qui distingue cette implémentation d'une qui
// relierait les prises par position (de bas en haut, par exemple).
export function construireTrace(pan: ClientRoutePan): RouteHold[] {
  return [...pan.start_holds, ...pan.holds, ...pan.end_holds];
}

// ⚠️ LES COORDONNÉES SONT RELATIVES (0..1), et c'est ce qui rend une voie indépendante de la
// taille d'affichage : la même voie rendue à deux largeurs d'écran marque les mêmes prises.
// Cette fonction est le SEUL endroit où elles deviennent des pixels.
export function pointsAbsolus(
  points: readonly RouteHold[],
  largeur: number,
  hauteur: number
): PointAbsolu[] {
  return points.map((p) => ({ x: p.x * largeur, y: p.y * hauteur }));
}

// Nombre total de prises marquées sur un pan — alimente les contrôles de saisie et
// l'affichage (« 12 prises »).
export function nombreDePrises(pan: ClientRoutePan): number {
  return pan.start_holds.length + pan.holds.length + pan.end_holds.length;
}

export type RolePrise = 'start' | 'hold' | 'end';

export interface PriseMarquee {
  role: RolePrise;
  // Rang dans la séquence de marquage (0 = première prise marquée du pan), pour afficher
  // l'ordre au créateur pendant qu'il trace.
  rang: number;
  point: RouteHold;
}

// Vue à plat du pan, dans l'ordre du tracé, chaque prise étiquetée par son rôle : c'est ce
// que le canvas parcourt pour dessiner, de sorte que le dessin et le tracé ne puissent pas
// diverger (ils lisent la même séquence).
export function prisesMarquees(pan: ClientRoutePan): PriseMarquee[] {
  const resultat: PriseMarquee[] = [];
  let rang = 0;
  for (const point of pan.start_holds) resultat.push({ role: 'start', rang: rang++, point });
  for (const point of pan.holds) resultat.push({ role: 'hold', rang: rang++, point });
  for (const point of pan.end_holds) resultat.push({ role: 'end', rang: rang++, point });
  return resultat;
}
