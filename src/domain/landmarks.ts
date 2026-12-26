// Referencias fantasma para calibrar el minimapa superpuesto, con
// coordenadas REALES del mapa (entidades de mapdata.json del proyecto
// público leamare/dota-map-coordinates, descargado 2026-12-26).
//
// Conversión mundo -> minimapa 0-100 (origen arriba-izquierda):
//   x% = (x + 8288) / 16576 * 100
//   y% = (8288 - y) / 16576 * 100
// Límites ±8288 validados: fuente Radiant (-7456,-6938) -> (5.0, 91.9)
// abajo-izquierda; fuente Dire (7152,6592) -> (93.1, 10.2) arriba-
// derecha; power runes (-1640,1112)/(1180,-1216) -> (40.1,43.3) y
// (57.1,57.3), junto al centro sobre el río. Radiant = team 2,
// Dire = team 3 en los datos.
import type { MapPoint } from './vision';

export const WORLD_BOUND = 8288;

export function worldToMap(x: number, y: number): MapPoint {
  return {
    x: Math.round(((x + WORLD_BOUND) / (2 * WORLD_BOUND)) * 1000) / 10,
    y: Math.round(((WORLD_BOUND - y) / (2 * WORLD_BOUND)) * 1000) / 10,
  };
}

export type TowerTier = 1 | 2 | 3 | 4;

export interface CalibrationTower {
  faction: 'radiant' | 'dire';
  lane: 'top' | 'mid' | 'bot';
  tier: TowerTier;
  point: MapPoint;
}

/** Ancients reales (npc_dota_fort): definen las anclas por defecto. */
export const CANONICAL_ANCIENTS: Record<'radiant' | 'dire', MapPoint> = {
  radiant: { x: 14.3, y: 82.3 }, // dota_goodguys_fort (-5920, -5352)
  dire: { x: 83.3, y: 19.8 }, // dota_badguys_fort (5528, 5000)
};

/** Fuentes reales (ent_dota_fountain), para validar la conversión. */
export const FOUNTAINS: Record<'radiant' | 'dire', MapPoint> = {
  radiant: { x: 5.0, y: 91.9 },
  dire: { x: 93.1, y: 10.2 },
};

/** Rotación de 180° alrededor del centro (simetría aproximada real). */
export const rotate180 = (pt: MapPoint): MapPoint => ({
  x: Math.round((100 - pt.x) * 10) / 10,
  y: Math.round((100 - pt.y) * 10) / 10,
});

