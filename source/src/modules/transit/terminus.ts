import type { XZ } from '../../core/data.ts';
import { timeAt, type Pattern } from './network.ts';
import { ACCEL, DECEL, Path, pose, type Junction, type Pose, type RoadMatcher } from './path.ts';
import type { Sim, Trip } from './sim.ts';


export class Approach extends Path {
  shift = 0;
  short = 0;
  from = 0;
  joined = 0;
}

const BEHIND = 80;

const O = pose();
const vertex = (p: Path, k: number): XZ => [p.xs[k], p.zs[k]];

function curve(a: Pose, b: Pose, dot: number): XZ[] {
  const rx = b.x - a.x, rz = b.z - a.z, gap = Math.hypot(rx, rz);
  let h1 = gap * 0.4, h2 = h1;
  const den = a.dx * b.dz - a.dz * b.dx;
  if (dot < 0.9 && Math.abs(den) > 0.3) {
    const t = (rx * b.dz - rz * b.dx) / den, u = (a.dx * rz - a.dz * rx) / den;
    if (t > 0 && u > 0) { h1 = Math.max(t * 0.62, 2); h2 = Math.max(u * 0.62, 2); }
  }
  const n = Math.max(2, Math.ceil(gap / 2.5)), out: XZ[] = [];
  const x1 = a.x + a.dx * h1, z1 = a.z + a.dz * h1, x2 = b.x - b.dx * h2, z2 = b.z - b.dz * h2;
  for (let k = 1; k < n; k++) {
    const t = k / n, s = 1 - t, A = s * s * s, B = 3 * s * s * t, C = 3 * s * t * t, D = t * t * t;
    out.push([A * a.x + B * x1 + C * x2 + D * b.x, A * a.z + B * z1 + C * z2 + D * b.z]);
  }
  return out;
}

function bend(pts: XZ[]) {
  let top = 0;
  for (let k = 1; k < pts.length - 1; k++) {
    const [x0, z0] = pts[k - 1], [x, z] = pts[k], [x1, z1] = pts[k + 1];
    const ux = x - x0, uz = z - z0, vx = x1 - x, vz = z1 - z, l = (Math.hypot(ux, uz) + Math.hypot(vx, vz)) / 2;
    if (l > 0.1) top = Math.max(top, Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) / l);
  }
  return top;
}

function paved(pts: XZ[], roads: RoadMatcher) {
  for (let k = 1; k < pts.length; k++) {
    const [x, z] = pts[k], dx = x - pts[k - 1][0], dz = z - pts[k - 1][1], l = Math.hypot(dx, dz) || 1;
    if (roads.margin(x, z) < 0 || Math.min(roads.margin(x + dz / l, z - dx / l), roads.margin(x - dz / l, z + dx / l)) < -1.8) return false;
  }
  return true;
}

export function approach(p: Pattern, all: Pattern[], roads: RoadMatcher | null, q = p.next): Approach | null {
  if (!q || p.exits || p.path.loop || q.path.loop || q.enters) return null;
  for (const short of [0, 5, 10, 15]) { const way = link(p, q, short, all, roads); if (way) return way; }
  return null;
}

