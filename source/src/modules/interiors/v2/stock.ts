import { itemRect, type Item } from '../furnish.ts';
import { branded, familyOf, type Branded } from '../gen/brands.ts';
import { tradeIn, type Trade } from '../gen/wares.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { inwardOf } from '../gen/spacing.ts';
import { inPoly, inRect } from '../geom.ts';
import { wayIn } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { deptOf, marketOf, zonesOf, type Dept, type Market, type Zone } from './stock-depts.ts';
import { built, fillable, lounge, moreOf, topUp } from './stock-fill.ts';
import type { Line } from './stock-goods.ts';
import { boutique, isMannequin, isPantry, isSpirit, pantry, redress, spirit } from './stock-campus.ts';
import { dispensary, relayout } from './stock-layout.ts';
import { isRepair, tagGoods } from './stock-lines.ts';
import { shopTrade } from './stock-trades.ts';
import { care, careOf } from './stock-care.ts';
import { heldFor } from './tpl-shops-held.ts';

type Fixed = Item & { fix?: string };
type Swap = [string, Line] | string;
type Role = 'shelf' | 'aisle' | 'cold' | 'chest' | 'fridge' | 'vitrine' | 'table' | 'till';
type Stock = Partial<Record<Role, Swap[]>>;

const S = (what: string, ...l: Line[]): Swap[] => l.map((x) => [what, x]);

function stockFor(type: string, text: string): Stock | undefined {
  const steel = (...l: Line[]): Stock => ({ shelf: S('wall', ...l), aisle: S('gondola', ...l) });
  const wood = (...l: Line[]): Stock => ({ shelf: S('shelf', ...l), aisle: S('aisle', ...l) });
  switch (type) {
    case 'butcher': return { shelf: S('shelf', 'deli'), aisle: [['bunker', 'meat'], ['aisle', 'deli'], ['bunker', 'deli']], cold: S('chiller', 'meat', 'meat', 'deli'), chest: S('bunker', 'meat'), fridge: S('cooler', 'meat'), vitrine: S('case', 'meat'), table: S('serve', 'meat') };
    case 'liquor store': return /convenience|food/.test(text) ? undefined : wood('liquor', 'wine', 'liquor', 'beer');
    case 'specialty food': { const l: Line | undefined = /refill|zero.?waste/.test(text) ? 'refill' : /\btea\b/.test(text) ? 'tea' : /coffee|roast/.test(text) ? 'coffee' : /chocolate|candy/.test(text) ? 'chocolate' : /olive|vinegar/.test(text) ? 'olive' : /gourmet/.test(text) ? 'bottles' : undefined; return l && { ...wood(l), table: S('stand', l) }; }
    case 'pharmacy': return steel('remedies', 'care', 'remedies', 'beauty');
    case 'beauty supply': return { ...steel('beauty', 'care'), vitrine: S('case', 'beauty'), table: S('stand', 'beauty') };
    case 'pet shop': return /aquari|fish|reef|tropic/.test(text) ? { shelf: [['tanks', 'aqua'], ['wall', 'aqua']], aisle: S('gondola', 'pets', 'aqua') } : steel('pets');
    case 'smoke shop': { const l: Line = /dispensar|cannabis|nuera/.test(text) ? 'herb' : /cigar/.test(text) ? 'tobacco' : 'pipes'; return { ...wood(l), vitrine: S('case', l), table: S('case', l) }; }
    case 'jeweler': { const l: Line = /optic|eyewear/.test(text) ? 'frames' : /coin|bullion/.test(text) ? 'coins' : 'jewelry'; return { shelf: S('cabinet', l), aisle: S('case', l), fridge: S('cabinet', l), vitrine: S('case', l), table: S('case', l) }; }
    case 'pawn shop': return { ...wood('devices', 'tools'), vitrine: S('cabinet', 'devices'), table: S('case', 'jewelry') };
    case 'video game store': return { ...wood('video'), vitrine: S('case', 'video'), table: S('stand', 'video') };
    case 'game store': return { ...wood('games'), vitrine: S('case', 'cards'), table: S('stand', 'games') };
    case 'campus bookstore': return { aisle: S('aisle', 'stationery', 'cloth') };
    case 'bookstore': return /comic/.test(text) ? { ...wood('comics'), table: S('bin', 'comics') } : undefined;
    case 'electronics store': return { ...steel('devices'), vitrine: S('case', 'devices'), table: S('table', 'devices') };
    case 'music store': return wood('music');
    case 'record store': return { ...wood('media'), table: S('bin', 'media') };
    case 'bike shop': return wood('gear');
    case 'paint store': return { ...steel('paint'), table: S('table', 'paint') };
    case 'hardware and supply': return /locksmith/.test(text) ? steel('locks') : /auto/.test(text) ? steel('auto', 'oil') : /hardware|tool/.test(text) ? steel('tools', 'plumbing', 'paint') : undefined;
    case 'electrical supply': return steel('bulbs');
    case 'appliance store': return steel('machines');
    case 'print shop': return steel('print');
    case 'medical supply': return steel('remedies');
    case 'art supply': return wood('stationery');
    case 'gift shop': return { ...wood('gifts'), vitrine: S('case', 'crafts'), table: S('stand', 'gifts') };
    case 'metaphysical': return { ...wood('mystic'), vitrine: S('case', 'mystic'), table: S('stand', 'mystic') };
    case 'clothing store': case 'skate shop': case 'thrift store': return { ...wood('cloth'), aisle: ['furn_com_display_table'] };
    case 'yarn and crafts': return { ...wood('yarn'), table: S('table', 'yarn') };
    case 'florist': return { ...wood('flowers'), table: S('table', 'flowers') };
    case 'plant shop': return { ...wood('plants'), table: S('table', 'plants') };
    default: return undefined;
  }
}

