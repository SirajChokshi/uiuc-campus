import type { Road, TransitRoute, TransitStop, WorldData, XZ } from '../../core/data.ts';
import type { Geo } from '../../core/geo.ts';
import { centerline, Snapper } from './snap.ts';
import { ACCEL, BUS_HALF_WIDTH, curbParking, RoadMatcher, alignStops, buildPath, clean, clip, dist, inside, pose, type Path } from './path.ts';
import { ambientHeadway, hoursOf, settleHours, wider, type Hours } from './schedule.ts';
import { linkTermini } from './terminus.ts';
import { abreast, nearbyFootprints, ownFootprints, type Footprint } from './footprints.ts';

export type Period = 'day' | 'evening' | 'late';
export const PERIODS: Period[] = ['day', 'evening', 'late'];

type PatternData = TransitRoute['patterns'][number];

export interface BuildOpts {
  route?: (a: XZ, b: XZ) => XZ[];
  paved?: (x: number, z: number) => boolean;
  control?: (node: string, road: Road) => { kind: 'none' | 'stop' | 'signal'; stopDistance: number };
}


const ARTICULATED: Record<string, number> = { 22: 0.5, 13: 0.4, 12: 0.4, 5: 0.35, 1: 0.25, 10: 0.2, 220: 0.2, 120: 0.15, 50: 0.15 };
export function articulatedShare(r: TransitRoute) {
  return /^(illini|silver|teal|green|yellow|gold)\b/i.test(r.name ?? '') && routePeriod(r) !== 'late' ? ARTICULATED[r.shortName] ?? 0 : 0;
}

export const DWELL = 3;

export interface Call {
  stop: Stop;
  s: number;
  arrive: number;
  depart: number;
  pull: number;
}

export interface Stop {
  data: TransitStop;
  code: string;
  calls: { pattern: Pattern; i: number }[];
  footprints?: Footprint[];
}

export interface Pattern {
  id: string;
  route: TransitRoute;
  family: string;
  headsign: string;
  path: Path;
  calls: Call[];
  duration: number;
  headway: number;
  fleet: number;
  cycle: number;
  phase: number;
  periods: Set<Period>;
  hours?: Hours;
  next: Pattern | null;
  enters: boolean;
  exits: boolean;
  articulated: number;
  run: Float32Array;
}

const RUN_STEP = 5;
const MOVES = [-4, 4, -8, 8, -12, 12];

function legTime(run: Float32Array, s0: number, s1: number) {
  const d = Math.max(0, s1 - s0);
  return runAt(run, s1) - runAt(run, s0) + Math.min(d / 10, 5);
}
function runAt(run: Float32Array, s: number) {
  const f = Math.min(Math.max(s / RUN_STEP, 0), run.length - 1.001), i = Math.floor(f);
  return run[i] + (run[i + 1] - run[i]) * (f - i);
}

export function timeAt(p: Pattern, s: number, i: number): number {
  const a = p.calls[i - 1], b = p.calls[i];
  const s0 = a ? a.s : 0, t0 = a ? a.depart : 0, s1 = b ? b.s : p.path.length, t1 = b ? b.arrive : p.duration;
  return t0 + (t1 - t0) * Math.min(Math.max((s - s0) / Math.max(s1 - s0, 1e-3), 0), 1);
}

export function locate(p: Pattern, t: number, out: { s: number; i: number; dwelling: boolean }) {
  const c = p.calls;
  let lo = 0, hi = c.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (c[m].depart <= t) lo = m + 1; else hi = m; }
  out.i = lo;
  const b = c[lo];
  if (b && t >= b.arrive) { out.s = b.s; out.dwelling = true; return out; }
  const a = c[lo - 1], s0 = a ? a.s : 0, t0 = a ? a.depart : 0, s1 = b ? b.s : p.path.length, t1 = b ? b.arrive : p.duration;
  out.s = s0 + (s1 - s0) * Math.min(Math.max((t - t0) / Math.max(t1 - t0, 1e-3), 0), 1);
  out.dwelling = false;
  return out;
}

export function periodAt(hour: number): Period {
  if (hour >= 6 && hour < 19) return 'day';
  if (hour >= 19) return 'evening';
  return 'late';
}

