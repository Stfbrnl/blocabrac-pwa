// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 / §4 :
// voies tracées par les grimpeurs eux-mêmes — une ligne de spray sur le Dévers 40° et une
// voie client sur un mur normal sont LE MÊME DOCUMENT. La seule différence est ce que le mur
// affiche (§0), donc un affichage, pas une fonctionnalité.
//
// ⚠️ C'est pour ça que la collection s'appelle `client_routes` et jamais `spray_routes` : le
// mot « spray-wall » désigne un MODE D'AFFICHAGE du 40°, et il ne survivra pas à la phase 2.
//
// 🔴 AUCUNE VOIE CLIENT NE RAPPORTE DE POINTS — jamais au classement quotidien, jamais à la
// saison, jamais aux badges, jamais au niveau (§1). Un grimpeur qui invente sa ligne et la
// cote lui-même s'octroierait des points illimités et infalsifiables ; le modèle de confiance
// du projet ne tient que parce qu'on déclare ses essais sur une échelle posée PAR UN AUTRE.
// Ce module ne calcule donc aucun point, et `test/contrats/voiesClients.test.ts` vérifie
// qu'aucun chemin d'écriture de voie n'atteint `classement_profiles`, `colorCounts`, les
// badges ni la saison. C'est une clause d'ABSENCE : aucun test d'exécution ne l'attrape.
//
// ⚠️ Module PUR : aucun import Firestore.
import {
  photoCouranteDeSection,
  libelleSection,
  type MursConfig,
  type SectionPosition,
} from './wallModes';

export interface RouteHold {
  x: number;
  y: number;
}

// Un PAN de voie : la part d'une voie qui vit sur une section donnée.
//
// 🔴 `photo_public_id` est l'identifiant de la photo de cette section AU MOMENT DU TRACÉ, et
// c'est ce lien qui fait vivre ou mourir la voie. Des coordonnées n'ont aucun sens hors de la
// photo qui les porte : une voie dont la photo n'est plus celle du mur est HISTORIQUE par
// construction. C'est ce qui rend la demande « disparaît au changement de mur » gratuite —
// ni tâche de nettoyage, ni date, ni compteur de génération — et c'est aussi ce qui borne le
// nombre de voies à lire : sans cette ancre, ouvrir le mur coûterait cinq cents lectures
// après un an.
export interface ClientRoutePan {
  wall: string;
  position: SectionPosition;
  photo_public_id: string;
  // 🔴 ORDONNÉES, et l'ordre EST de la donnée : le créateur marque dans l'ordre où l'on
  // grimpe, et le tracé se dérive de cette séquence (voir clientRouteTrace.ts). Contrairement
  // à `boulders.annotations`, où `start_holds`/`end_holds` sont de simples ENSEMBLES.
  holds: RouteHold[];
  start_holds: RouteHold[];
  end_holds: RouteHold[];
}

export interface ClientRoute {
  id: string;
  // 🔴 Le mur du DÉPART possède la voie. C'est ainsi qu'on en parle (« elle démarre sur le
  // Güllich »), et un bloc s'identifie par où l'on commence. L'alternative — l'afficher sur
  // les deux murs — la compterait deux fois dans toute liste.
  wall: string;
  name: string;
  created_by: string;
  // Dénormalisé à l'écriture, comme `boulders.openedBy.displayName` : un grimpeur ne peut pas
  // lire le `users` d'un autre. Un changement de nom ultérieur ne réécrit pas les voies passées.
  creator_name: string;
  // Sélecteur sur `colorGrades`, JAMAIS du texte libre : la production porte déjà sept blocs
  // à `difficulty` non canonique (« noire », « Rouge »), et un champ de cotation écrit par les
  // clients est exactement la façon dont ça se reproduit, à l'échelle de la salle cette fois.
  proposed_grade: string;
  movement_note?: string | null;
  // ⚠️ Convention d'AFFICHAGE, pas une protection : tout reste lisible par un compte
  // authentifié, comme les profils de classement. Le dire ainsi évite de refaire l'erreur de
  // `classementOptIn`, présenté comme un choix alors qu'il n'était qu'un filtre de requête.
  course_only?: boolean;
  is_active?: boolean;
  pans: ClientRoutePan[];
}

