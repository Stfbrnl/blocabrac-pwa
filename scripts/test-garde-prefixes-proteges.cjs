// EXERCE LE GARDE DES PRÉFIXES PROTÉGÉS DE `cleanup-orphan-boulder-images.js`, DANS LES DEUX
// SENS, EN EXÉCUTANT LE VRAI SCRIPT.
// docs/plans/2026-12-09-CN-plan-correctifs-voies-clients.md §2.
//
//   node scripts/test-garde-prefixes-proteges.cjs
//
// 🔴 POURQUOI EXÉCUTER LE SCRIPT PLUTÔT QUE RECOPIER SON GARDE. Un harnais qui transcrit le
// code au lieu de l'exécuter rend le même verdict pour toujours, et ne bouge pas quand le code
// bouge : il mesure ce que son auteur a cru que le script faisait. Ici c'est le **vrai**
// fichier qui est chargé ; seules la base et le réseau sont remplacés.
//
// 🔴 ET CE QUI EST MESURÉ N'EST PAS « ça s'arrête », MAIS « ça s'arrête SANS RIEN LAISSER
// DERRIÈRE ». Toute écriture de fichier est interceptée : un garde placé après `writeState`
// s'arrêterait aussi, en laissant un état qui ferait croire au run suivant à une exécution
// saine. C'est la leçon du 07/11/2026 sur le filet des pieds de page — il criait juste, après
// avoir écrit l'artefact fautif.
//
// ⚠️ Aucune clé réelle, aucun appel réseau, aucune écriture : les identifiants sont des
// valeurs factices passées par l'environnement, `fetch` est remplacé, et `firebase-admin` est
// posé dans le cache de modules avant le chargement du script.
const fs = require('fs');
const path = require('path');
const Module = require('module');

const RACINE = path.join(__dirname, '..');
const CHEMIN_SCRIPT = path.join(__dirname, 'cleanup-orphan-boulder-images.js');

// ---------------------------------------------------------------------------
// Le décor : ce qui remplace la base, le réseau et les identifiants.
// ---------------------------------------------------------------------------
// ⚠️ LA CLÉ DU CACHE DE MODULES EST UN CHEMIN RÉSOLU, jamais le spécificateur nu : posé sous
// « firebase-admin/app », le faux module est purement et simplement ignoré, et c'est le VRAI
// `firebase-admin` qui se charge — il refuse alors la clé factice, et le harnais rapporte
// « le script ne va pas jusqu'au bout » pour une raison qui n'a rien à voir avec le garde.
// Un décor qui ne se pose pas produit un verdict plausible et faux.
function poserFauxModule(specificateur, exports) {
  const resolu = require.resolve(specificateur, { paths: [RACINE, __dirname] });
  const faux = new Module(resolu, null);
  faux.filename = resolu;
  faux.loaded = true;
  faux.exports = exports;
  require.cache[resolu] = faux;
}

function poserDecor(ressourcesCloudinary, blocsReferences) {
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'faux-projet' });
  process.env.CLOUDINARY_API_KEY = 'faux';
  process.env.CLOUDINARY_API_SECRET = 'faux';
  process.env.VITE_CLOUDINARY_CLOUD_NAME = 'faux-cloud';

  poserFauxModule('firebase-admin/app', { initializeApp: () => ({}), cert: () => ({}) });
  poserFauxModule('firebase-admin/firestore', {
    getFirestore: () => ({
      collection: () => ({
        get: async () => ({
          forEach: (f) =>
            blocsReferences.forEach((publicId, i) =>
              f({ id: `bloc-${i}`, data: () => ({ image_public_id: publicId }) })
            ),
        }),
      }),
    }),
  });

  // Le réseau : une seule page de résultats, sans curseur.
  const appelsReseau = [];
  global.fetch = async (url, options) => {
    appelsReseau.push({ url: String(url), methode: (options && options.method) || 'GET' });
    return {
      ok: true,
      status: 200,
      json: async () => ({ resources: ressourcesCloudinary, next_cursor: undefined }),
      text: async () => '',
      headers: { get: () => 'image/jpeg' },
    };
  };
  return appelsReseau;
}

