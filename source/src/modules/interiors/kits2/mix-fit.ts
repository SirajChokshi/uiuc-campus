import type { AssetEntry } from '../../../core/assets.ts';
import type { Choice, Matcher, Style } from '../match.ts';

interface Family { id: string; mix: 'group' | 'room'; by: Map<string, AssetEntry> }
const FOREIGN = -4;

const narrowed = new WeakMap<Family, Map<Style, Family | null>>();

export function suited<F extends Family>(f: F | undefined, match: Matcher, style: Style): F | null | undefined {
  if (!f) return f;
  let seen = narrowed.get(f);
  if (!seen) narrowed.set(f, (seen = new Map()));
  if (!seen.has(style)) {
    const by = new Map([...f.by].filter(([, e]) => match.fitOf(e, style) > FOREIGN));
    seen.set(style, by.size === f.by.size || !by.size ? f : by.size > 1 ? { ...f, by } : null);
  }
  return seen.get(style) as F | null;
}

const atlasOf = (c: Choice) => {
  const x = c.e.extra ?? {};
  return String(x.art_atlas ?? `family:${x.art_family ?? c.e.id}`);
};

const opened = new WeakMap<object, Set<string>>();
const MOST = 6, WORTH = 3;

export function byAtlas(deck: Choice[], floor: object, most = Infinity): Choice[] {
  if (!deck.some((c) => typeof c.e.extra?.art_atlas === 'string')) return deck;
  const groups = new Map<string, Choice[]>(), had = opened.get(floor) ?? new Set<string>(), at = new Map(deck.map((c, i) => [c, i]));
  for (const c of deck) {
    const k = atlasOf(c), g = groups.get(k);
    if (g) g.push(c); else groups.set(k, [c]);
  }
  const rank = ([k, g]: [string, Choice[]]) => (had.has(k) ? 10 : 0) + Math.min(g.length, WORTH);
  const place = (g: Choice[]) => at.get(g[g.length >> 1])!;
  const order = [...groups].sort((a, b) => rank(b) - rank(a) || place(a[1]) - place(b[1])).slice(0, MOST), out: Choice[] = [];
  for (const [i, [k, g]] of order.entries()) {
    if (out.length >= Math.max(most, 8)) break;
    out.push(...g);
    if (i < 2) had.add(k);
  }
  opened.set(floor, had);
  return out;
}
