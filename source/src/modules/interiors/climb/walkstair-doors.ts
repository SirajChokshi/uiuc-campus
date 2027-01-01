import type { XZ } from '../../../core/data.ts';
import { breaches } from '../fix/partywalls-seal.ts';
import { inRect, inRing, inset, rectOf, segDist, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Cut, Door, PRoom, Plan, Wall } from '../plan.ts';
import { coredOf } from './staircore-plan.ts';
import type { Laid } from './walkstair-plan.ts';
import { aheadOf, beyond, sideOf } from './walkstair-spec.ts';

const CLEAR = 0.36 + 0.08 * 0.6;
const LEAST = 0.9, MOST = 1.8;
const REST = 10;
const SHUN = new Set(['reserved', 'elevator', 'stairs', 'restroom', 'bathroom', 'storage', 'mechanical', 'void']);

const on = (w: Wall, t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];
const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const aside = (w: Wall, [x, z]: XZ) => Math.abs(-(x - w.a[0]) * w.dz + (z - w.a[1]) * w.dx);
const passable = (c: Cut) => c.y0 < 0.1 && c.y1 > 1.6 && c.kind !== 'window';
const near = (ring: XZ[], x: number, z: number, pad: number) => inRing(ring, x, z) || ring.some((a, i) => segDist(x, z, a, ring[(i + 1) % ring.length]).d < pad);

const dips = new WeakMap<Plan, Rect[]>(), sunk = new WeakMap<Plan, Rect[]>();
export const noteDips = (p: Plan, list: Rect[], open: Rect[] = []) => { dips.set(p, list); sunk.set(p, open); };
const inSunk = (p: Plan, x: number, z: number) => !!sunk.get(p)?.some((q) => inRect(q, x, z));
const dipped = (p: Plan, x: number, z: number) => !!dips.get(p)?.some((q) => inRect(q, x, z));
const intoDip = (p: Plan, w: Wall, t: number) => [-0.5, -0.25, 0, 0.25, 0.5].some((s) => dipped(p, ...on(w, t, s)));

const over = (p: Plan, list: Laid[], w: Wall, t: number) => intoDip(p, w, t) || list.some((l) => !l.w.level && [-0.3, 0.3].some((s) => { const [x, z] = on(w, t, s); return near(l.well, x, z, 0.1); }));

const crosses = (list: Laid[], w: Wall) => list.some((l) => {
  if (Math.abs(aheadOf(l, ...w.a)) > 0.3 || Math.abs(aheadOf(l, ...w.b)) > 0.3) return false;
  const s0 = sideOf(l, ...w.a), s1 = sideOf(l, ...w.b), h = l.w.width / 2;
  return Math.max(s0, s1) > -h && Math.min(s0, s1) < h;
});

function clearOf(p: Plan, list: Laid[], w: Wall, t0: number, t1: number): [number, number][] {
  const out: [number, number][] = [], n = Math.max(1, Math.ceil((t1 - t0) / 0.05)), d = (t1 - t0) / n;
  let from = -1;
  for (let i = 0; i <= n; i++) {
    const t = t0 + i * d, ok = !over(p, list, w, t);
    if (ok && from < 0) from = t;
    if (from >= 0 && (!ok || i === n)) { out.push([from, ok ? t : t - d]); from = -1; }
  }
  return out;
}

const cutOf = (d: Door) => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.kind === d.kind && t >= c.t0 - 0.01 && t <= c.t1 + 0.01) ?? d.wall.cuts.find((c) => passable(c) && t >= c.t0 - 0.01 && t <= c.t1 + 0.01); };
function cutsOf(p: Plan, d: Door): [Wall, Cut][] {
  const c = cutOf(d), out: [Wall, Cut][] = c ? [[d.wall, c]] : [];
  if (d.gap) for (const w of [...(p.rooms[d.a]?.walls ?? []), ...(p.rooms[d.b]?.walls ?? [])]) {
    if (w === d.wall || !w.gap || aside(w, d.at) > d.gap + 0.3 || !((w.left === d.a && w.right === d.b) || (w.left === d.b && w.right === d.a))) continue;
    const t = along(w, d.at), q = w.cuts.find((k) => passable(k) && t > k.t0 - 0.1 && t < k.t1 + 0.1);
    if (q && !out.some(([, k]) => k === q)) out.push([w, q]);
  }
  return out;
}

