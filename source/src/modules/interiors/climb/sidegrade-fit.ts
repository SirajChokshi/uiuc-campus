

import type { XZ } from '../../../core/data.ts';
import { CATALOG } from '../catalog.ts';
import { inward, itemRect, stairRect, type Item, type Stair } from '../furnish.ts';
import { arrival } from '../gen/stairs.ts';
import { clamp, inPoly, inRect, inset, overlaps, rArea, rCenter, rectOf, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import { isCirculation } from '../kinds.ts';
import type { Cut, Exit, Plan, PRoom } from '../plan.ts';
import { GUARDED, wellsOf, type Rim, type Tread, type Well } from './sidegrade-well.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const EPS = 0.02;
const SLIVER = 1.05;
const NARROW = 1.1;
const SLACK = 0.05;
const FIXED = /pillar|column|pool|ice_surface|dasher|track_surface|stage|court|bleacher|altar|organ|escalator|fountain|reception/;

export const RISER = 0.19, TREAD = 0.28;
const HEADROOM = 1.95;
const HOLDS = 1.15;

interface Grade { rise: number; run: number; land: number; head: number; cost: number }
const GRADES: Grade[] = [
  { rise: 0.18, run: 0.28, land: 1.6, head: 1.2, cost: 0 },
  { rise: 0.19, run: 0.28, land: 1.35, head: 1.0, cost: 3 },
];
const EASY: Grade[] = [
  { rise: 0.17, run: 0.3, land: 0.8, head: 0.6, cost: 0 },
  { rise: RISER, run: TREAD, land: 0.6, head: 0.5, cost: 1 },
  { rise: RISER, run: TREAD, land: 0.4, head: 0.45, cost: 2 },
];
const risers = (h: number, most: number) => Math.max(1, Math.ceil(h / most - 1e-6));

const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const [p, q] = a0 < a1 ? [a0, a1] : [a1, a0];
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const sgn = (d: number) => (d < 2 ? 1 : -1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const beyond = (r: Rect, d: number, from: number, to: number, c0 = lo(r, 1 - (d & 1)), c1 = hi(r, 1 - (d & 1))) => mk(d & 1, front(r, d) + sgn(d) * from, front(r, d) + sgn(d) * to, c0, c1);
const length = (r: Rect, d: number) => hi(r, d & 1) - lo(r, d & 1);
const dirOf = (n: XZ) => (Math.abs(n[0]) > 0.999 ? (n[0] > 0 ? 0 : 2) : Math.abs(n[1]) > 0.999 ? (n[1] > 0 ? 1 : 3) : -1);
const vec = (d: number): XZ => [DX[d], DZ[d]];
const touch = (a: Rect, b: Rect, pad = 0) => overlaps(a, inset(b, -pad));

export const hangs = (it: Item) => !!CATALOG[it.kind]?.hang || !!it.ownLamp || (it.y > 1.9 && !it.solid);
const onWall = (it: Item) => it.y > 0.5 && Math.min(it.w, it.d) < 0.25;

interface Edge { ax: number; at: number; c0: number; c1: number }

class Site {
  plan: Plan; room: PRoom; exit: Exit; d: number;
  edges: Edge[] = [];
  slanted: Rect[] = [];
  keep: Rect[] = [];
  things: { it: Item; r: Rect; cost: number }[] = [];
  others: Rect[] = [];
  high = 0;
  up = false;
  wide = 0;

  constructor(plan: Plan, exit: Exit, stairs: Stair[], avoid: XZ[], others: readonly Well[], drop: number, tight = false) {
    this.plan = plan; this.exit = exit; this.room = plan.rooms[exit.door.a]; this.d = dirOf(exit.door.n);
    this.high = Math.abs(drop); this.up = drop < 0;
    const R = this.room, o = exit.door.at, near = (p: XZ, m = 16) => Math.abs(p[0] - o[0]) < m && Math.abs(p[1] - o[1]) < m;
    for (const ring of R.poly) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], dx = Math.abs(a[0] - b[0]), dz = Math.abs(a[1] - b[1]);
      if (dx < 0.01) this.edges.push({ ax: 0, at: (a[0] + b[0]) / 2, c0: Math.min(a[1], b[1]), c1: Math.max(a[1], b[1]) });
      else if (dz < 0.01) this.edges.push({ ax: 1, at: (a[1] + b[1]) / 2, c0: Math.min(a[0], b[0]), c1: Math.max(a[0], b[0]) });
      else this.slanted.push(rectOf([a, b]));
    }
    for (const q of plan.rooms) if (q !== R && q.area < R.area && overlaps(q.box, R.box) && inPoly(R.poly, ...rCenter(q.inner))) this.keep.push(q.box);
    for (const q of plan.doors) {
      if (q === exit.door || !near(q.at) || (q.a !== R.i && q.b !== R.i)) continue;
      const n = inward(q, R.i), half = q.w / 2 + (q.kind === 'open' ? 0 : 0.15);
      const facing = Math.abs(n[0] * exit.door.n[0] + n[1] * exit.door.n[1]) > 0.7;
      if (tight && !facing && this.high <= GUARDED) continue;
      const deep = (q.gap || 0) + (tight ? (q.kind === 'open' ? 0.1 : facing ? (this.high <= GUARDED ? 0.25 : 0.5) : 0.3) : q.kind === 'exit' ? 1.4 : q.kind === 'open' ? 1.0 : 1.15);
      this.keep.push(rectOf([[q.at[0] - n[1] * half, q.at[1] + n[0] * half], [q.at[0] + n[1] * half + n[0] * deep, q.at[1] - n[0] * half + n[1] * deep]]));
    }
    const around = (p: XZ, m: number) => { if (near(p)) this.keep.push({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m }); };
    const low = tight && this.high <= GUARDED, spot = (p: XZ, m: number) => { if (!low) around(p, tight ? Math.min(m, 0.5) : m); };
    for (const s of stairs) { this.keep.push(stairRect(s, tight ? 0.2 : 0.6)); spot(s.at, 0.8); }
    for (const l of plan.links) { spot(l.spot, 1.0); spot(arrival(plan, l).at, 0.8); if (!stairs.some((s) => s.link.room === l.room)) around(l.at, tight ? 0.8 : 1.2); }
    for (const p of avoid) spot(p, 1.0);
    for (const e of plan.exits) if (e !== exit && !others.some((w) => w.exit === e)) { spot(e.spot, 0.7); if (e.land) spot(e.land, 0.7); }
    for (const w of others) { this.others.push(...w.legs); around(w.top, tight ? 0.4 : 0.7); }
    if (this.up) for (const w of R.walls) for (const c of w.cuts) {
      if (c.kind !== 'window' || c.y0 > this.high + 0.05) continue;
      const sg = w.left === R.i ? 1 : -1, P = (t: number, o: number): XZ => [w.a[0] + w.dx * t - w.dz * sg * o, w.a[1] + w.dz * t + w.dx * sg * o];
      if (near(P(c.t0, 0))) this.keep.push(rectOf([P(c.t0 + 0.05, 0), P(c.t1 - 0.05, 0.3)]));
    }
    for (const it of plan.items) {
      if (!near([it.x, it.z], 20) || hangs(it) || (onWall(it) && !(this.up && it.y < this.high + 0.1))) continue;
      const r = itemRect(it), a = it.w * it.d;
      if (isVehicle(it) || FIXED.test(`${it.kind} ${it.src ?? ''}`) || a > 9) { this.keep.push(inset(r, -0.15)); continue; }
      if (it.room !== R.i) continue;
      this.things.push({ it, r, cost: it.h < 0.05 ? 0 : it.solid ? 0.6 + a * 0.8 : 0.15 });
    }
  }

  inside(x: number, z: number) { return inRect(this.room.box, x, z) && inPoly(this.room.poly, x, z); }

  run(d: number, at: number, c0: number, c1: number, max = 14) {
    const ax = d & 1, s = sgn(d), m = (c0 + c1) / 2;
    for (const c of [c0 + EPS * 2, m, c1 - EPS * 2]) { const p = at + s * EPS * 2; if (!(ax ? this.inside(c, p) : this.inside(p, c))) return 0; }
    let best = max;
    for (const e of this.edges) {
      if (e.ax !== ax || e.c1 < c0 + EPS || e.c0 > c1 - EPS) continue;
      const t = (e.at - at) * s;
      if (t > EPS && t < best) best = t;
    }
    for (const r of this.slanted) {
      if (hi(r, 1 - ax) < c0 + EPS || lo(r, 1 - ax) > c1 - EPS) continue;
      const t0 = ((s > 0 ? lo(r, ax) : hi(r, ax)) - at) * s, t1 = ((s > 0 ? hi(r, ax) : lo(r, ax)) - at) * s;
      if (t1 > EPS) best = Math.min(best, Math.max(0, t0));
    }
    return best;
  }
  free(d: number, at: number, c0: number, c1: number, max = 14) {
    let best = this.run(d, at, c0, c1, max);
    const ax = d & 1, s = sgn(d);
    const stop = (r: Rect, pad: number) => {
      if (hi(r, 1 - ax) + pad < c0 + EPS || lo(r, 1 - ax) - pad > c1 - EPS) return;
      const t0 = ((s > 0 ? lo(r, ax) : hi(r, ax)) - at) * s - pad, t1 = ((s > 0 ? hi(r, ax) : lo(r, ax)) - at) * s + pad;
      if (t1 > EPS) best = Math.min(best, Math.max(0, t0));
    };
    for (const r of this.keep) stop(r, 0);
    for (const r of this.others) stop(r, this.high <= GUARDED ? 0.3 : 1.0);
    return best;
  }
  holds(r: Rect) {
    const q = inset(r, EPS);
    if (![[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1]].every(([x, z]) => this.inside(x, z))) return false;
    for (const e of this.edges) if (e.at > lo(q, e.ax) && e.at < hi(q, e.ax) && e.c1 > lo(q, 1 - e.ax) && e.c0 < hi(q, 1 - e.ax)) return false;
    return !this.slanted.some((k) => overlaps(k, q)) && !this.keep.some((k) => overlaps(k, q)) && !this.others.some((k) => touch(k, q, this.high <= GUARDED ? 0.3 : 1.0));
  }
  clutter(r: Rect, pad: number) {
    let c = 0;
    for (const t of this.things) if (touch(t.r, r, pad)) c += t.cost;
    return c;
  }
}

