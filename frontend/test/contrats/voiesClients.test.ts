// Contrat des VOIES CLIENTS, vérifié SUR LES SOURCES.
// docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §8.
//
// POURQUOI UN TEST QUI LIT DU CODE PLUTÔT QUE QUI L'EXÉCUTE. Les trois garanties portantes de
// ce chantier sont des ABSENCES, et une absence ne s'observe pas en exerçant un geste :
//
//   ① 🔴 aucune validation de voie client n'atteint `classement_profiles`, `colorCounts`, les
//      badges ni la saison (§1). C'est LA garantie du chantier : un grimpeur qui invente sa
//      ligne et la cote lui-même s'octroierait des points illimités et infalsifiables. Aucun
//      test d'exécution ne peut l'attraper — il faudrait prouver qu'un appel n'existe pas ;
//   ② changer la photo d'un mur n'écrit AUCUN document de voie : la péremption est une
//      conséquence de LECTURE. « Si un diff écrit sur les voies à la remise à zéro, l'ancre
//      n'est pas l'ancre » ;
//   ③ les trois champs libres sont rendus comme du TEXTE, jamais composés en HTML.
//
// S'y ajoutent deux synchronisations qui, si elles dérivaient, échoueraient EN SILENCE :
//   ④ le vocabulaire des cotations de `firestore.rules` contre `gymConfig.colorGrades` — une
//      couleur ajoutée dans la salle serait refusée côté serveur sans aucun message ;
//   ⑤ les plafonds des règles contre ceux du formulaire — « un plafond côté client seul ne
//      tient rien », mais un plafond serveur PLUS BAS que celui du client refuse une saisie
//      que l'interface vient d'accepter, au pied du mur.
//
// ⚠️ CE QUE CE FILET NE COUVRE PAS. Il lit des fichiers désignés par leur CHEMIN : un
// déplacement, un renommage, ou un cinquième écran qui écrirait des voies lui échappent. Comme
// le contrat de `registered_count`, c'est un filet contre le retour en arrière, pas une preuve
// d'exhaustivité. Il échoue bruyamment si l'un des chemins disparaît — c'est précisément le
// signal qu'il faut relire ce fichier.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { colorGrades } from '../../src/config/gymConfig';
import {
  NOM_VOIE_MAX, NOTE_VOIE_MAX, NOTE_ASCENSION_MAX, PRISES_PAR_PAN_MAX, PANS_PAR_VOIE_MAX,
} from '../../src/utils/clientRouteWrites';
import { formaterDoubleCotation, resumerCotations } from '../../src/utils/clientRouteGrade';
import { construireVoie } from '../../src/utils/clientRouteWrites';

const racine = join(__dirname, '..', '..');
const lire = (chemin: string): string => readFileSync(join(racine, chemin), 'utf8');

// ⚠️ Ces fichiers PARLENT abondamment de ce qu'ils ne font pas (c'est la discipline de
// commentaire du dépôt) : un filet qui confondrait la mention et l'appel serait rouge à
// perpétuité, donc ignoré — même raison que les exceptions connues de l'audit. On mesure donc
// le CODE, commentaires retirés (y compris les commentaires JSX, qui sont des blocs).
const codeSeul = (chemin: string): string =>
  lire(chemin)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((ligne) => !ligne.trim().startsWith('//'))
    .join('\n');

const ECRAN_VOIES = 'src/pages/Client/Routes/ClientRoutes.tsx';
const ECRAN_FORMULAIRE = 'src/pages/Client/Routes/ClientRouteForm.tsx';
const ECRAN_MURS = 'src/pages/Ouvreur/WallModes/WallModesManager.tsx';
const CANVAS = 'src/components/ClientRouteCanvas.tsx';
const MODULE_ECRITURES = 'src/utils/clientRouteWrites.ts';
const MODULE_VOIES = 'src/utils/clientRoutes.ts';
const REGLES = '../firestore.rules';

