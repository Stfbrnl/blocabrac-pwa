import React, { useState, useEffect, useRef } from 'react';
import { useAuthState } from 'react-firebase-hooks/auth';
import { auth, db } from '../../../services/firebaseConfig';
import { useParams, useNavigate } from 'react-router-dom';
import {
  collection, query, where, getDocs, doc, setDoc, getDoc, updateDoc, arrayUnion, arrayRemove
} from 'firebase/firestore';
import {
  Container, Typography, Box, CircularProgress, Alert,
  Paper, Card, CardContent, CardMedia, Button,
  FormControl, InputLabel, Select, MenuItem, TextField, Chip
} from '@mui/material';
import { getSessionStatus, type SessionStatus } from '../../../utils/courseSessionStatus';
import { calculateDailyPoints } from '../../../utils/climbingPoints';
import { getBoulderImageUrl } from '../../../services/imageStorage';
import { useDebouncedFlushQueue } from '../../../utils/useDebouncedFlushQueue';
// ✅ Remplace une table `levelColors` recopiée ici : les teintes viennent de `colorGrades`
// (config/gymConfig.ts), source unique, et la couleur du texte est choisie pour être lisible.
import { boulderColorChipSx } from '../../../utils/boulderColorDisplay';

interface Exercise {
  id: string;
  name: string;
  description: string;
  difficulty: string;
  instructions?: string;
  image_base64?: string;
  type: 'validation' | 'data';
  dataFields?: { label: string; type: 'number' | 'text' | 'time' }[];
}

interface MiniCompetitionBoulder {
  id: string;
  wall: string;
  number: number | string;
  color?: string;
  image_base64?: string;
  image_public_id?: string;
  is_child_route?: boolean;
}

interface MiniCompetition {
  id: string;
  name: string;
  boulders: MiniCompetitionBoulder[];
}

interface Session {
  id: string;
  name: string;
  description: string;
  date: string;
  time: string;
  moniteurId: string;
  groupId: string;
  activatedAt?: string;
  archivedAt?: string;
  Participants: string[];
  optedOut: string[];
  exercisesCount: number;
  exercises: Exercise[];
  miniCompetitionsCount: number;
  miniCompetitions: MiniCompetition[];
}

interface ValidationResult {
  success?: boolean;
  attempts?: number;
  data?: Record<string, string | number>;
}

interface BoulderValidationResult {
  success?: boolean;
  attempts?: number;
  /**
   * ⚠️ La couleur FIGÉE à la validation, relue depuis `client_course_results` — jamais la
   * couleur courante du bloc. C'est elle qui a produit les points, et c'est elle que le
   * classement du moniteur utilise. Sans elle, les deux écrans se contredisaient dès qu'un
   * bloc était recoté après la séance : mesuré le 18/10/2026 sur la même validation, 80 pts
   * chez la monitrice (bleu, figé) contre 900 pts chez l'élève (rose, relu en direct).
   * Absente sur un résultat écrit avant ce correctif : on se replie alors sur le bloc.
   */
  boulderColor?: string;
}

const statusLabels: Record<SessionStatus, string> = {
  scheduled: 'À venir',
  active: 'Active',
  archived: 'Archivée',
};