interface Leg { r: Rect; d: number; n: number }
interface Fit { legs: Leg[]; g: Grade; n: number; cost: number; top: XZ }

export function cutOf(exit: Exit): Cut | undefined {
  const door = exit.door, w = door.wall;
  if (!w || (w.left < 0) === (w.right < 0)) return undefined;
  const t = (door.at[0] - w.a[0]) * w.dx + (door.at[1] - w.a[1]) * w.dz;
  return w.cuts.find((c) => c.kind === 'exit' && t > c.t0 && t < c.t1);
}

export function fitWell(plan: Plan, exit: Exit, drop: number, stairs: Stair[], avoid: XZ[], others: readonly Well[], joins: (legs: Rect[], top: XZ) => boolean, doorway = exit.door.w): Well | string {
  const door = exit.door, cut = cutOf(exit);
  if (!cut) return 'not on an outer wall';
  if (dirOf(door.n) < 0) return 'slanted wall';
  const h = Math.abs(drop), ceil = plan.rooms[door.a].h;
  const head = drop < 0 ? Math.min(cut.y1 - drop, ceil - 0.06, Math.max(ceil - 0.44, h + 2.05)) : cut.y1 - drop;
  if (drop < 0 && head + drop < HEADROOM) return 'no headroom';
  let why = 'no room inside';
  const take = (S: Site, fits: Fit[]) => {
    fits.sort((a, b) => a.cost - b.cost);
    for (const f of fits.slice(0, 6)) {
      if (h <= GUARDED || joins(f.legs.map((l) => l.r), f.top)) return shape(S, cut, f, drop, head);
      why = 'would cut a room off';
    }
    return null;
  };
  const site = (tight = false) => { const s = new Site(plan, exit, stairs, avoid, others, drop, tight); s.wide = Math.min(doorway, door.w) - SLACK; return s; };
  const S = site();
  const straight = (S: Site, grades: Grade[]) => {
    for (const g of grades) { const f = ahead(S, g, risers(h, g.rise)); const w = f && take(S, [f]); if (w) return w; }
    return null;
  };
  const turning = () => {
    for (const g of GRADES) {
      const fits: Fit[] = [];
      search(S, g, risers(h, g.rise), fits);
      const w = take(S, fits);
      if (w) return w;
    }
    return null;
  };
  const deep = h >= 1;
  const w = (deep ? straight(S, [{ rise: 0.18, run: 0.28, land: 1.2, head: 0.8, cost: 0 }]) ?? turning() ?? straight(S, EASY) : straight(S, EASY.slice(0, 2)))
    ?? straight(site(true), EASY.slice(1))
    ?? (!deep && h > GUARDED ? turning() : null);
  if (!w && why === 'no room inside' && S.run(S.d, door.at[S.d & 1], door.at[1 - (S.d & 1)] - S.wide / 2, door.at[1 - (S.d & 1)] + S.wide / 2, 1) < 0.5) return 'no room as wide as the doorway';
  return w ?? why;
}

