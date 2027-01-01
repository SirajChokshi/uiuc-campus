import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG } from '../catalog.ts';
import { anchors, itemRect, resolve, stairRect, type Item, type Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { inwardOf, union } from '../gen/spacing.ts';
import { Ways } from '../gen/trades-ways.ts';
import { ware, type Goods, type Ware } from '../gen/wares.ts';
import { clamp, inPoly, inset, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Door, PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import { fitted, type Fitted, type Kit } from './shops-draw.ts';

type Size = [number, number, number];
export interface Bit { it: Fitted; x: number; z: number; a: number; opt?: boolean }
export const bit = (it: Fitted, x = 0, z = 0, a = 0, opt = false): Bit => ({ it, x, z, a, opt });
export const HALF_TURN = Math.PI, QUARTER = Math.PI / 2;

export interface WallOpts { off?: number; gap?: number; glass?: boolean; front?: number }

const around = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });
const hits = (l: Rect[], q: Rect) => l.some((t) => overlaps(t, q));
const stands = (it: Item) => it.y < 0.5 && (it.solid || !!it.seat || it.h > 0.3);
export const dist = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]);
export const ahead = (p: XZ, f: XZ, z: number, x = 0): XZ => [p[0] + f[0] * z + f[1] * x, p[1] + f[1] * z - f[0] * x];
export const neg = (f: XZ): XZ => [-f[0], -f[1]];
export const side = (f: XZ): XZ => [f[1], -f[0]];
export const pos = (it: Item): XZ => [it.x, it.z];
export const facing = (it: Item): XZ => yawForward(it.yaw);

export class Shop {
  f: Floor; r: PRoom; R: () => number;
  items: Fitted[] = []; npcs: Npc[] = [];
  walls: Side[];
  door?: Door;
  entry: XZ; inward: XZ;
  W: number; D: number; o: XZ;
  c = 0x8a6444; c2 = 0x3a3a40;
  private taken: Rect[] = [];
  private kept: Rect[] = [];
  private hung: Rect[] = [];
  private ways: Ways;
  private square: boolean;
  private memo = new Map<string, Fitted>();

  constructor(f: Floor, r: PRoom, had: Item[] = []) {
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
    for (const it of had) this.hold(it);
    this.ways.stand(had.filter((it) => it.solid).map(itemRect));
  }

  at(u: number, v: number): XZ { return ahead(this.o, this.inward, v, u); }
  depth(p: XZ) { return (p[0] - this.o[0]) * this.inward[0] + (p[1] - this.o[1]) * this.inward[1]; }
  get low() { return (this.f.opts.density ?? 1) < 1; }
  count(n: number, lo: number, hi: number) { return Math.round(clamp(Math.round(n), lo, hi) * (this.low ? 0.7 : 1)) || (lo ? 1 : 0); }

  kit(what: Kit, size?: Size, c = this.c, c2 = this.c2): Fitted {
    const it = fitted(what, this.r.i, c, c2, size);
    if (it.y + it.h > this.r.h - 0.1) it.h = Math.max(0.3, this.r.h - 0.1 - it.y);
    return it;
  }
  ware(what: Ware, goods: Goods, size?: Size, c = this.c): Fitted { return ware(what, this.r.i, goods, c, size); }
  model(kind: string, id?: string): Fitted {
    const key = `${kind}|${id}`;
    let it = this.memo.get(key);
    if (!it) {
      const m = id ? this.f.exact(id, kind) : null, got = m ? { kind, src: kind, def: m.def, model: m.key as string | undefined } : resolve(kind, this.f.opts, this.r, kind);
      const [w, h, d] = got.def.size, y = got.def.y ?? 0;
      it = { kind: got.kind, src: got.src, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !got.def.ghost && h > 0.3 && y < 1, seat: got.def.seat, tint: 0, room: this.r.i, model: got.model };
      this.memo.set(key, it);
    }
    return it;
  }
  modelOr(kind: string, id: string, what: Kit): Fitted { return this.f.exact(id, kind) ? this.model(kind, id) : this.kit(what); }

  private hold(it: Item) {
    if (stands(it)) this.taken.push(inset(itemRect(it), it.solid ? 0 : 0.05));
    else if (it.y > 0.8 && it.d < 0.3) this.hung.push(itemRect(it));
  }
  reserve(q: Rect) { this.kept.push(q); }
  keep(p: XZ, f: XZ, x: number, z: number, w: number, d: number) { const [cx, cz] = ahead(p, f, z, x); this.kept.push(itemRect({ x: cx, z: cz, w, d, yaw: yawFromDir(f[0], f[1]) })); }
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

  private make(b: Bit, p: XZ, f: XZ): Fitted {
    const [x, z] = ahead(p, f, b.z, b.x), s = Math.sin(b.a), c = Math.cos(b.a);
    return { ...b.it, x, z, yaw: yawFromDir(f[0] * c + f[1] * s, f[1] * c - f[0] * s) };
  }

