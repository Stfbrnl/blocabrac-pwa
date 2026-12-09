# Voies créées par les clients — spray-wall et murs normaux

**Pour ClaudeCode — 9 décembre 2026**

Demande de la salle, portée aussi par la monitrice titulaire : permettre aux grimpeurs de
**tracer leurs propres voies** en marquant les prises utilisées, et d'en **proposer la cotation**
à la communauté. Deux contextes, **un seul objet**.

---

## §0 La découverte qui organise tout : ce sont deux affichages, pas deux fonctionnalités

Une ligne de spray sur le Dévers 40° et une voie client sur un mur normal sont **le même
document** : un ensemble de prises marquées sur une photo de mur, un nom, une cotation proposée,
aucun point. La seule différence est le contexte :

| | le mur affiche |
|---|---|
| Dévers 40° en mode spray | **uniquement** des voies clients, aucun bloc d'ouvreur |
| mur normal | les blocs de l'ouvreur **et** les voies clients |

⚠️ **Conséquence de nommage, et elle compte** : la collection ne doit pas s'appeler
`spray_routes`. Le mot « spray-wall » est un **mode d'affichage du 40°**, décidé par Stéphane, et
il ne survivra pas à la phase 2. La collection s'appelle `client_routes` (ou `voies_clients`),
dès la première ligne de code — sinon la phase 2 demande une migration pour un mot.

**Et il n'y a qu'un seul lot de données à construire.** La phase 2 n'ajoute pas de modèle : elle
ouvre le même formulaire sur d'autres murs. Ce qui se phase, c'est l'**exposition**, pas la
structure.

---

## §1 Les trois décisions déjà prises

1. 🔴 **Aucune voie client ne rapporte de points.** Jamais au classement quotidien, jamais à la
   saison, jamais aux badges, jamais au niveau. Un grimpeur qui invente sa ligne et la cote
   lui-même s'octroierait des points illimités et infalsifiables — le modèle de confiance du
   projet tient parce qu'on déclare ses essais **sur une échelle posée par un autre**.
   ⚠️ **Conséquence qui simplifie tout le lot** : rien dans ce chantier ne touche
   `calculateDailyPoints`, `classement_profiles`, `colorCounts`, les badges ni la saison. Le
   chantier des blocs mystères **n'est pas un prérequis**, alors qu'il le deviendrait si les
   voies comptaient.
2. **« Spray-wall » ne désigne que le Dévers 40°.**
3. **Phase 2 = voies clients sur un mur normal**, cohabitant avec les blocs de l'ouvreur, et
   **disparaissant automatiquement au changement de mur**.

---

## §2 L'architecture : la photo est l'ancre, et la péremption est automatique

🔴 **L'unité n'est pas le mur, c'est la SECTION.** Certains murs ne tiennent pas sur une photo :
le Rétablissement Adultes en demande **trois au minimum**, à cause des angles qu'il forme — essayé,
mesuré, impossible à réduire. Ce n'est pas une contrainte de prise de vue, c'est la géométrie du
mur : ces pans *sont* des sections.

Donc : **un mur porte une liste de sections, chaque section porte sa photo de référence**, re-prise
à chaque remise à zéro. Le Dévers 40° a une section, le Réta Adultes en a trois. Une voie
appartient à une section. Chaque voie ne stocke que des **coordonnées relatives**, jamais une image.

⚠️ **Et la structure d'une voie est une LISTE de sections dès la v1**, même si l'interface n'en
expose qu'une. Une ligne qui franchit un angle est une voie dont les prises vivent sur deux
sections — une voie mono-section est alors une liste à un élément, sans cas particulier. **Shaper
la liste maintenant coûte zéro ; l'ajouter plus tard est une migration.** Le 40° étant d'un seul
tenant, la phase 1 n'a besoin que du cas à une section.

❌ **Ne pas assembler les photos en panoramique.** Le raccord échouerait précisément là où est
l'angle, la distorsion fausserait les coordonnées, et ça ajouterait une dépendance de traitement
d'image à une application sans backend. Trois photos restent trois photos.

**Les sections sont toujours des POSITIONS**, et le vocabulaire est clos : *gauche / centre /
droit*. « Güllich gauche », « Réta centre ». Deux conséquences utiles : l'identité d'une section
se dérive du mur et de sa position plutôt que d'un texte libre — donc pas de faute de frappe, pas
de divergence — et **l'ordre des sections suit le corps**, de gauche à droite, comme l'ordre des
murs suit le circuit physique. Les deux rangements obéissent au déplacement dans la salle, jamais
à l'alphabet.

