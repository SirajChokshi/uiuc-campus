
import { yawForward } from '../../../core/geo.ts';
import type { Load } from '../hero.ts';
import type { HeroExit } from '../hero-spec.ts';
import { soupFloor } from './walkin-cross-fit.ts';
import type { Wish } from './walkin-dh-steps-hook.ts';
import { REST_FLOORS } from './walkin-rest-authored.ts';

const BEHIND = [0.3, 0.6, 1.0, 1.5];
const OFF = 0.05;

const FLAT = `jimmy_johns:x0 talbot:entry_wright newmark:x2 ceeb:x0 mse:x0 mse:x3 engineering_hall:x_north loomis:x0
loomis:x1 newman:chalmers bif:x1 huff:x3 nugent:x0 nugent:x1 nugent:x3 nugent:x4 buell:x0 buell:x1 buell:x2
turner:x1 ihotel:x1 ihotel:x2 ihotel:x3 ihotel:x4 terminal:x0 terminal:x2 terminal:x4 pour_bros:x1
sc_alpha_epsilon_phi:front`;

export const FLOORS: Record<string, (number | null)[]> = {
  ...REST_FLOORS,
  ...Object.fromEntries(FLAT.split(/\s+/).filter(Boolean).map((k) => [`int_${k}`, [0, 0, 0, 0]])),
  'int_dcl:east': [null, 0, 0, 0],
  'int_newman:sixth': [null, null, 0, 0],
  'int_siebel_design:x2': [10, 10, 10, 10],
  'int_terminal:x1': [null, 0, 0, 0],
  'int_terminal:x5': [-1, -3, -7, -8],
  'int_sc_629_e_green_st:stair_door': [0, 0, 0, 2],
};

export function floorsBehind(x: Pick<HeroExit, 'at'>, solid: Pick<Load, 'v' | 'i'> & Partial<Pick<Load, 'boxes'>>): (number | null)[] {
  const [fx, fz] = yawForward(x.at.yaw), [ox, oz] = x.at.at, y = x.at.y, { v, i } = solid, R = 1.8;
  const near: number[] = [];
  for (let k = 0; k + 2 < i.length; k += 3) {
    const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
    if (Math.max(v[a], v[b], v[c]) < ox - R || Math.min(v[a], v[b], v[c]) > ox + R || Math.max(v[a + 2], v[b + 2], v[c + 2]) < oz - R || Math.min(v[a + 2], v[b + 2], v[c + 2]) > oz + R) continue;
    if (Math.max(v[a + 1], v[b + 1], v[c + 1]) < y - 1.3 || Math.min(v[a + 1], v[b + 1], v[c + 1]) > y + 1.3) continue;
    near.push(i[k], i[k + 1], i[k + 2]);
  }
  const I = Uint32Array.from(near);
  const boxes = (solid.boxes ?? []).filter((b) => Math.abs(b.c.x - ox) < R + b.s.x + b.s.z && Math.abs(b.c.z - oz) < R + b.s.x + b.s.z && Math.abs(b.c.y + b.s.y / 2 - y) < 1.2);
  return BEHIND.map((d) => {
    const px = ox - fx * d, pz = oz - fz * d;
    let h = soupFloor(v, I, px, pz, y + 1.2, 2.4);
    for (const b of boxes) {
      const c = Math.cos(b.yaw), n = Math.sin(b.yaw), dx = px - b.c.x, dz = pz - b.c.z, top = b.c.y + b.s.y / 2;
      if (Math.abs(dx * c - dz * n) <= b.s.x / 2 && Math.abs(dx * n + dz * c) <= b.s.z / 2 && (h === undefined || top > h)) h = top;
    }
    return h === undefined ? null : Math.round((h - y) * 100);
  });
}

export function remodelled(was: readonly (number | null)[], now: readonly (number | null)[]): boolean {
  let moved = 0, lost = 0;
  was.forEach((w, k) => {
    const n = now[k];
    if (w === null || n === null || n === undefined) { if ((w === null) !== (n === null || n === undefined)) lost++; }
    else if (Math.abs(w - n) > OFF * 100) moved += Math.abs(w - n) >= 10 ? 2 : 1;
  });
  return moved >= 2 || moved + lost >= 2;
}

const checked = new WeakMap<object, Map<string, boolean>>();
export function lapsedInside(id: string, x: HeroExit, load: object, solid: () => Pick<Load, 'v' | 'i' | 'boxes'>): boolean {
  const key = `${id}:${x.id}`, was = Object.hasOwn(FLOORS, key) ? FLOORS[key] : undefined;
  if (!was) return false;
  let m = checked.get(load);
  if (!m) checked.set(load, (m = new Map()));
  let r = m.get(key);
  if (r === undefined) { const s = solid(); r = !!s.i?.length && !!x.at && remodelled(was, floorsBehind(x, s)); m.set(key, r); }
  return r;
}

export interface Seen {
  by: string;
  sill?: number;
  solid: [number, number][];
}

export interface Stopgap { wish: Wish; seen: Seen }

export const STOPGAPS: Record<string, Stopgap> = {
  'int_sc_alpha_epsilon_phi:front': { wish: { side: 'out', inY: 5.64, outY: 5.49, landing: 0.6 }, seen: { by: 'generated', sill: 5.486, solid: [[0.6, 5.49]] } },
};

export const stopgap = (id: string, exit: string): Stopgap | undefined => { const k = `${id}:${exit}`; return Object.hasOwn(STOPGAPS, k) ? STOPGAPS[k] : undefined; };

const SAME = 0.08;

export function still(S: Seen, now: { by: string; sill?: number; solid?: (a: number) => number }): boolean {
  if (now.by !== S.by) return false;
  if (S.sill !== undefined && !(now.sill !== undefined && Math.abs(now.sill - S.sill) <= SAME)) return false;
  const f = now.solid;
  return !f || S.solid.every(([a, y]) => Math.abs(f(a) - y) <= SAME);
}

const SPANNING = new Set(['int_terminal:x0', 'int_nugent:x4', 'int_loomis:x1']);
export const spans = (id: string, exit: string) => SPANNING.has(`${id}:${exit}`);
