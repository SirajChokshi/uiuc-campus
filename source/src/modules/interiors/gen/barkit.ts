
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG, knownKind, vocab, type ItemDef } from '../catalog.ts';
import type { FurnishOpts, Item, Npc } from '../furnish.ts';
import { clamp, inset, overlaps, rArea, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Cut, Door, Plan, PRoom, Wall } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { barPiece, type Piece } from './barkit-draw.ts';
import { countedIn, countedSeats, countsOf, seatingOf, type Counts, type Fittings, type Seating } from './barkit-notes.ts';
import { seenIn, type Seen } from './barkit-seen.ts';
import { Ways, nooks } from './barkit-ways.ts';
import { branded } from './brands.ts';
import { approach } from './ease-clear.ts';
import { Space, foot, inwardOf, zoneOf } from './spacing.ts';
import { curated } from './wares.ts';

export interface Host { plan: Plan; room: PRoom; o: FurnishOpts; items: Item[]; npcs: Npc[]; taken: Rect[]; hung: Rect[]; tint: number; wants: string[]; local: string[]; featured: string[] }

export type Style = 'wine' | 'lounge' | 'club' | 'tap' | 'show' | 'sports' | 'pub' | 'house' | 'venue';

const WINE = /\b(?:wine (?:bar|shop|room|cellar|library|lounge)|enoteca|winery|vintners?)\b/;
const SPORTS = /sports|college|campus|\bdive\b|arcade|billiard|video gaming|watch.?party/;
const CLUB = /night ?club|\bvip\b|dance club/;
const SHOW = /live music|music venue|karaoke|\bjazz\b/;
const LOUNGE = /cocktail|speakeasy|whisk(?:e)?y|martini|cigar/;
const TAP = /craft|brew|\btap ?(?:room|house)\b|\bbeer bar|self.?pour|kombucha|cider|distill/;
const VENUES = /arena|stadium|event|convention/;
const HOSTS = /restaurant|cafe|hotel|motel|apartment|resid|senior|civic|office|perform|theat|museum|academic/;

export function styleOf(room: string, trade: string, category: string, host: string): Style {
  const r = room.toLowerCase(), t = trade.toLowerCase(), said = `${t} ${r}`, bar = category === 'bar' || category === 'entertainment';
  if (WINE.test(said) || (bar && /\bwine\b/.test(t))) return 'wine';
  if (SPORTS.test(said)) return 'sports';
  if (CLUB.test(said)) return 'club';
  if (SHOW.test(t)) return 'show';
  if (/cocktail (?:and|&) .*\bpub\b/.test(t)) return 'pub';
  if (LOUNGE.test(said) && (bar || !category)) return 'lounge';
  if (category && !bar) return 'house';
  if (!bar && VENUES.test(host)) return 'venue';
  if (TAP.test(said)) return 'tap';
  if (/\b(?:event|banquet|concourse)\b/.test(r)) return 'venue';
  if (/\blounge\b|evening bar/.test(r)) return 'lounge';
  return !bar && HOSTS.test(host) ? 'house' : 'pub';
}

const RACK = /(?:^|_)(?:wine|bottle)_(?:rack|shel|wall|display|cabinet|bin)/, TASTING = /tasting/, KEG = /(?:^|_)kegs?(?:$|_)/, CASK = /(?:^|_)(?:barrels?|casks?)$/;
const LEDGE = /^(?:bar|drinks?|window)_(?:rail|ledge|shelf)$|^(?:ledge|drink_ledge)$/, JUKE = /juke_?box/, TAPS = /^tap_wall$/, BENCH = /banquette/, NEON = /neon/, SNOOKER = /billiard|snooker/;
const ODD = [RACK, TASTING, KEG, CASK, LEDGE, JUKE, TAPS, BENCH, NEON, SNOOKER];
const HANDLES = new Set(['bar_counter', 'back_bar', 'counter', 'serving_counter', 'table', 'cafe_table', 'high_table', 'round_table', 'chair', 'stool', 'booth', 'sofa', 'armchair', 'coffee_table', 'bench',
  'cooler', 'wall_shelf', 'display_table', 'pool_table', 'arcade', 'tv', 'wall_tv', 'neon', 'art', 'stage']);
const handles = (w: string) => w !== 'foosball' && (ODD.some((re) => re.test(w)) || HANDLES.has(knownKind(w) ?? ''));

export function fitsBar(plan: Plan, r: PRoom): boolean {
  const s = r.src, look = s.space, raw = vocab(s.furnishingSet || s.kind || '');
  if (r.kind !== 'bar' || s.tenant === 'jupiters' || /dance/.test(raw) || branded(r) || r.look?.set || r.faces || s.unit || s.home || Array.isArray(s.furniture)) return false;
  if (look) return false;
  if (raw === 'other' || /rooftop|patio|outdoor|open.air|terrace/i.test(s.name ?? '')) return false;
  return Math.min(rw(r.inner), rd(r.inner)) >= 2 && !zoneOf(r) && !curated(plan, r) && !sportOf(s, r.kind);
}

const whole = new WeakSet<PRoom>();
export const filledWhole = (r: PRoom) => whole.has(r);

export function furnishBar(a: Host, ways: () => XZ[], parts: () => Rect[]): boolean {
  const r = a.room;
  whole.delete(r);
  if (!fitsBar(a.plan, r)) return false;
  const wish = seatingOf(r, a.o) ?? { seating: [] }, doors = ways();
  const more = parts().slice(), all = [r.inner, ...more, ...nooks(r, more)], first = { items: a.items.length, npcs: a.npcs.length, taken: a.taken.length, hung: a.hung.length };
  const reset = () => { a.items.length = first.items; a.npcs.length = first.npcs; a.taken.length = first.taken; a.hung.length = first.hung; };
  let L = new Room(a, doors, all, wish, false);
  L.run();
  if (L.sparse()) {
    const kept = { items: a.items.slice(first.items), npcs: a.npcs.slice(first.npcs), taken: a.taken.slice(first.taken), hung: a.hung.slice(first.hung) };
    reset();
    const close = new Room(a, doors, all, wish, true);
    close.run();
    if (close.served && (!L.served || close.seats > L.seats + 2)) L = close;
    else { reset(); a.items.push(...kept.items); a.npcs.push(...kept.npcs); a.taken.push(...kept.taken); a.hung.push(...kept.hung); }
  }
  if (!L.served) { reset(); return false; }
  whole.add(r);
  a.featured = a.featured.filter((w) => !L.done.has(vocab(w)));
  const missed = (w: string) => { const k = knownKind(w) ?? ''; return /^(art|tv|wall_tv)$/.test(k) && !L.done.has(k); };
  a.wants = a.wants.filter((w) => (missed(vocab(w)) || !handles(vocab(w))) && !L.done.has(vocab(w)));
  return true;
}


type Got = NonNullable<ReturnType<NonNullable<FurnishOpts['modelOf']>>>;
type Size = [number, number, number];
interface Ware { kind: string; src: string; def: ItemDef; w: number; h: number; d: number; model?: string; local?: boolean; made?: (at: XZ, yaw: number, y: number) => Item }
interface Bit { p: Ware; x: number; y: number; fx: number; fy: number }
interface Suite { bits: Bit[]; hw: number; hd: number; seats: number }
interface Lean { use?: number; gap?: number; glass?: boolean; walls?: Side[]; h?: number }

const add = (p: XZ, d: XZ, k: number): XZ => [p[0] + d[0] * k, p[1] + d[1] * k];
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const neg = (a: XZ): XZ => [-a[0], -a[1]];
const right = (f: XZ): XZ => [-f[1], f[0]];
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const yawOf = (f: XZ) => yawFromDir(f[0], f[1]);
const square = (d: XZ): XZ => (Math.abs(d[0]) > Math.abs(d[1]) ? [Math.sign(d[0]), 0] : [0, Math.sign(d[1]) || 1]);
const around = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });
const span = (s: Side, t0: number, t1: number, d0: number, d1: number) => rectOf([s.at(t0, d0), s.at(t1, d1)]);
const along = (s: Side, p: XZ) => (p[0] - s.w.a[0]) * s.w.dx + (p[1] - s.w.a[1]) * s.w.dz;
const bit = (p: Ware, x = 0, y = 0, fx = 0, fy = 1): Bit => ({ p, x, y, fx, fy });
const spread = (n: number, w: number) => Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * w);

