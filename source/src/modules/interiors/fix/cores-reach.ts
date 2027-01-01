
import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Grid, cleanPoly, edgeDist, inPoly, inRect, inset, maxRect, overlaps, polyArea, rArea, rPoly, rd, rectOf, rw, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';

const HOMES = /apartment|dorm|residence|mixed|hotel/;
const PRICE: Partial<Record<Kind, number>> = { storage: 1, mechanical: 1.2, apartment: 1.4, dorm: 1.8, bedroom: 1.8, office: 1.8, meeting: 1.8, laundry: 2, lounge: 2, living: 2, kitchen: 2.4, restroom: 2.6, bathroom: 2.6, fitness: 2.4, game_room: 2.4, library: 2.6, mailroom: 2.4 };
const SPARE = new Set<Kind>(['storage', 'mechanical', 'office', 'meeting']);
const C = 0.25, FAR = 30;

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const beyond = (w: Wall, i: number) => (w.left === i ? w.right : w.left);
const isCore = (k: Kind) => k === 'stairs' || k === 'elevator';
const isHome = (k: Kind, r: InteriorRoom) => k === 'apartment' || k === 'dorm' || k === 'bedroom' || !!r.unit;
const home = (r: PRoom) => isHome(r.kind, r.src);
const hall = (r: PRoom | undefined) => !!r && isCirculation(r.kind) && !r.src.unit && !r.src.home && r.reached;
const next = (p: Plan, r: PRoom) => r.doors.filter((d) => d.b >= 0).map((d) => p.rooms[across(d, r.i)]);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function price(r: PRoom) {
  const s = r.src, sp = s.space;
  if (s.tenant || s.home || s.unit || s.furniture?.length || r.faces || sp?.stair || sp?.tenant || (sp?.spanLevels ?? 1) > 1) return 0;
  return PRICE[r.kind] ?? 0;
}

export function reachCores(L: InteriorLayout, i: number, probe: () => Plan) {
  const f = L.floors[i];
  if (!HOMES.test(String(L.kind ?? '')) || L.provenance?.status !== 'inferred' || !needs(L, i)) return;
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    let p = probe();
    const tried = new Set<string>();
    for (let n = 0; n < 3; n++) {
      const core = stuck(p).find((r) => !tried.has(r.src.id));
      if (!core) break;
      tried.add(core.src.id);
      const before = { rooms: f.rooms, openings: f.openings };
      let checks = 0;
      for (const fix of fixes(f, p, core)) {
        if (fix()) {
          const q = probe();
          if (sound(p, q, core.src.id)) { p = q; break; }
          checks++;
        }
        Object.assign(f, before);
        if (checks > 2) break;
      }
    }
  } catch (err) { Object.assign(f, was); console.warn(`[interiors] could not reach cores in ${L.buildingId}`, err); }
}

function needs(L: InteriorLayout, i: number) {
  const f = L.floors[i], links = [...(L.floors[i + 1] ? f.links ?? [] : []), ...(L.floors[i - 1]?.links ?? [])].filter((l) => l?.at && l.kind !== 'ramp');
  if (!links.length) return false;
  const kind = new Map<string, Kind>(), rooms = new Map<string, InteriorRoom>(), seen = new Set<string>();
  let homes = 0, area = 0;
  for (const r of f.rooms) {
    if (!r?.polygon || r.kind === 'void') continue;
    const k = normKind(r.kind, L.kind);
    kind.set(r.id, k); rooms.set(r.id, r);
    if (isHome(k, r)) homes++; else if (isCirculation(k)) { seen.add(r.id); area += polyArea(r.polygon); }
  }
  if (homes < 3 || area < 20) return false;
  const adj = new Map<string, string[]>();
  for (const o of f.openings ?? []) {
    if (o?.between?.length !== 2 || !inner(o)) continue;
    const [a, b] = o.between;
    if ([a, b].some((k) => isCore(kind.get(k)!)) && [a, b].some((k) => !rooms.has(k) || edgeDist(rooms.get(k)!.polygon, o.at[0], o.at[1]) > 1.5)) continue;
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b); (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  }
  for (const id of seen) for (const o of adj.get(id) ?? []) { const r = rooms.get(o); if (r && !isHome(kind.get(o)!, r)) seen.add(o); }
  for (const [id, r] of rooms) if (!seen.has(id) && isCore(kind.get(id)!) && !r.unit) return true;
  return false;
}

