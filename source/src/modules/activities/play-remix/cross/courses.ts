import type { Road, XZ } from '../../../../core/data.ts';
import { isDrivable } from '../../../../core/geo.ts';
import { dist, Path, type RoadGraph } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { placeName, type Hub, type Network } from '../../packs/veo/hubs.ts';
import { ease, passable, toPath } from '../../packs/veo/route.ts';
import { dodge } from '../../play-fix/veo/dodge.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';

export interface Way {
  path: Path;
    clock: number[];
    pace: number[];
  par: number;
}
export interface Detour { way: Way; stop: XZ; s: number; from: number; to: number; extra: number; name: string }
export interface Course {
  to: Hub;
    fast: Way;
    quiet: Way | null;
    fork: [number, number]; join: [number, number];
    crowds: [number, number][];
  detours?: (Detour | null)[];
}

const ODD = /church|chapel|funeral|hospital|police|school\b|memorial|cemeter|hillel|newman|chabad|temple|mosque|ministr|parking|garage|casa cultural|cultural|hillel|women|veteran|lgbt/i;
export const TOP = 9.5, CORNER = 5.5;
const pts = (p: Path) => p.points.map((q) => q.at);
const end = (p: Path) => p.points[p.points.length - 1].at;

export function wayOf(path: Path, top = TOP): Way {
  const pace = kit.paceProfile(path, top, CORNER), clock = [0];
  for (const v of pace) clock.push(clock[clock.length - 1] + 5 / v);
  return { path, clock, pace, par: clock[clock.length - 1] };
}
export const clockAt = (w: Way, s: number) => w.clock[Math.max(0, Math.min(w.clock.length - 1, Math.floor(s / 5)))];
export const paceAt = (w: Way, s: number) => w.pace[Math.max(0, Math.min(w.pace.length - 1, Math.floor(s / 5)))];

export function overlap(a: Path, b: Path, near = 25) {
  let on = 0, n = 0;
  for (let s = 10; s < a.length; s += 20) { n++; if (b.project(a.sample(s).at).d < near) on++; }
  return n ? on / n : 1;
}

export function unhook(sites: Pick<Sites, 'clearLine'>, pts: XZ[]): XZ[] {
  const out = [...pts];
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i < out.length - 1; i++) {
    const a = out[i - 1], b = out[i], c = out[i + 1], l1 = dist(a, b) || 1, l2 = dist(b, c) || 1;
    if (((b[0] - a[0]) * (c[0] - a[0]) + (b[1] - a[1]) * (c[1] - a[1])) / (l1 * l2) < -0.3 && Math.min(l1, l2) < 40 && sites.clearLine(a, c)) { out.splice(i, 1); i = Math.max(0, i - 1); }
  }
  return out;
}

export const doubles = (p: Path) => hookAt(p) >= 0;
function hookAt(p: Path) {
  for (let s = 25; s < p.length - 12; s += 5) {
    const u = p.sample(s - 10), v = p.sample(s + 10);
    if (u.dx * v.dx + u.dz * v.dz < -0.6) return s;
  }
  return -1;
}

const street = (r: Road) => isDrivable(r) && r.kind !== 'service';
const inStreet = (sites: Sites, p: XZ) => sites.geo.roadsNear(p[0], p[1], 14, street).some((h) => h.dist < h.road.width / 2 + 1);

function smooth(sites: Sites, list: XZ[]) {
  const p = list.filter((q, i) => !i || dist(q, list[i - 1]) > 0.5), whole = ease(sites, p, 3);
  if (whole.length < p.length || p.length < 12) return whole;
  const out = [p[0]];
  for (let i = 0; i < p.length - 1; i += 8) out.push(...ease(sites, p.slice(i, i + 9), 3).slice(1));
  return out;
}
function twist(p: Path) {
  let b = 0;
  for (let s = 15; s < p.length - 15; s += 15) b += kit.bendAt(p, s, 12);
  return b / (p.length / 100);
}

