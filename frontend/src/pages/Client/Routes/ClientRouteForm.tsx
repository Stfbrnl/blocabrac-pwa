// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 / §2 bis / §6 bis :
// formulaire de création d'une voie client — marquage des prises sur la photo de référence de
// la section, cotation proposée, note de mouvement, drapeau de cours.
//
// 🔴 LA STRUCTURE EST UNE LISTE DE PANS DÈS LA V1, même si l'interface n'en expose qu'un par
// défaut. Une ligne qui franchit un angle est une voie dont les prises vivent sur deux
// sections — une voie mono-section est alors une liste à un élément, sans cas particulier.
// Shaper la liste maintenant coûte zéro ; l'ajouter plus tard est une migration.
//
// 🔴 ET AUCUNE IMAGE N'EST ENVOYÉE ICI. Une voie ne stocke que des coordonnées relatives
// contre l'identifiant de la photo de sa section : trente grimpeurs × trois lignes, ce serait
// quatre-vingt-dix images Cloudinary si l'on recopiait le flux de l'ouvreur. Avec l'ancre
// photo : une image par mur et par remise à zéro, et des documents de quelques centaines
// d'octets.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert, Box, Button, ButtonGroup, Chip, CircularProgress, Container, Divider,
  FormControl, FormControlLabel, InputLabel, MenuItem, Paper, Select, Stack, Switch,
  TextField, Typography,
} from '@mui/material';
import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { useAuthState } from 'react-firebase-hooks/auth';
import { auth, db } from '../../../services/firebaseConfig';
import { walls as listeMurs, colorGrades } from '../../../config/gymConfig';
import { getBoulderImageUrl } from '../../../services/imageStorage';
import ClientRouteCanvas, { type ModeMarquage } from '../../../components/ClientRouteCanvas';
import {
  normaliserConfigMurs, toutesSectionsPretes, libelleSection, nomSection,
  type MursConfig, type SectionPosition, CONFIG_MURS_VIDE,
} from '../../../utils/wallModes';
import type { ClientRoutePan } from '../../../utils/clientRoutes';
import { nombreDePrises } from '../../../utils/clientRouteTrace';
import {
  validerVoie, construireVoie, NOM_VOIE_MAX, NOTE_VOIE_MAX, PRISES_PAR_PAN_MAX,
  PANS_PAR_VOIE_MAX, type SaisieVoie,
} from '../../../utils/clientRouteWrites';
import { shortParticipantName } from '../../../utils/participantDisplayName';

const couleursConnues = colorGrades.map((c) => c.value);

const MODES: Array<{ mode: ModeMarquage; libelle: string }> = [
  { mode: 'deplacer', libelle: 'Déplacer' },
  { mode: 'start', libelle: 'Départ' },
  { mode: 'hold', libelle: 'Prises' },
  { mode: 'end', libelle: 'Arrivée' },
];