function flood(p: Plan, from: number[]) {
  const seen = new Set(from);
  for (const i of seen) for (const o of next(p, p.rooms[i])) if (!home(o)) seen.add(o.i);
  return seen;
}
const halls = (p: Plan) => p.rooms.filter(hall).map((r) => r.i);
const served = (r: PRoom) => isCore(r.kind) && !r.src.unit && !r.src.home;

function stuck(p: Plan) {
  const homes = p.rooms.filter(home).length, done = new Set<number>();
  let most = 0;
  for (const h of halls(p)) {
    if (done.has(h)) continue;
    const net = new Set([h]), fronted = new Set<number>();
    for (const i of net) { done.add(i); for (const o of next(p, p.rooms[i])) if (hall(o)) net.add(o.i); else if (home(o)) fronted.add(o.i); }
    most = Math.max(most, fronted.size);
  }
  if (most < 3 || most < homes / 2) return [];
  const seen = flood(p, halls(p));
  return p.rooms.filter((r) => {
    if (seen.has(r.i) || !served(r) || !r.reached) return false;
    const g = [...flood(p, [r.i])].map((i) => p.rooms[i]);
    if (g.some((q) => q.src.tenant || q.kind === 'garage')) return false;
    return !g.some((q) => !isCore(q.kind) && !SPARE.has(q.kind) && new Set(next(p, q).filter(home)).size > 2);
  });
}

function sound(a: Plan, b: Plan, id: string) {
  const lost = (p: Plan) => p.rooms.filter((r) => !r.reached && r.kind !== 'reserved').length;
  if (lost(b) > lost(a) || b.links.length < a.links.length || b.exits.length < a.exits.length) return false;
  const now = flood(b, halls(b)), byId = new Map(b.rooms.map((r) => [r.src.id, r])), core = byId.get(id);
  if (!core || !now.has(core.i)) return false;
  return [...flood(a, halls(a))].every((i) => { const r = byId.get(a.rooms[i].src.id); return !r || now.has(r.i); });
}

const opening = (p: Plan, at: XZ, a: string, b: string, kind: 'door' | 'open' = 'door', width = 1.3): InteriorOpening => ({ at: p.frame.toWorld(at[0], at[1]), yaw: 0, width, kind, between: [a, b] });
const inner = (o: InteriorOpening) => !!o?.at && o.kind !== 'exit' && o.kind !== 'window';
const joins = (p: Plan, o: InteriorOpening, d: Door) => inner(o) && (o.between?.length === 2 ? o.between.includes(p.rooms[d.a].src.id) && o.between.includes(p.rooms[d.b].src.id) : gap(p.frame.toLocal(o.at[0], o.at[1]), d.at) < 1);
const dress = (to: PRoom) => {
  const out: Partial<InteriorRoom> = {};
  for (const k of ['floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial', 'finish'] as const) if (to.src[k]) out[k] = to.src[k];
  return out;
};

function* fixes(f: InteriorFloor, p: Plan, core: PRoom): Generator<() => boolean> {
  const drop = core.doors.filter((d) => d.b >= 0 && home(p.rooms[across(d, core.i)]) && next(p, p.rooms[across(d, core.i)]).some(hall));
  const kept = (f.openings ?? []).filter((o) => !drop.some((d) => joins(p, o, d)));
  const w = core.walls.filter((w) => hall(p.rooms[beyond(w, core.i)]) && w.len >= 1 && (w.gap ?? 0) <= 0.7).sort((m, n) => n.len - m.len)[0];
  if (w) yield () => { f.openings = [...kept, opening(p, [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], core.src.id, p.rooms[beyond(w, core.i)].src.id)]; return true; };
  const ways = new Map<string, Way | null>();
  for (const give of [false, true]) for (const wide of [1.75, 1.25, 1]) for (const bend of [4, 12]) {
    const key = `${wide} ${bend}`;
    if (!ways.has(key)) ways.set(key, bend > 4 && !ways.get(`${wide} 4`) ? null : route(p, core, wide, bend));
    const way = ways.get(key);
    if (way) yield () => carve(f, p, core, way, kept, give);
  }
  yield () => takeOver(f, p, core);
}

