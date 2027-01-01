import type { XZ } from '../../../core/data.ts';
import { edgeDist, inPoly, inRect, overlaps, rectOf, type Rect } from '../geom.ts';
import type { PRoom, Plan } from '../plan.ts';
import { lidOf } from './genstair-lid.ts';
import { holesOf, legY, pitchOf, placed, raised, shapesFor, sideEnds, STEEPEST, type Form, type Shape } from './genstair-shape.ts';

const CELL = 0.15, WALL = 0.1, BODY = 0.3, END = 0.42, HEADROOM = 1.95;
const SEEK = 7;

export interface End { p: Plan; r: PRoom; avoid: Rect[]; under?: Shape; lid?: number;   tight?: boolean;   from?: XZ[] }
interface Site { e: End; box: Rect; w: number; h: number; free: Uint8Array; open: Uint8Array; doors: number[]; lifts: XZ[] }

function siteOf(e: End, at: XZ): Site {
  const { p, r } = e;
  const box = { x0: Math.max(r.box.x0, at[0] - SEEK), z0: Math.max(r.box.z0, at[1] - SEEK), x1: Math.min(r.box.x1, at[0] + SEEK), z1: Math.min(r.box.z1, at[1] + SEEK) };
  const w = Math.max(1, Math.ceil((box.x1 - box.x0) / CELL)), h = Math.max(1, Math.ceil((box.z1 - box.z0) / CELL));
  const free = new Uint8Array(w * h), open = new Uint8Array(w * h);
  const lifts = p.links.filter((l) => l.kind !== 'stairs' && l.room === r.i).map((l) => l.spot);
  const doors = r.doors.filter((d) => d.kind !== 'window').map((d) => {
    const n: XZ = d.a === r.i ? d.n : [-d.n[0], -d.n[1]];
    return { at: [d.at[0] + n[0] * (d.gap + 0.4), d.at[1] + n[1] * (d.gap + 0.4)] as XZ, w: d.w };
  });
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = box.x0 + (i + 0.5) * CELL, z = box.z0 + (j + 0.5) * CELL, k = j * w + i;
    if (!inPoly(r.poly, x, z)) continue;
    const edge = edgeDist(r.poly, x, z), q = p.grid.idx(x, z);
    if (edge < WALL || e.avoid.some((a) => inRect(a, x, z, 0.1))) continue;
    if (q >= 0 && p.block[q] === 1 && edge > 0.45) continue;
    open[k] = edge >= END ? 2 : edge >= BODY ? 1 : 0;
    free[k] = doors.some((d) => Math.hypot(d.at[0] - x, d.at[1] - z) < 0.4) || lifts.some((l) => Math.hypot(l[0] - x, l[1] - z) < 0.8) ? 0 : 1;
  }
  const near = [...doors, ...(e.from ?? []).map((at) => ({ at }))].flatMap((d) => {
    let best = -1, bd = 0.8;
    for (let k = 0; k < w * h; k++) {
      if (!open[k]) continue;
      const g = Math.hypot(box.x0 + ((k % w) + 0.5) * CELL - d.at[0], box.z0 + (Math.floor(k / w) + 0.5) * CELL - d.at[1]);
      if (g < bd) { bd = g; best = k; }
    }
    return best < 0 ? [] : [best];
  });
  for (let k = 0; k < w * h; k++) {
    if (!open[k]) continue;
    const i = k % w, j = Math.floor(k / w);
    if ((i === 0 && box.x0 > r.box.x0 + 0.1) || (i === w - 1 && box.x1 < r.box.x1 - 0.1) || (j === 0 && box.z0 > r.box.z0 + 0.1) || (j === h - 1 && box.z1 < r.box.z1 - 0.1)) {
      if (!near.some((n) => Math.hypot((n % w) - i, Math.floor(n / w) - Math.floor(k / w)) < 12)) near.push(k);
    }
  }
  const site = { e, box, w, h, free, open, doors: near, lifts };
  site.doors = reached(site);
  return site;
}

function reached(s: Site) {
  if (s.doors.length < 2) return s.doors;
  const seen = new Uint8Array(s.w * s.h), q = [s.doors[0]];
  seen[q[0]] = 1;
  for (let n = 0; n < q.length; n++) {
    const k = q[n], i = k % s.w;
    for (const m of [i > 0 ? k - 1 : -1, i < s.w - 1 ? k + 1 : -1, k - s.w, k + s.w]) if (m >= 0 && m < seen.length && !seen[m] && s.open[m]) { seen[m] = 1; q.push(m); }
  }
  return s.doors.filter((d) => seen[d]);
}