function seatsOf(kind: string, w: number, d: number, seat?: boolean) {
  if (kind === 'sofa' || kind === 'bench') return clamp(Math.round(w / 0.7), 1, 8);
  if (kind === 'booth') return Math.max(w, d) > 1.6 ? 4 : Math.max(1, Math.round(w / 0.65));
  return seat ? 1 : 0;
}
function barGame(r: PRoom, kind: 'pool_table' | 'arcade', said: string[], known: boolean, trade: string): boolean {
  if (!known) return true;
  if (said.some((w) => (knownKind(w) === kind && w !== 'jukebox' && w !== 'foosball') || (kind === 'pool_table' ? /billiard|snooker/ : /pinball|slot_machine|video_gam/).test(w))) return true;
  const about = `${r.src.name ?? ''} ${r.src.use ?? ''} ${trade}`;
  return kind === 'pool_table' ? /billiard|pool ?(room|hall)/i.test(about) : /arcade|barcade/i.test(about);
}

function suite(bits: Bit[]): Suite {
  let hw = 0, hd = 0, seats = 0;
  for (const b of bits) {
    const c = Math.abs(b.fy), s = Math.abs(b.fx);
    hw = Math.max(hw, Math.abs(b.x) + (c * b.p.w + s * b.p.d) / 2); hd = Math.max(hd, Math.abs(b.y) + (s * b.p.w + c * b.p.d) / 2);
    seats += seatsOf(b.p.kind, b.p.w, b.p.d, b.p.def.seat);
  }
  return { bits, hw, hd, seats };
}

function runs(r: PRoom): Side[] {
  const out: { n: XZ; off: number; k: number; t0: number; t1: number; cuts: Cut[] }[] = [];
  for (const w of r.walls) {
    const s = sideOf(r, w);
    if (Math.max(Math.abs(s.n[0]), Math.abs(s.n[1])) < 0.99) continue;
    const n = square(s.n), d: XZ = [n[1], -n[0]], a = dot(w.a, d), b = dot(w.b, d), k = dot(s.at(0), n), sg = b > a ? 1 : -1;
    out.push({ n, off: s.off, k, t0: Math.min(a, b), t1: Math.max(a, b), cuts: w.cuts.map((c) => ({ ...c, t0: sg > 0 ? a + c.t0 : a - c.t1, t1: sg > 0 ? a + c.t1 : a - c.t0 })) });
  }
  out.sort((m, q) => m.n[0] - q.n[0] || m.n[1] - q.n[1] || Math.round(m.k * 5) - Math.round(q.k * 5) || m.t0 - q.t0);
  const joined: typeof out = [];
  for (const q of out) {
    const m = joined[joined.length - 1];
    if (m && dot(m.n, q.n) > 0.99 && Math.abs(m.k - q.k) < 0.06 && q.t0 < m.t1 + 0.1) { m.t1 = Math.max(m.t1, q.t1); m.cuts.push(...q.cuts); } else joined.push(q);
  }
  return joined.filter((q) => q.t1 - q.t0 >= 0.9).map((q) => {
    const d: XZ = [q.n[1], -q.n[0]], o = add([0, 0], q.n, q.k - q.off), a = add(o, d, q.t0), len = q.t1 - q.t0;
    const w: Wall = { a, b: add(a, d, len), dx: d[0], dz: d[1], len, left: r.i, right: q.off ? r.i + 100000 : -1, cuts: q.cuts.map((c) => ({ ...c, t0: c.t0 - q.t0, t1: c.t1 - q.t0 })) };
    return sideOf(r, w);
  });
}
const unbroken = (s: Side, t: number, half: number, glass: boolean, y1: number) => (glass ? t - half >= -0.01 && t + half <= s.len + 0.01 && !s.w.cuts.some((c) => c.kind !== 'window' && c.t0 < t + half && c.t1 > t - half) : clearAt(s.w, t, half, 0, y1));

const TONES: Size[] = [[0x7a3a2c, 0x3e5a4a, 0x4a3226], [0x4e4468, 0x9a7448, 0x3e2e26], [0x34485e, 0xa06c3a, 0x46342a], [0x6e2a34, 0x7a7064, 0x3a2c26]];
const STONE = 0xcfc4b2, WALNUT = 0x3e2a1e, OAK = 0x7a5434;

class Room {
  a: Host; plan: Plan; r: PRoom; o: FurnishOpts; R: () => number; sp: Space; parts: Rect[]; walls: Side[]; ways: Ways;
  style: Style; seen: Seen; said: string[]; counts?: Counts; sorts: Seating[]; banquetteTone?: number;
  trade: string; known: boolean; retail: boolean; low: boolean; close: boolean; tones: Size;
  door?: Door; into: XZ; entry: XZ;
  hard: Rect[]; front: Rect[] = []; hung: { q: Rect; y0: number; y1: number }[] = [];
  desk?: { s: Side; t: number; len: number; end: number; tall: boolean; screens: number };
  served = false; seats = 0; goal: number;   floor: number; most: number;
  done = new Set<string>(); centres: XZ[] = [];
  memo = new Map<string, Ware | null>();

  constructor(a: Host, ways: XZ[], parts: Rect[], wish: Fittings, close: boolean) {
    const r = (this.r = a.room), plan = (this.plan = a.plan), o = (this.o = a.o);
    this.a = a; this.parts = parts; this.close = close; this.ways = new Ways(plan, r);
    this.R = makeRng(53, `bar:${o.building ?? ''}:${plan.floor.level}:${r.src.id}`);
    this.tones = TONES[Math.floor(this.R() * TONES.length)];
    this.low = (o.density ?? 1) < 0.8;
    const t = r.src.tenant ? o.tenant?.(r.src.tenant) : undefined, room = `${r.src.name ?? ''} ${r.src.use ?? ''}`;
    this.trade = t ? `${t.category ?? ''} ${t.subcategory ?? ''} ${t.layout ?? ''}`.toLowerCase().trim() : '';
    const others = t?.name ?? r.src.tenant ?? '';
    this.style = styleOf(`${room} ${others}`, this.trade, (t?.category ?? '').toLowerCase(), plan.host ?? '');
    this.seen = seenIn(plan, r) ?? {};
    const tallies = countedIn(r, o);
    this.counts = countsOf(tallies, r.area);
    const listed = Array.isArray(r.src.furnishings) ? r.src.furnishings.map((f) => vocab(f?.item ?? '')).filter(Boolean) : [];
    const counted = tallies.map(([w]) => w);
    this.known = listed.length + counted.length > 0;
    this.said = [...new Set([...listed, ...counted, ...a.local.map(vocab).filter((w) => !/table|booth|chair|stool|sofa|bench|art/.test(knownKind(w) ?? '') || knownKind(w) === 'pool_table')])];
    this.sorts = wish.seating; this.banquetteTone = wish.booth;
    this.retail = this.style === 'wine' && (/shop|retail|bottle/.test(`${room} ${this.trade}`.toLowerCase()) || !!this.asks('display_table'));

    this.walls = runs(r);
    this.door = wayIn(plan, r);
    this.into = this.door ? square(inwardOf(this.door, r.i)) : rw(r.inner) > rd(r.inner) ? [1, 0] : [0, 1];
    this.entry = this.door?.at ?? add(rCenter(r.inner), this.into, -(this.into[0] ? rw(r.inner) : rd(r.inner)) / 2);

    const cap = Number(r.src.capacity) || 0;
    const full = Object.keys(this.seen).length > 0, per = cap >= 6 ? Math.min(r.area / (full ? 5 : 6), cap * 0.4) : r.area / (full ? 7 : 8);
    this.floor = Math.min(per, full ? Infinity : 34) * (this.low ? 0.7 : 1);
    const busy = this.style === 'pub' || this.style === 'sports' || this.style === 'tap' || this.style === 'show';
    this.goal = /\baxe|danc/i.test(`${this.trade} ${room}`) ? this.floor * 0.7 : Math.min(Math.max(this.floor * (busy ? 1 : 0.9), this.counts ? Math.min(countedSeats(this.counts), r.area / 3.5) : 0), Math.max(full ? 30 : 24, this.floor * 0.8));
    this.most = Math.round(clamp(r.area * 0.9, 20, 220) * (this.low ? 0.7 : 1));

    const depth = close || r.area < 35 ? 1.15 : 1.5;
    this.hard = [...this.ways.keep, ...ways.map((w) => around(w, 0.45)), ...plan.links.filter((l) => l.room === r.i).map((l) => around(l.at, 1.8)),
      ...r.doors.filter((d) => d.kind !== 'window').map((d) => approach(d, r.i, d.gap + depth, close ? 0.1 : 0, 3)),
      ...plan.exits.filter((x) => x.door.a === r.i).map((x) => around(x.spot, close ? 0.6 : 0.9))];
    this.sp = new Space(plan, r, ways);
    this.sp.keep.fill(0);
    this.sp.width = close ? 0.95 : clamp(Math.min(rw(r.inner), rd(r.inner)) * 0.22, 1, 1.4);
    if (this.sp.inner.length) { this.sp.ends = this.sp.ends.slice(0, 1); this.sp.inner = []; }
    if (!this.sp.joined()) this.sp.width = 0.9;
    if (!this.sp.joined()) this.sp.ends = this.sp.ends.slice(0, 1);
  }

