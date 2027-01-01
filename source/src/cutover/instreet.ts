

import { exitview } from '../core/exitview.ts';

export const PARTS = ['region', 'lamps', 'beams', 'shadow', 'carve'] as const;
export type Part = (typeof PARTS)[number];

type Any = any;

export const instreet = {
  on: Object.fromEntries(PARTS.map((p) => [p, true])) as Record<Part, boolean>,
  stats: { frames: 0, region: 0, lamps: 0, carve: 0, beams: 0 } as Record<string, number>,
  why: {} as Record<string, string>,
  tune: {} as Record<string, number>,
};

export function configure(spec: string | null) {
  const list = (spec ?? '').split(',').filter(Boolean), none = list.includes('off') || list.includes('0');
  for (const p of PARTS) instreet.on[p] = !(none || list.includes(`-${p}`));
}
(globalThis as { __instreet?: typeof instreet }).__instreet = instreet;

const crossing = () => !!(globalThis as { __door?: { view?: unknown } }).__door?.view;

interface Lamp { kind: string; vehicle: number; own: boolean }
interface Lamps { count: number; list: Lamp[] }

export type Hidden = (car: number) => boolean;
const ALL: Hidden = () => true;

export function dropBeams(L: Lamps, hidden: Hidden = ALL) {
  let n = 0;
  for (let i = 0; i < L.count; i++) {
    const l = L.list[i];
    if (l.vehicle >= 0 && !l.own && (l.kind === 'head' || l.kind === 'tail') && hidden(l.vehicle)) continue;
    if (n !== i) { L.list[i] = L.list[n]; L.list[n] = l; }
    n++;
  }
  const gone = L.count - n;
  L.count = n;
  return gone;
}

export function hiddenCars(o: { thin: boolean; parked: boolean; life?: { draws(v: object): boolean } | null }, kept: boolean, cars: () => readonly Any[] | undefined): Hidden | null {
  if (!o.thin || o.parked || kept) return null;
  const life = o.life;
  if (!life) return ALL;
  const shown = new Set<number>();
  for (const v of cars() ?? []) if (life.draws(v)) shown.add(v.id);
  return (id) => !shown.has(id);
}

export function attach(I: Any, S: Any, hidden: () => Hidden | null, tune: string | null = null) {
  if (typeof I?.frame !== 'function' || !S?.on) return false;
  for (const kv of (tune ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in S.tune && v && Number.isFinite(+v)) S.tune[k] = +v; }
  instreet.tune = S.tune; instreet.why = S.why;
  const frame = I.frame;
  I.frame = function (y: number, post: () => void) {
    let any = false;
    for (const p of PARTS) if (p in S.on) { S.on[p] = instreet.on[p] && !(exitview.near && (p === 'shadow' || p === 'lamps')); any ||= instreet.on[p]; }
    S.inside = (any || instreet.on.beams) && !crossing();
    try { return frame.call(I, y, post); } finally {
      S.inside = false;
      Object.assign(instreet.stats, S.stats);
    }
  };
  const link = I.E?.app?.envlink, feed = link?.feed;
  if (typeof feed === 'function') link.feed = (L: Any, dt: number) => {
    const on = feed(L, dt);
    if (on && S.inside && instreet.on.beams && L.lamps?.count) { const h = hidden(); if (h) instreet.stats.beams = dropBeams(L.lamps, h); }
    return on;
  };
  return true;
}
