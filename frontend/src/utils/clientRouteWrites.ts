// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 bis / §4 / §8 :
// composition ET contrôle de saisie des deux documents du chantier — `client_routes/{id}` et
// `client_route_ascents/{uid}_{routeId}`.
//
// ⚠️ UN SEUL ENDROIT COMPOSE CHACUN DES DEUX DOCUMENTS, comme `buildCompetitionParticipant`
// pour les inscriptions. C'est la quatrième occurrence, dans ce projet, de « un document,
// plusieurs rédacteurs, des contrats divergents » (après `role`/`roles[]`, l'état ludique et
// les inscriptions en compétition) : tout nouveau chemin d'écriture doit passer par ici.
//
// 🔴 ET LA CLAUSE PORTANTE : CES FONCTIONS NE CALCULENT AUCUN POINT. Pas de couleur
// consommée par un barème, pas d'appel à `calculateDailyPoints`, aucun champ de score. Une
// voie client ne rapporte jamais rien (§1) — ni classement quotidien, ni saison, ni badge, ni
// niveau. Gardé par `test/contrats/voiesClients.test.ts`, qui lit les SOURCES : c'est une
// clause d'absence, et aucun test d'exécution ne l'attrape.
//
// ⚠️ Module PUR : aucun import Firestore (les écrans posent le `setDoc`/`addDoc`).
import type { ClientRoutePan, RouteHold } from './clientRoutes';

// ⚠️ PLAFONDS MIROIRS de `firestore.rules` (isValidClientRoute / isValidClientRouteAscent).
// « Le plafond de longueur se pose dans le formulaire ET dans les règles », comme
// `openerNote` et ses 300 caractères : un plafond côté client seul ne tient rien — et ces
// trois champs-ci sont LE PREMIER TEXTE MULTI-AUTEUR de l'application, écrit par n'importe
// quel compte, les comptes de mineurs compris.
export const NOM_VOIE_MAX = 60;
export const NOTE_VOIE_MAX = 300;
export const NOTE_ASCENSION_MAX = 300;

// Un problème de spray emploie dix à douze prises, quinze au grand maximum (chiffre de la
// salle). Le plafond est volontairement plus haut : il protège le coût de lecture du document
// sans jamais se mettre en travers d'une saisie réelle.
export const PRISES_PAR_PAN_MAX = 40;
export const PANS_PAR_VOIE_MAX = 3;

export interface SaisieVoie {
  name: string;
  proposed_grade: string;
  movement_note: string;
  course_only: boolean;
  pans: ClientRoutePan[];
}

export interface Verdict {
  ok: boolean;
  erreurs: string[];
}

function prisesValides(prises: readonly RouteHold[]): boolean {
  return prises.every(
    (p) =>
      Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
  );
}

// ⚠️ LES SEUILS DE L'OUVREUR NE SE RECOPIENT PAS. Son formulaire exige au moins DEUX départs
// et DEUX arrivées ; un départ une main ou une arrivée une main sont légitimes sur une voie
// client. Le seuil est donc 1, délibérément, et ce n'est pas un oubli.
export function validerVoie(saisie: SaisieVoie, couleursConnues: readonly string[]): Verdict {
  const erreurs: string[] = [];
  const nom = saisie.name.trim();
  if (nom.length === 0) erreurs.push('Donnez un nom à votre voie.');
  if (nom.length > NOM_VOIE_MAX) {
    erreurs.push(`Le nom de la voie est limité à ${NOM_VOIE_MAX} caractères.`);
  }
  // ⚠️ REFUS, jamais normalisation : une cotation hors des couleurs canoniques est refusée
  // avec son message, exactement comme une `difficulty` hors de `colorGrades` sur un bloc.
  // La production porte déjà sept blocs à cotation non canonique, et un champ écrit par les
  // clients est la façon dont ça se reproduirait à l'échelle de la salle.
  if (!couleursConnues.includes(saisie.proposed_grade)) {
    erreurs.push('Choisissez une cotation proposée dans la liste des couleurs de la salle.');
  }
  if (saisie.movement_note.length > NOTE_VOIE_MAX) {
    erreurs.push(`La note de mouvement est limitée à ${NOTE_VOIE_MAX} caractères.`);
  }
  if (saisie.pans.length === 0) {
    erreurs.push('Marquez les prises de votre voie sur la photo du mur.');
  }
  if (saisie.pans.length > PANS_PAR_VOIE_MAX) {
    erreurs.push(`Une voie ne peut pas s'étendre sur plus de ${PANS_PAR_VOIE_MAX} sections.`);
  }
  const totalDeparts = saisie.pans.reduce((n, p) => n + p.start_holds.length, 0);
  const totalArrivees = saisie.pans.reduce((n, p) => n + p.end_holds.length, 0);
  if (totalDeparts < 1) erreurs.push('Marquez au moins une prise de départ (en jaune).');
  if (totalArrivees < 1) erreurs.push("Marquez au moins une prise d'arrivée (en vert).");
  for (const pan of saisie.pans) {
    if (pan.photo_public_id.length === 0) {
      erreurs.push('Une section de cette voie n\'a pas de photo de référence.');
    }
    const total = pan.start_holds.length + pan.holds.length + pan.end_holds.length;
    if (total > PRISES_PAR_PAN_MAX) {
      erreurs.push(`Pas plus de ${PRISES_PAR_PAN_MAX} prises marquées par section.`);
    }
    if (!prisesValides(pan.start_holds) || !prisesValides(pan.holds) || !prisesValides(pan.end_holds)) {
      erreurs.push('Une prise marquée est hors de la photo. Reprenez le marquage.');
    }
  }
  return { ok: erreurs.length === 0, erreurs };
}