  asks(kind: string) { return this.said.find((w) => knownKind(w) === kind && handles(w) && !ODD.some((re) => re.test(w))); }
  has(re: RegExp) { return this.said.find((w) => re.test(w)); }
  n(kind: string) { return this.counts?.get(kind)?.n ?? 0; }
  likes(s: Seating) { return this.sorts.includes(s); }

  sparse() { return !this.served || (this.r.area >= 20 && this.seats < this.floor * 0.75); }


  ware(kind: string, src: string, m: Got | null | undefined): Ware {
    const def = m?.def ?? CATALOG[kind] ?? CATALOG.crates, [w, h, d] = def.size;
    return { kind, src, def, w, h, d, model: m?.key, local: !!m?.local };
  }
  cached(key: string, f: () => Ware | null) { if (!this.memo.has(key)) this.memo.set(key, f()); return this.memo.get(key)!; }
  usual(kind: string, src = this.asks(kind) ?? kind): Ware {
    return this.cached(`${kind}|${src}`, () => this.ware(kind, src, this.o.modelOf?.(kind, src, this.r, 0)))!;
  }
  exact(kind: string, id: string, src: string): Ware | null {
    return this.cached(`=${id}|${src}`, () => {
      const m = this.o.exact?.(id, kind) ?? this.o.modelOf?.(kind, id, this.r, 0);
      return m && m.key.split('|')[0] === id ? this.ware(kind, src, m) : null;
    });
  }
  named(src: string): Ware | null {
    return this.cached(`?${src}`, () => {
      const m = this.o.knows?.(src, this.r) ? this.o.modelOf?.('custom', src, this.r, 0) : null;
      return m ? this.ware('custom', src, m) : null;
    });
  }
  local(test: (w: string, k: string | null) => boolean, kind?: string): Ware | null {
    for (const w of [...new Set([...this.a.local.map(vocab), ...this.said, ...(kind ? [kind] : [])])]) {
      const k = knownKind(w);
      if (!test(w, k)) continue;
      const m = this.o.modelOf?.(kind ?? k ?? 'custom', w, this.r, 0);
      if (m?.local) return this.ware(kind ?? k ?? 'custom', w, m);
    }
    return null;
  }
  made(what: Piece, src: string, size: Size, c = 0, c2 = 0): Ware {
    const at = (p: XZ, yaw: number, y: number) => barPiece(what, src, this.r.i, p, yaw, size, c, c2, y), it = at([0, 0], 0, 0);
    return { kind: it.kind, src, def: { size, seat: it.seat }, w: size[0], h: size[1], d: size[2], made: at };
  }
  bench(src: string, w: number, c: number): Ware { return this.made('banquette', src, [w, 1.1, 0.62], c); }

  stool() { return this.usual('stool'); }
  chair() {
    const src = this.asks('chair') ?? 'chair';
    if (this.seen.barrels) return this.exact('chair', 'furn_com_chair_wood_slat', src) ?? this.usual('chair', src);
    if (this.style === 'wine' && !this.local((_, k) => k === 'chair', 'chair')) return this.exact('chair', 'furn_com_chair_wood_slat', src) ?? this.usual('chair', src);
    return this.usual('chair', src);
  }


  make(p: Ware, c: XZ, f: XZ, y = 0): Item {
    const yaw = yawOf(f);
    if (p.made) return p.made(c, yaw, y);
    const h = Math.min(p.h, this.r.h - 0.02 - (y > 1.3 ? y : 0));
    const it: Item = { kind: p.kind, src: p.src, x: c[0], z: c[1], y, yaw, w: p.w, h, d: p.d, solid: !p.def.ghost && h > 0.3 && y < 1 && !p.def.hang, tint: this.a.tint, room: this.r.i, seat: p.def.seat, model: p.model, parts: p.w === p.def.size[0] ? p.def.parts : undefined };
    return it;
  }
  items(g: Suite, c: XZ, f: XZ) {
    const x = right(f);
    return g.bits.map((b) => this.make(b.p, add(add(c, x, b.x), f, b.y), [x[0] * b.fx + f[0] * b.fy, x[1] * b.fx + f[1] * b.fy]));
  }
  extent(g: Suite, c: XZ, f: XZ): Rect {
    const hx = Math.abs(f[0]) > 0.5 ? g.hd : g.hw, hz = Math.abs(f[0]) > 0.5 ? g.hw : g.hd;
    return { x0: c[0] - hx, x1: c[0] + hx, z0: c[1] - hz, z1: c[1] + hz };
  }
  free(q: Rect, gap = 0, wall = 0, through = false) {
    return !this.hard.some((z) => overlaps(z, q)) && (through || !this.front.some((z) => overlaps(z, q))) && this.sp.room(q, gap, wall);
  }
  stand(its: Item[], q?: Rect, force = false) {
    if (!force && this.a.taken.length >= this.most) return false;
    if (!this.sp.add(its, force, q)) return false;
    for (const i of its) { this.a.items.push(i); if (i.solid || i.seat) this.a.taken.push(foot(i)); this.seats += seatsOf(i.kind, i.w, i.d, i.seat); }
    return true;
  }
  put(g: Suite, c: XZ, f: XZ, gap: number, wall = 0) {
    const q = this.extent(g, c, f);
    if (!this.free(q, gap, wall) || !this.stand(this.items(g, c, f), q)) return false;
    if (g.seats) this.centres.push(c);
    return true;
  }
  person(c: XZ, f: XZ, role: Npc['role']) {
    const k = this.plan.grid.idx(c[0], c[1]);
    if (k < 0 || this.plan.cellRoom[k] !== this.r.i || !this.plan.free(k) || this.a.taken.some((t) => overlaps(t, around(c, 0.3))) || this.a.npcs.some((n) => far([n.x, n.z], c) < 1)) return false;
    this.a.npcs.push({ x: c[0], z: c[1], yaw: yawOf(f), role, room: this.r.i });
    return true;
  }
  depthAt(s: Side, t: number) {
    let d = 0.3;
    while (d < 30) { const p = s.at(t, d); if (this.plan.roomAt(p[0], p[1]) !== this.r.i) break; d += 0.3; }
    return d;
  }
  near(p: XZ) { const gap = (s: Side) => far(s.at(clamp(along(s, p), 0, s.len)), p); return this.walls.slice().sort((m, n) => gap(m) - gap(n)); }
  backs(s: Side, t: number, w: number, h: number, glass = false) { return unbroken(s, t, w / 2 + 0.02, glass || h < 1.15, h) && !this.cut(s, t, w / 2); }
  cut(s: Side, t: number, half: number) { return this.ways.between(s.at(t - half), s.at(t + half)); }
  cluttered(q: Rect, y0: number, y1: number) { return this.hung.some((h) => h.y0 < y1 && h.y1 > y0 && overlaps(h.q, q)); }

  lean(g: Suite, goal: XZ, o: Lean = {}): { s: Side; t: number } | null {
    const h = o.h ?? Math.max(...g.bits.map((b) => b.p.h)), deep = g.hd * 2;
    for (const s of o.walls ?? this.near(goal).slice(0, 10)) {
      if (s.len < g.hw * 2 + 0.1) continue;
      const aim = clamp(along(s, goal), g.hw + 0.05, s.len - g.hw - 0.05);
      for (let k = 0; k * 0.35 < s.len; k++) for (const sg of k ? [1, -1] : [1]) {
        const t = aim + sg * k * 0.35;
        if (t < g.hw + 0.04 || t > s.len - g.hw - 0.04 || !this.backs(s, t, g.hw * 2, h, o.glass)) continue;
        const body = span(s, t - g.hw, t + g.hw, 0.06, 0.06 + deep), c = s.at(t, 0.06 + g.hd);
        if (h > 1.3 && this.cluttered(inset(body, -0.1), 1, h)) continue;
        if (!this.free(body, o.gap ?? 0.05)) continue;
        const use = o.use ? span(s, t - g.hw, t + g.hw, 0.06 + deep, 0.06 + deep + o.use) : null;
        if (use && !this.sp.room(use, 0, 0)) continue;
        if (!this.stand(this.items(g, c, square(s.n)), this.extent(g, c, square(s.n)))) continue;
        if (use) this.front.push(use);
        if (g.seats) this.centres.push(c);
        return { s, t };
      }
    }
    return null;
  }
  one(p: Ware, goal: XZ, o?: Lean) { return p.h < this.r.h - 0.05 ? this.lean(suite([bit(p)]), goal, o) : null; }

