# Plan — Séances moniteur : contenu invisible et registre figé

**Date :** 17 décembre 2026
**Auteur :** ClaudeNav (revue d'architecture)
**Destinataire :** ClaudeCode
**Fait suite à :** ton enquête du 17/12 (quatre défauts empilés ①–④)

---

## 0. Recadrage : la plainte d'Alice n'est pas ①

Ton enquête est juste et ta méthode l'est plus encore — émulateur pour les
règles, navigateur piloté pour l'écran, chronologie à la minute. Mais un fait
tombé après ton handoff déplace la cible :

> **Un élève d'Alice a vérifié hier : il avait bien accès à la séance, et ne
> voyait pas la mini-compétition.**

Donc ① (instantané figé) n'est **pas** ce qu'Alice a rapporté. Elle a décrit
comme « ils ne voient pas la séance » ce qui était « ils ne voient pas la
mini-compétition ». ① est réel, mais il n'a mordu que sur **elle et Stéphane** —
les deux ajoutés au groupe après la création, donc les deux seuls à ne rien
voir. Il reste à corriger, mais il n'est plus l'urgence.

Au passage, cela clôt une suspicion : les deux séances de juin portent
`Participants: []`. Le défaut date de juin, **ce n'est pas une régression du
déploiement de règles de décembre**.

---

## 1. ⑤ — Le défaut non relevé : le contenu est supprimé tant que la séance est programmée

`frontend/src/pages/Client/Courses/ClientCourseSession.tsx:181`

```js
if (status !== 'scheduled' && miniCompetitionIds.length > 0) {
```

Les mini-compétitions ne sont **chargées que si la séance est activée**. Le
compteur, lui, s'affiche sans condition :

```js
// ligne 221
miniCompetitionsCount: miniCompetitionIds.length,
// ligne 487
{session.miniCompetitionsCount > 0 && (<Typography>Mini-compétitions: {...}</Typography>)}
```

**Conséquence sur une séance programmée :** l'élève lit « Mini-compétitions: 1 »
puis **rien**. Le compteur contredit le corps de la page, et aucun message
n'explique pourquoi. C'est, mot pour mot, le symptôme rapporté hier.

La garde elle-même est légitime — on ne valide pas avant le coup d'envoi. C'est
sa **présentation** qui est fautive.

### Correctif demandé

Invariant : **un compteur non nul ne doit jamais surplomber un corps vide.**

Deux voies, au choix, la première préférée :

- **(a)** charger les mini-compétitions et les exercices quel que soit le
  statut, et les afficher en **lecture seule** quand `status === 'scheduled'`
  (titres, blocs, murs et numéros visibles ; aucun contrôle de validation),
  avec un bandeau « Les validations s'ouvriront dès que la monitrice aura
  activé la séance. » L'élève voit ce qui l'attend, ce qui est l'intérêt même
  d'une séance à venir.
- **(b)** si tu préfères ne pas payer les lectures en amont, alors **supprimer
  aussi le compteur** tant que le statut est `scheduled`, et le remplacer par
  la même phrase.

Appliquer le même traitement aux **exercices** (`exercisesCount`,
ligne 486) : le défaut y est identique par construction.

---

## 2. ③ — La modification d'une séance vide son contenu

Confirmé par ta mesure en navigateur. Le mécanisme, pour mémoire :
`CourseForm.tsx:172` lance `Promise.all([…fetchExercises, fetchMiniCompetitions])
.then(fetchCourse)`, et `fetchCourse` filtre sur les états `exercises` /
`miniCompetitions` **capturés dans la même fermeture**, donc encore `[]`. Puis
`handleSubmit` écrit inconditionnellement, ligne 198-199 :

```js
exercises: selectedExercises.map(ex => ex.id),
miniCompetitions: selectedMiniCompetitions.map(mc => mc.id),
```

Toute modification — changer l'heure, corriger un titre — retire donc son
contenu à la séance, **en silence**.

### Correctif demandé

Deux exigences, pas une :

1. **Réparer l'ordonnancement** : `fetchCourse` doit recevoir les listes
   fraîchement chargées en **paramètres**, et non les relire dans la fermeture.
2. **Ceinture et bretelles** : en mode édition, n'écrire `exercises` et
   `miniCompetitions` que si la sélection a effectivement été chargée. Un
   `updateDoc` ne doit jamais pouvoir vider un champ qu'on n'a pas lu.

### Mesure des dégâts déjà faits

⚠️ Ce défaut est **rétroactivement destructeur** : chaque séance modifiée depuis
sa mise en service a déjà perdu son contenu, sans trace. Avant correctif,
compte en lecture seule les séances portant `exercises: []` **et**
`miniCompetitions: []` **et** une écriture postérieure à `createdAt`. Ce
décompte dit combien de séances il faudra reconstituer à la main — et il faut
le faire **avant** le correctif, car après, on ne distinguera plus une séance
vidée d'une séance vide.

---

## 3. ② — Le formulaire laisse enregistrer une séance sans contenu

« Contest Ados » porte `miniCompetitions: []`, écrit à la création : la
mini-compétition existait depuis quatre minutes mais n'a pas été sélectionnée,
et rien ne l'a signalé.

### Correctif demandé

À l'enregistrement, si `exercises` **et** `miniCompetitions` sont tous deux
vides, demander une confirmation explicite : « Cette séance ne contient ni
exercice ni mini-compétition. Les élèves n'y trouveront rien. Enregistrer
quand même ? » Une séance vide reste légitime (une séance libre), donc un
blocage dur serait faux — c'est une confirmation, pas une interdiction.

Le garde-fou existant, `CourseForm.tsx:183` (« Veuillez sélectionner un
groupe. »), ne peut quant à lui **jamais** se déclencher : la présélection
automatique ligne 98-99 remplit toujours `groupId` dès que la monitrice a au
moins un groupe. Soit on le retire, soit on le remplace par ce qu'il devrait
faire — mais ne pas le laisser donner l'illusion d'une validation.

---

## 4. ① — Registre et visibilité : séparer les deux rôles de `Participants`

**La dérivation pure est refusée**, pour deux raisons mesurées dans le dépôt.

### Pourquoi ta proposition ne tient pas en l'état

**(i) Il n'existe aucun événement d'archivage sur lequel figer.**
`archivedAt` n'est écrit que par un clic manuel — `CoursesList.tsx:142` et
`CourseDetail.tsx:120`. L'archivage **automatique** à date + 1 jour est
entièrement calculé dans `getSessionStatus`, sans la moindre écriture. Et il
n'y a pas de Cloud Functions, par contrainte fondatrice. Le figement ne
couvrirait donc que les rares séances archivées à la main ; toutes les autres
dériveraient du groupe courant indéfiniment.

**(ii) `Participants` n'est pas un filtre d'affichage, c'est le registre.**
Tu écris que `CourseDetail` « ne fait qu'en afficher le compte ». En réalité
`StatsList.tsx:518` construit **tout le relevé du moniteur** depuis ce tableau,
et le code porte l'invariant en clair :

```js
// Les LIGNES viennent des participants de la séance, jamais des résultats.
const participants = seanceCourante.Participants.map((uid) => ({ ... }));
```

C'est délibéré, et c'est juste : un élève qui n'a rien tenté garde sa ligne, et
une ligne vide **dit quelque chose**. Dériver le tableau inverse cet invariant —
un élève qui quitte le groupe s'efface de tous les relevés passés, et le suivi
du moniteur réécrit son histoire en silence.

### Ce qu'il faut faire à la place

Les deux rôles n'ont aucune raison de partager un champ.

**Visibilité → appartenance au groupe.** Supprimer le filtre
`ClientCourses.tsx:101` :

```js
.filter(session => session.Participants.includes(user.uid));   // ← à retirer
```

L'écran interroge déjà `Groups` où `students array-contains uid`, puis `courses`
où `groupId ==`. La visibilité devient donc correcte **par construction, sans
une lecture de plus**, et elle s'aligne enfin sur la règle Firestore, qui
autorise déjà tout élève du groupe à lire la séance. L'asymétrie
règle/écran disparaît.

**Registre → `Participants`, resynchronisé à l'activation.** `handleActivate`
(`CoursesList.tsx`) écrit déjà `{ activatedAt }` ; il écrit `Participants` dans
la **même** écriture, depuis les `students` du groupe à cet instant. C'est le
seul moment qui écrit déjà *et* qui veut dire quelque chose : « voici qui
compose la séance d'aujourd'hui ».

**Avantage décisif, à ne pas manquer :** cette variante **ne touche pas aux
règles**. La clause d'`optedOut` repose sur
`resource.data.Participants.hasAny([request.auth.uid])` et
`!('activatedAt' in resource.data)` — elle reste exacte, puisque `Participants`
est juste au moment de l'activation. La dérivation pure, elle, aurait forcé un
`get()` supplémentaire dans `courses/update`, sur un jeu de règles dont on
surveille déjà le budget d'expressions.

**Conséquence à assumer explicitement :** un élève ajouté au groupe **après**
l'activation verra la séance mais ne pourra pas valider —
`ClientCourseSession.tsx:469` conditionne `canValidate` à `isParticipant`.
C'est le comportement correct (il n'était pas de la séance), et il doit être
**dit** à l'écran plutôt que subi : « Tu n'étais pas inscrit à cette séance ;
demande à ta monitrice de te rattacher. »

