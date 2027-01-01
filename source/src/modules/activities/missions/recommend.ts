import type { XZ } from '../../../core/data.ts';
import { allows } from '../../../core/peaceful.ts';
import { missionAllowed, type Mission } from '../peaceful-missions/index.ts';
import { idAllowed } from '../peaceful-missions/saves.ts';

export interface Candidate {
  id: string; kind: string; at: XZ; dynamic: boolean; done: boolean; reward: number;
  tried: number;
  suggest?: number | false;
}
export interface Mood {
  here: XZ;
  hour: number;
  last?: string;
  driving?: 'car' | 'bike';
  called?: string;
  passed?: ReadonlySet<string>;
  seen?: ReadonlySet<string>;
}
export interface Pick<T> { pick: T; pitch: string;   step?: number; of?: number }

const d = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const isStory = (k: string) => /story|chapter|campaign/.test(k);
const isRace = (k: string) => /race|rally|sprint|drift/.test(k);
const SKIP = new Set(['intro', 'discovery']);
const ON_FOOT = new Set(['dash', 'tour', 'photo']);
const WHEELED = /stunt|car_|taxi|drift|paramedic|fire|furniture|escort/;

 
const CHASES = /pursuit|bounty|fight|brawl|takedown|getaway/;

const SAMPLER: ((k: string) => boolean)[] = [
  isStory,
  (k) => k === 'delivery',
  (k) => k === 'bike_race',
  (k) => k === 'taxi',
  (k) => !BASE.has(k) && !isStory(k),
  (k) => k === 'street_race' || k === 'dash',
  (k) => k === 'tour' || k === 'photo',
];
const BASE = new Set(['delivery', 'taxi', 'dash', 'bike_race', 'street_race', 'tour', 'photo', 'collectibles']);

const PITCH: Record<string, string> = {
  delivery: 'Run a hot meal across campus and earn tips.',
  taxi: 'Drive your own car for Cabby and chase five-star rides.',
  dash: 'You overslept. Sprint to class before it starts.',
  bike_race: 'Borrow a bike and race through the checkpoints.',
  street_race: 'Take a sports car out and chase down the lead.',
  tour: 'Take an easy stroll past the sights. No clock.',
  photo: 'Line up a few postcard shots.',
  collectibles: 'Track down hidden keepsakes nearby.',
};
const CALM: Record<string, string> = { taxi: 'Drive your own car for Cabby and earn five-star rides.', street_race: 'Take a sports car out and race for the lead.' };
export function pitchFor(kind: string, description: string) {
  if (!allows('mission') && CALM[kind]) return CALM[kind];
  if (PITCH[kind]) return PITCH[kind];
  let out = '';
  const body = description.replace(/^[^.]{3,40}, chapter \d+\. /, '');
  for (const s of body.match(/.*?[.!?]+(?=\s|$)/g) ?? [body]) {
    if (out && out.length + s.length > 150) break;
    out += s;
    if (out.length > 60) break;
  }
  return out.trim();
}

export const walkable = (m: Mood) => (m.driving === 'car' ? 900 : m.driving === 'bike' ? 500 : 200);

type Recommender = <T extends Candidate>(all: readonly T[], m: Mood, describe?: (c: T) => string) => Pick<T> | null;
let lean: (<T extends Candidate>(plain: Recommender, all: readonly T[], m: Mood, describe?: (c: T) => string) => Pick<T> | null) | undefined;
export function leanRecommend(f: typeof lean) { lean = f; }
export function recommend<T extends Candidate>(all: readonly T[], m: Mood, describe: (c: T) => string = () => ''): Pick<T> | null {
  if (allows('mission')) return lean ? lean(plainRecommend, all, m, describe) : plainRecommend(all, m, describe);
  const ok = (c: T) => idAllowed(c.id) && missionAllowed((c as { a?: Mission }).a ?? { id: c.id, kind: c.kind, description: describe(c) });
  const open = all.filter(ok), got = lean ? lean(plainRecommend, open, m, describe) : plainRecommend(open, m, describe);
  return got && ok(got.pick) ? got : plainRecommend(open, m, describe);
}
export function plainRecommend<T extends Candidate>(all: readonly T[], m: Mood, describe: (c: T) => string = () => ''): Pick<T> | null {
  const seen = new Set([...(m.seen ?? []), ...all.filter((c) => c.tried > 0).map((c) => c.kind)].filter((k) => !SKIP.has(k)));
  const tried = (test: (k: string) => boolean) => [...seen].some(test);
  const calm = all.filter((c) => !CHASES.test(c.kind) || typeof c.suggest === 'number');
  const open = calm.filter((c) => !SKIP.has(c.kind) && c.suggest !== false && !m.passed?.has(c.id));
  const near = (l: T[]) => [...l].sort((a, b) => Number(b.dynamic) - Number(a.dynamic) || d(a.at, m.here) - d(b.at, m.here))[0];
  const out = (c: T, step?: number, of?: number): Pick<T> => ({ pick: c, pitch: pitchFor(c.kind, describe(c)), step, of });

  const possible = (g: (k: string) => boolean) => calm.some((c) => !SKIP.has(c.kind) && c.suggest !== false && !c.done && g(c.kind));
  const groups = SAMPLER.filter((g) => tried(g) || possible(g));
  const done = groups.filter(tried).length;
  const called = m.called && calm.find((c) => c.id === m.called && !c.done && !SKIP.has(c.kind) && c.suggest !== false);
  if (called) return done < groups.length && seen.size < 8 ? out(called, done + 1, groups.length) : out(called);
  if (done < groups.length && seen.size < 8) {
    for (const g of groups) {
      if (tried(g)) continue;
      const c = near(open.filter((q) => g(q.kind) && !q.done));
      if (c) return out(c, done + 1, groups.length);
    }
  }

  let best: T | undefined, top = -Infinity;
  for (const c of open) {
    if (c.done && !c.dynamic && isStory(c.kind)) continue;
    const far = c.dynamic ? 0 : d(c.at, m.here);
    let s = (typeof c.suggest === 'number' ? c.suggest : 0) + Math.min(c.reward, 300) / 30;
    if (!c.tried) s += 14; else if (!c.done) s += 9; else if (!c.dynamic) s -= 12;
    if (isStory(c.kind) && !c.done) s += 20;
    if (c.kind === m.last) s -= 16;
    s -= Math.min(10, far / 150);
    if (m.driving === 'car') s += (WHEELED.test(c.kind) || isRace(c.kind)) && c.kind !== 'bike_race' ? 10 : ON_FOOT.has(c.kind) ? -8 : 0;
    if (m.driving === 'bike' && (c.kind === 'bike_race' || c.kind === 'delivery')) s += 8;
    const night = m.hour >= 21 || m.hour < 6;
    if (night && (c.kind === 'tour' || c.kind === 'photo')) s -= 8;
    if (c.kind === 'collectibles') s -= 6;
    if (s > top) { top = s; best = c; }
  }
  return best ? out(best) : null;
}
