
import type { Business, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorRoom } from '../api.ts';
import { knownKind } from '../catalog.ts';
import type { Item, Npc } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { brandNamed, brandOf, branded, familyOf as brandFamily } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { zoneOf } from '../gen/spacing.ts';
import { clamp, inRect, inset, rCenter, rd, rw } from '../geom.ts';
import type { Space } from '../looks/spec.ts';
import type { Choice } from '../match.ts';
import type { PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { claimedBy } from './claimed.ts';
import { B, Ground, PI, Q, Stock, cluster, covered, dist, foot, group, plain, stands, type Bit, type Group, type Put, type Where } from './fill-floor.ts';
import type { Floor, Laid, Pass, Site } from './pass.ts';
import { senseOf, tenantType } from './sense-type.ts';

const OWNED = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const DRUGS = /pharmac(y|ies|ist)|drug ?store|apothecary|walgreens|\bcvs\b|rite aid|dispensary/i;
const RETAIL = /store|retail|shop|grocer|convenience|liquor|supermarket/i;
function store(t: Business | undefined, name?: string) {
  const b = t ? brandOf(t) : brandNamed(name);
  if (b) return brandFamily(b) === 'shop';
  if (!t) return DRUGS.test(name ?? '');
  return DRUGS.test(`${t.category} ${t.subcategory ?? ''} ${t.name}`) || (!!t.brand && RETAIL.test(t.category ?? ''));
}
function stocked(s: Site, r: InteriorRoom): boolean {
  if (DRUGS.test(`${r.name ?? ''} ${r.use ?? ''}`)) return true;
  if (r.tenant) return store(s.tenant(r.tenant) ?? s.tenants.find((q) => q.id === r.tenant || q.name === r.tenant), r.tenant);
  if (senseOf(s).type === 'pharmacy' || store(undefined, s.b.name) || store(undefined, r.name)) return true;
  const here = s.tenants.filter((t) => !/mobile|kiosk/.test(t.storefront ?? ''));
  return here.some((t) => (t.storefront === 'whole_building' || (here.length === 1 && t.storefront !== 'interior')) && store(t));
}

type Sort = 'lobby' | 'lounge' | 'study' | 'desks';
const SORTS: Record<string, Sort> = {
  lobby: 'lobby', atrium: 'lobby', reception: 'lobby', foyer: 'lobby',
  lounge: 'lounge', living_room: 'lounge',
  study_lounge: 'study', reading_room: 'study', library: 'study', study_room: 'study',
  computer_lab: 'desks', open_office: 'desks', admin_suite: 'desks',
};
const HOSTS = /^(apartments|mixed_use|dorm|greek|hotel|shelter|academic|school|research|library|arts|union|office|bank)$/;
const ELSE = /outdoor|open.air|patio|terrace|roof|\bdeck\b|porch|courtyard|event|banquet|ballroom|hosting|part(y|ies)|dining|cafeteria|food|restaurant|vacant|for lease/i;
const FULL: Record<Sort, number> = { lobby: 0.2, lounge: 0.24, study: 0.26, desks: 0.28 };
const FLOOR_BUDGET = 700000;

const TABLES = /^(table|cafe_table|round_table|conference_table|reading_table|high_table)$/;
const CHAIRS = /^(chair|office_chair)$/;
const LOOSE = /^(table|cafe_table|round_table|conference_table|reading_table|high_table|chair|office_chair|stool|sofa|armchair|coffee_table|rug|desk|student_desk|booth|computer|nightstand)$/;

const idOf = (i: Item) => i.model?.split('|')[0] ?? '';
const seatsIn = (l: Item[]) => l.reduce((n, i) => n + (i.kind === 'sofa' || i.kind === 'bench' ? Math.max(1, Math.round(i.w / 0.7)) : i.seat ? 1 : 0), 0);
const kindOf = (k: string) => knownKind(k) ?? '';

function listedSeats(sp: Space) {
  let n = 0;
  for (const p of sp.furniture ?? []) {
    const k = kindOf(p.kind), c = p.count ?? 0;
    if (CHAIRS.test(k) || k === 'stool' || k === 'armchair') n += c;
    else if (k === 'sofa') n += c * 3;
    else if (k === 'bench' || k === 'booth') n += c * 2;
  }
  return n;
}

export function sortOf(f: Floor, r: PRoom, items: Item[]): Sort | null {
  const s = r.src, sp = s.space, sort = SORTS[String(s.kind).toLowerCase()];
  if (!sort || !sp || sp.derived || !sp.furniture?.length || !r.reached || r.area < 30 || r.area > 600) return null;
  if (sp.kinds?.length && !sp.kinds.some((k) => SORTS[k])) return null;
  if (Math.min(rw(r.inner), rd(r.inner)) < 4 && !sp.furniture.every((q) => /desk|chair|computer/.test(q.kind))) return null;
  if (sp.layout === 'open' || sp.seats === 0 || sp.ceilingShape === 'open_air' || sp.look?.set) return null;
  if (s.home || s.unit || s.furnishingSet || Array.isArray(s.furniture) || r.faces || r.look?.set || claimedBy(f.plan, r.i)) return null;
  if (ELSE.test(`${s.name ?? ''} ${s.use ?? ''} ${sp.name}`)) return null;
  const t = s.tenant ? f.tenant(s.tenant) : undefined, type = t && tenantType(t);
  if (type && !HOSTS.test(type)) return null;
  if (branded(r) || zoneOf(r) || partOf(r) || curated(f.plan, r) || sportOf(s, r.kind) || stocked(f, s)) return null;
  if (items.some((i) => (i as { fix?: unknown }).fix || (i.kind === 'custom' && i.solid && i.w * i.d > 0.5) || (i.y < 0.3 && i.w * i.d > 8 && i.kind !== 'rug'))) return null;
  if (covered(items) > r.area * 0.13) return null;
  const want = Math.max(listedSeats(sp), sp.seats ?? 0);
  return want >= 8 && seatsIn(items) < want * 0.5 ? sort : null;
}

type Maybe = Bit | null | false | undefined;
interface Lot { it: Item; kind: string; left: number; count: number }

class List {
  f: Floor; r: PRoom; S: Stock; lots: Lot[] = [];
  private tops = new Map<string, Item | null>();
  private spare = new Map<string, Item | null>();
  constructor(f: Floor, r: PRoom, S: Stock) {
    this.f = f; this.r = r; this.S = S;
    for (const p of r.src.space!.furniture!) {
      const kind = kindOf(p.kind);
      if (!kind) continue;
      const it = (p.asset ? S.exact(kind, p.asset, p.kind) : null) ?? this.usual(kind);
      if (!it) continue;
      const as = kind === 'armchair' && it.w < 0.6 ? 'chair' : kind;
      const count = Math.min(p.count ?? 2, 60);
      this.lots.push({ it, kind: as, left: count, count });
    }
  }
  usual(kind: string): Item | null {
    if (!this.spare.has(kind)) { const it = this.S.get(kind, this.r); this.spare.set(kind, it.model ? it : null); }
    return this.spare.get(kind)!;
  }
  of(re: RegExp) { return this.lots.filter((l) => re.test(l.kind)); }
  total(re: RegExp) { return this.of(re).reduce((n, l) => n + l.count, 0); }
  left(re: RegExp) { return this.of(re).reduce((n, l) => n + Math.max(0, l.left), 0); }
  lot(re: RegExp): Lot | undefined {
    const l = this.of(re);
    return l.filter((q) => q.left > 0).sort((a, b) => b.left / b.count - a.left / a.count)[0] ?? l[0];
  }
  get(re: RegExp, or?: string): Item | null { return this.lot(re)?.it ?? (or ? this.usual(or) : null); }
  use(g: Item[]) { for (const i of g) { const l = this.lots.find((q) => q.it.model === i.model && q.it.kind === i.kind); if (l) l.left--; } }
  g(...bits: Maybe[]): Group { return group(this.S, bits); }
  on(t: Item, name: string, x = 0, z = 0, a = 0): Maybe {
    let m = this.tops.get(name);
    if (m === undefined) {
      const id = `furn_hd_clutter_${name}`, c = this.f.exact(id, 'custom');
      m = c ? { kind: 'custom', src: id, x: 0, z: 0, y: 0, yaw: 0, w: c.def.size[0], h: c.def.size[1], d: c.def.size[2], solid: false, tint: 0, room: 0, model: c.key } : null;
      this.tops.set(name, m);
    }
    const y = /reading_table/.test(idOf(t)) ? 0.76 : /carrel/.test(idOf(t)) ? 0.75 : t.h;
    return m && B(m, x, z, a, { y });
  }
}

const tuck = (c: Item) => clamp(c.d / 2 - 0.08, 0.16, 0.3);
const perSide = (t: Item, c: Item) => Math.max(1, Math.floor((t.w + 0.15) / Math.max(0.75, c.w + 0.12)));
const isRound = (t: Item) => Math.abs(t.w - t.d) < 0.12 && t.w >= 0.88 && t.w < 1.6;

function seated(L: List, t: Item, c: Item, o: { top?: string; pc?: Item | null; one?: boolean } = {}): Group {
  const k = tuck(c), bits: Maybe[] = [B(t)];
  if (isRound(t) && !o.one && !o.pc) {
    const d = t.w / 2 + k;
    bits.push(B(c, 0, d, PI), B(c, 0, -d), B(c, d, 0, -Q), B(c, -d, 0, Q));
    if (o.top) bits.push(L.on(t, o.top));
    return L.g(...bits);
  }
  const n = Math.min(perSide(t, c), o.pc ? Math.max(1, Math.floor((t.w + 0.1) / 0.85)) : 8);
  const both = !o.one && (!o.pc || t.d >= 0.88);
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * t.w, off = both ? t.d / 2 - 0.3 : 0;
    bits.push(B(c, x, t.d / 2 + k, PI));
    if (both) bits.push(B(c, x, -t.d / 2 - k, 0));
    if (o.pc) {
      bits.push(B(o.pc, x, off, 0, { y: t.h }));
      if (both) bits.push(B(o.pc, x, -off, PI, { y: t.h }));
    } else if (o.top && i < 1 && t.d > 0.55) bits.push(L.on(t, o.top, x, n > 1 ? (i % 2 && both ? -0.2 : 0.2) * t.d : 0, i % 2 && both ? 0 : PI));
  }
  return L.g(...bits);
}