const words = (r: TransitRoute) => `${r.id} ${r.name}`.toUpperCase().replace(/[_-]/g, ' ');
const routePeriod = (r: TransitRoute): Period => (/LATE ?NIGHT|OWL/.test(words(r)) ? 'late' : /EVENING|NIGHT/.test(words(r)) ? 'evening' : 'day');
const isWeekend = (r: TransitRoute) => /SATURDAY|SUNDAY|WEEKEND/.test(words(r));
const isAlt = (r: TransitRoute) => /\bALT(ERNATE)?\b/.test(words(r));
export const familyOf = (r: TransitRoute) => (r.name || r.shortName || r.id).toLowerCase().replace(/\b(alternate|alt|limited|express|hopper|evening|late night|saturday|sunday)\b/g, '').trim() + '|' + (r.color ?? '').toLowerCase();

export function cleanHeadsign(h: string | undefined, fallback: string) {
  const s = (h ?? '').replace(/^N\/A\s+/i, '').trim();
  return s || fallback;
}

export function normColor(c: string | undefined, fallback: string) {
  if (!c) return fallback;
  const h = c.startsWith('#') ? c : `#${c}`;
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(h) ? h : fallback;
}
export function textOn(r: TransitRoute) {
  if (r.textColor) return normColor(r.textColor, '#fff');
  let h = normColor(r.color, '#336699').slice(1);
  if (h.length === 3) h = [...h].map((x) => x + x).join('');
  const n = parseInt(h, 16);
  return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 140 ? '#000' : '#fff';
}

interface Cand { route: TransitRoute; src: PatternData; family: string; period: Period; real: number; stops: Stop[]; periods: Set<Period>; eff: number; hours?: Hours }

function overlap(a: Cand, b: Cand) {
  const pos = new Map(b.stops.map((s, i) => [s, i]));
  let hit = 0, up = 0, last = -1;
  for (const s of a.stops) {
    const i = pos.get(s);
    if (i === undefined) continue;
    hit++;
    if (last >= 0 && i > last) up++;
    last = i;
  }
  return hit > 1 && up >= (hit - 1) * 0.7 ? hit / a.stops.length : 0;
}

export interface Network { stops: Map<string, Stop>; patterns: Pattern[] }

export function buildNetwork(data: WorldData, geo: Geo, opts: BuildOpts & { rng: () => number; budget: number }): Network {
  const b = data.manifest.bounds, stops = new Map<string, Stop>();
  for (const s of data.transit?.stops ?? []) {
    if (!s?.at || !inside(b, s.at[0], s.at[1])) continue;
    const code = typeof s.code === 'string' || typeof s.code === 'number' ? String(s.code) : s.id.length <= 6 ? s.id : '';
    stops.set(s.id, { data: s, code, calls: [] });
  }
  let cands: Cand[] = [];
  for (const route of data.transit?.routes ?? []) for (const src of (route.patterns ?? []) as PatternData[]) {
    const list = (src.stops ?? []).map((id) => stops.get(id)).filter((s): s is Stop => !!s);
    if (list.length < 2) continue;
    const real = src.headwaySec > 0 && Number.isFinite(src.headwaySec) ? src.headwaySec : 3600;
    cands.push({ route, src, family: familyOf(route), period: routePeriod(route), real, stops: list, periods: new Set(), eff: real, hours: hoursOf(src.id) });
  }
  const drop = (f: (c: Cand) => boolean) => { const k = cands.filter((c) => !f(c)); if (k.length) cands = k; };
  drop((c) => isWeekend(c.route));
  drop((c) => isAlt(c.route));
  drop((c) => c.real > 3600);

  const has = (p: Period) => cands.some((c) => c.period === p);
  const source: Record<Period, Period> = { day: 'day', evening: 'evening', late: 'late' };
  const any = PERIODS.find(has) ?? 'day';
  if (!has('day')) source.day = any;
  if (!has('evening')) source.evening = has('late') ? 'late' : source.day;
  if (!has('late')) source.late = source.evening;

  for (const per of PERIODS) {
    const pool = cands.filter((c) => c.period === source[per]).sort((x, y) => x.real / Math.sqrt(x.stops.length) - y.real / Math.sqrt(y.stops.length));
    const kept: Cand[] = [];
    for (const c of pool) {
      const twin = kept.find((k) => k.family === c.family && overlap(c, k) > 0.6);
      if (twin) {
        if (twin.route !== c.route && source[per] === per) twin.eff = 1 / (1 / twin.eff + 1 / c.real);
        twin.hours = wider(twin.hours, c.hours);
        continue;
      }
      kept.push(c);
      c.periods.add(per);
    }
  }
  settleHours(cands.filter((c) => c.periods.size));

  const roads = new RoadMatcher(geo, opts.paved), patterns: Pattern[] = [], cache = new Map<string, Path>(), snapper = new Snapper(cands.length ? data.roads ?? [] : []);
  for (const stop of new Set(cands.filter((c) => c.periods.size).flatMap((c) => c.stops))) stop.footprints = nearbyFootprints(stop, geo);
  for (const c of cands) {
    if (!c.periods.size) continue;
    const p = buildPattern(c, data, roads, snapper, opts, cache);
    if (p) patterns.push(p);
  }

  const scale: Record<Period, number> = { day: 1, evening: 1, late: 1 };
  for (const per of PERIODS) {
    const load = patterns.filter((p) => p.periods.has(per)).reduce((t, p) => t + p.duration / p.headway, 0);
    scale[per] = Math.min(1.6, Math.max(1, load / opts.budget));
  }
  for (const p of patterns) {
    const h = p.headway * Math.max(...[...p.periods].map((q) => scale[q]));
    if (p.path.loop) { p.fleet = Math.max(1, Math.round(p.duration / h)); p.cycle = p.duration; p.headway = p.cycle / p.fleet; }
    else { p.fleet = Math.max(1, Math.ceil((p.duration + 10) / h)); p.headway = h; p.cycle = h * p.fleet; }
    p.phase = opts.rng() * p.headway;
    p.calls.forEach((c, i) => c.stop.calls.push({ pattern: p, i }));
  }
  for (const p of patterns) {
    if (p.path.loop) continue;
    const end = p.calls[p.calls.length - 1];
    if (p.exits) continue;
    let best = 150;
    for (const q of patterns) {
      if (q === p || q.family !== p.family || q.enters || ![...q.periods].some((x) => p.periods.has(x))) continue;
      const d = dist(end.stop.data.at, q.calls[0].stop.data.at);
      if (d < best && overlapOf(p, q) < 0.5) { best = d; p.next = q; }
    }
  }
  linkTermini(patterns, snapper.usable ? roads : null);
  ownFootprints([...stops.values()], geo);
  for (const [id, s] of stops) if (!s.calls.length) stops.delete(id);
  return { stops, patterns };
}

