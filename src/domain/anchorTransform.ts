// Calibración por dos anclas del minimapa superpuesto.
//
// Problema: las coordenadas canónicas estilizadas nunca coinciden con
// el minimapa real (escala del HUD, tamaño del minimapa, marco), así
// que las torres fantasma no alineaban de ningún modo moviendo o
// redimensionando el cuadrado.
//
// Solución: el usuario arrastra dos anclas —●R verde sobre el Ancient
// Radiant real y ●D roja sobre el Ancient Dire real— y todo el mapa
// canónico se mapea con la transformación de similitud (traslación +
// escala uniforme + rotación) que lleva los Ancients canónicos a las
// anclas. Alinear los dos Ancients alinea destino, ward, guía y
// fantasmas tan bien como permite la geometría canónica.
//
// Las anclas se guardan como fracciones del cuadrado (0-1), así el
// tamaño/posición de la ventana no afecta a la calibración.
import type { MapPoint } from './vision';
import { CANONICAL_ANCIENTS } from './landmarks';

export type AnchorFaction = 'radiant' | 'dire';

/** Posición de cada ancla como fracción del cuadrado (0-1). */
export interface MinimapAnchors {
  radiant: MapPoint;
  dire: MapPoint;
}

/** Anclas por defecto: los Ancients canónicos (transformación identidad). */
export const DEFAULT_ANCHORS: MinimapAnchors = {
  radiant: {
    x: CANONICAL_ANCIENTS.radiant.x / 100,
    y: CANONICAL_ANCIENTS.radiant.y / 100,
  },
  dire: {
    x: CANONICAL_ANCIENTS.dire.x / 100,
    y: CANONICAL_ANCIENTS.dire.y / 100,
  },
};

/** Margen para que el anillo del ancla siempre se vea y se pueda agarrar. */
export const ANCHOR_MIN = 0.02;
export const ANCHOR_MAX = 0.98;

const clampFraction = (v: number, fallback: number): number =>
  Number.isFinite(v)
    ? Math.min(ANCHOR_MAX, Math.max(ANCHOR_MIN, v))
    : fallback;

function clampAnchor(
  raw: Partial<MapPoint> | null | undefined,
  fallback: MapPoint,
): MapPoint {
  return {
    x: clampFraction(typeof raw?.x === 'number' ? raw.x : NaN, fallback.x),
    y: clampFraction(typeof raw?.y === 'number' ? raw.y : NaN, fallback.y),
  };
}

/** Anclas seguras desde datos guardados (o parciales/corruptos). */
export function clampAnchors(
  raw: Partial<MinimapAnchors> | null | undefined,
): MinimapAnchors {
  return {
    radiant: clampAnchor(raw?.radiant, DEFAULT_ANCHORS.radiant),
    dire: clampAnchor(raw?.dire, DEFAULT_ANCHORS.dire),
  };
}

export function isDefaultAnchors(anchors: MinimapAnchors): boolean {
  const a = clampAnchors(anchors);
  return a.radiant.x === DEFAULT_ANCHORS.radiant.x
    && a.radiant.y === DEFAULT_ANCHORS.radiant.y
    && a.dire.x === DEFAULT_ANCHORS.dire.x
    && a.dire.y === DEFAULT_ANCHORS.dire.y;
}

/**
 * Transformación de similitud canónico -> cuadrado (ambos en 0-100):
 * el único mapa traslación+escala uniforme+rotación que lleva el
 * Ancient Radiant canónico al ancla R y el Dire canónico al ancla D.
 * Si las anclas quedan casi juntas (degenerado), cae a la identidad
 * para no colapsar todos los marcadores en un punto.
 */
export function transformPoint(
  point: MapPoint,
  anchors: MinimapAnchors,
): MapPoint {
  const a = clampAnchors(anchors);
  const a0 = CANONICAL_ANCIENTS.radiant;
  const b0 = CANONICAL_ANCIENTS.dire;
  const a1 = { x: a.radiant.x * 100, y: a.radiant.y * 100 };
  const b1 = { x: a.dire.x * 100, y: a.dire.y * 100 };
  const v = { x: b0.x - a0.x, y: b0.y - a0.y }; // vector canónico R->D
  const w = { x: b1.x - a1.x, y: b1.y - a1.y }; // vector anclas R->D
  const denom = v.x * v.x + v.y * v.y;
  if (denom === 0 || Math.hypot(w.x, w.y) < 15) return { ...point };
  // División compleja w/v = alpha + i*beta (escala y rotación).
  const alpha = (w.x * v.x + w.y * v.y) / denom;
  const beta = (w.y * v.x - w.x * v.y) / denom;
  const dx = point.x - a0.x;
  const dy = point.y - a0.y;
  return {
    x: a1.x + alpha * dx - beta * dy,
    y: a1.y + beta * dx + alpha * dy,
  };
}

export function transformPoints(
  points: MapPoint[],
  anchors: MinimapAnchors,
): MapPoint[] {
  return points.map((pt) => transformPoint(pt, anchors));
}

/** Paso de ajuste fino de un ancla con Alt+flechas (fracción del cuadrado). */
export const ANCHOR_NUDGE_STEP = 0.004;

/**
 * Mueve un ancla con las flechas (Shift = paso x5). Devuelve las anclas
 * nuevas ya clampadas, o null si la tecla no es una flecha.
 */
export function nudgeAnchor(
  anchors: MinimapAnchors,
  faction: AnchorFaction,
  key: string,
  shift: boolean,
): MinimapAnchors | null {
  const step = ANCHOR_NUDGE_STEP * (shift ? 5 : 1);
  const delta = {
    ArrowLeft: { x: -step, y: 0 },
    ArrowRight: { x: step, y: 0 },
    ArrowUp: { x: 0, y: -step },
    ArrowDown: { x: 0, y: step },
  }[key];
  if (!delta) return null;
  const a = clampAnchors(anchors);
  return clampAnchors({
    ...a,
    [faction]: {
      x: a[faction].x + delta.x,
      y: a[faction].y + delta.y,
    },
  });
}
