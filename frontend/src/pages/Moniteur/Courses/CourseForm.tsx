import React, { useState, useEffect } from 'react';
import { useAuthState } from 'react-firebase-hooks/auth';
import { auth, db } from '../../../services/firebaseConfig';
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  getDoc,
  query,
  where,
  getDocs,
} from 'firebase/firestore';
import {
  Container,
  Typography,
  Box,
  Paper,
  TextField,
  Button,
  CircularProgress,
  FormControl,
  MenuItem,
  Snackbar,
  Alert,
  Autocomplete,
  Checkbox,
  ListItemText,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import { useNavigate, useParams } from 'react-router-dom';
import { selectionDepuisIds, contenuAEcrire, estSeanceSansContenu } from '../../../utils/courseForm';
import { registreDepuisGroupe } from '../../../utils/courseRegistry';

interface Course {
  id?: string;
  title: string;
  description: string;
  date: Date;
  time: string;
  level: string;
  groupId: string;
  exercises?: string[];
  miniCompetitions?: string[];
  createdBy: string;
  createdAt: Date;
  isActive: boolean;
  MaxParticipants: number;
}

const levels = ['Débutant', 'Intermédiaire', 'Avancé', 'Expert'];

const CourseForm: React.FC = () => {
  const [user, loadingAuth] = useAuthState(auth);
  const { courseId } = useParams<{ courseId?: string }>();
  const isEditMode = !!courseId;
  const navigate = useNavigate();

  const [course, setCourse] = useState<Course>({
    title: '',
    description: '',
    date: new Date(),
    time: '18:00',
    level: 'Débutant',
    groupId: '',
    isActive: false,
    createdBy: user?.uid || '',
    createdAt: new Date(),
    MaxParticipants: 10,
  });
  const [groups, setGroups] = useState<{ id: string; name: string; students: string[] }[]>([]);
  const [exercises, setExercises] = useState<{ id: string; name: string; type: 'validation' | 'data' }[]>([]);
  const [selectedExercises, setSelectedExercises] = useState<{ id: string; name: string; type: 'validation' | 'data' }[]>([]);
  const [miniCompetitions, setMiniCompetitions] = useState<{ id: string; name: string }[]>([]);
  const [selectedMiniCompetitions, setSelectedMiniCompetitions] = useState<{ id: string; name: string }[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  // ✅ docs/plans/2026-12-17-CN-plan-seances-moniteur.md §2, ceinture et bretelles : tant que la
  // sélection n'a pas été réellement chargée depuis le document, l'enregistrement n'écrit NI
  // `exercises` NI `miniCompetitions`. Un `updateDoc` ne doit jamais pouvoir vider un champ
  // qu'on n'a pas lu — et une séance vidée est ensuite indiscernable d'une séance créée vide.
  // En création il n'y a rien à charger : la sélection part de zéro et elle est légitime.
  const [selectionChargee, setSelectionChargee] = useState(!courseId);
  // ✅ §3 : une séance sans contenu reste légitime (une séance libre en est une) — d'où une
  // CONFIRMATION, jamais un blocage.
  const [confirmationVide, setConfirmationVide] = useState(false);

  useEffect(() => {
    if (!user) return;

    const fetchGroups = async () => {
      try {
        const q = query(
          collection(db, 'Groups'),
          where('moniteurId', '==', user.uid)
        );
        const querySnapshot = await getDocs(q);
        const groupsData: { id: string; name: string; students: string[] }[] = [];
        querySnapshot.forEach((doc) => {
          groupsData.push({
            id: doc.id,
            name: doc.data().name,
            students: doc.data().students || [],
          });
        });
        setGroups(groupsData);
        if (groupsData.length > 0 && !isEditMode) {
          setCourse((prev) => (prev.groupId ? prev : { ...prev, groupId: groupsData[0].id }));
        }
      } catch (err) {
        setError(`Erreur lors du chargement des groupes : ${err}`);
      }
    };

    const fetchExercises = async () => {
      try {
        const q = query(collection(db, 'exercises'));
        const querySnapshot = await getDocs(q);
        const exercisesData: { id: string; name: string; type: 'validation' | 'data' }[] = [];
        querySnapshot.forEach((doc) => {
          exercisesData.push({
            id: doc.id,
            name: doc.data().name,
            type: doc.data().type || 'data',
          });
        });
        setExercises(exercisesData);
        return exercisesData;
      } catch (err) {
        setError(`Erreur lors du chargement des exercices : ${err}`);
        return null;
      }
    };

    const fetchMiniCompetitions = async () => {
      try {
        const q = query(collection(db, 'mini_competitions'));
        const querySnapshot = await getDocs(q);
        const miniCompetitionsData: { id: string; name: string }[] = [];
        querySnapshot.forEach((doc) => {
          miniCompetitionsData.push({ id: doc.id, name: doc.data().name });
        });
        setMiniCompetitions(miniCompetitionsData);
        return miniCompetitionsData;
      } catch (err) {
        setError(`Erreur lors du chargement des mini-compétitions : ${err}`);
        return null;
      }
    };

    // 🔴 LES DEUX CATALOGUES ARRIVENT EN PARAMÈTRES, JAMAIS PAR LA FERMETURE.
    // C'est le défaut ③ (docs/plans/2026-12-17-CN-plan-seances-moniteur.md §2) : cette fonction
    // relisait les états React `exercises` / `miniCompetitions`, capturés dans la fermeture du
    // MÊME passage d'effet, donc encore `[]` — un `setState` ne change pas la variable déjà
    // capturée. La présélection était donc toujours vide, et « Mettre à jour » réécrivait
    // ensuite `exercises: []` / `miniCompetitions: []`. Mesuré en navigateur le 17/12/2026 :
    // une séance portant 1 exercice et 1 mini-compétition en ressortait nue, sans un mot.
    const fetchCourse = async (
      catalogueExercices: { id: string; name: string; type: 'validation' | 'data' }[] | null,
      catalogueMinis: { id: string; name: string }[] | null,
    ) => {
      if (!isEditMode || !courseId) {
        setIsLoading(false);
        return;
      }
      try {
        const docRef = doc(db, 'courses', courseId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          setCourse({
            id: docSnap.id,
            ...data,
            date: data.date?.toDate() || new Date(),
            createdAt: data.createdAt?.toDate() || new Date(),
            isActive: data.isActive || false,
            MaxParticipants: data.MaxParticipants || 10,
          } as Course);
          // Un catalogue à `null` veut dire que son chargement a ÉCHOUÉ : la sélection reste
          // alors « non chargée », et l'enregistrement laissera les deux champs intacts.
          if (catalogueExercices && catalogueMinis) {
            setSelectedExercises(selectionDepuisIds(catalogueExercices, data.exercises));
            setSelectedMiniCompetitions(selectionDepuisIds(catalogueMinis, data.miniCompetitions));
            setSelectionChargee(true);
          }
        }
      } catch (err) {
        setError(`Erreur lors du chargement de la séance : ${err}`);
      } finally {
        setIsLoading(false);
      }
    };

    Promise.all([fetchGroups(), fetchExercises(), fetchMiniCompetitions()]).then(
      ([, catalogueExercices, catalogueMinis]) => {
        fetchCourse(catalogueExercices, catalogueMinis);
      },
    );
  }, [user, isEditMode, courseId]);

  const exerciseIds = selectedExercises.map((ex) => ex.id);
  const miniCompetitionIds = selectedMiniCompetitions.map((mc) => mc.id);
  const sansContenu = estSeanceSansContenu(exerciseIds, miniCompetitionIds);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    // ✅ §3 : le garde-fou « Veuillez sélectionner un groupe » qui vivait ici ne pouvait JAMAIS
    // se déclencher — la présélection automatique remplit `groupId` dès qu'il existe un groupe,
    // et le composant rend un écran d'arrêt quand il n'y en a aucun. Il donnait donc l'illusion
    // d'une validation. Le vrai risque, lui, n'était pas contrôlé : enregistrer une séance où
    // les élèves ne trouveront rien.
    if (sansContenu && !confirmationVide) {
      setConfirmationVide(true);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const courseData = {
        title: course.title,
        description: course.description,
        date: course.date,
        time: course.time,
        level: course.level,
        groupId: course.groupId,
        ...contenuAEcrire(selectionChargee, exerciseIds, miniCompetitionIds),
        createdBy: user.uid,
        createdAt: isEditMode ? course.createdAt : new Date(),
        MaxParticipants: course.MaxParticipants,
      };

      if (isEditMode && courseId) {
        // ✅ On ne touche pas au tableau Participants/optedOut existant lors d'une mise à jour :
        // l'écraser ici retirait auparavant tous les participants inscrits à chaque édition.
        await updateDoc(doc(db, 'courses', courseId), courseData);
        // ⚠️ Et quand la sélection n'a pas pu être chargée, on le DIT : une sauvegarde partielle
        // silencieuse est exactement ce qui a produit le défaut ③.
        setSuccess(selectionChargee
          ? 'Séance mise à jour avec succès !'
          : 'Séance mise à jour — contenu laissé intact (la liste des exercices et mini-compétitions n’avait pas pu être chargée).');
      } else {
        // ✅ Inscription par défaut de tous les membres du groupe (opt-out ensuite côté client),
        // au lieu de démarrer avec une liste vide (opt-in).
        // ⚠️ Ce registre est un INSTANTANÉ, et il le reste : il est resynchronisé à
        // l'ACTIVATION (utils/courseRegistryWrites.ts), seul moment qui écrit déjà et qui veut
        // dire quelque chose. La visibilité, elle, ne dépend plus de lui (§4 du plan).
        const selectedGroup = groups.find((g) => g.id === course.groupId);
        await addDoc(collection(db, 'courses'), {
          ...courseData,
          Participants: registreDepuisGroupe(selectedGroup?.students),
          optedOut: [],
        });
        setSuccess('Séance créée avec succès !');
      }

      setTimeout(() => navigate('/moniteur/courses'), 1500);
    } catch (err) {
      setError(`Erreur lors de l'enregistrement : ${err}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCloseSnackbar = () => {
    setError(null);
    setSuccess(null);
  };

  if (loadingAuth || isLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (groups.length === 0) {
    return (
      <Container maxWidth="md">
        <Paper sx={{ p: 3, mt: 3 }}>
          <Typography variant="h6" color="error" align="center" gutterBottom>
            Aucun groupe disponible. Veuillez d'abord créer un groupe.
          </Typography>
          <Box sx={{ display: 'flex', justifyContent: 'center' }}>
            <Button
              variant="contained"
              color="primary"
              onClick={() => navigate('/moniteur/groups')}
            >
              Créer un groupe
            </Button>
          </Box>
        </Paper>
      </Container>
    );
  }

  return (
    <Container maxWidth="md">
      <Paper sx={{ p: { xs: 2, sm: 3 }, mt: { xs: 2, sm: 3 } }}>
        <Typography variant="h4" gutterBottom sx={{ fontSize: { xs: '1.5rem', sm: '2.125rem' } }}>
          {isEditMode ? 'Modifier la séance' : 'Nouvelle séance'}
        </Typography>

        <Box component="form" onSubmit={handleSubmit} noValidate>
          <FormControl fullWidth margin="normal">
            <TextField
              label="Titre *"
              name="title"
              value={course.title}
              onChange={(e) => setCourse({ ...course, title: e.target.value })}
              variant="outlined"
              placeholder="Ex: Séance débutants - Lundi"
            />
          </FormControl>

          <FormControl fullWidth margin="normal">
            <TextField
              label="Description"
              name="description"
              value={course.description}
              onChange={(e) => setCourse({ ...course, description: e.target.value })}
              variant="outlined"
              multiline
              rows={4}
              placeholder="Description de la séance..."
            />
          </FormControl>

          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
            <FormControl margin="normal" sx={{ flex: '1 1 200px' }}>
              <TextField
                label="Date *"
                slotProps={{ inputLabel: { shrink: true } }}
                type="date"
                value={course.date instanceof Date ? course.date.toISOString().split('T')[0] : ''}
                onChange={(e) => setCourse({ ...course, date: new Date(e.target.value) })}
                variant="outlined"
              />
            </FormControl>
            <FormControl margin="normal" sx={{ flex: '1 1 200px' }}>
              <TextField
                label="Heure *"
                slotProps={{ inputLabel: { shrink: true } }}
                type="time"
                value={course.time}
                onChange={(e) => setCourse({ ...course, time: e.target.value })}
                variant="outlined"
              />
            </FormControl>
          </Box>

          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
            <FormControl margin="normal" sx={{ flex: '1 1 200px' }}>
              <TextField
                label="Niveau *"
                select
                value={course.level}
                onChange={(e) => setCourse({ ...course, level: e.target.value })}
                variant="outlined"
              >
                {levels.map((level) => (
                  <MenuItem key={level} value={level}>{level}</MenuItem>
                ))}
              </TextField>
            </FormControl>
            <FormControl margin="normal" sx={{ flex: '1 1 200px' }}>
              <TextField
                label="Nombre de places *"
                type="number"
                value={course.MaxParticipants}
                onChange={(e) =>
                  setCourse({ ...course, MaxParticipants: Math.max(1, parseInt(e.target.value, 10) || 1) })
                }
                variant="outlined"
                slotProps={{ htmlInput: { min: 1 } }}
              />
            </FormControl>
          </Box>

          <FormControl fullWidth margin="normal">
            {/* ⚠️ Ni `error` ni `helperText` ici : ce champ ne peut pas être vide (présélection
                automatique, et écran d'arrêt quand le moniteur n'a aucun groupe). Un état
                d'erreur qui ne s'affiche jamais donne l'illusion d'une validation — §3 du plan. */}
            <TextField
              label="Groupe *"
              select
              value={course.groupId}
              onChange={(e) => setCourse({ ...course, groupId: e.target.value })}
              variant="outlined"
            >
              {groups.map((group) => (
                <MenuItem key={group.id} value={group.id}>{group.name}</MenuItem>
              ))}
            </TextField>
          </FormControl>

          <FormControl fullWidth margin="normal">
            {exercises.length === 0 ? (
              <Typography color="error" sx={{ mt: 1 }}>
                Aucun exercice disponible. Veuillez d'abord créer des exercices.
              </Typography>
            ) : (
              <Autocomplete
                multiple
                options={exercises}
                getOptionLabel={(option) => `${option.name} (${option.type === 'data' ? 'Données' : 'Validation'})`}
                value={selectedExercises}
                onChange={(_event, newValue) => {
                  setSelectedExercises(newValue);
                }}
                renderOption={(props, option) => (
                  <li {...props}>
                    <Checkbox checked={selectedExercises.some(ex => ex.id === option.id)} />
                    <ListItemText
                      primary={option.name}
                      secondary={`Type: ${option.type === 'data' ? 'Données personnalisées' : 'Validation (réussi/échoué)'}`}
                    />
                  </li>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Exercices"
                    variant="outlined"
                    placeholder="Sélectionnez les exercices pour cette séance"
                  />
                )}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                filterSelectedOptions
                sx={{ width: '100%' }}
              />
            )}
          </FormControl>

          <FormControl fullWidth margin="normal">
            {miniCompetitions.length === 0 ? (
              <Typography color="text.secondary" sx={{ mt: 1 }}>
                Aucune mini-compétition disponible. Vous pouvez en créer une depuis "Mini-compétitions".
              </Typography>
            ) : (
              <Autocomplete
                multiple
                options={miniCompetitions}
                getOptionLabel={(option) => option.name}
                value={selectedMiniCompetitions}
                onChange={(_event, newValue) => {
                  setSelectedMiniCompetitions(newValue);
                }}
                renderOption={(props, option) => (
                  <li {...props}>
                    <Checkbox checked={selectedMiniCompetitions.some(mc => mc.id === option.id)} />
                    <ListItemText primary={option.name} />
                  </li>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Mini-compétitions"
                    variant="outlined"
                    placeholder="Sélectionnez les mini-compétitions pour cette séance"
                  />
                )}
                isOptionEqualToValue={(option, value) => option.id === value.id}
                filterSelectedOptions
                sx={{ width: '100%' }}
              />
            )}
          </FormControl>

          <Box
            sx={{
              mt: 4,
              display: 'flex',
              flexDirection: { xs: 'column-reverse', sm: 'row' },
              gap: 2,
            }}
          >
            <Button
              type="button"
              variant="outlined"
              onClick={() => navigate('/moniteur/courses')}
              disabled={isSubmitting}
              sx={{ width: { xs: '100%', sm: 'auto' } }}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              variant="contained"
              color="primary"
              disabled={isSubmitting}
              sx={{ width: { xs: '100%', sm: 'auto' } }}
            >
              {isSubmitting ? <CircularProgress size={24} /> : isEditMode ? 'Mettre à jour' : 'Créer'}
            </Button>
          </Box>
        </Box>
      </Paper>

      {/* ✅ §3 du plan : une séance sans aucun contenu reste LÉGITIME (une séance libre en est
          une), donc une confirmation et non une interdiction. Elle annonce la conséquence
          concrète — « les élèves n'y trouveront rien » — et non la règle enfreinte. */}
      <Dialog open={confirmationVide} onClose={() => setConfirmationVide(false)}>
        <DialogTitle>Séance sans contenu</DialogTitle>
        <DialogContent>
          <Typography>
            Cette séance ne contient ni exercice ni mini-compétition. Les élèves n’y trouveront rien.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmationVide(false)}>Revenir au formulaire</Button>
          <Button
            variant="contained"
            color="primary"
            onClick={(e) => {
              // La confirmation est déjà posée : ce second passage de handleSubmit la franchit.
              setConfirmationVide(false);
              handleSubmit(e as unknown as React.FormEvent);
            }}
          >
            Enregistrer quand même
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={!!error || !!success}
        autoHideDuration={6000}
        onClose={handleCloseSnackbar}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert onClose={handleCloseSnackbar} severity={error ? 'error' : 'success'} sx={{ width: '100%' }}>
          {error || success}
        </Alert>
      </Snackbar>
    </Container>
  );
};

export default CourseForm;