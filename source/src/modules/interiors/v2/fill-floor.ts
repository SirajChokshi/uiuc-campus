
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { CATALOG, type ItemDef } from '../catalog.ts';
import type { Item, Npc, Stair } from '../furnish.ts';
import { approach, clearApproaches } from '../gen/ease-clear.ts';
import { Space, cluster, foot, inwardOf, routeOf, union } from '../gen/spacing.ts';
import { clamp, inPoly, inset, overlaps, rCenter, rd, rw, segDist, type Rect } from '../geom.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Choice } from '../match.ts';
import type { Plan, PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';

export const Q = Math.PI / 2, PI = Math.PI;
export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const around = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });
export const square = (f: XZ): XZ => (Math.abs(f[0]) > Math.abs(f[1]) ? [Math.sign(f[0]), 0] : [0, Math.sign(f[1]) || 1]);
export const stands = (i: Item) => (i.solid || !!i.seat) && i.y < 0.5 && i.h > 0.3;
export const counts = (i: Item) => stands(i) && !/^(pillar|column|plant|trash|lamp|signboard|partition)$/.test(i.kind) && !(i.kind === 'custom' && !i.model);
export const covered = (its: Item[]) => its.reduce((s, i) => s + (counts(i) ? i.w * i.d : 0), 0);
export const plain = (i: Item) => !!CATALOG[i.kind] && !i.parts && !i.ownLamp && !(i as { fix?: unknown }).fix && i.kind !== 'parked_car';

function anchors(plan: Plan, r: PRoom, keep: XZ[]): XZ[] {
  const out: XZ[] = [];
  for (const d of r.doors) {
    const n = inwardOf(d, r.i), k = plan.nearest(d.at[0] + n[0] * 0.45, d.at[1] + n[1] * 0.45, 1.2, (q) => plan.cellRoom[q] === r.i && !!plan.reach[q]);
    if (k >= 0) out.push(plan.pt(k));
  }
  for (const e of plan.exits) if (e.door.a === r.i) out.push(e.spot);
  for (const l of plan.links) if (l.room === r.i) out.push(l.spot);
  for (const p of keep) if (plan.roomAt(p[0], p[1]) === r.i) out.push(p);
  return out;
}
const stairRect = (s: Stair, pad: number): Rect => {
  const [fx, fz] = yawForward(s.yaw), len = s.run + s.half;
  return foot({ x: s.o[0] + (fx * len - fz * s.back) / 2, z: s.o[1] + (fz * len + fx * s.back) / 2, w: s.w + s.back + pad * 2, d: len + pad * 2, yaw: s.yaw });
};

type Chosen = NonNullable<ReturnType<Floor['exact']>>;
const costOf = (m: Chosen | null | undefined) => {
  const c = m as Partial<Choice> | null | undefined;
  return m ? (c?.e?.lods?.[0]?.triangles ?? 6000) * (c?.repeat || 1) : 400;
};

const LIGHT: [RegExp, string][] = [
  [/acad_chair_library/, 'furn_hd_var_acad_chair_library_a'],
  [/acad_chair_student/, 'furn_hd_var_acad_chair_student_a'],
  [/com_chair_(metal_cafe|shell|bistro)/, 'furn_hd_var_com_chair_metal_cafe_b'],
  [/home_dining_chair/, 'furn_home_dining_chair'],
  [/acad_chair_task/, 'furn_hd_var_acad_chair_task_a'],
  [/acad_reading_table/, 'furn_hd_var_acad_reading_table_b'],
];