const roleOf = (it: Fixed): Role | undefined => {
  const m = it.model?.split('|')[0] ?? '';
  if (!m || it.y > 0.3) return undefined;
  if (/com_shelf_gondola/.test(m)) return 'aisle';
  if (/com_shelf_wall|util_storage_shelf|util_cubbies/.test(m)) return 'shelf';
  if (/open_cooler/.test(m)) return 'cold';
  if (/chest_freezer/.test(m)) return 'chest';
  if (/fridge_display|home_fridge/.test(m)) return 'fridge';
  if (/vitrine_museum|trophy_case/.test(m)) return 'vitrine';
  if (/com_display_table/.test(m)) return 'table';
  if (/com_checkout_counter/.test(m)) return 'till';
  return undefined;
};

const WOODS = [0x7a5236, 0xa87c50, 0x5a3c2a, 0xc8a074];
const DEPT: Record<Dept, Stock> = {
  produce: { aisle: ['furn_com_produce_stand'], shelf: [['chiller', 'garden']] },
  dairy: { aisle: S('cooler', 'frozen'), shelf: S('cooler', 'dairy') },
  meat: { aisle: S('bunker', 'meat'), shelf: S('chiller', 'meat'), cold: S('chiller', 'meat') },
  drinks: { aisle: S('gondola', 'wine', 'beer'), shelf: S('wall', 'wine') },
  bakery: { aisle: [['table', 'bread'], 'furn_com_pastry_case'], shelf: S('shelf', 'bread') },
  deli: { aisle: ['furn_com_salad_bar', ['bunker', 'deli']], shelf: S('chiller', 'deli'), cold: S('chiller', 'deli') },
  floral: { aisle: S('table', 'flowers'), shelf: S('cooler', 'flowers') },
  pharmacy: { aisle: S('gondola', 'rx'), shelf: S('wall', 'rx') },
};

function swap(f: Floor, it: Fixed, to: Swap, c: number, k: number): Fixed {
  if (typeof to === 'string') {
    const kind = to.includes('salad') ? 'table' : to.includes('pastry') ? 'display_case' : 'display_table', m = f.exact(to, kind);
    if (!m) return it;
    const [w, h, d] = m.def.size;
    return { ...it, kind, src: to, model: m.key, fix: undefined, w, h, d, parts: m.def.parts };
  }
  const [what, l] = to, out: Fixed = { ...it, model: undefined, parts: undefined, src: it.kind, fix: `stock:${what}:${l}:${c.toString(16)}`, tint: (k * 5) % 12 };
  if (what === 'table' || what === 'bunker') { out.w = Math.min(it.w, 2.2); out.d = Math.max(it.d, 1.0); out.h = 0.9; }
  if (what === 'stand' || what === 'bin') { out.w = Math.min(Math.max(it.w, 1.3), 2.4); out.d = Math.min(Math.max(it.d, 0.9), 1.0); out.h = 0.85; }
  if (what === 'cabinet') { out.h = 2.0; out.d = Math.min(it.d, 0.55); }
  if (what === 'serve') out.h = 1.25;
  if (what === 'till') { out.w = Math.min(it.w, 2.4); out.d = Math.min(it.d, 0.75); out.h = 1.0; }
  if (what === 'sacks') { out.w = Math.min(it.w, 1.4); out.d = Math.min(it.d, 0.95); out.h = 0.85; }
  if (what === 'greens') { out.w = Math.min(it.w, 2.0); out.d = Math.max(it.d, 1.0); out.h = 1.0; }
  if (what === 'chiller') out.h = 2.0;
  if (what === 'cooler') out.h = 2.1;
  if (what === 'case') { out.h = 1.02; out.kind = 'display_case'; out.src = 'display_case'; }
  return out;
}