export default function ClientRouteForm(): JSX.Element {
  const [user] = useAuthState(auth);
  const navigate = useNavigate();
  const [parametres] = useSearchParams();
  const murInitial = parametres.get('mur');

  const [config, setConfig] = useState<MursConfig>(CONFIG_MURS_VIDE);
  const [nomCreateur, setNomCreateur] = useState<string>('');
  const [chargement, setChargement] = useState<boolean>(true);
  const [erreurs, setErreurs] = useState<string[]>([]);
  const [envoi, setEnvoi] = useState<boolean>(false);

  const [pans, setPans] = useState<ClientRoutePan[]>([]);
  const [panActif, setPanActif] = useState<number>(0);
  // ⚠️ Le mode démarre sur « Déplacer » : le premier geste sur un spray est de cadrer, et un
  // mode de pose par défaut ferait poser une prise au premier contact.
  const [mode, setMode] = useState<ModeMarquage>('deplacer');
  const [sectionAAjouter, setSectionAAjouter] = useState<string>('');

  const [nom, setNom] = useState<string>('');
  const [cotation, setCotation] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [pourCours, setPourCours] = useState<boolean>(false);

  useEffect(() => {
    const lire = async (): Promise<void> => {
      try {
        const [murs, profil] = await Promise.all([
          getDoc(doc(db, 'app_config', 'murs')),
          user ? getDoc(doc(db, 'users', user.uid)) : Promise.resolve(null),
        ]);
        const lue = normaliserConfigMurs(murs.exists() ? murs.data() : null);
        setConfig(lue);
        // Premier pan posé d'office sur le mur demandé, s'il a une section prête. Fait ICI,
        // dans le rappel asynchrone, et non dans un effet dédié : un effet qui pose un état
        // dérivé de ce qu'un autre effet vient de lire enchaîne deux rendus pour rien.
        const possibles = toutesSectionsPretes(lue, listeMurs);
        const premiere = possibles.find((s) => s.wall === murInitial) ?? possibles[0];
        if (premiere) {
          setPans([
            {
              wall: premiere.wall,
              position: premiere.position,
              photo_public_id: premiere.photo_public_id,
              holds: [],
              start_holds: [],
              end_holds: [],
            },
          ]);
        }
        // ⚠️ Nom TRONQUÉ à l'écriture (prénom + initiale), pas à l'affichage : le document est
        // lisible par tout compte authentifié, et douze comptes de mineurs sont actifs. Même
        // doctrine que le palmarès gelé — tronquer à l'affichage protège l'écran, tronquer à
        // l'écriture protège la donnée.
        const data = profil?.data() ?? {};
        setNomCreateur(
          shortParticipantName({
            first_name: (data.first_name as string) ?? null,
            last_name: (data.last_name as string) ?? null,
          })
        );
      } catch (error: unknown) {
        console.error('Lecture impossible :', error);
        setErreurs(["La configuration des murs n'a pas pu être lue."]);
      } finally {
        setChargement(false);
      }
    };
    lire();
  }, [user, murInitial]);

  // Toutes les sections PRÊTES de la salle : c'est ce qui rend possible une voie qui démarre
  // sur un mur et finit sur le voisin (les murs sont jointifs). L'ordre est celui du circuit
  // physique, puis de gauche à droite.
  const sectionsPossibles = useMemo(
    () => toutesSectionsPretes(config, listeMurs),
    [config]
  );

  const majPan = (index: number, transformer: (pan: ClientRoutePan) => ClientRoutePan): void => {
    setPans((prev) => prev.map((pan, i) => (i === index ? transformer(pan) : pan)));
  };

  const placerPrise = (x: number, y: number): void => {
    const pan = pans[panActif];
    if (!pan) return;
    if (nombreDePrises(pan) >= PRISES_PAR_PAN_MAX) {
      setErreurs([`Pas plus de ${PRISES_PAR_PAN_MAX} prises marquées par section.`]);
      return;
    }
    majPan(panActif, (p) => {
      if (mode === 'start') return { ...p, start_holds: [...p.start_holds, { x, y }] };
      if (mode === 'end') return { ...p, end_holds: [...p.end_holds, { x, y }] };
      return { ...p, holds: [...p.holds, { x, y }] };
    });
  };

  // ⚠️ Défaire la DERNIÈRE prise marquée, quel que soit son rôle : l'ordre de marquage est de
  // la donnée (c'est lui qui fait le tracé), donc défaire doit suivre cet ordre et non la
  // liste d'un rôle en particulier.
  const defaireDerniere = (): void => {
    majPan(panActif, (p) => {
      if (p.end_holds.length > 0) return { ...p, end_holds: p.end_holds.slice(0, -1) };
      if (p.holds.length > 0) return { ...p, holds: p.holds.slice(0, -1) };
      if (p.start_holds.length > 0) return { ...p, start_holds: p.start_holds.slice(0, -1) };
      return p;
    });
  };

  const toutEffacer = (): void => {
    majPan(panActif, (p) => ({ ...p, start_holds: [], holds: [], end_holds: [] }));
  };

  const ajouterPan = (): void => {
    const [wall, position] = sectionAAjouter.split('|');
    if (!wall || !position) return;
    const section = sectionsPossibles.find((s) => s.wall === wall && s.position === position);
    if (!section) return;
    if (pans.some((p) => p.wall === wall && p.position === position)) {
      setErreurs(['Cette section fait déjà partie de la voie.']);
      return;
    }
    setPans((prev) => [
      ...prev,
      {
        wall: section.wall,
        position: section.position as SectionPosition,
        photo_public_id: section.photo_public_id,
        holds: [],
        start_holds: [],
        end_holds: [],
      },
    ]);
    setPanActif(pans.length);
    setSectionAAjouter('');
  };

  const retirerPan = (index: number): void => {
    setPans((prev) => prev.filter((_, i) => i !== index));
    setPanActif(0);
  };

  const enregistrer = async (): Promise<void> => {
    if (!user) return;
    const saisie: SaisieVoie = {
      name: nom,
      proposed_grade: cotation,
      movement_note: note,
      course_only: pourCours,
      pans,
    };
    const verdict = validerVoie(saisie, couleursConnues);
    if (!verdict.ok) {
      setErreurs(verdict.erreurs);
      return;
    }
    setErreurs([]);
    setEnvoi(true);
    try {
      const document = construireVoie({ uid: user.uid, creatorName: nomCreateur, saisie });
      const cree = await addDoc(collection(db, 'client_routes'), {
        ...document,
        createdAt: serverTimestamp(),
      });
      navigate(`/client/voies?mur=${encodeURIComponent(document.wall)}&creee=${cree.id}`);
    } catch (error: unknown) {
      console.error('Création de la voie impossible :', error);
      setErreurs(["La voie n'a pas pu être enregistrée. Réessayez."]);
    } finally {
      setEnvoi(false);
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

  if (sectionsPossibles.length === 0) {
    // ⚠️ §3 : jamais un bouton inerte — on dit pourquoi c'est impossible.
    return (
      <Container maxWidth="md">
        <Paper sx={{ p: 3, mt: 3 }}>
          <Typography variant="h5" gutterBottom>
            Tracer ma voie
          </Typography>
          <Alert severity="warning">
            Aucune section de mur ne porte encore de photo de référence : impossible de tracer
            une voie. C&apos;est un ouvreur qui prend ces photos, et il les reprend à chaque
            remise à zéro du mur.
          </Alert>
          <Button sx={{ mt: 2 }} onClick={() => navigate('/client/voies')}>
            Retour
          </Button>
        </Paper>
      </Container>
    );
  }

  const pan = pans[panActif];
  const sectionsLibres = sectionsPossibles.filter(
    (s) => !pans.some((p) => p.wall === s.wall && p.position === s.position)
  );

  return (
    <Container maxWidth="md">
      <Paper sx={{ p: 3, mt: 3 }}>
        <Typography variant="h5" gutterBottom>
          Tracer ma voie
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Marquez les prises <strong>dans l&apos;ordre où l&apos;on grimpe</strong> : le tracé
          en découle. Les prises sont la règle, le tracé n&apos;est que votre intention. Cette
          voie ne rapportera aucun point au classement.
        </Typography>

        {erreurs.length > 0 && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setErreurs([])}>
            <Stack>
              {erreurs.map((e) => (
                <span key={e}>{e}</span>
              ))}
            </Stack>
          </Alert>
        )}

        {/* ========== Sections de la voie ========== */}
        {pans.length > 1 && (
          <Box sx={{ mb: 2, display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
            <Typography variant="body2">Sections :</Typography>
            {pans.map((p, i) => (
              <Chip
                key={`${p.wall}|${p.position}`}
                label={`${i + 1}. ${nomSection(p.wall, p.position)} (${nombreDePrises(p)})`}
                color={i === panActif ? 'primary' : 'default'}
                onClick={() => setPanActif(i)}
                onDelete={i === 0 ? undefined : () => retirerPan(i)}
              />
            ))}
          </Box>
        )}

        {pan && (
          <>
            <Typography variant="subtitle1" gutterBottom>
              {libelleSection(config, pan.wall, pan.position)}
            </Typography>
            <ButtonGroup sx={{ mb: 1, flexWrap: 'wrap' }}>
              {MODES.map((m) => (
                <Button
                  key={m.mode}
                  variant={mode === m.mode ? 'contained' : 'outlined'}
                  onClick={() => setMode(m.mode)}
                >
                  {m.libelle}
                </Button>
              ))}
            </ButtonGroup>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
              {mode === 'deplacer'
                ? 'Mode déplacement : faites glisser et zoomez sans rien marquer.'
                : 'Touchez une prise sur la photo pour la marquer.'}
            </Typography>

            <ClientRouteCanvas
              photoUrl={getBoulderImageUrl(pan.photo_public_id, 'marking')}
              pan={pan}
              mode={mode}
              onPlacerPrise={placerPrise}
              afficherRangs
            />

            <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap', alignItems: 'center' }}>
              <Button size="small" onClick={defaireDerniere}>
                Défaire la dernière
              </Button>
              <Button size="small" color="error" onClick={toutEffacer}>
                Tout effacer
              </Button>
              <Typography variant="caption" color="text.secondary">
                {pan.start_holds.length} départ · {pan.holds.length} prises ·{' '}
                {pan.end_holds.length} arrivée
              </Typography>
            </Box>
          </>
        )}

        {/* ========== Une voie peut franchir un angle, et même un mur ========== */}
        {sectionsLibres.length > 0 && pans.length < PANS_PAR_VOIE_MAX && (
          <Box sx={{ display: 'flex', gap: 1, mt: 2, alignItems: 'center', flexWrap: 'wrap' }}>
            <FormControl size="small" sx={{ minWidth: 240 }}>
              <InputLabel id="ajout-section">Ajouter une section à la voie</InputLabel>
              <Select
                labelId="ajout-section"
                label="Ajouter une section à la voie"
                value={sectionAAjouter}
                onChange={(e) => setSectionAAjouter(e.target.value)}
              >
                {sectionsLibres.map((s) => (
                  <MenuItem key={`${s.wall}|${s.position}`} value={`${s.wall}|${s.position}`}>
                    {nomSection(s.wall, s.position)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Button size="small" disabled={!sectionAAjouter} onClick={ajouterPan}>
              Ajouter
            </Button>
            <Typography variant="caption" color="text.secondary">
              Pour une ligne qui franchit un angle ou passe sur le mur voisin. La voie
              appartient au mur où elle <strong>démarre</strong>.
            </Typography>
          </Box>
        )}

        <Divider sx={{ my: 3 }} />

        <Stack spacing={2}>
          <TextField
            label="Nom de la voie"
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            slotProps={{ htmlInput: { maxLength: NOM_VOIE_MAX } }}
            helperText={`${nom.length}/${NOM_VOIE_MAX} caractères`}
            required
          />
          {/* ⚠️ SÉLECTEUR, jamais du texte libre : la production porte déjà sept blocs à
              cotation non canonique (« noire », « Rouge »), et un champ de cotation écrit par
              les clients est exactement la façon dont ça se reproduit à l'échelle de la salle. */}
          <FormControl>
            <InputLabel id="cotation-proposee">Cotation que je propose</InputLabel>
            <Select
              labelId="cotation-proposee"
              label="Cotation que je propose"
              value={cotation}
              onChange={(e) => setCotation(e.target.value)}
            >
              {colorGrades.map((c) => (
                <MenuItem key={c.value} value={c.value}>
                  {c.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <TextField
            label="Note de mouvement (facultatif)"
            multiline
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            slotProps={{ htmlInput: { maxLength: NOTE_VOIE_MAX } }}
            helperText={`${note.length}/${NOTE_VOIE_MAX} caractères — l'intention, un avertissement, le nom que vous lui donnez.`}
          />
          {/* ⚠️ §6 bis : CONVENTION D'AFFICHAGE, pas une protection. Le dire ainsi évite de
              refaire l'erreur de `classementOptIn`, présenté comme un choix alors qu'il
              n'était qu'un filtre de requête. */}
          <FormControlLabel
            control={
              <Switch checked={pourCours} onChange={(e) => setPourCours(e.target.checked)} />
            }
            label="Voie de cours : la masquer dans la liste publique du mur"
          />
          <Typography variant="caption" color="text.secondary">
            Ce réglage n&apos;est qu&apos;un filtre d&apos;affichage : la voie reste lisible par
            tout compte connecté, comme les profils de classement.
          </Typography>
        </Stack>

        <Box sx={{ display: 'flex', gap: 1, mt: 3 }}>
          <Button variant="contained" onClick={enregistrer} disabled={envoi}>
            Enregistrer ma voie
          </Button>
          <Button onClick={() => navigate('/client/voies')}>Annuler</Button>
        </Box>
      </Paper>
    </Container>
  );
}
