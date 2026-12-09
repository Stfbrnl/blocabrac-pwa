// ✅ docs/plans/2026-12-09-CN-plan-voies-clients-et-spray-wall.md §2 bis :
// rendu d'un PAN de voie client — la photo de référence de la section, le tracé
// semi-transparent dans l'ordre de marquage, et les trois couleurs de marques.
//
// 🔴 UNE SEULE COMPOSITION POUR DEUX LECTEURS : l'écran de marquage (le créateur) et l'écran
// de détail (le grimpeur qui trouve la voie). C'est la leçon du diplôme écrit deux fois
// (10/11/2026) : un écart entre deux chemins que personne n'ouvre côte à côte ne se manifeste
// jamais comme un écart, mais comme un résultat médiocre qu'on suppose normal.
//
// ✔️ ET C'EST ICI QUE L'ANCRE PHOTO PAIE : rien n'est cuit dans une image. La photo et les
// coordonnées sont composées AU RENDU, donc le défaut du rayon absolu (§2 bis) ne peut pas
// atteindre les voies clients, et la même voie se rend juste à n'importe quelle taille.
import { useEffect, useRef, useState } from 'react';
import { Box, Button, ButtonGroup, Typography } from '@mui/material';
import type { ClientRoutePan } from '../utils/clientRoutes';
import { construireTrace, pointsAbsolus, prisesMarquees } from '../utils/clientRouteTrace';
import { rayonMarqueur, epaisseurTrace } from '../utils/holdMarkers';

// Les trois couleurs de marquage. Jaune (départ) et vert (arrivée) sont celles des blocs
// d'ouvreur, délibérément : un grimpeur les connaît déjà. Le cyan des intermédiaires est
// nouveau et choisi pour ressortir sur un spray, où le mur lui-même porte toutes les couleurs.
export const COULEUR_DEPART = 'rgba(255, 215, 0, 0.55)';
export const COULEUR_INTERMEDIAIRE = 'rgba(0, 190, 255, 0.55)';
export const COULEUR_ARRIVEE = 'rgba(0, 220, 0, 0.55)';
const COULEUR_TRACE = 'rgba(255, 255, 255, 0.45)';

export type ModeMarquage = 'deplacer' | 'start' | 'hold' | 'end';

const ZOOMS = [1, 1.5, 2, 3, 4];

interface Props {
  photoUrl: string;
  pan: ClientRoutePan;
  // `undefined` = lecture seule. En mode 'deplacer', un clic ne pose rien : c'est ce qui
  // garantit qu'un geste de déplacement ne crée jamais une prise par accident.
  mode?: ModeMarquage;
  onPlacerPrise?: (x: number, y: number) => void;
  // Affiche le rang de chaque prise dans la séquence — utile au créateur pendant qu'il trace,
  // du bruit pour le grimpeur qui lit.
  afficherRangs?: boolean;
}

