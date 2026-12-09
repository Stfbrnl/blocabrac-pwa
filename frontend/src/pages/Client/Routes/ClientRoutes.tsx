// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §0 / §2 / §5 / §6 bis :
// « Voies des grimpeurs » — liste des voies d'un mur, détail d'une voie, et enregistrement de
// sa propre ascension.
//
// 🔴 AUCUNE VOIE CLIENT NE RAPPORTE DE POINTS (§1). Cet écran n'importe donc RIEN du barème,
// du classement, des badges ni de la saison, et il n'écrit que dans `client_route_ascents`.
// C'est une clause d'ABSENCE, gardée par `test/contrats/voiesClients.test.ts` : aucun test
// d'exécution ne l'attrape.
//
// 🔴 ET LE BUDGET DE LECTURES, qui est la vraie contrainte du projet (§5) : la cotation de
// CONSENSUS ne se calcule PAS dans la liste — cinquante voies × dix ascensions, ce serait cinq
// cents lectures pour afficher une liste, quand le contest réel (l'usage le plus lourd jamais
// observé) a coûté 3 731 lectures sur la journée. Le consensus se lit à l'OUVERTURE d'une
// voie, et d'une seule.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, Chip, CircularProgress, Container, Dialog, DialogActions,
  DialogContent, DialogTitle, Divider, FormControl, FormControlLabel, Grid, InputLabel,
  MenuItem, Paper, Select, Stack, Switch, TextField, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import {
  collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { useAuthState } from 'react-firebase-hooks/auth';
import { auth, db } from '../../../services/firebaseConfig';
import { walls as listeMurs, colorGrades } from '../../../config/gymConfig';
import { getBoulderImageUrl } from '../../../services/imageStorage';
import ClientRouteCanvas from '../../../components/ClientRouteCanvas';
import {
  normaliserConfigMurs, mursAVoiesOuvertes, raisonTracageImpossible,
  libelleSection, type MursConfig, CONFIG_MURS_VIDE,
} from '../../../utils/wallModes';
import {
  estVoieVivante, filtrerVoiesDuMur, resumeTrajet, voiesDuCreateur,
  type ClientRoute,
} from '../../../utils/clientRoutes';
import {
  resumerCotations, formaterDoubleCotation, compterReussites,
} from '../../../utils/clientRouteGrade';
import {
  ascensionDocId, construireAscension, validerAscension, NOTE_ASCENSION_MAX,
  type SaisieAscension,
} from '../../../utils/clientRouteWrites';

const couleursConnues = colorGrades.map((c) => c.value);
const libelleCouleur = (valeur: string): string =>
  colorGrades.find((c) => c.value === valeur)?.label ?? valeur;
const hexCouleur = (valeur: string): string =>
  colorGrades.find((c) => c.value === valeur)?.hex ?? '#808080';

interface AscensionLue {
  id: string;
  user_id: string;
  success?: boolean;
  attempts?: number | null;
  proposed_grade?: string | null;
  note?: string | null;
}

// ⚠️ Requêtes à UNE SEULE égalité (`wall`, puis `created_by`) : aucun index composite à
// déployer — et `firestore.indexes.json` a déjà dérivé de la production par le passé. Le
// filtre « active + vivante » se fait côté client, le nombre de voies étant borné par
// construction (une voie meurt avec la photo de sa section).
async function lireVoies(
  uid: string,
  wall: string
): Promise<{ duMur: ClientRoute[]; miennes: ClientRoute[] }> {
  const [duMur, lesMiennes] = await Promise.all([
    getDocs(query(collection(db, 'client_routes'), where('wall', '==', wall))),
    getDocs(query(collection(db, 'client_routes'), where('created_by', '==', uid))),
  ]);
  const lire = (snapshot: typeof duMur): ClientRoute[] =>
    snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClientRoute, 'id'>) }));
  // ⚠️ Autant de voies en mémoire que de documents lus, aucune perdue entre la requête et
  // l'affichage. Le filtre d'affichage vient APRÈS, et il est explicite.
  return { duMur: lire(duMur), miennes: lire(lesMiennes) };
}