function link(p: Pattern, q: Pattern, short: number, all: Pattern[], roads: RoadMatcher | null): Approach | null {
  const I = p.path, R = q.path, ahead = 7, end = p.calls[p.calls.length - 1].s - short, last = I.xs.length - 1;
  if (end < p.calls[p.calls.length - 2].s + 15) return null;


  const k0 = I.seg(end - BEHIND - 25), k1 = Math.min(last, I.seg(end + ahead) + 1);
  const pts: XZ[] = [];
  for (let k = k0; k <= k1; k++) pts.push(vertex(I, k));
  let held = I.ss[k1];
  const [ax, az] = pts[pts.length - 1], l = I.ss[k1] - I.ss[k1 - 1] || 1;
  const a: Pose = { x: ax, z: az, dx: (ax - I.xs[k1 - 1]) / l, dz: (az - I.zs[k1 - 1]) / l };
  const more = end + ahead - held;
  if (more > 0.5) {
    const m = Math.ceil(more / l);
    for (let k = 1; k <= m; k++) pts.push([ax + a.dx * l * k, az + a.dz * l * k]);
    a.x += a.dx * l * m; a.z += a.dz * l * m; held += l * m;
  }

  let best: { k: number; mid: XZ[]; cost: number } | null = null;
  const limit = Math.min(R.length - 20, q.calls[Math.min(2, q.calls.length - 1)].s);
  for (let k = 1; k < R.xs.length - 2 && R.ss[k] <= limit; k += 2) {
    const b = R.at(R.ss[k], pose()), rx = b.x - a.x, rz = b.z - a.z, along = rx * a.dx + rz * a.dz, dot = a.dx * b.dx + a.dz * b.dz, gap = Math.hypot(rx, rz);
    if (along < 6 || gap > 80 || dot < -0.25 || rx * b.dx + rz * b.dz < 4) continue;
    if (dot > 0.95 && Math.abs(rz * a.dx - rx * a.dz) > gap * 0.2) continue;
    const mid = curve(a, b, dot), line: XZ[] = [pts[pts.length - 2], [a.x, a.z], ...mid, vertex(R, k), vertex(R, k + 1)];
    const sharp = bend(line);
    if (sharp > 0.17) continue;
    const cost = gap + R.ss[k] * 0.5 + sharp * 150;
    if (best && cost >= best.cost) continue;
    if (roads && !paved(line.slice(1, -1), roads)) continue;
    best = { k, mid, cost };
  }
  if (!best) return null;

  pts.push(...best.mid);
  const j = pts.length;
  for (let k = best.k; k < R.xs.length; k++) pts.push(vertex(R, k));
  const len = pts.reduce((t, c, k) => (k && k <= j ? t + Math.hypot(c[0] - pts[k - 1][0], c[1] - pts[k - 1][1]) : t), 0);
  const joined = R.ss[best.k], shift = joined - len - I.ss[k0], from = held + shift;

  const v = pts.map((_, k) => (k >= j ? R.vmax[best.k + k - j] : k0 + k <= k1 ? I.vmax[k0 + k] : Math.min(R.vmax[best.k], 8)));
  const out = new Approach(pts, v, [], false);
  out.shift = shift; out.short = short; out.from = from; out.joined = joined;
  for (let k = 0; k < pts.length; k++) out.ss[k] = k >= j ? R.ss[best.k + k - j] : out.ss[k] + I.ss[k0] + shift;
  out.length = R.length;

  const V = out.vmax, top = Math.min(V.length - 1, j + 40), first = Math.max(0, k1 - k0 - 30);
  for (let k = Math.max(2, k1 - k0 - 2); k < Math.min(pts.length - 2, j + 4); k++) {
    const turn = bend(pts.slice(k - 2, k + 3).filter((_, i) => i % 2 === 0));
    if (turn > 0.005) V[k] = Math.min(V[k], Math.max(3, Math.sqrt(2 / turn)));
  }
  for (let k = top - 1; k >= first; k--) V[k] = Math.min(V[k], Math.sqrt(V[k + 1] ** 2 + 2 * DECEL * 0.85 * (out.ss[k + 1] - out.ss[k])));
  for (let k = first + 1; k <= top; k++) V[k] = Math.min(V[k], Math.sqrt(V[k - 1] ** 2 + 2 * ACCEL * (out.ss[k] - out.ss[k - 1])));

  out.junctions = junctions(out, I.junctions.filter((c) => c.s + shift <= from + 2).map((c) => ({ ...c, s: c.s + shift })), R.junctions.filter((c) => c.s >= joined), all);
  out.decks = [...I.decks.map(([x, y]): [number, number] => [x + shift, Math.min(from, y + shift)]).filter(([x, y]) => y > x), ...R.decks];
  out.spans = R.spans;
  return out;
}

