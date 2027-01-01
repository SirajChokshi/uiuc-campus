import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { deferWindows } from '../gen/rebuilt-windows.ts';
import { Grid, area, cleanPoly, edgeDist, inPoly, inRect, maxRect, overlaps, polyArea, rArea, rPoly, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import { groundFloor, type Door, type Exit, type Plan } from '../plan.ts';
import { VACANT_HOLD, holders, letApart, surveyOf, toldWays, upper, type Survey } from './partywalls-seal.ts';

const C = 0.25, FAR = 32;
const INNER = new Set<Kind>(['office', 'open_office', 'meeting', 'clinic', 'classroom', 'studio', 'music', 'computer_lab']);
const CROSS: Partial<Record<Kind, number>> = { storage: 0.8, office: 1, open_office: 1, meeting: 1.1, clinic: 1.1, classroom: 1.1, studio: 1.1, computer_lab: 1.2, workshop: 1.3 };
const NO_DOOR = new Set<Kind>(['restroom', 'bathroom', 'elevator', 'reserved', 'mechanical']);

const seen = new WeakSet<InteriorFloor>();
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const crosses = (of: string[], d: Door) => d.b >= 0 && !!of[d.a] && !!of[d.b] && of[d.a] !== of[d.b] && of[d.a] !== VACANT_HOLD && of[d.b] !== VACANT_HOLD;

function leftOn(p: Plan) {
  const s = surveyOf(p);
  return s ? p.doors.filter((d) => crosses(s.of, d)) : [];
}

function intact(was: Plan, now: Plan) {
  const by = new Map(now.rooms.map((r) => [r.src.id, r])), ok = (p: Plan, at: XZ) => !!p.reach[p.grid.idx(at[0], at[1])];
  return was.rooms.every((r) => !r.reached || by.get(r.src.id)?.reached) && now.rooms.every((r) => r.reached || was.rooms.some((o) => o.src.id === r.src.id))
    && now.exits.length === was.exits.length && now.links.length === was.links.length
    && was.exits.every((e) => now.exits.some((x) => gap(x.door.at, e.door.at) < 1.5 && now.rooms[x.door.a].src.id === was.rooms[e.door.a].src.id && (ok(now, x.land ?? x.spot) || !ok(was, e.land ?? e.spot))))
    && was.links.every((l) => now.links.some((x) => gap(x.at, l.at) < 1.5 && (ok(now, x.spot) || !ok(was, l.spot))));
}

function around(was: Plan, now: Plan) {
  const of = surveyOf(now)!.of, id = (p: Plan, d: Door) => [p.rooms[d.a].src.id, p.rooms[d.b].src.id].sort().join('|');
  const had = new Set(was.doors.filter((d) => d.b >= 0).map((d) => id(was, d)));
  const holds = (from: number, skip: Door) => {
    const got = new Set([from]), out = new Set<string>();
    for (const i of got) {
      if (of[i]) { out.add(of[i]); continue; }
      if (isCirculation(now.rooms[i].kind)) continue;
      for (const d of now.rooms[i].doors) if (d !== skip && d.b >= 0) got.add(across(d, i));
    }
    return out;
  };
  return now.doors.some((d) => {
    if (d.b < 0 || had.has(id(now, d)) || (of[d.a] && of[d.a] === of[d.b])) return false;
    const A = holds(d.a, d), B = holds(d.b, d);
    return A.size > 0 && B.size > 0 && ![...A].some((k) => B.has(k));
  });
}

export function partTenants(plan: Plan, build: () => Plan, L: InteriorLayout, b: Building, pick: (p: Plan, e: Entrance) => Exit | undefined): Plan {
  const f = plan.floor;
  if (seen.has(f)) return plan;
  seen.add(f);
  if (!letApart(b, plan.host) || L.provenance?.status === 'verified' || L.provenance?.status === 'fixture' || fitSkips(b.id)) return plan;
  const again = () => { deferWindows(L); return build(); };
  try {
    const street = L.floors.indexOf(groundFloor(L));
    if (plan.index !== street) {
      if (plan.exits.length || !plan.rooms.some((r) => r.src.tenant)) return plan;
      const of = holders(plan), before = plan.doors.filter((d) => crosses(of, d)).length;
      if (!before) return plan;
      upper.set(f, plan.index < street);
      const next = again();
      if (surveyOf(next) && leftOn(next).length <= before && intact(plan, next) && !around(plan, next)) plan = next;
      else { upper.delete(f); return plan; }
    } else {
      const s = surveyOf(plan);
      if (!s || !leftOn(plan).length) return plan;
      const told = [...s.ways].flatMap(([e, d]) => { const x = pick(plan, e); return x ? [{ e: e.at, at: x.door.at, moved: gap(x.door.at, d.at) > 1 }] : []; });
      if (told.some((q) => q.moved)) {
        toldWays.set(f, told);
        const next = again();
        if (surveyOf(next) && leftOn(next).length < leftOn(plan).length && intact(plan, next) && !around(plan, next)) plan = next;
        else toldWays.delete(f);
      }
    }
    const tried = new Set<string>();
    for (let round = 0; round < 4; round++) {
      const s = surveyOf(plan), left = leftOn(plan);
      if (!s || !left.length) break;
      const job = stranded(plan, s, left).find((j) => !tried.has(j.key));
      if (!job) break;
      tried.add(job.key);
      const was = { rooms: f.rooms, openings: f.openings };
      for (const cut of routes(plan, s, job)) {
        try {
          if (!write(plan, s, job, cut)) continue;
          const next = again();
          if (surveyOf(next) && leftOn(next).length < left.length && intact(plan, next) && !around(plan, next)) { plan = next; break; }
        } catch (err) { console.warn(`[interiors] could not lay a corridor in ${b.id}`, err); }
        f.rooms = was.rooms; f.openings = was.openings;
      }
    }
  } catch (err) { console.warn(`[interiors] could not part occupants in ${b.id}`, err); }
  return plan;
}

interface Job { key: string; hold: string; from: Set<number>; to: Set<number>; shared: boolean; others: Set<number>; back: Door[] }

function stranded(p: Plan, s: Survey, left: Door[], back: Door[] = []): Job[] {
  const { of } = s, shut = new Set([...left.filter((d) => !s.fixed.has(d)), ...back]);
  const comp = new Int32Array(p.rooms.length).fill(-1), groups: number[][] = [];
  for (const r of p.rooms) {
    if (comp[r.i] >= 0) continue;
    const g = [r.i]; comp[r.i] = groups.length;
    for (const i of g) for (const d of p.rooms[i].doors) if (d.b >= 0 && !shut.has(d) && comp[across(d, i)] < 0) { comp[across(d, i)] = groups.length; g.push(across(d, i)); }
    groups.push(g);
  }
  const served = new Set(s.roots.map((i) => comp[i]));
  const got = p.rooms.filter((r) => served.has(comp[r.i]));
  const lost = groups.filter((g, n) => !served.has(n) && g.some((i) => p.rooms[i].reached) && g.some((i) => of[i]));
  const jobs: Job[] = [];
  for (const g of lost) {
    const mine = g.filter((i) => of[i] && of[i] !== VACANT_HOLD).map((i) => p.rooms[i]).sort((m, n) => n.area - m.area);
    if (!mine.length || left.some((d) => s.fixed.has(d) && (g.includes(d.a) || g.includes(d.b)))) continue;
    const main = mine[0], hold = of[main.i], from = new Set(mine.filter((r) => of[r.i] === hold && !NO_DOOR.has(r.kind)).map((r) => r.i));
    const kin = got.filter((r) => of[r.i] === hold && !NO_DOOR.has(r.kind));
    const others = new Set(lost.filter((o) => o !== g).flat().filter((i) => of[i] && INNER.has(p.rooms[i].kind)));
    const to = INNER.has(main.kind) ? got.filter((r) => !of[r.i] && !r.src.unit && (isCirculation(r.kind) || r.kind === 'stairs')) : [];
    const mineBack = back.filter((d) => g.includes(d.a) || g.includes(d.b));
    if (to.length) jobs.push({ key: main.src.id, hold, from, to: new Set(to.map((r) => r.i)), shared: true, others, back: mineBack });
    else if (kin.length && !back.length) jobs.push({ key: main.src.id, hold, from, to: new Set(kin.map((r) => r.i)), shared: false, others: new Set(), back: [] });
  }
  if (!jobs.length && !back.length) {
    const ends = new Set(left.flatMap((d) => [of[d.a], of[d.b]]));
    const ways = p.doors.filter((d) => {
      if (d.b < 0 || !!of[d.a] === !!of[d.b]) return false;
      const [i, o] = of[d.a] ? [d.a, d.b] : [d.b, d.a];
      return ends.has(of[i]) && !!CROSS[p.rooms[o].kind];
    });
    if (ways.length) return stranded(p, s, left, ways).filter((j) => j.back.length);
  }
  const off = (j: Job) => Math.min(...[...j.to].map((i) => gap(p.rooms[i].spot, p.rooms[[...j.from][0]].spot)));
  return jobs.filter((j) => j.from.size).sort((m, n) => off(n) - off(m));
}

const tidy = (l: Polygon[] = []) => l.map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q).sort((m, n) => polyArea(n) - polyArea(m));
function breadth(p: Polygon) {
  const box = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(box) * 0.98) return Math.min(rw(box), rd(box));
  const g = new Grid(box, Math.max(0.25, Math.sqrt(rArea(box) / 3000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}
function minus(p: Polygon, rs: Rect[]) {
  const P = new Partition(p, rs.flatMap((r) => [r.x0, r.x1]), rs.flatMap((r) => [r.z0, r.z1]));
  const m = P.merge(P.pieces.map((c) => (rs.some((r) => inRect(r, c.cx, c.cz)) ? 1 : 0)));
  return { out: tidy(m.get(0)), cut: m.get(1) ?? [] };
}
function union(list: Polygon[]): Polygon | null {
  if (list.length === 1) return cleanPoly(list[0], 0.02);
  const key = (q: XZ) => `${Math.round(q[0] * 200)},${Math.round(q[1] * 200)}`;
  const pts = [...new Map(list.flat(2).map((q) => [key(q), q])).values()];
  const edges = new Map<string, [XZ, XZ]>();
  for (const poly of list) for (const ring of poly) {
    const r = area(ring) < 0 ? ring.slice().reverse() : ring;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      const cuts = pts.map((q) => ({ q, ...segDist(q[0], q[1], a, b) })).filter((c) => c.d < 0.01 && c.t > 1e-4 && c.t < 1 - 1e-4).sort((m, n) => m.t - n.t);
      const run = [a, ...cuts.map((c) => c.q), b];
      for (let j = 1; j < run.length; j++) {
        const u = key(run[j - 1]), v = key(run[j]);
        if (u !== v && !edges.delete(`${v}>${u}`)) edges.set(`${u}>${v}`, [run[j - 1], run[j]]);
      }
    }
  }
  const next = new Map([...edges.values()].map(([a, b]) => [key(a), b]));
  if (!next.size || next.size !== edges.size) return null;
  const start = key([...edges.values()][0][0]), ring: XZ[] = [];
  for (let k = start; next.has(k);) { const q = next.get(k)!; next.delete(k); ring.push(q); k = key(q); }
  return next.size ? null : cleanPoly([ring], 0.02);
}

interface Cut { hall: Polygon; edits: Map<number, Polygon> }

function* routes(p: Plan, s: Survey, job: Job): Generator<Cut> {
  const near = rectOf([...job.from].flatMap((i) => p.rooms[i].poly[0])), B = p.bounds;
  const win = { x0: Math.max(B.x0, near.x0 - FAR), z0: Math.max(B.z0, near.z0 - FAR), x1: Math.min(B.x1, near.x1 + FAR), z1: Math.min(B.z1, near.z1 + FAR) };
  const g = new Grid(win, C, 2), W = g.w, lab = new Int32Array(g.n).fill(-1);
  for (const r of p.rooms.filter((q) => overlaps(q.box, win)).sort((m, n) => n.area - m.area)) g.fill(r.poly, (k) => (lab[k] = r.i));
  for (let k = W; k < g.n - W; k++) if (lab[k] < 0) { if (lab[k - 1] >= 0 && lab[k + 1] >= 0) lab[k] = lab[k - 1]; else if (lab[k - W] >= 0 && lab[k + W] >= 0) lab[k] = lab[k - W]; }
  const cost = p.rooms.map((r) => {
    if (job.from.has(r.i) || job.to.has(r.i) || r.src.id.includes('~p') || r.faces || r.src.furniture?.length || r.src.home || r.src.kind === 'stage' || r.look?.set || r.h > p.height + 0.5) return 0;
    return (CROSS[r.kind] ?? 0) * (s.of[r.i] ? 1.3 : 1);
  });
  const S = W + 1, bad = new Int32Array(S * (g.h + 1)), sum = new Float64Array(S * (g.h + 1));
  for (let j = 0; j < g.h; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, q = (j + 1) * S + i + 1, c = lab[k] >= 0 ? cost[lab[k]] : 0;
    bad[q] = (c ? 0 : 1) + bad[q - 1] + bad[q - S] - bad[q - S - 1];
    sum[q] = c + sum[q - 1] + sum[q - S] - sum[q - S - 1];
  }
  const over = (t: ArrayLike<number>, i: number, j: number, n: number) => t[(j + n) * S + i + n] - t[j * S + i + n] - t[(j + n) * S + i] + t[j * S + i];
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let tries = 0;
  for (const [n, both] of [...(job.others.size ? [[7, true] as const] : []), [7, false], [6, false]] as const) {
    const fits = (i: number, j: number) => i > 0 && j > 0 && i + n < W && j + n < g.h && over(bad, i, j, n) === 0;
    const past = (i: number, j: number, d: number) => {
      const [dx, dz] = D[d];
      let who = -1;
      for (let t = 0; t < n; t++) {
        const a = dx ? (dx > 0 ? i + n : i - 1) : i + t, c = dz ? (dz > 0 ? j + n : j - 1) : j + t, r = lab[c * W + a];
        if (r < 0 || (who >= 0 && r !== who)) return -1;
        who = r;
      }
      return who;
    };
    const M = g.n * 4, N = both ? 2 * M : M, dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap: [number, number][] = [];
    const push = (v: number, k: number) => { let i = heap.push([v, k]) - 1; while (i) { const u = (i - 1) >> 1; if (heap[u][0] <= v) break; heap[i] = heap[u]; i = u; } heap[i] = [v, k]; };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; }
        heap[i] = last;
      }
      return top;
    };
    const beside = (i: number, j: number) => (both && D.some((_, d) => job.others.has(past(i, j, d))) ? M : 0);
    for (let j = 1; j + n < g.h; j++) for (let i = 1; i + n < W; i++) {
      if (!fits(i, j)) continue;
      for (let d = 0; d < 4; d++) if (job.from.has(past(i, j, d ^ 1))) { const k = beside(i, j) + (j * W + i) * 4 + d; dist[k] = 0; push(0, k); }
    }
    const ends: number[] = [], late = new Set<number>();
    while (heap.length && ends.length < 400) {
      const [v, k] = pop();
      if (v > dist[k] + 1e-3 && !late.has(k)) continue;
      if (v > FAR * 2.5) break;
      const d = k & 3, c = (k % M) >> 2, i = c % W, j = (c / W) | 0;
      for (let e = 0; e < 4; e++) {
        if (e === (d ^ 1)) continue;
        const turn = e === d ? 0 : 4;
        const t = past(i, j, e);
        if (job.to.has(t) && (!both || k >= M)) {
          if (p.rooms[t].kind !== 'stairs') { ends.push(k); break; }
          if (!late.has(k)) { late.add(k); push(v + 20, k); break; }
          ends.push(k); break;
        }
        const a = i + D[e][0], z = j + D[e][1];
        if (!fits(a, z)) continue;
        const here = lab[(z + (n >> 1)) * W + a + (n >> 1)];
        const side = (o: number) => { const [dx, dz] = D[o]; return lab[(dz ? (dz > 0 ? z + n + 1 : z - 2) : z + (n >> 1)) * W + (dx ? (dx > 0 ? a + n + 1 : a - 2) : a + (n >> 1))] !== here; };
        const mid = e < 2 ? !side(2) && !side(3) : !side(0) && !side(1);
        const w = v + turn + C * (over(sum, a, z, n) / (n * n)) + (mid ? C * 1.5 : 0), m = (k >= M ? M : beside(a, z)) + (z * W + a) * 4 + e;
        if (w < dist[m] - 1e-3) { dist[m] = w; prev[m] = k; push(w, m); }
      }
    }
    const done: XZ[] = [];
    for (const end of ends) {
      const at: XZ = [g.cx((end % M) >> 2), g.cz((end % M) >> 2)];
      if (done.some((q) => gap(q, at) < 3)) continue;
      done.push(at);
      const cells: [number, number][] = [];
      for (let k = end; k >= 0; k = prev[k]) { const c = (k % M) >> 2, q: [number, number] = [c % W, (c / W) | 0]; const l = cells.at(-1); if (!l || l[0] !== q[0] || l[1] !== q[1]) cells.push(q); }
      const cut = carve(p, cost, legs(g, cells, n), job);
      if (cut) { yield cut; if (++tries >= 4) return; }
      if (done.length >= 8) break;
    }
  }
}