function ahead(S: Site, g: Grade, n: number): Fit | null {
  const door = S.exit.door, d = S.d, ax = d & 1, at = door.at[ax], mid = door.at[1 - ax], less = ax ? 2 : 3, more = ax ? 0 : 1;
  const half = Math.max(door.w / 2 + 0.1, 0.55), a0 = at + sgn(d) * 0.1, a1 = at + sgn(d) * 0.35;
  const L = S.run(less, mid, Math.min(a0, a1), Math.max(a0, a1), 3), R = S.run(more, mid, Math.min(a0, a1), Math.max(a0, a1), 3);
  const c0 = mid - Math.min(half, L), c1 = mid + Math.min(half, R);
  if (c1 - c0 < Math.max(S.wide, Math.min(door.w, NARROW) - 0.1)) return null;
  const run = Math.max(0, n - 1) * g.run, len = g.land + run;
  const [w0, w1] = widen(S, d, at, len, c0, c1, S.high > GUARDED ? 0.8 : 0.5);
  for (const [p0, p1] of w0 === c0 && w1 === c1 ? [[c0, c1]] : [[w0, w1], [c0, c1]]) {
    if (S.free(d, at, p0, p1, len + 0.1) < len - 1e-6) continue;
    const pad = mk(ax, at, at + sgn(d) * g.land, p0, p1), legs: Leg[] = [{ r: pad, d, n: 0 }, { r: beyond(pad, d, 0, run), d, n }];
    const end = at + sgn(d) * len, m = clamp(mid, p0 + 0.4, Math.max(p0 + 0.4, p1 - 0.4));
    const P = (k: number): XZ => (ax ? [m, end + sgn(d) * k] : [end + sgn(d) * k, m]);
    const room = S.run(d, end, m - 0.35, m + 0.35, g.head + 0.1);
    if (room < g.head && S.plan.roomAt(...P(g.head)) < 0) continue;
    if (room < g.head && !S.plan.doors.some((q) => q !== door && (q.a === S.room.i || q.b === S.room.i) && Math.abs(q.at[ax] - (end + sgn(d) * room)) < 0.3 && Math.abs(q.at[1 - ax] - m) < q.w / 2)) continue;
    const top = P(0.6);
    if (S.others.some((o) => inRect(o, top[0], top[1], 0.2))) continue;
    return { legs, g, n, cost: g.cost, top };
  }
  return null;
}

