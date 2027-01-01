import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG, vocab, type ItemDef } from '../catalog.ts';
import { WallBins } from '../climb/prep-furnish.ts';
import { CUSTOM, inward, itemRect, type FurnishOpts, type Item } from '../furnish.ts';
import { clamp, inPoly, inRect, inset, overlaps, rArea, rCenter, rd, rw, type Rect } from '../geom.ts';
import { Stock, type Lot } from '../looks/furnish-stock.ts';
import { HALF, type Plan, type PRoom, type Wall } from '../plan.ts';
import { partOf, type Part } from './apartments.ts';

interface Spec { kind: string; model?: string; def: ItemDef; src: string;   top?: number }
type Dir = 0 | 1 | 2 | 3;
const DV: XZ[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const turn = (d: Dir, k: number) => ((d + k + 4) % 4) as Dir;
const dirOf = (x: number, z: number): Dir => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 0 : 2) : z > 0 ? 1 : 3);
const YAW = DV.map(([x, z]) => yawFromDir(x, z));
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const around = (p: XZ, r: number): Rect => ({ x0: p[0] - r, x1: p[0] + r, z0: p[1] - r, z1: p[1] + r });

interface Edge { o: XZ; f: Dir; len: number; depth: number; ext: boolean; box: Rect }
interface At { x: number; z: number; f: Dir }
const move = (p: At, a: number, s = 0, k = 0): At => { const [fx, fz] = DV[p.f]; return { x: p.x + fx * a - fz * s, z: p.z + fz * a + fx * s, f: turn(p.f, k) }; };
type Piece = [Spec | string | null, At, { y?: number; w?: number; d?: number; soft?: boolean }?];

const ROLES: Record<string, [string | null, ...string[]]> = {
  run: ['kitchen_counter', 'kitchen_run'], sinkc: [null, 'sink_kitchen'], island: [null, 'kitchen_peninsula'], hood: [null, 'range_hood'],
  stove: ['stove', 'stove'], fridge: ['fridge', 'fridge'], laundry: ['washer', 'washer_dryer_stack'], bin: ['trash', 'trash_can'], toaster: [null, 'toaster'],
  stool: ['stool', 'bar_stool'], table: ['table', 'dining_table'], round: ['cafe_table', 'dining_table_round'], chair: ['chair', 'dining_chair'],
  sofa: ['sofa', 'sofa', 'sofa_leather'], loveseat: ['sofa', 'loveseat'], armchair: ['armchair', 'armchair'], coffee: ['coffee_table', 'coffee_table', 'coffee_table_glass'],
  tv: ['tv', 'tv_on_stand'], rug: ['rug', 'rug'], lamp: ['lamp', 'floor_lamp'], plant: ['plant', 'plant'], shelf: ['bookshelf', 'bookshelf'],
  queen: ['bed', 'bed_queen'], full: ['bed', 'bed_full'], twin: ['twin_bed'], stand: ['nightstand', 'nightstand'], dresser: ['dresser', 'dresser'],
  desk: ['desk', 'desk'], seat: ['office_chair', 'desk_chair'], closet: ['wardrobe', 'closet_bypass'], basket: [null, 'laundry_basket'], desklamp: [null, 'desk_lamp'], pc: ['computer'],
  tvstand: [null], screen: ['wall_tv', 'tv_wall'], run2: [null], laundry2: [null],
  tub: ['bathtub', 'bathtub'], shower: ['shower', 'shower'], toilet: ['toilet', 'toilet'], vanity: ['sink', 'vanity'], mirror: ['mirror', 'wall_mirror'],
};

const ROLE_OF: Record<string, string[]> = {
  kitchen_counter: ['run', 'run2'], stove: ['stove'], fridge: ['fridge'], washer: ['laundry', 'laundry2'], trash: ['bin'], stool: ['stool'],
  table: ['table'], cafe_table: ['round'], round_table: ['round'], high_table: ['round'], chair: ['chair'],
  sofa: ['sofa', 'loveseat'], armchair: ['armchair'], coffee_table: ['coffee'], tv: ['tv'], wall_tv: ['screen'], rug: ['rug'], lamp: ['lamp'], plant: ['plant'], bookshelf: ['shelf'],
  bed: ['full'], twin_bed: ['twin'], nightstand: ['stand'], dresser: ['dresser'], desk: ['desk'], student_desk: ['desk'], office_chair: ['seat'], wardrobe: ['closet'], computer: ['pc'],
  bathtub: ['tub'], shower: ['shower'], toilet: ['toilet'], sink: ['vanity'], vanity: ['vanity'], mirror: ['mirror'], art: ['art'], poster: ['poster'], fireplace: ['fireplace'],
};
const WIDEST: Record<string, number> = { vanity: 1.3, run: 3.6, run2: 2.6, island: 3.2, table: 2.8, round: 2, sofa: 3.4, desk: 2, toilet: 0.8, tub: 2, shower: 1.6 };

type Asked = Lot & { says: string };

const rolesOf = (l: Asked, all: Asked[]): string[] => {
  const k = l.kind, open = k === 'kitchen_counter' || k === CUSTOM || k === 'counter';
  if (open && /peninsula|island|breakfast_bar/.test(l.says)) return ['island'];
  if ((k === 'cabinet' || k === CUSTOM || k === 'dresser') && /tv|media/.test(l.says)) return ['tvstand'];
  if (k === 'sink' && /kitchen/.test(l.says)) return ['sinkc'];
  if (k === 'sofa' && /loveseat/.test(l.says) && all.some((q) => q.kind === 'sofa' && !/loveseat/.test(q.says))) return ['loveseat'];
  if (k === 'bed' && /queen|king/.test(l.says)) return ['queen'];
  return Object.hasOwn(ROLE_OF, k) ? ROLE_OF[k] : [];
};

const TWIN_OF: Record<string, string> = { queen: 'full', chair: 'seat', seat: 'chair', poster: 'art', sinkc: 'run2' };

const SAMPLES = [-0.45, 0, 0.45];

class Filler {
  plan: Plan; r: PRoom; part: Part; o: FurnishOpts; R: () => number;
  items: Item[] = []; taken: Rect[] = []; soft: Rect[] = []; keep: Rect[] = []; hung: Rect[] = [];
  edges: Edge[] = []; want: Set<string>; tint: number; bs: number; sparse: boolean;
  entry: XZ;
  i0: number; j0: number; W: number; H: number; free: Uint8Array; fixed: Uint8Array; goal: number[]; seen: Int32Array; q: Int32Array; stampN = 0; base: number;
  specs = new Map<string, Spec | null>(); chairs: Rect[] = [];
  asked = new Map<string, Asked>(); extra: Asked[] = [];
  pending: (() => void) | null = null; defer = false;
  claimed: Rect[] = [];

