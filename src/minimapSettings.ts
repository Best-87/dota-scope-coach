// Ajustes del minimapa superpuesto (ventana transparente sobre el minimapa
// de Dota), compartidos entre ventanas vía localStorage. Lógica pura.
import type { Rect } from './overlaySettings';
import { clampGripReachable } from './drag';
import {
  DEFAULT_ANCHORS, clampAnchors, type MinimapAnchors,
} from './domain/anchorTransform';

export type { MinimapAnchors };

export interface MinimapSettings {
  /** Ancho del rectángulo de marcadores en px lógicos: 160…560. */
  size: number;
  /** Alto del rectángulo (puede no ser cuadrado al estirarlo): 160…560. */
  height: number;
  /** Opacidad de los marcadores: 0.35…1. */
  opacity: number;
  visible: boolean;
  /**
   * Esquina superior-izquierda del CUADRADO de marcadores (px lógicos)
   * tras calibrar; null = abajo-izquierda. Nunca es la posición de la
   * ventana: en calibración la ventana crece para la barra de controles
   * y el cuadrado queda exactamente donde estaba.
   */
  freePos: { x: number; y: number } | null;
  /**
   * Anclas de calibración como fracciones del cuadrado (0-1): ●R sobre
   * el Ancient Radiant real y ●D sobre el Dire. Definen la
   * transformación que alinea todos los marcadores con el minimapa.
   */
  anchors: MinimapAnchors;
}

export const DEFAULT_MINIMAP_SETTINGS: MinimapSettings = {
  size: 340,
  height: 340,
  opacity: 0.95,
  visible: true,
  freePos: null,
  anchors: DEFAULT_ANCHORS,
};

export const MINIMAP_SIZE_MIN = 160;
export const MINIMAP_SIZE_MAX = 560;
export const MINIMAP_MARGIN = 8;

export const MINIMAP_SETTINGS_KEY = 'dotascope-coach:minimap-settings';
export const MINIMAP_EDIT_KEY = 'dotascope-coach:minimap-edit';

/** Alto de la barra de controles de calibración (fuera del cuadrado). */
export const MINIMAP_TOOLBAR_HEIGHT = 44;
/** Ancho mínimo de la barra: botones compactos sin etiquetas de px. */
export const MINIMAP_TOOLBAR_MIN_WIDTH = 384;
/** Paso de tamaño con botones −/+, rueda del ratón y teclas +/−. */
export const MINIMAP_SIZE_STEP = 5;
/** Paso de opacidad con botones −/+. */
export const MINIMAP_OPACITY_STEP = 0.05;

export type MinimapToolbarPlacement = 'above' | 'below';

export interface MinimapLayout {
  placement: MinimapToolbarPlacement;
  /** Tamaño lógico total de la ventana (cuadrado + barra si calibra). */
  windowSize: { width: number; height: number };
  /** Dónde va el cuadrado dentro de la ventana. */
  squareOffset: { x: number; y: number };
}

const clamp = (v: number, min: number, max: number) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;

export function clampMinimapSettings(
  raw: Partial<MinimapSettings> | null | undefined,
): MinimapSettings {
  const s = raw ?? {};
  const freePos =
    s.freePos && Number.isFinite(s.freePos.x) && Number.isFinite(s.freePos.y)
      ? { x: Math.round(s.freePos.x), y: Math.round(s.freePos.y) }
      : null;
  return {
    size: Math.round(clamp(typeof s.size === 'number' ? s.size : DEFAULT_MINIMAP_SETTINGS.size, MINIMAP_SIZE_MIN, MINIMAP_SIZE_MAX)),
    height: Math.round(clamp(typeof s.height === 'number' ? s.height
      : (typeof s.size === 'number' ? s.size : DEFAULT_MINIMAP_SETTINGS.height),
      MINIMAP_SIZE_MIN, MINIMAP_SIZE_MAX)),
    opacity: clamp(typeof s.opacity === 'number' ? s.opacity : 0.95, 0.35, 1),
    visible: typeof s.visible === 'boolean' ? s.visible : true,
    freePos,
    anchors: clampAnchors(s.anchors),
  };
}

export function parseMinimapSettings(json: string | null): MinimapSettings {
  if (!json) return { ...DEFAULT_MINIMAP_SETTINGS };
  try {
    return clampMinimapSettings(JSON.parse(json) as Partial<MinimapSettings>);
  } catch {
    return { ...DEFAULT_MINIMAP_SETTINGS };
  }
}

export function loadMinimapSettings(): MinimapSettings {
  try {
    return parseMinimapSettings(
      typeof localStorage !== 'undefined' ? localStorage.getItem(MINIMAP_SETTINGS_KEY) : null,
    );
  } catch {
    return { ...DEFAULT_MINIMAP_SETTINGS };
  }
}

export function saveMinimapSettings(settings: MinimapSettings): MinimapSettings {
  const clean = clampMinimapSettings(settings);
  try {
    localStorage.setItem(MINIMAP_SETTINGS_KEY, JSON.stringify(clean));
  } catch { /* sin storage */ }
  return clean;
}

