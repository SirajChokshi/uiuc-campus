
import type { XZ } from '../../../core/data.ts';
import { BODY } from '../climb/clear-b-body.ts';
import { cutOf, hangs, RISER, TREAD } from '../climb/sidegrade-fit.ts';
import { GUARDED, guarded, type Well } from '../climb/sidegrade-well.ts';
import { inward, itemRect, stairRect, type Stair } from '../furnish.ts';
import { clamp, inRect, inset, overlaps, rectOf, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import { isCirculation } from '../kinds.ts';
import type { Door, Exit, Plan } from '../plan.ts';
import { across, areaOf, beyond, box, build, edge, Frame, HEADROOM, headOf, holds, lengthOf, meets, past, widthOf, type Box, type End, type Leg, type Shape, type Way4 } from './walkin-rest-room1-well.ts';

const FIXED = /pillar|column|pool|ice_surface|dasher|track_surface|stage|court|bleacher|altar|organ|escalator|fountain|reception/;
const UNFIT = new Set(['reserved', 'elevator', 'pool', 'stage']);
const SLACK = 0.06;
const CELL = 0.1, U0 = -4, U1 = 12, V0 = -10, V1 = 10, NU = (U1 - U0) / CELL, NV = (V1 - V0) / CELL;
const risers = (h: number, most = RISER) => Math.max(1, Math.ceil(h / most - 1e-6));

export interface Around {
  stairs: Stair[];
  avoid: XZ[];
  others: readonly Well[];
}

class Mask {
  cells = new Uint8Array(NU * NV);
  private sum: Int32Array | null = null;
  set(i: number, j: number) { this.cells[j * NU + i] = 1; this.sum = null; }
  fill(b: Box) {
    const i0 = Math.max(0, Math.floor((b.u0 - U0) / CELL + 0.5)), i1 = Math.min(NU, Math.floor((b.u1 - U0) / CELL + 0.5));
    const j0 = Math.max(0, Math.floor((b.v0 - V0) / CELL + 0.5)), j1 = Math.min(NV, Math.floor((b.v1 - V0) / CELL + 0.5));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) this.cells[j * NU + i] = 1;
    this.sum = null;
  }
  count(b: Box) {
    const W = NU + 1;
    if (!this.sum) {
      const S = (this.sum = new Int32Array(W * (NV + 1)));
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) S[(j + 1) * W + i + 1] = this.cells[j * NU + i] + S[j * W + i + 1] + S[(j + 1) * W + i] - S[j * W + i];
    }
    const q = (v: number, o: number, n: number) => clamp(Math.round((v - o) / CELL), 0, n);
    const i0 = q(b.u0, U0, NU), i1 = q(b.u1, U0, NU), j0 = q(b.v0, V0, NV), j1 = q(b.v1, V0, NV);
    if (i1 <= i0 || j1 <= j0) return 0;
    const S = this.sum;
    return (S[j1 * W + i1] - S[j0 * W + i1] - S[j1 * W + i0] + S[j0 * W + i0]) * CELL * CELL;
  }
}

class Site {
  plan: Plan; exit: Exit; F: Frame; drop: number; high: number; guard: boolean; wide: number;
  rooms: Set<number>;
  out = new Mask(); hard = new Mask(); soft = new Mask(); stuff = new Mask();
  solids: Box[] = [];
  us: number[] = []; vs: number[] = [];
  doors: { d: Door; b: Box }[] = [];
  A: Around;

