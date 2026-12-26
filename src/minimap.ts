// Control de la ventana minimapa (Tauri): transparente, always-on-top,
// click-through en modo normal. En calibración el cuadrado sigue
// transparente (solo referencias fantasma y anclas ●R/●D sobre los Ancients para alinear con el minimapa de
// Dota) y los controles van en una barra fuera del cuadrado: la
// ventana crece para la barra sin desplazar el cuadrado. Fuera de
// Tauri es un no-op.
import { isTauriRuntime } from './gsi/live';
import type { Rect } from './overlaySettings';
import {
  minimapGrip, minimapLayout, minimapPosition, minimapSquarePosition,
  minimapWindowPosition, type MinimapLayout, type MinimapSettings,
} from './minimapSettings';
import { gripReachable, nudgePosition, type Point } from './drag';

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
      // Mostrar la ventana puede resetear el estado del cursor en
      // Windows: reaplicar click-through tras el show, siempre.
      await win.setIgnoreCursorEvents(!editMode);
    } else {
      await win.hide();
    }
    return visible;
  } catch {
    return null;
  }
}

/**
 * Bloqueo/desbloqueo inmediato del ratón, sin esperar al efecto que
 * reaplica tamaño/posición: al bloquear (botón, Enter/Esc, atajo,
 * auto-apagado, arranque) el click-through se reaplica YA, desde
 * cualquier ventana. Antes dependía solo del efecto de la ventana
 * minimapa, y guardar la posición al salir podía cancelarlo y dejar
 * la ventana robando clics sobre el minimapa de Dota.
 */
