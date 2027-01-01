import { refuse } from '../../../core/peaceful-vehicles.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Sim } from '../sim.ts';
import { liveClear, wayClear } from './walls.ts';

export interface P { x: number; y: number; z: number }
export interface Box { v?: object; x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; speed?: number; joint?: number }
export type Open = (ax: number, az: number, bx: number, bz: number) => boolean;
interface Edge {
  through?: boolean; clipped?: boolean; deck?: unknown; hw?: number; corridor?: { solid?: boolean };
  line?: { project(x: number, z: number): number; sample(s: number, o?: { x: number; z: number; dx: number; dz: number }): { x: number; z: number } };
}
interface Ground { walled?(a: P, b: P): boolean; blocked?(x: number, y: number, z: number, ignore?: string): boolean; groundY?(x: number, z: number, near?: number): number }
type Live = (sim: Sim, x: number, y: number, z: number, tx: number, tz: number, skin?: number) => boolean;

const R = 0.3, TIGHT = 0.08, WIDE = 0.25, CELL = 0.3, MOST = 900;
const live: Live = liveClear;
const on = { x: 0, z: 0, dx: 0, dz: 0 };

export const bent = (v: object | undefined) => {
  const c = v as Vehicle | undefined;
  return !!c?.trailer && c.driver === 'ai' && Math.abs(c.trailer.bend) > 0.03;
};

export function outline(c: Box): Box[] {
  if (!bent(c.v)) return [c];
  const v = c.v as Vehicle, t = v.trailer!, hw = (v.size?.x || 1.9) / 2, hl = (v.size?.z || 4.5) / 2;
  const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), j = t.joint.z, fl = (hl + j) / 2, rl = (hl - j) / 2;
  const rx = -Math.sin(v.yaw + t.bend), rz = -Math.cos(v.yaw + t.bend), speed = c.speed ?? v.speed;
  return [
    { v, x: v.position.x + fx * (hl - fl), y: v.position.y, z: v.position.z + fz * (hl - fl), fx, fz, hw, hl: fl, speed, joint: -1 },
    { v, x: v.position.x - fx * j - rx * rl, y: v.position.y, z: v.position.z - fz * j - rz * rl, fx: rx, fz: rz, hw, hl: rl, speed, joint: 1 },
  ];
}

export function holds(c: Box, x: number, y: number, z: number, r = R) {
  const ox = x - c.x, oz = z - c.z;
  return Math.abs(ox) < c.hl + c.hw + 1 && Math.abs(oz) < c.hl + c.hw + 1 && Math.abs(y - c.y) <= 2.5
    && Math.abs(ox * c.fx + oz * c.fz) < c.hl + r && Math.abs(oz * c.fx - ox * c.fz) < c.hw + r;
}
export const held = (l: readonly Box[], x: number, y: number, z: number, r = R) => l.some((c) => holds(c, x, y, z, r));

export function outdoors(sim: Sim, p: P, edge?: Edge | null, ignore?: string, more?: Open): (skin?: number) => Open {
  const o = sim.obs, w = sim.host().world as Ground, { x, y, z } = p;
  const home = o.buildingAt(x, z), wet = o.inWater(x, z), tight = o.hits(x, z, WIDE, ignore);
  const line = edge?.line, wide = Math.max(0.6, edge?.hw ?? 0) + 0.3, carried = !!edge && !!(edge.through || edge.deck);
  const passage = !!edge?.through && !edge.corridor?.solid, solid = !!w.blocked?.(x, y, z, ignore);
  const along = (u: number, v: number) => {
    if (!line) return false;
    line.sample(line.project(u, v), on);
    return Math.hypot(on.x - u, on.z - v) <= wide;
  };
  const ground = (u: number, v: number) => {
    const b = o.buildingAt(u, v);
    if (b && b !== home && !(carried && along(u, v))) return false;
    return wet || !o.inWater(u, v) || (carried && along(u, v));
  };
  const floor = (u: number, v: number) => o.lift(u, v, w.groundY!(u, v, y));
  const from = { x, y, z };
  return (skin = WIDE) => (ax, az, bx, bz) => {
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-4) return true;
    if (!live(sim, ax, y, az, bx, bz, skin) || (more && !more(ax, az, bx, bz))) return false;
    from.x = ax; from.z = az;
    const pad = Math.min(skin, 0.2) / l;
    if (o.rails.bars(from, bx, bz, Math.min(skin, 0.2)) || w.walled?.(from, { x: bx + (bx - ax) * pad, y, z: bz + (bz - az) * pad }) || !ground(bx, bz)) return false;
    if (w.groundY && Math.abs(floor(bx, bz) - floor(ax, az)) > (edge?.deck ? 1.4 : 0.8)) return false;
    const mapped = passage && along(ax, az) && along(bx, bz) && (!!o.buildingAt(ax, az) || !!o.buildingAt(bx, bz));
    const loose = mapped || (!!edge?.clipped && along(bx, bz) && !o.hits(bx, bz, WIDE, ignore, true));
    if (!loose && !ignore && !wayClear(sim, from, bx, bz)) return false;
    if (!mapped && o.crossesWall(ax, az, bx, bz, ignore)) return false;
    if (!loose && o.hits(bx, bz, skin, ignore)) return false;
    const n = Math.ceil(l / 0.2);
    let free = !solid || !w.blocked?.(ax, y, az, ignore);
    if (!free && w.blocked?.(ax + ((bx - ax) / l) * 0.4, y, az + ((bz - az) / l) * 0.4, ignore)) return false;
    for (let i = 1; i <= n; i++) {
      const px = ax + ((bx - ax) * i) / n, pz = az + ((bz - az) * i) / n;
      if (!ground(px, pz) || (!tight && !loose && o.hits(px, pz, skin, ignore))) return false;
      const hit = !!w.blocked?.(px, y, pz, ignore);
      if (hit && free) return false;
      if (!hit) free = true;
    }
    return true;
  };
}

