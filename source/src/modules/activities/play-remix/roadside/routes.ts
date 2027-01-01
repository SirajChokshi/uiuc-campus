import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import { dist, type Path } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import type { Env } from '../../packs/encounters/common.ts';
import { add, between, fwd, kerbAhead, kerbAt, right, type Kerb } from '../../packs/encounters/layout.ts';
import { Roads } from '../../packs/jobs/roads.ts';
import type { DriveStyle } from '../../play-popin/pursuit/api.ts';
import type { Leg, Snap } from '../../play-popin/pursuit/drive/net.ts';
import { plans, type Found } from '../../play-popin/pursuit/drive/plan.ts';
import { planner, routesIn, routesOf, type Chart } from '../../play-popin/pursuit/drive/routes.ts';
import type { Site, Sites } from '../../sites.ts';
import { leadFor } from './approach.ts';
import { scoutOf } from './entrance.ts';

export type { Chart, DriveStyle };

export function chartOf(sites: Sites): Chart | null {
  const c = routesIn(sites.data) ?? planner(routesOf(new Roads(sites)));
  return c && !c.net.empty ? c : null;
}

export const scale = (e: Pick<Env, 'big'>) => (e.big ? 1 : 0.6);

export interface Launch {
    at: XZ;
    center: XZ;
  yaw: number;
    park: XZ;
    walk: XZ | null;
  street: string;
    lead: number;
}

function snapAhead(c: Chart, p: XZ, yaw: number, r = 14): Snap | null {
  const F = fwd(yaw);
  for (const q of c.net.near(p[0], p[1], r)) {
    const dot = q.dx * F[0] + q.dz * F[1];
    if (Math.abs(dot) < 0.75) continue;
    const o = dot > 0 ? q : c.net.flip(q);
    if (o) return o;
  }
  return null;
}

export function wayOn(c: Chart, p: XZ, yaw: number, len: number): Path | null {
  const q = snapAhead(c, p, yaw);
  if (!q) return null;
  const net = c.net, legs = [q.leg];
  let l = net.legs[q.leg], run = l.len - q.s;
  while (run < len && legs.length < 12) {
    let next = net.onward(l);
    if (next < 0) {
      let top = 0.2;
      for (const i of net.out[l.to]) {
        const o = net.legs[i], d = l.bx * o.ax + l.bz * o.az;
        if (i !== l.back && !o.wrong && o.core && d > top) { top = d; next = i; }
      }
    }
    if (next < 0 || legs.includes(next)) break;
    legs.push(next); l = net.legs[next]; run += l.len;
  }
  const f: Found = { legs, a: q.s, b: Math.max(1, l.len - Math.max(0, run - len)), cost: 0 };
  const path = c.plan.path(f, 'straight');
  return path.length > 10 ? path : null;
}

function launchOn(e: Env, c: Chart, path: Path, s: number): Launch | null {
  const q = c.snapOn(path, s);
  if (!q) return null;
  const l = c.net.legs[q.leg];
  if (l.wrong || !l.core || l.road.bridge || l.road.tunnel || l.width < 5.5) return null;
  if ((q.s < 14 && c.net.degree[l.from] > 2) || (l.len - q.s < 18 && c.net.degree[l.to] > 2)) return null;
  const center: XZ = [q.x, q.z], yaw = yawFromDir(q.dx, q.dz), R = right(yaw), F = fwd(yaw), half = l.width / 2;
  const at = add(center, R, Math.min(2.2, l.width / (l.road.oneway ? 10 : 4.5)));
  const park = add(center, R, Math.max(0.5, half - 1.25));
  if (e.taken?.(at, 7) || e.taken?.(add(at, F, 8), 5) || e.taken?.(add(at, F, 16), 4) || e.taken?.(park, 5)) return null;
  const k = kerbAt(e, center, F);
  return { at, center, yaw, park: at, walk: k?.walk ?? walkBeside(e, center, yaw, half), street: l.road.name || 'the road', lead: s };
}

export function walkBeside(e: Env, center: XZ, yaw: number, half: number): XZ | null {
  const R = right(yaw);
  for (const o of [2, 3, 1.4, 4.5]) {
    const w = add(center, R, half + o);
    if (!e.sites.blocked(w, 0.5) && !e.sites.onRoadway(w) && !e.taken?.(w, 1.2) && e.sites.clearLine(center, w)) return w;
  }
  return null;
}

