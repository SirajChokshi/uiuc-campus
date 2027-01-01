import type { XZ } from '../../../../core/data.ts';
import { dist, type Path, type RoadGraph } from '../../graph.ts';
import { short, type Atlas, type Leg, type Stop } from '../../packs/story/atlas.ts';
import { detour, reverses, type Base, type World } from '../../packs/story/chapter.ts';
import { clamp, hasHairpin, toPath, turnsOf } from '../../packs/story/rules.ts';
import type { ForkKind } from './contract.ts';

export interface Fork {
  kind: ForkKind;
  from: number; to: number;
  way: Path;
  guide: Path;
  place: string; meet: string;
  side: number;
  turn: number;
  spot: number;
}

export interface Course {
  name: string;
  leg: Leg; home: Leg;
  path: Path;
  forks: Fork[];
  spots: number[];
  roller: number;
}

const COURSES: { name: string; by: XZ[]; end: string }[] = [
  { name: 'classic', by: [[-540, -575]], end: 'Bromley Hall' },
  { name: 'north', by: [[-415, -768], [-410, -308]], end: 'Presby Hall' },
  { name: 'wright', by: [[-145, -312], [-700, -100]], end: 'Presby Hall' },
  { name: 'sixth', by: [[-150, -768]], end: 'Coble Hall' },
];

export const slice = (p: Path, a: number, b: number): XZ[] => [p.sample(a).at, ...p.points.filter((_q, i) => p.s[i] > a + 1 && p.s[i] < b - 1).map((q) => q.at), p.sample(b).at];

interface Exit { n: number; s: number }

function nodesOn(g: RoadGraph, road: Path) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const { at } of road.points) { x0 = Math.min(x0, at[0]); x1 = Math.max(x1, at[0]); z0 = Math.min(z0, at[1]); z1 = Math.max(z1, at[1]); }
  const on = new Map<number, number>();
  g.nodes.forEach((n, i) => {
    const [x, z] = n.at;
    if (x < x0 - 12 || x > x1 + 12 || z < z0 - 12 || z > z1 + 12 || !n.edges.length) return;
    const q = road.project(n.at);
    if (q.d < 9) on.set(i, q.s);
  });
  return on;
}

function around(g: RoadGraph, a: number, on: Map<number, number>, lo: number, hi: number, limit: number, head: XZ): XZ[][] {
  const cost = new Map<number, number>([[a, 0]]), len = new Map<number, number>([[a, 0]]), back = new Map<number, number>();
  const open: [number, number][] = [[0, a]], done = new Set<number>(), out: XZ[][] = [], hits: number[] = [];
  while (open.length) {
    let k = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i;
    const [c, i] = open[k]; open[k] = open[open.length - 1]; open.pop();
    if (done.has(i)) continue;
    done.add(i);
    const at = on.get(i);
    if (i !== a && at !== undefined) {
      if (at >= lo && at <= hi && hits.every((h) => Math.abs(h - at) > 40)) {
        hits.push(at);
        const ids = [i]; while (ids[ids.length - 1] !== a) ids.push(back.get(ids[ids.length - 1])!);
        out.push(ids.reverse().map((n) => g.nodes[n].at));
      }
      continue;
    }
    const B = g.nodes[i].at, p = back.get(i), A = p === undefined ? undefined : g.nodes[p].at;
    const l0 = A ? dist(A, B) || 1 : 1, ux = A ? (B[0] - A[0]) / l0 : head[0], uz = A ? (B[1] - A[1]) / l0 : head[1];
    for (const e of g.nodes[i].edges) {
      if (done.has(e.to) || (i === a && on.has(e.to))) continue;
      const C = g.nodes[e.to].at, dot = (ux * (C[0] - B[0]) + uz * (C[1] - B[1])) / (e.len || 1);
      if (dot < -0.5) continue;
      const nl = len.get(i)! + e.len, nc = c + e.cost + (dot < 0.8 ? 20 : 0);
      if (nl > limit || nc >= (cost.get(e.to) ?? Infinity)) continue;
      cost.set(e.to, nc); len.set(e.to, nl); back.set(e.to, i); open.push([nc, e.to]);
    }
  }
  return out;
}