const ClientCourseSession: React.FC = () => {
  const [user, loadingAuth] = useAuthState(auth);
  const { sessionId } = useParams<{ sessionId: string }>();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [validationResults, setValidationResults] = useState<Record<string, ValidationResult>>({});
  const [boulderResults, setBoulderResults] = useState<Record<string, BoulderValidationResult>>({});
  const navigate = useNavigate();

  // ✅ Écriture au fil de l'eau (même principe que ClientCompetitions.tsx,
  // chantier 1) : sans ça, toute la progression d'une séance restait en state
  // React jusqu'au clic final "Enregistrer les résultats" — un onglet fermé ou
  // un rechargement avant ce clic perdait tout. Minuteur/pagehide/compteur
  // d'échecs portés par `useDebouncedFlushQueue` (voir plus bas) ; les clics
  // Réussi/Échoué, eux, écrivent toujours immédiatement.
  const DEBOUNCE_MS = 2500;
  // ✅ Ids déjà persistés (chargés au montage ou écrits cette session) : ne pose
  // createdAt qu'une seule fois par document (lu par ClientStats.tsx comme date
  // de validation).
  const persistedExerciseIds = useRef<Set<string>>(new Set());
  const persistedBoulderResultIds = useRef<Set<string>>(new Set());
  // ✅ Chantier écritures point 3 : dernière valeur réellement PERSISTÉE (pas
  // affichée) par exercice/bloc — persist* compare avant d'écrire.
  const lastPersistedExerciseRef = useRef<Record<string, ValidationResult>>({});
  const lastPersistedBoulderRef = useRef<Record<string, BoulderValidationResult>>({});

  useEffect(() => {
    if (!user || !sessionId || loadingAuth) return;

    const fetchSession = async () => {
      try {
        setLoading(true);
        const docRef = doc(db, 'courses', sessionId);
        const docSnap = await getDoc(docRef);

        if (!docSnap.exists()) {
          setError("Séance introuvable.");
          return;
        }

        const sessionData = docSnap.data();

        let normalizedDate: string;
        if (sessionData.date && typeof sessionData.date === 'object' && sessionData.date.toDate) {
          normalizedDate = sessionData.date.toDate().toISOString().split('T')[0];
        } else if (typeof sessionData.date === 'string') {
          normalizedDate = new Date(sessionData.date).toISOString().split('T')[0];
        } else {
          normalizedDate = new Date().toISOString().split('T')[0];
        }

        const exercisesIds: string[] = sessionData.exercises || [];

        // 🔴 LE CONTENU EST CHARGÉ QUEL QUE SOIT LE STATUT — c'est le défaut ⑤
        // (docs/plans/2026-12-17-CN-plan-seances-moniteur.md §1). Il ne l'était qu'une fois la
        // séance activée, au nom d'« objectifs visibles, contenu caché », pendant que les
        // COMPTEURS, eux, s'affichaient sans condition : l'élève lisait « Mini-compétitions: 1 »
        // au-dessus d'un corps vide. C'est, mot pour mot, ce qu'un élève d'Alice a rapporté.
        //
        // ⚠️ L'invariant à tenir : UN COMPTEUR NON NUL NE DOIT JAMAIS SURPLOMBER UN CORPS VIDE.
        // La garde était légitime sur la VALIDATION (on ne valide pas avant le coup d'envoi) et
        // fautive sur la PRÉSENTATION — elle vit désormais dans `canValidate` seul, et une
        // séance programmée se lit en lecture seule : l'élève voit ce qui l'attend, ce qui est
        // l'intérêt même d'une séance à venir.
        let exercises: Exercise[] = [];
        {
          const exercisesPromises = exercisesIds.map(async (exerciseId: string) => {
            const exerciseDoc = await getDoc(doc(db, 'exercises', exerciseId));
            if (exerciseDoc.exists()) {
              const exerciseData = exerciseDoc.data();
              return {
                id: exerciseDoc.id,
                name: exerciseData.name || '',
                description: exerciseData.description || '',
                difficulty: exerciseData.difficulty || '',
                instructions: exerciseData.instructions || '',
                image_base64: exerciseData.image_base64 || '',
                type: exerciseData.type || 'data',
                dataFields: exerciseData.dataFields || []
              };
            }
            return null;
          });
          exercises = (await Promise.all(exercisesPromises)).filter(Boolean) as Exercise[];
        }

        // ✅ Même traitement que les exercices, et pour la même raison : le défaut y était
        // identique par construction.
        const miniCompetitionIds: string[] = sessionData.miniCompetitions || [];
        let miniCompetitions: MiniCompetition[] = [];
        if (miniCompetitionIds.length > 0) {
          const miniCompetitionsPromises = miniCompetitionIds.map(async (miniCompetitionId: string) => {
            const miniCompetitionDoc = await getDoc(doc(db, 'mini_competitions', miniCompetitionId));
            if (!miniCompetitionDoc.exists()) return null;
            const miniCompetitionData = miniCompetitionDoc.data();
            const boulderIds: string[] = miniCompetitionData.boulderIds || [];
            const bouldersPromises = boulderIds.map(async (boulderId: string) => {
              const boulderDoc = await getDoc(doc(db, 'boulders', boulderId));
              if (!boulderDoc.exists()) return null;
              const boulderData = boulderDoc.data();
              return {
                id: boulderDoc.id,
                wall: boulderData.wall || '',
                number: boulderData.number || '?',
                color: boulderData.color,
                image_base64: boulderData.image_base64,
                image_public_id: boulderData.image_public_id,
                is_child_route: boulderData.is_child_route || false,
              } as MiniCompetitionBoulder;
            });
            const boulders = (await Promise.all(bouldersPromises)).filter(Boolean) as MiniCompetitionBoulder[];
            return { id: miniCompetitionDoc.id, name: miniCompetitionData.name || '', boulders } as MiniCompetition;
          });
          miniCompetitions = (await Promise.all(miniCompetitionsPromises)).filter(Boolean) as MiniCompetition[];
        }

        const session: Session = {
          id: docSnap.id,
          name: sessionData.name || sessionData.title || '',
          description: sessionData.description || '',
          date: normalizedDate,
          time: sessionData.time || '00:00',
          moniteurId: sessionData.moniteurId || sessionData.createdBy || '',
          groupId: sessionData.groupId || '',
          activatedAt: sessionData.activatedAt,
          archivedAt: sessionData.archivedAt,
          Participants: sessionData.Participants || [],
          optedOut: sessionData.optedOut || [],
          exercisesCount: exercisesIds.length,
          exercises,
          miniCompetitionsCount: miniCompetitionIds.length,
          miniCompetitions,
        };
        setSession(session);

        const resultsQuery = query(
          collection(db, 'client_course_results'),
          where('userId', '==', user.uid),
          where('courseId', '==', sessionId)
        );
        const resultsSnapshot = await getDocs(resultsQuery);
        const results: Record<string, ValidationResult> = {};
        const boulderResultsData: Record<string, BoulderValidationResult> = {};
        resultsSnapshot.forEach(doc => {
          const data = doc.data();
          if (data.boulderId) {
            boulderResultsData[data.boulderId] = {
              success: data.success,
              attempts: data.attempts,
              boulderColor: data.boulderColor,
            };
            persistedBoulderResultIds.current.add(data.boulderId);
            lastPersistedBoulderRef.current[data.boulderId] = boulderResultsData[data.boulderId];
          } else {
            results[data.exerciseId] = {
              success: data.success,
              attempts: data.attempts,
              data: data.data || {}
            };
            persistedExerciseIds.current.add(data.exerciseId);
            lastPersistedExerciseRef.current[data.exerciseId] = results[data.exerciseId];
          }
        });
        setValidationResults(results);
        setBoulderResults(boulderResultsData);
      } catch (err: unknown) {
        setError(`Erreur: ${err instanceof Error ? err.message : String(err)}`);
        console.error("Erreur Firestore:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchSession();
  }, [user, sessionId, loadingAuth]);

  // ✅ docs/processus/PROCESSUS-erreurs-avalees.md §3 (V2.48) : minuteur/pagehide/compteur d'échecs portés
  // par `useDebouncedFlushQueue` (même hook que ClientDaily.tsx/ClientCompetitions.tsx),
  // une instance par nature d'entrée (exercices / blocs de mini-compétition) puisqu'elles
  // n'ont pas le même payload à persister — chaque instance lie son propre "pagehide", donc
  // les deux flushent bien indépendamment sans code de liaison supplémentaire.
  const exerciseQueue = useDebouncedFlushQueue<ValidationResult>({
    debounceMs: DEBOUNCE_MS,
    // ✅ Fusion "remplacement" : voir le contrat détaillé (et le bug corrigé en V2.50 par un
    // `prev ?? incoming` naïf) dans useDebouncedFlushQueue.ts — `merge(older, newer)` renvoie
    // toujours `newer`.
    merge: (_older, newer) => newer,
    errorContext: (exerciseId) => `Erreur lors de l'enregistrement du résultat de l'exercice ${exerciseId}`,
    // ✅ Chantier écritures point 3 : rien à écrire si le résultat est identique à la
    // dernière valeur réellement persistée (voir lastPersistedExerciseRef).
    persist: async (exerciseId, result) => {
      if (!user || !session) return;
      const last = lastPersistedExerciseRef.current[exerciseId];
      if (last &&
          last.success === result.success &&
          last.attempts === result.attempts &&
          JSON.stringify(last.data ?? {}) === JSON.stringify(result.data ?? {})) {
        return;
      }
      const resultId = `${user.uid}_${exerciseId}_${session.id}`;
      const isFirstWrite = !persistedExerciseIds.current.has(exerciseId);
      const resultData: Record<string, unknown> = {
        userId: user.uid,
        courseId: session.id,
        exerciseId,
        ...(isFirstWrite ? { createdAt: new Date().toISOString() } : {}),
        updatedAt: new Date().toISOString()
      };
      if (result.success !== undefined) resultData.success = result.success;
      if (result.attempts !== undefined) resultData.attempts = result.attempts;
      if (result.data !== undefined) resultData.data = result.data;
      await setDoc(doc(db, 'client_course_results', resultId), resultData, { merge: true });
      persistedExerciseIds.current.add(exerciseId);
      lastPersistedExerciseRef.current[exerciseId] = result;
    },
    // ✅ Seuil à 1 (pas 3, contrairement à ClientDaily.tsx) : cet écran prévenait déjà
    // l'utilisateur dès le premier échec avant ce chantier (pas de tolérance aux coupures
    // transitoires) — comportement préservé, pas aligné sur ClientDaily.
    failureThreshold: 1,
    onDurableFailure: () => setError("Erreur : le résultat de l'exercice n'a pas pu être enregistré. Réessaie."),
    onRecovered: () => setError(null),
  });

  // ✅ Blocs des mini-compétitions : la couleur est enregistrée telle qu'au moment de la
  // validation (plutôt que relue en direct sur le bloc), pour que le classement ne bouge
  // pas si le bloc est recoté plus tard — d'où un payload qui embarque `miniCompetitionId`/
  // `boulderColor` en plus du résultat, `persist` n'ayant accès qu'à la clé (boulderId).
  const boulderQueue = useDebouncedFlushQueue<{
    miniCompetitionId: string; boulderColor: string; result: BoulderValidationResult;
  }>({
    debounceMs: DEBOUNCE_MS,
    // ✅ Même fusion "remplacement" que exerciseQueue ci-dessus.
    merge: (_older, newer) => newer,
    errorContext: (boulderId) => `Erreur lors de l'enregistrement du résultat du bloc ${boulderId} (mini-compétition)`,
    // ✅ Chantier écritures point 3 : même comparaison avant écriture que pour les
    // exercices (voir lastPersistedBoulderRef).
    persist: async (boulderId, { miniCompetitionId, boulderColor, result }) => {
      if (!user || !session || result.success === undefined) return;
      const last = lastPersistedBoulderRef.current[boulderId];
      if (last && last.success === result.success && last.attempts === result.attempts) {
        return;
      }
      const resultId = `${user.uid}_mini_${boulderId}_${session.id}`;
      const isFirstWrite = !persistedBoulderResultIds.current.has(boulderId);
      await setDoc(doc(db, 'client_course_results', resultId), {
        userId: user.uid,
        courseId: session.id,
        miniCompetitionId,
        boulderId,
        boulderColor,
        success: result.success,
        attempts: result.attempts || 1,
        ...(isFirstWrite ? { createdAt: new Date().toISOString() } : {}),
        updatedAt: new Date().toISOString()
      }, { merge: true });
      persistedBoulderResultIds.current.add(boulderId);
      lastPersistedBoulderRef.current[boulderId] = result;
    },
    // ✅ Seuil à 1 — même raison que exerciseQueue ci-dessus.
    failureThreshold: 1,
    onDurableFailure: () => setError("Erreur : le résultat du bloc n'a pas pu être enregistré. Réessaie."),
    onRecovered: () => setError(null),
  });

  const handleValidateExercise = (
    exerciseId: string,
    field: string,
    value: boolean | number | Record<string, string | number>,
    immediate: boolean = false
  ) => {
    const updated: ValidationResult = { ...validationResults[exerciseId], [field]: value };
    setValidationResults(prev => ({ ...prev, [exerciseId]: updated }));

    if (immediate) {
      // ✅ Réussi/Échoué : écriture immédiate, jamais de debounce — c'est
      // l'information qu'on ne veut jamais perdre.
      exerciseQueue.writeNow(exerciseId, updated);
    } else {
      // ✅ Essais / données saisies : debounce (voir DEBOUNCE_MS) pour éviter
      // une écriture à chaque interaction avec un Select/TextField.
      exerciseQueue.enqueue(exerciseId, updated);
    }
  };

  const handleValidateBoulder = (
    boulderId: string,
    miniCompetitionId: string,
    boulderColor: string,
    field: 'success' | 'attempts',
    value: boolean | number,
    immediate: boolean = false
  ) => {
    // ✅ La couleur figée suit le résultat dans l'état local comme dans l'écriture : c'est
    // celle-ci qui sera affichée en lecture seule, et c'est elle qui vaut des points.
    const updated: BoulderValidationResult = { ...boulderResults[boulderId], boulderColor, [field]: value };
    setBoulderResults(prev => ({ ...prev, [boulderId]: updated }));

    const payload = { miniCompetitionId, boulderColor, result: updated };
    if (immediate) {
      boulderQueue.writeNow(boulderId, payload);
    } else {
      boulderQueue.enqueue(boulderId, payload);
    }
  };

  const handleSubmitResults = async () => {
    if (!user || !session) return;
    try {
      // ✅ Les résultats sont déjà écrits au fil de l'eau (voir `exerciseQueue`/
      // `boulderQueue` plus haut) à chaque validation — "Enregistrer" ne fait plus que
      // réécrire l'état courant via `writeNow` (idempotent, et sans effet grâce au point 3
      // si rien n'a changé), pour garantir qu'aucune saisie très récente ne soit perdue
      // avant la navigation. `writeNow` annule lui-même tout debounce encore en attente
      // pour la même clé, pas besoin d'un flushAll() séparé qui écrirait en double.
      await Promise.all([
        ...Object.entries(validationResults).map(([exerciseId, result]) =>
          exerciseQueue.writeNow(exerciseId, result)
        ),
        ...session.miniCompetitions.flatMap((miniCompetition) =>
          miniCompetition.boulders
            .filter((boulder) => boulderResults[boulder.id]?.success !== undefined)
            .map((boulder) =>
              boulderQueue.writeNow(boulder.id, {
                miniCompetitionId: miniCompetition.id,
                boulderColor: boulder.color || '',
                result: boulderResults[boulder.id],
              })
            )
        ),
      ]);

      setSuccess("Résultats enregistrés avec succès !");
      setTimeout(() => {
        setSuccess(null);
        navigate('/client/courses');
      }, 3000);
    } catch (err: unknown) {
      setError(`Erreur: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleToggleOptOut = async () => {
    if (!user || !session) return;
    const hasOptedOut = session.optedOut.includes(user.uid);
    try {
      await updateDoc(doc(db, 'courses', session.id), {
        optedOut: hasOptedOut ? arrayRemove(user.uid) : arrayUnion(user.uid)
      });
      setSession({
        ...session,
        optedOut: hasOptedOut ? session.optedOut.filter(uid => uid !== user.uid) : [...session.optedOut, user.uid]
      });
    } catch (err: unknown) {
      setError(`Erreur lors de la mise à jour de votre inscription : ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  if (loadingAuth || loading) {
    return (
      <Container maxWidth="lg">
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
          <CircularProgress />
        </Box>
      </Container>
    );
  }

  if (!user || !session) {
    return (
      <Container maxWidth="lg">
        <Alert severity="error">Séance introuvable ou accès refusé.</Alert>
      </Container>
    );
  }

  const status = getSessionStatus(session);
  const isParticipant = session.Participants.includes(user.uid);
  const hasOptedOut = session.optedOut.includes(user.uid);
  // ✅ Une fois active, seuls les clients encore inscrits (pas désistés) peuvent valider.
  const canValidate = status === 'active' && isParticipant && !hasOptedOut;

  return (
    <Container maxWidth="lg">
      <Typography variant="h4" sx={{ mt: 4, mb: 2 }}>
        Séance: {session.name}
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}

      <Paper sx={{ p: 3, mb: 3 }}>
        <Typography variant="h6" gutterBottom>
          Informations
        </Typography>
        <Typography>Date: {new Date(session.date).toLocaleDateString('fr-FR')}</Typography>
        <Typography>Heure: {session.time}</Typography>
        <Typography>Nombre d'exercices: {session.exercisesCount}</Typography>
        {session.miniCompetitionsCount > 0 && (
          <Typography>Mini-compétitions: {session.miniCompetitionsCount}</Typography>
        )}
        {session.description && (
          <Typography sx={{ mt: 1 }}><strong>Objectifs :</strong> {session.description}</Typography>
        )}
        <Box sx={{ mt: 1 }}>
          <Chip label={statusLabels[status]} color={status === 'active' ? 'success' : status === 'archived' ? 'info' : 'default'} size="small" />
        </Box>

        {status === 'scheduled' && isParticipant && (
          <Box sx={{ mt: 2 }}>
            {hasOptedOut && <Alert severity="warning" sx={{ mb: 1 }}>Vous vous êtes désisté(e) de cette séance.</Alert>}
            <Button
              variant={hasOptedOut ? 'contained' : 'outlined'}
              color={hasOptedOut ? 'success' : 'error'}
              onClick={handleToggleOptOut}
            >
              {hasOptedOut ? 'Je viens finalement' : 'Je ne pourrai pas venir'}
            </Button>
          </Box>
        )}
      </Paper>

      {/* 🔴 LE CONTENU EST TOUJOURS RENDU, et ce sont les ALERTES qui disent ce qu'on peut en
          faire (§1 et §4 du plan). Il était auparavant remplacé en entier par l'une de ces
          alertes, alors que les compteurs restaient affichés au-dessus. */}
      {status === 'scheduled' && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Les validations s’ouvriront dès que la monitrice aura activé la séance. En attendant,
          voici ce qui t’attend.
        </Alert>
      )}
      {status !== 'scheduled' && !isParticipant && (
        // ⚠️ §4 : un élève ajouté au groupe APRÈS l'activation voit la séance mais n'est pas au
        // registre — c'est correct (il n'était pas de la séance), et cela doit être DIT plutôt
        // que subi. L'ancien message (« Vous ne faites pas partie des participants inscrits »)
        // ne disait pas quoi faire.
        <Alert severity="warning" sx={{ mb: 2 }}>
          Tu n’étais pas inscrit à cette séance ; demande à ta monitrice de te rattacher.
        </Alert>
      )}
      <>
          <Typography variant="h6" sx={{ mb: 2 }}>Exercices</Typography>
          {status === 'active' && isParticipant && hasOptedOut && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              Vous vous êtes désisté(e) de cette séance : accès à la validation non disponible.
            </Alert>
          )}
          {/* ⚠️ L'invariant du §1 jusqu'au bout : si le document référence un exercice ou une
              mini-compétition qui n'existe plus, le compteur resterait seul au-dessus du vide —
              exactement le symptôme qu'on corrige. Une référence morte se DIT. */}
          {session.exercisesCount > session.exercises.length && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {session.exercisesCount - session.exercises.length} exercice(s) de cette séance sont
              introuvables : préviens ta monitrice.
            </Alert>
          )}
          {session.miniCompetitionsCount > session.miniCompetitions.length && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {session.miniCompetitionsCount - session.miniCompetitions.length} mini-compétition(s)
              de cette séance sont introuvables : préviens ta monitrice.
            </Alert>
          )}
          {session.exercisesCount === 0 && session.miniCompetitionsCount === 0 && (
            <Alert severity="info" sx={{ mb: 2 }}>
              Cette séance ne contient ni exercice ni mini-compétition : il n’y a rien à valider ici.
            </Alert>
          )}
          {/* ✅ Largeur relative au lieu de width fixe : 1 carte par ligne sur mobile,
              plusieurs sur écran large, sans jamais déborder ni être trop étroite */}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
            {session.exercises.map((exercise) => {
              const result = validationResults[exercise.id] || {
                data: exercise.dataFields?.reduce((acc, field) => {
                  acc[field.label] = '';
                  return acc;
                }, {} as Record<string, string | number>) || {}
              };

              return (
                <Card
                  key={exercise.id}
                  sx={{
                    width: { xs: '100%', sm: 'calc(50% - 8px)', md: 300 },
                    mb: 2
                  }}
                >
                  <CardContent>
                    <Typography variant="h6">{exercise.name}</Typography>
                    <Typography sx={{ mb: 1 }}>{exercise.description}</Typography>
                    <Box sx={{
                      // ⚠️ Le choix du texte était INVERSÉ : `['noir','blanc'].includes(c)`
                      // écrivait en noir sur un fond noir. Voir boulderColorDisplay.ts.
                      ...boulderColorChipSx(exercise.difficulty),
                      padding: '4px 8px',
                      borderRadius: '4px',
                      display: 'inline-block',
                      mb: 1
                    }}>
                      Niveau: {exercise.difficulty}
                    </Box>
                    {exercise.instructions && (
                      <Typography variant="body2" sx={{ mb: 1 }}>
                        <strong>Consignes:</strong> {exercise.instructions}
                      </Typography>
                    )}
                    {exercise.image_base64 && (
                      <CardMedia
                        component="img"
                        height="150"
                        image={exercise.image_base64}
                        alt={exercise.name}
                        sx={{ objectFit: 'contain', mb: 1 }}
                      />
                    )}

                    {canValidate ? (
                      <>
                        {exercise.type === 'validation' ? (
                          <>
                            <Box sx={{ display: 'flex', gap: 1, mb: 1, flexWrap: 'wrap' }}>
                              <Button
                                variant={result.success ? "contained" : "outlined"}
                                color="success"
                                size="small"
                                onClick={() => handleValidateExercise(exercise.id, 'success', true, true)}
                              >
                                ✅ Réussi
                              </Button>
                              <Button
                                variant={!result.success ? "contained" : "outlined"}
                                color="error"
                                size="small"
                                onClick={() => handleValidateExercise(exercise.id, 'success', false, true)}
                              >
                                ❌ Échoué
                              </Button>
                            </Box>
                            <FormControl fullWidth sx={{ mb: 1 }}>
                              {/* ⚠️ L'identifiant est dérivé d'`exercise.id` et non codé en
                                  dur : ce bloc est rendu une fois PAR EXERCICE, donc un
                                  identifiant fixe produirait N doublons et `aria-labelledby`
                                  pointerait vers le premier pour toutes les lignes — un
                                  défaut à la place d'un autre. Voir
                                  docs/handoffs/RETOUR-labels-apres-dom.md §4. */}
                              <InputLabel id={`essais-exercice-${exercise.id}-select-label`}>Nombre d'essais</InputLabel>
                              <Select
                                labelId={`essais-exercice-${exercise.id}-select-label`}
                                id={`essais-exercice-${exercise.id}-select`}
                                value={result.attempts || 1}
                                onChange={(e) => handleValidateExercise(exercise.id, 'attempts', e.target.value as number)}
                                label="Nombre d'essais"
                              >
                                {Array.from({ length: 15 }, (_, i) => i + 1).map(num => (
                                  <MenuItem key={num} value={num}>
                                    {num} essai{num > 1 ? 's' : ''}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </>
                        ) : (
                          <Box sx={{ mt: 1 }}>
                            {exercise.dataFields && exercise.dataFields.length > 0 ? (
                              exercise.dataFields.map((field, index) => (
                                <TextField
                                  key={index}
                                  label={field.label}
                                  type={field.type === 'number' ? 'number' : field.type === 'time' ? 'text' : 'text'}
                                  value={result.data?.[field.label] || ''}
                                  onChange={(e) => handleValidateExercise(
                                    exercise.id,
                                    'data',
                                    { ...result.data, [field.label]: field.type === 'number' ? Number(e.target.value) : e.target.value }
                                  )}
                                  fullWidth
                                  sx={{ mb: 1 }}
                                  slotProps={{ inputLabel: { shrink: true } }}
                                />
                              ))
                            ) : (
                              <Typography variant="body2" color="textSecondary">
                                Aucun champ de données défini pour cet exercice.
                              </Typography>
                            )}
                          </Box>
                        )}
                      </>
                    ) : (
                      // ✅ Séance archivée (ou accès non autorisé) : résultats en lecture seule.
                      <Box sx={{ mt: 1 }}>
                        {result.success !== undefined ? (
                          <Chip
                            label={result.success ? `Réussi (${result.attempts || 1} essai(s))` : 'Échoué'}
                            color={result.success ? 'success' : 'error'}
                            size="small"
                          />
                        ) : result.data && Object.keys(result.data).length > 0 ? (
                          Object.entries(result.data).map(([label, value]) => (
                            <Typography key={label} variant="body2">{label} : {String(value)}</Typography>
                          ))
                        ) : (
                          <Typography variant="body2" color="textSecondary">Aucun résultat enregistré.</Typography>
                        )}
                      </Box>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </Box>

          {session.miniCompetitions.map((miniCompetition) => (
            <Box key={miniCompetition.id} sx={{ mt: 4 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>🏆 Mini-compétition : {miniCompetition.name}</Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                {miniCompetition.boulders.map((boulder) => {
                  const result = boulderResults[boulder.id] || {};
                  // ⚠️ Tant qu'on peut valider, la couleur montrée est celle du bloc tel
                  // qu'il est AUJOURD'HUI sur le mur — c'est ce que le grimpeur a sous les
                  // yeux. Une fois la séance archivée, c'est la couleur FIGÉE à la
                  // validation qui s'affiche et qui donne les points, la même que celle du
                  // classement du moniteur. Sans ça, une recotation faisait diverger les
                  // deux écrans sur la même validation (80 pts contre 900).
                  const couleurAffichee = canValidate
                    ? (boulder.color || '')
                    : (result.boulderColor ?? boulder.color ?? '');
                  return (
                    <Card
                      key={boulder.id}
                      sx={{ width: { xs: '100%', sm: 'calc(50% - 8px)', md: 300 }, mb: 2 }}
                    >
                      {(boulder.image_public_id || boulder.image_base64) && (
                        <CardMedia
                          component="img"
                          height="150"
                          image={boulder.image_public_id ? getBoulderImageUrl(boulder.image_public_id, 'thumb') : boulder.image_base64}
                          alt={`Bloc ${boulder.number}`}
                          sx={{ objectFit: 'contain' }}
                        />
                      )}
                      <CardContent>
                        <Typography variant="body2" sx={{ mb: 1 }}>
                          Bloc n°{boulder.number} - {boulder.wall}
                          {boulder.is_child_route && <Chip label="🐒 Enfant" size="small" color="info" sx={{ ml: 1 }} />}
                        </Typography>
                        <Box sx={{
                          ...boulderColorChipSx(couleurAffichee),
                          padding: '4px 8px',
                          borderRadius: '4px',
                          display: 'inline-block',
                          mb: 1
                        }}>
                          {couleurAffichee || 'Non spécifiée'}
                        </Box>

                        {canValidate ? (
                          <>
                            <Box sx={{ display: 'flex', gap: 1, mb: 1, flexWrap: 'wrap' }}>
                              <Button
                                variant={result.success ? "contained" : "outlined"}
                                color="success"
                                size="small"
                                onClick={() => handleValidateBoulder(boulder.id, miniCompetition.id, boulder.color || '', 'success', true, true)}
                              >
                                ✅ Réussi
                              </Button>
                              <Button
                                variant={result.success === false ? "contained" : "outlined"}
                                color="error"
                                size="small"
                                onClick={() => handleValidateBoulder(boulder.id, miniCompetition.id, boulder.color || '', 'success', false, true)}
                              >
                                ❌ Échoué
                              </Button>
                            </Box>
                            <FormControl fullWidth sx={{ mb: 1 }}>
                              {/* ⚠️ Même raison que pour les exercices : rendu une fois par
                                  bloc, l'identifiant doit être unique. Il porte les deux
                                  identifiants, un même bloc pouvant figurer dans deux
                                  mini-compétitions de la même séance. */}
                              <InputLabel id={`essais-bloc-${miniCompetition.id}-${boulder.id}-select-label`}>Nombre d'essais</InputLabel>
                              <Select
                                labelId={`essais-bloc-${miniCompetition.id}-${boulder.id}-select-label`}
                                id={`essais-bloc-${miniCompetition.id}-${boulder.id}-select`}
                                value={result.attempts || 1}
                                onChange={(e) => handleValidateBoulder(boulder.id, miniCompetition.id, boulder.color || '', 'attempts', e.target.value as number)}
                                label="Nombre d'essais"
                              >
                                {Array.from({ length: 15 }, (_, i) => i + 1).map(num => (
                                  <MenuItem key={num} value={num}>
                                    {num} essai{num > 1 ? 's' : ''}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </>
                        ) : (
                          <Box sx={{ mt: 1 }}>
                            {result.success !== undefined ? (
                              <Chip
                                label={result.success ? `Réussi (${result.attempts || 1} essai(s)) — ${calculateDailyPoints(couleurAffichee, result.attempts || 1, result.success)} pts` : 'Échoué'}
                                color={result.success ? 'success' : 'error'}
                                size="small"
                              />
                            ) : (
                              <Typography variant="body2" color="textSecondary">Aucun résultat enregistré.</Typography>
                            )}
                          </Box>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </Box>
            </Box>
          ))}

          {canValidate && (
            <Box sx={{ display: 'flex', justifyContent: { xs: 'stretch', sm: 'flex-end' }, mt: 2 }}>
              <Button
                variant="contained"
                color="primary"
                onClick={handleSubmitResults}
                fullWidth={false}
                sx={{ width: { xs: '100%', sm: 'auto' } }}
              >
                Enregistrer les résultats
              </Button>
            </Box>
          )}
      </>
    </Container>
  );
};

export default ClientCourseSession;
