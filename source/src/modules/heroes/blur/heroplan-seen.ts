
import type { AssetEntry } from '../../../core/assets.ts';
import type { Budget, Level } from '../budget.ts';
import { HALLS, SHOPS, type Seen } from './heroplan-seen-table.ts';

export const SIGHT = {
  quiet: 2, plain: 7,
  near: 50, far: 140,
  hold: 1.3,
  memory: 0.85,
  faint: 2.5, least: 70, cut: 100,
  share: 15, street: 60, shop: 6,
  usual: 5,
};
export const SIGHT_SHORT = { near: 50, far: 100 };

const FACING = /^(illini_union|foellinger|lincoln_hall|english_building)$/, FACING_LEAST = 6;

interface Sight {   size: number;   band: number;   reach: number; authored: number;   apart: boolean }
const APART = 40;
const noted = new Set<WeakRef<Level>>();
let walking = true;
const sights = new WeakMap<Level, Sight>();

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function lookup(table: Seen, id: string, revision: unknown) {
  const rows = Object.hasOwn(table, id) ? table[id] : undefined;
  if (!rows?.length) return null;
  const hit = rows.find((r) => r[0] === revision);
  return { v: (hit ?? rows[rows.length - 1])[1], exact: !!hit };
}

function note(o: Level, size: number, band: number, reach: number) {
  const apart = o.reach < APART && reach >= APART;
  const s = { size, band, reach, authored: o.reach, apart };
  sights.set(o, s);
  if (apart) return;
  noted.add(new WeakRef(o));
  o.reach = reachNow(s);
}

export function noteSight(o: Level, e: AssetEntry, b: Budget) {
  if (o.tier !== 0 || b.ahead !== Infinity || b.reach < 1 || typeof e.id !== 'string') return;
  const id = e.id.replace(/^hero_/, ''), rev = e.extra?.revision;
  const shop = lookup(SHOPS, id, rev), wide = b.reach > 1;
  if (shop) {
    if (shop.v >= SIGHT.share) note(o, SIGHT.shop, SIGHT.street * b.reach, Math.max(o.reach, SIGHT.street * b.reach));
    return;
  }
  const hall = lookup(HALLS, id, rev);
  if (!hall) return;
  const size = FACING.test(id) ? Math.max(hall.v, FACING_LEAST) : hall.v;
  const { near, far } = wide ? SIGHT : SIGHT_SHORT;
  const band = near + (far - near) * clamp((size - SIGHT.quiet) / (SIGHT.plain - SIGHT.quiet));
  let reach = Math.max(o.reach, band);
  if (wide && hall.exact && size < SIGHT.faint) reach = Math.min(o.reach, SIGHT.least + (SIGHT.cut - SIGHT.least) * clamp((2 * size) / SIGHT.faint - 1));
  note(o, size, band, reach);
}

export const sightBand = (l: Level) => sights.get(l)?.band ?? 0;
export function lendReach(list: readonly { levels: Level[] }[], on: boolean) {
  for (const { levels } of list) {
    const l = levels[0], s = l && sights.get(l);
    if (s?.apart) l.reach = on ? s.reach : s.authored;
  }
}
const reachNow = (s: Sight) => (walking ? s.reach : Math.max(s.reach, s.authored));

export function sightOn(on: boolean) {
  walking = on;
  for (const r of noted) {
    const l = r.deref(), s = l && sights.get(l);
    if (l && s) l.reach = reachNow(s); else noted.delete(r);
  }
}
export const sightLead = (l: Level) => Math.sqrt(SIGHT.usual / Math.max(0.5, sights.get(l)?.size ?? SIGHT.usual));
