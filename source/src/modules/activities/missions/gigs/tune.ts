import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { OrderKind } from '../gigs.ts';
import { openStops } from '../../play-fix/deliver/openkitchens.ts';

export function goldPace(kind: OrderKind, n: number) {
  if (kind === 'delicate') return 4.1;
  if (n === 0) return 4.6;
  return kind === 'rush' ? 5.3 : kind === 'classic' ? 5.1 : 4.9;
}
export const slackFor = (kind: OrderKind) => (kind === 'rush' ? 10 : 14);

export function shorter<T extends { at: XZ }>(opts: T[], from: XZ, share = 0.5): T[] {
  if (opts.length <= 2) return opts;
  return [...opts].sort((a, b) => dist(a.at, from) - dist(b.at, from)).slice(0, Math.max(2, Math.ceil(opts.length * (1 - share))));
}

export function nearFood<T extends { at: XZ }>(opts: T[], kitchens: readonly { at: XZ }[], reach = 150): T[] {
  if (!kitchens.length || opts.length < 2) return opts;
  const gap = (o: T) => { let g = Infinity; for (const k of kitchens) g = Math.min(g, Math.abs(k.at[0] - o.at[0]) + Math.abs(k.at[1] - o.at[1])); return g; };
  const measured = opts.map((o) => ({ o, g: gap(o) })).sort((a, b) => a.g - b.g), close = measured.filter((m) => m.g < reach * 1.2);
  return (close.length ? close : measured.slice(0, Math.max(2, Math.ceil(opts.length / 3)))).map((m) => m.o);
}

export function onTheWay<T extends { at: XZ; kind: string }>(shops: readonly T[], from: XZ, to: XZ, rng: () => number): T | undefined {
  shops = openStops(shops);
  const span = dist(from, to), total = (s: T) => dist(s.at, from) + dist(s.at, to);
  const ok = shops.filter((s) => dist(s.at, from) > 50 && dist(s.at, to) > 50 && total(s) < span + 130);
  let pool = ok.filter((s) => total(s) < span + 80);
  const early = pool.filter((s) => dist(s.at, from) < span * 1.05);
  if (early.length) pool = early;
  if (!pool.length) pool = [...ok].sort((a, b) => total(a) - total(b)).slice(0, 3);
  if (!pool.length) return undefined;
  const kinds = [...new Set(pool.map((s) => s.kind))], kind = kinds[Math.floor(rng() * kinds.length)], of = pool.filter((s) => s.kind === kind);
  return of[Math.floor(rng() * of.length)];
}
