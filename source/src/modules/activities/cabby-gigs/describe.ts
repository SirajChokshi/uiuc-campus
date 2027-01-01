import type { XZ } from '../../../core/data.ts';
import type { VehicleKind } from '../../vehicles/api.ts';
import { isGender, nameGender } from '../../characters/api.ts';
import type { ActivityInfo } from '../api.ts';
import type { Gig, GigCategory, GigNeed } from '../cabby-core/api.ts';
import { GIGS_COLOR, type GigFacts } from '../cabby-core/parts.ts';
import { dist } from '../graph.ts';
import { packKinds } from '../packs.ts';
import type { Activity } from '../plan.ts';
import { tradeOf, type Trade } from './kinds.ts';
import { brief, FALLBACK_CLIENT, type Places } from './places.ts';
import { NO_SAMPLE, type Sample } from './sample.ts';

export type Listed = ActivityInfo & Partial<Pick<Activity, 'plan' | 'timed' | 'themed' | 'pack' | 'available'>>;

const RIDES: Record<string, string> = {
  ambulance: 'Ambulance', firetruck: 'Fire truck', police: 'Patrol car', pickup: 'Pickup truck', van: 'Van', truck: 'Truck', bus: 'Bus',
  bike: 'Bike', scooter: 'Scooter', sedan: 'Car', hatchback: 'Car', suv: 'SUV', sports: 'Car', taxi: 'Car',
};
const ALL_RIDES = Object.keys(RIDES) as VehicleKind[];
const light = (k: string | undefined) => k === 'bike' || k === 'scooter';

const NEARBY = 250;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const fitsOf = (kind: string) => {
  const f = packKinds.get(kind)?.fits;
  return (k: string) => { try { return f ? !!f(k as VehicleKind) : true; } catch { return true; } };
};
const footOnly = new Map<string, boolean>();
function onFoot(kind: string) {
  let v = footOnly.get(kind);
  if (v === undefined) {
    const fits = fitsOf(kind);
    footOnly.set(kind, (v = !!packKinds.get(kind)?.fits && !ALL_RIDES.some(fits)));
  }
  return v;
}

const GOAL = /\s*For gold:\s*(.+?)(?:\.(?=\s|$)|$)/i;
const EARNS = /(?:^|(?<=[.!?]\s))([^.!?]{3,80}?)\s+(?:earns?|wins?|gets?)\s+(?:you\s+)?gold(?: medal)?\.(?=\s|$)\s*/i;
const LADDER = /\s*Bronze ([\d,]+), silver ([\d,]+), gold ([\d,]+)\.?/i;
const RANK = /\s*Up next as ([^:.]{2,24}):\s*(.+?\.)(?=\s|$)/;
const PROGRESS = /\s*(?:\d+ of \d+ levels cleared|All levels mastered|Best streak \d+)\./g;
const STREAK = /\s*Streak (\d+), worth \+(\d+)% next time\./;
const RECORD = /\s*Your record: (\d+)\./;
const CAREER = /\s*·\s*(?:Level (\d+)|(Master))\s*$/;
const ASIDE = /\s*Your own garage opens with [^.]*\.|\s*Best: (?:bronze|silver|gold) medal\./gi;

export interface Told { blurb: string; gold?: string;   hint?: string; rank?: string; seconds?: number; streak?: string }

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, thirty: 30, sixty: 60, ninety: 90 };
function statedSeconds(text: string) {
  const m = /\b(\d{1,3}|one|two|three|four|five|ten|thirty|sixty|ninety)[- ](minute|second)s?\b(?! (?:away|walk|late))/i.exec(text);
  if (!m) return undefined;
  const n = WORDS[m[1].toLowerCase()] ?? Number(m[1]);
  const s = /min/i.test(m[2]) ? n * 60 : n;
  return s >= 20 && s <= 900 ? s : undefined;
}

export function readText(desc: string): Told {
  let text = String(desc ?? '').replace(ASIDE, ' ');
  const out: Told = { blurb: '' };
  const g = GOAL.exec(text);
  if (g) { out.gold = g[1].trim(); text = text.replace(g[0], ''); }
  else {
    const e = EARNS.exec(text);
    if (e) { out.hint = e[1].trim().replace(/^./, (c) => c.toLowerCase()); text = text.replace(e[0], ''); }
  }
  const l = LADDER.exec(text);
  if (l) { out.gold ??= `score ${l[3]}`; text = text.replace(l[0], ''); }
  const k = STREAK.exec(text);
  if (k) { out.streak = `${k[1]} in a row · +${k[2]}% pay`; text = text.replace(k[0], ''); }
  text = text.replace(RECORD, ' Your best so far: $1.');
  const r = RANK.exec(text);
  if (r) { out.rank = r[1].trim(); text = text.replace(r[0], ` Up next: ${r[2]}`); }
  out.seconds = statedSeconds(text);
  out.blurb = text.replace(PROGRESS, '').replace(/\s+/g, ' ').trim();
  return out;
}

 
const fromPay = (pay: number, rate = 1) => Math.max(30, (pay / rate - 15) / 0.9);

export function estimate(a: Listed, s: Sample, ride: string | undefined, told: Told, c: GigCategory, pay = a.reward, longer = 1): number {
  let t: number;
  const career = CAREER.exec(a.name);
  const rate = career ? 1 + 0.6 * clamp((Number(career[1] ?? 10) - 1) / 9, 0, 1) : s.scripted ? 0.85 : 1;
  const paid = fromPay(pay, rate) * longer;
  if (told.seconds) t = told.seconds;
  else if (s.par) t = s.par * 1.2;
  else if (s.ok) {
    const pace = ride || s.needsRide ? (light(ride) ? 7 : 10) : c === 'driving' ? 10 : 5;
    const route = (s.metres * 1.3) / pace + s.stops * 8 + 5;
    if (!s.scripted) t = route;
    else {
      t = route > paid * 0.6 ? (route + paid) / 2 : paid;
    }
    if (s.clock >= 30) t = clamp(t, s.clock * 0.35, s.clock * 0.9);
  } else t = paid;
  if (a.bestTime && a.bestTime > t * 0.5 && a.bestTime < t * 2 && !a.dynamic) t = (t + a.bestTime * 1.15) / 2;
  return Math.round(clamp(t, 30, 900) / 5) * 5;
}