interface Branch { from: number; to: number; way: Path }

function apart(road: Path, b: Branch, k: number) {
  let off = 0, n = 0, most = 0;
  for (let s = 10; s < b.way.length - 10; s += 15, n++) {
    const d = road.project(b.way.sample(s).at).d;
    most = Math.max(most, d);
    if (d > 30 * k) off++;
  }
  return n > 0 && most > 70 * k && off / n > 0.6;
}

function trim(road: Path, pts: XZ[]): Branch | null {
  const p = toPath(pts);
  let a = 0, z = p.length;
  while (a < z && road.project(p.sample(a + 4).at).d < 5) a += 4;
  while (z > a && road.project(p.sample(z - 4).at).d < 5) z -= 4;
  if (z - a < 60) return null;
  const from = road.project(p.sample(a).at).s, to = road.project(p.sample(z).at).s;
  if (to <= from) return null;
  const way = toPath([road.sample(from).at, ...slice(p, a + 4, z - 4), road.sample(to).at]);
  return hasHairpin(way) ? null : { from, to, way };
}

export function branches(A: Atlas, road: Path, lo: number, hi: number, g: RoadGraph = A.graph): Branch[] {
  const k = A.k, on = nodesOn(g, road), out: Branch[] = [];
  const real: Exit[] = [...on].filter(([n, s]) => s >= lo && s <= hi - 120 * k && g.nodes[n].edges.some((x) => !on.has(x.to))).map(([n, s]) => ({ n, s })).sort((m, n) => m.s - n.s);
  for (const a of real) {
    const q = road.sample(Math.max(0, a.s - 8));
    for (const pts of around(g, a.n, on, a.s + 120 * k, Math.min(hi + 10, a.s + 560 * k), 700 * k, [q.dx, q.dz])) {
      const br = trim(road, pts);
      if (!br || br.from < lo - 10 || br.to > hi + 10 || !apart(road, br, k)) continue;
      if (out.some((o) => Math.abs(o.from - br.from) < 20 && Math.abs(o.to - br.to) < 20)) continue;
      out.push(br);
    }
  }
  return out;
}

function restOn(way: Path) {
  const turns = turnsOf(way), clear = (s: number) => turns.every((t) => Math.abs(t.s - s) > 22);
  for (const f of [0.5, 0.42, 0.58, 0.35, 0.65, 0.3, 0.72]) if (clear(way.length * f)) return way.length * f;
  return way.length / 2;
}

const street = (A: Atlas, p: XZ) => short(A.sites.streetAt(p) ?? '');
export function nameOn(A: Atlas, p: XZ, not = '') {
  const S = A.sites, near = (r: number) => [...S.landmarks.filter((l) => dist(l.at, p) < r && l.name.length > 5 && l.name.length < 30 && !/Plots|Stadium|Red Grange|Japan House|Morrow|Koinonia/.test(l.name)),
    ...S.buildingsAround(p, 0, r, /academic|dorm|library|apartment|athlet|university|museum/, 10, (b) => !!b.name && b.name.length < 30 && /(Hall|House|Apartments|Commons|Library|Building|Center|Tower|Gym|Gymnasium|Laboratory|Lab|Lofts|Flats|Place)$/.test(b.name) && !/Alpha|Beta|Gamma|Delta|Kappa|Sigma|Phi|Theta|Chi|Omega|Zeta|Church|Newman|Hillel|Wesley|Catholic|Christian|Women|Cultural|Counsel|Former|Koinonia|Stratford|InterVarsity|Lutheran|Baptist|Presbyterian|Episcopal|Methodist|Orthodox|Cooperative|Co-op/i.test(b.name))]
    .map((q) => ({ n: short(q.name), d: dist(q.at, p) })).filter((q) => q.n !== not).sort((m, n) => m.d - n.d)[0]?.n;
  const n = (A.big ? near(110) : undefined) ?? A.nameNear(p, 130);
  return n !== 'the corner' && n !== not ? n : street(A, p) || 'the corner';
}

