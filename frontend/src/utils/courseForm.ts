// Composition du formulaire de séance (Moniteur/Courses/CourseForm.tsx), en fonctions PURES.
//
// docs/plans/2026-12-17-CN-plan-seances-moniteur.md §2 et §3. Ces trois décisions vivaient en
// ligne dans le `.tsx`, donc structurellement hors de portée des tests (le dépôt n'a pas de
// harnais React) — et c'est exactement là qu'est né le défaut ③ : la présélection relisait des
// états React encore vides, puis l'enregistrement réécrivait les champs quand même.

/**
 * Les éléments d'un catalogue désignés par une liste d'identifiants, DANS L'ORDRE des
 * identifiants, les références mortes écartées.
 *
 * ⚠️ L'appelant doit lui passer le catalogue qu'il vient de CHARGER, jamais l'état React
 * capturé dans la même fermeture : c'est précisément cette confusion qui vidait les séances.
 */
export const selectionDepuisIds = <T extends { id: string }>(
  catalogue: T[],
  ids: string[] | undefined | null,
): T[] =>
  (ids || [])
    .map((id) => catalogue.find((element) => element.id === id))
    .filter((element): element is T => element !== undefined);

/**
 * Les champs de contenu à écrire — et RIEN quand la sélection n'a pas pu être chargée.
 *
 * ⚠️ Ceinture et bretelles du §2 : un `updateDoc` ne doit jamais pouvoir vider un champ qu'on
 * n'a pas lu. Omettre la clé laisse la valeur stockée intacte ; y mettre `[]` la détruit, et
 * c'est indiscernable d'une séance créée vide une fois l'écriture passée.
 */
export const contenuAEcrire = (
  selectionChargee: boolean,
  exerciseIds: string[],
  miniCompetitionIds: string[],
): { exercises: string[]; miniCompetitions: string[] } | Record<string, never> =>
  selectionChargee ? { exercises: exerciseIds, miniCompetitions: miniCompetitionIds } : {};

/**
 * Une séance sans aucun contenu : les élèves n'y trouveront rien.
 *
 * Reste LÉGITIME (une séance libre en est une), d'où une confirmation et non une interdiction
 * côté formulaire (§3).
 */
export const estSeanceSansContenu = (exerciseIds: string[], miniCompetitionIds: string[]): boolean =>
  exerciseIds.length === 0 && miniCompetitionIds.length === 0;
