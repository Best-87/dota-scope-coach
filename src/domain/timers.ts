// Motor de timers determinista. Todos los timings del parche viven aquí
// (config versionada) y se validarán contra el parche vigente en custom.
export const PATCH_TIMINGS = {
  patch: '7.42a (a validar)',
  bounty: { first: 0, every: 240 },
  water: { times: [120, 240] },
  power: { first: 360, every: 120 },
  lotus: { first: 180, every: 180 },
  wisdom: { first: 420, every: 420 },
  tormentor: { first: 900, respawn: 600 },
  dayNight: { every: 300 },
  stackSecond: 53,
  observerWardDuration: 360,
  sentryWardDuration: 420,
} as const;

export type Role = 'pos1' | 'pos2' | 'pos3' | 'pos4' | 'pos5';
export const ROLES: Role[] = ['pos1', 'pos2', 'pos3', 'pos4', 'pos5'];
export const ROLE_LABELS: Record<Role, string> = {
  pos1: 'Pos 1 · Carry', pos2: 'Pos 2 · Mid', pos3: 'Pos 3 · Offlane',
  pos4: 'Pos 4 · Soft support', pos5: 'Pos 5 · Hard support',
};
export const isSupport = (r: Role) => r === 'pos4' || r === 'pos5';
export type Faction = 'radiant' | 'dire';
export type EventKind =
  | 'bounty' | 'water' | 'power' | 'lotus' | 'wisdom'
  | 'tormentor' | 'daynight' | 'stack';

export interface GameEvent {
  id: string;
  kind: EventKind;
  label: string;
  icon: string;
  at: number;        // segundo de partida
  inSeconds: number; // cuenta atrás desde `now`
}

export function formatClock(totalSeconds: number): string {
  const sign = totalSeconds < 0 ? '-' : '';
  const s = Math.abs(Math.floor(totalSeconds));
  return `${sign}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Próxima ocurrencia >= now de una serie first + k*every (k >= 0). */
export function nextPeriodic(now: number, first: number, every: number): number {
  if (now <= first) return first;
  const k = Math.ceil((now - first) / every - 1e-9);
  return first + k * every;
}

export function isNight(now: number): boolean {
  if (now < 0) return false;
  return Math.floor(now / PATCH_TIMINGS.dayNight.every) % 2 === 1;
}

export interface TimerOptions {
  tormentorKilledAt?: number | null;
  includeStack?: boolean;
}

export function nextEvents(now: number, opts: TimerOptions = {}): GameEvent[] {
  const t = PATCH_TIMINGS;
  const events: GameEvent[] = [];
  const push = (kind: EventKind, label: string, icon: string, at: number) =>
    events.push({ id: `${kind}@${at}`, kind, label, icon, at, inSeconds: Math.max(0, at - now) });

  push('bounty', 'Bounty runes', '◆', nextPeriodic(now, t.bounty.first, t.bounty.every));

  const water = t.water.times.find((w) => w >= now - 1e-9);
  if (water !== undefined) push('water', 'Water rune', '💧', water);

  push('power', 'Power rune', '⚡', nextPeriodic(now, t.power.first, t.power.every));
  push('lotus', 'Lotus pool', '🌸', nextPeriodic(now, t.lotus.first, t.lotus.every));
  push('wisdom', 'Shrine of Wisdom', '📖', nextPeriodic(now, t.wisdom.first, t.wisdom.every));

  if (opts.tormentorKilledAt != null) {
    push('tormentor', 'Tormentor vuelve', '👹', opts.tormentorKilledAt + t.tormentor.respawn);
  } else if (now < t.tormentor.first) {
    push('tormentor', 'Tormentor aparece', '👹', t.tormentor.first);
  } else {
    push('tormentor', 'Tormentor disponible', '👹', now);
  }

  const boundary = nextPeriodic(now, t.dayNight.every, t.dayNight.every);
  push('daynight', isNight(boundary) ? 'Llega la noche' : 'Amanece', isNight(boundary) ? '🌙' : '☀️', boundary);

  if (opts.includeStack !== false && now >= 60) {
    const base = Math.floor(now / 60) * 60 + t.stackSecond;
    push('stack', 'Stack / pull (prepara)', '🌲', base >= now - 1e-9 ? base : base + 60);
  }

  return events.sort((a, b) => a.at - b.at || a.kind.localeCompare(b.kind));
}

export function nextEventOfKind(now: number, kind: EventKind, opts: TimerOptions = {}): GameEvent | undefined {
  return nextEvents(now, opts).find((e) => e.kind === kind);
}