const cellOf = (s: Site, x: number, z: number) => {
  const i = Math.floor((x - s.box.x0) / CELL), j = Math.floor((z - s.box.z0) / CELL);
  return i < 0 || j < 0 || i >= s.w || j >= s.h ? -1 : j * s.w + i;
};

function sums(s: Site) {
  const W = s.w + 1, t = new Int32Array(W * (s.h + 1));
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) t[(j + 1) * W + i + 1] = s.free[j * s.w + i] + t[j * W + i + 1] + t[(j + 1) * W + i] - t[j * W + i];
  return (r: Rect) => {
    const i0 = Math.floor((r.x0 - s.box.x0) / CELL), j0 = Math.floor((r.z0 - s.box.z0) / CELL), i1 = Math.ceil((r.x1 - s.box.x0) / CELL - 1e-6), j1 = Math.ceil((r.z1 - s.box.z0) / CELL - 1e-6);
    if (i0 < 0 || j0 < 0 || i1 > s.w || j1 > s.h) return false;
    return t[j1 * W + i1] - t[j0 * W + i1] - t[j1 * W + i0] + t[j0 * W + i0] === (i1 - i0) * (j1 - j0);
  };
}

function joined(s: Site, end: XZ, shut: readonly Rect[], also?: XZ) {
  const k0 = cellOf(s, end[0], end[1]);
  if (k0 < 0 || !s.open[k0] || shut.some((r) => inRect(r, end[0], end[1], 0.2))) return false;
  const seen = new Uint8Array(s.w * s.h), q = [k0];
  seen[k0] = 1;
  const ok = (k: number) => {
    if (!s.open[k]) return false;
    const x = s.box.x0 + ((k % s.w) + 0.5) * CELL, z = s.box.z0 + (Math.floor(k / s.w) + 0.5) * CELL;
    for (const r of shut) if (inRect(r, x, z, 0.22)) return false;
    return true;
  };
  for (let n = 0; n < q.length; n++) {
    const k = q[n], i = k % s.w;
    for (const m of [i > 0 ? k - 1 : -1, i < s.w - 1 ? k + 1 : -1, k - s.w, k + s.w]) {
      if (m < 0 || m >= seen.length || seen[m]) continue;
      seen[m] = 2;
      if (ok(m)) { seen[m] = 1; q.push(m); }
    }
  }
  return (!also || seen[cellOf(s, also[0], also[1])] === 1) && s.doors.every((d) => seen[d] === 1) && s.lifts.every((l) => { const k = cellOf(s, l[0], l[1]); return k < 0 || seen[k] === 1 || !s.open[k]; });
}

export function stackable(down: Shape, up: Shape) {
  for (const a of up.legs) for (const b of down.legs) {
    if (!overlaps(a.r, b.r)) continue;
    const x0 = Math.max(a.r.x0, b.r.x0), x1 = Math.min(a.r.x1, b.r.x1), z0 = Math.max(a.r.z0, b.r.z0), z1 = Math.min(a.r.z1, b.r.z1);
    if (x1 - x0 < 0.02 || z1 - z0 < 0.02) continue;
    for (const x of [x0, x1]) for (const z of [z0, z1]) if (legY(a, x, z) - (legY(b, x, z) - down.rise) < HEADROOM + 0.2) return false;
  }
  return true;
}

export const lowFootprint = (s: Shape) => s.legs.map((l) => l.r);
export const highFootprint = (s: Shape, lid: number) => holesOf(s, lid);

export type Fit = { s: Shape } | { why: string };

export function fitStair(low: End, high: End, at: XZ, rise: number, like: Shape | null, forms: readonly Form[], most = rise, goesOn?: (s: Shape) => boolean): Fit {
  if (rise < 2.2) return { why: `height: the floors are only ${rise.toFixed(1)} m apart` };
  if (rise > 9) return { why: `height: the floors are ${rise.toFixed(1)} m apart` };
  const fit = (h: number, on?: (s: Shape) => boolean, end = 2) => fitRise(low, high, at, rise, like, forms, h, on, end);
  const first = most > rise + 0.3 && !like ? fit(most) : null, wide = first && 's' in first ? first : fit(rise), got = 's' in wide ? wide : fit(rise, undefined, 1);
  if (!goesOn || !('s' in got) || goesOn(got.s)) return got;
  let tries = 0;
  const on = (s: Shape) => tries++ < 6 && goesOn(s), other = fit(sized(first, most, rise), on);
  return 's' in other ? other : got;
}
const sized = (first: Fit | null, most: number, rise: number) => (first && 's' in first ? most : rise);