function apply(f: Floor, items: Fixed[], st: Stock, c: number, out: Map<Item, Fixed>) {
  const order = items.slice().sort((a, b) => Math.round(a.x / 3) - Math.round(b.x / 3) || a.z - b.z), seen: Record<string, number> = {}, all: Record<string, number> = {};
  for (const it of order) { const r = roleOf(it); if (r) all[r] = (all[r] ?? 0) + 1; }
  for (const it of order) {
    const r = roleOf(it), l = r && st[r];
    if (!r || !l) continue;
    const k = (seen[r] = (seen[r] ?? -1) + 1);
    const mixed = r === 'cold' || l.some((q) => typeof q === 'string' || q[0] !== (l[0] as [string, Line])[0]);
    const n = swap(f, it, l[mixed ? k % l.length : Math.floor((k * l.length) / all[r])], c, k);
    if (n !== it) out.set(it, n);
  }
}

function showroom(r: PRoom, items: Fixed[], out: Map<Item, Fixed>, add: Fixed[]) {
  items.filter((i) => i.fix?.startsWith('lamps~')).forEach((it, k) => { if (k % 3 === 1) out.set(it, { ...it, fix: `floorlamps~crafts~${it.fix!.split('~')[2]}`, w: Math.min(it.w, 1.6), h: 1.7, d: Math.min(it.d, 0.8), tint: k % 12 }); });
  if (r.h < 2.9 || items.some((i) => i.kind === 'chandelier')) return;
  const drop = Math.round(Math.min(1.6, Math.max(0.6, r.h - 2.3)) * 10) / 10, q = r.inner, W = q.x1 - q.x0, D = q.z1 - q.z0;
  const pitch = Math.max(2.8, Math.sqrt(r.area / 30)), nx = Math.max(1, Math.floor((W - 1.5) / pitch)), nz = Math.max(1, Math.floor((D - 1.5) / pitch));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    add.push({ kind: 'chandelier', src: 'chandelier', x: q.x0 + (W - (nx - 1) * pitch) / 2 + i * pitch, z: q.z0 + (D - (nz - 1) * pitch) / 2 + j * pitch, y: r.h - drop, yaw: 0, w: 0.9, h: drop, d: 0.9, solid: false, tint: (i + j * 2) % 4, room: r.i, fix: 'pendant~crafts~4a4640' });
  }
}

const BIKES = ['veh_bike_road', 'veh_bike_hybrid', 'veh_bike_fixed'];
function bicycles(f: Floor, items: Fixed[], out: Map<Item, Fixed>, add: Fixed[]) {
  let n = 0;
  const bike = (it: Fixed, along: number, y: number, turn: number): Fixed | undefined => {
    const id = BIKES[n++ % BIKES.length], m = f.exact(id, 'custom');
    if (!m) return undefined;
    const [w, h, d] = m.def.size, c = Math.cos(it.yaw), s = Math.sin(it.yaw);
    return { kind: 'custom', src: id, model: m.key, parts: m.def.parts, x: it.x + along * c, z: it.z - along * s, y, yaw: it.yaw + turn, w, h, d, solid: y === 0, tint: 0, room: it.room };
  };
  for (const it of items) {
    if (it.fix?.startsWith('bikes~')) {
      const k = Math.max(1, Math.min(2, Math.floor(it.w / 0.75))), row = Array.from({ length: k }, (_, i) => bike(it, ((i + 0.5) / k - 0.5) * it.w, 0, i % 2 ? Math.PI : 0));
      if (row.every(Boolean)) { out.set(it, row[0]!); add.push(...(row.slice(1) as Fixed[])); }
    } else if (it.fix?.startsWith('bikewall~') && it.h > 2.1 && it.w >= 1.9 && n < 24) {
      const pair = [bike(it, 0, 0.15, Math.PI / 2), bike(it, 0, 1.3, -Math.PI / 2)];
      if (pair.every(Boolean)) { out.set(it, { ...it, fix: `bikewall~gear~${it.fix.split('~')[2]}~bare` }); add.push(...(pair as Fixed[])); }
    }
  }
}