function reblock(p: Plan, w: Wall, t0: number, t1: number, gap = 0) {
  const g = p.grid, a = on(w, t0), b = on(w, t1), r = CLEAR + gap;
  g.forRect(inset(rectOf([a, b]), -r), (k) => {
    if (p.cellRoom[k] < 0 || segDist(g.cx(k), g.cz(k), a, b).d >= r) return;
    const t = along(w, p.pt(k));
    if (t < t0 - 0.1 || t > t1 + 0.1) return;
    p.block[k] = 1; p.lanes.delete(k);
  });
}

function lane(p: Plan, d: Door, reach = 0.6) {
  if (d.b < 0) return;
  const g = p.grid;
  for (const dir of [1, -1]) for (let s = 0; s <= reach + d.gap; s += g.cell / 2) {
    const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = p.cellRoom[g.idx(x, z)] ?? -1;
    if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
    for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
      const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
      if (k < 0 || dipped(p, x, z)) continue;
      if (p.cellRoom[k] < 0 && s <= d.gap + 0.3) p.cellRoom[k] = dir > 0 ? d.a : d.b;
      if (p.cellRoom[k] === d.a || p.cellRoom[k] === d.b) { p.block[k] = 0; p.lanes.add(k); }
    }
  }
}

function trim(p: Plan, list: Laid[], d: Door, marked: boolean): boolean {
  const w = d.wall, t = along(w, d.at), c = cutOf(d);
  if (!c || crosses(list, w)) return false;
  const t0 = Math.max(c.t0, t - d.w / 2), t1 = Math.min(c.t1, t + d.w / 2);
  const lands = (s: [number, number]) => list.some((l) => aheadOf(l, ...on(w, (s[0] + s[1]) / 2)) > 0 && near(l.land, ...on(w, (s[0] + s[1]) / 2), 4));
  const best = clearOf(p, list, w, t0, t1).filter((s) => s[1] - s[0] >= LEAST).sort((a, b) => +lands(b) - +lands(a) || b[1] - b[0] - (a[1] - a[0]))[0];
  if (!best) return false;
  const a = on(w, best[0]), b = on(w, best[1]);
  for (const [v, k] of cutsOf(p, d)) {
    const u = along(v, a), q = along(v, b), k0 = Math.max(k.t0, Math.min(u, q)), k1 = Math.min(k.t1, Math.max(u, q));
    if (marked) { if (k0 > k.t0) reblock(p, v, k.t0, k0, d.gap); if (k.t1 > k1) reblock(p, v, k1, k.t1, d.gap); }
    k.t0 = k0; k.t1 = k1;
  }
  d.at = on(w, (best[0] + best[1]) / 2);
  d.w = best[1] - best[0];
  return true;
}

function slide(p: Plan, list: Laid[], d: Door, marked: boolean): boolean {
  const w = d.wall, c = cutOf(d);
  if (!c || d.b < 0 || crosses(list, w)) return false;
  const l = list.find((q) => !q.w.level && (p.rooms[d.a]?.src.id === q.w.hall || p.rooms[d.b]?.src.id === q.w.hall));
  if (!l) return false;
  const t = along(w, d.at), wide = Math.min(d.w, MOST), others = w.cuts.filter((k) => k !== c && passable(k));
  const free = (q: number) => !others.some((k) => q > k.t0 - 0.1 && q < k.t1 + 0.1) && aheadOf(l, ...on(w, q)) > 0.15;
  let best: [number, number] | null = null;
  for (const [a, b] of clearOf(p, list, w, 0, w.len)) {
    let from = -1;
    for (let q = a; q <= b + 0.05; q += 0.05) {
      const ok = q <= b && free(q);
      if (ok && from < 0) from = q;
      if (ok || from < 0) continue;
      const len = Math.min(wide, q - 0.05 - from - 0.1);
      if (len >= LEAST) {
        const m = Math.max(from + 0.05 + len / 2, Math.min(q - 0.1 - len / 2, t));
        if (!best || Math.abs(m - t) < Math.abs((best[0] + best[1]) / 2 - t)) best = [m - len / 2, m + len / 2];
      }
      from = -1;
    }
  }
  if (!best) return false;
  const a = on(w, best[0]), b = on(w, best[1]), all = cutsOf(p, d);
  for (const [v, k] of all) {
    const u = along(v, a), q = along(v, b);
    if (Math.min(u, q) < -0.01 || Math.max(u, q) > v.len + 0.01) return false;
  }
  for (const [v, k] of all) {
    const u = along(v, a), q = along(v, b);
    if (marked) reblock(p, v, k.t0, k.t1, d.gap);
    k.t0 = Math.min(u, q); k.t1 = Math.max(u, q);
  }
  d.at = on(w, (best[0] + best[1]) / 2);
  d.w = best[1] - best[0];
  return true;
}

