import type { PlanScript } from '../../packs.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Almanac } from '../../lore.ts';
import { kit, type Step } from '../../plan.ts';
import type { Site } from '../../sites.ts';
import { dist, type Path } from '../../graph.ts';
import { short, type Atlas, type Leg, type Stop } from './atlas.ts';
import type { Line, WhoId } from './cast.ts';
import { hasHairpin, routeCost, toPath, turnsOf, Worn } from './rules.ts';
import type { Stage } from './stage.ts';

export interface Base { site: Site; stop: Stop;   at: XZ;   host: XZ }

export interface World { A: Atlas; fair: string; lore?: Almanac; bases?: Base[] }

export interface Script {
  steps: Step[];
  timeout?: string;
  traffic?: number;
  stage?: PlanScript['stage'];
  setup?(st: Stage): void;
  finale?: Line[];
  lore?: RegExp;
}

export interface Chapter {
  id: string;
  host: WhoId;
  title: string;
  about: string | ((w: Pick<World, 'fair'>) => string);
  invite: string;
  where: (string | RegExp)[];
  fallback: number;
  secs: number;
  script(w: World, base: Base, next: Base, retry: boolean): Script;
}
export type Place = Pick<Chapter, 'where' | 'fallback'>;

export function via(w: World, from: Stop, next: Pick<Base, 'stop'>, len: number, prefer: (string | RegExp)[], honest = false): [Leg, Leg] {
  const A = w.A;
  let best: [Leg, Leg] | null = null, low = Infinity;
  const consider = (stop: Stop, pen: number) => {
    for (const d of from.oneway ? [from] : [from, A.flip(from)]) {
      const a = A.join(d, stop, true);
      if (!a || reverses(d, a) || a.path.length < 120 * A.k) continue;
      const b = A.join(a.to, next.stop, true);
      if (!b || reverses(a.to, b) || b.path.length < 120 * A.k) continue;
      const free = honest && A.join(a.to, next.stop);
      if (free && reverses(a.to, free)) continue;
      const c = pen + (Math.abs(a.path.length - len * A.k) + Math.abs(b.path.length - len * A.k)) / 100 + Math.max(0, turnsOf(a.path).length - 4) + Math.max(0, turnsOf(b.path).length - 4);
      if (c < low) { low = c; best = [a, b]; }
    }
  };
  prefer.forEach((n, i) => { const st = A.stopFor(n); if (st) consider(st, i * 0.8 - 4); });
  if (!best || low > 4) for (const st of A.stopsNear(from.center, len * A.k).slice(0, 14)) consider(st, 2);
  if (best) return best;
  const a = must(A, from, len, false, { prefer, avoid: [next.stop.center] });
  const b = A.join(a.to, next.stop, true);
  return [a, b && b.path.length < 1600 && !reverses(a.to, b) ? b : must(A, a.to, 700, true)];
}
export function onward(w: World, from: Stop, next: Pick<Base, 'stop'>, len: number, prefer: (string | RegExp)[]): [Leg, Leg] {
  const A = w.A, round = via(w, from, next, len, prefer, true), total = round[0].path.length + round[1].path.length;
  const direct = total > len * A.k * 1.8 ? A.join(from, next.stop) : null;
  const mid = direct && direct.path.length > 380 * A.k && direct.path.length < total * 0.75 ? A.midway(direct, 0.3) : null;
  if (!mid || !direct) return round;
  const a = A.join(direct.from, mid, true), b = a && A.join(a.to, next.stop, true);
  return a && b && !reverses(a.to, b) && a.path.length + b.path.length < direct.path.length * 1.2 ? [a, b] : round;
}
export const reverses = (from: Stop, l: Leg) => {
  const m = l.path.sample(Math.min(60, l.path.length)).at, a = l.path.sample(3);
  return l.from.dx * from.dx + l.from.dz * from.dz < 0 || a.dx * from.dx + a.dz * from.dz < 0 || (m[0] - from.center[0]) * from.dx + (m[1] - from.center[1]) * from.dz < -20 || hasHairpin(l.path);
};
export function must(A: Atlas, from: Stop, len: number, fixed = true, opts: Parameters<Atlas['leg']>[2] = {}): Leg {
  let l = A.leg(from, len, { ...opts, fixed }) ?? (fixed ? A.leg(from, len * 0.7, { fixed, min: 60, anywhere: true }) : null);
  if (l && fixed && reverses(from, l)) l = A.leg(from, len, { fixed, min: 60, anywhere: true }) ?? l;
  l ??= A.leg(from, len, { avoid: opts.avoid }) ?? A.leg(from, len * 0.6, { min: 40 });
  for (let i = 0; !l && i < 12; i++) {
    const a = i * 2.4, r = 150 + i * 25, to = A.anyStop([from.center[0] + Math.cos(a) * r, from.center[1] + Math.sin(a) * r], '');
    const j = A.join(from, { ...to, name: A.nameNear(to.center) });
    if (j && j.path.length > 60) l = j;
  }
  if (!l) throw new Error('no route');
  return l;
}

export const kerbside = (w: World, near: XZ, usual: Stop): Stop => (dist(near, usual.center) > 60 ? w.A.stop(near, w.A.nameNear(near), 90) : null) ?? usual;

