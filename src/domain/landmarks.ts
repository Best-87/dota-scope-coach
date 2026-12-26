// Referencias fantasma para calibrar el minimapa superpuesto: líneas,
// río, torres T1/T2/T3 (y T4) de ambas facciones, bases y pits de
// Roshan. Coordenadas 0-100 propias, mismo sistema que vision.ts
// (origen arriba-izquierda; Radiant abajo-izquierda, Dire arriba-
// derecha). En calibración se dibujan tenues sobre fondo transparente
// para alinearlas con las torres reales del minimapa de Dota.
import type { MapPoint } from './vision';

export type TowerTier = 1 | 2 | 3 | 4;

export interface CalibrationTower {
  faction: 'radiant' | 'dire';
  lane: 'top' | 'mid' | 'bot' | 'base';
  tier: TowerTier;
  point: MapPoint;
}

const tower = (
  faction: CalibrationTower['faction'],
  lane: CalibrationTower['lane'],
  tier: TowerTier,
  x: number,
  y: number,
): CalibrationTower => ({ faction, lane, tier, point: { x, y } });

// Radiant: offlane top (borde izquierdo), safe bot (borde inferior).
// Dire es la rotación 180°: safe top (borde superior), offlane bot
// (borde derecho). T1 es la más lejana de su base, T3 la más cercana.
export const CALIBRATION_TOWERS: CalibrationTower[] = [
  tower('radiant', 'top', 1, 10, 30),
  tower('radiant', 'top', 2, 10, 47),
  tower('radiant', 'top', 3, 10, 63),
  tower('radiant', 'mid', 1, 37, 63),
  tower('radiant', 'mid', 2, 29, 71),
  tower('radiant', 'mid', 3, 21, 79),
  tower('radiant', 'bot', 1, 70, 90),
  tower('radiant', 'bot', 2, 50, 90),
  tower('radiant', 'bot', 3, 30, 90),
  tower('radiant', 'base', 4, 15, 85),
  tower('radiant', 'base', 4, 19, 81),
  tower('dire', 'top', 1, 30, 10),
  tower('dire', 'top', 2, 50, 10),
  tower('dire', 'top', 3, 70, 10),
  tower('dire', 'mid', 1, 63, 37),
  tower('dire', 'mid', 2, 71, 29),
  tower('dire', 'mid', 3, 79, 21),
  tower('dire', 'bot', 1, 90, 70),
  tower('dire', 'bot', 2, 90, 50),
  tower('dire', 'bot', 3, 90, 30),
  tower('dire', 'base', 4, 85, 15),
  tower('dire', 'base', 4, 81, 19),
];

export const CALIBRATION_BASES: Array<{
  faction: 'radiant' | 'dire';
  point: MapPoint;
}> = [
  { faction: 'radiant', point: { x: 10, y: 90 } },
  { faction: 'dire', point: { x: 90, y: 10 } },
];

/** Pits de Roshan (mismos puntos que el destino de la voz). */
export const CALIBRATION_ROSHAN_PITS: MapPoint[] = [
  { x: 27, y: 31 },
  { x: 73, y: 69 },
];

/** Líneas como polilíneas fantasma (top, bot y mid diagonal). */
export const CALIBRATION_LANES: MapPoint[][] = [
  [{ x: 10, y: 90 }, { x: 10, y: 10 }, { x: 90, y: 10 }],
  [{ x: 10, y: 90 }, { x: 90, y: 90 }, { x: 90, y: 10 }],
  [{ x: 10, y: 90 }, { x: 90, y: 10 }],
];
