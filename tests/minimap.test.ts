import { describe, expect, it } from 'vitest';
import { deriveDestination, laneAnchor, roleCoversTop } from '../src/domain/destination';
import {
  MINIMAP_1080P_SIZE, MINIMAP_TOOLBAR_HEIGHT, MINIMAP_TOOLBAR_MIN_WIDTH,
  clampMinimapSettings, minimap1080pPatch, minimapDefaultPosition, minimapHandlePatch,
  minimapLayout, minimapOpacityPatch, minimapPosition, minimapSizePatch,
  minimapSquarePosition, minimapToolbarPlacement, minimapWindowPosition,
  minimapWindowSize, parseMinimapSettings,
} from '../src/minimapSettings';
import {
  CANONICAL_ANCIENTS, CALIBRATION_BASES, CALIBRATION_ROSHAN_PITS,
  CALIBRATION_TOWERS, FOUNTAINS, rotate180, worldToMap,
} from '../src/domain/landmarks';
import { OBJECTIVE_POINTS } from '../src/domain/destination';
import { DEFAULT_ANCHORS } from '../src/domain/anchorTransform';
import { WARD_SPOTS } from '../src/domain/vision';

const monitor = { x: 0, y: 0, width: 1920, height: 1080 };

describe('destino de la voz', () => {
  it('pos4 a 5:30 va a la power rune de su lado, urgente', () => {
    const d = deriveDestination(330, 'radiant', 'pos4');
    expect(d.kind).toBe('power');
    expect(d.urgent).toBe(true);
    expect(d.inSeconds).toBe(30);
    expect(d.point).toEqual({ x: 40.1, y: 43.3 }); // offlane Radiant = top
    const dire = deriveDestination(330, 'dire', 'pos4');
    expect(dire.point).toEqual({ x: 57.1, y: 57.3 }); // offlane Dire = bottom
  });

  it('pos2 water rune y pos5 wisdom/bounty según reloj', () => {
    expect(deriveDestination(110, 'radiant', 'pos2').kind).toBe('water');
    const wisdom = deriveDestination(400, 'dire', 'pos5');
    expect(wisdom.kind).toBe('wisdom');
    expect(wisdom.point).toEqual({ x: 99.3, y: 56.9 });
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
    expect(s.size).toBe(560);
    expect(s.opacity).toBe(0.35);
    expect(clampMinimapSettings({ size: 10 }).size).toBe(160);
    expect(parseMinimapSettings('{oops').size).toBe(260); // defecto 1080p
    expect(parseMinimapSettings(null).visible).toBe(true);
  });

  it('calibración: la ventana crece solo para la barra, el cuadrado no se mueve', () => {
    const s = clampMinimapSettings({ size: 280, freePos: { x: 8, y: 792 } });
    expect(minimapWindowSize(s, false)).toEqual({ width: 280, height: 280 });
    expect(minimapWindowSize(s, true))
      .toEqual({ width: MINIMAP_TOOLBAR_MIN_WIDTH, height: 280 + MINIMAP_TOOLBAR_HEIGHT });
    const square = minimapPosition(monitor, s);
    expect(square).toEqual({ x: 8, y: 792 });
    // Entrar a calibrar: ventana hacia arriba, cuadrado en el mismo sitio.
    const edit = minimapLayout(monitor, square, s, true);
    expect(edit.placement).toBe('above');
    expect(edit.squareOffset).toEqual({ x: 0, y: MINIMAP_TOOLBAR_HEIGHT });
    expect(minimapWindowPosition(square, edit))
      .toEqual({ x: 8, y: 792 - MINIMAP_TOOLBAR_HEIGHT });
    expect(minimapSquarePosition(minimapWindowPosition(square, edit), edit))
      .toEqual(square);
    // Salir de calibrar: ventana = cuadrado, misma posición en pantalla.
    const normal = minimapLayout(monitor, square, s, false);
    expect(normal.squareOffset).toEqual({ x: 0, y: 0 });
    expect(minimapWindowPosition(square, normal)).toEqual(square);
  });

  it('barra abajo si el cuadrado está pegado arriba; cuadrado intacto', () => {
    const s = clampMinimapSettings({ size: 280, freePos: { x: 8, y: 4 } });
    expect(minimapToolbarPlacement(monitor, { x: 8, y: 4 }, s)).toBe('below');
    const edit = minimapLayout(monitor, { x: 8, y: 4 }, s, true);
    expect(edit.placement).toBe('below');
    expect(edit.squareOffset).toEqual({ x: 0, y: 0 });
    expect(minimapWindowPosition({ x: 8, y: 4 }, edit)).toEqual({ x: 8, y: 4 });
    // Con espacio arriba, la barra va arriba (caso minimapa abajo-izquierda).
    expect(minimapToolbarPlacement(monitor, { x: 8, y: 792 }, s)).toBe('above');
    expect(minimapToolbarPlacement(null, { x: 8, y: 4 }, s)).toBe('above');
  });

  it('cuadrado pequeño: barra mínima sin desplazar el cuadrado a la derecha', () => {
    const s = clampMinimapSettings({ size: 180, freePos: { x: 1700, y: 800 } });
    const edit = minimapLayout(monitor, { x: 1700, y: 800 }, s, true);
    expect(edit.windowSize.width).toBe(MINIMAP_TOOLBAR_MIN_WIDTH);
    // La ventana se corre a la izquierda; el cuadrado queda en su sitio
    // y la barra entra entera en pantalla.
    const win = minimapWindowPosition({ x: 1700, y: 800 }, edit);
    expect(win.x + edit.windowSize.width).toBeLessThanOrEqual(1920);
    expect(minimapSquarePosition(win, edit)).toEqual({ x: 1700, y: 800 });
  });

  it('tamaño con ancla inferior-izquierda y opacidad en pasos', () => {
    const s = clampMinimapSettings({ size: 280, freePos: { x: 8, y: 792 } });
    const bigger = minimapSizePatch(s, 300);
    expect(bigger.size).toBe(300);
    // Esquina inferior-izquierda fija: x igual, borde inferior igual.
    expect(bigger.freePos).toEqual({ x: 8, y: 772 });
    expect(bigger.freePos!.y + bigger.size!).toBe(792 + 280);
    const smaller = minimapSizePatch(s, 260);
    expect(smaller.freePos).toEqual({ x: 8, y: 812 });
    // Sin posición libre no se inventa una: el defecto ya ancla abajo.
    expect(minimapSizePatch(clampMinimapSettings({ size: 280 }), 300))
      .toEqual({ size: 300, height: 300 });
    // Clamp en los extremos.
    expect(minimapSizePatch(s, 9999).size).toBe(560);
    expect(minimapOpacityPatch(s, -1).opacity).toBe(0.9);
    expect(minimapOpacityPatch(clampMinimapSettings({ opacity: 1 }), 1).opacity).toBe(1);
    expect(minimapOpacityPatch(clampMinimapSettings({ opacity: 0.35 }), -1).opacity).toBe(0.35);
  });

  it('fantasmas de calibración: torres de ambas facciones, Ancients y Roshan', () => {
    expect(CALIBRATION_TOWERS).toHaveLength(22);
    for (const faction of ['radiant', 'dire'] as const) {
      for (const tier of [1, 2, 3] as const) {
        const towers = CALIBRATION_TOWERS
          .filter((t) => t.faction === faction && t.tier === tier);
        expect(towers).toHaveLength(3); // top, mid y bot
      }
    }
    for (const t of CALIBRATION_TOWERS) {
      expect(t.point.x).toBeGreaterThanOrEqual(0);
      expect(t.point.x).toBeLessThanOrEqual(100);
      expect(t.point.y).toBeGreaterThanOrEqual(0);
      expect(t.point.y).toBeLessThanOrEqual(100);
    }
    expect(CALIBRATION_BASES).toHaveLength(2);
    expect(CALIBRATION_ROSHAN_PITS).toHaveLength(2);
  });

  it('posición por defecto abajo-izquierda y libre con agarre siempre visible', () => {
    const s = clampMinimapSettings({ size: 260 });
    expect(minimapDefaultPosition(monitor, s)).toEqual({ x: 8, y: 1080 - 260 - 8 });
    expect(minimapPosition(monitor, s)).toEqual({ x: 8, y: 812 });
    const free = clampMinimapSettings({ size: 280, freePos: { x: 5000, y: -40 } });
    // Puede salir en parte por el borde, pero el agarre central queda dentro.
    expect(minimapPosition(monitor, free)).toEqual({ x: 1920 - 28 - 140, y: -40 });
    const kept = clampMinimapSettings({ size: 340, freePos: { x: 12, y: 700 } });
    expect(minimapPosition(monitor, kept)).toEqual({ x: 12, y: 700 });
  });

  it('preset 1080p: 260px abajo-izquierda con margen, anillos restablecidos', () => {
    const patch = minimap1080pPatch();
    expect(MINIMAP_1080P_SIZE).toBe(260);
    expect(patch.size).toBe(260);
    expect(patch.height).toBe(260);
    expect(patch.freePos).toEqual({ x: 8, y: 1080 - 260 - 8 });
    expect(patch.visible).toBe(true);
    expect(patch.anchors).toEqual(DEFAULT_ANCHORS);
    const applied = clampMinimapSettings({ size: 220, freePos: { x: 50, y: 50 }, ...patch });
    expect(minimapPosition(monitor, applied)).toEqual({ x: 8, y: 812 });
    // La barra de calibración cabe arriba sin mover el cuadrado.
    const edit = minimapLayout(monitor, { x: 8, y: 812 }, applied, true);
    expect(edit.placement).toBe('above');
    expect(minimapWindowPosition({ x: 8, y: 812 }, edit))
      .toEqual({ x: 8, y: 812 - MINIMAP_TOOLBAR_HEIGHT });
  });

  it('geometría consistente: Radiant abajo-izquierda, Dire arriba-derecha, sin flip Y', () => {
    expect(CANONICAL_ANCIENTS.radiant.x).toBeLessThan(50);
    expect(CANONICAL_ANCIENTS.radiant.y).toBeGreaterThan(50);
    expect(CANONICAL_ANCIENTS.dire.x).toBeGreaterThan(50);
    expect(CANONICAL_ANCIENTS.dire.y).toBeLessThan(50);
    // Coordenadas reales (mapdata.json, límites ±8288): fuentes en
    // esquinas opuestas y power runes junto al centro sobre el río.
    expect(worldToMap(-7456, -6938)).toEqual(FOUNTAINS.radiant);
    expect(FOUNTAINS.radiant.x).toBeLessThan(8);
    expect(FOUNTAINS.radiant.y).toBeGreaterThan(88);
    expect(FOUNTAINS.dire.x).toBeGreaterThan(90);
    expect(FOUNTAINS.dire.y).toBeLessThan(14);
    expect(OBJECTIVE_POINTS.powerTop).toEqual(worldToMap(-1640, 1112));
    expect(OBJECTIVE_POINTS.powerBottom).toEqual(worldToMap(1180, -1216));
    for (const pt of [OBJECTIVE_POINTS.powerTop, OBJECTIVE_POINTS.powerBottom]) {
      expect(Math.abs(pt.x - 50)).toBeLessThan(15);
      expect(Math.abs(pt.y - 50)).toBeLessThan(15);
    }
    // Torres Radiant en mitad inferior-izquierda, Dire en la opuesta
    // (salvo T1 de línea avanzada, que cruza el centro por diseño).
    for (const t of CALIBRATION_TOWERS.filter((x) => x.tier >= 2)) {
      if (t.faction === 'radiant') { expect(t.point.x).toBeLessThan(55); expect(t.point.y).toBeGreaterThan(45); }
      else { expect(t.point.x).toBeGreaterThan(45); expect(t.point.y).toBeLessThan(55); }
    }
    // Wisdom/Tormentor/Lotus reales en los bordes del mapa.
    expect(OBJECTIVE_POINTS.wisdomRadiant.x).toBeLessThan(5);
    expect(OBJECTIVE_POINTS.wisdomDire.x).toBeGreaterThan(95);
    expect(OBJECTIVE_POINTS.tormentorRadiant.y).toBeGreaterThan(80);
    expect(OBJECTIVE_POINTS.tormentorDire.y).toBeLessThan(20);
    // Anclas de línea simétricas por facción.
    for (const role of ['pos1', 'pos2', 'pos3', 'pos4', 'pos5'] as const) {
      expect(rotate180(laneAnchor('radiant', role))).toEqual(laneAnchor('dire', role));
    }
  });

  it('asas estilo Aura: estirar esquinas/bordes, borde opuesto fijo, no cuadrado', () => {
    const start = { freePos: { x: 0, y: 740 }, size: 340, height: 340 };
    // Esquina SE: crece ancho y alto, esquina NW fija.
    expect(minimapHandlePatch(start, 'se', 20, -10))
      .toEqual({ size: 360, height: 330, freePos: { x: 0, y: 740 } });
    // Borde W: se mueve x, borde E fijo.
    expect(minimapHandlePatch(start, 'w', 15, 99))
      .toEqual({ size: 325, height: 340, freePos: { x: 15, y: 740 } });
    // Esquina NW: se mueven x/y, esquina SE fija.
    const nw = minimapHandlePatch(start, 'nw', -10, 30);
    expect(nw).toEqual({ size: 350, height: 310, freePos: { x: -10, y: 770 } });
    expect(nw.freePos!.x + nw.size!).toBe(340);
    expect(nw.freePos!.y + nw.height!).toBe(1080);
    // Clamp: no baja del mínimo y el borde fijo manda.
    const clamped = minimapHandlePatch(start, 'w', 999, 0);
    expect(clamped.size).toBe(160);
    expect(clamped.freePos!.x + clamped.size!).toBe(340);
    // Rectángulo no cuadrado persiste y la ventana lo respeta.
    const rect = clampMinimapSettings({ size: 360, height: 300, freePos: { x: 0, y: 780 } });
    expect(minimapWindowSize(rect, false)).toEqual({ width: 360, height: 300 });
    expect(minimapPosition(monitor, rect)).toEqual({ x: 0, y: 780 });
    // Migración: ajustes viejos sin height cargan cuadrado.
    expect(parseMinimapSettings(JSON.stringify({ size: 300 })).height).toBe(300);
  });
});
