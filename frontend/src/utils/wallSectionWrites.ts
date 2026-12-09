// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 / §6 / §8 :
// composition des écritures de `app_config/murs` — mode d'un mur, sections, photo courante.
//
// 🔴 LA CLAUSE DE TEST QUI JUSTIFIE CE MODULE (§8) : « changer la photo d'un mur ne modifie
// AUCUN document de voie — la péremption est une conséquence de LECTURE, pas une écriture de
// masse. Si un diff écrit sur les voies à la remise à zéro, l'ancre n'est pas l'ancre. »
//
// Cette clause est une ABSENCE, et une absence ne s'observe pas en exerçant un geste. En
// sortant ces patchs dans un module pur, elle devient une propriété EXÉCUTABLE : le patch
// rendu ne porte qu'une clé, `walls`, et on peut l'affirmer. Le pendant sur les sources (que
// l'écran passe bien par ici et n'écrive pas les voies à côté) vit dans
// `test/contrats/voiesClients.test.ts`.
//
// ⚠️ Toutes les écritures sont faites pour un `setDoc(..., { merge: true })` : le patch ne
// décrit QUE le mur touché, jamais la carte entière. Un `setDoc` sans merge, ou un patch
// reconstruit depuis l'état React, écraserait le travail d'un autre ouvreur sur un autre mur.
import { SECTION_POSITIONS, type SectionConfig, type SectionPosition } from './wallModes';

export interface PatchMurs {
  walls: Record<string, Partial<{ voies_ouvertes: boolean; sections: SectionConfig[] }>>;
}

function trier(sections: readonly SectionConfig[]): SectionConfig[] {
  return [...sections].sort(
    (a, b) => SECTION_POSITIONS.indexOf(a.position) - SECTION_POSITIONS.indexOf(b.position)
  );
}

// ⚠️ On n’écrit QUE la capacité : l’absence de blocs ne se stocke pas, elle se dérive
// (`presentationDuMur`). Et ce patch ne touche PLUS aux blocs : désactiver les blocs d’un mur
// est devenu une seconde décision, avec son propre bouton et son propre compte.
export function construirePatchVoiesOuvertes(wall: string, ouvertes: boolean): PatchMurs {
  return { walls: { [wall]: { voies_ouvertes: ouvertes } } };
}

// ⚠️ `sections` est un TABLEAU : un `merge: true` remplace un tableau en entier (il ne
// fusionne que les cartes). C'est exactement ce qu'on veut ici — l'appelant passe la liste
// complète des sections DE CE MUR, et aucun autre mur n'est touché.
export function construirePatchSections(wall: string, sections: readonly SectionConfig[]): PatchMurs {
  return { walls: { [wall]: { sections: trier(sections) } } };
}

// Pose la photo COURANTE d'une section. C'est le seul geste de « remise à zéro » du mur : la
// section change de photo, et toutes les voies qui référençaient l'ancienne quittent
// l'affichage — sans qu'un seul document de voie soit écrit.
export function appliquerPhotoSection(
  sections: readonly SectionConfig[],
  position: SectionPosition,
  photoPublicId: string,
  dateISO: string
): SectionConfig[] {
  const existe = sections.some((s) => s.position === position);
  const suivantes = existe
    ? sections.map((s) =>
        s.position === position
          ? { ...s, photo_public_id: photoPublicId, photo_updated_at: dateISO }
          : s
      )
    : [...sections, { position, photo_public_id: photoPublicId, photo_updated_at: dateISO }];
  return trier(suivantes);
}

// Déclare une section SANS photo : état normal et intermédiaire (« il faut encore que
// quelqu'un aille la photographier », §3 — le vrai obstacle du chantier).
export function ajouterSection(
  sections: readonly SectionConfig[],
  position: SectionPosition
): SectionConfig[] {
  if (sections.some((s) => s.position === position)) return trier(sections);
  return trier([...sections, { position, photo_public_id: null, photo_updated_at: null }]);
}

// ⚠️ Retirer une section est l'équivalent d'une remise à zéro définitive : ses voies cessent
// de s'afficher (leur photo n'est plus la courante de la section, puisqu'il n'y a plus de
// section). Elles ne sont PAS supprimées — l'écran doit le dire, et annoncer leur nombre.
export function retirerSection(
  sections: readonly SectionConfig[],
  position: SectionPosition
): SectionConfig[] {
  return trier(sections.filter((s) => s.position !== position));
}
