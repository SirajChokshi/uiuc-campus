import { mayHarm } from '../../../core/peaceful-vehicles.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Agent } from '../agent.ts';
import { Hulls } from '../hulls/hulls.ts';
import { holdNext } from './walls.ts';
import type { Sim } from '../sim.ts';
import { bent, held, holds, indoors, outdoors, outline, pushOut, type Box, type Open, type P } from './way.ts';

interface Seen extends Box { v: Vehicle; small?: boolean }
interface Crowd { hulls: Hulls; cars: Seen[]; openAround?(a: Agent): Open; parkedNear(x: number, z: number): Seen[]; ownProp(a: Agent): string | undefined; pushOut(a: Agent, c: Box): void; update(...a: never[]): void }
interface Actor {
  body: Agent; cast: { sim: Sim; cars: Seen[] }; inside?: unknown; lastEdge?: Agent['edge']; alive: boolean; hidden: boolean; ride?: unknown;
  boarding?: number; loan?: unknown; kept?: unknown; lurk?: number; afterglow?: unknown; veiled?: boolean; passage?: unknown; order?: { kind: string }; idleAnim?: string;
  pushCar(c: Box): void; stepOut?(c: Box): void; sense(dt: number): void; tick(dt: number): void; clearIn(ax: number, az: number, bx: number, bz: number): boolean; inSlip?(): boolean;
}
interface Watcher { a: Agent; ctl: Actor; lens: { lent: boolean }; shove(c: Box): void }
interface Street { watch(a: object): Watcher | null }

let ran = 0;
const crowd = (s: Sim) => s as unknown as Crowd;
const owners = new WeakMap<object, Sim>();
const shut = new WeakMap<object, { x: number; z: number; cx: number; cz: number; t: number }>();
const hooked = new WeakSet<object>();
let stays: ((a: object) => boolean) | undefined;
function others(l: readonly (readonly Box[])[], c: Box, p: P) {
  const out: Box[] = [];
  for (const list of l) for (const b of list) {
    if (b === c || (c.v && b.v === c.v) || Math.abs(b.x - p.x) > b.hl + 15 || Math.abs(b.z - p.z) > b.hl + 15) continue;
    for (const o of outline(b)) out.push(o);
  }
  return out;
}

function leave(sim: Sim, p: P, c: Box, own: readonly Box[], rest: () => readonly Box[], ways: () => (skin?: number) => Open) {
  if (!held(own, p.x, p.y, p.z, 0.299)) return false;
  const s = shut.get(p);
  if (s && sim.time >= s.t && sim.time - s.t < 0.4 && Math.hypot(s.x - p.x, s.z - p.z) + Math.hypot(s.cx - c.x, s.cz - c.z) < 0.2) return false;
  const x = p.x, z = p.z;
  if (pushOut(p, own, rest, ways)) { shut.delete(p); return x !== p.x || z !== p.z; }
  shut.set(p, { x, z, cx: c.x, cz: c.z, t: sim.time });
  return false;
}

const walkerWays = (sim: Sim, a: Agent, p: P) => {
  const s = crowd(sim);
  return outdoors(sim, p, a.goal ? null : a.edge, s.ownProp(a), s.openAround?.(a));
};

function walkerOut(sim: Sim, a: Agent, c: Box, l: readonly (readonly Box[])[]) {
  const p = a.position;
  if (leave(sim, p, c, outline(c), () => others(l, c, p), () => walkerWays(sim, a, p))) holdNext(a);
}

function actorAround(a: Actor) {
  const s = crowd(a.cast.sim), b = a.body;
  if (!s.openAround) return undefined;
  const edge = b.edge, goal = b.goal;
  b.edge = a.lastEdge ?? null; b.goal = null;
  try { return s.openAround(b); } finally { b.edge = edge; b.goal = goal; }
}

function actorOut(a: Actor, c: Box) {
  const sim = a.cast.sim, p = a.body.position, s = crowd(sim);
  const ways = () => (a.inside ? indoors(sim, p, (ax, az, bx, bz) => a.clearIn(ax, az, bx, bz)) : outdoors(sim, p, a.lastEdge, undefined, actorAround(a)));
  leave(sim, p, c, outline(c), () => others([a.cast.cars, s.cars, s.parkedNear(p.x, p.z)], c, p), ways);
}

type Push = (this: Sim, a: Agent, c: Box) => void;
type Fn = (this: never, ...a: never[]) => unknown;
function guardLater<T extends object>(proto: object, k: string, mine: Fn, over: (f: Fn) => Fn) {
  const wrapped = new WeakSet<object>([mine]);
  const set = function (this: T, f: Fn) {
    if (this === proto) return;
    const g = wrapped.has(f) ? f : Object.assign(over(f), f);
    wrapped.add(g);
    Object.defineProperty(this, k, { configurable: true, get: () => g, set });
  };
  Object.defineProperty(proto, k, { configurable: true, get: () => mine, set });
}

