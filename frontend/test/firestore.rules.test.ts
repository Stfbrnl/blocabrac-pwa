// ✅ Tests des règles Firestore (courses / client_course_results) pour la refonte
// des séances Moniteur : à exécuter via `npm run test:rules` (émulateur Firestore
// requis, cf. package.json). Volontairement hors de src/ pour ne pas être
// ramassé par `npm test` (qui doit rester rapide et sans dépendance à Java).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { setDoc, doc, getDoc, getDocs, collection, query, where, updateDoc, deleteDoc, runTransaction, type Firestore } from 'firebase/firestore';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const MONITEUR_UID = 'moniteur-1';
const CLIENT_UID = 'client-1';
const OTHER_CLIENT_UID = 'client-2';
/** Celui qui MÈNE le groupe sans avoir créé la séance : le cas qu'Alice a rencontré. */
const MONITEUR_MENEUR_UID = 'moniteur-meneur';
/** Un moniteur sans aucun lien : il borne la clause, sinon elle ouvrirait à tous les moniteurs. */
const MONITEUR_ETRANGER_UID = 'moniteur-etranger';
const GROUP_ID = 'group-1';

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'blocabrac-rules-test',
    firestore: {
      rules: readFileSync(resolve(__dirname, '../../firestore.rules'), 'utf8'),
      host: 'localhost',
      port: 8080,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'users', MONITEUR_UID), { roles: ['moniteur'] });
    await setDoc(doc(db, 'users', CLIENT_UID), { roles: ['client'] });
    await setDoc(doc(db, 'users', OTHER_CLIENT_UID), { roles: ['client'] });
    await setDoc(doc(db, 'users', MONITEUR_MENEUR_UID), { roles: ['moniteur'] });
    await setDoc(doc(db, 'users', MONITEUR_ETRANGER_UID), { roles: ['moniteur'] });
    await setDoc(doc(db, 'Groups', GROUP_ID), {
      createdBy: MONITEUR_UID,
      moniteurId: MONITEUR_UID,
      students: [CLIENT_UID],
    });
    await setDoc(doc(db, 'courses', 'course-1'), {
      createdBy: MONITEUR_UID,
      groupId: GROUP_ID,
      title: 'Séance test',
      date: '2026-07-21',
      Participants: [CLIENT_UID],
      optedOut: [],
    });
  });
});

describe('courses : désistement (optedOut)', () => {
  it('un participant peut se désister tant que la séance n\'est pas activée', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(
      updateDoc(doc(clientDb, 'courses', 'course-1'), { optedOut: [CLIENT_UID] })
    );
  });

  it('un participant peut revenir sur son désistement', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(updateDoc(doc(clientDb, 'courses', 'course-1'), { optedOut: [CLIENT_UID] }));
    await assertSucceeds(updateDoc(doc(clientDb, 'courses', 'course-1'), { optedOut: [] }));
  });

  it('un participant ne peut modifier que le champ optedOut, pas le reste de la séance', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'courses', 'course-1'), { title: 'Piraté' }));
  });

  it('un non-participant ne peut pas se désister', async () => {
    const otherDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(otherDb, 'courses', 'course-1'), { optedOut: [OTHER_CLIENT_UID] }));
  });

  it('le désistement devient impossible une fois la séance activée', async () => {
    const moniteurDb = testEnv.authenticatedContext(MONITEUR_UID).firestore();
    await assertSucceeds(
      updateDoc(doc(moniteurDb, 'courses', 'course-1'), { activatedAt: new Date().toISOString() })
    );
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'courses', 'course-1'), { optedOut: [CLIENT_UID] }));
  });
});

describe('client_course_results : validation des exercices', () => {
  const writeResult = (uid: string) => {
    const db = testEnv.authenticatedContext(uid).firestore();
    return setDoc(doc(db, 'client_course_results', `${uid}_ex1_course-1`), {
      userId: uid,
      courseId: 'course-1',
      exerciseId: 'ex1',
      success: true,
      attempts: 1,
      createdAt: new Date().toISOString(),
    });
  };

  it('un client ne peut pas valider tant que la séance n\'est pas activée', async () => {
    await assertFails(writeResult(CLIENT_UID));
  });

  it('un client participant et non désisté peut valider une fois la séance active', async () => {
    const moniteurDb = testEnv.authenticatedContext(MONITEUR_UID).firestore();
    await updateDoc(doc(moniteurDb, 'courses', 'course-1'), { activatedAt: new Date().toISOString() });

    await assertSucceeds(writeResult(CLIENT_UID));
  });

  it('un client peut relire son propre résultat', async () => {
    const moniteurDb = testEnv.authenticatedContext(MONITEUR_UID).firestore();
    await updateDoc(doc(moniteurDb, 'courses', 'course-1'), { activatedAt: new Date().toISOString() });
    await writeResult(CLIENT_UID);

    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(clientDb, 'client_course_results', `${CLIENT_UID}_ex1_course-1`)));
  });

  it('un client qui ne fait pas partie des participants ne peut pas valider', async () => {
    const moniteurDb = testEnv.authenticatedContext(MONITEUR_UID).firestore();
    await updateDoc(doc(moniteurDb, 'courses', 'course-1'), { activatedAt: new Date().toISOString() });

    await assertFails(writeResult(OTHER_CLIENT_UID));
  });

  it('un client désisté ne peut pas valider même si la séance est active', async () => {
    const moniteurDb = testEnv.authenticatedContext(MONITEUR_UID).firestore();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'courses', 'course-1'), {
        createdBy: MONITEUR_UID,
        groupId: GROUP_ID,
        title: 'Séance test',
        date: '2026-07-21',
        Participants: [CLIENT_UID],
        optedOut: [CLIENT_UID],
        activatedAt: new Date().toISOString(),
      });
    });

    await assertFails(writeResult(CLIENT_UID));
    void moniteurDb;
  });

  it('un client ne peut plus valider une fois la séance archivée', async () => {
    const moniteurDb = testEnv.authenticatedContext(MONITEUR_UID).firestore();
    await updateDoc(doc(moniteurDb, 'courses', 'course-1'), { activatedAt: new Date().toISOString() });
    await updateDoc(doc(moniteurDb, 'courses', 'course-1'), { archivedAt: new Date().toISOString() });

    await assertFails(writeResult(CLIENT_UID));
  });
});

describe('classement_profiles : fiche publique du classement', () => {
  it('un client peut écrire sur sa propre fiche', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(setDoc(doc(clientDb, 'classement_profiles', CLIENT_UID), {
      first_name: 'Cliff', last_name: 'Ent', gender: 'Homme', dateOfBirth: '2000-01-01', classementOptIn: true,
    }));
  });

  it('un client ne peut pas écrire sur la fiche d\'un autre client', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(clientDb, 'classement_profiles', OTHER_CLIENT_UID), {
      first_name: 'Usurpé', classementOptIn: true,
    }));
  });

  it('un client authentifié quelconque peut lire la fiche de n\'importe qui (nécessaire au classement)', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'classement_profiles', OTHER_CLIENT_UID), {
        first_name: 'Cliff', last_name: 'Ent', classementOptIn: true,
      });
    });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(clientDb, 'classement_profiles', OTHER_CLIENT_UID)));
  });

  it('un admin peut écrire sur la fiche de n\'importe quel client', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'admin-1'), { roles: ['admin'] });
    });
    const adminDb = testEnv.authenticatedContext('admin-1').firestore();
    await assertSucceeds(setDoc(doc(adminDb, 'classement_profiles', CLIENT_UID), {
      first_name: 'Modifié par admin',
    }, { merge: true }));
  });
});

// ✅ docs/plans/CONCEPTION-classement-saisonnier.md, point 1 : doc de config singleton, nouveau
// pattern dans ce projet — lecture large (nécessaire à ClientDaily.tsx), écriture
// admin uniquement côté client (le job planifié écrit via l'Admin SDK, jamais soumis
// à ces règles, donc rien à tester ici pour lui).
describe('app_config/classement_saison : fenêtre de la saison en cours', () => {
  it('un client authentifié peut lire la fenêtre de saison', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'app_config', 'classement_saison'), {
        debut: '2026-09-15', fin: '2027-05-31', cloturee: false,
      });
    });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(clientDb, 'app_config', 'classement_saison')));
  });

  it('un client ne peut pas écrire la fenêtre de saison', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(clientDb, 'app_config', 'classement_saison'), {
      debut: '2000-01-01', fin: '2000-01-02', cloturee: false,
    }));
  });

  it('un admin peut écrire la fenêtre de saison', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'admin-1'), { roles: ['admin'] });
    });
    const adminDb = testEnv.authenticatedContext('admin-1').firestore();
    await assertSucceeds(setDoc(doc(adminDb, 'app_config', 'classement_saison'), {
      debut: '2026-09-15', fin: '2027-05-31', cloturee: false,
    }));
  });
});