function needsOf(a: Listed, trade: Trade, s: Sample, told: Told, f: GigFacts, ride: string | undefined): GigNeed[] {
  const out: GigNeed[] = [];
  const fits = fitsOf(a.kind);
  if (ride) out.push({ kind: 'vehicle', label: `${RIDES[ride] ?? 'Vehicle'} provided`, met: true });
  else if (s.needsRide) out.push({ kind: 'vehicle', label: light(ALL_RIDES.find(fits)) && !fits('sedan') ? 'Needs a bike' : 'Needs a car', met: !!f.driving && fits(f.driving) });
  else if (onFoot(a.kind)) out.push({ kind: 'vehicle', label: 'On foot', met: true });

  if (a.timed || s.timed || trade.timed) out.push({ kind: 'time', label: s.clock >= 10 && !s.scripted && !a.dynamic ? `On a clock (${clock(s.clock)})` : 'On a clock', met: true });

  const career = CAREER.exec(a.name);
  if (career) out.push({ kind: 'rank', label: career[2] ? 'All levels mastered' : `Level ${career[1]}${told.rank ? ` · ${told.rank}` : ''}`, met: true });
  else if (told.rank) out.push({ kind: 'rank', label: `${told.rank} rank`, met: true });
  if (told.streak) out.push({ kind: 'rank', label: told.streak, met: true });

  const gold = told.gold ?? trade.gold ?? told.hint ?? (s.par ? `finish within ${clock(s.par)}` : s.clock && !s.scripted ? 'finish with over a third of the clock left' : undefined);
  if (gold) out.push({ kind: 'skill', label: `Gold: ${cap(gold)}`, met: true });
  return out;
}

export interface Surround {
  places: Places;
  sample?: Sample;
  scale?: number;
  refusal?: string;
  inside?: string;
}

const texts = new Map<string, Told>();
const toldOf = (d: string) => {
  let t = texts.get(d);
  if (!t) { if (texts.size > 300) texts.clear(); texts.set(d, (t = readText(d))); }
  return t;
};

function clientOf(a: Listed, trade: Trade, s: Sample, at: XZ, w: Surround): string {
  const P = w.places;
  if (a.kind === 'delivery' && !a.pack) {
    return (a.dynamic ? P.kitchen(at)?.name : undefined) ?? s.site?.name ?? FALLBACK_CLIENT.delivery;
  }
  if (trade.client) return a.kind === 'bookrun' && w.inside ? w.inside : trade.client;
  if (trade.category === 'delivery' && s.site && !a.dynamic) return s.site.name;
  if (s.speaker) return s.speaker;
  const named = /\bfor ([A-Z][\w’']+(?: [A-Z][\w’']+){0,2})$/.exec(a.name)?.[1];
  return named ?? P.hirer(at, trade.category) ?? FALLBACK_CLIENT[trade.category];
}

export const titleOf = (name: string, fallback: string) => String(name ?? '').replace(CAREER, '').replace(/\s+/g, ' ').trim() || fallback;

export function describeGig(a: Listed, f: GigFacts, w: Surround): Gig | null {
  const trade = tradeOf(a);
  if (!trade) return null;
  const s = w.sample ?? NO_SAMPLE, told = toldOf(a.description ?? '');
  const here = !!a.dynamic, ride = s.vehicle ?? trade.ride;
  const at: XZ = here ? (s.from && dist(s.from, f.here) < NEARBY ? s.from : f.here) : a.at;
  const worth = trade.local && here && s.ok && s.pay > 0 ? s.pay : a.reward;
  const base = Math.round(worth * (w.scale ?? 1));
  const pay = base + Math.round(base * (f.payBonus || 0));
  const needs = needsOf(a, trade, s, told, f, ride);

  let where: string;
  const indoors = w.places.buildingName(a.buildingId);
  if (indoors) where = indoors;
  else if (here) where = w.inside && !ride ? w.inside : w.places.where(at);
  else where = w.places.named(a.at, `${a.description ?? ''} ${s.text}`) ?? (s.site && dist(s.site.at, a.at) < 60 ? s.site.name : w.places.where(a.at));

  const blocked = w.refusal || (f.busy ? 'Finish the current activity first' : '');
  const client = clientOf(a, trade, s, here ? f.here : a.at, w), named = nameGender(client);
  const clientGender = named && client === s.speaker && s.gender ? s.gender : isGender(named) ? named : undefined;
  return {
    id: a.id, kind: a.kind, title: titleOf(a.name, trade.label), client, ...(clientGender ? { clientGender } : {}), blurb: told.blurb || a.description || trade.label,
    category: trade.category, label: trade.label, color: a.color ?? packKinds.get(a.kind)?.color ?? GIGS_COLOR,
    pay, estimate: here || s.bonus || s.scripted || !s.ok || Math.abs(s.pay - a.reward) > 5, distance: here ? 0 : Math.round(dist(a.at, f.here)), seconds: estimate(a, s, ride, told, trade.category, worth, trade.longer),
    at: [at[0], at[1]], where: brief(where), startsHere: here, needs, ...(blocked ? { blocked } : {}),
    completions: a.completions ?? (a.done ? 1 : 0), ...(a.medal ? { medal: a.medal } : {}),
  };
}