function legs(g: Grid, cells: [number, number][], n: number): Rect[] {
  const out: Rect[] = [];
  let a = 0;
  for (let i = 1; i <= cells.length; i++) {
    if (i < cells.length && (cells[i][0] === cells[a][0] && cells[i - 1][0] === cells[a][0] || cells[i][1] === cells[a][1] && cells[i - 1][1] === cells[a][1])) continue;
    const [p, q] = [cells[a], cells[i - 1]];
    out.push({ x0: g.x0 + Math.min(p[0], q[0]) * C, z0: g.z0 + Math.min(p[1], q[1]) * C, x1: g.x0 + (Math.max(p[0], q[0]) + n) * C, z1: g.z0 + (Math.max(p[1], q[1]) + n) * C });
    a = i - 1;
  }
  return out;
}

function snap(p: Plan, rs: Rect[], cost: number[], grow: boolean): Rect[] {
  const out = rs.map((r) => ({ ...r }));
  for (const r of out) {
    const o = { ...r };
    for (const key of ['x0', 'x1', 'z0', 'z1'] as const) {
      const ax = key[0] === 'x' ? 0 : 1, lo = ax ? o.x0 : o.z0, hi = ax ? o.x1 : o.z1, v = o[key], sg = key[1] === '0' ? -1 : 1;
      let best = 0.6;
      const at = (t: number, w: number) => { const [x, z] = ax ? [t, w] : [w, t]; return p.rooms.find((q) => inRect(q.box, x, z) && inPoly(q.poly, x, z))?.i ?? -1; };
      if (grow) for (const f of [0.25, 0.5, 0.75]) {
        const t = lo + (hi - lo) * f, here = at(t, v - sg * 0.3);
        if (here < 0 || !cost[here]) continue;
        for (let d = 0.1; d < 1.6; d += 0.1) {
          if (at(t, v + sg * d) === here) continue;
          const wall = p.rooms[here].poly[0].map((q, e, ring) => [q, ring[(e + 1) % ring.length]]).find(([A, Z]) => Math.abs(A[ax] - Z[ax]) < 0.05 && Math.abs((A[ax] - v) * sg - d) < 0.15 && Math.min(A[1 - ax], Z[1 - ax]) <= t && Math.max(A[1 - ax], Z[1 - ax]) >= t);
          if (wall && (wall[0][ax] - r[key]) * sg > 0) { r[key] = wall[0][ax]; best = 0; }
          break;
        }
      }
      for (const q of p.rooms) {
        if (!inRect(q.box, ax ? (lo + hi) / 2 : v, ax ? v : (lo + hi) / 2, (hi - lo) / 2 + 1)) continue;
        for (const ring of q.poly) for (let e = 0; e < ring.length; e++) {
          const A = ring[e], Z = ring[(e + 1) % ring.length];
          if (Math.abs(A[ax] - Z[ax]) > 0.05 || Math.abs(A[ax] - v) >= best) continue;
          if (Math.min(hi, Math.max(A[1 - ax], Z[1 - ax])) - Math.max(lo, Math.min(A[1 - ax], Z[1 - ax])) < 0.8) continue;
          best = Math.abs(A[ax] - v); r[key] = A[ax];
        }
      }
    }
  }
  for (let i = 1; i < out.length; i++) {
    const A = out[i - 1], Z = out[i];
    for (const [l, h] of [['x0', 'x1'], ['z0', 'z1']] as const) {
      if (Math.abs(rs[i - 1][l] - rs[i][l]) < 0.01) A[l] = Z[l] = Math.min(A[l], Z[l]);
      if (Math.abs(rs[i - 1][h] - rs[i][h]) < 0.01) A[h] = Z[h] = Math.max(A[h], Z[h]);
    }
  }
  return out;
}