export function launchAhead(e: Env, min = 80, max = 140, walk = false): Launch | null {
  if (e.mode !== 'car') return null;
  const c = chartOf(e.sites);
  if (!c) return null;
  const scout = scoutOf(e);
  if (scout) {
    const [lo, hi] = leadFor(e.speed, min, max), ahead = wayOn(c, e.at, e.yaw, (e.speed > 12 ? 330 : hi) + 30), spots: Launch[] = [];
    const along = (way: Path, from: number, step: number, to = hi) => {
      for (let s = from; s <= Math.min(to, way.length - 5); s += step) {
        const l = launchOn(e, c, way, s);
        if (l && (!walk || l.walk)) spots.push(l);
      }
    };
    if (ahead) along(ahead, lo + e.rng() * 10, Math.max(15, (hi - lo) / 6));
    let first = scout.best(spots, walk);
    if (first && scout.entry(first, walk)!.cost < 18) return first;
    if (ahead && e.speed > 12) {
      along(ahead, 285, 15, 330);
      first = scout.best(spots, walk);
      if (first && scout.entry(first, walk)!.cost < 18) return first;
    }
    const aside = spots.length;
    if (ahead) for (const f of c.forks(ahead, 20, hi - 40).filter((f) => f.side).slice(0, 3)) {
      const way = c.branch(ahead, 0, f, e.at, 'straight', e.rng);
      if (way) along(way, Math.max(lo, f.s + 30), 40);
    }
    if (spots.length < 3 && walk) for (let i = 0; i < 3; i++) {
      const k = kerbAhead(e, lo, hi), q = k && snapAhead(c, k.center, k.yaw, 5);
      if (k && q && c.net.legs[q.leg].core) spots.push(fromKerb(k, dist(e.at, k.center)));
    }
    return scout.best(spots, walk, aside);
  }
  const way = wayOn(c, e.at, e.yaw, max + 30);
  if (way && way.length >= min * 0.7) {
    let straight = 10;
    const F = fwd(e.yaw);
    while (straight < way.length) { const q = way.sample(straight); if (q.dx * F[0] + q.dz * F[1] < 0.8) break; straight += 10; }
    const end = Math.min(max, straight - 15);
    if (end > min * 0.75) for (let i = 0; i < 10; i++) {
      const l = launchOn(e, c, way, between(e.rng, Math.min(min, end - 10), end));
      if (l && (!walk || l.walk)) return l;
    }
  }
  if (walk) {
    const k = kerbAhead(e, min, max);
    const q = k && snapAhead(c, k.center, k.yaw, 5);
    if (k && q && c.net.legs[q.leg].core) return fromKerb(k, dist(e.at, k.center));
  }
  if (!way || way.length < min * 0.7) return null;
  for (let i = 0; i < 14; i++) {
    const lo = i < 10 ? min : min * 0.7, s = between(e.rng, lo, Math.max(lo, Math.min(max, way.length - 5)));
    const l = launchOn(e, c, way, s);
    if (l && (!walk || l.walk) && dist(l.at, e.at) > min * 0.6) return l;
  }
  return null;
}

const fromKerb = (k: Kerb, lead: number): Launch => ({ at: k.lane, center: k.center, yaw: k.yaw, park: k.lane, walk: k.walk, street: k.road.name || 'the road', lead });

export function launchBeyond(e: Env, path: Path, s: number): Launch | null {
  const c = chartOf(e.sites);
  if (!c) return null;
  for (const d of [0, 10, 20, -10, 30, 40]) {
    if (s + d < 5 || s + d > path.length - 20) continue;
    const l = launchOn(e, c, path, s + d);
    if (l) return l;
  }
  return null;
}

export function escapeFrom(e: Env, from: Launch, style: DriveStyle = 'direct', len = 700): Path | null {
  const c = chartOf(e.sites);
  if (!c) return null;
  const p = c.flee(from.center, from.yaw, e.at, style, len * scale(e), e.rng) ?? c.escape(from.center, from.yaw, e.at, style, len * scale(e), e.rng);
  return p && leavesAhead(p, from) && p.length > 200 * scale(e) ? p : null;
}

function leavesAhead(p: Path, from: Launch) {
  const q = p.sample(8), F = fwd(from.yaw);
  return q.dx * F[0] + q.dz * F[1] > 0.5 && dist(p.points[0].at, from.center) < 15;
}


export interface Goal {
    name: string;
    at: XZ;
    walk: XZ;
  path: Path;
}

export const GRIM = /jewish|christian|catholic|newman|hillel|chabad|lutheran|methodist|baptist|presbyterian|wesley|islamic|muslim|hindu|ministr|parish|worship|faith|interfaith|spiritual|child|elementary|daycare|preschool|funeral|hospital|clinic|church|chapel|mosque|synagogue|temple|counsel|police|jail|court|shelter|veteran|hospice|crisis|recovery|rehab|abortion|planned parenthood|middle school|academy$/i;
const fine = (n: string) => !!n && n.length < 40 && !UNSUITABLE.test(n) && !SOLEMN.test(n) && !GRIM.test(n);
const CAMPUS = /^(dorm|academic|university|library|stadium|arena|cultur|venue|athlet)/;

