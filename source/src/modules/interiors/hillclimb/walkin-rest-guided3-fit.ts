
import type { XZ } from '../../../core/data.ts';
import { RISER, TREAD, cutOf, hangs, wellFrom, type WellLeg } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Well } from '../climb/sidegrade-well.ts';
import { endOf } from '../ewperf/raised-steps-way.ts';
import { inward, itemRect, stairRect, type Stair } from '../furnish.ts';
import { clamp, inPoly, inRect, inset, overlaps, rectOf, type Rect } from '../geom.ts';
import type { Cut, Exit, Plan, PRoom } from '../plan.ts';

const EPS = 0.02;
export const HEADROOM = 1.95;
const FIXED = /pillar|column|pool|ice_surface|dasher|track_surface|stage|court|bleacher|altar|organ|escalator|fountain/;

const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const [p, q] = a0 < a1 ? [a0, a1] : [a1, a0];
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const sgn = (d: number) => (d < 2 ? 1 : -1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const beyond = (r: Rect, d: number, from: number, to: number, c0 = lo(r, 1 - (d & 1)), c1 = hi(r, 1 - (d & 1))) => mk(d & 1, front(r, d) + sgn(d) * from, front(r, d) + sgn(d) * to, c0, c1);
const pt = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
export const dirOf = (n: XZ) => (Math.abs(n[0]) > 0.999 ? (n[0] > 0 ? 0 : 2) : Math.abs(n[1]) > 0.999 ? (n[1] > 0 ? 1 : 3) : -1);
const around = (p: XZ, m: number): Rect => ({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m });
const risers = (h: number, most = RISER) => Math.max(1, Math.ceil(h / most - 1e-6));

export function headOf(cut: Cut, drop: number, ceil: number) {
  if (drop >= 0) return cut.y1 - drop;
  const head = Math.min(cut.y1 - drop, ceil - 0.06, Math.max(ceil - 0.44, -drop + 2.05));
  return head + drop < HEADROOM - 1e-6 ? 0 : head;
}

export interface Surround { stairs?: readonly Stair[]; avoid?: readonly XZ[]; others?: readonly Well[]; width?: number }

export function joins(plan: Plan, exit: Exit, legs: Rect[], top: XZ, others: readonly Well[] = [], avoid: readonly XZ[] = []) {
  const g = plan.grid, cells: number[] = [];
  for (const l of [...others.filter((w) => Math.abs(w.drop) > GUARDED).flatMap((w) => w.legs), ...legs]) {
    const r = inset(l, -0.3);
    g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) cells.push(k); });
  }
  const ok = (k: number) => plan.free(k);
  const from = plan.nearest(top[0], top[1], 1.0, ok);
  const before = from < 0 ? null : plan.flood([from]);
  const was = cells.map((k) => plan.block[k]);
  for (const k of cells) plan.block[k] = 1;
  try {
    if (!before) return false;
    const start = plan.nearest(top[0], top[1], 1.0, ok);
    if (start < 0 || !before[start]) return false;
    const now = plan.flood([start]);
    const a = new Int32Array(plan.rooms.length), b = new Int32Array(plan.rooms.length);
    let lost = 0, got = 0;
    for (let k = 0; k < g.n; k++) {
      if (!before[k] || plan.block[k]) continue;
      a[plan.cellRoom[k]]++;
      if (now[k]) { b[plan.cellRoom[k]]++; got++; } else lost++;
    }
    const cell = g.cell * g.cell;
    if (got * cell < 4 || lost * cell > 8) return false;
    for (let i = 0; i < a.length; i++) if (a[i] * cell > 1 && b[i] < a[i] * 0.7) return false;
    const held = (p: XZ) => { const k = plan.nearest(p[0], p[1], 1.0, (q) => !!before[q]); return k < 0 || plan.nearest(p[0], p[1], 1.2, (q) => !!now[q]) >= 0; };
    if (!plan.links.every((l) => held(l.spot)) || !avoid.every(held) || !others.every((w) => held(w.top))) return false;
    return plan.exits.every((e) => e === exit || others.some((w) => w.exit === e) || held([e.door.at[0] + e.door.n[0] * 0.8, e.door.at[1] + e.door.n[1] * 0.8]));
  } finally {
    for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = was[i];
  }
}