### 🔴 Une voie peut partir d'un mur et finir sur un autre

Les murs sont jointifs : une ligne peut démarrer sur le Güllich droit et finir sur le Réta gauche.
**La structure en liste de sections le permet déjà sans rien changer** — il suffit que l'interface
de création donne accès aux sections voisines.

Ce qui se décide, c'est l'appartenance : **le mur du DÉPART possède la voie.** C'est ainsi qu'on
en parle (« elle démarre sur le Güllich »), et un bloc s'identifie par où l'on commence.
L'alternative — l'afficher sur les deux murs — la compterait deux fois dans toute liste.
⚠️ Mais l'écran doit **annoncer l'arrivée** (« départ Güllich droit → arrivée Réta gauche »), sinon
le grimpeur ouvre la voie sur le Güllich et ne trouve pas la fin.

> 🔴 **ET VOICI LE PIÈGE, parce que les deux règles ne portent pas sur la même chose.**
> L'appartenance se décide sur **la section de départ**. La validité, elle, se décide sur
> **TOUTES** les sections touchées : si le Réta est re-shapé et pas le Güllich, une voie qui part
> du Güllich et finit sur le Réta n'a plus de sens, même si sa section d'origine est intacte.
>
> **Une voie est vivante si et seulement si CHACUNE des sections qu'elle référence porte encore
> sa photo courante.** Deux quantificateurs différents sur la même liste — l'implémentation
> naïve ne vérifie que la section propriétaire, et elle passe tous les tests mono-section.

La brique existe déjà : `CompetitionBoulderForm` et `DailyBoulderForm` ont le canvas où l'on
clique pour poser des cercles, et le champ `annotations` garde des `RelativeHold` (`{x, y}` entre
0 et 1, dessinés par `hold.x * canvas.width`). **Ce n'est pas une image à points cuits : la
position est une donnée relue.** À étendre d'une liste : une ligne de spray se définit par
**l'ensemble des prises autorisées**, donc `holds` en plus de `start_holds` et `end_holds`.

> 🔴 **La voie référence l'identifiant de la photo sur laquelle elle a été tracée, et c'est ce
> lien qui la fait vivre ou mourir.** Des coordonnées n'ont aucun sens hors de la photo qui les
> porte : une voie dont la photo n'est plus celle du mur est **historique par construction**.
>
> Donc la demande « disparaît au changement de mur » ne demande **ni tâche de nettoyage, ni date,
> ni compteur de génération** : l'ouvreur publie une nouvelle photo, et toutes les voies
> précédentes quittent l'affichage d'un seul geste. **Et le nombre de voies à lire reste borné
> par construction** — sans ça, après un an, ouvrir le mur coûterait cinq cents lectures.

⚠️ **Ne pas supprimer les voies périmées.** Même invariant que les blocs : elles restent, elles
ne s'affichent plus. Leur créateur peut les retrouver, et une remise à zéro mal faite se répare.

**Coût évité, chiffré :** trente grimpeurs × trois lignes = quatre-vingt-dix images Cloudinary si
l'on recopiait le flux de l'ouvreur. Avec l'ancre photo : **une image par mur et par remise à
zéro**, et des documents de quelques centaines d'octets.

---

## §2 bis Le contenu d'une voie

**Côté créateur** — trois couleurs de marquage au lieu de deux : départ (jaune, existe), arrivée
(vert, existe), **prises intermédiaires autorisées** (nouveau). Plus un **tracé semi-transparent**
reliant la progression, une **note de mouvement** en texte libre, et une **cotation proposée**.

**Côté grimpeur qui la trouve** — une **note** et une **cotation proposée**.

### 🔴 Le tracé transforme une liste en séquence

Aujourd'hui `start_holds` et `end_holds` sont des **ensembles** : l'ordre de clic ne veut rien
dire. Dès qu'on relie les prises par une ligne, **l'ordre de marquage devient de la donnée** — le
créateur marque dans l'ordre où l'on grimpe, et le tracé se **dérive** de cette séquence. Aucune
donnée de plus, aucune interface de plus qu'un dessin à main levée aurait coûtés.

> ⚠️ **Et il faut trancher la règle du jeu dans le TEXTE, pas dans le code : les prises sont la
> règle, le tracé est l'intention.** Un grimpeur qui emploie les prises autorisées dans un autre
> ordre a fait la voie. Sans cette phrase quelque part, la première discussion au pied du mur
> portera sur « est-ce que ça compte ». Même partage que la cotation et l'anecdote d'ouvreur :
> l'une contraint, l'autre raconte.

