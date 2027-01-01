
import type { XZ } from '../../../core/data.ts';
import { cutOf, hangs, RISER, TREAD, wellFrom, type WellLeg } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Well } from '../climb/sidegrade-well.ts';
import { inward, itemRect, stairRect, type Stair } from '../furnish.ts';
import { arrival } from '../gen/stairs.ts';
import { clamp, inPoly, inRect, inset, overlaps, rArea, rCenter, rectOf, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import type { Door, Exit, Plan, PRoom } from '../plan.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const EPS = 0.02;
const FIXED = /pillar|column|pool|ice_surface|dasher|track_surface|stage|court|bleacher|altar|organ|escalator|fountain/;
const HEADROOM = 1.95;

const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const p = Math.min(a0, a1), q = Math.max(a0, a1);
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const sgn = (d: number) => (d < 2 ? 1 : -1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const beyond = (r: Rect, d: number, from: number, to: number, c0 = lo(r, 1 - (d & 1)), c1 = hi(r, 1 - (d & 1))) => mk(d & 1, front(r, d) + sgn(d) * from, front(r, d) + sgn(d) * to, c0, c1);
const pt = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
const dirOf = (n: XZ) => (Math.abs(n[0]) > 0.999 ? (n[0] > 0 ? 0 : 2) : Math.abs(n[1]) > 0.999 ? (n[1] > 0 ? 1 : 3) : -1);
const risersFor = (h: number) => Math.max(1, Math.ceil(h / RISER - 1e-6));

export interface Around { stairs: Stair[]; avoid: XZ[]; others: readonly Well[];   used?: Set<Exit> }
interface Cand { legs: WellLeg[]; top: XZ; cost: number }

function apron(q: Door, i: number, deep: number, side = 0.05): Rect {
  const n = inward(q, i), h = q.w / 2 + side, k = (q.gap || 0) + deep;
  return rectOf([[q.at[0] - n[1] * h, q.at[1] + n[0] * h], [q.at[0] + n[1] * h + n[0] * k, q.at[1] - n[0] * h + n[1] * k]]);
}

class Ground {
  plan: Plan; room: PRoom; exit: Exit; d: number; high: number; wide: number;
  edges: { ax: number; at: number; c0: number; c1: number }[] = [];
  slanted: Rect[] = [];
  keep: Rect[] = [];
  things: Rect[] = [];

  constructor(plan: Plan, exit: Exit, drop: number, width: number, A: Around) {
    this.plan = plan; this.exit = exit; this.room = plan.rooms[exit.door.a]; this.d = dirOf(exit.door.n); this.high = Math.abs(drop);
    this.wide = Math.max(0.9, Math.min(width, exit.door.w));
    const R = this.room, o = exit.door.at, near = (p: XZ, m = 14) => Math.abs(p[0] - o[0]) < m && Math.abs(p[1] - o[1]) < m;
    for (const ring of R.poly) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (Math.abs(a[0] - b[0]) < 0.01) this.edges.push({ ax: 0, at: a[0], c0: Math.min(a[1], b[1]), c1: Math.max(a[1], b[1]) });
      else if (Math.abs(a[1] - b[1]) < 0.01) this.edges.push({ ax: 1, at: a[1], c0: Math.min(a[0], b[0]), c1: Math.max(a[0], b[0]) });
      else this.slanted.push(rectOf([a, b]));
    }
    for (const q of plan.rooms) if (q !== R && q.area < R.area && overlaps(q.box, R.box) && inPoly(R.poly, ...rCenter(q.inner))) this.keep.push(q.box);
    const guard = this.high > GUARDED;
    for (const q of plan.doors) {
      if (q === exit.door || !near(q.at) || (q.a !== R.i && q.b !== R.i)) continue;
      const n = inward(q, R.i), facing = Math.abs(n[0] * exit.door.n[0] + n[1] * exit.door.n[1]) > 0.7;
      if (!guard && !facing) continue;
      const trim = q.kind === 'open' ? -0.1 : facing ? 0 : -Math.max(0, (q.w - 0.9) / 2);
      const r = apron(q, R.i, q.kind === 'open' ? 0.1 : facing ? (guard ? 0.45 : 0.2) : 0.3, trim);
      this.keep.push(r);
    }
    const around = (p: XZ, m: number) => { if (near(p)) this.keep.push({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m }); };
    for (const s of A.stairs) { this.keep.push(stairRect(s, 0.1)); if (guard) around(s.at, 0.4); }
    for (const l of plan.links) {
      if (guard) { around(l.spot, 0.35); around(arrival(plan, l).at, 0.35); }
      if (!A.stairs.some((s) => s.link.room === l.room)) around(l.at, 0.7);
    }
    if (guard) {
      for (const p of A.avoid) around(p, 0.4);
      for (const e of plan.exits) if (e !== exit && !A.others.some((w) => w.exit === e) && (!A.used || A.used.has(e))) around(e.spot, 0.4);
      for (const w of A.others) around(w.top, 0.4);
    }
    for (const w of A.others) for (const l of w.legs) this.keep.push(inset(l, guard ? -0.6 : -0.2));
    for (const it of plan.items) {
      if (!near([it.x, it.z]) || hangs(it)) continue;
      if (isVehicle(it) || FIXED.test(`${it.kind} ${it.src ?? ''}`)) this.keep.push(itemRect(it));
      else if (it.solid && it.room === R.i) this.things.push(itemRect(it));
    }
  }

  inside(x: number, z: number) { return inRect(this.room.box, x, z) && inPoly(this.room.poly, x, z); }

  run(d: number, at: number, c0: number, c1: number, max = 12) {
    const ax = d & 1, s = sgn(d);
    for (const c of [c0 + 0.04, (c0 + c1) / 2, c1 - 0.04]) if (!this.inside(...pt(ax, at + s * 0.04, c))) return 0;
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
  free(d: number, at: number, c0: number, c1: number, max = 12) {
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
    if (q.x1 <= q.x0 || q.z1 <= q.z0) return true;
    for (const [x, z] of [[q.x0, q.z0], [q.x1, q.z0], [q.x0, q.z1], [q.x1, q.z1]]) if (!this.inside(x, z)) return false;
    for (const e of this.edges) if (e.at > lo(q, e.ax) && e.at < hi(q, e.ax) && e.c1 > lo(q, 1 - e.ax) && e.c0 < hi(q, 1 - e.ax)) return false;
    return !this.slanted.some((k) => overlaps(k, q)) && !this.keep.some((k) => overlaps(k, q));
  }
  widen(d: number, at: number, len: number, c0: number, c1: number, most: number): [number, number] {
    const ax = d & 1, a0 = Math.min(at, at + sgn(d) * len), a1 = Math.max(at, at + sgn(d) * len), L = ax ? 2 : 3, R = ax ? 0 : 1;
    const l = this.run(L, c0, a0, a1, most + 0.1), r = this.run(R, c1, a0, a1, most + 0.1);
    return [l <= most && this.free(L, c0, a0, a1, most + 0.1) >= l - EPS ? c0 - l : c0, r <= most && this.free(R, c1, a0, a1, most + 0.1) >= r - EPS ? c1 + r : c1];
  }
}

function candidates(G: Ground, n: number): Cand[] {
  const door = G.exit.door, d = G.d, ax = d & 1, cx = 1 - ax, at = door.at[ax], mid = door.at[cx];
  const need = (k: number) => Math.max(0, k - 1) * TREAD, out: Cand[] = [];
  const less = cx ? 3 : 2, more = cx ? 1 : 0, guard = G.high > GUARDED;
  const a0 = Math.min(at + sgn(d) * 0.1, at + sgn(d) * 0.35), a1 = Math.max(at + sgn(d) * 0.1, at + sgn(d) * 0.35);
  const L = G.run(less, mid, a0, a1, 4), R = G.run(more, mid, a0, a1, 4);
  const half = Math.max(G.wide / 2 + 0.05, Math.min(door.w / 2, 0.9));
  let c0 = mid - Math.min(half, L), c1 = mid + Math.min(half, R);
  if (c1 - c0 < G.wide) { c0 = Math.max(mid - L, c1 - G.wide); c1 = Math.min(mid + R, c0 + G.wide); }
  if (c1 - c0 < G.wide - 0.08) return out;
  const least = Math.min(G.wide, c1 - c0) - 0.01;

  const add = (legs: WellLeg[], cost: number, head = 0.6) => {
    const last = legs[legs.length - 1], e = last.d, f = front(last.r, e), p0 = lo(last.r, 1 - (e & 1)), p1 = hi(last.r, 1 - (e & 1));
    const m = e === d && legs.length === 2 ? clamp(mid, p0 + 0.4, Math.max(p0 + 0.4, p1 - 0.4)) : (p0 + p1) / 2;
    const P = (k: number) => pt(e & 1, f + sgn(e) * k, m);
    const room = G.run(e, f, m - 0.35, m + 0.35, head + 0.3);
    if (room < head) {
      const q = G.plan.doors.find((q) => q !== door && q.b >= 0 && Math.abs(q.n[e & 1]) > 0.9 && (q.a === G.room.i || q.b === G.room.i) && Math.abs(q.at[e & 1] - (f + sgn(e) * room)) < 0.3 && Math.abs(q.at[1 - (e & 1)] - m) < Math.max(0.2, q.w / 2 - 0.3));
      if (!q || G.plan.roomAt(...P(room + 0.5 + (q.gap || 0))) < 0) return;
      cost += 1;
    }
    const top = P(Math.max(0.6, room < head ? room + 0.6 : 0));
    const solid = legs.map((l) => l.r).filter((r) => rArea(r) > 1e-6);
    if (solid.some((r) => inRect(r, top[0], top[1], 0.2))) return;
    for (let i = 0; i < solid.length; i++) for (let j = i + 2; j < solid.length; j++) if (overlaps(inset(solid[i], -0.3), solid[j])) return;
    if (guard) cost += Math.max(0, 1 - G.run(e, f, m - 0.35, m + 0.35, 1)) * 8;
    for (const r of solid) { cost += rArea(r) * 0.2; for (const t of G.things) if (overlaps(t, r)) cost += 0.5; }
    out.push({ legs, top, cost });
  };

  for (const land of [1.2, 0.9, 0.6, 0.45, 0.35]) {
    const len = land + need(n);
    const w = G.widen(d, at, len, c0, c1, guard ? 1.2 : 0.5);
    for (const [p0, p1] of w[0] === c0 && w[1] === c1 ? [[c0, c1]] : [w, [c0, c1]]) {
      if (G.free(d, at, p0, p1, len + 0.1) < len - 1e-6) continue;
      const pad = mk(ax, at, at + sgn(d) * land, p0, p1);
      add([{ r: pad, d, n: 0 }, { r: beyond(pad, d, 0, need(n)), d, n }], (1.2 - land) * 2, guard ? 0.6 : 0.45);
    }
  }
  if (!guard && out.length) return out;

  const lane = Math.max(G.wide, 1.1);
  const lanes = (pad: Rect, e: number, len: number): [number, number][] => {
    const f = front(pad, e), p0 = lo(pad, 1 - (e & 1)), p1 = hi(pad, 1 - (e & 1)), res: [number, number][] = [];
    const tryIt = (q0: number, q1: number) => { if (q1 - q0 >= least && G.free(e, f, q0, q1, len + 0.1) >= len - 1e-6 && !res.some((r) => Math.abs(r[0] - q0) < 0.05 && Math.abs(r[1] - q1) < 0.05)) res.push([q0, q1]); };
    if (p1 - p0 <= lane + 1.2) tryIt(p0, p1);
    if (p1 - p0 > lane + 0.05) for (let q = p0; ; q += 0.25) { const s = Math.min(q, p1 - lane); tryIt(s, s + lane); if (s >= p1 - lane) break; }
    return res.length > 4 ? [res[0], res[1], res[res.length >> 1], res[res.length - 1]] : res;
  };
  const finish = (legs: WellLeg[], pad: Rect, came: number, left: number, turns: number, cost: number) => {
    for (const t of [0, 1, 3]) {
      const e = (came + t) & 3;
      for (const [q0, q1] of lanes(pad, e, need(left))) add([...legs, { r: beyond(pad, e, 0, need(left), q0, q1), d: e, n: left }], cost + (t ? 3 : 0) + turns);
    }
  };
  const onward = (legs: WellLeg[], pad: Rect, came: number, left: number, cost: number) => {
    finish(legs, pad, came, left, 0, cost);
    for (const t of [0, 1, 3]) {
      const e = (came + t) & 3, f = front(pad, e);
      for (const [q0, q1] of lanes(pad, e, 1.2).slice(0, 3)) {
        const F = G.free(e, f, q0, q1, 8), deep = clamp(q1 - q0, 1.1, 1.6);
        for (let go = 0.3; go + deep <= F + EPS && go <= 5; go += 0.6) {
          let k = Math.min(left - 1, Math.floor(go / TREAD + 1e-6) + 1);
          if (k < 2) k = 0;
          const run = need(k), b = beyond(pad, e, run, go + deep, q0, q1);
          const next = [...legs, ...(k ? [{ r: beyond(pad, e, 0, run, q0, q1), d: e, n: k }] : []), { r: b, d: e, n: 0 }];
          finish(next, b, e, left - k, 2, cost + (t ? 3 : 0) + 2);
        }
      }
    }
  };
  const wall = G.run(d, at, c0, c1), room = G.free(d, at, c0, c1);
  const depths = new Set([Math.max(1.1, lane), 1.4, 1.8, 2.4, 3]);
  if (room >= 1.0 && room < 5) depths.add(room);
  for (const deep of depths) {
    if (deep > room + EPS) continue;
    const w = G.widen(d, at, deep, c0, c1, 3);
    for (const [p0, p1] of w[0] === c0 && w[1] === c1 ? [[c0, c1]] : [[c0, c1], w]) {
      const pad = mk(ax, at, at + sgn(d) * deep, p0, p1);
      if (G.holds(pad)) onward([{ r: pad, d, n: 0 }], pad, d, n, Math.abs(deep - 1.3) + (deep === wall ? -0.5 : 0));
    }
  }
  return out;
}

export function joiner(plan: Plan, others: readonly Well[], avoid: XZ[], used?: Set<Exit>) {
  const g = plan.grid, area = g.cell * g.cell;
  const cellsOf = (legs: readonly Rect[]) => {
    const out: number[] = [];
    for (const l of legs) { const r = inset(l, -0.25); g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) out.push(k); }); }
    return out;
  };
  const guarded = others.filter((w) => Math.abs(w.drop) > GUARDED), taken = guarded.flatMap((w) => cellsOf(w.legs));
  const free = (k: number) => plan.free(k);
  const count = (m: Uint8Array) => { const c = new Int32Array(plan.rooms.length); for (let k = 0; k < g.n; k++) if (m[k]) c[plan.cellRoom[k]]++; return c; };
  const shut = <T>(cells: number[], f: () => T): T => {
    const was = cells.map((k) => plan.block[k]);
    for (const k of cells) plan.block[k] = 1;
    try { return f(); } finally { for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = was[i]; }
  };
  const from = (p: XZ) => plan.nearest(p[0], p[1], 1.2, free);
  const starts = () => [...plan.starts().filter(free), ...guarded.map((w) => from(w.top)).filter((k) => k >= 0)];
  const spots: XZ[] = [...plan.links.map((l) => l.spot), ...avoid, ...plan.exits.filter((e) => (!used || used.has(e)) && !others.some((w) => w.exit === e)).map((e): XZ => [e.door.at[0] + e.door.n[0] * 0.8, e.door.at[1] + e.door.n[1] * 0.8])];
  const held = (m: Uint8Array, p: XZ) => plan.nearest(p[0], p[1], 1.0, (k) => !!m[k]) >= 0;
  const base = shut(taken, () => plan.flood(starts())), before = count(base), kept = spots.filter((p) => held(base, p));
  return (exit: Exit, legs: Rect[], top: XZ) => {
    const freed: number[] = [], head = { x0: top[0] - 0.8, z0: top[1] - 0.8, x1: top[0] + 0.8, z1: top[1] + 0.8 };
    for (const r of [...legs.map((l) => inset(l, -0.6)), head]) g.forRect(r, (k) => { if (plan.block[k] === 2) { plan.block[k] = 0; freed.push(k); } });
    const own: XZ = [exit.door.at[0] + exit.door.n[0] * 0.8, exit.door.at[1] + exit.door.n[1] * 0.8];
    const good = shut([...taken, ...cellsOf(legs)], () => {
      const start = plan.nearest(top[0], top[1], 1.0, free);
      if (start < 0) return false;
      const mine = plan.flood([start]), rest = starts(), all = plan.flood([...rest, start]), after = count(all);
      let got = 0;
      for (let k = 0; k < g.n; k++) if (mine[k]) got++;
      if (got * area <= 4) return false;
      for (let i = 0; i < before.length; i++) if (after[i] < before[i] * 0.6 && (before[i] - after[i]) * area > 1.5) return false;
      if (!kept.every((p) => (p[0] === own[0] && p[1] === own[1]) || held(all, p))) return false;
      return !rest.length || rest.some((k) => mine[k]) || plan.wings.length > 0;
    });
    for (const k of freed) plan.block[k] = 2;
    return good;
  };
}

