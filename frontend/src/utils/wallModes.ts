// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 / §6 :
// état des murs — mode courant et liste des SECTIONS, chacune portant l'identifiant de sa
// photo de référence courante.
//
// 🔴 L'UNITÉ N'EST PAS LE MUR, C'EST LA SECTION. Certains murs ne tiennent pas sur une photo
// (le Réta Adultes en demande trois, à cause des angles qu'il forme) : ces pans *sont* des
// sections. Un mur porte donc une liste de sections, et une voie appartient à une section.
//
// ⚠️ UN SEUL DOCUMENT pour tous les murs (`app_config/murs`) : une lecture, pas huit. C'est
// aussi ce qui rend la comparaison « photo d'une voie contre photo courante de sa section »
// gratuite — les deux vivent dans ce document.
//
// ⚠️ PARTAGE DES RÔLES, à ne jamais inverser : `gymConfig.walls` possède l'IDENTITÉ et
// l'ORDRE des murs (l'ordre du circuit physique réel). Ce document ne possède que le MODE
// courant et la liste des sections. Un mur absent du document garde son mode par défaut.
//
// ⚠️ Module PUR : aucun import Firestore, comme `roulette.ts`, `challenges.ts` et
// `weeklyGoal.ts`. Ce qui le rend trivialement testable.

// 🔴 Vocabulaire CLOS, et ce sont toujours des POSITIONS, jamais un texte libre : l'identité
// d'une section se DÉRIVE du mur et de sa position (pas de faute de frappe, pas de
// divergence possible entre deux saisies du même pan).
//
// ⚠️ L'ordre suit LE CORPS, de gauche à droite — comme l'ordre de `walls` suit le circuit
// physique de la salle. Les deux rangements obéissent au déplacement dans la salle, jamais à
// l'alphabet.
export const SECTION_POSITIONS = ['gauche', 'centre', 'droit'] as const;

export type SectionPosition = typeof SECTION_POSITIONS[number];

export type WallMode = 'normal' | 'spray';

// ⚠️ Le défaut est 'normal' : un mur absent du document se comporte comme avant le chantier.
export const WALL_MODE_DEFAUT: WallMode = 'normal';

export interface SectionConfig {
  position: SectionPosition;
  // `null` = section déclarée mais pas encore photographiée. État NORMAL et fréquent :
  // c'est l'état d'un mur dont personne n'a encore pris la photo de référence (§3 du plan,
  // le vrai obstacle du chantier). L'écran doit dire POURQUOI on ne peut pas y tracer.
  photo_public_id: string | null;
  // Horodatage ISO de la dernière prise de vue — affichage seulement, jamais consommé par
  // la décision de validité (c'est l'identifiant de la photo qui tranche, §2).
  photo_updated_at?: string | null;
}

export interface WallConfig {
  mode: WallMode;
  sections: SectionConfig[];
}

export interface MursConfig {
  walls: Record<string, WallConfig>;
}

export const CONFIG_MURS_VIDE: MursConfig = { walls: {} };

export function estPositionValide(valeur: unknown): valeur is SectionPosition {
  return typeof valeur === 'string' && (SECTION_POSITIONS as readonly string[]).includes(valeur);
}

// 🔴 Identité DÉRIVÉE du mur et de la position, jamais stockée : deux saisies du même pan
// produisent forcément la même clé. C'est ce qui rend impossible la divergence qu'un nom
// d'usage libre aurait introduite.
export function sectionKey(wall: string, position: SectionPosition): string {
  return `${wall}|${position}`;
}

// Nom d'usage parlé dans la salle : « Güllich gauche », « Réta Adultes centre ».
export function nomSection(wall: string, position: SectionPosition): string {
  return `${wall} ${position}`;
}

// Libellé AFFICHÉ : sur un mur d'un seul tenant (le Dévers 40°), « Dévers 40° centre » est du
// bruit — personne ne dit ça. La position n'est annoncée que si le mur en a plusieurs.
export function libelleSection(config: MursConfig, wall: string, position: SectionPosition): string {
  return sectionsDuMur(config, wall).length > 1 ? nomSection(wall, position) : wall;
}

function normaliserSection(raw: unknown): SectionConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const brut = raw as Record<string, unknown>;
  if (!estPositionValide(brut.position)) return null;
  const photo = brut.photo_public_id;
  return {
    position: brut.position,
    photo_public_id: typeof photo === 'string' && photo.length > 0 ? photo : null,
    photo_updated_at: typeof brut.photo_updated_at === 'string' ? brut.photo_updated_at : null,
  };
}