  constructor(plan: Plan, r: PRoom, part: Part, o: FurnishOpts) {
    this.plan = plan; this.r = r; this.part = part; this.o = o;
    this.R = makeRng(11, `apt:${o.building ?? ''}:${plan.floor.level}:${r.src.id}`);
    this.tint = Math.floor(this.R() * 97);
    this.bs = [...(o.building ?? '')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
    const look = r.src.space;
    this.sparse = (o.density ?? 1) < 0.8 || look?.density === 'sparse';
    const list = part.unit.furnishings;
    this.want = new Set(Array.isArray(list) ? list.map((f) => vocab(String(f?.item ?? ''))) : []);
    if (look) this.listen(o);
    this.entry = part.entry?.at ?? rCenter(r.inner);

    const g = plan.grid;
    this.i0 = Math.max(0, g.ci(r.box.x0) - 1); this.j0 = Math.max(0, g.cj(r.box.z0) - 1);
    this.W = Math.min(g.w - 1, g.ci(r.box.x1) + 1) - this.i0 + 1; this.H = Math.min(g.h - 1, g.cj(r.box.z1) + 1) - this.j0 + 1;
    const n = this.W * this.H;
    this.free = new Uint8Array(n); this.fixed = new Uint8Array(n); this.seen = new Int32Array(n); this.q = new Int32Array(n);
    for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) {
      const k = (this.j0 + j) * g.w + this.i0 + i, m = j * this.W + i;
      if (plan.cellRoom[k] === r.i && plan.reach[k] && !plan.block[k]) { this.free[m] = 1; if (plan.lanes.has(k)) this.fixed[m] = 1; }
    }
    const anchor = (p: XZ) => {
      const k = plan.nearest(p[0], p[1], 1.2, (q) => plan.cellRoom[q] === r.i && !!plan.reach[q]);
      if (k < 0) return -1;
      this.keep.push(around(plan.pt(k), part.use === 'bathroom' ? 0.31 : 0.36));
      return this.cell(...plan.pt(k));
    };
    this.goal = [];
    const swing = part.use === 'bedroom' ? 1.1 : 0.95;
    for (const d of r.doors) {
      const nn = inward(d, r.i), m = anchor([d.at[0] + nn[0] * 0.45, d.at[1] + nn[1] * 0.45]);
      if (m >= 0) this.goal.push(m);
      const hw = Math.min(d.w, 3) / 2 - (d.w > 1.15 ? 0.1 : part.use === 'bathroom' ? 0.05 : -0.02), L = (d.kind === 'exit' ? 1.4 : swing) + d.gap;
      const a: XZ = [d.at[0] - nn[1] * hw, d.at[1] + nn[0] * hw], b: XZ = [d.at[0] + nn[1] * hw + nn[0] * L, d.at[1] - nn[0] * hw + nn[1] * L];
      this.keep.push({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) });
    }
    const more = (p: XZ, rad: number) => { const k = g.idx(p[0], p[1]); if (k >= 0 && plan.cellRoom[k] === r.i && plan.reach[k]) { this.goal.push(anchor(p)); this.keep.push(around(p, rad)); } };
    if (part.use === 'shared') {
      for (const e of plan.exits) { if (e.door.a === r.i) more(e.spot, 0.9); if (e.land) more(e.land, 1.2); }
      for (const l of plan.links) if (l.room === r.i) more(l.spot, 1.1);
      for (const k of plan.starts()) if (k >= 0 && plan.cellRoom[k] === r.i) more(plan.pt(k), 0.6);
    }
    for (const p of o.keep ?? []) if (inRect(r.box, p[0], p[1])) more(p, 0.5);
    this.base = this.goal.length ? this.walk() : 0;
    this.goal = this.goal.filter((m) => this.seen[m] === this.stampN);

