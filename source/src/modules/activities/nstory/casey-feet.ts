import type { XZ } from '../../../core/data.ts';
import { notCompanion } from '../companions/roster.ts';
import type { Escort } from '../packs/story/escort.ts';
import type { Person } from '../packs/story/person.ts';
import { over } from '../peaceful-missions/over.ts';

type Fn = (...a: any[]) => any;
interface Inner { escort: Escort | null; actor: object | null; lagT: number; cap: number; capT: number; top: number }
interface Guard { may: () => boolean }

const guards = new WeakMap<Person, Guard>();
const actors = new WeakSet<object>();
const has = (o: object, k: string) => typeof (o as Record<string, unknown>)[k] === 'function';

function guardActor(a: object, g: Guard) {
  if (actors.has(a)) return;
  actors.add(a);
  over<Fn>(a, 'follow', (f) => (to, o) => { if (g.may()) f()?.call(a, to, { ...o, catchUp: false, ride: false }); });
  if (has(a, 'teleport')) over<Fn>(a, 'teleport', () => () => {});
  if (has(a, 'rejoin')) over<Fn>(a, 'rejoin', () => () => false);
  if (has(a, 'land')) over<Fn>(a, 'land', () => () => {});
  if (has(a, 'shutIn')) over<Fn>(a, 'shutIn', () => () => {});
  if (has(a, 'setPath')) over<Fn>(a, 'setPath', (f) => (r) => {
    if (r?.slip?.hop !== undefined) r.slip = undefined;
    f()?.call(a, r);
  });
}

export function keepOnFoot(c: Person, may: () => boolean) {
  notCompanion(c, c.walker);
  const old = guards.get(c);
  if (old) { old.may = may; tendFeet(c); return; }
  const g: Guard = { may }, p = c as unknown as Inner;
  guards.set(c, g);
  over<Fn>(c, 'place', () => () => {});
  over<Fn>(c, 'keepUp', () => (dt: number, me: XZ) => {
    const e = p.escort;
    if (!e) return;
    if (!g.may()) { c.stand('idle', me); return; }
    e.update(dt, me, c.at);
    p.lagT = 0;
    const cap = Math.min(14, Math.max(9.5, p.top, e.pace * 1.3 + 1));
    if (p.actor && (p.capT -= dt) <= 0 && Math.abs(cap - p.cap) > 0.8) { p.cap = cap; p.capT = 1; (c as unknown as { orderEscort(): void }).orderEscort(); }
  });
  over<Fn>(c, 'accompany', (f) => (e) => { tendFeet(c); if (g.may()) f()?.call(c, e); });
  over<Fn>(c, 'follow', (f) => (goal, gap) => { tendFeet(c); if (g.may()) f()?.call(c, goal, gap); });
  over<Fn>(c, 'orderEscort', (f) => () => { tendFeet(c); if (g.may()) f()?.call(c); });
  tendFeet(c);
}

export function tendFeet(c: Person) {
  const g = guards.get(c), a = c.walker;
  if (!g || !a) return;
  guardActor(a, g);
  if (!g.may() && c.mode === 'follow') c.stand('idle');
}