// Lecture DÉFENSIVE du document : un mode inconnu, une position inconnue ou une section en
// double sont écartés plutôt que propagés. ⚠️ Une section en double par position rendrait
// l'identité `sectionKey` ambiguë, c'est-à-dire exactement ce que le vocabulaire clos
// cherche à empêcher — c'est donc ici, à la lecture, qu'elle se perd, et pas à l'usage.
export function normaliserConfigMurs(raw: unknown): MursConfig {
  if (!raw || typeof raw !== 'object') return CONFIG_MURS_VIDE;
  const brut = (raw as Record<string, unknown>).walls;
  if (!brut || typeof brut !== 'object') return CONFIG_MURS_VIDE;

  const walls: Record<string, WallConfig> = {};
  for (const [wall, valeur] of Object.entries(brut as Record<string, unknown>)) {
    if (!valeur || typeof valeur !== 'object') continue;
    const entree = valeur as Record<string, unknown>;
    const mode: WallMode = entree.mode === 'spray' ? 'spray' : WALL_MODE_DEFAUT;
    const brutes = Array.isArray(entree.sections) ? entree.sections : [];
    const vues = new Set<SectionPosition>();
    const sections: SectionConfig[] = [];
    for (const rawSection of brutes) {
      const section = normaliserSection(rawSection);
      if (!section || vues.has(section.position)) continue;
      vues.add(section.position);
      sections.push(section);
    }
    sections.sort(
      (a, b) => SECTION_POSITIONS.indexOf(a.position) - SECTION_POSITIONS.indexOf(b.position)
    );
    walls[wall] = { mode, sections };
  }
  return { walls };
}

export function modeDuMur(config: MursConfig, wall: string): WallMode {
  return config.walls[wall]?.mode ?? WALL_MODE_DEFAUT;
}

export function sectionsDuMur(config: MursConfig, wall: string): SectionConfig[] {
  return config.walls[wall]?.sections ?? [];
}

// 🔴 LA FONCTION PORTANTE DU CHANTIER : la photo courante d'une section. C'est elle qui, en
// étant comparée à la photo référencée par une voie, décide si la voie est vivante ou
// historique (§2). `null` quand la section n'existe pas ou n'a pas encore de photo — et une
// voie ne peut jamais être vivante contre `null`.
export function photoCouranteDeSection(
  config: MursConfig,
  wall: string,
  position: SectionPosition
): string | null {
  return sectionsDuMur(config, wall).find((s) => s.position === position)?.photo_public_id ?? null;
}

// Sections réellement utilisables : déclarées ET photographiées.
export function sectionsPretes(config: MursConfig, wall: string): SectionConfig[] {
  return sectionsDuMur(config, wall).filter((s) => s.photo_public_id !== null);
}

// ⚠️ §3 du plan : « un mur sans photo de référence à jour affiche POURQUOI on ne peut pas y
// tracer, pas un bouton inerte ». Le message est composé ici, pas dans l'écran — un écran
// muet ferait croire à un bug, et la raison est la même pour tous les écrans qui la posent.
export function raisonTracageImpossible(config: MursConfig, wall: string): string | null {
  const sections = sectionsDuMur(config, wall);
  if (sections.length === 0) {
    return `Aucune section n'est déclarée sur ${wall} : il faut d'abord qu'un ouvreur en déclare une et y prenne la photo de référence.`;
  }
  if (sectionsPretes(config, wall).length === 0) {
    return `Les sections de ${wall} n'ont pas encore de photo de référence : impossible d'y tracer une voie tant que personne n'a photographié le mur.`;
  }
  return null;
}

// ⚠️ `walls` est passé en argument (et non importé de gymConfig) pour garder le module pur
// ET pour que l'ordre rendu soit celui du circuit physique, qui appartient à gymConfig.
export function mursEnModeSpray(config: MursConfig, walls: readonly string[]): string[] {
  return walls.filter((wall) => modeDuMur(config, wall) === 'spray');
}

// Positions encore libres sur un mur — alimente le sélecteur « ajouter une section ».
export function positionsDisponibles(config: MursConfig, wall: string): SectionPosition[] {
  const prises = new Set(sectionsDuMur(config, wall).map((s) => s.position));
  return SECTION_POSITIONS.filter((p) => !prises.has(p));
}

// Toutes les sections prêtes de la salle, dans l'ordre du circuit puis de gauche à droite.
// ⚠️ C'est ce qui permet à une voie de partir d'un mur et de finir sur un autre (§2) : le
// formulaire de création donne accès aux sections voisines, pas seulement à celles du mur
// choisi.
export function toutesSectionsPretes(
  config: MursConfig,
  walls: readonly string[]
): Array<{ wall: string; position: SectionPosition; photo_public_id: string }> {
  const resultat: Array<{ wall: string; position: SectionPosition; photo_public_id: string }> = [];
  for (const wall of walls) {
    for (const section of sectionsPretes(config, wall)) {
      resultat.push({ wall, position: section.position, photo_public_id: section.photo_public_id as string });
    }
  }
  return resultat;
}
