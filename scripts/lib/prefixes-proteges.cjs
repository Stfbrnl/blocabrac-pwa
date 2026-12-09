// Les préfixes Cloudinary que le nettoyage des images de blocs doit REFUSER de traiter.
//
// 🔴 POURQUOI UN REFUS, ET PAS SEULEMENT UN PRÉFIXE NON LISTÉ.
// `cleanup-orphan-boulder-images.js` ne liste que `blocabrac/boulders/`, et les photos de
// référence des sections de mur vivent sous `blocabrac/sections/` — exprès, parce qu'aucun
// document `boulders` ne les référence : un balayage les verrait comme orphelines et les
// supprimerait, emportant d'un coup **l'affichage de toutes les voies clients qu'elles
// ancrent** (une voie stocke l'identifiant de la photo de sa section au moment du tracé,
// c'est ce lien qui la fait vivre).
//
// ⚠️ Le raisonnement est juste, mais **la sauvegarde n'était qu'un préfixe non listé** :
// *ne pas regarder est une propriété de la CONFIGURATION ; refuser est une propriété du
// CODE.* Le jour où une photo de section atterrit du mauvais côté — un script de reprise,
// une main humaine, un changement de convention, une modification de la ligne
// `url.searchParams.set('prefix', …)` — le nettoyage la détruit sans rien savoir de ce
// qu'elle porte, et c'est **irréversible** (compte Cloudinary gratuit, aucun backup
// automatique).
//
// 🔴 ET CE GARDE N'A DÉLIBÉRÉMENT AUCUNE DÉROGATION, contrairement au garde anti-chute
// (`--force`). La différence est qu'une chute de références a une cause légitime connue —
// une rotation de secteur retire un mur entier d'un coup — alors qu'une photo de section
// parmi les candidates des blocs n'en a **aucune** : c'est toujours une erreur, et la seule
// réparation possible serait de reprendre toutes les photos et de laisser mourir les voies.
// Un `--force` ici ne servirait qu'à passer outre la seule chose qu'on ne peut pas défaire.

/** Préfixe des photos de référence des sections de mur (voies clients, V2.84). */
const PREFIXE_SECTIONS = 'blocabrac/sections/';

/**
 * Tout préfixe qu'un nettoyage d'images de BLOCS ne doit jamais toucher.
 * ⚠️ Ajouter ici tout nouveau dossier Cloudinary dont les ressources sont référencées
 * **ailleurs que dans la collection `boulders`** : c'est le critère, pas le nom du dossier.
 */
const PREFIXES_PROTEGES = [PREFIXE_SECTIONS];

/**
 * Rend les ressources candidates qui tombent sous un préfixe protégé.
 *
 * ⚠️ On examine la liste **des candidates**, pas celle des orphelines calculées : les
 * orphelines en sont un sous-ensemble, donc refuser sur les candidates couvre les
 * suppressions **et** attrape une erreur de configuration (un préfixe de listing élargi)
 * AVANT qu'elle puisse supprimer quoi que ce soit. Refuser sur les seules orphelines
 * laisserait passer en silence le cas où la photo de section est, par chance, référencée.
 *
 * @param {Array<{public_id?: string}|string>} candidates ressources Cloudinary, ou identifiants
 * @returns {string[]} les identifiants protégés rencontrés, dans l'ordre de la liste
 */
function ressourcesProtegees(candidates) {
  if (!Array.isArray(candidates)) return [];
  const trouvees = [];
  for (const candidate of candidates) {
    const publicId = typeof candidate === 'string' ? candidate : candidate && candidate.public_id;
    if (typeof publicId !== 'string') continue;
    if (PREFIXES_PROTEGES.some((prefixe) => publicId.startsWith(prefixe))) {
      trouvees.push(publicId);
    }
  }
  return trouvees;
}

/**
 * Le message de refus. ⚠️ Il doit DIRE ce qu'il protège et ce qu'une suppression coûterait :
 * un arrêt dont on ne comprend pas la raison se contourne, et celui-là sera lu dans le
 * journal d'une GitHub Action, des semaines après que la convention a changé.
 */
function messageDeRefus(proteges) {
  const liste = proteges.slice(0, 10).map((id) => `   - ${id}`).join('\n');
  const reste = proteges.length > 10 ? `\n   … et ${proteges.length - 10} autre(s).` : '';
  return (
    `❌ Arrêt de sécurité : ${proteges.length} ressource(s) candidate(s) portent un préfixe ` +
    `PROTÉGÉ (${PREFIXES_PROTEGES.join(', ')}).\n${liste}${reste}\n` +
    "   Ces ressources ne sont référencées par aucun document `boulders` : ce nettoyage les " +
    'verrait donc comme orphelines.\n' +
    '   Or une photo de référence de section ancre les voies tracées par les grimpeurs — la ' +
    "supprimer rend illisibles, définitivement, TOUTES les voies qu'elle porte.\n" +
    "   Aucune suppression n'a été effectuée, et ce garde n'a pas de dérogation : corriger " +
    'le rangement des ressources ou le préfixe de listing, puis relancer.'
  );
}

module.exports = { PREFIXE_SECTIONS, PREFIXES_PROTEGES, ressourcesProtegees, messageDeRefus };