  put(bits: Bit[], p: XZ, f: XZ, gap = 0, room?: Rect): Fitted[] | null {
    const got: Fitted[] = [], solid: Rect[] = [];
    let all: Rect | null = null;
    for (const b of bits) {
      const it = this.make(b, p, f), q = inset(itemRect(it), it.solid ? 0 : 0.05);
      if (!stands(it)) { if (this.inside(q)) got.push(it); continue; }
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

  span(bits: Bit[]): Rect { return bits.filter((b) => !b.opt).map((b) => itemRect({ x: b.x, z: b.z, w: b.it.w, d: b.it.d, yaw: b.a })).reduce(union); }

  backs(s: Side, t: number, half: number, top: number, glass = false) {
    if (t - half < -0.01 || t + half > s.len + 0.01) return false;
    return !s.w.cuts.some((c) => c.t0 < t + half && c.t1 > t - half && (c.kind !== 'window' || (!glass && c.y0 < top)));
  }

  onWall(bits: Bit[], s: Side, t: number, o: WallOpts = {}): Fitted[] | null {
    const q = this.span(bits), half = rw(q) / 2, mid = (q.x0 + q.x1) / 2;
    const top = Math.max(...bits.map((b) => b.it.y + b.it.h));
    if (!this.backs(s, t, half, Math.min(top, 1.2) > 1.0 ? top : 0.3, o.glass)) return null;
    const p = ahead(s.at(t, (o.off ?? 0.03) - q.z0), s.n, 0, -mid);
    let room: Rect | undefined;
    if (o.front) { const [x, z] = ahead(p, s.n, q.z1 + o.front / 2 + 0.02, mid); room = itemRect({ x, z, w: rw(q) * 0.8, d: o.front, yaw: yawFromDir(s.n[0], s.n[1]) }); }
    return this.put(bits, p, s.n, o.gap ?? 0, room);
  }

  near(bits: Bit[], goal: XZ, o: WallOpts & { only?: (s: Side) => boolean; reach?: number } = {}): Fitted[] | null {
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

  along(make: (i: number) => Bit[], pitch: number, most: number, walls: Side[], o: WallOpts & { ok?: (p: XZ) => boolean; each?: (g: Fitted[], s: Side) => void } = {}) {
    let n = 0;
    for (const s of walls) {
      if (n >= most) break;
      const half = rw(this.span(make(n))) / 2 + 0.1;
      const flip = dist(s.at(s.len), this.entry) < dist(s.at(0), this.entry);
      for (let u = half; u <= s.len - half && n < most; u += 0.3) {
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
  get rear(): XZ { const p = this.at(0, this.D), k = dist(p, this.entry); return k <= this.reach ? p : [this.entry[0] + ((p[0] - this.entry[0]) * this.reach * 0.8) / k, this.entry[1] + ((p[1] - this.entry[1]) * this.reach * 0.8) / k]; }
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
  open(bits: Bit[], goal: XZ, fs: XZ[], gap = 0.8, reach = 10): Fitted[] | null {
    let tries = 0;
    for (const p of this.spots(goal, 0.6, reach)) {
      if (!this.free(around(p, 0.3))) continue;
      for (const f of fs) { const g = this.put(bits, p, f, gap); if (g) return g; }
      if (++tries > 120) break;
    }
    return null;
  }
  lobby(p: XZ) { return !!this.desk && (dist(p, this.entry) < 3 || dist(p, this.desk) < 2.4 || (this.r.area >= 60 && this.D > this.W * 1.2 && this.depth(p) < Math.min(this.depth(this.desk) + 0.6, this.D * 0.35))); }
  desk?: XZ;
  reach = Infinity;
  works(p: XZ) { return !this.lobby(p) && dist(p, this.entry) <= this.reach; }
  limit(area: number) { if (this.r.area > area * 1.3) this.reach = Math.max(10, area / Math.min(this.W, this.D) + 2); }

  grid(make: (i: number) => Bit[], du: number, dv: number, most: number, o: { f?: XZ; gap?: number; work?: boolean; each?: (g: Fitted[]) => void } = {}) {
    if (most <= 0) return 0;
    const f = o.f ?? this.inward, gap = o.gap ?? 0.5, b = this.r.box;
    const BW = this.inward[0] ? rd(b) : rw(b), BD = this.inward[0] ? rw(b) : rd(b), mid = rCenter(b);
    const nu = Math.floor(BW / du), nv = Math.floor(BD / dv);
    const layout = (su: number, sv: number) => {
      const cells: XZ[] = [];
      for (let j = -nv; j <= nv; j++) for (let i = -nu; i <= nu; i++) {
        const p = ahead(mid, this.inward, (j + sv) * dv, (i + su) * du);
        if (inPoly(this.r.poly, p[0], p[1]) && (!o.work || this.works(p))) cells.push(p);
      }
      return cells;
    };
    const probe = make(0).filter((b) => !b.opt);
    const room = (p: XZ) => probe.every((b) => { const q = itemRect(this.make(b, p, f)); return this.free(q) && !hits(this.taken, inset(q, -gap)); });
    let best: XZ[] = [], top = -1;
    for (const su of [0, 0.5, 0.25]) for (const sv of [0, 0.5, 0.25]) {
      const cells = layout(su, sv), k = cells.filter(room).length;
      if (k > top) { top = k; best = cells; }
      if (top >= most) break;
    }
    if (o.work && best.length > most) best.sort((p, q) => dist(p, this.entry) - dist(q, this.entry));
    let n = 0;
    for (const p of best) {
      if (n >= most) break;
      const g = this.put(make(n), p, f, gap);
      if (g) { n++; o.each?.(g); }
    }
    return n;
  }

  counter(it: Fitted, goal: XZ = ahead(this.entry, this.inward, 3.2)): Fitted | null {
    const back = 1.0, bits = [bit(it)];
    const toward = (p: XZ): XZ => { const dx = this.entry[0] - p[0], dz = this.entry[1] - p[1]; return Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz) || 1]; };
    const zone = (p: XZ, f: XZ, z: number, d: number, w: number) => { const [x, zz] = ahead(p, f, z); return itemRect({ x, z: zz, w, d, yaw: yawFromDir(f[0], f[1]) }); };
    for (const s of this.walls.slice().sort((a, b) => dist(a.at(a.len / 2), goal) - dist(b.at(b.len / 2), goal))) {
      const t0 = clamp((goal[0] - s.w.a[0]) * s.w.dx + (goal[1] - s.w.a[1]) * s.w.dz, 0, s.len);
      for (let i = 0; i < 24; i++) {
        const t = t0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5, p = s.at(t, back + it.d / 2);
        if (s.w === this.door?.wall || dist(p, goal) > 4.5 || dist(p, this.entry) > 6.5 || !this.backs(s, t, Math.min(it.w / 2 + 0.6, s.len / 2), 0.3, true) || this.r.doors.some((d) => dist(d.at, p) < 2.2)) continue;
        const before = zone(p, s.n, it.d / 2 + 0.6, 1.1, it.w);
        if (!this.clear(before)) continue;
        const g = this.put(bits, p, s.n, 0.5);
        if (!g) continue;
        this.kept.push(zone(p, s.n, -(it.d / 2 + back / 2), back, it.w + 1.2), before);
        this.desk = p;
        this.person(ahead(p, s.n, -(it.d / 2 + 0.5)), s.n, 'staff');
        return g[0];
      }
    }
    let tries = 0;
    for (const p of this.spots(goal, 0.5, 9)) {
      if (!this.free(around(p, 0.3)) || this.r.doors.some((d) => d !== this.door && dist(d.at, p) < 2.6)) continue;
      for (const f of [toward(p), neg(this.inward)]) {
        const behind = zone(p, f, -(it.d / 2 + back / 2 + 0.02), back, it.w), before = zone(p, f, it.d / 2 + 0.6, 1.1, it.w);
        if (!this.clear(behind) || !this.clear(before)) continue;
        const g = this.put(bits, p, f, 0.6);
        if (!g) continue;
        this.kept.push(behind, before);
        this.desk = p;
        this.person(ahead(p, f, -(it.d / 2 + 0.5)), f, 'staff');
        return g[0];
      }
      if (++tries > 150) break;
    }
    return null;
  }

  hang(it: Fitted, goal: XZ): Fitted | null {
    const y = Math.min(it.y || 1.3, this.r.h - it.h - 0.15), half = it.w / 2 + 0.1;
    let best: { s: Side; t: number; k: number } | null = null;
    for (const s of this.walls) for (let t = half + 0.1; t < s.len - half; t += 0.5) {
      const k = dist(s.at(t), goal);
      if ((best && k >= best.k) || !this.backs(s, t, half, 9)) continue;
      const [x, z] = s.at(t, 0.3), q = itemRect({ x, z, w: it.w + 0.4, d: 0.6, yaw: yawFromDir(s.n[0], s.n[1]) });
      if (hits(this.hung, q) || this.items.some((o) => o.h > y && stands(o) && overlaps(itemRect(o), q))) continue;
      best = { s, t, k };
    }
    if (!best) return null;
    const [x, z] = best.s.at(best.t, it.d / 2 + 0.01), got = { ...it, x, z, y, yaw: yawFromDir(best.s.n[0], best.s.n[1]) };
    this.items.push(got); this.hold(got);
    return got;
  }

  person(p: XZ, f: XZ, role: Npc['role'] = 'staff') {
    const k = this.f.plan.grid.idx(p[0], p[1]);
    if (k < 0 || this.f.plan.cellRoom[k] !== this.r.i || !this.clear(around(p, 0.25))) return false;
    this.npcs.push({ x: p[0], z: p[1], yaw: yawFromDir(f[0], f[1]), role, room: this.r.i });
    return true;
  }
  sit(it: Item) { if (it.seat && CATALOG[it.kind]?.seat) this.npcs.push({ x: it.x, z: it.z, yaw: it.yaw, role: 'sit', room: this.r.i }); }

  laid(): Laid { return { items: this.items, npcs: this.npcs }; }
}
