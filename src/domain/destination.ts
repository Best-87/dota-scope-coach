// Destino actual de la voz: a dónde debe ir el jugador según el próximo
// objetivo de su rol. Misma lógica para mapa principal, overlay y minimapa
// superpuesto. Coordenadas 0-100, mismo sistema que el catálogo de spots
// de vision.ts (origen arriba-izquierda; Radiant abajo-izquierda).
import { PATCH_TIMINGS, nextPeriodic, type Faction, type Role } from './timers';
import { recommendVision, spotById, type MapPoint } from './vision';

export type DestinationKind =
  | 'power' | 'water' | 'bounty' | 'lotus' | 'wisdom'
  | 'tormentor' | 'roshan' | 'stack' | 'ward';

export interface Destination {
  kind: DestinationKind;
  label: string;
  icon: string;
  point: MapPoint;
  /** Segundo de partida del objetivo (o del aviso, si es ward). */
  at: number;
  /** Cuenta atrás desde now; 0 si ya está disponible. */
  inSeconds: number;
  reason: string;
  /** true cuando la voz está avisando ahora mismo de ir ahí. */
  urgent: boolean;
}

/** Catálogo de objetivos con coordenadas del mapa estilizado. */
export const OBJECTIVE_POINTS = {
  // dota_item_rune_spawner_powerup (-1640,1112) y (1180,-1216);
  // las water runes salen en los mismos spawners.
  powerTop: { x: 40.1, y: 43.3 },
  powerBottom: { x: 57.1, y: 57.3 },
  waterTop: { x: 40.1, y: 43.3 },
  waterBottom: { x: 57.1, y: 57.3 },
  // npc_dota_roshan_spawner (-3194,2395) y (2831,-2740)
  roshanTop: { x: 30.7, y: 35.6 },
  roshanBottom: { x: 67.1, y: 66.5 },
  // dota_item_rune_spawner_bounty: Radiant (595,-4660), Dire (-996,4431)
  bountyRadiant: { x: 53.6, y: 78.1 },
  bountyDire: { x: 44.0, y: 23.3 },
  // npc_dota_xp_fountain (Wisdom): Radiant (-8088,768), Dire (8167,-1142)
  wisdomRadiant: { x: 1.2, y: 45.4 },
  wisdomDire: { x: 99.3, y: 56.9 },
  // npc_dota_miniboss_spawner (Tormentor): Radiant (7744,-6208), Dire (-7680,6336)
  tormentorRadiant: { x: 96.7, y: 87.5 },
  tormentorDire: { x: 3.7, y: 11.8 },
  // npc_dota_lotus_pool: Radiant (7504,-4405), Dire (-7548,4209)
  lotusRadiant: { x: 95.3, y: 76.6 },
  lotusDire: { x: 4.5, y: 24.6 },
} as const satisfies Record<string, MapPoint>;

const spotPoint = (id: string): MapPoint => spotById(id)!.point;

/** ¿El rol cubre el lado top del río? (offlane Radiant=top, Dire=bottom) */
export function roleCoversTop(faction: Faction, role: Role): boolean {
  const offTop = faction === 'radiant';
  if (role === 'pos4' || role === 'pos3') return offTop;
  if (role === 'pos5' || role === 'pos1') return !offTop;
  return faction === 'radiant'; // pos2: lado de su base por defecto
}

/**
 * Ancla de línea del rol: origen de la guía visual hacia el destino.
 * Es una referencia de zona, no la posición real del héroe (GSI no la da
 * de forma fiable para esto).
 */
export function laneAnchor(faction: Faction, role: Role): MapPoint {
  if (role === 'pos2') return faction === 'radiant' ? { x: 40, y: 60 } : { x: 60, y: 40 };
  const off = role === 'pos3' || role === 'pos4';
  if (faction === 'radiant') return off ? { x: 14, y: 22 } : { x: 66, y: 88 };
  return off ? { x: 86, y: 78 } : { x: 34, y: 12 };
}

interface Candidate extends Destination { lead: number }

function candidate(
  kind: DestinationKind, label: string, icon: string, point: MapPoint,
  at: number, now: number, lead: number, reason: string,
): Candidate {
  return {
    kind, label, icon, point, at, lead, reason,
    inSeconds: Math.max(0, at - now),
    urgent: now >= at - lead && now <= at + 20,
  };
}

/**
 * Destino que la voz está indicando (o el próximo): el objetivo de rol
 * cuyo aviso cae ahora o antes; si ninguno es inminente, el ward
 * recomendado. Nunca inventa: todo sale de timers/alertas existentes.
 */