**Soupape :** un bouton « resynchroniser le registre » dans la fiche de séance,
visible au moniteur tant que la séance n'est pas archivée. Cette fois comme cas
limite, et non comme mécanisme principal.

---

## 5. Ordre de livraison

1. **La mesure des dégâts de ③**, avant tout correctif (§2).
2. **③ et ⑤** ensemble : ce sont les deux qui expliquent la plainte réelle.
3. **②** dans la foulée, c'est mécanique.
4. **①** ensuite, séparément, avec son propre déploiement.

Les trois premiers sont des déploiements de **code** ; ① aussi, puisqu'on a
choisi la variante sans modification de règles.

---

## 6. Vérifications attendues

- Une séance **programmée** portant une mini-compétition : l'élève voit son
  contenu (ou l'explication), jamais un compteur seul.
- Une séance portant 1 exercice et 1 mini-compétition, **modifiée** (changer
  l'heure seulement) : le contenu est intact après enregistrement.
- Un élève **ajouté au groupe après** la création d'une séance non activée :
  il voit la séance, et il est au registre après activation.
- Un élève **ajouté après l'activation** : il voit la séance, ne peut pas
  valider, et lit pourquoi.
- Un élève **retiré du groupe** : il disparaît des séances à venir et **reste**
  au relevé des séances passées. C'est le test qui protège le registre.
