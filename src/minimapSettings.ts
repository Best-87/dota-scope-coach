// Ajustes del minimapa superpuesto (ventana transparente sobre el minimapa
// de Dota), compartidos entre ventanas vía localStorage. Lógica pura.
import type { Rect } from './overlaySettings';
import { clampGripReachable } from './drag';
import {
  DEFAULT_ANCHORS, clampAnchors, type MinimapAnchors,
} from './domain/anchorTransform';

export type { MinimapAnchors };

export interface MinimapSettings {
  /** Lado del cuadrado de marcadores en px lógicos: 180…420. */
  size: number;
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
  size: 280,
  opacity: 0.95,
  visible: true,
  freePos: null,
  anchors: DEFAULT_ANCHORS,
};

export const MINIMAP_SIZE_MIN = 180;
export const MINIMAP_SIZE_MAX = 420;
export const MINIMAP_MARGIN = 8;

export const MINIMAP_SETTINGS_KEY = 'dotascope-coach:minimap-settings';
export const MINIMAP_EDIT_KEY = 'dotascope-coach:minimap-edit';

/** Alto de la barra de controles de calibración (fuera del cuadrado). */
export const MINIMAP_TOOLBAR_HEIGHT = 44;
/** Ancho mínimo de la barra: botones compactos sin etiquetas de px. */
export const MINIMAP_TOOLBAR_MIN_WIDTH = 252;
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
    size: Math.round(clamp(typeof s.size === 'number' ? s.size : 280, MINIMAP_SIZE_MIN, MINIMAP_SIZE_MAX)),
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
 * minimapa de Dota y alinear las anclas ●R/●D sobre los Ancients en tiempo real.
 */
export function minimapWindowSize(
  settings: MinimapSettings,
  editMode: boolean,
): { width: number; height: number } {
  const size = clampMinimapSettings(settings).size;
  if (!editMode) return { width: size, height: size };
  return {
    width: Math.max(size, MINIMAP_TOOLBAR_MIN_WIDTH),
    height: size + MINIMAP_TOOLBAR_HEIGHT,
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
  const size = clampMinimapSettings(settings).size;
  const spaceAbove = squarePos.y - monitor.y;
  const spaceBelow = monitor.y + monitor.height - (squarePos.y + size);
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
  const size = clampMinimapSettings(settings).size;
  return { x: Math.round(size / 2), y: Math.round(size / 2) };
}

/**
 * Posición por defecto: esquina inferior izquierda, donde Dota pone su
 * minimapa.
 */
export function minimapDefaultPosition(
  monitor: Rect,
  settings: MinimapSettings,
): { x: number; y: number } {
  const size = clampMinimapSettings(settings).size;
  return {
    x: monitor.x + MINIMAP_MARGIN,
    y: monitor.y + monitor.height - size - MINIMAP_MARGIN,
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
  if (!clean.freePos || size === clean.size) return { size };
  return {
    size,
    freePos: minimapResizedSquarePosition(clean.freePos, clean.size, size),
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
