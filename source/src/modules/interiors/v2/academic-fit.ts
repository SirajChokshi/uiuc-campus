import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG, knownKind, type ItemDef } from '../catalog.ts';
import { anchors, inward, itemRect, resolve, stairRect, type Item, type Npc } from '../furnish.ts';
import { Grid, clamp, inset, maxRect, overlaps, rArea, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { HALF, type Door, type PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';

export type Dir = 0 | 1 | 2 | 3;
export const DV: XZ[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
export const turn = (f: number) => (((f % 4) + 4) % 4) as Dir;
export const SIDES: Dir[] = [0, 1, 2, 3];

export interface Bit { kind: string; src: string; w: number; h: number; d: number; y: number; solid: boolean; seat?: boolean; hang?: boolean; model?: string; parts?: ItemDef['parts'];   top: number }
export interface Part { b: Bit; x: number; z: number; f: Dir; y?: number; opt?: boolean; t?: number }
export type Set = Part[];

export const part = (b: Bit, x = 0, z = 0, f: Dir = 0, o: Partial<Part> = {}): Part => ({ b, x, z, f, ...o });
export const sized = (b: Bit, w = b.w, h = b.h, d = b.d): Bit => ({ ...b, w, h, d, top: b.top * (h / b.h), parts: undefined });
export const scaled = (b: Bit, k: number, ky = k): Bit => sized(b, b.w * k, b.h * ky, b.d * k);

export function extent(s: Set): Rect {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of s) {
    if (p.y !== undefined || p.b.h < 0.1) continue;
    const hw = (p.f % 2 ? p.b.d : p.b.w) / 2, hd = (p.f % 2 ? p.b.w : p.b.d) / 2;
    x0 = Math.min(x0, p.x - hw); x1 = Math.max(x1, p.x + hw); z0 = Math.min(z0, p.z - hd); z1 = Math.max(z1, p.z + hd);
  }
  return x0 > x1 ? { x0: 0, x1: 0, z0: 0, z1: 0 } : { x0, x1, z0, z1 };
}

const NAMED: Record<string, [string, string]> = {
  workstation: ['acad_computer_workstation', 'desk'], tablet: ['acad_chair_tablet_arm', 'chair'],
  round: ['home_dining_table_round', 'cafe_table'], small_table: ['acad_table_group_study', 'table'], row_table: ['util_folding_table', 'table'],
  small_desk: ['home_desk', 'desk'], teacher: ['acad_instructor_desk', 'instructor'], carrel: ['acad_study_carrel', 'desk'],
  lab_sink: ['acad_sink_cabinet', 'sink'], steel_table: ['com_prep_table', 'prep_table'],
  microscope: ['acad_lab_microscope', ''], glassware: ['acad_lab_glassware', ''], scope: ['acad_lab_oscilloscope', ''],
  freezer: ['com_chest_freezer', 'fridge'], tools: ['util_tool_cabinet', 'cabinet'], printer3d: ['util_3d_printer', ''],
  drafting: ['util_drafting_table', 'desk'], flat_file: ['util_flat_file', 'cabinet'],
  crib: ['home_crib', ''], toys: ['util_toy_shelf', 'bookshelf'], cubbies: ['util_cubbies', 'cabinet'], low_books: ['home_dorm_shelf', 'bookshelf'],
  bean_bag: ['home_bean_bag', 'armchair'], rocker: ['home_rocking_chair', 'armchair'], kid_chair: ['com_chair_shell', 'chair'],
  kitchenette: ['util_kitchenette', 'kitchen_counter'], lunch_table: ['com_table_communal', 'table'], loveseat: ['home_loveseat', 'sofa'],
  laptop: ['hd_clutter_study_laptop', ''], papers: ['hd_clutter_office_paperwork', ''],
  cage: ['util_animal_cage', 'shelf'], rig: ['util_test_rig', ''],
};

const stands = (i: Item) => (i.solid || !!i.seat) && i.y < 0.5;
const around = (x: number, z: number, r: number): Rect => ({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
const gapOf = (a: Rect, b: Rect) => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.z0 - b.z1, b.z0 - a.z1, 0));

interface Stood { box: Rect;   pad: number }
const floorArea = new WeakMap<object, number>();

export class Fit {
  f: Floor; r: PRoom; R: () => number; tint: number;
  box: Rect; rot: Dir; W = 0; D = 0; yaws: number[] = [];
  door: Door | undefined;
  items: Item[] = []; npcs: Npc[] = [];
  stood: Stood[] = []; keep: Rect[] = []; hung: { box: Rect; y0: number; y1: number }[] = [];
  budget: number;
  share: number;
  wants: string[];
  pad = 0;
  private memo = new Map<string, Bit | null>();
  private via = new Map<string, string>();
  private i0: number; private j0: number; private gw: number; private gh: number;
  private shut: Uint8Array; private seen: Int32Array; private queue: Int32Array; private tag = 0;
  private ends: number[] = []; private open = 0; private rim?: Int32Array;

  constructor(f: Floor, r: PRoom) {
    this.f = f; this.r = r;
    this.R = makeRng(11, `academic:${f.b.id}:${f.plan.floor.level}:${r.src.id}`);
    this.tint = Math.floor(this.R() * 97);
    this.box = inset(r.inner, HALF + 0.04);
    const doors = r.doors.filter((d) => d.kind !== 'window');
    const hall = (d: Door) => /corridor|lobby|concourse|hall/.test(f.plan.rooms[d.a === r.i ? d.b : d.a]?.kind ?? '');
    this.door = doors.find(hall) ?? doors.find((d) => d.kind === 'exit') ?? doors[0];
    this.rot = this.doorRot();
    this.face(this.rot);
    let all = floorArea.get(f.plan);
    if (all === undefined) floorArea.set(f.plan, (all = f.plan.rooms.reduce((t, q) => t + q.area, 0)));
    this.share = clamp(7000 / Math.max(all, 1), 0.6, 1) * (0.5 + (f.opts.density ?? 1) / 2);
    this.budget = Math.round(clamp(r.area * 1.3, 24, 300) * this.share);
    this.wants = (Array.isArray(r.src.furnishings) ? r.src.furnishings : []).map((q) => String(q?.item ?? '').toLowerCase()).filter(Boolean);
    for (const w of f.opts.local?.(r) ?? []) { const k = knownKind(w); if (k) this.via.set(k, w); }
    for (const w of this.wants) { const k = knownKind(w); if (k && k !== w && !this.via.has(k) && f.opts.knows?.(w, r)) this.via.set(k, w); }

    const P = f.plan, g = P.grid;
    this.i0 = g.ci(r.box.x0) - 1; this.j0 = g.cj(r.box.z0) - 1;
    this.gw = g.ci(r.box.x1) - this.i0 + 2; this.gh = g.cj(r.box.z1) - this.j0 + 2;
    const n = this.gw * this.gh;
    this.shut = new Uint8Array(n).fill(1); this.seen = new Int32Array(n); this.queue = new Int32Array(n);
    for (let j = 0; j < this.gh; j++) for (let i = 0; i < this.gw; i++) {
      const gi = this.i0 + i, gj = this.j0 + j;
      if (gi < 0 || gj < 0 || gi >= g.w || gj >= g.h) continue;
      const k = gj * g.w + gi, q = j * this.gw + i;
      if (P.cellRoom[k] !== r.i) continue;
      if (P.reach[k]) { this.shut[q] = 0; this.open++; }
    }
    const depth = r.area < 20 ? 1.15 : r.area < 60 ? 1.4 : 1.6;
    for (const d of doors) {
      const nn = inward(d, r.i), wide = d.kind === 'open' && d.w > 3.2, hw = wide ? d.w / 2 : Math.min(d.w, 2.6) / 2 + 0.05;
      const len = (d.gap || 0) + (wide ? 1.0 : depth), at = (s: number, o: number): XZ => [d.at[0] + nn[0] * s - nn[1] * o, d.at[1] + nn[1] * s + nn[0] * o];
      this.keep.push(rectOf([at(-0.2, -hw), at(len, hw), at(-0.2, hw), at(len, -hw)]));
    }
    for (const e of P.exits) {
      if (e.land && P.roomAt(e.land[0], e.land[1]) === r.i) this.keep.push(around(e.land[0], e.land[1], 1.5));
      if (e.door.a === r.i) this.keep.push(around(e.spot[0], e.spot[1], 0.9), around(e.spot[0] + e.door.n[0] * 1.5, e.spot[1] + e.door.n[1] * 1.5, 0.8));
    }
    for (const s of f.stairs) if (s.link.room === r.i) this.keep.push(stairRect(s, 0.8));
    for (const p of anchors(P, r, f.keep)) {
      this.keep.push(around(p[0], p[1], 0.55));
      const q = this.cell(p[0], p[1]);
      if (q >= 0 && !this.shut[q] && !this.ends.includes(q)) this.ends.push(q);
    }
    if (!this.ends.length) { const q = this.shut.indexOf(0); if (q >= 0) this.ends.push(q); }
    if (this.ends.length) this.open = this.flood();
  }

  doorRot(): Dir {
    if (!this.door) return rw(this.box) > rd(this.box) ? 1 : 0;
    const n = inward(this.door, this.r.i);
    return Math.abs(n[0]) > Math.abs(n[1]) ? (n[0] < 0 ? 1 : 3) : n[1] < 0 ? 0 : 2;
  }
  face(rot: Dir) {
    this.rot = rot;
    this.W = rot % 2 ? rd(this.box) : rw(this.box); this.D = rot % 2 ? rw(this.box) : rd(this.box);
    const a = this.at(0, 0);
    this.yaws = DV.map(([u, v]) => { const b = this.at(u, v); return yawFromDir(b[0] - a[0], b[1] - a[1]); });
  }
  within(box: Rect, rot?: Dir) { this.box = inset(box, HALF + 0.04); this.face(rot ?? this.doorRot()); }
  at(u: number, v: number): XZ {
    const b = this.box;
    return this.rot === 0 ? [b.x0 + u, b.z0 + v] : this.rot === 1 ? [b.x0 + v, b.z1 - u] : this.rot === 2 ? [b.x1 - u, b.z1 - v] : [b.x1 - v, b.z0 + u];
  }
  back(p: XZ): XZ {
    const b = this.box;
    return this.rot === 0 ? [p[0] - b.x0, p[1] - b.z0] : this.rot === 1 ? [b.z1 - p[1], p[0] - b.x0] : this.rot === 2 ? [b.x1 - p[0], b.z1 - p[1]] : [p[1] - b.z0, b.x1 - p[0]];
  }
  get area() { return this.W * this.D; }
  annexes(least = 14): Rect[] {
    const r = this.r;
    if (r.area - rArea(r.inner) < least) return [];
    const cell = Math.max(0.4, Math.sqrt(rArea(r.box) / 6000)), g = new Grid(r.box, cell, 0), m = new Uint8Array(g.n), out: Rect[] = [];
    g.fill(r.poly, (k) => (m[k] = 1));
    g.forRect(r.inner, (k) => (m[k] = 0));
    for (let i = 0; i < 4; i++) {
      const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
      if (!q) break;
      const box = { x0: g.x0 + q[0] * cell, z0: g.z0 + q[1] * cell, x1: g.x0 + q[2] * cell, z1: g.z0 + q[3] * cell };
      if (rArea(box) < least) break;
      for (let j = q[1]; j < q[3]; j++) m.fill(0, j * g.w + q[0], j * g.w + q[2]);
      if (Math.min(rw(box), rd(box)) >= 2.6) out.push(box);
    }
    return out;
  }

   
  bit(k: string, vary = 0): Bit {
    const key = vary ? `${k}#${vary % 4}` : k;
    let b = this.memo.get(key);
    if (!b) {
      const via = this.via.get(k);
      let got = resolve(via ?? k, this.f.opts, this.r, k, vary);
      const base = CATALOG[k];
      if (got.model && base && (got.def.size[0] > base.size[0] * 1.7 || got.def.size[2] > base.size[2] * 1.8 + 0.1)) got = resolve(k, {}, this.r, k);
      this.memo.set(key, (b = this.make(got.kind, got.src, got.def, got.model)));
    }
    return b;
  }
  named(k: string): Bit | null {
    const key = `@${k}`;
    if (this.memo.has(key)) return this.memo.get(key)!;
    const [id, kind] = NAMED[k], m = this.f.exact(`furn_${id}`, kind || 'custom');
    let b: Bit | null = null;
    if (m) b = this.make(kind || 'custom', `furn_${id}`, m.def, m.key);
    else if (kind) b = this.bit(kind);
    this.memo.set(key, b);
    return b;
  }
  local(w: string, kind: string): Bit | null {
    if (!this.f.opts.local?.(this.r).includes(w)) return null;
    const m = this.f.opts.modelOf?.('custom', w, this.r, 0);
    return m ? this.make(kind, w, m.def, m.key) : null;
  }
  drawn(what: string, w: number, h: number, d: number, y = 0, solid = false): Bit { return { kind: 'custom', src: `academic:${what}`, w, h, d, y, solid, top: h }; }
  pick(k: string): Bit { const b = this.named(k)!; return k === 'small_table' ? sized(b, 1.3, b.h, 0.85) : b; }
  private make(kind: string, src: string, def: ItemDef, model?: string): Bit {
    const [w, h, d] = def.size, base = CATALOG[kind], y = def.y ?? 0, seat = def.seat ?? base?.seat;
    const ghost = def.ghost || (seat && base?.ghost) || h < 0.1;
    const top = h > 1.05 && /lab_bench|workbench|prep_table/.test(kind) ? 0.91 : h > 1.05 ? 0.76 : h;
    return { kind, src, w, h, d, y, solid: !ghost && h > 0.3 && y < 1 && !def.hang, seat, hang: def.hang, model, parts: def.parts, top };
  }

  private cell(x: number, z: number) {
    const g = this.f.plan.grid, i = g.ci(x) - this.i0, j = g.cj(z) - this.j0;
    return i < 0 || j < 0 || i >= this.gw || j >= this.gh ? -1 : j * this.gw + i;
  }
  private each(q: Rect, fn: (k: number) => void) {
    const g = this.f.plan.grid;
    const i0 = Math.max(0, g.ci(q.x0) - this.i0), i1 = Math.min(this.gw - 1, g.ci(q.x1) - this.i0), j0 = Math.max(0, g.cj(q.z0) - this.j0), j1 = Math.min(this.gh - 1, g.cj(q.z1) - this.j0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * this.gw + i);
  }
  private flood() {
    const { seen, queue, shut, gw } = this, tag = ++this.tag;
    let n = 0;
    seen[this.ends[0]] = tag; queue[n++] = this.ends[0];
    for (let h = 0; h < n; h++) {
      const k = queue[h];
      for (let s = 0; s < 4; s++) {
        const m = s === 0 ? k + 1 : s === 1 ? k - 1 : s === 2 ? k + gw : k - gw;
        if (shut[m] === 0 && seen[m] !== tag) { seen[m] = tag; queue[n++] = m; }
      }
    }
    return n;
  }
  private bypass(boxes: Rect[], took: number[]) {
    const { seen, queue, shut, gw, gh } = this, tag = ++this.tag;
    let i0 = gw, i1 = 0, j0 = gh, j1 = 0, first = -1, rim = 0;
    const g = this.f.plan.grid;
    for (const b of boxes) {
      i0 = Math.min(i0, g.ci(b.x0 - 0.3) - this.i0); i1 = Math.max(i1, g.ci(b.x1 + 0.3) - this.i0);
      j0 = Math.min(j0, g.cj(b.z0 - 0.3) - this.j0); j1 = Math.max(j1, g.cj(b.z1 + 0.3) - this.j0);
    }
    const edge = (this.rim ??= new Int32Array(shut.length));
    for (const k of took) for (let s = 0; s < 4; s++) {
      const m = s === 0 ? k + 1 : s === 1 ? k - 1 : s === 2 ? k + gw : k - gw;
      if (shut[m] === 0 && edge[m] !== tag) { edge[m] = tag; rim++; first = m; }
    }
    if (rim < 2) return true;
    const R = 8;
    i0 = Math.max(0, i0 - R); i1 = Math.min(gw - 1, i1 + R); j0 = Math.max(0, j0 - R); j1 = Math.min(gh - 1, j1 + R);
    let n = 0, found = 1;
    seen[first] = tag; queue[n++] = first;
    for (let h = 0; h < n && found < rim; h++) {
      const k = queue[h], i = k % gw, j = (k - i) / gw;
      for (let s = 0; s < 4; s++) {
        if (s === 0 ? i >= i1 : s === 1 ? i <= i0 : s === 2 ? j >= j1 : j <= j0) continue;
        const m = s === 0 ? k + 1 : s === 1 ? k - 1 : s === 2 ? k + gw : k - gw;
        if (shut[m] === 0 && seen[m] !== tag) { seen[m] = tag; queue[n++] = m; if (edge[m] === tag) found++; }
      }
    }
    return found === rim;
  }
  private block(boxes: Rect[]) {
    if (!boxes.length || !this.ends.length) return true;
    const took: number[] = [];
    for (const b of boxes) this.each(inset(b, -0.3), (k) => { if (!this.shut[k]) { this.shut[k] = 1; took.push(k); } });
    if (!took.length) return true;
    const undo = () => { for (const k of took) this.shut[k] = 0; return false; };
    if (this.ends.some((k) => this.shut[k])) return undo();
    if (this.bypass(boxes, took)) { this.open -= took.length; return true; }
    const got = this.flood(), c = this.f.plan.grid.cell, lost = (this.open - took.length - got) * c * c;
    if (this.ends.some((k) => this.seen[k] !== this.tag) || lost > 2.2) return undo();
    this.open = got;
    return true;
  }

  private item(p: Part, u: number, v: number, f: Dir): Item {
    const [fu, fv] = DV[f], [x, z] = this.at(u + fu * p.z + fv * p.x, v + fv * p.z - fu * p.x), b = p.b;
    const h = Math.min(b.h, this.r.h - 0.02), y = p.y ?? (b.hang ? this.r.h - h : Math.min(b.y, Math.max(0, this.r.h - h - 0.05)));
    return { kind: b.kind, src: b.src, x, z, y, yaw: this.yaws[turn(f + p.f)], w: b.w, h, d: b.d, solid: b.solid && y < 1, tint: p.t ?? this.tint, room: this.r.i, seat: b.seat, model: b.model, parts: b.parts };
  }
  private holds(q: Rect) {
    const b = this.box;
    if (q.x0 >= b.x0 - 0.02 && q.x1 <= b.x1 + 0.02 && q.z0 >= b.z0 - 0.02 && q.z1 <= b.z1 + 0.02) return true;
    return false;
  }
  private clear(it: Item, q: Rect) {
    if (!this.holds(q)) return false;
    const soft = it.solid ? q : inset(q, 0.08);
    return !this.keep.some((k) => overlaps(k, soft)) && !this.npcs.some((n) => overlaps(q, around(n.x, n.z, 0.35)));
  }

  put(s: Set, u: number, v: number, f: Dir = 0, gap = 0.05): Item[] | null {
    if (!s.length || this.items.length >= this.budget) return null;
    const out: Item[] = [], boxes: Rect[] = [], solid: Rect[] = [];
    let box: Rect | null = null;
    for (const p of s) {
      const it = this.item(p, u, v, f);
      if (p.y !== undefined || it.h < 0.1 || it.y > 0.5) { out.push(it); continue; }
      const q = itemRect(it);
      if (!this.clear(it, q)) { if (p.opt) continue; return null; }
      out.push(it); boxes.push(q);
      if (it.solid) solid.push(q);
      box = box ? { x0: Math.min(box.x0, q.x0), x1: Math.max(box.x1, q.x1), z0: Math.min(box.z0, q.z0), z1: Math.max(box.z1, q.z1) } : q;
    }
    if (!box) return null;
    const B = box;
    if (this.stood.some((o) => overlaps(o.box, B) || gapOf(o.box, B) < Math.max(gap, o.pad, this.pad))) return null;
    if (!this.block(solid)) return null;
    this.stood.push({ box: B, pad: this.pad });
    this.items.push(...out);
    return out;
  }
  best(tries: (() => void)[], score: () => number) {
    const save = () => ({ items: this.items.length, stood: this.stood.length, shut: this.shut.slice(), open: this.open });
    const load = (q: ReturnType<typeof save>) => { this.items.length = q.items; this.stood.length = q.stood; this.shut.set(q.shut); this.open = q.open; };
    const start = save();
    let top = -Infinity, keep: { items: Item[]; stood: Stood[]; at: ReturnType<typeof save> } | null = null;
    for (const t of tries) {
      load(start); t();
      const sc = score();
      if (sc > top) { top = sc; keep = { items: this.items.slice(start.items), stood: this.stood.slice(start.stood), at: save() }; }
    }
    load(start);
    if (keep) { this.items.push(...keep.items); this.stood.push(...keep.stood); this.shut.set(keep.at.shut); this.open = keep.at.open; }
  }
  adopt(items: Item[]) {
    for (const it of items) {
      this.items.push(it);
      const q = itemRect(it);
      if (stands(it)) {
        this.stood.push({ box: q, pad: 0 });
        if (it.solid) this.each(inset(q, -0.3), (k) => { if (!this.ends.includes(k)) this.shut[k] = 1; });
      } else if (it.y > 0.5 && it.d < 0.3) this.hung.push({ box: inset(q, -0.1), y0: it.y, y1: it.y + it.h });
    }
    if (this.ends.length) this.open = this.flood();
  }

  near(s: Set, u: number, v: number, fs: Dir[] = [0], gap = 0.6, reach = 99, step = 0.4): Item[] | null {
    const spots: [number, number, number][] = [];
    const R = Math.min(reach, Math.hypot(this.W, this.D)), st = Math.max(step, R / 14);
    for (let a = -R; a <= R + 1e-6; a += st) for (let c = -R; c <= R + 1e-6; c += st) {
      const x = u + a, y = v + c, d = Math.hypot(a, c);
      if (d <= R && x > 0.2 && y > 0.2 && x < this.W - 0.2 && y < this.D - 0.2) spots.push([x, y, d]);
    }
    spots.sort((p, q) => p[2] - q[2]);
    spots.unshift([u, v, 0]);
    for (const [x, y] of spots) for (const f of fs) { const got = this.put(s, x, y, f, gap); if (got) return got; }
    return null;
  }

  grid(u0: number, v0: number, u1: number, v1: number, gu: number, gv: number, make: (i: number, j: number) => Set | null, o: { f?: Dir; most?: number; gap?: number; front?: boolean; nudge?: boolean } = {}): number {
    const f = o.f ?? 0, first = make(0, 0);
    if (!first) return 0;
    const e = extent(first), ew = f % 2 ? rd(e) : rw(e), ed = f % 2 ? rw(e) : rd(e);
    const nu = Math.floor((u1 - u0 + gu + 0.01) / (ew + gu)), nv = Math.floor((v1 - v0 + gv + 0.01) / (ed + gv));
    if (nu < 1 || nv < 1) return 0;
    const su = (u1 - u0) - (nu * ew + (nu - 1) * gu), sv = (v1 - v0) - (nv * ed + (nv - 1) * gv);
    const [fu, fv] = DV[f], cx = (e.x0 + e.x1) / 2, cz = (e.z0 + e.z1) / 2, ou = fu * cz + fv * cx, ov = fv * cz - fu * cx;
    const most = o.most ?? 999, gap = o.gap ?? Math.min(gu, gv, 0.5) * 0.8;
    const spreadU = nu > 1 ? Math.min(su / (nu - 1), 0.8) : 0, spreadV = nv > 1 && !o.front ? Math.min(sv / (nv - 1), 0.8) : 0;
    const pu = ew + gu + spreadU, pv = ed + gv + spreadV;
    const a0 = u0 + (su - spreadU * (nu - 1)) / 2 + ew / 2, b0 = v0 + (o.front ? 0 : (sv - spreadV * (nv - 1)) / 2) + ed / 2;
    let n = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu && n < most; i++) {
      const s = make(i, j);
      if (!s) continue;
      const u = a0 + i * pu - ou, v = b0 + j * pv - ov;
      if (this.put(s, u, v, f, gap)) { n++; continue; }
      if (o.nudge === false) continue;
      for (const [du, dv] of NUDGE) {
        const x = u + du * Math.min(1.2, pu / 2), y = v + dv * Math.min(1.2, pv / 2);
        if (x + ou - ew / 2 < u0 - 0.3 || x + ou + ew / 2 > u1 + 0.3 || y + ov - ed / 2 < v0 - 0.3 || y + ov + ed / 2 > v1 + 0.3) continue;
        if (this.put(s, x, y, f, gap)) { n++; break; }
      }
    }
    return n;
  }

  len(s: Dir) { return s % 2 ? this.D : this.W; }
  wallUV(s: Dir, t: number, out: number): XZ { return s === 0 ? [t, out] : s === 2 ? [t, this.D - out] : s === 1 ? [out, t] : [this.W - out, t]; }
  private wallAt(s: Dir, t: number, y0: number, y1: number) {
    const p = this.at(...this.wallUV(s, t, 0));
    let best = -1;
    for (const w of this.r.walls) {
      const q = segDist(p[0], p[1], w.a, w.b);
      if (q.d > 0.75 || (best >= 0 && q.d > best + 0.2)) continue;
      const m = q.t * w.len;
      if (w.cuts.some((c) => m > c.t0 - 0.15 && m < c.t1 + 0.15 && c.y0 < y1 && c.y1 > y0)) return -1;
      best = q.d - (w.left < 0 || w.right < 0 ? 0 : HALF);
    }
    return best;
  }
  walled(s: Dir, t: number, w: number, y0 = 0, y1 = 2.2) {
    if (t - w / 2 < -0.01 || t + w / 2 > this.len(s) + 0.01) return false;
    return this.wallAt(s, t, y0, y1) !== -1 && this.wallAt(s, t - w * 0.45, y0, y1) !== -1 && this.wallAt(s, t + w * 0.45, y0, y1) !== -1;
  }
  blank(s: Dir) { let n = 0; const L = this.len(s); for (let i = 0; i < 8; i++) if (this.wallAt(s, ((i + 0.5) / 8) * L, 0.5, 2) !== -1) n++; return n / 8; }

  onWall(set: Set, s: Dir, t: number, off = 0.01, gap = 0.04) {
    const e = extent(set), [u, v] = this.wallUV(s, t, off - e.z0);
    const [fu, fv] = DV[s], cx = (e.x0 + e.x1) / 2;
    return this.put(set, u - fv * cx, v + fu * cx, s, gap);
  }
  wall(set: Set | Bit | null, sides: Dir[] = [1, 3, 0, 2], frac = 0.5, o: { off?: number; gap?: number; under?: boolean } = {}): { s: Dir; t: number; items: Item[] } | null {
    if (!set) return null;
    const S = Array.isArray(set) ? set : [part(set)], e = extent(S), w = rw(e), h = Math.max(...S.filter((p) => p.y === undefined).map((p) => p.b.h));
    const y1 = o.under ? 0.5 : Math.min(h, 2.2);
    for (const s of sides) {
      const L = this.len(s);
      if (L < w + 0.04) continue;
      const c = clamp(L * frac, w / 2 + 0.02, L - w / 2 - 0.02);
      for (let k = 0; k * 0.35 <= L; k++) for (const sg of k ? [1, -1] : [1]) {
        const t = c + sg * k * 0.35;
        if (t - w / 2 < 0 || t + w / 2 > L || !this.walled(s, t, w, 0.3, Math.max(0.6, y1))) continue;
        const items = this.onWall(S, s, t, o.off ?? 0.01, o.gap ?? 0.04);
        if (items) return { s, t, items };
      }
    }
    return null;
  }
  run(set: Set | Bit | null, s: Dir, most: number, o: { gap?: number; from?: number; under?: boolean } = {}) {
    if (!set || most <= 0) return 0;
    const S = Array.isArray(set) ? set : [part(set)], w = rw(extent(S)), h = o.under ? 0.6 : Math.min(2.2, Math.max(0.6, S[0].b.h));
    let n = 0;
    for (let t = (o.from ?? 0.1) + w / 2; t + w / 2 <= this.len(s) - 0.05 && n < most;) {
      if (this.walled(s, t, w, 0.3, h) && this.onWall(S, s, t, 0.01, 0.02)) { n++; t += w + (o.gap ?? 0.05); } else t += 0.4;
    }
    return n;
  }
  hang(b: Bit | null, sides: Dir[] = [0, 1, 3, 2], frac = 0.5, t0?: number): { s: Dir; t: number } | null {
    if (!b) return null;
    for (const s of sides) {
      const L = this.len(s);
      if (L < b.w + 0.2) continue;
      const c = clamp(L * frac, b.w / 2 + 0.1, L - b.w / 2 - 0.1);
      for (let k = 0; k * 0.4 <= L; k++) for (const sg of k ? [1, -1] : [1]) {
        const t = c + sg * k * 0.4;
        if (t - b.w / 2 < 0.05 || t + b.w / 2 > L - 0.05 || !this.walled(s, t, b.w, b.y, b.y + b.h)) continue;
        const back = this.wallAt(s, t, b.y, b.y + b.h), [u, v] = this.wallUV(s, t, b.d / 2 + 0.01 - back);
        const it = this.item(part(b, 0, 0, 0, { t: t0 }), u, v, s), q = inset(itemRect(it), -0.12);
        if (this.hung.some((h) => overlaps(h.box, q) && h.y0 < it.y + it.h && it.y < h.y1)) continue;
        const front = inset(q, -0.25);
        if (this.items.some((i) => i.y < 0.1 && i.h > it.y + 0.25 && i.h > 1 && overlaps(itemRect(i), front))) continue;
        this.items.push(it); this.hung.push({ box: q, y0: it.y, y1: it.y + it.h });
        return { s, t };
      }
    }
    return null;
  }
  board(k: string, most: number): Bit { const b = this.bit(k); return b.w <= most ? b : sized(b, Math.max(b.w * 0.45, Math.round(most * 5) / 5), b.h); }

  free(b: Bit | null, u: number, v: number, f: Dir = 0, t?: number) {
    if (!b) return false;
    const it = this.item(part(b, 0, 0, 0, { t }), u, v, f);
    if (!this.holds(itemRect(it))) return false;
    this.items.push(it);
    return true;
  }
  npc(u: number, v: number, f: Dir, role: Npc['role'] = 'guest') {
    const [x, z] = this.at(u, v), k = this.cell(x, z);
    if (k < 0 || this.shut[k] || this.stood.some((o) => overlaps(o.box, around(x, z, 0.35)))) return false;
    this.npcs.push({ x, z, yaw: this.yaws[f], role, room: this.r.i });
    return true;
  }
  sit(n: number) {
    const seats = this.items.filter((i) => i.seat && !i.solid);
    for (let i = 0; i < n && seats.length; i++) { const s = seats.splice(Math.floor(this.R() * seats.length), 1)[0]; this.npcs.push({ x: s.x, z: s.z, yaw: s.yaw, role: 'sit', room: this.r.i }); }
  }
  count(...kinds: string[]) { let n = 0; for (const i of this.items) if (kinds.includes(i.kind)) n++; return n; }
  get seats() { let n = 0; for (const i of this.items) if (i.seat) n++; return n; }
  laid(): Laid { return { items: this.items, npcs: this.npcs }; }
}

const NUDGE: XZ[] = [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [1, 0], [-1, 0], [0, 1], [0, -1]];

 
export function tableSet(t: Bit, c: Bit, o: { per?: number; ends?: boolean; one?: boolean; pitch?: number } = {}): Set {
  const n = o.per ?? Math.max(1, Math.round(t.w / (o.pitch ?? (c.w > 0.55 ? 0.9 : 0.75)))), off = t.d / 2 + c.d / 2 - 0.06, s: Set = [part(t)];
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * t.w;
    s.push(part(c, x, off, 2, { opt: i > 0 }));
    if (!o.one) s.push(part(c, x, -off, 0, { opt: i > 0 }));
  }
  if (o.ends) s.push(part(c, t.w / 2 + c.d / 2, 0, 3, { opt: true }), part(c, -t.w / 2 - c.d / 2, 0, 1, { opt: true }));
  return s;
}
export function roundSet(t: Bit, c: Bit, n = 4): Set {
  const off = t.d / 2 + c.d / 2 - 0.04;
  return [part(t), ...([0, 2, 1, 3] as Dir[]).slice(0, n).map((f, i) => part(c, DV[f][0] * off, DV[f][1] * off, turn(f + 2), { opt: i > 1 }))];
}
export const atop = (b: Bit | null, host: Bit, x = 0, z = 0, f: Dir = 0): Set => (b ? [part(b, x, z, f, { y: host.top })] : []);
export function deskSet(d: Bit, c: Bit, pc: Bit | null = null, x = 0, z = 0, f: Dir = 0): Set {
  const [fu, fv] = DV[f], at = (b: Bit, a: number, k: Dir, o: Partial<Part> = {}) => part(b, x + fu * a, z + fv * a, turn(f + k), o);
  return [at(d, 0, 0), ...(pc ? [at(pc, -0.05, 0, { y: d.top })] : []), at(c, d.d / 2 + c.d / 2 - 0.08, 2)];
}
