
export type Trait = 'legs' | 'clock' | 'car' | 'roam' | 'route' | 'service' | 'care';

export type TalentId = 'lungs' | 'early' | 'clutch' | 'engine' | 'style' | 'trail' | 'charm' | 'clean' | 'roll' | 'study';

export interface Talent {
  id: TalentId;
  name: string;
  needs?: Trait;
  power: readonly [number, number];
  about(v: number, rank: number): string;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
export const MAX_RANK = 2;
export const ROLL_CAP = 4;
export const CLUTCH_BELOW = 5;
export const FORGIVE = [0.35, 0.6];
export const RESPEC = 200;
export const headStart = (secs: number, share: number) => Math.min(Math.round(share * 150), Math.max(2, Math.round(secs * share)));

export const TALENTS: readonly Talent[] = [
  { id: 'lungs', name: 'Iron lungs', needs: 'legs', power: [0.4, 0.7], about: (v) => `Sprinting and pedalling in activities cost ${pct(v)} less stamina` },
  { id: 'early', name: 'Early bird', needs: 'clock', power: [0.12, 0.22], about: (v) => `${pct(v)} more time, up to ${headStart(1e4, v)} s, on each timed leg of a job, dash or errand` },
  { id: 'clutch', name: 'Clutch', needs: 'clock', power: [12, 20], about: (v) => `Once a run, ${v} extra seconds when the clock is about to run out` },
  { id: 'engine', name: 'Pit crew', needs: 'car', power: [0.15, 0.3], about: (v) => `Cars in races, fares and shifts pull ${pct(v)} harder and grip better` },
  { id: 'style', name: 'Show-off', needs: 'roam', power: [0.25, 0.45], about: (v) => `Vaults, hops, drifts and near misses in activities earn up to ${pct(v)} extra pay` },
  { id: 'trail', name: 'Treasure trail', needs: 'route', power: [0.2, 0.35], about: (v) => `Bonus gems line your route in jobs and outings, worth up to ${pct(v)} extra pay` },
  { id: 'charm', name: 'Smooth talker', needs: 'service', power: [0.15, 0.3], about: (v, r) => `Customers and riders wait ${pct(v)} longer and forgive ${pct(FORGIVE[r - 1])} of every knock` },
  { id: 'clean', name: 'Clean run', needs: 'care', power: [0.15, 0.3], about: (v) => `${pct(v)} extra pay for finishing a drive or timed job without a crash or fall` },
  { id: 'roll', name: 'On a roll', power: [0.05, 0.08], about: (v) => `Each win in a row adds ${pct(v)} pay, up to ${pct(v * ROLL_CAP)}. Failing ends it` },
  { id: 'study', name: 'Fast learner', power: [0.2, 0.35], about: (v) => `${pct(v)} more reputation from every activity` },
];
export const talent = (id: TalentId) => TALENTS.find((t) => t.id === id)!;
export const powerOf = (t: Talent, rank: number) => (rank > 0 ? t.power[Math.min(rank, MAX_RANK) - 1] : 0);
export const titleOf = (t: Talent, rank: number) => (rank > 1 ? `${t.name} II` : t.name);
export const describe = (t: Talent, rank: number) => t.about(powerOf(t, rank), rank);

const TRAITS: Record<string, Trait[]> = {
  delivery: ['legs', 'clock', 'roam', 'route', 'service', 'care'],
  taxi: ['clock', 'car', 'roam', 'route', 'service', 'care'],
  dash: ['legs', 'clock', 'roam', 'route', 'care'],
  street_race: ['car', 'roam', 'care'],
  bike_race: ['legs', 'roam', 'care'],
  stoplight_challenge: ['car', 'roam', 'care'],
  tour: ['legs', 'route'],
  photo: ['legs'],
  collectibles: ['legs'],
  errand_parcel: ['legs', 'clock', 'roam', 'route', 'care'],
  errand_drink: ['legs', 'clock'],
  errand_books: ['legs', 'clock', 'roam'],
  riddle_quest: ['legs', 'clock'],
  orienteering_challenge: ['legs', 'clock', 'roam'],
  tour_guide: ['legs'],
  treasure_quest: ['legs'],
  lantern_event: ['legs'],
  paramedic: ['clock', 'car', 'route', 'care'],
  pursuit: ['clock', 'car', 'roam', 'care'],
  firefighter: ['clock', 'car', 'roam', 'route', 'care'],
  furniture_delivery: ['clock', 'route', 'care'],
  car_errand: ['car', 'route', 'care'],
  stunt_challenge: ['clock', 'car'],
  bike_time_trial: ['legs', 'clock', 'roam', 'care'],
  bike_share: ['legs', 'roam'],
  scenic_tour: ['route'],
  story: ['legs', 'car'],
};

export function traitsOf(kind: string, id = ''): readonly Trait[] {
  if (Object.hasOwn(TRAITS, kind)) return TRAITS[kind];
  return id.startsWith('encounters-') ? ['legs'] : [];
}
export const counts = (kind: string) => kind !== 'intro' && kind !== 'discovery';
export const applies = (t: Talent, kind: string, id = '') => counts(kind) && (!t.needs || traitsOf(kind, id).includes(t.needs));

export interface Store { num(k: string): number; set(k: string, v: number): void }
const key = (id: TalentId) => `talent.${id}`;

export class Talents {
  private s: Store;
  constructor(s: Store) { this.s = s; }
  rank(id: TalentId) { return Math.max(0, Math.min(MAX_RANK, Math.floor(this.s.num(key(id))))); }
  power(id: TalentId) { return powerOf(talent(id), this.rank(id)); }
  get held() { return TALENTS.filter((t) => this.rank(t.id) > 0); }
  get spent() { return TALENTS.reduce((n, t) => n + this.rank(t.id), 0); }
  left(level: number) { return Math.max(0, Math.min(level - 1, TALENTS.length * MAX_RANK) - this.spent); }
  take(id: TalentId, level: number) {
    const r = this.rank(id);
    if (r >= MAX_RANK || !this.left(level)) return false;
    this.s.set(key(id), r + 1);
    return true;
  }
  clear() { for (const t of TALENTS) if (this.rank(t.id)) this.s.set(key(t.id), 0); }
}

export interface Taste {
  last?: string;
  next?: string;
  played: ReadonlyMap<string, number>;
  world: ReadonlySet<string>;
}

function hash(n: number, s: string) {
  let h = (n + 1) * 2654435761;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export function draft(t: Talents, taste: Taste): Talent[] {
  const n = t.spent, useful = (k: Talent) => !k.needs || [...taste.world].some((w) => applies(k, w));
  const open = TALENTS.filter((k) => t.rank(k.id) < MAX_RANK && useful(k));
  const history = (k: Talent) => { let v = 0; for (const [w, c] of taste.played) if (applies(k, w)) v += Math.min(c, 4); return Math.min(v, 8) / 4; };
  const fits = (k: Talent, kind?: string) => !!kind && !!k.needs && applies(k, kind);
  const base = (k: Talent) => hash(n, k.id) * 2 + history(k) * 0.6 - (t.rank(k.id) ? (n < 3 ? 6 : 0.4) : 0);
  const out: Talent[] = [];
  const pick = (score: (k: Talent) => number) => {
    let best: Talent | undefined, top = -Infinity;
    for (const k of open) {
      if (out.includes(k)) continue;
      const s = base(k) + score(k) - (out.some((o) => o.needs === k.needs) ? 3 : 0);
      if (s > top) { top = s; best = k; }
    }
    if (best) out.push(best);
  };
  pick((k) => (fits(k, taste.last) ? 6 : k.needs ? 1 : 0));
  pick((k) => (fits(k, taste.next) ? 4 : 0) + (fits(k, taste.last) ? 2 : 0) + (k.needs ? 1 : 0));
  pick((k) => (k.needs ? 0 : 2.5));
  return out;
}

export function purse(worth: number, share: number, pieces: number) {
  const most = Math.max(pieces, Math.round(Math.max(60, worth) * share));
  return { each: Math.max(1, Math.round(most / pieces)), most };
}

export class ClockWatch {
  private seen = 0;
  top = 0;
  look(now: number | undefined) {
    const t = now ?? 0, more = t - this.seen;
    this.seen = t;
    if (t > this.top) this.top = t;
    return more >= 10 ? more : 0;
  }
  note(now: number) { this.seen = now; }
}