function nook(L: List, t: Item, c: Item, top?: string): Group {
  const k = tuck(c), n = perSide(t, c), bits: Maybe[] = [B(t, 0, 0.05, Q), !!top && L.on(t, top, 0, 0.05, Q)];
  for (let i = 0; i < n; i++) { const z = 0.05 + ((i + 0.5) / n - 0.5) * t.w; bits.push(B(c, t.d / 2 + k, z, -Q), B(c, -t.d / 2 - k, z, Q)); }
  return L.g(...bits);
}

function desks(L: List, d: Item, c: Item, n: number, pair: boolean, pc: Item | null): Group {
  const bits: Maybe[] = [], k = d.d / 2 + c.d / 2 - 0.06, flat = d.h < 0.95;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (d.w + 0.02);
    for (const s of pair ? [1, -1] : [1]) {
      const z = pair ? s * (d.d / 2 + 0.02) : 0, a = s > 0 ? 0 : PI;
      bits.push(B(d, x, z, a), B(c, x, z + s * k, a + PI));
      if (pc && flat) bits.push(B(pc, x, z - s * 0.05, a, { y: d.h }));
      else if (!pc && /carrel/.test(idOf(d)) && i % 2 === 0) bits.push(L.on(d, 'study_laptop', x, z + s * 0.05, a));
    }
  }
  return L.g(...bits);
}

