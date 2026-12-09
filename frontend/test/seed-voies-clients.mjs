// Seed ponctuel (émulateurs locaux uniquement) pour le flux « Voies des grimpeurs »
// (docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md).
//
// ⚠️ QUELS DÉFAUTS CE JEU DE DONNÉES EST-IL INCAPABLE D'EXPRIMER ? La question à poser à tout
// seed. Celui-ci pose donc EXPRÈS :
//   • un mur de pan à UNE section (le Dévers 40°) ET un mur à TROIS sections (Réta Adultes) —
//     sans quoi aucun défaut d'ancrage « sur le mur au lieu de la section » ne pourrait
//     apparaître, et c'est celui qui a déjà échappé à un test de ce chantier ;
//   • un mur resté en mode NORMAL, pour que « seuls les murs en pan sont proposés » soit une
//     assertion et non une tautologie ;
//   • une voie à DEUX sections sur DEUX murs, pour que la double quantification (toute
//     section doit encore porter sa photo) soit exprimable ;
//   • une voie déjà PÉRIMÉE (sa photo n'est plus la courante), pour que « elle disparaît de la
//     liste et reste dans Mes voies » soit mesurable sans attendre une remise à zéro ;
//   • 14 prises marquées sur la voie principale, pas 4 : une liste courte n'exprime ni l'ordre
//     ni la longueur du tracé.
process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';

import admin from 'firebase-admin';

admin.initializeApp({ projectId: 'blocabrac' });
const auth = admin.auth();
const db = admin.firestore();

const PASSWORD = 'TestPassword123!';
const CLIENT_EMAIL = 'client.voies.test@blocabrac.test';
const AUTRE_EMAIL = 'autre.voies.test@blocabrac.test';
const OUVREUR_EMAIL = 'ouvreur.voies.test@blocabrac.test';

const MUR_PAN = 'Dévers 40°';
const MUR_TROIS = 'Réta Adultes';
const MUR_NORMAL = 'Dalle';
// 🔴 LE CAS QUI N'EXISTAIT PAS : voies ouvertes ET blocs actifs. Sans lui, ce jeu de données
// est physiquement incapable d'exprimer le défaut que ce chantier corrige — il ne contiendrait
// que des murs où capacité et présentation coïncident, c'est-à-dire exactement les cas où un
// mode stocké et une présentation dérivée donnent le même résultat.
const MUR_MIXTE = 'Güllich';

const PHOTO_SPRAY = 'blocabrac/sections/spray-40-v1';
const PHOTO_RETA_GAUCHE = 'blocabrac/sections/reta-gauche-v1';
const PHOTO_RETA_CENTRE = 'blocabrac/sections/reta-centre-v1';
const PHOTO_RETA_DROIT = 'blocabrac/sections/reta-droit-v1';
const PHOTO_PERIMEE = 'blocabrac/sections/spray-40-v0';
const PHOTO_MIXTE = 'blocabrac/sections/gullich-centre-v1';

// 14 prises, dans l'ordre du tracé : c'est l'ORDRE qui est la donnée.
const prises = () =>
  Array.from({ length: 14 }, (_, i) => ({
    x: Number((0.12 + i * 0.055).toFixed(3)),
    y: Number((0.86 - i * 0.055).toFixed(3)),
  }));

async function creerCompte(email, roles, prenom) {
  const u = await auth.createUser({ email, password: PASSWORD });
  await db.collection('users').doc(u.uid).set({
    email,
    first_name: prenom,
    last_name: 'Voies',
    roles,
    gender: 'Femme',
    dateOfBirth: '1998-04-02',
    level: 'rouge',
    inscritAuxCours: false,
    inscritAuxCompetitions: false,
    classementOptIn: true,
  });
  return u.uid;
}

