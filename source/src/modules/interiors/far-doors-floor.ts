
import type { Building, Entrance, XZ } from '../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from './api.ts';
import { coreStand } from './climb/staircore-plan.ts';
import { routeOf, routingOf, type Route } from './door-routes.ts';
import { authoredAt, floorsAt, NEAR } from './far-doors.ts';
import { gap, home, nearestLevel, roomIn, type HeroHop, type HeroLevel, type HeroSpec, type Place } from './hero-spec.ts';
import { isCirculation, type Kind } from './kinds.ts';
import { entryFloor, groundFloor, isBackstage, type Exit, type Plan, type PRoom } from './plan.ts';
import { nearestFloor } from './prepare.ts';

const INSIDE = 7, FOOTING = 9, ASIDE = 7;
const APART = 4.5;
const SHUT_IN = new Set<Kind>(['bedroom', 'dorm', 'apartment', 'locker', 'garage', 'reserved', 'living', 'dining_room']);
const NO_WALK_IN = new Set<Kind>(['stands', 'theater', 'lecture', 'mailroom', 'lab', 'music', 'meeting']);
const fit = (k: Kind) => !isBackstage(k) && !SHUT_IN.has(k);
const open = (r: PRoom | undefined): r is PRoom => !!r && r.reached && fit(r.kind) && r.src.kind !== 'stage';
const fwd = (yaw: number, k: number) => (Number.isFinite(yaw) ? yaw : 0) - k;

interface Way { spot: XZ; exit?: Exit }
interface Floor { plan: Plan; y: number; ways: Way[] }
interface Ready { b: Building; L: InteriorLayout; generated: boolean; ents: Entrance[] }
export interface Floors { exitFor(P: Plan, d: Entrance): Exit | undefined }
export interface Visit {
  route: Route; spec: HeroSpec; floor: InteriorFloor;
  exit?: XZ;
  at: XZ; inward: number;
}

export function behind(P: Plan, d: Entrance, ls: readonly HeroLevel[], usual?: Exit, ways: readonly Way[] = []): { exit?: Exit; at: XZ } | null {
  const q = P.frame.toLocal(...d.at), clear = (p: XZ) => !ls.length || !authoredAt(ls, P.frame.toWorld(p[0], p[1]));
  const taken = (x: Exit) => ways.some((w) => w.exit === x);
  const foot = (x: Exit) => (x.land && (gap(x.land, q) <= NEAR || (!clear(x.spot) && gap(x.land, q) <= FOOTING)) && clear(x.land) ? x.land : x.spot);
  const cost = (x: Exit) => gap(x.door.at, q) - (x === usual ? 1.5 : 0);
  const exit = P.exits.filter((x) => !taken(x) && gap(x.door.at, q) <= INSIDE && open(P.rooms[x.door.a]) && gap(foot(x), q) <= FOOTING + 2 && clear(foot(x)))
    .sort((m, n) => cost(m) - cost(n))[0];
  if (exit) return { exit, at: foot(exit) };
  const [fx, fz] = yawForward(fwd(d.yaw, P.frame.angle)), goal: XZ = [q[0] - fx * 2.5, q[1] - fz * 2.5];
  const busy = [...P.links.map((k) => k.spot), ...ways.map((w) => w.spot), ...P.exits.map((x) => x.spot)];
  let best: XZ | null = null, bs = Infinity;
  for (const [hall, most, extra] of [[true, FOOTING, 0], [false, ASIDE, 3]] as const) {
    if (extra >= bs) break;
    const k = P.nearest(goal[0], goal[1], most, (c) => {
      if (!P.free(c) || !P.reach[c]) return false;
      const r = P.rooms[P.cellRoom[c]];
      if (!open(r) || isCirculation(r.kind) !== hall || NO_WALK_IN.has(r.kind) || r.area < 8) return false;
      const p = P.pt(c);
      return gap(p, q) <= most && busy.every((o) => gap(o, p) > 2.2) && P.roomy(c, 0.4) && clear(p);
    });
    if (k < 0) continue;
    const p = P.pt(k), s = gap(p, goal) + extra;
    if (s < bs) { bs = s; best = p; }
  }
  return best && { at: best };
}

const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export function lockedNote(from: XZ, to?: XZ) {
  if (!to) return 'That door is locked. Try another entrance.';
  const m = gap(from, to);
  if (m < 8) return 'That door is locked. Try the one beside it.';
  const k = Math.round(Math.atan2(to[0] - from[0], from[1] - to[1]) / (Math.PI / 4));
  return `That door is locked. Try the entrance ${Math.round(m / 5) * 5} m to the ${POINTS[(k + 8) % 8]}.`;
}