export function loadMinimapEdit(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MINIMAP_EDIT_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMinimapEdit(edit: boolean): void {
  try {
    localStorage.setItem(MINIMAP_EDIT_KEY, edit ? '1' : '0');
  } catch { /* sin storage */ }
}

/**
 * Tamaño lógico de la ventana. En modo normal es solo el cuadrado de
 * marcadores. En calibración la ventana crece SOLO para la barra de
 * controles, que va fuera del cuadrado (arriba; abajo si el cuadrado
 * está pegado al borde superior): el cuadrado transparente deja ver el
 * minimapa de Dota y alinear los anillos verde/rojo sobre los Ancients en tiempo real.
 */
export function minimapWindowSize(
  settings: MinimapSettings,
  editMode: boolean,
): { width: number; height: number } {
  const clean = clampMinimapSettings(settings);
  if (!editMode) return { width: clean.size, height: clean.height };
  return {
    width: Math.max(clean.size, MINIMAP_TOOLBAR_MIN_WIDTH),
    height: clean.height + MINIMAP_TOOLBAR_HEIGHT,
  };
}

/**
 * ¿La barra va arriba o abajo del cuadrado? Arriba siempre que quepa
 * (el minimapa vive abajo-izquierda); si el cuadrado está tan arriba
 * que la barra saldría de pantalla, va abajo. Si no cabe en ningún
 * lado, el lado con más espacio. El cuadrado nunca se mueve por esto.
 */
export function minimapToolbarPlacement(
  monitor: Rect | null,
  squarePos: { x: number; y: number },
  settings: MinimapSettings,
): MinimapToolbarPlacement {
  if (!monitor) return 'above';
  const rectH = clampMinimapSettings(settings).height;
  const spaceAbove = squarePos.y - monitor.y;
  const spaceBelow = monitor.y + monitor.height - (squarePos.y + rectH);
  if (spaceAbove >= MINIMAP_TOOLBAR_HEIGHT) return 'above';
  if (spaceBelow >= MINIMAP_TOOLBAR_HEIGHT) return 'below';
  return spaceAbove >= spaceBelow ? 'above' : 'below';
}

/**
 * Layout completo de la ventana para un cuadrado en `squarePos`. La
 * ventana puede ser más ancha que el cuadrado (barra mínima): si eso la
 * sacaría por la derecha, el cuadrado se desplaza dentro de la ventana
 * y la ventana se corre a la izquierda, de modo que el cuadrado en
 * pantalla queda exactamente en `squarePos`.
 */
export function minimapLayout(
  monitor: Rect | null,
  squarePos: { x: number; y: number },
  settings: MinimapSettings,
  editMode: boolean,
): MinimapLayout {
  const size = clampMinimapSettings(settings).size;
  const windowSize = minimapWindowSize(settings, editMode);
  if (!editMode) {
    return { placement: 'above', windowSize, squareOffset: { x: 0, y: 0 } };
  }
  const placement = minimapToolbarPlacement(monitor, squarePos, settings);
  let offsetX = 0;
  const extraWidth = windowSize.width - size;
  if (monitor && extraWidth > 0) {
    const overflowRight = squarePos.x + windowSize.width - (monitor.x + monitor.width);
    if (overflowRight > 0) offsetX = Math.min(extraWidth, overflowRight);
  }
  return {
    placement,
    windowSize,
    squareOffset: {
      x: offsetX,
      y: placement === 'above' ? MINIMAP_TOOLBAR_HEIGHT : 0,
    },
  };
}

/** Posición de la ventana para que el cuadrado quede en `squarePos`. */
export function minimapWindowPosition(
  squarePos: { x: number; y: number },
  layout: MinimapLayout,
): { x: number; y: number } {
  return {
    x: Math.round(squarePos.x - layout.squareOffset.x),
    y: Math.round(squarePos.y - layout.squareOffset.y),
  };
}

/** Posición del cuadrado a partir de la posición de la ventana. */
export function minimapSquarePosition(
  windowPos: { x: number; y: number },
  layout: MinimapLayout,
): { x: number; y: number } {
  return {
    x: Math.round(windowPos.x + layout.squareOffset.x),
    y: Math.round(windowPos.y + layout.squareOffset.y),
  };
}

/** Centro de agarre: el centro del cuadrado de marcadores. */
export function minimapGrip(settings: MinimapSettings): { x: number; y: number } {
  const clean = clampMinimapSettings(settings);
  return { x: Math.round(clean.size / 2), y: Math.round(clean.height / 2) };
}

/**
 * Posición por defecto: esquina inferior izquierda, donde Dota pone su
 * minimapa.
 */
export function minimapDefaultPosition(
  monitor: Rect,
  settings: MinimapSettings,
): { x: number; y: number } {
  const rectH = clampMinimapSettings(settings).height;
  return {
    x: monitor.x + MINIMAP_MARGIN,
    y: monitor.y + monitor.height - rectH - MINIMAP_MARGIN,
  };
}

/**
 * Posición final del CUADRADO (libre o por defecto), igual en modo
 * normal y en calibración: entrar/salir de calibrar no lo desplaza.
 * Puede pegarse a los bordes e incluso salir en parte, pero el centro
 * de agarre (✋) siempre queda dentro de la pantalla para recuperarlo.
 */
export function minimapPosition(
  monitor: Rect,
  settings: MinimapSettings,
): { x: number; y: number } {
  const wanted = settings.freePos ?? minimapDefaultPosition(monitor, settings);
  return clampGripReachable(wanted, monitor, minimapGrip(settings));
}

/**
 * Al cambiar el tamaño, la esquina inferior-izquierda del cuadrado
 * queda fija (es la esquina que Dota ancla en su HUD): el cuadrado
 * crece hacia arriba y a la derecha, sin perder la alineación de esa
 * esquina. Sin posición libre, el defecto abajo-izquierda ya ancla así.
 */
export function minimapResizedSquarePosition(
  squarePos: { x: number; y: number },
  oldSize: number,
  newSize: number,
): { x: number; y: number } {
  return { x: squarePos.x, y: squarePos.y + oldSize - newSize };
}

/** Patch de tamaño con ancla inferior-izquierda (botones, rueda, +/−). */
export function minimapSizePatch(
  settings: MinimapSettings,
  newSize: number,
): Partial<MinimapSettings> {
  const clean = clampMinimapSettings(settings);
  const size = clampMinimapSettings({ ...clean, size: newSize }).size;
  const height = clampMinimapSettings({
    ...clean, height: clean.height + (size - clean.size),
  }).height;
  if (!clean.freePos || size === clean.size) return { size, height };
  return {
    size,
    height,
    freePos: minimapResizedSquarePosition(clean.freePos, clean.height, height),
  };
}

export type MinimapHandle =
  | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/**
 * Calibración estilo Aura: arrastrar una esquina/borde estira el
 * rectángulo transparente exactamente sobre los bordes del minimapa
 * de Dota (puede quedar no cuadrado). `dx/dy` es el desplazamiento del
 * ratón desde el inicio del arrastre y `start` el rectángulo inicial
 * (freePos + size/height), así el cálculo no depende de que la ventana
 * ya se haya redimensionado. El borde opuesto queda fijo.
 */
export function minimapHandlePatch(
  start: { freePos: { x: number; y: number }; size: number; height: number },
  handle: MinimapHandle,
  dx: number,
  dy: number,
): Partial<MinimapSettings> {
  let { x, y } = start.freePos;
  let width = start.size;
  let height = start.height;
  if (handle.includes('e')) width = start.size + dx;
  if (handle.includes('w')) { width = start.size - dx; x = start.freePos.x + dx; }
  if (handle.includes('s')) height = start.height + dy;
  if (handle.includes('n')) { height = start.height - dy; y = start.freePos.y + dy; }
  const clean = clampMinimapSettings({ size: width, height });
  // Si el clamp recortó, el borde fijo manda: recalcular x/y.
  if (handle.includes('w')) x = start.freePos.x + start.size - clean.size;
  if (handle.includes('n')) y = start.freePos.y + start.height - clean.height;
  return {
    size: clean.size,
    height: clean.height,
    freePos: { x: Math.round(x), y: Math.round(y) },
  };
}

/** Patch de opacidad en pasos, sin mostrar porcentajes en la barra. */
export function minimapOpacityPatch(
  settings: MinimapSettings,
  direction: 1 | -1,
): Partial<MinimapSettings> {
  const clean = clampMinimapSettings(settings);
  const opacity = Math.round(
    (clean.opacity + direction * MINIMAP_OPACITY_STEP) * 100,
  ) / 100;
  return { opacity: clampMinimapSettings({ ...clean, opacity }).opacity };
}

/** Patch para restablecer las anclas a los Ancients canónicos. */
export function minimapResetAnchorsPatch(): Partial<MinimapSettings> {
  return {
    anchors: {
      radiant: { ...DEFAULT_ANCHORS.radiant },
      dire: { ...DEFAULT_ANCHORS.dire },
    },
  };
}

/**
 * Preset Full HD 1920x1080: el minimapa grande de Dota a esa resolución
 * (HUD por defecto) ocupa ~340px lógicos en la esquina inferior
 * izquierda. Coloca el cuadrado ahí (x=0, pegado abajo) y restablece
 * las anclas: desde ese punto solo hay que arrastrar los anillos
 * verde/rojo sobre los Ancients reales para el ajuste fino.
 */
export const MINIMAP_1080P_SIZE = 340;

export function minimap1080pPatch(): Partial<MinimapSettings> {
  return {
    size: MINIMAP_1080P_SIZE,
    height: MINIMAP_1080P_SIZE,
    freePos: { x: 0, y: 1080 - MINIMAP_1080P_SIZE },
    visible: true,
    ...minimapResetAnchorsPatch(),
  };
}
