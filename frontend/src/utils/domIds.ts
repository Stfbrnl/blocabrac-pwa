// Fabrique un identifiant HTML à partir d'une donnée.
//
// 🔴 POURQUOI CE MODULE EXISTE, ET LE DÉFAUT QU'IL FERME. La règle du dépôt est de **dériver
// l'identifiant de la DONNÉE, jamais de le figer** : un littéral dans une boucle de rendu
// produit N identifiants en double, et `aria-labelledby` résout alors sur le premier pour
// toutes les lignes. Mais la dériver ne suffit pas : `aria-labelledby` est une **liste
// d'identifiants séparés par des ESPACES**. Un identifiant qui contient un espace y est donc
// lu comme DEUX identifiants, dont aucun n'existe — et le champ n'a plus aucun nom
// accessible. C'est exactement ce qui est arrivé avec les murs de cette salle, dont les noms
// s'écrivent « Dévers 40° », « Réta Adultes » : sept murs, sept champs anonymes.
//
// ⚠️ Et le défaut était INVISIBLE à la lecture du code : `id={`ajout-${wall}`}` et
// `labelId={`ajout-${wall}`}` sont bien la même expression, dérivée de la donnée, conforme à
// la règle écrite. Seul le DOM rendu le montre — c'est `test/assertNoOrphanLabels.mjs`,
// appelé depuis l'e2e, qui l'a trouvé.
//
// ⚠️ LA COLLISION EST LE SECOND RISQUE, et il ne se voit pas davantage : réduire « Dévers
// 40° » et « Dévers 40 » au même jeton rendrait deux lignes indiscernables, donc un seul nom
// accessible pour deux champs. On ne jette donc AUCUNE information : tout caractère hors de
// [a-z0-9] est remplacé par son point de code, ce qui rend la transformation injective.

/**
 * Rend un identifiant HTML sûr, dérivé de `brut` et préfixé par `prefixe`.
 * Garanti sans espace, et injectif : deux valeurs distinctes donnent deux identifiants
 * distincts.
 */
export function identifiantDepuis(prefixe: string, brut: string): string {
  const jeton = Array.from(brut)
    .map((c) => {
      const bas = c.toLowerCase();
      return /^[a-z0-9]$/.test(bas) ? bas : `-${c.codePointAt(0) ?? 0}-`;
    })
    .join('');
  return `${prefixe}-${jeton}`;
}
