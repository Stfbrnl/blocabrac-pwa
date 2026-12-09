// Script Playwright ponctuel : flux « Voies des grimpeurs »
// (docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md). Contre l'app + les
// émulateurs locaux, jamais la production. Prérequis : test/seed-voies-clients.mjs.
//
// 🔴 CE QUE SEUL UN NAVIGATEUR PEUT MONTRER, et pourquoi cet e2e existe malgré 92 tests
// unitaires et 32 tests de règles sur le même chantier :
//   ① LA CLAUSE PORTANTE DU §1 MESURÉE COMME UN EFFET. Le contrat de sources prouve qu'aucun
//      écran ne MENTIONNE `classement_profiles` ; seul un parcours réel prouve qu'une
//      validation de voie n'en écrit RIEN. On relit donc le document AVANT et APRÈS, côté
//      serveur. « Affirmer l'effet, jamais "ça n'a pas planté". »
//   ② LA PÉREMPTION. Reprendre la photo d'une section est une écriture sur app_config ; que la
//      voie disparaisse de la liste et reste dans « Mes voies » est une conséquence de LECTURE,
//      que seule l'application rendue produit.
//   ③ LE DOM RENDU TRANCHE (hiérarchie des preuves) : les trois écrans sont neufs, le dépôt n'a
//      aucun harnais React, et `assertNoOrphanLabels` ne lit que du DOM rendu.
import { chromium } from 'playwright';
import admin from 'firebase-admin';
import { assertNoOrphanLabels } from './assertNoOrphanLabels.mjs';
import zlib from 'node:zlib';

process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
admin.initializeApp({ projectId: 'blocabrac' });
const adminDb = admin.firestore();

const BASE_URL = 'http://localhost:5174';
const PASSWORD = 'TestPassword123!';
const SEED = JSON.parse(process.env.SEED_VOIES ?? '{}');

// ⚠️ AUCUN APPEL À CLOUDINARY DEPUIS UN TEST : les photos de section sont servies par une
// image PNG fabriquée ici et interceptée au vol. Un e2e qui dépendrait du prestataire
// mesurerait sa disponibilité en plus du code — et un échec de réseau se lirait comme un
// défaut de l'application.
function pngUni(largeur, hauteur) {
  const bloc = (type, data) => {
    const taille = Buffer.alloc(4);
    taille.writeUInt32BE(data.length);
    const corps = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(corps) >>> 0);
    return Buffer.concat([taille, corps, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largeur, 0);
  ihdr.writeUInt32BE(hauteur, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RVB
  const lignes = [];
  for (let y = 0; y < hauteur; y += 1) {
    const ligne = Buffer.alloc(1 + largeur * 3);
    for (let x = 0; x < largeur; x += 1) {
      ligne[1 + x * 3] = 60 + ((x + y) % 40);
      ligne[2 + x * 3] = 70 + ((x * 2 + y) % 40);
      ligne[3 + x * 3] = 80 + ((x + y * 3) % 40);
    }
    lignes.push(ligne);
  }
  const idat = zlib.deflateSync(Buffer.concat(lignes));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloc('IHDR', ihdr), bloc('IDAT', idat), bloc('IEND', Buffer.alloc(0)),
  ]);
}

const TABLE_CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) c = TABLE_CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return c ^ -1;
}
const PHOTO_LOCALE = pngUni(400, 300);

let stepNum = 0;
const results = [];