export function panDeDepart(route: ClientRoute): ClientRoutePan | null {
  return route.pans[0] ?? null;
}

export function panDArrivee(route: ClientRoute): ClientRoutePan | null {
  return route.pans.length > 0 ? route.pans[route.pans.length - 1] : null;
}

// 🔴 LES DEUX QUANTIFICATEURS, ET C'EST LE PIÈGE DU CHANTIER.
//
// L'APPARTENANCE se décide sur la section de DÉPART (`route.wall`). La VALIDITÉ, elle, se
// décide sur TOUTES les sections touchées : si le Réta est re-shapé et pas le Güllich, une
// voie qui part du Güllich et finit sur le Réta n'a plus de sens, même si sa section d'origine
// est intacte.
//
// Une voie est vivante si et seulement si CHACUNE des sections qu'elle référence porte encore
// sa photo courante. ⚠️ L'implémentation naïve ne vérifie que la section propriétaire — et
// elle passe tous les tests mono-section.
export function estVoieVivante(route: ClientRoute, config: MursConfig): boolean {
  if (route.pans.length === 0) return false;
  return route.pans.every(
    (pan) => photoCouranteDeSection(config, pan.wall, pan.position) === pan.photo_public_id
  );
}

export interface ResumeTrajet {
  depart: string;
  arrivee: string;
  // Vrai dès que la voie touche plus d'une section (même mur ou non).
  multiSections: boolean;
  // Vrai seulement si elle change de MUR — c'est le cas qui demande d'annoncer l'arrivée.
  interMurs: boolean;
}

// ⚠️ L'écran doit ANNONCER L'ARRIVÉE (« départ Güllich droit → arrivée Réta gauche »), sinon
// le grimpeur ouvre la voie sur le Güllich et ne trouve pas la fin.
export function resumeTrajet(route: ClientRoute, config: MursConfig): ResumeTrajet | null {
  const depart = panDeDepart(route);
  const arrivee = panDArrivee(route);
  if (!depart || !arrivee) return null;
  return {
    depart: libelleSection(config, depart.wall, depart.position),
    arrivee: libelleSection(config, arrivee.wall, arrivee.position),
    multiSections: route.pans.length > 1,
    interMurs: depart.wall !== arrivee.wall,
  };
}

export interface OptionsFiltreVoies {
  // ⚠️ La liste publique du mur masque les voies de cours : « travail du crochet talon —
  // groupe du mardi » est du bruit pour un grimpeur qui passe. Le moniteur, lui, les demande.
  inclureCoursSeulement?: boolean;
}

// Voies AFFICHABLES sur un mur : actives, possédées par ce mur, et vivantes.
//
// ⚠️ « Affichable » n'est pas « existante » : une voie périmée n'est JAMAIS supprimée (même
// invariant que les blocs) — elle reste, elle ne s'affiche plus. Son créateur peut la
// retrouver (voir `voiesDuCreateur`), et une remise à zéro mal faite se répare.
export function filtrerVoiesDuMur(
  routes: ClientRoute[],
  config: MursConfig,
  wall: string,
  options: OptionsFiltreVoies = {}
): ClientRoute[] {
  return routes.filter((route) => {
    if (route.wall !== wall) return false;
    if (route.is_active === false) return false;
    if (route.course_only === true && !options.inclureCoursSeulement) return false;
    return estVoieVivante(route, config);
  });
}

export interface VoieHistorique {
  route: ClientRoute;
  vivante: boolean;
}

// Historique d'un créateur : TOUTES ses voies, périmées comprises, chacune étiquetée.
// ⚠️ C'est la seconde moitié de la clause de test du §8 : « une voie dont la photo de
// référence n'est plus la courante n'apparaît pas, ET apparaît toujours dans l'historique de
// son créateur ». Les deux assertions, pas la première seule.
export function voiesDuCreateur(
  routes: ClientRoute[],
  config: MursConfig,
  uid: string
): VoieHistorique[] {
  return routes
    .filter((route) => route.created_by === uid)
    .map((route) => ({ route, vivante: estVoieVivante(route, config) }));
}
