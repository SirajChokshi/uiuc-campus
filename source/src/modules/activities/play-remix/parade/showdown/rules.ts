import type { Rng } from '../../../packs/jobs/roads.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import { MARSHAL, RIVALS, type PlaceKind } from '../api.ts';
import { PERKS } from '../fork/offers.ts';
import { FAILED } from '../rules.ts';

export const VARIANTS = ['duel', 'sprint', 'siege'] as const;
export type Variant = (typeof VARIANTS)[number];
export const JUDGE = 'Head judge';

const LIKES: Record<Variant, PlaceKind[]> = {
  duel: ['arts', 'quad', 'class', 'library', 'greek'],
  sprint: ['sports', 'street', 'shops', 'quad', 'engineering'],
  siege: ['dorm', 'food', 'greek', 'engineering', 'library', 'class'],
};
const TITLES: Record<Variant, Partial<Record<PlaceKind, string>> & { any: string }> = {
  duel: { any: 'The great float-off', arts: 'Duel of the floats', library: 'Loudest float wins', greek: 'Battle of the floats', quad: 'Showdown on the grass' },
  sprint: { any: 'Showstopper sprint', sports: 'Championship sprint', engineering: 'Confetti speed trial', shops: 'Main street sprint' },
  siege: { any: 'Siege of the judges', dorm: 'Quiet hours siege', food: 'Food fight siege', library: 'Defend the judges, quietly' },
};
export const titleFor = (v: Variant, kind: PlaceKind) => TITLES[v][kind] ?? TITLES[v].any;

export function pickVariant(kind: PlaceKind, rng: Rng, forced?: string, last?: string): Variant {
  const asked = VARIANTS.find((v) => v === forced);
  if (asked) return asked;
  const pool = VARIANTS.filter((v) => v !== last), w = pool.map((v) => (LIKES[v].includes(kind) ? 2.5 : 1));
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) if ((r -= w[i]) < 0) return pool[i];
  return pool[pool.length - 1];
}


export interface Past { id: string; score: number }
export interface Shape { hp: number; pranked: boolean; bare: boolean; out: boolean }
export interface Form {
    start: number;
    condition: number;
    nerve: number;
    edge: number;
    ease: number;
  note: string;
  lines: [string, string][];
}

export function condition(floats: readonly Shape[], field: number) {
  const n = Math.max(field, floats.length, 1);
  return clamp(floats.reduce((a, f) => a + (f.out ? 0 : clamp(f.hp - (f.pranked ? 0.15 : 0) - (f.bare ? 0.15 : 0))), 0) / n);
}

function lean(good: boolean, bad: boolean, past: readonly Past[]) {
  if (good !== bad) return good ? 1 : -1;
  if (!good) return 0;
  if (!past.length) return 0;
  return clamp((past.filter((q) => q.score >= FAILED).length / past.length) * 2 - 1, -1, 1);
}

export const BASE = 0.2;

