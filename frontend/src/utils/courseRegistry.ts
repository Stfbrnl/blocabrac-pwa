// Le REGISTRE d'une séance (`courses.Participants`), en fonctions pures.
//
// docs/plans/2026-12-17-CN-plan-seances-moniteur.md §4 : `Participants` portait deux rôles
// incompatibles — filtre d'affichage côté grimpeur ET registre du relevé moniteur. Les deux
// sont séparés : la VISIBILITÉ se dérive de l'appartenance au groupe (aucune lecture de plus,
// et c'est déjà ce qu'autorise `firestore.rules`), le REGISTRE reste stocké.
//
// ⚠️ NE JAMAIS dériver le registre à l'affichage : `Moniteur/Stats/StatsList.tsx` construit
// TOUT le relevé depuis ce tableau, lignes comprises — « les LIGNES viennent des participants
// de la séance, jamais des résultats ». Un élève qui quitte le groupe s'effacerait alors de
// tous les relevés passés, et le suivi du moniteur réécrirait son histoire en silence.

/** Le registre que compose l'effectif d'un groupe : dédoublonné, l'ordre du groupe conservé. */
export const registreDepuisGroupe = (students: string[] | undefined | null): string[] =>
  Array.from(new Set(students || []));

/**
 * Ce qu'une resynchronisation change réellement.
 *
 * ⚠️ Tout geste dont la raison d'être est un effet de bord doit ANNONCER son effet : un succès
 * silencieux est indiscernable d'un no-op. C'est ce que l'écran affiche après l'écriture.
 */
export const diffRegistre = (
  avant: string[],
  apres: string[],
): { ajoutes: string[]; retires: string[] } => ({
  ajoutes: apres.filter((uid) => !avant.includes(uid)),
  retires: avant.filter((uid) => !apres.includes(uid)),
});