export function scenic(w: World, from: Stop, len: number, seed: string, to: Stop, prefer: (string | RegExp)[] = []): Leg {
  const { A } = w, want = len * A.k;
  const fits = (l: Leg) => l.path.length > want * 0.6 && l.path.length < want * 1.45 && !hasHairpin(l.path);
  const direct = A.join(from, to);
  if (direct && fits(direct)) return direct;
  for (const n of prefer) {
    const mid = A.stopFor(n), a = mid && A.join(from, mid), b = a && A.join(a.to, to, true);
    if (!a || !b || reverses(a.to, b)) continue;
    const l = { from: a.from, to: b.to, path: toPath([...a.path.points, ...b.path.points.slice(1)].map((q) => q.at)) };
    if (fits(l)) return l;
  }
  let best: Leg | null = null, low = Infinity;
  for (const d of from.oneway ? [from] : [from, A.flip(from)]) {
    const l = A.tour(d, len, seed, to.center);
    if (!l) continue;
    const t = turnsOf(l.path);
    const c = (reverses(d, l) ? 20 : 0) + routeCost(l.path, dist(d.center, l.to.center), want) + (t[0] && t[0].s < 70 ? 2 : 0) + (t.length ? 0 : 2);
    if (c < low) { low = c; best = l; }
  }
  if ((!best || low > 6) && direct && direct.path.length > 200) return direct;
  return best ?? must(A, from, len * 0.7, false);
}

function through(A: Atlas, from: Stop, stops: Stop[]): Leg | null {
  let start: Stop | null = null, at = from;
  const pts: XZ[] = [];
  for (const s of stops) {
    const l = A.join(at, s, !!start);
    if (!l || reverses(start ? at : l.from, l)) return null;
    pts.push(...l.path.points.map((q) => q.at));
    start ??= l.from; at = l.to;
  }
  if (!start) return null;
  const path = toPath(pts);
  return hasHairpin(path) ? null : { from: start, to: at, path };
}

export function detour(w: World, from: Stop, next: Pick<Base, 'stop'>, len: number, back: number, courses: string[][], others: () => Path[]): [Leg, Leg] {
  const { A } = w, want = len * A.k, home = back * A.k;
  const onward = (a: Leg | null): [Leg, Leg] | null => {
    const b = a && a.path.length > want * 0.6 && a.path.length < want * 1.5 ? A.join(a.to, next.stop, true) : null;
    return a && b && !reverses(a.to, b) && b.path.length > home * 0.4 && b.path.length < home * 1.8 ? [a, b] : null;
  };
  for (const names of courses) {
    const stops = names.map((n) => A.stopFor(n));
    if (!stops.every((s): s is Stop => !!s)) continue;
    const got = onward(through(A, from, stops));
    if (got) return got;
  }
  const worn = new Worn(others());
  const [ax, az] = from.center, d = dist(from.center, next.stop.center), ux = d > 1 ? (next.stop.center[0] - ax) / d : 1, uz = d > 1 ? (next.stop.center[1] - az) / d : 0;
  const out = Math.max(want * 0.25, (want + home - d) * 0.35);
  let best: [Leg, Leg] | null = null, low = Infinity;
  for (const side of [1, -1]) for (const k of [0.7, 1, 1.4]) {
    const spot = (f: number): Stop | null => {
      const p: XZ = [ax + ux * d * f - uz * out * k * side, az + uz * d * f + ux * out * k * side];
      const s = A.sites.inBounds(p, 60) ? A.stop(p, '', 180 * A.k) : null;
      return s && { ...s, name: A.nameNear(s.center) };
    };
    const m = spot(0.1), e = spot(Math.max(0.3, 0.85 - home / Math.max(d, home) * 0.5));
    if (!e) continue;
    const got = (m && dist(m.center, e.center) > 120 * A.k ? onward(through(A, from, [m, e])) : null) ?? onward(through(A, from, [e]));
    if (!got) continue;
    const [a, b] = got, turns = turnsOf(a.path).length;
    const c = worn.share([a.path, b.path]) * 12 + (Math.abs(a.path.length - want) + Math.abs(b.path.length - home)) / 150 + Math.max(0, turns - 5) + (turns < 2 ? 1.5 : 0);
    if (c < low) { low = c; best = got; }
  }
  return best ?? via(w, from, next, (len + back) / 2, []);
}

export function baseFor(A: Atlas, c: Place, used: Base[]): Base {
  let site = A.find(...c.where);
  const clear = (s: Stop) => used.every((u) => Math.hypot(u.stop.center[0] - s.center[0], u.stop.center[1] - s.center[1]) > 60);
  let stop = site ? A.stop(site.at, short(site.name), 180, site) : null;
  if (!stop || !clear(stop)) {
    stop = null;
    const n = A.sites.landmarks.length;
    for (let i = 0; i < n && !stop; i++) {
      site = A.sightAt(c.fallback + i);
      const s = A.stop(site.at, short(site.name), 180, site);
      if (s && clear(s) && !/Plots/.test(site.name)) stop = s;
    }
    site ??= A.sightAt(0);
    stop ??= A.anyStop(site.at, short(site.name), site);
  }
  const at = A.meetAt(stop, 8);
  return { site: site!, stop, at, host: A.beside(at, 8, kit.yawTo(stop.center, stop.curb) + 1.2) };
}