// Toute écriture de fichier est interceptée — et REFUSÉE plutôt que détournée : un harnais
// qui écrirait ailleurs prouverait seulement qu'il sait détourner.
//
// 🔴 ET CETTE INTERDICTION N'EST PAS QUE LA MESURE, C'EST AUSSI LA PROTECTION : le script
// écrit `cleanup-state/state.json`, l'état dont dépend le garde anti-chute du cron mensuel.
// Sans cette interception, ce harnais y aurait inscrit « 1 référence » et le run suivant
// aurait vu une remontée de 1 à 286 — exactement l'accident de la simulation lancée contre la
// production, qui avait détruit le journal du cron. *Une simulation n'écrit rien, nulle part.*
function interdireLesEcritures() {
  const ecritures = [];
  const originales = {};
  for (const nom of ['writeFileSync', 'appendFileSync', 'mkdirSync', 'rmSync', 'unlinkSync']) {
    originales[nom] = fs[nom];
    fs[nom] = (cible, ...reste) => {
      ecritures.push({ fonction: nom, cible: String(cible) });
      throw new Error(`ÉCRITURE INTERDITE PENDANT LE TEST : ${nom}(${cible})`);
    };
  }
  return {
    ecritures,
    rendre: () => {
      for (const nom of Object.keys(originales)) fs[nom] = originales[nom];
    },
  };
}