export interface Way { rects: Rect[]; to: PRoom }

const route = (p: Plan, core: PRoom, wide: number, bend: number) => findWay(p, core.box, p.rooms.map(price), (i) => i === core.i, (i) => hall(p.rooms[i]), wide, bend);

export function findWay(p: Plan, start: Rect, cost: number[], from: (i: number) => boolean, goal: (i: number) => boolean, wide: number, bend: number): Way | null {
  const N = Math.round(wide / C), W = N * C, win = inset(start, -FAR), g = new Grid(win, C, N + 2), G = g.w;
  const occ = new Int32Array(g.n).fill(-1), near = p.rooms.filter((r) => overlaps(r.box, win)).sort((m, n) => n.area - m.area);
  for (const r of near) g.fill(r.poly, (k) => (occ[k] = r.i));
  for (let k = G; k < g.n - G; k++) if (occ[k] < 0 && occ[k - 1] >= 0 && occ[k + 1] >= 0) occ[k] = occ[k - 1]; else if (occ[k] < 0 && occ[k - G] >= 0 && occ[k + G] >= 0) occ[k] = occ[k - G];
  const T = G + 1, bar = new Int32Array(T * (g.h + 1)), sum = new Float32Array(T * (g.h + 1));
  for (let j = 0; j < g.h; j++) for (let i = 0; i < G; i++) {
    const o = occ[j * G + i], c = o < 0 ? 0 : cost[o], t = (j + 1) * T + i + 1;
    bar[t] = bar[t - 1] + bar[t - T] - bar[t - T - 1] + (c ? 0 : 1);
    sum[t] = sum[t - 1] + sum[t - T] - sum[t - T - 1] + c;
  }
  const box = (a: ArrayLike<number>, k: number) => { const t = Math.floor(k / G) * T + (k % G); return a[t + N * T + N] - a[t + N] - a[t + N * T] + a[t]; };
  const fits = (k: number) => box(bar, k) === 0;
  const step = [1, -1, G, -G];
  const side = (k: number, d: number, t: number) => (d === 0 ? k + N + t * G : d === 1 ? k - 1 + t * G : d === 2 ? k + N * G + t : k - G + t);
  const meet = (k: number, d: number, ok: (o: number) => boolean) => {
    let hit = 0, o = -1;
    for (let t = 0; t < N; t++) { const q = occ[side(k, d, t)]; if (q >= 0 && ok(q)) { hit++; o = q; } }
    return hit >= Math.min(N, 4) ? o : -1;
  };
  const dist = new Float32Array(g.n * 4).fill(Infinity), prev = new Int32Array(g.n * 4).fill(-1);
  const heap: [number, number][] = [];
  const push = (c: number, s: number) => { let i = heap.length; heap.push([c, s]); while (i > 0) { const u = (i - 1) >> 1; if (heap[u][0] <= c) break; [heap[i], heap[u]] = [heap[u], heap[i]]; i = u; } };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; }
    }
    return top;
  };
  g.forRect(inset(start, -W - 0.5), (k) => {
    if (!fits(k)) return;
    for (let d = 0; d < 4; d++) if (meet(k, d, from) >= 0) { dist[k * 4 + (d ^ 1)] = 0; push(0, k * 4 + (d ^ 1)); }
  });
  let end = -1, out = -1, to = -1, spent = 0;
  while (heap.length && spent++ < 80000) {
    const [c, s] = pop();
    if (c > dist[s] + 1e-3) continue;
    const k = s >> 2, d = s & 3;
    for (let e = 0; e < 4 && end < 0; e++) if (e !== (d ^ 1) && (to = meet(k, e, goal)) >= 0) { end = s; out = e; }
    if (end >= 0) break;
    for (let e = 0; e < 4; e++) {
      if (e === (d ^ 1)) continue;
      const n = k + step[e];
      if (!fits(n)) continue;
      const here = occ[n + (N >> 1) * (G + 1)], lo = e < 2 ? 3 : 1, hi = e < 2 ? 2 : 0;
      const mid = occ[side(n, lo, N >> 1)] === here && occ[side(n, hi, N >> 1)] === here ? 1 : 0;
      const t = c + ((box(sum, n) / (N * N)) + mid) * C + (e === d ? 0 : bend);
      if (t < dist[n * 4 + e]) { dist[n * 4 + e] = t; prev[n * 4 + e] = s; push(t, n * 4 + e); }
    }
  }
  if (end < 0) return null;
  const path: number[] = [];
  for (let s = end; s >= 0; s = prev[s]) path.unshift(s);
  const X = (k: number) => g.x0 + (k % G) * C, Z = (k: number) => g.z0 + Math.floor(k / G) * C;
  const legs: { ax: number; a: number; b: number; fwd: boolean }[] = [];
  for (const s of path) {
    const ax = (s & 3) < 2 ? 0 : 1, l = legs[legs.length - 1];
    if (l && l.ax === ax) l.b = s >> 2; else legs.push({ ax, a: l ? l.b : s >> 2, b: s >> 2, fwd: !(s & 1) });
  }
  const lines: { v: number; a: number; b: number }[][] = [[], []];
  for (const r of near) for (const ring of r.poly) ring.forEach((a, n) => {
    const b = ring[(n + 1) % ring.length];
    for (const ax of [0, 1]) if (Math.abs(a[ax] - b[ax]) < 0.03 && Math.abs(a[1 - ax] - b[1 - ax]) > 0.4) lines[ax].push({ v: a[ax], a: Math.min(a[1 - ax], b[1 - ax]), b: Math.max(a[1 - ax], b[1 - ax]) });
  });
  const snap = (ax: number, v: number, a: number, b: number, tol: number) => {
    let best = v, bd = tol;
    for (const l of lines[ax]) { const d = Math.abs(l.v - v); if (d < bd && Math.min(b, l.b) - Math.max(a, l.a) > 0.3) { bd = d; best = l.v; } }
    return best;
  };
  const R = legs.map((l) => {
    const r = [Math.min(X(l.a), X(l.b)), Math.min(Z(l.a), Z(l.b)), Math.max(X(l.a), X(l.b)) + W, Math.max(Z(l.a), Z(l.b)) + W], o = 1 - l.ax;
    const lo = snap(o, r[o], r[l.ax], r[l.ax + 2], 0.9), hi = snap(o, r[o + 2], r[l.ax], r[l.ax + 2], 0.9);
    const dl = lo === r[o] ? Infinity : Math.abs(lo - r[o]), dh = hi === r[o + 2] ? Infinity : Math.abs(hi - r[o + 2]);
    if (dl < 0.9 && dh < 0.9 && hi - lo >= W - 0.3) { r[o] = lo; r[o + 2] = hi; }
    else if (dl <= dh && dl < 0.9) { r[o] = lo; r[o + 2] = lo + W; } else if (dh < 0.9) { r[o] = hi - W; r[o + 2] = hi; }
    return r;
  });
  for (let n = 1; n < R.length; n++) {
    const A = R[n - 1], B = R[n], i = legs[n - 1].ax + (legs[n - 1].fwd ? 2 : 0), j = legs[n].ax + (legs[n].fwd ? 0 : 2);
    A[i] = B[i]; B[j] = A[j];
  }
  const edge = (r: number[], d: number) => { const ax = d < 2 ? 0 : 1, o = 1 - ax, i = ax + (d & 1 ? 0 : 2); r[i] = snap(ax, r[i], r[o], r[o + 2], 0.6); };
  edge(R[0], (path[0] & 3) ^ 1);
  edge(R[R.length - 1], out);
  const rects = R.map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1 }));
  return rects.some((r) => rw(r) < 0.5 || rd(r) < 0.5) ? null : { rects, to: p.rooms[to] };
}