    for (const box of part.rects) for (let f = 0; f < 4; f++) this.edges.push(this.edge(box, f as Dir));
  }

  edge(b: Rect, f: Dir): Edge {
    const o: XZ = f === 0 ? [b.x0, b.z0] : f === 1 ? [b.x1, b.z0] : f === 2 ? [b.x1, b.z1] : [b.x0, b.z1];
    const len = f & 1 ? rw(b) : rd(b), depth = f & 1 ? rd(b) : rw(b);
    const e: Edge = { o, f, len, depth, ext: false, box: b }, [fx, fz] = DV[f];
    const runs = new Map<number, number>();
    let on0 = 0;
    for (const w of this.r.walls) {
      if (Math.abs(w.dx * fx + w.dz * fz) > 0.02) continue;
      const back = -((w.a[0] - o[0]) * fx + (w.a[1] - o[1]) * fz);
      if (back < -0.05 || back > 1.05) continue;
      const s0 = -(w.a[0] - o[0]) * fz + (w.a[1] - o[1]) * fx, s1 = -(w.b[0] - o[0]) * fz + (w.b[1] - o[1]) * fx;
      const over = Math.min(len, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1));
      if (over <= 0.05) continue;
      if (back < 0.1) on0 += over; else { const key = Math.round(back * 50) / 50; runs.set(key, (runs.get(key) ?? 0) + over); }
    }
    const far = [...runs].sort((a, c) => c[1] - a[1])[0];
    if (far && far[1] > on0 && far[1] > len * 0.5) { e.o = [o[0] - fx * far[0], o[1] - fz * far[0]]; e.depth += far[0]; }
    for (const s of [0.5, 0.25, 0.75]) { const m = this.on(e, len * s, 0), h = this.wallAt(m.x, m.z); if (h) { e.ext = h.ext; break; } }
    return e;
  }
  on(e: Edge, t: number, a: number): At { return move({ x: e.o[0], z: e.o[1], f: e.f }, a, t); }
  private bins: WallBins<Wall> | null = null;
  wallAt(x: number, z: number): { w: Wall; t: number; ext: boolean } | null {
    const B = (this.bins ??= new WallBins(this.r.walls, 0.15)), w = B.nearest(x, z);
    return w && { w, t: B.t * w.len, ext: w.left < 0 || w.right < 0 };
  }
  backed(e: Edge, t: number, w: number, top: number) {
    const B = (this.bins ??= new WallBins(this.r.walls, 0.15));
    for (const s of SAMPLES) {
      const p = this.on(e, t + s * w, 0), h = B.nearest(p.x, p.z);
      if (!h) return false;
      const at = B.t * h.len;
      for (const c of h.cuts) if (at > c.t0 - 0.08 && at < c.t1 + 0.08 && (c.y0 < 0.1 || top > c.y0 + 0.35)) return false;
    }
    return true;
  }

  mark() { return { free: this.free.slice(), base: this.base, items: this.items.length, soft: this.soft.length, chairs: this.chairs.length, hung: this.hung.length, claimed: this.claimed.length }; }
  reset(m: ReturnType<Filler['mark']>) {
    this.pending = null;
    this.free.set(m.free); this.base = m.base; this.items.length = m.items; this.soft.length = m.soft; this.chairs.length = m.chairs; this.hung.length = m.hung; this.claimed.length = m.claimed;
    this.taken = [...this.claimed, ...this.items.filter((i) => i.solid).map(itemRect)];
  }

  cell(x: number, z: number) { const g = this.plan.grid, i = g.ci(x) - this.i0, j = g.cj(z) - this.j0; return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : j * this.W + i; }
  cells(r: Rect, f: (m: number) => void) {
    const g = this.plan.grid, i1 = Math.min(this.W - 1, g.ci(r.x1) - this.i0), j1 = Math.min(this.H - 1, g.cj(r.z1) - this.j0);
    for (let j = Math.max(0, g.cj(r.z0) - this.j0); j <= j1; j++) for (let i = Math.max(0, g.ci(r.x0) - this.i0); i <= i1; i++) f(j * this.W + i);
  }
  walk() {
    const { free, seen, q, W } = this, id = ++this.stampN, N = free.length;
    let n = 0; q[n++] = this.goal[0]; seen[this.goal[0]] = id;
    for (let h = 0; h < n; h++) {
      const k = q[h], i = k % W;
      if (i > 0 && free[k - 1] && seen[k - 1] !== id) { seen[k - 1] = id; q[n++] = k - 1; }
      if (i < W - 1 && free[k + 1] && seen[k + 1] !== id) { seen[k + 1] = id; q[n++] = k + 1; }
      if (k >= W && free[k - W] && seen[k - W] !== id) { seen[k - W] = id; q[n++] = k - W; }
      if (k + W < N && free[k + W] && seen[k + W] !== id) { seen[k + W] = id; q[n++] = k + W; }
    }
    return n;
  }
  hold(rs: Rect[]) {
    const undo: number[] = [];
    for (const r of rs) this.cells(inset(r, -0.3), (m) => { if (this.free[m] && !this.fixed[m]) { this.free[m] = 0; undo.push(m); } });
    if (!this.goal.length || !undo.length) return true;
    const n = this.walk(), ca = this.plan.grid.cell ** 2;
    const ok = this.free[this.goal[0]] && this.goal.every((m) => this.seen[m] === this.stampN) && (this.base - n - undo.length) * ca < (this.part.use === 'bathroom' ? 8 : 3);
    if (ok) { this.base = n; return true; }
    for (const m of undo) this.free[m] = 1;
    return false;
  }

  private listen(o: FurnishOpts) {
    const pieces = this.r.src.space?.furniture ?? [];
    if (!pieces.length) return;
    const all = pieces.flatMap((p): Asked[] => new Stock(o, this.r, [p]).lots.map((l) => ({ ...l, says: `${l.src} ${p.asset ?? ''}`.toLowerCase() })));
    for (const l of all) {
      const roles = rolesOf(l, all);
      if (!roles.length) { this.extra.push(l); continue; }
      const role = roles.find((q) => !this.asked.has(q));
      if (!role || l.turn || l.def.hang || l.w > (WIDEST[role] ?? 4)) continue;
      if ((role === 'table' && this.asked.has('round')) || (role === 'round' && this.asked.has('table')) || ((role === 'queen' || role === 'full') && (this.asked.has('queen') || this.asked.has('full')))) continue;
      this.asked.set(role, l);
    }
  }
  has(role: string) { return this.asked.has(role); }

  spec(role: string): Spec | null {
    let s = this.specs.get(role);
    if (s === undefined) this.specs.set(role, (s = this.chosen(role)));
    return s;
  }
  private chosen(role: string): Spec | null {
    const A = this.asked;
    if (!A.size) return this.pick(role);
    const from = A.has(role) ? role : TWIN_OF[role] ?? role, l = A.get(from);
    if (l?.model) return { kind: l.kind, model: l.model, def: l.def, src: l.kind, top: l.surface };
    if (l?.kind === 'high_table') return { kind: l.kind, def: l.def, src: l.kind };
    const own = this.pick(l ? from : role) ?? this.pick(role);
    return own;
  }
  private pick(role: string): Spec | null {
    const [kind, ...kit] = ROLES[role] ?? [role];
    const { modelOf } = this.o;
    const usual = kind ? modelOf?.(kind, kind, this.r, 0) : null;
    if (usual?.local) return { kind: kind!, model: usual.key, def: usual.def, src: kind! };
    const dorm = !!usual && /_dorm_/.test(usual.key) && !/^(closet|stove|fridge|run|tub|shower|toilet|vanity|mirror|round|table|tv|rug|lamp|plant|coffee)$/.test(role);
    if (modelOf && kit.length && !dorm) {
      const id = `furn_home_${kit[(this.bs + (this.part.seed % 3 === 0 ? 1 : 0)) % kit.length]}`;
      const m = modelOf(kind ?? CUSTOM, id, this.r, 0);
      if (m && m.key.startsWith(id + '|')) return { kind: kind ?? CUSTOM, model: m.key, def: m.def, src: kind ?? role };
    }
    if (!kind) return null;
    return usual ? { kind, model: usual.key, def: usual.def, src: kind } : { kind, def: CATALOG[kind], src: kind };
  }
  sz(role: string | Spec) { return (typeof role === 'string' ? this.spec(role) : role)?.def.size ?? [0, 0, 0]; }

  make([k, p, x]: Piece): Item | null {
    const s = typeof k === 'string' ? this.spec(k) : k;
    if (!s) return null;
    const w = x?.w ?? s.def.size[0], d = x?.d ?? s.def.size[2], h = Math.min(s.def.size[1], this.r.h - 0.02), y = x?.y ?? s.def.y ?? 0;
    const it: Item = { kind: s.kind, src: s.src, x: p.x, z: p.z, y, yaw: YAW[p.f], w, h, d, solid: !s.def.ghost && h > 0.3 && y < 1 && !s.def.hang && !x?.soft && s.kind !== 'trash' && s.kind !== 'lamp', tint: this.tint, room: this.r.i, seat: s.def.seat, model: s.model };
    return it;
  }
  inside(r: Rect) {
    const b = this.r.box;
    if (r.x0 < b.x0 - 0.01 || r.x1 > b.x1 + 0.01 || r.z0 < b.z0 - 0.01 || r.z1 > b.z1 + 0.01) return false;
    if (this.part.rects.some((q) => r.x0 >= q.x0 - 0.01 && r.x1 <= q.x1 + 0.01 && r.z0 >= q.z0 - 0.01 && r.z1 <= q.z1 + 0.01)) return true;
    const e = 0.02;
    return [[r.x0 + e, r.z0 + e], [r.x1 - e, r.z0 + e], [r.x0 + e, r.z1 - e], [r.x1 - e, r.z1 - e], [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2]].every(([x, z]) => inPoly(this.r.poly, x, z));
  }
  fits(it: Item, loose = false) {
    const r = itemRect(it);
    if (!this.inside(r)) return false;
    if (it.solid) return !this.taken.some((t) => overlaps(t, r)) && !this.keep.some((t) => overlaps(t, r)) && (loose || !this.soft.some((t) => overlaps(t, inset(r, 0.05))));
    if (it.h <= 0.05 || it.y > 0.3) return true;
    return !this.taken.some((t) => overlaps(t, r)) && !this.keep.some((t) => overlaps(t, inset(r, 0.18))) && !this.chairs.some((t) => overlaps(t, r));
  }
  put(list: Piece[], need = 1, front?: Rect, loose = false): boolean {
    const its: Item[] = [];
    for (let i = 0; i < list.length; i++) {
      const it = this.make(list[i]);
      const ok = !!it && this.fits(it, loose);
      if (!ok && i < need) return false;
      if (ok) its.push(it!);
    }
    if (!its.length) return false;
    if (front && (!this.inside(inset(front, 0.1)) || this.taken.some((t) => overlaps(t, inset(front, 0.08))))) return false;
    const rs = its.filter((i) => i.solid).map(itemRect);
    if (rs.length && !this.hold(rs)) return false;
    for (const it of its) { this.items.push(it); if (it.solid) this.taken.push(itemRect(it)); else if (it.h > 0.05 && it.y < 0.3) this.chairs.push(inset(itemRect(it), 0.08)); }
    if (front) this.soft.push(front);
    return true;
  }
  deco(k: string | Spec | null, p: At, y?: number, o: { w?: number; d?: number } = {}) {
    const it = this.make([k, p, { y, ...o, soft: true }]);
    if (it && this.inside(inset(itemRect(it), 0.05))) this.items.push(it);
  }

  by(e: Edge, t: number, k: string | Spec, gap = 0): At { return this.on(e, t, (e.ext ? 0.03 : HALF + 0.03) + gap + this.sz(k)[2] / 2); }
  front(p: At, k: string | Spec, depth: number, w = this.sz(k)[0]): Rect {
    const c = move(p, this.sz(k)[2] / 2 + depth / 2);
    return itemRect({ x: c.x, z: c.z, w, d: depth, yaw: YAW[p.f] });
  }

  along(k: string, edges: Edge[], score: (e: Edge, t: number, p: At) => number, opts: { more?: (p: At, e: Edge, t: number) => Piece[]; use?: number; need?: number; top?: number; w?: number; step?: number; tries?: number; claim?: (e: Edge, t: number) => Rect } = {}): { p: At; e: Edge; t: number } | null {
    if (!this.spec(k)) return null;
    const [w0, h] = this.sz(k), w = opts.w ?? w0, cands: { p: At; e: Edge; t: number; sc: number }[] = [];
    for (const e of edges) {
      const lo = w / 2 + 0.12, hi = e.len - w / 2 - 0.12;
      if (hi < lo) continue;
      const n = Math.max(1, Math.ceil((hi - lo) / (opts.step ?? 0.3)));
      for (let i = 0; i <= n; i++) {
        const t = lo + ((hi - lo) * i) / n, p = this.by(e, t, k);
        if (!this.backed(e, t, w, opts.top ?? h)) continue;
        const sc = score(e, t, p);
        if (sc > -Infinity) cands.push({ p, e, t, sc });
      }
    }
    cands.sort((a, b) => b.sc - a.sc);
    let tries = opts.tries ?? 60;
    for (const c of cands) {
      if (!tries) break;
      const first = this.make([k, c.p])!;
      if (!this.fits(first)) continue;
      const zone = opts.claim?.(c.e, c.t);
      if (zone && (this.soft.some((q) => overlaps(q, zone)) || this.taken.some((q) => overlaps(q, zone)) || this.hung.some((q) => overlaps(q, zone)))) continue;
      tries--;
      if (!this.put([[k, c.p], ...(opts.more?.(c.p, c.e, c.t) ?? [])], opts.need ?? 1, opts.use ? this.front(c.p, k, opts.use) : undefined)) continue;
      if (zone) { this.claimed.push(zone); this.taken.push(zone); }
      return c;
    }
    return null;
  }
  hang(k: string, e: Edge, t: number, y?: number, vary = 0) {
    const art = (k === 'art' || k === 'poster') && !this.has('art') && !this.has(k);
    const m = art ? this.o.modelOf?.(k, k, this.r, vary % 4) : null;
    const s: Spec | null = art ? (m ? { kind: k, model: m.key, def: m.def, src: k } : { kind: k, def: CATALOG[k], src: k }) : this.spec(k);
    if (!s) return false;
    const [w, h, d] = s.def.size, yy = Math.min(y ?? s.def.y ?? 1.2, this.r.h - h - 0.1);
    if (t - w / 2 < 0.1 || t + w / 2 > e.len - 0.1 || !this.backed(e, t, w, 9)) return false;
    const c = this.on(e, t, 0), hit = this.wallAt(c.x, c.z);
    const it = this.make([s, this.on(e, t, (hit?.ext ? 0 : HALF) + d / 2 + 0.01), { y: yy, soft: true }])!, r = inset(itemRect(it), -0.15);
    if (this.hung.some((q) => overlaps(q, r)) || this.items.some((i) => i.y < yy + h && i.y + i.h > yy - 0.05 && overlaps(itemRect(i), r))) return false;
    it.tint += vary;
    this.items.push(it); this.hung.push(r);
    return true;
  }
  picture(k = 'art', edges = this.edges) {
    const start = Math.floor(this.R() * 5);
    for (const e of edges) for (const f of [0.5, 0.3, 0.7, 0.2, 0.8]) if (e.len > 1.6 && this.hang(k, e, e.len * f, undefined, start + this.hung.length)) return true;
    return false;
  }
  corner(k: string, edges = this.edges) {
    return !!this.along(k, edges, (e, t, p) => -Math.min(t, e.len - t) * 3 + dist([p.x, p.z], this.entry) * 0.2, { top: 0, step: 0.4, tries: 12 });
  }
  near(p: At) { return dist([p.x, p.z], this.entry); }
}

