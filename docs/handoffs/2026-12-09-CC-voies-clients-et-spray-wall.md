# Retour à ClaudeNav — Voies clients & spray wall (V2.84)

**Chantier** : `docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md`, appliqué en
intégralité (phase 1 : exposition sur les murs en mode pan).
**Date** : 9 décembre 2026. **Version** : V2.84.

---

## 1. Ce qui a été livré

| Élément | Fichier |
|---|---|
| Modèle des murs et sections | `frontend/src/utils/wallModes.ts` |
| Voies, péremption, trajet | `frontend/src/utils/clientRoutes.ts` |
| Tracé (liste → séquence) | `frontend/src/utils/clientRouteTrace.ts` |
| Cotations (traceur + consensus) | `frontend/src/utils/clientRouteGrade.ts` |
| Composition et plafonds des écritures | `frontend/src/utils/clientRouteWrites.ts` |
| Patchs de configuration des murs | `frontend/src/utils/wallSectionWrites.ts` |
| Rayon de marque relatif | `frontend/src/utils/holdMarkers.ts` |
| Redimensionnement d'image, extrait | `frontend/src/utils/imageResize.ts` |
| Identifiants HTML dérivés d'une donnée | `frontend/src/utils/domIds.ts` |
| Canevas de marquage et de lecture | `frontend/src/components/ClientRouteCanvas.tsx` |
| Écran grimpeur : liste, détail, mes voies | `frontend/src/pages/Client/Routes/ClientRoutes.tsx` |
| Écran grimpeur : tracer | `frontend/src/pages/Client/Routes/ClientRouteForm.tsx` |
| Écran ouvreur : murs et photos | `frontend/src/pages/Ouvreur/WallModes/WallModesManager.tsx` |
| Règles des deux collections + `app_config/murs` | `firestore.rules` |

Routes ajoutées : `/client/voies`, `/client/voies/nouvelle` (rôle `client`, donc le staff y
accède aussi), `/ouvreur/murs` (`admin`, `ouvreur`). Entrées depuis « Mon espace » et
« Espace Ouvreur » ; et `ClientDaily` renvoie vers les voies au lieu d'une liste de blocs vide
quand le mur touché est en mode pan.

**Mesures** : 811 tests unitaires (contre 719 avant), 206 tests de règles (dont 32 neufs),
13 pas d'e2e, `tsc` et `eslint` propres, `npm run docs` à V2.84.

---

## 2. Les décisions du plan, telles qu'elles ont été appliquées

- **§0 — un seul objet.** La collection s'appelle `client_routes` et aucun fichier ne contient
  le mot `spray` dans un nom de champ ou de collection. « spray » n'est qu'un **mode de mur**
  (`app_config/murs.walls[mur].mode`), donc la phase 2 (voies sur un mur normal) ne demandera
  **aucune** migration : il suffira de ne plus filtrer la liste des murs proposés.
- **§1 — aucun point, jamais.** Tenu de trois façons, et c'est volontairement redondant :
  ① aucun des écrans ne mentionne `classement_profiles`, `colorCounts`, les badges ni la
  saison (contrat de sources) ; ② le document d'ascension ne porte **aucun** champ de points ;
  ③ l'e2e relit `classement_profiles` **avant et après** une validation réelle et exige
  l'égalité, plus l'absence de badge et de `client_boulder_results`.
- **§2 — l'unité est la SECTION.** `photoCouranteDeSection(config, mur, position)` est le point
  unique ; `estVoieVivante` exige que **chaque** pan référencé porte encore la photo courante
  de **sa** section (`every`), alors que la propriété du document vient du **premier** pan.
  Les deux quantificateurs, comme le plan l'annonçait.
- **§2 bis — le tracé est une séquence.** L'ordre de marquage est la donnée ; l'e2e le vérifie
  sur le document écrit. Résolution de stockage portée à **1600 px** (au lieu de 800) pour
  **tous** les blocs, y compris ceux de l'ouvreur, et le rayon des marques est devenu
  **relatif** (`rayonMarqueur`) — il valait 15 px en dur, donc une marque de 1,9 % de l'image
  à 800 px et de 0,9 % à 1600. Une variante `marking` (`w_1600`) a été ajoutée à
  `imageStorage.ts` : « stocker haut, servir dérivé » était presque gratuit, `getBoulderImageUrl`
  prenait déjà un variant.
- **§4 — deux documents.** `client_routes/{id}` et `client_route_ascents/{uid}_{routeId}`.
  Aucun compteur partagé sur la voie : chaque grimpeur n'écrit que **son** document.
- **§5 — le consensus n'est lu qu'à l'ouverture d'une voie**, jamais dans la liste. Les
  requêtes sont à **une seule égalité** (`wall`, puis `created_by`), donc aucun index composite
  à déployer.
- **§6 — un seul document pour tous les murs**, lu par `onSnapshot` côté ouvreur et par un
  `getDoc` ailleurs. Passer un mur en pan **propose** de désactiver ses blocs actifs en
  annonçant leur nombre, par `decouperEnLots`, et le message distingue « rien d'écrit » de
  « une partie écrite ».
- **§6 bis — `course_only` est annoncé comme un filtre d'affichage**, pas une protection, à
  l'écran et dans le topo.

---

## 3. Ce que l'e2e a trouvé, et qu'aucun autre filet n'aurait vu

