import type { Ctx } from '../../../core/types.ts';
import type { DamageOpts, Vehicle, VehiclesService } from '../api.ts';
import { clamp } from './core.ts';

export const STAGES = [0.8, 0.55, 0.3] as const;
export function stageOf(integrity: number) {
  if (integrity <= 1e-6) return 4;
  let s = 0;
  while (s < STAGES.length && integrity <= STAGES[s]) s++;
  return s;
}

const BANDS: readonly (readonly [number, number])[] = [[100, 74], [66, 52], [42, 32], [20, 12]];
const EDGES = [1, ...STAGES, 0];
const SPENT = 10;
const PLAYER_SPENT = 28;

export function shown(start: number, integrity: number, player = false) {
  const i = clamp(integrity), s = Math.min(3, stageOf(i)), [hi, lo] = BANDS[s];
  let h = i <= 1e-6 ? SPENT : hi + (lo - hi) * ((EDGES[s] - i) / (EDGES[s] - EDGES[s + 1]));
  const end = player ? PLAYER_SPENT : SPENT;
  h = (h - SPENT) / (100 - SPENT);
  const floor = Math.min(start, end);
  return Math.min(start, floor + (start - floor) * h);
}

const PACE = [1, 0.92, 0.82, 0.7, 0.6], PLAYER_PACE = [1, 0.97, 0.92, 0.86, 0.8];
export function paceOf(integrity: number, player = false) {
  const t = player ? PLAYER_PACE : PACE, i = clamp(integrity), s = stageOf(i);
  if (s === 0) return 1;
  if (s === 4) return t[4];
  return t[s] + (t[s + 1] - t[s]) * 0.4 * ((EDGES[s] - i) / (EDGES[s] - EDGES[s + 1]));
}


interface Inside {
  life?: { lives?: { get?(v: Vehicle): { rules?: DamageOpts | null } | undefined } };
  view?: { dents?: { of?(v: Vehicle): Marks } };
}
interface Marks { zones?: ArrayLike<number>; follow?(health: number, worn?: boolean): void; hit?(x: number, z: number, nx: number, nz: number, spread: number, amount: number, w: number, l: number): void }

function rulesOn(S: VehiclesService, v: Vehicle): DamageOpts | null | undefined {
  const lives = (S as unknown as Inside).life?.lives;
  return typeof lives?.get === 'function' ? lives.get(v)?.rules ?? null : undefined;
}

interface Guard { was: DamageOpts | null; mine: DamageOpts | null; users: Map<object, DamageOpts> }
const guards = new WeakMap<Vehicle, Guard>();

function apply(S: VehiclesService, v: Vehicle, g: Guard) {
  const now = rulesOn(S, v) ?? null;
  if (now !== g.mine) g.was = now;
  if (!g.users.size) { S.setDamageRules?.(v, g.was); guards.delete(v); return; }
  let scale = g.was?.scale ?? 1, floor = g.was?.floor ?? 0;
  for (const r of g.users.values()) { scale = Math.min(scale, (g.was?.scale ?? 1) * (r.scale ?? 1)); floor = Math.max(floor, r.floor ?? 0); }
  S.setDamageRules?.(v, { ...g.was, scale, floor });
  g.mine = rulesOn(S, v) ?? null;
}

export function shield(S: VehiclesService, v: Vehicle, user: object, r: DamageOpts | null) {
  if (!S.setDamageRules || rulesOn(S, v) === undefined) return;
  let g = guards.get(v);
  if (!g) { if (!r) return; const was = rulesOn(S, v) ?? null; guards.set(v, (g = { was, mine: was, users: new Map() })); }
  if (r) {
    const had = g.users.get(user);
    if (had && had.scale === r.scale && had.floor === r.floor && (rulesOn(S, v) ?? null) === g.mine) return;
    g.users.set(user, r);
  } else g.users.delete(user);
  apply(S, v, g);
}

export const heldAt = (S: VehiclesService, v: Vehicle, start: number) => {
  const r = guards.has(v) ? guards.get(v)!.was : rulesOn(S, v);
  return r?.scale === 0 ? start : Math.min(start, r?.floor ?? 0);
};


export type Pane = 'front' | 'rear' | 'left' | 'right';
export interface Mark { x: number; z: number; nx: number; nz: number }

export function markOf(along: number, across: number, lengthwise: number): Mark {
  if (lengthwise > 0.7) return { x: clamp(across, -0.8, 0.8), z: along < 0 ? 1 : -1, nx: 0, nz: along < 0 ? 1 : -1 };
  const s = across < 0 ? -1 : 1;
  return { x: s, z: clamp(-along, -0.85, 0.85), nx: s, nz: 0 };
}

export const paneNear = (m: Mark): Pane => (m.nz ? (m.nz > 0 ? 'rear' : 'front') : m.nx < 0 ? 'left' : 'right');

const DEPTH = [0.3, 0.55, 0.72, 0.9, 1];

const zoneOf = (m: Mark) => (m.nz ? (m.nz < 0 ? 0 : 2) + (m.x < 0 ? 0 : 1) : (m.nx < 0 ? 4 : 6) + (m.z < 0 ? 0 : 1));

export function wear(ctx: Ctx, v: Vehicle, h: number, m: Mark | null, stage: number) {
  if (!(v.health > h) && !m) return;
  const d = m && v.kind !== 'bike' && v.kind !== 'scooter' ? (ctx.services.vehicles as unknown as Inside).view?.dents?.of?.(v) : null;
  if (m && d && typeof d.follow === 'function' && typeof d.hit === 'function' && d.zones?.length === 8) {
    const lost = Math.max(0, v.health - h), w = v.size.x, l = v.size.z;
    d.follow(v.health, true);
    const had = d.zones[zoneOf(m)], want = Math.min(DEPTH[stage], Math.max(had + 0.1 + lost / 80, DEPTH[stage] * 0.8));
    if (want > had) d.hit(m.x * w / 2, m.z * l / 2, m.nx, m.nz, m.nz ? w * 0.25 : l * 0.18, Math.max(0.05, want - had * 0.35), w, l);
    if (lost > 0) d.follow(v.health - lost * 0.7);
  }
  if (v.health > h) v.health = h;
}