export function join(...parts: XZ[][]): Path {
  const out: XZ[] = [];
  for (const part of parts) for (const q of part) if (!out.length || dist(out[out.length - 1], q) > 1.5) out.push(q);
  const last = parts[parts.length - 1]?.at(-1);
  if (last && out.length > 1) out[out.length - 1] = last;
  return toPath(out);
}
const slice = (p: Path, a: number, b: number): XZ[] => (b - a < 4 ? [p.sample(a).at, p.sample(b).at] : pts(kit.trim(p, a, b)));

function finish(sites: Sites, raw: Path): Path | null {
  for (let s = raw.length - 8; s > raw.length - Math.min(110, raw.length * 0.3); s -= 6) {
    const p = raw.sample(s).at;
    if (kit.bendAt(raw, s - 8, 10) < 0.25 && !inStreet(sites, p) && !inStreet(sites, raw.sample(s - 10).at)) return kit.trim(raw, 0, s);
  }
  return null;
}

function lead(sites: Sites, start: Path, rest: XZ[]): Path | null {
  const o = start.sample(0).at;
  let i = 0;
  while (i < rest.length - 1 && dist(rest[i], o) < 3) i++;
  const head: XZ[] = [o];
  for (let k = 1; k < start.points.length && start.s[k] < 20; k++) head.push(start.points[k].at);
  const h = head[head.length - 1];
  i = 0;
  let best = Infinity;
  for (let j = 0; j < Math.min(rest.length - 1, 6); j++) { const d = dist(h, rest[j]); if (d < best) { best = d; i = j; } }
  while (i < rest.length - 1 && dist(h, rest[i]) < 6) i++;
  const tail = [...head, ...unhook(sites, [h, ...rest.slice(i)]).slice(1)];
  if (tail.length < 3 || !passable(sites, tail.slice(0, head.length + 1))) return null;
  let k = 1, d = 0;
  while (k < tail.length - 1 && (d += dist(tail[k - 1], tail[k])) < 80) k++;
  return join(tail.slice(0, k), smooth(sites, tail.slice(k)));
}

function splice(sites: Sites, base: Path, a: number, b: number, mid: XZ[], exact = false): Path | null {
  const near = (q: XZ) => base.project(q, Math.max(0, a - 80), Math.min(base.length, b + 80));
  let i = 0, j = mid.length - 1;
  while (i < j && near(mid[i + 1]).d < 10) i++;
  while (j > i && near(mid[j - 1]).d < 10) j--;
  if (j - i < 2) return null;
  const qa = near(mid[i]), qb = near(mid[j]);
  if (qb.s - qa.s < 40) return null;
  const through = (keep: boolean) => {
    let u = i, w = j;
    if (keep) { while (u > 0 && near(mid[u - 1]).d < near(mid[u]).d - 1) u--; while (w < mid.length - 1 && near(mid[w + 1]).d < near(mid[w]).d - 1) w++; }
    const qu = keep ? near(mid[u]) : qa, qw = keep ? near(mid[w]) : qb;
    if (keep && (qu.d > 4 || qw.d > 4 || qw.s - qu.s < 20)) return null;
    const pad = keep ? 2 : 6, sa = Math.max(0, qu.s - pad), sb = Math.min(base.length, qw.s + pad);
    const A = base.sample(sa).at, B = base.sample(sb).at;
    const inner = keep ? mid.slice(u, w + 1).filter((q) => dist(q, A) > 2.5 && dist(q, B) > 2.5) : mid.slice(i + 1, j).filter((q) => dist(q, A) > 10 && dist(q, B) > 10);
    if (!inner.length) return null;
    const link = keep ? [A, ...inner, B] : smooth(sites, unhook(sites, [A, ...inner, B]));
    if (!passable(sites, link)) return null;
    const p = join(slice(base, 0, sa), link, slice(base, sb, base.length));
    return doubles(p) ? null : p;
  };
  return through(exact);
}