### Trois détails d'interface qui se voient seulement à l'échelle réelle

- **Un problème de spray emploie dix à douze prises, quinze au grand maximum** sur un bloc très
  long à petites prises de pied (chiffre de la salle, pas une estimation). Les cercles actuels
  sont à **rayon fixe de 15 px** sur une photo ramenée à 800 px de large, calibrés pour quatre
  marques — donc trois à quatre fois moins dense que le cas réel. **Rien d'insurmontable**, mais à
  regarder une fois à l'échelle.
  🔴 **Le jeu d'essai porte douze à quinze prises, pas quatre** : un décor minimal ne peut pas
  exprimer un défaut de densité.
  ✔️ **Et le spray est le PIRE cas**, ce qui tombe bien : sur une voie multi-sections, les prises
  se répartissent entre plusieurs photos, donc chaque pan est plus aéré. La lisibilité se tranche
  donc en phase 1, sur le cas le plus dense, et n'a plus à être revisitée ensuite.

- 🔴 **Mais la difficulté n'est pas la lecture, c'est le POINTAGE — et elle touche un paramètre.**
  Un bloc du spray emploie 10 à 15 prises ; **le spray lui-même en porte une centaine**. Douze
  marques parmi cent prises se lisent bien (elles ressortent), mais **désigner la bonne prise parmi
  cent voisines sur un téléphone est un autre geste**.
  🔴 **Et ce n'est PAS un problème du spray : c'est un défaut existant.** Stéphane a ouvert de
  nombreux murs depuis le début de l'application et le signale comme **une gêne notable dès que
  des prises sont proches**. `resizeAndCompressImage(file, **800**, 0.7)` est donc sous-dimensionné
  pour l'usage réel, bloc d'ouvreur compris. **La résolution est relevée d'office**, pas seulement
  pour les photos de section.

### 🔴 Relever la résolution déclenche un défaut mécanique — à corriger dans le même geste

`ctx.arc(hold.x * canvas.width, hold.y * canvas.height, **15**, 0, 2π)` : **les positions sont
relatives, le rayon est absolu.** Doubler la largeur de l'image divise donc par deux la taille
apparente des cercles. Relever la résolution sans toucher à ce 15 rendrait les annotations de
l'ouvreur deux fois moins visibles — un correctif qui dégrade ce qu'il visait à améliorer.

**Le rayon doit devenir relatif à la largeur de l'image.** ⚠️ Et les images déjà en base restent
cuites à 800 px avec un rayon de 15 : elles sont cohérentes avec elles-mêmes, **on n'y touche
pas**. Le parc sera mixte, et c'est l'état correct.

✔️ **Les voies clients sont immunisées** : elles ne cuisent rien, elles composent la photo et les
coordonnées au rendu. C'est un argument de plus pour l'ancre photo — ce défaut ne peut pas les
atteindre.

### Stocker haut, servir dérivé : deux décisions, pas une

Le 800 px vient d'avoir confondu **ce qu'on stocke** et **ce qu'on sert**. Cloudinary sert des
tailles dérivées par paramètre d'URL : on stocke en haute résolution, on sert une vignette dans
les listes et la pleine taille sur l'écran de marquage et de détail. ⚠️ **Lecture à faire** :
`getBoulderImageUrl(...)` prend-il déjà une largeur ? Si oui le changement est presque gratuit ;
sinon c'est là qu'il se fait, et pas en baissant la résolution stockée.

Sans ça, treize blocs de mur à pleine résolution dans une liste, c'est plusieurs mégaoctets sur
le wifi de la salle — exactement le coût que la migration Cloudinary avait éliminé.

### Le zoom/déplacement n'est pas un ajout, c'est le geste manquant

Stéphane : *« le zoom/déplacement a toujours été obligatoire sur téléphone »*. Sur un canvas qui
capte les clics pour poser une prise, le zoom natif du navigateur **se bat avec le marquage** :
on pince et on pose une prise. D'où un **mode déplacement distinct du mode pose**, sur la même
barre que « Départ / Fin / Intermédiaires ». ⚠️ Et c'est aussi un correctif du formulaire
d'ouvreur existant, pas seulement une brique neuve.
- **Les seuils de l'ouvreur ne se recopient pas.** Son formulaire exige *au moins 2 départs et
  2 arrivées*. Un départ une main ou une arrivée une main sont légitimes sur une voie client.