// ✅ docs/plans/CONCEPTION-classement-saisonnier.md : archive figée du top 10/10 de fin de
// saison — lecture large comme classement_profiles, écriture jamais côté client
// (même l'admin ne l'écrit pas depuis l'UI : seul le job planifié, Admin SDK).
describe('classement_saisons : archive du top 10/10 de fin de saison', () => {
  it('un client authentifié peut lire l\'archive d\'une saison', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'classement_saisons', '2026-2027'), {
        computed_at: '2027-06-01T00:00:00.000Z', top_garcons: [], top_filles: [],
      });
    });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(clientDb, 'classement_saisons', '2026-2027')));
  });

  it('même un admin ne peut pas écrire l\'archive depuis le client (seul le job planifié le fait)', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'admin-1'), { roles: ['admin'] });
    });
    const adminDb = testEnv.authenticatedContext('admin-1').firestore();
    await assertFails(setDoc(doc(adminDb, 'classement_saisons', '2026-2027'), {
      computed_at: '2027-06-01T00:00:00.000Z', top_garcons: [], top_filles: [],
    }));
  });
});

// ✅ V2.10 : tout compte doit porter le rôle "client" (les 3 autres s'additionnant
// par-dessus), pour que "Mon espace personnel" (qui héberge désormais "Potes de
// grimpe") reste atteignable par le staff aussi. Garde-fou serveur en plus du
// verrou posé dans AdminUsers.tsx (case "Client" désactivée dans le multi-select).
describe('users : invariant "roles" contient toujours "client"', () => {
  it('un admin ne peut PAS créer un compte moniteur sans le rôle client', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'admin-1'), { roles: ['admin'] });
    });
    const adminDb = testEnv.authenticatedContext('admin-1').firestore();
    await assertFails(setDoc(doc(adminDb, 'users', 'new-staff-1'), {
      email: 'staff@test.com', first_name: 'S', last_name: 'T', roles: ['moniteur'],
    }));
  });

  it('un admin peut créer un compte moniteur qui porte aussi le rôle client', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'admin-1'), { roles: ['admin'] });
    });
    const adminDb = testEnv.authenticatedContext('admin-1').firestore();
    await assertSucceeds(setDoc(doc(adminDb, 'users', 'new-staff-2'), {
      email: 'staff2@test.com', first_name: 'S', last_name: 'T', roles: ['moniteur', 'client'],
    }));
  });

  it('un admin ne peut PAS retirer le rôle client d\'un compte existant', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'admin-1'), { roles: ['admin'] });
    });
    const adminDb = testEnv.authenticatedContext('admin-1').firestore();
    await assertFails(updateDoc(doc(adminDb, 'users', MONITEUR_UID), { roles: ['moniteur'] }));
  });

  it('un client peut s\'auto-inscrire avec le rôle client (Register.tsx)', async () => {
    const selfDb = testEnv.authenticatedContext('self-register-1').firestore();
    await assertSucceeds(setDoc(doc(selfDb, 'users', 'self-register-1'), {
      email: 'moi@test.com', first_name: 'M', last_name: 'O', roles: ['client'],
    }));
  });
});

// ✅ "Potes de grimpe" (V2.10) : amitiés + statuts sociaux optionnels. pairId =
// les deux uids triés puis concaténés (voir friendPairId dans Friends.tsx et
// firestore.rules), pour qu'une seule relation existe entre deux personnes.
describe('friendships : demandes d\'ami', () => {
  const pairId = `${CLIENT_UID}_${OTHER_CLIENT_UID}`; // 'client-1' < 'client-2'

  it('un utilisateur peut envoyer une demande d\'ami avec le bon pairId', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(setDoc(doc(clientDb, 'friendships', pairId), {
      uids: [CLIENT_UID, OTHER_CLIENT_UID],
      status: 'pending',
      requestedBy: CLIENT_UID,
      createdAt: new Date().toISOString(),
    }));
  });

  it('impossible de créer une demande au nom de quelqu\'un d\'autre (requestedBy usurpé)', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(clientDb, 'friendships', pairId), {
      uids: [CLIENT_UID, OTHER_CLIENT_UID],
      status: 'pending',
      requestedBy: OTHER_CLIENT_UID,
      createdAt: new Date().toISOString(),
    }));
  });

  it('impossible de créer une demande dont le pairId ne correspond pas aux uids triés', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(clientDb, 'friendships', 'un-id-quelconque'), {
      uids: [CLIENT_UID, OTHER_CLIENT_UID],
      status: 'pending',
      requestedBy: CLIENT_UID,
      createdAt: new Date().toISOString(),
    }));
  });

  it('un tiers ne peut pas lire une demande qui ne le concerne pas', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'friendships', pairId), {
        uids: [CLIENT_UID, OTHER_CLIENT_UID], status: 'pending', requestedBy: CLIENT_UID, createdAt: new Date().toISOString(),
      });
      await setDoc(doc(context.firestore(), 'users', 'client-3'), { roles: ['client'] });
    });
    const thirdDb = testEnv.authenticatedContext('client-3').firestore();
    await assertFails(getDoc(doc(thirdDb, 'friendships', pairId)));
  });

  it('celui qui a envoyé la demande ne peut pas l\'accepter lui-même', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'friendships', pairId), {
        uids: [CLIENT_UID, OTHER_CLIENT_UID], status: 'pending', requestedBy: CLIENT_UID, createdAt: new Date().toISOString(),
      });
    });
    const requesterDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(requesterDb, 'friendships', pairId), { status: 'accepted' }));
  });

  it('le destinataire peut accepter la demande', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'friendships', pairId), {
        uids: [CLIENT_UID, OTHER_CLIENT_UID], status: 'pending', requestedBy: CLIENT_UID, createdAt: new Date().toISOString(),
      });
    });
    const recipientDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertSucceeds(updateDoc(doc(recipientDb, 'friendships', pairId), { status: 'accepted' }));
  });

  it('n\'importe laquelle des deux personnes peut supprimer la relation (refus ou retrait d\'ami)', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'friendships', pairId), {
        uids: [CLIENT_UID, OTHER_CLIENT_UID], status: 'accepted', requestedBy: CLIENT_UID, createdAt: new Date().toISOString(),
      });
    });
    const recipientDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertSucceeds(deleteDoc(doc(recipientDb, 'friendships', pairId)));
  });
});

describe('climbing_status / next_sessions : visibles seulement par les amis acceptés', () => {
  const pairId = `${CLIENT_UID}_${OTHER_CLIENT_UID}`;

  it('le propriétaire peut écrire et relire son propre statut', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(setDoc(doc(clientDb, 'climbing_status', CLIENT_UID), {
      active: true, since: new Date().toISOString(),
    }));
    await assertSucceeds(getDoc(doc(clientDb, 'climbing_status', CLIENT_UID)));
  });

  it('impossible d\'écrire le statut de quelqu\'un d\'autre', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(clientDb, 'climbing_status', OTHER_CLIENT_UID), {
      active: true, since: new Date().toISOString(),
    }));
  });

  it('un non-ami ne peut pas lire le statut ou la prochaine session d\'un client', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'climbing_status', CLIENT_UID), { active: true, since: new Date().toISOString() });
      await setDoc(doc(context.firestore(), 'next_sessions', CLIENT_UID), { day: 'Lundi', timeSlot: '18h-20h', updatedAt: new Date().toISOString() });
    });
    const otherDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertFails(getDoc(doc(otherDb, 'climbing_status', CLIENT_UID)));
    await assertFails(getDoc(doc(otherDb, 'next_sessions', CLIENT_UID)));
  });

  it('un ami accepté peut lire le statut et la prochaine session', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'friendships', pairId), {
        uids: [CLIENT_UID, OTHER_CLIENT_UID], status: 'accepted', requestedBy: CLIENT_UID, createdAt: new Date().toISOString(),
      });
      await setDoc(doc(context.firestore(), 'climbing_status', CLIENT_UID), { active: true, since: new Date().toISOString() });
      await setDoc(doc(context.firestore(), 'next_sessions', CLIENT_UID), { day: 'Lundi', timeSlot: '18h-20h', updatedAt: new Date().toISOString() });
    });
    const otherDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(otherDb, 'climbing_status', CLIENT_UID)));
    await assertSucceeds(getDoc(doc(otherDb, 'next_sessions', CLIENT_UID)));
  });

  it('une demande encore "pending" (non acceptée) ne donne pas accès en lecture', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'friendships', pairId), {
        uids: [CLIENT_UID, OTHER_CLIENT_UID], status: 'pending', requestedBy: CLIENT_UID, createdAt: new Date().toISOString(),
      });
      await setDoc(doc(context.firestore(), 'climbing_status', CLIENT_UID), { active: true, since: new Date().toISOString() });
    });
    const otherDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertFails(getDoc(doc(otherDb, 'climbing_status', CLIENT_UID)));
  });
});