export function form(standing: number, cond: number, tags: ReadonlySet<string>, past: readonly Past[] = []): Form {
  const st = clamp(standing, -1, 1), rivals = past.filter((q) => /rival/.test(q.id));
  const nerve = lean(tags.has('pranks-foiled'), tags.has('pranks-landed'), past.filter((q) => !/rival/.test(q.id)));
  const edge = lean(tags.has('rival-beaten'), tags.has('rival-ahead'), rivals);
  const why: { d: number; note: string; line: [string, string] }[] = [];
  const add = (d: number, note: string, who: string, text: string) => why.push({ d, note, line: [who, text] });

  const looks = clamp((cond - 0.75) * 0.14, -0.08, 0.035);
  if (cond >= 0.85) add(looks, 'Gleaming floats', JUDGE, 'Not a scratch on those floats. Promising!');
  else if (cond < 0.55) add(looks, 'Battered floats', JUDGE, 'Is that a float or a cry for help? Points off.');
  else add(looks, '', JUDGE, '');
  const lead = st * 0.05 + edge * 0.03;
  if (edge > 0.2 || (edge >= 0 && st > 0.25)) add(lead, 'Rivals on the ropes', RIVALS.short, 'You beat us once. We’ve been practising. Mostly sulking.');
  else if (edge < -0.2 || (edge <= 0 && st < -0.25)) add(lead, 'Rivals are favourites', RIVALS.short, 'Oh, you made it! We already measured the trophy shelf.');
  else add(lead, '', JUDGE, '');
  if (nerve > 0.2) add(nerve * 0.04, 'Pranksters rattled', RIVALS.short, 'It’s the driver who foiled us! Everyone act natural.');
  else if (nerve < -0.2) add(nerve * 0.04, 'Pranksters are cocky', RIVALS.short, 'Loved our pranks? We saved the big one for the judges.');
  else add(nerve * 0.04, '', JUDGE, '');

  let perk = 0, ease = 1 + nerve * 0.06 + edge * 0.06;
  for (const t of tags) {
    const p = PERKS[t];
    if (!p) continue;
    perk += p.bonus * 0.5; ease += p.ease * 0.5;
    add(0, p.text, MARSHAL, p.line);
  }
  if (tags.has('float-saved')) { perk += 0.02; add(0, 'Rescued float aboard', MARSHAL, 'Even the float you rescued made it to the judges!'); }
  const sum = why.reduce((a, w) => a + w.d, 0) + Math.min(0.04, perk);
  const told = why.filter((w) => w.note).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  return {
    start: clamp(BASE + sum, 0.13, 0.28), condition: cond, nerve, edge: clamp(edge * 0.6 + st * 0.6, -1, 1),
    ease: clamp(ease, 0.88, 1.2), note: told[0]?.note ?? '', lines: told.slice(0, 2).map((w) => w.line),
  };
}


export type Feat = 'volley' | 'hype' | 'raid';
export const WORTH: Record<Feat, number> = { volley: 0.32, hype: 0.23, raid: 0.27 };
export const STING = 0.45;

export class Favour {
  value: number; start: number; lost = 0;
  earned: Record<Feat, number> = { volley: 0, hype: 0, raid: 0 };
  constructor(start: number) { this.start = this.value = start; }
  gain(k: Feat, d: number) { this.earned[k] += d; this.value += d; }
  close(w: number, got: number) { const miss = 1 - clamp(got); this.lost += w * miss; this.value = Math.max(-0.1, this.value - w * STING * miss); }
  redeem(most: number) { const d = Math.min(most, this.lost); this.lost -= d; return d; }
  get shown() { return clamp(this.value); }
  score(damage: number) { return clamp(this.value - Math.min(0.08, damage * 0.1)); }
}

export function verdict(score: number, f: Form, good: string, poor: string): { title: string; say: [string, string] } {
  if (score < 0.35) return { title: 'The kazoos steal the show', say: [RIVALS.short, poor] };
  if (score < 0.55) return { title: 'The judges are split', say: [JUDGE, 'A respectable effort. The kazoos had more… kazoo.'] };
  if (f.start < BASE - 0.04 && score >= 0.7) return { title: 'Comeback of the year!', say: [JUDGE, 'From underdogs to champions! I need a moment. And a kazoo.'] };
  if (score < 0.8) return { title: 'The judges pick us!', say: [MARSHAL, 'We won them over! Somebody get that judge a foam finger.'] };
  return { title: 'Unanimous! The judges adore us', say: [JUDGE, good] };
}

export const card = (v: number) => (clamp(v) * 10).toFixed(1);


export interface Heat { fuse: number; hits: number; raiders: number; tough: number; damage: number }
export function heat(hard: number, f: Form): Heat {
  return {
    fuse: mix(1.15, 0.85, hard) * f.ease,
    hits: (hard > 0.55 ? 1 : 0) + (f.edge < -0.5 ? 1 : 0),
    raiders: clamp(3 + (hard > 0.5 ? 1 : 0) + (f.nerve < -0.5 ? 1 : 0) - (f.nerve > 0.5 && hard > 0.5 ? 1 : 0), 3, 4),
    tough: 2 + (hard > 0.6 || f.nerve < -0.5 ? 1 : 0),
    damage: 0.55,
  };
}
