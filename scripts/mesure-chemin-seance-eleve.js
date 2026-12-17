// POURQUOI UN ÉLÈVE NE VOIT PAS SA SÉANCE — lecture seule.
//
// Reproduit, document par document, la chaîne exacte que `ClientCourses.tsx` parcourt :
//   ① Groups where students array-contains uid
//   ② courses where groupId == <groupe> orderBy date desc   (requête composite : index requis)
//   ③ filtre client : Participants.includes(uid)
//   ④ getSessionStatus → scheduled / active / archived
// plus le préalable d'affichage du bouton « Mes cours » : users/{uid}.inscritAuxCours === true.
//
// Chaque étape imprime SA TAILLE avant toute interprétation (règle de méthode CLAUDE.md).
const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');

const CREDENTIALS_DIR = path.join(__dirname, '..', 'firestore-migration');
const app = initializeApp({ credential: cert(require(path.join(CREDENTIALS_DIR, 'serviceAccountKey.json'))) });
const db = getFirestore(app);

const d = (v) => {
  if (v === undefined) return 'ABSENT';
  if (v === null) return 'null';
  if (v instanceof Timestamp) return `Timestamp(${v.toDate().toISOString()})`;
  if (Array.isArray(v)) return `array[${v.length}] ${JSON.stringify(v)}`;
  if (typeof v === 'string') return `string "${v}"`;
  if (typeof v === 'object') return `object ${JSON.stringify(v).slice(0, 120)}`;
  return `${typeof v} ${String(v)}`;
};

const jourLocal = (v) => {
  if (v instanceof Timestamp) return v.toDate().toISOString().split('T')[0];
  if (typeof v === 'string') return new Date(v).toISOString().split('T')[0];
  return null;
};

(async () => {
  // ══ ① Groupes ══
  const groupes = await db.collection('Groups').get();
  console.log(`\n══ Groups : ${groupes.size} document(s) ══`);
  const parGroupe = new Map();
  groupes.docs.forEach((g) => {
    const x = g.data();
    parGroupe.set(g.id, x);
    console.log(`\n   ${g.id}`);
    console.log(`      name       : ${d(x.name)}`);
    console.log(`      moniteurId : ${d(x.moniteurId)}`);
    console.log(`      createdBy  : ${d(x.createdBy)}`);
    console.log(`      students   : ${d(x.students)}`);
    console.log(`      autres clés: ${Object.keys(x).join(', ')}`);
  });

  // ══ ② Séances ══
  const cours = await db.collection('courses').get();
  console.log(`\n\n══ courses : ${cours.size} document(s) ══`);
  cours.docs.forEach((c) => {
    const x = c.data();
    console.log(`\n   ${c.id}`);
    console.log(`      title/name   : ${d(x.title)} / ${d(x.name)}`);
    console.log(`      groupId      : ${d(x.groupId)}  → groupe connu ? ${parGroupe.has(x.groupId) ? 'OUI' : '🔴 NON'}`);
    console.log(`      createdBy    : ${d(x.createdBy)}`);
    console.log(`      date         : ${d(x.date)}  → jour UTC ${jourLocal(x.date)}`);
    console.log(`      activatedAt  : ${d(x.activatedAt)}`);
    console.log(`      archivedAt   : ${d(x.archivedAt)}`);
    console.log(`      Participants : ${d(x.Participants)}`);
    console.log(`      participants (minuscule) : ${d(x.participants)}`);
    console.log(`      optedOut     : ${d(x.optedOut)}`);
    console.log(`      exercises    : ${d(x.exercises)}`);
    console.log(`      miniCompetitions : ${d(x.miniCompetitions)}`);
    console.log(`      toutes les clés: ${Object.keys(x).join(', ')}`);
  });

  // ══ ③ LA REQUÊTE EXACTE DU CLIENT, groupe par groupe (index composite requis) ══
  console.log('\n\n══ LA REQUÊTE DU CLIENT : where(groupId==) + orderBy(date desc) ══');
  for (const [gid, g] of parGroupe) {
    try {
      const snap = await db.collection('courses').where('groupId', '==', gid).orderBy('date', 'desc').get();
      console.log(`   ✔️ groupe ${gid} (${g.name}) → ${snap.size} séance(s)`);
    } catch (e) {
      console.log(`   🔴 groupe ${gid} (${g.name}) → ÉCHEC : ${e.code || ''} ${e.message.split('\n')[0]}`);
    }
  }

  // ══ ④ Chaîne complète par élève ══
  console.log('\n\n══ CHAÎNE COMPLÈTE, ÉLÈVE PAR ÉLÈVE ══');
  const eleves = new Set();
  for (const g of parGroupe.values()) (g.students || []).forEach((u) => eleves.add(u));
  console.log(`   ${eleves.size} élève(s) distinct(s) dans les groupes\n`);

  for (const uid of eleves) {
    const u = await db.collection('users').doc(uid).get();
    const ud = u.exists ? u.data() : null;
    const nom = ud ? `${ud.first_name || ''} ${ud.last_name || ''}`.trim() || ud.email : '(document users ABSENT)';
    console.log(`   ── ${uid}  ${nom}`);
    if (!ud) { console.log('      🔴 aucun document users/{uid}'); continue; }
    console.log(`      inscritAuxCours : ${d(ud.inscritAuxCours)}  → bouton « Mes cours » ${ud.inscritAuxCours === true ? 'VISIBLE' : '🔴 MASQUÉ'}`);
    console.log(`      roles / role    : ${d(ud.roles)} / ${d(ud.role)}`);

    const sesGroupes = await db.collection('Groups').where('students', 'array-contains', uid).get();
    console.log(`      ① Groups array-contains → ${sesGroupes.size} groupe(s)`);
    for (const g of sesGroupes.docs) {
      let snap;
      try {
        snap = await db.collection('courses').where('groupId', '==', g.id).orderBy('date', 'desc').get();
      } catch (e) {
        console.log(`         🔴 ${g.id} : requête en échec (${e.code || e.message.split('\n')[0]})`);
        continue;
      }
      console.log(`         ② ${g.id} (${g.data().name}) → ${snap.size} séance(s)`);
      snap.docs.forEach((c) => {
        const x = c.data();
        const dansParticipants = (x.Participants || []).includes(uid);
        const jour = jourLocal(x.date);
        let statut = 'scheduled';
        if (x.archivedAt) statut = 'archived';
        else if (jour && new Date(`${jour}T00:00:00`) < new Date(new Date().toDateString()) ) statut = 'archived (auto, date passée)';
        else if (x.activatedAt) statut = 'active';
        console.log(`            ③ ${c.id} "${x.title || x.name}" (${jour}) → Participants ${dansParticipants ? 'OUI' : '🔴 NON'} / statut ${statut}`);
      });
    }
    console.log('');
  }

  console.log('(lecture seule : aucune écriture effectuée)');
  process.exit(0);
})().catch((e) => { console.error('ÉCHEC :', e); process.exit(1); });
