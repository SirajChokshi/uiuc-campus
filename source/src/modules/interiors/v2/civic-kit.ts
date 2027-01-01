import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG, type ItemDef } from '../catalog.ts';
import { anchors, inward, itemRect, stairRect, type FurnishOpts, type Item, type Npc } from '../furnish.ts';
import type { Brand } from '../gen/brands.ts';
import { FIX, fixSrc } from '../gen/brands-fixtures.ts';
import { approach } from '../gen/ease-clear.ts';
import { DV, Floor as Ground, Group, one, turn, type Bit, type Dir, type Host, type Put } from '../gen/trades-floor.ts';
import { Ways } from '../gen/trades-ways.ts';
import type { Wared } from '../gen/wares.ts';
import { Grid, clamp, edgeDist, inPoly, inRect, inset, maxRect, overlaps, rArea, rd, rw, segDist, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import { HALF, type Door, type Plan, type PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { CARE_SCREEN } from './rule-screens.ts';

export { DV, Group, one, turn, type Bit, type Dir, type Ground, type Put };

const around = ([x, z]: XZ, s: number): Rect => ({ x0: x - s, z0: z - s, x1: x + s, z1: z + s });

class Frame implements Host {
  plan: Plan; room: PRoom; o: FurnishOpts; W: number; D: number; box: Rect; rot: Dir;
  items: Item[]; npcs: Npc[]; taken: Rect[]; budget: number; tint: number; keep: Rect[];
  wants: string[] = []; local: string[] = []; via = new Map<string, string>(); door?: Door; annex: boolean; R: () => number;

  constructor(f: Floor, r: PRoom, part: Rect, door: Door | undefined, keep: Rect[], budget: number, shared?: Frame) {
    this.plan = f.plan; this.room = r; this.o = f.opts; this.door = door; this.keep = keep; this.budget = budget;
    this.R = makeRng(11, `civic:${f.b.id}:${f.plan.floor.level}:${r.src.id}`);
    this.tint = Math.floor(this.R() * 97);
    this.items = shared?.items ?? []; this.npcs = shared?.npcs ?? []; this.taken = shared?.taken ?? [];
    this.annex = !!shared;
    this.box = inset(part, HALF + 0.06);
    const n = door ? inward(door, r.i) : null;
    this.rot = n ? (Math.abs(n[0]) > Math.abs(n[1]) ? (n[0] < 0 ? 1 : 3) : n[1] < 0 ? 0 : 2) : rw(this.box) > rd(this.box) ? 1 : 0;
    this.W = this.rot % 2 ? rd(this.box) : rw(this.box); this.D = this.rot % 2 ? rw(this.box) : rd(this.box);
  }
  at(u: number, v: number): XZ {
    const b = this.box;
    return this.rot === 0 ? [b.x0 + u, b.z0 + v] : this.rot === 1 ? [b.x0 + v, b.z1 - u] : this.rot === 2 ? [b.x1 - u, b.z1 - v] : [b.x1 - v, b.z0 + u];
  }
  back([x, z]: XZ): XZ {
    const b = this.box;
    return this.rot === 0 ? [x - b.x0, z - b.z0] : this.rot === 1 ? [b.z1 - z, x - b.x0] : this.rot === 2 ? [b.x1 - x, b.z1 - z] : [z - b.z0, b.x1 - x];
  }
  yaw(f: number) { const a = this.at(0, 0), b = this.at(DV[f][0], DV[f][1]); return yawFromDir(b[0] - a[0], b[1] - a[1]); }
  len(s: Dir) { return s % 2 ? this.D : this.W; }
  wallUV(s: Dir, t: number, k: number): XZ { return s === 0 ? [t, k] : s === 2 ? [t, this.D - k] : s === 1 ? [k, t] : [this.W - k, t]; }
  fits(it: Item) { return this.plan.roomAt(it.x, it.z) === this.room.i; }
  hang() { return false; }
  npc(u: number, v: number, f: number, role: Npc['role'] = 'guest') {
    const [x, z] = this.at(u, v), k = this.plan.grid.idx(x, z);
    if (k < 0 || this.plan.cellRoom[k] !== this.room.i || !this.plan.free(k)) return false;
    if (role === 'guest' && this.plan.exits.some((e) => { const p = e.land ?? e.spot; return Math.hypot(p[0] - x, p[1] - z) < 2.2; })) return false;
    const q = around([x, z], 0.3);
    if (this.items.some((i) => (i.solid || i.seat) && overlaps(itemRect(i), q))) return false;
    this.npcs.push({ x, z, yaw: this.yaw(f), role, room: this.room.i });
    return true;
  }
}

export function wayIn(plan: Plan, r: PRoom): Door | undefined {
  const rank = (d: Door) => {
    if (d.kind === 'exit') return 100 + d.w;
    const o = plan.rooms[d.a === r.i ? d.b : d.a];
    return (o && isCirculation(o.kind) ? 50 : o && /bank|counter|lounge/.test(o.kind) ? 30 : d.a === r.i ? 10 : 0) + d.w;
  };
  return r.doors.reduce<Door | undefined>((m, d) => (!m || rank(d) > rank(m) ? d : m), undefined);
}

function annexes(r: PRoom): Rect[] {
  if (r.area - rArea(r.inner) < 20 || rArea(r.inner) > r.area * 0.85) return [];
  const cell = Math.max(0.4, Math.sqrt(rArea(r.box) / 8000)), g = new Grid(r.box, cell, 0), m = new Uint8Array(g.n), out: Rect[] = [];
  g.fill(r.poly, (k) => (m[k] = 1));
  g.forRect(r.inner, (k) => (m[k] = 0));
  for (let i = 0; i < 3; i++) {
    const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
    if (!q) break;
    const box = { x0: g.x0 + q[0] * cell, z0: g.z0 + q[1] * cell, x1: g.x0 + q[2] * cell, z1: g.z0 + q[3] * cell };
    if (rArea(box) < 16) break;
    for (let j = q[1]; j < q[3]; j++) m.fill(0, j * g.w + q[0], j * g.w + q[2]);
    if (Math.min(rw(box), rd(box)) >= 3) out.push(box);
  }
  return out;
}

const MODELS = {
  reception: ['reception', 'acad_reception_desk'],
  teller: ['counter', 'com_teller_counter'],
  waiting: ['bench', 'com_waiting_chairs'],
  bench: ['bench', 'acad_bench_corridor'],
  guest: ['chair', 'acad_chair_library'],
  cafeChair: ['chair', 'com_chair_shell'],
  hallChair: ['chair', 'hd_venues_banquet_chair'],
  endTable: ['nightstand', 'home_end_table_glass'],
  files: ['cabinet', 'acad_filing_cabinet_lateral'],
  cupboard: ['cabinet', 'acad_storage_cabinet'],
  cubbies: ['cabinet', 'util_cubbies'],
  tools: ['cabinet', 'util_tool_cabinet'],
  parcels: ['lockers', 'util_parcel_pickup'],
  lockers: ['lockers', 'acad_lockers'],
  exam: ['exam_table', 'com_exam_table'],
  dental: ['exam_table', 'com_dental_chair'],
  plinth: ['exam_table', 'com_massage_table'],
  bed: ['hospital_bed', 'com_hospital_bed'],
  scanner: ['machine', 'com_imaging_scanner'],
  stool: ['stool', 'hd_clinic_stool'],
  cart: ['cabinet', 'hd_clinic_cart'],
  sink: ['sink', 'acad_sink_cabinet'],
  station: ['desk', 'acad_computer_workstation'],
  screen: ['partition', 'acad_cubicle_partition'],
  privacy: ['partition', 'acad_cubicle_partition'],
  kitchenette: ['kitchen_counter', 'util_kitchenette'],
  kitchen: ['kitchen_counter', 'home_kitchen_run'],
  fridge: ['fridge', 'home_fridge'],
  stove: ['stove', 'home_stove'],
  coffee: ['cabinet', 'com_coffee_bar'],
  fourTop: ['table', 'com_table_four_top'],
  twoTop: ['cafe_table', 'com_table_two_top'],
  longTable: ['table', 'com_table_communal'],
  groupTable: ['table', 'acad_table_group_study'],
  workTable: ['table', 'util_folding_table'],
  conference: ['conference_table', 'acad_table_conference'],
  lowTable: ['coffee_table', 'acad_table_coffee'],
  bookshelf: ['bookshelf', 'acad_bookshelf_office'],
  shelf: ['shelf', 'util_storage_shelf'],
  vending: ['vending', 'com_vending_machine'],
  atm: ['atm', 'com_atm'],
  kiosk: ['atm', 'com_kiosk_order'],
  trophy: ['display_case', 'acad_trophy_case'],
  lectern: ['lectern', 'acad_lectern'],
  treadmill: ['treadmill', 'com_treadmill'],
  bike: ['exercise_bike', 'com_exercise_bike'],
  weights: ['weights', 'com_dumbbell_rack'],
  tvStand: ['tv', 'home_tv_on_stand'],
  tv: ['wall_tv', 'acad_wall_display'],
  board: ['board', 'acad_bulletin_board'],
  clock: ['clock', 'acad_wall_clock'],
  whiteboard: ['whiteboard', 'acad_whiteboard'],
  fountain: ['fountain', 'acad_water_fountain'],
  mailboxes: ['mailboxes', 'util_mailboxes'],
  projector: ['screen', 'acad_projection_screen'],
} satisfies Record<string, [string, string]>;
export type Model = keyof typeof MODELS;
const TOPS = { papers: 'hd_clutter_office_paperwork', meeting: 'hd_clutter_office_meeting', magazines: 'hd_clutter_living_coffee_table', microwave: 'home_microwave', pot: 'hd_clutter_office_plant', fruit: 'hd_clutter_kitchen_fruit' };
export type Top = keyof typeof TOPS;
const ART = ['hd_art_academic_river_valley', 'hd_art_academic_coneflowers', 'hd_art_academic_ink_mountains', 'hd_art_cafe_tulips', 'hd_art_bar_farm_sunset', 'hd_art_academic_ember_abstract'];

interface Piece { kind: string; src: string; def: ItemDef; model?: string; surface: number }

export class Stock {
  f: Floor; seed: number;
  private memo = new Map<string, Piece | null>();
  private home: PRoom;
  constructor(f: Floor) {
    this.f = f;
    this.seed = Math.floor(makeRng(5, `civic-stock:${f.b.id}`)() * 1000);
    this.home = f.plan.rooms.find((r) => r.kind === 'office' || r.kind === 'open_office') ?? f.plan.rooms[0];
  }
  private piece(kind: string, src: string, m: ReturnType<Floor['exact']>): Piece {
    const def = m ? m.def : CATALOG[kind];
    const x = (m as { e?: { extra?: Record<string, unknown> } } | null)?.e?.extra;
    const anchor = (x?.anchors as Record<string, { position?: number[] }> | undefined)?.anchor_surface?.position?.[1];
    const surface = Number(x?.surface_height_m) || anchor || Math.min(def.size[1], kind === 'desk' ? 0.75 : def.size[1]);
    return { kind, src, def, model: m?.key, surface };
  }
  get(key: string, make: () => Piece | null) {
    if (!this.memo.has(key)) this.memo.set(key, make());
    return this.memo.get(key)!;
  }
  named(n: Model): Piece {
    const [kind, id] = MODELS[n];
    return this.get(n, () => this.piece(kind, n === 'privacy' ? CARE_SCREEN : n === 'teller' ? 'teller_counter' : n === 'dental' ? 'dental_chair' : n === 'waiting' ? 'waiting_chairs' : kind, this.f.exact(`furn_${id}`, kind)))!;
  }
  top(n: Top) { return this.get(`top:${n}`, () => { const m = this.f.exact(`furn_${TOPS[n]}`, 'custom'); return m ? this.piece('custom', n, m) : null; }); }
  usual(kind: string): Piece { return this.get(`usual:${kind}`, () => this.piece(kind, kind, this.f.opts.modelOf?.(kind, kind, this.home, 0) ?? null))!; }
  art(i: number): Piece {
    const k = (this.seed + i) % ART.length;
    return this.get(`art${k}`, () => this.piece('art', 'art', this.f.exact(`furn_${ART[k]}`, 'art') ?? this.f.opts.modelOf?.('art', 'art', this.home, k % 4) ?? null))!;
  }
}

function bitOf(p: Piece, r: PRoom): Bit & { top: number } {
  const [w, h0, d] = p.def.size, h = Math.min(h0, r.h - 0.02), y = Math.min(p.def.y ?? 0, Math.max(0, r.h - h - 0.05));
  return { w, h, d, kind: p.kind, built: false, seat: p.def.seat, top: p.surface,
    make: () => ({ kind: p.kind, src: p.src, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !p.def.ghost && h > 0.3 && y < 1 && !p.def.hang, tint: 0, room: r.i, seat: p.def.seat, model: p.model, parts: p.def.parts }) };
}

export class Room {
  F: Ground; W: number; D: number; area: number; r: PRoom; stock: Stock;
  far: Dir; near: Dir;
  walls: Dir[];
  private frame: Frame; private ways: XZ[]; private bits = new Map<string, Bit>();
  private body: number; private budget: number;

  constructor(stock: Stock, r: PRoom, body: number, door = wayIn(stock.f.plan, r)) {
    const f = stock.f, plan = f.plan;
    this.stock = stock; this.r = r; this.body = body;
    this.ways = anchors(plan, r, f.keep);
    const keep: Rect[] = this.ways.map((p) => around(p, 0.5));
    for (const d of r.doors) if (d.kind !== 'window') keep.push(approach(d, r.i, d.gap + 1.5, 0, 2.6), approach(d, r.i, d.gap + 2.1, 0.2, 1.2));
    for (const e of plan.exits) {
      if (e.door.a === r.i) keep.push(around(e.spot, 0.9), around([e.spot[0] + e.door.n[0] * 1.2, e.spot[1] + e.door.n[1] * 1.2], 0.7));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) { keep.push(around(e.land, r.area < 60 ? 0.9 : 1.1)); this.ways.push(e.land); }
    }
    for (const l of plan.links) if (l.room === r.i) keep.push(around(l.spot, 1));
    for (const s of f.stairs) if (s.link.room === r.i) keep.push(stairRect(s, 0.5));
    const total = plan.rooms.reduce((s, q) => s + q.area, 0), scale = clamp(5000 / Math.max(total, 1), 0.45, 1) * (0.5 + (f.opts.density ?? 1) / 2);
    this.budget = Math.round(clamp(rArea(r.inner) * 0.9, 24, 220) * scale);
    this.frame = new Frame(f, r, r.inner, door, keep, this.budget);
    this.F = new Ground(this.frame, { ways: this.ways }, body, 'cartons');
    this.W = this.F.W; this.D = this.F.D; this.area = this.F.area;
    [this.far, this.near] = this.F.sides();
    this.walls = [0, this.far, this.near, 2];
  }
  get items() { return this.frame.items; }
  get npcs() { return this.frame.npcs; }
  rand() { return this.frame.R(); }

  wings(fn: (q: Room) => void) {
    for (const part of annexes(this.r)) {
      const q = Object.create(this) as Room, budget = Math.round(clamp(rArea(part) * 0.5, 12, 80));
      q.frame = new Frame(this.stock.f, this.r, part, this.frame.door, this.frame.keep, this.frame.taken.length + budget, this.frame);
      q.F = new Ground(q.frame, { ways: this.ways }, this.body, 'cartons');
      q.W = q.F.W; q.D = q.F.D; q.area = q.F.area;
      [q.far, q.near] = q.F.sides(); q.walls = [0, q.far, q.near, 2];
      fn(q);
    }
  }

  private bit(k: string, make: () => Bit) { let b = this.bits.get(k); if (!b) this.bits.set(k, (b = make())); return b as Bit & { top: number }; }
  m(n: Model) { return this.bit(n, () => bitOf(this.stock.named(n), this.r)); }
  u(kind: string) { return this.bit(`u:${kind}`, () => bitOf(this.stock.usual(kind), this.r)); }
  top(n: Top): Bit | null { const p = this.stock.top(n); return p ? this.bit(`t:${n}`, () => bitOf(p, this.r)) : null; }
  fix(what: string, brand: Brand, w?: number, d?: number): Bit {
    const s = FIX[what], W = w ?? s.s[0], D = d ?? s.s[2], h = Math.min(s.s[1], this.r.h - 0.05);
    return { w: W, h, d: D, kind: s.k, built: true, make: (): Wared => ({ kind: s.k, src: s.k, x: 0, z: 0, y: 0, yaw: 0, w: W, h, d: D, solid: true, tint: 0, room: this.r.i, fix: fixSrc(what, brand) }) };
  }

   
  desk(guests = 0, o: { x?: number; z?: number; f?: number; g?: Group; papers?: boolean } = {}): Group {
    const d = this.u('desk'), ch = this.u('office_chair'), g = o.g ?? new Group(), f = o.f ?? 0, [fx, fz] = DV[f % 4];
    const add = (b: Bit | null, x: number, z: number, t: number, opt = false, y?: number) => g.add(b, (o.x ?? 0) + fz * x + fx * z, (o.z ?? 0) - fx * x + fz * z, f + t, { opt, y });
    add(d, 0, 0, 0);
    add(this.u('computer'), -0.12, 0.02, 0, true, d.top);
    if (o.papers) add(this.top('papers'), 0.5, 0.05, 0, true, d.top);
    add(ch, -0.12, d.d / 2 + 0.3, 2);
    const seat = this.m('guest');
    for (let i = 0; i < guests; i++) add(seat, (i - (guests - 1) / 2) * 0.72, -d.d / 2 - 0.38, 0, true);
    return g;
  }
  pod(pairs: number): Group {
    const d = this.u('desk'), g = new Group();
    for (let i = 0; i < pairs; i++) {
      const x = (i - (pairs - 1) / 2) * (d.w + 0.02);
      this.desk(0, { g, x, z: d.d / 2 + 0.01, f: 0, papers: i === 0 });
      this.desk(0, { g, x, z: -d.d / 2 - 0.01, f: 2 });
    }
    return g;
  }
  table(t: Bit & { top?: number }, seat: Bit, o: { ends?: boolean; top?: Top; oneSide?: boolean } = {}): Group {
    const g = one(t), n = Math.max(1, Math.floor((t.w + 0.15) / (seat.w + 0.12))), off = t.d / 2 + seat.d / 2 - 0.08;
    for (let i = 0; i < n; i++) for (const s of o.oneSide ? [1] : [-1, 1]) g.add(seat, ((i + 0.5) / n - 0.5) * t.w, s * off, s > 0 ? 2 : 0, { opt: i > 0 });
    if (o.ends) for (const s of [-1, 1]) g.add(seat, s * (t.w / 2 + seat.d / 2), 0, s > 0 ? 3 : 1, { opt: true });
    if (o.top) g.add(this.top(o.top), 0, 0, 0, { opt: true, y: t.top ?? t.h });
    return g;
  }
  lounge(small = false): Group {
    const t = this.m('lowTable'), arm = this.u('armchair'), g = one(t).add(this.top('magazines'), 0, 0, 0, { opt: true, y: t.top });
    if (small) { const k = t.d / 2 + 0.35 + arm.d / 2; return g.add(arm, 0, -k, 0).add(arm, 0, k, 2); }
    const sofa = this.u('sofa'), back = t.d / 2 + 0.35 + sofa.d / 2, out = t.w / 2 + 0.4 + arm.d / 2;
    return g.add(sofa, 0, -back, 0).add(arm, out, 0.1, 3, { opt: true }).add(arm, -out, 0.1, 1, { opt: true }).add(this.u('rug'), 0, 0, 0, { opt: true });
  }
  island(seat: Bit, n = 1, gap = 0.06): Group {
    const g = new Group();
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) g.add(seat, ((i + 0.5 - n / 2) * (seat.w + gap)), s * (seat.d / 2 + 0.03), s > 0 ? 0 : 2, { opt: i > 0 });
    return g;
  }
  facing(seat: Bit): Group {
    const t = this.m('lowTable'), k = t.d / 2 + 0.45 + seat.d / 2;
    return one(t).add(this.top('magazines'), 0, 0, 0, { opt: true, y: t.top }).add(seat, 0, -k, 0).add(seat, 0, k, 2).add(this.u('rug'), 0, 0, 0, { opt: true });
  }

   
  place(groups: Group[], aim: XZ = [this.W / 2, this.D / 2], f: Dir = 0, air = 0.7): boolean {
    for (const g of groups) if (this.F.near(g, aim[0], aim[1], f, 1.6, air, 0.3) || this.F.near(g, aim[0], aim[1], turn(f + 1), 1.2, air, 0.3)) return true;
    for (const g of groups) if (this.F.anywhere(g, f, aim, Math.min(air, 0.5))) return true;
    return false;
  }
  grid(cell: (i: number, j: number) => Group[], o: { max: number; aisle?: number; f?: Dir; v0?: number; v1?: number; rim?: number; slide?: number }): number {
    const sample = cell(0, 0)[0];
    if (!sample?.parts.length) return 0;
    const f = o.f ?? 0, [hu, hv] = f % 2 ? [sample.size[1], sample.size[0]] : sample.size, aisle = o.aisle ?? 1.4, rim = o.rim ?? 1;
    const max = Math.max(1, Math.round(o.max * clamp(this.frame.o.density ?? 1, 0.6, 1)));
    const u0 = rim, u1 = this.W - rim, v0 = o.v0 ?? rim, v1 = o.v1 ?? this.D - rim;
    let nu = Math.floor((u1 - u0 + aisle) / (2 * hu + aisle)), nv = Math.floor((v1 - v0 + aisle) / (2 * hv + aisle));
    if (nu < 1 || nv < 1) return 0;
    while (nu * nv > max * 1.3 && (nu > 1 || nv > 1)) { if ((u1 - u0) / nu < (v1 - v0) / nv ? nu > 1 : nv === 1) nu--; else nv--; }
    const du = (u1 - u0) / nu, dv = (v1 - v0) / nv;
    let n = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu && n < max; i++) {
      const u = u0 + (i + 0.5) * du, v = v0 + (j + 0.5) * dv;
      if (cell(i, j).some((g) => this.F.near(g, u, v, f, o.slide ?? 0.8, aisle * 0.7, rim * 0.6))) n++;
    }
    return n;
  }
  spread(cell: (n: number) => Group[], max: number, air = 1.2, f: Dir = 0): number {
    max = Math.round(max * clamp(this.frame.o.density ?? 1, 0.6, 1));
    if (max < 1 || this.r.area < 30) return 0;
    const F = this.frame, r = this.r, b = r.box, step = r.area > 300 ? 1 : 0.7;
    const hard = [...F.keep, ...F.plan.exits.map((e) => around(e.land ?? e.spot, 2)), ...r.doors.filter((d) => d.kind !== 'window').map((d) => approach(d, r.i, d.gap + 2, 0, 4))];
    let ways: Ways | undefined, n = 0;
    const tryAt = (g: Group, x: number, z: number) => {
      const [u, v] = F.back([x, z]), [hu, hv] = f % 2 ? [g.size[1], g.size[0]] : g.size, q = this.F.rect(u - hu, v - hv, u + hu, v + hv);
      const wide = inset(q, -air);
      if (F.taken.some((t) => overlaps(t, wide)) || hard.some((t) => overlaps(t, q))) return false;
      const rim = inset(q, -0.5);
      if (![[rim.x0, rim.z0], [rim.x1, rim.z0], [rim.x0, rim.z1], [rim.x1, rim.z1], [x, z]].every(([a, c]) => inPoly(r.poly, a, c))) return false;
      if (F.npcs.some((p) => inRect(q, p.x, p.z, 0.5))) return false;
      const [fu, fv] = DV[f];
      const its = g.parts.map((p) => this.F.item({ b: p.b, u: u + fu * p.z + fv * p.x, v: v + fv * p.z - fu * p.x, f: turn(f + p.f), y: p.y, t: p.t ?? 0 }));
      const solid = its.filter((i) => i.solid).map(itemRect);
      if (!ways) { ways = new Ways(F.plan, r, this.ways); ways.stand(F.items.filter((i) => i.solid).map(itemRect)); }
      if (!ways.allows(solid)) return false;
      ways.stand(solid);
      for (const it of its) { F.items.push(it); if (it.solid || it.seat) F.taken.push(itemRect(it)); }
      return true;
    };
    for (let z = b.z0 + 1; z < b.z1 - 1 && n < max; z += step) for (let x = b.x0 + 1; x < b.x1 - 1 && n < max; x += step) {
      if (!inPoly(r.poly, x, z) || edgeDist(r.poly, x, z) < 1.2) continue;
      if (cell(n).some((g) => tryAt(g, x, z))) n++;
    }
    return n;
  }
  backed(g: Group, sides: Dir[] = this.walls, at = 0.5, gap = 0.05, air = 0.3): boolean {
    const [hu, hv] = g.size;
    for (const s of sides) {
      const L = this.frame.len(s), lo = hu + 0.1, hi = L - lo;
      if (hi < lo) continue;
      const aim = clamp(L * at, lo, hi);
      for (let k = 0; k <= L; k += 0.4) for (const t of k ? [aim + k, aim - k] : [aim]) {
        if (t < lo || t > hi) continue;
        const [u, v] = this.frame.wallUV(s, t, hv + gap);
        if (this.F.set(g, u, v, s, air)) return true;
      }
    }
    return false;
  }
  wallDesk(sides: Dir[] = this.walls, at = 0.5, b?: Bit) {
    const d = b ?? this.u('desk'), ch = this.u('office_chair'), g = new Group();
    const span = d.d + 0.6, z0 = -span / 2 + d.d / 2;
    g.add(d, 0, z0, 0).add(ch, 0, z0 + d.d / 2 + 0.3, 2);
    if (!b) g.add(this.u('computer'), 0, z0, 0, { opt: true, y: this.u('desk').top });
    if (this.backed(g, sides, at, 0.03, 0.15)) return true;
    const small = this.m('station'), p = this.lean(small, sides, at, { use: 0.5 }) ?? this.lean(small, sides, at, { use: 0.3, any: true });
    if (!p) return false;
    this.perch(p, this.m('guest'), p.b.d / 2 + 0.28);
    return true;
  }
  perch(p: Put, b: Bit, k: number, across = 0) {
    const [u, v] = this.F.off(p, k, across), it = this.F.item({ b, u, v, f: turn(p.f + 2), t: 0 }), q = itemRect(it);
    if (!this.frame.fits(it) || this.items.some((i) => (i.solid || i.seat) && overlaps(itemRect(i), inset(q, 0.12)))) return;
    this.items.push(it); this.frame.taken.push(q);
  }
  nook(seat: Bit) {
    const p = this.lean(this.m('twoTop'), this.walls, 0.5, { use: 0.6, gap: 0.55 }) ?? this.lean(this.m('twoTop'), this.walls, 0.5, { use: 0.5 });
    if (!p) return false;
    for (const s of [-1, 1]) {
      const [u, v] = this.F.off(p, 0, s * (p.b.w / 2 + 0.28)), it = this.F.item({ b: seat, u, v, f: turn(p.f + (s > 0 ? 3 : 1)), t: 0 });
      if (this.frame.fits(it) && !this.items.some((i) => i.solid && overlaps(itemRect(i), inset(itemRect(it), 0.12)))) { this.items.push(it); this.frame.taken.push(itemRect(it)); }
    }
    this.perch(p, seat, p.b.d / 2 + 0.28);
    return true;
  }
  lean(b: Bit | null, sides: Dir[] = this.walls, at = 0.5, o: { use?: number; any?: boolean; gap?: number } = {}) { return this.F.lean(b, sides, at, o); }
  row(b: Bit, n: number, sides: Dir[] = this.walls, gap = 0.05, use?: number) {
    let got = 0;
    const order = sides.slice().sort((p, q) => this.F.spare(b, q) - this.F.spare(b, p));
    for (const s of order) { if (got >= n) break; got += this.F.line(s, () => b, n - got, { gap, use }); }
    return got;
  }
  beside(p: Put, b: Bit, gap = 0.08): Put | null {
    const t = p.f % 2 ? p.v : p.u, back = this.F.depth(p) - p.b.d / 2;
    for (const s of [1, -1]) {
      const q = t + s * (p.b.w / 2 + gap + b.w / 2);
      if (q - b.w / 2 < 0 || q + b.w / 2 > this.frame.len(p.f)) continue;
      const got = this.F.put(this.F.wall(b, p.f, q, Math.max(0, back)));
      if (got) return got;
    }
    return null;
  }
  on(p: Put | null, b: Bit | null, y: number, across = 0) {
    if (!p || !b) return;
    const [u, v] = this.F.off(p, 0, across);
    this.frame.items.push(this.F.item({ b, u, v, f: p.f, y, t: 0 }));
  }
  shield(c: Put) { this.shielded.push(c.it); }
  private shielded: Item[] = [];
  middle(c: Put): XZ { const [u, v] = this.F.off(c, 0, ((c.run ?? c.b.w) - c.b.w) / 2); return this.frame.at(u, v); }
  reserve(u0: number, v0: number, u1: number, v1: number) { this.frame.taken.push(this.F.rect(u0, v0, u1, v1)); }

  hang(what: Model | number, sides: Dir[] = this.walls, at = 0.5, y?: number): boolean {
    const p = typeof what === 'number' ? this.stock.art(what + this.frame.tint) : this.stock.named(what), b = bitOf(p, this.r);
    const plan = this.frame.plan;
    for (const s of sides) {
      const L = this.frame.len(s);
      for (const df of [0, 0.15, -0.15, 0.3, -0.3, 0.4, -0.4]) {
        const [x, z] = this.frame.at(...this.frame.wallUV(s, L * clamp(at + df, 0.08, 0.92), 0));
        const w = this.r.walls.find((q) => q.len > b.w + 0.5 && segDist(x, z, q.a, q.b).d < 0.7);
        if (!w) continue;
        const t = clamp(segDist(x, z, w.a, w.b).t * w.len, b.w / 2 + 0.25, w.len - b.w / 2 - 0.25);
        if (w.cuts.some((c) => c.t0 < t + b.w / 2 + 0.25 && c.t1 > t - b.w / 2 - 0.25)) continue;
        const sg = w.left === this.r.i ? 1 : -1, nx = -w.dz * sg, nz = w.dx * sg, off = (w.left < 0 || w.right < 0 ? 0 : HALF) + b.d / 2 + 0.01;
        const it = b.make();
        it.x = w.a[0] + w.dx * t + nx * off; it.z = w.a[1] + w.dz * t + nz * off; it.yaw = yawFromDir(nx, nz);
        if (y !== undefined) it.y = Math.min(y, this.r.h - it.h - 0.1);
        it.solid = false;
        if (plan.links.some((l) => Math.hypot(l.at[0] - it.x, l.at[1] - it.z) < 2)) continue;
        if (this.shielded.some((i) => Math.hypot(i.x - it.x, i.z - it.z) < 2.2 + i.w / 2 + b.w / 2)) continue;
        const q = inset(itemRect(it), -0.25);
        if (this.items.some((i) => i.y + i.h > it.y - 0.05 && i.y < it.y + it.h && i.h > 0.1 && overlaps(itemRect(i), q))) continue;
        if (!inRect(this.r.box, it.x, it.z, 0.1)) continue;
        this.items.push(it);
        return true;
      }
    }
    return false;
  }
  decor(arts = 1, plants = 1) {
    for (let i = 0; i < plants; i++) if (!this.lean(this.u('plant'), i % 2 ? [this.near, this.far, 0, 2] : [this.far, 0, this.near, 2], i % 2 ? 0.95 : 0.05, { use: 0.3 })) break;
    for (let i = 0; i < arts; i++) this.hang(i, [...this.walls.slice(i % 3), ...this.walls.slice(0, i % 3)], 0.5);
  }
  sit(n: number, only?: RegExp) {
    const seats = this.items.filter((i) => i.seat && (i.w < 1.2 || i.src === 'waiting_chairs') && (!only || only.test(i.kind)) && !this.frame.plan.exits.some((e) => { const p = e.land ?? e.spot; return Math.hypot(p[0] - i.x, p[1] - i.z) < 2.6; }) && !this.npcs.some((q) => Math.hypot(q.x - i.x, q.z - i.z) < 1.2));
    for (let i = 0; i < n && seats.length; i++) {
      const [s] = seats.splice(Math.floor(this.rand() * seats.length), 1);
      this.npcs.push({ x: s.x, z: s.z, yaw: s.yaw, role: 'sit', room: this.r.i });
      for (let k = seats.length - 1; k >= 0; k--) if (Math.hypot(seats[k].x - s.x, seats[k].z - s.z) < 1.3) seats.splice(k, 1);
    }
  }
  stand(c: Put, k: number, across = 0, role: Npc['role'] = 'guest') { return this.frame.npc(...this.F.off(c, c.b.d / 2 + k, across), turn(c.f + 2), role); }
  has(re: RegExp) { return this.items.some((i) => re.test(i.kind)); }
  get seated() { return this.items.some((i) => i.seat); }
}
