
import type { XZ } from '../../../core/data.ts';
import { BODY, Shell, along, onWall } from '../climb/clear-b-body.ts';
import { hangs } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Rim, type Tread, type Well } from '../climb/sidegrade-well.ts';
import { inward, itemRect, stairRect, type Stair } from '../furnish.ts';
import { clamp, inPoly, inRect, inset, overlaps, rArea, rCenter, rectOf, segDist, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Cut, Door, Exit, Plan, PRoom, Wall } from '../plan.ts';
import { apron, clearOut, movable, moveDoor, openDoor, openWall, placesFor, shutDoor, snapshot, type Place } from './walkin-rest-room2-doors.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
export const RISER = 0.19, TREAD = 0.28;
const EPS = 0.03, FIXED = /pillar|column|pool|ice_surface|dasher|stage|court|bleacher|altar|organ|escalator/;
const SHUN = /^(reserved|stairs|elevator|pool|garage|stage|restroom|bathroom)$/;
const HEADROOM = 1.95;
const PASSAGE = 1.0;

const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const [p, q] = a0 < a1 ? [a0, a1] : [a1, a0];
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const sgn = (d: number) => (d < 2 ? 1 : -1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const beyond = (r: Rect, d: number, from: number, to: number, c0 = lo(r, 1 - (d & 1)), c1 = hi(r, 1 - (d & 1))) => mk(d & 1, front(r, d) + sgn(d) * from, front(r, d) + sgn(d) * to, c0, c1);
const length = (r: Rect, d: number) => hi(r, d & 1) - lo(r, d & 1);
const pt = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
const vec = (d: number): XZ => [DX[d], DZ[d]];
const dirOf = (n: XZ) => (Math.abs(n[0]) > 0.99 ? (n[0] > 0 ? 0 : 2) : Math.abs(n[1]) > 0.99 ? (n[1] > 0 ? 1 : 3) : -1);
const touch = (a: Rect, b: Rect, pad = 0) => overlaps(a, inset(b, -pad));
const box = (p: XZ, m: number): Rect => ({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m });
const risers = (h: number, most: number) => Math.max(1, Math.ceil(h / most - 1e-6));

interface Leg { r: Rect; d: number; n: number }
interface Cand { legs: Leg[]; run: number; n: number; top: XZ; cost: number; moves: Door[] }
interface Edge { ax: number; at: number; c0: number; c1: number }
interface Seg { a: XZ; b: XZ; r: Rect }

export interface Around { stairs: Stair[]; avoid: XZ[]; others: readonly Well[] }

export interface Carry { reach: number; lean: number; half: number; through: boolean;   off: number }
const carries = new WeakMap<Well, Carry>();
export const carryOf = (w: Well) => carries.get(w);

class Site {
  plan: Plan; room: PRoom; exit: Exit; d: number; high: number; up: boolean; wide: number; least: number; shell: Shell;
  rooms: PRoom[];
  edges: Edge[] = []; slanted: Seg[] = []; hard: Rect[] = []; soft: { d: Door; r: Rect }[] = []; things: { r: Rect; cost: number }[] = [];
  fixed: Rect[] = [];
  give = false; tight = false;

  constructor(plan: Plan, exit: Exit, drop: number, width: number, A: Around, spread: boolean | number, tight = false) {
    this.plan = plan; this.exit = exit; this.room = plan.rooms[exit.door.a]; this.d = dirOf(exit.door.n);
    this.high = Math.abs(drop); this.up = drop < 0; this.wide = Math.min(width, exit.door.w); this.least = Math.max(0.9, this.wide - 0.06);
    this.shell = new Shell(plan); this.tight = tight;
    const R = this.room, o = exit.door.at, near = (p: XZ, m = 14) => Math.abs(p[0] - o[0]) < m && Math.abs(p[1] - o[1]) < m;
    const zone = box(o, 14), low = this.high <= GUARDED;
    this.rooms = [R];
    if (spread) for (const q of R.doors) {
      const r = plan.rooms[q.a === R.i ? q.b : q.a];
      if (q.kind === 'open' && !q.gap && r && r.reached && (spread === true || r.i === spread) && !SHUN.test(r.kind) && !r.faces && near(q.at, 8 + q.w / 2) && !this.rooms.includes(r)) this.rooms.push(r);
    }
    const mine = (i: number) => this.rooms.some((r) => r.i === i);
    const edge = (a: XZ, b: XZ) => {
      const r = rectOf([a, b]);
      if (!overlaps(inset(r, -0.1), zone)) return;
      const dx = r.x1 - r.x0, dz = r.z1 - r.z0;
      if (dx < 0.01 || (dx < 0.25 && dx < dz * 0.04)) this.edges.push({ ax: 0, at: (a[0] + b[0]) / 2, c0: r.z0, c1: r.z1 });
      else if (dz < 0.01 || (dz < 0.25 && dz < dx * 0.04)) this.edges.push({ ax: 1, at: (a[1] + b[1]) / 2, c0: r.x0, c1: r.x1 });
      else this.slanted.push({ a, b, r });
    };
    if (this.rooms.length === 1) {
      for (const ring of R.poly) for (let i = 0; i < ring.length; i++) edge(ring[i], ring[(i + 1) % ring.length]);
      for (const q of plan.rooms) if (q !== R && q.area < R.area && overlaps(q.box, R.box) && inPoly(R.poly, ...rCenter(q.inner))) this.hard.push(q.box);
    } else {
      for (const w of this.shell.walls(o[0], o[1], 14)) {
        if (!mine(w.left) && !mine(w.right)) continue;
        if (mine(w.left) && mine(w.right)) {
          let t = 0;
          for (const c of w.cuts.filter((c) => c.kind === 'open' && c.y0 < 0.1).sort((m, n) => m.t0 - n.t0)) { if (c.t0 > t + 0.01) edge(onWall(w, t), onWall(w, c.t0)); t = Math.max(t, c.t1); }
          if (w.len > t + 0.01) edge(onWall(w, t), w.b);
        } else edge(w.a, w.b);
      }
    }
    for (const q of plan.doors) {
      if (q === exit.door || !near(q.at) || q.kind === 'open') continue;
      const i = mine(q.a) ? q.a : mine(q.b) ? q.b : -1;
      if (i < 0) continue;
      const n = inward(q, i), facing = Math.abs(n[0] * exit.door.n[0] + n[1] * exit.door.n[1]) > 0.7;
      if (low && !facing) continue;
      const r = apron(q, i, facing ? (low ? 0.3 : 0.6) : tight ? 0.8 : PASSAGE, facing ? 0.05 : tight ? -0.15 : -0.05);
      if (movable(plan, q)) this.soft.push({ d: q, r }); else this.hard.push(r);
    }
    for (const s of A.stairs) { this.fixed.push(stairRect(s, 0.25)); this.hard.push(stairRect(s, 0.1)); if (near(s.at)) this.hard.push(box(s.at, 0.4)); }
    for (const l of plan.links) {
      if (near(l.spot) && mine(plan.roomAt(...l.spot))) this.hard.push(box(l.spot, 0.4));
      if (near(l.at) && this.inside(...l.at) && !A.stairs.some((s) => s.link.room === l.room)) this.hard.push(box(l.at, 0.8));
    }
    if (!low) for (const p of A.avoid) if (near(p)) this.hard.push(box(p, 0.4));
    for (const w of A.others) { for (const l of w.legs) this.hard.push(inset(l, low ? -0.2 : -0.8)); this.hard.push(box(w.top, 0.5)); }
    if (this.up && !low) for (const r of this.rooms) for (const w of r.walls) for (const c of w.cuts) {
      if (c.kind !== 'window' || c.y0 > this.high + 0.05 || !near(onWall(w, c.t0))) continue;
      this.hard.push(rectOf([onWall(w, c.t0 + 0.05), onWall(w, c.t1 - 0.05, w.left === r.i ? 0.3 : -0.3)]));
    }
    for (const it of plan.items) {
      if (!near([it.x, it.z], 16) || hangs(it) || !it.solid) continue;
      const r = itemRect(it);
      if (FIXED.test(`${it.kind} ${it.src ?? ''}`)) { this.hard.push(inset(r, -0.1)); continue; }
      if (mine(it.room)) this.things.push({ r, cost: 0.3 + it.w * it.d * 0.4 });
    }
  }

  inside(x: number, z: number) {
    if (this.rooms.length === 1) return inRect(this.room.box, x, z) && inPoly(this.room.poly, x, z);
    const i = this.plan.roomAt(x, z);
    return this.rooms.some((r) => r.i === i);
  }

  run(d: number, at: number, c0: number, c1: number, max = 12) {
    const ax = d & 1, s = sgn(d), m = Math.min(0.06, (c1 - c0) / 3);
    for (const c of [c0 + m, (c0 + c1) / 2, c1 - m]) if (!this.inside(...pt(ax, at + s * 0.08, c))) return 0;
    let best = max;
    for (const e of this.edges) {
      if (e.ax !== ax || e.c1 < c0 + m || e.c0 > c1 - m) continue;
      const t = (e.at - at) * s;
      if (t > 0.08 && t < best) best = t;
    }
    for (const { a, b, r } of this.slanted) {
      const cx = 1 - ax, p = Math.max(lo(r, cx), c0 + m), q = Math.min(hi(r, cx), c1 - m);
      if (q < p) continue;
      const on = (c: number) => (a[ax] + ((b[ax] - a[ax]) * (c - a[cx])) / (b[cx] - a[cx]) - at) * s;
      const t0 = Math.min(on(p), on(q)), t1 = Math.max(on(p), on(q));
      if (t1 > 0.08) best = Math.min(best, Math.max(0, t0));
    }
    return best;
  }
  fits(r: Rect) {
    const q = inset(r, 0.06);
    if (q.x1 <= q.x0 || q.z1 <= q.z0) return this.inside(...rCenter(r));
    if (![[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1]].every(([x, z]) => this.inside(x, z))) return false;
    for (const e of this.edges) if (e.at > lo(q, e.ax) + 0.03 && e.at < hi(q, e.ax) - 0.03 && e.c1 > lo(q, 1 - e.ax) + 0.03 && e.c0 < hi(q, 1 - e.ax) - 0.03) return false;
    for (const s of this.slanted) if (overlaps(s.r, q)) {
      const n = Math.ceil(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / 0.1);
      for (let i = 0; i <= n; i++) if (inRect(q, s.a[0] + ((s.b[0] - s.a[0]) * i) / n, s.a[1] + ((s.b[1] - s.a[1]) * i) / n)) return false;
    }
    return true;
  }
  holds(r: Rect) {
    const k = inset(r, EPS);
    return this.fits(r) && !this.hard.some((h) => overlaps(h, k)) && (this.give || !this.soft.some((h) => overlaps(h.r, k)));
  }
  onward(p: XZ, d: number, deep: number) {
    for (let t = 0.3; t <= deep + 1e-6; t += 0.1) {
      const x = p[0] + DX[d] * t, z = p[1] + DZ[d] * t;
      if (this.plan.roomAt(x, z) < 0 || this.shell.room(x, z, 0.4) < BODY + 0.06) return false;
    }
    return true;
  }
}

function mouths(S: Site, pad: Rect, e: number, len: number): [number, number][] {
  const ax = e & 1, f = front(pad, e), c0 = lo(pad, 1 - ax), c1 = hi(pad, 1 - ax), cuts = [c0, c1], L = Math.max(len, 0.3);
  const mark = (c: number) => { if (c > c0 + 0.04 && c < c1 - 0.04) cuts.push(c); };
  const within = (a: number, b: number) => Math.max(a, b) > 0.05 && Math.min(a, b) < L;
  for (const q of S.edges) if (q.ax !== ax && within((q.c0 - f) * sgn(e), (q.c1 - f) * sgn(e))) mark(q.at);
  for (const k of [...S.hard, ...S.slanted.map((q) => q.r), ...(S.give ? [] : S.soft.map((q) => q.r))]) if (within((lo(k, ax) - f) * sgn(e), (hi(k, ax) - f) * sgn(e))) { mark(lo(k, 1 - ax)); mark(hi(k, 1 - ax)); }
  cuts.sort((m, n) => m - n);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1];
    if (b - a < 0.02 || !S.holds(beyond(pad, e, 0, L, a, b))) continue;
    const last = out[out.length - 1];
    if (last && Math.abs(last[1] - a) < 0.02) last[1] = b; else out.push([a, b]);
  }
  return out.filter(([a, b]) => b - a >= S.least - 1e-6);
}

