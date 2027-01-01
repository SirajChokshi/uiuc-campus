import { allowedVariants, variantAllowed } from '../../peaceful-friendly/variants.ts';
import { clamp, shuffled, type Rng, type Route } from '../../packs/roadtrips/routes.ts';
import { FAULTS, PASS, Scorecard, type Fault } from '../../packs/roadtrips/rules.ts';
import { DILEMMA_IDS, DILEMMAS, MOODS, type DilemmaId, type Errand, type Mood, type MoodId, type Tale } from './cast.ts';

export const MEDALS = { silver: 96, gold: 112 };
export const PUNCTUAL = 12, DRAIN = 12;
export const EARLY = 8, EARLY_SPAN = 16;
export const SMOOTH = 6;

export interface Entry { text: string; n: number }

export class Sheet extends Scorecard {
  entries: Entry[] = [];
  credit = 0;
  tips = 0;
  private mood: Mood;
  private rested = new Map<string, number>();
  constructor(mood: Mood) { super(); this.mood = mood; }

  price(f: Fault) { return Math.max(1, Math.round(FAULTS[f].points * (this.mood.price[f] ?? 1))); }
  override mark(f: Fault, now: number, cost?: number) {
    const group = f === 'bump' ? 'crash' : f;
    if (now - (this.rested.get(group) ?? -99) < FAULTS[f].rest) return 0;
    this.rested.set(group, now);
    const n = cost ?? this.price(f);
    this.log.push(f);
    this.take(n, FAULTS[f].label);
    return n;
  }
  excuse(f: Fault, until: number) { this.rested.set(f, until - FAULTS[f].rest); }
  take(n: number, text: string) { this.points = Math.max(0, this.points - n); if (n) this.entries.push({ text, n: -n }); }
  give(n: number, text: string) { if (n > 0) { this.credit += n; this.entries.push({ text, n }); } }
  get total() { return this.points + this.credit; }
}

export interface Stakes { cost: number; credit: number; tip: number; lawful: number; time: number }

export function stakes(id: DilemmaId, m: Mood, deeds = 0): Stakes {
  const d = DILEMMAS[id];
  return { cost: Math.max(1, Math.round(d.cost * m.cost)), credit: Math.round(d.credit * m.gain * Math.max(0.6, 1 - 0.25 * deeds)), tip: d.tip, lawful: m.lawful, time: d.time };
}

export const affordable = (points: number, s: Stakes) => points - s.cost >= PASS;

export function settle(sheet: Sheet, id: DilemmaId, bent: boolean, s: Stakes): Stakes {
  const d = DILEMMAS[id];
  if (bent) {
    sheet.take(Math.min(s.cost, Math.max(0, sheet.points - PASS)), d.rule);
    sheet.give(s.credit, 'Good deed');
    sheet.tips += s.tip;
  } else sheet.give(s.lawful, 'By the book');
  return s;
}

export const punctuality = (left: number) => Math.round(left > 0 ? PUNCTUAL + EARLY * clamp(left / EARLY_SPAN) : PUNCTUAL * clamp(1 + left / DRAIN));

export const timeWorth = (margin: number, time: number) => punctuality(margin + time) - punctuality(margin);

export function parFor(r: Pick<Route, 'length' | 'turns' | 'controls' | 'at'>) { return 3 + parFrom(r, 0); }

export function parFrom(r: Pick<Route, 'length' | 'turns' | 'controls' | 'at'>, from: number) {
  let t = 0;
  for (let s = from; s < r.length; s += 10) t += Math.min(10, r.length - s) / Math.min(r.at(s).limit, 14);
  return t + r.turns.filter((k) => k.s >= from).length * 2 + r.controls.reduce((n, c) => n + (c.line < from ? 0 : c.kind === 'stop' ? 4 : 2), 0);
}

export class Stomach {
  value = 1;
  private jolt = 0;
  feel(dt: number, accel: number, load: number, speed: number) {
    const rough = accel < -6.5 || accel > 5.5 || (load > 0.75 && speed > 7);
    if (!rough) { this.jolt = Math.max(0, this.jolt - dt); return false; }
    this.value = clamp(this.value - dt * 0.16);
    if ((this.jolt += dt) < 0.35) return false;
    this.jolt = -3;
    return true;
  }
  knock(force: number) { this.value = clamp(this.value - force * 0.02); }
  get credit() { return Math.round(SMOOTH * this.value); }
}

export class Doze {
  asleep = false;
  private t = 14;
  tick(dt: number, may = true): 'nod' | 'wake' | '' {
    this.t -= dt;
    if (this.t > 0) return '';
    if (this.asleep) { this.wake(); return 'wake'; }
    if (!may) { this.t = 2; return ''; }
    this.asleep = true; this.t = 9;
    return 'nod';
  }
  wake() { const was = this.asleep; this.asleep = false; this.t = 16; return was; }
}
export const WAKES: ReadonlySet<Fault> = new Set<Fault>(['crash', 'bump', 'ped', 'route', 'horn', 'over']);

export interface Forced { mood?: MoodId; dilemmas?: DilemmaId[]; route?: number }

export function parseForced(text: string | null | undefined): Forced {
  const out: Forced = {};
  for (const w of (text ?? '').split(',').map((q) => q.trim()).filter(Boolean)) {
    const m = MOODS.find((q) => q.id === w), d = DILEMMA_IDS.find((q) => q === w && variantAllowed('roadtrips-exam', q)), r = /^route(\d+)$/.exec(w);
    if (m) out.mood = m.id; else if (d) (out.dilemmas ??= []).push(d); else if (r) out.route = Number(r[1]);
    else if (w === 'none') out.dilemmas = [];
  }
  return out;
}

export interface Day { mood: Mood; errand: Errand; order: { id: DilemmaId; tale: Tale }[]; count: number }

export function dayFor(n: number, rng: Rng, forced: Forced = {}, length = 700): Day {
  const k = Math.max(0, n), mood = MOODS.find((m) => m.id === forced.mood) ?? MOODS[k % MOODS.length];
  const errand = mood.errands[Math.floor(k / MOODS.length + (forced.mood ? Math.floor(rng() * 2) : 0)) % mood.errands.length];
  const liked = shuffled(allowedVariants('roadtrips-exam', mood.likes), rng), rest = shuffled(allowedVariants('roadtrips-exam', DILEMMA_IDS.filter((d) => !mood.likes.includes(d))), rng);
  const asked = forced.dilemmas && allowedVariants('roadtrips-exam', forced.dilemmas), kept = asked && (asked.length || !forced.dilemmas!.length) ? asked : undefined;
  const ids = kept ?? (liked.length ? [liked[0], ...shuffled([...liked.slice(1), ...rest], rng)] : rest);
  return { mood, errand, order: ids.map((id) => ({ id, tale: DILEMMAS[id].tales[Math.floor(rng() * DILEMMAS[id].tales.length)] })), count: kept ? kept.length : length > 620 ? 3 : 2 };
}