// ✅ Défis entre potes (docs/plans/CONCEPTION-roulette-et-defis.md, Partie 2, V2.46) : lecture réservée
// aux participants, écriture d'un participant limitée à sa propre clé dans `progress`, clôture
// ouverte à n'importe quel participant (décision utilisateur du 19/08/2026).
describe('challenges : défis entre potes', () => {
  const baseChallenge = {
    created_by: CLIENT_UID,
    structure: 'seuil',
    catalog_id: null,
    title: 'Premier à 5 rouges',
    participants: [CLIENT_UID, OTHER_CLIENT_UID],
    progress: {
      [CLIENT_UID]: { value: 0, updated_at: new Date().toISOString() },
      [OTHER_CLIENT_UID]: { value: 0, updated_at: new Date().toISOString() },
    },
    status: 'en_cours',
    winner_uid: null,
    created_at: new Date().toISOString(),
    target_count: 5,
    target_color: 'rouge',
  };

  it('le créateur peut créer un défi où il figure parmi les participants', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(setDoc(doc(clientDb, 'challenges', 'defi-1'), baseChallenge));
  });

  it('impossible de créer un défi au nom de quelqu\'un d\'autre (created_by usurpé)', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(clientDb, 'challenges', 'defi-1'), {
      ...baseChallenge, created_by: OTHER_CLIENT_UID,
    }));
  });

  it('impossible de créer un défi sans figurer soi-même dans les participants', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(clientDb, 'challenges', 'defi-1'), {
      ...baseChallenge, created_by: CLIENT_UID, participants: [OTHER_CLIENT_UID, 'client-3'],
    }));
  });

  it('impossible de créer un défi à un seul participant (plancher 2)', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(clientDb, 'challenges', 'defi-1'), {
      ...baseChallenge, participants: [CLIENT_UID], progress: { [CLIENT_UID]: { value: 0, updated_at: new Date().toISOString() } },
    }));
  });

  it('impossible de créer un défi à plus de 6 participants (plafond)', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    const participants = [CLIENT_UID, 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];
    await assertFails(setDoc(doc(clientDb, 'challenges', 'defi-1'), {
      ...baseChallenge, participants,
    }));
  });

  it('un tiers non participant ne peut pas lire le défi', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'client-3'), { roles: ['client'] });
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), baseChallenge);
    });
    const thirdDb = testEnv.authenticatedContext('client-3').firestore();
    await assertFails(getDoc(doc(thirdDb, 'challenges', 'defi-1')));
  });

  it('un participant peut lire le défi', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), baseChallenge);
    });
    const otherDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(otherDb, 'challenges', 'defi-1')));
  });

  it('un participant peut mettre à jour sa propre progression', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), baseChallenge);
    });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(updateDoc(doc(clientDb, 'challenges', 'defi-1'), {
      [`progress.${CLIENT_UID}`]: { value: 1, updated_at: new Date().toISOString() },
    }));
  });

  it('un participant ne peut pas modifier la ligne de progression d\'un autre', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), baseChallenge);
    });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'challenges', 'defi-1'), {
      [`progress.${OTHER_CLIENT_UID}`]: { value: 99, updated_at: new Date().toISOString() },
    }));
  });

  it('un participant ne peut pas modifier sa progression ET un autre champ dans la même écriture', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), baseChallenge);
    });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'challenges', 'defi-1'), {
      [`progress.${CLIENT_UID}`]: { value: 1, updated_at: new Date().toISOString() },
      title: 'Titre modifié',
    }));
  });

  it('un non-participant ne peut pas écrire dans le défi', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'client-3'), { roles: ['client'] });
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), baseChallenge);
    });
    const thirdDb = testEnv.authenticatedContext('client-3').firestore();
    await assertFails(updateDoc(doc(thirdDb, 'challenges', 'defi-1'), {
      [`progress.${CLIENT_UID}`]: { value: 1, updated_at: new Date().toISOString() },
    }));
  });

  it('n\'importe quel participant peut clore un défi et figer le vainqueur', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), {
        ...baseChallenge,
        progress: {
          [CLIENT_UID]: { value: 5, updated_at: new Date().toISOString() },
          [OTHER_CLIENT_UID]: { value: 2, updated_at: new Date().toISOString() },
        },
      });
    });
    // Le participant qui clôture n'est pas forcément le vainqueur.
    const otherDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertSucceeds(updateDoc(doc(otherDb, 'challenges', 'defi-1'), {
      status: 'termine', winner_uid: CLIENT_UID,
    }));
  });

  it('impossible de rouvrir un défi déjà terminé', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), {
        ...baseChallenge, status: 'termine', winner_uid: CLIENT_UID,
      });
    });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'challenges', 'defi-1'), {
      status: 'en_cours', winner_uid: null,
    }));
  });

  it('le créateur peut supprimer son défi', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), baseChallenge);
    });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(deleteDoc(doc(clientDb, 'challenges', 'defi-1')));
  });

  it('un participant non créateur ne peut pas supprimer le défi', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), {
        ...baseChallenge, participants: [CLIENT_UID, OTHER_CLIENT_UID],
        progress: {
          [CLIENT_UID]: { value: 0, updated_at: new Date().toISOString() },
          [OTHER_CLIENT_UID]: { value: 0, updated_at: new Date().toISOString() },
        },
      });
    });
    const otherDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertFails(deleteDoc(doc(otherDb, 'challenges', 'defi-1')));
  });

  // ⚠️ Les deux tests suivants reproduisent le défaut de production du 02/10/2026
  // (docs/URGENT-flush-bloque-par-challenges.md) : `allow read` évaluait
  // `resource.data.participants` SANS vérifier que le document existe. Sur un document
  // absent, `resource` est null, l'évaluation de la règle PLANTE, et un plantage de règle
  // se présente au client comme `permission-denied` — indiscernable d'un vrai refus.
  //
  // Conséquence réelle : `ClientDaily.tsx` charge ses défis actifs en cache-first
  // (getDocsCacheFirst), donc un défi supprimé par son créateur sur un AUTRE appareil
  // reste dans le cache IndexedDB local. À chaque validation faisant avancer ce défi, la
  // transaction partagée du flush fait `tx.get(challenges/<id supprimé>)`, se fait refuser,
  // et TOUTE la transaction avorte : score, wallCounts, missions et défis perdus d'un coup.
  // Le garde-fou `if (!challengeData || !challengeRef) return;` de buildClassementFlushWrites
  // n'est jamais atteint — la lecture meurt avant lui. Le commentaire de `allow delete`
  // ci-dessus ("ClientDaily.tsx ignore proprement un défi disparu") était donc faux.
  it('⚠️ lire un défi INEXISTANT est refusé proprement, sans faire planter la règle', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(clientDb, 'challenges', 'defi-jamais-cree')));
  });

  it('⚠️ un défi supprimé en cours de route n\'avorte pas la transaction de validation', async () => {
    // Reproduit le scénario exact : le client a le défi en mémoire (cache), le document
    // n'existe plus côté serveur, et la transaction du flush tente de le lire.
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(runTransaction(clientDb, async (tx) => {
      const snap = await tx.get(doc(clientDb, 'challenges', 'defi-supprime'));
      // Le code de production ignore un défi disparu plutôt que d'écrire dessus.
      if (snap.exists()) tx.set(doc(clientDb, 'challenges', 'defi-supprime'), {}, { merge: true });
    }));
  });

  it('un défi TERMINÉ reste lisible par ses participants (plus jouable ≠ illisible)', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), {
        ...baseChallenge, status: 'termine', winner_uid: CLIENT_UID,
      });
    });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(clientDb, 'challenges', 'defi-1')));
  });

  it('un non-participant ne peut toujours pas lire un défi EXISTANT', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'challenges', 'defi-1'), baseChallenge);
    });
    const etrangerDb = testEnv.authenticatedContext('client-3').firestore();
    await assertFails(getDoc(doc(etrangerDb, 'challenges', 'defi-1')));
  });
});