export const indoors = (sim: Sim, p: P, clear: Open) => (skin = WIDE): Open => (ax, az, bx, bz) =>
  live(sim, ax, p.y, az, bx, bz, skin) && clear(ax, az, bx, bz);

interface Exit { x: number; z: number; cost: number }

function exits(c: Box, p: P, r: number, more: boolean): Exit[] {
  const ox = p.x - c.x, oz = p.z - c.z, lf = ox * c.fx + oz * c.fz, lr = oz * c.fx - ox * c.fz;
  const L = c.hl + r, W = c.hw + r, sf = lf < 0 ? -1 : 1, sr = lr < 0 ? -1 : 1;
  const ahead = (c.speed ?? 0) > 2 ? 1 : (c.speed ?? 0) < -2 ? -1 : 0, out: Exit[] = [];
  const add = (f: number, s: number, end: number) => {
    if (end && end === c.joint) return;
    out.push({ x: c.x + c.fx * f - c.fz * s, z: c.z + c.fz * f + c.fx * s, cost: Math.hypot(f - lf, s - lr) + (end && end === ahead ? 100 : 0) });
  };
  const f0 = Math.max(-L, Math.min(L, lf)), s0 = Math.max(-W, Math.min(W, lr));
  if (!more) {
    add(f0, sr * W, 0); add(sf * L, s0, sf); add(f0, -sr * W, 0); add(-sf * L, s0, -sf);
    if (L - Math.abs(lf) <= W - Math.abs(lr) && sf !== c.joint) out[1].cost = -1;
    else out[0].cost = -1;
  } else {
    const n = Math.ceil(L * 2 / 0.4), m = Math.ceil(W * 2 / 0.4);
    for (let i = 0; i <= n; i++) { add(-L + (2 * L * i) / n, W, 0); add(-L + (2 * L * i) / n, -W, 0); }
    for (let i = 1; i < m; i++) { add(L, -W + (2 * W * i) / m, 1); add(-L, -W + (2 * W * i) / m, -1); }
  }
  return out.sort((a, b) => a.cost - b.cost);
}

function search(c: Box, p: P, open: Open, free: (x: number, z: number) => boolean): Exit | null {
  const seen = new Set([0]), queue = [0, 0], key = (i: number, j: number) => i * 1000 + j;
  for (let k = 0; k < queue.length && k < MOST * 2; k += 2) {
    const i = queue[k], j = queue[k + 1];
    const x = p.x + (c.fx * i - c.fz * j) * CELL, z = p.z + (c.fz * i + c.fx * j) * CELL;
    for (let d = 0; d < 4; d++) {
      const a = i + (d === 2 ? 1 : d === 3 ? -1 : 0), b = j + (d === 0 ? 1 : d === 1 ? -1 : 0), q = key(a, b);
      if (seen.has(q)) continue;
      const tx = p.x + (c.fx * a - c.fz * b) * CELL, tz = p.z + (c.fz * a + c.fx * b) * CELL;
      if (!open(x, z, tx, tz)) continue;
      if (free(tx, tz)) return { x: tx, z: tz, cost: 0 };
      seen.add(q);
      queue.push(a, b);
    }
  }
  return null;
}

export function pushOut(p: P, own: readonly Box[], others: () => readonly Box[], ways: () => (skin?: number) => Open): boolean {
  let c: Box | undefined;
  for (const b of own) if (holds(b, p.x, p.y, p.z, R - 1e-3)) { c = b; break; }
  if (!c) return true;
  const rest = others(), way = ways();
  for (const r of [R, TIGHT]) {
    const open = way(r === R ? WIDE : TIGHT), free = (x: number, z: number) => !held(own, x, p.y, z, r - 1e-3) && !held(rest, x, p.y, z, r - 0.05);
    for (const more of [false, true]) {
      const list = exits(c, p, r, more);
      if (own.length > 1) for (const b of own) if (b !== c) list.push(...exits(b, p, r, more));
      if (own.length > 1 && more) list.sort((a, b) => a.cost - b.cost);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!free(e.x, e.z) || !open(p.x, p.z, e.x, e.z)) continue;
        if (i || more || r !== R) refuse('push-wall');
        p.x = e.x; p.z = e.z;
        return true;
      }
      if (!more && !held(own, p.x, p.y, p.z, 0) && !held(rest, p.x, p.y, p.z, 0)) return true;
    }
    if (r === R) {
      const e = search(c, p, open, free);
      if (e) { refuse('push-wall'); p.x = e.x; p.z = e.z; return true; }
    }
  }
  const e = search(c, p, way(TIGHT), (x, z) => !held(own, x, p.y, z, TIGHT - 1e-3) && !held(rest, x, p.y, z, TIGHT - 0.05));
  refuse('push-wall');
  if (!e) return false;
  p.x = e.x; p.z = e.z;
  return true;
}