export class Stock {
  f: Floor;
  left: number;
  private had = new Map<string, Item | null>();
  private cost = new Map<Item, number>();
  private twins = new Map<string, Item>();
  constructor(f: Floor, items: Item[], budget: number) {
    this.f = f; this.left = budget;
    for (const i of items) {
      const r = f.plan.rooms[i.room];
      if (!r || !i.model || !plain(i) || r.src.tenant || r.src.unit || r.src.space || r.look?.items) continue;
      const k = `${r.kind}|${i.kind}`;
      if (!this.twins.has(k) && (i.src ?? i.kind) === i.kind) this.twins.set(k, i);
    }
  }
  private make(kind: string, def: ItemDef, m: Chosen | null | undefined, src = kind): Item {
    const [w, h, d] = def.size, y = def.y ?? 0;
    const it: Item = { kind, src, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !def.ghost && h > 0.3 && y < 1 && !def.hang, tint: 0, room: 0, seat: def.seat, model: m?.key };
    this.cost.set(it, costOf(m));
    return it;
  }
  private fit(kind: string, m: Chosen | null | undefined, loose = false): m is Chosen {
    if (!m || m.def.hang || m.def.parts) return false;
    const base = CATALOG[kind], [w, h, d] = m.def.size;
    if ((m.def.y === undefined) !== (base.y === undefined) || !!m.def.seat !== !!base.seat) return false;
    if (loose || /^(sink|toilet|stall|kitchen_counter|stove)$/.test(kind)) return h > 0;
    if (base.y === undefined && !!m.def.ghost !== !!base.ghost) return false;
    return w < base.size[0] * 1.6 + 0.2 && d < base.size[2] * 1.6 + 0.2 && h > 0;
  }
  get(kind: string, r: PRoom, many = false): Item {
    const o = this.f.opts, own = r.src.space || r.look?.items, key = `${own ? r.i : r.kind}|${kind}|${r.src.tenant ?? ''}|${r.src.unit ? 1 : 0}|${many ? 1 : 0}`;
    const was = this.had.get(key);
    if (was) return was;
    let m = o.modelOf?.(kind, kind, r, 0);
    const twin = !own && !r.src.tenant && !r.src.unit && !m?.local ? this.twins.get(`${r.kind}|${kind}`) : undefined;
    if (twin?.model && twin.model !== m?.key) { const t = this.f.exact(twin.model.split('|')[0], kind); if (t?.key === twin.model) m = t; }
    if (many && m && !m.local && !own) {
      const id = LIGHT.find(([re]) => re.test(m!.key))?.[1], l = id && this.f.exact(id, kind);
      if (this.fit(kind, l || null) && costOf(l || null) < costOf(m) * 0.85) m = l || m;
    }
    const it = this.fit(kind, m) ? this.make(kind, m.def, m) : this.make(kind, CATALOG[kind], null);
    this.had.set(key, it);
    return it;
  }
  exact(kind: string, id: string, src = kind): Item | null {
    const key = `${kind}=${id}`;
    if (this.had.has(key)) return this.had.get(key)!;
    const m = this.f.exact(id, kind);
    let it: Item | null = null;
    if (this.fit(kind, m, true)) { it = this.make(kind, { ...m.def, ghost: CATALOG[kind].ghost }, m, src); }
    this.had.set(key, it);
    return it;
  }
  copy(i: Item): Item {
    const key = `copy|${i.kind}|${i.model}|${(i as { fix?: string }).fix}|${i.w}|${i.d}|${i.h}`, was = this.had.get(key);
    if (was) return was;
    const it: Item = { ...i, x: 0, z: 0, y: 0, yaw: 0 };
    const m = i.model ? this.f.exact(i.model.split('|')[0], i.kind) : null;
    this.cost.set(it, i.model && !m ? 5000 : costOf(m));
    this.had.set(key, it);
    return it;
  }
  fixture(kind: string, fix: string, [w, h, d]: [number, number, number], seat?: boolean, ghost?: boolean): Item {
    const key = `fix|${fix}|${w}`, was = this.had.get(key);
    if (was) return was;
    const it: Item & { fix: string } = { kind, src: fix, fix, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: !ghost, tint: 0, room: 0, seat };
    this.cost.set(it, 600);
    this.had.set(key, it);
    return it;
  }
  price(it: Item) { return this.cost.get(it) ?? 4000; }
}

export interface Bit { it: Item; x: number; z: number; a: number; y?: number; opt?: boolean }
export interface Group { bits: Bit[]; x0: number; x1: number; z0: number; z1: number; cost: number; area: number; top: number }
export const B = (it: Item, x = 0, z = 0, a = 0, more: Partial<Bit> = {}): Bit => ({ it, x, z, a, ...more });

