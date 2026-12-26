// Control de la ventana overlay (Tauri): visibilidad, tamaño, posición,
// click-through, arrastre, eventos entre ventanas y atajo global.
// Fuera de Tauri (preview/navegador) todo es un no-op seguro.
import { isTauriRuntime } from './gsi/live';
import {
  clampToMonitor, overlayWindowSize, presetPosition,
  type OverlaySettings, type Rect,
} from './overlaySettings';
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

/**
 * Aplica ajustes a la ventana overlay: tamaño según escala/modo, posición
 * según preset o posición libre (validada dentro del monitor) y
 * click-through según modo edición. Solo la ventana overlay debería
 * llamarla sobre sí misma; desde la principal también funciona.
 */
export async function applyOverlayWindow(
  settings: OverlaySettings,
  editMode: boolean,
): Promise<boolean> {
  const win = await overlayWindow();
  if (!win) return false;
  try {
    const { LogicalSize, LogicalPosition } = await import('@tauri-apps/api/dpi');
    const size = overlayWindowSize(settings.scale, editMode);
    await win.setSize(new LogicalSize(size.width, size.height));

    const { currentMonitor, primaryMonitor } = await import('@tauri-apps/api/window');
    const monitor = (await currentMonitor().catch(() => null))
      ?? (await primaryMonitor().catch(() => null));
    if (monitor) {
      const sf = monitor.scaleFactor || 1;
      const rect: Rect = {
        x: monitor.position.x / sf,
        y: monitor.position.y / sf,
        width: monitor.size.width / sf,
        height: monitor.size.height / sf,
      };
      const pos = settings.preset === 'free' && settings.freePos
        ? clampToMonitor(settings.freePos, rect, size)
        : presetPosition(
            settings.preset === 'free' ? 'top-right' : settings.preset,
            rect, size,
          );
      programmaticMoveAt = Date.now();
      await win.setPosition(new LogicalPosition(pos.x, pos.y));
    }
    await win.setIgnoreCursorEvents(!editMode);
    await win.setAlwaysOnTop(true);
    return true;
  } catch {
    return false;
  }
}

/** Empieza a arrastrar la ventana actual (asa del modo edición). */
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
