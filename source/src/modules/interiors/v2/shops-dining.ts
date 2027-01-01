import type { XZ } from '../../../core/data.ts';
import { knownKind, vocab } from '../catalog.ts';
import { itemRect, type Item } from '../furnish.ts';
import { branded, familyOf } from '../gen/brands.ts';
import { FIX, fixSrc } from '../gen/brands-fixtures.ts';
import { serviceOf, type Service } from '../gen/dining.ts';
import { clamp, inset, overlaps, rCenter } from '../geom.ts';
import { seatsOf } from '../looks/furnish-stock.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import type { Fitted } from './shops-draw.ts';
import { ahead, bit, facing, HALF_TURN, pos, QUARTER, Shop, side, type Bit } from './shops-floor.ts';

const DINING = new Set(['cafe', 'restaurant', 'dining']);
const CANTEEN = /dining_hall|food_court|cafeteria|canteen|servery|outdoor|patio|terrace|rooftop|waiting|lobby|vestibule|entry/i;
const CANTEEN_KIT = new Set(['serving_counter', 'kitchen_counter', 'menu', 'vending', 'cooler', 'trash']);
const SERVICE = /^(counter|serving_counter|bar_counter|reception|display_case)$/;
const TABLES = /^(table|cafe_table|high_table)$/;

export const seatsIn = (items: Item[]) => items.reduce((n, i) => n + seatsOf(i.kind, i.w, i.d, i.seat), 0);

export function diningOf(f: Floor, r: PRoom): Service | null {
  if (!DINING.has(r.kind) || r.area < 20 || r.area > 700) return null;
  const s = r.src, sp = s.space;
  if (/kitchen/.test(s.furnishingSet || s.kind) || CANTEEN.test(`${s.furnishingSet || s.kind} ${s.name ?? ''}`) || sp?.ceilingShape === 'open_air' || sp?.density === 'sparse') return null;
  const q = branded(r);
  if (q && q.role !== 'keep') {
    if (familyOf(q.brand) !== 'food' || (q.role !== 'whole' && q.role !== 'dine') || q.brand.p === 'carry') return null;
    return q.brand.p === 'sit' || q.brand.p === 'hotpot' ? 'sit' : 'quick';
  }
  const t = s.tenant ? f.opts.tenant?.(s.tenant) : undefined;
  if (s.tenant && !t) return null;
  return serviceOf(t, r.kind);
}

export function starved(r: PRoom, items: Item[]) {
  const sp = r.src.space, asked = sp?.seats, q = branded(r);
  const open = items.reduce((s, i) => s + (i.solid && i.y < 0.5 ? i.w * i.d : 0), 0) < r.area * 0.13;
  const per = q?.brand.has.has('few') ? 16 : r.kind === 'cafe' && r.area >= 50 && open ? 7.5 : 10;
  return seatsIn(items) < Math.min(asked ? asked * 0.35 : Infinity, r.area / per);
}

export function thin(r: PRoom, service: Service, items: Item[]) {
  const q = branded(r);
  if (service !== 'sit' || r.area < 80 || (q && q.role !== 'keep')) return false;
  const n = seatsIn(items), asked = r.src.space?.seats;
  return n < r.area / 4.3 && (!asked || n < asked * 0.7) && items.reduce((s, i) => s + (i.solid && i.y < 0.5 ? i.w * i.d : 0), 0) < r.area * 0.13;
}

