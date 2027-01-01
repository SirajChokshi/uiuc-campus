import type { Held } from '../../anims.ts';
import type { Animator } from '../../motion.ts';
import { PARADE_ITEMS, THROW, isParade, type ParadeAnim, type ParadeItem } from './names.ts';

export interface ParadeHeld extends Held { parade: ParadeItem; other?: ParadeItem;   score?: number }

const one = (parade: ParadeItem, other?: ParadeItem): ParadeHeld => ({ item: PARADE_ITEMS[parade], side: 1, parade, ...(other && { other }) });

const PADDLES = Array.from({ length: 11 }, (_, score): ParadeHeld => ({ ...one('paddle'), score }));
interface Judge { readonly member?: { anim?: Animator } }
const scores = new Map<Judge, number>();
let byAnim = new WeakMap<Animator, number>();

export function setParadeScore(ch: object, n: number | null) {
  if (n === null || !Number.isFinite(n)) scores.delete(ch as Judge);
  else scores.set(ch as Judge, Math.min(10, Math.max(0, Math.round(n))));
  byAnim = new WeakMap();
}
export const forgetScores = () => { scores.clear(); byAnim = new WeakMap(); };

export function scoreOf(a: Animator) {
  let v = byAnim.get(a);
  if (v === undefined) {
    for (const [j, n] of scores) if (j.member?.anim === a) { v = n; break; }
    byAnim.set(a, (v ??= 7 + Math.min(3, Math.floor(((a.whim * 7919) % 1) * 4))));
  }
  return v;
}

export const HOLDS: Partial<Record<ParadeAnim, ParadeHeld>> = {
  parade_kazoo: one('kazoo'),
  parade_drum: one('stick', 'stick'),
  parade_throw: one('balloon'),
  parade_pompom: one('pompom', 'pompom'),
  parade_megaphone: one('megaphone'),
  parade_score: PADDLES[8],
  parade_flag: one('flag'),
};

export const paradeHeld = (h: Held | null | undefined): ParadeHeld | null => (h && 'parade' in h ? (h as ParadeHeld) : null);

export const performing = (a: Animator) => isParade(a.cur.clip.name) || (!!a.layer && isParade(a.layer.clip.clip.name));

export function heldInParade(a: Animator): ParadeHeld | null {
  const L = a.layer;
  if (L && L.w > 0.5) {
    const c = L.clip.clip, h = HOLDS[c.name as ParadeAnim];
    if (h) return c.name === 'parade_throw' && L.at * L.rate >= THROW.release ? null : h.parade === 'paddle' ? PADDLES[scoreOf(a)] : h;
  }
  const n = a.cur.clip.name, h = HOLDS[n as ParadeAnim];
  if (!h) return null;
  if (h.parade === 'paddle') return PADDLES[scoreOf(a)];
  return n === 'parade_throw' && a.time >= THROW.release ? null : h;
}
