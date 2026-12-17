// Seed (émulateurs locaux uniquement) du chantier « séances moniteur » —
// docs/plans/2026-12-17-CN-plan-seances-moniteur.md.
//
// ⚠️ CE QUE CE JEU DE DONNÉES DOIT POUVOIR EXPRIMER, et que les seeds existants ne pouvaient
// pas : le groupe CHANGE entre la création de la séance et le regard du grimpeur. Aucun seed du
// dépôt ne faisait bouger un effectif — c'est précisément pourquoi le défaut ① a vécu six mois
// sous une suite verte. Quatre élèves, chacun pour une question à laquelle un seul ne répond pas :
//
//   present                → était là à la création      (le témoin : rien ne doit changer pour lui)
//   ajouteAvantActivation  → ajouté après la création    (visibilité, puis entrée au registre)
//   ajouteApresActivation  → ajouté après l'activation   (voit, ne valide pas, et lit pourquoi)
//   retire                 → RETIRÉ du groupe            (sort des séances à venir, RESTE au relevé)
//
// Et trois séances, parce qu'un seul statut ne peut exprimer ni la lecture seule d'une séance
// programmée, ni la protection du registre d'une séance archivée.
process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';

import admin from 'firebase-admin';
import { resetEmulators } from './emulator-reset.mjs';

// ⚠️ Remise à zéro OBLIGATOIRE et appelée ICI : `emulator-reset.mjs` n'exporte qu'une fonction,
// donc `node test/emulator-reset.mjs` ne ferait RIEN. Ce flux en a besoin — ses pas affirment la
// TAILLE de listes globales (nombre de séances visibles), et `createUser` échoue en double.
await resetEmulators();

admin.initializeApp({ projectId: 'blocabrac' });
const auth = admin.auth();
const db = admin.firestore();

const PASSWORD = 'TestPassword123!';
const MONITEUR_EMAIL = 'moniteur.seances.test@blocabrac.test';
const PRESENT_EMAIL = 'present.seances.test@blocabrac.test';
const AJOUTE_AVANT_EMAIL = 'ajoute-avant.seances.test@blocabrac.test';
const AJOUTE_APRES_EMAIL = 'ajoute-apres.seances.test@blocabrac.test';
const RETIRE_EMAIL = 'retire.seances.test@blocabrac.test';

const creerEleve = async (email, prenom) => {
  const compte = await auth.createUser({ email, password: PASSWORD });
  await db.collection('users').doc(compte.uid).set({
    email, first_name: prenom, last_name: 'Séance', roles: ['client'],
    gender: 'Homme', dateOfBirth: '1995-05-01', inscritAuxCours: true,
  });
  return compte.uid;
};

const moniteur = await auth.createUser({ email: MONITEUR_EMAIL, password: PASSWORD });
await db.collection('users').doc(moniteur.uid).set({
  email: MONITEUR_EMAIL, first_name: 'Momo', last_name: 'Séance', roles: ['moniteur'],
});

const present = await creerEleve(PRESENT_EMAIL, 'Perrine');
const ajouteAvant = await creerEleve(AJOUTE_AVANT_EMAIL, 'Avant');
const ajouteApres = await creerEleve(AJOUTE_APRES_EMAIL, 'Après');
const retire = await creerEleve(RETIRE_EMAIL, 'Rétif');

// ── Le groupe TEL QU'IL EST AUJOURD'HUI : `present` et les deux ajoutés. `retire` n'y est plus.
await db.collection('Groups').doc('seances-group').set({
  name: 'Groupe Séances E2E',
  description: 'effectif modifié après la création des séances',
  createdBy: moniteur.uid, moniteurId: moniteur.uid,
  students: [present, ajouteAvant, ajouteApres],
  createdAt: new Date(),
});

// ── Le contenu : un exercice et une mini-compétition de deux blocs.
const exercice = await db.collection('exercises').add({
  name: 'Exercice de séance E2E', type: 'validation', difficulty: 'bleu',
  description: 'un exercice visible', instructions: 'fais-le',
});
const bloc1 = await db.collection('boulders').add({ type: 'daily', is_active: true, wall: 'Dalle', color: 'bleu', number: 11 });
const bloc2 = await db.collection('boulders').add({ type: 'daily', is_active: true, wall: 'Dalle', color: 'rouge', number: 12 });
const miniCompetition = await db.collection('mini_competitions').add({
  name: 'Mini-compét Séances E2E', boulderIds: [bloc1.id, bloc2.id], createdBy: moniteur.uid,
});

const aujourdHui = admin.firestore.Timestamp.fromDate(new Date());
const base = {
  description: 'objectifs annoncés', time: '18:00', level: 'Débutant',
  groupId: 'seances-group', createdBy: moniteur.uid, MaxParticipants: 10,
  exercises: [exercice.id], miniCompetitions: [miniCompetition.id],
  optedOut: [],
};

// S1 — PROGRAMMÉE (jamais activée) : le sujet du défaut ⑤ et de la visibilité du §4.
// ⚠️ `Participants` ne contient QUE `present` : c'est l'instantané pris à la création, avant
// que les deux autres ne rejoignent le groupe. Sans cet écart, ni ① ni sa correction ne
// s'observent — les trois élèves verraient la séance de toute façon.
await db.collection('courses').doc('seance-programmee').set({
  ...base, title: 'Séance programmée E2E', date: aujourdHui,
  Participants: [present], createdAt: new Date(),
});

// S2 — à MODIFIER : le sujet du défaut ③. Elle porte du contenu, et c'est lui qui doit survivre.
await db.collection('courses').doc('seance-a-modifier').set({
  ...base, title: 'Séance à modifier E2E', date: aujourdHui,
  Participants: [present], createdAt: new Date(),
});

// S3 — ARCHIVÉE, et `retire` est à son registre alors qu'il a quitté le groupe. C'est LE test
// qui protège le registre : il ne doit jamais se dériver de l'effectif courant.
const hier = new Date();
hier.setDate(hier.getDate() - 1);
await db.collection('courses').doc('seance-archivee').set({
  ...base, title: 'Séance archivée E2E', date: admin.firestore.Timestamp.fromDate(hier),
  Participants: [present, retire], createdAt: hier,
  activatedAt: hier.toISOString(), archivedAt: new Date().toISOString(),
});

console.log('SEED_OK', JSON.stringify({
  moniteurUid: moniteur.uid, present, ajouteAvant, ajouteApres, retire,
  exerciceId: exercice.id, miniCompetitionId: miniCompetition.id,
  blocs: [bloc1.id, bloc2.id],
}));
process.exit(0);