export function clearWells(p: Plan, list: Laid[], marked: boolean) {
  const kept0 = dips.get(p) ?? [];
  const had = meant.get(p) ?? new Map<string, Set<number>>();
  meant.set(p, had);
  for (const l of list) {
    const r = p.rooms.find((q) => q.src.id === l.w.hall);
    if (!r || had.has(l.w.hall)) continue;
    const o = new Set<number>();
    for (const d of p.floor.openings ?? []) {
      if (!d.between?.includes(l.w.hall) || d.kind === 'window') continue;
      const q = p.rooms.find((k) => k !== r && d.between!.includes(k.src.id));
      if (q) o.add(q.i);
    }
    had.set(l.w.hall, o);
  }
  const bad = (d: Door) => (kept0.length > 0 && [-0.45, -0.25, 0, 0.25, 0.45].some((s) => intoDip(p, d.wall, along(d.wall, d.at) + d.w * s)))
    || list.some((l) => [-0.4, 0, 0.4].some((s) => [-0.3, 0.3].some((t) => near(l.well, d.at[0] + d.n[0] * t + d.n[1] * d.w * s, d.at[1] - d.n[0] * d.w * s, 0.1))));
  const shut = new Set<Door>(), kept: Door[] = [];
  for (const d of p.doors) {
    if (!bad(d)) continue;
    if (trim(p, list, d, marked)) { kept.push(d); continue; }
    if (slide(p, list, d, marked)) { kept.push(d); continue; }
    shut.add(d);
    if (d.b >= 0) for (const l of list) {
      if (p.rooms[d.a]?.src.id === l.w.hall) had.get(l.w.hall)?.add(d.b);
      if (p.rooms[d.b]?.src.id === l.w.hall) had.get(l.w.hall)?.add(d.a);
    }
    for (const [w, c] of cutsOf(p, d)) {
      w.cuts = w.cuts.filter((q) => q !== c);
      if (marked) reblock(p, w, c.t0, c.t1, d.gap);
    }
  }
  for (const w of p.walls) {
    if (!w.cuts.length || crosses(list, w) || ![...list.map((l) => l.box), ...kept0].some((q) => q.x0 - 1 < Math.max(w.a[0], w.b[0]) && q.x1 + 1 > Math.min(w.a[0], w.b[0]) && q.z0 - 1 < Math.max(w.a[1], w.b[1]) && q.z1 + 1 > Math.min(w.a[1], w.b[1]))) continue;
    const gone = w.cuts.filter((c) => passable(c) && !p.doors.some((d) => d.wall === w && !shut.has(d) && cutOf(d) === c) && !p.doors.some((d) => d.gap && !shut.has(d) && cutsOf(p, d).some(([, k]) => k === c))
      && [0.1, 0.5, 0.9].some((s) => over(p, list, w, c.t0 + (c.t1 - c.t0) * s)));
    if (!gone.length) continue;
    w.cuts = w.cuts.filter((c) => !gone.includes(c));
    if (marked) for (const c of gone) reblock(p, w, c.t0, c.t1, w.gap ?? 0);
  }
  if (shut.size) {
    p.doors = p.doors.filter((d) => !shut.has(d));
    for (const r of p.rooms) r.doors = r.doors.filter((d) => !shut.has(d));
  }
  if (marked) {
    for (const d of p.doors) if (kept.includes(d) || kept.some((k) => Math.hypot(k.at[0] - d.at[0], k.at[1] - d.at[1]) < 3) || [...shut].some((k) => Math.hypot(k.at[0] - d.at[0], k.at[1] - d.at[1]) < 3)) lane(p, d);
  }
  return shut.size > 0 || kept.length > 0;
}