function widen(S: Site, d: number, at: number, len: number, c0: number, c1: number, most = SLIVER): [number, number] {
  const ax = d & 1, a0 = Math.min(at, at + sgn(d) * len), a1 = Math.max(at, at + sgn(d) * len), left = ax ? 2 : 3, right = ax ? 0 : 1;
  const L = S.run(left, c0, a0, a1, most + 0.1), R = S.run(right, c1, a0, a1, most + 0.1);
  return [L < most && S.free(left, c0, a0, a1, most + 0.1) >= L - EPS ? c0 - L : c0, R < most && S.free(right, c1, a0, a1, most + 0.1) >= R - EPS ? c1 + R : c1];
}

function mouths(S: Site, pad: Rect, e: number, len: number): [number, number][] {
  const ax = e & 1, f = front(pad, e), c0 = lo(pad, 1 - ax), c1 = hi(pad, 1 - ax), cuts = [c0, c1];
  const mark = (c: number) => { if (c > c0 + 0.05 && c < c1 - 0.05) cuts.push(c); };
  for (const q of S.edges) if (q.ax !== ax) { const a = (q.c0 - f) * sgn(e), b = (q.c1 - f) * sgn(e); if (Math.max(a, b) > EPS && Math.min(a, b) < len) mark(q.at); }
  for (const k of S.keep) { const a = (lo(k, ax) - f) * sgn(e), b = (hi(k, ax) - f) * sgn(e); if (Math.max(a, b) > EPS && Math.min(a, b) < len) { mark(lo(k, 1 - ax)); mark(hi(k, 1 - ax)); } }
  cuts.sort((m, n) => m - n);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1];
    if (b - a < 0.01 || S.free(e, f, a, b, len + 0.1) < len - 1e-6) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - a) < 0.02) last[1] = b; else out.push([a, b]);
  }
  return out.filter(([a, b]) => b - a >= Math.max(NARROW - EPS, S.wide));
}

