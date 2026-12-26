import { describe, expect, it } from 'vitest';
import {
  clampSettings, clampToMonitor, overlayWindowSize, parseRoleSync,
  parseSettings, presetPosition,
} from '../src/overlaySettings';

const monitor = { x: 0, y: 0, width: 1920, height: 1080 };

describe('overlay settings', () => {
  it('clampa escala y opacidad a rangos seguros', () => {
    const s = clampSettings({ scale: 3, opacity: 0.05, preset: 'top-left', freePos: null });
    expect(s.scale).toBe(1.4);
    expect(s.opacity).toBe(0.35);
    expect(clampSettings({ scale: 0.1 }).scale).toBe(0.8);
    expect(clampSettings({ opacity: 2 }).opacity).toBe(1);
  });

  it('parsea JSON inválido o preset desconocido con defaults', () => {
    expect(parseSettings(null).preset).toBe('top-right');
    expect(parseSettings('{oops').scale).toBe(1);
    expect(parseSettings('{"preset":"luna","scale":1.2}')).toMatchObject({
      preset: 'top-right', scale: 1.2,
    });
  });

  it("'free' sin posición guardada cae a top-right", () => {
    expect(clampSettings({ preset: 'free', freePos: null }).preset).toBe('top-right');
    expect(clampSettings({ preset: 'free', freePos: { x: 10, y: 20 } }).preset).toBe('free');
  });

  it('tamaño de ventana crece con escala y en edición', () => {
    expect(overlayWindowSize(1, false)).toEqual({ width: 300, height: 216 });
    expect(overlayWindowSize(1.4, false).width).toBe(420);
    expect(overlayWindowSize(1, true).height).toBeGreaterThan(overlayWindowSize(1, false).height);
    // En edición la altura no explota con escala máxima.
    expect(overlayWindowSize(1.4, true).height).toBeLessThan(560);
  });

  it('presets ubican en esquinas/centros con margen', () => {
    const win = { width: 300, height: 216 };
    expect(presetPosition('top-right', monitor, win)).toEqual({ x: 1604, y: 16 });
    expect(presetPosition('top-left', monitor, win)).toEqual({ x: 16, y: 16 });
    expect(presetPosition('bottom-right', monitor, win)).toEqual({ x: 1604, y: 848 });
    expect(presetPosition('bottom-left', monitor, win)).toEqual({ x: 16, y: 848 });
    expect(presetPosition('top-center', monitor, win).x).toBe(810);
    expect(presetPosition('bottom-center', monitor, win).y).toBe(848);
  });

  it('preset respeta monitor secundario con offset', () => {
    const second = { x: 1920, y: 0, width: 2560, height: 1440 };
    expect(presetPosition('top-right', second, { width: 300, height: 216 }).x).toBe(4164);
  });

  it('posición libre restaurada se mantiene dentro del monitor', () => {
    const win = { width: 300, height: 216 };
    expect(clampToMonitor({ x: 5000, y: -50 }, monitor, win)).toEqual({ x: 1620, y: 0 });
    expect(clampToMonitor({ x: 100, y: 200 }, monitor, win)).toEqual({ x: 100, y: 200 });
  });

  it('sincronización de rol valida rol y timestamp', () => {
    expect(parseRoleSync('{"role":"pos3","at":123}')).toEqual({ role: 'pos3', at: 123 });
    expect(parseRoleSync('{"role":"pos9","at":123}')).toBeNull();
    expect(parseRoleSync('nope')).toBeNull();
    expect(parseRoleSync(null)).toBeNull();
  });
});
