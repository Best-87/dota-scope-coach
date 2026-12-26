import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ANCHORS, clampAnchors, isDefaultAnchors, nudgeAnchor,
  transformPoint,
} from '../src/domain/anchorTransform';
import {
  CALIBRATION_LANES, CALIBRATION_ROSHAN_PITS, CALIBRATION_TOWERS,
  CANONICAL_ANCIENTS, rotate180,
} from '../src/domain/landmarks';
import {
  clampMinimapSettings, minimapResetAnchorsPatch, parseMinimapSettings,
} from '../src/minimapSettings';

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe('transformación por dos anclas ●R/●D', () => {
  it('anclas por defecto = identidad en todo el mapa', () => {
    expect(isDefaultAnchors(DEFAULT_ANCHORS)).toBe(true);
    for (const pt of [
      { x: 0, y: 0 }, { x: 50, y: 50 }, { x: 100, y: 100 },
      { x: 37, y: 37 }, CANONICAL_ANCIENTS.radiant, CANONICAL_ANCIENTS.dire,
    ]) {
      close(transformPoint(pt, DEFAULT_ANCHORS), pt);
    }
  });

  it('los Ancients canónicos caen exactamente sobre las anclas', () => {
    const anchors = { radiant: { x: 0.06, y: 0.94 }, dire: { x: 0.93, y: 0.05 } };
    close(transformPoint(CANONICAL_ANCIENTS.radiant, anchors), { x: 6, y: 94 });
    close(transformPoint(CANONICAL_ANCIENTS.dire, anchors), { x: 93, y: 5 });
    // El punto medio de los Ancients reales va al punto medio de las anclas.
    const mid = { x: (CANONICAL_ANCIENTS.radiant.x + CANONICAL_ANCIENTS.dire.x) / 2,
      y: (CANONICAL_ANCIENTS.radiant.y + CANONICAL_ANCIENTS.dire.y) / 2 };
    close(transformPoint(mid, anchors), { x: 49.5, y: 49.5 });
  });

  it('traslación pura: ambas anclas corridas igual', () => {
    const anchors = {
      radiant: { x: DEFAULT_ANCHORS.radiant.x + 0.05, y: DEFAULT_ANCHORS.radiant.y - 0.03 },
      dire: { x: DEFAULT_ANCHORS.dire.x + 0.05, y: DEFAULT_ANCHORS.dire.y - 0.03 },
    };
    close(transformPoint({ x: 50, y: 50 }, anchors), { x: 55, y: 47 });
    close(transformPoint({ x: 37, y: 37 }, anchors), { x: 42, y: 34 });
  });

  it('escala uniforme: anclas en las esquinas agrandan desde el centro', () => {
    const anchors = { radiant: { x: 0.02, y: 0.98 }, dire: { x: 0.98, y: 0.02 } };
    // El centro queda cerca del centro (Ancients reales no simétricos).
    const c = transformPoint({ x: 50, y: 50 }, anchors);
    expect(Math.hypot(c.x - 50, c.y - 50)).toBeLessThan(3);
    close(transformPoint(CANONICAL_ANCIENTS.radiant, anchors), { x: 2, y: 98 });
    // Un punto a 10 del centro sobre la diagonal R-D va a 12 del centro.
    const pt = transformPoint({ x: 50 + 10 / Math.SQRT2, y: 50 - 10 / Math.SQRT2 }, anchors);
    expect(Math.hypot(pt.x - c.x, pt.y - c.y)).toBeGreaterThan(10);
  });

  it('rotación: girar el par de anclas gira el mapa alrededor del centro', () => {
    // Anclas R/D en horizontal: el eje R->D canónico (diagonal /) pasa a
    // horizontal, así que el centro queda fijo y R/D caen en las anclas.
    const anchors = { radiant: { x: 0.1, y: 0.5 }, dire: { x: 0.9, y: 0.5 } };
    close(transformPoint(CANONICAL_ANCIENTS.radiant, anchors), { x: 10, y: 50 });
    close(transformPoint(CANONICAL_ANCIENTS.dire, anchors), { x: 90, y: 50 });
    const c = transformPoint({ x: 50, y: 50 }, anchors);
    expect(Math.hypot(c.x - 50, c.y - 50)).toBeLessThan(3);
  });

  it('anclas casi juntas (degenerado) no colapsan los marcadores', () => {
    const anchors = { radiant: { x: 0.5, y: 0.5 }, dire: { x: 0.51, y: 0.49 } };
    close(transformPoint({ x: 37, y: 37 }, anchors), { x: 37, y: 37 });
  });

  it('clamp de anclas: fracciones dentro del cuadrado, defaults si falta', () => {
    const clamped = clampAnchors({
      radiant: { x: -1, y: 2 },
      dire: { x: Number.NaN, y: 0.5 },
    });
    expect(clamped.radiant).toEqual({ x: 0.02, y: 0.98 });
    expect(clamped.dire.x).toBe(DEFAULT_ANCHORS.dire.x);
    expect(clampAnchors(null)).toEqual(DEFAULT_ANCHORS);
    expect(clampAnchors(undefined)).toEqual(DEFAULT_ANCHORS);
  });

  it('Alt+flechas mueve solo el ancla elegida, con clamp', () => {
    const moved = nudgeAnchor(DEFAULT_ANCHORS, 'radiant', 'ArrowRight', false);
    expect(moved!.radiant.x).toBeCloseTo(DEFAULT_ANCHORS.radiant.x + 0.004, 9);
    expect(moved!.dire).toEqual(DEFAULT_ANCHORS.dire);
    const big = nudgeAnchor(DEFAULT_ANCHORS, 'dire', 'ArrowUp', true);
    expect(big!.dire.y).toBeCloseTo(DEFAULT_ANCHORS.dire.y - 0.02, 9);
    expect(nudgeAnchor(DEFAULT_ANCHORS, 'radiant', 'Enter', false)).toBeNull();
    const edge = nudgeAnchor(
      { radiant: { x: 0.02, y: 0.5 }, dire: DEFAULT_ANCHORS.dire },
      'radiant', 'ArrowLeft', true,
    );
    expect(edge!.radiant.x).toBe(0.02);
  });

  it('persistencia: ajustes viejos sin anclas cargan con defaults', () => {
    const old = parseMinimapSettings(JSON.stringify({ size: 300, opacity: 0.8 }));
    expect(old.anchors).toEqual(DEFAULT_ANCHORS);
    const saved = clampMinimapSettings({
      anchors: { radiant: { x: 0.05, y: 0.95 }, dire: { x: 0.95, y: 0.05 } },
    });
    expect(saved.anchors.radiant).toEqual({ x: 0.05, y: 0.95 });
    expect(minimapResetAnchorsPatch().anchors).toEqual(DEFAULT_ANCHORS);
    expect(isDefaultAnchors(saved.anchors)).toBe(false);
  });
});

