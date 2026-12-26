import { ROLES, type Role } from './timers';
import type { NormalizedState } from '../gsi/normalize';

/**
 * Detección automática de posición: GSI NO reporta la posición del jugador.
 * Inferimos una SUGERENCIA desde los roles típicos del héroe + señales
 * visibles en GSI (wards encima, items de support/core, botella, blink).
 * Nunca pisa una elección manual del usuario.
 */
export const HERO_ROLES: Record<string, Role[]> = {
  // Pos 1 típicos
  antimage: ['pos1'], faceless_void: ['pos1', 'pos3'], phantom_assassin: ['pos1'],
  spectre: ['pos1'], juggernaut: ['pos1'], lifestealer: ['pos1', 'pos3'],
  luna: ['pos1'], medusa: ['pos1'], morphling: ['pos1', 'pos2'], sven: ['pos1', 'pos3'],
  terrorblade: ['pos1'], ursa: ['pos1', 'pos3'], wraith_king: ['pos1', 'pos3'],
  alchemist: ['pos1', 'pos2', 'pos3'], naga_siren: ['pos1'], phantom_lancer: ['pos1'],
  riki: ['pos1', 'pos4'], slark: ['pos1'], troll_warlord: ['pos1'], gyrocopter: ['pos1', 'pos2'],
  monkey_king: ['pos1', 'pos2', 'pos3'], bloodseeker: ['pos1', 'pos2'], clinkz: ['pos1', 'pos2', 'pos4'],
  drow_ranger: ['pos1'], huskar: ['pos1', 'pos2'], meepo: ['pos1', 'pos2'],
  arc_warden: ['pos1', 'pos2'], lone_druid: ['pos1', 'pos3'], muerta: ['pos1', 'pos2', 'pos4'],
  // Pos 2 típicos
  storm_spirit: ['pos2'], ember_spirit: ['pos2', 'pos1'], void_spirit: ['pos2', 'pos3'],
  puck: ['pos2', 'pos3'], queenofpain: ['pos2'], invoker: ['pos2', 'pos4'],
  shadow_fiend: ['pos2', 'pos1'], lina: ['pos2', 'pos1', 'pos4'], zeus: ['pos2', 'pos4'],
  tinker: ['pos2'], sniper: ['pos2', 'pos1'], viper: ['pos2', 'pos3', 'pos1'],
  death_prophet: ['pos2', 'pos3'], leshrac: ['pos2', 'pos3', 'pos4'], pugna: ['pos2', 'pos3', 'pos4'],
  dragon_knight: ['pos2', 'pos3', 'pos1'], kunkka: ['pos2', 'pos3', 'pos4'],
  tiny: ['pos2', 'pos3', 'pos4'], windrunner: ['pos2', 'pos4', 'pos3'],
  templar_assassin: ['pos2', 'pos1'], necrolyte: ['pos2', 'pos3', 'pos1'],
  outworld_destroyer: ['pos2'], razor: ['pos2', 'pos1', 'pos3'], primal_beast: ['pos2', 'pos3'],
  // Pos 3 típicos
  axe: ['pos3'], bristleback: ['pos3', 'pos1'], centaur: ['pos3'], tidehunter: ['pos3'],
  mars: ['pos3'], legion_commander: ['pos3', 'pos1'], doom_bringer: ['pos3', 'pos1'],
  night_stalker: ['pos3', 'pos2'], dark_seer: ['pos3'], sand_king: ['pos3', 'pos4'],
  slardar: ['pos3', 'pos4'], underlord: ['pos3'], beastmaster: ['pos3'],
  brewmaster: ['pos3', 'pos2'], dawnbreaker: ['pos3', 'pos1', 'pos4'], magnataur: ['pos3', 'pos2', 'pos4'],
  pangolier: ['pos3', 'pos2', 'pos4'], timbersaw: ['pos3', 'pos2'], batrider: ['pos3', 'pos2', 'pos4'],
  spirit_breaker: ['pos3', 'pos4'], elder_titan: ['pos3', 'pos4', 'pos5'],
  // Pos 4 típicos
  earth_spirit: ['pos4'], earthshaker: ['pos4', 'pos3'], tusk: ['pos4', 'pos3'],
  mirana: ['pos4', 'pos2', 'pos1'], rubick: ['pos4'], lion: ['pos4', 'pos5'],
  shadow_shaman: ['pos4', 'pos5'], nyx_assassin: ['pos4', 'pos3'], bounty_hunter: ['pos4'],
  clockwerk: ['pos4', 'pos3'], hoodwink: ['pos4', 'pos2'], marci: ['pos4', 'pos3', 'pos1'],
  snapfire: ['pos4', 'pos5'], techies: ['pos4', 'pos5'], grimstroke: ['pos4', 'pos5'],
  dark_willow: ['pos4', 'pos5'], skywrath_mage: ['pos4', 'pos5', 'pos2'],
  venomancer: ['pos4', 'pos3', 'pos5'], keeper_of_the_light: ['pos4', 'pos5'],
  // Pos 5 típicos
  crystal_maiden: ['pos5', 'pos4'], lich: ['pos5'], witch_doctor: ['pos5', 'pos4'],
  dazzle: ['pos5', 'pos4'], oracle: ['pos5', 'pos4'], winter_wyvern: ['pos5', 'pos4'],
  warlock: ['pos5', 'pos4'], ogre_magi: ['pos5', 'pos4', 'pos3'], treant: ['pos5', 'pos4', 'pos3'],
  disruptor: ['pos5', 'pos4'], jakiro: ['pos5', 'pos4'], ancient_apparition: ['pos5', 'pos4'],
  bane: ['pos5', 'pos4'], shadow_demon: ['pos5', 'pos4'], vengefulspirit: ['pos5', 'pos4'],
  abaddon: ['pos5', 'pos3', 'pos4'], io: ['pos5', 'pos4'], chen: ['pos5', 'pos4'],
  enchantress: ['pos5', 'pos4', 'pos3'], omniknight: ['pos5', 'pos3', 'pos4'],
  ringmaster: ['pos5', 'pos4'], undying: ['pos5', 'pos4', 'pos3'],
};