interface Edge { ax: number; at: number; c0: number; c1: number }

class Ground {
  plan: Plan; room: PRoom; edges: Edge[] = []; slanted: Rect[] = []; keep: Rect[] = []; soft: Rect[] = [];

  constructor(plan: Plan, exit: Exit, drop: number, o: Surround, loose: boolean) {
    this.plan = plan;
    const R = (this.room = plan.rooms[exit.door.a]), at = exit.door.at, h = Math.abs(drop), high = h > GUARDED;
    const near = (p: XZ) => Math.abs(p[0] - at[0]) < 14 && Math.abs(p[1] - at[1]) < 14;
    for (const ring of R.poly) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (Math.abs(a[0] - b[0]) < 0.01) this.edges.push({ ax: 0, at: (a[0] + b[0]) / 2, c0: Math.min(a[1], b[1]), c1: Math.max(a[1], b[1]) });
      else if (Math.abs(a[1] - b[1]) < 0.01) this.edges.push({ ax: 1, at: (a[1] + b[1]) / 2, c0: Math.min(a[0], b[0]), c1: Math.max(a[0], b[0]) });
      else this.slanted.push(rectOf([a, b]));
    }
    for (const q of plan.rooms) if (q !== R && q.area < R.area && overlaps(q.box, R.box) && inPoly(R.poly, (q.inner.x0 + q.inner.x1) / 2, (q.inner.z0 + q.inner.z1) / 2)) this.keep.push(q.box);
    for (const q of R.doors) {
      if (q === exit.door || !near(q.at)) continue;
      const n = inward(q, R.i), half = q.w / 2 + (q.kind === 'open' ? 0 : 0.05);
      const deep = (q.gap || 0) + (!high ? 0.1 : loose ? 0.25 : 0.45);
      const r = rectOf([[q.at[0] - n[1] * half, q.at[1] + n[0] * half], [q.at[0] + n[1] * half + n[0] * deep, q.at[1] - n[0] * half + n[1] * deep]]);
      (high || q.kind === 'exit' ? this.keep : this.soft).push(r);
    }
    for (const s of o.stairs ?? []) { this.keep.push(stairRect(s, loose ? 0.05 : 0.15)); if (high) this.keep.push(around(s.at, 0.4)); }
    for (const l of plan.links) if (near(l.at)) {
      if (!(o.stairs ?? []).some((s) => s.link.room === l.room)) this.keep.push(around(l.at, 0.7));
      if (high) this.keep.push(around(l.spot, 0.4));
    }
    if (high) {
      for (const p of o.avoid ?? []) if (near(p)) this.keep.push(around(p, 0.4));
      for (const e of plan.exits) if (e !== exit && near(e.spot) && !(o.others ?? []).some((w) => w.exit === e)) this.soft.push(around(e.spot, 0.3));
    }
    for (const w of o.others ?? []) { for (const l of w.legs) this.keep.push(inset(l, high ? -0.5 : -0.2)); this.keep.push(around(w.top, 0.4)); }
    for (const it of plan.items) {
      if (!near([it.x, it.z]) || hangs(it) || it.h < 0.05) continue;
      if (FIXED.test(`${it.kind} ${it.src ?? ''}`) || (it.solid && it.w * it.d > 9)) this.keep.push(inset(itemRect(it), -0.1));
    }
  }

  inside(x: number, z: number) { return inRect(this.room.box, x, z) && inPoly(this.room.poly, x, z); }

  run(d: number, at: number, c0: number, c1: number, max = 10) {
    const ax = d & 1, s = sgn(d);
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
  free(d: number, at: number, c0: number, c1: number, max = 10) {
    let best = this.run(d, at, c0, c1, max);
    const ax = d & 1, s = sgn(d);
    for (const r of this.keep) {
      if (hi(r, 1 - ax) < c0 + EPS || lo(r, 1 - ax) > c1 - EPS) continue;
      const t0 = ((s > 0 ? lo(r, ax) : hi(r, ax)) - at) * s, t1 = ((s > 0 ? hi(r, ax) : lo(r, ax)) - at) * s;
      if (t1 > EPS) best = Math.min(best, Math.max(0, t0));
    }
    return best;
  }
  holds(r: Rect) {
    const q = inset(r, EPS);
    if (!this.inside(q.x0, q.z0) || !this.inside(q.x1, q.z0) || !this.inside(q.x0, q.z1) || !this.inside(q.x1, q.z1)) return false;
    for (const e of this.edges) if (e.at > lo(q, e.ax) && e.at < hi(q, e.ax) && e.c1 > lo(q, 1 - e.ax) && e.c0 < hi(q, 1 - e.ax)) return false;
    return !this.slanted.some((k) => overlaps(k, q)) && !this.keep.some((k) => overlaps(k, q));
  }
  opens(r: Rect, e: number, c0: number, c1: number, need: number) {
    const f = front(r, e), m = (c0 + c1) / 2, room = this.run(e, f, m - 0.3, m + 0.3, need + 0.1);
    if (room >= need) return !this.keep.some((k) => inRect(k, ...pt(e & 1, f + sgn(e) * 0.5, m)));
    return this.room.doors.some((q) => q.b >= 0 && Math.abs(q.at[e & 1] - (f + sgn(e) * room)) < 0.3 && Math.abs(q.at[1 - (e & 1)] - m) < q.w / 2);
  }
}