  hang(p: Ware, goal: XZ, y = p.def.y ?? 1.3, walls = this.near(goal).slice(0, 10)) {
    const top = Math.min(y, this.r.h - p.h - 0.1);
    if (top < 0.6) return false;
    for (const s of walls) {
      if (s.len < p.w + 0.4) continue;
      const aim = clamp(along(s, goal), p.w / 2 + 0.2, s.len - p.w / 2 - 0.2);
      for (let k = 0; k * 0.4 < s.len; k++) for (const sg of k ? [1, -1] : [1]) {
        const t = aim + sg * k * 0.4;
        if (t < p.w / 2 + 0.15 || t > s.len - p.w / 2 - 0.15 || !clearAt(s.w, t, p.w / 2 + 0.1, top, top + p.h)) continue;
        const c = s.at(t, p.d / 2 + 0.03), it = this.make(p, c, square(s.n), top), q = inset(foot(it), -0.35);
        if (this.cluttered(q, top, top + p.h) || this.ways.blocks(it) || this.cut(s, t, p.w / 2) || this.a.items.some((i) => i.y < 0.1 && i.h > top + 0.05 && overlaps(inset(foot(i), -0.25), foot(it)))) continue;
        this.a.items.push({ ...it, solid: false });
        this.hung.push({ q, y0: top, y1: top + p.h }); this.a.hung.push(inset(foot(it), -0.1));
        return true;
      }
    }
    return false;
  }
  spots(goal: XZ, step = 0.6): XZ[] {
    const b = this.r.box, out: XZ[] = [], st = Math.max(step, Math.sqrt(rArea(b) / 1500));
    for (let x = b.x0 + 0.8; x < b.x1 - 0.7; x += st) for (let z = b.z0 + 0.8; z < b.z1 - 0.7; z += st) if (this.plan.roomAt(x, z) === this.r.i) out.push([x, z]);
    return out.sort((m, n) => far(m, goal) - far(n, goal));
  }
  find(g: Suite, goal: XZ, gap: number, f: XZ = right(this.into)) {
    for (const c of this.spots(goal, 0.5)) if (this.put(g, c, f, gap, 0.4) || this.put(g, c, right(f), gap, 0.4)) return c;
    return null;
  }


  run() {
    this.serve();
    if (!this.served) return;
    if (this.seen.timber !== undefined) this.timber(this.seen.timber);
    this.features();
    this.shelving();
    this.games();
    this.seating();
    this.screens();
    this.lamps();
    this.people();
  }
  get by() { return this.desk ? this.desk.s.at(this.desk.t, 0.5) : rCenter(this.r.inner); }

  serve() {
    const { r, style } = this, counters = this.asks('bar_counter') ?? this.asks('counter');
    const tasting = this.has(TASTING), mine = this.local((_, k) => k === 'bar_counter', 'bar_counter');
    const annex = this.known && !counters && !tasting && !mine && !this.asks('back_bar') && !this.asks('stool') && this.plan.rooms.some((q) => q !== r && q.kind === 'bar' && q.src.tenant === r.src.tenant);
    if (annex) { this.served = true; return; }
    const usual = mine ?? this.usual('bar_counter'), stock = !mine && r.area < 30 && usual.model && usual.w > 3 ? this.exact('bar_counter', 'furn_com_bar_counter', usual.src) ?? usual : usual;
    const long = /\blong\b[^.]{0,20}\bbar\b|expansive bar/i.test(r.src.use ?? '');
    const small = !!tasting || (style === 'wine' && !counters);
    let want = small ? clamp(r.area / 40, 2.4, 3.4) : clamp(2.2 + r.area / 34 + (long ? 1.5 : 0), 3, long ? 9 : r.area < 100 ? 4.6 : 9);
    if (this.seen.stone !== undefined) want = clamp(r.area / 28, 4, 10.5);
    const shortSide = Math.min(rw(r.inner), rd(r.inner));
    if (this.n('pool_table') > 2) want = Math.min(want, 6);
    want = Math.max(1.8, Math.min(want, Math.max(rw(r.box), rd(r.box)) - 1.6));

    const tap = this.has(TAPS), tapWare = tap ? this.named(tap) : null, ownBack = this.local((_, k) => k === 'back_bar', 'back_bar');
    const fancy = !mine && (small || style === 'wine' || this.seen.stone !== undefined || this.seen.timber !== undefined);
    const drawnBack = !ownBack && (fancy || (!!tap && !tapWare));
    const back = ownBack ?? (drawnBack ? null : this.usual('back_bar'));
    const backD = Math.max(back?.d ?? 0.55, tapWare?.d ?? 0), backH = Math.min(ownBack?.h ?? 2.5, r.h - 0.3);
    const cd = fancy ? (small ? 0.62 : 0.75) : stock.d;
    const fit = (len: number) => {
      if (fancy || !stock.model) return { each: Math.round(len * 10) / 10, n: 1 };
      const n = len > stock.w * 1.7 ? 2 : 1;
      return { each: clamp(len / n, stock.w * 0.7, stock.w * 1.4), n };
    };
    type Cand = { s: Side; t: number; each: number; n: number; off: number; tall: boolean; score: number };
    const depths = new Map<string, number>();
    const cands = (tall: boolean, k: number, ahead: number, glass = !tall): Cand | null => {
      const list: Cand[] = [], off = tall ? backD + 1.05 : 1.45;
      for (const s of this.walls) {
        const { each, n } = fit(Math.min(want * k, s.len - 0.8)), len = each * n, reach = off + cd;
        if (len > s.len - 0.3 || len < Math.min(1.6, want) || len < want * k * 0.6) continue;
        const face = dot(s.n, this.into), steps = Math.max(0, Math.floor((s.len - len - 0.3) / Math.max(0.4, s.len / 30)));
        for (let i = 0; i <= steps; i++) {
          const t = steps ? len / 2 + 0.15 + (i * (s.len - len - 0.3)) / steps : s.len / 2;
          if (!unbroken(s, t, len / 2, glass, backH) || (tall && this.cut(s, t, len / 2)) || !this.free(span(s, t - len / 2, t + len / 2, 0.05, reach))) continue;
          if (!this.sp.room(span(s, t - len / 2, t + len / 2, reach, reach + ahead), 0) || this.cluttered(span(s, t - len / 2, t + len / 2, 0, 1), 0, 2.5)) continue;
          const key = `${this.walls.indexOf(s)}|${Math.round(t)}`, deep = depths.get(key) ?? this.depthAt(s, t);
          depths.set(key, deep);
          const score = (face < -0.5 ? (small || shortSide > 10 ? 3 : 1.5) : face > 0.5 ? -5 : 1.5) + Math.min(far(s.at(t, 1), this.entry), small ? 12 : 7) * (small ? 0.6 : 0.5)
            + Math.min(deep - reach, 6) * 0.5 - Math.abs(t / s.len - 0.5) * 2 + len;
          list.push({ s, t, each, n, off, tall, score });
        }
      }
      list.sort((m, q) => q.score - m.score);
      return list.slice(0, 12).find((c) => this.leavesWay(span(c.s, c.t - (c.each * c.n) / 2, c.t + (c.each * c.n) / 2, 0.05, c.off + cd))) ?? null;
    };
    let c: Cand | null = null;
    const order: [boolean, number, number, boolean?][] = [[true, 1, 1.6], [true, 0.8, 1.5], [true, 0.62, 1.3]];
    if (tap || this.asks('back_bar') || this.seen.timber !== undefined) order.push([true, 0.9, 1.4, true], [true, 0.65, 1.3, true]);
    order.push([false, 0.85, 1.3], [false, 0.6, 1.2], [true, 0.45, 1.1], [false, 0.5, 1.0], [true, 0.5, 1.0, true]);
    for (const [tall, k, ahead, glass] of order) if ((c = cands(tall, k, this.close ? ahead * 0.8 : ahead, glass))) break;
    const src = tasting ?? counters ?? 'bar_counter';
    if (!c) return this.squeeze(fancy || !stock.model ? this.made('counter', src, [1.8, 1.05, 0.6], WALNUT, 0x6a4a32) : { ...stock, w: stock.w * 0.6 });

    const { s, t, each, n, off, tall } = c, len = each * n, f = square(s.n), front = off + cd, wood = this.tones[2];
    const desk: Ware = !fancy ? { ...stock, w: each }
      : this.seen.timber !== undefined ? this.made('rustic', src, [len, 1.07, cd], 0x7a5436, 0x5a3a24)
      : style === 'wine' || small ? this.made('counter', src, [len, 1.05, cd], WALNUT, 0x2e2420)
      : this.made('stone', src, [len, 1.07, cd], this.seen.stone ?? STONE, 0);
    this.stand(spread(n, len).map((x) => this.make(desk, s.at(t + x, off + cd / 2), f)), span(s, t - len / 2, t + len / 2, 0.05, front), true);
    this.served = true;

    let screens = 0;
    const tvs = this.tvCount(), h = Math.min(this.seen.stone !== undefined ? 3 : 2.5, r.h - 0.35);
    if (tall) {
      const core = tapWare && tapWare.w <= len + 1 && tapWare.h < r.h - 0.05 ? tapWare : tap ? this.made('taps', tap, [Math.min(len, 3.6), h, 0.6], OAK) : null;
      const rest = len - (core?.w ?? 0), run: Ware[] = core ? [core] : [];
      if (core) this.done.add(tap!);
      if (rest > 1.6 && (!core || this.asks('back_bar') || this.seen.timber !== undefined)) {
        if (back) {
          const w = clamp(rest, back.w * 0.75, back.w * 1.5);
          if (w <= rest + 0.6 && w <= s.len) run.push({ ...back, w });
        } else {
          const name = this.asks('back_bar') ?? this.has(RACK) ?? 'back_bar';
          const shelf = (w: number): Ware => (this.seen.stone !== undefined && tvs ? this.made('screens', name, [w, h, 0.55], 0x3a281e, 0xffb870)
            : this.seen.timber !== undefined ? this.made('shelves', name, [w, h, 0.55], 0x5a3e2a, 0xffb060)
            : style === 'wine' || small ? this.made('shelves', name, [w, h, 0.55], WALNUT)
            : this.made('shelves', name, [w, h, 0.55], wood, 0xffb870));
          if (this.seen.stone !== undefined && tvs) screens = tvs;
          if (core && rest > 3) { run.unshift(shelf(rest / 2)); run.push(shelf(rest / 2)); } else run.push(shelf(rest));
        }
      }
      const total = run.reduce((m, p) => m + p.w, 0);
      let x = clamp(t, Math.min(s.len / 2, total / 2), Math.max(s.len / 2, s.len - total / 2)) - total / 2;
      this.hung.push({ q: span(s, x, x + total, -0.1, 0.4), y0: 0, y1: 9 });
      for (const p of run) { this.stand([this.make(p, s.at(x + p.w / 2, p.d / 2 + 0.05), f)], undefined, true); x += p.w; }
    } else {
      this.stand([this.make(this.made('low', 'back_bar', [len, 0.95, 0.5], wood), s.at(t, 0.3), f)], undefined, true);
    }
    this.desk = { s, t, len, end: front, tall, screens };
    this.person(s.at(t + len * 0.12, off - 0.5), f, 'staff');
    if (len > 7 && !this.low) this.person(s.at(t - len * 0.28, off - 0.5), f, 'staff');
    if (this.seen.stone !== undefined) this.a.items.push(this.make(this.made('tiles', 'tile_strip', [len, 0.02, 2.7], 0x5a4030, 0xa8682c), s.at(t, front + 1.35), f));

    const noStools = this.known && !this.asks('stool') && this.said.some((w) => /^(armchair|sofa|chair)$/.test(knownKind(w) ?? ''));
    if (!noStools) {
      const st = this.stool(), m = Math.max(1, Math.floor((len - 0.1) / Math.max(0.8, st.w + 0.25)));
      const xs = spread(m, len - 0.15).filter((_, i) => !(this.seen.standing && m > 6 && i >= m - 4) && (!this.low || i % 2 === 0 || m < 5));
      const row = xs.map((x) => this.make(st, s.at(t + x, front + st.d / 2 + 0.08), neg(f))).filter((i) => this.free(foot(i)));
      if (row.length) this.stand(row);
    }
    const tight = this.close || r.area < 100;
    this.front.push(span(s, t - len / 2 - 0.5, t + len / 2 + 0.5, 0, front + (tight ? 1.3 : 1.8)));
  }