const edgeCost = (e: Edge, t: number, w: number) => Math.min(t - w / 2, e.len - t - w / 2);

export function furnishApartment(plan: Plan, r: PRoom, o: FurnishOpts): Item[] | null {
  const part = partOf(r);
  if (!part) return null;
  const F = new Filler(plan, r, part, o);
  switch (part.use) {
    case 'bedroom': bedroom(F); break;
    case 'bathroom': bathroom(F); break;
    case 'shared': shared(F); break;
    default: { const never: never = part.use; return never; }
  }
  extras(F);
  return F.items;
}

function extras(F: Filler) {
  F.extra.forEach((l, n) => {
    if (l.turn || l.def.hang || ['top', 'post', 'front', 'flat'].includes(l.role) || l.w > 3 || l.d > 1.6 || l.h > F.r.h - 0.1) return;
    const key = `extra${n}`;
    F.specs.set(key, { kind: l.kind, model: l.model, def: l.def, src: l.kind === CUSTOM ? l.src : l.kind });
    for (let i = 0; i < Math.min(l.count ?? 1, 3); i++) {
      if (l.role === 'hung') { if (!F.picture(key)) break; continue; }
      if (l.role === 'accent') { if (!F.corner(key)) break; continue; }
      if (!F.along(key, F.edges, (e, t) => -edgeCost(e, t, l.w), { step: 0.4, tries: 20 })) break;
    }
  });
}

