import type { Baked } from '../../anims.ts';
import { JOIN } from './joins.ts';
import { ALTS } from './takes.ts';

const named = new WeakMap<Baked, Baked>();
function as(b: Baked, name: string) {
  let c = named.get(b);
  if (!c) named.set(b, (c = { ...b, clip: { ...b.clip, name } }));
  return c;
}

export function pickReact(clips: ReadonlyMap<string, Baked>, name: string, hero: boolean, was: string): Baked | undefined {
  const alts = ALTS[name];
  if (!alts) return undefined;
  let alt: string | undefined;
  if (name === 'stagger') alt = was === 'guard' || was.startsWith('punch') ? alts[0] : undefined;
  else if (!hero) alt = alts[0];
  else if (was.startsWith('punch')) alt = alts[1];
  const b = alt && clips.get(alt);
  return b ? as(b, name) : undefined;
}

const SETTLES = new Set(['hit', 'punch', 'punch2', 'stagger', 'startle', 'flinch', 'guard', 'shove', 'duck', 'cower']);
const striking = (n: string) => n === 'punch' || n === 'punch2';

export function reactFade(from: string, to: string, dur: number) {
  if (striking(to)) return striking(from) || from === 'guard' ? Math.max(dur, 0.08) : Math.max(dur, 0.07);
  if (to === 'down' || to === 'get_up') return Math.max(dur, JOIN);
  if (to === 'hit' || to === 'stagger') return dur;
  if (to === 'startle') return Math.max(dur, 0.1);
  if (from === 'get_up') return Math.max(dur, 0.3);
  if (SETTLES.has(from)) return Math.max(dur, from === 'hit' ? 0.5 : striking(from) ? 0.4 : 0.3);
  return dur;
}