describe('geometría real del mapa (mapdata.json)', () => {
  it('22 torres reales: 11 por facción, Radiant abajo-izquierda', () => {
    expect(CALIBRATION_TOWERS).toHaveLength(22);
    for (const faction of ['radiant', 'dire'] as const) {
      expect(CALIBRATION_TOWERS.filter((t) => t.faction === faction)).toHaveLength(11);
      for (const tier of [1, 2, 3] as const) {
        expect(CALIBRATION_TOWERS
          .filter((t) => t.faction === faction && t.tier === tier)).toHaveLength(3);
      }
    }
    // Simetría aproximada real: espejo Dire a menos de 8 puntos.
    for (const t of CALIBRATION_TOWERS.filter((x) => x.faction === 'radiant')) {
      const mirrorLane = t.lane === 'top' ? 'bot' : t.lane === 'bot' ? 'top' : t.lane;
      const mirrors = CALIBRATION_TOWERS.filter((x) =>
        x.faction === 'dire' && x.lane === mirrorLane && x.tier === t.tier);
      const m = rotate180(t.point);
      expect(mirrors.some((x) => Math.abs(x.point.x - m.x) < 8
        && Math.abs(x.point.y - m.y) < 8)).toBe(true);
    }
  });

  it('Ancients y Roshan reales en esquinas/pits opuestos', () => {
    expect(CANONICAL_ANCIENTS.radiant).toEqual({ x: 14.3, y: 82.3 });
    expect(CANONICAL_ANCIENTS.dire).toEqual({ x: 83.3, y: 19.8 });
    expect(CALIBRATION_ROSHAN_PITS[0].x).toBeLessThan(50);
    expect(CALIBRATION_ROSHAN_PITS[1].x).toBeGreaterThan(50);
    // Líneas: de Ancient a Ancient pasando por torres reales.
    for (const lane of CALIBRATION_LANES) {
      expect(lane[0]).toEqual(CANONICAL_ANCIENTS.radiant);
      expect(lane[lane.length - 1]).toEqual(CANONICAL_ANCIENTS.dire);
      expect(lane.length).toBe(8);
    }
  });
});