function search(S: Site, g: Grade, n: number, out: Fit[]) {
  const door = S.exit.door, d = S.d, ax = d & 1, cx = 1 - ax, at = door.at[ax], mid = door.at[cx];
  const need = (k: number) => Math.max(0, k - 1) * g.run;
  const hall = isCirculation(S.room.kind);
  const less = cx ? 3 : 2, more = cx ? 1 : 0;
  let budget = 600;

  const sides = (legs: Leg[]) => {
    let cost = 0;
    const last = legs[legs.length - 1];
    for (const l of legs) for (let s = 0; s < 4; s++) {
      if (l === last && s === l.d) continue;
      const p0 = lo(l.r, 1 - (s & 1)), p1 = hi(l.r, 1 - (s & 1)), f = front(l.r, s), m = Math.max(1, Math.ceil((p1 - p0) / 0.5)), w = (p1 - p0) / m;
      for (let i = 0; i < m; i++) {
        const a = p0 + i * w, c = a + w / 2, o = f + sgn(s) * 0.05, x = s & 1 ? c : o, z = s & 1 ? o : c;
        if (legs.some((q) => inRect(q.r, x, z))) continue;
        const gap = S.run(s, f, a + 0.05, a + w - 0.05, 1.0);
        if (gap < EPS) continue;
        if (gap < 0.8) return Infinity;
        cost += w * 0.35;
      }
    }
    return cost;
  };

  const finish = (legs: Leg[], turns: number) => {
    const last = legs[legs.length - 1], e = last.d, f = front(last.r, e), c0 = lo(last.r, 1 - (e & 1)), c1 = hi(last.r, 1 - (e & 1));
    if (S.run(e, f, c0, c1, g.head + 0.1) < g.head) return;
    const head = beyond(last.r, e, 0, g.head);
    if (S.others.some((o) => touch(o, head, 0.3)) || legs.some((l) => overlaps(l.r, inset(head, EPS)))) return;
    let cost = g.cost + turns * 2.5 + S.clutter(head, 0.1) + sides(legs);
    if (cost === Infinity) return;
    legs.forEach((l, i) => {
      cost += rArea(l.r) * 0.25 + S.clutter(l.r, 0.3);
      if (i && l.n && !hall) cost += Math.max(0, (hi(legs[i - 1].r, 1 - (l.d & 1)) - lo(legs[i - 1].r, 1 - (l.d & 1))) - (hi(l.r, 1 - (l.d & 1)) - lo(l.r, 1 - (l.d & 1)))) * 3;
      if (l.n) cost += Math.max(0, 1.5 - (hi(l.r, 1 - (l.d & 1)) - lo(l.r, 1 - (l.d & 1)))) * 4;
    });
    cost += Math.max(0, 2.1 - length(legs[0].r, d)) * 1.5;
    const m = (c0 + c1) / 2, k = f + sgn(e) * 0.7;
    out.push({ legs, g, n, cost, top: e & 1 ? [m, k] : [k, m] });
  };

  const clear = (legs: Leg[], r: Rect, but: Rect) => S.holds(r) && !legs.some((o) => (o.r === but ? overlaps(o.r, inset(r, EPS)) : touch(o.r, r, 0.4)));

  const climb = (legs: Leg[], pad: Rect, came: number, left: number, turns: number, first: boolean) => {
    if (budget-- < 0) return;
    for (const turn of first ? [0, 1, 3] : [1, 3]) {
      const e = (came + turn) & 3, f = front(pad, e), bent = turns + (turn ? 1 : 0), len = need(left);
      const slim = Math.max(NARROW + 0.2, Math.min(1.8, door.w), S.wide + SLACK);
      for (const [m0, m1] of mouths(S, pad, e, len)) {
        const width = m1 - m0, lanes: [number, number][] = [];
        if (width <= Math.max(hall ? 4 : 3.2, slim + 0.8)) lanes.push([m0, m1]);
        if (width > slim + 0.8) {
          lanes.push([m0, m0 + slim], [m1 - slim, m1]);
          if (!turn) { const c = clamp(mid, m0 + slim / 2, m1 - slim / 2); lanes.push([c - slim / 2, c + slim / 2]); }
        }
        for (const [l0, l1] of lanes) {
          const r = beyond(pad, e, 0, len, l0, l1);
          if (clear(legs, r, pad)) finish([...legs, { r, d: e, n: left }], bent);
        }
      }
      if (bent >= 2) continue;
      for (const [m0, m1] of mouths(S, pad, e, 1.5)) {
        const lane = Math.max(2, S.wide + SLACK), most = Math.max(3.2, lane + 0.5);
        const l0 = m1 - m0 > most ? clamp(turn ? m0 : mid - lane / 2, m0, m1 - lane) : m0, l1 = m1 - m0 > most ? l0 + lane : m1;
        const L = S.free(e, f, l0, l1), wall = S.run(e, f, l0, l1), deep = clamp(l1 - l0, 1.3, 1.8);
        const stops: { go: number; deep: number }[] = [];
        if (L >= wall - EPS && wall < 8) stops.push({ go: wall - deep, deep });
        for (const side of [(e + 1) & 3, (e + 3) & 3]) {
          const edge = side < 2 ? l1 : l0;
          for (const q of S.edges) {
            if (q.ax !== (e & 1) || Math.min(Math.abs(q.c0 - edge), Math.abs(q.c1 - edge)) > 0.05) continue;
            const go = (q.at - f) * sgn(e);
            if (go < -EPS || go > 7) continue;
            const probe = side < 2 ? [edge + 0.1, edge + 0.5] : [edge - 0.5, edge - 0.1];
            const mouth = S.run(e, q.at, probe[0], probe[1], 3);
            if (mouth >= NARROW - EPS) stops.push({ go: Math.max(0, go), deep: mouth < 2.6 ? mouth : 1.8 });
          }
        }
        const half = Math.max(2, Math.round(left / 2));
        stops.push({ go: need(half), deep });
        for (const st of stops) {
          if (st.go < -EPS || st.go + st.deep > L + EPS) continue;
          let k = st.go < g.run - EPS ? 0 : Math.min(left - 2, Math.floor(st.go / g.run + 1e-6) + 1);
          if (k < 2) k = 0;
          const run = k ? need(k) : st.go;
          const rest = st.deep + (st.go - run);
          if (k && st.go - run > 1.2) continue;
          if (!k && (run < 0.2 || !turn)) continue;
          const a = beyond(pad, e, 0, run, l0, l1), b = beyond(pad, e, run, run + rest, l0, l1);
          if (!clear(legs, a, pad) || !clear(legs, b, pad)) continue;
          climb([...legs, { r: a, d: e, n: k }, { r: b, d: e, n: 0 }], b, e, left - k, bent, false);
        }
      }
    }
  };

  const half = Math.max(door.w / 2 + 0.1, 0.75), a0 = at + sgn(d) * 0.3, a1 = at + sgn(d) * 1.0;
  const L = S.run(less, mid, Math.min(a0, a1), Math.max(a0, a1)), R = S.run(more, mid, Math.min(a0, a1), Math.max(a0, a1));
  const c0 = mid - Math.min(half, L), c1 = mid + Math.min(half, R);
  if (c1 - c0 < Math.max(S.wide, Math.min(door.w, NARROW) - 0.05)) return;
  const room = S.free(d, at, c0, c1), wall = S.run(d, at, c0, c1);
  const depths = new Set<number>(g.cost ? [g.land] : [g.land, 2.1]);
  if (wall < g.land + 2 && room >= wall - EPS) depths.add(wall);
  if (g.cost) depths.add(1.2);
  for (const q of S.edges) {
    if (q.ax !== ax) continue;
    const go = (q.at - at) * sgn(d);
    for (const [edge, s] of [[mid - L, -1], [mid + R, 1]]) {
      if (go < 0.3 || go > 5 || Math.abs(edge - mid) > 4 || Math.min(Math.abs(q.c0 - edge), Math.abs(q.c1 - edge)) > 0.05) continue;
      const mouth = S.run(d, q.at, s > 0 ? edge + 0.1 : edge - 0.5, s > 0 ? edge + 0.5 : edge - 0.1, 3);
      if (mouth >= NARROW - EPS) depths.add(go + (mouth < 2.6 ? mouth : 1.8));
    }
  }
  for (const deep of depths) {
    if (deep < 1.15 || deep > room + EPS || deep > 7) continue;
    const [w0, w1] = widen(S, d, at, deep, c0, c1, hall ? 3 : SLIVER);
    for (const [p0, p1] of w0 === c0 && w1 === c1 ? [[c0, c1]] : [[w0, w1], [c0, c1]]) {
      const pad = mk(ax, at, at + sgn(d) * deep, p0, p1);
      if (S.holds(pad)) climb([{ r: pad, d, n: 0 }], pad, d, n, 0, true);
    }
  }
}