const ascensionVide = (): SaisieAscension => ({
  success: true,
  attempts: null,
  proposed_grade: null,
  note: '',
});

export default function ClientRoutes(): JSX.Element {
  const [user] = useAuthState(auth);
  const navigate = useNavigate();
  const [parametres] = useSearchParams();
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [config, setConfig] = useState<MursConfig>(CONFIG_MURS_VIDE);
  const [murChoisi, setMurChoisi] = useState<string | null>(parametres.get('mur'));
  // ⚠️ Les voies lues portent LE MUR auquel elles répondent : l'indicateur de chargement se
  // DÉRIVE de cette identité (« j'ai les voies d'un autre mur que celui affiché »), au lieu
  // d'être posé par un effet. Un booléen séparé obligerait à appeler setState dans le corps
  // d'un effet, ce qu'ESLint refuse à juste titre — et il pourrait mentir si les deux se
  // désynchronisaient.
  const [lues, setLues] = useState<{ wall: string; duMur: ClientRoute[]; miennes: ClientRoute[] } | null>(null);
  const [chargement, setChargement] = useState<boolean>(true);
  const chargementVoies = murChoisi !== null && lues?.wall !== murChoisi;

  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [estStaff, setEstStaff] = useState<boolean>(false);
  const [estMoniteur, setEstMoniteur] = useState<boolean>(false);

  const [voieOuverte, setVoieOuverte] = useState<ClientRoute | null>(null);
  const [ascensions, setAscensions] = useState<AscensionLue[] | null>(null);
  const [saisie, setSaisie] = useState<SaisieAscension>(ascensionVide());
  const [enregistrement, setEnregistrement] = useState<boolean>(false);

  // Une seule lecture pour toute la salle, et c'est elle qui porte la photo courante de chaque
  // section — donc la décision « cette voie est-elle encore vivante ? ».
  useEffect(() => {
    const lire = async (): Promise<void> => {
      try {
        const snap = await getDoc(doc(db, 'app_config', 'murs'));
        setConfig(normaliserConfigMurs(snap.exists() ? snap.data() : null));
      } catch (error: unknown) {
        console.error('Lecture de app_config/murs impossible :', error);
        setErreur("La configuration des murs n'a pas pu être lue.");
      } finally {
        setChargement(false);
      }
    };
    lire();
  }, []);

  // Rôles : fusion `roles` + scalaire hérité `role`, convention du projet.
  useEffect(() => {
    if (!user) return;
    const lire = async (): Promise<void> => {
      try {
        const snap = await getDoc(doc(db, 'users', user.uid));
        const data = snap.data() ?? {};
        const roles = new Set<string>([
          ...(Array.isArray(data.roles) ? (data.roles as string[]) : []),
          ...(typeof data.role === 'string' ? [data.role] : []),
        ]);
        setEstStaff(roles.has('ouvreur') || roles.has('admin'));
        setEstMoniteur(roles.has('moniteur') || roles.has('admin') || roles.has('ouvreur'));
      } catch (error: unknown) {
        console.error('Lecture des rôles impossible :', error);
      }
    };
    lire();
  }, [user]);

  // La lecture elle-même (hors du composant, donc sans aucun état React) : c'est ce qui permet
  // à l'effet de n'appeler setState que dans un rappel de promesse, et au bouton
  // « Rafraîchir » de réutiliser exactement la même requête.
  const chargerVoies = useCallback(
    (wall: string): void => {
      if (!user) return;
      lireVoies(user.uid, wall)
        .then((resultat) => setLues({ wall, ...resultat }))
        .catch((error: unknown) => {
          console.error('Lecture des voies impossible :', error);
          setErreur("Les voies n'ont pas pu être lues.");
        });
    },
    [user]
  );

  useEffect(() => {
    if (!murChoisi || !user) return;
    let vivant = true;
    lireVoies(user.uid, murChoisi)
      .then((resultat) => {
        if (vivant) setLues({ wall: murChoisi, ...resultat });
      })
      .catch((error: unknown) => {
        console.error('Lecture des voies impossible :', error);
        if (vivant) setErreur("Les voies n'ont pas pu être lues.");
      });
    return () => {
      vivant = false;
    };
  }, [murChoisi, user]);

  const mursOuverts = useMemo(() => mursAVoiesOuvertes(config, listeMurs), [config]);

  const voiesAffichees = useMemo(
    () =>
      murChoisi
        ? filtrerVoiesDuMur(lues?.duMur ?? [], config, murChoisi, { inclureCoursSeulement: estMoniteur })
        : [],
    [lues, config, murChoisi, estMoniteur]
  );

  const historique = useMemo(
    () => (user ? voiesDuCreateur(lues?.miennes ?? [], config, user.uid) : []),
    [lues, config, user]
  );

  // ⚠️ Consensus et répétitions : lus À L'OUVERTURE d'une voie seulement (§5). Une dizaine de
  // lectures, bornées, au moment où le grimpeur s'y intéresse.
  const ouvrirVoie = async (route: ClientRoute): Promise<void> => {
    setVoieOuverte(route);
    setAscensions(null);
    setSaisie(ascensionVide());
    if (!user) return;
    try {
      const snap = await getDocs(
        query(collection(db, 'client_route_ascents'), where('route_id', '==', route.id))
      );
      const lues: AscensionLue[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AscensionLue, 'id'>),
      }));
      setAscensions(lues);
      const mienne = lues.find((a) => a.user_id === user.uid);
      if (mienne) {
        setSaisie({
          success: mienne.success === true,
          attempts: mienne.attempts ?? null,
          proposed_grade: mienne.proposed_grade ?? null,
          note: mienne.note ?? '',
        });
      }
    } catch (error: unknown) {
      console.error('Lecture des ascensions impossible :', error);
      setAscensions([]);
    }
  };

  const enregistrerAscension = async (): Promise<void> => {
    if (!user || !voieOuverte) return;
    const verdict = validerAscension(saisie, couleursConnues);
    if (!verdict.ok) {
      setErreur(verdict.erreurs.join(' '));
      return;
    }
    setEnregistrement(true);
    setErreur(null);
    try {
      const id = ascensionDocId(user.uid, voieOuverte.id);
      await setDoc(
        doc(db, 'client_route_ascents', id),
        { ...construireAscension(user.uid, voieOuverte.id, saisie), updatedAt: serverTimestamp() },
        { merge: true }
      );
      setMessage(
        'Votre ascension est enregistrée. Rappel : une voie de grimpeur ne rapporte aucun point au classement — elle sert à partager la ligne et sa cotation.'
      );
      setVoieOuverte(null);
    } catch (error: unknown) {
      console.error('Enregistrement impossible :', error);
      setErreur("Votre ascension n'a pas pu être enregistrée. Réessayez.");
    } finally {
      setEnregistrement(false);
    }
  };

  const retirerVoie = async (route: ClientRoute): Promise<void> => {
    try {
      await updateDoc(doc(db, 'client_routes', route.id), { is_active: false });
      setMessage(
        `« ${route.name} » est retirée de l'affichage. Elle n'est pas supprimée : son créateur la retrouve dans « Mes voies ».`
      );
      setVoieOuverte(null);
      if (murChoisi) chargerVoies(murChoisi);
    } catch (error: unknown) {
      console.error('Retrait impossible :', error);
      setErreur("La voie n'a pas pu être retirée.");
    }
  };

  if (chargement) {
    return (
      <Container maxWidth="md">
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 6 }}>
          <CircularProgress />
        </Box>
      </Container>
    );
  }

  const panDuDepart = voieOuverte?.pans[0] ?? null;
  const consensus = ascensions ? resumerCotations(ascensions, couleursConnues) : null;

  return (
    <Container maxWidth="md">
      <Paper sx={{ p: 3, mt: 3 }}>
        <Typography variant="h4" gutterBottom>
          Voies des grimpeurs
        </Typography>
        {/* ⚠️ LA RÈGLE DU JEU SE TRANCHE DANS LE TEXTE, PAS DANS LE CODE (§2 bis) : sans cette
            phrase, la première discussion au pied du mur portera sur « est-ce que ça compte ». */}
        <Alert severity="info" sx={{ mb: 2 }}>
          <strong>Les prises sont la règle, le tracé est l&apos;intention.</strong> Si vous
          employez les prises autorisées dans un autre ordre que celui du tracé, vous avez fait
          la voie. Et une voie de grimpeur ne rapporte <strong>aucun point</strong> : ni
          classement, ni badge, ni niveau — on ne peut pas se coter soi-même et marquer des
          points.
        </Alert>

        {message && (
          <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage(null)}>
            {message}
          </Alert>
        )}
        {erreur && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setErreur(null)}>
            {erreur}
          </Alert>
        )}

        {/* ========== Choix du mur ========== */}
        {mursOuverts.length === 0 ? (
          // ⚠️ §3 : un écran muet ferait croire à un bug. On dit POURQUOI.
          <Alert severity="warning">
            Aucun mur n&apos;est ouvert aux voies de grimpeurs pour le moment. Un ouvreur doit
            d&apos;abord ouvrir les voies sur un mur et y prendre la photo de référence de chaque
            section.
          </Alert>
        ) : (
          <>
            <Typography variant="h6" sx={{ mb: 1 }}>
              Choisissez un mur :
            </Typography>
            <Grid container spacing={2} sx={{ mb: 2 }}>
              {mursOuverts.map((wall) => {
                const raison = raisonTracageImpossible(config, wall);
                return (
                  <Grid size={{ xs: 12, sm: 6 }} key={wall}>
                    <Button
                      fullWidth
                      variant={murChoisi === wall ? 'contained' : 'outlined'}
                      onClick={() => setMurChoisi(wall)}
                      sx={{ p: 2, textTransform: 'none', justifyContent: 'flex-start' }}
                    >
                      <Box>
                        <Typography>{wall}</Typography>
                        {raison && (
                          <Typography variant="caption" color="error" sx={{ display: 'block' }}>
                            Photo de référence manquante
                          </Typography>
                        )}
                      </Box>
                    </Button>
                  </Grid>
                );
              })}
            </Grid>
          </>
        )}

        {/* ========== Voies du mur choisi ========== */}
        {murChoisi && (
          <Box sx={{ mt: 2 }}>
            <Divider sx={{ mb: 2 }} />
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              <Typography variant="h6">{murChoisi}</Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                {/* ⚠️ §5 : les listes passent par le magasin local, donc une voie créée à
                    l'instant peut ne pas apparaître. Le chemin de réparation est DIT ici
                    plutôt que découvert. */}
                <Button size="small" onClick={() => chargerVoies(murChoisi)}>
                  Rafraîchir
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  disabled={raisonTracageImpossible(config, murChoisi) !== null}
                  onClick={() => navigate(`/client/voies/nouvelle?mur=${encodeURIComponent(murChoisi)}`)}
                >
                  Tracer ma voie
                </Button>
              </Box>
            </Box>

            {raisonTracageImpossible(config, murChoisi) && (
              <Alert severity="warning" sx={{ mt: 1 }}>
                {raisonTracageImpossible(config, murChoisi)}
              </Alert>
            )}

            {/* ⚠️ Il y avait ici « ce mur ne porte que des voies de grimpeurs, pas de blocs
                d'ouvreur ». Cette phrase est devenue INDÉMONTRABLE depuis cet écran : les voies
                ouvertes ne disent plus rien des blocs, et cet écran ne charge pas les blocs — il
                l'affirmerait donc sans le savoir, et à tort sur un mur qui porte les deux. Une
                affirmation qu'un écran n'a pas les moyens de vérifier se retire, elle ne se
                reformule pas ; le mur et ses blocs sont annoncés là où ils sont comptés, sur
                l'écran des blocs du jour. */}

            {chargementVoies ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', my: 3 }}>
                <CircularProgress size={28} />
              </Box>
            ) : voiesAffichees.length === 0 ? (
              <Typography sx={{ my: 2 }}>
                Aucune voie sur ce mur pour le moment. Soyez le premier à en tracer une. Si vous
                venez d&apos;en créer une et qu&apos;elle n&apos;apparaît pas, touchez
                « Rafraîchir ».
              </Typography>
            ) : (
              <Stack spacing={1} sx={{ mt: 2 }}>
                {voiesAffichees.map((route) => {
                  const trajet = resumeTrajet(route, config);
                  return (
                    <Paper
                      key={route.id}
                      variant="outlined"
                      sx={{ p: 1.5, cursor: 'pointer' }}
                      onClick={() => ouvrirVoie(route)}
                    >
                      <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center' }}>
                        <Box
                          sx={{
                            width: 18, height: 18, borderRadius: '50%', flexShrink: 0,
                            backgroundColor: hexCouleur(route.proposed_grade),
                            border: '1px solid rgba(0,0,0,0.3)',
                          }}
                        />
                        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                          {/* ⚠️ Rendu comme du TEXTE, jamais en innerHTML : ce sont les
                              premiers champs libres multi-auteurs de l'application. */}
                          <Typography noWrap>{route.name}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            par {route.creator_name} · {libelleCouleur(route.proposed_grade)}
                            {trajet?.interMurs ? ` · départ ${trajet.depart} → arrivée ${trajet.arrivee}` : ''}
                            {trajet && !trajet.interMurs && trajet.multiSections ? ' · plusieurs sections' : ''}
                          </Typography>
                        </Box>
                        {route.course_only && <Chip size="small" label="Cours" />}
                      </Box>
                    </Paper>
                  );
                })}
              </Stack>
            )}
          </Box>
        )}

        {/* ========== Mes voies, périmées comprises ========== */}
        {historique.length > 0 && (
          <Box sx={{ mt: 4 }}>
            <Divider sx={{ mb: 2 }} />
            <Typography variant="h6" gutterBottom>
              Mes voies
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              Une voie quitte l&apos;affichage quand le mur est remis à zéro et re-photographié
              : ses prises n&apos;existent plus. Elle n&apos;est jamais supprimée, et reste ici.
            </Typography>
            <Stack spacing={1}>
              {historique.map(({ route, vivante }) => (
                <Paper key={route.id} variant="outlined" sx={{ p: 1.5, opacity: vivante ? 1 : 0.6 }}>
                  <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Typography sx={{ flexGrow: 1 }}>{route.name}</Typography>
                    <Chip
                      size="small"
                      color={vivante ? 'success' : 'default'}
                      label={vivante ? 'affichée' : 'mur remis à zéro'}
                    />
                    {route.is_active === false && <Chip size="small" color="error" label="retirée" />}
                    <Typography variant="caption" color="text.secondary">
                      {route.wall}
                    </Typography>
                  </Box>
                </Paper>
              ))}
            </Stack>
          </Box>
        )}

        <Button sx={{ mt: 3 }} onClick={() => navigate('/client/screen')}>
          Retour à mon espace
        </Button>
      </Paper>

      {/* ========== Détail d'une voie ========== */}
      <Dialog
        open={voieOuverte !== null}
        onClose={() => setVoieOuverte(null)}
        maxWidth="md"
        fullWidth
        fullScreen={mobile}
      >
        {voieOuverte && panDuDepart && (
          <>
            <DialogTitle>{voieOuverte.name}</DialogTitle>
            <DialogContent>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                {libelleSection(config, panDuDepart.wall, panDuDepart.position)} · tracée par{' '}
                {voieOuverte.creator_name}
              </Typography>

              {!estVoieVivante(voieOuverte, config) && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  Le mur a été remis à zéro depuis que cette voie a été tracée : ses prises
                  n&apos;existent plus. Elle est gardée pour mémoire.
                </Alert>
              )}

              {/* ⚠️ Les DEUX cotations, étiquetées, sans moyenne et sans arbitrage (§2 bis). */}
              <Typography sx={{ mb: 2 }}>
                <strong>Cotation : </strong>
                {consensus
                  ? formaterDoubleCotation(
                      {
                        creatorName: voieOuverte.creator_name,
                        creatorGrade: voieOuverte.proposed_grade,
                        consensus,
                      },
                      libelleCouleur
                    )
                  : `proposée par ${voieOuverte.creator_name} : ${libelleCouleur(voieOuverte.proposed_grade)}`}
              </Typography>

              {ascensions !== null && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  {compterReussites(ascensions)} réussite(s) déclarée(s) sur{' '}
                  {ascensions.length} grimpeur(s) l&apos;ayant essayée.
                </Typography>
              )}

              {voieOuverte.movement_note && (
                <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    Note du traceur
                  </Typography>
                  <Typography>{voieOuverte.movement_note}</Typography>
                </Paper>
              )}

              {voieOuverte.pans.map((pan, index) => (
                <Box key={`${pan.wall}|${pan.position}`} sx={{ mb: 2 }}>
                  {voieOuverte.pans.length > 1 && (
                    <Typography variant="subtitle2" gutterBottom>
                      {index + 1}. {libelleSection(config, pan.wall, pan.position)}
                    </Typography>
                  )}
                  <ClientRouteCanvas
                    photoUrl={getBoulderImageUrl(pan.photo_public_id, 'marking')}
                    pan={pan}
                  />
                </Box>
              ))}

              <Typography variant="caption" color="text.secondary">
                Jaune : départ · bleu : prises autorisées · vert : arrivée. Le trait blanc est
                l&apos;ordre dans lequel le traceur l&apos;a imaginée.
              </Typography>

              <Divider sx={{ my: 2 }} />

              <Typography variant="h6" gutterBottom>
                Mon ascension
              </Typography>
              <Stack spacing={2}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={saisie.success}
                      onChange={(e) => setSaisie((p) => ({ ...p, success: e.target.checked }))}
                    />
                  }
                  label={saisie.success ? "J'ai réussi cette voie" : "J'ai essayé sans réussir"}
                />
                {saisie.success && (
                  <FormControl size="small" sx={{ maxWidth: 220 }}>
                    <InputLabel id="essais-voie">Nombre d&apos;essais</InputLabel>
                    <Select
                      labelId="essais-voie"
                      label="Nombre d'essais"
                      value={saisie.attempts ?? ''}
                      onChange={(e) =>
                        setSaisie((p) => ({ ...p, attempts: Number(e.target.value) || null }))
                      }
                    >
                      {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => (
                        <MenuItem key={n} value={n}>
                          {n}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}
                <FormControl size="small" sx={{ maxWidth: 260 }}>
                  <InputLabel id="cotation-avis">Ma cotation (facultatif)</InputLabel>
                  <Select
                    labelId="cotation-avis"
                    label="Ma cotation (facultatif)"
                    value={saisie.proposed_grade ?? ''}
                    onChange={(e) =>
                      setSaisie((p) => ({ ...p, proposed_grade: (e.target.value as string) || null }))
                    }
                  >
                    <MenuItem value="">Je ne me prononce pas</MenuItem>
                    {colorGrades.map((c) => (
                      <MenuItem key={c.value} value={c.value}>
                        {c.label}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  label="Ma note (facultatif)"
                  multiline
                  rows={2}
                  value={saisie.note}
                  onChange={(e) => setSaisie((p) => ({ ...p, note: e.target.value }))}
                  helperText={`${saisie.note.length}/${NOTE_ASCENSION_MAX} caractères`}
                  slotProps={{ htmlInput: { maxLength: NOTE_ASCENSION_MAX } }}
                />
              </Stack>
            </DialogContent>
            <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
              {estStaff && voieOuverte.is_active !== false && (
                <Button color="error" onClick={() => retirerVoie(voieOuverte)}>
                  Retirer cette voie
                </Button>
              )}
              <Box sx={{ flexGrow: 1 }} />
              <Button onClick={() => setVoieOuverte(null)}>Fermer</Button>
              <Button variant="contained" onClick={enregistrerAscension} disabled={enregistrement}>
                Enregistrer
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Container>
  );
}