function good(p: P, x: number, z: number, own: readonly Box[], rest: () => readonly Box[], ways: () => (skin?: number) => Open) {
  return !held(own, p.x, p.y, p.z, 0) && !held(rest(), p.x, p.y, p.z, 0.05) && ways()(0.08)(x, z, p.x, p.z);
}

export function guardCrowd(proto: object) {
  if (hooked.has(proto)) return;
  hooked.add(proto);
  guardHulls();
  const s = proto as Crowd, push = s.pushOut, update = s.update;
  s.update = function (this: Sim, ...a) {
    owners.set(crowd(this).hulls, this);
    return update.apply(this, a);
  };
  const mine: Push = function (this: Sim, a, c) {
    if (mayHarm()) return push.call(this, a, c);
    ran++;
    const q = crowd(this), p = a.position;
    owners.set(q.hulls, this);
    if (bent(c.v)) (q.hulls.out as (v: Vehicle, p: P, a: Agent) => void).call(q.hulls, c.v as Vehicle, p, a);
    else if (holds(c, p.x, p.y, p.z)) walkerOut(this, a, c, [q.cars, q.parkedNear(p.x, p.z)]);
  };
  guardLater(s, 'pushOut', mine, (f) => function (this: Sim, a: Agent, c: Box) {
    const p = a.position, x = p.x, z = p.z, n = ran;
    if (mayHarm() || !held(outline(c), x, p.y, z, 0.299)) return (f as Push).call(this, a, c);
    const q = crowd(this), l = [q.cars, q.parkedNear(x, z)];
    owners.set(q.hulls, this);
    const ways = walkerWays(this, a, { x, y: p.y, z });
    (f as Push).call(this, a, c);
    if (n !== ran) return;
    ran++;
    if (good(p, x, z, outline(c), () => others(l, c, p), () => ways)) return;
    p.x = x; p.z = z;
    mine.call(this, a, c);
  });
}

interface Sections { keep: Hulls['keep']; out: Hulls['out']; box: Float64Array; n: number; clear(k: number, p: P): boolean; step?(k: number, p: P, open: () => Open, others: (x: number, z: number) => boolean): boolean }
const N = 8;
const section = (B: Float64Array, k: number): Box => {
  const i = k * N;
  return { x: B[i], y: B[i + 1], z: B[i + 2], fx: B[i + 3], fz: B[i + 4], hl: B[i + 5], hw: B[i + 6], joint: B[i + 7] };
};

