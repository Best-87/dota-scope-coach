// Ajustes del minimapa superpuesto (ventana transparente sobre el minimapa
// de Dota), compartidos entre ventanas vía localStorage. Lógica pura.
import type { Rect } from './overlaySettings';
import { clampGripReachable } from './drag';

export interface MinimapSettings {
  /** Lado del cuadrado de marcadores en px lógicos: 180…420. */
  size: number;
  /** Opacidad de los marcadores: 0.35…1. */
  opacity: number;
  visible: boolean;
  /** Posición libre (px lógicos) tras calibrar; null = abajo-izquierda. */
  freePos: { x: number; y: number } | null;
}

export const DEFAULT_MINIMAP_SETTINGS: MinimapSettings = {
  size: 280,
  opacity: 0.95,
  visible: true,
  freePos: null,
};

export const MINIMAP_SIZE_MIN = 180;
export const MINIMAP_SIZE_MAX = 420;
export const MINIMAP_MARGIN = 8;

export const MINIMAP_SETTINGS_KEY = 'dotascope-coach:minimap-settings';
export const MINIMAP_EDIT_KEY = 'dotascope-coach:minimap-edit';

export const MINIMAP_SIZE_PRESETS = [
  { label: 'S · 220', size: 220 },
  { label: 'M · 280', size: 280 },
  { label: 'L · 340', size: 340 },
  { label: 'XL · 400', size: 400 },
] as const;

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
 * Tamaño lógico de la ventana: el cuadrado de marcadores y nada más,
 * también en calibración (los controles van sobre el propio cuadrado).
 * Antes la ventana crecía hacia abajo en calibración y, pegada al borde
 * inferior, el marco se desplazaba hacia arriba: al pulsar Listo el
 * minimapa quedaba desalineado. Ahora el marco ES la ventana.
 */
export function minimapWindowSize(
  settings: MinimapSettings,
  editMode: boolean,
): { width: number; height: number } {
  const size = clampMinimapSettings(settings).size;
  return {
    width: Math.max(size, editMode ? 300 : size),
    height: size,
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
 * Posición final (libre o por defecto). Puede pegarse a los bordes e
 * incluso salir en parte, pero el centro de agarre (✋) siempre queda
 * dentro de la pantalla para poder recuperarla.
 */
export function minimapPosition(
  monitor: Rect,
  settings: MinimapSettings,
): { x: number; y: number } {
  const wanted = settings.freePos ?? minimapDefaultPosition(monitor, settings);
  return clampGripReachable(wanted, monitor, minimapGrip(settings));
}
