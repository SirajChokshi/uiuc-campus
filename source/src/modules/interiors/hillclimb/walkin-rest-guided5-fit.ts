
import type { XZ } from '../../../core/data.ts';
import { RISER, TREAD, cutOf, siteOf, wellFrom, type WellLeg } from '../climb/sidegrade-fit.ts';
import { GUARDED, type Well } from '../climb/sidegrade-well.ts';
import { inward, itemRect, stairRect, type Stair } from '../furnish.ts';
import { inPoly, inRect, inset, overlaps, rCenter, type Rect } from '../geom.ts';
import { isVehicle } from '../indoor-cars.ts';
import type { Exit, Plan } from '../plan.ts';

const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const EPS = 0.02;
const HEAD = 0.6;
const FIXED = /pillar|column|pool|ice_surface|dasher|track_surface|stage|court|bleacher|altar|organ|escalator|fountain|reception/;

const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1);
const mk = (ax: number, a0: number, a1: number, c0: number, c1: number): Rect => {
  const [p, q] = a0 < a1 ? [a0, a1] : [a1, a0];
  return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
};
const sgn = (d: number) => (d < 2 ? 1 : -1);
const front = (r: Rect, d: number) => (d < 2 ? hi(r, d & 1) : lo(r, d & 1));
const beyond = (r: Rect, d: number, from: number, to: number, c0 = lo(r, 1 - (d & 1)), c1 = hi(r, 1 - (d & 1))) => mk(d & 1, front(r, d) + sgn(d) * from, front(r, d) + sgn(d) * to, c0, c1);
const pt = (ax: number, a: number, c: number): XZ => (ax ? [c, a] : [a, c]);
const less = (d: number) => (d & 1 ? 2 : 3), more = (d: number) => (d & 1 ? 0 : 1);

export const risersFor = (h: number, most = RISER) => Math.max(1, Math.ceil(h / most - 1e-6));

export function joins(plan: Plan, legs: Rect[], top: XZ, others: readonly Well[], avoid: readonly XZ[], exit: Exit, low = false) {
  const g = plan.grid, cells: number[] = [];
  for (const l of [...others.filter((w) => Math.abs(w.drop) > GUARDED).flatMap((w) => w.legs), ...legs]) {
    const r = inset(l, -0.25);
    g.forRect(r, (k) => { if (inRect(r, g.cx(k), g.cz(k))) cells.push(k); });
  }
  const was = cells.map((k) => plan.block[k]);
  for (const k of cells) plan.block[k] = 1;
  try {
    const open = (p: XZ, m = 1.2) => plan.nearest(p[0], p[1], m, (k) => plan.free(k) && !!plan.reach[k]);
    const start = open(top);
    if (start < 0) return false;
    const mine = plan.flood([start]);
    if (low) {
      let got = 0;
      for (let k = 0; k < g.n; k++) got += mine[k];
      return got * g.cell * g.cell > 6;
    }
    const all = plan.flood([...plan.starts(), start, ...others.map((w) => open(w.top))].filter((k) => k >= 0 && plan.free(k)));
    const before = new Int32Array(plan.rooms.length), after = new Int32Array(plan.rooms.length);
    let lost = 0, got = 0;
    for (let k = 0; k < g.n; k++) {
      if (!plan.reach[k] || plan.block[k]) continue;
      before[plan.cellRoom[k]]++;
      if (all[k]) after[plan.cellRoom[k]]++; else lost++;
      if (mine[k]) got++;
    }
    const a = g.cell * g.cell;
    if (lost * a >= 6 || got * a <= 4) return false;
    for (let i = 0; i < before.length; i++) if (before[i] && after[i] < before[i] * 0.8) return false;
    const held = (p: XZ) => { const k = plan.nearest(p[0], p[1], 1.0, (q) => !!plan.reach[q]); return k < 0 || !!all[k]; };
    if (!plan.links.every((l) => held(l.spot)) || !avoid.every(held)) return false;
    for (const e of plan.exits) {
      if (e === exit || others.some((w) => w.exit === e)) continue;
      const p: XZ = [e.door.at[0] + e.door.n[0] * 0.8, e.door.at[1] + e.door.n[1] * 0.8];
      if (!held(p)) return false;
    }
    return true;
  } finally { for (let i = cells.length - 1; i >= 0; i--) plan.block[cells[i]] = was[i]; }
}