function chain(f: Floor, r: PRoom, q: Branded, items: Fixed[], out: Map<Item, Fixed>, gone: Set<Item>, add: Fixed[]) {
  const b = q.brand, d = deptOf(b, r);
  if (b.p === 'pharmacy' && items.some((i) => i.fix?.startsWith('shop:'))) { drugstore(r, q, items, out); return; }
  const as = (it: Fixed): Fixed => (it.model || !it.fix ? it : { ...it, model: /^gondola@/.test(it.fix) ? 'com_shelf_gondola' : /^(wallshelf|cap)@/.test(it.fix) ? 'com_shelf_wall' : undefined });
  if (d && !(q.main && r.area > 400)) {
    const ghosts = items.map(as), got = new Map<Item, Fixed>();
    apply(f, ghosts, DEPT[d.dept], 0x9a7048, got);
    ghosts.forEach((g, i) => { const n = got.get(g); if (n && n !== g) out.set(items[i], n); });
    for (const it of items) {
      if (it.fix?.startsWith('pile@')) out.set(it, { ...it, fix: `${it.fix}@${d.dept === 'deli' ? 'deli' : 'bread'}` });
      if (it.fix?.startsWith('dip@') && /bakery|deli|meat/.test(d.dept)) out.set(it, { ...it, fix: `${it.fix}@${d.dept === 'bakery' ? 'bread' : d.dept}` });
      if (it.fix?.startsWith('over@')) out.set(it, { ...it, fix: `${it.fix}@${d.sign}` });
    }
    return;
  }
  const zones = zonesOf(b);
  if (b.id === 'sunnyside' || b.id === 'nuera' || b.id === 'pawn-king') {
    const pawn = b.id === 'pawn-king';
    items.filter((i) => i.fix?.startsWith('pile@')).forEach((it, k) => {
      if (pawn && k % 3 === 2) out.set(it, { ...it, fix: 'amps~devices~3a3a3e', w: Math.min(it.w, 1.6), d: 0.7, tint: k % 12 });
      else if (pawn || k % 3 !== 2) out.set(it, { ...swap(f, it, ['case', pawn ? (k % 2 ? 'devices' : 'jewelry') : 'herb'], pawn ? 0x3a3a3e : 0x8a6a48, k), d: Math.min(it.d, 0.7) });
    });
    if (pawn) items.filter((i) => i.fix?.startsWith('wallshelf@')).forEach((it, k) => { if (k % 3 === 1) out.set(it, { ...it, fix: k % 2 ? 'guitars~devices~5a5048' : 'screens~devices~3a3a3e', d: 0.45, tint: k % 12 }); });
  }
  if (!zones.length || items.some((i) => i.fix?.startsWith('shop:'))) return;
  const shelves = items.filter((i) => as(i).model && /com_shelf_/.test(as(i).model!));
  if (!shelves.length) return;
  const aisles = shelves.filter((i) => i.kind === 'gondola'), base = aisles.length >= 4 ? aisles : shelves;
  const g0 = base[0], fx = -Math.sin(g0.yaw), fz = -Math.cos(g0.yaw), u = (i: Item) => i.x * fx + i.z * fz;
  const us = base.map(u).sort((a, c) => a - c), n = Math.max(1, Math.min(zones.length, Math.floor(base.length / (base === aisles ? 2 : 1))));
  const cuts = Array.from({ length: n - 1 }, (_, i) => { const j = Math.round(((i + 1) * us.length) / n); return (us[j - 1] + us[j]) / 2; });
  const at = (i: Item): Zone => zones[cuts.filter((c) => u(i) > c).length];
  shelves.forEach((it, k) => {
    const z = at(it);
    if (z.line === 'keep' || out.has(it)) return;
    const what = it.fix ? it.fix.split('@')[0] : it.kind === 'gondola' ? 'gondola' : 'wallshelf';
    out.set(it, { ...it, model: undefined, src: undefined, parts: undefined, fix: `${what}@${b.id}@${b.p === 'pharmacy' && z.line === 'remedies' && (r.kind !== 'shop' || zones.length === 1) ? 'rx' : z.line}`, tint: k % 12 });
  });
  const signs = items.filter((i) => i.fix?.startsWith('over@') && Math.abs(i.w - 2) < 0.01);
  if (!signs.length) return;
  for (const s of signs) gone.add(s);
  const hung = new Set<string>(), spots: Item[] = [];
  for (const a of aisles) {
    const t = at(a).sign;
    if (!t || hung.has(t) || spots.some((o) => Math.hypot(o.x - a.x, o.z - a.z) < 4)) continue;
    hung.add(t); spots.push(a);
    add.push({ ...signs[0], x: a.x, z: a.z, fix: `over@${b.id}@${t}` });
  }
}

