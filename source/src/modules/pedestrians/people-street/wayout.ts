import { flood, searching, type Field, type Job } from '../actors/grid.ts';
import type { Agent } from '../agent.ts';
import { wayOut } from '../bugpeds/spurs.ts';
import { roomAt } from '../footing/mend.ts';
import { sweep } from '../footing/sweep.ts';
import type { WEdge, WNode } from '../network.ts';
import type { Sim } from '../sim.ts';
import { cellKey, dist } from '../util.ts';

export interface Parked { v: { position: { x: number; z: number } }; x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; small: boolean }
export type ParkedNear = (x: number, z: number) => readonly Parked[];

export interface Landing { e: WEdge; dir: number; s: number; x: number; z: number; extra: number; on: boolean }

const BODY = 0.32, ROOM = 0.42;
const REACH = 22;

export function fills(c: Parked, x: number, z: number, y: number, r: number) {
  const ox = x - c.x, oz = z - c.z;
  if (Math.abs(ox) > c.hl + r || Math.abs(oz) > c.hl + r || Math.abs(y - c.y) > 2.5) return false;
  return Math.abs(ox * c.fx + oz * c.fz) < c.hl + r && Math.abs(oz * c.fx - ox * c.fz) < c.hw + r;
}

export function parkedAt(near: ParkedNear, x: number, z: number, y: number, r: number) {
  const list = near(x, z);
  for (let i = 0; i < list.length; i++) if (fills(list[i], x, z, y, r)) return list[i];
  return undefined;
}

export function sound(e: WEdge) {
  const c = e.corridor;
  if (!c || e.deck || e.passage || (e.through && !c.solid)) return false;
  return !c.closed && !c.cutOff && !c.shut && !(e.clipped && !c.spine);
}

const endOf = (e: WEdge, dir: number): WNode => (dir > 0 ? e.b : e.a);
const rawOf = (e: WEdge, dir: number, s: number) => (dir > 0 ? s : e.len - s);
const limitOf = (e: WEdge, dir: number) => (dir > 0 ? e.corridor!.to : e.len - e.corridor!.from);
const startOf = (e: WEdge, dir: number) => (dir > 0 ? e.corridor!.from : e.len - e.corridor!.to);

export function onwardFrom(sim: Sim, e: WEdge, dir: number, prefer?: WEdge | null): WEdge | null {
  const n = endOf(e, dir), m = endOf(e, -dir), hx = n.x - m.x, hz = n.z - m.z, { ensure } = sim.host();
  let best: WEdge | null = null, score = -Infinity;
  for (const c of n.edges) {
    if (c === e || c.deck) continue;
    ensure(c);
    if (!sound(c) || !sim.footing.joins(e, c, n)) continue;
    const o = c.a === n ? c.b : c.a, k = ((o.x - n.x) * hx + (o.z - n.z) * hz) / ((dist(o.x - n.x, o.z - n.z) * dist(hx, hz)) || 1) + (c === prefer ? 3 : 0) + (c.kind === 'crossing' && e.kind !== 'crossing' ? -2 : 0);
    if (k > score) { score = k; best = c; }
  }
  return best;
}

export function ground(sim: Sim, a: Agent, near: ParkedNear, road: number, ignore?: string): Field {
  const { x: x0, y, z: z0 } = a.position, o = sim.obs, lanes = sim.footing.lanes, f = sim.focus;
  const inside = !!o.buildingAt(x0, z0), body = { x: x0, y, z: z0 };
  const still: number[] = [];
  if (f.onFoot && dist(f.x - x0, f.z - z0) < 12) still.push(f.x, f.z);
  for (const b of sim.near(x0, z0, 8)) if (b !== a && (b.npc || b.state === 'sit' || b.state === 'down') && Math.abs(b.position.y - y) < 1.5) still.push(b.position.x, b.position.z);
  const blocked = (x: number, z: number, r: number) => {
    if (o.hits(x, z, r, ignore) || o.inWater(x, z) || (!inside && o.buildingAt(x, z))) return true;
    if (parkedAt(near, x, z, y, ROOM)) return true;
    for (let i = 0; i < still.length; i += 2) if ((still[i] - x) ** 2 + (still[i + 1] - z) ** 2 < 0.64) return true;
    return false;
  };
  const close = (x: number, z: number) => (x - x0) ** 2 + (z - z0) ** 2 < 0.8;
  return {
    cost: (x, z) => {
      if (close(x, z)) return o.hits(x, z, 0.2, ignore) || parkedAt(near, x, z, y, 0.25) ? 0 : 1.5;
      if (blocked(x, z, BODY)) return 0;
      return lanes.on(x, z) ? road : 1;
    },
    step: (x, z, u, v) => !o.crossesWall(x, z, u, v, ignore) && !o.rails.crosses(x, z, u, v, y),
    clear: (x, z, u, v) => {
      if (o.crossesWall(x, z, u, v, ignore) || o.rails.crosses(x, z, u, v, body.y)) return false;
      const len = dist(u - x, v - z), n = Math.ceil(len / 0.3), dry = road > 2 && !lanes.on(x, z) && !lanes.on(u, v);
      for (let i = 1; i <= n; i++) {
        const px = x + ((u - x) * i) / n, pz = z + ((v - z) * i) / n;
        if (close(px, pz)) continue;
        if (blocked(px, pz, 0.3) || (dry && lanes.on(px, pz))) return false;
      }
      return true;
    },
  };
}

