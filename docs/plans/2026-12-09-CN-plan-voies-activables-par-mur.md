# Rendre les voies activables mur par mur, sans perdre les blocs

**Pour ClaudeCode — 9 décembre 2026, 19 h**

Objectif : qu'un mur puisse **accueillir des voies clients tout en gardant ses blocs ouverts**.
Aujourd'hui, d'après le retour V2.84, les deux sont liés — passer un mur en « pan » propose de
désactiver ses blocs, et `ClientDaily` y renvoie vers les voies *« au lieu d'une liste de blocs
vide »*.

⚠️ **Ce plan est écrit contre un récit, pas contre du code** : `wallModes.ts` et `app_config/murs`
n'apparaissent pas dans la source synchronisée. Les deux lectures du §1 sont donc **bloquantes**,
et si elles contredisent ce qui suit, c'est ce document qui a tort.

---

## §0 🔴 Pourquoi ce soir, et pas demain

**Rien n'est encore configuré.** Les sections du 40° ne sont pas déclarées, aucun mur n'a de
mode, aucune voie n'existe. Donc ce changement est **du code pur, sans migration de données**.

**La fenêtre se referme au premier mur configuré.** Dès que `app_config/murs` porte un mode, le
même changement devient une migration — à écrire, à simuler, à vérifier. ⚠️ **Ne pas déclarer les
sections du 40° avant d'avoir livré ceci.**

---

## §1 Deux lectures bloquantes, avant d'écrire une ligne

1. **`app_config/murs` existe-t-il en production, et un mur porte-t-il un mode ?** Si la réponse
   est « non » aux deux, le §0 tient et il n'y a aucune migration. Si un mur est déjà configuré,
   **arrêter et me le dire** : le plan change.
2. **Que stocke réellement `wallModes.ts` ?** Un énuméré `mode` ? Deux champs ? Et `ClientDaily`
   teste quoi exactement pour décider de renvoyer vers les voies ?

---

## §2 Le changement : une capacité stockée, une présentation DÉRIVÉE

Le défaut de conception actuel est une confusion entre deux choses indépendantes :

| | nature |
|---|---|
| « les voies clients sont ouvertes sur ce mur » | une **capacité**, décidée par l'ouvreur |
| « ce mur n'a plus de blocs » | une **conséquence du spray**, pas de la capacité |

**Ce qu'on stocke :** un seul champ par mur, `voies_ouvertes: boolean`, à côté des sections et de
leurs photos. Le 40° l'a, le Güllich l'a, et le Güllich garde ses vingt et un blocs.

🔴 **Ce qu'on ne stocke PAS : l'absence de blocs.** Elle se **dérive** — un mur dont les voies
sont ouvertes et qui n'a **aucun bloc actif** présente les voies à la place de la liste vide.
Sinon il présente ses blocs, avec les voies offertes à côté.

> ⚠️ **C'est la règle déjà retenue pour le tri par couleur de l'écran de compétition :** *une
> condition dérivée de la donnée ne peut pas mentir, un réglage peut être posé à tort.* Et elle
> corrige ici un défaut latent du modèle actuel : un mur laissé en « pan » puis re-ouvert avec
> des blocs continuerait à renvoyer vers les voies, en cachant des blocs vivants — la classe des
> blocs fantômes de la grotte, le 5 novembre.

**Et le geste de désactivation se détache.** « Ce mur devient un pan : désactiver ses N blocs ? »
reste exactement ce qu'il est aujourd'hui — une proposition qui relit la base et annonce son
compte — mais il **cesse d'être une conséquence** de l'ouverture des voies. Deux boutons, deux
décisions.

✔️ **Et le mode « spray » ne disparaît pas, il devient une combinaison** : voies ouvertes **plus**
aucun bloc actif. Aucun vocabulaire perdu, une notion de moins à stocker.

---

## §3 Pourquoi « sans rien casser » est tenable ce soir, malgré les règles

⚠️ La leçon de novembre dit qu'un déploiement de **règles** est le dangereux : il s'applique
**immédiatement, côté serveur, à tous les clients y compris les anciens bundles**, et fait
échouer en silence les écritures de ceux qui n'ont pas mis à jour.

🔴 **Elle ne s'applique pas ici, et il faut savoir pourquoi plutôt que l'espérer.** Les clauses
modifiées ne gouvernent que `app_config/murs`, `client_routes` et `client_route_ascents` — **trois
chemins dans lesquels aucun bundle, ancien ou neuf, n'écrit aujourd'hui**, puisque la
fonctionnalité n'a jamais été activée. Le rayon est donc nul.

⚠️ **Condition expresse** : si le diff touche une règle **en dehors** de ces trois chemins, la
leçon redevient valable et le déploiement attend la fermeture. À vérifier sur le diff, pas sur
l'intention.

**Et le voyant d'activité de V2.81.1 répond à la question « y a-t-il une séance en cours ? »** —
le consulter coûte une lecture.

---

## §4 Les tests, et le signal à surveiller

- **Un mur voies ouvertes + blocs actifs affiche ses blocs**, et propose les voies à côté. C'est
  le cas Güllich, et il n'existe pas aujourd'hui.
- **Un mur voies ouvertes + zéro bloc actif présente les voies.** C'est le cas 40°.
- 🔴 **Un mur voies ouvertes, zéro bloc actif, puis un bloc réactivé, repasse en présentation de
  blocs sans qu'on ait touché à sa configuration.** C'est l'assertion qui distingue une
  présentation **dérivée** d'un mode **stocké** — sans elle, les deux implémentations passent.
- **Un mur sans voies ouvertes se comporte exactement comme avant.** ⚠️ Clause d'absence : c'est
  l'état de six murs sur sept, et c'est la garantie du « sans rien casser ».
- **Signal d'alarme :** seuls les tests portant sur le mode des murs doivent rougir. Si un test de
  blocs, de classement ou de compétition bouge, quelque chose d'autre a été touché.

---

## §5 L'ordre de ce soir

1. Les **deux lectures** du §1.
2. Le changement, et les tests.
3. **Pousser et déployer** — `--only hosting` **et** `--only firestore:rules`, ensemble, sous la
   condition du §3.
4. **Vérifier la version servie** (`verify-deploy-servi.cjs`).
5. **Puis seulement** : déclarer les sections du 40°, téléverser sa photo, et essayer le
   téléversement de bout en bout — ce geste n'a **jamais** été exercé en vrai (l'e2e sert un PNG
   fabriqué), et c'est la brique sans laquelle rien ne fonctionne.
6. Le Güllich ensuite, en ouvrant ses voies **sans** toucher à ses blocs.

⚠️ **Le topo vient d'être régénéré avec le vocabulaire « mode pan ».** Il redevient faux à ce
changement — une ligne client, une ligne ouvreur. À refaire dans le même lot, sinon il décrira un
modèle qui n'existe plus, le jour même où il a été imprimé.

---

## §6 Ce que ce plan ne touche pas

Ni les points, ni les badges, ni la saison, ni le barème — une voie client ne rapporte toujours
rien. Ni le correctif du garde de `cleanup-orphan-boulder-images.js`, ni les quatre mesures au
téléphone : ils restent au plan des correctifs, et ils ne bloquent pas celui-ci.