function search(S: Site, n: number, run: number, base: number, out: Cand[]) {
  const door = S.exit.door, d = S.d, ax = d & 1, cx = 1 - ax, at = door.at[ax], mid = door.at[cx];
  const less = cx ? 3 : 2, more = cx ? 1 : 0, need = (k: number) => Math.max(0, k - 1) * run;
  const guard = S.high > GUARDED, lane = Math.max(S.least, S.wide) + 0.02, total = need(n);
  let budget = 1500;
  const span = (a: number, b: number): [number, number] => [Math.min(at + sgn(d) * a, at + sgn(d) * b), Math.max(at + sgn(d) * a, at + sgn(d) * b)];
  const strip = (a: number, b: number, c0: number, c1: number) => mk(ax, at + sgn(d) * a, at + sgn(d) * b, c0, c1);
  const L = S.run(less, mid, ...span(0.1, 0.4), 6), R = S.run(more, mid, ...span(0.1, 0.4), 6);
  if (L + R < S.least - 0.02) return;
  const half = Math.max(lane / 2 + 0.05, Math.min(door.w / 2, lane / 2 + 0.3));
  const place = (l: number, r: number, h: number): [number, number] => {
    if (h > l) return [mid - l, Math.min(mid + r, mid - l + 2 * h)];
    if (h > r) return [Math.max(mid - l, mid + r - 2 * h), mid + r];
    return [mid - h, mid + h];
  };
  const [c0, c1] = place(L, R, half);
  const widen = (from: number, len: number, p0: number, p1: number): [number, number] => {
    const [a, b] = span(from, from + Math.max(len, 0.3)), most = guard ? 0.9 : 0.5;
    const l = S.run(less, p0, a, b, most + 0.1), r = S.run(more, p1, a, b, most + 0.1);
    return [l < most ? p0 - l : p0, r < most ? p1 + r : p1];
  };

  const finish = (legs: Leg[], turns: number) => {
    const last = legs[legs.length - 1], e = last.d;
    if (legs.length === 2 && e !== d) {
      const pad = legs[0].r, back = (e + 2) & 3, keepTo = sgn(e) > 0 ? Math.max(lo(pad, cx), c0) : Math.min(hi(pad, cx), c1);
      const cut = sgn(e) > 0 ? strip(0, length(pad, d), keepTo, hi(pad, cx)) : strip(0, length(pad, d), lo(pad, cx), keepTo);
      if (front(cut, back) !== front(pad, back)) legs = [{ ...legs[0], r: cut }, last];
    }
    const f = front(last.r, e), q0 = lo(last.r, 1 - (e & 1)), q1 = hi(last.r, 1 - (e & 1));
    const aim = legs.length === 2 && e === d ? clamp(mid, q0 + 0.45, Math.max(q0 + 0.45, q1 - 0.45)) : (q0 + q1) / 2;
    const deep = guard && !S.tight ? 1.0 : 0.7;
    const m = [aim, (q0 + q1) / 2, q0 + 0.45, q1 - 0.45].find((c) => S.onward(pt(e & 1, f, c), e, deep));
    if (m === undefined) return;
    const head = beyond(last.r, e, 0, 0.7, m - 0.35, m + 0.35);
    if (legs.some((l) => l !== last && overlaps(l.r, inset(head, EPS))) || S.fixed.some((k) => overlaps(k, head))) return;
    const moves = S.give ? S.soft.filter((q) => legs.some((l) => overlaps(q.r, inset(l.r, EPS)))).map((q) => q.d) : [];
    if (moves.length > 3) return;
    if (legs.length > 2 && (legs[1].d === d)) {
      const pad = legs[0].r, fl = legs[1].r, q = strip(0, length(pad, d), Math.min(lo(fl, cx), Math.max(lo(pad, cx), c0)), Math.max(hi(fl, cx), Math.min(hi(pad, cx), c1)));
      legs = [{ ...legs[0], r: q }, ...legs.slice(1)];
    }
    let cost = base + turns * 3 + (legs.length > 2 ? 4 : 0) + moves.length * 5 + Math.abs(m - aim) + Math.max(0, S.wide - (q1 - q0)) * 10;
    if (!turns) {
      const off = Math.max(0, Math.abs((q0 + q1) / 2 - mid) - Math.max(0, (q1 - q0) / 2 - 0.45));
      if (off > (S.tight ? 1.2 : 0.8) || (off > 0.3 && length(legs[0].r, d) < 0.75)) return;
      if (off > 0.2) cost += Math.max(0, 1.2 - length(legs[0].r, d)) * 4;
      cost += off * 5 + Math.max(0, hi(legs[0].r, cx) - lo(legs[0].r, cx) - (q1 - q0)) * 1.5;
    }
    for (const l of legs) {
      cost += rArea(l.r) * 0.4;
      for (const t of S.things) if (touch(t.r, l.r, 0.2)) cost += t.cost;
      if (guard) for (const s of [(l.d + 1) & 3, (l.d + 3) & 3]) {
        const g = S.run(s, front(l.r, s), lo(l.r, 1 - (s & 1)), Math.max(hi(l.r, 1 - (s & 1)), lo(l.r, 1 - (s & 1)) + 0.2), 1.2);
        if (g > 0.1) cost += g < PASSAGE ? (S.tight ? 2 : 4) : 0.3;
      }
    }
    if (guard && !S.onward(pt(e & 1, f, m), e, 1.3)) cost += 3;
    for (const t of S.things) if (touch(t.r, head, 0.2)) cost += t.cost;
    cost += Math.max(0, 1.0 - length(legs[0].r, d)) * 6;
    out.push({ legs, run, n, top: pt(e & 1, f + sgn(e) * 0.6, m), cost, moves });
  };
  const clear = (legs: Leg[], r: Rect, but: Rect) => S.holds(r) && !legs.some((o) => (o.r === but ? overlaps(o.r, inset(r, EPS)) : touch(o.r, r, 0.3)));
  const lanes = (m0: number, m1: number, aim: number): [number, number][] => {
    const w = m1 - m0, l: [number, number][] = [];
    if (w <= lane + 1.4) l.push([m0, m1]);
    if (w > lane + 0.2) { const c = clamp(aim, m0 + lane / 2, m1 - lane / 2); l.push([c - lane / 2, c + lane / 2], [m0, m0 + lane], [m1 - lane, m1]); }
    return l;
  };

  for (const land of guard ? (S.tight ? [1.2, 1.0, 0.8, 0.6, 0.45] : [1.2, 1.0, 0.8, 0.6]) : [0.8, 0.6, 0.45]) {
    const len = land + total, l = S.run(less, mid, ...span(0.1, len), 6), r = S.run(more, mid, ...span(0.1, len), 6);
    if (l + r >= S.least - 0.02) {
      const [p0, p1] = place(l, r, half);
      for (const [a, b] of [widen(0, len, p0, p1), [p0, p1], place(l, r, S.least / 2)]) {
        if (S.holds(strip(0, len, a, b))) { finish([{ r: strip(0, land, a, b), d, n: 0 }, { r: strip(land, len, a, b), d, n }], 0); break; }
      }
    }
    if (land >= 0.8) {
      const l2 = S.run(less, mid, ...span(0.1, land), 3), r2 = S.run(more, mid, ...span(0.1, land), 3), pad = strip(0, land, mid - l2, mid + r2);
      if (l2 + r2 > lane + 0.2 && S.holds(pad)) for (const [m0, m1] of mouths(S, pad, d, total)) for (const [a, b] of lanes(m0, m1, mid)) {
        const o0 = Math.min(a, Math.max(mid - half, mid - l2)), o1 = Math.max(b, Math.min(mid + half, mid + r2)), [w0, w1] = widen(0, land, o0, o1);
        for (const q of [strip(0, land, w0, w1), strip(0, land, o0, o1)]) if (S.holds(q)) { finish([{ r: q, d, n: 0 }, { r: strip(land, len, a, b), d, n }], 0); break; }
      }
    }
  }
  if (n < 2 || (!guard && out.length)) return;

  const climb = (legs: Leg[], pad: Rect, came: number, left: number, turns: number, first: boolean) => {
    if (budget-- < 0) return;
    for (const turn of first ? [1, 3, 0] : [1, 3]) {
      const e = (came + turn) & 3, bent = turns + (turn ? 1 : 0), len = need(left), f = front(pad, e);
      const aim = turn || !first ? (lo(pad, 1 - (e & 1)) + hi(pad, 1 - (e & 1))) / 2 : mid;
      if (turn || !first) for (const [m0, m1] of mouths(S, pad, e, len)) for (const [l0, l1] of lanes(m0, m1, aim)) {
        const r = beyond(pad, e, 0, len, l0, l1);
        if (clear(legs, r, pad)) finish([...legs, { r, d: e, n: left }], bent);
      }
      if (bent >= 2 || !guard) continue;
      for (const [m0, m1] of mouths(S, pad, e, 0.6)) for (const [l0, l1] of lanes(m0, m1, aim).slice(0, 2)) {
        const reach = S.run(e, f, l0, l1, 8), deep = Math.max(lane, 1.1), stops = new Set<number>([reach - deep, need(Math.ceil(left / 2))]);
        for (const q of S.edges) if (q.ax === (e & 1)) { const go = (q.at - f) * sgn(e); if (go > 0.2 && go < reach) { stops.add(go); stops.add(go - deep); } }
        for (const go of stops) {
          if (go < 0.2 || go + deep > reach + 1e-6 || go > 6) continue;
          let k = go < run - 1e-6 ? 0 : Math.min(left - 2, Math.floor(go / run + 1e-6) + 1);
          if (k < 2) k = 0;
          for (const kk of k ? [k, 0] : [0]) {
            const a = kk ? need(kk) : go;
            if (kk && go - a > 1.5) continue;
            const A = beyond(pad, e, 0, a, l0, l1), B = beyond(pad, e, a, go + deep, l0, l1);
            if (clear(legs, A, pad) && clear(legs, B, pad)) climb([...legs, { r: A, d: e, n: kk }, { r: B, d: e, n: 0 }], B, e, left - kk, bent, false);
          }
        }
      }
    }
  };
  const wall = S.run(d, at, c0, c1, 8), depths = new Set<number>([Math.max(1.05, lane), 1.4, 1.8, 2.4, 3.2, wall]);
  for (const q of S.edges) if (q.ax === ax) { const go = (q.at - at) * sgn(d); if (go > 0.3 && go < 5) { depths.add(go); depths.add(go + Math.max(1.05, lane)); } }
  if (wall - PASSAGE > 1) depths.add(wall - PASSAGE - 0.05);
  for (const deep of depths) {
    if (deep < 1.0 - 1e-6 || deep > wall + 1e-6 || deep > 6) continue;
    const [a, b] = span(0.05, deep), l = S.run(less, mid, a, b, 5), r = S.run(more, mid, a, b, 5);
    const [p0, p1] = place(l, r, half);
    const seen = new Set<string>();
    for (const [q0, q1] of [widen(0.05, deep - 0.05, p0, p1), [mid - Math.min(l, 2.5), mid + Math.min(r, 2.5)], [mid - l, mid + r]]) {
      const key = `${q0.toFixed(2)},${q1.toFixed(2)}`;
      if (seen.has(key) || q1 - q0 < 0.9) continue;
      seen.add(key);
      const pad = strip(0, deep, q0, q1);
      if (S.holds(pad)) climb([{ r: pad, d, n: 0 }], pad, d, n, 0, true);
    }
  }
}