function freeBack(r: PRoom, it: Item, items: Item[]) {
  const bx = Math.sin(it.yaw), bz = Math.cos(it.yaw);
  return [0.3, 0.9].every((o) => {
    const x = it.x + bx * (it.d / 2 + o), z = it.z + bz * (it.d / 2 + o);
    return inPoly(r.poly, x, z) && !items.some((q) => q !== it && q.y < 1 && q.h > 0.8 && inRect(itemRect(q), x, z, 0.1));
  });
}

function drugstore(r: PRoom, q: Branded, items: Fixed[], out: Map<Item, Fixed>) {
  const b = q.brand, back = r.kind !== 'shop' || q.role === 'serve' || /pharm/i.test(r.src.kind) || !b.has.has('coolers');
  const seen: Record<string, number> = {};
  items.slice().sort((m, n) => Math.round(m.x / 3) - Math.round(n.x / 3) || m.z - n.z).forEach((it) => {
    const what = it.fix?.split(/[:@]/)[1] ?? '', kind = it.fix?.split('@')[0] ?? '';
    if (/^shop:(meds|medwall|care|carewall):/.test(it.fix ?? '')) {
      const k = (seen[what] = (seen[what] ?? -1) + 1);
      const both = what.endsWith('wall') && it.d >= 0.55 && freeBack(r, it, items);
      out.set(it, { ...it, tint: k % 12, fix: both ? `${it.fix}:${back ? 'rx' : ''}:both` : back ? `${it.fix}:rx` : it.fix });
    } else if (!it.model && /^(gondola|wallshelf|cap)$/.test(kind)) {
      const k = (seen[kind] = (seen[kind] ?? -1) + 1);
      const l: Line = back ? 'rx' : kind === 'cap' ? (['snacks', 'care', 'household', 'remedies'] as Line[])[k % 4] : 'snacks';
      out.set(it, { ...it, fix: `${kind !== 'gondola' && it.d >= 0.55 && freeBack(r, it, items) ? 'gondola' : kind}@${b.id}@${l}`, tint: k % 12 });
    }
  });
}

function market(f: Floor, r: PRoom, m: Market, items: Fixed[], npcs: Laid['npcs'], out: Map<Item, Fixed>, add: Fixed[]) {
  const run = built('gondola', m.zones[0].line as Line, m.c, 'gondola', [3.0, 1.6, 0.9]), open = fillable(f, r, items);
  const front = open ? topUp(f, r, items, npcs, { wall: [], floor: [built('greens', 'chilled', m.c, 'display_table', [1.8, 1.0, 1.1]), built('sacks', m.sacks, m.c, 'display_table', [1.3, 0.85, 0.9])] }, 0.3, 2) : [];
  const extra = [...front, ...(open ? topUp(f, r, [...items, ...front], npcs, { wall: [built('wall', m.zones[0].line as Line, m.c, 'wall_shelf', [2.4, 1.9, 0.5])], floor: [run, built('sacks', m.sacks, m.c, 'display_table', [1.3, 0.85, 0.9]), built('greens', 'chilled', m.c, 'display_table', [1.8, 1.0, 1.1])] }, 0.22) : [])];
  const shelves = [...items, ...extra].filter((i) => { const k = roleOf(i); return k === 'aisle' || k === 'shelf' || /^stock:(gondola|wall):/.test(i.fix ?? ''); });
  if (shelves.length < 2) return;
  const aisles = shelves.filter((i) => i.kind === 'gondola'), g0 = aisles[0] ?? shelves[0], fx = -Math.sin(g0.yaw), fz = -Math.cos(g0.yaw), u = (i: Item) => i.x * fx + i.z * fz;
  const rows: number[] = [];
  for (const o of aisles.map(u).sort((a, b) => a - b)) if (!rows.length || o - rows[rows.length - 1] > 1) rows.push(o);
  const hung = new Map<string, Item>(), per = shelves.some((i) => i.kind !== 'gondola' && i.w < 1.5) ? 3 : 1;
  const way = wayIn(f.plan, r), door = way && inwardOf(way, r.i);
  let w = 0;
  shelves.forEach((it, k) => {
    const two = it.kind === 'gondola', added = extra.includes(it), list = added ? m.zones.filter((q) => q.line !== 'keep') : m.zones;
    const row = rows.filter((o) => o < u(it) - 1).length, own = m.zones.filter((q) => q.line !== 'keep');
    const z = two && rows.length <= own.length ? own[row] : list[(two ? row : Math.floor(w++ / per)) % list.length];
    if (z.line === 'keep') return;
    const s: Fixed = { ...swap(f, it, [two ? 'gondola' : 'wall', z.line], m.c, k), tint: k % 4 };
    if (added) Object.assign(it, s); else out.set(it, s);
    if (two && !hung.has(z.sign) && r.h >= 3 && [...hung.values()].every((o) => Math.hypot(o.x - it.x, o.z - it.z) > 4)) {
      hung.set(z.sign, it);
      const y = 2.35;
      add.push({ ...built('banner', z.line, m.c, 'board', [1.7, Math.min(r.h, 6) - y - 0.02, 0.05], `:${z.sign}`), x: it.x, z: it.z, y, yaw: door ? yawFromDir(-door[0], -door[1]) : it.yaw, solid: false, room: r.i });
    }
  });
  apply(f, items, { table: [['sacks', m.sacks], ['greens', 'chilled']] }, m.c, out);
  items.filter((i) => i.fix === 'tshp:sacks').forEach((it, k) => out.set(it, swap(f, it, ['sacks', m.sacks], m.c, k)));
  add.push(...extra);
}

