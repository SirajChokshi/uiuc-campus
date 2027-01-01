import { peaceful } from '../../../core/peaceful.ts';
import type { Desk, Job } from '../../activities/phone-offers/hook.ts';
import { calmBlock, jobAllowed, learnJobsOf, textAllowed } from './judge.ts';

type Allow = (j: Job) => boolean;
type Next = (allow: Allow, peek?: boolean) => Job | null;
const LISTS = new Set(['jobs', 'known', 'nearby']);
const PICKS = new Set(['next', 'unveiled']);
const guarded = new WeakMap<object, Desk>();

export function offerAllowed(j: Job | null | undefined): boolean {
  if (!peaceful() || !j) return true;
  if (!jobAllowed(j.a) || (j.aliases ?? []).some((id) => !jobAllowed({ id, kind: j.a.kind }))) return false;
  return !j.fresh || textAllowed(j.fresh.title);
}

export const calmAbout = (s: string) => (!peaceful() || textAllowed(s) ? s : (String(s ?? '').match(/.*?[.!?]+(?=\s|$)|.+$/g) ?? []).map((t) => t.trim()).filter((t) => t && textAllowed(t)).join(' '));

const only = (allow: Allow): Allow => (j) => offerAllowed(j) && allow(j);
const kept = (j: Job | null) => (j && offerAllowed(j) ? j : null);

export function calmDesk(d: Desk, all: () => readonly Job['a'][]): Desk {
  if (!peaceful()) return d;
  let g = guarded.get(d);
  if (g) return g;
  const bound = new Map<unknown, unknown>();
  g = new Proxy(d, {
    get(o, k) {
      const v = Reflect.get(o, k);
      if (k === 'chased') return false;
      if (typeof v !== 'function' || typeof k !== 'string') return v;
      let f = bound.get(k);
      if (f) return f;
      if (LISTS.has(k)) f = () => {
        if (k === 'known') learnJobsOf(all());
        return (v.call(o) as Job[]).filter(offerAllowed);
      };
      else if (PICKS.has(k)) f = (allow: Allow, peek?: boolean) => kept(v.call(o, only(allow), peek));
      else if (k === 'round') f = () => { const next = v.call(o) as Next; return (allow: Allow, peek?: boolean) => kept(next(only(allow), peek)); };
      else if (k === 'find') f = (j: Job) => (offerAllowed(j) ? kept(v.call(o, j)) : null);
      else if (k === 'start') f = (j: Job) => offerAllowed(j) && v.call(o, j);
      else if (k === 'pass') f = (j: Job) => { if (offerAllowed(j)) v.call(o, j); };
      else if (k === 'blocked') f = () => calmBlock(v.call(o));
      else f = v.bind(o);
      bound.set(k, f);
      return f;
    },
  });
  guarded.set(d, g);
  return g;
}