describe('client_badges : auto-attribution des badges couleur par le client', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'badges', 'badge-auto'), {
        name: 'Duke of the Bloc', type: 'automatic',
        color: 'rouge', criteria: { color: 'rouge', count: '1' },
      });
      await setDoc(doc(db, 'badges', 'badge-manuel'), {
        name: 'Débutant', type: 'manual', criteria: 'Participe à 5 séances',
      });
      // ✅ PLAN-anecdote-methodes-missions.md §C.6 : badge de mission, sans couleur/critère.
      await setDoc(doc(db, 'badges', 'badge-missions'), {
        name: 'Toutes missions', type: 'mission',
      });
    });
  });

  const autoPayload = (uid: string, badgeId: string) => ({
    userId: uid,
    badgeId,
    awardedAt: new Date().toISOString(),
    awardedBy: 'auto',
    awardedByName: 'Attribution automatique',
  });

  it('le client peut s\'auto-attribuer un badge type:automatic (ID canonique)', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(setDoc(
      doc(db, 'client_badges', `${CLIENT_UID}_badge-auto`),
      autoPayload(CLIENT_UID, 'badge-auto'),
    ));
  });

  it('le client peut s\'auto-attribuer un badge type:mission (§C.6)', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(setDoc(
      doc(db, 'client_badges', `${CLIENT_UID}_badge-missions`),
      autoPayload(CLIENT_UID, 'badge-missions'),
    ));
  });

  it('refuse un badge type:manual', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(
      doc(db, 'client_badges', `${CLIENT_UID}_badge-manuel`),
      autoPayload(CLIENT_UID, 'badge-manuel'),
    ));
  });

  it('refuse un badge inexistant', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(
      doc(db, 'client_badges', `${CLIENT_UID}_badge-fantome`),
      autoPayload(CLIENT_UID, 'badge-fantome'),
    ));
  });

  it('refuse l\'auto-attribution pour un autre uid', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(
      doc(db, 'client_badges', `${OTHER_CLIENT_UID}_badge-auto`),
      autoPayload(OTHER_CLIENT_UID, 'badge-auto'),
    ));
  });

  it('refuse un ID de document non canonique', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(
      doc(db, 'client_badges', `${CLIENT_UID}_badge-auto_${Date.now()}`),
      autoPayload(CLIENT_UID, 'badge-auto'),
    ));
  });

  it('un badge auto-attribué reste non modifiable et non supprimable', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'client_badges', `${CLIENT_UID}_badge-auto`),
        autoPayload(CLIENT_UID, 'badge-auto'),
      );
    });
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(db, 'client_badges', `${CLIENT_UID}_badge-auto`), { awardedByName: 'Piraté' }));
    await assertFails(deleteDoc(doc(db, 'client_badges', `${CLIENT_UID}_badge-auto`)));
  });
});

// ✅ docs/plans/PLAN-etat-ludique-hors-users.md : état ludique par utilisateur (objectifs de la
// semaine, wallCounts, compteur/liste Roulette), lu ET écrit uniquement par son propriétaire
// — contrairement à "users", jamais par le staff (aucun écran staff n'en a besoin, voir le
// plan §5).
describe('user_ludic_state : lecture/écriture réservées au propriétaire', () => {
  it('le propriétaire peut créer/lire/écrire son propre document', async () => {
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(setDoc(doc(clientDb, 'user_ludic_state', CLIENT_UID), {
      wallCounts: { Dalle: 1 },
      rouletteChallengesCompleted: 1,
      updated_at: new Date().toISOString(),
    }));
    await assertSucceeds(getDoc(doc(clientDb, 'user_ludic_state', CLIENT_UID)));
  });

  it('un autre client ne peut ni lire ni écrire le document d\'un tiers', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'user_ludic_state', CLIENT_UID), { wallCounts: { Dalle: 1 } });
    });
    const otherDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertFails(getDoc(doc(otherDb, 'user_ludic_state', CLIENT_UID)));
    await assertFails(updateDoc(doc(otherDb, 'user_ludic_state', CLIENT_UID), { wallCounts: { Dalle: 99 } }));
  });

  it('le staff (admin/moniteur/ouvreur) n\'a pas non plus accès — champs sans lecteur staff', async () => {
    const moniteurDb = testEnv.authenticatedContext(MONITEUR_UID).firestore();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'user_ludic_state', CLIENT_UID), { wallCounts: { Dalle: 1 } });
    });
    await assertFails(getDoc(doc(moniteurDb, 'user_ludic_state', CLIENT_UID)));
  });

  it('un utilisateur non authentifié ne peut pas lire ou écrire', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'user_ludic_state', CLIENT_UID)));
    await assertFails(setDoc(doc(anonDb, 'user_ludic_state', CLIENT_UID), { wallCounts: {} }));
  });
});

// ✅ docs/plans/PLAN-premiers-ascensionnistes.md §2 : c'est ICI que se joue la faisabilité du chantier
// tel que conçu (liste sur le document du bloc, pas de sous-collection) — vérifie que la
// règle peut réellement empêcher la réécriture du préfixe existant, pas seulement contrôler
// la taille de la liste. Le premier test ("réécriture du préfixe") est celui qui aurait fait
// basculer vers la sous-collection si l'égalité de liste n'était pas supportée.
describe('boulders : firstAscents (premiers ascensionnistes)', () => {
  const BOULDER_ID = 'boulder-noir-1';
  const ascent = (uid: string, at = new Date().toISOString()) => ({ uid, displayName: 'Grimpeur', at });

  async function seedBoulder(overrides: Record<string, unknown> = {}) {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'boulders', BOULDER_ID), {
        type: 'daily',
        color: 'noir',
        wall: 'Dalle',
        number: '12',
        ...overrides,
      });
    });
  }

  it('le client peut ajouter SA PROPRE entrée quand la liste compte moins de 5 entrées', async () => {
    // ⚠️ L'entrée existante doit être le MÊME objet (même `at`) entre le seed et la mise à
    // jour — `isAppendOnly4` compare le préfixe par égalité de valeur, deux appels séparés à
    // `ascent()` produiraient deux timestamps différents et feraient échouer le test à tort.
    const firstEntry = ascent(OTHER_CLIENT_UID);
    await seedBoulder({ firstAscents: [firstEntry] });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      firstAscents: [firstEntry, ascent(CLIENT_UID)],
    }));
  });

  it('impossible d\'ajouter l\'entrée de quelqu\'un d\'autre', async () => {
    await seedBoulder({ firstAscents: [] });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      firstAscents: [ascent(OTHER_CLIENT_UID)],
    }));
  });

  it('⚠️ point décisif du plan : impossible de réécrire le préfixe existant', async () => {
    await seedBoulder({ firstAscents: [ascent('a'), ascent('b'), ascent('c')] });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    // Même taille finale (4) qu'un ajout légitime, mais le préfixe [a,b,c] est remplacé
    // par [x,y,z] plutôt que conservé — doit échouer même si la taille progresse de 1.
    await assertFails(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      firstAscents: [ascent('x'), ascent('y'), ascent('z'), ascent(CLIENT_UID)],
    }));
  });

  it('impossible d\'écrire quand la liste est déjà pleine (5 entrées)', async () => {
    await seedBoulder({ firstAscents: ['a', 'b', 'c', 'd', 'e'].map((u) => ascent(u)) });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      firstAscents: ['a', 'b', 'c', 'd', 'e'].map((u) => ascent(u)).concat(ascent(CLIENT_UID)),
    }));
  });

  it('impossible d\'ajouter plusieurs entrées en une seule écriture', async () => {
    await seedBoulder({ firstAscents: [] });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      firstAscents: [ascent(CLIENT_UID), ascent(OTHER_CLIENT_UID)],
    }));
  });

  it('impossible de retirer une entrée existante (liste raccourcie)', async () => {
    await seedBoulder({ firstAscents: [ascent('a'), ascent('b')] });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), { firstAscents: [ascent('a')] }));
  });

  it('impossible de modifier un autre champ du bloc dans la même écriture', async () => {
    await seedBoulder({ firstAscents: [] });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      firstAscents: [ascent(CLIENT_UID)],
      color: 'rose',
    }));
  });

  it('impossible d\'ajouter des champs superflus sur l\'entrée', async () => {
    await seedBoulder({ firstAscents: [] });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      firstAscents: [{ ...ascent(CLIENT_UID), score: 9999 }],
    }));
  });

  it('exclut un bloc de compétition (type "competition")', async () => {
    await seedBoulder({ type: 'competition', firstAscents: [] });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      firstAscents: [ascent(CLIENT_UID)],
    }));
  });

  it('exclut un bloc quotidien réutilisé activement en compétition (competition_active)', async () => {
    await seedBoulder({ competition_active: true, firstAscents: [] });
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      firstAscents: [ascent(CLIENT_UID)],
    }));
  });

  it('le staff (ouvreur/admin) garde son accès libre, y compris sur firstAscents', async () => {
    await seedBoulder({ firstAscents: [] });
    const moniteurDb = testEnv.authenticatedContext(MONITEUR_UID).firestore();
    // MONITEUR_UID n'a que le rôle "moniteur" dans ce fixture, pas ouvreur/admin —
    // confirme que le rôle staff générique ne suffit pas, seuls ouvreur/admin sont exemptés.
    await assertFails(updateDoc(doc(moniteurDb, 'boulders', BOULDER_ID), { color: 'rose' }));

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'ouvreur-1'), { roles: ['ouvreur'] });
    });
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertSucceeds(updateDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      firstAscents: [ascent('a'), ascent('b'), ascent('c'), ascent('d'), ascent('e'), ascent('f')],
    }));
  });
});

