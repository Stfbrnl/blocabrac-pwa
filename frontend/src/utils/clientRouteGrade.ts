// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 bis / §5 :
// les DEUX cotations d'une voie client, et aucune arbitrée.
//
// Le créateur propose, la communauté propose. Quand les deux divergent — le créateur dit
// rose, dix grimpeurs disent bleu — ON AFFICHE LES DEUX, ÉTIQUETÉES, sans moyenne et sans
// arbitrage. Trancher est le travail de l'ouvreur, et seulement s'il promeut la voie en bloc
// officiel (ce que la v1 ne fait pas, §7).
//
// 🔴 LA COTATION DE CONSENSUS NE SE CALCULE PAS DANS LA LISTE. Cinquante voies × dix
// ascensions, c'est cinq cents lectures pour afficher une liste — alors que le contest réel,
// l'usage le plus lourd jamais observé, a coûté 3 731 lectures sur la journée. Le consensus
// se lit À L'OUVERTURE D'UNE VOIE, et d'une seule : une dizaine de lectures, bornées, au
// moment où le grimpeur s'y intéresse. Dans la liste, on affiche la cotation proposée par le
// créateur, qui est sur le document de la voie et ne coûte rien de plus.
//
// ⚠️ Module PUR : aucun import Firestore.

export interface AscensionCotante {
  proposed_grade?: string | null;
}

export interface ConsensusCotation {
  // Nombre d'avis RÉELLEMENT exprimés — jamais le nombre d'ascensions : un grimpeur peut
  // enregistrer sa réussite sans proposer de cotation, et compter son silence comme un avis
  // gonflerait le dénominateur. ⚠️ Un taux annonce son dénominateur ; un consensus annonce
  // le sien.
  nombreAvis: number;
  detail: Record<string, number>;
  // Peut contenir PLUSIEURS couleurs : à égalité parfaite, on ne tranche pas (même doctrine
  // que les ex æquo des classements, où l'égalité est l'état normal et non un cas limite).
  majoritaires: string[];
}

// `ordreCouleurs` est injecté (les valeurs de `colorGrades`) : il ne sert qu'à rendre
// l'affichage d'une égalité STABLE — du plus facile au plus dur — jamais à départager.
export function resumerCotations(
  ascensions: readonly AscensionCotante[],
  ordreCouleurs: readonly string[]
): ConsensusCotation {
  const detail: Record<string, number> = {};
  let nombreAvis = 0;
  for (const a of ascensions) {
    const grade = a.proposed_grade;
    if (typeof grade !== 'string' || grade.length === 0) continue;
    detail[grade] = (detail[grade] ?? 0) + 1;
    nombreAvis += 1;
  }
  const max = Object.values(detail).reduce((m, n) => (n > m ? n : m), 0);
  const majoritaires = Object.keys(detail)
    .filter((couleur) => detail[couleur] === max)
    .sort((a, b) => {
      const ia = ordreCouleurs.indexOf(a);
      const ib = ordreCouleurs.indexOf(b);
      // Une couleur hors du vocabulaire (document ancien ou forgé) passe en fin, sans être
      // écartée : la masquer reviendrait à perdre un avis en silence.
      return (ia === -1 ? ordreCouleurs.length : ia) - (ib === -1 ? ordreCouleurs.length : ib);
    });
  return { nombreAvis, detail, majoritaires: max === 0 ? [] : majoritaires };
}

export interface EntreeDoubleCotation {
  creatorName: string;
  creatorGrade: string;
  consensus: ConsensusCotation;
}

// Texte « proposée par X : rose · 10 avis : bleu » — composé ici, et jamais en ligne dans un
// composant (doctrine « tout artefact destiné à sortir de l'application se compose dans une
// fonction pure » : la couverture de tests s'arrête au bord des `.tsx`).
//
// ⚠️ Pas de moyenne, pas de « vraie » cotation : les deux parts gardent leur étiquette, et la
// part communautaire annonce combien d'avis la portent.
export function formaterDoubleCotation(
  entree: EntreeDoubleCotation,
  libelleCouleur: (valeur: string) => string
): string {
  const part1 = `proposée par ${entree.creatorName} : ${libelleCouleur(entree.creatorGrade)}`;
  if (entree.consensus.nombreAvis === 0) return part1;
  const avis = entree.consensus.nombreAvis === 1 ? '1 avis' : `${entree.consensus.nombreAvis} avis`;
  const couleurs = entree.consensus.majoritaires.map(libelleCouleur).join(' ou ');
  return `${part1} · ${avis} : ${couleurs}`;
}

// Nombre de grimpeurs ayant déclaré avoir RÉUSSI la voie — lu dans la même passe bornée que
// le consensus, et jamais stocké sur le document de la voie.
//
// ⚠️ POURQUOI PAS UN COMPTEUR SUR LA VOIE (§4) : un compteur de répétitions sur le document
// de la voie ferait écrire chaque grimpeur dans un document qu'il ne possède pas. C'est
// exactement ce que le motif `classement_profiles` interdit — « c'est le grimpeur SOURCE qui
// recopie son propre résumé ». Un document d'ascension par grimpeur garde chaque écriture
// chez son propriétaire, et les règles restent triviales.
export function compterReussites(ascensions: readonly { success?: boolean }[]): number {
  return ascensions.filter((a) => a.success === true).length;
}
