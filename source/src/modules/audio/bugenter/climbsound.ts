import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { JACK_LONGEST, jacked, stillJacking } from '../entry-jackfeel/held.ts';
import { shutEarly } from '../../vehicles/entry-slide/slide.ts';

interface Queued { fam: string; def: { name: string }; o: { at?: unknown; delay?: number } }
interface Engines { delayStart(s: number): void; tracks: Map<Vehicle, { engine?: { mine: boolean; fade: number } | null }> }
interface Climber { boarding?: 'enter' | 'exit' | null; vehicle?: Vehicle | null; climbAt?: number; climbLength?: number }

const QUICK = 1;
const LONGEST = 3.5;
const SWING = 0.2;

interface Owed<Q> { v: Vehicle | null; entering: boolean; since: number; opened: number; open?: Q; shut?: Q; start?: Q; moved?: Q; step?: Q }

const owing = new WeakMap<object, Owed<Queued>>();

export function followClimb<Q extends Queued>(ctx: Ctx, queue: Q[], held: Q[], engines: Engines) {
  const P = ctx?.services?.player as Climber | undefined;
  if (!P) return;
  const now = ctx.time;
  let c = owing.get(queue) as Owed<Q> | undefined;
  const say = (q: Q | undefined, delay = 0) => { if (q) queue.push({ ...q, o: { ...q.o, delay: delay || undefined } }); };
  const hold = (o: Owed<Q>, s: number) => {
    if (!o.start || !o.v) return;
    const e = engines.tracks?.get(o.v)?.engine;
    if (e?.mine) e.fade = -s * 2; else engines.delayStart(s);
  };

  const entering = P.boarding === 'enter';
  const fresh = !!P.boarding && (P.climbLength ?? 0) >= QUICK && queue.some((q) => !q.o.at && q.def.name === 'car_door' && q.o.delay === (entering ? 0.5 : 0.6));
  if (fresh) {
    if (c) { if (c.opened >= 0) say(c.shut); hold(c, 0); }
    const o: Owed<Q> = (c = { v: entering ? P.vehicle ?? null : null, entering, since: now, opened: -1 });
    for (let i = queue.length - 1; i >= 0; i--) {
      const q = queue[i], n = q.def.name, d = q.o.delay;
      if (q.o.at) continue;
      if (n === 'car_door_open') o.open = q;
      else if (n === 'car_door' && d === (entering ? 0.5 : 0.6)) o.shut = q;
      else if (entering && n.startsWith('engine_start')) o.start = q;
      else if (n === 'body_rustle' && d === (entering ? 0.25 : 0.15)) o.moved = q;
      else if (!entering && n.startsWith('step_') && d === 0.35) o.step = q;
      else continue;
      queue.splice(i, 1);
    }
    for (let i = held.length - 1; i >= 0; i--) if (held[i].fam === 'car_door' || (o.start && held[i].fam === 'start')) held.splice(i, 1);
    owing.set(queue, o);
  }
  if (!c) return;

  if (c.entering ? P.vehicle !== c.v : !!P.vehicle) {
    if (c.opened >= 0) say(c.shut);
    hold(c, 0); owing.delete(queue);
    return;
  }
  const over = (P.boarding !== (c.entering ? 'enter' : 'exit') && !(c.entering && stillJacking(c.v))) || now - c.since > (c.entering && jacked(c.v) ? JACK_LONGEST : LONGEST), at = over ? 1 : P.climbAt ?? 1, door = Math.max(c.v?.doorOpen?.left || 0, c.v?.doorOpen?.right || 0);
  if (c.opened < 0 && (door > 0 || at >= 0)) { c.opened = now; say(c.open); }
  if (c.moved && at >= 0.3) { if (!over) say(c.moved); c.moved = undefined; }
  if (c.step && at >= 0.6) { say(c.step); c.step = undefined; }
  if (!over && c.shut && shutEarly(c.v)) { say(c.shut); c.shut = undefined; }
  if (!over) { hold(c, 0.8); return; }
  const lag = Math.max(SWING, 0.18 - (now - c.opened));
  say(c.shut, lag);
  if (c.start) { say(c.start, lag + 0.15); hold(c, lag + 0.8); }
  owing.delete(queue);
}