  constructor(plan: Plan, exit: Exit, drop: number, width: number, A: Around) {
    this.plan = plan; this.exit = exit; this.drop = drop; this.high = Math.abs(drop); this.guard = this.high > GUARDED; this.A = A;
    const F = (this.F = new Frame(exit)), door = exit.door;
    this.wide = Math.min(width, door.w);
    this.rooms = new Set([door.a]);
    const win = F.rect(box(U0, U1, V0, V1)), near = plan.rooms.filter((r) => overlaps(r.box, win));
    const home = plan.rooms[door.a];
    if (isCirculation(home.kind)) for (const q of home.doors) {
      const o = plan.rooms[q.a === home.i ? q.b : q.a];
      if (o && q.kind === 'open' && !q.gap && q.w >= 2 && isCirculation(o.kind) && Math.hypot(q.at[0] - door.at[0], q.at[1] - door.at[1]) < 5) this.rooms.add(o.i);
    }
    if (this.rooms.size > 1) for (const w of plan.walls) if (this.rooms.has(w.left) && this.rooms.has(w.right)) for (const [t0, t1] of plan.solids(w)) {
      const a: XZ = [w.a[0] + w.dx * t0, w.a[1] + w.dz * t0], b: XZ = [w.a[0] + w.dx * t1, w.a[1] + w.dz * t1];
      const k = F.box(inset(rectOf([a, b]), -0.1)); this.solids.push(k); this.hard.fill(k);
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) if (!this.inside(...F.at(U0 + (i + 0.5) * CELL, V0 + (j + 0.5) * CELL))) this.out.cells[j * NU + i] = 1;
    for (const r of near) if (this.rooms.has(r.i)) for (const ring of r.poly) for (let i = 0; i < ring.length; i++) {
      const a = F.of(ring[i]), b = F.of(ring[(i + 1) % ring.length]);
      if (Math.abs(a[0] - b[0]) < 0.03 && a[0] > U0 && a[0] < U1 && Math.max(a[1], b[1]) > V0 && Math.min(a[1], b[1]) < V1) this.us.push(a[0]);
      if (Math.abs(a[1] - b[1]) < 0.03 && a[1] > V0 && a[1] < V1 && Math.max(a[0], b[0]) > U0 && Math.min(a[0], b[0]) < U1) this.vs.push(a[1]);
    }
    const block = (r: Rect) => { if (!overlaps(r, win)) return; const b = F.box(r); this.solids.push(b); this.hard.fill(b); };
    const want = (b: Box) => this.soft.fill(b);
    const spot = (p: XZ, m: number) => { const [u, v] = F.of(p); return box(u - m, u + m, v - m, v + m); };
    for (const s of A.stairs) { block(stairRect(s, 0.1)); want(spot(s.at, 0.5)); }
    for (const l of plan.links) {
      if (A.stairs.some((s) => s.link === l || s.link.room === l.room)) { want(spot(l.spot, 0.4)); continue; }
      const b = spot(l.spot, 0.6);
      if (this.guard) block(F.rect(b)); else want(b);
    }
    for (const p of A.avoid) want(spot(p, 0.5));
    for (const it of plan.items) {
      if (!inRect(win, it.x, it.z, 3) || hangs(it) || (it.y > 0.5 && Math.min(it.w, it.d) < 0.25)) continue;
      const r = itemRect(it);
      if (isVehicle(it) || FIXED.test(`${it.kind} ${it.src ?? ''}`) || it.w * it.d > 9) block(inset(r, -0.1));
      else if (it.solid && this.rooms.has(it.room)) this.stuff.fill(F.box(r));
    }
    for (const w of A.others) {
      for (const l of w.legs) block(guarded(w) && this.guard && Math.abs(w.drop - drop) > 0.02 ? inset(l, -0.15) : l);
      want(spot(w.top, 0.4));
    }
    for (const q of plan.doors) {
      if (q === door || !inRect(win, q.at[0], q.at[1])) continue;
      const i = this.rooms.has(q.a) ? q.a : this.rooms.has(q.b) ? q.b : -1;
      if (i < 0 || (this.rooms.has(q.a) && this.rooms.has(q.b))) continue;
      if (q.kind === 'exit' && A.others.some((w) => w.exit.door === q)) continue;
      const n = inward(q, i), half = Math.max(0.4, q.w / 2 - 0.1), deep = (q.gap || 0) + (q.kind === 'exit' ? 1.0 : 0.9);
      const b = F.box(rectOf([[q.at[0] - n[1] * half, q.at[1] + n[0] * half], [q.at[0] + n[1] * half + n[0] * deep, q.at[1] - n[0] * half + n[1] * deep]]));
      const core = Math.min(half, 0.4), k = (q.gap || 0) + 0.75;
      this.doors.push({ d: q, b: F.box(rectOf([[q.at[0] - n[1] * core, q.at[1] + n[0] * core], [q.at[0] + n[1] * core + n[0] * k, q.at[1] - n[0] * core + n[1] * k]])) });
      want(b);
    }
  }

