import type { XZ } from '../../../../core/data.ts';
import { type Appearance, firstName, nameFor } from '../../../characters/api.ts';
import { dist, type Path } from '../../graph.ts';
import type { Stop } from '../../packs/jobs/roads.ts';
import { NAMES, shuffled } from '../../packs/jobs/shift.ts';
import { kit } from '../../plan.ts';
import { wayBetween } from '../../play-popin/onward.ts';
import type { Cargo, Item, PlanCtx, Round, Setting } from './api.ts';
import { STOCK } from './cargo.ts';
import { seek, settingAt, type Seek } from './places.ts';
import { clockFor, parFor, required } from './rules.ts';
import { castLook, drawNamed, keepLook, type Namer } from '../persona.ts';

export { seek, settingAt, wayBetween };
export { clockFor, parFor };

export const POOL: Cargo[] = [...STOCK];

const used = (c: PlanCtx) => c.before.flatMap((r) => r.items);

export function pickCargo(c: PlanCtx, n: number, ok: (k: Cargo) => boolean = () => true, from: readonly Cargo[] = POOL): Cargo[] {
  const had = new Set(used(c).map((i) => i.cargo.id)), all = shuffled(from, c.rng);
  const rank = (k: Cargo) => (ok(k) ? 0 : 2) + (had.has(k.id) ? 1 : 0);
  return all.sort((a, b) => rank(a) - rank(b)).slice(0, n);
}
export const tagged = (tag: string) => (k: Cargo) => k.tags.includes(tag);

const customerNamer: Namer = (g, s, had) => firstName(g, s, NAMES.filter((n) => !had.has(n)));

export function customer(c: PlanCtx, taken: readonly { name: string }[] = [], group?: string) {
  const had = new Set([...used(c), ...taken].map((i) => i.name));
  const { name, gender } = drawNamed(customerNamer, c.rng(), { role: 'customer', group }, had);
  return { name, look: castLook(kit.student(c.rng, { outfit: c.rng() < 0.5 ? 'casual' : 'student', backpack: false }), { role: 'customer', group, gender }) };
}

export function recast<T extends { name: string; look: Appearance }>(who: T, group?: string): T {
  const look = keepLook(who.look ?? {}, { role: 'customer', name: who.name, group });
  who.look = look;
  who.name = nameFor(look.gender, look.seed ?? 0, who.name, NAMES);
  return who;
}

export function pickup(c: PlanCtx, want?: readonly Setting[], o: Seek = {}): Stop | null {
  return seek(c.roads, c.from, 70, 240, c.rng, { want, avoid: c.avoid, came: c.came, rough: c.rough, ...o });
}
export function dropoff(c: PlanCtx, at: Stop, want?: readonly Setting[], o: Seek & { near?: number; far?: number } = {}): Stop | null {
  return seek(c.roads, at.center, o.near ?? c.near, o.far ?? c.far, c.rng, { want, avoid: [...c.avoid, at.lane], anchor: c.home, came: c.from, rough: c.rough, ...o });
}
export function near(c: PlanCtx, at: XZ, lo: number, hi: number, o: Seek = {}): Stop | null {
  return seek(c.roads, at, lo, hi, c.rng, { avoid: c.avoid, rough: c.rough, ...o });
}
export const metres = (c: PlanCtx, a: XZ, b: XZ) => c.roads.length(a, b, c.rough);
export const route = (c: PlanCtx, a: XZ, b: XZ): Path | null => wayBetween(c.roads, a, b);

export function item(c: PlanCtx, cargo: Cargo, from: Stop, to: Stop, more: Partial<Item> = {}, taken: readonly Item[] = []): Item {
  const leg = to.leg && more.leg === undefined ? to.leg : metres(c, from.center, to.center);
  const it = { cargo, ...customer(c, taken, to.name), from, to, leg, ...more };
  return more.name || more.look ? recast(it, to.name) : it;
}

export function simple(c: PlanCtx, cargo: Cargo, more: Partial<Item> = {}): Item | null {
  const from = pickup(c, cargo.from);
  const to = from && dropoff(c, from, cargo.to);
  return from && to ? item(c, cargo, from, to, more) : null;
}

export function tour(c: PlanCtx, items: readonly Item[]) {
  let at = c.from, d = 0;
  for (const i of required(items)) { d += dist(at, i.from.center) < 5 ? 0 : metres(c, at, i.from.center); d += i.leg; at = i.to.center; }
  return d;
}

export function round<D = undefined>(c: PlanCtx, o: { kind: string; variant?: string; title: string; pitch: string; items: Item[]; d?: number; stops?: number; extra?: number; bed?: number; end?: Stop; data?: D }): Round<D> {
  const d = o.d ?? tour(c, o.items), stops = o.stops ?? required(o.items).length * 2, extra = o.extra ?? 0;
  return { kind: o.kind, variant: o.variant ?? 'plain', title: o.title, pitch: o.pitch, items: o.items, bed: o.bed, end: o.end, data: o.data as D,
    time: Math.ceil(clockFor(d, stops, c.level) + extra), par: Math.ceil(parFor(d, stops, c.level) + extra) };
}
