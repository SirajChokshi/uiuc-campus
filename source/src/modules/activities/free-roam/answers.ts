import type { XZ } from '../../../core/data.ts';
import { gigHidden } from '../peaceful-gigs/index.ts';
import { missionOpen } from '../peaceful-missions/guard.ts';
import { over } from '../peaceful-missions/over.ts';

export const REUSE = 0.3;
const CLOSE = 15;
const MOVED = 5;

type Fn = (...a: any[]) => any;
interface Act { id: string; at: XZ; dynamic?: boolean; done?: boolean; available?: unknown }
interface Desk {
  acts: Act[];
  run?: unknown;
  range?: number[];
  here?: XZ;
  list: Act[];
  eco?: object;
  scan?(p: XZ): void;
  scanMarks?(p: XZ, outside: boolean): unknown;
  offered?(a: Act): boolean;
  unlocked?(a: Act): boolean;
  sync?(): void;
  journal?: { entry?: unknown };
}
interface World {
  time: number;
  state?: { paused?: boolean; flags?: object; money?: number };
  events: { on(k: any, f: () => void): unknown };
}
interface Answer { yes: boolean; t: number; done?: boolean; available?: unknown; gen: number }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const kept = new WeakSet<object>();

function getter(o: object, k: string) {
  for (let q: object | null = o; q; q = Object.getPrototypeOf(q)) {
    const d = Object.getOwnPropertyDescriptor(q, k);
    if (d) return d.get;
  }
  return undefined;
}

export function reuseAnswers(ctx: World, service: object) {
  const d = service as Desk;
  if (kept.has(d) || !Array.isArray(d.acts) || typeof d.offered !== 'function') return;
  kept.add(d);
  let gen = 0, scanning: XZ | null = null, listing = false;
  let run: unknown = d.run, acts = d.acts, count = d.acts.length, flags = ctx.state?.flags, money = ctx.state?.money;
  let list: Act[] | null = null, listAt = -1, listFrom: XZ = [0, 0], listGen = -1;
  const moving = new Map<Act, boolean>();
  const moved = () => { for (const [a, yes] of moving) if (d.unlocked?.(a) !== yes) return true; return false; };
  const offers = new WeakMap<Act, Answer>(), unlocks = new WeakMap<Act, Answer>();
  const forget = () => { gen++; };
  const check = () => {
    if (run === d.run && acts === d.acts && count === d.acts.length && flags === ctx.state?.flags && money === ctx.state?.money) return;
    run = d.run; acts = d.acts; count = d.acts.length; flags = ctx.state?.flags; money = ctx.state?.money;
    forget();
  };
  const usable = (t: number) => !d.run && !ctx.state?.paused && ctx.time >= t && ctx.time - t < REUSE;

  for (const k of ['game:ready', 'activity:start', 'activity:end', 'activity:collected', 'activity:discovered', 'player:teleport', 'interior:enter', 'interior:exit', 'vehicle:enter', 'vehicle:exit']) ctx.events.on(k, forget);
  if (d.eco) over<Fn>(d.eco, 'set', (f) => (...a: unknown[]) => { try { return f()?.apply(d.eco, a); } finally { forget(); } });
  for (const k of ['launch', 'offer', 'openMenu', 'addReputation']) if (typeof (d as any)[k] === 'function') {
    over<Fn>(d, k, (f) => (...a: unknown[]) => { forget(); try { return f()?.apply(d, a); } finally { forget(); } });
  }

  const answer = (book: WeakMap<Act, Answer>, f: () => Fn | undefined, a: Act): boolean => {
    check();
    const was = book.get(a);
    if (was && was.gen === gen && was.done === a.done && was.available === a.available && usable(was.t) && (!d.here || gap(a.at, d.here) > CLOSE)) return was.yes && missionOpen(a) && !gigHidden(a as never);
    const g = gen, outer = scanning;
    let yes: boolean;
    scanning = null;
    try { yes = f()!.call(d, a); } finally { scanning = outer; }
    if (!a.dynamic && g === gen) book.set(a, { yes, t: ctx.time, done: a.done, available: a.available, gen });
    return yes;
  };
  over<Fn>(d, 'offered', (f) => (a: Act) => {
    if (scanning && d.range && gap(a.at, scanning) >= d.range[0]) return false;
    return answer(offers, f, a);
  });
  if (d.unlocked) over<Fn>(d, 'unlocked', (f) => (a: Act) => answer(unlocks, f, a));

  for (const k of ['scan', 'scanMarks']) if (typeof (d as any)[k] === 'function') {
    over<Fn>(d, k, (f) => (p: XZ, ...rest: unknown[]) => {
      const was = scanning;
      scanning = p;
      try { return f()!.call(d, p, ...rest); } finally { scanning = was; }
    });
  }

  const read = getter(d, 'list');
  if (!read || !d.sync) return;
  over<Fn>(d, 'sync', (f) => () => {
    if (!listing) forget();
    return f()!.call(d);
  });
  Object.defineProperty(d, 'list', {
    configurable: true, enumerable: false,
    get() {
      check();
      const p = d.here ?? [0, 0];
      if (list && listGen === gen && usable(listAt) && gap(p, listFrom) < MOVED && !moved() && list.every((a) => a === d.journal?.entry || (missionOpen(a) && !gigHidden(a as never)))) return list.slice();
      const was = scanning;
      scanning = null; listing = true;
      try {
        const out: Act[] = read.call(d);
        check();
        list = out.slice(); listAt = ctx.time; listFrom = [p[0], p[1]]; listGen = gen;
        moving.clear();
        if (d.unlocked) for (const a of d.acts) if (a.dynamic && a.available) moving.set(a, d.unlocked(a));
        return out;
      } finally { scanning = was; listing = false; }
    },
  });
}