// ✅ docs/plans/PLAN-ouvreur-createur-bloc.md §5/§8 : la règle ne peut pas empêcher un ouvreur de
// désigner à tort un autre ouvreur (contrôle social, assumé par le plan) — elle empêche
// seulement un uid inventé ou un compte qui n'a pas le rôle ouvreur, et ne doit jamais
// planter sur `openedBy` absent/null (piège V2.27 : resource.data.get(...) sans défaut).
describe('boulders : openedBy (attribution à un ouvreur)', () => {
  const BOULDER_ID = 'boulder-attribution-1';

  async function seedOuvreurs() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'ouvreur-1'), { roles: ['ouvreur'] });
      // ✅ Compte legacy au champ scalaire `role` (pas `roles[]`) — la fusion doit marcher
      // aussi côté règles (hasRoleUid), pas seulement côté fusion des requêtes clientes.
      await setDoc(doc(context.firestore(), 'users', 'ouvreur-legacy'), { role: 'ouvreur' });
    });
  }

  it('un ouvreur peut créer un bloc avec un openedBy valide (rôle porté par roles[])', async () => {
    await seedOuvreurs();
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertSucceeds(setDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
      openedBy: { uid: 'ouvreur-1', displayName: 'Ouvreur Un' },
    }));
  });

  it('un ouvreur peut créer un bloc avec un openedBy valide (rôle legacy scalaire)', async () => {
    await seedOuvreurs();
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertSucceeds(setDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
      openedBy: { uid: 'ouvreur-legacy', displayName: 'Ouvreur Historique' },
    }));
  });

  it('openedBy absent ou null est accepté (valeur par défaut légitime)', async () => {
    await seedOuvreurs();
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertSucceeds(setDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
    }));
    await assertSucceeds(updateDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), { openedBy: null }));
  });

  it('rejette un uid qui n\'a pas le rôle ouvreur', async () => {
    await seedOuvreurs();
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertFails(setDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
      openedBy: { uid: CLIENT_UID, displayName: 'Pas un ouvreur' },
    }));
  });

  it('rejette un uid inventé', async () => {
    await seedOuvreurs();
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertFails(setDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
      openedBy: { uid: 'uid-qui-n-existe-pas', displayName: 'Fantôme' },
    }));
  });

  it('un ouvreur peut corriger l\'attribution d\'un bloc existant après coup', async () => {
    await seedOuvreurs();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'boulders', BOULDER_ID), {
        type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
        openedBy: { uid: 'ouvreur-1', displayName: 'Ouvreur Un' },
      });
    });
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertSucceeds(updateDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      openedBy: { uid: 'ouvreur-legacy', displayName: 'Ouvreur Historique' },
    }));
  });

  it('un client ne peut toujours pas écrire sur boulders (hors firstAscents)', async () => {
    await seedOuvreurs();
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(clientDb, 'boulders', BOULDER_ID), {
      type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
      openedBy: { uid: 'ouvreur-1', displayName: 'Ouvreur Un' },
    }));
  });
});

// ✅ docs/plans/PLAN-anecdote-methodes-missions.md §A.4 : `boulders` est chargé en masse par
// mur, donc le plafond de 300 caractères doit être une vraie limite serveur, pas seulement
// un confort de formulaire. Piège V2.27 : ne jamais planter sur un champ absent/null.
describe('boulders : openerNote (anecdote d\'ouvreur)', () => {
  const BOULDER_ID = 'boulder-anecdote-1';

  async function seedOuvreur() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'ouvreur-1'), { roles: ['ouvreur'] });
    });
  }

  it('un ouvreur peut créer un bloc avec une note de 300 caractères ou moins', async () => {
    await seedOuvreur();
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertSucceeds(setDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
      openerNote: 'a'.repeat(300),
    }));
  });

  it('rejette une note de plus de 300 caractères, à la création', async () => {
    await seedOuvreur();
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertFails(setDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
      openerNote: 'a'.repeat(301),
    }));
  });

  it('rejette une note de plus de 300 caractères, en modification', async () => {
    await seedOuvreur();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'boulders', BOULDER_ID), {
        type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
      });
    });
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertFails(updateDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      openerNote: 'a'.repeat(301),
    }));
  });

  it('openerNote absente ou null est acceptée (valeur par défaut légitime)', async () => {
    await seedOuvreur();
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertSucceeds(setDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      type: 'daily', wall: 'Dalle', number: 1, color: 'jaune',
    }));
    await assertSucceeds(updateDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), { openerNote: null }));
  });
});

// ✅ docs/plans/PLAN-anecdote-methodes-missions.md §B.5 : forme du vote (client_boulder_results.methods).
describe('client_boulder_results : methods (carnet de méthodes)', () => {
  const RESULT_ID = `${CLIENT_UID}_boulder-methodes-forme`;

  async function seedResult() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'client_boulder_results', RESULT_ID), {
        userId: CLIENT_UID, boulderId: 'boulder-methodes-forme', success: true, attempts: 1,
      });
    });
  }

  it('le propriétaire peut écrire jusqu\'à 3 méthodes du vocabulaire', async () => {
    await seedResult();
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(updateDoc(doc(clientDb, 'client_boulder_results', RESULT_ID), {
      methods: ['dynamique', 'pince', 'opposition'],
    }));
  });

  it('rejette plus de 3 méthodes', async () => {
    await seedResult();
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'client_boulder_results', RESULT_ID), {
      methods: ['dynamique', 'pince', 'opposition', 'coordination'],
    }));
  });

  it('rejette une méthode hors vocabulaire', async () => {
    await seedResult();
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(clientDb, 'client_boulder_results', RESULT_ID), {
      methods: ['pas-une-vraie-methode'],
    }));
  });

  it('methods absente ou vide est acceptée', async () => {
    await seedResult();
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(updateDoc(doc(clientDb, 'client_boulder_results', RESULT_ID), { methods: [] }));
  });
});