function bedGroup(F: Filler, k: string, edges: Edge[], mode: 'centre' | 'corner') {
  const [w, , d] = F.sz(k), [nw, , nd] = F.sz('stand');
  const stands = (p: At, sides: number[]): Piece[] => sides.map((s) => ['stand', move(p, -d / 2 + nd / 2, s * (w / 2 + nw / 2 + 0.04))]);
  if (mode === 'centre') {
    return F.along(k, edges, (e, t) => (e.depth < d + 0.75 ? -Infinity : -Math.abs(t - e.len / 2) * 1.5 - (F.backed(e, t, w, 9) ? 0 : 2) + (isDoor(F, e) ? -4 : 0)),
      { w: w + 2 * (nw + 0.1), more: (p) => stands(p, [-1, 1]), need: 3, top: 0.8, use: 0.5 });
  }
  return F.along(k, edges, (e, t) => (e.depth < d + 0.3 || e.len < w + 0.8 ? -Infinity : -edgeCost(e, t, w) * 3 - (isDoor(F, e) ? 3 : 0)), {
    top: 0.8, more: (p, e, t) => stands(p, [t < e.len / 2 ? 1 : -1]),
  });
}
const isDoor = (F: Filler, e: Edge) => F.r.doors.some((d) => { const n = inward(d, F.r.i); return dirOf(n[0], n[1]) === e.f && Math.abs((d.at[0] - e.o[0]) * DV[e.f][0] + (d.at[1] - e.o[1]) * DV[e.f][1]) < 0.3; });

function bedAlong(F: Filler, k: string, edges: Edge[]) {
  const [w, , d] = F.sz(k);
  for (const e of edges.slice().sort((a, b) => b.len - a.len)) for (const end of [0, 1]) {
    if (e.len < d + 0.3 || e.depth < w + 0.9) continue;
    const t = end ? e.len - d / 2 - 0.12 : d / 2 + 0.12;
    if (!F.backed(e, t, d, 0)) continue;
    if (F.put([[k, move(F.on(e, t, 0.12 + w / 2), 0, 0, end ? 3 : 1)]])) return true;
  }
  return false;
}

function desk(F: Filler, edges: Edge[]) {
  const [w, tall, d] = F.sz('desk'), h = F.spec('desk')?.top ?? tall;
  return F.along('desk', edges, (e, t) => (F.backed(e, t, w, 9) ? 0 : 3) - Math.abs(edgeCost(e, t, w) - 0.4), {
    top: 0.8, need: 2, step: 0.25, more: (p) => [['seat', move(p, d / 2 + 0.25, 0, 2)], ...(F.sparse ? [] : [['pc', move(p, -0.05, -0.1), { y: h, soft: true }], ['desklamp', move(p, -0.15, w / 2 - 0.15), { y: h, soft: true }]] as Piece[])],
  });
}

function bedroom(F: Filler) {
  const { edges, part } = F, b = part.rects[0], area = rArea(b), side = Math.min(rw(b), rd(b));
  const twin = (F.want.has('twin_bed') && !F.want.has('bed')) || (F.has('twin') && !F.has('full') && !F.has('queen'));
  const big = !twin && !part.prog.shared && side >= 3.2 && area >= 11.5 && (part.n === 0 || part.of === 1 || F.has('queen'));
  const rug = (g: { p: At } | null | false | undefined) => {
    if (g && !F.sparse && (area > 12 || (F.has('rug') && area > 10))) F.deco('rug', move(g.p, F.items[0].d / 2 - 0.4), 0.003, { w: 2.2, d: 1.5 });
    return !!g;
  };
  const pair = () => { const ok = bedAlong(F, 'twin', edges); if (ok) bedAlong(F, 'twin', edges) || bedGroup(F, 'twin', edges, 'corner'); return ok; };
  const tries: (() => boolean)[] = [];
  if ((part.prog.shared || (twin && (F.asked.get('twin')?.count ?? 1) > 1)) && area > 10.5) tries.push(pair);
  if (!twin) {
    tries.push(() => rug((big && bedGroup(F, 'queen', edges, 'centre')) || (side >= 3.1 && part.of <= 2 && bedGroup(F, 'full', edges, 'centre')) || bedGroup(F, big ? 'queen' : 'full', edges, 'corner') || (big && bedGroup(F, 'full', edges, 'corner'))) || bedAlong(F, 'full', edges));
    tries.push(() => rug(bedGroup(F, 'full', edges, 'corner')));
  }
  tries.push(() => !!bedGroup(F, 'twin', edges, 'corner') || bedAlong(F, 'twin', edges), () => bedAlong(F, 'twin', edges));
  const m = F.mark();
  let first = -1;
  for (let i = 0; i < tries.length; i++) {
    if (!tries[i]()) continue;
    if (desk(F, edges)) { first = -1; break; }
    if (first < 0) first = i;
    F.reset(m);
  }
  if (first >= 0) tries[first]();
  if (!F.items.length) desk(F, edges);
  F.along('dresser', edges, (e, t) => -edgeCost(e, t, 0.8) - (isDoor(F, e) ? 0 : 0.5), { top: 1.3, use: 0.45 });
  F.along('closet', edges, (e, t) => -edgeCost(e, t, F.sz('closet')[0]) + (isDoor(F, e) ? 1 : 0), { top: 2.1, use: 0.3 });
  if (F.sparse) return;
  F.picture(F.R() < 0.4 ? 'poster' : 'art');
  if (area > 11) F.corner('plant');
  if (F.R() < 0.5) F.corner('basket');
}

interface Fix { piece: Piece; it: Item; r: Rect; use: Rect; e: Edge; t: number; sc: number }

