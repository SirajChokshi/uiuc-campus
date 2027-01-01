
import type { XZ } from '../../../core/data.ts';
import { headFor } from '../gen/ease.ts';
import { inset, rectOf, segDist } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import { HALF, type Cut, type Door, type Plan, type Wall } from '../plan.ts';

const CLEAR = 0.36 + HALF * 0.6;
export const PAIR = 2, WIDE = 1.8, SINGLE = 1.5;

export const on = (w: Wall, t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];
export const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const off = (w: Wall, [x, z]: XZ) => Math.abs(-(x - w.a[0]) * w.dz + (z - w.a[1]) * w.dx);
export const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
export const other = (w: Wall, i: number) => (w.left === i ? w.right : w.left);
export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const cutOf = (d: Door) => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.y0 < 0.1 && Math.abs((c.t0 + c.t1) / 2 - t) < 0.05); };

export interface Seat { w: Wall; t: number; width: number; into: number; kind: 'door' | 'open'; s: number }
export interface Editor { shut(d: Door): boolean; put(q: Seat): Door }

function cutsOf(P: Plan, d: Door): [Wall, Cut][] {
  const c = cutOf(d);
  if (!c) return [];
  const out: [Wall, Cut][] = [[d.wall, c]];
  if (d.gap) for (const w of P.rooms[d.a].walls.concat(P.rooms[d.b].walls)) {
    if (w === d.wall || !w.gap || !((w.left === d.a && w.right === d.b) || (w.left === d.b && w.right === d.a)) || off(w, d.at) > d.gap + 0.3) continue;
    const t = along(w, d.at), q = w.cuts.find((k) => k.y0 < 0.1 && t > k.t0 - 0.1 && t < k.t1 + 0.1);
    if (q && !out.some(([, k]) => k === q)) out.push([w, q]);
  }
  return out;
}

function strip(P: Plan, w: Wall, t0: number, t1: number, fn: (k: number) => void) {
  const g = P.grid, a = on(w, t0), b = on(w, t1);
  g.forRect(inset(rectOf([a, b]), -CLEAR), (k) => { if (P.cellRoom[k] >= 0 && segDist(g.cx(k), g.cz(k), a, b).d < CLEAR) fn(k); });
}

export function beyond(P: Plan, gone: Door[], i: number) {
  const held: number[] = [];
  for (const d of gone) for (const [w, c] of cutsOf(P, d)) strip(P, w, c.t0, c.t1, (k) => { if (!P.block[k]) { P.block[k] = 1; held.push(k); } });
  const m = P.flood([P.grid.idx(...P.rooms[i].spot)]), out = new Set<number>([i]);
  for (const k of held) P.block[k] = 0;
  for (let k = 0; k < m.length; k++) if (m[k]) out.add(P.cellRoom[k]);
  return out;
}