async function main() {
  const clientUid = await creerCompte(CLIENT_EMAIL, ['client'], 'Léa');
  const autreUid = await creerCompte(AUTRE_EMAIL, ['client'], 'Tom');
  const ouvreurUid = await creerCompte(OUVREUR_EMAIL, ['ouvreur', 'client'], 'Ravi');

  // ⚠️ UN SEUL document pour toute la salle (une lecture, pas huit). Un mur absent du
  // document a ses voies FERMÉES par défaut — c'est le cas de la Dalle, laissée hors du
  // document exprès : le défaut doit être un état normal, pas une ligne à écrire.
  //
  // ⚠️ ET ON NE STOCKE QUE LA CAPACITÉ : aucun champ ne décrit l'absence de blocs, qui se
  // dérive. Les trois murs décrits ici couvrent les trois situations réelles —
  //   • Dévers 40°    : voies ouvertes, aucun bloc actif → présente les VOIES
  //   • Güllich       : voies ouvertes, des blocs actifs  → présente ses BLOCS, voies à côté
  //   • Dalle         : absente du document               → comme avant le chantier
  await db.collection('app_config').doc('murs').set({
    walls: {
      [MUR_PAN]: {
        voies_ouvertes: true,
        sections: [
          { position: 'centre', photo_public_id: PHOTO_SPRAY, photo_updated_at: '2026-12-08T10:00:00.000Z' },
        ],
      },
      [MUR_MIXTE]: {
        voies_ouvertes: true,
        sections: [
          { position: 'centre', photo_public_id: PHOTO_MIXTE, photo_updated_at: '2026-12-08T10:10:00.000Z' },
        ],
      },
      [MUR_TROIS]: {
        voies_ouvertes: true,
        sections: [
          { position: 'gauche', photo_public_id: PHOTO_RETA_GAUCHE, photo_updated_at: '2026-12-08T10:05:00.000Z' },
          { position: 'centre', photo_public_id: PHOTO_RETA_CENTRE, photo_updated_at: '2026-12-08T10:06:00.000Z' },
          // ⚠️ Section DÉCLARÉE mais pas encore photographiée : l'écran doit dire POURQUOI on
          // ne peut pas y tracer, jamais afficher un bouton inerte (§3 du plan).
          { position: 'droit', photo_public_id: null },
        ],
      },
    },
  });

  // Un bloc actif sur un mur sans voies : « Désactiver ses blocs » doit PROPOSER en annonçant
  // leur nombre, jamais le faire tout seul.
  const blocRef = await db.collection('boulders').add({
    type: 'daily',
    is_active: true,
    color: 'rouge',
    wall: MUR_NORMAL,
    number: String(Math.floor(Math.random() * 9000) + 100),
    created_at: new Date().toISOString(),
  });

  // 🔴 DEUX blocs actifs sur le mur MIXTE, dont les voies sont ouvertes. C'est le cas Güllich :
  // l'écran du grimpeur doit montrer ces blocs — jamais les cacher derrière les voies — et
  // proposer les voies à côté. Deux, et non un : un seul ne distinguerait pas « le compte est
  // affiché » de « il y a quelque chose ».
  for (const couleur of ['bleu', 'noir']) {
    await db.collection('boulders').add({
      type: 'daily',
      is_active: true,
      color: couleur,
      wall: MUR_MIXTE,
      number: String(Math.floor(Math.random() * 9000) + 100),
      created_at: new Date().toISOString(),
    });
  }

  const voieVivante = await db.collection('client_routes').add({
    wall: MUR_PAN,
    name: 'La diagonale de Léa',
    created_by: clientUid,
    creator_name: 'Léa V.',
    proposed_grade: 'rouge',
    movement_note: 'Gros crochet de talon sur la jaune, puis tout en compression.',
    course_only: false,
    is_active: true,
    pans: [
      {
        wall: MUR_PAN,
        position: 'centre',
        photo_public_id: PHOTO_SPRAY,
        start_holds: [{ x: 0.08, y: 0.92 }, { x: 0.16, y: 0.9 }],
        holds: prises(),
        end_holds: [{ x: 0.9, y: 0.08 }],
      },
    ],
  });

  // Voie INTER-MURS : départ sur le Réta gauche, arrivée sur le Réta centre. Le mur de départ
  // la possède, mais sa validité dépend des DEUX photos.
  const voieInterMurs = await db.collection('client_routes').add({
    wall: MUR_TROIS,
    name: 'Le grand passage',
    created_by: autreUid,
    creator_name: 'Tom V.',
    proposed_grade: 'noir',
    movement_note: null,
    course_only: false,
    is_active: true,
    pans: [
      {
        wall: MUR_TROIS,
        position: 'gauche',
        photo_public_id: PHOTO_RETA_GAUCHE,
        start_holds: [{ x: 0.1, y: 0.9 }],
        holds: prises().slice(0, 6),
        end_holds: [],
      },
      {
        wall: MUR_TROIS,
        position: 'centre',
        photo_public_id: PHOTO_RETA_CENTRE,
        start_holds: [],
        holds: prises().slice(6),
        end_holds: [{ x: 0.88, y: 0.1 }],
      },
    ],
  });

  // Voie PÉRIMÉE : son ancre n'est plus la photo courante de la section.
  const voiePerimee = await db.collection('client_routes').add({
    wall: MUR_PAN,
    name: 'La voie d’avant la reprise',
    created_by: clientUid,
    creator_name: 'Léa V.',
    proposed_grade: 'violet',
    movement_note: null,
    course_only: false,
    is_active: true,
    pans: [
      {
        wall: MUR_PAN,
        position: 'centre',
        photo_public_id: PHOTO_PERIMEE,
        start_holds: [{ x: 0.1, y: 0.9 }],
        holds: prises().slice(0, 5),
        end_holds: [{ x: 0.9, y: 0.1 }],
      },
    ],
  });

  // Deux avis déjà exprimés sur la voie vivante, pour que la cotation de consensus existe.
  for (const [uid, grade] of [[autreUid, 'noir'], [ouvreurUid, 'noir']]) {
    await db.collection('client_route_ascents').doc(`${uid}_${voieVivante.id}`).set({
      user_id: uid,
      route_id: voieVivante.id,
      success: true,
      attempts: 4,
      proposed_grade: grade,
      note: null,
    });
  }

  console.log('SEED_OK', JSON.stringify({
    clientUid, autreUid, ouvreurUid,
    clientEmail: CLIENT_EMAIL, autreEmail: AUTRE_EMAIL, ouvreurEmail: OUVREUR_EMAIL,
    murPan: MUR_PAN, murTrois: MUR_TROIS, murNormal: MUR_NORMAL, murMixte: MUR_MIXTE,
    photoSpray: PHOTO_SPRAY, photoRetaGauche: PHOTO_RETA_GAUCHE, photoRetaCentre: PHOTO_RETA_CENTRE,
    photoRetaDroit: PHOTO_RETA_DROIT,
    voieVivanteId: voieVivante.id, voieInterMursId: voieInterMurs.id, voiePerimeeId: voiePerimee.id,
    blocId: blocRef.id,
  }));
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('SEED_FAILED', err);
  process.exit(1);
});