  leavesWay(q: Rect) {
    const c = rCenter(q), g = this.sp.add([{ kind: 'bar_counter', x: c[0], z: c[1], y: 0, yaw: 0, w: rw(q), h: 1, d: rd(q), solid: true, tint: 0, room: this.r.i }]);
    if (!g) return false;
    this.sp.groups.pop();
    this.sp.refresh();
    return true;
  }

  squeeze(q: Ware) {
    const hit = this.one(q, rCenter(this.r.inner), { use: 0.9, glass: true, walls: this.near(add(this.entry, this.into, 20)) });
    this.served = !!hit;
    if (hit) this.desk = { s: hit.s, t: hit.t, len: q.w, end: q.d, tall: false, screens: 0 };
  }

  tvCount() {
    const c = this.n('tv') + this.n('wall_tv');
    if (c) return Math.min(c, 8);
    const a = this.r.area;
    if (this.asks('tv') || this.asks('wall_tv')) return this.style === 'sports' ? clamp(Math.round(a / 40), 2, 5) : a > 120 ? 2 : 1;
    if (/\btvs?\b|televisions/i.test(this.r.src.use ?? '')) return 2;
    if (this.style === 'sports' && /sports/.test(this.trade)) return clamp(Math.round(a / 40), 2, 5);
    if (this.known) return 0;
    if (/arena|stadium/.test(this.plan.host ?? '')) return a > 40 ? 2 : 1;
    return this.style === 'pub' || this.style === 'sports' ? 2 : 0;
  }

  timber(c: number) {
    const b = this.r.box, H = this.r.h, cross: XZ = rw(b) > rd(b) ? [0, 1] : [1, 0], run = right(cross), len = cross[0] ? rd(b) : rw(b), wide = cross[0] ? rw(b) : rd(b);
    const n = clamp(Math.round(len / 4.5), 2, 7), step = len / n, drop = Math.min(1.15, H - 2.35), mid = rCenter(b), half = wide / 2 - 0.25;
    if (drop < 0.6) return;
    const post = this.made('post', 'timber_post', [0.3, H, 0.3], c), top = H - 0.2;
    const holds = (q: XZ) => [-1, 0, 1].every((sg) => { const e = add(q, cross, sg * half); return this.plan.roomAt(e[0], e[1]) === this.r.i; });
    let last: XZ | null = null;
    for (let i = 1; i < n; i++) {
      const m = add(mid, run, -len / 2 + i * step), at = [0, 0.5, -0.5, 1, -1].map((k) => add(m, run, k)).find(holds);
      if (!at) { last = null; continue; }
      for (const sg of [-1, 1]) { const it = this.make(post, add(at, cross, sg * half), run); if (this.free(foot(it), 0.02)) this.stand([it], undefined, true); }
      this.a.items.push(this.make(this.made('beam', 'timber_beam', [Math.round(half * 20) / 10, drop, 0.26], c), at, run, top - drop));
      if (last) for (const k of this.low ? [0] : [-0.55, 0, 0.55]) {
        const a = add([(at[0] + last[0]) / 2, (at[1] + last[1]) / 2], cross, k * half);
        this.a.items.push(this.make(this.made('festoon', 'string_lights', [Math.round(far(at, last) * 2) / 2, 0.4, 0.08], 0xffc880), a, cross, Math.max(2.4, top - 0.85)));
      }
      last = at;
    }
  }

  features() {
    const r = this.r, away = add(this.entry, this.into, Math.max(rw(r.box), rd(r.box)));
    const stage = this.asks('stage'), show = ['dj_booth', 'microphone', 'speaker'].filter((w) => this.said.includes(w) && this.named(w));
    if ((stage || (this.style === 'show' && !this.known)) && r.area > 60) {
      for (const k of [1, 0.75]) {
        const w = clamp(r.area / 45, 3, 5) * k, d = clamp(w * 0.5, 1.8, 2.4), deck = this.made('riser', stage ?? 'stage_platform', [w, 0.35, d]);
        const goal = this.desk ? add(rCenter(r.box), [rCenter(r.box)[0] - this.by[0], rCenter(r.box)[1] - this.by[1]], 3) : away;
        const hit = this.one(deck, goal, { use: 1.2, h: 2.2 });
        if (!hit) continue;
        const up = (name: string, x: number, y: number) => { const p = this.named(name)!; this.a.items.push({ ...this.make(p, hit.s.at(hit.t + x, 0.06 + d / 2 + y), square(hit.s.n), deck.h), solid: false }); this.done.add(name); };
        for (const name of show) {
          if (name === 'speaker') for (const sg of [-1, 1]) up(name, sg * (w / 2 - 0.45), d / 2 - 0.5);
          else up(name, name === 'microphone' && show.includes('dj_booth') ? w * 0.28 : 0, name === 'dj_booth' ? -d * 0.2 : d * 0.2);
        }
        break;
      }
    }
    const extras = [...new Set([...this.a.featured.map(vocab), ...show, ...(this.has(TAPS) ? [this.has(TAPS)!] : [])])];
    for (const w of extras) {
      if (this.done.has(w) || (w !== 'tap_wall' && handles(w))) continue;
      const p = this.named(w);
      if (!p || p.def.y !== undefined || p.def.hang || p.def.ghost || p.w * p.d > r.area / (p.local ? 3 : 8)) continue;
      if (this.one(p, w === 'tap_wall' ? this.by : away, { use: 0.9 }) ?? (p.local ? this.one(p, this.by, { glass: true, walls: this.walls }) : null)) this.done.add(w);
    }
  }

