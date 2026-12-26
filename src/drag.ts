// Lógica pura de arrastre de ventanas (overlay y minimapa).
//
// Problema que resuelve: el asa de arrastre estaba arriba del panel; al
// llevar la ventana al borde de la pantalla el asa quedaba fuera o
// inalcanzable y ya no se podía recuperar. Ahora:
//  - se arrastra desde cualquier fondo del panel/marco en modo edición,
//    con una marca central (✋) como punto de agarre evidente;
//  - la ventana puede pegarse a los bordes e incluso salir en parte,
//    pero el centro de agarre siempre queda dentro de la pantalla;
//  - al entrar en edición, si la ventana quedó pegada a un borde, se
//    desplaza hacia adentro lo justo para verla entera y poder agarrarla;
//  - las flechas del teclado mueven de a 1px (Shift = 10px) para el
//    ajuste fino, p. ej. alinear el minimapa.
import type { Rect } from './overlaySettings';

export interface Point { x: number; y: number }
export interface Size { width: number; height: number }

/** Distancia mínima (px) del centro de agarre a cada borde de pantalla. */
export const GRIP_INSET = 28;

/** Centro de agarre de una ventana: su centro geométrico. */
export function centerGrip(win: Size): Point {
  return { x: Math.round(win.width / 2), y: Math.round(win.height / 2) };
}

/**
 * Limita la posición para que el centro de agarre quede siempre dentro
 * del monitor (con GRIP_INSET de margen). La ventana puede salir en
 * parte por cualquier borde —pegarse a la esquina sigue siendo
 * posible—, pero nunca se pierde: el ✋ central siempre se puede agarrar.
 */
export function clampGripReachable(
  pos: Point,
  monitor: Rect,
  grip: Point,
  inset = GRIP_INSET,
): Point {
  const minX = monitor.x + inset - grip.x;
  const maxX = monitor.x + monitor.width - inset - grip.x;
  const minY = monitor.y + inset - grip.y;
  const maxY = monitor.y + monitor.height - inset - grip.y;
  return {
    x: Math.round(Math.min(Math.max(pos.x, minX), Math.max(minX, maxX))),
    y: Math.round(Math.min(Math.max(pos.y, minY), Math.max(minY, maxY))),
  };
}

/** ¿El centro de agarre se ve y se puede agarrar en esta posición? */
export function gripReachable(pos: Point, monitor: Rect, grip: Point, inset = GRIP_INSET): boolean {
  const cx = pos.x + grip.x;
  const cy = pos.y + grip.y;
  return cx >= monitor.x + inset && cx <= monitor.x + monitor.width - inset
    && cy >= monitor.y + inset && cy <= monitor.y + monitor.height - inset;
}

/**
 * Al entrar en modo edición: si la ventana quedó pegada a un borde (o
 * parcialmente fuera), se desplaza hacia adentro lo justo para verla
 * entera —agarre y controles— sin cambiar su posición guardada hasta
 * que el usuario la mueva o pulse Listo. Si ya se ve entera, no se toca.
 */
export function nudgeIntoView(pos: Point, monitor: Rect, win: Size, margin = 8): Point {
  const maxX = monitor.x + Math.max(margin, monitor.width - win.width - margin);
  const maxY = monitor.y + Math.max(margin, monitor.height - win.height - margin);
  return {
    x: Math.round(Math.min(Math.max(pos.x, monitor.x + margin), maxX)),
    y: Math.round(Math.min(Math.max(pos.y, monitor.y + margin), maxY)),
  };
}

/** Desplazamiento de las flechas del teclado; null si no es una flecha. */
export function arrowDelta(key: string, shift: boolean): Point | null {
  const step = shift ? 10 : 1;
  switch (key) {
    case 'ArrowLeft': return { x: -step, y: 0 };
    case 'ArrowRight': return { x: step, y: 0 };
    case 'ArrowUp': return { x: 0, y: -step };
    case 'ArrowDown': return { x: 0, y: step };
    default: return null;
  }
}

/** Mueve una posición con las flechas, sin perder el agarre de vista. */
export function nudgePosition(
  pos: Point,
  key: string,
  shift: boolean,
  monitor: Rect,
  grip: Point,
): Point | null {
  const d = arrowDelta(key, shift);
  if (!d) return null;
  return clampGripReachable({ x: pos.x + d.x, y: pos.y + d.y }, monitor, grip);
}

/**
 * ¿Este elemento es un control (botón, slider…)? Los controles no
 * arrastran: reciben su clic. Todo lo demás —fondo del panel, textos,
 * marco, marca central— arrastra la ventana en modo edición.
 */
export const DRAG_BLOCK_SELECTOR =
  'button, input, select, textarea, a, [data-no-drag]';

export function isDragBlockedTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(DRAG_BLOCK_SELECTOR) != null;
}