function rimsOf(S: Site, treads: Tread[], last: Leg, room: number): Rim[] {
  const out: Rim[] = [], door = S.exit.door, dax = S.d & 1, head = front(last.r, last.d), sh = new Shell(S.plan);
  const walls = sh.walls(door.at[0], door.at[1], 14);
  const walled = (p: XZ, ax: number) => {
    const w = walls.find((w) => segDist(p[0], p[1], w.a, w.b).d < 0.2 && Math.abs(ax ? w.dz : w.dx) < 0.2);
    if (!w) return false;
    const t = along(w, p);
    if (w.left >= 0 && w.right >= 0 && w.cuts.some((c) => c.y0 < 0.1 && t > c.t0 && t < c.t1)) return false;
    return S.up || w.left === room || w.right === room;
  };
  treads.forEach((t, of) => {
    for (let s = 0; s < 4; s++) {
      const ax = s & 1, cx = 1 - ax, at = front(t.r, s);
      let open: [number, number][] = [[lo(t.r, cx), hi(t.r, cx)]];
      for (const o of treads) {
        if (o === t || Math.abs(front(o.r, (s + 2) & 3) - at) > 1e-4) continue;
        const a = lo(o.r, cx), b = hi(o.r, cx);
        open = open.flatMap(([p, q]): [number, number][] => (b <= p || a >= q ? [[p, q]] : ([[p, Math.min(q, a)], [Math.max(p, b), q]] as [number, number][]).filter(([m, n]) => n - m > 1e-3)));
      }
      for (const [p, q] of open) {
        const cuts = [p, q], mark = (c: number) => { if (c > p + 0.02 && c < q - 0.02) cuts.push(c); };
        for (const w of walls) if (Math.abs(ax ? w.dz : w.dx) < 0.2 && Math.abs(w.a[ax] - at) < 0.3) {
          mark(w.a[cx]); mark(w.b[cx]);
          if (w.left >= 0 && w.right >= 0) for (const c of w.cuts) if (c.y0 < 0.1) { mark(onWall(w, c.t0)[cx]); mark(onWall(w, c.t1)[cx]); }
        }
        const isDoor = s === ((S.d + 2) & 3) && Math.abs(at - door.at[dax]) < 0.05;
        if (isDoor) { mark(door.at[cx] - door.w / 2); mark(door.at[cx] + door.w / 2); }
        cuts.sort((m, n) => m - n);
        for (let i = 0; i + 1 < cuts.length; i++) {
          if (cuts[i + 1] - cuts[i] < 1e-3) continue;
          const m = (cuts[i] + cuts[i + 1]) / 2, P = (c: number, o = 0): XZ => pt(ax, at + sgn(s) * o, c);
          const [a, b] = s === 0 || s === 3 ? [P(cuts[i]), P(cuts[i + 1])] : [P(cuts[i + 1]), P(cuts[i])];
          const inDoor = isDoor && Math.abs(m - door.at[cx]) < door.w / 2;
          out.push({ a, b, out: vec(s), y: t.y, of, walled: inDoor || walled(P(m), ax), head: s === last.d && Math.abs(at - head) < 1e-4, door: inDoor });
        }
      }
    }
  });
  return out;
}