// ✅ docs/plans/PLAN-anecdote-methodes-missions.md §B — le point décisif (§B.5) est la
// validation du DELTA appliqué à boulders.methodCounts/methodVotes par rapport au vote
// précédent du grimpeur (client_boulder_results.methods). Ces tests vérifient en particulier
// que get() dans une règle, DANS une transaction, voit l'état D'AVANT la transaction — jamais
// l'écriture jumelle faite dans la MÊME transaction sur l'autre document (vérifié ici, pas
// supposé) : c'est cette propriété qui permet à methodVoteWrite.ts d'écrire les deux
// documents atomiquement sans que la règle ne finisse par se comparer à elle-même.
describe('boulders : methodCounts / methodVotes (carnet de méthodes)', () => {
  const BOULDER_ID = 'boulder-methodes-1';
  const clientResultPath = (uid: string) => ['client_boulder_results', `${uid}_${BOULDER_ID}`] as const;

  async function seedBoulder(overrides: Record<string, unknown> = {}) {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'boulders', BOULDER_ID), {
        type: 'daily', color: 'rouge', wall: 'Dalle', number: 5,
        ...overrides,
      });
    });
  }

  async function seedClientResult(uid: string, methods: string[] | undefined) {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const [col, id] = clientResultPath(uid);
      await setDoc(doc(context.firestore(), col, id), {
        userId: uid, boulderId: BOULDER_ID, success: true, attempts: 1,
        ...(methods !== undefined ? { methods } : {}),
      });
    });
  }

  // Reproduit exactement ce que fait ClientDaily.tsx via runReadThenWriteTransaction /
  // methodVoteWrite.ts : les deux documents écrits dans UNE SEULE transaction.
  function voteViaTransaction(
    clientDb: Firestore,
    uid: string,
    newMethods: string[],
    methodCountsPatch: Record<string, number>,
    methodVotes: number
  ) {
    const [col, id] = clientResultPath(uid);
    return runTransaction(clientDb, async (tx) => {
      tx.set(doc(clientDb, col, id), { methods: newMethods }, { merge: true });
      tx.set(doc(clientDb, 'boulders', BOULDER_ID), { methodCounts: methodCountsPatch, methodVotes }, { merge: true });
    });
  }

  it('premier vote : jusqu\'à 3 méthodes en une fois, methodVotes passe à 1', async () => {
    await seedBoulder();
    await seedClientResult(CLIENT_UID, []);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(voteViaTransaction(clientDb, CLIENT_UID, ['dynamique', 'pince'], { dynamique: 1, pince: 1 }, 1));
  });

  it('rejette plus de 3 méthodes en un seul vote', async () => {
    await seedBoulder();
    await seedClientResult(CLIENT_UID, []);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(voteViaTransaction(
      clientDb, CLIENT_UID,
      ['dynamique', 'pince', 'opposition', 'coordination'],
      { dynamique: 1, pince: 1, opposition: 1, coordination: 1 },
      1
    ));
  });

  it('rejette une clé de methodCounts hors vocabulaire', async () => {
    await seedBoulder();
    await seedClientResult(CLIENT_UID, []);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(voteViaTransaction(clientDb, CLIENT_UID, ['dynamique'], { 'pas-une-vraie-methode': 1 }, 1));
  });

  it('rejette un delta de plus d\'un cran sur une même clé', async () => {
    await seedBoulder();
    await seedClientResult(CLIENT_UID, []);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(voteViaTransaction(clientDb, CLIENT_UID, ['dynamique'], { dynamique: 2 }, 1));
  });

  it('rejette le retrait d\'une méthode que ce grimpeur n\'a jamais votée', async () => {
    await seedBoulder({ methodCounts: { dynamique: 1 }, methodVotes: 1 });
    await seedClientResult(CLIENT_UID, []); // ce grimpeur n'a lui-même jamais voté
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(voteViaTransaction(clientDb, CLIENT_UID, [], { dynamique: 0 }, 0));
  });

  it('⚠️ point décisif : un grimpeur ne peut pas retirer une méthode votée par un AUTRE grimpeur', async () => {
    // CLIENT_UID a déjà voté "dynamique" ; OTHER_CLIENT_UID n'a jamais voté sur ce bloc.
    await seedBoulder({ methodCounts: { dynamique: 1 }, methodVotes: 1 });
    await seedClientResult(CLIENT_UID, ['dynamique']);
    await seedClientResult(OTHER_CLIENT_UID, []);
    const otherDb = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertFails(voteViaTransaction(otherDb, OTHER_CLIENT_UID, [], { dynamique: 0 }, 0));
  });

  it('modification de vote : décrémente l\'ancienne méthode, incrémente la nouvelle, methodVotes inchangé (§B.6)', async () => {
    await seedBoulder({ methodCounts: { dynamique: 1 }, methodVotes: 1 });
    await seedClientResult(CLIENT_UID, ['dynamique']);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(voteViaTransaction(clientDb, CLIENT_UID, ['pince'], { dynamique: 0, pince: 1 }, 1));
  });

  it('rejette une modification de vote qui touche à tort methodVotes', async () => {
    await seedBoulder({ methodCounts: { dynamique: 1 }, methodVotes: 1 });
    await seedClientResult(CLIENT_UID, ['dynamique']);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(voteViaTransaction(clientDb, CLIENT_UID, ['pince'], { dynamique: 0, pince: 1 }, 2));
  });

  it('retrait complet : decrémente et fait redescendre methodVotes', async () => {
    await seedBoulder({ methodCounts: { dynamique: 1 }, methodVotes: 1 });
    await seedClientResult(CLIENT_UID, ['dynamique']);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(voteViaTransaction(clientDb, CLIENT_UID, [], { dynamique: 0 }, 0));
  });

  it('exclut un bloc de compétition (type "competition")', async () => {
    await seedBoulder({ type: 'competition' });
    await seedClientResult(CLIENT_UID, []);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(voteViaTransaction(clientDb, CLIENT_UID, ['dynamique'], { dynamique: 1 }, 1));
  });

  it('exclut un bloc quotidien réutilisé activement en compétition (competition_active)', async () => {
    await seedBoulder({ competition_active: true });
    await seedClientResult(CLIENT_UID, []);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(voteViaTransaction(clientDb, CLIENT_UID, ['dynamique'], { dynamique: 1 }, 1));
  });

  it('le staff (ouvreur/admin) garde son accès libre sur boulders, y compris methodCounts', async () => {
    await seedBoulder();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', 'ouvreur-1'), { roles: ['ouvreur'] });
    });
    const ouvreurDb = testEnv.authenticatedContext('ouvreur-1').firestore();
    await assertSucceeds(updateDoc(doc(ouvreurDb, 'boulders', BOULDER_ID), {
      methodCounts: { dynamique: 42 }, methodVotes: 42,
    }));
  });
});