export function barred(p: Plan): Uint8Array {
  const g = p.grid, out = new Uint8Array(g.n), W = g.w;
  for (const w of p.walls) {
    let t = 0;
    const spans: [number, number][] = [];
    for (const c of w.cuts.filter(passable).sort((a, b) => a.t0 - b.t0)) { if (c.t0 > t + 0.01) spans.push([t, c.t0]); t = Math.max(t, c.t1); }
    if (w.len > t + 0.01) spans.push([t, w.len]);
    for (const [t0, t1] of spans) {
      const a = on(w, t0), b = on(w, t1), ex = b[0] - a[0], ez = b[1] - a[1];
      g.forRect(inset(rectOf([a, b]), -g.cell), (k) => {
        const x = g.cx(k), z = g.cz(k);
        for (const bit of [1, 2]) {
          const dx = bit === 1 ? g.cell : 0, dz = bit === 2 ? g.cell : 0, den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-9 || (bit === 1 && (k + 1) % W === 0)) continue;
          const s = ((a[0] - x) * ez - (a[1] - z) * ex) / den, u = ((a[0] - x) * dz - (a[1] - z) * dx) / den;
          if (s >= 0 && s < 1 && u >= -1e-6 && u <= 1 + 1e-6) out[k] |= bit;
        }
      });
    }
  }
  return out;
}

export function through(p: Plan, list: Laid[], k: number, bar = barred(p), only = -1): Uint8Array {
  const g = p.grid, W = g.w, seen = new Uint8Array(g.n), todo = [k];
  const shut = (m: number) => dipped(p, g.cx(m), g.cz(m)) || list.some((l) => !l.w.level && near(l.well, g.cx(m), g.cz(m), 0.05));
  seen[k] = 1;
  const go = (m: number) => {
    if (seen[m] || !p.free(m) || (only >= 0 && p.cellRoom[m] !== only) || shut(m)) return;
    seen[m] = 1; todo.push(m);
  };
  while (todo.length) {
    const m = todo.pop()!;
    if (m + 1 < g.n && !(bar[m] & 1) && (m + 1) % W) go(m + 1);
    if (m > 0 && m % W && !(bar[m - 1] & 1)) go(m - 1);
    if (m + W < g.n && !(bar[m] & 2)) go(m + W);
    if (m >= W && !(bar[m - W] & 2)) go(m - W);
  }
  return seen;
}

function standOn(p: Plan, l: Laid) {
  const [x, z] = beyond(l, l.w.landing / 2), r = p.roomAt(x, z);
  return p.nearest(x, z, 0.6, (q) => p.free(q) && p.cellRoom[q] === r && aheadOf(l, ...p.pt(q)) > 0);
}

function onLanding(l: Laid, d: Door) {
  const mid = aheadOf(l, ...d.at);
  if (l.w.level || mid > 0.3) return true;
  const run = Math.abs(d.wall.dx * l.n[0] + d.wall.dz * l.n[1]);
  return run > 0.5 && Math.min(d.w, (mid + (d.w / 2) * run) / run) >= LEAST;
}

export function landingDoors(p: Plan, l: Laid): Door[] {
  const r = p.rooms[p.roomAt(...beyond(l, l.w.landing / 2))];
  return r ? r.doors.filter((d) => d.b >= 0 && p.doors.includes(d) && onLanding(l, d) && !!cutOf(d) && passable(cutOf(d)!) && !intoDip(p, d.wall, along(d.wall, d.at))) : [];
}

export const isCapWay = (p: Plan, id: string) => !!coredOf(p.floor)?.doors.some((d) => d.stair && d.id === id);

