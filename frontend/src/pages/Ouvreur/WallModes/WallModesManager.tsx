// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 / §3 / §6 :
// écran ouvreur — mode de chaque mur, sections, et photo de référence de chaque section.
//
// 🔴 C'EST L'ÉCRAN DU VRAI OBSTACLE DU CHANTIER (§3). « La fonctionnalité n'existe sur une
// section que si quelqu'un y a pris une photo de référence, et qu'il la reprend à chaque
// rotation. » Ce n'est pas une photo par mur, c'est une photo par SECTION — sept murs adultes
// dont certains en comptent trois. L'écran est donc écrit pour qu'un responsable photos
// désigné voie en un coup d'œil ce qui est à jour et ce qui manque.
//
// ⚠️ UNE SEULE LECTURE pour toute la salle (`app_config/murs`), et un `onSnapshot` pour que la
// bascule se propage en direct aux grimpeurs présents.
//
// 🔴 ET LA PROPRIÉTÉ PORTANTE : REMPLACER UNE PHOTO N'ÉCRIT AUCUN DOCUMENT DE VOIE. La
// péremption est une conséquence de LECTURE (une voie référence la photo sur laquelle elle a
// été tracée), jamais une écriture de masse. Les patchs sont composés par
// `utils/wallSectionWrites.ts`, dont les tests affirment qu'ils ne portent qu'une clé `walls`.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, Chip, CircularProgress, Container, Dialog, DialogActions,
  DialogContent, DialogContentText, DialogTitle, Divider, FormControl, InputLabel,
  MenuItem, Paper, Select, Stack, Typography,
} from '@mui/material';
import { PhotoCamera as PhotoCameraIcon, Delete as DeleteIcon } from '@mui/icons-material';
import {
  collection, doc, getDocs, onSnapshot, query, setDoc, where, writeBatch,
} from 'firebase/firestore';
import { db } from '../../../services/firebaseConfig';
import { walls as listeMurs } from '../../../config/gymConfig';
import { uploadSectionPhoto, getBoulderImageUrl } from '../../../services/imageStorage';
import { resizeAndCompressImage, dataUrlToFile } from '../../../utils/imageResize';
import { decouperEnLots } from '../../../utils/firestoreBatchChunks';
import {
  normaliserConfigMurs, voiesOuvertesSurLeMur, presentationDuMur, sectionsDuMur,
  positionsDisponibles, libelleSection,
  type MursConfig, type SectionPosition, CONFIG_MURS_VIDE,
} from '../../../utils/wallModes';
import {
  construirePatchVoiesOuvertes, construirePatchSections, appliquerPhotoSection,
  ajouterSection, retirerSection,
} from '../../../utils/wallSectionWrites';
// ⚠️ Un identifiant dérivé d'un nom de mur ne peut PAS contenir d'espace : `aria-labelledby`
// est une liste d'identifiants séparés par des espaces, donc « ajout-Dévers 40° » y est lu
// comme DEUX identifiants dont aucun n'existe (voir utils/domIds.ts, et le filet
// test/assertNoOrphanLabels.mjs qui a trouvé le défaut sur les sept murs).
import { identifiantDepuis } from '../../../utils/domIds';

const CONFIG_DOC = 'murs';

interface BasculeEnAttente {
  wall: string;
  blocsActifs: string[];
}

// ⚠️ AU NIVEAU MODULE, pas dans un `useCallback` : la règle ESLint
// `react-hooks/set-state-in-effect` suit la référence d'un `useCallback`, et un `setState`
// placé dedans est compté comme synchrone dans l'effet qui l'appelle. Le `setState` vit donc
// chez l'appelant, dans le `.then` — et cette fonction redevient une simple lecture.
//
// ⚠️ UNE requête pour toute la salle, la même que celle de l'écran des grimpeurs (blocs
// quotidiens actifs) — pas une requête par mur, qui en ferait sept.
// ⚠️ Et un échec rend `null`, jamais un objet vide : l'écran dit alors « compte indisponible »
// plutôt que d'afficher un zéro. Un zéro inventé annoncerait « ce mur présentera ses voies »,
// qui est précisément la conclusion rassurante et fausse.
async function lireComptesParMur(): Promise<Record<string, number> | null> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'boulders'),
        where('type', '==', 'daily'),
        where('is_active', '==', true)
      )
    );
    const comptes: Record<string, number> = {};
    snap.forEach((d) => {
      const mur = d.data().wall;
      if (typeof mur !== 'string') return;
      comptes[mur] = (comptes[mur] ?? 0) + 1;
    });
    return comptes;
  } catch (error: unknown) {
    console.error('Comptage des blocs par mur impossible :', error);
    return null;
  }
}

