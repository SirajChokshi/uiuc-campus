import { allowedVariants } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import { driveFrom } from '../../njobs/oneway.ts';
import { clamp, shuffled, type Rng } from '../../packs/roadtrips/routes.ts';
import type { Sight } from '../../packs/roadtrips/scenic.ts';
import type { Guest } from '../../packs/roadtrips/voices.ts';
import type { Sites } from '../../sites.ts';
import type { Flavor, Kind } from './api.ts';
import { flavorOf, PURPOSES, VOICES, type Purpose } from './cast.ts';
import { GUESTS } from './people.ts';

export interface Forced { kinds?: { kind: Kind; variant?: string }[]; purpose?: string; guest?: string }
export interface Beat { kind: Kind; variant: string;   after: number;   delay: number }
export interface Outing {
  guest: Guest;
  partner: Guest | null;
  purpose: Purpose;
  sights: Sight[];
  fans: number[];
  star: number;
  need: number;
  quota: number;
  beats: Beat[];
}
export type Offer = { kind: Kind; variants: readonly string[]; opening?: boolean };

export const spoken = (name: string) => /Siebel Center for Design/.test(name) ? 'Siebel Design Center' : /Siebel Center for Computer/.test(name) ? 'Siebel Computer Center' : name.replace(/ for (the )?[A-Z].*$|^University of \S+ (?=\S)/, '').replace(/^Gies /, '');

const liking = (likes: Flavor[], s: Sight) => { const i = likes.indexOf(flavorOf(s.site.name)); return i < 0 ? 0 : likes.length - i; };

export type Way = (a: XZ, b: XZ) => number;
const rough: Way = (a, b) => dist(a, b) * 1.3;

export function roadWays(sites: Sites): Way {
  const trees = new Map<string, (p: XZ) => number>(), known = new Map<string, number>();
  const key = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;
  return (a, b) => {
    const ka = key(a), k = `${ka}>${key(b)}`;
    let d = known.get(k);
    if (d === undefined) {
      let f = trees.get(ka);
      if (!f) trees.set(ka, (f = driveFrom(sites.graph('legal'), a, 2400)));
      known.set(k, (d = sane(a, b, f(b))));
    }
    return d;
  };
}
export const sane = (a: XZ, b: XZ, r: number) => { const d = dist(a, b); return clamp(Number.isFinite(r) && r > 0 ? r : d * 1.3, d, d * 3 + 300); };

export function spreadSights(all: Sight[], from: XZ, n: number, big: boolean, likes: Flavor[], seen: ReadonlySet<string>, rng: Rng, way: Way = rough): Sight[] {
  const u = big ? 100 : 50;
  const close = all.filter((s) => dist(s.stop.at, from) < 1100);
  if (close.length >= n + 2) all = close;
  const whim = new Map(all.map((s, i) => [s, rng() * 8 + liking(likes, s) * 0.8 - (seen.has(s.site.id) ? 2.5 : 0) - i * 0.05]));
  const home = new Map(all.map((s) => [s, way(from, s.stop.at)]));
  const best = (c: Sight[], k: (s: Sight) => number) => c.map((s) => ({ s, k: k(s) })).sort((a, b) => b.k - a.k)[0].s;
  const out = [best(all, (s) => whim.get(s)! * 1.3 - home.get(s)! / u)];
  const kinds = new Map<Flavor, number>([[flavorOf(out[0].site.name), 1]]);
  while (out.length < Math.min(n, all.length)) {
    const s = best(all.filter((q) => !out.includes(q)), (q) => {
      const legs = out.map((o) => way(o.stop.at, q.stop.at)).sort((x, y) => x - y);
      const link = (legs[0] + (legs[1] ?? legs[0])) / 2;
      return whim.get(q)! - link / (u * 1.2) - home.get(q)! / (u * 6) - (kinds.get(flavorOf(q.site.name)) ?? 0) * 1.5;
    });
    kinds.set(flavorOf(s.site.name), (kinds.get(flavorOf(s.site.name)) ?? 0) + 1);
    out.push(s);
  }
  return out;
}

export function greedy(from: XZ, pts: XZ[], n: number, way: Way = rough) {
  let p = from, len = 0;
  const left = [...pts];
  for (let i = 0; i < n && left.length; i++) {
    left.sort((a, b) => way(p, a) - way(p, b));
    const q = left.shift()!;
    len += way(p, q); p = q;
  }
  return len;
}