export function placesAround(e: Env, p: XZ, min: number, max: number, kinds: RegExp = CAMPUS): Site[] {
  const fits = (s: Site) => { const d = dist(s.at, p); return d >= min && d <= max && fine(s.name); };
  const mixUp = (l: Site[]) => l.map((s) => ({ s, k: e.rng() })).sort((a, b) => a.k - b.k).map((x) => x.s);
  const sights = mixUp(e.sites.landmarks.filter((s) => s.known && fits(s))).slice(0, 4);
  const halls = mixUp(e.sites.buildingsAround(p, min, max, kinds, 10, (b) => !!b.name && fine(b.name)).filter(fits));
  return [...sights, ...halls];
}

function goalAt(e: Env, c: Chart, from: Launch, to: XZ, name: string | null, style: DriveStyle): Goal | null {
  const q = c.net.nearest(to);
  if (!q || dist([q.x, q.z], to) > 140) return null;
  const l = c.net.legs[q.leg];
  if (!l.core) return null;
  const m = l.len > 50 ? Math.min(l.len - 22, Math.max(22, q.s)) : l.len / 2, end = c.net.at(l, m);
  const start = snapAhead(c, from.center, from.yaw);
  if (!start) return null;
  const snap: Snap = { leg: l.id, s: m, d: 0, ...end }, back = c.net.flip(snap);
  const f = c.plan.find([{ q: start, cost: 0 }], back ? [snap, back] : [snap], style, (o) => (o.core ? 0 : o.len * 2), 5000);
  if (!f) return null;
  const path = c.plan.path(f, style);
  return named(e, path, name);
}

function named(e: Env, path: Path, name: string | null): Goal | null {
  const q = path.sample(path.length), yaw = yawFromDir(q.dx, q.dz);
  const label = name ?? e.sites.streetAt(q.at);
  if (!label) return null;
  const walk = walkBeside(e, q.at, yaw, q.width / 2) ?? walkBeside(e, q.at, yaw + Math.PI, q.width / 2) ?? e.sites.open(add(q.at, right(yaw), q.width / 2 + 3), 20);
  return { name: label, at: q.at, walk, path };
}

export function goalFrom(e: Env, from: Launch, min = 400, max = 750, o: { kinds?: RegExp; style?: DriveStyle } = {}): Goal | null {
  const c = chartOf(e.sites);
  if (!c) return null;
  const k = scale(e), lo = min * k, hi = max * k, F = fwd(from.yaw), style = o.style ?? 'direct';
  const ahead = placesAround(e, from.center, lo * 0.6, hi * 0.85, o.kinds)
    .filter((s) => { const d = dist(s.at, from.center); return ((s.at[0] - from.center[0]) * F[0] + (s.at[1] - from.center[1]) * F[1]) / d > -0.2; });
  for (const s of ahead.slice(0, 4)) {
    const g = goalAt(e, c, from, s.at, s.name, style);
    if (g && g.path.length >= lo * 0.9 && g.path.length <= hi * 1.15) return g;
  }
  const p = escapeFrom(e, from, style, (min + max) / 2);
  if (!p) return null;
  const end = p.sample(p.length).at, near = placesAround(e, end, 0, 130)[0];
  return named(e, p, near?.name ?? null);
}


export interface Cutoff {
  goal: Goal;
    theirs: Path;
    mine: Path;
    at: XZ; s: number;
}

function splice(c: Chart, a: Found, b: Found, style: DriveStyle): Path | null {
  if (a.legs[a.legs.length - 1] !== b.legs[0]) return null;
  const legs = [...a.legs, ...b.legs.slice(1)], seen = new Set<number>();
  for (const i of legs) { const pair = c.net.legs[i].pair; if (seen.has(pair)) return null; seen.add(pair); }
  return c.plan.path({ legs, a: a.a, b: b.b, cost: a.cost + b.cost }, style);
}

function roam(c: Chart, start: Snap, len: number, rng: () => number): Path | null {
  const net = c.net, legs = [start.leg], used = new Set([net.legs[start.leg].pair]);
  let l = net.legs[start.leg], run = l.len - start.s;
  while (run < len && legs.length < 40) {
    const opts = net.out[l.to].filter((i) => { const o = net.legs[i]; return i !== l.back && !o.wrong && o.core && !used.has(o.pair) && l.bx * o.ax + l.bz * o.az > -0.5; });
    if (!opts.length) break;
    const next = opts[Math.floor(rng() * opts.length)];
    legs.push(next); l = net.legs[next]; used.add(l.pair); run += l.len;
  }
  if (run < len * 0.7) return null;
  return c.plan.path({ legs, a: start.s, b: Math.max(Math.min(l.len, 30), l.len - Math.max(0, run - len)), cost: 0 }, 'direct');
}