export function seatDiners(f: Floor, r: PRoom, service: Service, was: Laid, topUp = false): Laid | undefined {
  const sp = r.src.space, q = branded(r), own = q && q.role !== 'keep' ? q : undefined;
  const authored = !!sp && !sp.derived && !topUp;
  const asked = (sp?.furniture ?? []).map((p) => ({ ...p, k: knownKind(p.kind) ?? vocab(p.kind) }));
  const asks = (k: string) => asked.find((p) => p.k === k);
  const drop = (i: Item) => authored && ((CANTEEN_KIT.has(i.kind) && (r.kind === 'dining' || service === 'sit') && !asks(i.kind)) || (TABLES.test(i.kind) && !was.items.some((c) => c.seat && Math.hypot(c.x - i.x, c.z - i.z) < Math.max(i.w, i.d) / 2 + 0.8)) || (i.kind === 'counter' && service === 'sit' && !asks('counter')));
  const had = was.items.filter((i) => !drop(i));
  const S = new Shop(f, r, had);
  S.c = 0x6a4a34; S.c2 = 0x8a6a4a;
  for (const i of had) if (i.solid && (SERVICE.test(i.kind) || (topUp && /host/.test(i.src ?? '')))) S.reserve(inset(itemRect(i), topUp && !SERVICE.test(i.kind) ? -0.9 : -1.3));

  const fix = (what: string): Fitted => { const d = FIX[what], [w, h, dp] = d.s; return { kind: d.k, x: 0, z: 0, y: 0, yaw: 0, w, h, d: dp, solid: !d.ghost, seat: d.seat, tint: 0, room: r.i, fix: fixSrc(what, own!.brand) }; };
  const like = (re: RegExp) => { const i = had.find((x) => re.test(x.kind) && x.y < 0.1); return i ? ({ ...i, tint: 0 } as Fitted) : undefined; };
  const pick = (k: string, id: string): Fitted => { const a = asks(k)?.asset; return S.model(k, a && f.exact(a, k) ? a : id); };
  const kit = (n: 0 | 1, what: string) => { const id = own!.brand.kit?.[n], a = id && (id.startsWith('furn_') ? id : `furn_com_${id}`); return a && f.exact(a, FIX[what].k) ? S.model(FIX[what].k, a) : fix(what); };

  const chair = own ? like(/^chair$/) ?? (own.brand.seat?.[2] ? fix('chair') : kit(0, 'chair')) : authored ? pick('chair', 'furn_com_chair_wood_slat') : like(/^chair$/) ?? S.model('chair');
  const two = own ? like(/^(cafe_table|table)$/) ?? kit(1, 'table') : authored ? pick('cafe_table', 'furn_com_table_bistro_round') : like(/^cafe_table$/) ?? S.model('cafe_table');
  const four = own ? two : authored ? pick('table', 'furn_com_table_four_top') : like(/^table$/) ?? S.model('table', 'furn_com_table_four_top');
  const stool = pick('stool', 'furn_com_stool_bar');

  const chairs = (t: Fitted, all: boolean, c: Fitted = chair): Bit[] => {
    const n = Math.max(1, Math.floor(t.w / 0.7 + 0.3)), off = t.d / 2 + 0.3, out: Bit[] = [];
    for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * t.w; out.push(bit(c, x, off, HALF_TURN), bit(c, x, -off)); }
    if (all && n === 1) out.push(bit(c, t.w / 2 + 0.3, 0, -QUARTER), bit(c, -(t.w / 2 + 0.3), 0, QUARTER));
    return out;
  };

  let seats = seatsIn(had);
  const cafe = r.kind === 'cafe' && service !== 'sit';
  const goal = Math.min(sp?.seats ?? Infinity, Math.round(clamp(r.area / (service === 'sit' ? 3.5 : own?.brand.has.has('few') ? 8 : cafe ? 4.5 : 5), 6, S.low ? 32 : 56)));
  let g0 = 0;
  const took = (g: Fitted[] | null) => {
    if (!g) return 0;
    seats += seatsIn(g);
    const s = g.find((i) => i.seat);
    if (s && g0++ % 4 === 1 && g0 < 14) S.sit(s);
    return 1;
  };

  if (authored) {
    const bar = sp.features?.find((x) => x.feature === 'bar');
    if ((bar || asks('back_bar')) && !had.some((i) => i.kind === 'bar_counter')) {
      const bc = pick('bar_counter', 'furn_com_bar_counter'), bb = pick('back_bar', 'furn_com_back_bar'), n = bc.w < 3 ? 2 : 1, W = bc.w * n, z = bb.d / 2 + 1.0 + bc.d / 2;
      const set: Bit[] = [bit(bb), ...Array.from({ length: n }, (_, i) => bit(bc, ((i + 0.5) / n - 0.5) * W, z))];
      for (let x = -W / 2 + 0.5; x < W / 2 - 0.3; x += 0.8) set.push(bit(stool, x, z + bc.d / 2 + 0.35, HALF_TURN, true));
      const g = S.near(set, S.at(0, S.D), { front: 0.8 }) ?? S.near(set, S.at(0, S.D), { front: 0.6, glass: true });
      if (g) { took(g); S.person(ahead(pos(g[0]), facing(g[0]), bb.d / 2 + 0.5), facing(g[0])); }
    }
    const booth = asks('booth');
    if (booth) { const b = pick('booth', 'furn_com_booth_restaurant'); S.along(() => [bit(b)], b.w + 0.1, Math.min(booth.count ?? 4, 8, Math.ceil(goal / 8)), S.flanks(), { glass: true, front: 0.9, each: took }); }
    const alone = !f.plan.rooms.some((o) => o !== r && o.src.tenant === r.src.tenant && /counter|bar|cafe|restaurant|dining/.test(o.kind));
    if (alone && service === 'sit' && !/private|party/i.test(r.src.name ?? '') && !had.some((i) => SERVICE.test(i.kind) || /host/.test(i.src ?? ''))) {
      const h = S.open([bit(S.kit('host'))], ahead(S.entry, S.inward, 2.2), [[-S.inward[0], -S.inward[1]]], 0.6, 4);
      if (h) S.person(ahead(pos(h[0]), facing(h[0]), -0.7), facing(h[0]));
    }
  }

  if (cafe && r.area >= 80) {
    const c = rCenter(r.inner), T = own && !own.brand.kit ? fix('long') : S.model('table', 'furn_com_table_communal');
    if (!had.some((i) => i.kind === 'table' && i.w > 1.8)) took(S.open([bit(T), ...chairs(T, false)], c, [S.inward, side(S.inward)], 0.8, 8));
    if (!had.some((i) => i.kind === 'sofa')) {
      const sofa = own ? fix('sofa') : S.model('sofa', 'furn_home_loveseat'), low = own ? fix('lowtable') : S.model('coffee_table', 'furn_home_coffee_table'), arm = own ? fix('lounge') : S.model('armchair', 'furn_home_armchair');
      took(S.near([bit(sofa), bit(low, 0, 1.1), bit(arm, 0, 2.2, HALF_TURN, true)], S.at(S.W / 2, S.D * 0.6), { glass: true, gap: 0.5, front: 0.5 }));
    }
  }

  if (topUp) {
    const T = like(/^table$/) ?? two, want = Math.min(sp?.seats ?? Infinity, seats + 24, Math.round(r.area / 3.2));
    const full = [bit(T), ...chairs(T, T.w < 1.15)], small = [bit(two), ...chairs(two, false)];
    const taken = had.filter((i) => i.solid).map(pos);
    for (let i = 0; i < 10 && seats < want; i++) {
      let best: XZ | null = null, far = 1.2;
      for (const p of S.spots(rCenter(r.inner), 1, 30)) {
        const k = Math.min(...taken.map((o) => Math.hypot(o[0] - p[0], o[1] - p[1])));
        if (k > far) { far = k; best = p; }
      }
      if (!best) break;
      const g = S.open(full, best, [S.inward, side(S.inward)], 0.7, 2.5) ?? S.open(small, best, [S.inward, side(S.inward)], 0.6, 2.5);
      taken.push(g ? pos(g[0]) : best);
      took(g);
    }
    if (seats < seatsIn(was.items) + 4) return undefined;
    return { items: [...had, ...S.items], npcs: [...was.npcs.filter((n) => n.role === 'sit' || S.clear({ x0: n.x - 0.25, x1: n.x + 0.25, z0: n.z - 0.25, z1: n.z + 0.25 })), ...S.npcs] };
  }

  for (const t of had) {
    if (!TABLES.test(t.kind) || had.some((c) => c.seat && overlaps(inset(itemRect(t), -0.6), itemRect(c)))) continue;
    for (const b of chairs(t, false, t.kind === 'high_table' ? stool : chair)) took(S.put([b], pos(t), facing(t)));
  }

  const long = four.w > 1.6, big = service === 'sit' || !!asks('table');
  const face: XZ = S.D > S.W ? side(S.inward) : S.inward;
  const set = (t: Fitted, all: boolean) => [bit(t), ...chairs(t, all)];
  if (long) S.grid(() => set(four, false), face === S.inward ? four.w + 1.2 : four.d + 2.4, face === S.inward ? four.d + 2.4 : four.w + 1.2, Math.ceil((goal - seats) / 6), { f: face, gap: 0.6, each: took });
  const main = big && !long ? four : two, all = big && !long && main.w < 1.15;
  const pitch = all ? 2.9 : 2.5;
  if (seats < goal) S.grid(() => set(main, all), pitch, pitch, Math.ceil((goal - seats) / (all ? 4 : 2)), { f: face, gap: 0.5, each: took });
  if (seats < goal * 0.7) S.along(() => [bit(two), bit(chair, two.w / 2 + 0.3, 0, -QUARTER), bit(chair, -(two.w / 2 + 0.3), 0, QUARTER)], 2.8, Math.ceil((goal - seats) / 2), S.flanks(), { off: 0.1, glass: true, gap: 0.4, front: 0.6, each: took });
  for (let i = 0; i < 12 && seats < goal * 0.7; i++) if (!took(S.open(set(two, false), rCenter(r.inner), [face, side(face)], 0.6, 20))) break;

  if (seats < seatsIn(was.items) + 4) return undefined;
  const npcs = was.npcs.filter((n) => (authored && n.role === 'staff' ? false : n.role === 'sit' ? had.some((i) => i.x === n.x && i.z === n.z) : S.clear({ x0: n.x - 0.25, x1: n.x + 0.25, z0: n.z - 0.25, z1: n.z + 0.25 })));
  return { items: [...had, ...S.items], npcs: [...npcs, ...S.npcs] };
}
