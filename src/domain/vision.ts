import { nextEvents, type Faction, type Role } from './timers';

export interface MapPoint { x: number; y: number } // 0-100, origen arriba-izquierda
export interface VisionRecommendation {
  objective: string;
  wardType: 'Observer' | 'Observer + Sentry';
  zone: string;
  point: MapPoint;
  alternativeZone: string;
  alternativePoint: MapPoint;
  reason: string;
  when: string;
  confidence: 'alta' | 'media';
}

// Coordenadas estilizadas del mapa (sin asset con copyright).
// Radiant: base abajo-izquierda, offlane arriba, safe lane abajo.
// Dire: base arriba-derecha, offlane abajo, safe lane arriba.
const SPOTS = {
  riverTop: { x: 38, y: 34 }, riverTopSafe: { x: 29, y: 43 },
  riverBottom: { x: 62, y: 66 }, riverBottomSafe: { x: 71, y: 57 },
  wisdomRadiant: { x: 20, y: 28 }, wisdomRadiantSafe: { x: 26, y: 38 },
  wisdomDire: { x: 80, y: 72 }, wisdomDireSafe: { x: 74, y: 62 },
  tormentorRadiant: { x: 14, y: 78 }, tormentorRadiantSafe: { x: 24, y: 70 },
  tormentorDire: { x: 86, y: 22 }, tormentorDireSafe: { x: 76, y: 30 },
  laneRadiantOff: { x: 22, y: 16 }, laneRadiantSafe: { x: 30, y: 24 },
  laneDireOff: { x: 78, y: 84 }, laneDireSafe: { x: 70, y: 76 },
  jungleRadiant: { x: 30, y: 62 }, jungleRadiantSafe: { x: 22, y: 72 },
  jungleDire: { x: 70, y: 38 }, jungleDireSafe: { x: 78, y: 28 },
} as const;

export function recommendVision(now: number, faction: Faction, role: Role): VisionRecommendation {
  const events = nextEvents(now);
  const soon = (kind: string, within: number) =>
    events.find((e) => e.kind === kind && e.inSeconds <= within);
  const radiant = faction === 'radiant';

  // Antes de power rune: visión de río del lado que cubre tu rol.
  // Pos 4 sale de offlane; pos 5 cubre desde safe lane.
  // Si el Wisdom está más cerca que la runa, manda el Wisdom.
  const powerSoon = soon('power', 75);
  const wisdomSoon = soon('wisdom', 100);
  if (now >= 240 && powerSoon && (!wisdomSoon || powerSoon.inSeconds <= wisdomSoon.inSeconds)) {
    const topSide = radiant === (role === 'pos4');
    return {
      objective: 'Power rune / río',
      wardType: 'Observer + Sentry',
      zone: topSide ? 'Entrada alta del río (lado top)' : 'Entrada alta del río (lado bottom)',
      point: topSide ? SPOTS.riverTop : SPOTS.riverBottom,
      alternativeZone: 'Punto defensivo antes de bajar al río',
      alternativePoint: topSide ? SPOTS.riverTopSafe : SPOTS.riverBottomSafe,
      reason: 'Ver quién llega a la runa permite asegurar, denegar o evitar la pelea. Sentry por si el rival ya wardeó el río.',
      when: 'En la rotación previa, 45-30s antes de la runa, si es seguro.',
      confidence: 'alta',
    };
  }

  if (soon('wisdom', 100)) {
    return {
      objective: 'Shrine of Wisdom',
      wardType: 'Observer',
      zone: radiant ? 'Entrada a tu Shrine (jungla offlane)' : 'Entrada a tu Shrine (jungla offlane)',
      point: radiant ? SPOTS.wisdomRadiant : SPOTS.wisdomDire,
      alternativeZone: 'Cruce interior de tu jungla',
      alternativePoint: radiant ? SPOTS.wisdomRadiantSafe : SPOTS.wisdomDireSafe,
      reason: 'El rival puede venir a robar el Shrine; visión en la entrada avisa antes de canalizar.',
      when: '30-45s antes de que se active.',
      confidence: 'alta',
    };
  }

  if (now >= 780 && soon('tormentor', 180)) {
    return {
      objective: 'Tormentor / esquina',
      wardType: 'Observer + Sentry',
      zone: radiant ? 'Entrada al Tormentor (esquina Radiant de día)' : 'Entrada al Tormentor (esquina Dire de noche)',
      point: radiant ? SPOTS.tormentorRadiant : SPOTS.tormentorDire,
      alternativeZone: 'Ruta de llegada desde tu jungla',
      alternativePoint: radiant ? SPOTS.tormentorRadiantSafe : SPOTS.tormentorDireSafe,
      reason: 'Disputar Tormentor sin visión regala la pelea; sentry limpia la visión rival de la entrada.',
      when: '60-45s antes, acompañado si el riesgo es alto.',
      confidence: 'media',
    };
  }

  if (now < 240) {
    const off = role === 'pos4';
    return {
      objective: 'Línea / pull',
      wardType: 'Observer',
      zone: off ? 'Entrada a tu offlane y campamento de pull rival' : 'Entrada a tu safe lane',
      point: radiant ? (off ? SPOTS.laneRadiantOff : SPOTS.laneRadiantSafe) : (off ? SPOTS.laneDireOff : SPOTS.laneDireSafe),
      alternativeZone: 'Punto más cercano a tu torre',
      alternativePoint: radiant ? SPOTS.laneRadiantSafe : SPOTS.laneDireSafe,
      reason: 'Ver la rotación enemiga y el pull rival protege a tu core en los primeros minutos.',
      when: 'Al inicio o en tu primera vuelta a línea.',
      confidence: 'alta',
    };
  }

  return {
    objective: 'Defensa de jungla / farm',
    wardType: 'Observer',
    zone: radiant ? 'Entrada principal a tu jungla' : 'Entrada principal a tu jungla',
    point: radiant ? SPOTS.jungleRadiant : SPOTS.jungleDire,
    alternativeZone: 'Cruce seguro cerca de tu torre tier 2',
    alternativePoint: radiant ? SPOTS.jungleRadiantSafe : SPOTS.jungleDireSafe,
    reason: 'Sin objetivo inminente, la mejor visión protege el farm y avisa de smokes hacia tu jungla.',
    when: 'Cuando vuelvas de base o rotes cerca; no dejes el stock lleno.',
    confidence: 'media',
  };
}