export function cutoffFrom(e: Env, from: Launch, lo = 520, hi = 950, kinds?: RegExp): Cutoff | null {
  const c = chartOf(e.sites);
  if (!c) return null;
  const start = snapAhead(c, from.center, from.yaw), me = snapAhead(c, e.at, e.yaw);
  if (!start || !me) return null;
  const k = scale(e), net = c.net, P = c.plan, F = fwd(from.yaw);
  const toll = (o: Leg) => (o.core ? 0 : o.len * 3);
  const back = net.flip(me), mineFrom = [{ q: me, cost: 0 }, ...(back ? [{ q: back, cost: 120 }] : [])];
  let best: Cutoff | null = null, top = -Infinity;

  const consider = (theirs: Path, name: string | null) => {
    if (theirs.length < lo * k * 0.8 || theirs.length > hi * k * 1.25) return;
    const shared = new Set((plans.get(theirs)?.legs ?? []).map((i) => net.legs[i].pair));
    for (const share of [0.72, 0.58, 0.86, 0.95]) {
      const want = theirs.length * share, s = c.straightOn(theirs, want - 50, Math.min(want + 50, theirs.length - 30)) ?? want;
      const q = c.snapOn(theirs, s);
      if (!q) continue;
      const qb = net.flip(q), f = P.find(mineFrom, qb ? [q, qb] : [q], 'direct', toll, 4000);
      if (!f) continue;
      const mine = P.path(f, 'direct'), ratio = (mine.length + (f.legs[0] === me.leg ? 0 : 60)) / s;
      if (ratio > (e.big ? 0.95 : 1.05) || ratio < 0.25) continue;
      let same = 0;
      for (const sp of plans.get(mine)!.spans) if (shared.has(net.legs[sp.leg].pair)) same += sp.s1 - sp.s0;
      if (mine.length - same < Math.min(150, mine.length * 0.45)) continue;
      const end = theirs.sample(theirs.length).at;
      const goal = named(e, theirs, name ?? placesAround(e, end, 0, 150, kinds)[0]?.name ?? null);
      if (!goal) return;
      const score = (name ? 0.5 : 0) + 1 - Math.abs(ratio - 0.65) * 2 - same / mine.length;
      if (score > top) { top = score; best = { goal, theirs, mine, at: theirs.sample(s).at, s }; }
      return;
    }
  };

  for (const site of placesAround(e, from.center, 220 * k, 480 * k, kinds).slice(0, 4)) {
    if (top > 1) return best;
    const d = dist(site.at, from.center) || 1, ux = (site.at[0] - from.center[0]) / d, uz = (site.at[1] - from.center[1]) / d;
    if (ux * F[0] + uz * F[1] < -0.3) continue;
    const g = net.nearest(site.at);
    if (!g || !net.legs[g.leg].core || dist([g.x, g.z], site.at) > 140) continue;
    const gl = net.legs[g.leg], gm = gl.len > 50 ? Math.min(gl.len - 22, Math.max(22, g.s)) : gl.len / 2;
    const gs: Snap = { leg: gl.id, s: gm, d: 0, ...net.at(gl, gm) }, gb = net.flip(gs);
    const side = (F[0] * -uz + F[1] * ux) >= 0 ? 1 : -1, bulge = Math.max(180 * k, d * 0.7);
    const v = net.nearest([from.center[0] + ux * d * 0.45 - uz * side * bulge, from.center[1] + uz * d * 0.45 + ux * side * bulge]);
    if (!v || !net.legs[v.leg].core) continue;
    const vb = net.flip(v), a = P.find([{ q: start, cost: 0 }], vb ? [v, vb] : [v], 'direct', toll, 4000);
    if (!a) continue;
    const last = a.legs[a.legs.length - 1], vs: Snap = { leg: last, s: a.b, d: 0, ...net.at(net.legs[last], a.b) };
    const used = new Set(a.legs.map((i) => net.legs[i].pair));
    const b = P.find([{ q: vs, cost: 0 }], gb ? [gs, gb] : [gs], 'direct', (o) => (used.has(o.pair) ? Infinity : toll(o)), 4000);
    const theirs = b && splice(c, a, b, 'direct');
    if (theirs) consider(theirs, site.name);
  }
  for (let i = 0; i < 10 && top < 0.6; i++) {
    const theirs = roam(c, start, between(e.rng, lo, hi) * k, e.rng);
    if (theirs) consider(theirs, null);
    else { const t2 = roam(c, start, lo * k, e.rng); if (t2) consider(t2, null); }
  }
  return best;
}
