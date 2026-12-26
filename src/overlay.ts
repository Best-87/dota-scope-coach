// Control de la ventana overlay (Tauri): visibilidad, tamaño, posición,
// click-through, arrastre, eventos entre ventanas y atajo global.
// Fuera de Tauri (preview/navegador) todo es un no-op seguro.
import { isTauriRuntime } from './gsi/live';
import {
  overlayWindowSize, presetPosition,
  type OverlaySettings, type Rect,
} from './overlaySettings';
import {
  centerGrip, clampGripReachable, gripReachable, nudgeIntoView,
  nudgePosition, type Point,
} from './drag';
import type { Role } from './domain/timers';

export const EDIT_EVENT = 'overlay-edit-mode';
export const ROLE_EVENT = 'overlay-role-manual';
export const EDIT_HOTKEY = 'CommandOrControl+Shift+O';
export const EDIT_HOTKEY_LABEL = 'Ctrl+Shift+O';

async function overlayWindow() {
  if (!isTauriRuntime()) return null;
  try {
    const { Window } = await import('@tauri-apps/api/window');
    return await Window.getByLabel('overlay');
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

/** ¿El overlay está visible? null si no hay runtime Tauri / ventana. */
export async function overlayIsVisible(): Promise<boolean | null> {
  const win = await overlayWindow();
  if (!win) return null;
  try {
    return await win.isVisible();
  } catch {
    return null;
  }
}

/** Muestra u oculta el overlay. Devuelve el estado resultante o null si no aplica. */
export async function setOverlayVisible(visible: boolean, editMode = false): Promise<boolean | null> {
  const win = await overlayWindow();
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

// Marca de tiempo del último movimiento programático, para que onMoved no
// lo confunda con un arrastre libre del usuario.
let programmaticMoveAt = 0;
export const wasProgrammaticMove = () => Date.now() - programmaticMoveAt < 600;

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

export interface ApplyWindowOptions {
  /** Acaba de entrar en edición: desplazar hacia adentro si está al borde. */
  enteredEdit?: boolean;
}

/**
 * Aplica ajustes a la ventana overlay: tamaño según escala/modo, posición
 * según preset o posición libre y click-through según modo edición.
 * La posición libre puede pegarse a los bordes e incluso salir en parte,
 * pero el agarre central (✋) siempre queda dentro de la pantalla; al
 * entrar en edición la ventana se desplaza hacia adentro lo justo para
 * verla entera. Mientras se edita en posición libre no se reposiciona:
 * manda el arrastre del usuario, no el clamp.
 */
export async function applyOverlayWindow(
  settings: OverlaySettings,
  editMode: boolean,
  opts: ApplyWindowOptions = {},
): Promise<boolean> {
  const win = await overlayWindow();
  if (!win) return false;
  try {
    const { LogicalSize, LogicalPosition } = await import('@tauri-apps/api/dpi');
    const size = overlayWindowSize(settings.scale, editMode);
    await win.setSize(new LogicalSize(size.width, size.height));

    const rect = await monitorRect();
    if (rect) {
      const grip = centerGrip(size);
      let pos: Point | null = null;
      if (settings.preset !== 'free') {
        pos = presetPosition(settings.preset, rect, size);
      } else if (settings.freePos) {
        if (editMode && !opts.enteredEdit) {
          // Editando: no pelear con el arrastre; solo rescatar si el
          // agarre quedó fuera de la pantalla.
          const current = await logicalPosition(win);
          if (!current || !gripReachable(current, rect, grip)) {
            pos = clampGripReachable(current ?? settings.freePos, rect, grip);
          }
        } else if (opts.enteredEdit) {
          pos = nudgeIntoView(
            clampGripReachable(settings.freePos, rect, grip), rect, size,
          );
        } else {
          pos = clampGripReachable(settings.freePos, rect, grip);
        }
      } else {
        pos = presetPosition('top-right', rect, size);
      }
      if (pos) {
        programmaticMoveAt = Date.now();
        await win.setPosition(new LogicalPosition(pos.x, pos.y));
      }
    }
    await win.setIgnoreCursorEvents(!editMode);
    await win.setAlwaysOnTop(true);
    return true;
  } catch {
    return false;
  }
}

/**
 * Mueve el overlay con las flechas del teclado (1px, Shift = 10px) en
 * modo edición. Devuelve la posición nueva para guardarla, o null.
 */
export async function nudgeOverlayWindow(
  settings: OverlaySettings,
  key: string,
  shift: boolean,
): Promise<Point | null> {
  const win = await overlayWindow();
  if (!win) return null;
  try {
    const rect = await monitorRect();
    const current = await logicalPosition(win);
    if (!rect || !current) return null;
    const size = overlayWindowSize(settings.scale, true);
    const next = nudgePosition(current, key, shift, rect, centerGrip(size));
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
export async function currentOverlayPosition(): Promise<Point | null> {
  const win = await overlayWindow();
  return win ? logicalPosition(win) : null;
}

/** Empieza a arrastrar la ventana actual (desde cualquier fondo en edición). */
export async function startOverlayDrag(): Promise<void> {
  const win = await currentWindow();
  try {
    await win?.startDragging();
  } catch { /* sin Tauri */ }
}

/**
 * Escucha movimientos de la ventana overlay (arrastre libre) y reporta la
 * posición lógica. Devuelve función para desuscribir.
 */
export async function onOverlayMoved(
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

// ---- Eventos entre ventanas (además de localStorage/storage) ----

export async function emitEditMode(edit: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit(EDIT_EVENT, edit);
  } catch { /* sin Tauri */ }
}

export async function emitRoleManual(role: Role): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { emit } = await import('@tauri-apps/api/event');
    await emit(ROLE_EVENT, role);
  } catch { /* sin Tauri */ }
}

export async function listenOverlayEvents(handlers: {
  onEditMode: (edit: boolean) => void;
  onRoleManual: (role: Role) => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const un1 = await listen<boolean>(EDIT_EVENT, (e) => handlers.onEditMode(!!e.payload));
    const un2 = await listen<Role>(ROLE_EVENT, (e) => handlers.onRoleManual(e.payload));
    return () => { un1(); un2(); };
  } catch {
    return () => {};
  }
}

/**
 * Atajo global Ctrl+Shift+O para entrar/salir del modo edición sin salir
 * de Dota. Solo se registra desde la ventana principal. Si el atajo está
 * ocupado por otra app, falla en silencio y queda el botón de la principal.
 */
export async function registerEditHotkey(onToggle: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  try {
    const { register, unregister, isRegistered } =
      await import('@tauri-apps/plugin-global-shortcut');
    if (await isRegistered(EDIT_HOTKEY).catch(() => false)) {
      await unregister(EDIT_HOTKEY).catch(() => {});
    }
    await register(EDIT_HOTKEY, (event) => {
      if (event.state === 'Pressed') onToggle();
    });
    return () => { void unregister(EDIT_HOTKEY).catch(() => {}); };
  } catch {
    return () => {};
  }
}
