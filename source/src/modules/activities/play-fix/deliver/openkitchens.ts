import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import { servingNow } from '../../njobs/hours.ts';
import type { Shop, Site, Sites } from '../../sites.ts';

const EXTRA = 250;

let attempt = '';
const hours = new Map<string, number>();

export function planningAt(key: string) { attempt = key; }

function hourFor(now: number) {
  if (!attempt) return now;
  let h = hours.get(attempt);
  if (h === undefined) {
    hours.set(attempt, (h = now));
    if (hours.size > 12) hours.delete(hours.keys().next().value!);
  }
  return h;
}

export function openKitchens(sites: Sites, all: Site[], from: XZ, n: number): Site[] {
  if (n < 0) return all;
  const serves = servingNow(sites.shops, hourFor);
  if (!serves) return all;
  const open = all.filter((k) => serves(k.id));
  if (open.length === all.length || !open.length) return all;
  const gap = (l: Site[]) => l.reduce((m, k) => Math.min(m, dist(k.at, from)), Infinity);
  return gap(open) < gap(all) + EXTRA ? open : all;
}

export function openStops<T>(all: readonly T[]): readonly T[] {
  const shop = (s: T) => s as Partial<Shop>, first = all.find((s) => shop(s)?.business);
  const serves = first && servingNow([shop(first) as Shop], hourFor);
  return serves ? all.filter((s) => !shop(s).business || serves(shop(s).business!.id)) : all;
}

export const customTurn = (n: number) => n <= 0 || n % 4 === 0;

export function whileServing<T, R>(sites: Sites, list: T[], site: (t: T) => Site, from: XZ, n: number, plan: () => R): R {
  const within = (sites as { within?(p: XZ): boolean }).within;
  const all = list.map(site), open = new Set(openKitchens(sites, within ? all.filter((k) => within.call(sites, k.at)) : all, from, n));
  if (open.size === all.length) return plan();
  const was = list.slice(), keep = was.filter((t) => open.has(site(t)));
  list.splice(0, list.length, ...keep);
  try { return plan(); } finally { list.splice(0, list.length, ...was); }
}

export const servingOnly = <R>(sites: Sites, kitchens: Site[], plan: (from: XZ, n: number, rng: () => number) => R) =>
  (from: XZ, n: number, rng: () => number) => whileServing(sites, kitchens, (k) => k, from, n, () => plan(from, n, rng));
