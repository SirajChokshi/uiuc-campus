import type { Building, Entrance } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import type { InteriorsEntrance } from '../../interiors/api.ts';
import { LOWEST } from '../levels.ts';
import type { Sim, World } from '../sim.ts';
import { clamp, type Sample } from '../util.ts';
import type { Job } from './grid.ts';
import type { Router } from './router.ts';

export interface Sight {
  sees(x: number, y: number, z: number): boolean;
}

export interface Cover { x: number; y: number; z: number; door?: Doorway }
export interface Doorway { fx: number; fz: number;   x: number; z: number; sound: string }

const soundOf = (b: Building, e: Entrance) =>
  e.treatment === 'revolving' || (e.door === 'glass' && /^(commercial|library|hospital|medical|dining)/.test(b.kind ?? '')) ? 'door_auto'
    : e.door === 'metal' || /^(academic|dorm|religious|library)/.test(b.kind ?? '') ? 'door_heavy' : 'door_open';
const enterable = (b: Building) => !/^(canopy|utility|parking|greenhouse)$/.test(b.kind ?? '');
const usable = (e: InteriorsEntrance | undefined) => !!e?.at && e.door !== 'overhead' && e.doorY === undefined;
const doorway = (b: Building, e: Entrance): Doorway => ({ fx: -Math.sin(e.yaw ?? 0), fz: -Math.cos(e.yaw ?? 0), x: e.at[0], z: e.at[1], sound: soundOf(b, e) });

export function doorNear(sc: Scene, x: number, z: number, reach = 4): Doorway | null {
  let best: Doorway | null = null, least = reach;
  for (const b of sc.buildings(x, z, reach + 2)) {
    if (!enterable(b)) continue;
    for (const e of sc.world.entrances(b) ?? b.entrances ?? []) {
      if (!usable(e)) continue;
      const fx = -Math.sin(e.yaw ?? 0), fz = -Math.cos(e.yaw ?? 0), ox = x - e.at[0], oz = z - e.at[1];
      const out = ox * fx + oz * fz, side = Math.abs(oz * fx - ox * fz);
      if (out > -0.5 && out < least && side < Math.max(1.2, (e.width ?? 1.5) / 2)) { least = out; best = doorway(b, e); }
    }
  }
  return best;
}

export interface Scene {
  sim: Sim; world: World; router: Router;
  sees(x: number, y: number, z: number): boolean;
  buildings(x: number, z: number, r: number): Iterable<Building>;
  taken(x: number, z: number, r: number): boolean;
}

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

export function shielded(sim: Sim, ax: number, az: number, bx: number, bz: number) {
  const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 1.5);
  let deep = 0;
  for (let i = 1; i < n - 1; i++) {
    const t = i / n;
    if (sim.obs.buildingAt(ax + (bx - ax) * t, az + (bz - az) * t)) { if (++deep >= 3) return true; }
  }
  return false;
}

export function coneSight(sim: Sim, reach: number): Sight {
  return {
    sees(x, _y, z) {
      const f = sim.focus, dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz);
      if (d > reach) return false;
      return (d < 1 || (dx * f.fx + dz * f.fz) / d > 0.5) && !shielded(sim, f.x, f.z, x, z);
    },
  };
}

const ground = (sc: Scene, x: number, z: number, y: number) => sc.sim.obs.lift(x, z, sc.world.groundY(x, z, y));

function* around(sc: Scene, at: V3, rings: number[], spin: number) {
  const net = sc.sim.net, seen = new Set<number>();
  for (const r of rings) for (let i = 0; i < 14; i++) {
    const a = spin + (i / 14) * Math.PI * 2 + r, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r;
    const h = net.nearest(x, z, r * 0.4 + 4, (e) => e.kind !== 'crossing' && !e.bridge && !e.through);
    let px = x, pz = z;
    if (h) {
      const s = clamp(h.s, Math.min(1, h.edge.len / 2), Math.max(h.edge.len - 1, h.edge.len / 2)), m = h.edge.line.sample(s, q);
      px = m.x; pz = m.z;
    } else if (net.edges.length || net.roadAt(x, z)) continue;
    const key = Math.round(px / 3) * 65536 + Math.round(pz / 3);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!sc.router.free(px, pz, 0.35) || sc.taken(px, pz, 1.2)) continue;
    const y = ground(sc, px, pz, at.y);
    if (Math.abs(y - at.y) > 3 + r * 0.08) continue;
    yield { x: px, y, z: pz };
  }
}