export type Joins = (exit: Exit, legs: Rect[], top: XZ) => boolean;

function headFor(plan: Plan, exit: Exit, drop: number) {
  const cut = cutOf(exit);
  if (!cut) return null;
  if (drop >= 0) return cut.y1 - drop;
  const ceil = plan.rooms[exit.door.a].h, head = Math.min(cut.y1 - drop, ceil - 0.06, Math.max(ceil - 0.44, 2.05 - drop));
  return head + drop < HEADROOM ? null : head;
}

export function search(plan: Plan, exit: Exit, drop: number, width: number, A: Around, joins: Joins, tries = 24): Well | string {
  const head = headFor(plan, exit, drop);
  if (head === null) return cutOf(exit) ? 'no headroom' : 'not on an outer wall';
  if (dirOf(exit.door.n) < 0) return 'slanted wall';
  const G = new Ground(plan, exit, drop, width, A), list = candidates(G, risersFor(Math.abs(drop))).sort((a, b) => a.cost - b.cost);
  if (!list.length) return 'no room inside';
  const seen = new Set<string>();
  for (const c of list) {
    const key = `${c.top[0].toFixed(1)},${c.top[1].toFixed(1)},${c.legs.length}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > tries) break;
    if (Math.abs(drop) > GUARDED && !joins(exit, c.legs.map((l) => l.r), c.top)) continue;
    const well = wellFrom(plan, exit, drop, c.legs, c.top, TREAD, head);
    if (well) return well;
  }
  return 'would cut a room off';
}

