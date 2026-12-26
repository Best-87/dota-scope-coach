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
    // El centro del mapa va al punto medio de las anclas.
    close(transformPoint({ x: 50, y: 50 }, anchors), { x: 49.5, y: 49.5 });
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
    // Distancia entre anclas 96*sqrt(2) vs canónica 80*sqrt(2): escala 1.2.
    close(transformPoint({ x: 50, y: 50 }, anchors), { x: 50, y: 50 });
    close(transformPoint(CANONICAL_ANCIENTS.radiant, anchors), { x: 2, y: 98 });
    // Un punto a 10 del centro sobre la diagonal R-D va a 12 del centro.
    const pt = transformPoint({ x: 50 + 10 / Math.SQRT2, y: 50 - 10 / Math.SQRT2 }, anchors);
    expect(Math.hypot(pt.x - 50, pt.y - 50)).toBeCloseTo(12, 6);
  });

  it('rotación: girar el par de anclas gira el mapa alrededor del centro', () => {
    // Anclas R/D en horizontal: el eje R->D canónico (diagonal /) pasa a
    // horizontal, así que el centro queda fijo y R/D caen en las anclas.
    const anchors = { radiant: { x: 0.1, y: 0.5 }, dire: { x: 0.9, y: 0.5 } };
    close(transformPoint(CANONICAL_ANCIENTS.radiant, anchors), { x: 10, y: 50 });
    close(transformPoint(CANONICAL_ANCIENTS.dire, anchors), { x: 90, y: 50 });
    close(transformPoint({ x: 50, y: 50 }, anchors), { x: 50, y: 50 });
    // La esquina top-left canónica (perpendicular al eje R-D) rota con él:
    // queda a la misma distancia del centro que antes.
    const corner = transformPoint({ x: 10, y: 10 }, anchors);
    expect(Math.hypot(corner.x - 50, corner.y - 50))
      .toBeCloseTo(Math.hypot(40, 40) * (80 / (80 * Math.SQRT2)), 6);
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

describe('geometría canónica simétrica', () => {
  it('cada torre Radiant tiene su espejo Dire rotado 180°', () => {
    expect(CALIBRATION_TOWERS).toHaveLength(22);
    for (const t of CALIBRATION_TOWERS.filter((x) => x.faction === 'radiant')) {
      const mirrorLane = t.lane === 'top' ? 'bot' : t.lane === 'bot' ? 'top' : t.lane;
      const mirror = CALIBRATION_TOWERS.find((x) =>
        x.faction === 'dire' && x.lane === mirrorLane && x.tier === t.tier
        && x.point.x === rotate180(t.point).x
        && x.point.y === rotate180(t.point).y);
      expect(mirror, `${t.lane} tier ${t.tier}`).toBeTruthy();
    }
    for (const faction of ['radiant', 'dire'] as const) {
      for (const tier of [1, 2, 3] as const) {
        expect(CALIBRATION_TOWERS
          .filter((t) => t.faction === faction && t.tier === tier)).toHaveLength(3);
      }
    }
  });

  it('Ancients, Roshan y líneas son simétricos bajo rotación 180°', () => {
    expect(rotate180(CANONICAL_ANCIENTS.radiant)).toEqual(CANONICAL_ANCIENTS.dire);
    expect(rotate180(CALIBRATION_ROSHAN_PITS[0])).toEqual(CALIBRATION_ROSHAN_PITS[1]);
    // La línea top rotada es la bot (en orden inverso) y la mid se mapea a sí misma.
    const topRotated = CALIBRATION_LANES[0].map(rotate180).reverse();
    expect(topRotated).toEqual(CALIBRATION_LANES[1]);
    const midRotated = CALIBRATION_LANES[2].map(rotate180).reverse();
    expect(midRotated).toEqual(CALIBRATION_LANES[2]);
  });
});
