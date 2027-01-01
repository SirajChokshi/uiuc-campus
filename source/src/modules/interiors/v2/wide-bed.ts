
import type { Item } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { clearApproaches } from '../gen/ease-clear.ts';
import type { PRoom } from '../plan.ts';
import { typeName } from './adopt.ts';
import { claimedBy } from './claimed.ts';
import { odd } from './homes-furnish.ts';
import { hold } from './kits-held.ts';
import type { Floor, Laid } from './pass.ts';
import { purposeOf } from './sense-purpose.ts';
import { groupOf } from './tpl-home.ts';
import { drawBoards, finishHotel, hotel, lackingHotel, unboard } from './wide-bed-hotel.ts';
import { isArt, isBed, isDesk, isLamp, isSeat, isStore } from './wide-bed-fit.ts';
import { arrange, ordinary } from './wide-bed-room.ts';
import type { Lane } from './wide.ts';

export const done = new WeakMap<PRoom, string>();

export function lacking(r: PRoom, items: Item[]): string[] {
  const miss: string[] = [];
  const beds = items.filter(isBed);
  if (!beds.length) return ['bed'];
  const near = (a: Item, b: Item, d: number) => Math.hypot(a.x - b.x, a.z - b.z) < d;
  const works = items.some((d) => isDesk(d) && items.some((c) => isSeat(c) && near(c, d, 1.3)));
  const bedside = items.some((i) => i.kind === 'nightstand' && beds.some((b) => near(i, b, 2)));
  if (!works) miss.push('desk');
  if (!items.some(isStore) && !(bedside && r.area < 10)) miss.push('storage');
  if (!bedside && r.area >= 12) miss.push('nightstand');
  if (!items.some(isArt)) miss.push('art');
  if (!items.some(isLamp)) miss.push('lamp');
  const cover = items.filter((i) => i.solid).reduce((s, i) => s + i.w * i.d, 0) / r.area;
  if (cover < 0.18 || cover > 0.62) miss.push('cover');
  return miss;
}

function suits(f: Floor, r: PRoom) {
  const s = r.src, sp = s.space;
  if (typeName(r, f) !== 'bedroom' || r.area < 7 || r.area > 30 || !f.opts.modelOf) return false;
  if (Array.isArray(s.furniture) || s.furnishingSet || r.faces || r.look?.set || r.look?.classic || odd(r) || curated(f.plan, r)) return false;
  const b = branded(r), by = claimedBy(f.plan, r.i);
  if ((b && b.role !== 'keep') || (by && by !== 'homes') || f.opts.local?.(r).length) return false;
  if (sp && !sp.derived && (!sp.shared || !partOf(r) || sp.features?.length || !ordinary(r))) return false;
  if (/bunk|patient|sleep lab|observ|nursery|crib/i.test(`${s.name ?? ''} ${s.use ?? ''}`)) return false;
  return purposeOf(f, r).id === 'bedroom';
}

function guest(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  const s = r.src, sp = s.space, by = claimedBy(f.plan, r.i);
  if (!f.opts.modelOf || Array.isArray(s.furniture) || r.faces || r.look?.set || r.look?.classic || odd(r) || curated(f.plan, r)) return undefined;
  if (branded(r) || (by && by !== 'homes') || f.opts.local?.(r).length || (sp && !sp.derived)) return undefined;
  const items = hotel(f, r, laid.items);
  if (!items) return undefined;
  if (lackingHotel(r, clearApproaches(f.plan, items)).length) { unboard(f, r); return undefined; }
  const was = new Set(laid.items.map((i) => i.model));
  for (const i of items) if (i.model && !was.has(i.model)) hold(f.plan, r.i, i.model);
  done.set(r, 'hotel');
  return { items, npcs: laid.npcs };
}

function mend(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  if (r.kind === 'bedroom' && groupOf(f, r) === 'hotel') return guest(f, r, laid);
  if (!suits(f, r)) return undefined;
  const got = arrange(f, r, laid.items);
  if (!got || lacking(r, clearApproaches(f.plan, got.items)).length) return undefined;
  for (const i of got.items) if (i.model) hold(f.plan, r.i, i.model);
  done.set(r, got.how);
  return { items: got.items, npcs: got.how === 'laid' ? [] : laid.npcs };
}

export const lane: Lane = { mend, after: { finish: finishHotel, draw: drawBoards } };