const ends = new WeakMap<Plan, () => { room: number; at: XZ }[]>();
export const noteStairEnds = (p: Plan, of: () => { room: number; at: XZ }[]) => { ends.set(p, of); };

export function capStairEnds(p: Plan, room?: number): XZ[] {
  if (room === undefined) return p.rooms.flatMap((r) => (r.kind === 'stairs' ? capStairEnds(p, r.i) : []));
  const laid = ends.get(p)?.();
  if (laid) return laid.filter((e) => e.room === room).map((e) => e.at);
  const own = p.links.filter((l) => l.kind === 'stairs' && l.room === room && (l.up || l.down)).map((l) => l.spot);
  if (own.length) return own;
  return (p.floor.links ?? []).filter((l) => l.kind !== 'elevator').map((l) => p.frame.toLocal(...l.at)).filter(([x, z]) => p.roomAt(x, z) === room);
}

function capStairMiss(p: Plan, part: Uint8Array, room: number) {
  const list = capStairEnds(p, room), name = p.rooms[room].src.id;
  if (!list.length) return `the cap door leads to no generated stair in ${name}`;
  return list.some((at) => p.nearest(at[0], at[1], 0.6, (q) => !!part[q] && p.cellRoom[q] === room) >= 0) ? null : `the cap door is cut off from the generated stair in ${name}`;
}

export function sealedLanding(p: Plan, list: Laid[], l: Laid, bar = barred(p)): string | null {
  const k = standOn(p, l);
  if (k < 0) return 'the landing is blocked or out of reach';
  if (inHall(p, l, k) && !ownDoors(p, list, l, k, bar).length) {
    const r = p.rooms[p.cellRoom[k]];
    return `the landing is sealed: ${r.src.id} has ${r.doors.some((d) => d.b >= 0 && p.doors.includes(d) && cutOf(d)) ? 'no door on the landing side' : 'no door'}`;
  }
  const own = p.cellRoom[k], part = through(p, list, k, bar), r = p.rooms[own];
  let rest = 0, inside = 0;
  for (let q = 0; q < part.length; q++) if (part[q]) { if (p.cellRoom[q] !== own) rest++; else inside++; }
  const m2 = p.grid.cell ** 2;
  if (isCapWay(p, l.w.id)) return r.kind === 'stairs' ? capStairMiss(p, through(p, list, k, bar, own), r.i) : `the cap door leads to no generated stair in ${r.src.id}`;
  if (rest * m2 > REST) return null;
  const name = r.src.id;
  if (!r.doors.some((d) => d.b >= 0 && p.doors.includes(d) && cutOf(d))) return `the landing is sealed: ${name} has no door`;
  if (!landingDoors(p, l).length && rest * m2 < 1) return `the landing is sealed: ${name} has no door on the landing side`;
  return `the landing is sealed: its doors lead to only ${(rest * m2).toFixed(0)} m² of the floor${inside * m2 < 1 ? ' and it is cramped' : ''}`;
}

function cutDoor(p: Plan, w: Wall, t0: number, t1: number, from: number): Door {
  const to = w.left === from ? w.right : w.left, kind = isCirculation(p.rooms[to].kind) ? 'open' : 'door', h = Math.min(kind === 'open' ? 2.7 : 2.2, p.height, p.rooms[from].h, p.rooms[to].h);
  const open = w.cuts.filter((c) => c.kind === 'open' && c.t1 > t0 && c.t0 < t1 && inSunk(p, ...on(w, (c.t0 + c.t1) / 2)));
  w.cuts = w.cuts.filter((c) => c.t1 <= t0 || c.t0 >= t1);
  for (const c of open) { if (c.t0 < t0) w.cuts.push({ ...c, t1: t0 }); if (c.t1 > t1) w.cuts.push({ ...c, t0: t1 }); }
  w.cuts.push({ t0, t1, y0: 0, y1: h, kind });
  const sg = w.left === to ? 1 : -1;
  const d: Door = { at: on(w, (t0 + t1) / 2), n: [-w.dz * sg, w.dx * sg], w: t1 - t0, h, kind, a: to, b: from, wall: w, gap: w.gap ?? 0 };
  if (d.gap) for (const v of [...p.rooms[from].walls, ...p.rooms[to].walls]) {
    if (v === w || !v.gap || aside(v, d.at) > d.gap + 0.3 || !((v.left === from && v.right === to) || (v.left === to && v.right === from))) continue;
    const u = along(v, on(w, t0)), q = along(v, on(w, t1)), v0 = Math.max(0, Math.min(u, q)), v1 = Math.min(v.len, Math.max(u, q));
    if (v1 - v0 < 0.3) continue;
    v.cuts = v.cuts.filter((c) => c.t1 <= v0 || c.t0 >= v1);
    v.cuts.push({ t0: v0, t1: v1, y0: 0, y1: h, kind });
  }
  p.doors.push(d);
  p.rooms[to].doors.push(d);
  p.rooms[from].doors.push(d);
  return d;
}

