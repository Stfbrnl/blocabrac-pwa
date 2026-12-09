// Contrat du GARDE DES PRÉFIXES PROTÉGÉS du nettoyage d'images Cloudinary.
// docs/plans/2026-12-09-CN-plan-correctifs-voies-clients.md §2.
//
// Deux moitiés, et la seconde est celle qu'on oublie :
//   ① la DÉCISION — reconnaître une ressource protégée — exercée dans les deux sens sur la
//      fonction pure ;
//   ② le RANG — le garde est appelé AVANT toute écriture. 🔴 « Un garde qui échoue ne doit
//      rien laisser derrière lui » : placé après la suppression il crierait juste et aurait
//      déjà détruit ; placé après `writeState` il laisserait un état qui fait croire à un run
//      sain. Le rang ne s'observe pas en exécutant la fonction — il se lit dans la source.
//
// ⚠️ Pourquoi un contrat de sources pour ②, et pas une exécution du script : lancer
// `cleanup-orphan-boulder-images.js` demande une clé de service de PRODUCTION et un accès
// Cloudinary. Un test qui les exigerait ne tournerait jamais en CI, donc ne garderait rien.
// Ce qui est vérifié ici est exactement ce qui peut l'être sans eux — et c'est dit dans le
// handoff, plutôt que laissé croire.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';

const require_ = createRequire(import.meta.url);
const racine = join(__dirname, '..', '..', '..');
const CHEMIN_SCRIPT = join(racine, 'scripts', 'cleanup-orphan-boulder-images.js');
const CHEMIN_LIB = join(racine, 'scripts', 'lib', 'prefixes-proteges.cjs');

const {
  PREFIXE_SECTIONS,
  PREFIXES_PROTEGES,
  ressourcesProtegees,
  messageDeRefus,
} = require_(CHEMIN_LIB) as {
  PREFIXE_SECTIONS: string;
  PREFIXES_PROTEGES: string[];
  ressourcesProtegees: (c: unknown) => string[];
  messageDeRefus: (p: string[]) => string;
};

const ressource = (publicId: string): { public_id: string; created_at: string } => ({
  public_id: publicId,
  created_at: '2026-01-01T00:00:00Z',
});

describe('① la décision : reconnaître une ressource protégée', () => {
  it('le préfixe protégé est bien celui où `uploadSectionPhoto` dépose ses photos', () => {
    // ⚠️ La vraie synchronisation à garder : si l'application change de dossier, ce garde
    // protège un préfixe que plus personne n'utilise — il naîtrait vert et inutile.
    const source = readFileSync(
      join(racine, 'frontend', 'src', 'services', 'imageStorage.ts'),
      'utf8'
    );
    const dossier = source.match(/uploadImage\(file,\s*'([^']+)'\)/g) ?? [];
    expect(dossier.length, 'deux dépôts attendus : blocs et sections').toBe(2);
    expect(source).toContain(`uploadImage(file, '${PREFIXE_SECTIONS.replace(/\/$/, '')}')`);
  });

  it('ne trouve RIEN sur un jeu de ressources de blocs légitimes', () => {
    // Le sens vert, sur la forme réelle des identifiants de ce projet.
    const candidates = [
      ressource('blocabrac/boulders/abc123'),
      ressource('blocabrac/boulders/def456'),
      ressource('blocabrac/boulders/sections-du-mur-photo'),
    ];
    expect(candidates).toHaveLength(3);
    expect(ressourcesProtegees(candidates)).toEqual([]);
  });

  it('REFUSE dès qu’une seule photo de section se trouve parmi les candidates', () => {
    const candidates = [
      ressource('blocabrac/boulders/abc123'),
      ressource('blocabrac/sections/spray-40-v2'),
      ressource('blocabrac/boulders/def456'),
    ];
    const trouvees = ressourcesProtegees(candidates);
    // Taille d'abord : une liste vide satisferait n'importe quelle assertion de contenu.
    expect(trouvees).toHaveLength(1);
    expect(trouvees[0]).toBe('blocabrac/sections/spray-40-v2');
  });

  it('les rend TOUTES, et dans l’ordre de la liste', () => {
    const candidates = [
      ressource('blocabrac/sections/a'),
      ressource('blocabrac/boulders/x'),
      ressource('blocabrac/sections/b'),
    ];
    expect(ressourcesProtegees(candidates)).toEqual([
      'blocabrac/sections/a',
      'blocabrac/sections/b',
    ]);
  });

  it('accepte aussi bien des identifiants nus que des ressources, et ignore les formes illisibles', () => {
    // Le script passe des ressources Cloudinary ; un appelant futur (ou un test) passera des
    // chaînes. Une forme inattendue ne doit ni lever ni être comptée comme protégée — lever
    // ferait échouer le nettoyage sur une ressource mal formée, la compter l'arrêterait à tort.
    expect(ressourcesProtegees(['blocabrac/sections/a', 'blocabrac/boulders/b'])).toEqual([
      'blocabrac/sections/a',
    ]);
    expect(ressourcesProtegees([null, undefined, {}, 42, { public_id: 7 }])).toEqual([]);
    expect(ressourcesProtegees(null)).toEqual([]);
  });

  it('ne se laisse PAS tromper par un préfixe qui ressemble', () => {
    // `startsWith` sur un préfixe terminé par `/` : « blocabrac/sections-anciennes/… » n'est
    // pas le dossier protégé, et « blocabrac/boulders/sections/… » non plus.
    const candidates = [
      ressource('blocabrac/sections-anciennes/x'),
      ressource('blocabrac/boulders/sections/y'),
      ressource('sections/z'),
    ];
    expect(ressourcesProtegees(candidates)).toEqual([]);
    expect(PREFIXE_SECTIONS.endsWith('/'), 'le préfixe doit se terminer par /').toBe(true);
  });

  it('le message de refus DIT ce qu’il protège et ce qu’une suppression coûterait', () => {
    // ⚠️ Un arrêt dont on ne comprend pas la raison se contourne — et celui-là sera lu dans
    // le journal d'une GitHub Action, des semaines après le changement qui l'a déclenché.
    const texte = messageDeRefus(['blocabrac/sections/spray-40-v2']);
    expect(texte).toContain('blocabrac/sections/spray-40-v2');
    expect(texte).toMatch(/voies/i);
    expect(texte).toMatch(/aucune suppression/i);
    expect(texte).toMatch(/dérogation/i);
  });

  it('tronque la liste mais ANNONCE le reste', () => {
    const beaucoup = Array.from({ length: 23 }, (_, i) => `blocabrac/sections/s${i}`);
    const texte = messageDeRefus(beaucoup);
    expect(texte).toContain('23 ressource(s)');
    expect(texte).toContain('13 autre(s)');
  });
});