function shape(S: Site, cut: Cut, f: Cand, drop: number, head: number): Well {
  const rise = Math.abs(drop) / f.n, by = drop / f.n, treads: Tread[] = [], path: XZ[] = [];
  let k = 0, width = Infinity;
  for (const l of f.legs) {
    const len = length(l.r, l.d), back = front(l.r, (l.d + 2) & 3), c0 = lo(l.r, 1 - (l.d & 1)), c1 = hi(l.r, 1 - (l.d & 1));
    if (!l.n) treads.push({ r: l.r, y: -drop + k * by, up: vec(l.d), flat: true });
    else {
      const m = l.n - 1, step = m ? len / m : 0;
      width = Math.min(width, c1 - c0);
      for (let i = 0; i < m; i++) treads.push({ r: mk(l.d & 1, back + sgn(l.d) * i * step, back + sgn(l.d) * (i + 1) * step, c0, c1), y: -drop + (++k) * by, up: vec(l.d), flat: false });
      k++;
    }
    path.push(rCenter(l.r));
  }
  path.push(f.top);
  const legs = f.legs.map((l) => l.r), pad = legs[0], door = S.exit.door, d = S.d, ax = d & 1, cx = 1 - ax, go = f.legs[1].d, lane = rCenter(legs[1]);
  const deep = length(pad, d), straight = f.legs.length === 2 && go === d, run = straight ? deep + length(legs[1], d) : 0;
  const within = (r: Rect, c: number, m = 0.42) => (hi(r, cx) - lo(r, cx) < 2 * m ? (lo(r, cx) + hi(r, cx)) / 2 : clamp(c, lo(r, cx) + m, hi(r, cx) - m));
  const lands = deep >= 1.0 - 1e-6 && (!straight || deep >= 1.15);
  const stand: XZ = lands ? pt(ax, door.at[ax] + sgn(d) * (go === d ? clamp(deep - 0.5, 0.55, 2) : clamp((lane[ax] - door.at[ax]) * sgn(d), 0.5, deep - 0.45)), within(pad, go === d ? lane[cx] : door.at[cx])) : [f.top[0], f.top[1]];
  path[0] = lands ? stand : rCenter(pad);
  const solid = legs.filter((r) => rArea(r) > 1e-6);
  const share = (r: PRoom) => solid.reduce((s, l) => s + (S.plan.roomAt(...rCenter(l)) === r.i ? rArea(l) : 0), 0);
  const room = S.rooms.length > 1 ? S.rooms.slice().sort((a, b) => share(b) - share(a))[0].i : S.room.i;
  const w: Well = { exit: S.exit, cut, room, drop, rise, n: f.n, tread: f.run, width, head, run, lands, treads, legs: solid, rims: rimsOf(S, treads, f.legs[f.legs.length - 1], room), box: rectOf(solid.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]])), stand, face: vec(go), top: f.top, path };

  const side = (c: number) => (c - door.at[cx]) * (cx ? -door.n[0] : door.n[1]);
  const room4 = (r: Rect, c: number) => Math.max(0.05, Math.min(c - lo(r, cx), hi(r, cx) - c) - BODY - 0.08);
  if (straight) {
    const reach = Math.max(run + 0.45, 1.0), c0 = within(legs[1], door.at[cx], BODY + 0.1), k = reach / Math.max(deep, 0.3);
    const c = within(legs[1], door.at[cx] + (c0 - door.at[cx]) * k, BODY + 0.1);
    carries.set(w, { reach, lean: side(c), off: side(within(pad, c)), half: room4(legs[1], c), through: true });
  } else {
    const c = within(pad, door.at[cx]);
    carries.set(w, { reach: clamp(deep - 0.45, 0.6, 1.2), lean: side(c), off: side(c), half: room4(pad, c), through: false });
  }
  return w;
}