- **La cotation proposée est un SÉLECTEUR sur `colorGrades`, jamais du texte libre.** La
  production porte déjà sept blocs à `difficulty` non canonique — `"noire"`, `"Rouge"` — et un
  champ de cotation écrit par les clients est exactement la façon dont ça se reproduit, à l'échelle
  de la salle cette fois.

### 🔴 Trois champs libres écrits par un utilisateur et lus par tous les autres

C'est **le premier texte multi-auteur de l'application**. L'anecdote d'ouvreur est écrite par le
staff ; ces trois champs-ci sont écrits par n'importe quel compte, **les douze comptes de mineurs
compris**. Deux conséquences :

- **L'échappement.** Le 10/12 a montré que passer d'un `textContent` à une chaîne HTML perd
  l'échappement automatique, et que sur l'écran du moniteur le nom affiché est **celui de
  quelqu'un d'autre, lu dans Firestore**. Ici c'est le cas général, pas l'exception. Tout champ
  rendu doit l'être comme du **texte**, et un test doit l'épingler — en portant sur ce qui rend
  l'injection possible (chevrons, guillemets), jamais sur la présence d'un mot.
- **Le plafond de longueur se pose dans le formulaire ET dans les règles**, comme `openerNote` et
  ses 300 caractères. Un plafond côté client seul ne tient rien.

⚠️ **Et une question de modération à connaître, pas à construire** : l'ouvreur peut retirer une
**voie** (`is_active: false`). Mais la note d'un grimpeur vit sur **son** document d'ascension,
qu'il possède. Retirer une note déplacée demanderait donc une clause de modération croisée, que
ce plan n'ajoute pas. Petite salle, tout le monde se connaît, le risque est faible — **mais mieux
vaut le savoir maintenant que le soir où ça se pose.**

### Deux cotations sur une voie, et aucune arbitrée

Le créateur propose, la communauté propose. Quand les deux divergent — le créateur dit rose, dix
grimpeurs disent bleu — **on affiche les deux, étiquetées**, sans moyenne et sans arbitrage :
*« proposée par X : rose · 10 avis : bleu »*. Trancher est le travail de l'ouvreur, et seulement
s'il promeut la voie en bloc officiel.

---

## §3 🔴 Le vrai obstacle n'est pas technique : qui prend la photo ?

**La fonctionnalité n'existe sur une section que si quelqu'un y a pris une photo de référence, et
qu'il la reprend à chaque rotation.**

⚠️ **Et la contrainte des sections aggrave ce coût, honnêtement** : ce n'est pas une photo par
mur, c'est **une photo par section**. Sept murs adultes dont certains en comptent trois, et la
charge récurrente double ou triple par rapport à ce que ce plan annonçait avant la remarque de
Stéphane. Un **responsable photos désigné** prend donc deux ou trois clichés par mur, depuis les
mêmes emplacements à chaque fois.

⚠️ **Précision sur cette constance, pour qu'on ne la croie pas porteuse** : reprendre le même
cadrage sert à ce que les grimpeurs **reconnaissent** le pan, pas à ce que les coordonnées
restent justes. Une voie meurt avec sa photo — donc un cadrage qui dérive ne fausse jamais une
voie vivante. C'est du confort humain, pas une condition de correction.

- Sur le **40° en mode spray**, c'est naturel : monter le spray est un geste délibéré, la photo
  en fait partie.
- Sur **tous les murs** (phase 2), c'est **une étape de plus à chaque rotation**, confiée aux
  employés — ceux-là mêmes dont la saisie des blocs est déjà « une mission parmi d'autres, non
  prioritaire », et qui ont livré 16 blocs sur 23 à deux jours du contest.

**C'est l'argument décisif du phasage, et il est de processus, pas de code.** Livrer le 40°
d'abord ne protège pas d'un risque technique : ça évite d'ajouter une tâche récurrente à une
équipe avant d'avoir montré que la fonctionnalité sert.

⚠️ Et il faut que l'écran le dise : un mur sans photo de référence à jour affiche **pourquoi**
on ne peut pas y tracer, pas un bouton inerte.

---

## §4 Une collection à part, et ce n'est pas un choix

🔴 **`boulders/update` est au plafond du moteur de règles Firestore** — mesuré le 7/11 :
`PERMISSION_DENIED: maximum of 1000 expressions`. La marge est **nulle**. Toute clause ajoutée à
cette règle la fait basculer. Les voies clients ne peuvent donc pas vivre dans `boulders`, et
leur collection propre repart d'un budget d'expressions neuf.

