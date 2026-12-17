// Script Playwright du chantier « séances moniteur » —
// docs/plans/2026-12-17-CN-plan-seances-moniteur.md §6 (les cinq vérifications attendues).
// Contre l'app + les émulateurs locaux, jamais la production.
// Prérequis : seed-seances-moniteur.mjs, puis un serveur de dev sur BASE_URL.
//
// ⚠️ Chaque pas affirme d'abord une TAILLE, avant d'interpréter ce qu'il lit : sans ça, un
// écran qui rend autre chose que ce qu'on croit satisfait l'assertion par accident.
import { chromium } from 'playwright';
import admin from 'firebase-admin';
import { assertNoOrphanLabels } from './assertNoOrphanLabels.mjs';

process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
admin.initializeApp({ projectId: 'blocabrac' });
const adminDb = admin.firestore();

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const PASSWORD = 'TestPassword123!';
const MONITEUR_EMAIL = 'moniteur.seances.test@blocabrac.test';
const PRESENT_EMAIL = 'present.seances.test@blocabrac.test';
const MINI = 'Mini-compét Séances E2E';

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

async function gotoAndWait(page, path, headingName) {
  await page.goto(`${BASE_URL}${path}`);
  await page.getByRole('heading', { name: headingName }).waitFor({ timeout: 15000 });
}