export function group(S: Stock, bits: (Bit | null | false | undefined)[]): Group {
  const l = bits.filter((b): b is Bit => !!b);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, cost = 0, area = 0, top = 0;
  for (const b of l) {
    cost += S.price(b.it);
    if (b.y !== undefined || b.it.h < 0.1 || b.it.y > 0.5 || b.opt) continue;
    const c = Math.abs(Math.cos(b.a)), s = Math.abs(Math.sin(b.a)), hx = (c * b.it.w + s * b.it.d) / 2, hz = (s * b.it.w + c * b.it.d) / 2;
    x0 = Math.min(x0, b.x - hx); x1 = Math.max(x1, b.x + hx); z0 = Math.min(z0, b.z - hz); z1 = Math.max(z1, b.z + hz);
    area += b.it.w * b.it.d; top = Math.max(top, b.it.h);
  }
  return { bits: l, x0, x1, z0, z1, cost, area, top };
}
export const wide = (g: Group) => g.x1 - g.x0, deep = (g: Group) => g.z1 - g.z0;
const world = (p: XZ, f: XZ, x: number, z: number): XZ => [p[0] + f[1] * x + f[0] * z, p[1] - f[0] * x + f[1] * z];

class Walk {
  plan: Plan; r: PRoom; i0: number; j0: number; w: number; h: number;
  m: Uint8Array; seen: Uint8Array; q: Int32Array; ends: number[]; open: number;
  constructor(plan: Plan, r: PRoom, ways: XZ[], items: Item[]) {
    this.plan = plan; this.r = r;
    const g = plan.grid, b = inset(r.box, -0.6);
    this.i0 = Math.max(0, g.ci(b.x0)); this.j0 = Math.max(0, g.cj(b.z0));
    this.w = Math.min(g.w - 1, g.ci(b.x1)) - this.i0 + 1; this.h = Math.min(g.h - 1, g.cj(b.z1)) - this.j0 + 1;
    const n = this.w * this.h;
    this.m = new Uint8Array(n); this.seen = new Uint8Array(n); this.q = new Int32Array(n);
    for (let k = 0; k < n; k++) { const c = this.cell(k); if (plan.cellRoom[c] === r.i && plan.reach[c] && !plan.block[c]) this.m[k] = 1; }
    for (const i of items) if (i.solid) this.cover(i);
    this.ends = [...new Set(ways.map((p) => this.at(p[0], p[1])).filter((k) => k >= 0 && this.m[k] === 1))];
    this.open = this.flood();
    this.ends = this.ends.filter((k) => this.seen[k]);
  }
  private cell(k: number) { return (this.j0 + Math.floor(k / this.w)) * this.plan.grid.w + this.i0 + (k % this.w); }
  private at(x: number, z: number) {
    const g = this.plan.grid, i = g.ci(x) - this.i0, j = g.cj(z) - this.j0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  private cover(i: Item, undo?: number[]) {
    const g = this.plan.grid, q = inset(foot(i), -0.3);
    const a = Math.max(0, g.ci(q.x0) - this.i0), b = Math.min(this.w - 1, g.ci(q.x1) - this.i0), c = Math.max(0, g.cj(q.z0) - this.j0), d = Math.min(this.h - 1, g.cj(q.z1) - this.j0);
    for (let j = c; j <= d; j++) for (let x = a; x <= b; x++) {
      const k = j * this.w + x;
      if (this.m[k] === 1 && !this.plan.lanes.has(this.cell(k))) { this.m[k] = 2; undo?.push(k); }
    }
  }
  private flood() {
    const { m, seen, q, w } = this;
    seen.fill(0);
    if (!this.ends.length || m[this.ends[0]] !== 1) return 0;
    let n = 1;
    q[0] = this.ends[0]; seen[q[0]] = 1;
    for (let h = 0; h < n; h++) {
      const k = q[h];
      for (let s = 0; s < 4; s++) {
        const c = s === 0 ? k + 1 : s === 1 ? k - 1 : s === 2 ? k + w : k - w;
        if (m[c] === 1 && !seen[c]) { seen[c] = 1; q[n++] = c; }
      }
    }
    return n;
  }
  broken(ways: XZ[]) {
    const A = this.plan.grid.cell ** 2;
    if (ways.some((p) => { const k = this.at(p[0], p[1]); return k >= 0 && this.m[k] !== 0 && !this.seen[k]; })) return true;
    let off = 0;
    for (let k = 0; k < this.m.length; k++) if (this.m[k] === 1 && !this.seen[k]) off++;
    return off * A >= 2.5 && (this.open < (this.open + off) * 0.6 || (off * A >= 10 && off >= (this.open + off) * 0.2));
  }
  take(items: Item[]) {
    const undo: number[] = [];
    let lost = 0;
    for (const i of items) if (i.solid) this.cover(i, undo);
    if (!undo.length || !this.ends.length) return true;
    for (const k of undo) if (this.seen[k]) lost++;
    const now = this.flood(), A = this.plan.grid.cell ** 2;
    if ((this.open - lost - now) * A > 2.5 || this.ends.some((k) => !this.seen[k])) {
      for (const k of undo) this.m[k] = 1;
      this.flood();
      return false;
    }
    this.open = now;
    return true;
  }
}

export function doomed(f: Floor, r: PRoom, items: Item[]) {
  if (!items.some((i) => i.solid)) return false;
  if (clearApproaches(f.plan, items).length < items.length) return true;
  const ways = anchors(f.plan, r, f.keep);
  return new Walk(f.plan, r, ways, items).broken(ways);
}

interface Spot { p: XZ; f: XZ; box: Rect; cost: number }
export interface Put { items: Item[]; box: Rect; p: XZ; f: XZ }
export interface Where {
  gap?: number;
  front?: number;
  wall?: number;
  near?: XZ; far?: XZ;
  face?: XZ;
  score?: (p: XZ, f: XZ) => number;
  free?: boolean;
}

const SERVICE = /^(counter|serving_counter|bar_counter|reception|atm|vending|printer|tv|fireplace|lectern|instructor|whiteboard|chalkboard|screen|wall_tv)$/;

export class Ground {
  f: Floor; r: PRoom; S: Stock; sp: Space;
  items: Item[]; added: Item[] = []; puts: Put[] = [];
  sides: Side[]; entry: XZ;
  tight: number;
  must = false;
  cap = Infinity;
  spent = 0;
  private soft: Rect[] = [];
  private walls: Item[] = [];
  private slanted: Side[];
  private walk: Walk;
  private tries = 0;
  private used = 0;