**Deux documents, pas un :**

- `client_routes/{id}` — **le mur propriétaire** (celui du départ, §2), le nom, le créateur, sa
  **cotation proposée** (sélecteur sur `colorGrades`), sa **note de mouvement**, `course_only`,
  `is_active`, et surtout : **une LISTE ordonnée de pans**, chacun portant la section qu'il vise,
  **l'identifiant de la photo de cette section au moment du tracé**, et les trois listes de prises
  (`holds` ordonnées, `start_holds`, `end_holds`).
  ⚠️ **C'est cette liste qui porte tout le modèle** : une voie ordinaire est une liste à un
  élément, une voie inter-murs en a deux, et la validité se lit en comparant **chacune** de ces
  photos à la photo courante de sa section (§2, les deux quantificateurs).
- `client_route_ascents/{uid}_{routeId}` — **écrit par le grimpeur lui-même**, portant sa
  réussite, ses essais et **sa cotation proposée**.

⚠️ **Pourquoi deux, et pas un compteur sur la voie** : un compteur de répétitions sur le document
de la voie ferait écrire chaque grimpeur dans un document qu'il ne possède pas. C'est exactement
ce que le motif `classement_profiles` interdit — *« c'est le grimpeur source qui recopie son
propre résumé »*. Un document d'ascension par grimpeur garde chaque écriture chez son
propriétaire, et les règles restent triviales.

(S'il faut un jour un compteur partagé, le motif existe au dépôt : l'ajout contraint
`isAppendOnly4` des premiers ascensionnistes. Mais pas en v1 — voir §5.)

---

## §5 Le budget de lectures, qui est la vraie contrainte du projet

Rappel mesuré : le contest réel, l'usage le plus lourd jamais observé, a coûté **3 731 lectures**
sur la journée. Les grimpeurs ne sont pas chers ; ce qui l'est, ce sont les balayages.

🔴 **La cotation de consensus ne se calcule PAS dans la liste.** Cinquante voies × dix ascensions,
c'est cinq cents lectures pour afficher une liste. Le consensus se lit **à l'ouverture d'une
voie**, et une seule : une dizaine de lectures, bornées, au moment où le grimpeur s'y intéresse.

Dans la liste, on affiche la **cotation proposée par le créateur**, qui est sur le document de la
voie et ne coûte rien de plus.

⚠️ Et la liste des voies elle-même passe par `getDocsCacheFirst` comme le reste — avec le piège
déjà documenté : **une voie créée après le chargement n'apparaît pas tant que le magasin local
n'est pas rafraîchi**. Le chemin de réparation connu (passer par « Blocs du jour » puis revenir)
vaut ici aussi, et mérite d'être dit à l'écran plutôt que découvert.

---

## §6 Le mode du mur

Un **document unique** portant l'état de tous les murs — **une lecture, pas huit** — avec un
`onSnapshot` pour que la bascule se propage en direct.

⚠️ **Partage des rôles, à poser tout de suite** : `gymConfig.walls` possède **l'identité et
l'ordre** des murs (l'ordre du circuit physique, établi le 6/11 — on ouvre les sections en
marchant dans la salle). Le document ne possède que **le mode courant et la liste des sections**, chacune avec son nom
d'usage et l'identifiant de sa photo de référence courante. ✔️ Toujours **une seule lecture** :
c'est la comparaison entre la photo d'une voie et la photo courante de sa section qui dit si la
voie est vivante, et les deux sont dans ce document.
Jamais l'inverse, ou les deux divergeront. Un mur absent du document garde son mode par défaut.

**La bascule en mode spray PROPOSE de désactiver les blocs actifs du mur**, en annonçant leur
nombre — motif exact de la clôture couplée du 7/11 : relire la base, annoncer le compte, offrir
sans forcer. Les blocs partent en `is_active: false`, **jamais supprimés**, et les badges qui en
dépendent grisent comme prévu.

---

## §6 bis Les voies dans les contenus de cours

Demande des moniteurs : créer des voies spécifiques pour leurs élèves, afin de travailler un
mouvement précis. **C'est possible et ça coûte peu**, à une condition de placement.

🔴 **Une voie peut être un EXERCICE de séance, jamais un bloc de MINI-COMPÉTITION.** Les deux
entrées de la fonction moniteur sont distinctes, et la raison est la décision §1 : une
mini-compétition **compte des points**, recalculés depuis `boulderColor` figé à la validation. Une
voie client n'a pas de couleur, donc elle y vaudrait **zéro en silence** — exactement le piège des
blocs mystères, importé dans une séance devant des élèves.