function seats(p: Plan, list: Laid[], l: Laid, r: PRoom, marked: boolean, bar?: Uint8Array) {
  const out: { w: Wall; t0: number; t1: number; s: number }[] = [], mid = beyond(l, l.w.landing / 2);
  const meant = new Set((p.floor.openings ?? []).filter((o) => o.between?.includes(r.src.id)).flatMap((o) => o.between!));
  const sizes = new Map<number, number>();
  for (const w of r.walls) {
    const o = w.left === r.i ? w.right : w.left, q = p.rooms[o];
    if (!q || o === r.i || q.kind === 'reserved' || q.kind === 'elevator' || breaches(p, r.i, o) || crosses(list, w)) continue;
    for (const [a, b] of clearOf(p, list, w, 0, w.len)) {
      let t0 = a, t1 = b;
      const u = aheadOf(l, ...on(w, a)), v = aheadOf(l, ...on(w, b));
      if (!l.w.level && Math.max(u, v) < 0.4) continue;
      if (!l.w.level && Math.abs(v - u) > 0.01) {
        const c = a + ((0.15 - u) / (v - u)) * (b - a);
        if (u < 0.15) t0 = c;
        if (v < 0.15) t1 = c;
      }
      const free: [number, number][] = [];
      let t = t0;
      for (const c of w.cuts.filter((k) => passable(k) && !(k.kind === 'open' && inSunk(p, ...on(w, (k.t0 + k.t1) / 2)) && !p.doors.some((q) => q.wall === w && cutOf(q) === k))).sort((m, n) => m.t0 - n.t0)) { if (c.t0 - 0.1 > t) free.push([t, Math.min(t1, c.t0 - 0.1)]); t = Math.max(t, c.t1 + 0.1); }
      if (t1 > t) free.push([t, t1]);
      for (const [f0, f1] of free) {
        const pad = f1 - f0 > LEAST + 0.2 ? 0.1 : 0, width = Math.min(MOST, f1 - f0 - 2 * pad);
        if (width < LEAST) continue;
        const at = Math.max(f0 + pad + width / 2, Math.min(f1 - pad - width / 2, along(w, mid)));
        let s = -Math.hypot(on(w, at)[0] - mid[0], on(w, at)[1] - mid[1]) + (meant.has(q.src.id) ? 20 : 0) + (isCirculation(q.kind) ? 8 : 0) - (SHUN.has(q.kind) ? 10 : 0) + width;
        if (list.some((m) => q.src.id === m.w.hall)) s -= 12;
        if (marked && bar) {
          const sg = w.left === o ? 1 : -1, [x, z] = on(w, at, sg * 0.6), k = p.nearest(x, z, 0.8, (m) => p.free(m) && p.cellRoom[m] === o);
          if (k < 0) continue;
          if (!sizes.has(o)) {
            const part = through(p, list, k, bar);
            let n = 0;
            for (let m = 0; m < part.length; m++) if (part[m] && p.cellRoom[m] !== r.i) n++;
            sizes.set(o, n * p.grid.cell ** 2);
          }
          if (sizes.get(o)! <= REST) s -= 40;
        }
        out.push({ w, t0: at - width / 2, t1: at + width / 2, s });
      }
    }
  }
  return out.sort((a, b) => b.s - a.s);
}

