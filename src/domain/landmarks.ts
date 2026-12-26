// Referencias fantasma para calibrar el minimapa superpuesto: líneas,
// río, torres de ambas facciones, Ancients y pits de Roshan.
// Coordenadas canónicas 0-100 propias, mismo sistema que vision.ts
// (origen arriba-izquierda; Radiant abajo-izquierda, Dire arriba-
// derecha). En calibración se dibujan tenues y SIN etiquetas de texto
// (los números de torre eran ruido visual) sobre fondo transparente.
//
// La geometría es simétrica por construcción: Dire es la rotación de
// 180° de Radiant (x,y) -> (100-x, 100-y), con top<->bot. Así, la
// transformación de similitud definida por las dos anclas (los
// Ancients) alinea todo el mapa de forma consistente.
import type { MapPoint } from './vision';

export type TowerTier = 1 | 2 | 3 | 4;

export interface CalibrationTower {
  faction: 'radiant' | 'dire';
  lane: 'top' | 'mid' | 'bot' | 'base';
  tier: TowerTier;
  point: MapPoint;
}

/** Ancients canónicos: definen las anclas por defecto de calibración. */
export const CANONICAL_ANCIENTS: Record<'radiant' | 'dire', MapPoint> = {
  radiant: { x: 10, y: 90 },
  dire: { x: 90, y: 10 },
};

/** Rotación de 180° alrededor del centro del mapa. */
export const rotate180 = (pt: MapPoint): MapPoint => ({
  x: 100 - pt.x,
  y: 100 - pt.y,
});

// Radiant: offlane top (borde izquierdo), safe bot (borde inferior).
// T1 es la más lejana de su base, T3 la más cercana; T4 junto al Ancient.
const RADIANT_TOWERS: Array<{
  lane: CalibrationTower['lane'];
  tier: TowerTier;
  point: MapPoint;
}> = [
  { lane: 'top', tier: 1, point: { x: 11, y: 28 } },
  { lane: 'top', tier: 2, point: { x: 11, y: 45 } },
  { lane: 'top', tier: 3, point: { x: 12, y: 62 } },
  { lane: 'mid', tier: 1, point: { x: 38, y: 62 } },
  { lane: 'mid', tier: 2, point: { x: 29, y: 71 } },
  { lane: 'mid', tier: 3, point: { x: 20, y: 80 } },
  { lane: 'bot', tier: 1, point: { x: 72, y: 89 } },
  { lane: 'bot', tier: 2, point: { x: 52, y: 89 } },
  { lane: 'bot', tier: 3, point: { x: 32, y: 89 } },
  { lane: 'base', tier: 4, point: { x: 15, y: 86 } },
  { lane: 'base', tier: 4, point: { x: 19, y: 82 } },
];

const mirrorLane = (
  lane: CalibrationTower['lane'],
): CalibrationTower['lane'] =>
  lane === 'top' ? 'bot' : lane === 'bot' ? 'top' : lane;

export const CALIBRATION_TOWERS: CalibrationTower[] = [
  ...RADIANT_TOWERS.map((t) => ({ faction: 'radiant' as const, ...t })),
  ...RADIANT_TOWERS.map((t) => ({
    faction: 'dire' as const,
    lane: mirrorLane(t.lane),
    tier: t.tier,
    point: rotate180(t.point),
  })),
];

export const CALIBRATION_BASES: Array<{
  faction: 'radiant' | 'dire';
  point: MapPoint;
}> = [
  { faction: 'radiant', point: CANONICAL_ANCIENTS.radiant },
  { faction: 'dire', point: CANONICAL_ANCIENTS.dire },
];

/** Pits de Roshan (mismos puntos que el destino de la voz). */
export const CALIBRATION_ROSHAN_PITS: MapPoint[] = [
  { x: 27, y: 31 },
  { x: 73, y: 69 },
];

/**
 * Líneas como polilíneas fantasma (top, bot y mid diagonal), pegadas a
 * las filas de torres y Ancient a Ancient: rotación 180° una de otra.
 */
export const CALIBRATION_LANES: MapPoint[][] = [
  [{ x: 10, y: 90 }, { x: 11, y: 11 }, { x: 90, y: 11 }],
  [{ x: 10, y: 89 }, { x: 89, y: 89 }, { x: 90, y: 10 }],
  [{ x: 10, y: 90 }, { x: 90, y: 10 }],
];

/** Río diagonal como polígono fantasma (simétrico bajo rotación 180°). */
export const CALIBRATION_RIVER: MapPoint[] = [
  { x: 0, y: 66 }, { x: 66, y: 0 }, { x: 100, y: 0 },
  { x: 34, y: 100 }, { x: 0, y: 100 },
];