function bathroom(F: Filler) {
  const fixture = (piece: Piece, e: Edge, t: number, sc: number, use: number, pad = 0): Fix | null => {
    const it = F.make(piece);
    if (!it || !F.fits(it)) return null;
    const grown = itemRect({ ...it, w: it.w + pad });
    const c = move(piece[1], it.d / 2 + use / 2);
    return { piece, it, r: grown, e, t, sc, use: itemRect({ x: c.x, z: c.z, w: piece[0] === 'tub' ? 1 : Math.min(it.w, 0.5), d: use, yaw: YAW[c.f] }) };
  };
  const clashes = (a: Fix, b: Fix) => overlaps(a.r, b.r) || overlaps(a.use, b.r) || overlaps(b.use, a.r);
  const wetOnly = F.has('tub') && !F.has('shower') ? 'tub' : F.has('shower') && !F.has('tub') ? 'shower' : null;
  for (const use of [0.45, 0.25]) {
    const wet: Fix[] = [];
    const add = (list: Fix[], f: Fix | null) => { if (f) list.push(f); };
    const [tw, , td] = F.sz('tub');
    for (const e of F.edges) {
      const w = clamp(e.len - 0.2, Math.min(tw, 1.5) - (F.spec('tub')!.model ? 0.08 : 0.2), 1.85);
      if (w > e.len - 0.16 || e.depth < 2.2) continue;
      for (const end of [0, 1]) {
        const t = end ? e.len - w / 2 - 0.1 : w / 2 + 0.1, p = F.on(e, t, HALF + 0.01 + td / 2);
        add(wet, fixture(['tub', p, { w }], e, t, (F.part.n > 0 ? -3 : 4) + (wetOnly === 'tub' ? 20 : wetOnly ? -20 : 0) + F.near(p) + (end && e.len - w < 0.4 ? -1 : 0), use));
      }
    }
    const [sw] = F.sz('shower');
    for (const e of F.edges) for (const end of [0, 1]) {
      const t = end ? e.len - sw / 2 - 0.1 : sw / 2 + 0.1, p = F.by(e, t, 'shower', -0.02);
      add(wet, fixture(['shower', p], e, t, F.near(p) + (isDoor(F, e) ? -1 : 0), use));
    }
    const row = (k: string, pad: number, score: (e: Edge, t: number, p: At) => number) => {
      const w = F.sz(k)[0] + pad, out: Fix[] = [], lo = w / 2 + 0.1;
      for (const e of F.edges) {
        const hi = e.len - lo;
        if (hi < lo) continue;
        const n = Math.ceil((hi - lo) / 0.15) || 1;
        for (let i = 0; i <= n; i++) {
          const t = lo + ((hi - lo) * i) / n, p = F.by(e, t, k, -0.02);
          if (F.backed(e, t, w - pad, 9)) add(out, fixture([k, p], e, t, score(e, t, p) - (isDoor(F, e) ? 2 : 0), use, pad));
        }
      }
      return out.sort((a, b) => b.sc - a.sc);
    };
    const toilets = row('toilet', use > 0.3 ? 0.14 : 0, (e, t, p) => F.near(p) * 0.6 - edgeCost(e, t, 0.6) * 0.5);
    const vans = row('vanity', 0, (e, t) => -edgeCost(e, t, 0.8) * 0.5);
    wet.sort((a, b) => b.sc - a.sc);
    for (const w of wet) {
      let tries = 6;
      const vs = vans.filter((v) => !clashes(w, v));
      if (!vs.length) continue;
      for (const t of toilets) {
        if (clashes(w, t)) continue;
        const v = vs.find((q) => q.e === t.e && !clashes(t, q)) ?? vs.find((q) => !clashes(t, q));
        if (!v) continue;
        if (F.put([w.piece, t.piece, v.piece], 3)) { mirror(F, v); return; }
        if (!--tries) break;
      }
    }
  }
  const all = F.edges.slice().sort((a, b) => +isDoor(F, a) - +isDoor(F, b));
  F.along('toilet', all, (e, t) => -edgeCost(e, t, 0.6), { step: 0.15, top: 0.8 });
  const v = F.along('vanity', all, (e, t) => -edgeCost(e, t, 0.8), { step: 0.15, top: 0.8 });
  if (v) mirror(F, v);
  F.along('shower', all, (e, t) => -edgeCost(e, t, 0.9), { step: 0.15, top: 0.8 });
}
function mirror(F: Filler, v: { e: Edge; t: number }) { if (F.sz('vanity')[1] < 1.3) F.hang('mirror', v.e, v.t, 1.15); }

function laundry(F: Filler) {
  if (!F.want.has('washer') && !F.want.has('dryer') && !F.has('laundry')) return null;
  const score = (e: Edge, t: number, p: At) => -edgeCost(e, t, 0.7) * 2 - F.near(p) * 0.4 - (e.ext ? 3 : 0);
  if (F.spec('laundry2')) {
    const off = (F.sz('laundry')[0] + F.sz('laundry2')[0]) / 2 + 0.03;
    const pair = F.along('laundry', F.edges, score, { top: 2, need: 2, more: (p, e, t) => [['laundry2', F.by(e, t < e.len / 2 ? t + off : t - off, 'laundry2')]] });
    if (pair) return pair;
  }
  return F.along('laundry', F.edges, score, { top: 2 });
}

interface Kitchen { at: XZ; e: Edge; p: At; len: number }
function kitchen(F: Filler, from = 0): Kitchen | null {
  const longer = !from && F.spec('run2') ? [['fridge', 'run', 'stove', 'run2']] : [];
  const kept = F.has('run') ? [['run', 'stove']] : [];
  const sets = [...(from ? [] : [...longer, ['fridge', 'run', 'stove']]), ...kept, ['fridge', 'sinkc', 'stove'], ['fridge', 'stove'], ['fridge', 'run'], ['run'], ['sinkc', 'stove'], ['stove']];
  for (const set of sets.filter((s) => s.every((k) => F.spec(k)))) {
    const len = set.reduce((s, k) => s + F.sz(k)[0] + 0.02, 0), cands: { e: Edge; t: number; flip: boolean; sc: number }[] = [];
    for (const e of F.edges) {
      if (len > e.len - 0.24 || e.depth < 1.7) continue;
      for (let t = 0.12; t + len <= e.len - 0.11; t += 0.25) {
        const mid = F.on(e, t + len / 2, 0.4);
        for (const flip of [false, true]) {
          const gapL = Math.min(t, e.len - t - len);
          const sc = -F.near(mid) * 0.6 - gapL * 1.2 - (e.ext ? 2.5 : 0) + (e.depth > 3 ? 1 : 0) + (F.has('island') && e.depth >= 4.6? 2 : 0);
          cands.push({ e, t, flip, sc: sc + ((flip ? e.len - t - len : t) < 0.5 ? 0.5 : 0) });
        }
      }
    }
    cands.sort((a, b) => b.sc - a.sc);
    let tries = 40;
    for (const c of cands) {
      if (!tries) break;
      const order = c.flip ? set.slice().reverse() : set;
      let t = c.t, ok = true;
      const list: Piece[] = [], spots: [string, At, number][] = [];
      for (const k of order) {
        const [w, h] = F.sz(k), m = t + w / 2;
        if (!F.backed(c.e, m, w, k === 'fridge' ? 2 : Math.min(h, 1.2))) { ok = false; break; }
        const p = F.by(c.e, m, k); list.push([k, p]); spots.push([k, p, m]); t += w + 0.02;
      }
      if (!ok || !list.every((q) => F.fits(F.make(q)!))) continue;
      tries--;
      const mid = F.on(c.e, c.t + len / 2, 0.45);
      if (!F.put(list, list.length, F.front(mid, 'stove', Math.min(0.9, c.e.depth - 0.85), len))) continue;
      if (kept.includes(set)) F.along('fridge', F.edges, (_e, _t, q) => -dist([q.x, q.z], [mid.x, mid.z]), { tries: 15 });
      if (!F.sparse) for (const [k, p, m] of spots) {
        if (k === 'stove') F.hang('hood', c.e, m, 1.62);
        if (k === 'run' && F.spec('run')!.model && F.R() < 0.7) F.deco('toaster', move(p, -0.12, F.sz('run')[0] / 2 - 0.3), F.spec('run')!.top ?? 0.93);
      }
      return { at: [mid.x, mid.z], e: c.e, p: mid, len };
    }
  }
  return null;
}

