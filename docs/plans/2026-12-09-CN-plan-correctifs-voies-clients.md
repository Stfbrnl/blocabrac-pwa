# Correctifs et vérifications après V2.84

**Pour ClaudeCode — 9 décembre 2026, soir**

Suite du retour « Voies clients & spray wall (V2.84) ». Ce document ne reprend pas le chantier :
il traite **ce qui n'a pas été vérifié** et **ce qui reste à durcir**.

⚠️ **Il contient très peu de code.** L'essentiel est une série de mesures que Stéphane seul peut
faire, et qui **décident** de ce qu'il faudra coder. Entreprendre le §2 avant le §1 reviendrait à
optimiser sans savoir s'il y a quelque chose à optimiser.

---

## §1 Ce que Stéphane mesure, avant toute ligne de code

Quatre essais, tous au téléphone, tous dans la salle. **Aucun n'est un chantier**, et trois
d'entre eux décident d'un paramètre.

### 🔴 1. Le téléversement Cloudinary, de bout en bout

**Aucune photo n'est jamais passée par Cloudinary** : l'e2e intercepte les requêtes et sert un
PNG fabriqué sur place. Le bouton « Prendre la photo » de l'écran ouvreur n'a donc jamais
fonctionné en vrai — et c'est la brique sans laquelle **rien** n'existe, puisqu'une section sans
photo ne propose aucune voie.

**Premier geste, avant de déclarer les sections du 40° et avant d'en parler à quiconque.** Si ça
casse, tout le reste est sans objet.

### 🔴 2. Le redimensionnement d'une VRAIE photo de téléphone

L'e2e n'a jamais exercé `resizeAndCompressImage` sur autre chose qu'un PNG fabriqué. Une photo de
téléphone moderne fait 4000 × 3000 ; la ramener à **1600 px dans un canevas de navigateur** coûte
**quatre fois** la mémoire du cas à 800 px.

⚠️ **Le mode d'échec n'est pas la lenteur, c'est l'échec silencieux** : sur un téléphone un peu
ancien, un canevas trop grand rend une image vide ou lève, et le formulaire part avec une photo
noire. À essayer **sur le téléphone le plus modeste de l'équipe**, pas sur le plus récent.

### 3. La durée du téléversement, sur le wifi de la salle

La résolution est passée à **1600 px pour TOUS les blocs, ouvreur compris** : le formulaire de
saisie quotidienne envoie désormais quatre fois plus de pixels.

🔴 **Et c'est le goulot d'étranglement du projet qui est touché.** La saisie des blocs est depuis
novembre le facteur limitant de toute l'application — *« une mission parmi d'autres, non
prioritaire »*, seize blocs livrés sur vingt-trois à deux jours du contest. Si l'envoi ralentit
sensiblement, c'est cette tâche-là qui ralentit, et elle retarde déjà tout le reste.

**Chronométrer la saisie d'un bloc avec photo**, depuis le téléphone, sur le wifi de la salle.
Imperceptible → sujet clos. Doublé → voir §3.

### 4. Le pointage et le déplacement, au pied du mur

Sur la vraie photo du Dévers 40° à 1600 px : **peut-on désigner trois prises précises parmi une
centaine ?** Et le mode « Déplacer » se manie-t-il d'une main, en chaussons, devant le mur ?

C'est la difficulté que le plan avait désignée comme la vraie, et elle ne se mesure qu'ainsi.

---

## §2 Le seul correctif inconditionnel : un garde qui refuse

**`scripts/cleanup-orphan-boulder-images.js` ne balaie que `blocabrac/boulders/`**, et les photos
de section vivent sous `blocabrac/sections/` **exprès** — un balayage les prendrait pour
orphelines et détruirait l'affichage de **toutes les voies historiques qu'elles ancrent**.

Le raisonnement est juste. 🔴 **Mais la sauvegarde n'est aujourd'hui qu'un préfixe non listé.**
Le jour où une photo de section atterrit du mauvais côté — un script de reprise, une main
humaine, un changement de convention — le nettoyage la détruit sans rien savoir de ce qu'elle
porte, et c'est **irréversible**.

**Le script doit REFUSER le préfixe, pas seulement ne pas le regarder** : une assertion, avant
toute suppression, qu'aucune ressource candidate ne porte `blocabrac/sections/`, et un arrêt en
code non nul si c'est le cas. Le modèle existe dans le script lui-même — son garde sur la chute
du nombre de références.

⚠️ **À exercer dans les deux sens** : fabriquer une candidate au préfixe `sections/` et vérifier
l'arrêt **avant** toute écriture (un garde qui refuse après avoir supprimé ne sert à rien —
leçon du 7/11 sur le filet des pieds de page), puis vérifier le passage vert sur le jeu réel.