// ---------------------------------------------------------------------------
// Un passage du script, dans un processus enfant : `process.exit` y est réel, donc le code
// de sortie est OBSERVÉ et non simulé.
// ---------------------------------------------------------------------------
function unPassage(ressources, references) {
  const { execFileSync } = require('child_process');
  const scenario = JSON.stringify({ ressources, references });
  try {
    // ⚠️ `--force` est passé EXPRÈS, et il ne desserre que le garde ANTI-CHUTE : sans lui, le
    // vrai `cleanup-state/state.json` (quelques centaines de références en production) fait
    // s'arrêter le script bien avant le garde qu'on veut exercer, et le harnais rapporterait
    // un refus… du mauvais garde. Effet secondaire précieux : ce passage prouve que la
    // dérogation de l'autre garde NE DESSERRE PAS celui-ci.
    const sortie = execFileSync(process.execPath, [__filename, '--enfant', scenario, '--force'], {
      cwd: RACINE,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, sortie };
  } catch (e) {
    return { code: e.status, sortie: (e.stdout || '') + (e.stderr || '') };
  }
}

// ---------------------------------------------------------------------------
// Rôle enfant : pose le décor, charge le VRAI script, laisse `process.exit` agir.
// ---------------------------------------------------------------------------
if (process.argv.includes('--enfant')) {
  const scenario = JSON.parse(process.argv[process.argv.indexOf('--enfant') + 1]);
  poserDecor(scenario.ressources, scenario.references);
  const garde = interdireLesEcritures();
  process.on('exit', () => {
    // Imprimé quoi qu'il arrive : c'est la grandeur qui sépare « s'est arrêté » de
    // « s'est arrêté sans rien laisser ».
    process.stdout.write(`\nECRITURES=${JSON.stringify(garde.ecritures)}\n`);
  });
  require(CHEMIN_SCRIPT);
  return;
}

// ---------------------------------------------------------------------------
// Rôle parent : les deux sens.
// ---------------------------------------------------------------------------
const ressource = (publicId, jours) => ({
  public_id: publicId,
  created_at: new Date(Date.now() - jours * 86400000).toISOString(),
  bytes: 123456,
});

const resultats = [];
function verifier(nom, condition, detail) {
  resultats.push({ nom, ok: Boolean(condition), detail });
  console.log(`${condition ? '✔' : '✘'} ${nom}${condition ? '' : `\n   ${detail}`}`);
}

console.log('── SENS 1 : une photo de section parmi les candidates ──────────────────────');
// Deux blocs référencés, une orpheline de blocs vieille de 30 jours (donc réellement
// supprimable), et UNE photo de section. Sans le garde, l'orpheline serait supprimée.
const avecSection = unPassage(
  [
    ressource('blocabrac/boulders/ref-1', 100),
    ressource('blocabrac/boulders/orpheline', 30),
    ressource('blocabrac/sections/spray-40-v2', 30),
  ],
  ['blocabrac/boulders/ref-1']
);
const ecrituresSens1 = (avecSection.sortie.match(/ECRITURES=(\[.*\])/) || [])[1];
verifier(
  'le script s’arrête en code non nul',
  avecSection.code === 1,
  `code obtenu : ${avecSection.code}\n${avecSection.sortie.slice(-600)}`
);
verifier(
  'le refus NOMME la ressource protégée',
  avecSection.sortie.includes('blocabrac/sections/spray-40-v2'),
  avecSection.sortie.slice(-600)
);
verifier(
  'le refus DIT ce qu’une suppression coûterait',
  /voies/i.test(avecSection.sortie) && /aucune suppression/i.test(avecSection.sortie),
  avecSection.sortie.slice(-600)
);
verifier(
  '🔴 AUCUNE écriture de fichier n’a eu lieu (ni journal, ni état)',
  ecrituresSens1 === '[]',
  `écritures observées : ${ecrituresSens1}`
);
verifier(
  '🔴 AUCUNE suppression n’a été demandée à Cloudinary',
  !/DELETE/.test(avecSection.sortie) && !avecSection.sortie.includes('Suppression réelle'),
  avecSection.sortie.slice(-600)
);
// ⚠️ Et la preuve que le danger existait : sans le garde, cette orpheline PARTAIT. On vérifie
// donc que le script l'avait bien identifiée comme candidate avant de refuser… ou plutôt
// qu'il n'a PAS eu le temps de l'identifier, le garde passant avant le calcul.
verifier(
  'le garde passe AVANT même le calcul des orphelines',
  !avecSection.sortie.includes('orpheline(s) détectée(s)'),
  avecSection.sortie.slice(-600)
);

console.log('\n── SENS 2 : le jeu réel, sans photo de section ─────────────────────────────');
// Même scénario, la photo de section en moins : le script doit aller jusqu'au bout de sa
// simulation, trouver l'orpheline, et ne rien supprimer (mode simulation par défaut).
const sansSection = unPassage(
  [ressource('blocabrac/boulders/ref-1', 100), ressource('blocabrac/boulders/orpheline', 30)],
  ['blocabrac/boulders/ref-1']
);
verifier(
  'le script va jusqu’à la fin et détecte l’orpheline',
  sansSection.sortie.includes('1 orpheline(s) détectée(s)'),
  sansSection.sortie.slice(-800)
);
verifier(
  'il reste en mode simulation : rien de supprimé',
  sansSection.sortie.includes('Mode simulation'),
  sansSection.sortie.slice(-800)
);
verifier(
  'et il n’a PAS refusé',
  !sansSection.sortie.includes('préfixe PROTÉGÉ'),
  sansSection.sortie.slice(-800)
);
// ⚠️ Au sens 2 le script ÉCRIT (writeState) : l'interdiction d'écrire le fait donc échouer en
// fin de course, et c'est attendu — ce qui compte est que l'écriture ait été TENTÉE sur
// `state.json`, c'est-à-dire que le script soit arrivé jusque-là.
const ecrituresSens2 = (sansSection.sortie.match(/ECRITURES=(\[.*\])/) || [])[1] || '[]';
// ⚠️ L'observable est « une écriture a été TENTÉE dans cleanup-state/ », pas « state.json a
// été écrit » : `writeState` commence par un `mkdirSync` du dossier, que l'interdiction
// refuse donc en premier. Assouplir l'interception pour atteindre le nom du fichier serait
// échanger une mesure exacte contre le risque d'écrire réellement l'état du cron.
verifier(
  'il atteint bien l’écriture d’état (preuve que le sens 1 s’arrêtait AVANT)',
  /cleanup-state/.test(ecrituresSens2),
  `écritures observées : ${ecrituresSens2}`
);

const echecs = resultats.filter((r) => !r.ok);
console.log(`\n${resultats.length - echecs.length}/${resultats.length} vérifications réussies.`);
if (echecs.length > 0) {
  console.error('ÉCHECS :');
  for (const e of echecs) console.error(`  ${e.nom} — ${e.detail}`);
  process.exit(1);
}
console.log('GARDE_PREFIXES_OK — exercé dans les deux sens, sur le vrai script.');
