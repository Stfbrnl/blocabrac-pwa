// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 bis :
// taille des marques de prises sur une photo de mur, et résolution de stockage.
//
// 🔴 LE DÉFAUT MÉCANIQUE QUE RELEVER LA RÉSOLUTION DÉCLENCHE. Les formulaires d'ouvreur
// dessinaient `ctx.arc(hold.x * canvas.width, hold.y * canvas.height, 15, …)` : **les
// positions sont relatives, le rayon était absolu**. Doubler la largeur de l'image divise
// donc par deux la taille apparente des cercles — relever la résolution sans toucher à ce 15
// aurait rendu les annotations de l'ouvreur deux fois moins visibles, c'est-à-dire un
// correctif qui dégrade ce qu'il visait à améliorer.
//
// Le rayon est donc RELATIF à la largeur de l'image, et le ratio est choisi pour rendre
// exactement 15 px à 800 px de large : à la résolution d'avant, rien ne change.
//
// ⚠️ ET LES IMAGES DÉJÀ EN BASE RESTENT CUITES à 800 px avec un rayon de 15 : elles sont
// cohérentes avec elles-mêmes, on n'y touche pas. Le parc sera mixte, et c'est l'état
// correct — il n'y a rien à migrer, puisqu'un bloc d'ouvreur stocke son image annotée, pas
// ses coordonnées.
//
// ✔️ Les voies clients sont IMMUNISÉES contre ce défaut : elles ne cuisent rien, elles
// composent la photo de section et les coordonnées AU RENDU. C'est un argument de plus pour
// l'ancre photo.

// Largeur de référence historique, et rayon historique : le ratio en découle.
const LARGEUR_REFERENCE = 800;
const RAYON_REFERENCE = 15;

export const RAYON_RELATIF = RAYON_REFERENCE / LARGEUR_REFERENCE;

// 🔴 Résolution de STOCKAGE, relevée d'office (§2 bis) — et pas seulement pour les photos de
// section : « le pointage est un défaut EXISTANT », signalé par l'utilisateur comme une gêne
// notable dès que des prises sont proches, sur les blocs d'ouvreur aussi. Un problème de
// spray emploie 10 à 15 prises là où les cercles étaient calibrés pour quatre, et le spray
// lui-même porte une centaine de prises : désigner la bonne parmi cent voisines sur un
// téléphone est un autre geste que les lire.
//
// ⚠️ STOCKER HAUT, SERVIR DÉRIVÉ — deux décisions, pas une. Cloudinary sert des tailles
// dérivées par paramètre d'URL (`getBoulderImageUrl` prend déjà une variante : `thumb` dans
// les listes, `full`/`marking` sur les écrans de détail et de marquage), donc relever la
// résolution stockée ne charge PAS les listes. Sans cette seconde moitié, treize blocs de mur
// à pleine résolution dans une liste, c'est plusieurs mégaoctets sur le wifi de la salle —
// exactement le coût que la migration Cloudinary avait éliminé.
export const LARGEUR_IMAGE_STOCKEE = 1600;

// Qualité JPEG conservée telle quelle : c'est la RÉSOLUTION qui manquait au pointage, pas la
// compression, et monter les deux ferait dépasser le plafond de 2 Mo d'`imageStorage.ts`.
export const QUALITE_IMAGE_STOCKEE = 0.7;

// Rayon d'une marque de prise, en pixels, pour une image de largeur donnée.
// Le plancher évite une marque invisible sur une vignette.
export function rayonMarqueur(largeurImage: number): number {
  if (!Number.isFinite(largeurImage) || largeurImage <= 0) return RAYON_REFERENCE;
  return Math.max(4, Math.round(largeurImage * RAYON_RELATIF));
}

// Épaisseur du tracé semi-transparent reliant la progression, dérivée du même ratio : un
// trait d'épaisseur fixe aurait exactement le même défaut que le rayon fixe.
export function epaisseurTrace(largeurImage: number): number {
  return Math.max(2, Math.round(rayonMarqueur(largeurImage) / 2));
}