interface Joined { ok: boolean; lost: number[]; got: Uint8Array | null }

function joins(plan: Plan, legs: Rect[], top: XZ, A: Around, self: Exit, was: Int32Array, pad: number): Joined {
  const g = plan.grid, all = [...A.others.filter((w) => Math.abs(w.drop) > GUARDED).flatMap((w) => w.legs), ...legs], cells: number[] = [];
  for (const l of all) { const r = inset(l, -pad); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) cells.push(k); }); }
  const freed: number[] = [];
  for (const it of plan.items) if (it.solid && !hangs(it) && Math.hypot(it.x - top[0], it.z - top[1]) < 10) {
    const r = itemRect(it);
    if (legs.some((l) => touch(l, r, 0.25)) || inRect(r, top[0], top[1], 0.8)) g.forRect(inset(r, -0.3 - g.cell), (k) => { if (plan.block[k] === 2) { plan.block[k] = 0; freed.push(k); } });
  }
  const held0 = cells.map((k) => plan.block[k]);
  for (const k of cells) plan.block[k] = 1;
  try {
    const start = plan.nearest(top[0], top[1], 1.0, (k) => plan.free(k));
    if (start < 0) return { ok: false, lost: [], got: null };
    const mine = plan.flood([start]);
    const tops = A.others.map((w) => plan.nearest(w.top[0], w.top[1], 1.2, (k) => plan.free(k)));
    const rest = plan.starts().filter((k) => plan.free(k));
    const got = plan.flood([...rest, start, ...tops]);
    const after = new Int32Array(plan.rooms.length), taken = new Int32Array(plan.rooms.length), a = g.cell * g.cell;
    let size = 0;
    for (let k = 0; k < g.n; k++) { if (mine[k]) size++; if (got[k]) after[plan.cellRoom[k]]++; }
    for (const l of legs) { const r = inset(l, -pad); g.forRect(r, (k) => { if (plan.reach[k] && inRect(r, g.cx(k), g.cz(k))) taken[plan.cellRoom[k]]++; }); }
    const lost: number[] = [];
    for (let i = 0; i < was.length; i++) if (was[i] * a > 0.5 && after[i] < Math.min(was[i] * 0.5, 12 / a) && (was[i] - taken[i]) * a > 2) lost.push(i);
    const held = (p: XZ) => { const k = plan.nearest(p[0], p[1], 1.0, (q) => !!plan.reach[q] && plan.free(q)); return k < 0 || !!got[k]; };
    let ok = size * a > 4 && plan.links.every((l) => held(l.spot)) && A.avoid.every(held);
    for (const e of plan.exits) {
      if (!ok || e === self || A.others.some((w) => w.exit === e)) continue;
      if (!held([e.door.at[0] + e.door.n[0] * 0.8, e.door.at[1] + e.door.n[1] * 0.8])) ok = false;
    }
    if (ok && rest.length && !plan.wings.length && !rest.some((k) => mine[k])) ok = false;
    return { ok: ok && !lost.length, lost: ok ? lost : [], got };
  } finally {
    for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = held0[i];
    for (const k of freed) plan.block[k] = 2;
  }
}