  shelving() {
    const { r, style } = this, flank = right(this.into), mid = rCenter(r.inner);
    const rack = this.has(RACK) ?? (style === 'wine' && !this.known ? 'wine_rack' : undefined);
    if (rack) {
      const mine = this.local((w) => RACK.test(w));
      const bays = this.retail ? Math.round(clamp(r.area / (this.asks('display_table') ? 12 : 28), 3, 10)) : this.n('wall_shelf') || (style === 'wine' ? 3 : 2);
      const tall = Math.min(2.4, r.h - 0.5), W = 2;
      const bins = mine ?? this.made('bins', rack, [W, 1.35, 0.5], 0x5e4028), cubbies = mine ?? this.made('cubbies', rack, [W, tall, 0.45], 0x5e4028);
      let left = this.low ? Math.ceil(bays * 0.7) : bays;
      if (this.retail) {
        for (const [sg, p] of [[1, cubbies], [-1, bins]] as const) for (let i = 0, m = Math.ceil(left / (sg > 0 ? 2 : 1)); i < m; i++) {
          const goal = add(add(this.entry, flank, sg * 30), this.into, 2 + i);
          const walls = this.walls.filter((s) => dot(s.n, flank) * sg < -0.5).sort((u, v) => v.len - u.len);
          if (this.one(p, goal, { use: 1.0, walls })) left--; else break;
        }
      }
      for (; left > 0; left--) if (!this.one(cubbies, this.by, { use: 0.9 }) && !this.one(bins, this.by, { use: 0.9, h: 1.2 })) break;
    }
    const shelf = this.asks('wall_shelf');
    if (shelf && !(rack && style === 'wine')) this.one(this.usual('wall_shelf', shelf), this.by, { use: 0.8 });
    const show = this.asks('display_table');
    if (show) for (let i = 0; i < Math.min(this.n('display_table') || 1, 3); i++) {
      const own = this.local((_, k) => k === 'display_table', 'display_table');
      this.find(suite([bit(own ?? (style === 'wine' ? this.made('trolley', show, [1.4, 1.0, 0.75], 0x4a3224) : this.usual('display_table', show)))]), add(this.entry, this.into, 4 + i * 3), 1.0);
    }
    const cooler = this.asks('cooler');
    if (cooler && this.seen.stone === undefined) {
      const p = this.usual('cooler', cooler);
      let at = this.by;
      for (let i = 0, m = Math.min(this.n('cooler') || 1, style === 'lounge' ? 1 : 3); i < m; i++) { const hit = this.one(p, at, { use: 0.8, gap: 0.02 }); if (!hit) break; at = hit.s.at(hit.t); }
    }
    const keg = this.has(KEG), cask = this.has(CASK);
    if (keg) this.one(this.local((w) => KEG.test(w)) ?? this.made('kegs', keg, [1.35, 1.22, 0.45]), this.by, { use: 0.5 });
    if (cask || this.seen.barrels) for (let i = 0; i < (this.seen.barrels ? 5 : 2); i++) {
      const goal = i < 2 ? add(add(this.entry, flank, i ? 4 : -4), this.into, 2.5) : i === 2 ? this.by : add(mid, this.into, (i - 3.5) * 30);
      this.one(this.made('barrel', cask ?? 'barrel', [0.7, 0.95, 0.7], 0x8a6038), goal, { use: 0.3 });
    }
    const juke = this.has(JUKE);
    if (juke) this.one(this.local((w) => JUKE.test(w), 'arcade') ?? this.made('jukebox', juke, [0.85, 1.55, 0.6]), add(mid, flank, 20), { use: 0.8 });
    const ledge = this.has(LEDGE);
    if (ledge) {
      const mine = this.local((w) => LEDGE.test(w));
      if (mine) this.one(mine, mid, { use: 0.8 });
      else for (let i = 0, m = this.seen.barrels ? 2 : 1; i < m; i++) this.ledge(ledge);
    }
  }

  ledge(src: string) {
    const glass = (s: Side) => s.w.cuts.reduce((m, c) => m + (c.kind === 'window' ? c.t1 - c.t0 : 0), 0);
    const walls = this.walls.slice().sort((m, n) => glass(n) - glass(m) || n.len - m.len);
    for (const w of [4.2, 3, 2]) {
      const p = this.made('ledge', src, [w, 1.07, 0.4], OAK), st = this.stool();
      const g = suite([bit(p), ...spread(Math.floor(w / 0.85), w).map((x) => bit(st, x, p.d / 2 + st.d / 2 + 0.05, 0, -1))]);
      for (const s of walls) if (this.lean(g, s.at(s.len / 2), { walls: [s], use: 0.7, glass: true })) return;
    }
  }

  games() {
    const { r, said, style } = this, usual = style === 'pub' || style === 'sports';
    const game = (k: 'pool_table' | 'arcade') => (this.known || usual) && barGame(r, k, said, this.known, this.trade);
    if (game('pool_table')) {
      const p = this.usual('pool_table'), g = suite([bit(p)]), m = clamp(this.n('pool_table') || 1, 1, 8);
      const b = r.inner, lengthwise: XZ = rw(b) > rd(b) ? [0, 1] : [1, 0], L = Math.max(rw(b), rd(b));
      let run = right(lengthwise);
      if (dot([this.entry[0] - rCenter(b)[0], this.entry[1] - rCenter(b)[1]], run) > 0) run = neg(run);
      const rack: XZ[] = [];
      for (let i = 0; i < m; i++) {
        const goal = m === 1 ? rCenter(b) : i ? add(rack[rack.length - 1], run, -(p.w + 1.6)) : add(rCenter(b), run, L / 2);
        const gap = m === 1 ? 1.1 : 1.5;
        const c = this.spots(goal, 0.4).find((q) => this.free(this.extent(g, q, lengthwise), i && m > 1 ? gap : 1.0, 0.9, true) && this.stand(this.items(g, q, lengthwise)));
        if (!c) break;
        rack.push(c); this.front.push(inset(this.extent(g, c, lengthwise), -1.0));
      }
    }
    if (game('arcade')) {
      const p = this.usual('arcade'), counted = this.counts?.get('arcade');
      let left = Math.min(counted && !JUKE.test(counted.src) ? counted.n : this.asks('arcade') ? 1 : r.area > 40 ? 3 : 1, 6);
      const goal = this.desk ? add(this.by, this.desk.s.n, 25) : this.entry;
      let at = goal;
      while (left > 0) {
        const hit = this.one(p, at, { use: 0.8, gap: 0.05 });
        if (!hit) break;
        at = hit.s.at(hit.t); left--;
        this.a.items[this.a.items.length - 1].tint += left;
      }
    }
  }