Trois défauts, dont un réel, découverts **parce que** le parcours a été joué dans un vrai
navigateur — et non malgré les 92 tests unitaires et 32 tests de règles du même chantier.

1. 🔴 **Sept champs sans nom accessible sur `/ouvreur/murs`.** L'identifiant du libellé était
   `ajout-${wall}`, donc dérivé de la donnée comme la règle du dépôt l'exige — mais les murs
   de cette salle s'appellent « Dévers 40° », « Réta Adultes » : **`aria-labelledby` est une
   liste d'identifiants séparés par des ESPACES**, et un identifiant qui en contient y est lu
   comme deux identifiants dont aucun n'existe. Le défaut est **invisible à la lecture du
   code** : l'expression est juste. `test/assertNoOrphanLabels.mjs` l'a trouvé.
   Correctif : `utils/domIds.ts`'s `identifiantDepuis`, **injectif** (tout caractère hors
   `[a-z0-9]` devient son point de code) — une normalisation qui *jette* de l'information
   ferait collisionner « Dévers 40° » et « Dévers 40 », soit un seul nom pour deux champs,
   et le filet resterait vert.
2. Deux assertions **de mon propre e2e** étaient fausses, et les deux dans le sens rassurant :
   l'une lisait le dialogue **avant** l'arrivée des ascensions (donc elle mesurait la vitesse
   du réseau), l'autre attendait un dénominateur **par mur** là où l'écran en annonce un
   global **en disant sa portée** (« tous murs confondus »).
3. Et le **harnais de casse** lui-même s'est trompé deux fois dans le sens rassurant :
   `execSync` **hérite stderr** par défaut, donc les pas en échec partaient au terminal au lieu
   d'être capturés ; et `` new RegExp(`✘ \[${n}\]`) `` dans un littéral de gabarit vaut
   `✘ [n]` — **une classe de caractères**, pas un crochet. Les deux faisaient conclure
   « resté vert » sur un e2e réellement rouge. *Un instrument fait maison mesure ses propres
   défauts en silence.*

**Chaque propriété a été vue rouge séparément** : 8 casses sur le contrat de sources, 5 sur les
règles, 3 sur l'e2e — chacune au pas visé, et chaque fichier restauré à l'identique.

---

## 4. Ce qui n'a PAS été vérifié, et doit l'être par un humain

- **Aucune photo n'est jamais passée par Cloudinary.** L'e2e intercepte les requêtes et sert
  une image PNG fabriquée sur place : le bouton « Prendre la photo » de l'écran ouvreur n'a
  donc **jamais** été exercé de bout en bout. C'est le geste à essayer en premier en prod, et
  il faut le faire **avant** d'annoncer la fonctionnalité aux grimpeurs.
- **Le zoom et le déplacement sur un vrai écran tactile.** Le mode « Déplacer » existe parce
  qu'un pincement sur un canevas qui capte les clics poserait une prise ; la jouabilité réelle
  au pied du mur, sur un téléphone, n'est pas mesurable ici.
- **La lisibilité d'une photo de pan à 1600 px**, et donc la précision du pointage, qui est
  d'après le plan la vraie difficulté. À juger sur la vraie photo du Dévers 40°.
- **Le coût en lectures d'une vraie soirée.** Les requêtes sont bornées par construction (une
  voie meurt avec sa photo), mais aucune mesure n'a été faite sur un usage réel.

### Dette connue, assumée

- **Les photos de section s'accumulent dans Cloudinary** : une par section et par remise à
  zéro, et `scripts/cleanup-orphan-boulder-images.js` ne balaie que
  `prefix = 'blocabrac/boulders/'` — les photos de section sont déposées sous
  `blocabrac/sections/` **exprès**, parce qu'un balayage les prendrait pour des orphelines et
  détruirait l'affichage de toutes les voies historiques qu'elles ancrent. Il n'y a donc aucun
  nettoyage, et c'est voulu.
- **La note d'ascension d'un grimpeur n'est pas modérable** : elle vit sur son propre document.
  L'ouvreur peut retirer une **voie** (`is_active: false`, borné par `hasOnly` dans les
  règles), pas une note. Le plan le mentionnait comme lacune ; elle est inchangée.
- **Aucune notification** : une voie se découvre en ouvrant l'écran, comme les défis.

---

## 5. À faire hors du code (§9 du plan)

1. **Décider qui prend les photos** — une par section, reprise à **chaque** remise à zéro.
   C'est le vrai obstacle de la fonctionnalité, pas le code : une photo oubliée fait
   silencieusement disparaître toutes les voies du mur.
2. **Déclarer les sections du Dévers 40°** dans `/ouvreur/murs`, puis le passer en mode pan.
   Tant que c'est fait, l'écran grimpeur **dit pourquoi** il ne peut rien proposer : il n'y a
   jamais de bouton inerte.
3. **Annoncer que ça ne rapporte aucun point** avant la première séance — c'est écrit à
   l'écran, dans le changelog et dans le topo, mais un grimpeur qui l'apprend après coup le
   lira comme une panne.

Le topo papier a été mis à jour (une ligne client, une ligne ouvreur, trois points de
vigilance) ; il est passé de 14 à **15** sections — les deux dernières lignes du tableau
Moniteur ont été déplacées sur une page de suite explicite, et les `<tr>` ont été comptés
avant et après (54 → 54, rien de perdu : le filet des pieds de page mesure les débordements,
jamais les disparitions).