type Form = 'facing' | 'across' | 'ends' | 'one' | 'four' | 'two';
function club(L: List, form: Form, s: Item | null, a: Item | null, t: Item, rug: Item | null): Group | null {
  const bits: Maybe[] = [B(t), rug && B(rug), L.on(t, 'living_coffee_table')];
  const back = (q: Item) => t.d / 2 + 0.4 + q.d / 2, side = (q: Item) => t.w / 2 + 0.4 + q.d / 2;
  const pairAt = (q: Item, z: number, ang: number) => { const x = q.w / 2 + 0.12; bits.push(B(q, -x, z, ang), B(q, x, z, ang)); };
  if (form === 'four' || form === 'two') {
    if (!a) return null;
    if (form === 'four') { pairAt(a, -back(a), 0); pairAt(a, back(a), PI); }
    else bits.push(B(a, side(a), 0, -Q), B(a, -side(a), 0, Q));
    return L.g(...bits);
  }
  if (!s) return null;
  bits.push(B(s, 0, -back(s)));
  if (form === 'facing') bits.push(B(s, 0, back(s), PI));
  else if (!a) return null;
  else if (form === 'across') pairAt(a, back(a), PI);
  else { bits.push(B(a, side(a), 0.1, -Q)); if (form === 'ends') bits.push(B(a, -side(a), 0.1, Q)); }
  return L.g(...bits);
}