const instead = (it: Fixed, what: string, l: Line, kind: string, [w, h, d]: [number, number, number], k: number): Fixed => ({ ...built(what, l, 0x6a5a4a, kind, [w, h, d]), x: it.x, z: it.z, yaw: it.yaw, room: it.room, tint: (k * 5) % 12 });

function salvage(items: Fixed[], out: Map<Item, Fixed>, gone: Set<Item>) {
  let k = 0;
  for (const it of items) {
    const what = it.fix?.split('~')[0] ?? '';
    if (/^(armchair|chair|coffee_table|lamp|rug)$/.test(it.kind)) { gone.add(it); continue; }
    if (it.kind === 'sofa' || what === 'aisle') out.set(it, it.kind === 'sofa' && k % 2 ? instead(it, 'timber', 'salvage', 'display_table', [Math.min(it.w, 2.2), 0.8, 0.8], k) : instead(it, 'doors', 'salvage', 'display_table', [Math.max(1.6, Math.min(it.w, 2.4)), 2.05, 0.8], k));
    else if (it.kind === 'table' || what === 'island') out.set(it, instead(it, 'sashes', 'salvage', 'display_table', [1.6, 1.3, 0.8], k));
    else if (/^(tv|bookshelf)$/.test(it.kind) || what === 'shelving') out.set(it, instead(it, 'doorwall', 'salvage', 'wall_shelf', [Math.max(it.w, 1.0), 2.05, 0.4], k));
    else continue;
    k++;
  }
}

function repairs(items: Fixed[], out: Map<Item, Fixed>) {
  let k = 0;
  for (const it of items) {
    const what = it.fix?.split('~')[0] ?? '';
    if (what === 'island' && k % 3 === 2) k++;
    else if (what === 'island') out.set(it, instead(it, 'bench', 'spares', 'display_table', [Math.max(it.w, 1.6), 1.4, 0.9], k++));
    else if (what === 'screens' || what === 'cabinet') out.set(it, instead(it, 'sets', 'spares', 'wall_shelf', [it.w, 2.0, 0.45], k++));
  }
}

function moreFor(st: Stock, c: number) {
  const make = (l: Swap[] | undefined, wall: boolean) => (l ?? []).flatMap((s) => {
    if (typeof s === 'string') return [];
    const [what, line] = s, size: [number, number, number] = wall ? [1.8, 2.0, 0.45] : what === 'case' ? [1.8, 1.02, 0.65] : what === 'bunker' ? [2.0, 0.9, 1.0] : what === 'stand' || what === 'bin' || what === 'table' ? [1.6, 0.85, 0.9] : [2.4, 1.5, 0.9];
    return [built(what, line, c, wall ? 'wall_shelf' : what === 'case' ? 'display_case' : size[1] > 1.2 ? 'gondola' : 'display_table', size)];
  });
  return { wall: make(st.shelf, true), floor: make([...(st.aisle ?? []).slice(0, 2), ...(st.table ?? []).filter((s) => typeof s === 'string' || s[0] !== 'serve')], false) };
}