interface Cand { legs: WellLeg[]; top: XZ; n: number; run: number; cost: number }

export function* tightWells(plan: Plan, x: Exit, drop: number, stairs: Stair[], avoid: XZ[], others: readonly Well[], doorway: number): Generator<Well> {
  const door = x.door, cut = cutOf(x), S = cut && siteOf(plan, x, drop, stairs, avoid, others, doorway);
  if (!cut || !S) return;
  const R = S.room, d = S.d, ax = d & 1, cx = 1 - ax, at = door.at[ax], mid = door.at[cx], h = Math.abs(drop), guard = h > GUARDED;
  if (drop < 0 && Math.min(cut.y1 - drop, R.h - 0.06) + drop < 1.95) return;

  const keep: Rect[] = [];
  for (const q of plan.rooms) if (q !== R && q.area < R.area && overlaps(q.box, R.box) && inPoly(R.poly, ...rCenter(q.inner))) keep.push(q.box);
  for (const q of plan.doors) {
    if (q === door || (q.a !== R.i && q.b !== R.i) || Math.hypot(q.at[0] - door.at[0], q.at[1] - door.at[1]) > 16) continue;
    if (!guard) continue;
    const n = inward(q, R.i), half = q.w / 2, deep = (q.gap || 0) + (q.kind === 'open' ? 0.05 : 0.4);
    const p: XZ = [q.at[0] - n[1] * half, q.at[1] + n[0] * half], o: XZ = [q.at[0] + n[1] * half + n[0] * deep, q.at[1] - n[0] * half + n[1] * deep];
    keep.push(mk(0, p[0], o[0], Math.min(p[1], o[1]), Math.max(p[1], o[1])));
  }
  for (const s of stairs) keep.push(stairRect(s, 0.15));
  for (const l of plan.links) if (!stairs.some((s) => s.link.room === l.room)) keep.push({ x0: l.at[0] - 0.8, z0: l.at[1] - 0.8, x1: l.at[0] + 0.8, z1: l.at[1] + 0.8 });
  for (const it of plan.items) if (it.solid && Math.hypot(it.x - door.at[0], it.z - door.at[1]) < 20 && (isVehicle(it) || FIXED.test(`${it.kind} ${it.src ?? ''}`))) keep.push(inset(itemRect(it), -0.1));
  for (const w of others) for (const l of w.legs) keep.push(inset(l, guard ? -0.6 : -0.2));
  S.keep = keep; S.others = [];

  const wide = Math.min(doorway, door.w) - 0.08;
  const out: Cand[] = [];
  const free = (e: number, f: number, c0: number, c1: number, max: number) => S.free(e, f, c0, c1, max);

  const finish = (legs: WellLeg[], e: number, c0: number, c1: number, n: number, total: number, run: number, cost: number) => {
    const pad = legs[legs.length - 1].r, len = (n - 1) * run, f = front(pad, e), m = (c0 + c1) / 2;
    if (c1 - c0 < wide) return;
    if (len > 0 && free(e, f, c0, c1, len + 0.05) < len - 1e-6) return;
    const end = f + sgn(e) * len, top = pt(e & 1, end + sgn(e) * 0.6, m);
    const room = S.run(e, end, m - 0.3, m + 0.3, 3);
    if (room < HEAD && (plan.roomAt(...top) < 0 || !plan.doors.some((q) => q !== door && Math.hypot(q.at[0] - top[0], q.at[1] - top[1]) < q.w / 2 + 0.4))) return;
    cost += room < HEAD ? 4 : (3 - room) * 1.2;
    if (others.some((w) => w.legs.some((l) => inRect(l, top[0], top[1], 0.3)))) return;
    if (stairs.some((s) => inRect(stairRect(s, 0.2), top[0], top[1]))) return;
    const flight = beyond(pad, e, 0, len, c0, c1);
    if (legs.some((l) => overlaps(l.r, inset(flight, EPS)))) return;
    out.push({ legs: [...legs, { r: flight, d: e, n }], top, n: total, run, cost: cost + S.clutter(flight, 0.2) + S.clutter(pad, 0.2) * 0.5 });
  };

  const mouths = (pad: Rect, e: number, len: number): [number, number][] => {
    const f = front(pad, e), c0 = lo(pad, 1 - (e & 1)), c1 = hi(pad, 1 - (e & 1)), res: [number, number][] = [];
    const cuts = [c0, c1];
    for (const q of S.edges) if (q.ax !== (e & 1) && q.at > c0 + 0.03 && q.at < c1 - 0.03) cuts.push(q.at);
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1];
      if (b - a < 0.01 || S.run(e, f, a, b, len + 0.1) < len - 1e-6) continue;
      const last = res[res.length - 1];
      if (last && Math.abs(last[1] - a) < 0.02) last[1] = b; else res.push([a, b]);
    }
    return res;
  };

  const climb = (legs: WellLeg[], came: number, left: number, total: number, run: number, turns: number, cost: number, budget: { n: number }) => {
    if (budget.n-- <= 0) return;
    const pad = legs[legs.length - 1].r;
    for (const t of [0, 1, 3]) {
      if (!t && legs.length > 1) continue;
      const e = (came + t) & 3, len = (left - 1) * run, f = front(pad, e);
      for (const [m0, m1] of mouths(pad, e, Math.max(len, 0.3))) {
        const slim = Math.max(wide + 0.15, 1.2);
        const lanes: [number, number][] = m1 - m0 <= Math.max(3, slim + 1) ? [[m0, m1]] : [[m0, m0 + slim], [m1 - slim, m1]];
        if (!t && m1 - m0 > Math.max(3, slim + 1)) { const c = Math.min(m1 - slim / 2, Math.max(m0 + slim / 2, mid)); lanes.push([c - slim / 2, c + slim / 2]); }
        for (const [l0, l1] of lanes) finish(legs, e, l0, l1, left, total, run, cost + (t ? 2 : 0));
        if (turns >= 2 || m1 - m0 < 0.85) continue;
        const l0 = m1 - m0 > 2.6 ? (t ? m0 : Math.min(m1 - 2, Math.max(m0, mid - 1))) : m0, l1 = m1 - m0 > 2.6 ? l0 + 2 : m1;
        const L = free(e, f, l0, l1, 10), wall = S.run(e, f, l0, l1, 10);
        const stops = new Set<number>();
        if (wall < 9.9 && L >= wall - EPS) stops.add(wall);
        for (const side of [less(e), more(e)]) for (const q of S.edges) {
          if (q.ax !== (e & 1) || Math.min(Math.abs(q.c0 - l0), Math.abs(q.c1 - l0), Math.abs(q.c0 - l1), Math.abs(q.c1 - l1)) > 0.05) continue;
          const go = (q.at - f) * sgn(e);
          if (go < 0 || go > 8) continue;
          const edge = side === less(e) ? l0 : l1, a = f + sgn(e) * (go + 0.1), b = f + sgn(e) * (go + 0.5);
          const mouth = S.run(side, edge, Math.min(a, b), Math.max(a, b), 3);
          if (mouth >= wide) stops.add(go + Math.min(mouth, 2.2));
        }
        for (const stop of stops) {
          if (stop > L + EPS || stop < 1.1) continue;
          const deep = Math.min(stop, Math.max(1.0, Math.min(1.6, l1 - l0)));
          const go = stop - deep;
          const k = go >= run * 1 && left > 2 ? Math.min(left - 2, Math.floor(go / run + 1e-6) + 1) : 0;
          for (const kk of k >= 2 ? [k, 0] : [0]) {
            const used = kk ? (kk - 1) * run : 0, rest = stop - used;
            const next: WellLeg[] = [...legs];
            if (kk) next.push({ r: beyond(pad, e, 0, used, l0, l1), d: e, n: kk });
            const b = beyond(pad, e, used, stop, l0, l1);
            if (rest < 0.9 || !S.holds(b) || (kk && !S.holds(next[next.length - 1].r))) continue;
            if (legs.slice(0, -1).some((l) => overlaps(l.r, inset(b, -0.3)))) continue;
            next.push({ r: b, d: e, n: 0 });
            climb(next, e, left - kk, total, run, turns + 1, cost + 2 + stop * 0.4 + (kk ? 0 : 0.5), budget);
          }
        }
      }
    }
  };

  const a0 = at + sgn(d) * 0.1, a1 = at + sgn(d) * 0.4;
  const L = S.run(less(d), mid, Math.min(a0, a1), Math.max(a0, a1), 6), Rr = S.run(more(d), mid, Math.min(a0, a1), Math.max(a0, a1), 6);
  const half = Math.max(door.w / 2 + 0.05, wide / 2 + 0.05);
  let c0 = mid - Math.min(half, L), c1 = mid + Math.min(half, Rr);
  if (c1 - c0 < wide) { c0 = Math.max(mid - L, c1 - wide - 0.05); c1 = Math.min(mid + Rr, c0 + wide + 0.05); }
  if (c1 - c0 < wide) return;
  const wall = S.run(d, at, c0, c1, 8), room = free(d, at, c0, c1, 8);

  for (const [most, run, pen] of [[0.18, 0.3, 0], [RISER, TREAD, 1]]) {
    const n = risersFor(h, most), budget = { n: 200 };
    const depths = new Set([1.0, 0.8, 0.6]);
    if (wall < 4 && room >= wall - EPS) depths.add(wall);
    for (const deep of [1.2, 1.5, 2]) if (deep < room) depths.add(deep);
    for (const deep of depths) {
      if (deep > room + EPS || deep < 0.5) continue;
      const b0 = at, b1 = at + sgn(d) * deep, s0 = Math.min(b0, b1), s1 = Math.max(b0, b1);
      const gl = S.run(less(d), c0, s0, s1, 6), gr = S.run(more(d), c1, s0, s1, 6);
      const fl = free(less(d), c0, s0, s1, 6), fr = free(more(d), c1, s0, s1, 6);
      const spans: [number, number][] = [[c0, c1]];
      const w0 = gl < 1.2 && fl >= gl - EPS ? c0 - gl : c0, w1 = gr < 1.2 && fr >= gr - EPS ? c1 + gr : c1;
      if (w0 !== c0 || w1 !== c1) spans.unshift([w0, w1]);
      if (guard) for (const [p, q] of [[gl < 5.9 && fl >= gl - EPS ? c0 - gl : w0, w1], [w0, gr < 5.9 && fr >= gr - EPS ? c1 + gr : w1], [gl < 5.9 && fl >= gl - EPS ? c0 - gl : w0, gr < 5.9 && fr >= gr - EPS ? c1 + gr : w1]]) {
        if (!spans.some(([u, v]) => u === p && v === q)) spans.push([p, q]);
      }
      for (const [p, q] of spans) {
        const pad = mk(ax, b0, b1, p, q);
        if (!S.holds(pad)) continue;
        climb([{ r: pad, d, n: 0 }], d, n, n, run, 0, pen + Math.max(0, 1.1 - deep) * 3 + (q - p) * deep * 0.15, budget);
      }
    }
  }
  out.sort((a, b) => a.cost - b.cost);
  let tried = 0, given = 0;
  const seen = new Set<string>();
  for (const c of out) {
    const key = `${c.legs.length}:${c.legs[c.legs.length - 1].d}:${Math.round(c.top[0])},${Math.round(c.top[1])}`;
    if (seen.has(key)) continue;
    if (tried++ > 24 || given >= 4) break;
    seen.add(key);
    if (!joins(plan, c.legs.map((l) => l.r), c.top, others, avoid, x, !guard)) continue;
    const w = wellFrom(plan, x, drop, c.legs, c.top, c.run);
    if (!w) continue;
    const f = c.legs[1].r;
    if (w.run && (lo(f, cx) > mid - 0.35 || hi(f, cx) < mid + 0.35)) w.run = 0;
    given++;
    yield w;
  }
}
export const tightWell = (...a: Parameters<typeof tightWells>): Well | null => tightWells(...a).next().value ?? null;