function shape(S: Site, cut: Cut, f: Fit, drop: number, head: number): Well {
  const rise = Math.abs(drop) / f.n, by = drop / f.n, treads: Tread[] = [], path: XZ[] = [];
  let k = 0, width = Infinity;
  for (const l of f.legs) {
    const len = length(l.r, l.d), back = front(l.r, (l.d + 2) & 3), c0 = lo(l.r, 1 - (l.d & 1)), c1 = hi(l.r, 1 - (l.d & 1));
    if (!l.n) treads.push({ r: l.r, y: -drop + k * by, up: vec(l.d), flat: true });
    else {
      const m = l.n - 1, step = len / m;
      width = Math.min(width, c1 - c0);
      for (let i = 0; i < m; i++) treads.push({ r: mk(l.d & 1, back + sgn(l.d) * i * step, back + sgn(l.d) * (i + 1) * step, c0, c1), y: -drop + (++k) * by, up: vec(l.d), flat: false });
      k++;
    }
    path.push(rCenter(l.r));
  }
  path.push(f.top);
  const legs = f.legs.map((l) => l.r), pad = legs[0], door = S.exit.door, d = S.d, ax = d & 1;
  const go = f.legs[1].d, lane = rCenter(f.legs[1].r);
  const deep = length(pad, d), into = clamp(deep - 0.55, Math.min(0.9, deep - 0.4), 2.2);
  const stand: XZ = [0, 0];
  stand[ax] = door.at[ax] + sgn(d) * (go === d ? into : Math.max(0.9, (lane[ax] - door.at[ax]) * sgn(d)));
  stand[1 - ax] = go === d ? clamp(lane[1 - ax], lo(pad, 1 - ax) + 0.5, hi(pad, 1 - ax) - 0.5) : door.at[1 - ax];
  const lands = deep >= HOLDS - 1e-6, run = f.legs.length === 2 && go === d ? deep + length(legs[1], d) : 0;
  if (!lands) { stand[0] = f.top[0]; stand[1] = f.top[1]; path[0] = rCenter(pad); } else path[0] = stand;
  const solid = legs.filter((r) => rArea(r) > 1e-6), pts = solid.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]]);
  return { exit: S.exit, cut, room: S.room.i, drop, rise, n: f.n, tread: f.g.run, width, head, run, lands, treads, legs: solid, rims: rimsOf(S, treads, f.legs[f.legs.length - 1]), box: rectOf(pts), stand, face: vec(go), top: f.top, path };
}

