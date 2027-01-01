import { allowedVariants, variantAllowed } from '../../peaceful-friendly/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import { describeSpot, the, type Gazetteer } from '../../packs/explore/gazetteer.ts';
import { along, bearing, gap, shuffle, spread, turn } from '../../packs/explore/rules.ts';
import { layCaches } from '../../packs/explore/treasure.ts';

export type Kind = 'rival' | 'decoy' | 'drift' | 'faint';
export const KINDS: readonly Kind[] = ['rival', 'decoy', 'drift', 'faint'];
export const isKind = (k: unknown): k is Kind => KINDS.includes(k as Kind) && variantAllowed('explore-treasure', k as Kind);

export interface Site {
  kind: Kind;
  at: XZ;
  posts: XZ[];
  where: string;
  rough: XZ;
  decoy?: XZ;
  stops?: XZ[];
  rival?: { from: XZ; post: XZ; wild: XZ };
  flavor: number;
}

export interface Switches { kinds: Kind[]; careful: boolean; bluff: boolean; chase: boolean; fool: boolean }
export function switches(): Switches {
  const w = (globalThis as { treasure?: unknown }).treasure;
  const q = typeof w === 'string' ? w : Array.isArray(w) ? w.join(',') : typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('treasure') ?? '';
  const words = q.split(/[,+ ]/);
  return { kinds: words.filter(isKind), careful: words.includes('careful'), bluff: words.includes('bluff'), chase: words.includes('chase') && variantAllowed('explore-treasure', 'chase'), fool: words.includes('fool') };
}

let last: Kind[] = [];
export function deal(rng: () => number, forced: readonly Kind[] = [], before: readonly Kind[] = last): Kind[] {
  const rest = shuffle(KINDS.filter((k) => !forced.includes(k) && isKind(k)), rng).sort((a, b) => Number(a === before[before.length - 1]) - Number(b === before[before.length - 1]));
  return [...allowedVariants('explore-treasure', forced), ...rest].slice(0, 2);
}

export function whereIs(G: Gazetteer, p: XZ): string {
  const near = G.sights.filter((s) => gap(s.at, p) < 120).sort((a, b) => gap(a.at, p) - gap(b.at, p))[0];
  if (near) return `by ${the(near.name)}`;
  const d = describeSpot(G.sites, p);
  if (!d) return 'nearby';
  const m = /(?:side of|corner of|^In|of) (.+)$/.exec(d);
  return m ? `by ${m[1]}` : 'nearby';
}

const open = (G: Gazetteer, p: XZ, m = 2) => G.free(p, m) && G.reachable(p);

function around(G: Gazetteer, c: XZ, deg: number, radii: number[], ok: (p: XZ) => boolean = () => true, m = 1.5): XZ | null {
  for (let t = 0; t < 24; t++) for (const r of radii) {
    const p = along(c, deg + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 15, r);
    if (ok(p) && open(G, p, m)) return p;
  }
  return null;
}

function thirdPost(G: Gazetteer, at: XZ, posts: XZ[], rng: () => number): XZ | null {
  const [a, b] = posts.map((p) => bearing(at, p)), mid = b + turn(b, a) / 2;
  let best: XZ | null = null, low = Infinity;
  for (let k = 0; k < 24; k++) {
    const deg = mid + 180 + k * 15 + rng() * 10, p = along(at, deg, 45 + rng() * 15);
    if (posts.some((q) => spread(bearing(q, at), bearing(p, at)) < 35)) continue;
    const cost = gap(p, posts[1]);
    if (cost < low && open(G, p) && G.walkable(p, at)) { low = cost; best = p; }
  }
  return best ?? around(G, at, mid + 180, [50, 40, 60], (p) => posts.every((q) => spread(bearing(q, at), bearing(p, at)) > 25));
}

export function dress(G: Gazetteer, kind: Kind, at: XZ, two: XZ[], from: XZ, rng: () => number): Site | null {
  const c = thirdPost(G, at, two, rng);
  if (!c) return null;
  const posts = [...two, c], flavor = Math.floor(rng() * 3);
  const rough = around(G, at, rng() * 360, [11, 10, 12], (p) => G.walkable(p, at), 1) ?? along(at, rng() * 360, 10);
  const site: Site = { kind, at, posts, where: whereIs(G, at), rough, flavor };
  const away = bearing(two[0], at);
  switch (kind) {
    case 'faint': return site;
    case 'rival': {
      const post = around(G, at, away + 40, [60, 70, 50], (p) => posts.every((q) => gap(p, q) > 25));
      const start = post && around(G, post, bearing(at, post), [30, 20, 40], (p) => gap(p, from) > 40);
      const wild = post && around(G, post, bearing(at, post) + 80, [35, 28, 45], (p) => gap(p, at) > 45);
      if (!post || !start || !wild) return null;
      site.rival = { from: start, post, wild };
      return site;
    }
    case 'decoy': {
      const ok = (p: XZ) => posts.every((q) => Math.abs(turn(bearing(q, at), bearing(q, p))) > 32 && gap(p, q) > 25) && !G.awkward(p);
      const d = around(G, at, away + 90, [50, 60, 42], ok, 2.5) ?? around(G, at, away + 90, [70, 80], ok, 2);
      if (!d) return null;
      site.decoy = d;
      return site;
    }
    case 'drift': {
      const stops = [at];
      for (let i = 1; i < 3; i++) {
        const prev = stops[i - 1];
        const p = around(G, at, away + i * 110 + rng() * 30, [38, 32, 45, 26], (q) => stops.every((s) => gap(s, q) > 24) && posts.every((s) => gap(s, q) > 18) && G.walkable(prev, q) && (i < 2 || G.walkable(q, at)), 1.5);
        if (!p) return null;
        stops.push(p);
      }
      site.stops = stops;
      return site;
    }
    default: { const never: never = kind; return never; }
  }
}

export function layHunt(G: Gazetteer, start: XZ, rng: () => number, forced: readonly Kind[] = []): Site[] | null {
  const caches = layCaches(G, start, rng);
  if (caches.length < 2) return null;
  const want = deal(rng, forced), out: Site[] = [];
  let from = start;
  caches.forEach((c, i) => {
    const order = [want[i], ...KINDS.filter((k) => isKind(k) && !want.includes(k) && !out.some((o) => o.kind === k)), 'faint' as Kind];
    let s: Site | null = null;
    for (const k of order) if ((s = dress(G, k, c.at, c.posts, from, rng))) break;
    s ??= { kind: 'faint', at: c.at, posts: c.posts, where: whereIs(G, c.at), rough: c.at, flavor: 0 };
    out.push(s); from = c.at;
  });
  if (!forced.length) last = out.map((s) => s.kind);
  return out;
}

export function lengthOf(start: XZ, sites: readonly Site[]) {
  let len = 0, p = start;
  for (const s of sites) for (const q of [s.posts[0], s.posts[1], s.at]) { len += gap(p, q); p = q; }
  return len;
}