export interface DocumentVoie {
  wall: string;
  name: string;
  created_by: string;
  creator_name: string;
  proposed_grade: string;
  movement_note: string | null;
  course_only: boolean;
  is_active: boolean;
  pans: ClientRoutePan[];
}

export interface EntreeCompositionVoie {
  uid: string;
  creatorName: string;
  saisie: SaisieVoie;
}

// 🔴 `?? null` SUR CHAQUE CHAMP FACULTATIF, JAMAIS `undefined` : Firestore refuse `undefined`
// dans un `setDoc`, et l'échec surgirait pendant qu'un grimpeur enregistre sa voie, au pied du
// mur. `null` est un état légitime ; une CHAÎNE VIDE ne l'est pas — c'est elle qui avait causé
// le défaut d'origine des inscriptions en compétition : `null` veut dire « absent » et laisse
// le repli faire son travail, `''` prétend porter une valeur.
//
// ⚠️ Le mur du document est celui du pan de DÉPART, pas celui que l'écran affichait : c'est
// l'appartenance (§2), et elle se dérive de la donnée.
export function construireVoie(entree: EntreeCompositionVoie): DocumentVoie {
  const depart = entree.saisie.pans[0];
  const note = entree.saisie.movement_note.trim();
  return {
    wall: depart ? depart.wall : '',
    name: entree.saisie.name.trim(),
    created_by: entree.uid,
    creator_name: entree.creatorName,
    proposed_grade: entree.saisie.proposed_grade,
    movement_note: note.length > 0 ? note : null,
    course_only: entree.saisie.course_only === true,
    is_active: true,
    pans: entree.saisie.pans,
  };
}

// Identifiant DÉTERMINISTE, comme `client_boulder_results` et `competition_participants` :
// une ascension par grimpeur et par voie, et pas deux. C'est aussi ce qui rend la règle
// Firestore bon marché (elle lit l'uid dans le nom du document).
export function ascensionDocId(uid: string, routeId: string): string {
  return `${uid}_${routeId}`;
}

export interface SaisieAscension {
  success: boolean;
  attempts: number | null;
  proposed_grade: string | null;
  note: string;
}

export function validerAscension(
  saisie: SaisieAscension,
  couleursConnues: readonly string[]
): Verdict {
  const erreurs: string[] = [];
  if (saisie.success && (saisie.attempts === null || saisie.attempts < 1)) {
    erreurs.push("Indiquez en combien d'essais vous avez réussi.");
  }
  if (saisie.attempts !== null && (!Number.isInteger(saisie.attempts) || saisie.attempts < 1)) {
    erreurs.push("Le nombre d'essais doit être un entier d'au moins 1.");
  }
  if (saisie.proposed_grade !== null && !couleursConnues.includes(saisie.proposed_grade)) {
    erreurs.push('Choisissez une cotation dans la liste des couleurs de la salle.');
  }
  if (saisie.note.length > NOTE_ASCENSION_MAX) {
    erreurs.push(`Votre note est limitée à ${NOTE_ASCENSION_MAX} caractères.`);
  }
  return { ok: erreurs.length === 0, erreurs };
}

export interface DocumentAscension {
  user_id: string;
  route_id: string;
  success: boolean;
  attempts: number | null;
  proposed_grade: string | null;
  note: string | null;
}

// ⚠️ AUCUN CHAMP DE POINTS ICI, et c'est une absence voulue : `client_route_ascents` ne porte
// que des faits bruts. Rien de ce document n'entre dans un barème.
export function construireAscension(
  uid: string,
  routeId: string,
  saisie: SaisieAscension
): DocumentAscension {
  const note = saisie.note.trim();
  return {
    user_id: uid,
    route_id: routeId,
    success: saisie.success === true,
    attempts: saisie.attempts ?? null,
    proposed_grade: saisie.proposed_grade ?? null,
    note: note.length > 0 ? note : null,
  };
}