export function edit(P: Plan, change: (E: Editor) => boolean, wings: number[] = []): boolean {
  const g = P.grid, R = P.cellRoom, cell = (p: XZ) => g.idx(p[0], p[1]);
  const was = {
    block: P.block.slice(), reach: P.reach, lanes: [...P.lanes], root: P.root, wings: P.wings, doors: P.doors,
    rooms: P.rooms.map((r) => ({ doors: r.doors, spot: r.spot })), cuts: new Map<Wall, Cut[]>(),
    exits: P.exits.map((x) => ({ spot: x.spot, land: x.land })), links: P.links.map((l) => ({ spot: l.spot, n: l.n })),
  };
  const undo = () => {
    P.block.set(was.block); P.reach = was.reach; P.root = was.root; P.wings = was.wings; P.doors = was.doors;
    P.lanes.clear(); for (const k of was.lanes) P.lanes.add(k);
    P.rooms.forEach((r, i) => { r.doors = was.rooms[i].doors; r.spot = was.rooms[i].spot; });
    for (const [w, c] of was.cuts) w.cuts = c;
    P.exits.forEach((x, i) => { x.spot = was.exits[i].spot; if (was.exits[i].land) x.land = was.exits[i].land; else delete x.land; });
    P.links.forEach((l, i) => { l.spot = was.links[i].spot; l.n = was.links[i].n; });
    return false;
  };
  const cuts = (w: Wall, c: Cut[]) => { if (!was.cuts.has(w)) was.cuts.set(w, w.cuts); w.cuts = c; };
  const touched = new Set<number>(), made = new Set<Door>();
  const E: Editor = {
    shut(d) {
      const list = cutsOf(P, d);
      if (!list.length || !P.doors.includes(d) || (d.gap && list.length < 2)) return false;
      for (const [w, c] of list) {
        cuts(w, w.cuts.filter((q) => q !== c));
        strip(P, w, c.t0, c.t1, (k) => { P.block[k] = 1; P.lanes.delete(k); });
      }
      P.doors = P.doors.filter((q) => q !== d);
      for (const i of [d.a, d.b]) { P.rooms[i].doors = P.rooms[i].doors.filter((q) => q !== d); touched.add(i); }
      return true;
    },
    put({ w, t, width, into, kind }) {
      const A = P.rooms[w.left], B = P.rooms[w.right], h = Math.min(headFor(kind, width, Math.min(A.h, B.h)), P.height);
      cuts(w, [...w.cuts, { t0: t - width / 2, t1: t + width / 2, y0: 0, y1: h, kind }]);
      const sg = into === w.left ? 1 : -1;
      const d: Door = { at: on(w, t), n: [-w.dz * sg, w.dx * sg], w: width, h, kind, a: into, b: sg > 0 ? w.right : w.left, wall: w, gap: 0 };
      made.add(d);
      P.doors = [...P.doors, d];
      for (const i of [d.a, d.b]) { P.rooms[i].doors = [...P.rooms[i].doors, d]; touched.add(i); }
      return d;
    },
  };
  try {
    if (!change(E)) return undo();
    for (const i of touched) keepFacing(P, i, was.rooms[i].doors);
    for (const d of P.doors) if (d.b >= 0 && (touched.has(d.a) || touched.has(d.b))) for (const dir of [1, -1]) for (let s = 0; s <= (made.has(d) ? 1 : 0.6) + d.gap; s += g.cell / 2) {
      const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = R[g.idx(x, z)] ?? -1;
      if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
      for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
        const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
        if (k >= 0 && (R[k] === d.a || R[k] === d.b)) { P.block[k] = 0; P.lanes.add(k); }
      }
    }
    const start = (k: number) => (P.free(k) ? k : P.nearest(...P.pt(k), 4, (q) => P.free(q) && R[q] === R[k]));
    P.root = start(was.root); P.wings = was.wings.map(start);
    if (P.starts().some((k) => k < 0)) return undo();
    P.reach = P.flood(P.starts());
    for (const i of wings) {
      const k = start(cell(P.rooms[i].spot));
      if (k < 0 || P.reach[k]) continue;
      P.wings = [...P.wings, k];
      P.reach = P.flood(P.starts());
    }
    const before = new Int32Array(P.rooms.length), now = new Int32Array(P.rooms.length);
    for (let k = 0; k < R.length; k++) { if (was.reach[k]) before[R[k]]++; if (P.reach[k]) now[R[k]]++; }
    const refit = (p: XZ, i: number): XZ | null => (P.reach[cell(p)] ? p : P.spotNear(p[0], p[1], i, 3));
    for (const r of P.rooms) {
      if (!before[r.i]) continue;
      if (!now[r.i] || before[r.i] - now[r.i] > Math.max(60, before[r.i] * 0.1)) return undo();
      const s = refit(r.spot, R[cell(r.spot)]);
      if (!s) return undo();
      r.spot = s;
    }
    for (const x of P.exits) {
      if (!was.reach[cell(x.spot)]) continue;
      const s = refit(x.spot, R[cell(x.spot)]);
      if (!s) return undo();
      x.spot = s;
      if (x.land && was.reach[cell(x.land)]) {
        const l = refit(x.land, R[cell(x.land)]);
        if (l) x.land = l; else delete x.land;
      }
    }
    for (const l of P.links) {
      if (!was.reach[cell(l.spot)]) continue;
      const r = P.rooms[l.room];
      const moved = r && (r.kind === 'stairs' || r.kind === 'elevator') && r.doors !== was.rooms[r.i].doors;
      if (!moved) { if (!P.reach[cell(l.spot)]) return undo(); continue; }
      const d = r.doors.find((q) => q.b >= 0), s = refit(l.spot, l.room);
      if (!d || !s) return undo();
      l.spot = s; l.n = d.a === r.i ? [-d.n[0], -d.n[1]] : [d.n[0], d.n[1]];
    }
    return true;
  } catch (err) { undo(); throw err; }
}

