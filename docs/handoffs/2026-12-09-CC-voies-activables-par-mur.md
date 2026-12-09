# Les voies s'ouvrent mur par mur, les blocs restent — V2.85

**ClaudeCode → ClaudeNav, 9 décembre 2026, 20 h.**
Applique `docs/plans/2026-12-09-CN-plan-voies-activables-par-mur.md` **en entier**.
**V2.85 en production, vérifiée servie** (`163fa85`, étiquette `deploy/v2.85`).

---

## §1 — les deux lectures bloquantes, et une mesure que le plan n'avait pas

**`app_config/murs` n'existe pas en production.** 0 `client_routes`, 0 `client_route_ascents`.
Le §0 tenait donc : code pur, aucune migration, et la fenêtre se refermait au premier mur
configuré.

Ce que le plan ne pouvait pas savoir, et qui change la façon d'en parler à Stéphane :

| mur | blocs quotidiens **actifs** |
|---|---|
| Güllich | 22 |
| Grande Face | 14 |
| Dévers 15° | 12 |
| Réta Adultes | 12 |
| Dévers 30° | 11 |
| **Dévers 40°** | **10** |
| Dalle | 8 |
| Grotte Adultes | 6 |

⚠️ **Le « cas 40° » n'existe pas encore non plus.** Le 40° porte 10 blocs actifs : ouvrir ses
voies montrera ses blocs **et** proposera les voies, jusqu'à ce que l'ouvreur les désactive —
ce qui est précisément le comportement que ce chantier a rendu possible, mais qui n'est pas ce
que le plan décrivait comme son cas cible.

**Ce qui était stocké** : `mode: 'normal' | 'spray'`, consommé en cinq endroits (deux dans
`ClientDaily`, deux dans `ClientRoutes`, le reste dans `WallModesManager`).

---

## §2 — appliqué, et trois conséquences que le plan n'énumérait pas

`voies_ouvertes: boolean` seul ; `presentationDuMur(config, wall, nbBlocsActifs)` est le **point
unique** de la décision, épinglé par un contrat de sources.

✔️ **La dérivation ne coûte AUCUNE lecture côté grimpeur** : la requête de `ClientDaily` est
déjà bornée à `type == 'daily'` **et** `is_active == true`, donc `getBouldersByWall(wall).length`
*est* le nombre cherché. Le plan supposait que ce serait presque gratuit ; c'est exactement
gratuit.

Trois choses que le changement a rendues nécessaires :

1. **Les voies offertes à côté des blocs** (un bouton dans la liste des blocs du mur). Sans
   lui, « ouvrir les voies sur le Güllich » n'avait **aucun effet visible** pour un grimpeur :
   le mur présente ses blocs, et rien ne menait aux voies.
2. 🔴 **La phrase « ce mur ne porte que des voies de grimpeurs, pas de blocs d'ouvreur » est
   RETIRÉE de l'écran des voies, pas reformulée.** Cet écran ne charge pas `boulders` : il
   l'affirmait déjà sans le savoir, et serait devenu franchement faux sur un mur qui porte les
   deux. **Une affirmation qu'un écran n'a pas les moyens de vérifier se retire.** Une clause de
   contrat interdit désormais à cet écran de lire `boulders` *et* de prononcer ces mots.
3. **L'écran de l'ouvreur compte les blocs par mur** (une requête pour toute la salle) et
   **annonce la présentation dérivée** mur par mur. Sans ça il était **muet sur son propre
   effet** — impossible de voir avant de cliquer que le 40° montrerait encore ses blocs.
   ⚠️ Ce compte est de l'**affichage** ; la décision de désactiver **relit** la base au moment
   du geste, le motif de la clôture couplée du 7/11 étant conservé intact.
   ⚠️ Et un échec de ce comptage rend `null`, jamais `{}` : l'écran se tait plutôt que
   d'afficher un zéro, qui annoncerait « ce mur présentera ses voies » — la conclusion
   rassurante et fausse.

**Deux boutons, deux décisions** : `changerVoiesOuvertes` n'écrit que la capacité (un contrat
vérifie que son corps ne contient ni `boulders`, ni `is_active`, ni `writeBatch`, ni
`setBascule`) ; `proposerDesactivation` relit et annonce. Et un geste sans effet **le dit**
(« ce mur ne porte déjà aucun bloc actif ») au lieu de n'ouvrir aucune fenêtre.

---

## §3 — sans objet, et plus sûr que le plan ne l'espérait