async function main() {
  const browser = await chromium.launch();
  const moniteur = await (await browser.newContext()).newPage();
  const present = await (await browser.newContext()).newPage();

  await step('Connexions', async () => {
    await login(moniteur, MONITEUR_EMAIL);
    await login(present, PRESENT_EMAIL);
  });

  // ═══ ⑤ — une séance PROGRAMMÉE montre son contenu, en lecture seule ═══
  await step('⑤ Séance programmée : le contenu est visible, les validations sont fermées', async () => {
    await present.goto(`${BASE_URL}/client/courses/session/seance-programmee`);
    await present.getByRole('heading', { name: /Séance programmée E2E/ }).waitFor({ timeout: 15000 });
    await present.waitForTimeout(1500);
    const texte = (await present.locator('body').innerText()).replace(/\s+/g, ' ');

    // La TAILLE d'abord : un compteur non nul doit s'accompagner d'un corps non vide.
    assert(texte.includes('Mini-compétitions: 1'), 'le compteur de mini-compétitions manque');
    assert(texte.includes(MINI), `la mini-compétition « ${MINI} » n'est pas rendue sous son compteur`);
    assert(texte.includes('Bloc n°11'), 'les blocs de la mini-compétition ne sont pas rendus');
    assert(texte.includes('Exercice de séance E2E'), "l'exercice n'est pas rendu sous son compteur");

    // Et la garde de validation, elle, tient toujours.
    const boutonsReussi = await present.getByRole('button', { name: '✅ Réussi' }).count();
    assert(boutonsReussi === 0, `une séance programmée offre ${boutonsReussi} bouton(s) « Réussi » — elle ne doit en offrir aucun`);
    assert(
      texte.includes('Les validations s’ouvriront dès que la monitrice aura activé la séance'),
      "le bandeau expliquant l'attente est absent",
    );
    await assertNoOrphanLabels(present, 'séance programmée (élève)');
  });

  // ═══ ③ — modifier une séance ne doit plus lui retirer son contenu ═══
  await step('③ Le formulaire d’édition présélectionne bien le contenu attaché', async () => {
    await gotoAndWait(moniteur, '/moniteur/courses/edit/seance-a-modifier', 'Modifier la séance');
    await moniteur.waitForTimeout(1500);
    const chips = await moniteur.locator('.MuiAutocomplete-root .MuiChip-label').allTextContents();
    assert(chips.length === 2, `2 éléments attachés attendus dans les champs, ${chips.length} affiché(s) : ${JSON.stringify(chips)}`);
    assert(chips.some((c) => c.includes('Exercice de séance E2E')), `l'exercice n'est pas présélectionné : ${JSON.stringify(chips)}`);
    assert(chips.some((c) => c.includes(MINI)), `la mini-compétition n'est pas présélectionnée : ${JSON.stringify(chips)}`);
    await assertNoOrphanLabels(moniteur, 'formulaire de séance (édition)');
  });

  await step('③ Changer SEULEMENT l’heure laisse le contenu intact en base', async () => {
    await moniteur.locator('input[type="time"]').fill('19:30');
    await moniteur.getByRole('button', { name: 'Mettre à jour' }).click();
    await moniteur.waitForURL((u) => u.pathname === '/moniteur/courses', { timeout: 15000 });
    await moniteur.waitForTimeout(1000);

    // ⚠️ On lit la BASE, pas l'écran : c'est la donnée qui était détruite.
    const apres = (await adminDb.collection('courses').doc('seance-a-modifier').get()).data();
    assert(apres.time === '19:30', `l'heure n'a pas été enregistrée : ${apres.time}`);
    assert((apres.exercises || []).length === 1, `exercices perdus : ${JSON.stringify(apres.exercises)}`);
    assert((apres.miniCompetitions || []).length === 1, `mini-compétitions perdues : ${JSON.stringify(apres.miniCompetitions)}`);
  });

  // ═══ ② — une séance sans contenu demande confirmation ═══
  const titreVide = `Séance vide E2E ${Date.now()}`;
  await step('② Enregistrer une séance sans contenu demande une confirmation', async () => {
    await gotoAndWait(moniteur, '/moniteur/courses/new', 'Nouvelle séance');
    await moniteur.locator('input[name="title"]').fill(titreVide);
    await moniteur.getByRole('button', { name: 'Créer' }).click();
    await moniteur.getByRole('heading', { name: 'Séance sans contenu' }).waitFor({ timeout: 5000 });
    const dialogue = (await moniteur.locator('.MuiDialog-root').innerText()).replace(/\s+/g, ' ');
    assert(dialogue.includes('Les élèves n’y trouveront rien'), `le dialogue n'annonce pas la conséquence : ${dialogue}`);

    // « Revenir au formulaire » n'enregistre rien : le garde est bien une confirmation, pas un délai.
    await moniteur.getByRole('button', { name: 'Revenir au formulaire' }).click();
    await moniteur.waitForTimeout(500);
    const avant = await adminDb.collection('courses').where('title', '==', titreVide).get();
    assert(avant.size === 0, `la séance a été créée malgré l'annulation (${avant.size} document)`);
  });

  await step('② « Enregistrer quand même » crée bien la séance (ce n’est pas une interdiction)', async () => {
    await moniteur.getByRole('button', { name: 'Créer' }).click();
    await moniteur.getByRole('button', { name: 'Enregistrer quand même' }).click();
    await moniteur.waitForURL((u) => u.pathname === '/moniteur/courses', { timeout: 15000 });
    const apres = await adminDb.collection('courses').where('title', '==', titreVide).get();
    assert(apres.size === 1, `1 séance attendue après confirmation, ${apres.size} trouvée(s)`);
    assert((apres.docs[0].data().exercises || []).length === 0, 'la séance confirmée ne devrait porter aucun exercice');
  });

  await step('② Une séance AVEC contenu ne déclenche aucune confirmation', async () => {
    const titrePlein = `Séance pleine E2E ${Date.now()}`;
    await gotoAndWait(moniteur, '/moniteur/courses/new', 'Nouvelle séance');
    await moniteur.locator('input[name="title"]').fill(titrePlein);
    await moniteur.getByPlaceholder('Sélectionnez les mini-compétitions pour cette séance').click();
    await moniteur.getByText(MINI, { exact: false }).first().click();
    await moniteur.keyboard.press('Escape');
    await moniteur.getByRole('button', { name: 'Créer' }).click();
    await moniteur.waitForURL((u) => u.pathname === '/moniteur/courses', { timeout: 15000 });
    const cree = await adminDb.collection('courses').where('title', '==', titrePlein).get();
    assert(cree.size === 1, `1 séance attendue, ${cree.size} trouvée(s)`);
    assert((cree.docs[0].data().miniCompetitions || []).length === 1, 'la mini-compétition choisie n’a pas été enregistrée');
  });

  await browser.close();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} étapes réussies`);
  if (failed.length > 0) {
    failed.forEach((f) => console.error(`  ✘ [${f.n}] ${f.name} : ${f.error}`));
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => { console.error('ÉCHEC GLOBAL :', err); process.exit(1); });