function count(plan: Plan, A: Around, pad: number) {
  const g = plan.grid, cells: number[] = [];
  for (const w of A.others) if (Math.abs(w.drop) > GUARDED) for (const l of w.legs) { const r = inset(l, -pad); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) cells.push(k); }); }
  const held = cells.map((k) => plan.block[k]);
  for (const k of cells) plan.block[k] = 1;
  const got = plan.flood([...plan.starts(), ...A.others.map((w) => plan.nearest(w.top[0], w.top[1], 1.2, (k) => plan.free(k)))]);
  for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = held[i];
  const n = new Int32Array(plan.rooms.length);
  for (let k = 0; k < g.n; k++) if (got[k]) n[plan.cellRoom[k]]++;
  return n;
}

export function findWell(plan: Plan, e: Exit, drop: number, width: number, A: Around, cut: Cut): Well | string {
  const door = e.door, R = plan.rooms[door.a];
  if (!R || !R.reached) return 'room not reached';
  if (dirOf(door.n) < 0) return 'slanted wall';
  const h = Math.abs(drop), head = drop < 0 ? Math.min(cut.y1 - drop, R.h - 0.06, Math.max(R.h - 0.44, h + 2.05)) : cut.y1 - drop;
  if (drop < 0 && head + drop < HEADROOM) return 'no headroom';
  let why = 'no room inside';
  const counted = new Map<number, Int32Array>();
  if (h > GUARDED) for (const pad of [0.3, 0.45]) counted.set(pad, count(plan, A, pad));
  const grades: [number, number, number][] = h <= GUARDED ? [[0.17, 0.3, -1], [RISER, TREAD, 0]] : [[RISER, TREAD, 0]];

  const attempt = (spread: boolean | number, give: boolean, mend: boolean, tight: boolean): Well | null => {
    if ((give || mend) && h <= GUARDED) return null;
    const S = new Site(plan, e, drop, width, A, spread, tight), pad = tight ? 0.3 : 0.45;
    const was = counted.get(pad)!;
    if ((spread !== false && S.rooms.length < 2) || (give && !S.soft.length)) return null;
    S.give = give;
    const cands: Cand[] = [];
    for (const [rise, run, cost] of grades) search(S, risers(h, rise), run, cost, cands);
    cands.sort((a, b) => a.cost - b.cost);
    const tried = new Set<string>();
    for (const c of cands) {
      if (give && !c.moves.length) continue;
      const key = `${c.top.map((v) => (v * 2).toFixed(0))}|${c.legs.length}`;
      if (tried.has(key)) continue;
      tried.add(key);
      if (tried.size > 16) break;
      const legs = c.legs.map((l) => l.r).filter((r) => rArea(r) > 1e-6);
      const keep = [...legs, ...A.others.flatMap((w) => w.legs)];
      const ok = (m: Door) => {
        const i = S.rooms.some((r) => r.i === m.a) ? m.a : m.b, r = apron(m, i, 0.9, 0.05);
        return !keep.some((l) => overlaps(l, r));
      };
      const moves: [Door, Place][] = [];
      for (const q of c.moves) { const p = placesFor(plan, q, ok, S.fixed)[0]; if (!p) break; moves.push([q, p]); }
      if (moves.length < c.moves.length) continue;
      const undo = moves.length || mend ? snapshot(plan) : null;
      for (const [q, p] of moves) moveDoor(plan, q, p, S.fixed);
      if (h > GUARDED) {
        let J = joins(plan, legs, c.top, A, e, was, pad);
        if (mend && !J.ok && J.lost.length && J.lost.length <= 2 && J.got) {
          const reached = new Set<number>(), lost = J.lost;
          for (let k = 0; k < J.got.length; k++) if (J.got[k]) reached.add(plan.cellRoom[k]);
          for (const i of lost) {
            const old = plan.rooms[i].doors.filter((q) => movable(plan, q) && (q.a === R.i || q.b === R.i));
            if (openDoor(plan, i, (r) => reached.has(r) && !lost.includes(r), door.at, (m) => !keep.some((l) => overlaps(l, apron(m, m.a, 0.9, 0)) || overlaps(l, apron(m, m.b, 0.9, 0))), S.fixed)) for (const q of old) shutDoor(plan, q, S.fixed);
          }
          J = joins(plan, legs, c.top, A, e, was, pad);
        }
        if (!J.ok) { why = 'would cut a room off'; undo?.(); continue; }
      }
      clearOut(plan, [...legs.map((l) => inset(l, -0.25)), box(c.top, 0.7)], (it) => !it.solid && it.y > 0.5 && Math.min(it.w, it.d) < 0.12 && it.y > -drop + 0.1);
      return shape(S, cut, c, drop, head);
    }
    return null;
  };

  const within = (tight: boolean) => {
    for (const [spread, give] of [[false, false], [true, false], [false, true], [true, true]]) { const w = attempt(spread, give, false, tight); if (w) return w; }
    return null;
  };
  const first = within(false);
  if (first) return first;
  const fixed = A.stairs.map((s) => stairRect(s, 0.25));
  const ahead = R.walls.filter((w) => {
    const o = plan.rooms[w.left === R.i ? w.right : w.left];
    if (!o || w.gap || !o.reached || SHUN.test(o.kind) || o.faces || Math.abs(w.dx * door.n[0] + w.dz * door.n[1]) > 0.1) return false;
    const go = (w.a[0] - door.at[0]) * door.n[0] + (w.a[1] - door.at[1]) * door.n[1], t = along(w, door.at);
    return go > 0.3 && go < 3 && t > -door.w / 2 && t < w.len + door.w / 2;
  });
  const other = (w: Wall) => plan.rooms[w.left === R.i ? w.right : w.left];
  const through = (hall: boolean, tight: boolean) => {
    for (const w of ahead.filter((w) => isCirculation(other(w).kind) === hall)) {
      const o = other(w).i, half = Math.max(width, 1.2) / 2 + 0.3, t = clamp(along(w, door.at), Math.min(half, w.len / 2), Math.max(w.len - half, w.len / 2));
      const undo = snapshot(plan);
      openWall(plan, w, Math.max(0, t - half), Math.min(w.len, t + half), fixed);
      const got = attempt(o, false, false, tight) ?? attempt(o, true, false, tight);
      if (got) return got;
      undo();
    }
    return null;
  };
  return through(true, false) ?? (h > GUARDED ? through(false, false) ?? attempt(false, false, true, false) ?? attempt(false, true, true, false) ?? within(true) ?? through(true, true) ?? through(false, true) ?? attempt(false, true, true, true) : null) ?? why;
}