  constructor(f: Floor, r: PRoom, S: Stock, items: Item[], npcs: Npc[], tight = 0) {
    this.f = f; this.r = r; this.S = S; this.items = items; this.tight = tight;
    const plan = f.plan, ways = anchors(plan, r, f.keep), sp = (this.sp = new Space(plan, r, ways));
    const small = tight || r.area < 30;
    this.walk = new Walk(plan, r, ways, items);
    const stairs = plan.links.some((l) => l.room === r.i);
    for (let k = 0, g = sp.g; k < g.n; k++) if (sp.keep[k]) sp.keep[k] = stairs && sp.edge[k] > 1 && plan.block[plan.grid.idx(g.cx(k), g.cz(k))] === 1 ? 1 : 0;
    const hold = (q: Rect) => sp.reserve(q);
    if (r.kind === 'lobby') for (const q of routeOf(plan)) {
      const hw = clamp(q.width, 2, 2.8) / 2;
      sp.g.forRect({ x0: Math.min(q.a[0], q.b[0]) - hw, x1: Math.max(q.a[0], q.b[0]) + hw, z0: Math.min(q.a[1], q.b[1]) - hw, z1: Math.max(q.a[1], q.b[1]) + hw }, (k) => { if (segDist(sp.g.cx(k), sp.g.cz(k), q.a, q.b).d < hw) sp.keep[k] = 1; });
    }
    for (const d of r.doors) if (d.kind !== 'window') {
      if (tight > 1) hold(approach(d, r.i, d.gap + (d.kind === 'exit' ? 1.2 : 0.95), 0.15, 2.4));
      else hold(approach(d, r.i, d.gap + (d.kind === 'exit' ? (tight ? 1.4 : 1.8) : small ? 1.1 : 1.4), small ? 0.1 : -0.1, 3));
    }
    for (const w of ways) hold(around(w, tight > 1 ? 0.45 : 0.55));
    for (const e of plan.exits) {
      if (e.door.a === r.i) hold(around(e.spot, tight ? 0.9 : 1.1));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) hold(around(e.land, 1.2));
    }
    for (const s of f.stairs) { const q = stairRect(s, 0.8); if (overlaps(q, r.box)) hold(q); }
    for (const l of plan.links) if (l.room === r.i) { hold(around(l.spot, 1.0)); if (!f.stairs.some((s) => s.link.room === r.i)) hold(around(l.at, 1.8)); }
    for (const n of npcs) if (n.role === 'staff') hold(around([n.x, n.z], 0.5));
    for (const g of cluster(items)) sp.add(g, true);
    for (const i of items) {
      if (!i.solid && !i.seat && i.y < 0.1 && i.h > 0.1) sp.add([i], true);
      if (i.y > 0.5 && i.d < 0.2) this.walls.push(i);
      if (/^(pool_table|ping_pong)$/.test(i.kind)) this.soft.push(inset(foot(i), -0.9));
      else if (i.kind === 'partition' || i.kind === 'lectern') this.soft.push(inset(foot(i), -1.0));
      else if (r.kind === 'shop' && i.kind === 'counter') this.soft.push(inset(foot(i), -1.6));
      if (!SERVICE.test(i.kind) || i.y > 1.8 || (tight > 1 && !/counter|reception/.test(i.kind))) continue;
      const [fx, fz] = yawForward(i.yaw), len = /counter|reception/.test(i.kind) ? 1.5 : /board|screen|lectern|instructor/.test(i.kind) ? (small ? 1.0 : 1.5) : 1.0;
      this.soft.push(foot({ x: i.x + fx * (i.d / 2 + len / 2), z: i.z + fz * (i.d / 2 + len / 2), yaw: i.yaw, w: i.w, d: len }));
      if (/counter|reception/.test(i.kind)) this.soft.push(foot({ x: i.x - fx * (i.d / 2 + 0.5), z: i.z - fz * (i.d / 2 + 0.5), yaw: i.yaw, w: i.w, d: 1.0 }));
    }
    sp.width = tight ? 1.0 : r.area < 30 ? 1.1 : r.area < 80 ? 1.3 : 1.5;
    if (tight > 1 || (small && sp.inner.length)) { sp.ends = sp.ends.slice(0, 1); sp.inner = []; }
    sp.refresh();
    while (sp.width > 1.0 && !sp.joined()) sp.widen(Math.max(1.0, sp.width - 0.2));
    if (!sp.joined()) {
      const seen = sp.reach();
      sp.ends = sp.ends.filter((k) => seen[k]); sp.inner = [];
      sp.refresh();
    }
    const all = r.walls.filter((w) => w.len > 0.9).map((w) => sideOf(r, w));
    this.sides = all.filter((s) => Math.max(Math.abs(s.n[0]), Math.abs(s.n[1])) > 0.995);
    this.slanted = all.filter((s) => !this.sides.includes(s));
    this.entry = wayIn(plan, r)?.at ?? rCenter(r.inner);
  }

