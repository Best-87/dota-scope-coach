// Control de la ventana minimapa (Tauri): transparente, always-on-top,
// click-through en modo normal; en calibración se puede arrastrar y
// redimensionar sobre el minimapa de Dota. Fuera de Tauri es un no-op.
import { isTauriRuntime } from './gsi/live';
import type { Rect } from './overlaySettings';
import {
  minimapPosition, minimapWindowSize, type MinimapSettings,
} from './minimapSettings';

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

/**
 * Aplica ajustes a la ventana minimapa: tamaño cuadrado (crece en
 * calibración), posición calibrada o abajo-izquierda validada dentro del
 * monitor, y click-through salvo en calibración.
 */
export async function applyMinimapWindow(
  settings: MinimapSettings,
  editMode: boolean,
): Promise<boolean> {
  const win = await minimapWindow();
  if (!win) return false;
  try {
    const { LogicalSize, LogicalPosition } = await import('@tauri-apps/api/dpi');
    const size = minimapWindowSize(settings, editMode);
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
      const pos = minimapPosition(rect, settings, editMode);
      programmaticMoveAt = Date.now();
      await win.setPosition(new LogicalPosition(pos.x, pos.y));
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

/** Empieza a arrastrar la ventana actual (asa de calibración). */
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