function overlapOf(a: Pattern, b: Pattern) {
  const pos = new Map(b.calls.map((c, i) => [c.stop, i]));
  let up = 0, last = -1;
  for (const c of a.calls) { const i = pos.get(c.stop); if (i === undefined) continue; if (last >= 0 && i > last) up++; last = i; }
  return up / a.calls.length;
}

function buildPattern(c: Cand, data: WorldData, roads: RoadMatcher, snapper: Snapper, opts: BuildOpts, cache: Map<string, Path>): Pattern | null {
  const b = data.manifest.bounds, at = c.stops.map((s) => s.data.at);
  let shape = clean(c.src.points);
  if (shape.length < 2) {
    for (let i = 0; i < at.length - 1; i++) {
      const leg = opts.route?.(at[i], at[i + 1]) ?? [];
      shape.push(...(leg.length > 1 ? leg : [at[i], at[i + 1]]));
    }
    shape = clean(shape);
  }
  if (shape.length < 2) return null;
  shape = clip(shape, { minX: b.minX + 8, minZ: b.minZ + 8, maxX: b.maxX - 8, maxZ: b.maxZ - 8 }, at);
  if (shape.length < 2) return null;
  const gap = dist(shape[0], shape[shape.length - 1]);
  let len = 0;
  for (let i = 1; i < shape.length; i++) len += dist(shape[i - 1], shape[i]);
  if (len < 60) return null;
  const loop = gap < 30 && len > 300;
  if (loop && gap > 0.5) shape = [...shape, shape[0]];
  const key = shape.map((q) => `${q[0]},${q[1]}`).join(';') + c.src.stops.join();
  let path = cache.get(key);
  if (!path) {
    const fits = snapper.usable ? snapper.fit(shape, at) : null, ctl = opts.control;
    path = buildPath(shape, roads, loop, fits && centerline(fits, loop));
    if (ctl) path.junctions = path.junctions.filter((j) => {
      const k = ctl(j.node, j.road);
      if (k.kind === 'none') return false;
      j.kind = k.kind; j.back = k.stopDistance || j.back;
      return true;
    });
    cache.set(key, path);
  }
  if (path.xs.length < 3) return null;

  const al = alignStops(path, at), long = articulatedShare(c.route), more = long ? 6.2 : 0;

  const steps = Math.ceil(path.length / RUN_STEP) + 1, run = new Float32Array(steps + 1);
  let v = loop ? path.limit(0) : 2;
  for (let i = 1; i <= steps; i++) {
    v = Math.min(path.limit(i * RUN_STEP), Math.sqrt(v * v + 2 * ACCEL * RUN_STEP));
    run[i] = run[i - 1] + RUN_STEP / v;
  }

  const calls: Call[] = [];
  let t = 0, s0 = 0;
  const edge = (v: number) => (loop ? v : Math.min(Math.max(v, 0), path.length - 1e-3));
  const roomAt = (s: number) => {
    const q = path.at(edge(s), pose()), u = path.under(s);
    const hit = u ? roads.along(q.x, q.z, u.road) : null, m = hit ? null : roads.match(q.x, q.z, q.dx, q.dz);
    const h = hit ?? m?.hit, dir = hit ? u!.dir : m?.dir ?? 1;
    if (!h || !h.road.width) return { room: 0, parked: false };
    return { room: h.road.width / 2 - ((q.x - h.x) * -q.dz + (q.z - h.z) * q.dx) - BUS_HALF_WIDTH - 0.5, parked: curbParking(h.road, dir) };
  };
  const awkward = (s: number) => {
    let c = Math.abs(path.turn(s - 10 - more, s + 8)) * 30;
    for (const j of path.junctions) { if (j.s < s - 13 - more / 2) continue; if (j.s > s + j.back + 4) break; c += 5; }
    return c;
  };
  al.forEach((a, i) => {
    if (a.d > 150) return;
    const fit = (v: number) => Math.min(Math.max(v, 0), loop ? path.length - 1 : path.length);
    const prev = calls[calls.length - 1];
    if (prev && (prev.stop === c.stops[i] || fit(a.s - 4) - prev.s < 12)) return;
    let s = fit(a.s - 4);
    let by: number | null = null;
    if (a.d < 30) for (const f of c.stops[i].footprints ?? []) if ((by = abreast(path, a.s, f)) !== null) break;
    if (by !== null && Math.abs(by - a.s) > 10) {
      const o = fit(by - 4);
      if ((!prev || o - prev.s >= 14) && !(o > al[i + 1]?.s - 18) && awkward(o) < Math.max(8, awkward(s) + 2)) s = o;
    }
    const from = s;
    for (let k = 0, best = awkward(s); best > 4 && k < MOVES.length; k++) {
      const o = fit(from + MOVES[k]);
      if (prev && o - prev.s < 14) continue;
      const cost = awkward(o) + Math.abs(MOVES[k]) * 0.35;
      if (cost < best) { best = cost; s = o; }
    }
    if (loop && calls.length && path.length - s + calls[0].s < 12) return;
    t += calls.length || !loop ? legTime(run, s0, s) : runAt(run, s);
    const here = roomAt(s), room = here.parked ? 0 : Math.min(here.room, roomAt(s - 6 - more).room, roomAt(s + 6).room, roomAt(s - 14 - more).room + 0.6);
    const pull = room < 0.25 || Math.abs(path.turn(s - 24 - more, s + 12)) > 0.5 ? 0 : Math.min(room, 2.4);
    calls.push({ stop: c.stops[i], s, arrive: t, depart: t + DWELL, pull });
    t += DWELL; s0 = s;
  });
  if (calls.length < 2) return null;
  const duration = t + (path.length - s0 > 1 ? legTime(run, s0, path.length) * (loop ? 0.8 : 1) : 0.5);
  return {
    id: c.src.id, route: c.route, family: c.family, headsign: cleanHeadsign(c.src.headsign, calls[calls.length - 1].stop.data.name),
    path, calls, duration, headway: ambientHeadway(c.eff), fleet: 1, cycle: duration, phase: 0, periods: c.periods, hours: c.hours, next: null, articulated: long, run,
    enters: !loop && (typeof c.src.entersFromOutside === 'boolean' ? c.src.entersFromOutside : !inside(b, path.xs[0], path.zs[0], calls[0].s > 60 ? 150 : 40)),
    exits: !loop && (typeof c.src.exitsToOutside === 'boolean' ? c.src.exitsToOutside : !inside(b, path.xs[path.xs.length - 1], path.zs[path.xs.length - 1], path.length - s0 > 60 ? 150 : 40)),
  };
}
