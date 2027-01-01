import type { Interaction } from '../../../core/interactions.ts';
import { allows } from '../../../core/peaceful.ts';
import { inFriendlyStep } from '../../../core/peaceful-theft/guard.ts';
import { keepAccounts, keepEconomy, seekEconomy, type Economy } from '../../../core/peaceful-theft/ledger.ts';
import { askMissions, running, type Missions } from '../../../core/peaceful-theft/missions.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PropPhysService } from '../../propphys/api.ts';
import type { Breakables } from '../../world/api.ts';

const kept = new WeakMap<object, Set<PropertyKey>>(), steps = new WeakSet<object>();

function keep<T extends object, K extends keyof T>(o: T, k: K, wrap: (f: T[K]) => T[K]) {
  let done = kept.get(o);
  if (done?.has(k) || typeof o[k] !== 'function') return;
  if (!done) kept.set(o, (done = new Set()));
  done.add(k);
  let f = wrap(o[k]);
  if (!Object.isExtensible(o) || Object.getOwnPropertyDescriptor(o, k)?.configurable === false) { o[k] = f; return; }
  Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => f, set: (g: T[K]) => { if (g !== f) f = wrap(g); } });
}

const MISSION = /^(real|quest|activities|encounter|skate)/;
type Any = (...a: never[]) => unknown;
type Inner = Record<string, Any>;
const STRUCK = ['strikeWith', 'loosen', 'rebend', 'repush', 'push', 'shove'];
const FOLLOW = ['chain', 'step', 'settle'];
const LOOSE = ['throw', 'shatter', 'broke', 'hinge'];

let inside = 0;
const within = <T>(f: () => T): T => { inside++; try { return f(); } finally { inside--; } };
const free = (p: { source?: string } | undefined) => inside > 0 || allows('theft') || inFriendlyStep() || MISSION.test(p?.source ?? '');

export function keepProps(p: Pick<PropPhysService, 'strike'> | undefined) {
  if (!p || kept.get(p)?.has('strike')) return;
  keep(p, 'strike', (strike) => (prop, hit) => (hit.vehicle || free(prop) ? within(() => strike.call(p, prop, hit)) : 'hold'));
  const q = p as unknown as Inner;
  const guard = (k: string, may: (t: { source?: string } | undefined, s: { v?: unknown } | undefined) => boolean, no?: unknown) =>
    keep(q, k, (f) => {
      const call = f as (...a: unknown[]) => unknown;
      return ((t: { source?: string }, s: { v?: unknown }, c: unknown, d: unknown, e: unknown, g: unknown, h: unknown, j: unknown) => {
        if (!may(t, s)) return no;
        inside++;
        try { return call.call(p, t, s, c, d, e, g, h, j); } finally { inside--; }
      }) as Any;
    });
  for (const k of STRUCK) guard(k, (t, s) => !!s?.v || free(t), k === 'loosen' ? false : 'hold');
  for (const k of FOLLOW) guard(k, () => true);
  for (const k of LOOSE) guard(k, (t) => free(t));
}

export function keepBreakables(b: Pick<Breakables, 'knock'> | undefined) {
  if (!b || kept.get(b)?.has('knock')) return;
  keep(b, 'knock', (knock) => (prop, s) => (s.vehicle || free(undefined) ? within(() => knock.call(b, prop, s)) : false));
  const q = b as unknown as Inner;
  keep(q, 'throw', (f) => (...a: never[]) => ((a[1] as { vehicle?: unknown } | undefined)?.vehicle || free(undefined) ? f.apply(b, a) : undefined));
}

export function keepStanding(ctx: Ctx) {
  if (allows('theft')) return;
  askMissions(() => ctx.services.activities as Missions | undefined);
  keepProps(ctx.services.propphys);
  keepBreakables(ctx.services.world?.breakables);
  const acts = () => ctx.services.activities as (Ctx['services']['activities'] & { eco?: Economy }) | undefined, a = acts();
  keepAccounts(a, ctx.state);
  if (!a) seekEconomy(() => keepAccounts(acts(), ctx.state));
  if (a && !steps.has(a)) {
    const items = (ctx.interactions as unknown as { items?: Set<Interaction> }).items;
    if (items instanceof Set) for (const i of Set.prototype.values.call(items) as Iterable<Interaction>) if (i.at === null && i.priority === 6 && typeof i.label === 'function' && !i.mission) { i.play ??= true; i.mission = running; steps.add(a); }
  }
}

export function keepEarnings(e: Economy | undefined) {
  if (e) keepEconomy(e);
}
