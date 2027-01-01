import type { Business } from '../../../core/data.ts';
import type { Look } from '../character.ts';
import { branded } from '../gen/brands.ts';
import { zoneOf } from '../gen/spacing.ts';
import { curated } from '../gen/wares.ts';
import { rd, rw } from '../geom.ts';
import { isBackstage, type PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { craftOf, furnishCraft, type Craft } from './shops-craft.ts';
import { diningOf, seatDiners, starved, thin } from './shops-dining.ts';
import { Shop } from './shops-floor.ts';
import { stockMarket } from './shops-market.ts';
import { stockRetail } from './shops-retail.ts';
import { careOf, furnishCare, type Care, type Part } from './shops-salon.ts';

const KINDS = new Set(['salon', 'clinic', 'studio', 'workshop', 'office', 'open_office', 'cafe', 'restaurant', 'dining', 'shop', 'counter']);
const CARE_ROOMS = new Set(['salon', 'clinic', 'studio']);
const words = (r: PRoom) => `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
const trade = (t: Business) => `${t.subcategory ?? ''}`.toLowerCase();
const beside = (f: Floor, r: PRoom) => r.doors.map((d) => f.plan.rooms[d.a === r.i ? d.b : d.a]).filter((q): q is PRoom => !!q);
const floors = new WeakMap<PRoom, Look>();
const FLOOR: Partial<Record<Care, Look>> = {
  hair: { floor: 'luxury_vinyl_plank', fc: 0xc8a880 }, nails: { floor: 'tile_large_light', fc: 0xe4dcd4 },
  tattoo: { floor: 'polished_concrete', fc: 0x8a847e }, spa: { floor: 'hardwood', fc: 0xa88460, wc: 0xe6dccb }, tan: { floor: 'luxury_vinyl_plank', fc: 0xd8c0a0 },
};
const SOFT: Look = { floor: 'hardwood', fc: 0xb08c68 }, HARD: Look = { floor: 'polished_concrete', fc: 0xa8a49c };
const owner = (f: Floor, r: PRoom) => (r.src.tenant ? f.opts.tenant?.(r.src.tenant) : undefined);

function open(f: Floor, r: PRoom) {
  const s = r.src;
  return KINDS.has(r.kind) && r.area >= 10 && Math.min(rw(r.inner), rd(r.inner)) >= 2.2 && !s.unit && !s.home && !Array.isArray(s.furniture) && !r.look?.set && !r.faces && !zoneOf(r) && !curated(f.plan, r) && !sportOf(s, r.kind);
}

function host(f: Floor, r: PRoom): Business | undefined {
  const near = [...new Set(beside(f, r).map((q) => owner(f, q)).filter((t): t is Business => !!t))];
  if (near.length) return near.length === 1 ? near[0] : undefined;
  return f.tenants.length === 1 ? f.tenants[0] : undefined;
}

function care(f: Floor, r: PRoom, t: Business | undefined, usual: () => Laid): Laid | undefined {
  if (!CARE_ROOMS.has(r.kind) || (t ? t.category !== 'salon' : r.kind !== 'salon' || r.src.tenant)) return undefined;
  if (/former|vacant/.test(words(r)) || (!t && /or studio/.test(words(r)))) return undefined;
  const sp = r.src.space;
  let had = -1;
  if (sp && !sp.derived) {
    const asked = sp.furniture?.find((p) => /salon|barber/.test(p.kind))?.count ?? 0;
    if (asked < 2) return undefined;
    had = usual().items.filter((i) => i.kind === 'salon_chair').length;
    if (had * 2 > asked) return undefined;
  }
  const text = `${t ? trade(t) : ''} ${words(r)}`.trim();
  let kind = careOf(t?.subcategory ? trade(t) : `${words(r)} ${t?.name ?? ''}`);
  if (r.kind === 'clinic' && (kind === 'hair' || kind === 'barber')) kind = 'spa';
  let part: Part = 'whole';
  const kin = t ? f.plan.rooms.filter((q) => q.reached && CARE_ROOMS.has(q.kind) && owner(f, q)?.id === t.id) : [r];
  const priv = (q: PRoom) => q.kind === 'clinic' && (kin.length > 1 || (q.area < 40 && !q.doors.some((d) => d.kind === 'exit')));
  if (priv(r)) part = 'cell';
  else if (kin.length > 1) {
    const rank = (q: PRoom) => (q.doors.some((d) => d.kind === 'exit') ? 1000 : 0) + (/reception|lobby|waiting/.test(words(q)) ? 500 : 0) + q.area;
    const lead = kin.filter((q) => !priv(q)).sort((a, b) => rank(b) - rank(a))[0];
    part = lead !== r ? 'back' : kin.some(priv) && (kind === 'spa' || kind === 'tan') ? 'front' : 'whole';
  }
  const S = new Shop(f, r);
  if (furnishCare(S, kind, part, kin.length > 1 ? '' : text) <= had) return undefined;
  const look = FLOOR[kind];
  if (!sp && look) floors.set(r, look);
  return S.laid();
}

function craft(f: Floor, r: PRoom, t: Business | undefined): Laid | undefined {
  if (r.src.space && !r.src.space.derived) return undefined;
  const raw = String(r.src.furnishingSet || r.src.kind);
  let what: Craft | undefined, serves = false;
  if (r.kind === 'workshop') {
    if (!/^workshop$/.test(raw) || r.area > 400 || /brew|roast|harvest|smoke|meat|butcher|kiln|spray|lease|vacant/.test(words(r))) return undefined;
    const h = t ?? host(f, r);
    if (h && !/^(service|store)$/.test(h.category)) return undefined;
    if (!h && !/commercial|retail/.test(`${f.use} ${f.b.kind}`)) return undefined;
    const named = craftOf(words(r)), owned = h ? craftOf(trade(h)) : undefined;
    what = named && named !== 'repair' ? named : owned ?? named;
    if (what === 'reading') return undefined;
    serves = !!t && r.doors.some((d) => d.kind === 'exit') && !beside(f, r).some((q) => !isBackstage(q.kind) && /shop|counter|lobby/.test(q.kind));
  } else if (t?.category === 'service' && (r.kind === 'clinic' || ((r.kind === 'office' || r.kind === 'open_office') && f.generated && r.src.name !== 'Office'))) {
    what = craftOf(trade(t));
    if ((what === 'reading') !== (r.kind === 'clinic')) return undefined;
    serves = what !== 'reading';
  }
  if (!what) return undefined;
  const S = new Shop(f, r);
  if (!furnishCraft(S, what, serves)) return undefined;
  if (r.kind !== 'workshop') floors.set(r, /sewing|apparel|jewel|reading|craft|floral/.test(what) ? SOFT : HARD);
  return S.laid();
}

export const pass: Pass = {
  room(f, r, usual) {
    if (!open(f, r)) return undefined;
    if (r.kind === 'shop' || r.kind === 'counter') return stockMarket(f, r, usual) ?? stockRetail(f, r, usual);
    const q = branded(r), service = diningOf(f, r);
    if (service) {
      const was = usual();
      return (starved(r, was.items) ? seatDiners(f, r, service, was) : thin(r, service, was.items) ? seatDiners(f, r, service, was, true) : undefined) ?? was;
    }
    if (q) return undefined;
    const t = owner(f, r);
    return care(f, r, t, usual) ?? craft(f, r, t);
  },
  finish(_f, r, fin, finishFor) {
    const look = floors.get(r);
    return look && !r.src.floorMaterial ? finishFor(r, { ...fin.look, fc: undefined, fc2: undefined, weave: undefined, ...look }) : undefined;
  },
};
