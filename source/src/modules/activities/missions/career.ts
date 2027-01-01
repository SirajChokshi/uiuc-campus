import type { Medal, Reputation } from '../api.ts';

export interface Ledger { num(k: string): number; set(k: string, v: number): void }

export const MEDALS: readonly Medal[] = ['bronze', 'silver', 'gold'];
export const MEDAL_COLOR: Record<Medal, string> = { bronze: '#d58a54', silver: '#c9d3df', gold: '#f7bb45' };
export const medalName = (m: Medal) => `${m[0].toUpperCase()}${m.slice(1)}`;
export const isMedal = (m: unknown): m is Medal => MEDALS.includes(m as Medal);

export const SILVER = 0.5, GOLD = 0.8;
export const medalFor = (score: number): Medal => (score >= GOLD ? 'gold' : score >= SILVER ? 'silver' : 'bronze');

interface Rank { title: string; at: number; unlocks?: string }
export const RANKS: readonly Rank[] = [
  { title: 'New on campus', at: 0 },
  { title: 'Finding your feet', at: 80 },
  { title: 'Familiar face', at: 300, unlocks: 'Catering orders and premium fares' },
  { title: 'Regular', at: 600, unlocks: 'Dinner crawls and star passengers' },
  { title: 'Local favorite', at: 1000, unlocks: 'Bigger tips on hot streaks' },
  { title: 'Campus insider', at: 1500, unlocks: '15% off courier gear' },
  { title: 'Go-to person', at: 2200, unlocks: 'Gold-trim courier pack' },
  { title: 'Big name on campus', at: 3100 },
  { title: 'Hall of famer', at: 4200 },
  { title: 'Campus legend', at: 5600 },
];
export const PREMIUM_LEVEL = 3, PRO_LEVEL = 4, STREAK_LEVEL = 5, DISCOUNT_LEVEL = 6, TRIM_LEVEL = 7;

export function standing(points: number): Reputation {
  let i = 0;
  while (i < RANKS.length - 1 && points >= RANKS[i + 1].at) i++;
  const next = RANKS[i + 1];
  return { level: i + 1, title: RANKS[i].title, points, from: RANKS[i].at, next: next?.at, payBonus: i * 0.03 };
}
export const rankPrize = (level: number) => 20 * level;

export interface Outcome {
  kind: string;
  slot: string;
  pay: number;
  first: boolean;
  newKind: boolean;
  medal?: Medal;
  repeatable?: boolean;
}
const MEDAL_POINTS: Record<Medal, number> = { bronze: 5, silver: 15, gold: 30 };

export function pointsFor(o: Outcome) {
  if (o.kind === 'intro') return 40;
  const base = Math.round(Math.min(120, Math.max(15, 12 + o.pay * 0.3)) * (o.first || o.repeatable || REPEATABLE.has(o.kind) ? 1 : 0.6));
  return base + (o.newKind ? 25 : 0) + (o.medal ? MEDAL_POINTS[o.medal] : 0);
}
const REPEATABLE = new Set(['delivery', 'taxi', 'dash']);
export const KEEPSAKE_POINTS = 8, DISCOVERY_POINTS = 5;

export interface Gain { points: number; before: Reputation; after: Reputation; improved: boolean }

export class Career {
  private l: Ledger;
  constructor(l: Ledger) { this.l = l; }
  get standing() { return standing(this.l.num('rep')); }
  medal(slot: string): Medal | undefined { return MEDALS[this.l.num(`medal.${slot}`) - 1]; }
  tried(kind: string) { return this.l.num(`tried.${kind}`) > 0; }

  owns = (id: string) => this.l.num(`gear.${id}`) > 0;
  keep(id: string) { this.l.set(`gear.${id}`, 1); }

  add(points: number, improved = false): Gain {
    const before = this.standing, n = Math.max(0, Math.round(points) || 0);
    if (n) this.l.set('rep', before.points + n);
    return { points: n, before, after: this.standing, improved };
  }

  record(o: Omit<Outcome, 'newKind'> & { fixed?: number }): Gain {
    const newKind = o.kind !== 'intro' && !this.tried(o.kind);
    this.l.set(`tried.${o.kind}`, this.l.num(`tried.${o.kind}`) + 1);
    let improved = false;
    if (o.medal) {
      const k = `medal.${o.slot}`, r = MEDALS.indexOf(o.medal) + 1;
      if ((improved = r > this.l.num(k))) this.l.set(k, r);
    }
    return this.add(o.fixed ?? pointsFor({ ...o, newKind }), improved);
  }