class Room {
  f: Floor; r: PRoom; L: List; G: Ground; kept: Item[]; npcs: Npc[]; sort: Sort; sp: Space; along: XZ; top: string;
  constructor(f: Floor, r: PRoom, S: Stock, kept: Item[], npcs: Npc[], sort: Sort, tight: number) {
    this.f = f; this.r = r; this.kept = kept; this.npcs = npcs; this.sort = sort; this.sp = r.src.space!;
    this.L = new List(f, r, S);
    this.G = new Ground(f, r, S, kept, npcs, tight);
    this.G.cap = clamp(r.area * 2600, 120000, 420000) * clamp(f.opts.density ?? 1, 0.6, 1);
    this.along = rw(r.inner) >= rd(r.inner) ? [0, 1] : [1, 0];
    this.top = sort === 'study' ? 'study_laptop' : '';
  }
  get full() { return covered(this.kept) + this.G.got > this.r.area * FULL[this.sort] * (this.sp.density === 'sparse' ? 0.6 : 1); }
  took(p: Put | null) { if (p) this.L.use(p.items); return p; }
  spread = (p: XZ) => {
    let d = 7;
    for (const q of this.G.puts) d = Math.min(d, dist(p, rCenter(q.box)));
    return -d * 0.6 + Math.max(0, 3.5 - dist(p, this.G.entry)) + dist(p, rCenter(this.r.inner)) * 0.15;
  };
  free(gs: (Group | null)[], w: Where = {}): Put | null {
    const gap = this.sort === 'lobby' ? 1.2 : 1.0;
    for (const g of gs) if (g) { const p = this.took(this.G.floor(g, { gap, wall: 0.6, score: this.spread, ...w })); if (p) return p; }
    return null;
  }
  lean(gs: (Group | null)[], w: Where = {}): Put | null {
    for (const g of gs) if (g) { const p = this.took(this.G.wall(g, { gap: 0.6, front: 0.7, ...w })); if (p) return p; }
    return null;
  }
  get narrow() { return Math.min(rw(this.r.inner), rd(this.r.inner)) < 4.2; }
}

const SOFA = /^sofa$/, ARM = /^armchair$/;

function soft(R: Room, most: number) {
  const L = R.L, t = L.get(/^coffee_table$/, 'coffee_table'), rug = L.get(/^rug$/, 'rug');
  if (!t) return;
  const focus = R.kept.find((i) => /^(fireplace|tv|wall_tv)$/.test(i.kind));
  for (let i = 0; i < most && !R.full; i++) {
    const ns = L.left(SOFA), na = L.left(ARM), s = ns > 0 ? L.get(SOFA) : null, a = na > 0 ? L.get(ARM) : null;
    if (!s && na < 2) break;
    const forms: Form[] = s ? (ns >= 2 && na < 2 ? ['facing'] : na >= 2 ? (i % 2 ? ['ends', 'across', 'one'] : ['across', 'ends', 'one']) : na === 1 ? ['one'] : []) : na >= 4 ? ['four', 'two'] : ['two'];
    let gs = forms.map((q) => club(L, q, s, a, t, rug));
    if (s && !gs.length) gs = [L.g(B(t), rug && B(rug), B(s, 0, -(t.d / 2 + 0.4 + s.d / 2)), L.on(t, 'living_coffee_table'))];
    const w: Where = i === 0 && focus ? { near: [focus.x, focus.z], score: undefined } : {};
    const wallFirst = R.narrow || R.sp.layout === 'perimeter';
    const edge = gs.filter((_, k) => forms[k] !== 'facing' && forms[k] !== 'four');
    const put = wallFirst ? R.lean(edge, w) ?? R.free(gs, w) : R.free(gs, w) ?? R.lean(edge, w) ?? R.free(gs, { gap: 0.8, wall: 0.3 });
    if (!put) break;
  }
}

