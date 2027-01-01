import { allows, peaceful } from '../../../core/peaceful.ts';
import { aboutRider } from '../cabby-core/gender.ts';
import type { RiderMood, RideOffer } from '../cabby-core/api.ts';
import type { RiderCast, RiderLines } from '../cabby-core/parts.ts';
import { sayable } from './words.ts';

export { roughOf, sayable } from './words.ts';

const FRIENDLY: ReadonlySet<string> = new Set<RiderMood>(['regular', 'hurry', 'gentle', 'errand', 'thrill', 'vip', 'star']);
const STORIES = new Set(['mystery-box', 'goose-chase', 'improv-troupe', 'squirrel-feud', 'group-doc']);

const HELLO = ['Hi! Thanks for coming.', 'Hey there. Ready when you are.', 'Good to see you. Let’s go!'];
const HAIL = ['Over here!', 'Hi! That’s me!', 'Hello, driver!'];
const CHAT = ['Nice day for a drive.', 'I like this part of town.', 'This is a pleasant ride.'];
const TEXT = ['here whenever you are', 'see you soon'];
const BYE: [string, string, string] = ['That was great. Thank you!', 'Thanks for the ride!', 'Made it. Have a good one.'];
const REVIEW: [string, string, string] = ['Lovely ride.', 'Good ride.', 'Got there.'];
const FAVOR = { ask: 'Could we stop for a coffee on the way?', thanks: 'Perfect. Thank you!' };

const at = <T>(l: readonly T[], i: number) => l[Math.abs(i) % l.length];
const sum = (t: string) => { let n = 0; for (let i = 0; i < t.length; i++) n += t.charCodeAt(i); return n; };

const places = new Set<string>();
export function knowPlaces(...names: (string | undefined)[]) {
  if (!peaceful()) return;
  if (places.size > 60) places.clear();
  for (const n of names) if (n && !sayable(n)) places.add(n);
}
export function allowed(text: string | null | undefined) {
  if (!text || sayable(text)) return true;
  let t = text;
  for (const n of places) t = t.split(n).join(' ');
  return sayable(t);
}
export const calm = (text: string, other = '') => (allowed(text) ? text : other);
export const friendly = (text: string) => calm(text, at(CHAT, sum(text ?? '')));
export const calmLines = (l: readonly string[], other: readonly string[] = []) => {
  const out = l.filter(allowed);
  return out.length || !l.length ? out : [...other];
};
export const kept = (l: string[], other: readonly string[] = CHAT) => (l.every(allowed) ? l : calmLines(l, other));

export const calmMood = (m: RiderMood): RiderMood => (!peaceful() || FRIENDLY.has(m) ? m : 'regular');
export const calmMoods = <T extends string>(l: readonly T[]): T[] => (peaceful() ? l.filter((m) => FRIENDLY.has(m)) : [...l]);

export function calmStory(s: unknown): boolean {
  if (!peaceful() || !s || typeof s !== 'object') return true;
  const id = (s as { id?: unknown }).id;
  if (typeof id === 'string' && (STORIES.has(id) || !sayable(id.replace(/[-_]/g, ' ')))) return false;
  return allSayable(s, 0);
}

const SKIP = new Set(['id', 'look', 'crew', 'looks', 'fits', 'at', 'leaving', 'mood', 'when', 'seed', 'from', 'to', 'gender', 'role', 'voice', 'pronouns', 'only']);
function allSayable(o: unknown, depth: number): boolean {
  if (typeof o === 'string') return allowed(o);
  if (!o || typeof o !== 'object' || depth > 4) return true;
  if (Array.isArray(o)) return o.every((v) => allSayable(v, depth + 1));
  for (const k in o) if (!SKIP.has(k) && !allSayable((o as Record<string, unknown>)[k], depth + 1)) return false;
  return true;
}

const pools = new WeakMap<readonly unknown[], unknown[]>();
export function calmPool<T>(pool: readonly T[]): readonly T[] {
  if (!peaceful()) return pool;
  let l = pools.get(pool) as T[] | undefined;
  if (!l) pools.set(pool, (l = pool.filter(calmStory)));
  return l;
}

const trio = (t: readonly string[], other: readonly string[]) => [0, 1, 2].map((i) => calm(t[i] ?? other[i], other[i])) as [string, string, string];

export function calmCast(c: RiderCast): RiderCast {
  if (!peaceful()) return c;
  const l = c.lines, lines = { ...l } as RiderLines;
  for (const k of Object.keys(l) as (keyof RiderLines)[]) {
    const v = l[k];
    if (Array.isArray(v)) (lines as unknown as Record<string, string[]>)[k] = calmLines(v);
  }
  lines.text = calmLines(l.text ?? [], TEXT);
  lines.chat = calmLines(l.chat ?? [], CHAT);
  lines.hail = calm(l.hail, at(HAIL, c.rider.seed));
  lines.hello = calm(l.hello, at(HELLO, c.rider.seed));
  lines.bye = trio(l.bye ?? BYE, BYE);
  lines.review = trio(l.review ?? REVIEW, REVIEW);
  if (l.favor) lines.favor = calmStory(l.favor) ? l.favor : { ...FAVOR };
  const r = c.rider;
  return { ...c, lines, rider: { ...r, mood: calmMood(r.mood), tag: calm(r.tag, 'Easygoing'), hint: calm(r.hint ?? '', aboutRider('Easygoing rider. Just get {him} there', r)), ...(r.note ? { note: calm(r.note) } : {}) } };
}

export const calmOffer = (o: RideOffer) => !peaceful() || (knowPlaces(o.pickup.name, o.dropoff.name, o.via?.stop.name), true) && (FRIENDLY.has(o.rider.mood) && sayable(o.id?.replace(/[-_:.]/g, ' ')) && calmStory({ tag: o.rider.tag, hint: o.rider.hint, note: o.rider.note, ask: o.via?.ask, thanks: o.via?.thanks }));

export const calmStop = (p: { id: string; note?: string; name?: string }) => !peaceful() || (sayable(p.note) && ((p.note !== 'Up next' && !p.id.startsWith('next:')) || (sayable(p.name) && sayable(p.id.replace(/[-_:.]+/g, ' ')))) && !/^(getaway|heist|chase|steal|theft|fight|crime)[:-]/i.test(p.id));
export function missionAllowed(ctx: { services: { activities?: unknown } }, m: string | { id: string; kind?: string; name?: string; description?: string }) {
  if (!peaceful()) return true;
  const a = ctx.services.activities as { allowed?(m: unknown): boolean } | undefined;
  if (typeof a?.allowed !== 'function') return true;
  try { return a.allowed(m) !== false; } catch { return true; }
}
export const calmRefusal = (why: string) => calm(why, 'Not available right now. Try again soon.');
export const offerTries = () => (peaceful() ? 5 : 1);
export const calmTrip = (ctx: Parameters<typeof missionAllowed>[0], p: { id: string; note?: string; name?: string }) =>
  calmStop(p) && (!p.id.startsWith('next:') || missionAllowed(ctx, p.id.slice(5)));
export const calmWaypoint = (name: string) => (/police (station|department|dept)/i.test(name) ? name : calm(name, 'Your waypoint'));

export const chased = (level: number | undefined) => allows('police') && (level ?? 0) > 0;
export const policeMatters = () => allows('police');
export const ridersMayBeHurt = () => allows('harm') || allows('fight');
export const mayBeStolen = () => allows('theft');