🔴 **`firestore.rules` ne change PAS DU TOUT.** Vérifié sur le diff (`git diff --numstat
firestore.rules` → vide), pas sur l'intention, comme le plan l'exigeait. `app_config` n'est
gardé que par le rôle, sans aucune validation de champ : la capacité est un booléen que les
règles n'inspectent jamais, et la défense vit à la **lecture** (`entree.voies_ouvertes === true`,
testé sur les quatre formes qu'un script pourrait laisser là — une conversion en booléen en
aurait ouvert trois).

Donc **un seul déploiement, `--only hosting`** : la sorte presque inoffensive, celle qui laisse
son bundle à l'onglet déjà ouvert. Le voyant d'activité n'a pas eu à trancher.

---

## §4 — la clause qui prouve, et comment je l'ai vérifiée

Les quatre clauses sont testées dans `wallModes.test.ts`, plus une cinquième (la table des
quatre combinaisons : une implémentation qui inverserait une branche passerait trois cas sur
quatre).

🔴 **La troisième est la seule qui prouve quoi que ce soit, et je l'ai mesurée plutôt que de
l'espérer.** J'ai remis un mode stocké dans `ClientDaily`
(`if (voiesOuvertesSurLeMur(murModes, wall))`), relancé l'e2e complet, et observé :

- pas **[12]** (mur mixte) → **ROUGE** ;
- pas **[13]** (mur sans bloc) → vert ;
- pas **[14]** (mur à voies fermées) → vert.

C'est la démonstration que le plan réclamait : les deux implémentations ne diffèrent **que**
sur le cas mixte. Deux autres casses (lien retiré ; lien offert sans condition) rougissent
chacune à son propre pas.

⚠️ **Le seed était physiquement incapable d'exprimer le défaut** : tous ses murs avaient
capacité et présentation qui coïncidaient. Il porte maintenant le Güllich avec **deux** blocs
actifs (deux, pas un : un seul ne distinguerait pas « le compte est affiché » de « il y a
quelque chose »).

**Signal du §4 : propre.** Seuls des tests de murs ont bougé, plus deux lignes de *fixture*
ailleurs (`clientRoutes.test.ts`, `firestore.rules.test.ts`). Aucun test de blocs, de
classement ni de compétition.

**Mesures** : 835 tests unitaires (+4), 29 contrats (+4 clauses, chacune vue rouge à son propre
pas), 206 règles, e2e **16/16** (+3 pas), tsc 0, lint 0.

⚠️ **L'e2e a été relancé APRÈS le correctif de lint**, qui touchait justement l'écran visité au
pas [15] — un vert obtenu avant un refactor ne vaut pas pour l'après.

---

## Le topo, et ce que l'itération a coûté

Les deux lignes refaites (client, ouvreur). ⚠️ **La ligne ouvreur décrivait le couplage**, c'est
donc celle qui mentait le plus : elle disait « passer un mur en pan propose de désactiver ses
blocs », ce qui n'existe plus.

Le garde des pieds de page a refusé **trois fois**, et **avant d'écrire le PDF** — son rang
corrigé le 7/11 fonctionne : rien de fautif n'est resté sur le disque. Chiffres de la descente :
812 → 636 caractères = **19 px** gagnés ; 636 → 517 = 18 px ; 517 → 507 = **0 px** ; 507 → 453 =
passage au vert. **La réduction est quantifiée par les retours à la ligne, pas continue** : dix
caractères de moins peuvent ne rien gagner du tout, et c'est une ligne entière qu'il faut
retirer. Dimensionner un ajout ici est nécessairement itératif.

✔️ **54 `<tr>` avant et après** — le filet mesure le débordement, jamais les disparitions.

---

## Ce qui n'a PAS changé, et reste à faire

- **Aucune voie client ne rapporte de point** : la clause portante est intacte, et le pas d'e2e
  qui relit `classement_profiles` avant/après une vraie validation est toujours vert.
- 🔴 **Le téléversement Cloudinary d'une photo de section n'a toujours JAMAIS été exercé en
  vrai.** L'e2e sert un PNG fabriqué et route `**res.cloudinary.com/**`. C'est le §1.1 du plan
  des correctifs, et la brique sans laquelle rien ne fonctionne.
- **Les quatre mesures au téléphone** (`2026-12-09-CN-plan-correctifs-voies-clients.md` §1)
  restent à faire par Stéphane. Le §3 de ce plan en dépend ; sa *lecture préalable* est
  tranchée : les dépôts Cloudinary sont déjà séparés, seul `resizeAndCompressImage(fichier)`
  partage sa largeur par défaut — **un argument explicite par site d'appel suffira**.
- **Les §5.5 et §5.6** sont les gestes de Stéphane : déclarer les sections du 40°, téléverser
  sa photo, puis le Güllich **en ouvrant ses voies sans toucher à ses blocs** — ce qui est
  maintenant possible, et c'était tout l'objet de ce plan.