function breadth(m: Polygon) {
  const b = rectOf(m[0]), g = new Grid(b, Math.max(0.25, Math.sqrt(rArea(b) / 3000)), 0), mask = new Uint8Array(g.n);
  g.fill(m, (k) => (mask[k] = 1));
  const q = maxRect(mask, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}

function shared(a: Polygon, b: Polygon, least: number): XZ | null {
  let best: XZ | null = null;
  for (const ring of b) for (let i = 0; i < ring.length; i++) {
    const u = ring[i], v = ring[(i + 1) % ring.length], len = gap(u, v);
    if (len < least) continue;
    const n = Math.ceil(len / 0.2), at = (t: number): XZ => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];
    for (let k = 0, run = 0; k <= n; k++) {
      if (k < n && edgeDist(a, ...at((k + 0.5) / n)) < 0.1) continue;
      const l = ((k - run) / n) * len;
      if (l >= least) { least = l; best = at((run + k) / 2 / n); }
      run = k + 1;
    }
  }
  return best;
}

function union(parts: Polygon[]): Polygon | null {
  if (parts.length === 1) return parts[0];
  const pts = parts.flatMap((m) => m[0]), P = new Partition(rPoly(rectOf(pts)), pts.map((q) => q[0]), pts.map((q) => q[1]));
  const got = (P.merge(P.pieces.map((c) => (parts.some((m) => inPoly(m, c.cx, c.cz)) ? 1 : 0))).get(1) ?? []).sort((m, n) => polyArea(n) - polyArea(m));
  return got[0] && got.slice(1).every((m) => polyArea(m) < 1) ? cleanPoly(got[0], 0.01) : null;
}