  inside(x: number, z: number) { return this.rooms.has(this.plan.roomAt(x, z)); }
  within(u: number, v: number) { return this.inside(...this.F.at(u, v)); }

  free(b: Box) {
    if (b.u0 < U0 || b.u1 > U1 || b.v0 < V0 || b.v1 > V1) return false;
    if (areaOf(b) < 1e-6) return true;
    if (this.out.count(b) > 0.011) return false;
    return !this.solids.some((s) => meets(s, b, -0.02));
  }
  run(d: Way4, at: number, c0: number, c1: number, max: number) {
    const base = d & 1 ? box(c0, c1, at, at) : box(at, at, c0, c1);
    let k = 0;
    while (k < max && this.free(past(base, d, k, k + CELL))) k += CELL;
    if (k >= max) return max;
    const s = d < 2 ? 1 : -1;
    let best = k;
    for (const e of d & 1 ? this.vs : this.us) { const t = (e - at) * s; if (t > k - CELL && t < k + CELL && this.exact(past(base, d, 0, t))) best = Math.max(best === k ? 0 : best, t); }
    return best;
  }
  private exact(b: Box) {
    const e = 0.03, pts: [number, number][] = [[b.u0 + e, b.v0 + e], [b.u1 - e, b.v0 + e], [b.u0 + e, b.v1 - e], [b.u1 - e, b.v1 - e], [(b.u0 + b.u1) / 2, b.v0 + e], [(b.u0 + b.u1) / 2, b.v1 - e], [b.u0 + e, (b.v0 + b.v1) / 2], [b.u1 - e, (b.v0 + b.v1) / 2]];
    return pts.every(([u, v]) => this.within(u, v)) && !this.solids.some((s) => meets(s, b, -0.02));
  }
}

interface Cand extends Shape { cost: number }

export function fitSteps(plan: Plan, exit: Exit, drop: number, width: number, A: Around): Well | string {
  const room = plan.rooms[exit.door.a];
  if (!room || !room.reached) return 'room not reached';
  if (UNFIT.has(room.kind)) return `room is ${room.kind}`;
  if (!cutOf(exit)) return 'not on an outer wall';
  if (drop < 0 && headOf(plan, exit, drop) + drop < HEADROOM) return 'no headroom';
  const S = new Site(plan, exit, drop, width, A), cands = candidates(S);
  if (!cands.length) return 'no room inside';
  cands.sort((a, b) => a.cost - b.cost);
  const J = S.guard ? new Joins(plan, A) : null;
  let tried = 0;
  for (const c of cands) {
    if (J) {
      if (tried++ > 24) break;
      if (!J.keeps(c.legs.filter((l) => areaOf(l.b) > 1e-6).map((l) => S.F.rect(l.b)), S.F.at(...c.top), exit)) continue;
    }
    const w = build(plan, exit, drop, c, (x, z) => S.inside(x, z));
    if (w) return w;
  }
  return 'would cut a room off';
}

function laySteps(plan: Plan, exit: Exit, drop: number, legs: Leg[], A: Around, tread: number): Well | null {
  const S = new Site(plan, exit, drop, exit.door.w, A), pad = legs[0].b;
  if (Math.abs(pad.u0) > 0.1 || pad.v0 > -0.3 || pad.v1 < 0.3 || legs.some((l) => S.out.count(l.b) > 0.05 + areaOf(l.b) * 0.03)) return null;
  pad.u0 = 0;
  const c = finish(S, legs, tread, 0, true);
  return c && build(plan, exit, drop, c, (x, z) => S.inside(x, z));
}