export function deriveDestination(now: number, faction: Faction, role: Role): Destination {
  const t = PATCH_TIMINGS;
  const radiant = faction === 'radiant';
  const top = roleCoversTop(faction, role);
  const list: Candidate[] = [];

  if (role === 'pos2' || role === 'pos3' || role === 'pos4') {
    const at = nextPeriodic(now, t.power.first, t.power.every);
    list.push(candidate('power', `Power rune ${top ? 'top' : 'bottom'}`, '⚡',
      top ? OBJECTIVE_POINTS.powerTop : OBJECTIVE_POINTS.powerBottom,
      at, now, role === 'pos4' ? 45 : 30,
      role === 'pos4' ? 'Rotación al medio: asegura la runa para tu mid.'
        : role === 'pos2' ? 'Tu power rune: tómala y rota.'
        : 'Cubre el río si tu línea está empujada.'));
  }
  if (role === 'pos2') {
    const w = t.water.times.find((x) => x >= now - 20);
    if (w !== undefined) {
      list.push(candidate('water', 'Water rune', '💧',
        radiant ? OBJECTIVE_POINTS.waterTop : OBJECTIVE_POINTS.waterBottom,
        w, now, 20, 'Sustain y nivel 6 del mid.'));
    }
  }
  if (role === 'pos4' || role === 'pos5' || role === 'pos3') {
    const at = nextPeriodic(now, t.wisdom.first, t.wisdom.every);
    list.push(candidate('wisdom', 'Shrine of Wisdom', '📖',
      radiant ? OBJECTIVE_POINTS.wisdomRadiant : OBJECTIVE_POINTS.wisdomDire,
      at, now, 45, 'XP clave de support; cubre la entrada.'));
  }
  if (role === 'pos1' || role === 'pos5') {
    const bountyAt = nextPeriodic(now, t.bounty.first + t.bounty.every, t.bounty.every);
    list.push(candidate('bounty', 'Bounty rune', '◆',
      radiant ? OBJECTIVE_POINTS.bountyRadiant : OBJECTIVE_POINTS.bountyDire,
      bountyAt, now, 25, 'Oro de equipo sin exponerte.'));
    const lotusAt = nextPeriodic(now, t.lotus.first, t.lotus.every);
    list.push(candidate('lotus', 'Lotus pool', '🌸',
      radiant ? OBJECTIVE_POINTS.lotusRadiant : OBJECTIVE_POINTS.lotusDire,
      lotusAt, now, 20, 'Sustain gratis en safe lane.'));
  }
  if (now < t.tormentor.first + 120) {
    list.push(candidate('tormentor', 'Tormentor', '👹',
      radiant ? OBJECTIVE_POINTS.tormentorRadiant : OBJECTIVE_POINTS.tormentorDire,
      t.tormentor.first, now, role === 'pos3' ? 60 : 45,
      'Prepara visión en su entrada y junta al equipo.'));
  }
  if (now >= 1200) {
    list.push(candidate('roshan', 'Roshan', '🐲',
      radiant ? OBJECTIVE_POINTS.roshanBottom : OBJECTIVE_POINTS.roshanTop,
      now, now, 0, 'En late, la visión y el control de Roshan deciden.'));
  }
  if (role === 'pos1' && now >= 60) {
    const base = Math.floor(now / 60) * 60 + t.stackSecond;
    const at = base >= now - 20 ? base : base + 60;
    list.push(candidate('stack', 'Stack / patrón de farm', '🌲',
      spotPoint(radiant ? 'ancient-radiant' : 'ancient-dire'),
      at, now, 20, 'Stackea o pide stack sin perder la línea.'));
  }

  // Urgente primero (el aviso que suena ahora); si no, el que antes toca
  // preparar (at - lead más cercano).
  const urgent = list.filter((c) => c.urgent)
    .sort((a, b) => a.at - b.at)[0];
  if (urgent) return urgent;
  const upcoming = list
    .filter((c) => c.at - c.lead > now && c.at - c.lead - now <= 90)
    .sort((a, b) => (a.at - a.lead) - (b.at - b.lead))[0];
  if (upcoming) return upcoming;

  const vision = recommendVision(now, faction, role);
  return {
    kind: 'ward',
    label: `Ward: ${vision.spot.name}`,
    icon: '👁️',
    point: vision.spot.point,
    at: now,
    inSeconds: 0,
    reason: vision.reason,
    urgent: false,
  };
}