const carve = (p: Plan, cost: number[], raw: Rect[], job: Job): Cut | null => carveAt(p, cost, snap(p, raw, cost, true), job, true) ?? carveAt(p, cost, snap(p, raw, cost, false), job, false);
function carveAt(p: Plan, cost: number[], rs: Rect[], job: Job, grow: boolean): Cut | null {
  if (rs.some((r) => Math.min(rw(r), rd(r)) < 1.4) || p.links.some((l) => rs.some((r) => inRect(r, l.at[0], l.at[1], 1)))) return null;
  const edits = new Map<number, Polygon>(), parts: Polygon[] = [];
  for (const r of p.rooms) {
    const hit = rs.filter((q) => overlaps(r.box, q));
    if (!hit.length) continue;
    const { out, cut } = minus(r.poly, hit), lost = cut.reduce((t, q) => t + polyArea(q), 0);
    if (lost < 0.05) continue;
    if (!cost[r.i]) { if (grow || (lost < 0.6 && (job.from.has(r.i) || job.to.has(r.i)))) continue; return null; }
    const main = out[0];
    if (!main || out.slice(1).reduce((t, q) => t + polyArea(q), 0) > 2.5) return null;
    const a = polyArea(main), back = r.kind === 'storage';
    if (a < (back ? 5 : Math.max(10, r.area * 0.55)) || breadth(main) < (back ? 1.5 : Math.min(2.8, breadth(r.poly) - 0.05))) return null;
    if (r.doors.some((d) => d.kind === 'exit' && edgeDist(main, d.at[0], d.at[1]) > 0.4)) return null;
    edits.set(r.i, main);
    parts.push(...cut, ...out.slice(1));
  }
  const hall = parts.length ? union(parts) : null;
  return hall && hall.length === 1 ? { hall, edits } : null;
}

