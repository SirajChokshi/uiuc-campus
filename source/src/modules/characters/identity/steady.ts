import type { Model } from '../authored.ts';
import type { Choice, Close } from '../crowds/close.ts';

export interface Detail {
    step: number;
  lod: number;
    frame: number;
    until: number;
    at?: number;
}
interface Holder { detail?: Detail }

const LINGER = 8;
const STIR = /^(punch|hit|down|get_up|guard|stagger|flinch|kick|shove|dodge|tumble|knock|cower|stumble|car_enter|car_exit)/;

let now = 0, frame = 100;
export function tick(t: number) { now = t; frame++; }

const recall = (o: Holder) => { const d = o.detail; return d && (frame - d.frame <= 15 || now < d.until) ? d : undefined; };
const busy = (anim: string, fight: boolean) => fight || STIR.test(anim);
const stays = (d: Detail | undefined, anim: string) => !!d && d.step >= 0 && (d.at ?? Infinity) < d.until && (anim === 'drive' || anim.startsWith('ride'));

export function holds(o: Holder, anim: string, fight: boolean) {
  const d = recall(o);
  return !!d && d.step >= 0 && (now < d.until || busy(anim, fight) || stays(d, anim));
}
export const lodOf = (o: Holder) => recall(o)?.lod ?? -1;

export function choose(C: Close, o: Holder, m: Model, d: number, anim: string, seen: boolean, anon: boolean, fight: boolean) {
  if (!seen || (d > 60 && !o.detail)) return null;
  const had = recall(o), stir = busy(anim, fight) || stays(had, anim);
  let c: Choice | null;
  if (had && (stir || now < had.until)) c = had.step >= 0 ? C.keep(m, d, had.step) : null;
  else c = C.take(m, anim === 'drive' ? d * 2 : d, had?.step ?? -1, anon);
  const r = (o.detail ??= { step: -1, lod: -1, frame, until: -1 });
  r.step = c?.step ?? -1; r.frame = frame; r.at = now;
  if (stir) r.until = now + LINGER; else if (!had) r.until = -1;
  return c;
}