function finish(S: Site, legs: Leg[], tread: number, cost: number, given = false): Cand | null {
  const last = legs[legs.length - 1], pad = legs[0].b, [c0, c1] = across(last.b, last.d), F = S.F;
  let top: [number, number] | null = null;
  const m = (c0 + c1) / 2, slack = Math.max(0, (c1 - c0) / 2 - 0.4);
  for (const k of [0.6, 0.5, 0.8]) {
    for (const o of [0, -slack, slack]) {
      const p = beyond(last.b, last.d, k, m + o);
      if (given || stands(S, p, legs)) { top = p; break; }
    }
    if (top) break;
  }
  if (!top) return null;
  if (!given) {
    const head = past(last.b, last.d, 0, 0.45, c0 + 0.15, c1 - 0.15);
    if (S.out.count(head) + S.hard.count(head) > areaOf(head) * 0.35) return null;
    if (legs.some((l) => meets(l.b, head, -0.02))) return null;
  }

  const straight = legs.every((l) => l.d === 0), run = last.b.u1;
  const half = Math.min(...legs.map((l) => Math.min(-l.b.v0, l.b.v1)));
  let end: End | null = null;
  if (straight && half > BODY + 0.08) {
    const reach = Math.max(run + 0.45, 1.0);
    if (given || stands(S, [reach, 0], legs, true)) end = { reach, lean: 0, half: half - BODY, through: true };
  }
  if (!end && straight && pad.u1 >= 0.5) {
    const lean = clamp(0, c0 + 0.4, c1 - 0.4), reach = Math.max(run + 0.45, 1.0);
    if (Math.abs(lean) <= 0.8 && (given || (stands(S, [reach, lean], legs, true) && [0.3, 0.6, 0.9].every((t) => legs.some((l) => holds(l.b, reach * t, lean * t - 0.3) && holds(l.b, reach * t, lean * t + 0.3)) || reach * t > run)))) end = { reach, lean: F.lean(S.exit, lean), half: 0.1, through: true };
  }
  if (!end) {
    const next = legs[1], deep = given && !next.n && next.d === 0 && next.b.v0 <= -0.3 && next.b.v1 >= 0.3 ? next.b.u1 : pad.u1;
    if (deep < 0.85 && !given) return null;
    if (!given && next.d !== 0 && Math.min(next.b.u1, deep) - Math.max(next.b.u0, 0.3) < 0.85) return null;
    const span = Math.min(-pad.v0, pad.v1), lean = span > BODY + 0.08 ? 0 : clamp(0, pad.v0 + 0.4, Math.max(pad.v0 + 0.4, pad.v1 - 0.4));
    if (Math.abs(lean) > 0.8 && !given) return null;
    end = { reach: clamp(deep - 0.38, 0.5, 1.2), lean: F.lean(S.exit, lean), half: lean ? 0.08 : Math.max(0.05, span - BODY), through: false };
    if (straight) cost += 1;
  }
  if (end.lean) cost += 0.8 + Math.abs(end.lean);

  for (const l of legs) {
    if (areaOf(l.b) < 1e-6) continue;
    const soft = S.soft.count(l.b);
    cost += soft * (S.guard ? 6 : 0.8) + S.stuff.count(l.b) * 0.4 + areaOf(l.b) * 0.3;
  }
  if (S.guard && !given) for (const q of S.doors) if (legs.some((l) => meets(l.b, q.b, -0.02))) return null;
  if (S.guard) for (const l of legs) for (const t of [1, 3]) {
    const d = ((l.d + t) & 3) as Way4, g = S.run(d, edge(l.b, d), ...across(l.b, d), 0.9);
    if (g > 0.05 && g < 0.8) cost += 0.6 * lengthOf(l.b, l.d);
  }
  return { legs, top, tread, end, cost };
}