/** Las 22 torres reales (npc_dota_tower), convertidas de mapdata.json. */
export const CALIBRATION_TOWERS: CalibrationTower[] = [
  { faction: 'radiant', lane: 'bot', tier: 1, point: { x: 79.3, y: 88.5 } }, // dota_goodguys_tower1_bot (4860, -6379)
  { faction: 'radiant', lane: 'mid', tier: 1, point: { x: 42.6, y: 57.4 } }, // dota_goodguys_tower1_mid (-1234, -1232)
  { faction: 'radiant', lane: 'top', tier: 1, point: { x: 11.8, y: 38.8 } }, // dota_goodguys_tower1_top (-6336, 1856)
  { faction: 'radiant', lane: 'bot', tier: 2, point: { x: 47.8, y: 87.7 } }, // dota_goodguys_tower2_bot (-360, -6256)
  { faction: 'radiant', lane: 'mid', tier: 2, point: { x: 31.9, y: 66.6 } }, // dota_goodguys_tower2_mid (-3008, -2744)
  { faction: 'radiant', lane: 'top', tier: 2, point: { x: 10.8, y: 55.3 } }, // dota_goodguys_tower2_top (-6501, -872)
  { faction: 'radiant', lane: 'bot', tier: 3, point: { x: 26.2, y: 86.9 } }, // dota_goodguys_tower3_bot (-3952, -6112)
  { faction: 'radiant', lane: 'mid', tier: 3, point: { x: 22.0, y: 75.0 } }, // dota_goodguys_tower3_mid (-4640, -4144)
  { faction: 'radiant', lane: 'top', tier: 3, point: { x: 10.2, y: 70.6 } }, // dota_goodguys_tower3_top (-6592, -3408)
  { faction: 'radiant', lane: 'bot', tier: 4, point: { x: 17.5, y: 81.3 } }, // dota_goodguys_tower4_bot (-5392, -5192)
  { faction: 'radiant', lane: 'top', tier: 4, point: { x: 15.5, y: 79.3 } }, // dota_goodguys_tower4_top (-5712, -4864)
  { faction: 'dire', lane: 'bot', tier: 1, point: { x: 87.8, y: 63.5 } }, // dota_badguys_tower1_bot (6269, -2240)
  { faction: 'dire', lane: 'mid', tier: 1, point: { x: 55.0, y: 44.9 } }, // dota_badguys_tower1_mid (832, 848)
  { faction: 'dire', lane: 'top', tier: 1, point: { x: 18.2, y: 13.6 } }, // dota_badguys_tower1_top (-5275, 6036)
  { faction: 'dire', lane: 'bot', tier: 2, point: { x: 88.6, y: 47.7 } }, // dota_badguys_tower2_bot (6400, 384)
  { faction: 'dire', lane: 'mid', tier: 2, point: { x: 66.3, y: 36.3 } }, // dota_badguys_tower2_mid (2704, 2272)
  { faction: 'dire', lane: 'top', tier: 2, point: { x: 49.2, y: 13.7 } }, // dota_badguys_tower2_top (-128, 6016)
  { faction: 'dire', lane: 'bot', tier: 3, point: { x: 88.2, y: 31.7 } }, // dota_badguys_tower3_bot (6336, 3032)
  { faction: 'dire', lane: 'mid', tier: 3, point: { x: 75.8, y: 27.3 } }, // dota_badguys_tower3_mid (4272, 3759)
  { faction: 'dire', lane: 'top', tier: 3, point: { x: 71.4, y: 15.2 } }, // dota_badguys_tower3_top (3552, 5776)
  { faction: 'dire', lane: 'bot', tier: 4, point: { x: 81.9, y: 23.3 } }, // dota_badguys_tower4_bot (5280, 4432)
  { faction: 'dire', lane: 'top', tier: 4, point: { x: 79.8, y: 21.2 } }, // dota_badguys_tower4_top (4944, 4776)
];

export const CALIBRATION_BASES: Array<{
  faction: 'radiant' | 'dire';
  point: MapPoint;
}> = [
  { faction: 'radiant', point: CANONICAL_ANCIENTS.radiant },
  { faction: 'dire', point: CANONICAL_ANCIENTS.dire },
];

/** Pits de Roshan reales (npc_dota_roshan_spawner). */
export const CALIBRATION_ROSHAN_PITS: MapPoint[] = [
  { x: 30.7, y: 35.6 }, // roshan_location_2 (-3194, 2395), pit NW
  { x: 67.1, y: 66.5 }, // (2831, -2740), pit SE
];

const towerPoint = (faction: string, lane: string, tier: number): MapPoint =>
  CALIBRATION_TOWERS.find(
    (t) => t.faction === faction && t.lane === lane && t.tier === tier,
  )!.point;

/**
 * Líneas como polilíneas fantasma que pasan por las torres reales de
 * cada línea, de Ancient a Ancient.
 */
export const CALIBRATION_LANES: MapPoint[][] = [
  [CANONICAL_ANCIENTS.radiant, towerPoint('radiant', 'top', 3),
    towerPoint('radiant', 'top', 2), towerPoint('radiant', 'top', 1),
    towerPoint('dire', 'top', 1), towerPoint('dire', 'top', 2),
    towerPoint('dire', 'top', 3), CANONICAL_ANCIENTS.dire],
  [CANONICAL_ANCIENTS.radiant, towerPoint('radiant', 'bot', 3),
    towerPoint('radiant', 'bot', 2), towerPoint('radiant', 'bot', 1),
    towerPoint('dire', 'bot', 1), towerPoint('dire', 'bot', 2),
    towerPoint('dire', 'bot', 3), CANONICAL_ANCIENTS.dire],
  [CANONICAL_ANCIENTS.radiant, towerPoint('radiant', 'mid', 3),
    towerPoint('radiant', 'mid', 2), towerPoint('radiant', 'mid', 1),
    towerPoint('dire', 'mid', 1), towerPoint('dire', 'mid', 2),
    towerPoint('dire', 'mid', 3), CANONICAL_ANCIENTS.dire],
];
