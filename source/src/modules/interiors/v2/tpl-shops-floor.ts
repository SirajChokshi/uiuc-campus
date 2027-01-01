import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG } from '../catalog.ts';
import { anchors, itemRect, stairRect, type Item, type Npc } from '../furnish.ts';
import { PIECES, barPiece, type Piece } from '../gen/barkit-draw.ts';
import { approach } from '../gen/ease-clear.ts';
import { inwardOf, union } from '../gen/spacing.ts';
import { Ways } from '../gen/trades-ways.ts';
import { ware, type Goods, type Ware } from '../gen/wares.ts';
import { clamp, inPoly, inset, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Door, PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import type { Choice } from '../match.ts';
import { hold } from './kits-held.ts';
import { fixture, isFixture } from './tpl-shops-fixtures.ts';
import { SIDEBOARD, sideboard, type Sideboard } from './tpl-shops-tableware.ts';

export interface Bit { it: Item; x: number; z: number; a: number; opt?: boolean }
export const bit = (it: Item, x = 0, z = 0, a = 0, opt = false): Bit => ({ it, x, z, a, opt });
export const HALF_TURN = Math.PI, QUARTER = Math.PI / 2;

export interface WallOpts { off?: number; gap?: number; glass?: boolean; front?: number }

const around = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });
const hits = (l: Rect[], q: Rect) => l.some((t) => overlaps(t, q));
const stands = (it: Item) => it.y < 0.3 && (it.solid || !!it.seat || it.h > 0.3);
export const dist = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]);
export const ahead = (p: XZ, f: XZ, z: number, x = 0): XZ => [p[0] + f[0] * z + f[1] * x, p[1] + f[1] * z - f[0] * x];
export const neg = (f: XZ): XZ => [-f[0], -f[1]];
export const side = (f: XZ): XZ => [f[1], -f[0]];
export const pos = (it: Item): XZ => [it.x, it.z];

const BUILT: Partial<Record<Piece, [[number, number, number], number, number, number?]>> = {
  counter: [[3.6, 1.05, 0.7], 0x4a2e20, 0x2e2420], cubbies: [[1.8, 2.1, 0.45], 0x5e4028, 0], kegs: [[1.35, 1.22, 0.45], 0, 0], barrel: [[0.7, 0.95, 0.7], 0x8a6038, 0],
  barrel_table: [[0.8, 1.07, 0.8], 0x8a6038, 0x7a5232, 1.07], jukebox: [[0.85, 1.55, 0.6], 0, 0],
  tub: [[0.76, 0.8, 0.74], 0x7a3a2c, 0], bistro: [[0.7, 0.62, 0.7], 0x2e2622, 0xb89248, 0.62],
};

const UPHOLSTERY = [0x7a3a2c, 0x3e5a4a, 0x34485e, 0x9a7448, 0x6e2a34];

export class Shop {
  f: Floor; r: PRoom; R: () => number;
  items: Item[] = []; npcs: Npc[] = [];
  walls: Side[];
  door?: Door;
  entry: XZ; inward: XZ;
  W: number; D: number; o: XZ;
  private taken: Rect[] = [];
  private kept: Rect[] = [];
  private hung: Rect[] = [];
  private tall: { q: Rect; top: number }[] = [];
  private ways: Ways;
  private square: boolean;
  private memo = new Map<string, Item | null>();
  private tops = new Map<string, number>();
  private tills = new Map<string, number>();
  banned: (id: string) => boolean = () => false;