// ========== Voies clients (2026-12-09-CN-plan-voies-clients-et-spray-wall.md §4) ==========
// ⚠️ Ces tests sont la SEULE façon de vérifier les règles : le langage des règles Firestore
// n'est ni compilé par `tsc` ni couvert par `npm test`, et une clause fausse n'échoue qu'en
// production, sur un refus silencieux au pied du mur.
describe('client_routes : voies tracées par les grimpeurs', () => {
  const OUVREUR_UID = 'ouvreur-voies';
  const ADMIN_UID = 'admin-voies';

  const panValide = (surcharge: Record<string, unknown> = {}) => ({
    wall: 'Dévers 40°',
    position: 'centre',
    photo_public_id: 'blocabrac/sections/spray-1',
    start_holds: [{ x: 0.1, y: 0.9 }, { x: 0.2, y: 0.88 }],
    holds: Array.from({ length: 8 }, (_, i) => ({ x: 0.2 + i * 0.07, y: 0.8 - i * 0.07 })),
    end_holds: [{ x: 0.85, y: 0.12 }],
    ...surcharge,
  });

  const voieValide = (uid: string, surcharge: Record<string, unknown> = {}) => ({
    wall: 'Dévers 40°',
    name: 'La traversée du mardi',
    created_by: uid,
    creator_name: 'Léa M.',
    proposed_grade: 'bleu',
    movement_note: 'Crochet de talon sur la grosse prise.',
    course_only: false,
    is_active: true,
    pans: [panValide()],
    ...surcharge,
  });

  const seedStaff = async (): Promise<void> => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'users', OUVREUR_UID), { roles: ['ouvreur', 'client'] });
      await setDoc(doc(db, 'users', ADMIN_UID), { roles: ['admin', 'client'] });
    });
  };

  const seedVoie = async (uid: string, surcharge: Record<string, unknown> = {}): Promise<void> => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'client_routes', 'route-1'), voieValide(uid, surcharge));
    });
  };

  it('un grimpeur crée sa voie sous son propre nom', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(setDoc(doc(db, 'client_routes', 'route-1'), voieValide(CLIENT_UID)));
  });

  it("refuse une voie créée au nom de quelqu'un d'autre", async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(db, 'client_routes', 'route-1'), voieValide(OTHER_CLIENT_UID)));
  });

  it('refuse un visiteur non authentifié, en lecture comme en écriture', async () => {
    await seedVoie(CLIENT_UID);
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'client_routes', 'route-1')));
    await assertFails(setDoc(doc(db, 'client_routes', 'route-2'), voieValide(CLIENT_UID)));
  });

  it('laisse tout compte authentifié LIRE les voies des autres — une voie est faite pour être trouvée', async () => {
    await seedVoie(CLIENT_UID);
    const db = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(db, 'client_routes', 'route-1')));
  });

  // ⚠️ REFUS, jamais normalisation : une cotation hors des huit couleurs canoniques est
  // refusée. La production porte déjà sept blocs à `difficulty` non canonique, et ce champ-ci
  // est écrit par les clients — donc à l'échelle de la salle.
  it.each(['noire', 'Rouge', 'mystere', '7a', ''])(
    'refuse la cotation non canonique « %s »',
    async (grade) => {
      const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
      await assertFails(
        setDoc(doc(db, 'client_routes', 'route-1'), voieValide(CLIENT_UID, { proposed_grade: grade }))
      );
    }
  );

  it('accepte les huit couleurs canoniques', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    const couleurs = ['jaune', 'vert', 'bleu', 'violet', 'rouge', 'noir', 'blanc', 'rose'];
    // Taille d'abord : une liste amputée passerait verte en ne vérifiant que ce qui reste.
    expect(couleurs).toHaveLength(8);
    for (const couleur of couleurs) {
      await assertSucceeds(
        setDoc(doc(db, 'client_routes', `route-${couleur}`), voieValide(CLIENT_UID, { proposed_grade: couleur }))
      );
    }
  });

  it('refuse un nom vide et un nom au-delà de 60 caractères', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(db, 'client_routes', 'r-vide'), voieValide(CLIENT_UID, { name: '' })));
    await assertFails(
      setDoc(doc(db, 'client_routes', 'r-long'), voieValide(CLIENT_UID, { name: 'x'.repeat(61) }))
    );
    await assertSucceeds(
      setDoc(doc(db, 'client_routes', 'r-pile'), voieValide(CLIENT_UID, { name: 'x'.repeat(60) }))
    );
  });

  it('refuse une note de mouvement au-delà de 300 caractères, et accepte null', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(
      setDoc(doc(db, 'client_routes', 'r-note'), voieValide(CLIENT_UID, { movement_note: 'n'.repeat(301) }))
    );
    await assertSucceeds(
      setDoc(doc(db, 'client_routes', 'r-null'), voieValide(CLIENT_UID, { movement_note: null }))
    );
  });

  // 🔴 Le plafond de prises borne la TAILLE DU DOCUMENT, et c'est le vrai enjeu :
  // `client_routes` est chargé en masse par mur, donc une liste sans borne reproduirait le
  // problème de coût qui a fait sortir les images base64 des documents de blocs.
  it('refuse plus de 40 prises marquées sur une section', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    const trop = panValide({ holds: Array.from({ length: 40 }, (_, i) => ({ x: i / 40, y: 0.5 })) });
    await assertFails(setDoc(doc(db, 'client_routes', 'r-trop'), voieValide(CLIENT_UID, { pans: [trop] })));
  });

  it('refuse une position de section hors du vocabulaire clos', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(
      setDoc(doc(db, 'client_routes', 'r-pos'), voieValide(CLIENT_UID, { pans: [panValide({ position: 'milieu' })] }))
    );
  });

  it('refuse un pan sans identifiant de photo — une voie sans ancre ne peut jamais mourir', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(
      setDoc(doc(db, 'client_routes', 'r-ancre'), voieValide(CLIENT_UID, { pans: [panValide({ photo_public_id: '' })] }))
    );
  });

  it('accepte une voie inter-murs à deux sections, et refuse au-delà de trois', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    const deux = [
      panValide({ wall: 'Güllich', position: 'droit', photo_public_id: 'p-gul' }),
      panValide({ wall: 'Réta Adultes', position: 'gauche', photo_public_id: 'p-reta' }),
    ];
    await assertSucceeds(
      setDoc(doc(db, 'client_routes', 'r-inter'), voieValide(CLIENT_UID, { wall: 'Güllich', pans: deux }))
    );
    const quatre = [...deux, panValide({ position: 'centre' }), panValide({ position: 'gauche' })];
    await assertFails(
      setDoc(doc(db, 'client_routes', 'r-quatre'), voieValide(CLIENT_UID, { pans: quatre }))
    );
  });

  it('refuse une voie sans aucun pan', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(db, 'client_routes', 'r-nopan'), voieValide(CLIENT_UID, { pans: [] })));
  });

  it('un créateur corrige sa voie, mais ne peut pas en changer le propriétaire', async () => {
    await seedVoie(CLIENT_UID);
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(updateDoc(doc(db, 'client_routes', 'route-1'), { name: 'Nouveau nom' }));
    await assertFails(updateDoc(doc(db, 'client_routes', 'route-1'), { created_by: OTHER_CLIENT_UID }));
  });

  it("un autre grimpeur ne peut ni modifier ni supprimer la voie de quelqu'un", async () => {
    await seedVoie(CLIENT_UID);
    const db = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertFails(updateDoc(doc(db, 'client_routes', 'route-1'), { name: 'Piraté' }));
    await assertFails(updateDoc(doc(db, 'client_routes', 'route-1'), { is_active: false }));
    await assertFails(deleteDoc(doc(db, 'client_routes', 'route-1')));
  });

  it("l'ouvreur RETIRE une voie, et SEULEMENT ça", async () => {
    await seedStaff();
    await seedVoie(CLIENT_UID);
    const db = testEnv.authenticatedContext(OUVREUR_UID).firestore();
    await assertSucceeds(updateDoc(doc(db, 'client_routes', 'route-1'), { is_active: false }));
    // ⚠️ Le périmètre du geste de modération est tenu par la RÈGLE, pas par l'écran : un
    // ouvreur ne réécrit ni le nom, ni la note, ni la cotation de quelqu'un d'autre.
    await assertFails(updateDoc(doc(db, 'client_routes', 'route-1'), { name: 'Renommée par le staff' }));
    await assertFails(updateDoc(doc(db, 'client_routes', 'route-1'), { proposed_grade: 'rose' }));
    await assertFails(
      updateDoc(doc(db, 'client_routes', 'route-1'), { is_active: false, name: 'Et renommée' })
    );
  });

  it('le créateur supprime sa voie, et un admin aussi', async () => {
    await seedStaff();
    await seedVoie(CLIENT_UID);
    const clientDb = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(deleteDoc(doc(clientDb, 'client_routes', 'route-1')));
    await seedVoie(CLIENT_UID);
    const adminDb = testEnv.authenticatedContext(ADMIN_UID).firestore();
    await assertSucceeds(deleteDoc(doc(adminDb, 'client_routes', 'route-1')));
  });

  it("l'ouvreur ne SUPPRIME pas une voie : son chemin de retrait est is_active", async () => {
    // ⚠️ Même invariant que les blocs : une voie périmée reste, elle ne s'affiche plus. Son
    // créateur doit pouvoir la retrouver, et une remise à zéro mal faite se répare.
    await seedStaff();
    await seedVoie(CLIENT_UID);
    const db = testEnv.authenticatedContext(OUVREUR_UID).firestore();
    await assertFails(deleteDoc(doc(db, 'client_routes', 'route-1')));
  });
});