function junctions(out: Approach, before: Junction[], after: Junction[], all: Pattern[]): Junction[] {
  const found = new Map<string, Junction>(), mid = (out.from + out.joined) / 2, c = out.at(mid, pose()), reach = (out.joined - out.from) / 2 + 15;
  const seen = (node: string) => before.some((o) => o.node === node) || after.some((o) => o.node === node && o.s < out.joined + 40);
  for (const p of all) for (const o of p.path.junctions) {
    if (found.has(o.node)) continue;
    p.path.at(o.s, O);
    if (Math.abs(O.x - c.x) > reach || Math.abs(O.z - c.z) > reach || seen(o.node)) continue;
    const hit = out.passes(O.x, O.z)[0];
    if (!hit || hit.d > 4 || hit.s < out.from || hit.s > out.joined) continue;
    const h = out.at(hit.s, pose());
    if (h.dx * O.dx + h.dz * O.dz > 0.7) found.set(o.node, { ...o, s: hit.s });
  }
  return [...before, ...[...found.values()].sort((x, y) => x.s - y.s), ...after];
}

interface Ways {
  all: Pattern[]; roads: RoadMatcher | null;
  way?: Approach | null;
  away?: { q: Pattern; way: Approach } | null;
}
const links = new WeakMap<Pattern, Ways>();

export function linkTermini(all: Pattern[], roads: RoadMatcher | null) {
  for (const p of all) if (!p.exits && !p.path.loop) links.set(p, { all, roads });
}

function wayFrom(p: Pattern): Approach | null {
  const L = links.get(p);
  if (!L) return null;
  if (L.way === undefined) L.way = approach(p, L.all, L.roads);
  return L.way;
}

export const pullUp = (p: Pattern) => wayFrom(p)?.short ?? 0;

function wayAway(p: Pattern) {
  const L = links.get(p);
  if (!L) return null;
  const own = wayFrom(p);
  if (own) return { q: p.next!, way: own };
  if (L.away === undefined) {
    L.away = null;
    const end = p.calls[p.calls.length - 1].stop.data.at;
    const near = (q: Pattern) => Math.hypot(q.calls[0].stop.data.at[0] - end[0], q.calls[0].stop.data.at[1] - end[1]);
    for (const q of L.all.filter((q) => q !== p && q !== p.next && near(q) < 150).sort((a, b) => near(a) - near(b)).slice(0, 6)) {
      const way = link(p, q, 0, L.all, L.roads);
      if (way) { L.away = { q, way }; break; }
    }
  }
  return L.away;
}

export const goesOn = (p: Pattern) => !!wayAway(p);

export function continueRun(sim: Sim, old: Trip, retire = false): Trip | null {
  const p = old.pattern, on = wayAway(p), end = p.calls[p.calls.length - 1].s;
  if (!on) return null;
  const { q, way } = on, s = old.s + way.shift;
  if (old.s < end - BEHIND || s > way.from) return null;
  const leave = () => {
    const tr = sim.addExtra(q, 0);
    return Object.assign(tr, { s, i: q.calls.length, dwelling: false, live: true, long: old.long, way, leaving: true });
  };
  if (retire || q !== p.next || !sim.active(q) || old.s > end - way.short + 0.5) return leave();
  const first = q.calls[0];
  const here = s > first.s - 35;
  const i = here ? 0 : q.calls.findIndex((c) => c.s > s);
  if (i < 0) return leave();
  const t = here ? first.arrive : timeAt(q, s, i);
  const off = (o: Trip) => o.t - t - Math.round((o.t - t) / q.cycle) * q.cycle;
  let tr: Trip | null = null;
  for (const o of sim.trips) if (o.pattern === q && !o.live && !o.extra && (!tr || Math.abs(off(o)) < Math.abs(off(tr)))) tr = o;
  if (!tr) return leave();
  tr.delay = Math.max(-q.headway * 0.4, Math.min(q.headway * 0.4, off(tr)));
  return Object.assign(tr, { t, s, i, dwelling: here, live: true, holdUntil: 0, way });
}
