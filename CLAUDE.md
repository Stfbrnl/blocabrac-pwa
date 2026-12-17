# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Blocabrac PWA: a French climbing-gym management app (Firebase project `blocabrac`, hosting at `blocabrac.web.app`). React + TypeScript + Vite + MUI frontend, no backend server — the frontend talks directly to Firestore/Auth, with all access control enforced in `firestore.rules`. There are no Cloud Functions.

## Commands

All commands run from `frontend/` (the actual app lives there, not at repo root):

```bash
npm run dev              # Vite dev server
npm run build            # tsc -b && vite build — always run before considering a change done
npm run lint             # eslint .
npm test                 # vitest run — fast unit tests (src/**/*.test.ts), no external deps
npm run test:watch       # vitest in watch mode
npm run test:rules       # Firestore security-rules tests, requires the Firebase emulator (needs Java)
```

- Run a single unit test file: `npx vitest run src/utils/climbingPoints.test.ts`
- `npm run test:rules` wraps `firebase-tools emulators:exec` around `vitest --config vitest.rules.config.ts` (tests live in `frontend/test/`, not `frontend/src/`) — this is why it's a separate npm script and a separate vitest config from `npm test`.
- Deploy from the repo root (not `frontend/`): `npx firebase-tools deploy --only hosting` or `--only firestore:rules` (or both) — `firebase.json` points hosting at `frontend/dist`. `firebase login` needs a real interactive terminal, not this CLI's sandboxed shell.
- ⚠️ **Rebuild *after* bumping `package.json`'s `version`, immediately before the hosting deploy — never deploy a `dist/` built before the bump.** `npm run build` embeds `__APP_VERSION__` as a literal string in the output; a `dist/` built earlier in a session still carries the *previous* version number no matter what `package.json` says when `firebase deploy` runs, since the deploy just uploads whatever is already in `frontend/dist`. Caught in V2.65 (17/09/2026): a session built, then bumped the version, then deployed the stale pre-bump `dist/` — the update banner correctly offered a new version (new file hashes, so the service worker did detect a change) but the Navbar still showed the old number after "Mettre à jour", confusing enough on its own to look like the banner mechanism was broken when it wasn't. If a deploy ever needs re-running after a late version bump, rebuild first — don't assume the existing `dist/` is current just because it built successfully earlier in the same session.
- `cd frontend && npm run docs` régénère **les quatre documents générés** de `public/docs/` (les deux topos, l'affiche du barème, le diplôme vierge) et réécrit leurs estampilles. ⚠️ **À lancer après tout bump de version**, et après toute modification d'une source `*-source.html` ou d'un code dont un document publie le résultat (le barème, le gabarit du diplôme). Le `predeploy` hosting refuse de publier si l'un d'eux est en retard.
- Before a `firestore.indexes.json` deploy, diff it against what's actually live — it has drifted from prod before.

## Chantier documentation (`docs/`)

Per-chantier working documents used to sit at the repo root and had accumulated into 50+ files cluttering it; they were moved (via `git mv`, history preserved) into `docs/` in four subfolders, split by document nature:

- **`docs/handoffs/`** — end-of-chantier writeups: `HANDOFF-*.md`, `BILAN-*.md`, `RETOUR-*.md`, `RELECTURE-*.md`.
- **`docs/plans/`** — upfront design docs written before/during a chantier: `PLAN-*.md`, `CONCEPTION-*.md`, `ADDENDUM-*.md`.
- **`docs/suivi/`** — ongoing tracking logs: `SUIVI-*.md`.
- **`docs/processus/`** — process/fix writeups not tied to a single feature chantier: `PROCESSUS-*.md`, `CORRECTIF-*.md`, `CORRECTIONS-*.md`.
- **`docs/architecture/`** — le **récit** des systèmes de l'application, un fichier par domaine. Différent des quatre autres : ce ne sont pas des documents de chantier datés, mais la mémoire **vivante** de chaque système — pourquoi il est ainsi, quels incidents l'ont façonné, quelles idées ont été rejetées et pour quelle raison. **À mettre à jour quand le système change**, pas à archiver.

### Pourquoi `CLAUDE.md` est court et où est passé le reste

Ce fichier avait atteint ≈ 190 000 caractères pour une limite de 150 000, donc une troncature silencieuse du tiers le plus récent — c'est-à-dire du plus utile. Le 18/10/2026 il a été découpé **par nature, jamais par ancienneté** :

- **Reste ici** ce qui s'applique **sans condition** : les invariants, les ⚠️ courts, les interdits, les procédures (bump de version, déploiement), et les règles de méthode.
- **Part dans `docs/architecture/`** le *récit* : l'histoire, les incidents, les arbitrages, les chiffres de mesure, les variantes rejetées. Le texte n'a **pas été réécrit** : il y a été déplacé tel quel.

⚠️ **Chaque section d'architecture ci-dessous porte un lien 📖 en tête. C'est un déclencheur de lecture, pas une référence de courtoisie : avant de modifier le système décrit, lire son document.** Le résumé suffit pour *comprendre* ; il ne suffit pas pour *toucher*.

⚠️ **Et pour écrire ici** : une nouveauté s'ajoute à `CLAUDE.md` si elle s'applique sans condition, sinon elle enrichit le document d'architecture correspondant. Si ce fichier regrossit, c'est le signe que du récit s'y est réinstallé.

**Create any new document of these kinds directly in its matching subfolder** (e.g. a new handoff goes straight to `docs/handoffs/HANDOFF-<sujet>-<date>.md`), never at repo root. When citing one of these documents from code comments or from this file, reference it by its full path (`docs/plans/CONCEPTION-....md`), not by bare filename — the bare-filename citation style predates this reorganization and is what had to be corrected across the codebase when the move happened.

## Architecture

### ⚠️ Recotation : ce qui mesure se recalcule, ce qui a été proclamé se fige

Ce dépôt donne **trois réponses différentes** à la question « que devient un score quand on
recote un bloc après coup ? ». Ce n'est pas une divergence à corriger, c'est un choix par
collection — et faute de l'avoir écrit, deux écrans se sont retrouvés en désaccord sur laquelle
appliquer (18/10/2026, mini-compétitions : 80 points chez le moniteur, 900 chez l'élève).

| collection | ce qui est stocké | une recotation ultérieure… |
|---|---|---|
| `client_boulder_results` | **pas** la couleur | …réécrit rétroactivement le score |
| `client_course_results` | `boulderColor` **figée** à la validation | …ne change rien |
| `competition_rankings` | le **résultat entier** figé, immuable par les règles | …ne change rien |

Le principe qui justifie les trois (proposé par ClaudeNav, `docs/handoffs/RETOUR-seance-18-10.md` §3) :

> **Une recotation corrige une erreur de mesure. Elle corrige donc rétroactivement tout ce qui
> *mesure* une capacité, et jamais un résultat déjà *proclamé*.**

- le classement général **mesure** ce dont un grimpeur est capable aujourd'hui → il doit suivre
  la cotation corrigée → ne pas stocker la couleur est **juste** ;
- le classement d'une séance a été **proclamé** aux élèves présents ce soir-là → figer la
  couleur est **juste** ;
- le palmarès d'une compétition est proclamé avec une remise de prix → le figer entièrement et
  le rendre immuable est **juste**.

⚠️ **Critère opérationnel pour toute nouvelle fonctionnalité qui posera la question : ce nombre
sera-t-il annoncé à quelqu'un ?** Si oui, il se fige au moment de l'annonce. Sinon, il se
recalcule.

### Roles and the `roles` vs `role` field

Every account has a role set (`admin`, `ouvreur`, `moniteur`, `client` — combinable, e.g. a moniteur account is also always `client`). Current accounts store this as an array field `roles: string[]`; some legacy accounts still only have a scalar `role: string`. **Never query or check role by the scalar `role` field alone** — always merge both. The canonical patterns are:
- Firestore rules: `isUserRole(role)` in `firestore.rules` (checks `roles` array OR legacy `role` string).
- Frontend: `ProtectedRoute.tsx` and `Navbar.tsx` both merge `roles` + legacy `role` into a `Set` before checking access.
- Any new query that needs "all users with role X" must do the same two-branch merge (see `MessagesList.tsx` for the pattern: two `getDocs` calls, one `where('role','==',X)`, one `where('roles','array-contains',X)`, merged by doc id).

Every account is always guaranteed to have `client` in its roles (enforced in `AdminUsers.tsx` and mirrored server-side by `hasClientRole()` in rules) — the "client" area is not staff-exclusive-free, it hosts features (like "Potes de grimpe") open to everyone including staff.

### `age` vs `dateOfBirth` — a deliberately accepted legacy field, not a `role`/`role`s-style divergence

`users.dateOfBirth` (ISO date, collected at registration since V2.4x) is the only field any write path still populates; the older `users.age` (a number, frozen at whatever it was when entered — wrong as soon as the person has a birthday) is never written by current code anywhere in the app. `utils/ageCategory.ts`'s `getSeasonAge(dateOfBirth, legacyAge, referenceDate)` derives the **season age** (reference year − birth year, FFME convention « âge atteint au 31 décembre ») — it prefers `dateOfBirth`, falling back to the legacy number only when a given account has never had a date entered.

🔴 **DEPUIS LE 10/11/2026 CE MODULE DÉRIVE DEUX ÂGES, et ce fichier affirmait « le point unique de dérivation » — ne plus l'écrire.** `getCivilAge(dateOfBirth, referenceDate)` rend l'âge **révolu, au jour près**. ⚠️ **La règle n'est donc PAS « un seul point de dérivation » — il y en a deux, légitimement — mais : rien qui dérive une CATÉGORIE, un CLASSEMENT ou un SEUIL ne consomme l'âge civil.** L'inverse est permis : afficher ne décide rien. Le critère qui tranche devant un nouvel appelant est celui de la recotation, plus haut : *ce nombre sera-t-il annoncé à quelqu'un ?* — s'il est seulement lu, c'est l'âge civil ; s'il range quelqu'un dans une catégorie, c'est l'âge de saison.
- ⚠️ **`getCivilAge` n'a AUCUN repli sur `legacyAge`**, exprès : un nombre figé sans date rattachée ne peut pas produire un âge civil, et en rendre un serait affirmer une précision qu'on n'a pas.
- ⚠️ **L'âge de saison n'est affiché NULLE PART** : c'est un intermédiaire interne. Les écrans montrent l'âge civil **et la catégorie** (`formatAgeDisplay`, `formatAgeHelper`, purs et testés) — jamais deux nombres étiquetés, qui obligeraient à lire l'étiquette pour savoir lequel compte. La colonne « Âge » annonçait « 51 » à quelqu'un qui n'a 51 ans qu'au 29 novembre : juste pour la FFME, faux pour la moitié de la salle à tout instant.
- 🔴 **Le défaut que ce filet garde est SAISONNIER, MINORITAIRE ET SILENCIEUX** : une catégorie nourrie par l'âge civil serait juste onze mois sur douze, et fausse pour le douzième, pour les seuls grimpeurs dont l'anniversaire n'est pas passé. Clause d'**absence**, donc `test/contrats/ageCivilEtSaison.test.ts`, qui lit les sources. Every TypeScript `User`/`Participant`-shaped interface that reads this fallback names the field `legacyAge`, not `age` — the name itself is the warning not to write it, since it's read in repli only; the underlying Firestore field is still literally `age` (never renamed in the 11 legacy documents that still carry it, there is nothing to gain from a data migration that cannot reconstruct a birth date from a frozen age anyway). This is why it is *not* the same failure mode as the `role`/`roles` split above: that one had multiple write sites racing to keep two fields in sync; this one has exactly one direction of truth and zero remaining writers of the old field.

### Boulders: one collection, several lifecycles

📖 **Récit complet, incidents et raisons : [`docs/architecture/blocs.md`](docs/architecture/blocs.md) — à lire avant de toucher aux blocs.**

Toutes les voies vivent dans une seule collection `boulders`, discriminée par `type: 'daily' | 'competition'`.

> ⚠️ **Ne jamais supprimer un document `boulders`.** La désactivation (`is_active: false`) est le *seul* chemin de retrait. La monotonie des classements, `client_boulder_results`, `client_badges` et toutes les pages de stats en dépendent : une suppression dure ferait disparaître d'un coup chaque validation associée et ses points. Un bloc d'essai se désactive, il ne se supprime pas — même depuis la console Firebase.

- **`type: 'daily'`** : couleur (`color`) publique. `is_child_route` marque une voie « ouistiti » — elle existe sur toute la gamme de couleurs, ce n'est pas une couleur à part.
- **`type: 'competition'`** : cotation réelle dans `difficulty`, **cachée aux grimpeurs** pendant l'épreuve (« Mystère »).
- **Compétition régulière** : des blocs du jour réutilisés, qui restent `type: 'daily'` pour toujours et gagnent `competition_id` + `competition_active: true`. C'est `competition_active` qui distingue « membre actif de cette compétition » d'un bloc portant encore un ancien `competition_id`.
- ⚠️ **`competition_id` n'est jamais effacé** : toute page de stats reconstruit une compétition en interrogeant `competition_id` **seul**, sans filtre sur `type`.
- « Terminer la compétition » convertit les blocs `competition` en `daily` (la cotation cachée devient la couleur publique) et retire `competition_active` aux blocs du jour réutilisés. ⚠️ **Le `status` de la compétition reste une écriture distincte, que cette bascule ne touche jamais** — mais depuis V2.82 **l'inverse n'est plus vrai** : quand l'admin passe une compétition hors du vol (`terminée`/`annulée`), l'écran lui **propose** la bascule, parce que l'oublier rend `firstAscents` et `methodCounts`/`methodVotes` muets sur tous ses blocs (92 sur 230 le 06/11/2026).
  - 🔴 **`utils/competitionClosureWrites.ts`'s `executerCloture` est le SEUL chemin de bascule, et `utils/competitionClosure.ts` (pur) décide seul de son périmètre.** Deux écrans l'appellent (ouvreur, admin) ; **tout nouveau déclencheur doit passer par là**, jamais recomposer les écritures — un geste **irréversible** à plusieurs rédacteurs est la forme d'échec la plus fréquente de ce dépôt. Épinglé par `test/contrats/pointsMultiplier.test.ts`, qui vérifie aussi que l'écran **n'en garde pas de copie**.
  - ⚠️ **La bascule reste un OUI EXPLICITE, jamais un effet de bord du statut** : elle est **irréversible** (rien ne recache une cotation révélée) alors que le statut, lui, se remet comme il était. Le statut est **déjà écrit** quand la fenêtre s'ouvre — « Plus tard » ne perd donc rien.
  - ⚠️ **La condition porte sur l'ÉTAT, pas sur la transition** : une compétition passée en « terminée » sans que les blocs aient suivi se répare au prochain enregistrement. Un test de transition l'aurait laissée fautive pour toujours.
  - ⚠️ **Une `difficulty` hors des huit couleurs de `colorGrades` est REFUSÉE, pas normalisée** (`mystere` compris : ce n'est pas une cotation mais l'absence annoncée de cotation publique). `basePoints[couleur] || 0` ferait valoir **zéro point, en silence**, chaque réussite d'un bloc public ainsi coté. **Explicite ou refus** — et les deux messages annoncent le refus.
  - ⚠️ **Le couplage NE REMPLACE PAS le filet** : un admin sur un ancien bundle passera le statut sans rien basculer. Le contrôle `competition_active` de `scripts/audit-prod-catalog.js` reste nécessaire, et c'est lui qui a trouvé les 92 blocs.
  - 🟠 **`boulders/update` est AU PLAFOND du moteur de règles** : le refus d'un client ou d'un moniteur arrive avec `maximum of 1000 expressions to evaluate has been reached` (mesuré le 07/11/2026 sur l'émulateur). Le refus est correct, mais **toute clause ajoutée là peut faire échouer des écritures légitimes** — mesurer avant d'en ajouter une.

### Boulder images: Cloudinary, `image_public_id` first, `image_base64` as fallback

📖 **Récit complet : [`docs/architecture/blocs.md`](docs/architecture/blocs.md).**

- **`services/imageStorage.ts` est le seul fichier autorisé à importer ou appeler Cloudinary** (`uploadBoulderImage`, `getBoulderImageUrl`, `deleteUnconfirmedUpload`) — changer de prestataire ne doit réécrire que ce module.
- ⚠️ **Tout affichage d'image de bloc doit implémenter LES DEUX branches** : `image_public_id ? getBoulderImageUrl(...) : image_base64`. Un écran qui n'en teste qu'une affiche des images cassées pour l'autre sorte de bloc. `image_base64` n'est plus jamais écrit, mais reste lu.
- Les points d'annotation sont **cuits dans l'image** au moment de l'enregistrement (`canvas.toDataURL()`) ; le champ `annotations` n'est relu qu'à la ré-édition du même bloc, jamais pour superposer un calque à l'affichage. C'est pourquoi l'envoi à Cloudinary a lieu à la soumission, pas à la sélection du fichier.
- `scripts/cleanup-orphan-boulder-images.js` (mensuel, CI) : simulation par défaut, `--delete` pour agir, jamais une ressource de moins de 7 jours, et un garde-fou sur la chute du nombre de références. Il interroge `boulders` **sans aucun filtre** — un bloc désactivé garde son image pour les stats historiques.
  - 🔴 **Et il REFUSE le préfixe `blocabrac/sections/`** (`scripts/lib/prefixes-proteges.cjs`), où vivent les photos de référence qui ancrent les voies des grimpeurs : aucun document `boulders` ne les référence, donc un balayage les verrait comme orphelines et rendrait **définitivement illisibles toutes les voies qu'elles portent**. Arrêt en code non nul, avant tout calcul d'orpheline et toute écriture, **et sans dérogation** — voir la règle de méthode « un garde qui protège un chemin irréversible doit refuser explicitement ». ⚠️ **Tout nouveau dossier Cloudinary dont les ressources sont référencées ailleurs que dans `boulders` doit être ajouté à `PREFIXES_PROTEGES`** : c'est ce critère, pas le nom du dossier.
- ⚠️ Ses fichiers d'état (`cleanup-state/`) sont **conscients de l'émulateur** : ils dérivent de `FIRESTORE_EMULATOR_HOST` et écrivent des `*.emulator.json` gitignorés quand il est posé.

### `competition_results` — written live, then locked

📖 **Récit complet : [`docs/architecture/competitions.md`](docs/architecture/competitions.md).**

`ClientCompetitions.tsx` écrit chaque validation **immédiatement** (`setDoc(..., {merge:true})`) plutôt que de la garder en état React jusqu'à la soumission : un onglet déchargé ou un rechargement ne doit jamais perdre une validation. Le clic réussi/échoué écrit tout de suite ; les champs ressaisis (essais, note, cotation proposée) sont débouncés 2 500 ms (`DEBOUNCE_MS`, la même valeur que `ClientCourseSession.tsx`), et un résultat identique au dernier réellement persisté n'écrit **rien** (`lastPersistedRef`). À l'ouverture de la fiche, les résultats existants sont **relus** pour repeupler l'interface — c'est cela qui rend un rechargement sûr, pas le débounce.

⚠️ **`competitions/{id}.registered_count` est le SEUL document partagé du chemin du contest, et tout rédacteur y passe par `increment()`** — jamais une valeur calculée depuis l'état React. Trois écrans l'écrivent (le grimpeur, l'ajout au comptoir, « Générer le roster ») ; les deux derniers lisaient le compteur au montage de l'écran et l'écrasaient, perdant **5 inscriptions sur 6** dans le scénario mesuré du soir d'un contest. Le reste du chemin est clé par `uid` : `methodCounts`/`firstAscents` sont fermés pendant une compétition, et `challenges.progress` est plafonné à 6.

« Soumettre les résultats » est un **verrou**, pas un envoi : un `writeBatch` pose `submitted: true` sur tous les résultats de la compétition, et `firestore.rules` refuse ensuite toute écriture du client propriétaire. L'admin et l'ouvreur gardent un accès sans restriction. L'interface passe aussi en lecture seule, mais **c'est la règle serveur qui fait foi**.

### L'organisation de l'écran de validation : par mur, et les trois pièges qu'elle pose (V2.80)

📖 **Récit complet : [`docs/architecture/competitions.md`](docs/architecture/competitions.md).**

Les blocs sont rangés **par mur** (sections repliables, un seul mur déplié), dans l'ordre de `gymConfig.walls` — le **circuit physique réel**, pas l'alphabet. **Les numéros sont attachés au MUR, pas à la salle** : un tri global par numéro entrelaçait les sept murs. Tout ce qui décide de **quoi est montré** vit dans `utils/competitionBoulderGroups.ts`, **pur et testé** (la couverture s'arrête au bord des `.tsx`).

- 🔴 **`<Collapse unmountOnExit>` DÉMONTE les lignes repliées, et le débounce est à 2 500 ms.** C'est sûr **uniquement** parce que `validationQueue` (`useDebouncedFlushQueue`) et `validationResults` vivent dans le **composant**, et que les cartes sont du **JSX inline, pas un composant par ligne**. ⚠️ **Ne jamais extraire une carte ou une section en composant qui porterait sa propre file** : ce serait perdre une validation sans aucun message. Gardé par `test/contrats/ecranCompetition.test.ts` (une seule file, un seul `React.FC`, `unmountOnExit` présent).
- ⚠️ **Le filtre « masquer les déjà réussis » consomme un INSTANTANÉ (`hiddenIds`), jamais l'ensemble vivant (`validatedIds`)** — deux paramètres distincts, exprès : les confondre fait disparaître la ligne **sous le doigt**. L'instantané se reprend à **deux** moments seulement (basculement du filtre, ouverture d'un mur).
- 🔴 **Le tri par couleur est TOUT OU RIEN, et sa condition se dérive de la DONNÉE** (`peutTrierParCouleur` : *tous* les blocs portent une couleur de `levelOrder`), jamais d'un réglage de compétition. En format mixte, la **position** d'un bloc à cotation cachée dans une liste triée révélerait sa cotation : le tri deviendrait la fuite que « Mystère » existe pour empêcher. Défense en profondeur — le module refuse même si l'écran demande.
- ⚠️ **La couleur ne s'affiche que si elle est publique** (`boulder.color`) : un bloc du jour réutilisé la porte, un bloc créé pour l'épreuve n'a rien à montrer.
- 🔴 **« Réorganiser les numéros » ne touche QUE les blocs `type: 'competition'`** (`utils/competitionRenumbering.ts`, liste **blanche** pour qu'un type futur soit protégé par défaut). Le `number` d'un bloc quotidien réutilisé est **celui écrit sur la prise** : le renuméroter désynchronise l'application du physique. Même leçon que V2.79, dans le même fichier — **un périmètre d'OPÉRATION DE DONNÉE ne dérive jamais d'un affichage** — et **les deux messages annoncent leur périmètre**, un succès sur un sous-ensemble étant indiscernable d'un succès sur l'ensemble.

### Firestore persistent cache (IndexedDB), the service worker, and the update banner

📖 **Récit complet (l'historique du bandeau, le défaut Android, les arbitrages) : [`docs/architecture/cache-et-service-worker.md`](docs/architecture/cache-et-service-worker.md).**

`firebaseConfig.ts` initialise Firestore avec `persistentLocalCache({ tabManager: persistentMultipleTabManager() })`. ⚠️ **`persistentMultipleTabManager()` est obligatoire** : sans lui l'activation lève dès qu'un second onglet est ouvert, ce qui est exactement le montage TV de l'admin. La persistance est **désactivée de force** quand `MODE === 'test'` ou `VITE_USE_EMULATOR === 'true'` — les règles de sécurité ne sont pas rejouées sur une lecture en cache, et une entrée périmée pourrait masquer un vrai défaut de permissions.

⚠️ **IndexedDB est liée à l'origine du site, pas au compte connecté. `services/logout.ts`'s `performLogout()` est l'UNIQUE chemin de déconnexion** et impose l'ordre exact : `auth.signOut()` → `terminate(db)` → `clearIndexedDbPersistence(db)` → `window.location.reload()` (le rechargement est dans un `finally`). Tout nouveau point de sortie doit appeler cette fonction, jamais un `auth.signOut()` nu.

⚠️ **`public/docs/` est servi À L'ADRESSE, et le service worker doit REFUSER de l'intercepter** (`navigateFallbackDenylist: [/^\/docs\//]` dans `vite.config.ts`). Sans ce refus, l'ouverture d'un `/docs/*.pdf` est traitée comme une **navigation** et reçoit `index.html` : l'application se charge, aucune route ne correspond, et comme il n'existe **aucune route `*`**, le visiteur voit un **écran blanc**. Les versions `.html` des mêmes documents, elles, marchaient — elles sont *précachées*, donc elles ne passent jamais par le repli : **deux sorts opposés pour deux fichiers du même dossier.** Tout nouveau dossier de `public/` destiné à être ouvert par son URL doit être ajouté à ce refus.

⚠️ **Et tout ce qui entre dans `public/docs/` est PUBLIÉ** : le dossier est servi sans
authentification, et l'écran « Documents de la salle » (`/documents`, rôles `admin`,
`ouvreur`, `moniteur`) n'est un **confort de navigation**, jamais une protection — c'est
une page unique, les URL de cet écran partent dans le bundle de tout visiteur. N'y mettre
que des documents qu'on accepterait de voir circuler : jamais un export de comptes ni une
liste d'adhérents. Firebase Hosting **ne peut pas** réserver un fichier (il sert du
statique) ; il faudrait Cloud Storage for Firebase. Politique complète :
[`frontend/public/docs/README.md`](frontend/public/docs/README.md).

⚠️ **Les SOURCES (`*-source.html`) restent à la racine du dépôt, les SORTIES vont dans**
**`public/docs/`.** Les deux topos écrivaient leur PDF à la racine, donc **n'étaient servis
nulle part** — introuvables autrement qu'en ouvrant le dépôt (corrigé le 07/11/2026). Un
générateur dont la sortie quitte ce dossier remet le document hors de portée **en silence,**
**à la régénération suivante** et non au moment du changement.

⚠️ **`globIgnores: ['**/docs/**']`** : rien de ce dossier n'est précaché. Les PDF ne
l'étaient déjà pas (absents de `globPatterns`), mais les `.html` l'étaient — 225 Ko
téléchargés par chaque grimpeur pour des documents qu'aucun n'ouvre depuis l'application.
✔️ **Effet plus précieux que les 225 Ko : les deux sortes de fichier du dossier ont
désormais LE MÊME SORT** — le piège des « deux sorts opposés » décrit ci-dessous est
supprimé, pas contourné. Contrepartie assumée : ces documents ne sont plus consultables
hors ligne.

🔴 **Et ce défaut est INVISIBLE à `curl`, qui ne passe par aucun service worker.** Le fichier était servi en `200` avec le bon type, et l'a toujours été ; c'est le navigateur **ayant installé et activé le service worker** qui reçoit autre chose. ⚠️ **Vérifier qu'un fichier statique est « bien servi » ne se fait donc JAMAIS avec `curl` : il faut piloter un vrai navigateur, après un rechargement** (sous `registerType: 'prompt'` le service worker ne contrôle pas la page au premier chargement). Découvert le 28/10/2026 par l'utilisateur, après deux déploiements que `curl` avait déclarés bons.

**Deux couches de cache indépendantes** se tiennent devant l'application : le service worker (coquille et fichiers statiques) et ce cache Firestore (données). Devant un écran figé, déterminer **laquelle** est en cause avant de soupçonner un bug : figé après un changement de donnée, c'est en général Firestore ; figé après un déploiement, c'est en général le service worker.

**Bandeau de mise à jour** (`components/UpdateBanner.tsx`, monté dans `main.tsx`) :
- **`registerType: 'prompt'`** : le nouveau service worker reste **en attente**, un *état* durable et non un événement fugitif — le bandeau lit `needRefresh` et trouve l'attente quel que soit le moment de son montage. « Mettre à jour » appelle `updateServiceWorker(true)`, qui active **et** recharge.
- **Contrepartie assumée, par conception** : plus rien ne force la mise à jour ; tant que personne ne clique, l'ancienne version continue d'être servie. Le repère de version dans la barre de navigation reste le diagnostic.
- ⚠️ **C'est le mode d'enregistrement de la version DÉPLOYÉE qui gouverne sa propre succession**, pas celui de la version qui arrive : un changement de mode ne prend effet qu'à la transition *suivante*. Ne pas conclure « le correctif ne marche pas » en testant la mauvaise transition.
- **Deux déclencheurs de `registration.update()` à conserver** : `visibilitychange` (après ≥ 3 min en arrière-plan) et un `setInterval` horaire. Quelques centaines d'octets réseau, **zéro lecture Firestore**.
- **Jamais rendu sur l'écran live TV.** Le garde `vite:preloadError` de `main.tsx` reste : il compte **plus** sous `prompt`, puisqu'une vieille version peut persister bien plus longtemps.
- 🔴 **Et ce garde était DÉSARMÉ POUR DE BON jusqu'au 07/11/2026.** Il posait un drapeau
  `sessionStorage` qu'il ne retirait jamais : il rechargeait une fois par onglet **et pour
  toute la vie de l'onglet**. Un onglet ayant connu l'incident le matin était sans défense au
  déploiement du soir. ⚠️ **La décision est une FENÊTRE DE TEMPS, pas un drapeau**
  (`utils/preloadErrorGuard.ts`, pur et testé, 60 s) : une boucle recharge en deux secondes,
  un nouvel incident survient des heures plus tard — **un booléen n'a pas la dimension où les
  deux diffèrent**. ⚠️ Et le rechargement **laisse un mot** (`components/ReloadNotice.tsx`) :
  *un rechargement muet est indiscernable d'un plantage*, et c'est sous cette forme que le
  défaut a été rapporté (« les validations sautaient »), jamais sous celle d'une erreur.
- ⚠️ **Les trois sortes de modification n'ont pas le même rayon, et c'est la conséquence
  pratique à retenir** : un déploiement `--only hosting` est presque inoffensif (l'onglet garde
  son bundle ; seule une navigation vers un écran chargé à la demande peut échouer) ; un
  déploiement `--only firestore:rules` est **immédiat sur TOUS les clients, ancien bundle
  compris**, donc c'est **la modification silencieuse** ; un changement de données en admin est
  vu tout de suite par la séance en cours. **Donc : séparer systématiquement les déploiements**,
  et garder les règles hors des heures d'ouverture. Le voyant de `Admin.tsx`
  (`utils/salleEnActivite.ts`, libellé **par sa conséquence** et annonçant **sa portée**) sert
  exactement à décider ça.
- **Vérifier le bandeau demande un essai manuel sur deux déploiements successifs** — un e2e ne peut pas simuler un déploiement intermédiaire, ne pas en écrire un.

### Un relevé n'est pas un classement (mini-compétitions, V2.81)

⚠️ **Deux objets différents, dont aucun ne se déduit de l'autre.** Le **classement**
(`utils/miniCompetitionRanking.ts`) est un résumé compétitif : il dit qui a gagné. Le
**relevé** (`utils/miniCompetitionReleve.ts`, pur et testé) est un état des lieux
pédagogique : élèves en lignes, blocs en colonnes, qui a buté sur quoi.

- 🔴 **Les LIGNES viennent des participants de la séance, jamais des résultats.**
  `userResults` de `StatsList.tsx` est construit **depuis** `client_course_results` : un élève
  qui n'a rien validé n'y existe pas, et un `map` dessus le ferait disparaître **sans bruit**.
  Or son absence est l'information pédagogique.
- 🔴 **La couleur affichée est celle FIGÉE à la validation** (`result.boulderColor`). Le module
  **ne reçoit pas** la couleur courante du bloc — garantie structurelle, pas une assertion :
  `ReleveBlocInput` n'a aucun champ de couleur. C'est le défaut du 18/10/2026 (80 points chez
  la monitrice contre 900 chez l'élève), et un écran neuf qui relirait la couleur courante le
  ferait revenir **dans l'écran même où il avait été corrigé**.
- ⚠️ **Un taux de réussite annonce son dénominateur** : réussis, tentés, **et** l'effectif —
  jamais un pourcentage nu. « 50 % » confond « un seul a essayé et il a échoué » (ne dit rien
  du bloc) et « la moitié du groupe a échoué » (dit qu'il était trop dur).
- ⚠️ **Les essais moyens ne portent que sur les RÉUSSITES** : moyenner les échecs mélangerait
  « réussi en 4 essais » et « essayé 4 fois en vain », deux faits opposés sur la difficulté.
- ⚠️ **Un résultat qui n'entre dans aucune case est COMPTÉ et affiché, jamais ignoré**
  (`resultatsHorsTableau`) : sinon une validation se perd entre la liste et la grille sans que
  rien ne le dise.
- ⚠️ **Les séances se lisent avec `where('createdBy','==',uid)`, la seule requête que les
  règles autorisent à un moniteur** (le `moniteurId` du groupe n'ouvre que l'écriture). Le
  filtre par mini-compétition est **côté client**, pour ne pas exiger un index composite.
  Quand aucune séance du moniteur n'utilise la mini-compétition, l'écran **dit pourquoi** —
  un écran muet ferait croire à un bug.

### Voies tracées par les grimpeurs (`client_routes`), V2.84

📖 **Récit complet : [`docs/handoffs/2026-12-09-CC-voies-clients-et-spray-wall.md`](docs/handoffs/2026-12-09-CC-voies-clients-et-spray-wall.md) puis [`docs/handoffs/2026-12-09-CC-voies-activables-par-mur.md`](docs/handoffs/2026-12-09-CC-voies-activables-par-mur.md) (V2.85), et les plans qu'ils appliquent.**

Un grimpeur trace sa propre ligne sur la **photo de référence d'une section de mur**. Quatrième
système à part, sans rapport avec les blocs, les compétitions ni les mini-compétitions.

- 🔴 **AUCUNE VOIE CLIENT NE RAPPORTE DE POINTS, jamais** : ni classement du jour, ni saison, ni
  badge, ni niveau. C'est ce qui permet de laisser chacun **coter la sienne** — sans cette
  clause, un grimpeur s'octroierait des points illimités et infalsifiables. Clause d'**absence**,
  donc gardée par `frontend/test/contrats/voiesClients.test.ts` (qui lit les sources) **et** par
  un pas d'e2e qui relit `classement_profiles` avant et après une vraie validation.
- 🔴 **L'unité est la SECTION, pas le mur** (`gauche`/`centre`/`droit`, vocabulaire **clos**). Une
  voie stocke des coordonnées **relatives** plus l'**identifiant de la photo de sa section au
  moment du tracé** : c'est ce lien qui la fait vivre ou mourir. « Elle disparaît à la remise à
  zéro » ne demande donc **aucune** tâche de nettoyage, aucune date, aucun compteur de
  génération. `photoCouranteDeSection` est le point unique.
  - ⚠️ **Deux quantificateurs différents sur la même liste** : le **premier** pan dit à quel mur
    la voie appartient, mais `estVoieVivante` exige que **chaque** pan référencé porte encore la
    photo courante de **sa** section. Une implémentation qui ne contrôlerait que la section
    propriétaire passe tous les tests mono-section.
  - ⚠️ **Une voie périmée n'est JAMAIS supprimée** : elle quitte l'affichage et reste dans
    « Mes voies », étiquetée. Même invariant que les blocs.
- 🔴 **UNE CAPACITÉ EST STOCKÉE, LA PRÉSENTATION EST DÉRIVÉE** (V2.85). `app_config/murs` ne
  porte que `voies_ouvertes: boolean` par mur ; **ce qu'un grimpeur voit** se décide dans
  `presentationDuMur(config, wall, nbBlocsActifs)`, **point unique**. Voies ouvertes **et** zéro
  bloc actif → les voies ; sinon → les blocs, **avec les voies offertes à côté**.
  - ⚠️ **Ne JAMAIS stocker l'absence de blocs** (il y eut un `mode: 'normal' | 'spray'`, qui
    confondait la décision de l'ouvreur et la conséquence de l'état du mur) : un mur laissé en
    « pan » puis re-garni de blocs continuait à renvoyer vers les voies, **en cachant des blocs
    vivants** — la classe des blocs fantômes de la grotte. *Une condition dérivée de la donnée ne
    peut pas mentir, un réglage peut être posé à tort.* Le vocabulaire « pan » survit comme
    **combinaison** (`estUnPan`), pas comme champ.
  - ⚠️ **La dérivation est GRATUITE côté grimpeur** : la requête de `ClientDaily` est déjà bornée
    à `type == 'daily'` **et** `is_active == true`. Tout nouvel écran qui en aurait besoin doit
    compter ce qu'il a déjà, jamais relire.
  - ⚠️ **Ouvrir les voies et désactiver les blocs sont DEUX gestes, deux boutons** : le premier
    n'écrit que la capacité, le second relit la base et **annonce son compte** (motif de la
    clôture couplée du 07/11). Les recoller recréerait le couplage.
  - ⚠️ **L'écran des voies n'affirme RIEN sur les blocs d'un mur** : il ne charge pas
    `boulders`. Une affirmation qu'un écran n'a pas les moyens de vérifier **se retire**, elle ne
    se reformule pas. Épinglé, avec les trois clauses ci-dessus, par
    `test/contrats/voiesClients.test.ts` §⑧.
  - 🔴 **Le seul cas qui distingue « dérivé » de « stocké » est le mur MIXTE** (voies ouvertes +
    blocs actifs) : partout ailleurs les deux implémentations rendent la même chose. Le seed en
    porte un, et le pas e2e correspondant a été vu rouge en remettant un mode stocké, pendant que
    les deux autres restaient verts.
- 🔴 **Collection à part, et ce n'est pas un choix** : `boulders/update` est **au plafond** du
  moteur de règles. Ne jamais tenter de ranger une voie dans `boulders`.
- **Une ascension par grimpeur** (`client_route_ascents/{uid}_{routeId}`), écrite par lui-même :
  **aucun compteur partagé** sur la voie, qui ferait écrire chacun dans un document qu'il ne
  possède pas (motif `classement_profiles`).
- ⚠️ **`course_only` est une convention d'AFFICHAGE, pas une protection** : tout reste lisible par
  tout compte authentifié. Dit ainsi pour ne pas refaire l'erreur de `classementOptIn`.
- ⚠️ **Une voie peut être un EXERCICE de séance, jamais un bloc de MINI-COMPÉTITION** : celle-ci
  compte des points depuis une `boulderColor` figée, qu'une voie n'a pas — elle y vaudrait **zéro
  en silence**. Garantie structurelle (deux collections), épinglée.
- ⚠️ **Le vocabulaire des cotations de `firestore.rules` (`colorVocabulary()`) est recopié à la
  main depuis `gymConfig.colorGrades`** — à garder synchronisé, comme `methodVocabulary()`. Un
  test compare les deux listes. Une cotation hors des huit couleurs est **refusée**, jamais
  normalisée ; `mystere` n'en fait pas partie.
- ⚠️ **Les trois champs libres (nom, note de mouvement, note d'ascension) sont le premier texte
  MULTI-AUTEUR de l'application** : rendus comme du **texte**, plafonds dans le formulaire **et**
  dans les règles. La note d'un grimpeur n'est **pas** modérable (elle vit sur son document) — la
  corriger demanderait une écriture croisée, c'est un arbitrage, pas un oubli.

### Mini-compétitions (moniteur) — a third, unrelated system

`mini_competitions` is a **separate collection**, not part of the boulders/competitions system above. A moniteur builds one by picking existing daily boulders (by wall/color), and it's referenced by id from a `courses` (séance) doc's `miniCompetitions: string[]` array — same shape as that doc's `exercises: string[]`. Results are written to `client_course_results` (the same collection exercises use) with `boulderId`/`boulderColor`/`miniCompetitionId` fields; `boulderColor` is snapshotted at validation time so a later re-grade doesn't retroactively change past scores. Ranking is computed client-side in `Moniteur/Stats/StatsList.tsx` from `climbingPoints.ts`.

### Course sessions (`courses` collection) and the scheduled/active/archived lifecycle

A `courses` doc (called "séance" in the UI) goes through `scheduled → active → archived`, driven by `activatedAt`/`archivedAt` timestamps (see `utils/courseSessionStatus.ts` for the client-side status derivation, mirrored server-side by `canValidateCourse()` in rules).

🔴 **`courses.date` EST UN `Timestamp` FIRESTORE, PAS UNE CHAÎNE** — et ce fichier affirmait
l'inverse, ce qui a produit un défaut livré en V2.81 et corrigé le même jour. `SessionLike.date:
string` ("YYYY-MM-DD") décrit ce que `getSessionStatus` **consomme**, après conversion par
l'appelant : tous les écrans convertissent (`CoursesList.tsx`'s `convertFirestoreDate` +
`toDateStr`, `CourseDetail.tsx`, `ClientCourseSession.tsx`), chacun par
`toISOString().slice(0,10)` — donc **le jour UTC**. ⚠️ **Un type d'interface dit ce qu'une
fonction consomme, jamais ce qu'une collection stocke : devant un champ de date, MESURER la
production.** Le point unique de normalisation est `normaliserDateSeance`
(`utils/salleEnActivite.ts`), testé sur les formes **réellement** présentes en prod ; **une
seconde convention de date serait une divergence**, visible un soir sur deux écrans côte à côte.
⚠️ Et `getSessionStatus` fait `date.split('-')` : lui passer un `Timestamp` **lève**, donc
plante l'écran entier. Normaliser AVANT, jamais dans l'appel.

🔴 **« OBJECTIFS VISIBLES, CONTENU CACHÉ » EST ABANDONNÉ DEPUIS LE 17/12/2026, et ce fichier
l'affirmait — ne plus l'écrire.** Le contenu (exercices, mini-compétitions, blocs) est chargé et
affiché **quel que soit le statut**, en **lecture seule** tant que la séance est `scheduled` ; la
garde ne vit plus que dans `canValidate`. ⚠️ **L'invariant qui l'a remplacée : UN COMPTEUR NON NUL
NE DOIT JAMAIS SURPLOMBER UN CORPS VIDE.** Les compteurs (`exercisesCount`,
`miniCompetitionsCount`) s'affichaient **sans condition** pendant que le corps était conditionné :
un élève lisait « Mini-compétitions: 1 » puis rien, et c'est sous cette forme que le défaut a été
rapporté — « ils ne voient pas la mini-compétition », transmis comme « ils ne voient pas la
séance ». La garde était juste sur la **validation**, fausse sur la **présentation**. Tout écart
restant entre un compteur et son corps (référence morte, séance sans contenu) **s'annonce** à
l'écran.

⚠️ **`Participants` est le REGISTRE, pas un filtre d'affichage** — deux rôles qu'il a longtemps
confondus. La **visibilité** se dérive de l'appartenance au groupe (`ClientCourses.tsx` interroge
déjà `Groups` puis `courses`, donc **aucune lecture de plus**, et c'est déjà ce qu'autorise
`firestore.rules` : l'asymétrie règle/écran a disparu). Le **registre**, lui, reste stocké et se
resynchronise **à l'activation**, dans l'écriture qui pose déjà `activatedAt`. 🔴 **Ne JAMAIS le
dériver à l'affichage** : `Moniteur/Stats/StatsList.tsx` construit **tout le relevé** depuis ce
tableau, lignes comprises — un élève sorti du groupe s'effacerait de tous les relevés passés, et
le suivi du moniteur réécrirait son histoire en silence. ⚠️ **Et rien ne permettrait de figer à
l'archivage** : `archivedAt` n'est écrit que par un clic manuel, l'archivage automatique à date+1
est **calculé à l'affichage** sans aucune écriture, et il n'y a pas de Cloud Functions.
⚠️ Conséquence assumée : un élève ajouté au groupe **après** l'activation voit la séance et ne
peut pas valider — c'est correct, et l'écran le **dit**. `utils/courseRegistryWrites.ts` est le
**seul** chemin d'activation (deux écrans l'appellent) ; la soupape est le bouton
« resynchroniser le registre » de la fiche de séance, **cas limite et non mécanisme principal**.

Individual opt-out (`optedOut: string[]`) is only allowed before activation, and only for an
account already in the registry — ⚠️ **le bouton de désistement ne s'affiche donc que pour un
participant**, sinon l'écriture part et la règle la refuse.

### Cross-user visibility: the `classement_profiles` mirroring pattern

📖 **Récit complet : [`docs/architecture/classement-et-saison.md`](docs/architecture/classement-et-saison.md).**

Les règles ne laissent un client lire que son propre `users` : un client ne peut pas lister les résultats des autres. Partout où l'application doit montrer à un grimpeur une donnée dérivée d'un autre (classement, statut des potes), **c'est le grimpeur *source* qui recopie un petit résumé sur un document largement lisible, clé sur son propre uid** (`classement_profiles/{uid}`), calculé et écrit par lui-même à l'occasion de sa propre activité.

⚠️ **Réutiliser ce motif — ne jamais « résoudre » un besoin de visibilité croisée en élargissant les règles de lecture** sur `users` ou sur une collection de résultats.

⚠️ **Ne recopier que ce que le lecteur consomme réellement, jamais un champ entier « puisqu'il est déjà là ».** `classement_profiles` a porté quelque temps la `dateOfBirth` brute, recopiée par habitude, alors que son unique lecteur n'a jamais eu besoin que d'une catégorie d'âge dérivée — une exposition non forcée des dates de naissance de mineurs à tout compte authentifié. Corrigé en écrivant la chaîne `ffmeCategory` à la place. **Avant d'ajouter un champ à un document miroir, demander ce dont le lecteur a besoin, pas ce que le document source contient.**

### `classement_profiles`: incremental counter, never a full-history recompute

📖 **Récit complet, incidents et détail du script : [`docs/architecture/classement-et-saison.md`](docs/architecture/classement-et-saison.md).**

Les champs de score sont entretenus **de façon incrémentale** par `ClientDaily.tsx` : une validation ne lit que son propre état antérieur (un `getDoc` sur `client_boulder_results/{uid}_{boulderId}`, identifiant déterministe) et applique un delta dans un `runTransaction` — **jamais un `getDocs` sur tout l'historique**, dont le coût grandissait sans borne avec l'âge du compte.

- **`colorCounts` est l'unique source de vérité** : `bouldersValidated` et `bestColorRank` en sont *dérivés* (`summaryFromColorCounts`), jamais incrémentés séparément — une seule origine possible de dérive.
- La couleur qui compte est la couleur **courante** du bloc (`colorById`) : `client_boulder_results` n'en stocke aucune.
- Un bloc désactivé sort de `colorById`, donc sa contribution **gèle** dans le compteur ; la réconciliation en fait autant depuis V2.56 — **les deux compteurs (général et saison) sont des accumulateurs : une validation d'un bloc retiré compte toujours**, à sa dernière couleur connue.
- ⚠️ **Recoter un bloc déjà validé réécrit rétroactivement le score de tous ceux qui l'ont validé.** Une recotation est donc une **opération de classement, pas une modification de formulaire** : hors saison en cours, réconciliation en simulation d'abord (vérifier que la dérive touche *exactement* les grimpeurs concernés), puis annonce dans le changelog. Surveiller un risque précis : un grimpeur dont la meilleure couleur était l'ancienne gagne une couleur supérieure, donc un badge automatique, donc un **niveau** — qui pilote les missions et la Roulette. À vérifier avant, pas après.

**`scripts/reconcile-classement-profiles.js`** est le filet non optionnel de ce compteur : il recalcule l'attendu depuis `client_boulder_results` pour **tout compte de `users`** (pas seulement ceux qui ont déjà un profil). Simulation par défaut, `--fix` pour écrire, `--uid` pour un seul compte. Mensuel via GitHub Actions.
- **Garde de dérive** : `--fix` s'interrompt sans rien écrire, en échec visible, si la dérive touche plus de 30 % des comptes **et** au moins 3 — parce que « une dérive est corrective par construction » ne vaut que pour une vraie dérive de données, pas pour un bug du recalcul lui-même. `--force` passe outre explicitement ; `--uid` en est exempté.
- ⚠️ **Journal jamais partagé avec l'émulateur** : le chemin dérive de `FIRESTORE_EMULATOR_HOST`. Même garde étendue aux fichiers d'état de `cleanup-orphan-boulder-images.js`.
- ⚠️ **« Une simulation n'écrit rien, nulle part. »** Le journal n'est écrit que sous `--fix` ; une simulation imprime son détail à la console. La garde émulateur couvrait « mauvaise cible », pas « bonne cible, mauvais mode » — une simple simulation contre la prod a détruit le journal du cron mensuel.

### Seasonal classement (`season.*`) and the end-of-season Finale — a second counter

📖 **Récit complet (calendrier, redémarrage V2.56, clôture, roster, textes de la Finale à remettre) : [`docs/architecture/classement-et-saison.md`](docs/architecture/classement-et-saison.md). À lire avant toute intervention sur la saison.**

`classement_profiles/{uid}.season.{colorCounts,score}` est un **deuxième compteur incrémental indépendant**, ajouté à côté du général et non à sa place : le général suit une progression personnelle pour toujours, la saison sert à déterminer qui se qualifie pour la « Finale de l'année » et a donc besoin d'une fenêtre bornée.

- **La fenêtre est une donnée d'admin, jamais codée en dur** : `app_config/classement_saison` (`debut`/`fin`/`cloturee`), éditée dans `AdminSeasonConfig.tsx`. `ClientDaily.tsx` la lit **une fois au montage** (jamais par validation) et n'applique le delta de saison que si la date tombe dedans. Hors fenêtre, seul le compteur général bouge.
- **Calendrier retenu** : 1er novembre → 31 mai, juin réservé à la Finale. `seasonPhase(config, todayISO)` (pur, testé) rend `'aucune' | 'a_venir' | 'en_cours' | 'terminee'` — une fenêtre enregistrée des semaines à l'avance est un état normal, pas un tableau de zéros.
- ⚠️ **« Enregistrer » et « Redémarrer la saison » ne sont pas deux façons d'ouvrir une saison.** `recomputeSeasonBaseline` **ignore les dates** : « Redémarrer » crédite à chacun **tout son historique** de réussites, et ne donne jamais zéro. Une saison où tout le monde part de zéro s'ouvre avec **« Enregistrer »**.
- ⚠️ **Une saison à zéro a quand même une base de zéro** : la réconciliation saute `season.*` tant que `season.baseScore` est *absent* (0 est une base valide). « Enregistrer » et le flush partagé posent cette base zéro via `seasonZeroBasePatch`.
- **L'intersaison (juin → octobre) est un état légitime, pas une erreur** : `RECONFIGURATION_GRACE_DAYS` vaut **150**, pour qu'aucun rouge quotidien n'apprenne à tout le monde à ignorer les rouges. Le workflow échoue vers le 29 octobre si la fenêtre suivante n'est toujours pas enregistrée. **Ce nombre est lié au départ au 1er novembre : le raccourcir si la saison commence plus tôt.**
- **`classementOptIn` conditionne aussi la qualification**, pas seulement l'affichage public : refuser le classement public, c'est refuser la Finale. Décidé explicitement.
- ⚠️ **Les textes annonçant la Finale aux grimpeurs sont retirés** jusqu'à confirmation de sa faisabilité (décision du 25/09/2026). La **machinerie** est intacte. Les trois textes exacts à remettre, et le pas d'e2e à inverser ce jour-là, sont listés dans le document d'architecture.
- **La clôture** (`scripts/compute-classement-saison.js`, cron quotidien) : simulation par défaut, `--fix` pour agir — c'est le plus destructeur des trois scripts de maintenance. Il **archive d'abord** (`classement_saisons/{"YYYY-YYYY"}`, top 10 par genre, ex æquo au seuil tous inclus), pose `cloturee: true`, et **seulement ensuite** remet `season.*` à zéro. Jamais l'inverse : une remise à zéro prématurée est une perte de données irrécupérable.
- **`cloturee` est le garde qui empêche la réconciliation mensuelle de défaire la remise à zéro** : tant qu'il vaut `true`, la réconciliation saute `season.*` (et seulement lui). Reconfigurer la fenêtre l'efface et la réactive.
- **`client_boulder_results.createdAt` est immuable** (repris tel quel à chaque écriture par `resolvePreviousResultState`, `updatedAt` seul bouge) : c'est lui qui décide à quelle saison appartient une validation ancienne. Ce fut un prérequis, pas un chantier annexe.
- **La génération du roster est une action manuelle d'admin**, pas un automatisme : elle trie les identifiants `"YYYY-YYYY"` côté client (Firestore refuse `orderBy('__name__', 'desc')`) et crée les `competition_participants` manquants avec `?? null` sur chaque champ facultatif (`setDoc` lève sur `undefined`, pas sur `null`).

### Points scoring

`utils/climbingPoints.ts` scores by color string (`jaune` through `rose`), degressive by attempt count. Real "grosse compétition" boulders never use `jaune` in practice (beginner-only) even though the picker still lists it — that's intentional gym policy, not a bug. **Le classement annuel (`classementScore.ts`) n'a aucune notion de `scoring_mode` et n'en aura jamais** — voir plus bas.

⚠️ **DEPUIS LE 06/11/2026 IL Y A UN SEUL BARÈME À ESSAIS, ET DEUX FONCTIONS QUI LE SERVENT — ne pas confondre laquelle appeler :**

| fonction | qui l'appelle | courbe |
|---|---|---|
| **`calculateDailyPoints`** | `classementScore.ts` (ses 3 sites), le défi `bloc_designe` de `ClientDaily.tsx` | **à plancher** |
| `calculateCompetitionPoints(..., 'blocabrac_plancher')` | les compétitions | **à plancher, la même** |
| `calculatePoints` | 🔴 **UN SEUL APPELANT** : le mode `blocabrac` des compétitions **passées** | l'ancienne, à déduction fixe |

Le critère qui gouverne, nommé par l'utilisateur : ***quand on compte des points avec les essais, il doit y avoir une seule façon de le faire, quel que soit le processus compétitif.*** Les **mini-compétitions y sont incluses** depuis le soir du 06/11 : la mesure a montré qu'aucune n'avait jamais produit de résultat (1 créée, **0 document portant un `miniCompetitionId`**), donc la doctrine « proclamé = figé » ne protégeait rien — et comme leurs points sont **recalculés à l'affichage** et jamais stockés, les aligner plus tard aurait réécrit un classement réellement proclamé devant des élèves. C'était le seul moment où c'était gratuit.

⚠️ **Un diff qui supprime `calculatePoints` est faux** (les compétitions passées en mode `blocabrac` se recalculent à l'affichage), **et un diff qui lui ajoute un appelant l'est aussi** : ce serait une troisième courbe. Son **unicité d'appelant** est épinglée par `test/contrats/baremeQuotidien.test.ts`, qui balaie toutes les sources de `src/`.

⚠️ **Ce qui FIGE encore une mini-compétition, et qu'il ne faut pas confondre avec le barème** : `client_course_results.boulderColor` est **figée à la validation**. Une recotation ultérieure ne change donc rien à un classement de séance passée — c'est la couleur qui gele, pas les points, et c'est précisément pourquoi un changement de **barème**, lui, se propage.

🔴 **`scripts/lib/bareme-quotidien.cjs` est la copie CommonJS du barème quotidien, et `reconcile-classement-profiles.js` en dépend.** La copie est inévitable (un script Node ne peut pas importer un module TypeScript) ; ce qui se choisit, c'est **combien** il y en a et si elle est **vérifiée**. Une formule restée en arrière d'un côté ferait réécrire toute la base à l'autre barème **en croyant la réparer**, à la prochaine passe mensuelle, sans qu'aucun écran ne s'en plaigne. Les deux implémentations consomment **la même table figée** (`frontend/test/contrats/baremeQuotidien.test.ts`, 8 couleurs × 60 essais, dans `npm test`).

⚠️ **Et ce que la bascule a coûté, à ne pas réapprendre** : −5 868 points sur 212 655, **26 comptes sur 34 en baisse**, 9 rangs. Le plancher **n'est pas « plus généreux »** : il est plus dur jusqu'au 4ᵉ-5ᵉ essai. Ce qui a été plébiscité au contest est le **principe** (plus jamais zéro), pas la courbe — à 93,7 % de flash, presque personne ne l'avait vue. Le changement a été accepté parce que **le compteur général ne qualifie à rien** : ni badge, ni niveau, ni classement de compétition.

### `competition_participants` — one builder, three callers, and the identity it denormalizes

📖 **Récit complet et incident fondateur : [`docs/architecture/competitions.md`](docs/architecture/competitions.md).**

⚠️ **`buildCompetitionParticipant` (`utils/competitionParticipant.ts`) est le seul endroit où ce document se compose**, et `competitionParticipantId` le seul où se construit son identifiant déterministe (`${uid}_${competitionId}`, dont `firestore.rules` dépend pour un `get()` bon marché). Trois chemins créent une inscription — l'ajout manuel de l'admin, « Générer le roster », et **l'auto-inscription du grimpeur, qui est le chemin NORMAL dans cette salle**. **Tout nouveau chemin d'inscription doit passer par ce constructeur.** C'est la troisième occurrence dans ce projet de « un document, plusieurs rédacteurs, des contrats divergents », après `role`/`roles[]` et l'état ludique.

- **`?? null` sur chaque champ facultatif, jamais `undefined`** — Firestore refuse `undefined` dans un `setDoc`, et l'échec surgit pendant qu'on inscrit quelqu'un, dans la salle, devant lui. `null` est un état légitime ; **une chaîne vide ne l'est pas** et c'est elle qui a causé le défaut d'origine : `null` veut dire « absent » et laisse le repli faire son travail, `''` prétend porter une valeur.
- **`is_client` fusionne `roles` et le scalaire hérité `role`**, avec un repli à `true` quand aucun rôle n'est lisible.
- **Le verrou (`submitted`) n'est délibérément PAS routé par le constructeur** : ce n'est pas une création et il ne touche aucun champ d'identité. Il utilise l'aide à l'identifiant.
- Garanti par un **test de propriété** (les 256 combinaisons de présence/absence), pas par trois cas par chemin : trois tests resteraient verts le jour où quelqu'un ajoute un quatrième chemin.
- L'inscription est ouverte sur une compétition **à venir** *ou* **en cours** (retardataires), jamais terminée/annulée. Le libellé du bouton se lit depuis **les inscriptions de ce grimpeur-là**, jamais depuis le compteur global.

### Announcement texts published to climbers — composed in a pure function, never inline

⚠️ **Tout artefact destiné à sortir de l'application se compose dans une fonction pure, jamais en ligne dans un composant.** La couverture de tests du dépôt s'arrête au bord des fichiers `.tsx` (pas de harnais React) : ce qui y est composé en ligne est **structurellement invisible** — et c'est exactement là que sont nés deux défauts, dont une annonce de classement qui numérotait `1, 2, 3` quand les tableaux affichaient déjà `1, 1, 3`, dans le seul mode où une égalité parfaite en tête est un cas attendu.

⚠️ **Et un artefact IMPRIMÉ ne se contente pas d'une fonction pure : il faut que le générateur IMPORTE celle de l'application.** `utils/diplomaTemplate.ts` compose le diplôme **une fois pour trois lecteurs** — l'écran du moniteur qui le décerne, celui du grimpeur qui le télécharge, et `scripts/regen-diplome-vierge.cjs` qui produit le **vierge imprimable** de `public/docs/` (un `.cjs` peut importer un `.ts` : Node ≥ 22.18 déshabille les types, comme `regen-affiche-bareme.cjs` importe `climbingPoints.ts`).
- 🔴 **Le gabarit était écrit DEUX fois, et les deux copies avaient DIVERGÉ** — `ClientStats.tsx` passait le logo au lieu de l'œuvre, donc le diplôme du grimpeur sortait **sans fond**, presque illisible, pendant que le moniteur en décernait un complet. ⚠️ **Personne ne pouvait le voir : les deux écrans ne sont jamais ouverts côte à côte.** Un écart entre deux chemins jamais empruntés ensemble ne se manifeste pas comme un écart, mais comme un résultat médiocre qu'on suppose normal. `test/contrats/gabaritDiplome.test.ts` exige que les trois passent **la même** image, en affirmant d'abord qu'il n'y a **qu'une valeur distincte**.
- ⚠️ **Composer en `innerHTML` crée une voie d'injection que `textContent` n'avait pas**, et sur l'écran du moniteur le nom affiché est celui **de quelqu'un d'autre**, lu dans Firestore : l'échappement vit dans le module, pas chez les appelants.

`utils/competitionAnnouncement.ts` compose ces textes, et ses tests affirment la propriété qui survit à un changement de format : **les rangs du message sont ceux de l'écran**, section par section — pas que le texte « a l'air bon ». Pas de markdown (`**gras**`) : `AnnouncementBanner.tsx` rend du texte brut.

### Le palmarès gelé, et les règles qu'il a produites (V2.74)

📖 **Récit complet : [`docs/architecture/competitions.md`](docs/architecture/competitions.md).**

> ⚠️ **Un palmarès est un fait daté, pas une requête.** Un résultat calculé à la lecture change quand la donnée change — et ici elle change : une recotation réécrit l'histoire de tous ceux qui ont validé le bloc. Un score qui bouge abîme la confiance ; un podium qui bouge la détruit. D'où `competition_rankings`, **immuable par les règles** (`allow update, delete: if false` pour tout le monde, l'admin compris).

> ⚠️ **Tout artefact dont le calcul doit rester unique se compose dans l'application, jamais dans un script.** Le calcul vit en TypeScript dans `frontend/src/utils/` et n'est pas atteignable depuis un script CommonJS. Le réimplémenter fabriquerait une cinquième divergence.

> ⚠️ **Un script de correction n'a pas besoin de recalculer : chercher d'abord le geste qui SUPPRIME, avant d'envisager un outil de compilation.** `unpublish-competition-rankings.js` supprime, et l'application republie avec l'unique calcul.

> ⚠️ **Tronquer à l'affichage protège l'écran ; tronquer à l'écriture protège la donnée.** Le document est lisible par tout compte authentifié **et** immuable : le nom y entre déjà tronqué, la catégorie d'âge remplace la date, et l'assertion de confidentialité porte sur le **document écrit**, jamais sur le DOM.

⚠️ **Un critère d'égalité doit nommer ce qui, lui, doit DIFFÉRER** — sinon il est satisfait par le cas dégénéré où l'on compare la chose à elle-même. Symétrique exact de la règle « un critère de sortie doit prédire *toutes* les grandeurs observables, y compris celles dont on n'attend aucun mouvement » : **un critère qui ne nomme qu'une moitié de l'attendu se laisse satisfaire par la mauvaise.**

⚠️ **Un critère de rang ne discrimine que sur les dimensions que les critères antérieurs n'épuisent pas** : proposer comme critère suivant un **agrégat** de grandeurs que le précédent compare déjà terme à terme ne peut jamais trancher.

⚠️ **Une publication immuable mérite une confirmation, pas un avertissement.** Ailleurs un avertissement ignoré se répare ; ici il ne se répare qu'avec la clé de service. Et celui qui clique le soir d'un contest n'aura lu aucun document : **un clic survit à ce contexte, une bannière non.** D'où l'interrupteur « Je publie quand même », remis à zéro à chaque ouverture de l'aperçu.

**Une partition par `max(A, B)` ne rend pas A constant à l'intérieur d'une part : elle le majore.** Le classement par niveau max partitionne par `max(niveau de départ, couleur réussie)` : la couleur n'y est constante que pour les grimpeurs arrivés par leur performance.

⚠️ **Le mode `officiel` n'est pas gelable** et la publication le **refuse** (`isScoringModeGelable`). Le jour où la Finale est confirmée, c'est dans `utils/competitionRankings.ts` qu'il faudra l'implémenter, jamais dans l'écran d'administration.

⚠️ **Le critère de départage ultime** — le moins d'essais au total, échecs compris — **ne s'applique QUE si les deux grimpeurs ont réussi quelque chose.** Sans cette garde, en début d'épreuve, celui qui n'avait rien tenté passait devant celui qui avait essayé et échoué, sur l'écran projeté. Sa variante « essais sur les blocs réussis » a été évaluée et **rejetée comme no-op** : à ex æquo réel, les essais sont déjà égaux bloc par bloc.

### Competition scoring modes (`scoring_mode`) — competitions only, never the annual classement

📖 **Récit complet (les cinq modes en détail, le mode officiel, l'écran live, la Finale) : [`docs/architecture/competitions.md`](docs/architecture/competitions.md).**

Une compétition choisit un mode de comptage parmi cinq, stocké dans `competitions.scoring_mode` (défaut `'blocabrac'`). Quatre sont **à points** et passent par `calculateCompetitionPoints` — une fonction **distincte** de `calculatePoints`, jamais appelée par `classementScore.ts` : **ce réglage ne peut pas fuir dans le classement annuel, par construction**.

- **`blocabrac`** : l'ancien barème, déduction fixe par essai. ⚠️ **Plus SÉLECTIONNABLE depuis le 06/11/2026**, mais toujours **LISIBLE** : une compétition passée dans ce mode doit continuer de s'afficher juste. L'option porte `historique: true` dans `scoringModeOptions` et n'est proposée que si c'est déjà le mode de la compétition qu'on édite (sinon MUI afficherait un champ vide, ce qui invite à en changer). 🔴 **Et `AdminCompetitionManagement.tsx` contient DEUX sortes de `'blocabrac'` qui se ressemblent mot pour mot** : un *défaut d'écriture* (`MODE_PAR_DEFAUT`, passé au plancher) et **sept replis de LECTURE** (`doc.data().scoring_mode || 'blocabrac'`), qui disent quel mode avait une compétition créée avant que le champ existe. Les passer au plancher **recoterait rétroactivement des épreuves déjà proclamées** : ils gardent le littéral, exprès, et un test le vérifie.
- **`blocabrac_plancher`** (V2.76, le mode du contest du 5 novembre) : même base par couleur, mais `base × (0,25 + 0,75 × 0,85^(essais−1))`, arrondi **une seule fois à la fin**. Un bloc réussi ne vaut **jamais zéro** (plancher au quart de la base), et **aucune déduction par couleur** : le facteur ne dépend que du nombre d'essais, donc l'ordre des couleurs tient à tous les nombres d'essais et l'anomalie du blanc disparaît *par construction*.
  - **C'est aussi, depuis le 06/11/2026, la courbe du classement QUOTIDIEN** (`calculateDailyPoints`, même `plancherPoints`, même table — pas une copie de la formule, le même code). Voir « Points scoring » plus haut.
  - 🔴 **Ce mode est NÉ comme un nouveau mode plutôt que comme une modification de `calculatePoints`, et c'est ce qui a rendu la bascule possible ensuite.** La règle qui l'a produit vaut toujours : **une formule qu'un script REJOUE SUR TOUT L'HISTORIQUE ne se modifie pas — elle se double.** Le contrôle le moins cher reste qu'aucun test existant n'ait eu besoin d'être touché (454 tests à la V2.76, 0 remplacé ; et à la bascule du 06/11, les 4 seuls tests modifiés étaient ceux qui portent explicitement le classement quotidien).
  - ✔️ **L'anomalie du blanc est SOLDÉE au quotidien depuis le 06/11/2026**, et avec elle les quatre inversions de couleurs du barème classique (blanc < noir aux essais 8-30, rose < noir 15-30, blanc < rouge 15-20, blanc < violet 17-20 — vérifié sur 8 couleurs × 40 essais). ⚠️ **Ce fichier a longtemps affirmé l'inverse** (« n'a de bon moment pour être corrigée à aucune date ») : l'argument était juste sur le COÛT et muet sur le critère d'uniformité, qui l'emporte. Ce qui reste vrai de cet argument : **la bascule a bien réécrit tout le passé**, et c'est pour ça qu'elle s'est faite une fois, annoncée, en déployant l'application et le script **ensemble**. Et les **mini-compétitions ont été alignées le même soir**, une fois mesuré qu'aucune n'avait jamais tourné : l'anomalie ne survit donc **nulle part** dans un calcul vivant, seulement dans le mode `blocabrac` des compétitions déjà jouées.
  - ⚠️ **Deux chiffres FIXES** (`PLANCHER_RATIO`, `PLANCHER_TAUX`), volontairement **non paramétrables** par compétition : `personnalise` existe déjà pour qui veut régler lui-même.
  - ⚠️ **La clé technique décrit la RÈGLE, jamais son rang d'apparition** : pas de `blocabrac_v2`, illisible dès qu'un v3 existerait.
  - ⚠️ **`attempts` est borné à 1 par le bas dans la fonction** : à 0 essai le facteur dépasserait 1 et un bloc vaudrait **plus** que son flash. L'invariant « le flash est le maximum » tient dans `plancherPoints`, pas chez l'appelant.
  - ⚠️ **La table des points est publiée aux grimpeurs**, et dans **DEUX** documents, qui ne la tiennent pas de la même façon. L'**affiche d'accueil** (`npm run affiche:bareme`) est **générée** en important `climbingPoints.ts` : elle ne peut pas mentir. La **page « Barème de points » du topo papier** porte des nombres **RECOPIÉS à la main**, donc vérifiés contre la table figée par `test/contrats/baremeQuotidien.test.ts`. ⚠️ **Un chiffre affiché qui ne serait pas celui que le code calcule serait pire que l'ancien barème** — et l'affiche est **imprimée, donc définitive**. Son générateur **refuse d'écrire si elle déborde sur 2 pages** (l'encadré de bas de page disparaîtrait) : la marge est de **moins d'une ligne**, tout texte ajouté doit en retirer autant.
  - 🔴 **Un client sur un ancien bundle retombe silencieusement sur l'ancien barème, sans aucun message**, et depuis le 06/11 ça ne concerne plus seulement les compétitions : sous `registerType: 'prompt'`, un grimpeur qui n'a pas cliqué « Mettre à jour » crédite encore des deltas à l'ANCIENNE courbe dans le compteur partagé. **Une protection qui vit dans le client ne couvre que les clients qui l'ont reçue** — le filet est la réconciliation mensuelle, qui recalcule tout. **Déployer AVANT de poser un mode sur une compétition de prod**, jamais l'inverse.
- **`blocs_valides`** : chaque bloc porte son `points_value`, acquis en entier à la réussite. ⚠️ Sur un **bloc du jour réutilisé**, ce champ est **effacé** (`deleteField()`) dès qu'il quitte la compétition — le même bloc physique peut resservir ailleurs avec un autre mode.
- **`personnalise`** : barème propre à cette compétition (`competitions.custom_scoring`).
- **`officiel`** (style FFME/IFSC) : **pas une somme de points, un tri** — tops, puis zones, puis essais au top, puis essais à la zone (`compareOfficialTotals`). ⚠️ **Cet ordre vient d'une connaissance générale IFSC, pas d'une lecture du règlement FFME en vigueur : à vérifier avant de s'en servir pour trancher une vraie compétition.** Version **simplifiée** assumée (cumul sur toute l'épreuve), pas le « classement de classements » de l'IFSC. Les **égalités sont l'état normal**, pas un cas limite : `rankOfficialEntries` (1, 1, 3) est utilisé partout où ce mode affiche une position.
  - **La cohérence des saisies est imposée à l'entrée**, jamais après coup : `utils/competitionValidation.ts`'s `applyCompetitionValidationUpdate` (pure, testée) — un top force la zone, décocher la zone annule le top, les essais à la zone sont bornés par les essais au top.
  - **Saisie par un juge** (`pages/CompetitionJudgeEntry.tsx`), pas par auto-déclaration : même document, même débounce, aucun changement de schéma ni de règles. Verrouillage tout-ou-rien.
  - **Une égalité parfaite en tête se tranche par une super-finale**, pas par un titre partagé — sans code dédié : on ajoute un bloc de plus à la même compétition.

⚠️ **`AdminCompetitionLiveDisplay.tsx` est le seul des trois écrans de classement qui PAGINE, et le seul que personne ne regarde.** La page 1 est `slice(0, 10)` et ses rangs sont calculés **sur la tranche** — correct uniquement parce que c'est un *préfixe* ; paginer 11-20 redémarrerait silencieusement chaque page à 1. Le dépôt n'a **aucun ErrorBoundary** : une exception y est un écran blanc que personne ne voit tomber. `test/e2e-live-display-flow.mjs` est le filet, et ses deux propriétés ont chacune été vues rouges **séparément** — aucune ne remplace l'autre.

Comme `liveDisplayEnabled`, `scoring_mode`/`custom_scoring` sont **verrouillés côté serveur** dès que la compétition quitte `status: 'à venir'` : changer le mode en cours d'épreuve changerait rétroactivement le score de tout le monde.

### Multiplicateur de points par bloc (`boulders.points_multiplier`, V2.77)

📖 **Récit complet : [`docs/architecture/competitions.md`](docs/architecture/competitions.md).**

Un bloc de compétition peut compter double. Champ **nombre** (absent ou `null` = ×1), liste
blanche `[1, 2]` dans `firestore.rules` — l'interface n'expose que ×1/×2, mais un ×3 futur ne
demandera **aucune migration**. Pas de repli dans le code : un `0` annulerait des points en
silence, et c'est la règle serveur qui l'interdit.

🔴 **LE CYCLE DE VIE EST INVERSÉ PAR RAPPORT À `points_value` : le multiplicateur est CONSERVÉ
à la clôture, et effacé au RATTACHEMENT.** `competition_results` ne stocke **aucun point** (des
faits bruts seulement) : les points sont recalculés à chaque affichage, donc effacer le
multiplicateur à la clôture rendrait au simple, pour toujours, les blocs doublés d'une épreuve
terminée. Effacer au rattachement (`handleConfirmAddExisting`) ferme le défaut symétrique —
l'héritage du ×2 par une compétition future. ⚠️ **Deux des trois clauses sont des ABSENCES**,
qu'aucun test d'exécution n'attrape : le filet est `frontend/test/contrats/pointsMultiplier.test.ts`,
qui lit les **sources**, comme le contrat de `registered_count`.

⚠️ **Le multiplicateur s'applique APRÈS l'arrondi**, dans un **emballage** de
`calculateCompetitionPoints` (son corps a cinq retours anticipés : il n'y a pas de « fin » où
glisser une ligne). Couvre les cinq modes uniformément. L'ordre inverse décale 86 des 160
combinaisons couleur × essais et ferait afficher 158 pour un crédit de 317.

⚠️ **CINQ sites composent un bloc pour le calcul, chacun mappant ses champs un par un** : les
quatre écrans de classement (live TV, palmarès gelé, stats admin, stats ouvreur) et l'aperçu du
grimpeur. **Tout nouveau lecteur doit transmettre ce champ** — un seul qui l'oublie compte le
simple pendant que les autres comptent le double, sur la même compétition.

⚠️ **Il COULE dans le départage** (la dureté d'un bloc *est* sa valeur en points dans un mode à
points), et **PAS** dans le classement par niveau max (qui partitionne par couleur). Annonçable
tel quel : *un bloc doublé compte double partout, départage compris ; il garde sa couleur.*

⚠️ **Asymétrie assumée : contrairement à `scoring_mode`, ce champ n'est PAS verrouillé quand la
compétition démarre** (demande explicite). Le changer en cours d'épreuve change donc le score de
tout le monde rétroactivement : à régler **avant** le coup d'envoi et **avant** la publication du
palmarès, qui est immuable. Tenu par la procédure, pas par les règles.

### ⚠️ Un `writeBatch` plafonne à 500 opérations, et son échec est tout-ou-rien

📖 **Récit complet (l'échelle qui l'a rendu atteignable, et l'effet de bord qu'elle a produit sur les premiers ascensionnistes) : [`docs/architecture/competitions.md`](docs/architecture/competitions.md).**

Tout geste qui écrit **une opération par bloc** (ou par compte) passe par
`utils/firestoreBatchChunks.ts`'s `decouperEnLots`, jamais par un lot unique non borné.
Au-delà de 500, `commit()` lève et **rien** n'est écrit : c'est la classe de panne que ce
dépôt redoute le plus — **permanente et déterministe** (chaque nouvelle tentative échoue à
l'identique) sous un « Une erreur est survenue » qui la fait passer pour transitoire.

⚠️ **`decouperEnLots` est un garde de SEUIL, pas une optimisation** : sous 450 il rend un lot
unique, donc le geste est inchangé, atomicité comprise. Il ne change quelque chose que dans
le cas qui, sans lui, ne marcherait pas du tout.

⚠️ **Le découpage échange « rien n'est écrit » contre « peut-être une partie » : le message
d'erreur doit le DIRE.** Un message qui affirme « Aucun bloc n'a été modifié » est vrai avec
un lot et **faux** avec deux — et un message faux sur un écran qui règle des points est pire
que pas de message, puisque l'ouvreur se fie alors à une salle qu'il croit intacte. Les quatre
gestes de `CompetitionBouldersList.tsx` comptent donc leurs lots commités et distinguent les
deux cas.

⚠️ **Et une boucle de `updateDoc` séquentiels n'est pas une solution de repli** : c'est un
aller-retour réseau par document, soit une demi-minute d'écran figé sur une salle entière,
sans aucune atomicité ni retour visuel. C'était le cas de « Réorganiser les numéros ».

### Bloc Roulette — a free, stateless daily-challenge draw

📖 **Récit complet (le catalogue, les familles, les traversées, les bornes de niveau) : [`docs/architecture/jeu-et-missions.md`](docs/architecture/jeu-et-missions.md).**

`utils/roulette.ts` tire une proposition dans un catalogue fixe, plus une « roulette de la mort » à part.

- ⚠️ **Le module n'importe RIEN de Firestore**, et c'est la propriété qui rend la fonction gratuite : le tirage et le « relancer » ne coûtent ni lecture ni écriture. Tout ce dont il a besoin est déjà en mémoire. À préserver à chaque modification.
- **Pondération par niveau** : max−1 (~70 %), max (~20 %), max+1 (~10 %), avec plancher et plafond ; `levelExcludedE` empêche la famille E (« réussite partielle ») d'apparaître à quelqu'un déjà au sommet.
- **La famille E n'écrit jamais dans `client_boulder_results`** : sur un bloc max+1 la proposition ne demande qu'une tentative partielle, et l'écrire corromprait classement, badges et niveau automatique.
- **« J'ai relevé le défi »** fait **une** écriture sur `user_ludic_state` (compteur + liste des 10 derniers), **zéro lecture supplémentaire**, et **jamais** `client_boulder_results`. Pas d'interface optimiste : le compteur visible ne bouge qu'après résolution de l'écriture.
- ⚠️ **Ce compteur est 100 % déclaratif, pour toutes les familles. Il ne doit JAMAIS devenir l'entrée de quoi que ce soit de dérivé** (badge, niveau, contribution au classement) : un badge « 10 défis relevés » serait auto-attribuable en dix clics et rouvrirait par le côté ce que l'invariant de la famille E ferme. Affichage seulement, pour toujours.
- **La « roulette de la mort »** est toujours max+1 **sans repli** : elle renvoie `null` plutôt que de rebasculer silencieusement sur max, puisque sa rareté est tout son intérêt.
- **Le filtre « déjà validé » est limité à la session**, pas à l'historique complet — choix délibéré pour garder le tirage gratuit. ⚠️ **Le texte du catalogue ne doit jamais promettre plus que ce mécanisme ne peut tenir** : écrire « pas encore fait aujourd'hui », jamais « jamais validé ».
- **L'anti-lassitude vit dans `localStorage`**, lu/écrit par `ClientDaily.tsx` autour de l'appel : `roulette.ts` reste une fonction pure de ses entrées, donc trivialement testable avec un `rng` injecté.
- **`wallCounts`** (compteur par mur, dans `user_ludic_state`) alimente la famille « murs délaissés ». **Délibérément sans script de réconciliation**, contrairement à `colorCounts` : c'est un champ privé et purement ludique, dont aucune dérive n'est un problème d'intégrité.
- L'ordre du tableau `walls` de `config/gymConfig.ts` suit le **circuit physique réel** de la salle, pas l'ordre d'ajout historique.
- **Document de référence du staff** : `topo-roulettes-defis-source.html` → `npm run topo:roulettes`. À resynchroniser dès qu'une entrée du catalogue, une borne de niveau ou une règle de défi change.

### L'état ludique hors de `users` (`user_ludic_state`)

📖 **Récit complet (la migration, ses passes, la mesure, les scripts) : [`docs/architecture/etat-ludique.md`](docs/architecture/etat-ludique.md).**

⚠️ **`users/{uid}` est lu EN ENTIER par chaque écran du staff** (`getDocs(collection(db, 'users'))`, sans filtre), et le SDK client **n'a pas de projection de champs**. N'y mettre que des champs d'identité et de droits : nom, rôle, niveau, date de naissance, inscriptions. **Tout état propre à un utilisateur — compteur, préférence, historique d'affichage — va dans `user_ludic_state/{uid}`**, lu et écrit par son seul propriétaire.

- **`services/ludicState.ts` est le seul fichier qui lit ou écrit cette collection**, même discipline que `imageStorage.ts` pour Cloudinary. `firestore.rules` l'ouvre au propriétaire seul.
- **Déploiement terminé (03/10/2026)** : plus aucune copie héritée en production.
- 🔴 **`scripts/backfill-ludic-state.js --fix` ne doit PAS être relancé.** « Sans danger par construction » était faux et le suivre détruirait des données : le durcissement protège contre l'écrasement d'une valeur plus récente, pas contre le **remplissage d'un champ que le grimpeur a délibérément supprimé** — une absence et un champ jamais migré sont indiscernables, il n'y a pas de pierre tombale.
- **Ordre correct pour qui finirait ce travail** : lancer d'abord la **simulation** de la purge, traiter tout avertissement « jamais migré » comme *à investiguer*, jamais comme *lancer le backfill*. Pour un champ supprimé en aval, la vérité est l'absence : il faut le purger, via la dérogation explicite `purge-legacy-ludic-fields.js --purge-unmigrated <uid>.<champ>` — **délibérément sans forme en masse**, parce que le jugement qu'elle encode ne se fait que compte par compte.
- Le script distingue les deux cas qu'il confondait : **aucun document `user_ludic_state`** est un « jamais migré » certain (refusé, sans suggestion de dérogation) ; **un document vivant auquel ce seul champ manque** est le cas ambigu, rapporté avec son `updated_at`.

### Défis entre potes — a `challenges` collection, built on Bloc Roulette's counters

📖 **Récit complet, incidents et détail des quatre structures : [`docs/architecture/jeu-et-missions.md`](docs/architecture/jeu-et-missions.md).**

`utils/challenges.ts` est un petit module pur (gagnant et progression seulement, aucun import Firestore) derrière une collection `challenges/{id}` : 2 à 6 amis, quatre structures (`seuil`/`fenetre`/`bloc_designe`/`declaratif`).

- **`progress` est un champ map unique sur le document**, jamais une sous-collection : ⚠️ **c'est le plafond de 6 participants qui rend la limite d'écriture par document sans objet — ne jamais le relever sans revoir le modèle.**
- **Aucune notification poussée nulle part dans cette application** : un défi se découvre en ouvrant « Potes de grimpe ». Pas d'étape d'acceptation par défi — le consentement, c'est d'être déjà amis.
- **Même discipline de compteur incrémental** que `classement_profiles` : les défis actifs sont chargés **une fois** au montage et gardés en mémoire, jamais réinterrogés par validation.
- ⚠️ **Le flush débouncé exécute DEUX transactions successives, et non une seule** : ① `classement_profiles` + `user_ludic_state` (score, murs, missions — ce qui ne peut pas être perdu), puis ② `challenges.progress` seul, dont l'échec est journalisé et ne va pas plus loin. **La progression d'un défi est un bonus ; le score d'un grimpeur ne l'est pas**, et partager une transaction faisait mourir le second avec le premier — en production, sur de vraies validations. L'échec de la seconde n'est **pas** relancé : remettre en file ferait réappliquer un delta de classement déjà écrit.
- ⚠️ **Une transaction Firestore exige que TOUS les `tx.get()` précèdent la première écriture, sur l'ENSEMBLE de la transaction** — pas document par document. Toute addition à cette transaction doit préserver l'ordre « lectures, puis écritures ».
- ⚠️ **Aucune écriture ne reconstruit un document depuis l'état en mémoire** : ou bien le document a été lu dans la même transaction, ou bien l'écriture est additive par construction (`increment`, `arrayUnion`, chemins pointés), ou bien elle est refusée.
- ⚠️ **Un test ne doit jamais créer la donnée dont il teste l'existence. Si le livrable est un document de production, le contrôle doit le lire là où il vit.** Quatre fois ce projet a connu la même forme d'échec, où tout avait l'air d'aller : un `catch` qui avalait, un état React juste pendant que Firestore était corrompu, un test de règles qui semait son propre badge, et une validation visible pendant que le compteur était refusé. **Ce qui rassure est une fois de plus ce qui trompe.**
- ⚠️ **Un échec journalisé n'est pas un échec signalé.** Si une panne peut rester invisible au grimpeur pendant que sa donnée n'est pas enregistrée, elle doit apparaître dans l'interface, pas seulement dans la console. Corollaire, plus important que la règle : ***« Une escalade qui ne compte que les échecs consécutifs ne peut pas se déclencher sur un échec sélectif. »*** Rien ne réessayait, et une validation réussie entre-temps remettait le compteur à zéro ; le hook réarme désormais son minuteur.
- **La clôture est une action de consultation, sans cron** : `fenetre` se clôt elle-même à la première ouverture après son terme ; `seuil`/`bloc_designe` offrent un bouton à **n'importe quel** participant. Les règles imposent une clôture à un coup et bornée aux champs : une écriture touche `progress` (et seulement la clé de l'appelant, via un `diff()` **imbriqué**) **ou** `status`+`winner_uid`, jamais les deux.
- **Suppression par le créateur**, à tout moment. ⚠️ Sa sûreté en vol était **fausse** jusqu'au 02/10/2026 : sur un document supprimé `resource` est nul, donc la règle de lecture **plantait**, ce qui arrive au client en `permission-denied` et faisait échouer toute la transaction partagée. Corrigé des deux côtés (`resource == null ||` dans la règle, et la sortie du défi de la transaction partagée), avec deux tests de règles permanents. ⚠️ Et comme les défis sont chargés **cache-first**, un défi supprimé sur un autre appareil survit dans l'IndexedDB locale.
- **Pas de script de réconciliation**, comme `wallCounts` : enjeux faibles, documents de courte vie. ⚠️ Position **affaiblie** depuis que `challenges.progress` est un compteur incrémental **à la fois** sans filet **et** à échec silencieux : à revoir avant que quoi que ce soit n'en dérive une conséquence.

**`scripts/audit-prod-catalog.js`** (lecture seule, code de sortie ≠ 0 en erreur) contrôle la prod contre les **contrats** que le code suppose — aucun identifiant de badge n'est codé en dur, l'attribution se fait par `type`. Il vérifie aussi les **références mortes** entre collections. ⚠️ **Une référence ne peut pas être auditée côté serveur, et c'est justement celle qui a cassé** : le défi actif d'un grimpeur n'est stocké nulle part, il est reconstruit depuis le cache du navigateur. Ne pas laisser le vert de cet audit laisser croire que cette classe de défaut est couverte. **Tout chantier qui dépend d'un document de catalogue ou de configuration a une étape de déploiement explicite « le créer en prod », vérifiée en exécutant cet audit.**

⚠️ **Une règle d'audit ajoutée à une base qui a un passé doit être précédée d'un rattrapage, ou bornée dans le temps. Sinon elle naît comme un avertissement permanent, et un avertissement permanent n'est plus un signal.** L'ordre est donc **rattraper d'abord, contrôler ensuite** — à partir de là toute occurrence est une régression réelle, et c'est ce qui lui donne sa valeur. ⚠️ Le rattrapage lui-même a une **fenêtre de tir** (il réécrit des données affichées) : la vérifier avant, pas après. Et un contrôle né vert sur un terrain propre **ne prouve rien par lui-même** : il doit avoir été exercé dans les deux sens.

⚠️ **La distinction qui rend un tel contrôle utilisable est PAR CHAMP, pas par document** : un champ absent de la participation *alors que* le compte le porte est un défaut d'inscription ; absent des deux, c'est une lacune du **compte**, comptée mais tenue hors du rapport.

**Comptes de test.** Ils servent à **répéter un geste destructif** en production avant de l'appliquer à tout le monde — jamais à **détecter** un défaut : ils sont jeunes et propres, alors que les défauts de ce projet naissent de l'**état accumulé**. Pour détecter, l'instrument est l'audit de production. Corollaire : un compte de test gardé des années vaut **plus**, pas moins.

### Badges (`badges` / `client_badges`) et leur effet sur `users.level`

📖 **Récit complet : [`docs/architecture/badges-et-niveaux.md`](docs/architecture/badges-et-niveaux.md).**

`badges` est un petit catalogue tenu à la main ; `client_badges/{uid}_{badgeId}` lie un badge à un compte et est **immuable une fois créé** (`update, delete: if false`). `utils/badgeActivation.ts`'s `computeBadgeActive` décide **à la lecture** si un badge possédé s'affiche en couleur ou grisé.

- **Trois types** : `manual` (décerné par un moniteur), `automatic` (badges de couleur, attribués tout seuls dès le critère rempli, rétroactivement), `mission`. Un plain client ne peut créer qu'un document pour son propre uid, `awardedBy == "auto"`, identifiant canonique, exactement cinq clés, et seulement si le badge existe avec le bon `type`.
- ⚠️ **La mise en veille n'est pas cosmétique, elle pilote une chaîne** : badge grisé → niveau qui baisse → cible des défis `seuil`, calibrage de la Roulette et affichages « niveau max » qui se décalent. Un badge de couleur ne reste allumé que si un bloc de cette couleur validé par le grimpeur est encore `is_active && type === 'daily'`.
- **`baseLevel` = niveau *déclaré*, `level` = niveau *constaté*.** Tant qu'un badge de couleur est actif, `level` suit le plus haut ; quand tous dorment, la synchronisation réécrit `level` vers `baseLevel`, **jamais vers le haut**. Enregistrer son profil est une **re-déclaration** : `ClientProfile.tsx` écrit `baseLevel` en même temps que `level`.
- **Une baisse de niveau ne peut pas casser un défi en cours** : `seuil` compare une valeur cumulée à une cible fixe, et le niveau ne décide que des validations *futures*. Aucune progression n'est recalculée ni diminuée.
- Un badge grisé doit **se lire comme un objectif, pas comme un bug** : le `Chip` explicatif de `ClientStats.tsx` et la ligne d'aide sont là pour ça.

### First ascents (`boulders/{id}.firstAscents`) — a capped list, not a counter, V2.61

📖 **Récit complet : [`docs/architecture/blocs.md`](docs/architecture/blocs.md).**

Sur un bloc de couleur dure (`gymConfig.firstAscentColors`), les cinq premiers à l'avoir validé s'affichent sur sa fiche. La liste vit **sur le document du bloc** (`firstAscents: {uid, displayName, at}[]`), déjà chargé : coût ≈ 0 lecture, ≤ 5 écritures sur toute la vie du bloc.

- **Le consentement est un champ dédié**, `firstAscentOptIn` dans `user_ludic_state/{uid}` — jamais `classementOptIn`. Évalué au moment de la validation : l'activer plus tard ne rattrape rien, et l'interface le dit.
- ⚠️ **Les règles imposent l'ajout en fin de liste, pas seulement la taille** : `isAppendOnly4()` déroule jusqu'à 4 comparaisons indexées, parce que Firestore **n'a pas d'opérateur de concaténation de listes** (`list + list` est une erreur, constatée sur l'émulateur). Si `FIRST_ASCENT_LIST_MAX` change, ajouter un index déroulé et relever le plafond.
- L'écriture est **immédiate**, jamais débattue dans la transaction débouncée du classement : `utils/firstAscentWrites.ts`, qui **relit le bloc à l'instant de l'écriture** (jamais la copie en mémoire, qui peut être périmée). Un échec n'est que journalisé — la validation du bloc, elle, a déjà réussi.
- `utils/firstAscents.ts`'s `shouldRecordFirstAscent()` centralise les six conditions. Se retirer n'est pas rétroactif ; `scripts/purge-first-ascent-entry.js --uid <uid>` existe pour une demande explicite.

### Boulder attribution: `openedBy` (who opened it) vs `created_by` (who entered it), V2.65

📖 **Récit complet : [`docs/architecture/blocs.md`](docs/architecture/blocs.md).**

⚠️ **Ne jamais confondre les deux champs.** `created_by` (uid, automatique, jamais réécrit) dit **qui a saisi** le bloc dans l'application ; `openedBy` (`{uid, displayName} | null`, choisi dans un menu, modifiable après coup) dit **qui l'a ouvert** physiquement.

- `displayName` est **dénormalisé** et figé à l'écriture : un client ne peut pas lire le `users` d'un autre uid. Un changement de nom ultérieur ne réécrit pas les blocs passés.
- `null` est une valeur **normale et fréquente** : tout lecteur doit la rendre sans message d'erreur.
- Le menu se construit depuis le **vivier courant** (`utils/staffAccounts.ts`, `buildOuvreurOptions()`, fusion `role` + `roles[]`), une fois par montage de formulaire.
- **Jamais affiché tant qu'une cotation de compétition est cachée** : `openedBy` n'apparaît qu'une fois le bloc redevenu `type: 'daily'`.
- Les règles valident **l'uid, pas l'honnêteté du choix** (`isValidOpenedBy()` → `hasRoleUid(uid, "ouvreur")`), et ne paient leur `get()` que si `openedBy` est dans le diff de l'écriture.

### Opener's note (`boulders/{id}.openerNote`), V2.66

📖 **Récit complet : [`docs/architecture/blocs.md`](docs/architecture/blocs.md).**

Texte libre de l'ouvreur (intention du mouvement, nom donné au bloc, avertissement). `openedBy` dit **qui**, `openerNote` dit **ce qu'il avait en tête**. Même doctrine : n'apparaît que s'il est rempli, jamais sur un bloc de compétition, présent dans **les deux** formulaires.

⚠️ **Plafonné à 300 caractères**, côté client **et** dans `firestore.rules` (`isValidOpenerNote()`, sans `get()`, donc appliqué inconditionnellement) : `boulders` se charge en masse par mur, une note sans borne reproduirait exactement le problème de coût qui a sorti les images vers Cloudinary.

### Method log (`carnet de méthodes`) — `boulders/{id}.methodCounts`/`methodVotes`, V2.67

📖 **Récit complet : [`docs/architecture/blocs.md`](docs/architecture/blocs.md).**

Les grimpeurs votent la ou les techniques employées, dans un **vocabulaire fixe** (`gymConfig.ts`'s `climbingMethods`, dont les clés sont recopiées mot pour mot dans `methodVocabulary()` de `firestore.rules` — **à garder synchronisés à la main**), 3 au maximum, affichées à partir de 3 votes (`summarizeMethodVotes` renvoie `null` en dessous : on n'affiche rien plutôt qu'un « 100 % » trompeur sur un vote unique).

- **Deux écritures dans une seule transaction** : le vote sur le `client_boulder_results` du grimpeur, l'agrégat sur le bloc. `utils/methodVoteWrite.ts` relit les deux documents.
- ⚠️ **Dans les règles, un `get()` à l'intérieur d'une transaction voit l'état d'AVANT la transaction, jamais une écriture sœur faite plus tôt dans la MÊME transaction** — vérifié sur l'émulateur, pas supposé (`firestore.rules.test.ts`). C'est ce qui rend `isValidMethodVoteUpdate()` possible. Toute règle future qui voudrait recouper deux documents écrits ensemble doit relire ce test avant de supposer « avant » ou « après ».
- Modifiable, pas en ajout seul ; `methodVotes` ne bouge qu'au passage 0 ⇄ ≥1 méthode.
- Filet : `scripts/reconcile-method-counts.js` (mensuel, simulation par défaut, `--fix`, même garde de dérive que la réconciliation du classement).
- Seulement sur des blocs `type: 'daily'` hors compétition — la méthode employée renseigne sur la difficulté, qui reste cachée pendant une grosse compétition.

### Weekly missions — `user_ludic_state/{uid}.weeklyMissions`, V2.68

📖 **Récit complet (les huit missions, la grille tamponnée, le badge) : [`docs/architecture/jeu-et-missions.md`](docs/architecture/jeu-et-missions.md).**

Huit missions remises à zéro chaque semaine ISO, récompensées par un **badge** à la première grille complète (jamais par des points de classement), avec un compteur de répétitions. ⚠️ **Distinct de `weeklyGoalItems`, et coexiste avec lui** : un objectif est fixé *par le grimpeur pour lui-même*, une mission est fixée *par la salle, identique pour tous*. Ne pas fusionner les deux, ne pas supprimer l'un.

- **Aucun cron, aucune vérification de date côté serveur** : `resolveWeeklyMissionsState` compare la semaine ISO stockée à celle de l'horloge **du client**, même doctrine de confiance que le reste de l'application. **Ne jamais construire de vérification serveur pour cela.**
- **`level` et `countsChildWalls` sont figés à l'ouverture de la semaine**, jamais redérivés en cours de semaine. L'âge vient de `getSeasonAge` (**jamais `getCivilAge`** : un seuil DÉCIDE, voir la section « age vs dateOfBirth »), à ne jamais recalculer ailleurs.
- **M1 passe par le geste « Je l'ai refait », jamais par « Réussi »** ; **M3 (flash) exige un bloc jamais essayé** (`neverTriedBefore`), un seul essai sur une répétition n'est pas un flash ; **M4 bis** remplace M4 pour un grimpeur au plafond, et est purement déclaratif. Les plafonds et planchers réutilisent ceux de la Roulette — **ne pas écrire une seconde implémentation**.
- ⚠️ **Si les missions devaient un jour rapporter des points de classement, les gestes ne devraient plus compter** : l'écart de confiance est acceptable pour un badge, pas pour des points.
- **M8 se replie dans l'écriture que la Roulette fait déjà ; M1-M7 dans la transaction débouncée partagée — jamais une écriture à part.** Une seule écriture vers `user_ludic_state` par transaction, jamais deux `tx.set()` sur la même référence.
- ⚠️ **V2.68 a livré un bug qui effaçait la grille** : le flush n'ajoutait `user_ludic_state` à ses lectures que si des deltas de murs existaient — condition écrite avant les missions. Tout flush ne portant que des missions reconstruisait la grille depuis le vide. Correctif structurel : le jeu de lectures est dérivé par `classementFlushReadKeys(pending)`, et `buildClassementFlushWrites` **lève** sur toute écriture vers un document qu'il n'a pas lu (une écriture perdue mais bruyante vaut mieux qu'une corruption silencieuse). Vérifié comme **propriété** sur les 1024 combinaisons : ajouter un champ à la transaction sans étendre les lectures fait rougir le test tout seul.
- **Le badge est de `type: 'mission'`, un TROISIÈME type à côté de `manual` et `automatic` — ne jamais réutiliser `automatic`** : `computeBadgeActive` tient un badge sans couleur pour toujours actif, donc le faire passer par la boucle d'attribution automatique l'aurait donné à tout le monde dès la première ouverture de « Mes stats ».
- **Une quatrième idée du même document — un « mode flash » à points doublés — a été explicitement REJETÉE, pas reportée** : la réconciliation effacerait silencieusement des points d'une autre origine à sa prochaine passe, et l'application n'a aucune notification poussée pour annoncer la fenêtre. Ne pas la réintroduire sans résoudre les deux.

### Daily boulder results: the first success is the measure, a repeat is not (V2.69)

📖 **Récit complet : [`docs/architecture/blocs.md`](docs/architecture/blocs.md).**

Le barème récompense le petit nombre d'essais parce qu'il signale la difficulté **relative au grimpeur** — un signal qui n'existe qu'à la première rencontre. Laisser une répétition réécrire le résultat ferait converger le classement vers « 1 essai partout ».

- **`utils/boulderResult.ts` (pur) + `writeBoulderResult` de `ClientDaily.tsx` sont l'unique chemin d'écriture** de `client_boulder_results` depuis cet écran : `setDoc(..., { merge: true })` ne portant **que** les champs que le geste contrôle, `createdAt` repris du document stocké.
- **Trois états de la fiche** : déjà réussi → lecture seule ; « Corriger ma saisie » (sans limite de temps) → seul chemin pour changer les essais ou annuler ; sinon → choix explicite des essais puis « Réussi »/« Échoué ». `handleValidateSuccess` revérifie le résultat stocké : la règle ne repose pas sur la seule interface.
- **Un échec puis une réussite est une PREMIÈRE réussite** : la règle porte sur « déjà *réussi* », jamais « déjà *saisi* ».
- **Aucun nombre d'essais par défaut** : le `Select` démarre vide, « Réussi » est inerte tant qu'on n'a pas choisi. « Échoué » n'en demande pas (`attempts: null` est un état légal).
- **Les gestes de mission n'écrivent jamais de résultat** (`recordMissionGesture`), et chacun ne s'affiche que s'il ferait avancer la grille.
- ⚠️ **Grammaire des boutons, à conserver pour tout bouton futur** : un bouton qui écrit un résultat est un **adjectif d'état** (« Réussi », « Échoué ») ; un bouton qui n'en écrit pas parle à la **première personne, au passé** (« J'ai testé ce bloc », « Je l'ai refait », « J'ai relevé le défi »), est *outlined*, et porte la légende grise « n'enregistre pas de résultat ».
- **« Effacer cet échec »** supprime le document (un échec stocké fermerait M3 pour toujours sur ce bloc), refusé si un vote de méthode s'y trouve encore (`canEraseFailure`), sans effet sur le classement ni les missions.
- **Lacune connue, assumée** : `firestore.rules` laisse le propriétaire réécrire son propre résultat. La règle est tenue par l'interface, pas par le serveur.

### Weekly goals (`ClientScreen.tsx`) — cumulables, calculés en direct, jamais persistés

📖 **Récit complet : [`docs/architecture/jeu-et-missions.md`](docs/architecture/jeu-et-missions.md).**

`weeklyGoalItems` est une **liste cumulable** d'objectifs de la semaine : `{type:'color'}`, `{type:'boulder'}` ou `{type:'all'}`, librement combinables, plafonnée à `MAX_WEEKLY_GOAL_ITEMS`.

- `utils/weeklyGoal.ts` est un **module pur, sans import Firestore**, comme `roulette.ts` et `challenges.ts`. `upsertGoalItem` **remplace** un objectif de même nature au lieu d'en créer un second.
- **La progression est recalculée à chaque chargement, délibérément PAS un compteur incrémental** — contrairement à `classement_profiles`/`wallCounts`/`challenges.progress` : la lecture existait déjà pour la série, et c'est une statistique personnelle, bon marché à recalculer. Le `colorById` n'est chargé que si un objectif de type couleur existe.
- **Même sémantique « première réussite de la semaine » pour les trois types**, y compris `'boulder'` : choisir comme objectif un bloc validé depuis longtemps s'affiche honnêtement comme non fait, plutôt que trivialement satisfait.
- **Repli de lecture pour l'ancien format** (`weeklyGoalTarget`), converti à la lecture et effacé au premier enregistrement — même motif que `legacyAge` et `image_base64`.

### Swallowed-error process — ce qu'il a laissé dans le code

📖 **Récit complet (les quatre étapes, leurs constats) : [`docs/architecture/tests-et-fiabilite.md`](docs/architecture/tests-et-fiabilite.md).**

Écrit après un bug de transaction, non pour ce bug — déjà corrigé — mais pour sa **classe** : une panne permanente et déterministe déguisée en panne transitoire, avalée par un `catch` qui remet en file et ne signale jamais rien. Ce qu'il en reste dans le code, et qui doit le rester :

- **`utils/firestoreTransaction.ts`'s `runReadThenWriteTransaction(db, reads, buildWrites)`** : `buildWrites` ne reçoit **jamais `tx`**, il est donc *structurellement impossible* d'y faire une lecture après une écriture. Son pendant, `utils/classementFlushWrites.ts`, n'importe rien de Firestore et se teste sans émulateur.
- **`utils/useDebouncedFlushQueue.ts`** : un seul hook débouncé, générique sur une charge par clé et un `merge` fourni par l'appelant — sémantique **cumulative** ou **remplaçante** selon l'écran. La journalisation, le compteur d'échecs et l'escalade vers `onDurableFailure`/`onRecovered` vivent **dans le hook**, pas recopiés par écran.
- ⚠️ **L'ordre des arguments de `merge` est `(older, newer)`, jamais `(prev, incoming)`.** Le hook l'appelle depuis deux endroits dont la relation d'ancienneté est **opposée** (mise en file / réessai après échec) : un `merge` qui ferait « prev gagne » serait juste pour l'un et silencieusement faux pour l'autre — deux saisies rapides persisteraient la **première**. Le cas cumulatif ne l'exposait pas, l'addition étant commutative, ce qui est précisément pourquoi le défaut est passé inaperçu. `combineByFreshness` est exporté et testé pour ça.
- **ESLint** : `@typescript-eslint/no-unused-vars` avec `caughtErrors: 'all'` et `no-empty` sans `allowEmptyCatch`, en `'error'`. L'inventaire était vide, donc ce passage à `error` fut une formalité — l'heuristique vise le `catch` vide, pas le « journalisé une fois, réessayé pour toujours » qui est réellement arrivé.
- ⚠️ **Affirmer l'effet, pas « ça n'a pas planté »** : tout compteur incrémental a besoin d'une assertion e2e sur la valeur **écrite**, lue côté serveur.

### Form labels and accessibility: `aria-labelledby`, never `htmlFor` on a MUI `Select`

📖 **Récit complet (l'enquête, les fausses pistes, les mesures) : [`docs/architecture/tests-et-fiabilite.md`](docs/architecture/tests-et-fiabilite.md).**

- **Le câblage canonique d'un champ composé à la main est `InputLabel id` + `Select labelId` + `Select label`** — trois propriétés, et **jamais un quatrième `htmlFor`**. Un `Select` rend un `div role="combobox"` plus un `<input>` `aria-hidden` ; le `id` atterrit **sur le div**, qui n'est pas un élément étiquetable. Un `for` qui le vise ne désigne aucun champ. Un combobox se nomme par `aria-labelledby`, que `labelId` pose déjà correctement. `TextField` est exempt : MUI y génère les deux et les fait pointer sur le vrai champ.
- ⚠️ **Dans une boucle de rendu, dériver l'identifiant de la DONNÉE, jamais le figer** : un littéral figé produit N identifiants en double, et `aria-labelledby` résout alors sur le premier pour toutes les lignes — un défaut échangé contre un autre, **invisible pour les deux avertissements de Chrome**.
- 🔴 **MAIS DÉRIVER NE SUFFIT PAS : `aria-labelledby` EST UNE LISTE SÉPARÉE PAR DES ESPACES.** Un identifiant qui contient un espace y est lu comme **deux** identifiants, dont aucun n'existe — le champ n'a plus aucun nom accessible. `id={`ajout-${wall}`}` respectait la règle ci-dessus à la lettre et a produit **sept** champs anonymes, les murs de cette salle s'appelant « Dévers 40° », « Réta Adultes » (09/12/2026). ⚠️ **Le code était juste à la lecture** : l'expression ne contient aucune erreur, et `id` et `labelId` sont bien la même. Seul `assertNoOrphanLabels` l'a vu. **Point unique : `utils/domIds.ts`'s `identifiantDepuis(prefixe, brut)`**, et tout identifiant dérivé d'un nom de mur, de couleur ou de section passe par lui.
  - 🔴 **Et sa normalisation est INJECTIVE, exprès** : tout caractère hors `[a-z0-9]` devient son point de code, rien n'est jeté. Un `slugify` ordinaire ferait collisionner « Dévers 40° » et « Dévers 40 » — **un seul nom accessible pour deux champs**, et le filet resterait **vert**. Les deux risques sont symétriques : corriger l'un en créant l'autre ne se voit pas.
- **Deux écarts sont acceptés et documentés** (l'heuristique de Chrome ne sait pas lire `aria-labelledby` ; le `textarea` fantôme de `TextareaAutosize` n'est atteignable par aucune propriété), même doctrine que les exceptions connues de l'audit : un avertissement permanent apprend à ignorer les avertissements.
- 🔴 **« Zéro avertissement Chrome » n'est donc JAMAIS un critère de sortie valable ici** : il est inatteignable sur les deux types. Le critère est le filet ci-dessous.
- **Le filet est `frontend/test/assertNoOrphanLabels.mjs`**, appelé depuis un e2e sur chaque écran visité : il lit le DOM **rendu**, où le balisage de MUI existe réellement, et vérifie trois choses — tout libellé résout vers un champ étiquetable ou est référencé par un `aria-labelledby` ; tout champ a un `id` ou un `name` ; aucun identifiant n'est en double. ⚠️ **`aria-hidden` n'est exclu que de la deuxième**, jamais de la première ni de la troisième : l'exclure partout ferait rougir le filet *à cause d'un correctif juste*. Les trois ont été vues rouges avant d'être vertes.

### A redirect target must be a terminal page, never a route that redirects in turn

📖 **Récit complet et mesures : [`docs/architecture/tests-et-fiabilite.md`](docs/architecture/tests-et-fiabilite.md).**

`ProtectedRoute` répondait à un rôle manquant par un `<Navigate to="/">`. Mais `/` pousse vers `/client/screen`, lui-même gardé par le rôle `client` : un compte sans ce rôle tournait en **boucle de redirection infinie** — application **totalement inutilisable**, pas seulement dégradée. La production n'était protégée que par la *convention* que tout compte porte `client`.

- **Corrigé par la terminalité, pas par `replace`** : `components/AccessDenied.tsx` est rendu sur place et ne navigue nulle part. `replace` n'aurait rien changé — le ping-pong serait resté. La terminalité supprime **toute la classe**, pour n'importe quelle combinaison de rôles présente ou future.
- ✔️ **La terminalité couvre aussi les PLANTAGES depuis V2.81** : `components/RouteErrorBoundary.tsx`
  enveloppe `AppRoutes` dans `main.tsx` et rend une page terminale au lieu d'un écran blanc.
  ⚠️ Il n'attrape **que** les exceptions de rendu React des composants qu'il enveloppe — ni un
  gestionnaire d'événement, ni une promesse non rattrapée. Ce n'est pas un filet général, c'est
  la suppression de l'écran blanc de route. La route `*`, elle, reste reportée.
- ⚠️ **Seconde moitié de l'invariant : une page terminale doit TOUJOURS offrir une sortie, et cette sortie ne doit pas être elle-même une redirection.** Sinon on a troqué une boucle contre un cul-de-sac. D'où le bouton de **déconnexion**, seule sortie qui marche pour toute combinaison de rôles. Une page terminale ne doit pas dépendre de ce qui l'entoure pour avoir une porte.
- 🟠 **Point ouvert : `Navbar` et `ProtectedRoute` lisent chacun `users/{uid}` de leur côté** — deux composants qui décident indépendamment des rôles d'un utilisateur. C'est cette dispersion que la boucle manifestait. Le correctif est un contexte partagé, pour qu'**un seul endroit réponde à « qui est cet utilisateur »**. ⚠️ **Ne jamais justifier ce chantier par l'économie de lectures** : passer de 2 à 1 est négligeable, et une justification quantitative qui s'effondre à la mesure discrédite un chantier par ailleurs juste. **Quand :** avec le chantier « droits d'accès, rôle ouvreur trop large », qui touche les rôles de toute façon.
- ⚠️ **`seed-daily-users.mjs` garde son ouvreur avec `roles: ['ouvreur']`, sans `client`, exprès — ne pas « corriger ».** Cette violation est la seule chose qui ait jamais exercé ce chemin ; y ajouter `client` supprimerait la preuve au lieu du défaut.

### Gestion des versions

`frontend/package.json`'s `version` field is the **single source of truth** — every other place the version appears derives from it at build/read time, none of them is ever hand-edited independently:

1. **`frontend/package.json` → `version`** — the only field to edit by hand for a bump.
2. **`vite.config.ts`** reads it at build time and injects it as the `__APP_VERSION__` global, alongside `__GIT_HASH__`/`__BUILD_DATE__` (both auto-computed from `git rev-parse`/`new Date()` at build time — never hand-maintained, and `gitHash` falls back to `'inconnu'` when no `.git` is available, e.g. a tarball build).
3. **`src/config/appVersion.ts`** derives `appVersion` (raw string) and `formattedAppVersion` (`"2.65"` → `"V2.65"`, trailing `.0` patch stripped; `"2.57.3"` → `"V2.57.3"`, a real patch digit stays visible) plus `buildDetail` (commit hash + build date, a safeguard against a forgotten bump — see `docs/suivi/SUIVI-remontages-et-version.md` point 3).
4. **User-facing display**, all reading `formattedAppVersion`/`buildDetail`, none keeping its own number: `components/Navbar.tsx` (`VX.XX` caption next to the gym logo, on every page — moved there in V2.40 from "Mon espace personnel" to stop lengthening that screen's mobile scroll), `Client/ClientScreen.tsx` (tooltip with the full `buildDetail`), `AdminCompetitionLiveDisplay.tsx` (corner marker on the unattended TV screen).
5. **`src/data/changelog.ts`** — since V2.71.2 the "Quoi de neuf" panel shows **every entry newer than the last version this device dismissed**, newest first, capped at 3 (`utils/changelogDisplay.ts`, pure, tested; a device that never dismissed anything sees only `[0]`). Each entry therefore describes **only its own version**: never copy the previous entry's points into a new one. That copying was the old workaround, and the 2.71 season announcement had silently pushed 2.69's input changes off screen (`docs/handoffs/RETOUR-v271.md` §3). `changelog[0].version` tracks the most recent version that shipped a **client-visible feature**, not necessarily the current `package.json` value: a "bump seul" version (no user-visible change, e.g. V2.62–V2.64) deliberately gets no changelog entry, per the file's own header comment. Don't treat a mismatch between `changelog[0].version` and `package.json`'s `version` as a bug by itself — check whether the intervening bumps were feature-bearing first.
6. **Commit message convention** (git history, not enforced by tooling): `"Application Sociale Blocabrac VX.XX : <description>"` for a feature version, `"Application Sociale Blocabrac VX.XX : bump seul (<raison>)"` for a version bumped with no other code change (e.g. to validate a deploy mechanism) — the number must match what that same commit puts in `package.json`.
7. **PWA manifest** (`vite.config.ts`'s `VitePWA({ manifest: {...} })`) carries **no version field at all** — the web app manifest spec doesn't define one. `name`/`short_name`/`theme_color`/etc. come from `VITE_*` env vars (`.env`), entirely independent of the app version number. Nothing to keep in sync here.
8bis. **Les deux topos papier** (`topo-blocabrac-source.html`, `topo-roulettes-defis-source.html`) portent une estampille « version + date de génération » qui est **DÉRIVÉE au moment de la génération** par `frontend/scripts/topo-stamp.cjs`, via les jetons `{{APP_VERSION}}` / `{{GENERATED_ON}}`. 🔴 **Ne JAMAIS y réécrire un numéro à la main** : corrigé à la main, il rementira à la régénération suivante. Les deux l'ont fait — le 03/11/2026 ils annonçaient V2.71.2 et V2.55 alors que la prod tournait en V2.77, tout en contenant l'encadré ×2 livré ce jour-là. ⚠️ **C'est la ligne dont un lecteur se sert pour décider s'il peut faire confiance au reste du document, et elle est imprimée, donc définitive.** Même famille que le harnais qui transcrit au lieu d'exécuter : une transcription littérale ne bouge pas quand la donnée bouge. Gardé par `frontend/test/contrats/topoEstampille.test.ts`, qui tient **deux clauses d'absence** — aucun littéral dans les sources, **et** les trois scripts (les deux générateurs *plus le filet des pieds de page*) passent bien par le module. ⚠️ Le filet mesure la source **estampillée**, pas la source brute : un filet ne garantit que ce qu'il mesure, il doit donc mesurer le document qu'on imprime. 🔴 **Et il passe EN TÊTE des deux générateurs depuis le 07/11/2026** : placé en dernier, il criait **après** que `page.pdf()` et l'estampille aient été écrites, laissant sur le disque un PDF au pied de page manquant estampillé de la nouvelle version — l'artefact qu'on **imprime**. Il mesure la **source**, donc rien n'imposait l'ordre inverse : la raison écrite pour le placer en fin portait sur le **moment** (« à la régénération »), jamais sur le **rang**. ⚠️ **Un garde qui échoue ne doit rien laisser derrière lui.** ⚠️ Et **la marge d'une page n'est PAS observable** : `.page` déclare une hauteur fixe, donc les 14 sections mesurent toutes 1123 px pour 1123 disponibles — seul le **débordement** se mesure. Dimensionner un ajout est donc nécessairement **itératif** ; un instrument qui prétendrait rendre la marge disponible mesure autre chose.
9. **Service worker** has no manual cache-invalidation version constant — `vite-plugin-pwa`/Workbox regenerates the precache manifest with a per-file content hash on every build, so cache invalidation is automatic and never depends on the displayed version number. The version number is purely informational for the user (see "Update banner" above for the actual update mechanism, which works off that content hash, not off this number).

**Bump procedure** (apply this without being asked again):
1. Pick the next number following the existing `major.minor[.patch]` convention (`X.YY`, patch digit only for an actual point-fix) — never skip one.
2. Edit **only** `frontend/package.json`'s `version`.
3. If the change is client-visible (not a "bump seul"), prepend a new entry to `changelog.ts` (a new object at index `[0]`; never edit past entries).
4. **`cd frontend && npm run docs`** — régénère les **quatre** documents générés de `public/docs/` pour que leur estampille porte la nouvelle version. ⚠️ **Après le bump et AVANT le build** : l'estampille se dérive de `package.json`, et c'est le `build` qui recopie `public/` dans `dist/`. Inverser l'ordre publie des documents en retard d'une version. Décision de l'utilisateur du 10/11/2026 : **tous les documents générés portent la version courante, systématiquement** — l'estampille cesse de dire « quelle version a produit ce fichier » pour dire « quelle version ce document décrit », qui est la question que le lecteur se pose. Le filet est `scripts/assert-docs-a-jour.cjs`, branché en `predeploy` **hosting** : il **refuse le déploiement** si un document annonce autre chose que la version courante, ou si un fichier du registre a disparu. Dérogation `BLOCABRAC_DEPLOY_FORCE=1`, la même que la garde de publication, qui passe **en annonçant ce qu'elle laisse passer**.
5. `npm run build` **after** the bump, never before — see the stale-`dist/` warning in the Commands section above; a `dist/` built pre-bump still embeds the old `__APP_VERSION__` literal no matter what `package.json` says by deploy time.
6. Deploy whatever actually changed (`--only hosting` and/or `--only firestore:rules`).
7. Commit using the convention in point 6 above.

### Visual identity: matches the gym's real website (`www.blocabrac.fr`)

V2.40 aligned the MUI theme with the gym's actual public website instead of MUI's default blue/Roboto: primary color `#27B142` (dark variant `#177038`, both in `config/gymConfig.ts` as `brandGreen`/`brandGreenDark`) and the "Dosis" font, both read directly from that site's live CSS — set once in `context/ThemeModeContext.tsx`'s single `createTheme(...)` call (`palette.primary`, `typography.fontFamily`), so it propagates to every button/link/focus ring/AppBar without touching individual screens. `VITE_THEME_COLOR` in `.env` (browser chrome tint + PWA manifest icon backdrop) was updated to the same green — it does **not** feed the MUI theme itself, that's a separate `env.VITE_THEME_COLOR` read only in `vite.config.ts`'s PWA manifest block, so both must be kept in sync by hand if the brand color ever changes again. Dosis is self-hosted (`src/assets/fonts/dosis-variable-latin.woff2`, one variable-weight file covering 200–800, `src/styles/fonts.css`'s single `@font-face`, imported from `main.tsx`) rather than linked from `fonts.googleapis.com` — this app's PWA app-shell is meant to survive being reopened offline (see IndexedDB/service-worker section above), and a third-party font request would fail offline and delay first paint online; `vite.config.ts`'s workbox `globPatterns` includes `woff2` so the font file itself is precached like the rest of the shell. The "latin" Google Fonts subset (`U+0000-00FF`) is sufficient — it already covers every accented character French needs (é/è/à/ç/ù/etc.), no need for `latin-ext`. The one other pre-existing hardcoded color (a blue/purple gradient on the shareable progress card, `Client/ClientScreen.tsx`) was repainted to the same green pair for consistency — it was the only other spot in the app not already driven by the MUI theme.

**PWA icons (`frontend/public/icons/`) — version the filename, never the content (V2.58)**: the three icons (`pwa-192x192-v2.png`, `pwa-512x512-v2.png`, `maskable-512x512-v2.png`) are white symbol on `#27B142`, derived from `src/assets/logo-blocabrac.png` (lettering/grain stripped, maskable safe zone respected). Files in `public/` carry **no build hash** — the service worker precaches them by name, so replacing an icon under its existing filename is exactly the case that stays stuck in cache. Any icon change must land under a **new `-vN` filename**, delete the old one, and update the `icons` array in `vite.config.ts` + the `apple-touch-icon` in `index.html` (grep `pwa-192`/`pwa-512`/`maskable` to be sure nothing else points at the old name). The manifest's `background_color` (PWA splash screen) is set to `env.VITE_THEME_COLOR`, same as `theme_color` — keep them equal. Note: an already-installed PWA keeps its old icon until reinstalled — OS behaviour, nothing to code.

### Testing

📖 **Récit complet et exemples : [`docs/architecture/tests-et-fiabilite.md`](docs/architecture/tests-et-fiabilite.md).**

- `npm test` (rapide, sans dépendance externe) couvre les fonctions utilitaires pures — c'est ce qu'une vérification équivalente à la CI doit toujours lancer.
- `npm run test:rules` (émulateur) est le seul moyen de vérifier les règles de sécurité et la logique de permissions inter-collections. Tout changement touchant `firestore.rules` ou la forme d'un chemin d'écriture doit y gagner un test.
- Il n'y a **pas de suite Playwright branchée sur ces scripts** malgré la dépendance : les e2e se lancent à la main, chacun avec son propre `seed-*.mjs`.
- ⚠️ **Lancer le serveur de dev e2e sous Windows : entourer l'affectation de guillemets.** `cmd /c set VITE_USE_EMULATOR=true && npx vite` donne la valeur `"true "` — espace finale — donc `=== 'true'` est faux et **l'application se connecte à la PRODUCTION**. Seul symptôme : un `403` à l'étape de connexion. Écrire `set "VITE_USE_EMULATOR=true"`.
- **Isolation** : `test/emulator-reset.mjs` vide Firestore et Auth par leur API REST locale, et **lève** si les deux variables d'environnement ne pointent pas sur localhost. Tout nouveau seed dont l'e2e affirme quelque chose sur un état **global** doit l'appeler.
- **Exceptions connues** : les écarts acceptés vivent dans la carte `KNOWN_EXCEPTIONS` de `audit-prod-catalog.js`, chacun avec sa raison et sa date, imprimés sur une ligne `ℹ️` et non comme avertissements — **un avertissement permanent apprend à ignorer les avertissements**. N'en ajouter que sur décision explicite de l'utilisateur.

#### Les règles de méthode, qui valent au-delà des tests

- ⚠️ **Un critère de sortie doit prédire *toutes* les grandeurs observables, y compris celles dont on n'attend aucun mouvement.** Sommé de vérifier un correctif d'un champ, le critère était « le compteur doit passer de 4 à 3 ». **Il y est passé — et le correctif était faux** : l'outil avait simplement reclassé le défaut dans un troisième avertissement que personne n'avait demandé de regarder. **Un compteur qui bouge dans le sens espéré mesure l'espoir.**
- ⚠️ **Et son symétrique : un paramètre qui ne fait pas varier le résultat ne démontre l'insensibilité que s'il agit au BON ENDROIT.** Sinon il produit une non-variation qui ressemble trait pour trait à une invariance mesurée. Constaté le 19/10/2026 en mesurant les écritures de l'écran compétition : le délai entre gestes était placé **après** la saisie des essais, donc là où il ne pouvait rien changer ; 0 ms et 3 000 ms rendaient le même total, et la conclusion « le chiffre ne dépend pas de la vitesse de saisie » était juste pour une mauvaise raison. **Un compteur qui ne bouge pas peut ne mesurer que l'inertie de l'instrument.** ⚠️ **Les deux bullets ont la même racine — l'observable n'est pas relié à la cause qu'on croit faire varier — donc une seule question avant de conclure d'une variation OU DE SON ABSENCE : « le bouton que je tourne est-il branché sur ce que je regarde ? »** Corollaire pratique : une valeur stable est la forme de preuve la plus rassurante, donc **elle doit être EXPLIQUÉE avant d'être publiée** — c'est en cherchant pourquoi 35 et non 40 que le vrai levier (le dédoublonnage sur `attempts = 1` par défaut) est apparu.
- ⚠️ **Quand la chose qui compte est INATTEIGNABLE, une mesure sur sa voisine renseigne sur la voisine.** La tentation du transfert est maximale exactement là où il est invalide : c'est parce que la cible est hors d'atteinte qu'on mesure autre chose, et c'est pour la même raison que le verdict ne s'y transporte pas. Forme utilisable : **un contrôle validé sur une méthode d'une API ne se transfère pas à une autre méthode de la même API.** Constaté le 19/10/2026 sur la sonde des métriques Firestore — un contrôle exercé dans les deux sens, et juste, répondait « cette API est-elle activée ? » quand la question était « cette méthode est-elle permise ? ». Le même code HTTP 403 et le même `status` recouvraient « il manque un rôle » (vrai, corrigeable) et « il faut un compte de facturation » (bloquant). La conclusion annoncée a dû être retirée une heure plus tard.
- 🔴 **UN INSTRUMENT QUI SE TROMPE DANS LE SENS RASSURANT EST UN PIÈGE, PAS UNE
  APPROXIMATION.** Le voyant d'activité de V2.81 interrogeait `where('date','==','YYYY-MM-DD')`
  sur un champ qui est un `Timestamp` en production : il ne trouvait **jamais** de séance et
  affichait « aucune activité détectée » quoi qu'il arrive — alors que c'est sur sa foi qu'on
  déploie les règles. ⚠️ **La cause n'était pas une inattention mais une MÉTHODE fausse** : j'ai
  lu un type (`SessionLike.date: string`) et ce fichier, au lieu de mesurer la base. Et 🔴 **le
  filet du module était ENTIÈREMENT VERT**, parce que son jeu de données n'utilisait que des
  dates en chaîne — une forme **qui n'existe pas en production**. *Quels défauts ce jeu de
  données est-il physiquement incapable d'exprimer ?* Celui-là, et il était déjà là.
  ⚠️ **Corollaire opérationnel : la robustesse de FORME passe avant la borne de coût** quand
  l'erreur d'un instrument est rassurante — d'où un `getDocs` sur toute la collection plutôt
  qu'une requête bornée qui exclurait silencieusement une autre forme de champ (Firestore
  ordonne par type : une chaîne et un `Timestamp` ne se comparent pas).
- 🔴 **`fetch()` depuis une page N'EST PAS une navigation, et un contrôle de
  `navigateFallback` qui passe par `fetch` est VERT FACE AU DÉFAUT QU'IL PRÉTEND
  ATTRAPER.** Mesuré le 07/11/2026 : l'étape ④ de `verify-deploy-servi.cjs`, écrite avec
  `fetch('/docs/…')` depuis la page contrôlée, restait verte quand on retirait
  `navigateFallbackDenylist` — parce que la route de repli ne s'applique qu'aux requêtes de
  **mode `navigate`**, et qu'un `fetch` de script a le mode `same-origin`. Il faut
  **OUVRIR l'URL** (`page.goto`, `waitUntil: 'commit'` ; un PDF correctement servi fait
  *avorter* la navigation en téléchargement, ce qui est le signe du bon comportement, d'où
  `acceptDownloads: true`). ⚠️ **Et le TYPE ne discrimine que les PDF** : un `index.html`
  servi à la place d'un `.html` est aussi du `text/html` — les quatre PDF rougissaient
  pendant que les deux `.html` restaient verts, donc *la moitié du filet ne vérifiait rien*.
  La grandeur qui sépare le document de la coquille est le **titre rendu**. Même racine que
  les deux bullets ci-dessus — *le bouton que je tourne est-il branché sur ce que je
  regarde ?* — et même leçon que `curl` : **une mesure sur la couche voisine renseigne sur**
  **la voisine.**
- ⚠️ **Hiérarchie des preuves** : ① le **DOM rendu** tranche (piloter un navigateur) ; ② la source installée de la bibliothèque **induit en erreur** — bon fichier, bonne ligne, mauvaise variable, et la conclusion s'écrit ensuite comme « écarté sur preuve », ce qui donne à une lecture l'autorité d'une mesure ; ③ la documentation ne fut jamais nécessaire. **Lire la source n'est pas lire le DOM.**
- ⚠️ **Un instrument fait maison mesure ses propres défauts en silence**, d'autant plus qu'il a été écrit pour l'occasion — et ses chiffres faux sont du **bon ordre de grandeur**, donc invisibles. Ce qui les attrape : **vérifier à la main un cas tiré au hasard de la liste.** ⚠️ Et quand la grandeur mesurée provient d'une source à **délai d'ingestion** (métriques, agrégats, compteurs d'une journée en cours), **ne lire que des fenêtres CLOSES** : la valeur d'une fenêtre encore en train de se remplir est *correcte pour ce qu'elle contient* et simplement pas finie, donc elle est plausible et fausse sans rien signaler. Mesuré le 19/10/2026 sur Cloud Monitoring : une charge de +936 lectures apparaissait à **+0** pendant 2 minutes (repérable), puis à **+741** à 3 minutes (non repérable), avant de se stabiliser à +936 vers 4 min 30.
- ⚠️ **Le test court, pour tout instrument qui rend un nombre : ce nombre vient-il d'une OBSERVATION du système, ou d'un LITTÉRAL dans le script ?** `snap.size` → observation ; `record('Validation', 1)` → littéral. C'est la famille d'instrument la plus dangereuse, parce qu'elle n'échoue ni par un silence ni par un verdict faux : elle **produit une valeur**, et une valeur est ici la forme de preuve la plus forte. ⚠️ **Mais le test porte sur le NOMBRE, pas sur le SCÉNARIO** : `measure-live-screen-reads.mjs` compte de vrais `snap.size` tout en empruntant au harnais littéral la forme de ce qu'il observe (« 82 écritures par grimpeur ») et en ajoutant 11 000 lectures en dur — il ne s'en sauve qu'en **annonçant** chaque part (« mesuré séparément », « total soirée *estimé* »). Balayage des 15 instruments du dépôt fait le 19/10/2026 : 2 fautifs, les deux ci-dessous. ⚠️ **Mais ce test TRIE, il ne protège pas : aucun test de forme ne sécurise un instrument. Ce qui le sécurise, c'est que chaque nombre porte sa PROVENANCE — « observé » ou « supposé », part par part, dans sa propre sortie.** Un instrument peut mesurer sans mentir une situation qu'il a inventée ; seule l'étiquette le dit. ⚠️ Et dernier membre de la famille : **un chiffre repris d'un document antérieur est un fait daté, pas un état courant** — c'est l'erreur du harnais d'août citée comme si elle valait encore, et celle d'un « trois compétitions de test » repris d'un handoff de la semaine précédente quand il en restait une.
- ⚠️ **Et le cas le plus trompeur de cette famille : un harnais qui TRANSCRIT le code au lieu de l'EXÉCUTER ne peut pas vieillir.** `measure-competition-writes*.mjs` recopie à la main les écritures de `ClientCompetitions.tsx` et totalise des constantes littérales : le relancer quarante-cinq versions plus tard rend le **même nombre**, et ce nombre n'a jamais rien observé de l'application. Le harnais des **lectures** est son contre-exemple exact — il totalise des `snap.size`, donc il bouge quand la donnée bouge. **Avant de relancer un harnais pour rafraîchir un chiffre, regarder s'il compte ce que le code émet ou ce que son auteur a cru qu'il émettait** : dans le second cas, la seule mise à jour possible est une relecture du code.
- ⚠️ **« Voir rouge d'abord » a une condition : le jeu de données doit pouvoir produire le défaut.** Deux fois le même jour, la tentative de voir rouge a produit du **vert**, et on en aurait conclu que le filet fonctionnait. **La question à poser à chaque seed : quels défauts ce jeu de données est-il physiquement incapable d'exprimer ?** Un jeu d'essai à un seul élément ne peut exhiber aucun défaut de multiplicité, d'ordre, de collision ou de concurrence.
- ⚠️ **Cas particulier qui se présente souvent : un rechargement de page remet l'état d'un composant à sa valeur initiale. Une assertion sur une REMISE À ZÉRO placée après un `reload()` ne peut donc jamais rougir** — le rechargement produit lui-même ce qu'elle croit vérifier. Constaté le 18/10/2026 : la vérification que l'interrupteur « Je publie quand même » est remis à zéro vivait après un rechargement, et supprimer la remise à zéro du code laissait le pas **vert**. Déplacée dans un pas qui ferme et rouvre la fenêtre **sans rechargement**, elle rougit. La forme générale : **se demander ce qui, dans le décor, produirait l'effet attendu à la place du code.**
- ⚠️ **Et la règle ne s'arrête pas au seed : elle vaut pour tout ce que l'assertion REGARDE.** Un pas qui lit un écran qui tourne, pagine ou se rafraîchit doit **désigner** ce qu'il lit, jamais prendre ce qui passe. **Technique mécanique qui remplace cette vigilance : avant d'affirmer quelque chose sur un ensemble, affirmer sa TAILLE.** Une ligne par assertion, et la question de jugement devient une vérification automatique. À appliquer à tout sujet sélectionné dynamiquement.
- ⚠️ **Un repli rend aveugle au défaut qu'il compense : la défense en profondeur et l'observabilité sont en tension.** Quand on ajoute un repli, on ajoute ou on vérifie **dans le même geste** l'assertion sur ce dont on se replie — ce qui est **ÉCRIT**, pas ce qui est **AFFICHÉ**. Sinon on vient de désarmer silencieusement un test existant.
- 🔴 **UN GARDE QUI PROTÈGE UN CHEMIN IRRÉVERSIBLE DOIT REFUSER EXPLICITEMENT, JAMAIS SE CONTENTER DE NE PAS REGARDER.** *Ne pas regarder est une propriété de la CONFIGURATION ; refuser est une propriété du CODE.* Les photos de section vivaient hors du périmètre du nettoyage d'images par la seule vertu d'un préfixe non listé — une ligne `url.searchParams.set('prefix', …)`, un script de reprise ou un changement de convention les détruisait, et avec elles **toutes les voies qu'elles ancrent**. `scripts/lib/prefixes-proteges.cjs` les **refuse** désormais, avant tout calcul et toute écriture, **sans dérogation** : contrairement au garde anti-chute (`--force`), une photo de section parmi les candidates des blocs n'a **aucune** cause légitime. ⚠️ Et le corollaire d'un autre acquis : **un garde ne doit rien laisser derrière lui** — placé après `writeState`, celui-ci refuserait en laissant un état qui ferait croire au run suivant à une exécution saine. Son RANG est donc épinglé (`frontend/test/contrats/prefixesProteges.test.ts`) et exercé sur le **vrai** script (`scripts/test-garde-prefixes-proteges.cjs`, base et réseau remplacés, **toute écriture de fichier interdite** — sans quoi le harnais lui-même écrirait l'état du cron mensuel).
- ⚠️ **Quand une valeur de donnée devient un identifiant, une clé, un nom de fichier ou un fragment d'URL : quel caractère ce format RÉSERVE-t-il, et la donnée peut-elle le contenir ?** Une consigne juste (« dérive l'identifiant de la donnée ») produit un défaut dès que le format d'arrivée réserve un caractère que la donnée porte — l'espace d'`aria-labelledby` et les noms de murs de cette salle. Et la réponse n'est jamais « normaliser » mais **« normaliser INJECTIVEMENT, ou refuser »** : une normalisation qui *jette* de l'information répare le symptôme visible et en crée un invisible. ⚠️ **Deuxième occurrence dans deux domaines étrangers** — `scripts/lib/couleur-canonique.cjs` avait tranché identiquement le 07/11/2026 (« retirer les accents ou couper un `e` final trancherait aussi les cas qu'il ne faut pas trancher ») : ce n'est plus une observation, c'est une règle.
- ⚠️ **Tout script dont la raison d'être est un effet de bord doit ANNONCER son effet** (« 3 collections vidées, 47 documents supprimés »). Un succès silencieux est indiscernable d'un no-op : `node test/emulator-reset.mjs` sur un module qui ne fait qu'exporter **sort en 0 sans rien faire**, et trois exécutions se sont empilées en silence le 18/10. Même famille que la commande qui réussit sans que l'effet ait lieu. Effet secondaire utile : un script qui annonce son effet se relit, et on voit tout de suite celui qui n'annonce rien.
- ⚠️ **Les trois endroits où un test peut être INCAPABLE d'échouer, et aucun ne se voit en lisant le test.** Formulés pour dire **où regarder**, pas quoi espérer :
  - **l'entrée** — *quels défauts ce jeu de données est-il physiquement incapable d'exprimer ?* (un seul élément n'exprime ni multiplicité, ni ordre, ni collision) ;
  - **le décor** — *qu'est-ce qui, dans la mise en scène, produirait l'effet attendu à la place du code ?* (un `reload()` remet un état de composant à sa valeur initiale tout seul) ;
  - **l'assertion** — *nomme-t-elle ce qui doit DIFFÉRER, et pas seulement ce qui doit être égal ?* (sans `published_at`, on compare un document à lui-même).
- ⚠️ **Un filet ne garantit que ce qu'il mesure, et son silence couvre tout le reste.** Le filet des pieds de page du topo mesure les **débordements**, pas les **disparitions** : en défaisant un rééquilibrage, un groupe entier de points de vigilance a été supprimé au lieu d'être remis, et le document régénéré est sorti **vert et parfait** (19/10/2026). La forme générale : **après tout déplacement de bloc, compter ce qu'on a déplacé** — un contrôle de mise en page ne dit jamais rien du contenu.
- ⚠️ **Sur un filet à plusieurs propriétés, vérifier que chacune rougit SÉPARÉMENT.** Un filet « vu attraper quelque chose » ne dit rien de celles de ses vérifications qui ne vérifient rien. **Casser le code une fois par propriété, pas une fois pour le filet.**