function fitRise(low: End, high: End, at: XZ, rise: number, like: Shape | null, forms: readonly Form[], sized: number, on: ((s: Shape) => boolean) | undefined, end: number): Fit {
  const lid = Math.min(lidOf(low.p, low.r), rise - 0.15), A = siteOf(low, at), B = siteOf(high, at);
  const a = sums(A), b = sums(B);
  const box = { x0: Math.max(A.box.x0, B.box.x0), z0: Math.max(A.box.z0, B.box.z0), x1: Math.min(A.box.x1, B.box.x1), z1: Math.min(A.box.z1, B.box.z1) };
  if (box.x1 - box.x0 < 0.85 || box.z1 - box.z0 < 0.85) return { why: 'fit: the rooms at both ends of the stair do not overlap' };
  const below = low.under ? highFootprint(low.under, low.lid ?? low.under.rise - 0.3) : [];
  const feet = (s: Shape) => [s.foot, ...sideEnds(s, true)].filter(([x, z]) => {
    const k = cellOf(A, x, z), l = s.legs[0], u = Math.min(l.r.x1, Math.max(l.r.x0, x)), v = Math.min(l.r.z1, Math.max(l.r.z0, z));
    return k >= 0 && A.open[k] >= end && !below.some((h) => [0, 0.25, 0.5, 0.75].some((t) => inRect(h, x + (u - x) * t, z + (v - z) * t)));
  });
  const heads = (s: Shape) => [s.head, ...sideEnds(s, false)].filter(([x, z]) => { const k = cellOf(B, x, z); return k >= 0 && B.open[k] >= end; });
  const holds = (s: Shape) => {
    for (const l of s.legs) if (!a(l.r)) return false;
    for (const h of highFootprint(s, lid)) if (!b(h)) return false;
    if (low.under && s.legs.some((l) => inRect(l.r, low.under!.head[0], low.under!.head[1], 0.2))) return false;
    if (low.under && !stackable(low.under, s)) return false;
    return feet(s).length > 0 && heads(s).length > 0;
  };
  const walks = (s: Shape): Shape | null => {
    const foot = feet(s).find((q) => joined(A, q, [...lowFootprint(s), ...below], low.under?.head));
    const head = foot && heads(s).find((q) => joined(B, q, highFootprint(s, lid)));
    return foot && head ? { ...s, foot, head } : null;
  };
  const seen: Shape[] = [];
  const takes = (w: Shape) => {
    if (!on) return true;
    if (seen.some((o) => o.form === w.form && Math.hypot(o.foot[0] - w.foot[0], o.foot[1] - w.foot[1]) < 0.6 && Math.hypot(o.head[0] - w.head[0], o.head[1] - w.head[1]) < 0.6)) return false;
    seen.push(w);
    return on(w);
  };
  if (like) {
    const s = raised(like, rise), w = pitchOf(s) <= STEEPEST && holds(s) && walks(s);
    if (w && takes(w)) return { s: w };
  }
  const dx = box.x1 - box.x0, dz = box.z1 - box.z0, land = 0.9;
  let held = false, tried = 0;
  for (const form of forms) {
    const list: { s: Shape; k: number; rank: number }[] = [];
    for (const k of [0, 1]) {
      const across = k ? dz : dx, along = k ? dx : dz;
      const back = form === 'straight' || form === 'turn' ? land * 1.5 : land;
      const some = (a: number, b: number, n: number) => {
        const all = shapesFor(sized, a - 0.2, b - 0.2, [form]).map((s) => raised(s, rise)), area = (s: Shape) => (s.box.x1 - s.box.x0) * (s.box.z1 - s.box.z0);
        return low.tight ? all : [...new Set([...all.slice(0, n), ...all.slice().sort((u, v) => area(u) - area(v)).slice(0, 3)])];
      };
      some(across, along - back + 0.1, 8).forEach((s, rank) => list.push({ s, k, rank }));
      some(across - land + 0.1, along, 5).forEach((s, rank) => list.push({ s, k, rank: rank + 3 }));
      some(across, along, 5).forEach((s, rank) => list.push({ s, k, rank: rank + 5 }));
    }
    list.sort((p, q) => p.rank - q.rank);
    tried = 0;
    for (const { s, k } of list) {
      const found: { s: Shape; d: number }[] = [];
      for (const turn of [k, k + 2]) for (const flip of form === 'straight' ? [false] : [false, true]) {
        const t = placed(s, turn, flip, 0, 0), w = t.box.x1, h = t.box.z1;
        const step = low.tight ? CELL : Math.max(0.3, Math.sqrt((dx * dz) / 400)), nx = Math.max(0, Math.floor((dx - w) / step)), nz = Math.max(0, Math.floor((dz - h) / step));
        const xs = new Set([0.1, 0.2, dx - w - 0.1, dx - w - 0.2]), zs = new Set([0.1, 0.2, dz - h - 0.1, dz - h - 0.2]);
        for (let i = 1; i <= nx; i++) xs.add(Math.min(dx - w - 0.1, i * step));
        for (let i = 1; i <= nz; i++) zs.add(Math.min(dz - h - 0.1, i * step));
        for (const x of xs) for (const z of zs) {
          if (x < 0 || z < 0) continue;
          const u = box.x0 + x, v = box.z0 + z;
          if (!t.legs.every(({ r }) => a({ x0: r.x0 + u, z0: r.z0 + v, x1: r.x1 + u, z1: r.z1 + v }))) continue;
          const c = placed(s, turn, flip, u, v);
          if (!holds(c)) continue;
          const edge = Math.min(x, dx - w - x) + Math.min(z, dz - h - z);
          found.push({ s: c, d: Math.hypot(c.foot[0] - at[0], c.foot[1] - at[1]) * 0.3 + edge });
        }
      }
      found.sort((p, q) => p.d - q.d);
      if (found.length) held = true;
      const apart: Shape[] = [];
      for (const c of found) {
        if (apart.some((o) => Math.hypot(o.foot[0] - c.s.foot[0], o.foot[1] - c.s.foot[1]) < 0.5 && Math.hypot(o.head[0] - c.s.head[0], o.head[1] - c.s.head[1]) < 0.5)) continue;
        apart.push(c.s);
        const w = walks(c.s);
        if (w && takes(w)) return { s: w };
        if (apart.length > 10) break;
      }
      if (low.tight) continue;
      if (found.length && ++tried > 8) break;
      if (seen.length >= 6) break;
    }
    if (seen.length >= 6) break;
  }
  return { why: held ? 'fit: every stair that fits would cut off a door of the room' : `fit: no full stair for ${rise.toFixed(1)} m fits the ${dx.toFixed(1)} by ${dz.toFixed(1)} m both floors share` };
}