function fork(A: Atlas, kind: ForkKind, road: Path, b: Branch): Fork {
  const m = road.sample(b.from + 30), w = b.way.sample(Math.min(25, b.way.length / 2)), a = road.sample(Math.max(0, b.from - 20));
  const bend = (q: { dx: number; dz: number }) => Math.atan2(a.dz * q.dx - a.dx * q.dz, a.dx * q.dx + a.dz * q.dz);
  const spot = restOn(b.way);
  const guide = toPath([...slice(road, Math.max(0, b.from - 260), b.from), ...b.way.points.slice(1).map((q) => q.at), ...slice(road, b.to, Math.min(road.length, b.to + 120)).slice(1)]);
  return { kind, from: b.from, to: b.to, way: b.way, guide, spot, side: bend(w) - bend(m) > 0 ? 1 : -1, turn: Math.abs(bend(w)) < 0.5 ? 0 : Math.sign(bend(w)), place: nameOn(A, b.way.sample(spot).at), meet: nameOn(A, road.sample(b.to).at, nameOn(A, b.way.sample(spot).at)) };
}

function bulge(road: Path, b: Branch): { road: Path; b: Branch } {
  const cut = toPath(slice(road, b.from, b.to));
  const next = toPath([...slice(road, 0, b.from), ...b.way.points.slice(1).map((q) => q.at), ...slice(road, b.to, road.length).slice(1)]);
  return { road: next, b: { from: b.from, to: b.from + b.way.length, way: cut } };
}

const flows = (road: Path, b: Branch) => {
  const a = road.sample(Math.max(0, b.from - 12)), z = road.sample(Math.min(road.length, b.to + 12)), p = b.way.sample(10), q = b.way.sample(b.way.length - 10);
  return a.dx * p.dx + a.dz * p.dz > -0.4 && z.dx * q.dx + z.dz * q.dz > -0.4;
};

export function layForks(A: Atlas, road0: Path, rng: () => number, order: ForkKind[] = ['prize', 'cutoff']): { road: Path; forks: Fork[] } {
  const k = A.k;
  const lo = Math.min(260 * k, road0.length * 0.28), tail = Math.min(200 * k, road0.length * 0.22);
  let road = road0;
  const found: { kind: ForkKind; b: Branch }[] = [];
  const gapOf = 50 * k;
  const find = (r: Path) => {
    const list = branches(A, r, lo, r.length - tail).filter((b) => flows(r, b));
    return list.length >= 4 ? list : [...list, ...branches(A, r, lo, r.length - tail, A.sites.graph('legal')).filter((b) => flows(r, b))];
  };
  const list = find(road), turns = new Map(list.map((b) => [b, turnsOf(b.way).length]));
  const span = road.length - tail - lo, noise = new Map(list.map((b) => [b, rng() * 80 * k]));
  const want = lo + span * (order.length > 1 ? 0.2 : 0.5);
  const off = (b: Branch) => Math.abs((b.from + b.to) / 2 - want) * 0.5 + noise.get(b)!;
  const prizes = order.includes('prize') ? list.filter((b) => { const l = b.to - b.from, r = b.way.length / l; return l > 120 * k && r > 0.85 && b.way.length < l + 300 * k && b.way.length < 520 * k && turns.get(b)! <= 3; })
    .map((b) => ({ b, cost: off(b) + Math.abs(b.way.length - (b.to - b.from) - 40 * k) * 0.8 + turns.get(b)! * 25 })) : [];
  const cuts: { b: Branch; swap: boolean; cost: number }[] = [];
  const late = (b: Branch) => (road.length - b.to) * 0.8 + noise.get(b)!;
  if (order.includes('cutoff')) for (const b of list) {
    const l = b.to - b.from, extra = b.way.length - l, n = turns.get(b)!;
    if (road.length - b.to > 420 * k) continue;
    if (b.way.length < l * 0.85 && -extra > 60 * k && b.way.length > 120 * k && l < 620 * k) cuts.push({ b, swap: false, cost: late(b) + n * 30 - 60 * k });
    else if (l > 130 * k && extra > 80 * k && extra < 320 * k && b.way.length < 600 * k && n <= 4) cuts.push({ b, swap: true, cost: late(b) + Math.abs(extra - 180 * k) * 0.5 + n * 30 + extra * 0.3 });
  }
  let top = Infinity, cut: (typeof cuts)[number] | undefined, prize: Branch | undefined;
  for (const c of cuts) {
    if (c.cost + 800 * k < top) { top = c.cost + 800 * k; cut = c; prize = undefined; }
    for (const p of prizes) if (p.b.to < c.b.from - gapOf && c.cost + p.cost < top) { top = c.cost + p.cost; cut = c; prize = p.b; }
  }
  if (!cut) prize = prizes.sort((m, n) => m.cost - n.cost)[0]?.b;
  if (cut?.swap) { const sw = bulge(road, cut.b); road = sw.road; found.push({ kind: 'cutoff', b: sw.b }); }
  else if (cut) found.push({ kind: 'cutoff', b: cut.b });
  if (prize) found.push({ kind: 'prize', b: prize });
  const best = <T>(xs: T[], cost: (x: T) => number) => xs.map((x) => [x, cost(x)] as const).sort((m, n) => m[1] - n[1])[0]?.[0];
  if (!found.length) {
    const any = best(branches(A, road, road.length * 0.2, road.length * 0.85).filter((b) => flows(road, b) && b.way.length < 800 * k), (b) => b.way.length);
    if (any) found.push({ kind: 'prize', b: any });
  }
  found.sort((a, b) => a.b.from - b.b.from);
  return { road, forks: found.map((f) => fork(A, f.kind, road, f.b)) };
}

