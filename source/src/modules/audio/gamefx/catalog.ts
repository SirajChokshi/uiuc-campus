import type { SoundDef } from '../catalog.ts';
import { clamp } from '../dsp.ts';
import { SOUNDS } from '../library.ts';

const BUNDLES = {
  core: { takes: 3, always: true }, foot: { takes: 4, always: false }, board: { takes: 4, always: false },
  fight: { takes: 3, always: false }, police: { takes: 2, always: false }, play: { takes: 2, always: false },
};
export type Bundle = keyof typeof BUNDLES;
export const bundleOf = (v: unknown): Bundle | null => (typeof v === 'string' && Object.hasOwn(BUNDLES, v) ? (v as Bundle) : null);
export const orderOf = (b: Bundle) => Object.keys(BUNDLES).indexOf(b);
export const keeps = (b: Bundle) => BUNDLES[b];

const GROUPS = new Set(['Interface', 'Money', 'Doors and objects', 'Movement', 'Foley', 'Combat', 'Police', 'Sports and crowds']);
const ELSEWHERE = new Set(['pay', 'buy', 'grunt', 'gasp', 'scream', 'heartbeat', 'police_radio', 'cheer', 'ooh', 'chatter']);
const ALSO = new Set(['objective', 'checkpoint', 'collect', 'tip_paid', 'tip_great', 'siren']);

const BOARD: Record<string, [number, string, number?]> = {
  board_roll: [0.042, 'Skateboard wheels rolling over pavement'],
  board_roll_rough: [0.046, 'Skateboard wheels chattering over pavers'],
  board_grind: [0.055, 'Trucks grinding along a ledge'],
  board_grind_metal: [0.05, 'Trucks grinding along a metal rail'],
  board_slide: [0.04, 'Wheels sliding sideways over pavement'],
  board_joint: [0.05, 'One truck knocking over a joint in the pavement', 0.025],
  board_pop: [0.11, 'Tail of the deck popping off the ground', 0.08],
  board_land: [0.13, 'Four wheels slapping down', 0.08],
  board_catch: [0.065, 'Shoes catching the deck in the air', 0.05],
  board_flip: [0.035, 'Deck spinning through the air', 0.1],
  board_lock: [0.085, 'Trucks locking onto a ledge', 0.1],
  board_lock_metal: [0.085, 'Trucks clacking onto a metal rail', 0.1],
  board_tap: [0.06, 'Deck knocking lightly', 0.06],
  board_down: [0.07, 'Setting the board down', 0.2],
  board_lift: [0.055, 'Picking the board up', 0.2],
  board_bump: [0.075, 'Deck striking something', 0.1],
  board_wobble: [0.06, 'Trucks rattling as balance goes', 0.3],
  board_bail: [0.1, 'Board clattering away in a wipeout', 0.5],
};
export const BOARD_SOUNDS = new Map<string, SoundDef>(Object.entries(BOARD).map(([name, [level, desc, gap]]) => [name, {
  name, desc, level, group: 'Assets', dur: 0.5, make: () => {}, bus: 'sfx', vars: 1, range: 5, rate: 24000,
  jitter: gap === undefined ? 0 : 0.04, gap: gap ?? 0, loop: gap === undefined ? 'exact' : undefined,
}]));

export function target(name: unknown, kind?: Bundle): SoundDef | undefined {
  if (kind === 'board') return typeof name === 'string' ? BOARD_SOUNDS.get(name) : undefined;
  const d = typeof name === 'string' ? SOUNDS.get(name) : undefined;
  return d && (ALSO.has(d.name) || (GROUPS.has(d.group) && !ELSEWHERE.has(d.name))) ? d : undefined;
}

export const steadied = (pitch: number) => clamp(1 + (pitch - 1) * 0.4, 0.88, 1.12);
