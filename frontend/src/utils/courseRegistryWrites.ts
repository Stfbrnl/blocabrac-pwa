// LE SEUL CHEMIN D'ÉCRITURE DU REGISTRE D'UNE SÉANCE (`courses.Participants`).
//
// docs/plans/2026-12-17-CN-plan-seances-moniteur.md §4. Deux écrans activent une séance
// (`Moniteur/Courses/CoursesList.tsx` et `Moniteur/Courses/CourseDetail.tsx`) : laisser chacun
// recomposer l'écriture est la forme d'échec la plus fréquente de ce dépôt — `role`/`roles[]`,
// l'état ludique, `competition_participants`, `registered_count`. ⚠️ **Tout nouveau déclencheur
// doit passer par ici**, jamais recomposer `updateDoc`.
//
// ⚠️ L'ACTIVATION EST LE SEUL MOMENT QUI ÉCRIT DÉJÀ *ET* QUI VEUT DIRE QUELQUE CHOSE : « voici
// qui compose la séance d'aujourd'hui ». Le figement à l'archivage serait impossible — `archivedAt`
// n'est écrit que par un clic manuel, l'archivage automatique à date+1 est calculé à l'affichage
// sans la moindre écriture, et il n'y a pas de Cloud Functions.
//
// ⚠️ Et cette variante NE TOUCHE PAS AUX RÈGLES : la clause d'`optedOut` repose sur
// `resource.data.Participants.hasAny([request.auth.uid])` et `!('activatedAt' in resource.data)`,
// qui restent exactes puisque `Participants` est juste au moment de l'activation. Une dérivation
// pure aurait forcé un `get()` de plus dans `courses/update`, dont on surveille déjà le budget
// d'expressions.
import { doc, getDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { registreDepuisGroupe, diffRegistre } from './courseRegistry';

/** Ce qu'une écriture de registre a réellement changé — à ANNONCER, jamais à taire. */
export interface EffetSurLeRegistre {
  participants: string[];
  ajoutes: string[];
  retires: string[];
}

const lireEffectifDuGroupe = async (db: Firestore, groupId: string): Promise<string[]> => {
  if (!groupId) return [];
  const groupe = await getDoc(doc(db, 'Groups', groupId));
  return groupe.exists() ? registreDepuisGroupe(groupe.data().students) : [];
};

/**
 * Active une séance : pose `activatedAt` ET resynchronise le registre depuis l'effectif courant
 * du groupe, dans la MÊME écriture.
 *
 * ⚠️ Une seule écriture, exprès : deux écritures successives laisseraient une fenêtre où la
 * séance est active avec un registre périmé, et c'est précisément dans cette fenêtre que les
 * élèves se connectent.
 */
export const activerSeance = async (
  db: Firestore,
  courseId: string,
  groupId: string,
  registreActuel: string[],
): Promise<EffetSurLeRegistre & { activatedAt: string }> => {
  const participants = await lireEffectifDuGroupe(db, groupId);
  const activatedAt = new Date().toISOString();
  await updateDoc(doc(db, 'courses', courseId), { activatedAt, Participants: participants });
  return { activatedAt, participants, ...diffRegistre(registreActuel, participants) };
};

/**
 * Soupape du §4 : remet le registre d'accord avec l'effectif du groupe, sans rien activer.
 *
 * ⚠️ CAS LIMITE, PAS MÉCANISME PRINCIPAL — à n'offrir que tant que la séance n'est pas archivée.
 * Le registre d'une séance archivée est un fait daté : `Moniteur/Stats/StatsList.tsx` en tire
 * toutes les LIGNES de son relevé, et un élève sorti du groupe doit y garder la sienne.
 */
export const resynchroniserRegistre = async (
  db: Firestore,
  courseId: string,
  groupId: string,
  registreActuel: string[],
): Promise<EffetSurLeRegistre> => {
  const participants = await lireEffectifDuGroupe(db, groupId);
  await updateDoc(doc(db, 'courses', courseId), { Participants: participants });
  return { participants, ...diffRegistre(registreActuel, participants) };
};

/** Le message qui ANNONCE l'effet — un succès silencieux est indiscernable d'un no-op. */
export const messageDeRegistre = (effet: EffetSurLeRegistre): string => {
  if (effet.ajoutes.length === 0 && effet.retires.length === 0) {
    return `Registre déjà à jour : ${effet.participants.length} participant(s), aucun changement.`;
  }
  const parts: string[] = [];
  if (effet.ajoutes.length > 0) parts.push(`${effet.ajoutes.length} ajouté(s)`);
  if (effet.retires.length > 0) parts.push(`${effet.retires.length} retiré(s)`);
  return `Registre resynchronisé : ${effet.participants.length} participant(s) — ${parts.join(', ')}.`;
};
