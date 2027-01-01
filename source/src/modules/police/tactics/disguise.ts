import type { Business, XZ } from '../../../core/data.ts';
import { looksOf } from '../../vehicles/cabby-fleet/retired.ts';
import { clamp } from '../nav.ts';

export interface Look { id: number | null; kind: string }

export function cover(known: Look | null, now: Look) {
  if (!known) return 0;
  if (known.id === now.id) return 0;
  if (now.id === null) return 0;
  if (known.id === null) return 0.7;
  if (now.kind === 'police') return 0.3;
  return looksOf(now.kind) === looksOf(known.kind) ? 0.8 : 1;
}

const calm = (cover: number, speed: number, driving: boolean) => (driving ? cover * (1 - 0.6 * clamp((speed - 18) / 10, 0, 1)) : cover);

export const hiddenSight = (c: number, speed: number, driving: boolean, level: number) => 1 - calm(c, speed, driving) * (0.75 - level * 0.05);
export const hiddenRate = (c: number, speed: number, driving: boolean) => 1 + calm(c, speed, driving) * 1.2;

export interface Guise { kind: string; paint: string; model?: string }

const isHex = (c: unknown): c is string => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
export const paintOf = (v: { object?: { userData?: Record<string, unknown> } }) => { const c = v.object?.userData?.paint; return isHex(c) ? c : ''; };

const KIN: Record<string, string> = { sedan: 'car', hatchback: 'car', taxi: 'car', sports: 'car', suv: 'tall', pickup: 'tall', van: 'tall', police: 'tall' };
export function sameShape(a: Guise, b: Guise) {
  if (looksOf(a.kind) === looksOf(b.kind)) return a.model && a.model === b.model ? 1 : 0.85;
  return KIN[a.kind] && KIN[a.kind] === KIN[b.kind] ? 0.35 : 0;
}

export function samePaint(a: string, b: string) {
  if (!isHex(a) || !isHex(b)) return 0.4;
  const p = rgb(a), q = rgb(b), m = (p[0] + q[0]) / 2, dr = p[0] - q[0], dg = p[1] - q[1], db = p[2] - q[2];
  const d = Math.sqrt((2 + m / 256) * dr * dr + 4 * dg * dg + (2 + (255 - m) / 256) * db * db);
  return 1 - clamp((d - 50) / 220, 0, 1);
}

export function likeness(known: Guise, now: Guise) {
  const s = sameShape(known, now), c = samePaint(known.paint, now.paint);
  return clamp(0.45 * s * c + 0.25 * s + 0.3 * c, 0, 1);
}

export const PAINTABLE = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi']);
export const PAINTS: readonly [string, string][] = [['blue', '#1f55c4'], ['red', '#b80f14'], ['silver', '#a7aaad'], ['green', '#24613a'], ['white', '#e4e2dc'], ['yellow', '#e0a000'], ['black', '#15161a']];
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export function nextPaint(start: number, now: unknown) {
  const old = typeof now === 'string' && /^#[0-9a-f]{6}$/i.test(now) ? rgb(now) : null;
  for (let i = 0; i < PAINTS.length; i++) {
    const k = (start + i) % PAINTS.length, c = rgb(PAINTS[k][1]);
    if (!old || Math.hypot(c[0] - old[0], c[1] - old[1], c[2] - old[2]) > 120) return k;
  }
  return start % PAINTS.length;
}

export function freshPaint(start: number, avoid: unknown[]) {
  const old = avoid.filter(isHex);
  if (!old.length) return nextPaint(start, undefined);
  let best = -1, worst = Infinity;
  for (let i = 0; i < PAINTS.length; i++) {
    const k = (start + i) % PAINTS.length, like = Math.max(...old.map((o) => samePaint(o, PAINTS[k][1])));
    if (like <= 0.1) return k;
    if (like < worst) { worst = like; best = k; }
  }
  return best;
}

export const resprayCost = (level: number) => 20 + level * 10;

export const isAutoShop = (b: Pick<Business, 'category'> & { subcategory?: string; name?: string }) =>
  /^(auto|car)/i.test(b.category ?? '') && !/insurance|parts|rental|wash|glass|dealer|oil|lube/i.test(b.subcategory || b.name || '');

export function nearestShops<T extends { at: XZ }>(shops: T[], x: number, z: number, n = 3): T[] {
  const d = (s: T) => Math.hypot(s.at[0] - x, s.at[1] - z);
  return [...shops].sort((a, b) => d(a) - d(b)).slice(0, n);
}