function rimsOf(S: Site, treads: Tread[], last: Leg): Rim[] {
  const out: Rim[] = [], door = S.exit.door, dax = S.d & 1, head = front(last.r, last.d);
  treads.forEach((t, of) => {
    for (let s = 0; s < 4; s++) {
      const ax = s & 1, cx = 1 - ax, at = front(t.r, s);
      let open: [number, number][] = [[lo(t.r, cx), hi(t.r, cx)]];
      for (const o of treads) {
        if (o === t || Math.abs(front(o.r, (s + 2) & 3) - at) > 1e-4) continue;
        const a = lo(o.r, cx), b = hi(o.r, cx);
        open = open.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : [[p, Math.min(q, a)], [Math.max(p, b), q]].filter(([m, n]) => n - m > 1e-3) as [number, number][]));
      }
      for (const [p, q] of open) {
        const cuts = [p, q];
        for (const e of S.edges) if (e.ax === ax && Math.abs(e.at - at) < 0.05) for (const c of [e.c0, e.c1]) if (c > p + 0.01 && c < q - 0.01) cuts.push(c);
        const isDoor = s === ((S.d + 2) & 3) && Math.abs(at - door.at[dax]) < 0.01;
        if (isDoor) for (const c of [door.at[cx] - door.w / 2, door.at[cx] + door.w / 2]) if (c > p + 0.01 && c < q - 0.01) cuts.push(c);
        cuts.sort((m, n) => m - n);
        for (let i = 0; i + 1 < cuts.length; i++) {
          const m = (cuts[i] + cuts[i + 1]) / 2, P = (c: number, o = 0): XZ => (ax ? [c, at + sgn(s) * o] : [at + sgn(s) * o, c]);
          const [a, b] = s === 0 || s === 3 ? [P(cuts[i]), P(cuts[i + 1])] : [P(cuts[i + 1]), P(cuts[i])];
          out.push({ a, b, out: vec(s), y: t.y, of, walled: !S.inside(...P(m, 0.08)), head: s === last.d && Math.abs(at - head) < 1e-4, door: isDoor && Math.abs(m - door.at[cx]) < door.w / 2 });
        }
      }
    }
  });
  return out;
}

