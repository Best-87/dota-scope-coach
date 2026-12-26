import { describe, expect, it } from 'vitest';
import { normalizeGsi } from '../src/gsi/normalize';
import {
  deriveLiveUpdate, isNewMatchClock, isTauriRuntime,
  prettyHero, prettyPhase, subscribeGsi,
} from '../src/gsi/live';
import fixture from './fixtures/gsi-playing.json';

describe('GSI en vivo', () => {
  it('deriva reloj y facción del payload', () => {
    const u = deriveLiveUpdate(normalizeGsi(fixture));
    expect(u.clockSeconds).toBe(315);
    expect(u.faction).toBe('radiant');
  });
  it('pregame con reloj negativo es seguro', () => {
    const u = deriveLiveUpdate(normalizeGsi({
      map: { clock_time: -75, game_state: 'DOTA_GAMERULES_STATE_PRE_GAME' },
      player: { team_name: 'dire' },
    }));
    expect(u.clockSeconds).toBe(-75);
    expect(u.faction).toBe('dire');
    expect(prettyPhase('DOTA_GAMERULES_STATE_PRE_GAME')).toContain('Pregame');
  });
  it('espectador o payload vacío no pisan la facción', () => {
    expect(deriveLiveUpdate(normalizeGsi({ player: { team_name: 'spectator' } })).faction).toBeNull();
    expect(deriveLiveUpdate(normalizeGsi(null)).clockSeconds).toBeNull();
  });
  it('detecta partida nueva por salto atrás del reloj', () => {
    expect(isNewMatchClock(1800, -60)).toBe(true);
    expect(isNewMatchClock(315, 316)).toBe(false);
    expect(isNewMatchClock(315, 300)).toBe(false); // pausa/ajuste menor
  });
  it('nombres legibles de héroe y fase', () => {
    expect(prettyHero('npc_dota_hero_lion')).toBe('Lion');
    expect(prettyHero('npc_dota_hero_dark_willow')).toBe('Dark Willow');
    expect(prettyHero(null)).toBeNull();
    expect(prettyPhase('DOTA_GAMERULES_STATE_GAME_IN_PROGRESS')).toBe('Partida en curso');
    expect(prettyPhase('OTRA_COSA')).toBe('OTRA_COSA');
  });
  it('fuera de Tauri subscribeGsi es no-op (preview intacto)', async () => {
    expect(isTauriRuntime({})).toBe(false);
    expect(isTauriRuntime({ __TAURI_INTERNALS__: {} })).toBe(true);
    const unlisten = await subscribeGsi(() => { throw new Error('no debe llamarse'); });
    expect(typeof unlisten).toBe('function');
    unlisten();
  });
});
