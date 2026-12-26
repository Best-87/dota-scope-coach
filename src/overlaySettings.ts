// Ajustes del overlay compartidos entre ventana principal y overlay
// (localStorage + evento storage + eventos Tauri). Lógica pura testeable.
import { ROLES, type Role } from './domain/timers';

export type OverlayPreset =
  | 'top-left' | 'top-center' | 'top-right'
  | 'bottom-left' | 'bottom-center' | 'bottom-right'
  | 'free';

export interface OverlaySettings {
  /** Escala del panel: 0.8 (S) … 1.4 (L). */
  scale: number;
  /** Opacidad del panel: 0.35 … 1. */
  opacity: number;
  preset: OverlayPreset;
  /** Posición libre (px lógicos) cuando preset === 'free'. */
  freePos: { x: number; y: number } | null;
}

export const DEFAULT_OVERLAY_SETTINGS: OverlaySettings = {
  scale: 1,
  opacity: 0.92,
  preset: 'top-right',
  freePos: null,
};

export const OVERLAY_BASE_WIDTH = 300;
export const OVERLAY_NORMAL_HEIGHT = 216;
export const OVERLAY_EDIT_HEIGHT = 452;
export const OVERLAY_MARGIN = 16;

export const SETTINGS_KEY = 'dotascope-coach:overlay-settings';
export const EDIT_KEY = 'dotascope-coach:overlay-edit';
export const ROLE_SYNC_KEY = 'dotascope-coach:role-manual';

const PRESETS: OverlayPreset[] = [
  'top-left', 'top-center', 'top-right',
  'bottom-left', 'bottom-center', 'bottom-right', 'free',
];

export const PRESET_LABELS: Record<Exclude<OverlayPreset, 'free'>, string> = {
  'top-left': '↖ Arriba izq.',
  'top-center': '↑ Arriba centro',
  'top-right': '↗ Arriba der.',
  'bottom-left': '↙ Abajo izq.',
  'bottom-center': '↓ Abajo centro',
  'bottom-right': '↘ Abajo der.',
};

const clamp = (v: number, min: number, max: number) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;

export function clampSettings(raw: Partial<OverlaySettings> | null | undefined): OverlaySettings {
  const s = raw ?? {};
  const preset = PRESETS.includes(s.preset as OverlayPreset)
    ? (s.preset as OverlayPreset)
    : DEFAULT_OVERLAY_SETTINGS.preset;
  const freePos =
    s.freePos && Number.isFinite(s.freePos.x) && Number.isFinite(s.freePos.y)
      ? { x: Math.round(s.freePos.x), y: Math.round(s.freePos.y) }
      : null;
  return {
    scale: clamp(typeof s.scale === 'number' ? s.scale : 1, 0.8, 1.4),
    opacity: clamp(typeof s.opacity === 'number' ? s.opacity : 0.92, 0.35, 1),
    // 'free' sin posición guardada no tiene sentido: cae a arriba-derecha.
    preset: preset === 'free' && !freePos ? 'top-right' : preset,
    freePos,
  };
}

export function parseSettings(json: string | null): OverlaySettings {
  if (!json) return { ...DEFAULT_OVERLAY_SETTINGS };
  try {
    return clampSettings(JSON.parse(json) as Partial<OverlaySettings>);
  } catch {
    return { ...DEFAULT_OVERLAY_SETTINGS };
  }
}

export function loadSettings(): OverlaySettings {
  try {
    return parseSettings(typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null);
  } catch {
    return { ...DEFAULT_OVERLAY_SETTINGS };
  }
}

export function saveSettings(settings: OverlaySettings): OverlaySettings {
  const clean = clampSettings(settings);
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
  } catch { /* sin storage */ }
  return clean;
}

export function loadEditMode(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(EDIT_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveEditMode(edit: boolean): void {
  try {
    localStorage.setItem(EDIT_KEY, edit ? '1' : '0');
  } catch { /* sin storage */ }
}

/** Tamaño lógico de la ventana overlay según escala y modo edición. */
export function overlayWindowSize(scale: number, editMode: boolean): { width: number; height: number } {
  const s = clamp(scale, 0.8, 1.4);
  // En edición el panel crece, pero no tanto como para tapar media pantalla.
  const editScale = Math.min(s, 1.15);
  return {
    width: Math.round(OVERLAY_BASE_WIDTH * s),
    height: Math.round((editMode ? OVERLAY_EDIT_HEIGHT * editScale : OVERLAY_NORMAL_HEIGHT * s)),
  };
}

export interface Rect { x: number; y: number; width: number; height: number }

/** Posición (px lógicos) de un preset dentro del monitor. */
export function presetPosition(
  preset: Exclude<OverlayPreset, 'free'>,
  monitor: Rect,
  win: { width: number; height: number },
  margin = OVERLAY_MARGIN,
): { x: number; y: number } {
  const left = monitor.x + margin;
  const right = monitor.x + monitor.width - win.width - margin;
  const centerX = monitor.x + Math.round((monitor.width - win.width) / 2);
  const top = monitor.y + margin;
  const bottom = monitor.y + monitor.height - win.height - margin;
  switch (preset) {
    case 'top-left': return { x: left, y: top };
    case 'top-center': return { x: centerX, y: top };
    case 'top-right': return { x: right, y: top };
    case 'bottom-left': return { x: left, y: bottom };
    case 'bottom-center': return { x: centerX, y: bottom };
    case 'bottom-right': return { x: right, y: bottom };
  }
}

/** Mantiene la ventana dentro del monitor (posición libre restaurada). */
export function clampToMonitor(
  pos: { x: number; y: number },
  monitor: Rect,
  win: { width: number; height: number },
): { x: number; y: number } {
  return {
    x: Math.round(clamp(pos.x, monitor.x, monitor.x + Math.max(0, monitor.width - win.width))),
    y: Math.round(clamp(pos.y, monitor.y, monitor.y + Math.max(0, monitor.height - win.height))),
  };
}

// ---- Sincronización de rol manual entre ventanas ----

export interface RoleSync { role: Role; at: number }

export function parseRoleSync(json: string | null): RoleSync | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as Partial<RoleSync>;
    if (ROLES.includes(v.role as Role) && typeof v.at === 'number') {
      return { role: v.role as Role, at: v.at };
    }
  } catch { /* inválido */ }
  return null;
}

export function saveRoleSync(role: Role): RoleSync {
  const sync: RoleSync = { role, at: Date.now() };
  try {
    localStorage.setItem(ROLE_SYNC_KEY, JSON.stringify(sync));
  } catch { /* sin storage */ }
  return sync;
}
