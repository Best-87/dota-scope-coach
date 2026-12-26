import { describe, expect, it } from 'vitest';
import { alertsInWindow, estimateRisk, nextScheduledAlert } from '../src/domain/alerts';
import { recommendVision } from '../src/domain/vision';
import { normalizeGsi, tokenMatches } from '../src/gsi/normalize';
import fixture from './fixtures/gsi-playing.json';

describe('alertas pos 4', () => {
  it('escalona -45/-30/-10/0 antes de la runa de las 6:00', () => {
    const alerts = alertsInWindow(300, 365, 'pos4');
    expect(alerts.map((a) => a.at)).toEqual(expect.arrayContaining([315, 330, 350, 360]));
    expect(alerts.find((a) => a.at === 360)?.priority).toBe(5);
    expect(alerts.find((a) => a.at === 315)?.voice).toContain('rotación');
  });
  it('pos 5 no recibe rotación al medio, sí bounty', () => {
    const alerts = alertsInWindow(440, 490, 'pos5');
    expect(alerts.some((a) => a.kind === 'rotation')).toBe(false);
    expect(alerts.some((a) => a.id.startsWith('pos5-bounty'))).toBe(true);
  });
  it('wisdom avisa a -30s y tormentor a -45s', () => {
    expect(alertsInWindow(380, 395, 'pos4').some((a) => a.id === 'wisdom@420')).toBe(true);
    expect(alertsInWindow(845, 860, 'pos5').some((a) => a.id === 'tormentor@900')).toBe(true);
  });
  it('próxima alerta y riesgo', () => {
    expect(nextScheduledAlert(300, 'pos4')?.at).toBe(315);
    expect(estimateRisk(340, 'pos4').level).toBe('alto'); // noche + runa + rotación
    expect(estimateRisk(60, 'pos5').level).toBe('bajo');
  });
});

describe('visión support', () => {
  it('antes de power rune recomienda río según rol/facción', () => {
    const r4 = recommendVision(315, 'radiant', 'pos4');
    expect(r4.objective).toContain('Power rune');
    expect(r4.point).toEqual({ x: 40.1, y: 43.3 }); // lado top (offlane Radiant)
    const d4 = recommendVision(315, 'dire', 'pos4');
    expect(d4.point).toEqual({ x: 57.1, y: 57.3 }); // lado bottom (offlane Dire)
    const r5 = recommendVision(315, 'radiant', 'pos5');
    expect(r5.point).toEqual({ x: 57.1, y: 57.3 }); // safe lane Radiant = bottom
  });
  it('wisdom, tormentor, línea y defensa', () => {
    expect(recommendVision(390, 'radiant', 'pos4').objective).toContain('Wisdom');
    expect(recommendVision(855, 'dire', 'pos5').objective).toContain('Tormentor');
    expect(recommendVision(60, 'radiant', 'pos5').objective).toContain('Línea');
    expect(recommendVision(610, 'radiant', 'pos5').objective).toContain('Defensa');
  });
  it('siempre hay alternativa segura distinta', () => {
    const v = recommendVision(315, 'radiant', 'pos4');
    expect(v.alternativePoint).not.toEqual(v.point);
    expect(v.reason.length).toBeGreaterThan(10);
  });
});

describe('GSI normalizer', () => {
  it('normaliza fixture de partida', () => {
    const s = normalizeGsi(fixture);
    expect(s.clockSeconds).toBe(315);
    expect(s.team).toBe('radiant');
    expect(s.heroName).toBe('npc_dota_hero_lion');
    expect(s.heroLevel).toBe(5);
    expect(s.gold).toBe(640);
    expect(s.observerWards).toBe(2);
    expect(s.sentryWards).toBe(1);
    expect(s.roshanState).toBe('alive');
  });
  it('tolera payloads vacíos o raros', () => {
    expect(normalizeGsi(null).clockSeconds).toBeNull();
    expect(normalizeGsi({ map: { clock_time: 'x' }, items: [] }).items).toEqual([]);
    expect(normalizeGsi(undefined).team).toBeNull();
  });
  it('token', () => {
    expect(tokenMatches(fixture, 'TOKEN_DE_PRUEBA')).toBe(true);
    expect(tokenMatches(fixture, 'otro')).toBe(false);
    expect(tokenMatches(fixture, '')).toBe(false);
  });
});
