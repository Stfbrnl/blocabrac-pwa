// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 bis :
// redimensionnement/compression d'une photo de mur avant envoi — UNE SEULE implémentation.
//
// 🔴 POURQUOI CE MODULE EXISTE. Cette fonction était écrite DEUX FOIS, mot pour mot, dans
// `DailyBoulderForm.tsx` et `CompetitionBoulderForm.tsx`, et le chantier des voies clients en
// demandait une troisième. Deux copies identiques dans deux écrans que personne n'ouvre
// jamais côte à côte sont exactement la forme d'échec qui a produit le diplôme sans son fond
// (10/11/2026) : l'écart ne se manifeste pas comme un écart, mais comme un résultat médiocre
// qu'on suppose normal. Et le chantier change précisément la valeur qui diverge (la
// résolution) — relever 800 à 1600 dans un seul des deux fichiers aurait rendu les photos de
// compétition deux fois moins pointables que celles du quotidien, sans que rien ne crie.
//
// ⚠️ Au lieu de recopier une troisième fois, on extrait — et `test/contrats/voiesClients.test.ts`
// exige que les trois appelants passent par ici, et qu'aucun ne garde sa propre copie.
//
// ⚠️ Ce module touche le DOM (Image, FileReader, canvas) : il n'est donc pas couvert par
// `npm test` (environnement `node`), et c'est pour ça que son filet est un contrat sur les
// sources plutôt qu'un test d'exécution.
import { LARGEUR_IMAGE_STOCKEE, QUALITE_IMAGE_STOCKEE } from './holdMarkers';

// Les défauts viennent de `holdMarkers.ts`, où vivent la résolution de stockage et le rayon
// relatif des marques : les deux ont changé dans le même geste, et doivent le rester (relever
// l'une sans l'autre rend les annotations deux fois moins visibles).
export function resizeAndCompressImage(
  file: File,
  maxWidth: number = LARGEUR_IMAGE_STOCKEE,
  quality: number = QUALITE_IMAGE_STOCKEE
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e) => {
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);

    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Impossible de créer le contexte 2D'));
        return;
      }

      // ⚠️ Une photo déjà plus petite que la cible n'est JAMAIS agrandie : l'étirer
      // n'ajouterait aucun détail pointable et gonflerait le fichier pour rien.
      const largeur = Math.min(maxWidth, img.width);
      const ratio = largeur / img.width;
      canvas.width = largeur;
      canvas.height = Math.round(img.height * ratio);

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Impossible de créer le blob'));
            return;
          }
          const lecteur = new FileReader();
          lecteur.onload = () => resolve(lecteur.result as string);
          lecteur.onerror = reject;
          lecteur.readAsDataURL(blob);
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = reject;
  });
}

// Même conversion qu'avant, extraite pour la même raison (elle était aussi en double).
export function dataUrlToFile(dataUrl: string, filename: string): File {
  const [header, base64Data] = dataUrl.split(',');
  const mimeMatch = header.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], filename, { type: mime });
}