function displaced(plan: Plan, w: Well): Set<Item> {
  const gone = new Set<Item>(), mine = plan.items.filter((it) => it.room === w.room && !hangs(it));
  const head: Rect = { x0: w.top[0] - 0.8, z0: w.top[1] - 0.8, x1: w.top[0] + 0.8, z1: w.top[1] + 0.8 };
  for (const it of mine) {
    const r = itemRect(it);
    if (onWall(it)) { if ((Math.min(it.w, it.d) > 0.12 || it.y < -w.drop + 0.1) && w.legs.some((l) => touch(l, r, 0.1))) gone.add(it); continue; }
    if (w.legs.some((l) => touch(l, r, 0.25)) || (it.solid && overlaps(head, r))) gone.add(it);
  }
  const hosts = [...gone].filter((it) => it.solid && it.y < 0.3);
  for (const h of hosts) {
    const r = itemRect(h);
    for (const it of mine) {
      if (gone.has(it) || onWall(it)) continue;
      if (it.y > 0.3 ? inRect(r, it.x, it.z, 0.05) : !it.solid && it.seat && inRect(r, it.x, it.z, 0.6)) gone.add(it);
    }
  }
  return gone;
}

export function clearWells(plan: Plan): Set<Item> {
  const gone = new Set(wellsOf(plan).flatMap((w) => ((w as { whole?: boolean }).whole ? [] : [...displaced(plan, w)])));
  if (!gone.size) return gone;
  plan.items = plan.items.filter((it) => !gone.has(it));
  const freed = [...gone].filter((it) => it.solid).map((it) => inset(itemRect(it), -0.3 - plan.grid.cell));
  for (const r of freed) plan.grid.forRect(r, (k) => { if (plan.block[k] === 2) plan.block[k] = 0; });
  for (const it of plan.items) if (it.solid && freed.some((r) => touch(r, itemRect(it), 0.3))) plan.grid.forRect(inset(itemRect(it), -0.3), (k) => { if (!plan.block[k] && plan.cellRoom[k] >= 0 && !plan.lanes.has(k)) plan.block[k] = 2; });
  const now = plan.flood(plan.starts());
  for (let k = 0; k < now.length; k++) if (plan.reach[k] && plan.free(k)) now[k] = 1;
  plan.reach = now;
  return gone;
}

export type WellLeg = Leg;
export function siteOf(plan: Plan, exit: Exit, drop: number, stairs: Stair[] = [], avoid: XZ[] = [], others: readonly Well[] = [], doorway = exit.door.w) {
  if (dirOf(exit.door.n) < 0) return null;
  const S = new Site(plan, exit, stairs, avoid, others, drop, true);
  S.wide = Math.min(doorway, exit.door.w) - SLACK;
  return S;
}
export function wellFrom(plan: Plan, exit: Exit, drop: number, legs: WellLeg[], top: XZ, run = TREAD, head?: number): Well | null {
  const cut = cutOf(exit), n = legs.reduce((s, l) => s + l.n, 0);
  if (!cut || legs.length < 2 || !n || dirOf(exit.door.n) < 0) return null;
  const S = new Site(plan, exit, [], [], [], drop, true), h = Math.abs(drop), ceil = plan.rooms[exit.door.a].h;
  return shape(S, cut, { legs, g: { rise: h / n, run, land: length(legs[0].r, S.d), head: 0.5, cost: 0 }, n, cost: 0, top }, drop, head ?? (drop < 0 ? Math.min(cut.y1 - drop, ceil - 0.06) : cut.y1 - drop));
}