  get got() { return this.used; }

  hold(q: Rect) { this.soft.push(q); }
  behind(p: XZ, f: XZ, ahead: number) {
    const L = 200, o = ahead - L / 2;
    this.soft.push(foot({ x: p[0] + f[0] * o, z: p[1] + f[1] * o, yaw: yawFromDir(f[0], f[1]), w: L, d: L }));
  }

  private boxOf(g: Group, p: XZ, f: XZ): Rect {
    const c = world(p, f, (g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2);
    return foot({ x: c[0], z: c[1], yaw: yawFromDir(f[0], f[1]), w: wide(g), d: deep(g) });
  }
  private expand(g: Group, p: XZ, f: XZ): Item[] {
    const yaw = yawFromDir(f[0], f[1]), out: Item[] = [];
    for (const b of g.bits) {
      const [x, z] = world(p, f, b.x, b.z), it: Item = { ...b.it, x, z, yaw: yaw + b.a, room: this.r.i };
      if (b.y !== undefined) { it.y = b.y; it.solid = false; }
      if (it.y + it.h > this.r.h - 0.05) { if (b.opt || it.y > 0.3) continue; it.h = this.r.h - 0.05; }
      if (it.kind === 'rug' && !this.inside(foot(it))) continue;
      if (b.opt) {
        const q = foot(it);
        if (!this.inside(q) || this.sp.groups.some((o) => overlaps(o.box, inset(q, -0.15))) || this.hung(it)) continue;
        if (it.y < 0.3 && it.h > 0.1 && !this.sp.room(q, 0.1)) continue;
      }
      out.push(it);
    }
    return out;
  }
  inside(q: Rect) {
    const P = this.r.poly, e = 0.06;
    return inPoly(P, q.x0 + e, q.z0 + e) && inPoly(P, q.x1 - e, q.z0 + e) && inPoly(P, q.x0 + e, q.z1 - e) && inPoly(P, q.x1 - e, q.z1 - e);
  }
  private hung(i: { x: number; z: number; w: number; d: number; h: number; yaw: number; y?: number }) {
    const y = i.y ?? 0;
    if (y + i.h < 0.9) return false;
    const q = inset(foot(i), -0.12);
    return this.walls.some((o) => o.y < y + i.h && o.y + o.h > y && overlaps(q, foot(o)));
  }
  private open(box: Rect, gap: number, wall: number, w: Where) {
    if (!w.free && this.soft.some((q) => overlaps(q, box))) return false;
    return this.sp.room(box, gap, wall);
  }
  private afford(g: Group) { return this.must || (g.cost <= this.S.left && this.spent + g.cost <= this.cap); }
  private stand(g: Group, s: Spot, front: number): Put | null {
    if (this.tries > 300) return null;
    let ahead: Rect | undefined;
    if (front > 0) {
      const c = world(s.p, s.f, (g.x0 + g.x1) / 2, g.z1 + front / 2);
      ahead = foot({ x: c[0], z: c[1], yaw: yawFromDir(s.f[0], s.f[1]), w: Math.max(0.4, wide(g) - 0.3), d: front });
      if (!this.inside(ahead) || this.sp.groups.some((q) => overlaps(q.box, ahead!))) return null;
    }
    const items = this.expand(g, s.p, s.f), body = items.filter((i) => i.y < 0.3 && i.h > 0.1);
    if (!body.length || body.some((i) => this.hung(i))) return null;
    if (this.tight > 1 && clearApproaches(this.f.plan, body).length < body.length) return null;
    this.tries++;
    const box = body.length > 1 ? body.map(foot).reduce(union, s.box) : s.box;
    const made = this.sp.add(body, false, box);
    if (!made) return null;
    if (!this.walk.take(body)) { this.sp.groups.pop(); this.sp.refresh(); return null; }
    if (ahead) this.soft.push(ahead);
    this.S.left -= g.cost; this.spent += g.cost; this.used += g.area;
    for (const i of items) if (i.y > 0.5 && i.d < 0.2) this.walls.push(i);
    this.added.push(...items);
    const put = { items, box, p: s.p, f: s.f };
    this.puts.push(put);
    return put;
  }
  private first(g: Group, spots: Spot[], front = 0): Put | null {
    spots.sort((a, b) => a.cost - b.cost);
    const tried: XZ[] = [];
    for (const s of spots) {
      if (tried.length >= 10) break;
      if (tried.some((t) => dist(t, s.p) < 0.5)) continue;
      tried.push(s.p);
      const p = this.stand(g, s, front);
      if (p) return p;
    }
    return null;
  }
  private lean(p: XZ, f: XZ, w: Where) {
    return (w.near ? dist(p, w.near) : 0) - (w.far ? Math.min(dist(p, w.far), 8) : 0) + (w.score?.(p, f) ?? 0);
  }

  wall(g: Group | null | undefined, w: Where = {}): Put | null {
    if (!g || !this.afford(g)) return null;
    const half = wide(g) / 2, cx = (g.x0 + g.x1) / 2, gap = this.tight > 1 ? Math.min(w.gap ?? 0.1, 0.1) : w.gap ?? 0.25, front = this.tight > 1 ? Math.min(w.front ?? 0.4, 0.4) : w.front ?? (this.tight ? 0.55 : 0.8), spots: Spot[] = [];
    const hung = g.bits.some((b) => b.it.y > 0.5 && b.it.d < 0.2 && !b.opt), top = hung || g.top > 1.25 ? 2.2 : Math.min(g.top, 0.6);
    for (const s of this.tight && g.bits.length <= 3 ? [...this.sides, ...this.slanted] : this.sides) {
      const lo = half + 0.12, hi = s.len - half - 0.12;
      if (hi < lo) continue;
      const n = Math.ceil((hi - lo) / clamp(s.len / 30, this.tight ? 0.2 : 0.3, 1)), f = this.sides.includes(s) ? square(s.n) : s.n;
      for (let i = 0; i <= n; i++) {
        const t = n ? lo + ((hi - lo) * i) / n : (lo + hi) / 2;
        if (!clearAt(s.w, t, half, 0, top)) continue;
        const c = s.at(t, 0.03 - g.z0), p = world(c, f, -cx, 0), box = this.boxOf(g, p, f);
        if (!this.open(box, gap, 0, w)) continue;
        const door = this.r.doors.reduce((m, d) => Math.min(m, dist(d.at, c)), 9);
        spots.push({ p, f, box, cost: this.lean(c, f, w) + Math.min(Math.min(t - lo, hi - t), 2) * 0.5 - Math.min(door, 3) * 0.6 });
      }
    }
    return this.first(g, spots, front);
  }

  floor(g: Group | null | undefined, w: Where = {}): Put | null {
    if (!g || !this.afford(g)) return null;
    const b = this.r.box, c = rCenter(this.r.inner), step = clamp(Math.sqrt(this.r.area) / 16, 0.3, 1.5);
    const gap = this.tight ? Math.min(w.gap ?? 0.6, this.tight > 1 ? 0.3 : 0.7) : w.gap ?? 0.9, wall = this.tight ? Math.min(w.wall ?? 0.4, this.tight > 1 ? 0.15 : 0.5) : w.wall ?? 0.8;
    const turns: XZ[] = w.face ? [w.face] : rw(this.r.inner) >= rd(this.r.inner) ? [[0, 1], [1, 0]] : [[1, 0], [0, 1]], spots: Spot[] = [];
    const ox = (g.x0 + g.x1) / 2, oz = (g.z0 + g.z1) / 2;
    for (let x = b.x0 + 0.6; x < b.x1 - 0.5; x += step) for (let z = b.z0 + 0.6; z < b.z1 - 0.5; z += step) for (let k = 0; k < turns.length; k++) {
      const m: XZ = [x, z], p = world(m, turns[k], -ox, -oz), box = this.boxOf(g, p, turns[k]);
      if (this.open(box, gap, wall, w)) spots.push({ p, f: turns[k], box, cost: k * 1.2 + (w.near || w.far || w.score ? this.lean(m, turns[k], w) : dist(m, c)) });
    }
    return this.first(g, spots);
  }

  at(g: Group, p: XZ, f: XZ, w: Where = {}): Put | null {
    if (!this.afford(g)) return null;
    const box = this.boxOf(g, p, f);
    return this.open(box, w.gap ?? 0.3, w.wall ?? 0, w) ? this.stand(g, { p, f, box, cost: 0 }, w.front ?? 0) : null;
  }

  tuck(c: Item, p: XZ, yaw: number, host: Item): boolean {
    const cost = this.S.price(c);
    if (cost > this.S.left || this.spent + cost > this.cap) return false;
    const it: Item = { ...c, x: p[0], z: p[1], yaw, room: this.r.i }, q = foot(it);
    if (it.solid || !this.inside(q)) return false;
    if (this.sp.groups.some((o) => !o.items.includes(host) && overlaps(o.box, inset(q, -0.1)))) return false;
    if ([...this.items, ...this.added].some((o) => o !== host && stands(o) && overlaps(inset(foot(o), 0.05), inset(q, 0.05)))) return false;
    let held = false;
    this.sp.g.forRect(inset(q, 0.12), (k) => { if (this.sp.keep[k]) held = true; });
    if (held) return false;
    const own = this.sp.groups.find((o) => o.items.includes(host));
    if (own) own.box = union(own.box, q);
    this.S.left -= cost; this.spent += cost; this.used += c.w * c.d;
    this.added.push(it);
    return true;
  }

  rows(mix: (Group | null)[], most: number, done: () => boolean, o: { gap?: number; wall?: number; face?: XZ; along?: XZ } = {}): number {
    const gs = mix.filter((g): g is Group => !!g);
    if (!gs.length || most < 1 || !this.afford(gs[0])) return 0;
    const b = this.r.inner, gap = o.gap ?? 1.1, wall = o.wall ?? 0.9;
    const f: XZ = o.face ?? o.along ?? (rw(b) >= rd(b) ? [0, 1] : [1, 0]);
    const W = Math.max(...gs.map(wide)), D = Math.max(...gs.map(deep)), [sx, sz] = f[0] ? [D, W] : [W, D];
    const nx = Math.floor((rw(b) - wall * 2 + gap) / (sx + gap)), nz = Math.floor((rd(b) - wall * 2 + gap) / (sz + gap));
    if (nx < 1 || nz < 1) return 0;
    const px = nx > 1 ? Math.min((rw(b) - wall * 2 - sx) / (nx - 1), sx + gap + 1.6) : 0, pz = nz > 1 ? Math.min((rd(b) - wall * 2 - sz) / (nz - 1), sz + gap + 1.6) : 0;
    const [cx, cz] = rCenter(b), cells: XZ[] = [];
    const origin = (g: Group, c: XZ) => world(c, f, -(g.x0 + g.x1) / 2, -(g.z0 + g.z1) / 2);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const c: XZ = [cx + (i - (nx - 1) / 2) * px, cz + (j - (nz - 1) / 2) * pz];
      if (this.open(this.boxOf(gs[0], origin(gs[0], c), f), gap * 0.8, wall * 0.7, {})) cells.push(c);
    }
    const want = Math.min(most, cells.length), order: XZ[] = [];
    if (o.face) order.push(...cells.sort((m, n) => (n[0] - m[0]) * f[0] + (n[1] - m[1]) * f[1]));
    else {
      const step = cells.length / Math.max(1, want);
      for (let i = 0; i < want; i++) order.push(cells[Math.floor((i + 0.5) * step)]);
      order.push(...cells.filter((c) => !order.includes(c)));
    }
    let n = 0;
    for (const c of order) {
      if (n >= most || done()) break;
      const g = gs[n % gs.length], p = origin(g, c);
      for (const [dx, dz] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) if (this.at(g, [p[0] + dx, p[1] + dz], f, { gap: gap * 0.8, wall: wall * 0.7 })) { n++; break; }
    }
    return n;
  }