const SUPPORT_ITEMS = ['item_glimmer_cape', 'item_force_staff', 'item_mekansm', 'item_guardian_greaves',
  'item_arcane_boots', 'item_tranquil_boots', 'item_aether_lens', 'item_ward_dispenser',
  'item_smoke_of_deceit', 'item_dust', 'item_pavise', 'item_solar_crest', 'item_holy_locket'];
const CORE_ITEMS = ['item_bfury', 'item_manta', 'item_butterfly', 'item_daedalus', 'item_satanic',
  'item_abyssal_blade', 'item_radiance', 'item_mjollnir', 'item_desolator', 'item_skadi',
  'item_monkey_king_bar', 'item_nullifier', 'item_silver_edge'];

export interface RoleInference {
  role: Role;
  confidence: 'alta' | 'media' | 'baja';
  reasons: string[];
  alternatives: Role[];
}

export function heroKey(heroName: string | null): string | null {
  if (!heroName) return null;
  return heroName.replace(/^npc_dota_hero_/, '');
}

export function inferRole(state: Pick<NormalizedState, 'heroName' | 'items' | 'observerWards' | 'sentryWards' | 'gold' | 'heroLevel'>): RoleInference | null {
  const key = heroKey(state.heroName);
  const scores = new Map<Role, number>(ROLES.map((r) => [r, 0]));
  const reasons: string[] = [];
  const bump = (r: Role, n: number) => scores.set(r, (scores.get(r) ?? 0) + n);

  const typical = key ? HERO_ROLES[key] : undefined;
  if (typical) {
    typical.forEach((r, i) => bump(r, [6, 3.5, 2, 1][i] ?? 0.5));
    reasons.push(`roles típicos del héroe: ${typical.map((r) => r.replace('pos', 'Pos ')).join(', ')}`);
  }

  const items = state.items ?? [];
  const wards = (state.observerWards ?? 0) + (state.sentryWards ?? 0);
  if (wards > 0) { bump('pos5', 3); bump('pos4', 2.5); reasons.push(`lleva ${wards} ward(s) encima`); }
  const supportItems = items.filter((i) => SUPPORT_ITEMS.includes(i));
  if (supportItems.length) { bump('pos5', 2.5); bump('pos4', 2); reasons.push('items de support'); }
  const coreItems = items.filter((i) => CORE_ITEMS.includes(i));
  if (coreItems.length) { bump('pos1', 3); bump('pos2', 1.5); reasons.push('items de core'); }
  if (items.includes('item_bottle')) { bump('pos2', 3); reasons.push('botella (mid)'); }
  if (items.includes('item_blink')) { bump('pos3', 1.5); bump('pos4', 1.5); reasons.push('blink de iniciación'); }
  if (items.includes('item_hand_of_midas')) { bump('pos1', 1.5); bump('pos3', 1); }

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked[0] || ranked[0][1] <= 0) return null;
  const [role, top] = ranked[0];
  const margin = top - (ranked[1]?.[1] ?? 0);
  const confidence = top >= 6 && margin >= 2.5 ? 'alta' : margin >= 1.2 ? 'media' : 'baja';
  return {
    role, confidence, reasons,
    alternatives: ranked.slice(1, 3).filter(([, s]) => s > 0).map(([r]) => r),
  };
}

const storageKey = (hero: string) => `dotascope-coach:role:${hero}`;

export function rememberedRole(heroName: string | null): Role | null {
  const key = heroKey(heroName);
  if (!key || typeof localStorage === 'undefined') return null;
  try {
    const v = localStorage.getItem(storageKey(key));
    return ROLES.includes(v as Role) ? (v as Role) : null;
  } catch { return null; }
}

export function rememberRole(heroName: string | null, role: Role): void {
  const key = heroKey(heroName);
  if (!key || typeof localStorage === 'undefined') return;
  try { localStorage.setItem(storageKey(key), role); } catch { /* sin storage */ }
}
