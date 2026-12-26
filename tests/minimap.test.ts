import { describe, expect, it } from 'vitest';
import { deriveDestination, laneAnchor, roleCoversTop } from '../src/domain/destination';
import {
  clampMinimapSettings, minimapDefaultPosition, minimapPosition,
  minimapWindowSize, parseMinimapSettings,
} from '../src/minimapSettings';
import { WARD_SPOTS } from '../src/domain/vision';

const monitor = { x: 0, y: 0, width: 1920, height: 1080 };

describe('destino de la voz', () => {
  it('pos4 a 5:30 va a la power rune de su lado, urgente', () => {
    const d = deriveDestination(330, 'radiant', 'pos4');
    expect(d.kind).toBe('power');
    expect(d.urgent).toBe(true);
    expect(d.inSeconds).toBe(30);
    expect(d.point).toEqual({ x: 37, y: 37 }); // offlane Radiant = top
    const dire = deriveDestination(330, 'dire', 'pos4');
    expect(dire.point).toEqual({ x: 63, y: 63 }); // offlane Dire = bottom
  });

  it('pos2 water rune y pos5 wisdom/bounty según reloj', () => {
    expect(deriveDestination(110, 'radiant', 'pos2').kind).toBe('water');
    const wisdom = deriveDestination(400, 'dire', 'pos5');
    expect(wisdom.kind).toBe('wisdom');
    expect(wisdom.point).toEqual({ x: 80, y: 72 });
    expect(deriveDestination(465, 'radiant', 'pos5').kind).toBe('bounty');
  });

  it('tormentor antes del 15:00 y roshan en late sin objetivo cercano', () => {
    expect(deriveDestination(870, 'radiant', 'pos3').kind).toBe('tormentor');
    const late = deriveDestination(1250, 'radiant', 'pos1');
    expect(['roshan', 'bounty', 'lotus', 'stack']).toContain(late.kind);
  });

  it('sin objetivo inminente cae al ward recomendado del catálogo', () => {
    const d = deriveDestination(500, 'radiant', 'pos1');
    if (d.kind === 'ward') {
      expect(WARD_SPOTS.some((s) => s.point.x === d.point.x && s.point.y === d.point.y)).toBe(true);
    }
    // Siempre hay un destino con coordenadas dentro del mapa.
    for (const role of ['pos1', 'pos2', 'pos3', 'pos4', 'pos5'] as const) {
      for (const now of [0, 200, 400, 700, 1000, 1500, 2400]) {
        const dest = deriveDestination(now, 'dire', role);
        expect(dest.point.x).toBeGreaterThanOrEqual(0);
        expect(dest.point.x).toBeLessThanOrEqual(100);
        expect(dest.point.y).toBeGreaterThanOrEqual(0);
        expect(dest.point.y).toBeLessThanOrEqual(100);
      }
    }
  });

  it('ancla de línea y lado del río por rol/facción', () => {
    expect(roleCoversTop('radiant', 'pos4')).toBe(true);
    expect(roleCoversTop('dire', 'pos4')).toBe(false);
    expect(roleCoversTop('radiant', 'pos5')).toBe(false);
    expect(laneAnchor('radiant', 'pos2')).toEqual({ x: 40, y: 60 });
    expect(laneAnchor('dire', 'pos1')).toEqual({ x: 34, y: 12 });
  });
});

describe('ajustes del minimapa superpuesto', () => {
  it('clampa tamaño y opacidad, defaults seguros', () => {
    const s = clampMinimapSettings({ size: 999, opacity: 0.05 });
    expect(s.size).toBe(420);
    expect(s.opacity).toBe(0.35);
    expect(clampMinimapSettings({ size: 10 }).size).toBe(180);
    expect(parseMinimapSettings('{oops').size).toBe(280);
    expect(parseMinimapSettings(null).visible).toBe(true);
  });

  it('ventana cuadrada; en calibración no crece (el marco es la ventana)', () => {
    const s = clampMinimapSettings({ size: 280 });
    expect(minimapWindowSize(s, false)).toEqual({ width: 280, height: 280 });
    const edit = minimapWindowSize(s, true);
    expect(edit.width).toBe(300);
    expect(edit.height).toBe(280);
  });

  it('posición por defecto abajo-izquierda y libre con agarre siempre visible', () => {
    const s = clampMinimapSettings({ size: 280 });
    expect(minimapDefaultPosition(monitor, s)).toEqual({ x: 8, y: 1080 - 280 - 8 });
    expect(minimapPosition(monitor, s)).toEqual({ x: 8, y: 792 });
    const free = clampMinimapSettings({ size: 280, freePos: { x: 5000, y: -40 } });
    // Puede salir en parte por el borde, pero el agarre central queda dentro.
    expect(minimapPosition(monitor, free)).toEqual({ x: 1920 - 28 - 140, y: -40 });
    const kept = clampMinimapSettings({ size: 340, freePos: { x: 12, y: 700 } });
    expect(minimapPosition(monitor, kept)).toEqual({ x: 12, y: 700 });
  });
});