async function step(name, fn) {
  stepNum += 1;
  try {
    await fn();
    results.push({ n: stepNum, name, ok: true });
    console.log(`✔ [${stepNum}] ${name}`);
  } catch (err) {
    results.push({ n: stepNum, name, ok: false, error: err.message });
    console.error(`✘ [${stepNum}] ${name}\n   ${err.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function login(page, email) {
  await page.goto(`${BASE_URL}/login`);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForURL((url) => url.pathname === '/', { timeout: 15000 });
}

async function main() {
  assert(SEED.clientUid, 'SEED_VOIES manquant : lancer seed-voies-clients.mjs et passer sa sortie.');

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 420, height: 900 } });
  const page = await context.newPage();
  const erreursConsole = [];
  const journalNavigateur = [];
  page.on('pageerror', (e) => erreursConsole.push(String(e)));
  // La console est capturée à part : une erreur journalisée par l'application (un refus de
  // règle attrapé par un `catch`) n'est PAS une exception de page, et resterait invisible.
  page.on('console', (m) => {
    if (m.type() === 'error') journalNavigateur.push(m.text());
  });
  await context.route('**res.cloudinary.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PHOTO_LOCALE })
  );

  // ===== CLIENT =====
  await step('le client se connecte et ouvre « Voies des grimpeurs »', async () => {
    await login(page, SEED.clientEmail);
    await page.goto(`${BASE_URL}/client/voies`);
    await page.getByRole('heading', { name: 'Voies des grimpeurs' }).waitFor({ timeout: 15000 });
  });

  await step("l'écran annonce qu'une voie ne rapporte aucun point", async () => {
    const texte = await page.locator('body').innerText();
    assert(/aucun point/i.test(texte), 'La règle du jeu « aucun point » doit être écrite à l’écran.');
  });

  await step('aucun libellé orphelin sur la liste des voies', async () => {
    await assertNoOrphanLabels(page, '/client/voies');
  });

  // ⚠️ Affirmer la TAILLE avant le contenu : sans cela, « le mur normal n'est pas proposé »
  // serait vrai aussi d'une liste vide, donc d'un écran cassé.
  await step('seuls les murs à voies ouvertes sont proposés, et ils le sont TOUS', async () => {
    const boutons = page.locator('button', { hasText: SEED.murPan });
    assert((await boutons.count()) >= 1, `Le mur « ${SEED.murPan} » doit être proposé.`);
    const texte = await page.locator('body').innerText();
    assert(texte.includes(SEED.murTrois), `Le mur « ${SEED.murTrois} » doit être proposé.`);
    // 🔴 LA CLAUSE DU CHANTIER : un mur qui porte encore des blocs actifs est proposé au
    // traçage comme les autres. C'est le cas que l'ancien modèle rendait impossible.
    assert(texte.includes(SEED.murMixte),
      `Le mur « ${SEED.murMixte} » a ses voies ouvertes ET des blocs : il doit être proposé.`);
    assert(!texte.includes(SEED.murNormal),
      `Le mur « ${SEED.murNormal} », voies fermées, ne doit PAS être proposé.`);
  });

  await step('le mur de pan montre la voie vivante et cache la voie périmée', async () => {
    await page.getByRole('button', { name: new RegExp(SEED.murPan) }).first().click();
    await page.getByRole('heading', { name: SEED.murPan }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(1500);
    const texte = await page.locator('body').innerText();
    assert(texte.includes('La diagonale de Léa'), 'La voie vivante doit apparaître dans la liste.');
    // La voie périmée n'est pas dans la LISTE DU MUR, mais elle est dans « Mes voies » —
    // les deux assertions ensemble, sinon la première passerait sur un écran vide.
    const sections = texte.split('Mes voies');
    assert(sections.length === 2, '« Mes voies » doit être rendu une fois exactement.');
    assert(!sections[0].includes('avant la reprise'), 'La voie périmée ne doit pas être dans la liste du mur.');
    assert(sections[1].includes('avant la reprise'), 'La voie périmée doit rester dans « Mes voies ».');
    assert(sections[1].includes('mur remis à zéro'), '« Mes voies » doit DIRE pourquoi la voie ne s’affiche plus.');
  });

  // 🔴 LA CLAUSE DU §1, MESURÉE : on relit le classement avant et après.
  let avant = null;
  await step('relevé du classement du grimpeur AVANT toute validation de voie', async () => {
    const snap = await adminDb.collection('classement_profiles').doc(SEED.clientUid).get();
    avant = snap.exists ? JSON.stringify(snap.data()) : '«absent»';
    console.log(`   classement_profiles avant : ${avant.slice(0, 120)}`);
  });

  await step('le client enregistre son ascension avec sa propre cotation', async () => {
    await page.getByText('La diagonale de Léa').first().click();
    await page.getByRole('heading', { name: 'Mon ascension' }).waitFor({ timeout: 10000 });
    // ⚠️ ATTENDRE LA DONNÉE, pas le titre : les ascensions sont lues à l'ouverture de la
    // fiche (§5), donc le dialogue existe avant qu'elles arrivent. Lire `innerText` tout de
    // suite mesurait la vitesse du réseau, pas la présence du consensus.
    await page.locator('[role="dialog"]').getByText(/avis\s*:/).waitFor({ timeout: 10000 });
    // La double cotation est affichée, étiquetée, sans moyenne ni arbitrage.
    const dialogue = await page.locator('[role="dialog"]').innerText();
    assert(/proposée par/i.test(dialogue), 'La cotation du traceur doit être étiquetée comme telle.');
    assert(/2 avis/.test(dialogue), `Le consensus doit annoncer SON DÉNOMINATEUR (2 avis semés), lu : ${dialogue.slice(0, 300)}`);
    assert(!/moyenne/i.test(dialogue), 'Aucune moyenne des deux cotations ne doit être affichée.');

    // ⚠️ AUCUN NOMBRE D'ESSAIS PAR DÉFAUT, et le refus doit se VOIR : même doctrine que la
    // fiche d'un bloc du jour. Un enregistrement « réussi » sans essais est refusé AVEC un
    // message — un refus muet est indiscernable d'une panne.
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await page.waitForTimeout(1000);
    assert(await page.locator('[role="dialog"]').isVisible(),
      'Sans nombre d’essais, la fiche doit rester ouverte.');
    const refusAscension = await page.locator('body').innerText();
    assert(/combien d’essais|combien d'essais/i.test(refusAscension),
      `Le refus doit DIRE ce qui manque, lu : ${refusAscension.slice(0, 300)}`);

    await page.getByLabel("Nombre d'essais").click();
    await page.getByRole('option', { name: '2', exact: true }).first().click();
    await page.getByLabel('Ma cotation (facultatif)').click();
    await page.getByRole('option', { name: /Violet/i }).first().click();
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await page.waitForTimeout(2500);
  });

  await step("l'ascension est écrite, sans AUCUN champ de points", async () => {
    const id = `${SEED.clientUid}_${SEED.voieVivanteId}`;
    const snap = await adminDb.collection('client_route_ascents').doc(id).get();
    assert(snap.exists, `Le document ${id} doit exister côté serveur.`);
    const data = snap.data();
    assert(data.user_id === SEED.clientUid, 'user_id doit être celui du grimpeur.');
    assert(data.route_id === SEED.voieVivanteId, 'route_id doit être celui de la voie.');
    assert(data.success === true, 'La réussite doit être écrite.');
    assert(data.attempts === 2, `Les essais choisis doivent être écrits tels quels, lus : ${data.attempts}`);
    assert(data.proposed_grade === 'violet', `La cotation choisie doit être écrite, lue : ${data.proposed_grade}`);
    const interdits = Object.keys(data).filter((k) => /point|score|colorCount|badge|season/i.test(k));
    assert(interdits.length === 0, `Aucun champ de points attendu, trouvés : ${interdits.join(', ')}`);
  });

  await step('🔴 le classement du grimpeur n’a PAS bougé (clause §1)', async () => {
    const snap = await adminDb.collection('classement_profiles').doc(SEED.clientUid).get();
    const apres = snap.exists ? JSON.stringify(snap.data()) : '«absent»';
    assert(apres === avant, `classement_profiles a changé : avant ${avant} / après ${apres}`);
    const badges = await adminDb.collection('client_badges')
      .where('userId', '==', SEED.clientUid).get();
    assert(badges.empty, `Aucun badge ne doit avoir été décerné, ${badges.size} trouvé(s).`);
    const resultats = await adminDb.collection('client_boulder_results')
      .where('user_id', '==', SEED.clientUid).get();
    assert(resultats.empty, `Aucun résultat de bloc ne doit avoir été écrit, ${resultats.size} trouvé(s).`);
  });

  // ===== TRACER UNE VOIE =====
  await step('le client trace une voie et elle est enregistrée dans l’ordre marqué', async () => {
    await page.goto(`${BASE_URL}/client/voies/nouvelle?mur=${encodeURIComponent(SEED.murPan)}`);
    await page.getByRole('heading', { name: 'Tracer ma voie' }).waitFor({ timeout: 15000 });
    await assertNoOrphanLabels(page, '/client/voies/nouvelle');

    const canvas = page.locator('canvas').first();
    await canvas.waitFor({ timeout: 15000 });
    const boite = await canvas.boundingBox();
    assert(boite !== null && boite.width > 10, 'Le canevas de marquage doit être rendu et dimensionné.');

    const marquer = async (libelle, points) => {
      await page.getByRole('button', { name: libelle, exact: true }).click();
      for (const [fx, fy] of points) {
        await page.mouse.click(boite.x + boite.width * fx, boite.y + boite.height * fy);
        await page.waitForTimeout(120);
      }
    };
    await marquer('Départ', [[0.15, 0.85]]);
    // Trois prises dans un ORDRE précis, que le document doit restituer tel quel.
    await marquer('Prises', [[0.3, 0.7], [0.5, 0.5], [0.7, 0.3]]);
    await marquer('Arrivée', [[0.85, 0.15]]);

    const compteur = await page.locator('body').innerText();
    assert(/1 départ · 3 prises · 1 arrivée/.test(compteur), `Le compteur doit annoncer 1/3/1, lu : ${compteur.match(/\d+ départ[^\n]*/)}`);

    await page.getByLabel('Nom de la voie').fill('Voie de test e2e');

    // ⚠️ AUCUNE COTATION PAR DÉFAUT, et le refus doit se VOIR : même doctrine que le nombre
    // d'essais d'un bloc. Un enregistrement sans cotation doit être refusé AVEC un message —
    // un refus muet est indiscernable d'une panne, et c'est sous cette forme que les défauts
    // de ce dépôt ont été rapportés.
    await page.getByRole('button', { name: 'Enregistrer ma voie' }).click();
    await page.waitForTimeout(1200);
    assert(page.url().includes('/nouvelle'), 'Sans cotation, l’enregistrement doit être refusé.');
    const refus = await page.locator('body').innerText();
    assert(/cotation/i.test(refus), `Le refus doit DIRE ce qui manque, lu : ${refus.slice(0, 300)}`);

    await page.getByLabel('Cotation que je propose').click();
    await page.getByRole('option', { name: /Rouge/i }).first().click();
    await page.getByRole('button', { name: 'Enregistrer ma voie' }).click();
    await page.waitForURL((url) => url.pathname === '/client/voies', { timeout: 15000 });

    const snap = await adminDb.collection('client_routes')
      .where('created_by', '==', SEED.clientUid)
      .where('name', '==', 'Voie de test e2e')
      .get();
    assert(snap.size === 1, `Une seule voie attendue, ${snap.size} trouvée(s).`);
    const voie = snap.docs[0].data();
    assert(voie.pans.length === 1, `Un seul pan attendu, ${voie.pans.length}.`);
    const pan = voie.pans[0];
    assert(pan.photo_public_id === SEED.photoSpray,
      `L'ancre doit être la photo COURANTE de la section : ${pan.photo_public_id} ≠ ${SEED.photoSpray}`);
    assert(pan.start_holds.length === 1 && pan.end_holds.length === 1 && pan.holds.length === 3,
      `Comptes attendus 1/3/1, lus ${pan.start_holds.length}/${pan.holds.length}/${pan.end_holds.length}.`);
    // 🔴 L'ORDRE EST LA DONNÉE : x croissant, y décroissant, comme marqué.
    const xs = pan.holds.map((h) => h.x);
    assert(xs[0] < xs[1] && xs[1] < xs[2], `Les prises doivent garder l'ordre du marquage, lu : ${JSON.stringify(xs)}`);
    assert(pan.holds.every((h) => h.x >= 0 && h.x <= 1 && h.y >= 0 && h.y <= 1),
      'Toutes les coordonnées doivent être relatives, dans [0,1].');
    assert(voie.is_active === true && voie.course_only === false, 'Les deux drapeaux doivent être posés explicitement.');
    assert(voie.proposed_grade === 'rouge', `La cotation choisie doit être écrite telle quelle, lue : ${voie.proposed_grade}`);
    // ⚠️ `?? null` partout, jamais `undefined` (Firestore lève) ni chaîne vide (qui prétend
    // porter une valeur et empêche le repli de jouer).
    assert(voie.movement_note === null, `Une note vide s'écrit null, lue : ${JSON.stringify(voie.movement_note)}`);
  });

  // ===== PÉREMPTION =====
  await step('reprendre la photo de la section retire la voie de la liste, sans la supprimer', async () => {
    await adminDb.collection('app_config').doc('murs').set({
      walls: { [SEED.murPan]: { sections: [{ position: 'centre', photo_public_id: 'blocabrac/sections/spray-40-v2', photo_updated_at: new Date().toISOString() }] } },
    }, { merge: true });
    await page.goto(`${BASE_URL}/client/voies?mur=${encodeURIComponent(SEED.murPan)}`);
    await page.getByRole('heading', { name: 'Voies des grimpeurs' }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(2500);
    const texte = await page.locator('body').innerText();
    const parts = texte.split('Mes voies');
    assert(parts.length === 2, '« Mes voies » doit être rendu une fois exactement.');
    assert(!parts[0].includes('La diagonale de Léa'), 'La voie ancrée à l’ancienne photo ne doit plus s’afficher.');
    assert(!parts[0].includes('Voie de test e2e'), 'La voie tracée à l’instant doit périr avec la même photo.');
    assert(parts[1].includes('La diagonale de Léa'), 'Elle doit rester dans « Mes voies ».');
    // Et elle existe toujours côté serveur : rien n'a été supprimé.
    const encore = await adminDb.collection('client_routes').doc(SEED.voieVivanteId).get();
    assert(encore.exists, 'La voie périmée ne doit JAMAIS être supprimée.');
    assert(encore.data().is_active !== false, 'Périmer n’est pas retirer : is_active ne doit pas avoir changé.');
  });

  // ═══════════════════════════════════════════════════════════════════════════════════════
  // 🔴 LES TROIS CAS DU §4 SUR L'ÉCRAN DES BLOCS DU JOUR, où la présentation se décide.
  //
  // Un mode STOCKÉ et une présentation DÉRIVÉE donnent le même résultat sur le 40° et sur la
  // Dalle. Le mur mixte est le seul qui les sépare : avec un mode stocké, il renverrait vers
  // les voies en cachant ses deux blocs vivants.
  // ═══════════════════════════════════════════════════════════════════════════════════════
  await step('🔴 un mur à voies ouvertes QUI PORTE DES BLOCS ouvre ses blocs, voies offertes à côté', async () => {
    await page.goto(`${BASE_URL}/client/daily`);
    // ⚠️ Nommer la TAILLE avant d'affirmer sur l'ensemble : si le mur n'était pas là, un
    // `first()` sur une liste vide échouerait sur un timeout illisible.
    const bouton = page.getByRole('button', { name: new RegExp(SEED.murMixte) });
    await bouton.first().waitFor({ timeout: 15000 });
    assert((await bouton.count()) >= 1, `Le mur « ${SEED.murMixte} » doit figurer sur l'écran des blocs.`);
    await bouton.first().click();

    // ① Il ouvre bien la LISTE DES BLOCS, et non l'écran des voies.
    await page.getByText(`Blocs sur le mur : ${SEED.murMixte}`).waitFor({ timeout: 10000 });
    assert(new URL(page.url()).pathname.includes('/client/daily'),
      `Le mur mixte ne doit PAS rediriger vers les voies : ${page.url()}`);

    // ② Ses deux blocs sont visibles — c'est la donnée qu'un mode stocké aurait cachée.
    const corps = await page.locator('body').innerText();
    assert(!/Aucun bloc disponible sur ce mur/.test(corps),
      `Les blocs du mur mixte doivent être affichés, lu : ${corps.slice(0, 400)}`);

    // ③ Et les voies sont offertes À CÔTÉ : l'autre moitié du cas Güllich.
    const lien = page.getByRole('button', { name: /Voir les voies tracées par les grimpeurs/ });
    assert((await lien.count()) === 1,
      `Le mur mixte doit offrir ses voies à côté de ses blocs (trouvé ${await lien.count()} bouton).`);
    await lien.first().click();
    await page.waitForURL((url) => url.pathname === '/client/voies', { timeout: 10000 });
    assert(new URL(page.url()).searchParams.get('mur') === SEED.murMixte,
      `Le lien doit mener aux voies DE CE MUR : ${page.url()}`);
  });

  await step("un mur à voies ouvertes SANS aucun bloc renvoie bien aux voies", async () => {
    await page.goto(`${BASE_URL}/client/daily`);
    const bouton = page.getByRole('button', { name: new RegExp(SEED.murPan) });
    await bouton.first().waitFor({ timeout: 15000 });
    await bouton.first().click();
    await page.waitForURL((url) => url.pathname === '/client/voies', { timeout: 10000 });
    assert(new URL(page.url()).searchParams.get('mur') === SEED.murPan,
      `Le mur sans bloc doit mener à SES voies : ${page.url()}`);
  });

  await step("⚠️ un mur à voies FERMÉES se comporte exactement comme avant (clause d'absence)", async () => {
    // C'est l'état de six murs sur sept, et la garantie du « sans rien casser » : le mur
    // normal porte un bloc actif, il doit ouvrir sa liste et n'offrir AUCUN lien vers les voies.
    await page.goto(`${BASE_URL}/client/daily`);
    const bouton = page.getByRole('button', { name: new RegExp(SEED.murNormal) });
    await bouton.first().waitFor({ timeout: 15000 });
    await bouton.first().click();
    await page.getByText(`Blocs sur le mur : ${SEED.murNormal}`).waitFor({ timeout: 10000 });
    const lien = page.getByRole('button', { name: /Voir les voies tracées par les grimpeurs/ });
    assert((await lien.count()) === 0,
      "Un mur à voies fermées ne doit offrir AUCUN lien vers les voies.");
  });

  // ===== OUVREUR =====
  await step("l'ouvreur ouvre « Murs et photos de référence »", async () => {
    await page.goto(`${BASE_URL}/logout`).catch(() => {});
    await context.clearCookies();
    const page2 = await context.newPage();
    await login(page2, SEED.ouvreurEmail);
    await page2.goto(`${BASE_URL}/ouvreur/murs`);
    await page2.getByRole('heading', { name: 'Murs et photos de référence' }).waitFor({ timeout: 15000 });
    await assertNoOrphanLabels(page2, '/ouvreur/murs');
    const texte = await page2.locator('body').innerText();
    // ⚠️ L'écran doit annoncer son DÉNOMINATEUR **et sa PORTÉE** : « 4 sur 5 » ne veut rien
    // dire sans « tous murs confondus » — 5 sections déclarées au total par le seed (1 au
    // Dévers 40°, 1 au Güllich, 3 au Réta Adultes), dont 4 photographiées.
    assert(/4 section\(s\) photographiée\(s\) sur 5 déclarée\(s\), tous murs confondus/.test(texte),
      `L'écran doit annoncer son dénominateur ET sa portée (4 sur 5, tous murs confondus), lu : ${texte.slice(0, 500)}`);
    // Et il doit DIRE pourquoi la troisième section du Réta ne permet pas encore de tracer
    // (§3 : jamais un bouton inerte, toujours la raison).
    assert(/pas encore de photo/i.test(texte), 'La section sans photo doit être nommée comme telle.');
    await page2.close();
  });

  // ⚠️ « Un échec journalisé n'est pas un échec signalé » : on IMPRIME le journal du
  // navigateur, sinon un refus de règle se lirait comme un simple document manquant, sans
  // jamais dire pourquoi.
  if (journalNavigateur.length > 0) {
    console.log(`   journal navigateur (${journalNavigateur.length}) :`);
    for (const l of journalNavigateur) console.log(`     ${l}`);
  }

  await step('aucune erreur JavaScript pendant tout le parcours', async () => {
    assert(erreursConsole.length === 0, `Erreurs : ${erreursConsole.join(' | ')}`);
  });

  await browser.close();

  const echecs = results.filter((r) => !r.ok);
  console.log(`\n${results.length - echecs.length}/${results.length} pas réussis.`);
  if (echecs.length > 0) {
    console.error('ÉCHECS :');
    for (const e of echecs) console.error(`  [${e.n}] ${e.name} — ${e.error}`);
    process.exit(1);
  }
  console.log('E2E_VOIES_OK');
}

main().catch((err) => {
  console.error('E2E_FAILED', err);
  process.exit(1);
});