Les exercices, eux, ne scorent pas : leurs résultats stockent `data`, pas des points. **Une voie
de moniteur y entre sans rien toucher au barème.** Le chemin existe déjà.

⚠️ **Et un champ à prévoir maintenant : `course_only`.** Une voie nommée « travail du crochet
talon — groupe du mardi » est du bruit dans la liste publique du mur, et la monitrice peut ne pas
vouloir exposer son matériel pédagogique. Un drapeau que la liste du mur filtre suffit.
**C'est une convention d'affichage, pas une protection** — tout reste lisible par un compte
authentifié, comme les profils de classement. Le dire ainsi évite de refaire l'erreur de
`classementOptIn`, présenté comme un choix alors qu'il n'était qu'un filtre de requête.

---

## §7 Ce que la v1 ne fait pas, délibérément

- **Aucun point, aucun badge, aucun classement.** (§1)
- **Aucun compteur partagé de répétitions.** (§4)
- **Aucune promotion automatique** d'une voie populaire en bloc d'ouvreur. C'est le chemin vers
  les points, et il doit rester **un geste humain** : l'ouvreur arbitre la cotation et crée le
  bloc. À faire quand les voies existeront, pas avant.
- **Aucune ouverture aux autres murs.** (§3)

---

## §8 Les tests

- **Une voie dont la photo de référence n'est plus la courante n'apparaît pas**, et **apparaît
  toujours dans l'historique de son créateur**. Les deux assertions, pas la première seule.
- **Changer la photo d'un mur ne modifie aucun document de voie** — la péremption est une
  conséquence de lecture, pas une écriture de masse. Si un diff écrit sur les voies à la remise
  à zéro, l'ancre n'est pas l'ancre.
- 🔴 **Clause d'absence : aucune validation de voie client n'atteint `classement_profiles`,
  `colorCounts`, les badges ni la saison.** C'est la garantie portante du §1 et aucun test
  d'exécution ne l'attrape — elle se vérifie en lisant les appelants.
- **Les coordonnées sont relatives** : la même voie rendue à deux tailles d'écran marque les
  mêmes prises. Affirmer sur deux largeurs, pas une.
- **Sur un mur à plusieurs sections, changer la photo d'UNE section ne périme QUE ses voies.**
  Les voies des autres sections restent affichées. ⚠️ C'est l'assertion qui distingue une ancre
  posée sur la section d'une ancre posée sur le mur — sans elle, les deux implémentations passent.
- 🔴 **Une voie inter-murs meurt si N'IMPORTE LAQUELLE de ses sections est re-photographiée**,
  y compris une section qui n'est pas celle du départ. ⚠️ C'est la seule assertion qui exerce les
  **deux quantificateurs** du §2 ; un jeu d'essai mono-section ne peut pas l'exprimer, et une
  implémentation qui ne regarde que la section propriétaire reste verte sans elle.
- ⚠️ **Affirmer la taille avant le contenu** : N voies rendues = N documents lus, aucune perdue
  entre la requête et l'affichage.
- **Le tracé suit l'ordre de marquage** : deux voies aux mêmes prises marquées dans des ordres
  différents rendent deux tracés différents. Sans cette assertion, une implémentation qui relie
  les prises par position (de bas en haut, par exemple) passe inaperçue.
- **Les trois champs libres sont rendus comme du texte** : une note contenant des chevrons sort
  inerte. ⚠️ Assertion sur les caractères qui rendent l'injection possible, **pas** sur la présence
  d'un mot — un test qui exige l'absence de `onerror=` rougit sur un échappement correct.

---

## §9 Hors code

- **Qui prend la photo de référence du 40°, et qui la reprend à chaque remise à zéro ?** À
  trancher avec le gérant **avant** la livraison, pas après. (§3)
- **L'ouvreur doit pouvoir retirer une voie** — `is_active: false`, l'invariant tient. Avec
  douze comptes de mineurs désormais actifs, les noms de voies sont du contenu visible par tous :
  c'est une surface de modération, petite mais réelle, et elle a sa place dans le topo.
- **Le topo** porte l'énumération des fonctionnalités : une nouveauté de cette taille l'y rend
  **incomplet**, ce qui est la forme de péremption la plus discrète — pas une affirmation
  devenue fausse, une **liste devenue courte**, que rien ne signale.