  constructor(f: Floor, r: PRoom) {
    const plan = f.plan;
    this.f = f; this.r = r;
    this.R = makeRng(11, `shops:${f.b.id}:${r.src.id}`);
    this.walls = r.walls.filter((w) => w.len > 0.9).map((w) => sideOf(r, w));
    this.square = r.poly.length === 1 && rArea(r.box) < r.area * 1.02;
    this.door = wayIn(plan, r);
    const n: XZ = this.door ? inwardOf(this.door, r.i) : rw(r.inner) > rd(r.inner) ? [1, 0] : [0, 1];
    this.inward = Math.abs(n[0]) > Math.abs(n[1]) ? [Math.sign(n[0]), 0] : [0, Math.sign(n[1])];
    this.W = this.inward[0] ? rd(r.inner) : rw(r.inner); this.D = this.inward[0] ? rw(r.inner) : rd(r.inner);
    this.o = ahead(rCenter(r.inner), this.inward, -this.D / 2);
    this.entry = this.door ? ahead(this.door.at, n, 0.8) : this.o;

    const pts = anchors(plan, r, f.opts.keep ?? f.keep), small = Math.min(this.W, this.D) < 4.5;
    for (const p of pts) this.kept.push(around(p, 0.6));
    for (const d of r.doors) if (d.kind !== 'window') this.kept.push(approach(d, r.i, d.gap + (small ? 1.2 : 1.5), 0, 2.6));
    for (const e of plan.exits) {
      if (e.door.a === r.i) this.kept.push(around(e.spot, 0.9));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) this.kept.push(around(e.land, 1.3));
    }
    for (const s of f.stairs) if (s.link.room === r.i) this.kept.push(stairRect(s, 0.6));
    this.ways = new Ways(plan, r, pts, 0.45);
  }

  at(u: number, v: number): XZ { return ahead(this.o, this.inward, v, u); }
  depth(p: XZ) { return (p[0] - this.o[0]) * this.inward[0] + (p[1] - this.o[1]) * this.inward[1]; }
  get low() { return (this.f.opts.density ?? 1) < 1; }
  count(n: number, lo: number, hi: number) { return Math.round(clamp(Math.round(n), lo, hi) * (this.low ? 0.7 : 1)) || (lo ? 1 : 0); }

   
  get(kind: string, ids: string): Item | null {
    const key = `${kind}|${ids}`;
    if (this.memo.has(key)) return this.memo.get(key)!;
    let it: Item | null = null;
    for (const name of ids.split(/[ |]/)) {
      if (name[0] === '~') {
        const [, what, goods, hex] = name.split('~'), made = ware(what as Ware, this.r.i, goods as Goods, parseInt(hex, 16));
        if (made.h <= this.r.h - 0.1) { it = made; break; }
        continue;
      }
      if (name[0] === '^') {
        if (Object.hasOwn(SIDEBOARD, name.slice(1))) { const made = sideboard(name.slice(1) as Sideboard, this.r.i); if (made.h <= this.r.h - 0.1) { it = made; break; } continue; }
        const own = name.slice(1);
        if (isFixture(own)) { const made = fixture(own, this.r.i); if (made.h <= this.r.h - 0.1) { it = made; break; } continue; }
        const what = own as Piece, b = BUILT[what];
        if (!b || b[0][1] > this.r.h - 0.1 || this.banned(name)) continue;
        const made = barPiece(what, PIECES[what], this.r.i, [0, 0], 0, b[0], what === 'tub' ? UPHOLSTERY[this.r.i % UPHOLSTERY.length] : b[1], b[2]);
        if (b[3]) this.tops.set(made.fix, b[3]);
        it = made;
        break;
      }
      const id = /^(prop|veh)_/.test(name) ? name : `furn_${name}`;
      if (this.banned(id)) continue;
      const m = this.f.exact(id, kind) as Choice | null;
      if (!m) continue;
      const [w, h, d] = m.def.size, y = m.def.y ?? 0;
      if (h > this.r.h - 0.1) continue;
      const x = (m.e?.extra ?? {}) as Record<string, unknown>, marks = (x.anchors ?? {}) as Record<string, { position?: number[] }>;
      const top = Number(x.surface_height_m) || marks.anchor_surface?.position?.[1] || (h < 1.15 ? h : 0);
      this.tops.set(m.key, top);
      const staff = marks.anchor_staff?.position?.[0] ?? 0;
      this.tills.set(m.key, Math.abs(staff) < w / 2 ? -staff : 0);
      it = { kind, src: id, x: 0, z: 0, y, yaw: 0, w, h, d, solid: (!m.def.ghost || kind === 'crates') && h > 0.3 && y < 1 && !m.def.hang, seat: m.def.seat, tint: 0, room: this.r.i, model: m.key };
      if (kind !== 'art') hold(this.f.plan, this.r.i, m.key);
      break;
    }
    this.memo.set(key, it);
    return it;
  }
  drawn(it: Item) { return !it.model; }
  top(it: Item) { return this.tops.get(it.model ?? (it as { fix?: string }).fix ?? '') ?? 0; }
  till(it: Item) { return this.tills.get(it.model ?? '') ?? 0; }
  on(host: Item, it: Item | null): Item | null {
    const y = this.top(host);
    return it && y > 0.3 ? { ...it, y, solid: false, seat: undefined } : null;
  }

  private hold(it: Item) {
    if (stands(it) && it.h > 1.2) this.tall.push({ q: itemRect(it), top: it.h });
    if (stands(it)) this.taken.push(inset(itemRect(it), it.solid ? 0 : 0.05));
    else if (it.d < 0.3 && it.h > 0.3 && (it.y > 0.8 || /curtain|blind|panel/.test(it.src ?? ''))) this.hung.push(itemRect(it));
  }
  inside(q: Rect) {
    const b = this.r.box;
    if (q.x0 < b.x0 - 0.02 || q.x1 > b.x1 + 0.02 || q.z0 < b.z0 - 0.02 || q.z1 > b.z1 + 0.02) return false;
    if (this.square) return true;
    const i = this.r.inner;
    if (q.x0 >= i.x0 && q.x1 <= i.x1 && q.z0 >= i.z0 && q.z1 <= i.z1) return true;
    const [cx, cz] = rCenter(q);
    for (const x of [q.x0 + 0.03, cx, q.x1 - 0.03]) for (const z of [q.z0 + 0.03, cz, q.z1 - 0.03]) if (!inPoly(this.r.poly, x, z)) return false;
    return true;
  }
  free(q: Rect) { return this.inside(q) && !hits(this.taken, q) && !hits(this.kept, q); }
  clear(q: Rect) { return this.inside(q) && !hits(this.taken, q); }

  private make(b: Bit, p: XZ, f: XZ): Item {
    const [x, z] = ahead(p, f, b.z, b.x), s = Math.sin(b.a), c = Math.cos(b.a);
    return { ...b.it, x, z, yaw: yawFromDir(f[0] * c + f[1] * s, f[1] * c - f[0] * s) };
  }

  put(bits: Bit[], p: XZ, f: XZ, gap = 0, room?: Rect): Item[] | null {
    const got: Item[] = [], solid: Rect[] = [];
    let all: Rect | null = null;
    for (const b of bits) {
      const it = this.make(b, p, f), q = inset(itemRect(it), it.solid ? 0 : 0.05);
      if (!stands(it)) {
      if (this.inside(q)) got.push(it);
      else if (!b.opt && it.y > 0.3) return null;
      continue;
    }
      if (!this.inside(q) || hits(this.taken, q) || hits(this.kept, it.solid ? q : inset(q, 0.1))) { if (b.opt) continue; return null; }
      got.push(it); all = all ? union(all, q) : q;
      if (it.solid) solid.push(q);
    }
    if (!all || (gap > 0 && hits(this.taken, inset(all, -gap))) || (room && !this.clear(room))) return null;
    if (solid.length && !this.ways.allows(solid)) return null;
    for (const it of got) { this.items.push(it); this.hold(it); }
    if (solid.length) this.ways.stand(solid);
    return got;
  }

  span(bits: Bit[]): Rect { const l = bits.filter((b) => stands(b.it)); return (l.length ? l : bits).map((b) => itemRect({ x: b.x, z: b.z, w: b.it.w, d: b.it.d, yaw: b.a })).reduce(union); }

  backs(s: Side, t: number, half: number, top: number, glass = false) {
    if (t - half < -0.01 || t + half > s.len + 0.01) return false;
    return !s.w.cuts.some((c) => c.t0 < t + half && c.t1 > t - half && (c.kind !== 'window' || (!glass && c.y0 < top)));
  }

  onWall(bits: Bit[], s: Side, t: number, o: WallOpts = {}): Item[] | null {
    const q = this.span(bits), half = rw(q) / 2, mid = (q.x0 + q.x1) / 2;
    const top = Math.max(...bits.map((b) => b.it.y + b.it.h));
    if (!this.backs(s, t, half, top > 1.25 ? top : 0.3, o.glass)) return null;
    const off = o.off ?? (bits.some((b) => (b.it as { fix?: string }).fix?.startsWith('tshp:')) ? 0.12 : 0.03);
    const p = ahead(s.at(t, off - q.z0), s.n, 0, -mid);
    let room: Rect | undefined;
    if (o.front) { const [x, z] = ahead(p, s.n, q.z1 + o.front / 2 + 0.02, mid); room = itemRect({ x, z, w: rw(q) * 0.8, d: o.front, yaw: yawFromDir(s.n[0], s.n[1]) }); }
    return this.put(bits, p, s.n, o.gap ?? 0, room);
  }

  near(bits: Bit[], goal: XZ, o: WallOpts & { only?: (s: Side) => boolean; reach?: number } = {}): Item[] | null {
    const half = rw(this.span(bits)) / 2 + 0.05, spots: { s: Side; t: number; k: number }[] = [];
    for (const s of this.walls) {
      if (s.len < half * 2 || (o.only && !o.only(s))) continue;
      const step = Math.max(0.4, s.len / 60);
      for (let t = half; t <= s.len - half + 0.01; t += step) {
        const k = dist(s.at(t), goal);
        if (k <= (o.reach ?? Infinity)) spots.push({ s, t, k });
      }
    }
    spots.sort((a, b) => a.k - b.k);
    let tries = 0;
    for (const { s, t } of spots) {
      if (!this.backs(s, t, half - 0.05, 0.3, true)) continue;
      const g = this.onWall(bits, s, t, o);
      if (g || ++tries > 160) return g;
    }
    return null;
  }

  along(make: (i: number) => Bit[], pitch: number, most: number, walls: Side[], o: WallOpts & { ok?: (p: XZ) => boolean; each?: (g: Item[], s: Side) => void; share?: number } = {}) {
    let n = 0;
    for (const s of walls) {
      if (n >= most) break;
      const upto = Math.min(most, n + (o.share ?? most));
      const half = rw(this.span(make(n))) / 2 + 0.1;
      const flip = dist(s.at(s.len), this.entry) < dist(s.at(0), this.entry);
      for (let u = half; u <= s.len - half && n < upto; u += 0.3) {
        const t = flip ? s.len - u : u;
        if (o.ok && !o.ok(s.at(t, 0.5))) continue;
        const g = this.onWall(make(n), s, t, o);
        if (g) { n++; o.each?.(g, s); u += pitch - 0.3; }
      }
    }
    return n;
  }

  flanks(): Side[] {
    const rank = (s: Side) => { const k = s.n[0] * this.inward[0] + s.n[1] * this.inward[1]; return (Math.abs(k) < 0.5 ? 0 : k < 0 ? 20 : 60) - Math.min(s.len, 19); };
    return this.walls.slice().sort((a, b) => rank(a) - rank(b));
  }
  get rear(): XZ { return this.at(0, this.D); }
  rears(): Side[] {
    const rank = (s: Side) => -this.depth(s.at(s.len / 2)) - Math.min(s.len, 8) * 0.3;
    return this.walls.slice().sort((a, b) => rank(a) - rank(b));
  }

  spots(goal: XZ, step = 0.6, reach = 12): XZ[] {
    const b = this.r.box, out: XZ[] = [], s = Math.max(step, Math.sqrt(rArea(b) / 1500));
    for (let x = Math.max(b.x0 + 0.5, goal[0] - reach); x < Math.min(b.x1 - 0.4, goal[0] + reach); x += s)
      for (let z = Math.max(b.z0 + 0.5, goal[1] - reach); z < Math.min(b.z1 - 0.4, goal[1] + reach); z += s) if (inPoly(this.r.poly, x, z)) out.push([x, z]);
    return out.sort((p, q) => dist(p, goal) - dist(q, goal));
  }
  open(bits: Bit[], goal: XZ, fs: XZ[], gap = 0.8, reach = 10): Item[] | null {
    let tries = 0;
    for (const p of this.spots(goal, 0.6, reach)) {
      if (!this.free(around(p, 0.3))) continue;
      for (const f of fs) { const g = this.put(bits, p, f, gap); if (g) return g; }
      if (++tries > 120) break;
    }
    return null;
  }
  widest(least: number, ok?: (p: XZ) => boolean, cost: (p: XZ) => number = () => 0): { p: XZ; r: number } | null {
    const b = this.r.box, s = Math.max(0.5, Math.sqrt(rArea(b) / 900));
    let best: { p: XZ; r: number } | null = null, top = -Infinity;
    for (let x = b.x0 + least; x <= b.x1 - least; x += s) for (let z = b.z0 + least; z <= b.z1 - least; z += s) {
      const p: XZ = [x, z], less = cost(p), need = Math.max(least, top + less);
      let r = Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);
      if (r <= need) continue;
      for (const l of [this.taken, this.kept]) for (const q of l) {
        const d = Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1));
        if (d < r) { r = d; if (r <= need) break; }
      }
      if (r <= need || (ok && !ok(p)) || !this.inside(around(p, least))) continue;
      best = { p, r }; top = r - less;
    }
    return best;
  }
  desk?: XZ;
  even = false;

  grid(make: (i: number) => Bit[], du: number, dv: number, most: number, o: { f?: XZ; gap?: number; ok?: (p: XZ) => boolean; each?: (g: Item[]) => void } = {}) {
    if (most <= 0) return 0;
    const f = o.f ?? this.inward, gap = o.gap ?? 0.5, b = this.r.box;
    const BW = this.inward[0] ? rd(b) : rw(b), BD = this.inward[0] ? rw(b) : rd(b), mid = rCenter(b);
    const nu = Math.floor(BW / du), nv = Math.floor(BD / dv);
    const layout = (su: number, sv: number) => {
      const cells: XZ[] = [];
      for (let j = -nv; j <= nv; j++) for (let i = -nu; i <= nu; i++) {
        const p = ahead(mid, this.inward, (j + sv) * dv, (i + su) * du);
        if (inPoly(this.r.poly, p[0], p[1]) && (!o.ok || o.ok(p))) cells.push(p);
      }
      return cells;
    };
    const probe = make(0).filter((b) => stands(b.it));
    const room = (p: XZ) => probe.every((b) => { const q = itemRect(this.make(b, p, f)); return this.free(q) && !hits(this.taken, inset(q, -gap)); });
    let best: XZ[] = [], top = -1;
    for (const su of [0, 0.5, 0.25]) for (const sv of [0, 0.5, 0.25]) {
      const cells = layout(su, sv), k = cells.filter(room).length;
      if (k > top) { top = k; best = cells; }
      if (top >= most) break;
    }
    if (best.length > most && this.even) {
      const cells = best.filter(room);
      if (cells.length > most) best = Array.from({ length: most }, (_, i) => cells[Math.floor(((i + 0.5) * cells.length) / most)]);
    } else if (best.length > most) best.sort((p, q) => dist(p, this.entry) - dist(q, this.entry));
    let n = 0;
    for (const p of best) {
      if (n >= most) break;
      const g = this.put(make(n), p, f, gap);
      if (g) { n++; o.each?.(g); }
    }
    return n;
  }

  pack(make: (i: number) => Bit[], most: number, fs: XZ[], gap = 0.6, o: { ok?: (p: XZ) => boolean; each?: (g: Item[]) => void; step?: number } = {}) {
    let n = 0, fails = 0;
    const b = this.r.box, s = o.step ?? 0.5, probe = make(0);
    const ext = fs.map((f) => probe.filter((q) => stands(q.it)).map((q) => itemRect(this.make(q, [0, 0], f))).reduce(union));
    for (let z = b.z0 + 0.8; z < b.z1 - 0.7 && n < most; z += s) for (let x = b.x0 + 0.8; x < b.x1 - 0.7 && n < most; x += s) {
      const p: XZ = [x, z];
      if (o.ok && !o.ok(p)) continue;
      for (let k = 0; k < fs.length; k++) {
        const e = ext[k], q = { x0: e.x0 + x, x1: e.x1 + x, z0: e.z0 + z, z1: e.z1 + z };
        if (!this.inside(q) || hits(this.taken, inset(q, 0.05 - gap)) || hits(this.kept, inset(q, 0.3))) continue;
        const g = this.put(make(n), p, fs[k], gap);
        if (g) { n++; o.each?.(g); x += rw(e); break; }
        if (++fails > 60) return n;
      }
    }
    return n;
  }

  zone(p: XZ, f: XZ, z: number, d: number, w: number, x = 0): Rect { const [cx, cz] = ahead(p, f, z, x); return itemRect({ x: cx, z: cz, w, d, yaw: yawFromDir(f[0], f[1]) }); }

  serve(bits: Bit[], goal: XZ, o: { behind?: Bit[]; back?: number; far?: number; front?: number } = {}): { got: Item[]; p: XZ; f: XZ; wall?: Side; t: number } | null {
    const q = this.span(bits), W = rw(q), mid = (q.x0 + q.x1) / 2, back = o.back ?? 1.05, front = o.front ?? 1.1;
    const rear = o.behind?.length ? rd(this.span(o.behind)) : 0;
    const done = (got: Item[], p: XZ, f: XZ, wall?: Side, t = 0) => {
      this.kept.push(this.zone(p, f, q.z0 - back / 2 - 0.02, back, W + 0.8, mid), this.zone(p, f, q.z1 + front / 2 + 0.02, front, W, mid));
      this.desk = p;
      this.person(ahead(p, f, q.z0 - back / 2, mid + this.till(bits[0].it)), f, 'staff');
      return { got, p, f, wall, t };
    };
    const spots: { s: Side; t: number; k: number }[] = [];
    for (const s of this.walls) {
      if (s.len < W + 0.2) continue;
      const facingIn = s.n[0] * this.inward[0] + s.n[1] * this.inward[1];
      for (let t = W / 2 + 0.1; t <= s.len - W / 2 - 0.1; t += Math.max(0.5, s.len / 50)) {
        const k = dist(s.at(t), goal);
        if (k <= (o.far ?? 14)) spots.push({ s, t, k: k + (facingIn > 0.5 ? 6 : 0) });
      }
    }
    spots.sort((a, b) => a.k - b.k);
    let tries = 0;
    for (const { s, t } of spots) {
      if (!this.backs(s, t, W / 2, rear ? 2 : 0.3)) continue;
      const p = ahead(s.at(t, rear + back - q.z0), s.n, 0, -mid);
      if (!this.clear(this.zone(p, s.n, q.z1 + front / 2 + 0.02, front, W * 0.8, mid)) || !this.clear(this.zone(p, s.n, q.z0 - back / 2, back - 0.05, W, mid))) continue;
      const all = rear ? [...bits, ...o.behind!.map((b) => ({ ...b, z: b.z + q.z0 - back - rear / 2 + 0.03, opt: true }))] : bits;
      const got = this.put(all, p, s.n, 0.3);
      if (got) return done(got, p, s.n, s, t);
      if (++tries > 80) break;
    }
    tries = 0;
    for (const p of this.spots(goal, 0.5, 12)) {
      if (!this.free(around(p, 0.3))) continue;
      for (const f of [neg(this.inward), side(this.inward), neg(side(this.inward))]) {
        if (!this.clear(this.zone(p, f, q.z0 - back / 2 - 0.02, back, W, mid)) || !this.clear(this.zone(p, f, q.z1 + front / 2 + 0.02, front, W, mid))) continue;
        const got = this.put(bits, p, f, 0.5);
        if (got) return done(got, p, f);
      }
      if (++tries > 120) break;
    }
    return null;
  }

  hang(it: Item, goal: XZ, o: { y?: number; reach?: number; only?: Side } = {}): Item | null {
    const y = Math.min(o.y ?? (it.y || 1.2), this.r.h - it.h - 0.1), half = it.w / 2 + 0.1;
    if (y < 0) return null;
    let best: { s: Side; t: number; k: number } | null = null;
    for (const s of o.only ? [o.only] : this.walls) for (let t = half + 0.1; t < s.len - half; t += 0.4) {
      const k = dist(s.at(t), goal);
      if (k > (o.reach ?? Infinity)) continue;
      if ((best && k >= best.k) || !this.backs(s, t, half, 9)) continue;
      const [x, z] = s.at(t, 0.3), q = itemRect({ x, z, w: it.w + 0.4, d: 0.6, yaw: yawFromDir(s.n[0], s.n[1]) });
      if (hits(this.hung, q) || this.tall.some((o) => o.top > y && overlaps(o.q, q))) continue;
      best = { s, t, k };
    }
    if (!best) return null;
    const [x, z] = best.s.at(best.t, it.d / 2 + 0.01), got = { ...it, x, z, y, yaw: yawFromDir(best.s.n[0], best.s.n[1]) };
    this.items.push(got); this.hung.push(itemRect(got));
    return got;
  }

  person(p: XZ, f: XZ, role: Npc['role'] = 'staff') {
    const k = this.f.plan.grid.idx(p[0], p[1]);
    if (k < 0 || this.f.plan.cellRoom[k] !== this.r.i || !this.clear(around(p, 0.25))) return false;
    this.npcs.push({ x: p[0], z: p[1], yaw: yawFromDir(f[0], f[1]), role, room: this.r.i });
    return true;
  }
  sit(it: Item) { if (it.seat && CATALOG[it.kind]?.seat) this.npcs.push({ x: it.x, z: it.z, yaw: it.yaw, role: 'sit', room: this.r.i }); }

  get covered() { return this.items.reduce((n, i) => n + (stands(i) ? i.w * i.d : 0), 0); }
  laid(): Laid { return { items: this.items, npcs: this.npcs }; }
}
