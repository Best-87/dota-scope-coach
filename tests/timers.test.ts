import { describe, expect, it } from 'vitest';
import { formatClock, isNight, nextEventOfKind, nextEvents, nextPeriodic } from '../src/domain/timers';

describe('timers', () => {
  it('formatea reloj', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(315)).toBe('5:15');
    expect(formatClock(905)).toBe('15:05');
  });
  it('periódicos', () => {
    expect(nextPeriodic(0, 360, 120)).toBe(360);
    expect(nextPeriodic(360, 360, 120)).toBe(360);
    expect(nextPeriodic(361, 360, 120)).toBe(480);
    expect(nextPeriodic(100, 0, 240)).toBe(240);
  });
  it('a las 5:15 la power rune es en 45s y la bounty a las 8:00', () => {
    expect(nextEventOfKind(315, 'power')?.inSeconds).toBe(45);
    expect(nextEventOfKind(315, 'bounty')?.at).toBe(480);
    expect(nextEventOfKind(315, 'wisdom')?.at).toBe(420);
    expect(nextEventOfKind(315, 'lotus')?.at).toBe(360);
  });
  it('water solo 2:00 y 4:00', () => {
    expect(nextEventOfKind(60, 'water')?.at).toBe(120);
    expect(nextEventOfKind(200, 'water')?.at).toBe(240);
    expect(nextEventOfKind(300, 'water')).toBeUndefined();
  });
  it('tormentor 15:00, disponible después, respawn tras kill', () => {
    expect(nextEventOfKind(800, 'tormentor')?.at).toBe(900);
    expect(nextEventOfKind(1000, 'tormentor')?.label).toContain('disponible');
    expect(nextEventOfKind(1000, 'tormentor', { tormentorKilledAt: 950 })?.at).toBe(1550);
  });
  it('día/noche cada 5:00', () => {
    expect(isNight(100)).toBe(false);
    expect(isNight(350)).toBe(true);
    expect(nextEventOfKind(350, 'daynight')?.label).toBe('Amanece');
    expect(nextEventOfKind(100, 'daynight')?.label).toBe('Llega la noche');
  });
  it('stack cue en :53 y eventos ordenados', () => {
    expect(nextEventOfKind(315, 'stack')?.at).toBe(353);
    const evs = nextEvents(315);
    expect([...evs].sort((a, b) => a.at - b.at)).toEqual(evs);
  });
});
