


import type { V3 } from '../../../core/physics.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { holdBodies } from '../../characters/crowds/thrift.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';

export interface BarCrowdAsk {   level: number;   max?: number }
export interface BarCrowd { level: number; max: number }

declare module '../api.ts' {
  interface HeroInteriorSpec {   barCrowd?: BarCrowdAsk }
}
declare module '../hero-spec.ts' {
  interface HeroSpec { barCrowd?: BarCrowd }
}

const USUAL = 16, MOST = 40;
export const CROWD: Record<Quality, number> = { low: 10, medium: 24, high: 40, ultra: 40 };
export const NEAREST = 16;

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const BAR = /(^|[\s_-])(bar|pub|tavern|nightclub|night_club|brewery|brewpub|taproom|dance_floor|dancefloor)($|[\s_-])/i;

export function isBar(spec: HeroSpec) {
  const host = spec.layout.kind || spec.b.kind || '';
  return BAR.test(host) || BAR.test(spec.b.kind ?? '') || spec.levels.some((l) => l.rooms.some((r) => BAR.test(r.room.kind ?? '')));
}

export function readBarCrowd(spec: HeroSpec, s: Record<string, unknown>) {
  const v = s.barCrowd;
  if (v === undefined || v === null || v === false) return;
  const o = (typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  if (!fin(o.level) || !spec.levels.some((l) => l.level === o.level)) { console.warn(`[interiors] ${spec.id}: barCrowd needs one "level" of this interior`); return; }
  if (!isBar(spec)) { console.warn(`[interiors] ${spec.id}: barCrowd is for interiors with a bar or dance_floor room`); return; }
  const max = Math.min(MOST, Math.round(fin(o.max) ? o.max : MOST));
  if (max > USUAL) spec.barCrowd = { level: o.level, max };
}

export function crowdSize(max: number, q: Quality, each: number) {
  const k = Math.min(1, Math.max(0, (max - USUAL) / (MOST - USUAL)));
  return each + Math.max(0, Math.round(((CROWD[q] ?? CROWD.high) - each) * k));
}

interface Floor { l: HeroLevel; all: unknown[]; quota: number }
export interface Host<F extends Floor> {
  each: number; total: number; here: number; floors: Map<number, F>;
  rank(floors: F[], me: V3, ax: number, az: number, hold?: boolean): void;
  open(l: HeroLevel, here: HeroLevel, seen: (q: HeroLevel) => boolean): () => void;
}

export function widen<F extends Floor>(crowd: object, ctx: Ctx, spec: HeroSpec, [each, total]: [number, number]) {
  const ask = spec.barCrowd, c = crowd as Host<F>;
  if (!ask || typeof c.rank !== 'function' || !c.floors) return;
  const most = crowdSize(ask.max, ctx.config.quality, each), extra = most - each;
  if (!extra) return;
  const wide = () => { c.each = most; c.total = total + extra; };

  let open = false, full = false, lift: (() => void) | null = null;
  const follow = () => {
    const on = open && full;
    if (on === !!lift) return;
    if (!on) { lift!(); lift = null; return; }
    lift = holdBodies(NEAREST);
  };

  const rank = c.rank.bind(c), enter = c.open.bind(c);
  c.rank = (floors, me, ax, az, hold) => {
    c.each = each; c.total = total;
    try { rank(floors, me, ax, az, hold); } finally { wide(); }
    const f = floors.find((g) => g.l.level === ask.level);
    full = !!f && f.all.length > each;
    if (f && full) {
      const others = floors.reduce((n, g) => n + (g === f ? 0 : g.quota), 0);
      const room = ask.level === c.here ? total + extra - others : f.quota ? f.quota + extra : 0;
      f.quota = Math.max(f.quota, Math.min(f.all.length, most, room));
    }
    follow();
  };
  c.open = (l, here, seen) => {
    const close = enter(l, here, seen);
    if (l.level !== ask.level || !c.floors.has(l.level)) return close;
    open = true; follow();
    return () => { close(); open = false; follow(); };
  };
}