> ⚠️ **La forme générale, et elle vaut au-delà de ce script :** *un garde qui protège un chemin
> irréversible doit refuser explicitement, jamais se contenter de ne pas regarder.* Ne pas
> regarder est une propriété de la configuration ; refuser est une propriété du code.

---

## §3 Conditionnel : deux résolutions au lieu d'une

**À ne faire que si le §1.3 montre un ralentissement sensible.**

La résolution haute sert **là où le pointage se joue** : les photos de section, où il faut
distinguer une prise parmi cent. Elle ne sert à rien sur la photo d'un bloc d'ouvreur, qui porte
quelques grosses prises déjà annotées.

Donc : **1600 px pour les sections, une valeur modérée pour les blocs** — et `imageStorage.ts`
porte déjà la notion de variante, donc le découplage est presque gratuit.

⚠️ **Lecture préalable** : les photos de section passent-elles par le même chemin
(`getBoulderImageUrl`, variante `marking`) que les blocs, ou par le leur ? Si c'est le même, le
paramètre est partagé et c'est précisément ce qu'il faut séparer.

⚠️ **Et on ne retouche pas le parc existant.** Les images d'avant restent cuites à 800 px avec
leur rayon de 15 ; les nouvelles sont à 1600 avec un rayon relatif. Chacune est cohérente avec
elle-même, et les deux cohabitent dans une liste sans que personne ne le remarque. **Re-cuire
l'ancien serait une opération de masse sur un chemin irréversible, pour un écart cosmétique.**

---

## §4 Les dettes, nommées et laissées

Aucune n'est à traiter maintenant ; toutes doivent être **connues** plutôt que redécouvertes.

- **La note d'ascension d'un grimpeur n'est pas modérable** : elle vit sur son propre document.
  L'ouvreur retire une **voie**, pas une **note**. Avec douze comptes de mineurs actifs, c'est
  une surface de modération réelle quoique petite. 🔴 **La corriger demanderait une clause
  d'écriture croisée** — exactement ce que le motif `classement_profiles` interdit — donc ce
  n'est pas un oubli à rattraper, c'est un arbitrage à faire le jour où le cas se pose.
- **Les photos de section s'accumulent sans nettoyage, et c'est voulu.** Volume négligeable
  (une par section et par remise à zéro, quelques dizaines de mégaoctets par an). ⚠️ Mais
  **rien ne vérifie jamais qu'une photo ancrant des voies historiques existe encore** : si l'une
  disparaît, les voies qu'elle porte deviennent silencieusement illisibles. À noter, pas à
  instrumenter — le coût d'un contrôle dépasserait celui du dommage.
- **Le coût en lectures d'une vraie soirée** n'est pas mesuré. ⚠️ **Il se mesurera tout seul** :
  la sonde le montrera après la première séance réelle, et les requêtes sont bornées par
  construction (une voie meurt avec sa photo). **Ne pas construire d'instrument pour ça.**
- **Aucune notification** : une voie se découvre en ouvrant l'écran, comme les défis. Cohérent
  avec le reste de l'application.

---

## §5 Deux règles acquises, à écrire dans `CLAUDE.md`

**① Sur un champ identifiant, une normalisation qui JETTE de l'information est pire que pas de
normalisation.** Elle répare le symptôme visible et en crée un invisible : un `slugify` ordinaire
aurait fait collisionner « Dévers 40° » et « Dévers 40 », donnant **un seul nom accessible pour
deux champs**, et le filet serait resté vert. La normalisation doit être **injective**, ou
**refuser**.

⚠️ C'est la **deuxième** occurrence, dans un domaine sans rapport : `couleur-canonique.cjs`, le
7 novembre, avait tranché identiquement — *« retirer les accents ou couper un `e` final
trancherait aussi les cas qu'il ne faut pas trancher »*. Deux fois la même conclusion depuis deux
problèmes étrangers : ce n'est plus une observation, c'est une règle.

**② Une consigne juste peut produire un défaut si le format d'arrivée réserve un caractère.**
« Dérive l'identifiant de la donnée » est la bonne règle, et elle a produit sept champs sans nom
accessible parce que `aria-labelledby` est une **liste séparée par des espaces** et que les murs
s'appellent « Dévers 40° ». ⚠️ **Le code était juste à la lecture** — l'expression ne contient
aucune erreur. Seul un filet qui lit le **DOM rendu** pouvait l'attraper.

**La question à poser désormais quand une valeur de donnée devient un identifiant, une clé, un
nom de fichier ou un fragment d'URL : *quel caractère ce format réserve-t-il, et la donnée
peut-elle le contenir ?***