  hang(it: Item, w: Where = {}): Put | null {
    if (it.y + it.h > this.r.h) return null;
    let best: { p: XZ; f: XZ; cost: number } | undefined;
    for (const s of this.sides) for (let t = it.w / 2 + 0.3; t <= s.len - it.w / 2 - 0.3; t += 0.4) {
      if (!clearAt(s.w, t, it.w / 2 + 0.2)) continue;
      const p = s.at(t, it.d / 2 + 0.01), f = square(s.n), yaw = yawFromDir(f[0], f[1]);
      const before = foot({ x: p[0] + f[0] * 0.8, z: p[1] + f[1] * 0.8, yaw, w: it.w, d: 1.6 });
      if (this.sp.groups.some((g) => overlaps(g.box, before)) || this.hung({ x: p[0], z: p[1], w: it.w + 0.4, d: 0.3, h: it.h, yaw, y: it.y })) continue;
      if (this.r.doors.some((d) => dist(d.at, p) < it.w / 2 + Math.min(d.w, 3) / 2 + 0.4)) continue;
      const cost = this.lean(p, f, w) + Math.abs(t - s.len / 2) * 0.3;
      if (!best || cost < best.cost) best = { p, f, cost };
    }
    if (!best) return null;
    const one: Item = { ...it, x: best.p[0], z: best.p[1], yaw: yawFromDir(best.f[0], best.f[1]), room: this.r.i, solid: false };
    this.added.push(one); this.walls.push(one);
    this.soft.push(foot({ x: one.x + best.f[0] * 0.8, z: one.z + best.f[1] * 0.8, yaw: one.yaw, w: it.w, d: 1.6 }));
    return { items: [one], box: foot(one), p: best.p, f: best.f };
  }
}

export { cluster, foot };
