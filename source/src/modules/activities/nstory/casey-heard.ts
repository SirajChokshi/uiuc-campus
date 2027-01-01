import type { Ctx } from '../../../core/types.ts';
import { CASEY_ID, showCasey, type CaseyLine } from '../companions/casey.ts';
import type { Person } from '../packs/story/person.ts';
import { friendlyLine } from '../peaceful-missions/intro-guard.ts';
import { caseyAhead, caseySpeed, caseyStop } from './casey-ahead.ts';

interface Said { who: string; text: string; len: number }
interface Voice { speech: Said[]; speechLeft?: number }
interface Heard { speaker: string; text: string; seconds: number; n: number }
const heard = new WeakMap<object, Heard>();
let count = 0;

export const nextLine = () => ++count;

export function listen(ctx: Ctx) {
  const d = ctx.services.activities as unknown as Voice | undefined;
  if (!d || heard.has(d) || !Array.isArray(d.speech) || typeof d.speechLeft !== 'number') return;
  const was = Object.getOwnPropertyDescriptor(d, 'speech');
  if (!was?.configurable || !('value' in was)) return;
  const h: Heard = { speaker: '', text: '', seconds: 0, n: 0 };
  heard.set(d, h);
  const watch = (q: Said[]) => {
    if (!Array.isArray(q) || Object.hasOwn(q, 'shift')) return q;
    Object.defineProperty(q, 'shift', {
      configurable: true,
      value() {
        const l = Array.prototype.shift.call(q) as Said | undefined;
        if (!l) return l;
        h.speaker = l.who; h.text = friendlyLine(l.text); h.n = nextLine();
        h.seconds = q.length && q[0].who !== l.who ? Math.min(l.len, 4.5) : l.len;
        return l;
      },
    });
    return q;
  };
  let q = watch(d.speech);
  Object.defineProperty(d, 'speech', { configurable: true, enumerable: was.enumerable, get: () => q, set: (v: Said[]) => { q = watch(v); } });
}

export function directorLine(ctx: Ctx): { line: CaseyLine; n: number } | null {
  const d = ctx.services.activities as unknown as Voice | undefined, h = d && heard.get(d);
  if (!h?.text || !d || !(d.speechLeft! > 0)) return null;
  return { line: { speaker: h.speaker, text: h.text, seconds: h.seconds, left: Math.min(h.seconds, d.speechLeft!) }, n: h.n };
}

let off: (() => void) | null = null;
export const stopLeaving = () => { off?.(); off = null; };

export function showLeaving(ctx: Ctx, c: Person, gaveDrink: number | null) {
  stopLeaving();
  const from = ctx.time ?? 0, retired = c.retired;
  const stop = showCasey({}, () => {
    const t = (ctx.time ?? 0) - from, a = c.holder.actor;
    if (t > 45 || t < 0 || (c.retired && c.away) || a?.state === 'removed' || (retired && !c.retired)) { stop(); return null; }
    const line = directorLine(ctx)?.line ?? null, hers = line?.speaker === 'Casey' ? line : null;
    return {
      id: CASEY_ID, doing: hers ? 'talking' : 'waiting', speaking: !!hers, with: false,
      at: a ? { x: a.position.x, y: a.position.y, z: a.position.z } : { x: c.at[0], y: c.y, z: c.at[1] },
      ahead: caseyAhead(c), actor: a ?? null, line: hers, landmark: null, holdsDrink: false, gaveDrink, leaving: true,
      speed: caseySpeed(c), stop: caseyStop(c), walkOff: c.mode === 'walk' || caseySpeed(c) > 0.3 ? 'walking' : 'goodbye',
    };
  }, true);
  off = stop;
}