describe('② le rang : le garde passe avant toute écriture', () => {
  const source = (): string => readFileSync(CHEMIN_SCRIPT, 'utf8');

  it('le script importe le module partagé et ne recopie pas le préfixe', () => {
    const code = source();
    expect(code).toContain("require('./lib/prefixes-proteges.cjs')");
    // 🔴 Et son CODE ne contient aucun littéral du préfixe : une seconde copie divergerait
    // en silence, et c'est celle du script qui décide. Même leçon que le barème recopié en
    // CJS. ⚠️ Commentaires retirés : le script EXPLIQUE ce qu'il protège, et confondre la
    // mention avec la copie rendrait ce filet rouge à perpétuité, donc ignoré.
    const codeSeul = code
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .filter((ligne) => !ligne.trim().startsWith('//'))
      .join('\n');
    const litteraux = codeSeul.split(PREFIXE_SECTIONS).length - 1;
    expect(litteraux, `le préfixe ne doit apparaître que dans le module partagé`).toBe(0);
  });

  it('appelle le garde AVANT la suppression, le journal et l’état', () => {
    const code = source();
    const rang = (aiguille: string): number => {
      const i = code.indexOf(aiguille);
      expect(i, `introuvable dans le script : ${aiguille}`).toBeGreaterThan(-1);
      return i;
    };
    // ⚠️ On mesure le rang de l'APPEL, pas celui de l'import : un garde importé en tête et
    // appelé en queue serait exactement le défaut qu'on ferme.
    const garde = rang('ressourcesProtegees(cloudinaryResources)');
    for (const ecriture of [
      'await deleteCloudinaryResources(',
      'appendLog({ publicId: o.public_id',
      'writeState({ referenceCount:',
    ]) {
      expect(garde, `le garde doit précéder ${ecriture}`).toBeLessThan(rang(ecriture));
    }
  });

  it('s’arrête en code NON NUL, et n’offre aucune dérogation', () => {
    const code = source();
    const garde = code.indexOf('ressourcesProtegees(cloudinaryResources)');
    const bloc = code.slice(garde, garde + 500);
    expect(bloc).toContain('process.exit(1)');
    // 🔴 Pas de `--force` sur CE garde : une chute de références a une cause légitime
    // connue (rotation de secteur), une photo de section parmi les candidates n'en a aucune.
    expect(bloc).not.toContain('isForced');
    expect(bloc).not.toMatch(/--force|--accept/);
  });

  it('le garde anti-chute, lui, GARDE sa dérogation — les deux ne se confondent pas', () => {
    // ⚠️ Vérifier que le danger existe encore : si `isForced` disparaissait du script, le
    // test précédent passerait pour une raison fausse (plus aucune dérogation nulle part).
    const code = source();
    expect(code).toContain('isForced');
    expect(code).toContain("process.argv.includes('--force')");
  });
});

describe('le registre des préfixes protégés', () => {
  it('ne contient que des préfixes de dossier, terminés par /', () => {
    expect(PREFIXES_PROTEGES.length).toBeGreaterThanOrEqual(1);
    for (const prefixe of PREFIXES_PROTEGES) {
      expect(prefixe, prefixe).toMatch(/^blocabrac\/[a-z-]+\/$/);
    }
  });
});