describe('① 🔴 aucun point, nulle part : la clause portante du §1', () => {
  // Les grandeurs qui, touchées, donneraient des points à une voie client. `level` est inclus
  // parce qu'un badge de couleur pilote le niveau, qui pilote la Roulette et les défis.
  const interdits = [
    'classement_profiles',
    'colorCounts',
    'client_badges',
    'client_boulder_results',
    'calculateDailyPoints',
    'calculatePoints',
    'calculateCompetitionPoints',
    'scoreDeltaForValidation',
    'isWithinSeasonWindow',
    'levelSync',
    'user_ludic_state',
    'weeklyMissions',
  ];

  for (const fichier of [ECRAN_VOIES, ECRAN_FORMULAIRE, MODULE_ECRITURES, MODULE_VOIES, CANVAS]) {
    it(`${fichier} ne touche à aucune grandeur de classement`, () => {
      const code = codeSeul(fichier);
      for (const interdit of interdits) {
        expect(code, `${fichier} ne doit pas mentionner ${interdit} dans son code`).not.toContain(
          interdit
        );
      }
    });
  }

  it("les seules collections écrites par les écrans de voies sont client_routes et client_route_ascents", () => {
    const code = [ECRAN_VOIES, ECRAN_FORMULAIRE].map(codeSeul).join('\n');
    const collections = new Set(
      [...code.matchAll(/collection\(db,\s*'([^']+)'\)/g)].map((m) => m[1])
    );
    const docs = new Set([...code.matchAll(/doc\(db,\s*'([^']+)'/g)].map((m) => m[1]));
    // ⚠️ Taille d'abord : si la mesure ne trouvait plus rien, l'assertion d'appartenance
    // passerait verte sur un ensemble vide.
    expect(collections.size + docs.size).toBeGreaterThan(0);
    for (const nom of [...collections, ...docs]) {
      expect(
        ['client_routes', 'client_route_ascents', 'app_config', 'users'],
        `collection touchée : ${nom}`
      ).toContain(nom);
    }
  });
});

describe('② changer une photo de mur n’écrit aucun document de voie', () => {
  it("l'écran des murs ne mentionne client_routes que pour la MODÉRATION, jamais pour la photo", () => {
    const source = lire(ECRAN_MURS);
    // La remise à zéro passe par `construirePatchSections`, dont les tests affirment que le
    // patch ne porte qu'une clé `walls` (src/utils/wallSectionWrites.test.ts).
    expect(source).toContain('construirePatchSections');
    expect(source).toContain('appliquerPhotoSection');
    // Et l'écran n'écrit ni voies ni ascensions : aucune écriture de masse à la remise à zéro.
    expect(source).not.toContain('client_routes');
    expect(source).not.toContain('client_route_ascents');
  });

  it("l'écran des murs ne compose pas lui-même le patch de configuration", () => {
    // Un patch écrit à la main dans l'écran échapperait au test exécutable qui garde la
    // clause ② : c'est la même leçon que `executerCloture`, seul chemin de bascule.
    const source = lire(ECRAN_MURS);
    expect(source).toContain("from '../../../utils/wallSectionWrites'");
    expect(source).not.toMatch(/setDoc\([^)]*\{\s*walls:/);
  });
});

describe('③ les trois champs libres sont du TEXTE, jamais du HTML', () => {
  for (const fichier of [ECRAN_VOIES, ECRAN_FORMULAIRE, CANVAS]) {
    it(`${fichier} ne compose aucun HTML`, () => {
      const source = codeSeul(fichier);
      // 🔴 Le 10/11 a montré que passer d'un `textContent` à une chaîne HTML perd
      // l'échappement automatique, et que sur l'écran du moniteur le nom affiché est celui de
      // QUELQU'UN D'AUTRE, lu dans Firestore. Ici c'est le cas général, pas l'exception : ces
      // champs sont écrits par n'importe quel compte, les douze comptes de mineurs compris.
      expect(source).not.toContain('dangerouslySetInnerHTML');
      expect(source).not.toContain('innerHTML');
    });
  }

  it('la composition de la double cotation ne fabrique aucun balisage', () => {
    // ⚠️ L'assertion porte sur LES CARACTÈRES qui rendent l'injection possible, jamais sur la
    // présence d'un mot : un test qui exigerait l'absence de « onerror= » rougirait sur un
    // échappement correct, et resterait vert sur un balisage fabriqué sans ce mot.
    const hostile = '<img src=x onerror="alert(1)">';
    const texte = formaterDoubleCotation(
      {
        creatorName: hostile,
        creatorGrade: 'bleu',
        consensus: resumerCotations([{ proposed_grade: 'rose' }], colorGrades.map((c) => c.value)),
      },
      (v) => v
    );
    // Le nom passe VERBATIM : la fonction ne prétend pas assainir (ce serait une fausse
    // sécurité), elle ne fait que ne rien construire. L'échappement est celui de React, qui
    // rend une chaîne comme du texte.
    expect(texte).toContain(hostile);
    // Et elle n'ajoute AUCUN chevron de son cru : tout chevron de la sortie vient de la
    // donnée, donc sera échappé au rendu.
    const chevronsAjoutes =
      (texte.match(/[<>]/g) ?? []).length - (hostile.match(/[<>]/g) ?? []).length;
    expect(chevronsAjoutes).toBe(0);
  });

  it('la composition du document de voie ne transforme pas les caractères hostiles', () => {
    // Même raison : échapper à l'écriture produirait des `&lt;` stockés en base, qui se
    // réafficheraient tels quels. On stocke le texte, on l'affiche comme du texte.
    const hostile = `<script>"'&`;
    const doc = construireVoie({
      uid: 'u',
      creatorName: 'N',
      saisie: {
        name: hostile,
        proposed_grade: 'bleu',
        movement_note: hostile,
        course_only: false,
        pans: [
          {
            wall: 'Dévers 40°',
            position: 'centre',
            photo_public_id: 'p',
            start_holds: [{ x: 0.1, y: 0.9 }],
            holds: [],
            end_holds: [{ x: 0.9, y: 0.1 }],
          },
        ],
      },
    });
    expect(doc.name).toBe(hostile);
    expect(doc.movement_note).toBe(hostile);
  });
});

describe('④ le vocabulaire des cotations des règles suit gymConfig', () => {
  it('liste EXACTEMENT les mêmes couleurs, dans le même ordre', () => {
    const regles = lire(REGLES);
    const bloc = regles.match(/function colorVocabulary\(\)\s*\{\s*return \[([^\]]+)\]/);
    expect(bloc, 'colorVocabulary() doit exister dans firestore.rules').not.toBeNull();
    const dansLesRegles = (bloc as RegExpMatchArray)[1]
      .split(',')
      .map((s) => s.trim().replace(/^'|'$/g, ''))
      .filter((s) => s.length > 0);
    const dansLApplication = colorGrades.map((c) => c.value);
    // Taille d'abord : une liste amputée passerait verte en ne comparant que ce qui reste.
    expect(dansLesRegles).toHaveLength(dansLApplication.length);
    expect(dansLesRegles).toEqual(dansLApplication);
  });

  it("n'autorise PAS « mystere » comme cotation proposée", () => {
    // Ce n'est pas une cotation mais l'absence annoncée de cotation publique : l'accepter
    // ferait valoir « Mystère » à une voie que personne n'a jamais cachée.
    const bloc = lire(REGLES).match(/function colorVocabulary\(\)\s*\{\s*return \[([^\]]+)\]/);
    expect((bloc as RegExpMatchArray)[1]).not.toContain('mystere');
  });
});

describe('⑤ les plafonds des règles suivent ceux du formulaire', () => {
  const regles = (): string => lire(REGLES);

  it('plafonne le nom de voie à la même valeur que le formulaire', () => {
    expect(regles()).toContain(`data.name.size() <= ${NOM_VOIE_MAX}`);
  });

  it('plafonne les deux notes à la même valeur que le formulaire', () => {
    expect(NOTE_VOIE_MAX).toBe(NOTE_ASCENSION_MAX);
    expect(regles()).toContain(`data.movement_note.size() <= ${NOTE_VOIE_MAX}`);
    expect(regles()).toContain(`data.note.size() <= ${NOTE_ASCENSION_MAX}`);
  });

  it('plafonne les prises par section à la même valeur que le formulaire', () => {
    expect(regles()).toContain(`<= ${PRISES_PAR_PAN_MAX}`);
  });

  it('déplie EXACTEMENT autant de sections que le plafond du formulaire', () => {
    // ⚠️ Le langage des règles n'a pas de boucle : le plafond y est DÉPLIÉ. Relever
    // PANS_PAR_VOIE_MAX côté client sans ajouter une ligne ici ferait refuser l'écriture
    // sans aucun message — exactement le piège d'`isAppendOnly4` et de ses quatre positions.
    const source = regles();
    expect(source).toContain(`pans.size() <= ${PANS_PAR_VOIE_MAX}`);
    const positionsDepliees = (source.match(/isValidClientRoutePan\(pans\[\d\]\)/g) ?? []).length;
    expect(positionsDepliees).toBe(PANS_PAR_VOIE_MAX);
  });
});

describe('⑥ une voie client ne peut pas entrer dans une mini-compétition', () => {
  it("le formulaire de mini-compétition ne lit QUE la collection boulders", () => {
    // 🔴 §6 bis : une voie peut être un EXERCICE de séance, jamais un bloc de
    // MINI-COMPÉTITION. Une mini-compétition compte des points, recalculés depuis
    // `boulderColor` figé à la validation ; une voie client n'a pas de couleur, donc elle y
    // vaudrait ZÉRO EN SILENCE — exactement le piège des blocs mystères, importé dans une
    // séance devant des élèves. La garantie est STRUCTURELLE (deux collections distinctes),
    // et c'est cette structure que le test garde.
    const source = lire('src/pages/Moniteur/MiniCompetitions/MiniCompetitionForm.tsx');
    expect(source).toContain("collection(db, 'boulders')");
    expect(source).not.toContain('client_routes');
  });
});

describe('⑦ une seule implémentation du redimensionnement d’image', () => {
  const APPELANTS = [
    'src/pages/Ouvreur/DailyBoulders/DailyBoulderForm.tsx',
    'src/pages/Ouvreur/CompetitionBoulders/CompetitionBoulderForm.tsx',
    ECRAN_MURS,
  ];

  it('le module partagé existe et porte la résolution de stockage', () => {
    const source = lire('src/utils/imageResize.ts');
    expect(source).toContain('LARGEUR_IMAGE_STOCKEE');
    expect(source).toContain('export function resizeAndCompressImage');
  });

  for (const appelant of APPELANTS) {
    it(`${appelant} importe le module et n'en garde pas de copie`, () => {
      // 🔴 Cette fonction était écrite DEUX FOIS, mot pour mot, dans les deux formulaires
      // d'ouvreur — deux écrans que personne n'ouvre jamais côte à côte, donc une divergence
      // que personne n'était en position de voir (même forme d'échec que le diplôme sans son
      // fond). Et le chantier change justement la valeur qui diverge : la résolution.
      const source = lire(appelant);
      expect(source).toMatch(/import \{[^}]*resizeAndCompressImage[^}]*\} from '.*utils\/imageResize'/);
      expect(source).not.toContain('const resizeAndCompressImage');
      expect(source).not.toContain('const dataUrlToFile');
    });
  }

  it('le rayon des marques est relatif partout, et plus jamais le littéral 15', () => {
    // ⚠️ VÉRIFIER QUE LE DANGER EXISTE (troisième clause, celle qu'on oublie) : sans un
    // appelant qui dessine réellement des cercles, les deux assertions ci-dessus ne
    // garderaient rien. On mesure donc le nombre de sites de dessin, puis leur forme.
    for (const appelant of APPELANTS.slice(0, 2)) {
      const source = lire(appelant);
      const relatifs = (source.match(/rayonMarqueur\(canvas\.width\)/g) ?? []).length;
      expect(relatifs, `${appelant} : sites de dessin`).toBe(4);
      expect(source).not.toMatch(/hold\.y \* canvas\.height, 15,/);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// ⑧ 🔴 LA PRÉSENTATION D'UN MUR SE DÉRIVE, ELLE NE SE STOCKE PAS
// docs/plans/2026-12-09-CN-plan-voies-activables-par-mur.md §2.
//
// Deux clauses d'ABSENCE, qu'aucun test d'exécution ne peut attraper : on ne peut pas exécuter
// « personne n'a stocké de mode » ni « aucun écran n'a recomposé la décision ». Le filet lit
// donc les SOURCES, comme le contrat de `registered_count` et celui du multiplicateur.
// ─────────────────────────────────────────────────────────────────────────────────────────────
const MODULE_MURS = 'src/utils/wallModes.ts';
const MODULE_PATCHS = 'src/utils/wallSectionWrites.ts';
const ECRAN_BLOCS = 'src/pages/Client/Daily/ClientDaily.tsx';

describe('⑧ la présentation est dérivée, et sa décision est unique', () => {
  it("aucun module de configuration ne stocke de mode ni d'absence de blocs", () => {
    // Le champ stocké est la CAPACITÉ seule. Un `mode`, un `presentation`, un `est_pan` ou un
    // compte de blocs recopié dans `app_config/murs` rouvrirait le défaut : un réglage posé à
    // tort puis oublié, qui cache des blocs vivants.
    for (const fichier of [MODULE_MURS, MODULE_PATCHS]) {
      const code = codeSeul(fichier);
      for (const interdit of ["mode:", "'spray'", '"spray"', 'est_pan', 'sans_blocs', 'presentation:']) {
        expect(code, `${fichier} / ${interdit}`).not.toContain(interdit);
      }
      // ⚠️ Et la capacité, elle, doit bien y être : une clause d'absence satisfaite par un
      // fichier vide ne garantit rien.
      expect(code, fichier).toContain('voies_ouvertes');
    }
  });

  it('🔴 la décision « blocs ou voies » ne se prend QUE dans presentationDuMur', () => {
    // ⚠️ VÉRIFIER QUE LE DANGER EXISTE : le module doit réellement contenir la décision,
    // sinon les deux assertions suivantes gardent le vide.
    const module = codeSeul(MODULE_MURS);
    expect(module).toContain('export function presentationDuMur');
    expect(module).toMatch(/nbBlocsActifs > 0 \? 'blocs' : 'voies'/);

    // Aucun écran ne recompose la condition lui-même : la recomposer serait créer un second
    // endroit où elle peut diverger — le motif `role`/`roles[]`, `buildCompetitionParticipant`
    // et le gabarit du diplôme, trois fois le même échec dans ce dépôt.
    for (const ecran of [ECRAN_BLOCS, ECRAN_VOIES, ECRAN_MURS]) {
      const code = codeSeul(ecran);
      expect(code, `${ecran} : condition recomposée`).not.toMatch(/length === 0 &&[^\n]*voiesOuvertes/i);
      expect(code, `${ecran} : condition recomposée`).not.toMatch(/voiesOuvertesSurLeMur\([^)]*\)\s*&&[^\n]*=== 0/);
    }

    // ⚠️ Et l'écran des blocs du jour, qui est celui qui redirige, passe bien par la fonction.
    expect(codeSeul(ECRAN_BLOCS)).toContain('presentationDuMur(murModes, wall');
  });

  it("l'écran des voies n'affirme rien sur les blocs d'un mur, qu'il ne charge pas", () => {
    // ⚠️ Une affirmation qu'un écran n'a pas les moyens de vérifier se retire. Cet écran ne
    // lit jamais `boulders` : il ne peut donc pas dire « ce mur ne porte pas de blocs ».
    const code = codeSeul(ECRAN_VOIES);
    expect(code).not.toContain("collection(db, 'boulders')");
    // ⚠️ `codeSeul` et non la source brute : le texte JSX est du code (il survit), un
    // commentaire non. Mesurée sur la source brute, cette clause rougissait à cause du
    // commentaire qui EXPLIQUE la phrase retirée — un filet qui confond l'affirmation et son
    // explication est rouge à perpétuité, donc ignoré.
    expect(code).not.toContain('pas de blocs');
    expect(code).not.toContain('mode spray');
  });

  it("ouvrir les voies et désactiver les blocs sont DEUX gestes, dans deux fonctions", () => {
    // 🔴 Le couplage était le défaut : « passer en spray » désactivait dans la foulée. Les
    // deux fonctions doivent exister séparément, et celle qui écrit la capacité ne doit porter
    // AUCUNE écriture de bloc.
    const code = codeSeul(ECRAN_MURS);
    expect(code).toContain('const changerVoiesOuvertes');
    expect(code).toContain('const proposerDesactivation');
    expect(code).not.toContain('const changerMode');

    // Le corps de `changerVoiesOuvertes` s'arrête à sa propre écriture : on en extrait le
    // texte jusqu'à la fonction suivante, et on y vérifie qu'aucun bloc n'est touché.
    const depart = code.indexOf('const changerVoiesOuvertes');
    const fin = code.indexOf('const proposerDesactivation');
    expect(depart).toBeGreaterThan(0);
    expect(fin).toBeGreaterThan(depart);
    const corps = code.slice(depart, fin);
    for (const interdit of ['boulders', 'is_active', 'writeBatch', 'setBascule']) {
      expect(corps, `changerVoiesOuvertes / ${interdit}`).not.toContain(interdit);
    }
    // ⚠️ Et le geste de désactivation RELIT la base — jamais un compte déduit de l'écran.
    const corpsDesactivation = code.slice(fin, fin + 1400);
    expect(corpsDesactivation).toContain("where('is_active', '==', true)");
    expect(corpsDesactivation).toContain('setBascule');
  });
});