  backfill(flags: Record<string, unknown>, kinds: { slot: string; kind: string }[]) {
    if (this.l.num('repInit')) return;
    this.l.set('repInit', 1);
    let t = 0;
    for (const [k, v] of Object.entries(flags)) {
      if (typeof v !== 'number' || v <= 0) continue;
      if (k.startsWith('activities.done.')) t += k === 'activities.done.intro' ? 40 : 40 + Math.min(v - 1, 10) * 25;
      else if (k.startsWith('activities.found.')) t += KEEPSAKE_POINTS;
      else if (k.startsWith('activities.seen.')) t += DISCOVERY_POINTS;
    }
    if (t) this.l.set('rep', Math.max(t, this.l.num('rep')));
    for (const { slot, kind } of kinds) { const n = this.l.num(`done.${slot}`) || Number(flags[`activities.done.${slot}`]) || 0; if (n && !this.tried(kind)) this.l.set(`tried.${kind}`, n); }
  }
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export function grade(v: number, silver: number, gold: number) {
  const k = (v - silver) / (gold - silver);
  return clamp01(SILVER + k * (GOLD - SILVER));
}

export interface RunFacts {
  given: number; left: number; elapsed: number;
  par?: number;
  slow?: number;
  ghostLeft?: number;
  photos?: number;
  onFoot?: boolean;
  note?: string;
}

export function noted(note: string): number | undefined {
  const m = /^(bronze|silver|gold)\b/i.exec(note);
  if (m) return ({ bronze: 0.2, silver: 0.65, gold: 1 } as Record<string, number>)[m[1].toLowerCase()];
  const place = /\bFinished (\d+)(?:st|nd|rd|th) of (\d+)/i.exec(note);
  if (place) { const k = Number(place[1]), n = Number(place[2]); return k <= 1 ? 1 : k === 2 && n > 2 ? 0.65 : 0.2; }
  if (/^Beat /.test(note) || /^Not a scratch/.test(note)) return 1;
  const shape = /\b(?:Condition|Cargo) (\d+)%/i.exec(note);
  if (shape) return grade(Number(shape[1]), 75, 92);
  return undefined;
}

export interface Gear { id: string; name: string; about: string; level: number; price: number }
export const GEAR: readonly Gear[] = [
  { id: 'liner', name: 'Thermal pack liner', about: 'Deliveries stay fresh 25% longer', level: 2, price: 350 },
  { id: 'notes', name: 'Borrowed lecture notes', about: '8 extra seconds when late for class', level: 3, price: 500 },
  { id: 'seats', name: 'Cushioned seats', about: 'Riders mind bumps 40% less', level: 4, price: 800 },
  { id: 'card', name: 'Loyalty punch cards', about: 'Tips are 20% bigger', level: 5, price: 1500 },
  { id: 'livery', name: 'Cabby Gold badge', about: 'A gold badge on your profile, and tips 10% bigger again', level: 7, price: 3000 },
];
export const gearPrice = (g: Gear, level: number) => (level >= DISCOUNT_LEVEL ? Math.round(g.price * 0.85) : g.price);
export const tipShare = (owns: (id: string) => boolean) => (owns('card') ? 1.2 : 1) + (owns('livery') ? 0.1 : 0);

export function scoreRun(f: RunFacts): number | undefined {
  if (f.onFoot) return undefined;
  if (f.ghostLeft !== undefined) return f.ghostLeft <= 0 ? 0.3 : f.ghostLeft >= 0.06 ? 1 : 0.65;
  if (f.photos !== undefined) return grade(f.photos, 0.6, 0.99);
  const told = f.note ? noted(f.note) : undefined;
  if (told !== undefined) return told;
  if (f.par && f.par > 0) return grade(f.elapsed, f.slow && f.slow > f.par ? f.slow : f.par * 1.4, f.par);
  if (f.given > 0) return grade(f.left / f.given, 0.18, 0.36);
  return undefined;
}

export class Legs {
  private spans: number[] = [];
  private top = 0;
  private writes = 0;
  private ignored = false;

  change(was: number | undefined, now: number | undefined, given: number) {
    if (this.ignored) return;
    if (++this.writes > 40) { this.ignored = true; return; }
    const top = this.top || given;
    if (was !== undefined && top > 0 && (now === undefined || now > was + 3)) this.spans.push(clamp01(was / top));
    if (now !== undefined) this.top = now > (was ?? 0) ? now : Math.max(top, now);
  }
  restart(now: number) { this.top = now; }
  spare(now: number | undefined, given: number) {
    if (this.ignored) return undefined;
    const all = now !== undefined && (this.top || given) > 0 ? [...this.spans, clamp01(now / (this.top || given))] : this.spans;
    return all.length ? all.reduce((a, b) => a + b, 0) / all.length : undefined;
  }
}
