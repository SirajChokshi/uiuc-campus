import type { Interaction } from '../../../core/interactions.ts';
import { DoorFirst } from '../../../core/nprompt/doorfirst.ts';
import { blocked, everyPrompt } from '../../../core/peaceful-keys/block.ts';
import { over } from '../peaceful-missions/over.ts';

type Fn = (...a: any[]) => any;
interface Spot { x: number; y: number; z: number }
interface Prompts { facing?: { choose?: Fn } | null }

const done = new WeakSet<object>();
const pos = (i: Interaction) => (typeof i.at === 'function' ? i.at() : i.at!);

export function* inReach(items: Iterable<Interaction>, me: Spot): Generator<Interaction, undefined, unknown> {
  const all = items instanceof Set ? everyPrompt(items as Set<Interaction>) : items, judge = all !== items;
  for (const i of all) {
    if (!i.at || (i.action ?? 'interact') !== 'interact') continue;
    let ok = false;
    try { const at = pos(i); ok = !(Math.hypot(at.x - me.x, at.z - me.z) > (i.radius ?? 2.5) || Math.abs(at.y - me.y) > 2.5); } catch (e) { if (!judge) throw e; }
    if (ok && !(judge && blocked(i))) yield i;
  }
  return undefined;
}

export function judgeInReach(prompts: object) {
  const f = (prompts as Prompts).facing;
  if (f && typeof f.choose === 'function' && !done.has(f)) {
    done.add(f);
    over<Fn>(f, 'choose', (g) => (items: Iterable<Interaction>, best: unknown, me: Spot, ...rest: unknown[]) => g()!.call(f, inReach(items, me), best, me, ...rest));
  }
}

const looks = new WeakMap<object, (f: () => unknown) => unknown>();

export function doorsInReach(prompts: object, look: (f: () => unknown) => unknown) {
  looks.set(prompts, look);
  const p = DoorFirst.prototype;
  if (done.has(p)) return;
  done.add(p);
  over<Fn>(p, 'arrange', (g) => function (this: DoorFirst, items: Iterable<Interaction>, me: Spot, judge: object, ...rest: unknown[]) {
    const run = () => g()!.call(this, items instanceof Set ? everyPrompt(items as Set<Interaction>) : items, me, judge, ...rest);
    const at = looks.get(judge);
    return at ? at(run) : run();
  });
}