export default function WallModesManager(): JSX.Element {
  const navigate = useNavigate();
  const [config, setConfig] = useState<MursConfig>(CONFIG_MURS_VIDE);
  const [chargement, setChargement] = useState<boolean>(true);
  const [message, setMessage] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [bascule, setBascule] = useState<BasculeEnAttente | null>(null);
  const [positionAAjouter, setPositionAAjouter] = useState<Record<string, SectionPosition | ''>>({});
  // ✅ Nombre de blocs quotidiens ACTIFS par mur. Sans lui cet écran serait muet sur son propre
  // effet : la présentation étant dérivée, « ouvrir les voies » ne montre les voies que sur un
  // mur sans blocs, et l'ouvreur doit le voir AVANT de cliquer.
  // ⚠️ Affichage seulement. La DÉCISION de désactiver relit la base au moment du geste
  // (`proposerDesactivation`) : un compte affiché peut être en retard, un compte relu non.
  const [blocsParMur, setBlocsParMur] = useState<Record<string, number> | null>(null);

  // ⚠️ `onSnapshot` ici, contrairement au reste de l'application (cache-first) : ce document
  // est UNIQUE, minuscule, et sa bascule doit se voir en direct sur l'écran des grimpeurs
  // présents dans la salle (§6). Un seul abonnement pour les dix murs.
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'app_config', CONFIG_DOC),
      (snap) => {
        setConfig(normaliserConfigMurs(snap.exists() ? snap.data() : null));
        setChargement(false);
      },
      (error: unknown) => {
        console.error('Lecture de app_config/murs impossible :', error);
        setErreur("La configuration des murs n'a pas pu être lue.");
        setChargement(false);
      }
    );
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    let vivant = true;
    lireComptesParMur().then((comptes) => {
      if (vivant) setBlocsParMur(comptes);
    });
    return () => {
      vivant = false;
    };
  }, []);

  const ecrire = useCallback(async (patch: object, confirmation: string): Promise<void> => {
    // ⚠️ `merge: true` : le patch ne décrit QUE le mur touché. Un `setDoc` complet reconstruit
    // depuis l'état React écraserait le travail d'un autre ouvreur sur un autre mur.
    await setDoc(doc(db, 'app_config', CONFIG_DOC), patch, { merge: true });
    setMessage(confirmation);
  }, []);

  // 🔴 CE GESTE N'ÉCRIT QUE LA CAPACITÉ, et ne propose plus rien d'autre.
  //
  // Il proposait de désactiver les blocs du mur dans la foulée, parce que « passer en spray »
  // voulait dire les deux à la fois. C'était la confusion que ce chantier défait : ouvrir les
  // voies sur le Güllich ne doit RIEN faire à ses vingt-deux blocs. La désactivation est
  // devenue une seconde décision, avec son propre bouton (`proposerDesactivation`).
  const changerVoiesOuvertes = async (wall: string, ouvertes: boolean): Promise<void> => {
    setErreur(null);
    setMessage(null);
    setEnCours(wall);
    try {
      await ecrire(
        construirePatchVoiesOuvertes(wall, ouvertes),
        ouvertes
          ? `Les grimpeurs peuvent désormais tracer leurs voies sur ${wall}. Ses blocs ne sont pas touchés.`
          : `Les voies de grimpeurs sont fermées sur ${wall}. Les voies déjà tracées ne sont pas supprimées.`
      );
    } catch (error: unknown) {
      console.error('Ouverture des voies impossible :', error);
      setErreur("L'ouverture des voies n'a pas pu être enregistrée.");
    } finally {
      setEnCours(null);
    }
  };

  // ⚠️ MOTIF EXACT DE LA CLÔTURE COUPLÉE DU 07/11, conservé : relire la BASE, ANNONCER LE
  // COMPTE, offrir sans forcer — jamais déduire le compte de l'état de l'écran, qui peut être
  // en retard. Et un geste sans effet le DIT, au lieu de n'ouvrir aucune fenêtre : un succès
  // silencieux est indiscernable d'un no-op.
  const proposerDesactivation = async (wall: string): Promise<void> => {
    setErreur(null);
    setMessage(null);
    setEnCours(wall);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'boulders'),
          where('wall', '==', wall),
          where('type', '==', 'daily'),
          where('is_active', '==', true)
        )
      );
      if (snap.empty) {
        setMessage(`${wall} ne porte déjà aucun bloc actif : il n'y a rien à désactiver.`);
        return;
      }
      setBascule({ wall, blocsActifs: snap.docs.map((d) => d.id) });
    } catch (error: unknown) {
      console.error('Lecture des blocs du mur impossible :', error);
      setErreur("Les blocs de ce mur n'ont pas pu être relus. Rien n'a été modifié.");
    } finally {
      setEnCours(null);
    }
  };

  const desactiverBlocs = async (): Promise<void> => {
    if (!bascule) return;
    const ids = bascule.blocsActifs;
    setEnCours(bascule.wall);
    let lotsCommites = 0;
    try {
      // ⚠️ `decouperEnLots` : un `writeBatch` plafonne à 500 opérations, et au-delà `commit()`
      // lève sans que RIEN ne soit écrit — la classe de panne que ce dépôt redoute le plus.
      const lots = decouperEnLots(ids);
      for (const lot of lots) {
        const batch = writeBatch(db);
        for (const id of lot) batch.update(doc(db, 'boulders', id), { is_active: false });
        await batch.commit();
        lotsCommites += 1;
      }
      setMessage(
        `${ids.length} bloc(s) désactivé(s) sur ${bascule.wall}. Ils ne sont pas supprimés : les validations passées et les statistiques les gardent.`
      );
      setBascule(null);
      // ⚠️ La présentation du mur vient de changer : relire le compte, sinon l'écran continue
      // d'annoncer un état qui n'existe plus.
      setBlocsParMur(await lireComptesParMur());
    } catch (error: unknown) {
      console.error('Désactivation des blocs impossible :', error);
      // ⚠️ Le découpage échange « rien n'est écrit » contre « peut-être une partie » : le
      // message doit le DIRE. Un message qui affirmerait « aucun bloc n'a été modifié » serait
      // vrai avec un lot et faux avec deux.
      setErreur(
        lotsCommites === 0
          ? "Aucun bloc n'a été désactivé. Réessayez."
          : `Échec en cours de route : ${lotsCommites} lot(s) ont été écrits, les suivants non. Relancez la bascule pour terminer.`
      );
    } finally {
      setEnCours(null);
    }
  };

  const changerPhoto = async (
    wall: string,
    position: SectionPosition,
    fichier: File
  ): Promise<void> => {
    setErreur(null);
    setMessage(null);
    setEnCours(`${wall}|${position}`);
    try {
      const redimensionnee = await resizeAndCompressImage(fichier);
      const envoyee = await uploadSectionPhoto(
        dataUrlToFile(redimensionnee, `section-${wall}-${position}.jpg`)
      );
      const sections = appliquerPhotoSection(
        sectionsDuMur(config, wall),
        position,
        envoyee.publicId,
        new Date().toISOString()
      );
      await ecrire(
        construirePatchSections(wall, sections),
        `Nouvelle photo de référence pour ${libelleSection(config, wall, position)}. Les voies tracées sur l'ancienne photo quittent l'affichage — elles ne sont pas supprimées, leurs créateurs les retrouvent dans « Mes voies ».`
      );
    } catch (error: unknown) {
      console.error('Envoi de la photo de section impossible :', error);
      setErreur(
        error instanceof Error ? error.message : "La photo n'a pas pu être enregistrée."
      );
    } finally {
      setEnCours(null);
    }
  };

  const ajouter = async (wall: string): Promise<void> => {
    const position = positionAAjouter[wall];
    if (!position) return;
    setEnCours(wall);
    try {
      await ecrire(
        construirePatchSections(wall, ajouterSection(sectionsDuMur(config, wall), position)),
        `Section « ${position} » déclarée sur ${wall}. Il reste à y prendre la photo de référence : sans elle, personne ne peut y tracer.`
      );
      setPositionAAjouter((prev) => ({ ...prev, [wall]: '' }));
    } catch (error: unknown) {
      console.error("Ajout de section impossible :", error);
      setErreur("La section n'a pas pu être déclarée.");
    } finally {
      setEnCours(null);
    }
  };

  const retirer = async (wall: string, position: SectionPosition): Promise<void> => {
    setEnCours(`${wall}|${position}`);
    try {
      await ecrire(
        construirePatchSections(wall, retirerSection(sectionsDuMur(config, wall), position)),
        `Section « ${position} » retirée de ${wall}. Ses voies ne s'affichent plus (elles ne sont pas supprimées).`
      );
    } catch (error: unknown) {
      console.error('Retrait de section impossible :', error);
      setErreur("La section n'a pas pu être retirée.");
    } finally {
      setEnCours(null);
    }
  };

  const resume = useMemo(() => {
    let sectionsDeclarees = 0;
    let sectionsPhotographiees = 0;
    for (const wall of listeMurs) {
      for (const section of sectionsDuMur(config, wall)) {
        sectionsDeclarees += 1;
        if (section.photo_public_id) sectionsPhotographiees += 1;
      }
    }
    return { sectionsDeclarees, sectionsPhotographiees };
  }, [config]);

  if (chargement) {
    return (
      <Container maxWidth="md">
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 6 }}>
          <CircularProgress />
        </Box>
      </Container>
    );
  }

  return (
    <Container maxWidth="md">
      <Paper sx={{ p: 3, mt: 3 }}>
        <Typography variant="h4" gutterBottom>
          Murs et photos de référence
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Un grimpeur ne peut tracer sa propre voie sur une section que si elle porte une photo
          de référence à jour. À chaque remise à zéro du mur, reprenez la photo depuis le même
          emplacement : les voies tracées sur l&apos;ancienne photo quittent alors
          l&apos;affichage d&apos;un seul geste.
        </Typography>
        {/* ⚠️ Un instrument annonce son dénominateur : « 4 sections sur 7 photographiées »,
            jamais un nombre nu. C'est la charge récurrente du §3, et elle se voit ici. */}
        <Alert severity="info" sx={{ mb: 2 }}>
          {resume.sectionsPhotographiees} section(s) photographiée(s) sur{' '}
          {resume.sectionsDeclarees} déclarée(s), tous murs confondus.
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

        <Stack spacing={2}>
          {/* ⚠️ L'ordre est celui de `gymConfig.walls` — le circuit physique réel de la salle,
              jamais l'alphabet : on ouvre les sections en marchant dans la salle. */}
          {listeMurs.map((wall) => {
            const ouvertes = voiesOuvertesSurLeMur(config, wall);
            const sections = sectionsDuMur(config, wall);
            const libres = positionsDisponibles(config, wall);
            const nbBlocs = blocsParMur?.[wall] ?? null;
            // ⚠️ La présentation n'est annoncée que si le compte est CONNU : sans lui on ne
            // peut pas la dériver, et l'inventer serait la pire des réponses.
            const presentation =
              nbBlocs === null ? null : presentationDuMur(config, wall, nbBlocs);
            return (
              <Paper key={wall} variant="outlined" sx={{ p: 2 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
                  <Typography variant="h6">{wall}</Typography>
                  <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Chip
                      size="small"
                      color={ouvertes ? 'secondary' : 'default'}
                      label={ouvertes ? 'Voies ouvertes' : 'Voies fermées'}
                    />
                    {nbBlocs !== null && (
                      <Chip size="small" variant="outlined" label={`${nbBlocs} bloc(s) actif(s)`} />
                    )}
                    <Button
                      size="small"
                      disabled={enCours === wall}
                      onClick={() => changerVoiesOuvertes(wall, !ouvertes)}
                    >
                      {ouvertes ? 'Fermer les voies' : 'Ouvrir les voies'}
                    </Button>
                    {/* 🔴 LA SECONDE DÉCISION, séparée : désactiver les blocs d'un mur n'est plus
                        une conséquence de l'ouverture des voies. Deux boutons, deux décisions. */}
                    <Button
                      size="small"
                      color="error"
                      disabled={enCours === wall}
                      onClick={() => proposerDesactivation(wall)}
                    >
                      Désactiver ses blocs
                    </Button>
                  </Box>
                </Box>

                {/* ✅ Ce que les grimpeurs verront, DÉRIVÉ et annoncé : c'est l'information qui
                    rend les deux décisions compréhensibles. Un mur à voies ouvertes qui porte
                    encore des blocs montre ses blocs — il ne devient un « pan » que quand il
                    n'en a plus aucun, et sans qu'on retouche sa configuration. */}
                {presentation !== null && (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    {presentation === 'voies'
                      ? `Les grimpeurs voient les voies tracées sur ${wall} : il ne porte plus aucun bloc.`
                      : ouvertes
                        ? `Les grimpeurs voient les ${nbBlocs} bloc(s) de ${wall}, avec ses voies offertes à côté.`
                        : `Les grimpeurs voient les blocs de ${wall}, comme avant.`}
                  </Typography>
                )}

                <Divider sx={{ my: 1.5 }} />

                {sections.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    Aucune section déclarée : les grimpeurs ne peuvent pas tracer de voie sur ce
                    mur.
                  </Typography>
                ) : (
                  <Stack spacing={1}>
                    {sections.map((section) => {
                      const clef = `${wall}|${section.position}`;
                      return (
                        <Box
                          key={clef}
                          sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}
                        >
                          {section.photo_public_id ? (
                            <Box
                              component="img"
                              src={getBoulderImageUrl(section.photo_public_id, 'thumb')}
                              alt={`Photo de référence de ${libelleSection(config, wall, section.position)}`}
                              sx={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 1 }}
                            />
                          ) : (
                            <Box
                              sx={{
                                width: 72, height: 72, borderRadius: 1, display: 'flex',
                                alignItems: 'center', justifyContent: 'center',
                                backgroundColor: 'action.hover',
                              }}
                            >
                              <PhotoCameraIcon color="disabled" />
                            </Box>
                          )}
                          <Box sx={{ flexGrow: 1, minWidth: 160 }}>
                            <Typography variant="subtitle2">{section.position}</Typography>
                            <Typography variant="caption" color={section.photo_public_id ? 'text.secondary' : 'error'}>
                              {section.photo_public_id
                                ? `Photographiée le ${section.photo_updated_at ? new Date(section.photo_updated_at).toLocaleDateString('fr-FR') : 'date inconnue'}`
                                : 'Pas encore de photo de référence'}
                            </Typography>
                          </Box>
                          <Button
                            component="label"
                            size="small"
                            variant="outlined"
                            startIcon={<PhotoCameraIcon />}
                            disabled={enCours === clef}
                          >
                            {section.photo_public_id ? 'Reprendre la photo' : 'Prendre la photo'}
                            <input
                              hidden
                              type="file"
                              accept="image/*"
                              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                                const fichier = e.target.files?.[0];
                                e.target.value = '';
                                if (fichier) changerPhoto(wall, section.position, fichier);
                              }}
                            />
                          </Button>
                          <Button
                            size="small"
                            color="error"
                            startIcon={<DeleteIcon />}
                            disabled={enCours === clef}
                            onClick={() => retirer(wall, section.position)}
                          >
                            Retirer
                          </Button>
                        </Box>
                      );
                    })}
                  </Stack>
                )}

                {libres.length > 0 && (
                  <Box sx={{ display: 'flex', gap: 1, mt: 1.5, alignItems: 'center' }}>
                    <FormControl size="small" sx={{ minWidth: 160 }}>
                      <InputLabel id={identifiantDepuis('ajout', wall)}>Déclarer une section</InputLabel>
                      <Select
                        labelId={identifiantDepuis('ajout', wall)}
                        label="Déclarer une section"
                        value={positionAAjouter[wall] ?? ''}
                        onChange={(e) =>
                          setPositionAAjouter((prev) => ({
                            ...prev,
                            [wall]: e.target.value as SectionPosition,
                          }))
                        }
                      >
                        {libres.map((position) => (
                          <MenuItem key={position} value={position}>
                            {position}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    <Button
                      size="small"
                      disabled={!positionAAjouter[wall] || enCours === wall}
                      onClick={() => ajouter(wall)}
                    >
                      Ajouter
                    </Button>
                  </Box>
                )}
              </Paper>
            );
          })}
        </Stack>

        <Button sx={{ mt: 3 }} onClick={() => navigate('/ouvreur')}>
          Retour à l&apos;espace ouvreur
        </Button>
      </Paper>

      {/* ⚠️ Le compte est RELU en base et annoncé — jamais déduit de l'état d'un écran. */}
      <Dialog open={bascule !== null} onClose={() => setBascule(null)}>
        <DialogTitle>Désactiver les blocs de {bascule?.wall} ?</DialogTitle>
        <DialogContent>
          <DialogContentText component="div">
            <Typography sx={{ mb: 2 }}>
              {bascule?.blocsActifs.length} bloc(s) d&apos;ouvreur sont encore actifs sur{' '}
              {bascule?.wall}. À désactiver quand ils ne sont plus au mur : sinon ils resteraient
              affichés aux grimpeurs sans exister physiquement.
            </Typography>
            <Typography sx={{ mb: 2 }}>
              Les désactiver ne les supprime pas — les validations passées, les classements et
              les badges les gardent. Les badges de couleur qui en dépendent se mettront en
              veille, comme pour n&apos;importe quel bloc retiré.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Ce geste ne touche QUE les blocs : l&apos;ouverture des voies sur ce mur n&apos;en
              dépend pas et reste telle quelle. « Plus tard » ne perd rien.
            </Typography>
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setBascule(null)}>Plus tard</Button>
          <Button color="error" variant="contained" onClick={desactiverBlocs} disabled={enCours !== null}>
            Désactiver les {bascule?.blocsActifs.length} blocs
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  );
}
