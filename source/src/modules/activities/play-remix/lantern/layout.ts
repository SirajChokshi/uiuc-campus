import { variantAllowed, keepVariant } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { dist, Path } from '../../graph.ts';
import { inHours } from '../../lore.ts';
import { yearOf, type Fact, type Gazetteer, type Sight } from '../../packs/explore/gazetteer.ts';
import { layWalk, type LanternStop } from '../../packs/explore/lantern.ts';
import { chainStops, shuffle } from '../../packs/explore/rules.ts';
import { PACE, PRICE, wanted } from './model.ts';
import { DEEDS, NIGHTS, SHARERS, STRAYS, VIGILS, type Deed, type Night, type Stranger, type Vigil } from './nights.ts';

export type Meet =
  | { kind: 'share' | 'guide'; at: XZ; who: Stranger;   by?: XZ }
  | { kind: 'vigil'; at: XZ; stand: XZ; who: Vigil; by?: XZ };
export interface Fork { split: XZ; via: XZ; long: XZ[]; short: XZ[]; embers: XZ[]; longLen: number; shortLen: number }
export interface Leg { stop: LanternStop; len: number; fork?: Fork; meet?: Meet }
export interface Walk { night: Night; legs: Leg[]; want: number; par: number }
export interface Forced { night?: string; deed?: Deed }

const lately: { night: string; places: string[]; folk: string[] }[] = [];
export function forgetWalks() { lately.length = 0; }
export function remember(w: Walk) {
  lately.push({ night: w.night.id, places: w.legs.map((l) => l.stop.g.key), folk: w.legs.flatMap((l) => (l.meet ? [l.meet.who.name] : [])) });
  if (lately.length > 3) lately.shift();
}

const pathOf = (pts: XZ[]) => new Path((pts.length > 1 ? pts : [pts[0], pts[0]]).map((at) => ({ at, width: 2 })));
function way(G: Gazetteer, a: XZ, b: XZ): XZ[] {
  const r = G.sites.graph('walk').route(a, b)?.points.map((q) => q.at) ?? [];
  return r.length > 1 ? [a, ...r, b] : [a, b];
}

function stories(g: Sight): { list: Fact[]; pull: number } {
  const dusk = g.facts.filter((f) => f.hours && inHours(f.hours, 21)), other = g.facts.filter((f) => !f.hours);
  if (dusk.length) return { list: dusk, pull: 50 };
  if (other.length) return { list: other, pull: 40 };
  const y = g.building && yearOf(g.building);
  return y ? { list: [{ text: `${g.name} dates to ${y}.` }], pull: 5 } : { list: [], pull: -30 };
}

function layStops(G: Gazetteer, start: XZ, night: Night, rng: () => number): LanternStop[] {
  let pool = G.sights.filter((g) => dist(g.at, start) < 340 && (stories(g).list.length || !G.lore?.all.length));
  if (pool.length < 16) pool = [...new Set([...pool, ...G.halls(start, 280)])];
  const seen = new Map<string, number>();
  lately.forEach((l, i) => { for (const k of l.places) seen.set(k, 20 + 40 * (i + 3 - lately.length)); });
  const fancy = new Set(shuffle(pool, rng).slice(0, Math.ceil(pool.length / 2)));
  const pull = (g: Sight) => stories(g).pull + (!!g.site.grounds === night.lawns ? 25 : 0) - (seen.get(g.key) ?? 0) + (fancy.has(g) ? 90 : 0);
  let best: Sight[] = [], least = Infinity;
  for (let k = 0; k < 4; k++) {
    const run = chainStops(pool, start, 3, 65, 150, 300, rng, pull);
    let cost = (3 - run.length) * 1000, p = start;
    for (const g of run) { const d = dist(p, g.at), w = pathOf(way(G, p, g.at)).length; cost += w * 0.3 + Math.max(0, w - 190) * 3 - pull(g) + rng() * 120; p = g.at; }
    if (cost < least) { least = cost; best = run; }
  }
  if (best.length < 3) return layWalk(G, start, rng);
  return best.map((g) => { const o = stories(g).list; return { g, f: o[Math.floor(rng() * (o.length || 1))] }; });
}

const side = (p: Path, s: number, off: number): XZ => { const c = p.sample(s); return [c.at[0] - c.dz * off, c.at[1] + c.dx * off]; };
const clear = (G: Gazetteer, p: XZ, m = 1.2) => G.free(p, m) && !G.awkward(p);

function beside(G: Gazetteer, p: Path, lo: number, hi: number, near: number, far: number, rng: () => number, avoid: XZ[]): XZ | null {
  const flip = rng() < 0.5 ? 1 : -1;
  for (let i = 0; i < 24; i++) {
    const s = p.length * (lo + (hi - lo) * rng()), off = (near + (far - near) * rng()) * (i % 2 ? -flip : flip);
    const q = side(p, s, off), on = p.sample(s).at;
    if (clear(G, q, 1.5) && G.walkable(on, q) && p.project(q).d > near * 0.7 && avoid.every((a) => dist(a, q) > 18)) return q;
  }
  return null;
}