function tables(R: Room, most: number, pc: Item | null = null) {
  const L = R.L, low = /^(table|cafe_table|round_table|conference_table|reading_table)$/;
  if (!L.total(low)) return;
  const chair = () => L.get(pc ? /^office_chair$/ : /^chair$/) ?? L.get(CHAIRS, pc ? 'office_chair' : 'chair');
  const c0 = chair(), t0 = L.get(low)!;
  if (!c0) return;
  if ((R.sp.layout === 'rows' || pc) && !R.narrow && L.of(low).length === 1) {
    const g = seated(L, t0, c0, { top: R.top, pc });
    const before = R.G.added.length;
    if (R.G.rows([g], Math.min(most, L.left(low)), () => R.full, { gap: 1.1, wall: 0.7, along: R.along })) L.use(R.G.added.slice(before));
    most -= R.G.puts.length;
  }
  for (let i = 0; i < most && !R.full && L.left(low) > 0; i++) {
    const t = L.get(low)!, c = chair()!, g = seated(L, t, c, { top: R.top, pc });
    const kin = R.G.puts.find((q) => TABLES.test(q.items[0].kind)), w: Where = kin ? { near: rCenter(kin.box), score: undefined } : {};
    const edge = [pc ? null : nook(L, t, c, R.top), seated(L, t, c, { top: R.top, pc, one: true })];
    if (R.narrow) { if (!R.lean([edge[1]], { gap: 0.5, front: 0.8 })) break; continue; }
    const put = R.sp.layout === 'perimeter' ? R.lean(edge) ?? R.free([g], { gap: 0.8, wall: 0.3 }) : R.free([g], { face: R.along, ...w }) ?? R.free([g], { gap: 0.8, wall: 0.4 }) ?? R.lean(edge);
    if (!put) break;
  }
}

function work(R: Room, most: number) {
  const L = R.L, D = /^(desk|student_desk)$/;
  if (!L.total(D)) return;
  const d = L.get(D)!, lab = R.sort === 'desks' || /computer/.test(idOf(d));
  const c = L.get(CHAIRS, lab ? 'office_chair' : 'chair');
  if (!c) return;
  const pc = L.get(/^computer$/) ?? (lab && d.h < 0.95 ? L.usual('computer') : null);
  if (!R.narrow && L.left(D) >= 4) {
    const before = R.G.added.length;
    R.G.rows([desks(L, d, c, 2, true, pc)], Math.min(most, Math.floor(L.left(D) / 4)), () => R.full, { gap: 1.1, wall: 0.7, along: R.along });
    L.use(R.G.added.slice(before));
  }
  for (let i = 0; i < most && !R.full && L.left(D) > 0; i++) {
    const n = Math.min(3, L.left(D)), gs = [3, 2, 1].filter((k) => k <= n).map((k) => desks(L, d, c, k, false, pc));
    if (!(R.lean(gs, { gap: 0.05, front: 0.6 }) ?? R.free([desks(L, d, c, Math.min(2, n), n >= 2, pc)]))) break;
  }
}

function extras(R: Room) {
  const L = R.L, stool = L.get(/^stool$/), hi = /^high_table$/;
  const bar = R.kept.find((i) => /^(counter|bar_counter|kitchen_counter)$/.test(i.kind) && i.h > 0.85 && i.h < 1.2);
  if (stool && !L.total(hi) && bar) {
    const [fx, fz] = yawForward(bar.yaw), n = Math.min(L.left(/^stool$/), Math.floor(bar.w / 0.65));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * bar.w, k = bar.d / 2 + 0.3;
      if (R.G.tuck(stool, [bar.x + fx * k - fz * x, bar.z + fz * k + fx * x], bar.yaw + PI, bar)) L.use([stool]);
    }
  }
  if (stool && !R.narrow) {
    const t = L.get(hi) ?? L.S.exact('high_table', 'furn_hd_var_com_table_high_a', 'furn_hd_var_com_table_high_a');
    const n = L.total(hi) || Math.min(3, Math.ceil(L.left(/^stool$/) / 3));
    for (let i = 0; t && i < Math.min(n, 4) && !R.full; i++) {
      const d = t.w / 2 + 0.22, g = L.g(B(t), B(stool, 0, d, PI), B(stool, 0, -d), B(stool, d, 0, -Q), L.left(/^stool$/) >= 4 && B(stool, -d, 0, Q));
      if (!(R.free([g], { gap: 0.9 }) ?? R.lean([L.g(B(t), B(stool, d, 0, -Q), B(stool, -d, 0, Q))]))) break;
    }
  }
  const booth = L.get(/^booth$/);
  if (booth) for (let i = 0; i < Math.min(3, L.total(/^booth$/)) && !R.full; i++) {
    const t = L.get(/^cafe_table$/) ?? L.S.exact('cafe_table', 'furn_hd_var_com_table_two_top_a', 'furn_hd_var_com_table_two_top_a'), c = L.get(CHAIRS, 'chair');
    const g = booth.d < 1 && t && c ? L.g(B(booth), B(t, 0, booth.d / 2 + 0.1 + t.d / 2), B(c, 0, booth.d / 2 + 0.1 + t.d + tuck(c), PI)) : L.g(B(booth));
    if (!R.lean([g])) break;
  }
}

