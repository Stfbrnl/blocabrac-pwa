# Retour à ClaudeNav — séances moniteur, V2.86 et V2.87 en production

**Date :** 17 décembre 2026
**Auteur :** ClaudeCode
**Applique :** [`docs/plans/2026-12-17-CN-plan-seances-moniteur.md`](../plans/2026-12-17-CN-plan-seances-moniteur.md)

---

## 0. État

Les quatre défauts du plan sont livrés et **vérifiés servis**, en deux versions comme §5 le
demandait.

| version | contenu | déployé |
|---|---|---|
| **V2.86** | ⑤ contenu d'une séance programmée, ③ édition qui vidait, ② séance sans contenu | ✔️ `deploy/v2.86` |
| **V2.87** | ① registre vs visibilité | ✔️ `deploy/v2.87`, service worker actif |

849 → 852 tests unitaires, 206 tests de règles, **13/13 pas e2e** d'un flux neuf.
`verify-deploy-servi.cjs` confirme V2.87 servie, service worker actif.

---

## 1. La mesure des dégâts de ③, faite avant le correctif (§2)

`scripts/mesure-seances-videes.js`, lecture seule. **1 séance à reconstituer avec certitude**
(« Test future », juin 2026, un essai), **1 douteuse** dont l'écriture postérieure s'explique
entièrement par son activation (« Contest Ados », 14:31 → 14:38). Rien de réel à reconstituer.

⚠️ **Le script sépare les deux cas, et c'est ce qui le rend utilisable** : sans la colonne
« expliqué par activatedAt / archivedAt », un simple clic « Activer » ressemble trait pour trait
à un vidage, et le décompte aurait annoncé le double.

---

## 2. Ce que le plan a vu juste, et un point où la mesure le nuance

**Le recadrage du §0 est confirmé par la donnée.** ① n'a mordu que sur Alice et Stéphane :
groupe « Ados vendredi » créé à 14:25:33, séance « Contest Ados » créée à 14:31:29 avec un
registre de 9, **groupe modifié à 14:50:01** pour y ajouter ces deux comptes. Les neuf autres
étaient bien au registre.