function stands(S: Site, p: [number, number], legs: Leg[], on = false) {
  const r = 0.3;
  if (!on && legs.some((l) => meets(l.b, box(p[0] - 0.2, p[0] + 0.2, p[1] - 0.2, p[1] + 0.2)))) return false;
  if (S.solids.some((s) => meets(s, box(p[0] - 0.2, p[0] + 0.2, p[1] - 0.2, p[1] + 0.2)))) return false;
  const [x, z] = S.F.at(...p), P = S.plan;
  for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (P.roomAt(x + a, z + b) < 0) return false;
  const k = P.nearest(x, z, 0.5, (q) => !!P.reach[q] || P.block[q] === 2);
  return k >= 0;
}

function candidates(S: Site): Cand[] {
  const out: Cand[] = [], door = S.exit.door, least = Math.max(S.wide - SLACK, 0.8);
  const grades: [number, number][] = [[risers(S.high, 0.175), 0.3], [risers(S.high), TREAD]];
  if (grades[0][0] === grades[1][0] && S.high > GUARDED) grades.shift();
  const add = (legs: Leg[], tread: number, cost: number) => {
    if (!legs.every((l) => S.free(l.b))) return false;
    const c = finish(S, legs, tread, cost);
    if (c) out.push(c);
    return !!c;
  };
  const L = S.run(3, 0, 0.1, 0.4, 6), R = S.run(1, 0, 0.1, 0.4, 6);
  const snap = (v0: number, v1: number, u0: number, u1: number, most: number): [number, number] => {
    const a = S.run(3, v0, u0, u1, most + 0.1), b = S.run(1, v1, u0, u1, most + 0.1);
    return [a <= most ? v0 - a : v0, b <= most ? v1 + b : v1];
  };
  const uniq = (l: [number, number][]) => l.filter((q, i) => l.findIndex((o) => Math.abs(o[0] - q[0]) < 0.04 && Math.abs(o[1] - q[1]) < 0.04) === i);

  grades.forEach(([n, tread], gi) => {
    const len = (n - 1) * tread, gc = gi * 0.7;
    const lanes: [number, number][] = [];
    for (const w of [Math.max(door.w + 0.2, least), Math.max(S.wide + 0.1, least), Math.max(S.wide, least), least]) {
      const v0 = Math.max(-w / 2, -L), v1 = Math.min(w / 2, R);
      if (v1 - v0 >= least - 1e-6) lanes.push([v0, v1]);
      for (const o of [0.15, -0.15, 0.3, -0.3]) lanes.push([o - w / 2, o + w / 2]);
    }
    for (const land of S.high >= 0.8 ? [1.3, 1.0, 0.7, 0.5] : [0.8, 0.6, 0.45]) {
      for (const [a, b] of uniq(lanes)) {
        const total = land + len;
        for (const [v0, v1] of uniq([snap(a, b, 0.05, total, S.guard ? 0.9 : 0.5), [a, b]])) {
          if (add([{ b: box(0, land, v0, v1), d: 0, n: 0 }, { b: box(land, total, v0, v1), d: 0, n }], tread, gc + Math.max(0, (S.high >= 0.8 ? 1.3 : 0.8) - land) * 3 + Math.abs(v0 + v1) * 1.5 + Math.max(0, S.wide - (v1 - v0)) * 15 + Math.max(0, Math.min(door.w, 2) - (v1 - v0)) * 1.5)) break;
        }
      }
    }

    const half = Math.max(S.wide / 2 + 0.05, 0.55), p0 = Math.max(-half, -L), p1 = Math.min(half, R);
    if (p1 - p0 < 0.8) return;
    const room = S.run(0, 0, p0, p1, 6), depths = new Set<number>([Math.max(1.3, least + 0.1), 1.6, 1.2, 1.0, 2.0, 2.5]);
    if (room < 6) depths.add(room);
    for (const u of S.us) if (u > 0.9 && u < 4) { depths.add(u); depths.add(u + least + 0.1); }
    const flight = (pad: Box, d: Way4, c0: number, c1: number, pre: Leg[], cost: number) => {
      const f = past(pad, d, 0, len, c0, c1);
      if (len < 1e-6 && widthOf(pad, d) - (c1 - c0) > 0.01) return;
      add([...pre, { b: pad, d: pre.length ? pre[pre.length - 1].d : 0, n: 0 }, { b: f, d, n }], tread, gc + cost);
    };
    const along = (pad: Box, d: Way4, pre: Leg[], cost: number) => {
      const [c0, c1] = across(pad, d), w = c1 - c0;
      if (w < least - 1e-6) return;
      const opts: [number, number][] = [[c0, c1]];
      for (const k of [Math.max(S.wide + 0.15, Math.min(1.8, door.w)), Math.max(S.wide, least), least]) if (w > k + 0.1) {
        opts.push([c0, c0 + k], [c1 - k, c1]);
        if (d === 0) { const c = clamp(0, c0 + k / 2, c1 - k / 2); opts.push([c - k / 2, c + k / 2]); }
        for (const e of d & 1 ? S.us : S.vs) { if (e > c0 && e + k <= c1) opts.push([e, e + k]); if (e < c1 && e - k >= c0) opts.push([e - k, e]); }
      }
      for (const [a, b] of uniq(opts)) flight(pad, d, a, b, pre, cost + Math.max(0, 1.4 - (b - a)) + Math.max(0, S.wide - (b - a)) * 15);
    };
    for (const deep of depths) {
      if (deep < 0.85 || deep > room + 0.01) continue;
      const l = S.run(3, 0, 0.05, deep, 5), r = S.run(1, 0, 0.05, deep, 5);
      const a = Math.max(p0, -l), b = Math.min(p1, r);
      const pads = uniq([[a, b], snap(a, b, 0.05, deep, 1.0), [-Math.min(l, 1.6), Math.min(r, 1.6)], [-Math.min(l, 2.4), b], [a, Math.min(r, 2.4)], [-Math.min(l, 3.2), Math.min(r, 3.2)]]);
      for (const [v0, v1] of pads) {
        const pad = box(0, deep, v0, v1);
        if (!S.free(pad)) continue;
        const pc = Math.max(0, 1.3 - deep) * 3;
        along(pad, 0, [], 1 + pc);
        along(pad, 1, [], 2.5 + pc);
        along(pad, 3, [], 2.5 + pc);
      }
    }
    if (out.length < 4) for (const d of [1, 3] as Way4[]) for (const deep of [Math.max(1.2, least + 0.05), 1.0, Math.min(room, 2.2)]) {
      if (deep < 0.85 || deep > room + 0.01) continue;
      const pad = box(0, deep, p0, p1);
      if (!S.free(pad)) continue;
      const far = S.run(d, edge(pad, d), 0.05, deep, 6), k = Math.max(least + 0.1, 1.2);
      for (let go = 0.4; go + k <= far + 0.01; go += 0.4) {
        const walk: Leg = { b: past(pad, d, 0, go), d, n: 0 }, turn = past(pad, d, go, go + k);
        const pre: Leg[] = [{ b: pad, d: 0, n: 0 }, walk];
        for (const e of [0, d, 2] as Way4[]) {
          if (e === 2 && go < 1) continue;
          if (widthOf(turn, e) < least - 1e-6) continue;
          flight(turn, e, ...across(turn, e), pre, 4 + go * 0.6 + (e === d ? 0 : 0.5));
        }
      }
    }
  });
  return out;
}

