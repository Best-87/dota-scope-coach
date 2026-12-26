import { describe, expect, it } from 'vitest';
import {
  GRIP_INSET, arrowDelta, centerGrip, clampGripReachable, gripReachable,
  nudgeIntoView, nudgePosition,
} from '../src/drag';
import {
  MINIMAP_TOOLBAR_HEIGHT, MINIMAP_TOOLBAR_MIN_WIDTH, minimapGrip, minimapLayout, minimapPosition,
  minimapSquarePosition, minimapWindowPosition, minimapWindowSize,
  clampMinimapSettings,
} from '../src/minimapSettings';
import { overlayWindowSize, presetPosition } from '../src/overlaySettings';

const monitor = { x: 0, y: 0, width: 1920, height: 1080 };

describe('arrastre con agarre central', () => {
  it('puede pegarse a los bordes y salir en parte, sin perder el agarre', () => {
    const size = overlayWindowSize(1, true); // 300x452
    const grip = centerGrip(size);
    // Esquina inferior derecha exacta y más allá: se limita por el agarre.
    const pos = clampGripReachable({ x: 5000, y: 5000 }, monitor, grip);
    expect(pos.x + grip.x).toBe(1920 - GRIP_INSET);
    expect(pos.y + grip.y).toBe(1080 - GRIP_INSET);
    expect(gripReachable(pos, monitor, grip)).toBe(true);
    // Pegado al borde izquierdo/superior también es válido.
    const corner = clampGripReachable({ x: -5000, y: -5000 }, monitor, grip);
    expect(corner.x + grip.x).toBe(GRIP_INSET);
    expect(corner.y + grip.y).toBe(GRIP_INSET);
    // Una posición normal no se toca.
    expect(clampGripReachable({ x: 100, y: 100 }, monitor, grip)).toEqual({ x: 100, y: 100 });
  });

  it('al entrar en edición se desplaza hacia adentro si quedó al borde', () => {
    const size = overlayWindowSize(1, true);
    // Guardado pegado abajo-derecha en modo normal (alto menor): en
    // edición la ventana crece y el botón Listo quedaría fuera.
    const saved = { x: 1920 - 300, y: 1080 - 216 };
    const nudged = nudgeIntoView(saved, monitor, size);
    expect(nudged.x + size.width).toBeLessThanOrEqual(1920 - 8);
    expect(nudged.y + size.height).toBeLessThanOrEqual(1080 - 8);
    // Si ya se ve entero, no se mueve.
    expect(nudgeIntoView({ x: 100, y: 100 }, monitor, size)).toEqual({ x: 100, y: 100 });
    // Presets quedan con margen dentro de la pantalla.
    const preset = presetPosition('bottom-right', monitor, size);
    expect(preset.x + size.width).toBe(1920 - 16);
    expect(preset.y + size.height).toBe(1080 - 16);
  });

  it('flechas mueven 1px y Shift 10px, sin perder el agarre', () => {
    expect(arrowDelta('ArrowLeft', false)).toEqual({ x: -1, y: 0 });
    expect(arrowDelta('ArrowDown', true)).toEqual({ x: 0, y: 10 });
    expect(arrowDelta('a', false)).toBeNull();
    const grip = { x: 140, y: 140 };
    expect(nudgePosition({ x: 8, y: 792 }, 'ArrowRight', true, monitor, grip))
      .toEqual({ x: 18, y: 792 });
    const atEdge = nudgePosition({ x: -112, y: 792 }, 'ArrowLeft', true, monitor, grip);
    expect(atEdge).not.toBeNull();
    expect(gripReachable(atEdge!, monitor, grip)).toBe(true);
    expect(nudgePosition({ x: 0, y: 0 }, 'Enter', false, monitor, grip)).toBeNull();
  });

  it('minimapa: al calibrar crece la ventana para la barra, no el cuadrado', () => {
    const s = clampMinimapSettings({ size: 280, freePos: { x: 8, y: 792 } });
    expect(minimapWindowSize(s, false)).toEqual({ width: 280, height: 280 });
    expect(minimapWindowSize(s, true))
      .toEqual({ width: MINIMAP_TOOLBAR_MIN_WIDTH, height: 280 + MINIMAP_TOOLBAR_HEIGHT });
    // Pegado a la esquina inferior izquierda: el cuadrado queda en el
    // mismo sitio en ambos modos; solo la ventana sube para la barra.
    const square = minimapPosition(monitor, s);
    expect(square).toEqual({ x: 8, y: 792 });
    const edit = minimapLayout(monitor, square, s, true);
    expect(minimapSquarePosition(minimapWindowPosition(square, edit), edit))
      .toEqual(square);
    // Ni siquiera arrastrado fuera: el agarre central queda en pantalla.
    const lost = clampMinimapSettings({ size: 280, freePos: { x: -9999, y: 9999 } });
    const rescued = minimapPosition(monitor, lost);
    expect(gripReachable(rescued, monitor, minimapGrip(lost))).toBe(true);
  });
});