function fittings(R: Room) {
  const L = R.L, has = (k: string) => R.kept.filter((i) => i.kind === k).length;
  for (const l of L.lots) {
    const more = l.count - has(l.kind);
    if (more <= 0) continue;
    if (/^(pool_table|ping_pong)$/.test(l.kind)) R.free([L.g(B(l.it))], { gap: 1.2, wall: 1.0 });
    else if (/^(printer|vending|cabinet|cooler|bench|counter)$/.test(l.kind)) for (let i = 0; i < Math.min(more, 3); i++) if (!R.lean([L.g(B(l.it))], { gap: 0.3, front: 1.0 })) break;
  }
}

function lay(R: Room) {
  const L = R.L, many = clamp(Math.round(R.r.area / 14), 2, 14);
  fittings(R);
  switch (R.sort) {
    case 'desks': {
      work(R, many);
      const pc = L.get(/^computer$/) ?? (L.total(/desk$/) ? null : L.usual('computer'));
      tables(R, many, pc);
      soft(R, 2);
      break;
    }
    case 'study':
      tables(R, 1, L.total(/^computer$/) && !L.total(/desk$/) ? L.get(/^computer$/) : null);
      work(R, many); soft(R, 2); extras(R); tables(R, many); soft(R, 3);
      break;
    case 'lobby': case 'lounge':
      soft(R, 1); tables(R, 1); soft(R, 1); tables(R, 1); extras(R);
      for (let i = 0; i < many && !R.full; i++) { const n = R.G.puts.length; soft(R, 1); tables(R, 1); if (n === R.G.puts.length) break; }
      work(R, 2);
      break;
    default: { const never: never = R.sort; void never; }
  }
}

function keep(r: PRoom, items: Item[], sort: Sort): Item[] {
  const sp = r.src.space!, listed = new Set((sp.furniture ?? []).map((p) => kindOf(p.kind)));
  const books = listed.has('bookshelf') || listed.has('stacks') || !!sp.features?.some((q) => q.feature === 'bookcases') || /reading_room|library/.test(r.src.kind) || sort === 'study';
  const soft = listed.has('sofa') || listed.has('armchair') || sort === 'desks', screen = items.some((i) => i.kind === 'wall_tv');
  const cases = listed.has('display_case') || !!sp.features?.some((q) => /display_cases|trophy_case/.test(q.feature));
  let shelves = 0;
  const goes = (i: Item) => {
    if (!plain(i)) return false;
    if (/^(sofa|armchair|coffee_table|rug)$/.test(i.kind)) return soft;
    if (i.kind === 'bookshelf') return !books || ++shelves > (listed.has('bookshelf') || listed.has('stacks') || sp.features?.some((q) => q.feature === 'bookcases') ? 10 : 3);
    return LOOSE.test(i.kind) || (i.kind === 'vending' && !listed.has('vending')) || (i.kind === 'tv' && screen) || (i.kind === 'display_case' && !cases) || (i.kind === 'lamp' && !listed.has('lamp'));
  };
  const out = new Set(items.filter(goes));
  for (const g of cluster(items)) if (out.has(g[0])) for (const i of g) if (plain(i) || (i.y > 0.3 && !i.solid)) out.add(i);
  const gone = [...out].filter(stands).map(foot);
  return items.filter((i) => !out.has(i) && !(i.y > 0.3 && i.y < 1.3 && !i.solid && i.d > 0.12 && gone.some((q) => inRect(q, i.x, i.z))));
}