function carve(f: InteriorFloor, p: Plan, core: PRoom, way: Way, kept: InteriorOpening[], give: boolean) {
  const { rects } = way, now = new Map<string, Polygon | null>(), halves = new Map<string, { id: string; m: Polygon; src: InteriorRoom }>(), took: Polygon[] = [];
  const lines = [...rects, core.box];
  for (const q of p.rooms) {
    if (q === core || !rects.some((s) => overlaps(inset(s, 0.05), q.box))) continue;
    const P = new Partition(q.poly, lines.flatMap((s) => [s.x0, s.x1]), lines.flatMap((s) => [s.z0, s.z1]));
    const lab = P.pieces.map((c) => (inPoly(core.poly, c.cx, c.cz) ? -1 : rects.some((s) => inRect(s, c.cx, c.cz)) ? 1 : 0));
    if (!lab.includes(1)) continue;
    if (!price(q)) { if (P.pieces.reduce((s, c, k) => s + (lab[k] === 1 ? c.area : 0), 0) > 0.5) return false; continue; }
    const least = home(q) ? (q.kind === 'apartment' ? 16 : 9) : 6;
    const left = (P.merge(lab).get(0) ?? []).filter((m) => polyArea(m) >= least && breadth(m) >= 2.2).sort((m, n) => polyArea(n) - polyArea(m));
    if (!left.length && !SPARE.has(q.kind) && !(give && home(q) && q.area <= 80 && !q.src.number && !q.src.name)) return false;
    const keep = left.slice(0, home(q) && !q.src.name ? 2 : 1);
    now.set(q.src.id, keep[0] ?? null);
    if (keep[1]) halves.set(q.src.id, { id: `${q.src.id}-c`, m: keep[1], src: q.src });
    took.push(...(P.merge(P.pieces.map((c, k) => (lab[k] < 0 ? -1 : keep.some((m) => inPoly(m, c.cx, c.cz)) ? 0 : 1))).get(1) ?? []));
  }
  const pass = took.length ? union(took) : null;
  if (!pass || polyArea(pass) > 90) return false;
  const door = shared(core.poly, pass, 0.8);
  let to = way.to, join = shared(to.poly, pass, 0.9);
  if (!join) for (const h of p.rooms) if (hall(h) && (join = shared(h.poly, pass, 0.9))) { to = h; break; }
  if (!join || !door) return false;
  const id = `${core.src.id}-landing`, world = (m: Polygon) => p.frame.polyToWorld(m);
  f.rooms = [...f.rooms.flatMap((s) => { const m = now.get(s.id); return m === undefined ? [s] : m ? [{ ...s, polygon: world(m) }] : []; }),
    ...[...halves.values()].map((h) => ({ ...h.src, id: h.id, number: undefined, polygon: world(h.m) })), { id, kind: 'corridor', polygon: world(pass), ...dress(to) }];
  const on = (m: Polygon | null | undefined, q: XZ) => !!m && (inPoly(m, q[0], q[1]) || edgeDist(m, q[0], q[1]) < 0.3);
  const owner = (k: string, q: XZ) => (!now.has(k) || on(now.get(k), q) ? k : on(halves.get(k)?.m, q) ? halves.get(k)!.id : on(pass, q) ? id : null);
  const doors: InteriorOpening[] = [];
  for (const o of kept) {
    if (!inner(o)) { doors.push(o); continue; }
    const q = p.frame.toLocal(o.at[0], o.at[1]);
    if (o.between?.length !== 2) { if (!(inPoly(pass, q[0], q[1]) && edgeDist(pass, q[0], q[1]) > 0.3)) doors.push(o); continue; }
    if (o.between.includes(core.src.id) && on(pass, q)) continue;
    const pair = o.between.map((k) => owner(k, q));
    if (pair[0] && pair[1] && pair[0] !== pair[1]) doors.push({ ...o, between: pair as string[] });
  }
  doors.push(opening(p, door, core.src.id, id, 'door', 1.5), opening(p, join, id, to.src.id, 'open', 2));
  const byId = new Map(f.rooms.map((r) => [r.id, r]));
  const fronted = (k: string) => doors.some((o) => o.between?.includes(k) && o.between.some((b) => b !== k && byId.has(b) && isCirculation(normKind(byId.get(b)!.kind))));
  for (const [k, m] of [...now, ...[...halves.values()].map((h) => [h.id, h.m] as const)]) {
    const at = m && !fronted(k) ? shared(m, pass, 1.3) : null;
    if (at) doors.push(opening(p, at, k, id));
  }
  f.openings = doors.filter((o) => !(inner(o) && o.between?.includes(core.src.id) && o.between.some((k) => { const r = byId.get(k); return k !== core.src.id && !!r && isHome(normKind(r.kind), r) && fronted(k); })));
  return true;
}

function takeOver(f: InteriorFloor, p: Plan, core: PRoom) {
  const host = next(p, core).filter((r) => price(r) && r.area <= 80 && (SPARE.has(r.kind) || (home(r) && !r.src.number && p.rooms.filter(home).length > 4))).sort((m, n) => m.area - n.area)
    .find((r) => r.walls.some((w) => hall(p.rooms[beyond(w, r.i)]) && w.len >= 1.2 && !w.gap));
  if (!host) return false;
  const w = host.walls.filter((w) => hall(p.rooms[beyond(w, host.i)]) && !w.gap).sort((m, n) => n.len - m.len)[0], to = p.rooms[beyond(w, host.i)];
  f.rooms = f.rooms.map((s) => (s.id === host.src.id ? { id: s.id, kind: 'corridor', polygon: s.polygon, ...dress(to) } : s));
  f.openings = [...(f.openings ?? []).filter((o) => !(inner(o) && o.between?.includes(host.src.id) && o.between.includes(to.src.id))),
    opening(p, [(w.a[0] + w.b[0]) / 2, (w.a[1] + w.b[1]) / 2], host.src.id, to.src.id, 'open', Math.min(w.len, 3))];
  return true;
}