function furnish(f: Floor, laid: Laid): Laid | void {
  const by = new Map<number, Fixed[]>();
  for (const it of laid.items as Fixed[]) { const l = by.get(it.room); if (l) l.push(it); else by.set(it.room, [it]); }
  const out = new Map<Item, Fixed>(), gone = new Set<Item>(), add: Fixed[] = [], empty = new Set<number>(), people: Laid['npcs'] = [];
  for (const [i, items] of by) {
    const r = f.plan.rooms[i];
    if (r && !r.src.home && (r.kind === 'salon' || r.kind === 'clinic')) {
      const b = r.src.tenant ? f.tenant(r.src.tenant) ?? f.opts.tenant?.(r.src.tenant) : f.tenants.length === 1 ? f.tenants[0] : undefined;
      const t = b || r.kind === 'salon' ? careOf(r, heldFor(f.plan, r), items, `${b?.subcategory ?? ''} ${b?.name ?? ''} ${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase()) : undefined;
      const done = t && care(f, r, items, laid.npcs.filter((n) => n.room === i), t);
      if (done) { for (const it of items) gone.add(it); add.push(...done.items); empty.add(i); people.push(...done.npcs); continue; }
    }
    if (!r || r.src.home || (r.kind !== 'shop' && r.kind !== 'counter' && !branded(r))) continue;
    const q = branded(r), ours = q && familyOf(q.brand) === 'shop' && q.role !== 'keep';
    const said = ours ? `${(r.src.tenant && f.tenant(r.src.tenant)?.subcategory) || ''} ${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase() : '';
    const laidOut = ours ? relayout(f, r, q, items) ?? boutique(f, r, q, items, said) ?? redress(f, r, items, q) : !q && r.kind === 'counter' && items.some((it) => it.fix?.startsWith('window~remedies~')) ? dispensary(f, r, items) : undefined;
    if (laidOut) { for (const it of items) gone.add(it); add.push(...laidOut); continue; }
    if (ours) {
      chain(f, r, q, items, out, gone, add);
      items.filter((it) => /^lane@[^@]+$/.test(it.fix ?? '')).sort((m, n) => m.x - n.x || m.z - n.z).forEach((it, k) => out.set(it, { ...it, fix: `${it.fix}@${k + 1}` }));
      continue;
    }
    const t = r.src.tenant ? f.tenant(r.src.tenant) ?? f.opts.tenant?.(r.src.tenant) : f.tenants.length === 1 ? f.tenants[0] : undefined;
    const text = `${t?.subcategory ?? ''} ${r.src.name ?? ''} ${r.src.use ?? ''} ${t?.name ?? r.src.tenant ?? ''}`.toLowerCase();
    const held = heldFor(f.plan, r);
    const fitted = r.kind !== 'shop' || q ? undefined
      : (held === 'liquor store' || (!held && /liquor/.test(text))) && isPantry(text) ? pantry(f, r, items)
      : (!held || held === 'clothing store') && isSpirit(text) ? spirit(f, r, items, text)
      : undefined;
    if (fitted) { for (const it of items) gone.add(it); add.push(...fitted); continue; }
    const wares = items.filter((it) => it.fix?.includes('~') && !it.model);
    let trade: Trade | undefined;
    if (wares.length) {
      const copies = wares.map((it) => ({ ...it }));
      trade = tradeIn(r, f.opts) ?? (/print/.test(text) ? 'print' : /glass/.test(text) ? 'gifts' : undefined);
      tagGoods(copies, i, trade ?? 'rugs', text);
      if (r.kind === 'counter') for (const c of copies) if (/^(shelving|aisle)~remedies~[0-9a-f]+$/.test(c.fix!)) c.fix += '~rx';
      copies.forEach((c, k) => out.set(wares[k], c));
      if (trade === 'lighting') showroom(r, items, out, add);
      if (trade === 'furniture' && /salvage|reclaim/.test(text)) salvage(items, out, gone);
      if (trade === 'tech' && isRepair(text)) repairs(items, out);
      if (trade === 'smoke') items.forEach((it, k) => {
        if (it.kind === 'workbench' && /lounge|seating/.test(text) && fillable(f, r, items)) gone.add(it);
        else if (it.kind === 'workbench') out.set(it, { ...instead(it, 'cabinet', 'tobacco', 'wall_shelf', [Math.min(it.w, 1.8), 2.1, 0.45], k), fix: 'stock:cabinet:tobacco:5a3c2a' });
        else if (it.src === 'flat_file') out.set(it, { ...instead(it, 'case', 'tobacco', 'display_case', [Math.max(it.w, 1.2), 1.02, 0.6], k), fix: 'stock:case:tobacco:5a3c2a' });
      });
      bicycles(f, items, out, add);
      if (trade === 'clothing') wares.filter((it) => it.fix!.startsWith('island~cloth')).forEach((it, k) => { if (k % 2 === 0) out.set(it, swap(f, it, 'furn_com_display_table', 0, k)); });
    }
    items.filter((it) => !it.model && /^shop:(blooms|bloomwall|floral|craft|tanks|rack|rounder|books|bookwall|sets|pets):/.test(it.fix ?? '')).forEach((it, k) => out.set(it, { ...it, tint: (k * 5 + it.tint) % 12 }));
    if (r.kind !== 'shop') continue;
    if (!r.src.tenant && /\bvacant\b|for lease/.test(text) && !r.look?.set && !Array.isArray(r.src.furniture)) {
      items.filter((it) => it.model && /^(counter|wall_shelf|gondola|display_table|cooler|plant)$/.test(it.kind)).forEach((it, k) => { if (k === 1) out.set(it, { ...swap(f, it, ['left', 'moving'], 0x8a6444, k), kind: 'crates', src: 'crates', w: 1.2, d: 0.5, h: 0.7 }); else gone.add(it); });
      empty.add(i);
      continue;
    }
    const npcs = laid.npcs.filter((n) => n.room === i), here = () => items.map((it) => out.get(it) ?? it);
    const nobody = !r.src.tenant && /unknown|unconfirmed|unidentified|leasable/.test(text);
    const type = heldFor(f.plan, r) || (nobody ? undefined : (t && shopTrade(t.category, t.subcategory, t.name)) || (/butcher|\bmeats?\b/.test(text) ? 'butcher' : /nuera|dispensar|cannabis/.test(text) ? 'smoke shop' : /coffee|roast/.test(text) ? 'specialty food' : undefined));
    const st = type && stockFor(type, text);
    if (st) {
      const first = st.shelf?.[0] ?? st.aisle?.[0];
      if (first && typeof first !== 'string' && !/bookstore/.test(type)) st.till = [['till', first[1]]];
      apply(f, items, st, WOODS[i % WOODS.length], out);
    }
    const mk = (type === 'grocery' || type === 'international grocery' || (!type && r.src.kind === 'grocery_floor')) && !wares.length ? marketOf(text) : undefined;
    if (mk) { market(f, r, mk, items, npcs, out, add); continue; }
    if (!fillable(f, r, items)) continue;
    let now = here().filter((it) => !gone.has(it));
    if (trade === 'smoke' && /lounge|seating/.test(text) && !now.some((it) => it.seat)) {
      const seats = lounge(f, r, now, npcs);
      add.push(...seats); now = [...now, ...seats];
      if (!seats.length) for (const it of items) if (gone.delete(it)) {
        const c: Fixed = { ...instead(it, 'cabinet', 'tobacco', 'wall_shelf', [Math.min(it.w, 1.8), 2.1, 0.45], 1), fix: 'stock:cabinet:tobacco:5a3c2a' };
        out.set(it, c); now.push(c);
      }
    }
    const books = now.find((it) => it.fix?.startsWith('shop:bookwall:'));
    const more = trade === 'tech' && isRepair(text) ? { wall: [built('sets', 'spares', 0x6a5a4a, 'wall_shelf', [1.8, 2.0, 0.45])], floor: [built('case', 'spares', 0x6a5a4a, 'display_case', [1.8, 1.02, 0.65])] } : trade ? moreOf(trade, now)
      : books ? { wall: [books], floor: [now.find((it) => it.fix?.startsWith('shop:books:')) ?? books, built('stand', 'books', parseInt(books.fix!.split(':')[2].split(',')[0], 16), 'display_table', [1.6, 0.85, 0.9])] }
      : st && !wares.length ? moreFor(st, WOODS[i % WOODS.length]) : undefined;
    if (more) add.push(...topUp(f, r, now, npcs, more, trade === 'jewelry' || trade === 'drapes' ? 0.11 : 0.17));
  }
  let all = [...laid.items.filter((it) => !gone.has(it)).map((it) => out.get(it) ?? it), ...add] as Fixed[], dressed = false;
  for (const i of new Set(all.filter(isMannequin).map((it) => it.room))) {
    const r = f.plan.rooms[i], next = r && !r.src.home && !branded(r) ? redress(f, r, all.filter((it) => it.room === i)) : undefined;
    if (next) { all = [...all.filter((it) => it.room !== i), ...next]; dressed = true; }
  }
  if (!out.size && !gone.size && !add.length && !dressed) return;
  return { ...laid, items: all, npcs: empty.size ? [...laid.npcs.filter((n) => !empty.has(n.room)), ...people] : laid.npcs };
}

export const pass: Pass = { everywhere: true, furnish };