export function rollerOf(spots: readonly number[], forks: readonly Fork[]) {
  if (spots.length < 4) return -1;
  const cut = forks.find((f) => f.kind === 'cutoff');
  if (!cut) return spots.length - 1;
  let i = -1;
  spots.forEach((s, j) => { if (s < cut.from && !forks.some((f) => s > f.from && s < f.to)) i = j; });
  return i >= 2 && cut.from - spots[i] > 240 ? i : spots.length - 1;
}

export function layDrops(road: Path, forks: readonly Fork[], count = 10): number[] {
  const turns = turnsOf(road), clear = (s: number) => turns.every((t) => s < t.s - 26 || s > t.s + 20);
  const start = Math.min(90, road.length * 0.3), cut = forks.find((f) => f.kind === 'cutoff');
  const end = Math.min(road.length - 70, Math.max(road.length - Math.min(forks.length ? 160 : 250, road.length * 0.3), (forks[forks.length - 1]?.to ?? 0) + 40));
  if (end - start < 60) return road.length > 150 ? [road.length * 0.4, road.length * 0.6] : [];
  const parts: { a: number; b: number; n: number; fixed: boolean; run?: boolean }[] = [];
  let at = start;
  for (const f of forks) {
    const run = f === cut && f.from - at > 330;
    parts.push({ a: at, b: Math.max(at, f.from - (run ? 250 : 60)), n: run ? 1 : 0, fixed: false, run });
    parts.push({ a: f.from + 35, b: f.to - 35, n: f.to - f.from > 150 ? 2 : 1, fixed: true });
    at = f.to + 60;
  }
  parts.push({ a: at, b: end - 60, n: 0, fixed: false });
  const loose = parts.filter((p) => !p.fixed && p.b >= p.a);
  const room = (p: { a: number; b: number }) => Math.floor((p.b - p.a) / 60) + 1;
  let left = count - 1 - parts.reduce((t, p) => t + p.n, 0);
  if (forks.length && parts[0].b - parts[0].a > 35) { left -= 2 - parts[0].n; parts[0].n = 2; }
  while (left > 0) {
    const p = loose.filter((q) => q.n < room(q)).sort((m, n) => (n.b - n.a + 60) / (n.n + 1) - (m.b - m.a + 60) / (m.n + 1))[0];
    if (!p) break;
    p.n++; left--;
  }
  const out: number[] = [];
  for (const p of parts) for (let i = 0; i < p.n; i++) {
    const w = p.b - p.a, even = p.fixed ? p.a + (w * (i + 0.5)) / p.n : p.n === 1 ? p.a + (p.run ? w : w / 2) : p.a + (w * i) / (p.n - 1);
    const s0 = p === parts[0] && forks.length && i === 1 && p.n === 2 && !p.run ? Math.min(even, p.a + 80) : even, prev = out[out.length - 1] ?? -1e9;
    out.push([0, 8, -8, 16, -16, 24, -24].map((o) => clamp(s0 + o, p.a - 5, p.b + 5)).find((s) => clear(s) && s - prev > 30) ?? s0);
  }
  out.push([0, -10, 10, -20, 20, -30].map((o) => end + o).find((s) => clear(s) && s - (out[out.length - 1] ?? 0) > 40) ?? end);
  return out;
}

