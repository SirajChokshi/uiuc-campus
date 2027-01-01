import type { Gig, GigCategory, GigRecord, GigSort } from '../cabby-core/api.ts';
import { leanings } from '../packs.ts';
import { CATEGORY_NAMES } from './kinds.ts';

const TWINS = 2, PER_KIND = 4;

const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'your', 'you', 'near', 'around', 'run', 'job', 'shift']);
const words = (s: string) => new Set(s.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter((x) => x.length > 2 && !STOP.has(x)));
const head = (s: string) => s.toLowerCase().split(/[:·(–—]| - | (?:at|near|around|from|to|in) /)[0].replace(/[\d#()]+/g, '').trim();
function overlap(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n);
}

export function twins(a: Gig, b: Gig) {
  if (a.kind !== b.kind) return false;
  const ha = head(a.title), hb = head(b.title);
  return (ha !== '' && ha === hb) || overlap(words(a.title), words(b.title)) >= 0.6 || overlap(words(a.blurb), words(b.blurb)) >= 0.6;
}

export function thin(list: readonly Gig[], keep: (g: Gig) => boolean = () => false): Gig[] {
  const byKind = new Map<string, Gig[]>();
  for (const g of list) { const l = byKind.get(g.kind); if (l) l.push(g); else byKind.set(g.kind, [g]); }
  const out = new Set<Gig>();
  for (const group of byKind.values()) {
    if (group.length <= TWINS) { group.forEach((g) => out.add(g)); continue; }
    group.sort((a, b) => Number(keep(b)) - Number(keep(a)) || a.distance - b.distance || a.completions - b.completions || b.pay - a.pay || a.id.localeCompare(b.id));
    const kept: Gig[] = [];
    for (const g of group) {
      if (keep(g) || (kept.length < PER_KIND && kept.filter((k) => twins(k, g)).length < TWINS)) { kept.push(g); out.add(g); }
    }
  }
  return list.filter((g) => out.has(g));
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '');
const ALIASES: Record<GigCategory, string> = {
  delivery: 'deliveries deliver courier', moving: 'move movers haul', errand: 'errands', driving: 'drive driver car', service: 'services', other: 'other odd jobs',
};
const hay = new WeakMap<Gig, string>();
function haystack(g: Gig) {
  let h = hay.get(g);
  if (h === undefined) {
    h = fold([g.title, g.client, g.blurb, g.label, g.where, CATEGORY_NAMES[g.category], ALIASES[g.category], g.kind.replace(/[_-]/g, ' '),
      ...g.needs.map((n) => n.label), g.startsHere ? 'here nearby on demand' : ''].join(' \n '));
    hay.set(g, h);
  }
  return h;
}
export function matcher(query: string | undefined): ((g: Gig) => boolean) | null {
  const terms = fold(query ?? '').split(/\s+/).filter(Boolean);
  return terms.length ? (g) => { const h = haystack(g); return terms.every((t) => h.includes(t)); } : null;
}

export interface Taste {
  history: readonly GigRecord[];
  driving?: string;
  hour: number;
  tried: ReadonlyMap<string, number>;
  suggested?: string;
}

const DAYTIME = /parade|errand|moving|furniture|fair|lawn|garden/;
const QUIET = /pursuit|bounty|takedown|getaway/;
const rides = (g: Gig) => g.needs.some((n) => n.kind === 'vehicle' && /provided|needs/i.test(n.label));
const walks = (g: Gig) => g.needs.some((n) => n.kind === 'vehicle' && n.label === 'On foot');

export function scores(list: readonly Gig[], t: Taste): Map<Gig, number> {
  const out = new Map<Gig, number>();
  if (!list.length) return out;
  const rate = (g: Gig) => g.pay / Math.max(45, g.seconds);
  const rates = list.map(rate).sort((a, b) => a - b), mid = rates[rates.length >> 1] || 1;
  const top = Math.max(1, ...list.map((g) => g.pay));
  const recent = t.history.slice(0, 6);
  const inCar = !!t.driving && t.driving !== 'bike' && t.driving !== 'scooter';
  const reach = inCar ? 2000 : t.driving ? 1400 : 1000;
  const night = t.hour >= 21 || t.hour < 6;
  for (const g of list) {
    let s = 0;
    s += 24 * Math.exp(-Math.max(g.startsHere ? 150 : 0, g.distance) / reach);
    s += 14 * Math.min(1.6, rate(g) / mid) + 8 * (g.pay / top);
    const kindDone = t.tried.get(g.kind) ?? 0;
    if (!g.completions) s += kindDone ? 8 : 16;
    else s -= g.startsHere ? Math.min(6, g.completions) : 6 + Math.min(6, g.completions);
    if (g.medal === 'gold') s -= 6;
    const i = recent.findIndex((r) => r.id === g.id);
    if (i >= 0) s -= (recent[i].won ? 18 : 14) - i * 2;
    else if (recent[0]?.category === g.category) s -= 5;
    if (inCar) s += rides(g) ? 8 : walks(g) ? -10 : -4;
    if (night && DAYTIME.test(g.kind)) s -= 5;
    const lean = leanings.get(g.id);
    if (typeof lean === 'number') s += Math.max(-12, Math.min(12, lean)) * 0.5;
    if (g.id === t.suggested) s += 6;
    if (QUIET.test(g.kind)) s -= 8;
    if (g.blocked) s -= 100;
    out.set(g, s);
  }
  return out;
}

export function varied(list: readonly Gig[], score: ReadonlyMap<Gig, number>): Gig[] {
  const left = [...list].sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0) || a.distance - b.distance || a.id.localeCompare(b.id));
  const out: Gig[] = [], kinds = new Map<string, number>(), cats = new Map<string, number>();
  while (left.length) {
    let pick = 0, top = -Infinity;
    for (let i = 0; i < Math.min(left.length, 40); i++) {
      const g = left[i], v = (score.get(g) ?? 0) - 14 * (kinds.get(g.kind) ?? 0) - 7 * (cats.get(g.category) ?? 0);
      if (v > top) { top = v; pick = i; }
    }
    const [g] = left.splice(pick, 1);
    out.push(g);
    kinds.set(g.kind, (kinds.get(g.kind) ?? 0) + 1);
    cats.set(g.category, (cats.get(g.category) ?? 0) + 1);
  }
  return out;
}

export function feature(ordered: Gig[]): Gig[] {
  const open = ordered.filter((g) => !g.blocked);
  if (!open.length) return ordered;
  const want = open.length >= 8 ? 3 : open.length >= 4 ? 2 : 1;
  const fit = open.filter((g) => !QUIET.test(g.kind) && leanings.get(g.id) !== false);
  const chosen: Gig[] = [];
  for (const g of fit.length ? fit : open) {
    if (chosen.length >= want) break;
    if (!chosen.some((c) => c.kind === g.kind)) chosen.push(g);
  }
  for (const g of chosen) g.featured = true;
  return [...chosen, ...ordered.filter((g) => !g.featured)];
}

const tie = (a: Gig, b: Gig) => a.distance - b.distance || b.pay - a.pay || a.id.localeCompare(b.id);
export function sortGigs(list: readonly Gig[], sort: GigSort = 'best'): Gig[] {
  const out = [...list];
  switch (sort) {
    case 'best': return out;
    case 'pay': return out.sort((a, b) => b.pay - a.pay || tie(a, b));
    case 'near': return out.sort(tie);
    case 'quick': return out.sort((a, b) => a.seconds - b.seconds || tie(a, b));
    default: { const never: never = sort; void never; return out; }
  }
}