function shared(A: Polygon, B: Polygon) {
  let best: { at: XZ; len: number } | null = null;
  for (const ra of A) for (let i = 0; i < ra.length; i++) {
    const a = ra[i], b = ra[(i + 1) % ra.length], L = gap(a, b);
    if (L < 1.3) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
    for (const rb of B) for (let j = 0; j < rb.length; j++) {
      const c = rb[j], d = rb[(j + 1) % rb.length];
      const off = (q: XZ) => Math.abs((q[0] - a[0]) * dz - (q[1] - a[1]) * dx), t = (q: XZ) => (q[0] - a[0]) * dx + (q[1] - a[1]) * dz;
      if (off(c) > 0.2 || off(d) > 0.2) continue;
      const t0 = Math.max(0, Math.min(t(c), t(d))), t1 = Math.min(L, Math.max(t(c), t(d)));
      if (t1 - t0 >= 1.4 && (!best || t1 - t0 > best.len)) best = { at: [a[0] + (dx * (t0 + t1)) / 2, a[1] + (dz * (t0 + t1)) / 2], len: t1 - t0 };
    }
  }
  return best;
}

function write(p: Plan, s: Survey, job: Job, { hall, edits }: Cut) {
  const f = p.floor, fr = p.frame, id = `${f.level}~p${f.rooms.length}`;
  const world = (q: XZ): XZ => { const w = fr.toWorld(q[0], q[1]); return [Math.round(w[0] * 1000) / 1000, Math.round(w[1] * 1000) / 1000]; };
  const shape = (q: Polygon) => q.map((r) => r.map(world));
  const poly = (i: number) => edits.get(i) ?? p.rooms[i].poly;
  const like = (p.rooms.find((r) => r.kind === 'corridor' && !r.src.tenant) ?? p.rooms.find((r) => job.to.has(r.i) && isCirculation(r.kind)))?.src;
  const room: InteriorRoom = { id, kind: 'corridor', polygon: shape(hall) };
  if (like) for (const key of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (like[key]) room[key] = like[key];
  if (!job.shared) {
    const own = [...job.to, ...job.from].map((i) => p.rooms[i]).find((r) => s.of[r.i] === job.hold && r.src.tenant)?.src;
    if (own) { room.tenant = own.tenant; if (own.unit) room.unit = own.unit; }
  }
  const opens: InteriorOpening[] = [];
  const door = (at: XZ, a: string, b: string, kind: 'door' | 'open' = 'door', width = 1.5) => opens.push({ at: world(at), yaw: 0, width, kind, between: [a, b] });
  const way = (i: number) => { const q = shared(hall, poly(i)); return q && { i, ...q }; };
  const best = (set: Set<number>) => [...set].map(way).filter((q) => !!q).sort((m, n) => +isCirculation(p.rooms[n.i].kind) - +isCirculation(p.rooms[m.i].kind) || n.len - m.len)[0];
  const A = best(job.from), Z = best(job.to);
  if (!A || !Z) return false;
  const onto = new Set<number>();
  const join = (q: { i: number; at: XZ; len: number }) => {
    if (onto.has(q.i)) return;
    onto.add(q.i);
    const open = job.shared && isCirculation(p.rooms[q.i].kind) && !s.of[q.i];
    door(q.at, id, p.rooms[q.i].src.id, open ? 'open' : 'door', open ? q.len : Math.min(1.5, q.len - 0.2));
  };
  join(A); join(Z);

  const touched = new Set([...edits.keys()].map((i) => p.rooms[i].src.id));
  const sideOf = (i: number, at: XZ) => (!edits.has(i) || edgeDist(edits.get(i)!, at[0], at[1]) < 0.5 ? p.rooms[i].src.id : id);
  const links: [string, string][] = [], byId = new Map(p.rooms.map((r) => [r.src.id, r]));
  for (const d of p.doors) {
    if (d.b < 0 || (!edits.has(d.a) && !edits.has(d.b)) || crosses(s.of, d) || job.back.includes(d)) continue;
    const a = sideOf(d.a, d.at), b = sideOf(d.b, d.at);
    if (a === b) continue;
    const o = a === id ? d.b : b === id ? d.a : -1;
    if (o >= 0) {
      if (onto.has(o) || (!job.shared && s.of[o] !== job.hold && !job.from.has(o))) continue;
      onto.add(o);
    }
    links.push([a, b]);
    door(d.at, a, b, d.kind === 'open' ? 'open' : 'door', Math.min(d.w, 4));
  }
  const hallSide = (q: string) => { const r = byId.get(q); return q === id || (!!r && !s.of[r.i] && isCirculation(r.kind)); };
  for (const i of edits.keys()) {
    const q = way(i), me = p.rooms[i].src.id, own = links.filter((l) => l.includes(me));
    if (q && (job.shared ? !own.some((l) => l.some(hallSide)) : s.of[i] === job.hold && !own.length)) join(q);
  }
  for (const i of job.others) { const q = way(i); if (q) join(q); }

  const kept = (f.openings ?? []).filter((o) => {
    if (!o?.at || o.kind === 'exit' || o.kind === 'window') return true;
    if (o.between?.length === 2) return !o.between.some((q) => touched.has(q)) && !job.back.some((d) => o.between!.includes(p.rooms[d.a].src.id) && o.between!.includes(p.rooms[d.b].src.id));
    const at = fr.toLocal(o.at[0], o.at[1]);
    return !inPoly(hall, at[0], at[1]) && edgeDist(hall, at[0], at[1]) > 1 && ![...edits.keys()].some((i) => edgeDist(p.rooms[i].poly, at[0], at[1]) < 1);
  });
  const swap = new Map([...edits].map(([i, q]) => [p.rooms[i].src.id, shape(q)]));
  f.rooms = [...f.rooms.map((r) => (swap.has(r.id) ? { ...r, polygon: swap.get(r.id)! } : r)), room];
  f.openings = [...kept, ...opens];
  return true;
}
