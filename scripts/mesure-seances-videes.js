// COMBIEN DE SÉANCES LE DÉFAUT ③ A-T-IL DÉJÀ VIDÉES — lecture seule.
//
// docs/plans/2026-12-17-CN-plan-seances-moniteur.md §2 : `CourseForm.tsx` en mode édition
// présélectionnait les exercices et mini-compétitions depuis des états React encore vides
// (fermeture capturée avant leur chargement), puis `handleSubmit` les réécrivait
// inconditionnellement. Toute modification d'une séance — ne serait-ce que son heure — lui
// retirait donc son contenu, SANS TRACE.
//
// ⚠️ CE DÉCOMPTE DOIT ÊTRE FAIT AVANT LE CORRECTIF : après, plus rien ne distinguera une
// séance VIDÉE d'une séance créée vide. C'est pour ça qu'il existe.
//
// Le critère du plan : `exercises: []` ET `miniCompetitions: []` ET une écriture postérieure
// à `createdAt`. Le script rapporte en plus ce qui EXPLIQUE innocemment cette écriture
// (activation ou archivage, qui écrivent `activatedAt`/`archivedAt` sans toucher au contenu) :
// sans cette colonne, un simple clic « Activer » ressemble trait pour trait à un vidage.
//
//   node scripts/mesure-seances-videes.js   → n'écrit jamais rien
const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');

const CREDENTIALS_DIR = path.join(__dirname, '..', 'firestore-migration');
const app = initializeApp({ credential: cert(require(path.join(CREDENTIALS_DIR, 'serviceAccountKey.json'))) });
const db = getFirestore(app);

const enDate = (v) => (v instanceof Timestamp ? v.toDate() : typeof v === 'string' ? new Date(v) : null);
const iso = (d) => (d ? d.toISOString() : '—');

(async () => {
  const snap = await db.collection('courses').get();
  console.log(`\n══ courses : ${snap.size} document(s) examiné(s) ══\n`);

  const videes = [];
  const videesExpliquees = [];
  const avecContenu = [];
  const videesJamaisTouchees = [];

  snap.docs.forEach((d) => {
    const x = d.data();
    const sansContenu = (x.exercises || []).length === 0 && (x.miniCompetitions || []).length === 0;
    const cree = enDate(x.createdAt) || d.createTime.toDate();
    const modifie = d.updateTime.toDate();
    // 1 s de tolérance : `addDoc` pose `createdAt` côté client, l'écriture serveur suit.
    const ecritureApres = modifie.getTime() - cree.getTime() > 1000;

    const explications = [];
    const act = enDate(x.activatedAt);
    const arc = enDate(x.archivedAt);
    if (act) explications.push(`activatedAt ${iso(act)}`);
    if (arc) explications.push(`archivedAt ${iso(arc)}`);

    const ligne = {
      id: d.id, titre: x.title || x.name || '(sans titre)',
      cree: iso(cree), modifie: iso(modifie), explications,
      exercices: (x.exercises || []).length, minis: (x.miniCompetitions || []).length,
    };

    if (!sansContenu) avecContenu.push(ligne);
    else if (!ecritureApres) videesJamaisTouchees.push(ligne);
    else if (explications.length > 0) videesExpliquees.push(ligne);
    else videes.push(ligne);
  });

  const imprimer = (titre, liste) => {
    console.log(`── ${titre} : ${liste.length}`);
    liste.forEach((l) => {
      console.log(`   ${l.id}  « ${l.titre} »`);
      console.log(`      contenu : ${l.exercices} exercice(s), ${l.minis} mini-compétition(s)`);
      console.log(`      créée   : ${l.cree}`);
      console.log(`      modifiée: ${l.modifie}${l.explications.length ? `   (expliqué par : ${l.explications.join(' / ')})` : ''}`);
    });
    console.log('');
  };

  imprimer('SÉANCES À RECONSTITUER À LA MAIN — vides, modifiées, et rien ne l\'explique', videes);
  imprimer('Vides et modifiées, mais l\'écriture s\'explique (activation/archivage)', videesExpliquees);
  imprimer('Vides et jamais modifiées — créées vides, rien à reconstituer', videesJamaisTouchees);
  imprimer('Portant encore du contenu', avecContenu);

  console.log('══ VERDICT ══');
  console.log(`   ${videes.length} séance(s) à reconstituer avec certitude.`);
  console.log(`   ${videesExpliquees.length} séance(s) douteuse(s) : vides après une écriture qu'une activation`);
  console.log('      ou un archivage suffit à expliquer — à vérifier une par une avec le moniteur.');
  console.log('\n(lecture seule : aucune écriture effectuée)');
  process.exit(0);
})().catch((e) => { console.error('ÉCHEC :', e); process.exit(1); });