export function parting(a: Path, b: Path): { fork: [number, number]; join: [number, number] } {
  let f = 0, j = a.length;
  while (f < a.length && b.project(a.sample(f).at, 0, f + 60).d < 8) f += 4;
  while (j > f && b.project(a.sample(j).at, Math.max(0, b.length - (a.length - j) - 60)).d < 8) j -= 4;
  f = Math.max(0, f - 8); j = Math.min(a.length, j + 8);
  return { fork: [f, b.project(a.sample(f).at, 0, f + 60).s], join: [j, b.project(a.sample(j).at, Math.max(0, b.length - (a.length - j) - 60)).s] };
}

const walkway = (r: Road) => (r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway') && !r.tunnel;
export function breadth(sites: Sites, p: XZ) {
  const h = sites.geo.nearestRoad(p[0], p[1], 4, walkway);
  return h ? { half: h.road.width / 2, kerb: h.road.tags?.footway === 'sidewalk' } : { half: 1.2, kerb: false };
}

export function crowdSpots(sites: Sites, p: Path, a: number, b: number, n: number): [number, number][] {
  const len = Math.min(70, (b - a) / (n + 0.5)), out: [number, number][] = [];
  if (len < 30) return out;
  for (let i = 0; i < n; i++) {
    const want = a + ((b - a) * (i + 0.6)) / (n + 0.3);
    let best = -1, low = Infinity;
    for (let o = -80; o <= 80; o += 10) {
      const s = want + o - len / 2;
      if (s < a + 30 || s + len > b - 10 || out.some(([x, y]) => s < y + 50 && s + len > x - 50)) continue;
      let bad = Math.abs(o) / 80;
      for (let k = 0; k <= len; k += 10) { const q = p.sample(s + k).at, w = breadth(sites, q); bad += kit.bendAt(p, s + k, 10) * 2 + (inStreet(sites, q) ? 3 : 0) + Math.max(0, 2 - w.half) * 0.8 + (w.kerb ? 0.4 : 0); }
      if (bad < low) { low = bad; best = s; }
    }
    if (best >= 0 && low < 9) out.push([best, best + len]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}

function loops(g: RoadGraph, p: Path, a: number, b: number, lo: number, hi: number, off: number, rank: (e: number, at: XZ) => number) {
  const A = g.nearest(p.sample(a).at), B = g.nearest(p.sample(b).at);
  if (A === B) return [];
  const out = g.tree(A, b - a + hi + 40), back = g.tree(B, b - a + hi + 40), direct = out.len.get(B);
  if (direct === undefined) return [];
  const cands: { n: number; k: number }[] = [];
  let i = 0;
  for (const [n, d] of out.len) {
    const r = back.len.get(n);
    if (r === undefined || (i++ & 1)) continue;
    const e = d + r - direct;
    if (e < lo || e > hi || d < 25 || r < 25) continue;
    cands.push({ n, k: rank(e, g.nodes[n].at) });
  }
  cands.sort((x, y) => x.k - y.k);
  const got: { at: XZ; mid: XZ[] }[] = [];
  let tried = 0;
  for (const { n } of cands) {
    const at = g.nodes[n].at;
    if (got.some((q) => dist(q.at, at) < 60) || tried > 400) continue;
    if (++tried > 120 || got.length >= 6) break;
    if (p.project(at).d < off) continue;
    const one = out.pathTo(n), two = back.pathTo(n).reverse();
    if (one.slice(1).some((j) => two.slice(1).includes(j))) continue;
    got.push({ at, mid: [...one, ...two.slice(1)].map((j) => g.nodes[j].at) });
  }
  return got;
}

function quietWay(sites: Sites, g: RoadGraph, fast: Path): Path | null {
  const L = fast.length;
  let best: Path | null = null, top = -Infinity;
  for (const [fa, fb] of [[0.15, 0.9], [0.18, 0.82], [0.2, 0.93], [0.12, 0.72], [0.3, 0.95], [0.25, 0.8], [0.1, 0.9], [0.1, 0.65]]) {
    const a = L * fa, b = L * fb;
    for (const { mid } of loops(g, fast, a, b, L * 0.07, L * 0.32, Math.min(60, L * 0.12), (e) => Math.abs(e - L * 0.14))) {
      const p = splice(sites, fast, a, b, mid);
      if (!p) continue;
      const r = p.length / L, shared = overlap(p, fast, 20);
      if (r < 1.06 || r > 1.34 || shared > 0.75) continue;
      const cut = parting(fast, p);
      if (cut.join[0] - cut.fork[0] < L * 0.25 || cut.fork[0] < Math.min(55, L * 0.08)) continue;
      const score = -Math.max(0, r - 1.15) * 14 - Math.max(0, 1.1 - r) * 8 - shared * 2 - twist(p) * 2;
      if (score > top) { top = score; best = p; }
    }
    if (top > -2) break;
  }
  return best;
}

function swerve(sites: Sites, p: Path, from?: number, to?: number) {
  const d = dodge(sites, p, from, to);
  return d === p || ((passable(sites, pts(d)) || !passable(sites, pts(p))) && (!doubles(d) || doubles(p))) ? d : p;
}

export function courseFor(sites: Sites, to: Hub, fast: Path): Course {
  const g = sites.graph('bike'), q = g.empty ? null : quietWay(sites, g, fast);
  const { fork, join: meet } = q ? parting(fast, q) : { fork: [fast.length * 0.15, fast.length * 0.15] as [number, number], join: [fast.length * 0.85, fast.length * 0.85] as [number, number] };
  const n = fast.length > 700 ? 3 : fast.length > 350 ? 2 : 1;
  const crowds = crowdSpots(sites, fast, fork[0], meet[0], n), f = swerve(sites, fast), w = q && swerve(sites, q);
  const move = (a: Path, b: Path, s: number) => (a === b ? s : b.project(a.sample(s).at, Math.max(0, s - 30), s + 30).s);
  const cut = q && w ? { fork: [move(fast, f, fork[0]), move(q, w, fork[1])] as [number, number], join: [move(fast, f, meet[0]), move(q, w, meet[1])] as [number, number] } : { fork, join: meet };
  return { to, fast: wayOf(f), quiet: w ? wayOf(w) : null, ...cut, crowds: crowds.map(([x, y]) => [move(fast, f, x), move(fast, f, y)]) };
}

export function detourOn(sites: Sites, w: Way, lo: number, hi: number, rng: () => number, avoid: XZ[] = []): Detour | null {
  return tripOff(sites, w, lo, hi, rng, avoid, true) ?? tripOff(sites, w, lo, hi, rng, avoid, false);
}

function tripOff(sites: Sites, w: Way, lo: number, hi: number, rng: () => number, avoid: XZ[], exact: boolean): Detour | null {
  const g = sites.graph('bike'), p = w.path, L = p.length;
  if (g.empty) return null;
  const k = Math.min(1, L / 800), span = Math.max(70, 260 * k);
  let best: Detour | null = null, top = -Infinity;
  for (let t = 0; t < 8 && top < 1; t++) {
    const mid = L * (lo + (hi - lo) * (((t * 3) % 8 + rng()) / 8)), a = Math.max(30, mid - span / 2), b = Math.min(L - 30, mid + span / 2);
    if (b - a < 60) continue;
    for (const { at, mid } of loops(g, p, a, b, 25 * k + 10, 150 * k + 20, 20 * Math.max(k, 0.8), (e) => Math.abs(e - 70 * k - 15) + rng() * 30)) {
      if (avoid.some((q) => dist(q, at) < 120 * k) || inStreet(sites, at)) continue;
      const path = splice(sites, p, a, b, mid, exact);
      if (!path) continue;
      const extra = path.length - L;
      if (extra < 20 || extra > 180) continue;
      const cut = parting(p, path), s = path.project(at, cut.fork[1], cut.join[1]).s, stop = path.sample(s).at;
      const score = 1.5 - Math.abs(extra - 80 * k) / 60 - kit.bendAt(path, s, 8);
      if (score > top) { top = score; best = { way: wayOf(path), stop, s, from: cut.fork[1], to: cut.join[1], extra, name: '' }; }
      if (score > 1) break;
    }
  }
  if (best) {
    const bent = swerve(sites, best.way.path, best.from - 10, best.to + 10);
    if (bent !== best.way.path) { const c = parting(p, bent), s = bent.project(best.stop, c.fork[1], c.join[1]).s, extra = bent.length - L; best = { ...best, way: wayOf(bent), s, stop: bent.sample(s).at, from: c.fork[1], to: c.join[1], extra }; }
  }
  if (best) { const n = placeName(sites, best.stop); best.name = n && !ODD.test(n) && !SOLEMN.test(n) ? n : sites.streetAt(best.stop) || 'the corner'; }
  return best;
}

export function destinations(net: Network, big: boolean, first: { from: Hub; to: Hub; path: Path }, n = 3): { to: Hub; path: Path }[] {
  const sites = net.sites, g = sites.graph('bike'), start = first.path;
  if (g.empty) return [];
  const o = start.sample(0).at;
  const [lo, hi, ideal] = big ? [420, 1050, 850] : [120, 600, 330];
  const tree = g.tree(g.nearest(o), hi * 2, undefined, 25);
  const known = new Set(sites.landmarks.map((l) => l.name));
  const bearing = (p: XZ) => Math.atan2(p[1] - o[1], p[0] - o[0]);
  const apart = (x: number, y: number) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));
  const sights: Hub[] = sites.landmarks.filter((l) => !l.grounds && l.name.length < 34 && !UNSUITABLE.test(l.name) && !SOLEMN.test(l.name) && !ODD.test(l.name))
    .map((l) => ({ id: `sight:${l.name}`, at: l.at, name: l.name, fit: true, mapped: false }));
  const pool = [...net.hubs, ...sights].filter((h) => h.fit && h.name !== first.to.name && h.name !== first.from.name && dist(h.at, o) >= lo && dist(h.at, o) <= hi && tree.len.has(g.nearest(h.at)) && dist(g.nodes[g.nearest(h.at)].at, h.at) < 60)
    .map((h) => ({ h, k: Math.abs((tree.len.get(g.nearest(h.at)) ?? 0) - ideal) / ideal - (known.has(h.name) ? 0.3 : 0) + (h.name.length > 30 ? 0.2 : 0) }))
    .sort((x, y) => x.k - y.k);
  const cands: { to: Hub; path: Path; k: number }[] = [];
  for (const { h, k } of pool.slice(0, 40)) {
    let raw = lead(sites, start, tree.pathTo(g.nearest(h.at)).map((i) => g.nodes[i].at));
    const hook = raw ? hookAt(raw) : -1;
    if (raw && hook > raw.length - 150 && hook > 200) raw = kit.trim(raw, 0, hook - 12);
    if (!raw || doubles(raw) || raw.length < ideal * 0.65 || raw.length > ideal * 1.35) continue;
    const path = finish(sites, raw);
    if (!path) continue;
    const bends = twist(path);
    if (bends <= 1) cands.push({ to: h, path, k: k + bends * 1.5 });
  }
  cands.sort((x, y) => x.k - y.k);
  const got: { to: Hub; path: Path }[] = [], all = [start];
  for (const gap of [0.6, 0]) for (const c of cands) {
    if (got.length >= n) break;
    if (all.some((q) => overlap(c.path, q) > 0.6 || dist(end(q), end(c.path)) < (big ? 200 : 80) || apart(bearing(end(q)), bearing(end(c.path))) < gap)) continue;
    got.push({ to: c.to, path: c.path }); all.push(c.path);
  }
  return got;
}