export function layFork(G: Gazetteer, a: XZ, b: XZ, rng: () => number): Fork | null {
  const d = dist(a, b);
  if (d < 60 || d > 400) return null;
  const direct = G.walkable(a, b) ? [a, b] : way(G, a, b), S = pathOf(direct);
  if (S.length > d * 1.6) return null;
  const cut = Math.min(14, S.length * 0.15), split = S.sample(cut).at;
  const short = [a, split, ...S.points.filter((_, i) => S.s[i] > cut + 1).map((q) => q.at)];
  const shortLen = pathOf(short).length;
  const flip = rng() < 0.5 ? 1 : -1;
  let best: Fork | null = null, top = 0;
  for (const k of [0.38, 0.5, 0.3]) for (const sg of [flip, -flip]) for (const u of [0.5, 0.4, 0.6]) {
    const via = G.spot(side(S, S.length * u, S.length * k * sg), 14, 2);
    if (!via || G.awkward(via) || S.project(via).d < S.length * 0.25 || !G.reachable(via)) continue;
    const hop = (x: XZ, y: XZ) => (dist(x, y) < 150 && G.walkable(x, y) ? [x, y] : way(G, x, y));
    const long = [a, split, ...hop(split, via).slice(1), ...hop(via, b).slice(1)], L = pathOf(long);
    const ratio = L.length / shortLen;
    if (ratio < 1.25 || ratio > 1.75) continue;
    const fit = 1 - Math.abs(ratio - 1.4) + (G.lawn(via) ? 0.1 : 0);
    if (fit > top) { top = fit; best = { split, via, long, short, longLen: L.length, shortLen, embers: [0.3, 0.5, 0.7].map((f) => L.sample(L.length * f).at) }; }
  }
  return best;
}

function fresh<T extends { name: string }>(list: readonly T[], rng: () => number, used: Set<string>): T {
  const old = new Set(lately.flatMap((l) => l.folk)), free = shuffle(list, rng).filter((x) => !used.has(x.name));
  const x = free.find((q) => !old.has(q.name)) ?? free[0] ?? list[0];
  used.add(x.name);
  return x;
}

function meet(G: Gazetteer, kind: Exclude<Deed, 'fork'>, p: Path, rng: () => number, used: Set<string>, avoid: XZ[]): Meet | null {
  if (kind === 'vigil') {
    const at = beside(G, p, 0.35, 0.7, 16, 28, rng, avoid) ?? beside(G, p, 0.3, 0.75, 8, 16, rng, avoid);
    if (!at) return null;
    const stand = G.spot([at[0] + 1.8, at[1] + 0.8], 3, 0.6) ?? at;
    return { kind, at, stand, who: fresh(VIGILS, rng, used), by: p.sample(p.project(at).s).at };
  }
  const at = kind === 'guide' ? beside(G, p, 0.2, 0.4, 4, 9, rng, avoid) : beside(G, p, 0.35, 0.65, 5, 11, rng, avoid);
  const q = at ?? beside(G, p, 0.2, 0.7, 2, 6, rng, avoid);
  return q ? { kind, at: q, who: fresh(kind === 'guide' ? STRAYS : SHARERS, rng, used), by: p.sample(p.project(q).s).at } : null;
}

export function bill(night: Night, rng: () => number, forced?: Deed): Deed[] {
  const help = shuffle(DEEDS.filter((d) => d !== 'fork'), rng);
  if (forced) return forced === 'fork' ? ['fork', 'fork', help[0]] : [forced, forced, forced];
  const out: Deed[] = [night.likes, ...shuffle(DEEDS.filter((d) => d !== night.likes), rng).slice(0, 2)];
  if (rng() < 0.2 && !out.includes('fork')) out[2] = 'fork';
  return shuffle(out, rng).map((d) => keepVariant('explore-lantern', d, DEEDS));
}

export function layNight(G: Gazetteer, start: XZ, rng: () => number, forced: Forced = {}): Walk | null {
  const recent = lately.slice(-2).map((l) => l.night);
  const night = NIGHTS.find((n) => n.id === forced.night && variantAllowed('explore-lantern', n.id)) ?? shuffle(NIGHTS.filter((n) => !recent.includes(n.id) && variantAllowed('explore-lantern', n.id)), rng)[0];
  const stops = layStops(G, start, night, rng);
  if (stops.length < 3) return null;
  const deeds = bill(night, rng, forced.deed), used = new Set<string>(), legs: Leg[] = [];
  let from = start;
  stops.forEach((stop, i) => {
    const to = stop.g.at, p = pathOf(way(G, from, to)), leg: Leg = { stop, len: p.length };
    let kind = deeds[i];
    if (kind === 'fork') {
      const f = layFork(G, from, to, rng);
      if (f) { leg.fork = f; leg.len = f.shortLen + (f.longLen - f.shortLen) * 0.5; }
      else kind = shuffle(['share', 'guide', 'vigil'] as const, rng)[0];
    }
    if (kind !== 'fork') leg.meet = meet(G, kind, p, rng, used, [from, to]) ?? meet(G, 'share', p, rng, used, [from, to]) ?? undefined;
    legs.push(leg); from = to;
  });
  const offered = legs.reduce((t, l) => t + (l.meet ? PRICE[l.meet.kind].worth : 0), 0);
  const len = legs.reduce((t, l) => t + l.len, 0);
  return { night, legs, want: offered ? wanted(offered) : 0, par: (len / PACE) * 1.05 + 20 };
}