function rehouse(R: Room, was: Item[]): Npc[] {
  const lost = was.filter((i) => i.seat && !R.kept.includes(i)), seats = R.G.added.filter((i) => i.seat && i.kind !== 'sofa' && i.kind !== 'bench');
  const solid = [...R.kept, ...R.G.added].filter(stands).map((i) => inset(foot(i), -0.35)), out: Npc[] = [];
  for (const n of R.npcs) {
    if (n.role === 'sit' && lost.some((i) => Math.hypot(i.x - n.x, i.z - n.z) < 0.5)) {
      seats.sort((a, b) => Math.hypot(a.x - n.x, a.z - n.z) - Math.hypot(b.x - n.x, b.z - n.z));
      const s = seats.shift();
      if (s) out.push({ ...n, x: s.x, z: s.z, yaw: s.yaw });
    } else if (n.role !== 'guest' || !solid.some((q) => inRect(q, n.x, n.z))) out.push(n);
    else search: for (let d = 0.8; d < 5; d += 0.4) for (let i = 0; i < 12; i++) {
      const x = n.x + Math.cos(i * 0.5236) * d, z = n.z + Math.sin(i * 0.5236) * d, k = R.f.plan.grid.idx(x, z);
      if (k >= 0 && R.f.plan.cellRoom[k] === R.r.i && R.f.plan.reach[k] && !solid.some((q) => inRect(q, x, z))) { out.push({ ...n, x, z }); break search; }
    }
  }
  return out;
}

function furnish(f: Floor, laid: Laid): Laid | void {
  if (OWNED.has(f.b.id) || f.L.provenance?.status === 'fixture' || !f.opts.modelOf) return;
  const rooms = f.plan.rooms.filter((r) => r.src.space?.furniture?.length && !r.src.space.derived && SORTS[String(r.src.kind).toLowerCase()]);
  if (!rooms.length || !HOSTS.test(senseOf(f).type)) return;
  const S = new Stock(f, laid.items, FLOOR_BUDGET * clamp(f.opts.density ?? 1, 0.6, 1));
  const price = S.price.bind(S), small = new Map<string, number>();
  S.price = (it) => {
    if (it.kind !== 'custom' || !it.model) return price(it);
    let c = small.get(it.model);
    if (c === undefined) small.set(it.model, (c = (f.exact(idOf(it), 'custom') as Partial<Choice> | null)?.e?.lods?.[0]?.triangles ?? 1500));
    return c;
  };
  const now = new Map<number, Laid>();
  for (const r of rooms.sort((a, b) => b.area - a.area)) {
    const was = laid.items.filter((i) => i.room === r.i), sort = sortOf(f, r, was);
    if (!sort || S.left <= 0) continue;
    const kept = keep(r, was, sort), npcs = laid.npcs.filter((n) => n.room === r.i), sp = r.src.space!;
    const want = Math.min(Math.max(listedSeats(sp), sp.seats ?? 0), r.area / 4);
    const attempt = (tight: number) => { const R = new Room(f, r, S, kept, npcs, sort, tight); lay(R); return R; };
    const snug = sort === 'desks' || r.area < 40 || Math.min(rw(r.inner), rd(r.inner)) < 4.5;
    let R = attempt(snug ? 1 : 0);
    if ((!snug || sort === 'desks') && seatsIn([...kept, ...R.G.added]) < want * 0.6) {
      S.left += R.G.spent;
      const again = attempt(snug ? 2 : 1);
      if (seatsIn(again.G.added) > seatsIn(R.G.added)) R = again;
      else S.left += again.G.spent - R.G.spent;
    }
    const items = [...R.kept, ...R.G.added];
    const better = seatsIn(items) >= Math.max(seatsIn(was) + 5, seatsIn(was) * 1.8);
    if (!better) { S.left += R.G.spent; continue; }
    now.set(r.i, { items, npcs: rehouse(R, was) });
  }
  if (!now.size) return;
  const all = [...now.values()];
  return { ...laid, items: [...laid.items.filter((i) => !now.has(i.room)), ...all.flatMap((l) => l.items)], npcs: [...laid.npcs.filter((n) => !now.has(n.room)), ...all.flatMap((l) => l.npcs)] };
}

export const pass: Pass = { furnish };