interface Known { specs: readonly HeroSpec[]; height: (d: Entrance) => number; judged: WeakMap<Plan, Map<Route, Visit | null>> }

export class FarFloors {
  private host: Floors;
  private changed: (id: string) => void;
  private known = new WeakMap<HeroSpec, Known>();
  visit: Visit | null = null;
  constructor(host: Floors, changed: (id: string) => void) { this.host = host; this.changed = changed; }

  add(spec: HeroSpec, specs: readonly HeroSpec[], height: (d: Entrance) => number) { this.known.set(spec, { specs, height, judged: new WeakMap() }); }
  wants(spec: HeroSpec | undefined, d: Entrance | undefined) { return !!spec && !!d && this.known.has(spec) && routeOf(spec, d)?.why === 'behind'; }
  private shut(spec: HeroSpec, r: Route) { r.to = 'closed'; r.why = 'empty'; this.changed(spec.b.id); }

  close(spec: HeroSpec, d: Entrance) { const r = routeOf(spec, d); if (r?.why === 'behind') this.shut(spec, r); }

  private place(spec: HeroSpec, K: Known, r: Route, { plan: P, ways }: Floor): Visit | null {
    let seen = K.judged.get(P);
    if (!seen) K.judged.set(P, (seen = new Map()));
    if (seen.has(r)) return seen.get(r)!;
    let v: Visit | null = null;
    try {
      const got = behind(P, r.door, floorsAt(K.specs, K.height(r.door)), this.host.exitFor(P, r.door), ways);
      if (got) v = { route: r, spec, floor: P.floor, exit: got.exit?.door.at, at: got.at, inward: got.exit ? yawFromDir(...got.exit.door.n) : wrapAngle(fwd(r.door.yaw, P.frame.angle) + Math.PI) };
    } catch (err) { console.warn(`[interiors] could not look behind a door of ${spec.b.id}`, err); }
    seen.set(r, v);
    return v;
  }
  judge(spec: HeroSpec, d: Entrance, R: Ready, l: Floor): Visit | null {
    const K = this.known.get(spec), route = routeOf(spec, d);
    if (!K || !route || !this.wants(spec, d)) return null;
    const one = (r: Route) => { const v = this.place(spec, K, r, l); if (!v) this.shut(spec, r); return v; };
    const v = one(route);
    for (const r of routingOf(spec)!.routes) if (r.why === 'behind' && (R.generated ? groundFloor(R.L) : entryFloor(R.L, R.ents, r.door, R.b.entrances)) === l.plan.floor) one(r);
    return v;
  }

  private current(P: Plan) { const v = this.visit; return v && v.floor === P.floor ? v : null; }
  private own(v: Visit, P: Plan) { return v.exit && P.exits.find((x) => gap(x.door.at, v.exit!) < 0.2); }

  out(P: Plan, x: Exit | undefined, here?: XZ): Entrance | undefined {
    const v = this.current(P);
    if (!v) return undefined;
    if (x && v.exit && gap(x.door.at, v.exit) < 0.2) return v.route.door;
    if (!here) return undefined;
    const near = gap(P.frame.toLocal(...here), v.at);
    return near < 3.5 && (!x || v.exit || near < 2.5) ? v.route.door : undefined;
  }

  way(l: Floor, name: string, enabled: () => boolean, run: () => void) {
    const v = this.current(l.plan);
    if (!v || this.own(v, l.plan)) return null;
    const [fx, fz] = yawForward(v.inward), [x, z] = l.plan.frame.toWorld(v.at[0] - fx, v.at[1] - fz);
    const [ax, az] = l.plan.frame.toWorld(v.at[0], v.at[1]);
    return { label: `Leave ${name || 'building'}`, at: { x, y: l.y, z }, radius: 2, reach: { also: [{ x: ax, y: l.y, z: az }] }, priority: -0.5, enabled, run };
  }

  onward(L: InteriorLayout, P: Plan, here: XZ): Onward[] {
    const v = this.visit;
    return v && L.floors.includes(v.floor) ? onward(v.spec, L, P, v.floor === P.floor ? v.at : P.frame.toLocal(...here)) : [];
  }
}