  high(i = 0): Suite {
    const src = this.asks('high_table') ?? 'high_top_table';
    const t = !this.seen.barrels ? this.usual('high_table', src) : i % 2 ? this.made('plank_table', src, [0.75, 1.07, 0.75], 0x8a6442) : this.made('barrel_table', src, [0.8, 1.07, 0.8], 0x8a6038, 0x7a5232);
    return this.set(t, this.stool(), 2);
  }
  set(t: Ware, c: Ware, per = 4, ends = false): Suite {
    const n = clamp(Math.round(t.w / 0.75), 1, per), y = t.d / 2 + c.d / 2 - 0.04, bits = [bit(t)];
    for (const x of spread(n, t.w)) bits.push(bit(c, x, y, 0, -1), bit(c, x, -y, 0, 1));
    if (ends) bits.push(bit(c, t.w / 2 + c.d / 2, 0, -1, 0), bit(c, -t.w / 2 - c.d / 2, 0, 1, 0));
    return suite(bits);
  }
  two(four = false) {
    const src = this.asks('cafe_table') ?? 'cafe_table';
    const t = this.style === 'wine' || this.style === 'lounge' ? this.local((_, k) => k === 'cafe_table', 'cafe_table') ?? this.exact('cafe_table', 'furn_hd_var_com_table_bistro_round_a', src) ?? this.usual('cafe_table', src) : this.usual('cafe_table', src);
    return this.set(t, this.chair(), 1, four);
  }
  four() {
    let t = this.usual('table', this.said.find((w) => knownKind(w) === 'table' && !/communal/.test(w)) ?? 'dining_table');
    if (t.w > 1.3 && !t.local) t = this.exact('table', 'furn_com_table_four_top', t.src) ?? (t.model ? t : { ...t, w: 0.95, d: 0.9 });
    return t.w > 1.3 ? this.set(t, this.chair()) : this.set(t, this.chair(), 1, true);
  }
  shared() {
    const src = this.has(/communal_table/) ?? 'communal_table';
    let t = this.usual('table', src);
    if (this.r.area < 110 && t.w > 2) t = { ...t, w: t.w * 0.85 };
    return this.set(t, this.chair());
  }
  round() {
    const t = this.usual('round_table');
    return suite([bit(t), ...[0, 1, 2, 3].flatMap((q) => [-0.4, 0.4].map((x) => { const a = (q * Math.PI) / 2, ca = Math.round(Math.cos(a)), sa = Math.round(Math.sin(a)), y = t.d / 2 + 0.2; return bit(this.chair(), x * ca + y * sa, y * ca - x * sa, -sa, -ca); }))]);
  }

  tub(c: number) { return this.local((_, k) => k === 'armchair', 'armchair') ?? this.made('tub', this.asks('armchair') ?? 'lounge_chair', [0.76, 0.8, 0.74], c); }
  lowtop(src: string, coffee: boolean): Ware {
    if (coffee) return this.usual('coffee_table');
    return this.seen.marble ? this.made('bistro', 'round_table', [0.7, 0.68, 0.7], 0xe8e4dc, 0xb89248) : this.made('bistro', src, [0.7, 0.62, 0.7], 0x2e2622, 0xb89248);
  }

  banquette(m: number, chair: Ware, goal: XZ, over = 1.1, walls?: Side[]) {
    const cloth = this.seen.bench ?? this.banquetteTone ?? this.tones[0], W = 1.3, b = this.bench(this.has(BENCH) ?? 'banquette', W, cloth);
    const t = chair.kind === 'armchair' ? this.lowtop('side_table', false) : this.usual('cafe_table', this.asks('cafe_table') ?? 'cafe_table');
    for (let k = m; k >= 2; k--) {
      const xs = spread(k, k * W), y = b.d / 2 + 0.05;
      const g = suite([...xs.map((x) => bit(b, x)), ...xs.flatMap((x) => [bit(t, x, y + t.d / 2), bit(chair, x, y + t.d + chair.d / 2, 0, -1)])]);
      const hit = this.lean(g, goal, { use: 0.8, h: over, walls });
      if (hit) return { ...hit, w: k * W };
    }
    return null;
  }