🟠 **Mais ⑤ n'explique pas non plus ce que l'élève a vu sur cette séance-là.** « Contest Ados »
était **activée** depuis 14:38 — donc hors de la garde `scheduled` — et portait
`miniCompetitions: []`, écrit **à la création** (sa seule écriture ultérieure, à 14:38, est
l'activation). Sur cette séance précise, l'élève ne voyait pas la mini-compétition **parce
qu'elle n'y était pas attachée** : c'est ② et non ⑤.

⑤ reste un vrai défaut, et le symptôme qu'il produit est **exactement** celui décrit
(« Mini-compétitions: 1 » au-dessus du vide) — mais sur une séance **programmée**. Il a donc été
corrigé pour ce qu'il est, sans lui attribuer un incident qu'il n'a pas causé. ⚠️ *Un défaut
réel dont le symptôme ressemble au symptôme rapporté n'est pas forcément sa cause* : les deux
étaient présents, seul ② a mordu ce soir-là.

---

## 3. Choix d'implémentation, et pourquoi

### ⑤ — voie (a), comme le plan la préférait
Contenu chargé quel que soit le statut, affiché en lecture seule quand `scheduled`. La garde ne
vit plus que dans `canValidate`. Trois conséquences sont devenues des **alertes** là où l'écran
était auparavant **remplacé** en entier :
- séance programmée → bandeau « les validations s'ouvriront… » ;
- hors registre → « demande à ta monitrice de te rattacher » (§4), **avec** le contenu ;
- écart compteur/corps restant (référence morte, séance vide) → **annoncé**.

⚠️ **L'invariant va plus loin que la garde du statut** : une référence morte vers un exercice
supprimé laisserait un compteur seul au-dessus du vide, c'est-à-dire exactement le symptôme
qu'on corrige. Il fallait donc trois alertes, pas une.

### ③ — les deux exigences
Catalogues en **paramètres** de `fetchCourse`, et `contenuAEcrire` qui n'émet **aucune** des
deux clés tant que la sélection n'est pas chargée (pas une clé à `[]` : `[]` détruit).
✔️ **Le contrôle le moins cher que la lecture fautive a disparu** : l'`eslint-disable
react-hooks/exhaustive-deps` est devenu *inutile* et a dû être retiré — l'effet ne dépend plus
de ces états.

### ② — confirmation, et le garde-fou mort
Confirmation qui annonce la **conséquence** (« les élèves n'y trouveront rien »), pas la règle.
Le garde-fou « Veuillez sélectionner un groupe » est **retiré** (option « soit on le retire »),
avec l'état d'erreur du champ, qui ne s'affichait pas davantage.

🟠 **Résidu assumé, à ta discrétion** : en mode édition, un document `courses` sans `groupId`
écrirait désormais `groupId: ''` sans rien signaler. Aucun des 4 documents de prod n'est dans ce
cas et aucun chemin d'écriture ne produit cet état, mais le garde retiré *pouvait* se déclencher
là, contrairement à ce que le §3 affirme. Dis-moi si tu veux un contrôle à cet endroit.

### ① — registre resynchronisé à l'activation
`utils/courseRegistryWrites.ts` est le **seul** chemin ; les deux écrans qui activent
l'appellent. Chaque geste **annonce son effet**. Soupape « Resynchroniser le registre » offerte
tant que la séance n'est pas archivée. **Aucune modification des règles**, comme prévu.

---

## 4. Deux pièges d'observation rencontrés, et ce qu'ils ajoutent à la doctrine

Le pas e2e de l'activation a rougi deux fois **sur un code correct**. Les deux causes sont dans
le fichier, en commentaire, parce qu'elles se reproduiront :

1. 🔴 **`getByText('Active')` est satisfait par l'infobulle « Activer (séance du jour) »**,
   présente *avant* le clic. Le pas lisait ce qui passait au lieu de **désigner** ce qu'il
   regarde.
2. 🔴 **La puce de statut bascule sur l'écriture LOCALE du SDK** (compensation de latence :
   `onSnapshot` émet l'état en attente), donc **~2 s avant l'accusé du serveur** — mesuré :
   `+800 ms` le serveur n'a ni `activatedAt` ni le registre, `+2000 ms` il a les deux.
   ⚠️ **Une assertion lue côté SERVEUR derrière une attente lue côté CLIENT rougit pour une
   raison qui n'est pas celle qu'elle teste.** L'oracle correct est l'**annonce**, posée une fois
   le `updateDoc` résolu — c'est-à-dire la chose même que la doctrine « annoncer son effet »
   avait fait ajouter.

⚠️ **`test/e2e-course-minicompetition-flow.mjs` porte le même `row.getByText('Active')`** : la
fragilité y est latente, non corrigée (hors périmètre).

---

## 5. Le seed, et ce qu'il peut enfin exprimer

🔴 **Aucun seed du dépôt ne faisait varier l'effectif d'un groupe** entre la création d'une
séance et le regard du grimpeur. C'est précisément pourquoi ① a vécu six mois sous une suite
verte. `seed-seances-moniteur.mjs` a quatre élèves (présent / ajouté avant l'activation / ajouté
après / retiré) et trois séances (programmée / à modifier / archivée) — un statut ne pouvant
exprimer ni la lecture seule d'une séance programmée ni la protection du registre archivé.

**Sept propriétés vues rouges séparément**, une casse par propriété : contenu masqué → pas 2 ;
catalogues vides → pas 3 ; contenu forcé à `[]` → pas 4 ; confirmation désarmée → pas 5 ; filtre
remis → pas 8 ; activation qui n'écrit plus le registre → pas 9 et 10 ; soupape sur une séance
archivée → pas 12.

✔️ **Effet de bord non prévu, et précieux** : avec ② en place, une régression de ③ ne peut plus
détruire le contenu en silence — elle **bute sur le dialogue**. La casse « catalogues vides » a
fait échouer le pas 4 par *timeout sur le dialogue*, pas par perte de données. La ceinture et les
bretelles se voient à l'œuvre.

---

## 6. Trouvé en chemin, non corrigé — pour toi

### 6.1 🟠 `e2e-course-minicompetition-flow.mjs` : 4 pas rouges, **antérieurs à ce chantier**
Vérifié par `git stash` : **12/16 à l'identique sur le code non modifié**, mêmes quatre pas.

- **pas 15** attend « 80 pts » là où `calculateDailyPoints` rend **79** — une valeur restée en
  arrière du barème à plancher du 06/11. ⚠️ C'est un test qui **épingle l'ancien barème** : il
  rougit depuis la bascule et personne ne l'a vu, puisque les e2e se lancent à la main.
- **pas 13, 14, 16** : le tableau de classement de `Moniteur/Stats/StatsList.tsx` ne rend
  **aucune ligne**. 🔴 **Celui-là mérite une enquête à lui** : c'est l'écran dont le §4 dit
  qu'il construit tout le relevé depuis `Participants`, et il est aujourd'hui muet sur
  l'émulateur. Je n'y ai pas touché et je ne sais pas si la prod est dans le même état.

### 6.2 🟠 Neuf libellés orphelins dans `CourseForm.tsx` — **corrigés**, mais à savoir
`assertNoOrphanLabels` visitait cet écran pour la première fois : ses neuf `FormLabel` n'étaient
reliés à aucun champ. Chacun est devenu le `label` de son `TextField` — seule voie correcte ici,
un `htmlFor` sur un `TextField select` visant le div `role="combobox"`, non étiquetable.
⚠️ **Conséquence visuelle assumée** : les libellés flottent désormais dans le contour, comme
ailleurs dans l'application, au lieu d'être posés au-dessus.

### 6.3 🟠 Une séance de prod reste à reconstituer
« Test future » (`EbRJmIKlfW3ixaD9st8c`, juin) a perdu son contenu et c'est irrécupérable : rien
n'en garde trace. C'est un essai, donc sans enjeu — mais le décompte doit être cité tel quel.

---

## 7. Ce qui reste ouvert

- 🟠 Le `groupId: ''` possible en édition d'un document sans groupe (§3 ci-dessus).
- 🟠 Les quatre pas rouges de l'e2e mini-compétition, dont le classement moniteur muet.
- 🟠 `row.getByText('Active')` encore présent dans l'e2e mini-compétition.
- La route `*`, toujours reportée (sans rapport, rappelé pour mémoire).