export function holdsStair(r: PRoom, list: readonly Rect[]) {
  return list.every((l) => [[l.x0, l.z0], [l.x1, l.z1], [l.x1, l.z0], [l.x0, l.z1], [(l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2]]
    .every(([x, z]) => inPoly(r.poly, x, z) && edgeDist(r.poly, x, z) > 0.02) && !r.poly[0].some(([x, z]) => inRect(l, x, z, -0.02)));
}

export function carried(s: Shape, from: Plan['frame'], to: Plan['frame']): Shape | null {
  const at = (q: XZ) => to.toLocal(...from.toWorld(q[0], q[1]));
  const o = at([0, 0]), x = at([1, 0]);
  if (Math.min(Math.abs(x[0] - o[0]), Math.abs(x[1] - o[1])) > 0.03) return null;
  const dir = (d: XZ): XZ => { const e = at(d), u = e[0] - o[0], v = e[1] - o[1]; return Math.abs(u) > Math.abs(v) ? [Math.sign(u), 0] : [0, Math.sign(v)]; };
  const box = (r: Rect) => rectOf([at([r.x0, r.z0]), at([r.x1, r.z1])]);
  return { ...s, legs: s.legs.map((l) => ({ ...l, r: box(l.r), d: dir(l.d) })), foot: at(s.foot), head: at(s.head), box: box(s.box) };
}