function landings(sim: Sim, a: Agent, near: ParkedNear, aside: number, reach: number, least: number) {
  const { x, y, z } = a.position, out: Landing[] = [], { ensure, levels } = sim.host(), lanes = sim.footing.lanes, at = { x: 0, z: 0 };
  const layered = levels.near(x, z);
  const add = (e: WEdge, dir: number, s: number, extra: number, on: boolean) => {
    const raw = rawOf(e, dir, s);
    if (raw < e.corridor!.from || raw > e.corridor!.to) return;
    roomAt(e, raw, at);
    const d = dist(at.x - x, at.z - z);
    if (d < least || d > reach || parkedAt(near, at.x, at.z, y, ROOM + 0.3) || sim.obs.hits(at.x, at.z, 0.25)) return;
    if (e.kind !== 'crossing' && !e.corridor!.approach && lanes.on(at.x, at.z)) return;
    if (layered && Math.abs(levels.on(e, raw) - y) > 1.2) return;
    out.push({ e, dir, s, x: at.x, z: at.z, extra, on });
  };
  const along = (e: WEdge, dir: number, s: number, extra: number, on: boolean, prefer: WEdge | null) => {
    let left = reach + 4;
    for (let hop = 0; hop < 6 && left > 0; hop++) {
      const end = limitOf(e, dir);
      for (; s <= end && left > 0; s += 1.5, left -= 1.5) add(e, dir, s, extra, on);
      if (end < e.len - 0.1) return;
      const c = onwardFrom(sim, e, dir, hop ? null : prefer);
      if (!c || (c.kind === 'crossing' && e.kind !== 'crossing')) return;
      dir = c.a === endOf(e, dir) ? 1 : -1; e = c; s = Math.max(0, startOf(e, dir));
    }
  };
  const e = a.edge;
  if (e?.corridor && !e.deck) {
    const here = rawOf(e, a.dir, e.line.project(x, z));
    if (sound(e)) along(e, a.dir, here + 1.5, 0, true, a.next);
    if (aside < Infinity && sound(e)) along(e, -a.dir, e.len - here + 1.5, aside, false, null);
  }
  if (aside < Infinity) {
    let n = 0;
    for (const c of sim.net.edgesNear(x, z, reach)) {
      if (c === e || c.kind === 'crossing' || c.deck || c.passage) continue;
      const s0 = c.line.project(x, z), q = c.line.sample(s0);
      if (dist(q.x - x, q.z - z) > reach) continue;
      if (++n > 14) break;
      ensure(c);
      if (!sound(c)) continue;
      for (let r = Math.max(0, s0 - 9); r <= Math.min(c.len, s0 + 9); r += 1.5) {
        roomAt(c, r, at);
        const p = c.line.sample(r), dir = wayOut(sim.net, c, (at.x - x) * p.dx + (at.z - z) * p.dz >= 0 ? 1 : -1);
        add(c, dir, rawOf(c, dir, r), aside * 0.8, false);
      }
    }
  }
  return out;
}

export interface Ask { aside: number; reach?: number; least?: number; limit?: number; ignore?: string }
export type Found = { pts: number[]; to: Landing } | null;

export function* findWay(sim: Sim, a: Agent, near: ParkedNear, o: Ask): Job<Found> {
  const { x, z } = a.position, reach = o.reach ?? REACH, cell = 0.4;
  const list = landings(sim, a, near, o.aside, reach, o.least ?? 3);
  if (!list.length) return null;
  yield;
  const crossing = a.state === 'cross' || a.edge?.kind === 'crossing' || sim.footing.lanes.on(x, z);
  const field = ground(sim, a, near, crossing ? 1.3 : 8, o.ignore);
  if (list[0].on && (o.aside === Infinity || o.aside > 3)) {
    const to = list[list[1]?.on ? 1 : 0], pts = yield* searching(field, x, z, to.x, to.z, { cell, margin: 7, limit: 700, weight: 1.6 });
    if (pts && pts.length >= 4) return { pts: pts.slice(2), to };
  }
  if (o.aside === Infinity) return null;
  const grid = new Map<number, Landing[]>();
  for (const l of list) {
    const i = Math.floor(l.x), j = Math.floor(l.z);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
      const k = cellKey(i + u, j + v), c = grid.get(k);
      if (c) c.push(l); else grid.set(k, [l]);
    }
  }
  const hit = (u: number, v: number) => {
    const c = grid.get(cellKey(Math.floor(u), Math.floor(v)));
    if (!c) return null;
    let best: Landing | null = null;
    for (const l of c) if ((l.x - u) ** 2 + (l.z - v) ** 2 < 0.5 && (!best || l.extra < best.extra) && !sweep(sim.obs, u, v, l.x, l.z, 0.2, o.ignore)) best = l;
    return best && { v: best, extra: best.extra, x: best.x, z: best.z };
  };
  const got = yield* flood<Landing>(field, x, z, hit, { cell: 0.5, reach, limit: o.limit ?? 1400 });
  return got.pts ? { pts: got.pts.slice(2), to: got.v } : null;
}
