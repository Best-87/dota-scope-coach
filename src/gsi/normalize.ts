// Normalizador tolerante del payload GSI de Dota 2.
// Valve puede cambiar campos sin avisar: todo es opcional y nada explota.
export interface NormalizedState {
  clockSeconds: number | null;
  phase: string | null;
  daytime: boolean | null;
  roshanState: string | null;
  roshanStateEndSeconds: number | null;
  team: 'radiant' | 'dire' | 'spectator' | null;
  gold: number | null;
  heroName: string | null;
  heroLevel: number | null;
  health: number | null;
  maxHealth: number | null;
  mana: number | null;
  maxMana: number | null;
  alive: boolean | null;
  items: string[];
  observerWards: number | null;
  sentryWards: number | null;
  authToken: string | null;
}

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function normalizeGsi(payload: unknown): NormalizedState {
  const root = obj(payload);
  const map = obj(root.map);
  const player = obj(root.player);
  const hero = obj(root.hero);
  const itemsObj = obj(root.items);
  const auth = obj(root.auth);

  const items: string[] = [];
  let observerWards: number | null = null;
  let sentryWards: number | null = null;
  for (const slot of Object.values(itemsObj)) {
    const item = obj(slot);
    const name = str(item.name);
    if (!name || name === 'empty') continue;
    items.push(name);
    const charges = num(item.charges) ?? 1;
    if (name === 'item_ward_observer') observerWards = (observerWards ?? 0) + charges;
    if (name === 'item_ward_sentry') sentryWards = (sentryWards ?? 0) + charges;
    // Stack combinado observer+sentry: GSI puede reportar un solo nombre;
    // el conteo exacto se valida con payload real en la PC del usuario.
  }

  const teamRaw = str(player.team_name);
  return {
    clockSeconds: num(map.clock_time),
    phase: str(map.game_state),
    daytime: bool(map.daytime),
    roshanState: str(map.roshan_state),
    roshanStateEndSeconds: num(map.roshan_state_end_seconds),
    team: teamRaw === 'radiant' || teamRaw === 'dire' || teamRaw === 'spectator' ? teamRaw : null,
    gold: num(player.gold),
    heroName: str(hero.name),
    heroLevel: num(hero.level),
    health: num(hero.health),
    maxHealth: num(hero.max_health),
    mana: num(hero.mana),
    maxMana: num(hero.max_mana),
    alive: bool(hero.alive),
    items,
    observerWards,
    sentryWards,
    authToken: str(auth.token),
  };
}

export function tokenMatches(payload: unknown, expected: string): boolean {
  if (!expected) return false;
  return normalizeGsi(payload).authToken === expected;
}
