
import type { Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import type { Bench } from '../gen/exitseat.ts';
import { segDist } from '../geom.ts';
import type { Door, Exit, Plan, Wall } from '../plan.ts';

export interface Hold { room: string; at: XZ; w: number; doors: Entrance[];   fresh?: boolean;   out?: Entrance }
export interface Held {
  side: Map<string, string>;
  open: Set<string>;
  holds: Hold[];
  apart: boolean;
}

const held = new WeakMap<InteriorFloor, Held>();
const pinned = new WeakMap<Door, Entrance[]>();
export const heldOn = (f: InteriorFloor) => held.get(f);
export const hold = (f: InteriorFloor, h: Held | undefined) => { if (h) held.set(f, h); else held.delete(f); };
export const pairOf = (a: string, b: string) => (a < b ? `${a}\n${b}` : `${b}\n${a}`);

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const same = (a: Entrance, b: Entrance) => a === b || gap(a.at, b.at) < 0.05;
const tOf = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const root = (id: string) => id.split('~')[0];

export function heldExit(p: Plan, e: Entrance | undefined): Exit | undefined {
  return e && held.has(p.floor) ? p.exits.find((x) => pinned.get(x.door)?.some((o) => same(o, e))) : undefined;
}

function drop(p: Plan, d: Door) {
  const pair = (w: Wall) => (w.left === d.a && w.right === d.b) || (w.left === d.b && w.right === d.a);
  for (const w of d.gap ? p.walls.filter(pair) : [d.wall]) {
    const t = tOf(w, d.at), off = Math.abs(-(d.at[0] - w.a[0]) * w.dz + (d.at[1] - w.a[1]) * w.dx);
    if (off <= d.gap + 0.3) w.cuts = w.cuts.filter((c) => c.y0 >= 0.1 || t < c.t0 - 0.05 || t > c.t1 + 0.05);
  }
  p.doors = p.doors.filter((q) => q !== d);
  for (const i of [d.a, d.b]) if (i >= 0) p.rooms[i].doors = p.rooms[i].doors.filter((q) => q !== d);
}

export function holdDoors(p: Plan, bench: () => Bench) {
  const H = held.get(p.floor);
  if (!H) return;
  try {
    const side = (i: number) => H.side.get(root(p.rooms[i].src.id)) ?? '';
    for (const d of p.doors.slice()) {
      if (d.b < 0 || p.rooms[d.a].faces?.door === d) continue;
      const a = side(d.a), b = side(d.b);
      if (a !== b && !H.open.has(pairOf(a, b))) drop(p, d);
    }
    if (!H.holds.length) return;
    const { cut, bound, through, arrivals, given } = bench();
    const used = new Map<Door, Entrance[]>(), outs = new Map<Door, Entrance>();
    for (const h of H.holds) {
      const at = p.frame.toLocal(h.at[0], h.at[1]), mine = (i: number) => i >= 0 && root(p.rooms[i].src.id) === h.room;
      let d: Door | null = p.doors.filter((q) => q.kind === 'exit' && mine(q.a) && gap(q.at, at) < 1.5).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0] ?? null;
      if (!d) {
        const walls = p.walls.filter((w) => (w.left < 0) !== (w.right < 0) && mine(Math.max(w.left, w.right)) && w.len >= 1.3)
          .map((w) => ({ w, ...segDist(at[0], at[1], w.a, w.b) })).filter((c) => c.d < 2.5).sort((m, n) => m.d - n.d);
        for (const c of walls) {
          const w = c.w, width = Math.min(h.w, w.len - 0.3), t = Math.max(width / 2 + 0.12, Math.min(w.len - width / 2 - 0.12, c.t * w.len));
          const hit = (q: { t0: number; t1: number; kind: string }) => q.kind === 'window' && q.t0 < t + width / 2 + 0.1 && q.t1 > t - width / 2 - 0.1;
          if (w.cuts.some(hit)) {
            const gone = (q: Door) => q.wall === w && Math.abs(tOf(w, q.at) - t) < (q.w + width) / 2 + 0.1;
            w.cuts = w.cuts.filter((q) => !hit(q));
            p.windows = p.windows.filter((q) => !gone(q));
            for (const i of [w.left, w.right]) if (i >= 0) p.rooms[i].windows = p.rooms[i].windows.filter((q) => !gone(q));
          }
          if ((d = cut(w, t, width, 'exit'))) break;
        }
      }
      if (!d) continue;
      const list = h.doors.map((e) => given.find((q) => same(q, e)) ?? e);
      used.set(d, [...(used.get(d) ?? []), ...list]);
      outs.set(d, h.out ?? { at: h.at, yaw: 0 });
      if (h.fresh) { through.delete(d); arrivals.delete(d); }
    }
    for (const d of p.doors.slice()) {
      if (d.kind !== 'exit') continue;
      const list = used.get(d);
      if (list?.length) { list.sort((m, n) => +!!n.main - +!!m.main); bound.set(d, list); pinned.set(d, list); continue; }
      if (list) { bound.set(d, [outs.get(d)!]); continue; }
      if ((bound.get(d) ?? []).some((e) => !given.includes(e) && !H.holds.some((h) => h.doors.some((q) => same(q, e))))) continue;
      drop(p, d); bound.delete(d); through.delete(d); arrivals.delete(d);
    }
  } catch (err) { console.warn('[interiors] could not hold the doorways of a mended floor', err); }
}

export function walkApart(p: Plan) {
  const H = held.get(p.floor);
  if (!H?.apart) return;
  const parts: { k: number; m: Uint8Array; n: number }[] = [];
  const take = (k: number) => {
    if (k < 0 || parts.some((q) => q.m[k])) return;
    const m = p.flood([k]);
    let n = 0;
    for (let q = 0; q < m.length; q++) n += m[q];
    parts.push({ k, m, n });
  };
  take(p.root);
  for (const k of p.wings) take(k);
  for (const x of p.exits) {
    if (!pinned.get(x.door)?.length) continue;
    const { at, n, a } = x.door;
    take(p.nearest(at[0] + n[0] * 1.2, at[1] + n[1] * 1.2, 6, (q) => p.free(q) && p.cellRoom[q] === a));
  }
  if (parts.length < 2) return;
  parts.sort((m, n) => n.n - m.n);
  [p.root, ...p.wings] = parts.map((q) => q.k);
  p.reach = p.flood(p.starts());
}