export interface Onward { k: HeroHop; at: XZ; to: Place; label: string }

function goOn(spec: HeroSpec, room?: InteriorRoom) {
  const n = room?.name?.trim();
  const to = (n && !/stair|elevat/.test(room!.kind) && !/\b(stair|stairs|stairwell|staircase|elevator|lift|landing)\b/i.test(n) ? n : spec.layout.name) || spec.b.name || 'the main hall';
  return `Go to ${/^the /i.test(to) ? `the ${to.slice(4)}` : to}`;
}

export function onward(spec: HeroSpec, L: InteriorLayout, P: Plan, from: XZ): Onward[] {
  const hops = spec.hops.filter((k) => k.leave);
  if (!hops.length) return [];
  const start = P.nearest(from[0], from[1], 4), reach = P.wings.length && start >= 0 ? P.flood([start]) : P.reach;
  const busy = [...P.exits.flatMap((x) => (x.land ? [x.spot, x.land] : [x.spot])), ...P.links.map((k) => k.spot)];
  const mine = (c: number) => c >= 0 && !!reach[c] && P.free(c) && P.rooms[P.cellRoom[c]].kind !== 'reserved';
  const good = (c: number) => mine(c) && fit(P.rooms[P.cellRoom[c]].kind) && gap(P.pt(c), from) >= APART && busy.every((o) => gap(o, P.pt(c)) > 2.6);
  const hall = (c: number) => good(c) && isCirculation(P.rooms[P.cellRoom[c]].kind);
  const spot = (q: XZ, most: number): XZ | null => { let c = P.nearest(q[0], q[1], Math.min(most, 8), hall); if (c < 0) c = P.nearest(q[0], q[1], most, good); return c >= 0 ? P.pt(c) : null; };
  const label = (k: HeroHop, to: Place) => { const l = nearestLevel(spec, to.level); return goOn(spec, (roomIn(l, ...to.at, to.y) ?? roomIn(l, ...k.at.at, k.at.y))?.room); };
  const make = (k: HeroHop, at: XZ): Onward => {
    const [fx, fz] = yawForward(k.at.yaw);
    const to: Place = k.id === 'onward' ? k.at : { ...k.at, at: [k.at.at[0] - fx * 0.4, k.at.at[1] - fz * 0.4], yaw: wrapAngle(k.at.yaw + Math.PI) };
    return { k, at, to, label: label(k, to) };
  };

  const here = hops.filter((k) => k.id !== 'onward' && nearestFloor(L, k.to.level) === P.floor);
  const far = (k: HeroHop) => gap(P.frame.toLocal(...k.at.at), from) + Math.abs(k.to.level - P.floor.level) * 25;
  const out: Onward[] = [];
  for (const k of here.slice().sort((m, n) => far(m) - far(n))) {
    const core = coreStand(P, k);
    if (core) { out.push(make(k, core)); continue; }
    const q = P.frame.toLocal(...k.to.at), at = spot(q, 20);
    if (!at || out.some((o) => gap(o.at, at) < 6)) continue;
    const w = make(k, at);
    if (!out.some((o) => o.label === w.label)) out.push(w);
  }
  if (out.length) return out;

  const k = hops.slice().sort((m, n) => far(m) - far(n))[0];
  const goal = P.frame.toLocal(...k.at.at), g = P.grid, step = Math.max(1, Math.floor(g.n / 40000));
  let best = -1, bd = Infinity;
  for (let c = 0; c < g.n; c += step) {
    if (!reach[c] || !P.free(c)) continue;
    const hallCost = isCirculation(P.rooms[P.cellRoom[c]].kind) ? 0 : 8, d = Math.hypot(g.cx(c) - goal[0], g.cz(c) - goal[1]) + hallCost;
    if (d < bd && good(c) && P.roomy(c, 0.3)) { bd = d; best = c; }
  }
  if (best < 0) best = P.nearest(from[0], from[1], 30, (c) => mine(c) && gap(P.pt(c), from) >= 3);
  if (best < 0) return [];
  const at = P.pt(best), w = P.frame.toWorld(...at);
  if (k.id !== 'onward') return [make(k, at)];
  const doors = spec.exits.filter((x) => x.inside.level === k.at.level).map((x) => x.inside);
  const to = doors.sort((m, n) => gap(m.at, w) - gap(n.at, w))[0] ?? home(spec, nearestLevel(spec, k.at.level), w);
  return [{ k, at, to, label: label(k, to) }];
}