export function backed(P: Plan, w: Wall, t: number, width: number, depth: number) {
  const at = (u: number, o: number) => P.cellRoom[P.grid.idx(...on(w, u, o))] ?? -1;
  for (const u of [t - width / 2 + 0.2, t, t + width / 2 - 0.2]) for (const o of [0.4, depth]) if (at(u, o) !== w.left || at(u, -o) !== w.right) return false;
  return true;
}

export function seats(P: Plan, w: Wall, into: number, widths: number[], kind: Seat['kind'] = 'door', s = 0): Seat[] {
  const out: Seat[] = [];
  if (w.gap || w.left < 0 || w.right < 0) return out;
  for (const width of widths) {
    const lo = width / 2 + 0.2, hi = w.len - width / 2 - 0.2;
    if (hi < lo) continue;
    [0.5, 0.3, 0.7, 0.15, 0.85].forEach((f, n) => {
      const t = Math.min(hi, Math.max(lo, w.len * f));
      if (out.some((q) => Math.abs(q.t - t) < 0.6)) return;
      if (w.cuts.some((c) => c.t0 < t + width / 2 + 0.35 && c.t1 > t - width / 2 - 0.35) || !backed(P, w, t, width, 1)) return;
      const q = on(w, t), o = other(w, into);
      if (P.links.some((l) => (l.room === into || l.room === o) && P.rooms[l.room].kind !== 'stairs' && P.rooms[l.room].kind !== 'elevator' && Math.min(gap(l.at, q), gap(l.spot, q)) < 3)) return;
      out.push({ w, t, width, into, kind, s: s - n * 0.4 });
    });
    if (out.length) break;
  }
  return out;
}

export function within(P: Plan, d: Door, into: number): Seat[] {
  const c = cutOf(d), w = d.wall, out: Seat[] = [];
  if (!c || d.gap || w.gap) return out;
  const mid = (c.t0 + c.t1) / 2;
  for (const width of [PAIR, SINGLE]) {
    if (c.t1 - c.t0 < width - 0.01) continue;
    const jamb = Math.min(0.2, (w.len - width) / 2), lo = Math.max(c.t0, jamb) + width / 2, hi = Math.min(c.t1, w.len - jamb) - width / 2;
    if (hi < lo - 0.01) continue;
    const m = Math.min(hi, Math.max(lo, mid));
    for (const t of [m, lo, hi]) if (!out.some((q) => q.width === width && Math.abs(q.t - t) < 0.2) && backed(P, w, t, width, 0.8)) out.push({ w, t, width, into, kind: 'door', s: 0 });
  }
  return out;
}

const lead = (list: Door[], i: number) => list.find((d) => d.kind === 'exit') ?? list.find((d) => d.a === i) ?? list.slice().sort((p, q) => q.w - p.w)[0];
const axis = (d: Door) => Math.abs(d.n[0]) > Math.abs(d.n[1]);

function keepFacing(P: Plan, i: number, old: Door[]) {
  const r = P.rooms[i], a = lead(old, i), b = lead(r.doors, i);
  if (!a || !b || a === b || axis(a) === axis(b) || r.kind === 'stairs' || r.kind === 'elevator' || r.faces) return;
  const same = r.doors.filter((d) => d.b >= 0 && axis(d) === axis(a)).sort((p, q) => q.w - p.w)[0];
  if (!same) return;
  if (same.a !== i) {
    const o = P.rooms[same.a];
    if (same.kind !== 'open' || o.faces || (lead(o.doors, o.i) === same && !isCirculation(o.kind))) return;
    const turned: Door = { ...same, a: same.b, b: same.a, n: [-same.n[0], -same.n[1]] };
    const swap = (l: Door[]) => l.map((d) => (d === same ? turned : d));
    P.doors = swap(P.doors); o.doors = swap(o.doors);
    r.doors = [turned, ...r.doors.filter((d) => d !== same)];
  } else r.doors = [same, ...r.doors.filter((d) => d !== same)];
}