function doorsteps(sc: Scene, at: V3, reach: number) {
  const out: (Cover & { door: Doorway; d: number })[] = [];
  for (const b of sc.buildings(at.x, at.z, reach)) {
    if (!enterable(b)) continue;
    const list = sc.world.entrances(b) ?? b.entrances ?? [];
    const near = list.filter((e) => usable(e) && Math.abs(e.at[0] - at.x) < reach && Math.abs(e.at[1] - at.z) < reach)
      .sort((u, v) => Math.hypot(u.at[0] - at.x, u.at[1] - at.z) - Math.hypot(v.at[0] - at.x, v.at[1] - at.z)).slice(0, 2);
    for (const e of near) {
      const fx = -Math.sin(e.yaw ?? 0), fz = -Math.cos(e.yaw ?? 0);
      for (let k = 0.6; k < 4; k += 0.4) {
        const x = e.at[0] + fx * k, z = e.at[1] + fz * k;
        if (!sc.router.free(x, z, 0.32)) continue;
        const y = ground(sc, x, z, Math.abs(b.baseY - at.y) < 6 ? at.y : LOWEST), d = Math.hypot(x - at.x, z - at.z);
        if (d < reach && Math.abs(y - at.y) < 3 && !sc.sim.net.roadAt(x, z, 0.5, false) && !sc.taken(x, z, 1)) out.push({ x, y, z, door: doorway(b, e), d });
        break;
      }
    }
  }
  return out.sort((u, v) => u.d - v.d);
}

const open = (sc: Scene, a: { x: number; z: number }, b: { x: number; z: number }) => !sc.sim.obs.crossesWall(a.x, a.z, b.x, b.z);

function safe(sc: Scene, c: V3, m: number) {
  if (sc.sees(c.x, c.y, c.z)) return false;
  for (const [ox, oz] of [[m, 0], [-m, 0], [0, m], [0, -m]]) if (sc.sees(c.x + ox, c.y, c.z + oz)) return false;
  return true;
}

export function entrance(sc: Scene, at: V3, spin: number): Cover | null {
  const f = sc.sim.focus;
  let best: Cover | null = null, score = Infinity;
  for (const c of around(sc, at, [10, 14, 19, 25, 32], spin)) {
    const d = Math.hypot(c.x - at.x, c.z - at.z), df = Math.hypot(c.x - f.x, c.z - f.z);
    if (d < 5 || df < 9 || d > score) continue;
    if (!safe(sc, c, 1.5)) continue;
    const straight = open(sc, c, at);
    const s = d + (straight ? 0 : 14) + sc.router.roadway(c.x, c.z, at.x, at.z) * 1.5;
    if (s < score) { score = s; best = c; }
  }
  if (best) return best;
  let n = 0;
  for (const c of doorsteps(sc, at, 35)) {
    if (n++ > 4) break;
    const df = Math.hypot(c.x - f.x, c.z - f.z);
    if (df < 14 || c.d < 4) continue;
    const s = c.d + (open(sc, c, at) ? 0 : 14) + (df < 20 ? 10 : 0);
    if (s < score) { score = s; best = c; }
  }
  return best;
}

export function* exits(sc: Scene, at: V3, spin: number): Job<Cover[]> {
  const f = sc.sim.focus, d0 = Math.hypot(at.x - f.x, at.z - f.z) || 1, ux = (at.x - f.x) / d0, uz = (at.z - f.z) / d0;
  const out: { c: Cover; s: number }[] = [];
  const onward = (c: V3, d: number) => ((c.x - at.x) * ux + (c.z - at.z) * uz) / (d || 1);
  let k0 = 0;
  for (const c of around(sc, at, [14, 22, 32, 45], spin)) {
    if ((++k0 & 3) === 0) yield;
    const d = Math.hypot(c.x - at.x, c.z - at.z), df = Math.hypot(c.x - f.x, c.z - f.z), k = onward(c, d);
    if (d < 8 || df < 16 || k < -0.5 || !safe(sc, c, 1.5)) continue;
    out.push({ c, s: d + (1 - k) * 14 + (open(sc, c, at) ? 0 : 10) + sc.router.roadway(c.x, c.z, at.x, at.z) * 1.5 });
  }
  let n = 0;
  yield;
  for (const c of doorsteps(sc, at, 45)) {
    const df = Math.hypot(c.x - f.x, c.z - f.z), k = onward(c, c.d);
    if (c.d < 8 || df < 12 || k < -0.3) continue;
    if (n++ > 4) break;
    out.push({ c, s: c.d + 10 + (1 - k) * 14 + (open(sc, c, at) ? 0 : 12) + (df < 20 ? 12 : 0) + 4 });
  }
  out.sort((u, v) => u.s - v.s);
  const far: { c: Cover; s: number }[] = [];
  for (const r of [70, 50]) for (const t of [0, 0.5, -0.5, 1, -1]) {
    const cs = Math.cos(t), sn = Math.sin(t), x = at.x + (ux * cs - uz * sn) * r, z = at.z + (ux * sn + uz * cs) * r;
    const h = sc.sim.net.nearest(x, z, 25, (e) => e.kind !== 'crossing'), spot = h ? { x: h.x, z: h.z } : sc.router.stand(x, z, 12);
    if (!spot) continue;
    far.push({ c: { x: spot.x, y: ground(sc, spot.x, spot.z, at.y), z: spot.z }, s: Math.abs(t) * 30 + sc.router.roadway(at.x, at.z, spot.x, spot.z) * 2 + (open(sc, at, spot) ? 0 : 15) });
  }
  far.sort((u, v) => u.s - v.s);
  const picks: Cover[] = [];
  for (const o of out) if (picks.length < 3 && !picks.some((c) => Math.hypot(c.x - o.c.x, c.z - o.c.z) < 8)) picks.push(o.c);
  return [...picks, ...far.slice(0, 2).map((o) => o.c)];
}
