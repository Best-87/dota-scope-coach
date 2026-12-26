import { describe, expect, it } from 'vitest';
import { alertsInWindow } from '../src/domain/alerts';
import { inferRole, HERO_ROLES } from '../src/domain/roles';
import { WARD_SPOTS, recommendVision, spotById } from '../src/domain/vision';
import { ROLES } from '../src/domain/timers';

describe('alertas por posición 1-5', () => {
  it('pos1: farm/bounty/lotus, sin rotación de runa', () => {
    const a = alertsInWindow(0, 900, 'pos1');
    expect(a.some((x) => x.id.startsWith('pos1-bounty'))).toBe(true);
    expect(a.some((x) => x.id.startsWith('pos1-lotus'))).toBe(true);
    expect(a.some((x) => x.id.startsWith('pos4-'))).toBe(false);
  });
  it('pos2: water y power runes propias', () => {
    const a = alertsInWindow(0, 500, 'pos2');
    expect(a.some((x) => x.id === 'pos2-water@120')).toBe(true);
    expect(a.some((x) => x.id === 'pos2-rune@360' && x.priority === 5)).toBe(true);
  });
  it('pos3: cubre río, wisdom y tormentor prioritario', () => {
    const a = alertsInWindow(0, 960, 'pos3');
    expect(a.some((x) => x.id.startsWith('pos3-rune'))).toBe(true);
    expect(a.some((x) => x.id.startsWith('pos3-wisdom'))).toBe(true);
    expect(a.find((x) => x.id.startsWith('tormentor@'))?.priority).toBe(4);
  });
  it('cada posición tiene avisos en una partida', () => {
    for (const r of ROLES) expect(alertsInWindow(0, 1800, r).length).toBeGreaterThan(3);
  });
});

describe('detección automática de posición', () => {
  const base = { items: [] as string[], observerWards: null, sentryWards: null, gold: null, heroLevel: null };
  it('héroe típico pos5 con wards => pos5 confianza alta', () => {
    const r = inferRole({ ...base, heroName: 'npc_dota_hero_crystal_maiden', observerWards: 2, sentryWards: 1 });
    expect(r?.role).toBe('pos5');
    expect(r?.confidence).toBe('alta');
  });
  it('carry con item core => pos1', () => {
    const r = inferRole({ ...base, heroName: 'npc_dota_hero_antimage', items: ['item_bfury'] });
    expect(r?.role).toBe('pos1');
  });
  it('mid con botella => pos2', () => {
    const r = inferRole({ ...base, heroName: 'npc_dota_hero_storm_spirit', items: ['item_bottle'] });
    expect(r?.role).toBe('pos2');
  });
  it('héroe desconocido sin señales => null (no inventa)', () => {
    expect(inferRole({ ...base, heroName: 'npc_dota_hero_desconocido' })).toBeNull();
    expect(inferRole({ ...base, heroName: null })).toBeNull();
  });
  it('catálogo de héroes amplio y válido', () => {
    expect(Object.keys(HERO_ROLES).length).toBeGreaterThan(70);
    for (const roles of Object.values(HERO_ROLES)) {
      expect(roles.length).toBeGreaterThan(0);
      roles.forEach((r) => expect(ROLES).toContain(r));
    }
  });
});

describe('mapa y catálogo de spots', () => {
  it('24-40 spots únicos, ambos lados, campos completos', () => {
    expect(WARD_SPOTS.length).toBeGreaterThanOrEqual(24);
    expect(new Set(WARD_SPOTS.map((s) => s.id)).size).toBe(WARD_SPOTS.length);
    expect(WARD_SPOTS.some((s) => s.side === 'radiant')).toBe(true);
    expect(WARD_SPOTS.some((s) => s.side === 'dire')).toBe(true);
    for (const s of WARD_SPOTS) {
      expect(s.point.x).toBeGreaterThanOrEqual(0); expect(s.point.x).toBeLessThanOrEqual(100);
      expect(s.point.y).toBeGreaterThanOrEqual(0); expect(s.point.y).toBeLessThanOrEqual(100);
      expect(s.reason.length).toBeGreaterThan(10);
      expect(s.tags.length).toBeGreaterThan(0);
    }
    for (const tag of ['river', 'wisdom', 'tormentor', 'roshan', 'lane', 'jungle', 'defense', 'offense'] as const) {
      expect(WARD_SPOTS.some((s) => s.tags.includes(tag))).toBe(true);
    }
  });
  it('recomendación automática por rol/facción/objetivo', () => {
    expect(recommendVision(315, 'radiant', 'pos4').spot.id).toBe('river-top');
    expect(recommendVision(315, 'dire', 'pos4').spot.id).toBe('river-bottom');
    expect(recommendVision(315, 'radiant', 'pos5').spot.id).toBe('river-bottom');
    expect(recommendVision(315, 'radiant', 'pos2').spot.id).toBe('river-top');
    expect(recommendVision(390, 'radiant', 'pos4').spot.id).toBe('wisdom-radiant');
    expect(recommendVision(855, 'dire', 'pos5').spot.id).toBe('tormentor-dire');
    expect(recommendVision(60, 'radiant', 'pos1').spot.id).toBe('lane-radiant-safe');
    expect(recommendVision(60, 'radiant', 'pos3').spot.id).toBe('lane-radiant-off');
    expect(recommendVision(60, 'dire', 'pos2').spot.id).toBe('mid-dire');
    expect(recommendVision(610, 'radiant', 'pos5').objective).toContain('Defensa');
    expect(recommendVision(1250, 'radiant', 'pos4').objective).toContain('Roshan');
  });
  it('alternativa segura distinta y no más riesgosa que el spot principal en río', () => {
    const v = recommendVision(315, 'radiant', 'pos4');
    expect(v.alternative.id).not.toBe(v.spot.id);
    expect(v.alternative.risk).toBeLessThanOrEqual(v.spot.risk);
    expect(spotById(v.spot.id)).toBe(v.spot);
  });
});