interface Screen { k: string; w: number; d: number;   lead: number; hung: boolean }
function screenOf(F: Filler): Screen {
  if (!F.has('screen') || F.has('tv')) return { k: 'tv', w: F.sz('tv')[0], d: F.sz('tv')[2], lead: 0, hung: false };
  const k = F.spec('tvstand') ? 'tvstand' : 'screen', [w, , d] = F.sz(k);
  return { k, w: Math.max(w, F.sz('screen')[0]), d: 0.42, lead: 0.21 - d / 2, hung: true };
}
const anchor = (F: Filler, S: Screen) => (!S.hung ? {} : S.k === 'screen' ? { top: 1.8, claim: (e: Edge, t: number) => F.front(F.on(e, t, 0), 'screen', 0.7, S.w + 0.2) } : { top: 1.8 });
function mount(F: Filler, S: Screen, got: { e: Edge; t: number }) {
  if (!S.hung) return;
  const y = Math.min(Math.max(0.95, S.k === 'tvstand' ? F.sz('tvstand')[1] + 0.3 : 0), F.r.h - F.sz('screen')[1] - 0.15);
  if (S.k === 'screen') {
    const it = F.items.find((i) => i.kind === 'wall_tv');
    if (it) { it.y = y; F.hung.push(inset(itemRect(it), -0.15)); }
    return;
  }
  F.deco('screen', F.on(got.e, got.t, (got.e.ext ? 0.03 : HALF + 0.03) + F.sz('screen')[2] / 2), y);
}

function living(F: Filler, away: XZ | null): XZ | null {
  const edges = F.edges.filter((e) => e.box === F.part.rects[0] || (Math.min(rw(e.box), rd(e.box)) >= 2.8)), S = screenOf(F);
  for (const sofa of F.spec('loveseat') ? ['sofa', 'loveseat'] : ['sofa']) {
    const [sw, , sd] = F.sz(sofa), tw = S.w, td = S.d;
    for (const gap of [2.6, 2.2, 1.9]) {
      const back = gap + td / 2 + sd / 2 - 0.4;
      const got = F.along(S.k, edges, (e, t, p) => {
        if (e.depth < back + sd / 2 + 0.1) return -Infinity;
        return (away ? Math.min(6, dist([p.x, p.z], away)) * 0.8 : 0) + (e.box === F.part.rects[0] ? 3 : 0) - Math.abs(t - e.len / 2) * 0.3 + (F.r.windows.length ? -Math.min(...F.r.windows.map((w) => dist(w.at, [p.x, p.z]))) * 0.3 : 0);
      }, { w: Math.max(tw, sw), need: 2, step: 0.4, ...anchor(F, S), more: (p) => [[sofa, move(p, S.lead + back, 0, 2)], ['coffee', move(p, S.lead + (back - sd / 2 + td / 2) / 2 + 0.1)]] });
      if (got) { mount(F, S, got); dress(F, move(got.p, S.lead), back, sofa); return [got.p.x, got.p.z]; }
    }
    const got = F.along(sofa, sofa === 'sofa' ? edges : F.edges, (e, t, p) => (away ? Math.min(6, dist([p.x, p.z], away)) * 0.8 : 0) - Math.abs(t - e.len / 2) * 0.4, { top: 0.8, step: 0.4, more: (p) => [['coffee', move(p, sd / 2 + 0.65)]] });
    if (got) {
      const c = move(got.p, 1.0);
      F.deco('rug', c, 0.003, { w: Math.min(sw, 2.2), d: 1.5 });
      const o = F.along(S.k, F.edges.filter((e) => e.f === turn(got.e.f, 2)), (_e, _t, p) => -Math.abs((p.x - got.p.x) * DV[got.p.f][1] + (p.z - got.p.z) * DV[got.p.f][0]), anchor(F, S));
      if (o) mount(F, S, o);
      if (!F.sparse) { F.hang('art', got.e, got.t, 1.25); F.put([['lamp', move(got.p, -0.15, sw / 2 + 0.28)]]) || F.put([['lamp', move(got.p, -0.15, -sw / 2 - 0.28)]]); }
      return [got.p.x, got.p.z];
    }
  }
  return null;
}
function dress(F: Filler, tv: At, back: number, sofa: string) {
  const sw = F.sz(sofa)[0];
  F.deco('rug', move(tv, back / 2 + 0.2), 0.003, { w: Math.min(2.6, Math.max(sw, 1.8)), d: clamp(back - 0.9, 1.2, 1.9) });
  const off = F.sz('coffee')[0] / 2 + 0.45 + F.sz('loveseat')[2] / 2 + 0.1;
  const seated = sofa === 'sofa' && F.has('loveseat') && (F.put([['loveseat', move(tv, back / 2, off, 3)]]) || F.put([['loveseat', move(tv, back / 2, -off, 1)]]));
  const seat = () => {
    const one = F.put([['armchair', move(tv, back / 2, sw / 2 + 0.55, 3)]]);
    if (!one || (F.asked.get('armchair')?.count ?? 1) > 1) F.put([['armchair', move(tv, back / 2, -sw / 2 - 0.55, 1)]]);
  };
  if (!seated) { if (F.defer) F.pending = seat; else seat(); }
  if (!F.sparse || F.has('lamp')) F.put([['lamp', move(tv, back + 0.15, -sw / 2 - 0.28)]]) || F.put([['lamp', move(tv, back + 0.15, sw / 2 + 0.28)]]);
}

function island(F: Filler, k: { p: At; e: Edge; len: number }) {
  const asked = F.has('island');
  if (!F.spec('island') || k.e.depth < (asked ? 3.8 : 4.6) || k.len < (asked ? 1.5 : 2.5)) return false;
  const [w, , d] = F.sz('island');
  for (const s of asked ? [0, 0.5, -0.5, 1, -1, 2, -2, 3, -3] : [0, 0.5, -0.5, 1, -1]) {
    const p = move(k.p, 0.4 + (asked && k.e.depth < 4.6 ? 0.95 : 1.1) + d / 2, s, 2);
    const seats: Piece[] = (w < 1.9 ? [-0.35, 0.35] : [-0.65, 0, 0.65]).map((o) => ['stool', move(p, -(d / 2 + 0.25), o)]);
    if (F.put([['island', p], ...seats], 3, F.front(move(p, 0, 0, 2), 'island', F.has('island') && k.e.depth >= 5 ? 1 : 0.6, w))) return true;
  }
  return false;
}

