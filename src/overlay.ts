// Control de la ventana overlay desde la ventana principal (Tauri).
// Fuera de Tauri (preview/navegador) todo es un no-op seguro.
import { isTauriRuntime } from './gsi/live';

async function overlayWindow() {
  if (!isTauriRuntime()) return null;
  try {
    const { Window } = await import('@tauri-apps/api/window');
    return await Window.getByLabel('overlay');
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
export async function setOverlayVisible(visible: boolean): Promise<boolean | null> {
  const win = await overlayWindow();
  if (!win) return null;
  try {
    if (visible) {
      await win.setIgnoreCursorEvents(true);
      await win.show();
    } else {
      await win.hide();
    }
    return visible;
  } catch {
    return null;
  }
}
