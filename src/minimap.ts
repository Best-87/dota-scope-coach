// Control de la ventana minimapa (Tauri): transparente, always-on-top,
// click-through en modo normal; en calibración se puede arrastrar y
// redimensionar sobre el minimapa de Dota. Fuera de Tauri es un no-op.
import { isTauriRuntime } from './gsi/live';
import type { Rect } from './overlaySettings';
import {
  minimapGrip, minimapPosition, minimapWindowSize, type MinimapSettings,
} from './minimapSettings';
import {
  clampGripReachable, gripReachable, nudgeIntoView, nudgePosition,
  type Point,
} from './drag';
import type { ApplyWindowOptions } from './overlay';

export const MINIMAP_EDIT_EVENT = 'minimap-edit-mode';
export const MINIMAP_HOTKEY = 'CommandOrControl+Shift+M';
export const MINIMAP_HOTKEY_LABEL = 'Ctrl+Shift+M';

async function minimapWindow() {
  if (!isTauriRuntime()) return null;
  try {
    const { Window } = await import('@tauri-apps/api/window');
    return await Window.getByLabel('minimap');
  } catch {
    return null;
  }
}

async function currentWindow() {
  if (!isTauriRuntime()) return null;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return getCurrentWindow();
  } catch {
    return null;
  }
}

export async function minimapIsVisible(): Promise<boolean | null> {
  const win = await minimapWindow();
  if (!win) return null;
  try {
    return await win.isVisible();
  } catch {
    return null;
  }
}

export async function setMinimapVisible(
  visible: boolean,
  editMode = false,
): Promise<boolean | null> {
  const win = await minimapWindow();
  if (!win) return null;
  try {
    if (visible) {
      await win.setIgnoreCursorEvents(!editMode);
      await win.show();
    } else {
      await win.hide();
    }
    return visible;
  } catch {
    return null;
  }
}

let programmaticMoveAt = 0;
const wasProgrammaticMove = () => Date.now() - programmaticMoveAt < 600;

async function monitorRect(): Promise<Rect | null> {
  try {
    const { currentMonitor, primaryMonitor } = await import('@tauri-apps/api/window');
    const monitor = (await currentMonitor().catch(() => null))
      ?? (await primaryMonitor().catch(() => null));
    if (!monitor) return null;
    const sf = monitor.scaleFactor || 1;
    return {
      x: monitor.position.x / sf,
      y: monitor.position.y / sf,
      width: monitor.size.width / sf,
      height: monitor.size.height / sf,
    };
  } catch {
    return null;
  }
}

async function logicalPosition(win: {
  outerPosition: () => Promise<{ x: number; y: number }>;
  scaleFactor: () => Promise<number>;
}): Promise<Point | null> {
  try {
    const [pos, sf] = await Promise.all([
      win.outerPosition(),
      win.scaleFactor().catch(() => 1),
    ]);
    return { x: Math.round(pos.x / (sf || 1)), y: Math.round(pos.y / (sf || 1)) };
  } catch {
    return null;
  }
}

/**
 * Aplica ajustes a la ventana minimapa: tamaño del cuadrado (el marco es
 * la ventana, también en calibración), posición calibrada o
 * abajo-izquierda, y click-through salvo en calibración. Puede pegarse a
 * los bordes, pero el agarre central (✋) siempre queda en pantalla; al
 * entrar a calibrar se desplaza hacia adentro lo justo para verla entera
 * y mientras se calibra manda el arrastre, no el clamp.
 */