function dining(F: Filler, by: XZ) {
  const big = F.part.made[0] >= 2;
  for (const k of F.has('round') ? ['round'] : big || F.has('table') ? ['table', 'round'] : ['round']) {
    const [w, tall, d] = F.sz(k), seat = tall > 0.95 ? 'stool' : 'chair', long = k === 'table' && w > 1.1;
    for (const box of F.part.rects) {
      const spots: { p: At; sc: number }[] = [], m = Math.max(w, d) / 2 + 0.7;
      for (let x = box.x0 + m * 0.8; x <= box.x1 - m * 0.8; x += 0.35) for (let z = box.z0 + m * 0.8; z <= box.z1 - m * 0.8; z += 0.35) spots.push({ p: { x, z, f: rw(box) > rd(box) ? 1 : 0 }, sc: Math.abs(dist([x, z], by) - 2.6) });
      spots.sort((a, b) => a.sc - b.sc);
      let tries = 25;
      for (const { p } of spots) {
        const group = (f: At): Piece[] => {
          const o = d / 2 + 0.18, s = k === 'table' ? (long ? [-w / 4, w / 4] : [0]) : [];
          return k === 'table' ? [[k, f], ...s.flatMap((q): Piece[] => [[seat, move(f, o, q, 2)], [seat, move(f, -o, q)]])]
            : [[k, f], [seat, move(f, o, 0, 2)], [seat, move(f, -o)], [seat, move(f, 0, w / 2 + 0.18, 3)], [seat, move(f, 0, -w / 2 - 0.18, 1)]];
        };
        for (const f of [p, move(p, 0, 0, 1)]) {
          if (!F.inside(around([f.x, f.z], Math.max(w, d) / 2 + 0.35)) || F.taken.some((t) => overlaps(t, around([f.x, f.z], 0.9)))) continue;
          if (tries-- < 0) break;
          if (F.put(group(f), 3)) return true;
        }
        if (tries < 0) break;
      }
    }
  }
  return false;
}

function shared(F: Filler) {
  const studio = !F.part.made[0], m = F.mark();
  const sleep = (away: XZ) => {
    const off = (e: Edge) => { const q = F.on(e, e.len / 2, 1); return dist([q.x, q.z], away); };
    const scored = F.edges.slice().sort((a, b) => off(b) - off(a)).slice(0, 4);
    if (F.has('twin') && !F.has('full') && !F.has('queen')) return !!(bedGroup(F, 'twin', scored, 'corner') || bedGroup(F, 'twin', F.edges, 'corner') || bedAlong(F, 'twin', F.edges));
    return !!(bedGroup(F, 'full', scored, 'corner') || bedGroup(F, 'full', F.edges, 'corner') || bedAlong(F, 'full', scored) || bedAlong(F, 'twin', F.edges) || bedGroup(F, 'twin', F.edges, 'corner'));
  };
  let k: Kitchen | null, liv: XZ | null = null, isle = false;
  const eats = F.has('table') || F.has('round');
  const bar = (F.has('island') || (F.has('stool') && !eats));
  if (studio) {
    k = kitchen(F);
    if (!sleep(k?.at ?? F.entry)) {
      F.reset(m);
      k = kitchen(F, 1);
      if (!sleep(k?.at ?? F.entry)) {
        F.reset(m);
        sleep(F.entry);
        k = kitchen(F, 1);
      }
    }
    liv = living(F, k?.at ?? null);
    if (!liv && F.r.area > 14) F.along('armchair', F.edges, (_e, _t, p) => F.near(p), { top: 0.8 });
  } else {
    F.defer = (eats || bar) && !F.has('armchair');
    k = kitchen(F);
    if (k && bar && F.r.area >= 30 && k.len > 2.5) {
      const was = F.mark();
      isle = island(F, k);
      if (isle && !(liv = living(F, k.at))) { F.reset(was); isle = false; }
    }
    liv ??= living(F, k?.at ?? null);
    if (!liv) {
      F.reset(m);
      k = kitchen(F, 1);
      liv = living(F, k?.at ?? null);
      if (!liv) {
        F.reset(m);
        liv = living(F, F.entry);
        k = kitchen(F);
        if (!liv || !k) { F.reset(m); k = kitchen(F); liv = living(F, k?.at ?? null); }
      }
    }
    if (!liv) F.along('armchair', F.edges, (_e, _t, p) => F.near(p), { top: 0.8 });
  }
  const away: XZ = k?.at ?? F.entry;
  const stools = F.want.has('bar_stool') || (F.has('stool') && !eats);
  const wanted = F.has('island') ? !studio || F.r.area > 26 : !studio && (F.r.area > 26 || stools) && (stools || (F.bs + F.part.seed) % 3 === 0 || (!F.want.has('dining_table') && !eats && F.r.area > 40));
  if (!isle && k && wanted) isle = island(F, k);
  if (eats || (!isle && (!studio || F.r.area > 22 || F.want.has('dining_table')))) dining(F, away);
  F.defer = false; F.pending?.();
  laundry(F);
  if (F.has('armchair') && !F.items.some((i) => i.kind === 'armchair')) F.along('armchair', F.edges, (e, t, p) => (liv ? -dist([p.x, p.z], liv) : 0) - edgeCost(e, t, 0.9) * 0.5, { top: 0.8, use: 0.3 });
  if (F.has('mirror')) F.picture('mirror');
  if (studio) { desk(F, F.edges); F.along('dresser', F.edges, (e, t) => -edgeCost(e, t, 0.8), { top: 1.3 }); }
  else if ((F.want.has('fireplace') || F.has('fireplace') || F.r.area > 70)) F.along('fireplace', F.edges, (e, t) => -Math.abs(t - e.len / 2), { top: 2 });
  if (F.sparse) {
    if (F.has('shelf')) F.along('shelf', F.edges, (e, t) => -edgeCost(e, t, 0.8), { top: 2 });
    if (F.has('plant')) F.corner('plant');
    if (F.has('art')) F.picture();
    return;
  }
  if (F.r.area > 20 || F.want.has('bookshelf') || F.has('shelf')) F.along('shelf', F.edges, (e, t, p) => -edgeCost(e, t, 0.8) + (liv ? -dist([p.x, p.z], liv) * 0.3 : 0), { top: 2 });
  if (F.r.area > 60) desk(F, F.edges);
  F.corner('plant'); if (F.r.area > 35) F.corner('plant');
  F.picture(); if (F.r.area > 30) F.picture();
}

export { Filler, move, turn, dirOf, edgeCost, isDoor, extras, bedGroup, bedAlong, desk, bedroom, bathroom, living, island, dining, shared };
export type { Spec, At, Edge, Piece, Dir };
