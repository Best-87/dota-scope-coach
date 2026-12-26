// Cableado GSI en vivo: escucha el evento que emite el backend Tauri
// (listener local 127.0.0.1:3001) y deriva el estado que consume la UI.
// En navegador/preview (sin Tauri) no hace nada: el simulador sigue intacto.
import { normalizeGsi, type NormalizedState } from './normalize';
import type { Faction } from '../domain/timers';

export const GSI_EVENT = 'gsi-payload';
/** Token fijo de la prueba guiada Fase 0. Fase 1: token generado por instalación. */
export const GSI_TEST_TOKEN = 'TOKEN_DE_PRUEBA';
export const GSI_PORT = 3001;

export function isTauriRuntime(
  win: unknown = typeof window !== 'undefined' ? window : undefined,
): boolean {
  return !!win && typeof win === 'object' && '__TAURI_INTERNALS__' in (win as object);
}

/**
 * Suscribe al evento GSI de Tauri. Devuelve una función para desuscribir.
 * Fuera de Tauri (preview HTML, navegador) resuelve a un no-op.
 */
export async function subscribeGsi(
  handler: (state: NormalizedState) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const unlisten = await listen<unknown>(GSI_EVENT, (event) => {
      handler(normalizeGsi(event.payload));
    });
    return unlisten;
  } catch {
    // Sin runtime Tauri usable: la UI queda en simulador / esperando.
    return () => {};
  }
}

export interface LiveUpdate {
  /** Reloj de partida; puede ser negativo en pregame (cuenta atrás). */
  clockSeconds: number | null;
  faction: Faction | null;
}

export function deriveLiveUpdate(state: NormalizedState): LiveUpdate {
  const clock =
    state.clockSeconds == null
      ? null
      : Math.max(-300, Math.min(state.clockSeconds, 6 * 3600));
  return {
    clockSeconds: clock,
    faction: state.team === 'radiant' || state.team === 'dire' ? state.team : null,
  };
}

/** ¿El reloj saltó hacia atrás como en una partida nueva? Reiniciar avisos. */
export function isNewMatchClock(prevClock: number, nextClock: number): boolean {
  return nextClock < prevClock - 30;
}

export function prettyHero(heroName: string | null): string | null {
  if (!heroName) return null;
  const clean = heroName.replace(/^npc_dota_hero_/, '').replace(/_/g, ' ');
  return clean ? clean.replace(/\b\w/g, (c) => c.toUpperCase()) : null;
}

const PHASES: Record<string, string> = {
  DOTA_GAMERULES_STATE_INIT: 'Inicializando',
  DOTA_GAMERULES_STATE_WAIT_FOR_PLAYERS_TO_LOAD: 'Esperando jugadores',
  DOTA_GAMERULES_STATE_HERO_SELECTION: 'Selección de héroes',
  DOTA_GAMERULES_STATE_STRATEGY_TIME: 'Estrategia',
  DOTA_GAMERULES_STATE_TEAM_SHOWCASE: 'Presentación',
  DOTA_GAMERULES_STATE_WAIT_FOR_MAP_TO_LOAD: 'Cargando mapa',
  DOTA_GAMERULES_STATE_PRE_GAME: 'Pregame (cuenta atrás)',
  DOTA_GAMERULES_STATE_SCENARIO_SETUP: 'Preparando escenario',
  DOTA_GAMERULES_STATE_GAME_IN_PROGRESS: 'Partida en curso',
  DOTA_GAMERULES_STATE_POST_GAME: 'Fin de partida',
  DOTA_GAMERULES_STATE_DISCONNECT: 'Desconectado',
};

export function prettyPhase(phase: string | null): string | null {
  if (!phase) return null;
  return PHASES[phase] ?? phase;
}