export async function applyMinimapWindow(
  settings: MinimapSettings,
  editMode: boolean,
  opts: ApplyWindowOptions = {},
): Promise<boolean> {
  const win = await minimapWindow();
  if (!win) return false;
  try {
    const { LogicalSize, LogicalPosition } = await import('@tauri-apps/api/dpi');
    const size = minimapWindowSize(settings, editMode);
    await win.setSize(new LogicalSize(size.width, size.height));

    const rect = await monitorRect();
    if (rect) {
      const grip = minimapGrip(settings);
      let pos: Point | null = null;
      if (editMode && settings.freePos && !opts.enteredEdit) {
        const current = await logicalPosition(win);
        if (!current || !gripReachable(current, rect, grip)) {
          pos = clampGripReachable(current ?? settings.freePos, rect, grip);
        }
      } else if (opts.enteredEdit) {
        pos = nudgeIntoView(minimapPosition(rect, settings), rect, size);
      } else {
        pos = minimapPosition(rect, settings);
      }
      if (pos) {
        programmaticMoveAt = Date.now();
        await win.setPosition(new LogicalPosition(pos.x, pos.y));
      }
    }
    await win.setIgnoreCursorEvents(!editMode);
    await win.setAlwaysOnTop(true);
    if (settings.visible || editMode) await win.show();
    else await win.hide();
    return true;
  } catch {
    return false;
  }
}

/**
 * Mueve el minimapa con las flechas del teclado (1px, Shift = 10px) en
 * calibración: ajuste fino para alinear con el minimapa de Dota.
 * Devuelve la posición nueva para guardarla, o null.
 */
export async function nudgeMinimapWindow(
  settings: MinimapSettings,
  key: string,
  shift: boolean,
): Promise<Point | null> {
  const win = await minimapWindow();
  if (!win) return null;
  try {
    const rect = await monitorRect();
    const current = await logicalPosition(win);
    if (!rect || !current) return null;
    const next = nudgePosition(current, key, shift, rect, minimapGrip(settings));
    if (!next) return null;
    const { LogicalPosition } = await import('@tauri-apps/api/dpi');
    programmaticMoveAt = Date.now();
    await win.setPosition(new LogicalPosition(next.x, next.y));
    return next;
  } catch {
    return null;
  }
}

/** Posición lógica actual de la ventana, o null fuera de Tauri. */
export async function currentMinimapPosition(): Promise<Point | null> {
  const win = await minimapWindow();
  return win ? logicalPosition(win) : null;
}

/** Empieza a arrastrar la ventana actual (desde cualquier fondo en calibración). */
export async function startMinimapDrag(): Promise<void> {
  const win = await currentWindow();
  try {
    await win?.startDragging();
  } catch { /* sin Tauri */ }
}

/** Reporta la posición lógica tras arrastrar en calibración. */
export async function onMinimapMoved(
  handler: (pos: { x: number; y: number }) => void,
): Promise<() => void> {
  const win = await currentWindow();
  if (!win) return () => {};
  try {
    const unlisten = await win.onMoved(async ({ payload }) => {
      if (wasProgrammaticMove()) return;
      const sf = await win.scaleFactor().catch(() => 1);
      handler({ x: Math.round(payload.x / sf), y: Math.round(payload.y / sf) });
    });
    return unlisten;
  } catch {
    return () => {};
  }
}

export async function emitMinimapEdit(edit: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit(MINIMAP_EDIT_EVENT, edit);
  } catch { /* sin Tauri */ }
}

export async function listenMinimapEvents(handlers: {
  onEditMode: (edit: boolean) => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const un = await listen<boolean>(MINIMAP_EDIT_EVENT, (e) => handlers.onEditMode(!!e.payload));
    return un;
  } catch {
    return () => {};
  }
}

/**
 * Atajo global Ctrl+Shift+M para calibrar el minimapa sin salir de Dota.
 * Solo se registra desde la ventana principal; si está ocupado, queda el
 * botón de la principal.
 */
export async function registerMinimapHotkey(onToggle: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  try {
    const { register, unregister, isRegistered } =
      await import('@tauri-apps/plugin-global-shortcut');
    if (await isRegistered(MINIMAP_HOTKEY).catch(() => false)) {
      await unregister(MINIMAP_HOTKEY).catch(() => {});
    }
    await register(MINIMAP_HOTKEY, (event) => {
      if (event.state === 'Pressed') onToggle();
    });
    return () => { void unregister(MINIMAP_HOTKEY).catch(() => {}); };
  } catch {
    return () => {};
  }
}