describe('client_route_ascents : une ascension par grimpeur, écrite par lui-même', () => {
  const ROUTE_ID = 'route-1';
  const ascension = (uid: string, surcharge: Record<string, unknown> = {}) => ({
    user_id: uid,
    route_id: ROUTE_ID,
    success: true,
    attempts: 3,
    proposed_grade: 'violet',
    note: 'Dur pour la taille.',
    ...surcharge,
  });

  it('un grimpeur enregistre son ascension sous son identifiant déterministe', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(
      setDoc(doc(db, 'client_route_ascents', `${CLIENT_UID}_${ROUTE_ID}`), ascension(CLIENT_UID))
    );
  });

  it("refuse une ascension posée sous l'identifiant d'un autre grimpeur", async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(
      setDoc(doc(db, 'client_route_ascents', `${OTHER_CLIENT_UID}_${ROUTE_ID}`), ascension(OTHER_CLIENT_UID))
    );
    // Et un identifiant qui ne correspond pas à la voie annoncée : la règle le recoupe sans
    // aucune lecture supplémentaire, c'est tout l'intérêt de l'identifiant déterministe.
    await assertFails(
      setDoc(doc(db, 'client_route_ascents', `${CLIENT_UID}_autre-voie`), ascension(CLIENT_UID))
    );
  });

  it('accepte un échec sans nombre d’essais, et refuse un essai nul ou négatif', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    const id = `${CLIENT_UID}_${ROUTE_ID}`;
    await assertSucceeds(
      setDoc(doc(db, 'client_route_ascents', id), ascension(CLIENT_UID, { success: false, attempts: null }))
    );
    await assertFails(
      setDoc(doc(db, 'client_route_ascents', id), ascension(CLIENT_UID, { attempts: 0 }))
    );
    await assertFails(
      setDoc(doc(db, 'client_route_ascents', id), ascension(CLIENT_UID, { attempts: -3 }))
    );
  });

  it('refuse une cotation non canonique et une note trop longue', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    const id = `${CLIENT_UID}_${ROUTE_ID}`;
    await assertFails(
      setDoc(doc(db, 'client_route_ascents', id), ascension(CLIENT_UID, { proposed_grade: 'noire' }))
    );
    await assertFails(
      setDoc(doc(db, 'client_route_ascents', id), ascension(CLIENT_UID, { note: 'x'.repeat(301) }))
    );
    await assertSucceeds(
      setDoc(doc(db, 'client_route_ascents', id), ascension(CLIENT_UID, { proposed_grade: null, note: null }))
    );
  });

  it('laisse tout compte authentifié lire les ascensions — c’est la cotation de consensus', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'client_route_ascents', `${CLIENT_UID}_${ROUTE_ID}`),
        ascension(CLIENT_UID)
      );
    });
    const db = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(db, 'client_route_ascents', `${CLIENT_UID}_${ROUTE_ID}`)));
  });

  it("un autre grimpeur ne peut pas réécrire ni supprimer l'ascension de quelqu'un", async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), 'client_route_ascents', `${CLIENT_UID}_${ROUTE_ID}`),
        ascension(CLIENT_UID)
      );
    });
    const db = testEnv.authenticatedContext(OTHER_CLIENT_UID).firestore();
    await assertFails(
      updateDoc(doc(db, 'client_route_ascents', `${CLIENT_UID}_${ROUTE_ID}`), { success: false })
    );
    await assertFails(deleteDoc(doc(db, 'client_route_ascents', `${CLIENT_UID}_${ROUTE_ID}`)));
  });
});

describe('app_config/murs : qui écrit le mode des murs', () => {
  const OUVREUR_UID = 'ouvreur-murs';
  const patch = { walls: { 'Dévers 40°': { voies_ouvertes: true } } };

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users', OUVREUR_UID), { roles: ['ouvreur', 'client'] });
    });
  });

  it("l'ouvreur écrit le document des murs — c'est lui qui remet un mur à zéro", async () => {
    const db = testEnv.authenticatedContext(OUVREUR_UID).firestore();
    await assertSucceeds(setDoc(doc(db, 'app_config', 'murs'), patch, { merge: true }));
  });

  // 🔴 L'ouverture est bornée au SEUL identifiant concerné, jamais à la collection : la
  // fenêtre de saison (`classement_saison`) décide qui se qualifie pour la Finale, et elle
  // reste réservée à l'admin.
  it("l'ouvreur n'écrit AUCUN autre document de configuration", async () => {
    const db = testEnv.authenticatedContext(OUVREUR_UID).firestore();
    await assertFails(
      setDoc(doc(db, 'app_config', 'classement_saison'), { debut: '2026-11-01' }, { merge: true })
    );
  });

  it('un client ordinaire ne peut pas changer le mode d’un mur', async () => {
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertFails(setDoc(doc(db, 'app_config', 'murs'), patch, { merge: true }));
  });

  it('tout compte authentifié peut LIRE le mode des murs', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'app_config', 'murs'), patch);
    });
    const db = testEnv.authenticatedContext(CLIENT_UID).firestore();
    await assertSucceeds(getDoc(doc(db, 'app_config', 'murs')));
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════════
// LECTURE D'UNE SÉANCE : mener le groupe est un titre, au même rang qu'avoir créé la séance
// ═══════════════════════════════════════════════════════════════════════════════════════
//
// 🔴 `moniteurId` ouvrait `update` et `delete` mais PAS `read` : celui qui mène un groupe
// pouvait modifier et supprimer une séance qu'il n'avait pas le droit de lire. Alice crée le
// groupe, un collègue crée la séance, et le relevé de ses propres élèves lui était refusé.
describe('courses : lecture par le moniteur qui mène le groupe', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      // Une séance du MÊME groupe, créée par quelqu'un d'autre : c'est tout le cas.
      await setDoc(doc(context.firestore(), 'courses', 'course-collegue'), {
        createdBy: 'un-collegue',
        groupId: GROUP_ID,
        title: 'Séance du collègue',
        date: '2026-07-22',
        Participants: [CLIENT_UID],
        optedOut: [],
      });
      // Et une séance d'un groupe qu'il ne mène pas, pour que la liste ci-dessous ait quelque
      // chose à NE PAS rendre : une requête qui ne pourrait rien exclure ne prouverait rien.
      await setDoc(doc(context.firestore(), 'Groups', 'group-ailleurs'), {
        createdBy: MONITEUR_ETRANGER_UID,
        moniteurId: MONITEUR_ETRANGER_UID,
        students: [OTHER_CLIENT_UID],
      });
      await setDoc(doc(context.firestore(), 'courses', 'course-ailleurs'), {
        createdBy: MONITEUR_ETRANGER_UID,
        groupId: 'group-ailleurs',
        title: 'Séance d’ailleurs',
        date: '2026-07-23',
        Participants: [OTHER_CLIENT_UID],
        optedOut: [],
      });
    });
  });

  it('autorise la lecture de la séance d’un collègue sur un groupe qu’il mène', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'Groups', GROUP_ID), { moniteurId: MONITEUR_MENEUR_UID });
    });
    const db = testEnv.authenticatedContext(MONITEUR_MENEUR_UID).firestore();
    await assertSucceeds(getDoc(doc(db, 'courses', 'course-collegue')));
  });

  it('autorise la REQUÊTE par groupId, c’est-à-dire ce que l’écran fait vraiment', async () => {
    // ⚠️ Une permission sur un `get` ne se transporte pas à un `list` : le moteur évalue la
    // règle sur chaque document rendu, et un seul refus fait échouer toute la requête. C'est
    // la requête qu'il faut exercer, pas sa voisine.
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'Groups', GROUP_ID), { moniteurId: MONITEUR_MENEUR_UID });
    });
    const db = testEnv.authenticatedContext(MONITEUR_MENEUR_UID).firestore();
    const snap = await assertSucceeds(
      getDocs(query(collection(db, 'courses'), where('groupId', 'in', [GROUP_ID])))
    );
    // La TAILLE avant l'identité : sans elle, « la requête a réussi » ne dirait pas ce qu'elle a rendu.
    expect(snap.size).toBe(2);
    expect(snap.docs.map((d) => d.id).sort()).toEqual(['course-1', 'course-collegue']);
  });

  it('refuse toujours un moniteur sans aucun lien avec le groupe', async () => {
    // Le garde de la clause : elle ne doit pas ouvrir `courses` à tous les moniteurs.
    const db = testEnv.authenticatedContext(MONITEUR_ETRANGER_UID).firestore();
    await assertFails(getDoc(doc(db, 'courses', 'course-collegue')));
    await assertFails(getDocs(query(collection(db, 'courses'), where('groupId', 'in', [GROUP_ID]))));
  });

  it('refuse la requête dès qu’UN seul groupe demandé ne lui appartient pas', async () => {
    // ⚠️ Une requête `in` est tout-ou-rien : demander un groupe de trop ne rend pas « le reste »,
    // elle échoue entièrement. C'est pourquoi l'écran ne demande que les groupes qu'il a lus.
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'Groups', GROUP_ID), { moniteurId: MONITEUR_MENEUR_UID });
    });
    const db = testEnv.authenticatedContext(MONITEUR_MENEUR_UID).firestore();
    await assertFails(
      getDocs(query(collection(db, 'courses'), where('groupId', 'in', [GROUP_ID, 'group-ailleurs'])))
    );
  });
});