function ownDoors(p: Plan, list: Laid[], l: Laid, k: number, bar: Uint8Array) {
  const own = p.cellRoom[k], inside = through(p, list, k, bar, own), g = p.grid;
  return landingDoors(p, l).filter((d) => {
    const s = d.b === own ? -1 : 1;
    return p.nearest(d.at[0] + d.n[0] * 0.5 * s, d.at[1] + d.n[1] * 0.5 * s, 0.6, (q) => !!inside[q] && Math.hypot(g.cx(q) - d.at[0], g.cz(q) - d.at[1]) < 1.1) >= 0;
  });
}

const inHall = (p: Plan, l: Laid, k: number) => !l.w.level && p.rooms[p.cellRoom[k]].src.id === l.w.hall && !coredOf(p.floor)?.doors.some((d) => d.stair && d.id === l.w.id);

export function landingOf(p: Plan, list: Laid[], l: Laid) {
  const k = standOn(p, l), bar = barred(p);
  return { doors: k < 0 ? 0 : ownDoors(p, list, l, k, bar).length, sealed: sealedLanding(p, list, l, bar), hall: k >= 0 && inHall(p, l, k) };
}

const meant = new WeakMap<Plan, Map<string, Set<number>>>();

export function forgetMeant(p: Plan) { for (const o of meant.get(p)?.values() ?? []) o.clear(); }

function reopen(p: Plan, list: Laid[], l: Laid, r: PRoom) {
  let made = false;
  const had = meant.get(p)?.get(l.w.hall) ?? new Set<number>();
  for (const o of had) {
    const q = p.rooms[o];
    if (!q || q.kind === 'reserved' || list.some((m) => m !== l && m.w.hall === q.src.id)) continue;
    if (landingDoors(p, l).some((d) => d.a === o || d.b === o)) { had.delete(o); continue; }
    const bar = barred(p), s = seats(p, list, l, r, true, bar).find((q) => (q.w.left === r.i ? q.w.right : q.w.left) === o);
    if (!s) continue;
    lane(p, cutDoor(p, s.w, s.t0, s.t1, r.i), 1);
    had.delete(o);
    made = true;
  }
  return made;
}

export function openLandings(p: Plan, list: Laid[], marked: boolean) {
  let made = false;
  for (const l of list) {
    const r = p.rooms[p.roomAt(...beyond(l, l.w.landing / 2))];
    if (!r) continue;
    const hall = r.src.id === l.w.hall, has = landingDoors(p, l).length > 0;
    if (isCapWay(p, l.w.id)) continue;
    if (!marked) {
      if (has || (!hall && r.doors.some((d) => d.b >= 0))) continue;
      const s = seats(p, list, l, r, false)[0];
      if (s) { cutDoor(p, s.w, s.t0, s.t1, r.i); made = true; }
      continue;
    }
    if (hall && !l.w.level) made = reopen(p, list, l, r) || made;
    let bar = barred(p);
    if ((has || landingDoors(p, l).length) && !sealedLanding(p, list, l, bar)) continue;
    if (!has && !hall && !sealedLanding(p, list, l, bar)) continue;
    for (const s of seats(p, list, l, r, true, bar).slice(0, 4)) {
      const block = p.block.slice(), lanes = [...p.lanes], cells = p.cellRoom.slice(), cuts = p.walls.map((w) => w.cuts.slice());
      const d = cutDoor(p, s.w, s.t0, s.t1, r.i);
      lane(p, d, 1);
      bar = barred(p);
      if (!sealedLanding(p, list, l, bar)) { made = true; break; }
      p.doors = p.doors.filter((q) => q !== d);
      p.rooms[d.a].doors = p.rooms[d.a].doors.filter((q) => q !== d);
      p.rooms[d.b].doors = p.rooms[d.b].doors.filter((q) => q !== d);
      p.walls.forEach((w, i) => { w.cuts = cuts[i]; });
      p.block.set(block); p.cellRoom.set(cells);
      p.lanes.clear();
      for (const k of lanes) p.lanes.add(k);
      bar = barred(p);
    }
  }
  return made;
}