export function layOuting(all: Sight[], from: XZ, big: boolean, turn: number, offers: readonly Offer[], rng: Rng, forced: Forced = {}, seen: ReadonlySet<string> = new Set(), way: Way = rough): Outing {
  const asked = PURPOSES.find((p) => p.id === forced.purpose);
  const guest = GUESTS.find((g) => g.name === asked?.guest) ?? GUESTS.find((g) => g.name.toLowerCase().includes((forced.guest ?? '\0').toLowerCase())) ?? GUESTS[turn % GUESTS.length];
  const own = PURPOSES.filter((p) => p.guest === guest.name);
  const purpose = asked ?? own[Math.floor(turn / GUESTS.length) % own.length];

  const count = Math.min(big ? 7 : 5, all.length), need = Math.max(3, Math.min(count, big ? count - 3 : count - 1));
  const sights = spreadSights(all, from, count, big, purpose.likes, seen, rng, way);

  let chosen: { o: Offer; variant: string }[];
  const any = (o: Offer, v?: string) => { const vs = allowedVariants('roadtrips-scenic', o.variants, (k) => `${o.kind}:${k}`); return { o, variant: v && vs.includes(v) ? v : vs[Math.floor(rng() * vs.length)] }; };
  if (forced.kinds?.length) chosen = forced.kinds.flatMap((f) => { const o = offers.find((q) => q.kind === f.kind); return o ? [any(o, f.variant)] : []; });
  else {
    const order = [...offers], lead = order[(turn + Math.floor(turn / order.length)) % order.length];
    const others = shuffled(order.filter((o) => o !== lead), rng);
    const many = need >= 4 ? (rng() < 0.45 ? 3 : 2) : 2;
    chosen = [lead, ...others].slice(0, many).map((o) => any(o));
  }
  const pair = chosen.some((c) => c.o.kind === 'pair');
  for (const c of chosen) if (c.o.kind === 'pair' && purpose.shape === 'picks') c.variant = c.o.variants[0];
  const mates = GUESTS.filter((g) => g !== guest);
  const foils = mates.filter((g) => g.thrill !== guest.thrill);
  const from2 = foils.length && rng() < 0.75 ? foils : mates;
  const partner = pair ? from2[Math.floor(rng() * from2.length)] : null;

  const beats: Beat[] = [];
  const later = chosen.filter((c) => !c.o.opening);
  for (const c of chosen) if (c.o.opening) beats.push({ kind: c.o.kind, variant: c.variant, after: 0, delay: 0 });
  const clash = later.length > 1 && rng() < 0.5;
  const first = forced.kinds?.length ? 0 : rng() < 0.5 ? 0 : 1;
  later.forEach((c, i) => {
    let after = clamp(forced.kinds?.length ? i : first + (clash ? Math.max(0, i - 1) : i), 0, need - 2);
    if (c.o.kind === 'lost' && c.variant === 'back') after = Math.max(after, beats.at(-1)?.after ?? 0, Math.max(1, Math.min(2, need - 2)));
    else after = Math.max(after, beats.at(-1)?.after ?? 0);
    beats.push({ kind: c.o.kind, variant: c.variant, after, delay: forced.kinds?.length ? 1.5 : 3 + rng() * 5 + (clash && i === 1 ? 6 : 0) });
  });

  const fans = sights.map(() => -1);
  const idx = sights.map((_, i) => i);
  const far = idx.map((i) => idx.filter((j) => j !== i).reduce((t, j) => t + way(sights[j].stop.at, sights[i].stop.at), 0) / Math.max(1, count - 1));
  const mean = far.reduce((t, x) => t + x, 0) / count;
  const off = (i: number) => (far[i] - mean) / (big ? 150 : 80);
  let star = -1, quota = 0;
  if (purpose.shape === 'finale') {
    const k = (i: number) => Math.abs(off(i)) - liking(purpose.likes, sights[i]) * 0.7 + (i === 0 ? 3 : 0);
    star = [...idx].sort((a, b) => k(a) - k(b))[0];
  }
  const deal = (who: number, likes: Flavor[], n: number) => {
    const free = idx.filter((i) => fans[i] < 0 && i !== star);
    const k = new Map(free.map((i) => [i, liking(likes, sights[i]) * 1.5 + rng() * 2.5 - Math.abs(off(i) - 0.3)]));
    free.sort((a, b) => k.get(b)! - k.get(a)!);
    for (const i of free.slice(0, n)) fans[i] = who;
  };
  const room = count - (star >= 0 ? 1 : 0);
  if (partner) {
    const each = Math.max(1, Math.min(3, Math.floor(room / 2)));
    for (let i = 0; i < each; i++) { deal(0, purpose.likes, 1); deal(1, VOICES[partner.name].likes, 1); }
    quota = purpose.shape === 'picks' ? Math.min(2, each) : 0;
  } else if (purpose.shape === 'picks') {
    quota = need >= 4 ? 3 : 2;
    deal(0, purpose.likes, Math.min(room, quota + (count - need > 1 ? 1 : 0)));
  }
  if (purpose.shape === 'spread') {
    const kinds = new Set(sights.map((s) => flavorOf(s.site.name))).size;
    quota = Math.max(Math.min(2, kinds), Math.min(3, need, kinds - (count > need ? 1 : 0)));
  }
  return { guest, partner, purpose, sights, fans, star, need, quota, beats };
}

export class Ledger {
  readonly items: { what: string; got: number; weight: number }[] = [];
  add(what: string, got: number, weight = 1) { if (weight > 0) this.items.push({ what, got: clamp(got), weight }); }
  get offered() { return this.items.reduce((t, i) => t + i.weight, 0); }
  get earned() { return this.items.reduce((t, i) => t + i.got * i.weight, 0); }
  get share() { const o = this.offered; return o ? clamp(this.earned / (o * FULL)) : 0.8; }
}
export const FULL = 0.95;
export const MEDALS: [number, number] = [0.5, 0.86];
export const outingScore = (mood: number, share: number) => 0.25 * clamp(mood) + 0.75 * clamp(share);

export function fairness(a: number, b: number, total: number) {
  if (!total) return 0.5;
  const lo = Math.min(a, b), hi = Math.max(a, b), half = Math.max(1, Math.floor(total / 2));
  if (lo >= half) return 1;
  return clamp(0.15 + (lo / half) * 0.7 + (lo ? 0 : 0.1 * Math.min(3, hi)));
}