export default function ClientRouteCanvas({
  photoUrl,
  pan,
  mode,
  onPlacerPrise,
  afficherRangs = false,
}: Props): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const conteneurRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState<{ largeur: number; hauteur: number } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [largeurConteneur, setLargeurConteneur] = useState<number>(0);
  // ⚠️ On garde l'URL en échec, pas un booléen : changer de photo remet donc l'erreur à zéro
  // TOUT SEUL, sans appeler setState dans le corps d'un effet (ce qu'ESLint refuse, à juste
  // titre — un état dérivable n'a pas à être recalculé par un effet).
  const [urlEnErreur, setUrlEnErreur] = useState<string | null>(null);
  const erreurImage = urlEnErreur === photoUrl;
  const setErreurImage = (url: string): void => setUrlEnErreur(url);

  // Dimensions naturelles de la photo : le canvas garde la résolution de la photo pour que le
  // dessin reste net quand on zoome (c'est le CSS qui agrandit, pas le canvas qui s'étire).
  useEffect(() => {
    let vivant = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (vivant) setDimensions({ largeur: img.naturalWidth, hauteur: img.naturalHeight });
    };
    img.onerror = () => {
      if (vivant) setErreurImage(photoUrl);
    };
    img.src = photoUrl;
    return () => {
      vivant = false;
    };
  }, [photoUrl]);

  useEffect(() => {
    const mesurer = (): void => {
      if (conteneurRef.current) setLargeurConteneur(conteneurRef.current.clientWidth);
    };
    mesurer();
    window.addEventListener('resize', mesurer);
    return () => window.removeEventListener('resize', mesurer);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !dimensions) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = dimensions.largeur;
    canvas.height = dimensions.hauteur;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const rayon = rayonMarqueur(canvas.width);

      // ① LE TRACÉ, dans l'ordre de marquage. Il passe sous les marques : c'est l'intention,
      // pas la règle (« les prises sont la règle, le tracé est l'intention », §2 bis).
      const trace = pointsAbsolus(construireTrace(pan), canvas.width, canvas.height);
      if (trace.length >= 2) {
        ctx.strokeStyle = COULEUR_TRACE;
        ctx.lineWidth = epaisseurTrace(canvas.width);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(trace[0].x, trace[0].y);
        for (let i = 1; i < trace.length; i++) ctx.lineTo(trace[i].x, trace[i].y);
        ctx.stroke();
      }

      // ② LES MARQUES. Un contour blanc en plus du remplissage : sur un spray de cent prises
      // multicolores, un disque translucide seul se perd dans le fond.
      for (const marquee of prisesMarquees(pan)) {
        const x = marquee.point.x * canvas.width;
        const y = marquee.point.y * canvas.height;
        ctx.fillStyle =
          marquee.role === 'start'
            ? COULEUR_DEPART
            : marquee.role === 'end'
              ? COULEUR_ARRIVEE
              : COULEUR_INTERMEDIAIRE;
        ctx.beginPath();
        ctx.arc(x, y, rayon, 0, 2 * Math.PI);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = Math.max(1, Math.round(rayon / 7));
        ctx.stroke();

        if (afficherRangs) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
          ctx.font = `bold ${Math.round(rayon * 1.1)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(marquee.rang + 1), x, y);
        }
      }
    };
    img.onerror = () => setErreurImage(photoUrl);
    img.src = photoUrl;
  }, [photoUrl, pan, dimensions, afficherRangs]);

  const placer = (clientX: number, clientY: number): void => {
    // Pas de pose en lecture seule ni en mode déplacement.
    if (!mode || mode === 'deplacer' || !onPlacerPrise) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    // ⚠️ `getBoundingClientRect()` rend la boîte TELLE QU'AFFICHÉE, zoom compris : la position
    // relative se calcule donc exactement comme sans zoom, et reste dans [0,1]. C'est ce qui
    // permet au zoom d'être purement CSS, sans aucune transformation inverse à écrire.
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / rect.width;
    const y = (clientY - rect.top) / rect.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    onPlacerPrise(x, y);
  };

  if (erreurImage) {
    return (
      <Typography color="error" sx={{ my: 2 }}>
        La photo de référence de cette section n&apos;a pas pu être chargée. Prévenez un ouvreur :
        sans elle, la voie ne peut pas s&apos;afficher.
      </Typography>
    );
  }

  const largeurAffichee = largeurConteneur > 0 ? Math.round(largeurConteneur * zoom) : undefined;

  return (
    <Box>
      <ButtonGroup size="small" sx={{ mb: 1, flexWrap: 'wrap' }}>
        {ZOOMS.map((z) => (
          <Button key={z} variant={zoom === z ? 'contained' : 'outlined'} onClick={() => setZoom(z)}>
            {z === 1 ? 'Ajusté' : `×${z}`}
          </Button>
        ))}
      </ButtonGroup>
      {/* ⚠️ Le défilement NATIF du conteneur fait le déplacement : c'est le geste que
          l'utilisateur attend sur téléphone, et il ne se bat jamais avec le marquage puisque
          poser une prise demande d'être dans un mode de pose. Le zoom est en boutons plutôt
          qu'en pincement, parce qu'un pincement sur un canvas qui capte les clics pose une
          prise au lieu de zoomer — c'était le geste manquant du formulaire d'ouvreur. */}
      <Box
        ref={conteneurRef}
        sx={{
          overflow: 'auto',
          maxHeight: '65vh',
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 1,
          backgroundColor: 'action.hover',
        }}
      >
        <canvas
          ref={canvasRef}
          onClick={(e) => placer(e.clientX, e.clientY)}
          style={{
            display: 'block',
            width: largeurAffichee ? `${largeurAffichee}px` : '100%',
            height: 'auto',
            cursor: mode && mode !== 'deplacer' ? 'crosshair' : 'grab',
          }}
        />
      </Box>
    </Box>
  );
}