interface Cand { legs: WellLeg[]; top: XZ; cost: number }

export function squeeze(plan: Plan, exit: Exit, drop: number, o: Surround = {}): Well | string {
  const door = exit.door, cut = cutOf(exit), d = dirOf(door.n);
  if (!cut) return 'not on an outer wall';
  if (d < 0) return 'slanted wall';
  const R = plan.rooms[door.a], h = Math.abs(drop), head = headOf(cut, drop, R.h);
  if (!head) return 'no headroom';
  const n = risers(h), run = (n - 1) * TREAD, ax = d & 1, cx = 1 - ax, at = door.at[ax], mid = door.at[cx];
  const wide = Math.min(o.width ?? door.w, door.w), least = wide - 0.08;
  const less = ax ? 2 : 3, more = ax ? 0 : 1;
  let why = 'no room inside';
  for (const loose of [false, true]) {
    const G = new Ground(plan, exit, drop, o, loose), cands: Cand[] = [];
    const a0 = Math.min(at + sgn(d) * 0.05, at + sgn(d) * 0.3), a1 = Math.max(at + sgn(d) * 0.05, at + sgn(d) * 0.3);
    const L = G.run(less, mid, a0, a1, 4), Rt = G.run(more, mid, a0, a1, 4);
    const half = Math.max(wide / 2 + 0.05, 0.55);
    let c0 = mid - Math.min(half, L), c1 = mid + Math.min(half, Rt);
    if (c1 - c0 < wide) { if (L < half) c1 = Math.min(mid + Rt, c0 + wide); else c0 = Math.max(mid - L, c1 - wide); }
    if (c1 - c0 < least) return 'no room as wide as the doorway';
    const soft = (legs: WellLeg[]) => legs.reduce((s, l) => s + G.soft.filter((k) => overlaps(k, l.r)).length * 2, 0);
    const add = (legs: WellLeg[], e: number, p0: number, p1: number, cost: number) => {
      const last = legs[legs.length - 1].r, f = front(last, e);
      if (!G.opens(last, e, p0, p1, loose ? 0.4 : 0.6)) return;
      cands.push({ legs, top: pt(e & 1, f + sgn(e) * 0.55, (p0 + p1) / 2), cost: cost + soft(legs) });
    };
    const spans: [number, number][] = [[c0, c1]];
    if (c1 - c0 > wide + 0.02) { const m = clamp(mid, c0 + wide / 2, c1 - wide / 2); spans.push([m - wide / 2, m + wide / 2]); }
    for (const [p0, p1] of spans) for (const land of [1.0, 0.8, 0.6, 0.45, 0.35]) {
      if (G.free(d, at, p0, p1, land + run + 0.1) < land + run - 1e-6) continue;
      const pad = mk(ax, at, at + sgn(d) * land, p0, p1);
      if (!G.holds(pad)) continue;
      add([{ r: pad, d, n: 0 }, { r: beyond(pad, d, 0, run), d, n }], d, p0, p1, (1 - land) * 3);
    }
    const wall = G.run(d, at, c0, c1, 6), room = G.free(d, at, c0, c1, 6);
    const depths = [...new Set([Math.min(room, Math.max(wide, 1.2)), 1.0, 1.2, 1.5, 2, Math.min(wall, room)].map((v) => Math.round(v * 1000) / 1000))].filter((v) => v >= 1.0 - 1e-6 && v <= room + 1e-6);
    for (const deep of depths) {
      const pad = mk(ax, at, at + sgn(d) * deep, c0, c1);
      if (!G.holds(pad)) continue;
      for (const e of [less, more]) {
        const f = front(pad, e), b0 = lo(pad, ax), b1 = hi(pad, ax);
        const lane = Math.min(deep, Math.max(wide, 1.1));
        if (lane < least) continue;
        const lanes: [number, number][] = sgn(d) > 0 ? [[b1 - lane, b1], [b0, b0 + lane]] : [[b0, b0 + lane], [b1 - lane, b1]];
        if (deep - lane > 0.01 && deep - lane < 0.5) lanes.unshift([b0, b1]);
        for (const [q0, q1] of lanes) {
          const len = G.free(e, f, q0, q1, 9);
          if (len >= run - 1e-6) {
            for (const lead of [0, 0.4, 0.8, 1.4]) {
              if (lead + run > len + 1e-6) break;
              const legs: WellLeg[] = [{ r: pad, d, n: 0 }];
              if (lead) legs.push({ r: beyond(pad, e, 0, lead, q0, q1), d: e, n: 0 });
              legs.push({ r: beyond(pad, e, lead, lead + run, q0, q1), d: e, n });
              add(legs, e, q0, q1, 3 + lead + Math.abs(deep - 1.2));
            }
          }
          if (len < 1.0 || len > 7) continue;
          for (const turn of [1, 3]) {
            const g = (e + turn) & 3, knee = Math.max(wide, 1.1);
            for (const go of [len - knee, len - knee - 0.6, len - knee - 1.2]) {
              if (go < 0.3) continue;
              const k = n > 3 && go >= TREAD ? Math.min(n - 2, Math.floor(go / TREAD + 1e-6) + 1) : 0, used = k > 1 ? (k - 1) * TREAD : 0;
              const first = k > 1 ? k : 0, rest = (n - first - 1) * TREAD;
              const bend = beyond(pad, e, go, go + knee, q0, q1), r0 = lo(bend, e & 1), r1 = hi(bend, e & 1);
              if (!G.holds(bend) || G.free(g, front(bend, g), r0, r1, rest + 0.1) < rest - 1e-6) continue;
              const legs: WellLeg[] = [{ r: pad, d, n: 0 }];
              if (first) legs.push({ r: beyond(pad, e, 0, used, q0, q1), d: e, n: first });
              if (go - used > 1e-3) legs.push({ r: beyond(pad, e, used, go, q0, q1), d: e, n: 0 });
              legs.push({ r: bend, d: e, n: 0 }, { r: beyond(bend, g, 0, rest, r0, r1), d: g, n: n - first });
              add(legs, g, r0, r1, 7 + go);
            }
          }
        }
      }
    }
    cands.sort((p, q) => p.cost - q.cost);
    let tried = 0;
    for (const c of cands) {
      const w = wellFrom(plan, exit, drop, c.legs, c.top, TREAD, head);
      if (!w || !endOf(w, { x: 0, y: 0, z: 0, nx: 0, nz: 1, reach: 1.2 })) continue;
      if (h <= GUARDED || joins(plan, exit, w.legs, w.top, o.others, o.avoid)) return w;
      why = 'would cut a room off';
      if (++tried > 8) break;
    }
  }
  return why;
}