function guardHulls() {
  const h = Hulls.prototype as unknown as Sections, keep = h.keep, out = h.out;
  let people: readonly Agent[] = [], who: Agent | undefined, first = 0, more: readonly (readonly Box[])[] = [];
  h.keep = function (this: Sections, list, moving, standing, f) {
    if (mayHarm()) return keep.call(this, list, moving, standing, f);
    people = list; first = 0; more = [moving, standing];
    try { keep.call(this, list, moving, standing, f); } finally { people = []; more = []; }
  };
  h.out = function (this: Sections, v, p, ...rest: never[]) {
    if (mayHarm()) return (out as (v: Vehicle, p: P, ...m: never[]) => void).call(this, v, p, ...rest);
    const sim = owners.get(this), was = [who, first, more] as const, q = sim && crowd(sim);
    who = rest[0] ?? people.find((a) => a.position === p) ?? sim?.agents.find((a) => a.position === p);
    first = this.n;
    more = q ? [q.cars.filter((c) => c.v !== v), q.parkedNear(p.x, p.z).filter((c) => c.v !== v)] : [];
    try { (out as (v: Vehicle, p: P, ...m: never[]) => void).call(this, v, p, ...rest); } finally { [who, first, more] = was; }
  };
  const around = (s: Sections, k: number, p: P) => {
    const c = section(s.box, k), j = c.joint === -1 ? k + 1 : c.joint === 1 ? k - 1 : -1;
    const own = j >= 0 && j < s.n ? [c, section(s.box, j)] : [c];
    const rest = () => {
      const l: Box[] = [];
      for (let o = first; o < s.n; o++) if (o !== k && o !== j && Math.abs(s.box[o * N] - p.x) < 25 && Math.abs(s.box[o * N + 2] - p.z) < 25) l.push(section(s.box, o));
      for (const m of more) for (const b of m) {
        if ((first || (b as Seen).small || (b as Seen).v.driver !== 'ai') && Math.abs(b.x - p.x) < 25 && Math.abs(b.z - p.z) < 25) l.push(...outline(b));
      }
      return l;
    };
    return { c, own, rest };
  };
  const finder = (p: P) => (who?.position === p ? who : people.find((a) => a.position === p));
  const step = (s: Sections, k: number, p: P) => {
    const sim = owners.get(s)!, a = finder(p), { c, own, rest } = around(s, k, p);
    const ways = () => (a ? walkerWays(sim, a, p) : outdoors(sim, p));
    if (!leave(sim, p, c, own, rest, ways)) return false;
    if (a) holdNext(a);
    return true;
  };
  const touches = (s: Sections, k: number, p: P) => {
    const B = s.box, i = k * N, ox = p.x - B[i], oz = p.z - B[i + 2];
    return Math.abs(ox) < B[i + 5] + 2 && Math.abs(oz) < B[i + 5] + 2 && Math.abs(p.y - B[i + 1]) <= 2.5
      && Math.abs(ox * B[i + 3] + oz * B[i + 4]) < B[i + 5] + 0.3 && Math.abs(oz * B[i + 3] - ox * B[i + 4]) < B[i + 6] + 0.3;
  };
  for (const k of ['clear', 'step'] as const) {
    const was = h[k] as ((this: Sections, i: number, p: P, ...a: never[]) => boolean) | undefined;
    if (!was) continue;
    const mine = function (this: Sections, i: number, p: P, ...a: never[]) {
      if (mayHarm() || !owners.has(this)) return was.call(this, i, p, ...a);
      if (i >= this.n || !touches(this, i, p)) return false;
      ran++;
      return step(this, i, p);
    };
    guardLater(h, k, mine, (f) => function (this: Sections, i: number, p: P, ...a: never[]) {
      const sim = owners.get(this);
      if (!sim || mayHarm() || i >= this.n || !touches(this, i, p)) return (f as typeof was).call(this, i, p, ...a);
      const x = p.x, z = p.z, n = ran, b = finder(p), from = { x, y: p.y, z };
      const ways = b ? walkerWays(sim, b, from) : outdoors(sim, from);
      const moved = (f as typeof was).call(this, i, p, ...a);
      if (n !== ran) return moved;
      ran++;
      const { own, rest } = around(this, i, p);
      if (good(p, x, z, own, rest, () => ways)) return moved;
      p.x = x; p.z = z;
      return step(this, i, p);
    });
  }
}

export function guardActors(proto: object, cast: object) {
  if (hooked.has(proto)) return;
  hooked.add(proto);
  const s = proto as Actor, push = s.pushCar, sense = s.sense, step = s.stepOut, tick = s.tick;
  s.pushCar = function (this: Actor, c) {
    if (mayHarm()) return push.call(this, c);
    actorOut(this, c);
  };
  if (step) s.stepOut = function (this: Actor, c) {
    if (mayHarm()) return step.call(this, c);
    actorOut(this, c);
  };
  const clear = (a: Actor) => {
    if (mayHarm() || !a.alive || a.inside || a.ride || a.hidden || a.loan || a.passage || a.boarding || a.kept || a.lurk || a.afterglow || a.veiled || a.order?.kind === 'board' || a.inSlip?.() || stays?.(a)) return;
    if (/^(sit|drive|ride|car_|down)/.test(a.idleAnim ?? '')) return;
    const p = a.body.position;
    for (const c of a.cast.cars) if (holds(c, p.x, p.y, p.z, 0) || (bent(c.v) && held(outline(c), p.x, p.y, p.z, 0))) actorOut(a, c);
  };
  s.sense = function (this: Actor, dt) { sense.call(this, dt); clear(this); };
  s.tick = function (this: Actor, dt) { tick.call(this, dt); clear(this); };
  const k = cast as { update(...a: never[]): void }, update = k.update;
  k.update = function (this: { list: readonly Actor[] }, ...a) {
    update.apply(this, a);
    if (!mayHarm()) for (const b of this.list) clear(b);
  };
}

export function guardWatchers(proto: object, asleep: (a: object) => boolean, led: (a: object) => boolean) {
  stays = (a) => asleep(a) || led(a);
  if (hooked.has(proto)) return;
  hooked.add(proto);
  const s = proto as Street, watch = s.watch;
  s.watch = function (this: Street, a) {
    const w = watch.call(this, a);
    if (w) {
      const o = Object.getPrototypeOf(w) as Watcher;
      if (!hooked.has(o)) {
        hooked.add(o);
        const shove = o.shove;
        o.shove = function (this: Watcher, c) {
          if (mayHarm()) return shove.call(this, c);
          if (!this.lens.lent && !asleep(this.ctl)) actorOut(this.ctl, c);
        };
      }
    }
    return w;
  };
}