class Joins {
  plan: Plan; A: Around; taken: number[] = [];
  constructor(plan: Plan, A: Around) {
    this.plan = plan; this.A = A;
    for (const w of A.others) if (guarded(w)) this.taken.push(...this.cells(w.legs));
  }
  private cells(legs: Rect[]) {
    const g = this.plan.grid, out: number[] = [];
    for (const l of legs) { const r = inset(l, -0.3); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) out.push(k); }); }
    return out;
  }
  keeps(legs: Rect[], top: XZ, exit: Exit) {
    const P = this.plan, g = P.grid, mine = this.cells(legs), cells = [...this.taken, ...mine], was = cells.map((k) => P.block[k]);
    const near = (p: XZ, m = 1.0) => P.nearest(p[0], p[1], m, (k) => P.free(k) && !!P.reach[k]);
    for (const k of this.taken) P.block[k] = 1;
    const others = this.A.others.filter(guarded);
    const seed = (p: XZ) => near(p, 1.2);
    const before = P.flood([...P.starts().filter((k) => P.free(k)), ...others.map((w) => seed(w.top)), seed([exit.door.at[0] + exit.door.n[0], exit.door.at[1] + exit.door.n[1]])]);
    for (const k of mine) P.block[k] = 1;
    const start = seed(top);
    let ok = start >= 0;
    if (ok) {
      const got = P.flood([start]);
      const own = P.flood([start, ...others.map((w) => seed(w.top)).filter((k) => k >= 0 && got[k])]);
      const b = new Int32Array(P.rooms.length), a = new Int32Array(P.rooms.length);
      let lost = 0, n = 0;
      for (let k = 0; k < g.n; k++) {
        if (!before[k] || P.block[k]) continue;
        b[P.cellRoom[k]]++;
        if (own[k]) { a[P.cellRoom[k]]++; n++; } else lost++;
      }
      const m2 = g.cell * g.cell;
      ok = n * m2 > 3;
      if (ok && lost * m2 > 4) {
        for (const k of mine) P.block[k] = 0;
        const was0 = P.flood([start]);
        for (const k of mine) P.block[k] = 1;
        b.fill(0); a.fill(0); lost = 0;
        for (let k = 0; k < g.n; k++) {
          if (!was0[k] || P.block[k]) continue;
          b[P.cellRoom[k]]++;
          if (own[k]) a[P.cellRoom[k]]++; else lost++;
        }
        ok = lost * m2 < 6;
        for (let i = 0; ok && i < b.length; i++) if (b[i] * m2 > 1 && a[i] < b[i] * 0.7) ok = false;
        const held = (p: XZ) => { const k = near(p); return k < 0 || !was0[k] || !!own[k]; };
        if (ok) ok = P.links.every((l) => held(l.spot)) && this.A.avoid.every(held);
      }
    }
    for (let i = cells.length - 1; i >= 0; i--) P.block[cells[i]] = was[i];
    return ok;
  }
}

export interface HandLeg { a: XZ; b: XZ; to: XZ }
export function byHand(plan: Plan, exit: Exit, drop: number, legs: HandLeg[], A: Around, tread = TREAD): Well | null {
  const F = new Frame(exit), L = (p: XZ) => F.of(plan.frame.toLocal(p[0], p[1])), o = L([0, 0]), n = risers(Math.abs(drop));
  const out = legs.map((l, i): Leg => {
    const a = L(l.a), b = L(l.b), t = L(l.to), du = t[0] - o[0], dv = t[1] - o[1];
    const d: Way4 = Math.abs(du) > Math.abs(dv) ? (du > 0 ? 0 : 2) : dv > 0 ? 1 : 3, q = box(a[0], b[0], a[1], b[1]);
    if (i < legs.length - 1) return { b: q, d, n: 0 };
    const back = edge(q, ((d + 2) & 3) as Way4), base = d & 1 ? box(q.u0, q.u1, back, back) : box(back, back, q.v0, q.v1);
    return { b: past(base, d, 0, (n - 1) * tread), d, n };
  });
  if (n < 2) return null;
  return laySteps(plan, exit, drop, out, A, tread);
}