export async function setMinimapLocked(locked: boolean): Promise<void> {
  const win = await minimapWindow();
  if (!win) return;
  try {
    await win.setIgnoreCursorEvents(locked);
    if (locked) await win.setAlwaysOnTop(true);
  } catch { /* sin Tauri */ }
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
 * Layout que tendrá la ventana con estos ajustes (barra arriba o abajo,
 * offset del cuadrado). La UI lo usa para renderizar la barra fuera del
 * cuadrado sin que el cuadrado se desplace ni un píxel.
 */
export async function resolveMinimapLayout(
  settings: MinimapSettings,
  editMode: boolean,
): Promise<MinimapLayout> {
  const rect = await monitorRect().catch(() => null);
  const squarePos = rect
    ? minimapPosition(rect, settings)
    : (settings.freePos ?? { x: 8, y: 8 });
  return minimapLayout(rect, squarePos, settings, editMode);
}

/**
 * Aplica ajustes a la ventana minimapa. La posición guardada es siempre
 * la del CUADRADO: en calibración la ventana crece hacia arriba (o
 * hacia abajo si no cabe la barra arriba) y el cuadrado transparente
 * queda exactamente sobre el minimapa de Dota, igual que en modo
 * normal. Mientras se arrastra manda el usuario: solo se reposiciona
 * si el cuadrado destino cambió (tamaño con ancla inferior-izquierda,
 * reset, flechas) o si el agarre central quedó fuera de pantalla.
 * Devuelve el layout aplicado, o null fuera de Tauri.
 */
export async function applyMinimapWindow(
  settings: MinimapSettings,
  editMode: boolean,
  opts: { layout?: MinimapLayout } = {},
): Promise<MinimapLayout | null> {
  const win = await minimapWindow();
  if (!win) return null;
  try {
    // Click-through primero: bloquear nunca espera a tamaño/posición.
    await win.setIgnoreCursorEvents(!editMode);
    const { LogicalSize, LogicalPosition } = await import('@tauri-apps/api/dpi');
    const rect = await monitorRect();
    const squarePos = rect
      ? minimapPosition(rect, settings)
      : (settings.freePos ?? { x: 8, y: 8 });
    const layout = opts.layout ?? minimapLayout(rect, squarePos, settings, editMode);
    await win.setSize(new LogicalSize(layout.windowSize.width, layout.windowSize.height));

    const target = minimapWindowPosition(squarePos, layout);
    let move = true;
    if (editMode) {
      const current = await logicalPosition(win);
      if (current) {
        const currentSquare = minimapSquarePosition(current, layout);
        const sameSquare = Math.abs(currentSquare.x - squarePos.x) <= 1
          && Math.abs(currentSquare.y - squarePos.y) <= 1;
        const gripOk = !rect || gripReachable(squarePos, rect, minimapGrip(settings));
        // Arrastrando (o ya alineado): no pelear con el usuario.
        if (sameSquare && gripOk) move = false;
      }
    }
    if (move) {
      programmaticMoveAt = Date.now();
      await win.setPosition(new LogicalPosition(target.x, target.y));
    }
    await win.setIgnoreCursorEvents(!editMode);
    await win.setAlwaysOnTop(true);
    if (settings.visible || editMode) await win.show();
    else await win.hide();
    // Reaplicar tras show/hide: bloqueado = clics al juego, sin excepciones.
    await win.setIgnoreCursorEvents(!editMode);
    return layout;
  } catch {
    return null;
  }
}

/**
 * Mueve el cuadrado con las flechas del teclado (1px, Shift = 10px) en
 * calibración: ajuste fino para alinear el cuadrado con el
 * minimapa de Dota. Devuelve la posición nueva del cuadrado, o null.
 */
export async function nudgeMinimapWindow(
  settings: MinimapSettings,
  key: string,
  shift: boolean,
  layout: MinimapLayout,
): Promise<Point | null> {
  const win = await minimapWindow();
  if (!win) return null;
  try {
    const rect = await monitorRect();
    const current = await logicalPosition(win);
    if (!rect || !current) return null;
    const square = minimapSquarePosition(current, layout);
    const next = nudgePosition(square, key, shift, rect, minimapGrip(settings));
    if (!next) return null;
    const { LogicalPosition } = await import('@tauri-apps/api/dpi');
    const target = minimapWindowPosition(next, layout);
    programmaticMoveAt = Date.now();
    await win.setPosition(new LogicalPosition(target.x, target.y));
    return next;
  } catch {
    return null;
  }
}

/** Posición lógica actual del cuadrado, o null fuera de Tauri. */
export async function currentMinimapSquarePosition(
  layout: MinimapLayout,
): Promise<Point | null> {
  const win = await minimapWindow();
  if (!win) return null;
  const pos = await logicalPosition(win);
  return pos ? minimapSquarePosition(pos, layout) : null;
}

/** Empieza a arrastrar la ventana actual (desde cualquier fondo en calibración). */
export async function startMinimapDrag(): Promise<void> {
  const win = await currentWindow();
  try {
    await win?.startDragging();
  } catch { /* sin Tauri */ }
}

/**
 * Reporta la posición lógica del CUADRADO tras arrastrar en calibración
 * (la ventana incluye la barra; se descuenta su offset con el layout
 * vigente, que puede cambiar si la barra pasa de arriba a abajo).
 */
export async function onMinimapMoved(
  handler: (pos: { x: number; y: number }) => void,
  getLayout: () => MinimapLayout,
): Promise<() => void> {
  const win = await currentWindow();
  if (!win) return () => {};
  try {
    const unlisten = await win.onMoved(async ({ payload }) => {
      if (wasProgrammaticMove()) return;
      const sf = await win.scaleFactor().catch(() => 1);
      handler(minimapSquarePosition(
        { x: Math.round(payload.x / sf), y: Math.round(payload.y / sf) },
        getLayout(),
      ));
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

/**
 * Reaplica el bloqueo cuando la ventana minimapa gana/pierde foco:
 * en Windows, cambios de foco/show pueden resetear el click-through
 * y dejar la ventana en primer plano robando clics al minimapa de
 * Dota. Event-driven, sin polling.
 */
export async function onMinimapFocusChanged(
  handler: (focused: boolean) => void,
): Promise<() => void> {
  const win = await currentWindow();
  if (!win) return () => {};
  try {
    return await win.onFocusChanged(({ payload }) => handler(payload));
  } catch {
    return () => {};
  }
}