function through(A: Atlas, from: Stop, by: XZ[], end: string, next: Base): [Leg, Leg] | null {
  const to = A.stopFor(end);
  if (!to || !by.length || dist(from.center, by[0]) > 600) return null;
  const pts: XZ[] = [];
  let at = from.center, head: XZ | undefined;
  for (const q of [...by, to.center]) {
    const r = A.road(at, q, head) ?? A.road(at, q);
    if (!r) return null;
    pts.push(...r.points.map((p) => p.at));
    const e = r.sample(r.length - 4); at = r.sample(r.length).at; head = [e.dx, e.dz];
  }
  const path = toPath(pts), a = path.sample(4), z = path.sample(path.length - 4);
  const face = (s: Stop, q: { dx: number; dz: number }) => (q.dx * s.dx + q.dz * s.dz < -0.5 ? A.flip(s) : s);
  const start = face(from, a), stop = face(to, z), b = A.join(stop, next.stop, true);
  if (!b || hasHairpin(path) || reverses(stop, b) || path.length < 800 || path.length > 1900 || b.path.length < 300 || b.path.length > 1200) return null;
  return [{ from: start, to: stop, path }, b];
}

let otherRoutes: (w: World) => Path[] = () => [];
export const knowRoutes = (f: (w: World) => Path[]) => { otherRoutes = f; };

const cache = new WeakMap<Atlas, Map<string, Course>>();

export function courseFor(w: World, kerb: Stop, next: Base, pick: number, rng: () => number, order?: ForkKind[]): Course {
  const A = w.A, i = A.big ? pick % COURSES.length : 0, key = `${i}:${order?.join() ?? ''}:${Math.round(kerb.center[0])}:${rng().toFixed(4)}`;
  let m = cache.get(A);
  if (!m) cache.set(A, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  const [leg, last] = (i > 0 && through(A, kerb, COURSES[i].by, COURSES[i].end, next)) || detour(w, kerb, next, 1150, 650, [['Icon', 'Bromley Hall'], ['Wolfe School', 'Bromley Hall'], ['Presby Hall']], () => otherRoutes(w));
  const { road, forks: laid } = layForks(A, leg.path, rng, order), spots = layDrops(road, laid);
  const stop = road.length - 30;
  const forks = laid.map((f) => (f.kind !== 'cutoff' || f.to > stop - 5 ? f : {
    ...f, to: stop, meet: leg.to.name || f.meet,
    way: toPath([...f.way.points.map((q) => q.at), ...slice(road, f.to, stop).slice(1)]),
    guide: toPath([...slice(road, Math.max(0, f.from - 260), f.from), ...f.way.points.slice(1).map((q) => q.at), ...slice(road, f.to, road.length).slice(1)]),
  }));
  const c: Course = { name: COURSES[i].name, leg: { ...leg, path: road }, home: A.finish(last), path: A.lanePath(road), forks, spots, roller: rollerOf(spots, laid) };
  m.set(key, c);
  return c;
}
export const COURSE_COUNT = COURSES.length;