  seating() {
    const { r, style, seen, desk } = this, soft = style === 'lounge' || style === 'club', mid = rCenter(r.inner), has = (k: string) => !!this.asks(k);
    const communal = !!this.has(/communal_table/), dining = this.said.some((w) => knownKind(w) === 'table' && !/communal/.test(w));
    const loose = !['high_table', 'cafe_table', 'table', 'round_table'].some(has);
    if (this.retail && !this.asks('table')) this.goal = Math.min(this.goal, this.floor * 0.8);
    const highs = has('high_table') || (this.likes('high_tops') && (loose || !(soft || style === 'wine')));
    const plain = loose && !soft && style !== 'wine' && !has('armchair') && !this.likes('small_tables');
    const side = desk ? add(this.by, desk.s.n, desk.end + 3) : mid, opposite = desk ? add(this.by, desk.s.n, 40) : add(mid, right(this.into), 30);


    const wish = (k: Seating) => this.likes(k) && !['table', 'cafe_table', 'high_table'].some((q) => this.n(q) > 1) && !(k === 'round_tables' && dining);
    const benchy = !!this.has(BENCH) || wish('banquette') || (style === 'club' && loose && !has('booth'));
    if (benchy && r.area > 40) {
      const c = soft || has('armchair') ? this.tub(seen.facing ?? this.tones[1]) : this.chair();
      const m = clamp(Math.round(r.area / 55), 2, seen.mirror ? 4 : 5);
      const hit = seen.mirror ? this.banquette(m, c, side, 2.6) ?? this.banquette(m, c, side) : this.banquette(m, c, opposite);
      if (hit && seen.mirror) { this.hang(this.made('arch', 'mirror', [Math.min(hit.w - 0.6, 4.4), 1.3, 0.06], 0xb89248), hit.s.at(hit.t), 1.3, [hit.s]); this.banquette(3, c, mid, 1.1, this.walls.filter((q) => !desk || Math.abs(dot(q.n, desk.s.n)) < 0.5)); }
      else if (hit && r.area > 200) this.banquette(3, c, mid);
    }
    const booths = has('booth') ? this.n('booth') || clamp(Math.round(r.area / 35), 2, 6) : wish('booths') ? 2 : 0;
    if (booths && r.area >= 40) {
      const p = this.usual('booth', this.asks('booth') ?? 'booth_seating'), g = suite([p.d > p.w + 0.3 ? bit(p, 0, 0, 1, 0) : bit(p)]);
      let at = opposite;
      for (let i = 0; i < Math.min(booths, 8); i++) { const hit = this.lean(g, at, { use: 0.7, gap: 0.03, glass: true }); if (!hit) break; at = hit.s.at(hit.t); }
    }
    if (has('sofa') || (wish('lounge') && !has('armchair') && !soft)) for (let i = 0; i < Math.min(this.n('sofa') || 1, 3); i++) {
      const so = this.usual('sofa'), ct = this.usual('coffee_table');
      const g = suite([bit(so), bit(ct, 0, so.d / 2 + ct.d / 2 + 0.35)]);
      if (!this.lean(g, opposite, { use: 0.6, gap: 0.2 })) this.lean(g, opposite, { gap: 0.05, glass: true }) ?? this.one(so, opposite, { use: 0.5, glass: true });
    }
    if (has('bench')) for (let i = 0; i < Math.min(this.n('bench') || 1, 3); i++) this.one(this.usual('bench'), mid, { use: 0.7, gap: 0.4 });

    const big = communal || wish('communal');
    if (big && r.area > 50) { const g = this.shared(); this.find(g, side, 1.0) ?? this.find(g, side, 0.5); if (communal && r.area > 200 && !seen.barrels) this.find(g, opposite, 1.0); }
    if ((has('round_table') || (wish('round_tables') && !soft)) && r.area > 80) this.find(this.round(), mid, 1.0);

    const mix: Suite[] = [];
    if (highs || plain) mix.push(this.high(0), this.high(1));
    if (has('cafe_table') || wish('small_tables')) mix.push(this.two(), this.two(true));
    if (dining) mix.push(this.four(), this.four());
    if (dining && this.n('table') > 2) {
      const t = this.four(), duo = this.set(t.bits[0].p, this.chair(), 1);
      for (let i = 0; i < Math.min(this.n('table'), 8); i++) if (!this.find(i % 2 && r.area < 120 ? duo : t, i ? this.centres[this.centres.length - 1] : mid, r.area < 150 ? 0.55 : 0.9)) this.find(duo, mid, 0.5);
    }

    const placed = this.a.items.filter((i) => i.kind === 'armchair').length;
    const arms = has('armchair') ? Math.max(2, Math.min(this.n('armchair') || clamp(Math.round(r.area / 25), 2, 8), 16) - placed) : style === 'lounge' && loose && r.area > 30 ? clamp(Math.round(r.area / 18), 2, mix.length ? 4 : 12) : 0;
    let left = seen.armchairs !== undefined ? clamp(Math.ceil(this.floor * 0.8 - this.seats), 4, 12) : arms;
    if (arms) {
      const coffee = has('coffee_table'), low = this.lowtop(seen.marble ? 'round_table' : 'side_table', coffee);
      const c = seen.armchairs !== undefined ? this.exact('armchair', 'furn_hd_var_home_armchair_a', this.asks('armchair') ?? 'lounge_chair') ?? this.tub(seen.armchairs) : soft && (arms > 4 || !has('armchair')) ? this.tub(this.tones[1]) : this.usual('armchair', this.asks('armchair') ?? 'lounge_chair');
      const x = low.w / 2 + c.d / 2 + 0.12, y = low.d / 2 + c.d / 2 + 0.12, ends = [bit(c, x, 0, -1, 0), bit(c, -x, 0, 1, 0)];
      const pair = suite([bit(low), ...ends]);
      const four = coffee ? suite([bit(low), ...[-0.48, 0.48].flatMap((o) => [bit(c, o, y, 0, -1), bit(c, o, -y)])]) : suite([bit(low), ...ends, bit(c, 0, y, 0, -1), bit(c, 0, -y)]);
      const glass = r.windows.length ? r.windows[r.windows.length >> 1].at : this.entry;
      let at: XZ = add(glass, [mid[0] - glass[0], mid[1] - glass[1]], 0.3);
      while (left > 0) {
        const g = left >= 4 && !this.n('coffee_table') ? four : pair, q = this.find(g, at, this.close ? 0.7 : 1.1) ?? (g === four ? this.find(pair, at, 0.7) : null);
        if (!q) break;
        left -= this.a.items.slice(-4).filter((i) => i.kind === 'armchair' && far([i.x, i.z], q) < 1.6).length || 2;
        at = q;
      }
    }
    const aim = r.area > 900 ? this.goal * 0.6 : this.goal;
    const more = () => { const c = this.tub(seen.facing ?? this.tones[1]), t = this.lowtop('side_table', false), x = t.w / 2 + c.d / 2 + 0.1; return suite([bit(t), bit(c, x, 0, -1, 0), bit(c, -x, 0, 1, 0)]); };
    const fills = seen.armchairs !== undefined ? [more()] : mix.length ? mix : [this.two(true), this.two()];
    const upTo = seen.armchairs !== undefined ? this.floor * 0.78 : mix.length ? aim : Math.min(aim, this.floor * (arms || soft || this.retail ? 0.8 : 1));
    if (this.seats < upTo) this.rows(fills, this.close ? 0.65 : 1.05, upTo);
    if (this.seats < upTo * 0.9) this.fill(fills, this.close ? 0.5 : 0.7, upTo);
    if (this.seats < this.floor * 0.8 && seen.armchairs === undefined) {
      const least = fills.reduce((m, n) => (n.hw * n.hd < m.hw * m.hd ? n : m));
      for (let i = 0; i < 6 && this.seats < this.floor; i++) if (!this.lean(least, mid, { gap: 0.5, h: 1, glass: true })) break;
    }
  }
  across(q: Rect): XZ { return rw(q) > rd(q) ? [0, 1] : [1, 0]; }
  rows(mix: Suite[], gap: number, aim: number) {
    const hw = Math.max(...mix.map((g) => g.hw)), hd = Math.max(...mix.map((g) => g.hd));
    let k = 0;
    for (const q of this.parts) {
      const f = this.across(q), du = (f[0] ? hd : hw) * 2 + gap, dv = (f[0] ? hw : hd) * 2 + gap, c = rCenter(q);
      const nu = Math.max(1, Math.floor((rw(q) - 0.3 + gap) / du)), nv = Math.max(1, Math.floor((rd(q) - 0.3 + gap) / dv));
      let cells: XZ[] = [];
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) cells.push([c[0] + (i - (nu - 1) / 2) * du, c[1] + (j - (nv - 1) / 2) * dv]);
      cells = cells.filter((p) => this.free(this.extent(mix[0], p, f), gap * 0.8, 0.15));
      const need = Math.ceil((aim - this.seats) / Math.max(1, mix.reduce((m, g) => m + g.seats, 0) / mix.length));
      if (this.retail) cells.sort((m, n) => far(n, this.entry) - far(m, this.entry));
      else if (cells.length > need && need > 0) { const step = cells.length / need; cells = [...Array.from({ length: need }, (_, i) => cells[Math.floor((i + 0.5) * step)]), ...cells]; }
      for (const p of cells) {
        if (this.seats >= aim) return;
        if (this.put(mix[k % mix.length], p, f, gap * 0.8, 0.15)) k++;
      }
    }
  }
  fill(mix: Suite[], gap: number, aim: number) {
    let k = 0;
    const least = mix.reduce((m, n) => (m.hw * m.hd <= n.hw * n.hd ? m : n)), cells = this.spots(this.retail ? add(this.entry, this.into, 30) : this.by, 0.5), f = this.across(this.r.inner);
    for (const only of [null, least]) for (const turn of [f, right(f)]) for (const c of cells) {
      if (this.seats >= aim) return;
      if (this.put(only ?? mix[k % mix.length], c, turn, gap, 0.1)) k++;
    }
  }


  screens() {
    const { r, style } = this, tvs = Math.max(0, this.tvCount() - (this.desk?.screens ?? 0)), c = rCenter(r.box), R = Math.max(rw(r.box), rd(r.box)) / 2;
    const about = (i: number, m: number): XZ => { const a = ((i + 0.3) / m) * Math.PI * 2 + Math.atan2(this.into[1], this.into[0]); return [c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R]; };
    for (const w of this.a.local.map(vocab)) if (knownKind(w) === 'art') {
      const p = this.usual('art', w);
      if (p.local && this.hang(p, about(1.5, 3), p.def.y ?? 1.3, this.near(about(1.5, 3)))) this.done.add('art');
    }
    if (this.desk?.screens) { this.done.add('tv'); this.done.add('wall_tv'); }
    if (tvs) {
      const p = this.usual('wall_tv', this.asks('wall_tv') ?? this.asks('tv') ?? 'tv');
      for (let i = 0; i < tvs; i++) {
        const walls = this.near(tvs === 1 ? this.by : about(i, tvs));
        if (!this.hang(p, tvs === 1 ? this.by : about(i, tvs), 1.9, walls) && !this.hang(p, tvs === 1 ? this.by : about(i, tvs), 1.4, walls)) break;
        this.done.add('tv'); this.done.add('wall_tv');
      }
    }
    const neon = this.has(NEON) ?? ((!this.known && (style === 'pub' || style === 'sports' || style === 'club')) || (style === 'sports' && /college|campus|dive/.test(this.trade)) ? 'neon' : undefined);
    if (neon) this.hang(this.usual('neon', neon), this.desk ? add(this.by, this.desk.s.n, R * 2) : about(0, 3), 1.95);
    const art = this.asks('art');
    if (art && !this.done.has('art')) for (let i = 0, m = this.n('art') || clamp(Math.round(r.area / 60), 1, 3); i < m; i++) {
      const w = this.ware('art', art, this.o.modelOf?.('art', art, r, this.low ? 0 : i % 2));
      if (!this.hang(w, about(i + 0.5, m), w.def.y ?? 1.3, this.near(about(i + 0.5, m)))) break;
      this.done.add('art');
    }
  }

  lamps() {
    const H = this.r.h, lid = this.r.inner;
    if (this.seen.coffers !== undefined) this.a.items.push(this.make(this.made('grid', 'coffers', [rw(lid), 0.3, rd(lid)], this.seen.coffers), rCenter(lid), [0, 1], H - 0.3));
    if (this.a.local.some((w) => /pendant|chandelier|lamp/.test(w)) || H < 2.7) return;
    const drop = (y: number) => Math.round((H - y) * 20) / 20;
    if (this.seen.globes) {
      const d = drop(Math.max(2.3, Math.min(2.6, H - 1))), g = this.made('globes', 'pendant_light', [1.5, d, 1.5], 0xb89248), nx = Math.max(1, Math.round(rw(this.r.inner) / 6.5)), nz = Math.max(1, Math.round(rd(this.r.inner) / 6.5)), b = this.r.inner;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) this.a.items.push(this.make(g, [b.x0 + ((i + 0.5) * rw(b)) / nx, b.z0 + ((j + 0.5) * rd(b)) / nz], this.into, H - d));
      return;
    }
    if (this.style !== 'wine' || !this.has(/pendant/)) return;
    const d = drop(2.35), g = this.made('dome', 'pendant_light', [0.42, d, 0.42], 0xc0784a), at: XZ[] = [];
    const first = this.desk ? spread(2, this.desk.len).map((x) => this.desk!.s.at(this.desk!.t + x, this.desk!.end - 0.3)) : [];
    for (const c of [...first, ...this.centres]) if (at.length < (this.low ? 6 : 12) && !at.some((q) => far(q, c) < 2)) { at.push(c); this.a.items.push(this.make(g, c, this.into, H - d)); }
  }

  people() {
    const m = this.r.area > 80 ? 3 : 1, spots = this.desk ? [-0.3, 0.35, 0].map((k) => this.desk!.s.at(this.desk!.t + k * this.desk!.len, this.desk!.end + 1.35)) : [rCenter(this.r.inner)];
    spots.slice(0, m).forEach((c) => this.person(c, this.desk ? neg(square(this.desk.s.n)) : this.into, 'guest'));
  }
}
