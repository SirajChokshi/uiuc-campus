import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import type { Rng } from '../util.ts';
import type { Brawl } from './brawl.ts';
import type { XZ } from './spot.ts';
import { Watcher, type Pal } from './watch.ts';

interface Follow { gap: number; mark: boolean; top?: number; catchUp: boolean; role?: string; rest: boolean; replan: number }

export function company(o: Follow, player: boolean, t: XZ, me: XZ) {
  if (o.gap > 6 || o.role === 'custody') return false;
  return player || (o.mark && Math.hypot(t.x - me.x, t.z - me.z) < 14);
}

const greets = (o: Follow) => !o.mark && !o.catchUp && o.gap <= 2.2 && (o.top ?? 9) <= 4.5;
const posts = new WeakMap<object, XZ>();
export function setOut(order: Follow, at: XZ) { if (greets(order)) posts.set(order, { x: at.x, z: at.z }); }

const spared = new WeakSet<object>();
export const spares = (actor: object | null | undefined) => !!actor && spared.has(actor);

export interface Host {
  sim: { time: number; focus: Pal['me']; net: { roadAt(x: number, z: number): unknown }; say(a: Agent, text: string, kind: Parameters<Pal['say']>[1]): void };
  rng: Rng;
  env: { brawl?: Brawl; clip?(a: Anim): unknown };
  list: readonly { body: Agent; watcher?: Watcher | null; company(): boolean }[];
}

export interface Moves {
  indoors(): boolean;
  fits(x: number, z: number): boolean;
  open(x: number, z: number): boolean;
  walk(x: number, z: number, speed: number, dt: number): void;
  stand(at: XZ, anim: Anim, dt: number): void;
  act(anim: Anim, or: Anim, t: number): void;
}

const seen = new WeakMap<object, number>();
export function spare(h: Host) {
  const b = h.env.brawl!;
  for (const c of h.list) {
    if (b.on) seen.set(c, b.round);
    if (b.spares(seen.get(c) ?? 0) && c.company()) spared.add(c); else spared.delete(c);
  }
}

export function watcherFor(h: Host, self: object, a: Agent, m: Moves): Watcher {
  const b = h.env.brawl!;
  const near = (q: XZ, x: number, z: number) => Math.hypot(q.x - x, q.z - z) < 1.4;
  return new Watcher(b, {
    ...m, body: a, me: h.sim.focus,
    get indoors() { return m.indoors(); },
    road: (x, z) => !m.indoors() && !!h.sim.net.roadAt(x, z),
    taken: (x, z) => h.list.some((c) => c !== self && (c.watcher?.on && c.watcher.to ? near(c.watcher.to, x, z) : near(c.body.position, x, z) && (!c.watcher?.on || c.body.id < a.id))),
    quiet: () => h.sim.time - a.lastSaid,
    has: (anim) => !!h.env.clip?.(anim),
    say: (text, kind) => h.sim.say(a, text, kind),
  }, h.rng);
}

export function attend(w: Watcher, o: Follow, t: XZ, dt: number, settle: () => void) {

  w.home = posts.get(o) ?? null;
  const was = w.on, r = w.tick(dt, t, o.gap, o.top ?? 6);
  if (r === 'back' || (r === 'watch' && !was)) { settle(); o.rest = r === 'watch'; o.replan = 0; }
  else if (r === 'watch') o.rest = true;
  return r === 'watch';
}
