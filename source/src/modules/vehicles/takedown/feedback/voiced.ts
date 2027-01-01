import type { Ctx, GameEvents } from '../../../../core/types.ts';
import type { Vehicle } from '../../api.ts';
import { isTwo } from './model.ts';

export type Moment = 'hit' | 'hold' | 'escape' | 'end';

interface Theirs { bout?: { key?: object }; target?: Vehicle; by?: Vehicle | null; kind?: string }
interface Voice {
  s?: { ctx?: Ctx; m?: { dist?(p: { x: number; y: number; z: number }): number } };
  held?: { bout?: { key?: object } } | null;
  foes?: WeakMap<object, Vehicle>;
  [method: string]: any;
}
interface Watch { voice: Voice; seen: number }

const STALE = 1;

let present = false;
const watches = new WeakMap<object, Watch>();
const taken = new WeakMap<object, Partial<Record<Moment | 'close', number>>>();

const isCar = (v: Vehicle | null | undefined): v is Vehicle => !!v?.position && !isTwo(v);
const seat = (ctx: Ctx) => { const v = ctx.services.player?.vehicle; return isCar(v) ? v : null; };
const involved = (ctx: Ctx, target: Vehicle, by: Vehicle | null | undefined) => { const me = seat(ctx); return !!me && (target === me || by === me); };

function note(voice: Voice) {
  const ctx = voice.s?.ctx;
  if (!ctx) return null;
  let w = watches.get(ctx);
  if (!w || w.voice !== voice) watches.set(ctx, (w = { voice, seen: ctx.time }));
  return w;
}
const holds = (voice: Voice, key: object) => voice.held?.bout?.key === key;
function close(v: Voice, key: object, target: Vehicle, by: Vehicle | null) {
  const ctx = v.s!.ctx!, foe = (isCar(by) ? by : null) ?? v.foes?.get(key) ?? null;
  return involved(ctx, target, foe) || (!foe && !!seat(ctx) && (v.s!.m?.dist?.(target.position) ?? Infinity) < 30);
}

export function watchVoices(C: { prototype: Voice } | undefined) {
  const P = C?.prototype;
  if (!P || P.watched || !['update', 'hit', 'hold', 'escape', 'down'].every((k) => typeof P[k] === 'function')) return false;
  const wrap = (name: string, before: (v: Voice, m: Theirs) => unknown, after: (v: Voice, ctx: Ctx, key: object, m: Theirs, was: unknown) => void) => {
    const orig = P[name];
    P[name] = function (this: Voice, m: Theirs, ...rest: unknown[]) {
      const was = m && this.s?.ctx ? before(this, m) : undefined;
      const r = orig.call(this, m, ...rest);
      const ctx = note(this)?.voice.s?.ctx, key = m?.bout?.key;
      if (ctx && key) after(this, ctx, key, m, was);
      return r;
    };
  };
  const mark = (key: object, k: Moment | 'close', t: number) => { let o = taken.get(key); if (!o) taken.set(key, (o = {})); o[k] = t; };
  const update = P.update;
  P.update = function (this: Voice, ...a: unknown[]) {
    const r = update.apply(this, a);
    const w = note(this);
    if (w) w.seen = this.s!.ctx!.time;
    return r;
  };
  wrap('hit', () => 0, (_, ctx, key, m) => {
    mark(key, 'hit', ctx.time);
  });
  wrap('hold', () => 0, (v, ctx, key) => { if (holds(v, key)) mark(key, 'hold', ctx.time); });
  wrap('escape', (v, m) => {
    const key = m.bout?.key;
    return !!key && (holds(v, key) || (!!m.target && involved(v.s!.ctx!, m.target, m.by ?? v.foes?.get(key))));
  }, (_, ctx, key, _m, was) => { if (was) mark(key, 'escape', ctx.time); });
  wrap('down', (v, m) => close(v, m.bout!.key!, m.target!, m.by ?? null), (_, ctx, key, _m, was) => { mark(key, 'end', ctx.time); if (was) mark(key, 'close', ctx.time); });
  P.watched = true; present = true;
  return true;
}

function load() {
  try {
    for (const get of Object.values(import.meta.glob<{ Takedown?: { prototype: Voice } }>('../../../audio/move-speed/crash/takedown.ts'))) {
      present = true;
      get().then((m) => { if (!watchVoices(m.Takedown)) present = false; }, () => { present = false; });
    }
  } catch {   }
}
load();

export function voicesOf(ctx: Ctx): Voice | null {
  if (!present || !ctx.services.audio?.ready) return null;
  const w = watches.get(ctx);
  return w && Math.abs(ctx.time - w.seen) <= STALE ? w.voice : null;
}

export const mayVoice = (ctx: Ctx) => present && !!ctx.services.audio?.ready;

export const voiced = (ctx: Ctx, key: object, k: Moment, mine = false) => !!voicesOf(ctx) && taken.get(key)?.[k === 'end' && mine ? 'close' : k] === ctx.time;
export const holding = (ctx: Ctx, key: object) => { const v = voicesOf(ctx); return !!v && holds(v, key); };
export const spins = (ctx: Ctx, target: Vehicle, by: Vehicle | null) => !!voicesOf(ctx) && isCar(target) && involved(ctx, target, by);
export const ends = (ctx: Ctx, key: object, target: Vehicle, by: Vehicle | null, mine: boolean) => { const v = voicesOf(ctx); return !!v && isCar(target) && (!mine || close(v, key, target, by)); };

const tails = new WeakMap<object, Map<string, (() => void)[]>>();
export function afterAll(ctx: Ctx, name: keyof GameEvents, f: () => void) {
  let by = tails.get(ctx);
  if (!by) tails.set(ctx, (by = new Map()));
  const due = by.get(name);
  if (due) { due.push(f); return; }
  const list = [f];
  by.set(name, list);
  const off = ctx.events.on(name, () => { off(); by.delete(name); for (const g of list) g(); });
}
