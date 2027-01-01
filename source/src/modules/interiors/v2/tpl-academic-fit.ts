import type { AssetEntry } from '../../../core/assets.ts';
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG, type ItemDef } from '../catalog.ts';
import { anchors, inward, itemRect, stairRect, type Item, type Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { Grid, clamp, inset, maxRect, overlaps, rArea, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { HALF, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';
import { leavesAt } from './doors-leaves.ts';
import { hold } from './kits-held.ts';
import { gear, isGear, type Gear } from './tpl-academic-gear.ts';
import type { Panel } from './tpl-academic-character.ts';
import { STOCK, type Kit, type Slot, type Stocked } from './tpl-academic-stock.ts';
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
export const smaller = (b: Bit, k: number, ky: number, least: number): Bit => sized(b, b.w * k, Math.min(b.h, Math.max(least, b.h * ky)), b.d * k);
export const raised = (b: Bit, y: number): Bit => ({ ...b, y });
export function extent(s: Set): Rect {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of s) {
    if (p.y !== undefined || p.b.h < 0.1) continue;
    const hw = (p.f % 2 ? p.b.d : p.b.w) / 2, hd = (p.f % 2 ? p.b.w : p.b.d) / 2;
    x0 = Math.min(x0, p.x - hw); x1 = Math.max(x1, p.x + hw); z0 = Math.min(z0, p.z - hd); z1 = Math.max(z1, p.z + hd);
  }
  return x0 > x1 ? { x0: 0, x1: 0, z0: 0, z1: 0 } : { x0, x1, z0, z1 };
}

const around = (x: number, z: number, r: number): Rect => ({ x0: x - r, x1: x + r, z0: z - r, z1: z + r });
const gapOf = (a: Rect, b: Rect) => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.z0 - b.z1, b.z0 - a.z1, 0));

interface Stood { box: Rect;   pad: number }
const floorArea = new WeakMap<object, number>();
const leafRoom = new WeakMap<Plan, Map<number, Rect[]>>();
function leavesOf(P: Plan, r: PRoom): Rect[] {
  let m = leafRoom.get(P);
  if (!m) {
    leafRoom.set(P, (m = new Map()));
    const was = P.items;
    P.items = [];
    try {
      for (const d of P.doors) for (const l of leavesAt(P, d) ?? []) {
        const q = inset(rectOf([l.a, l.b]), -0.2);
        (m.get(d.a) ?? m.set(d.a, []).get(d.a)!).push(q);
      }
    } finally { P.items = was; }
  }
  return m.get(r.i) ?? [];
}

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
  kit: Kit;
  sketches = false;
  about = '';
  dado = 0;
  feature?: XZ;
  panels: Panel[] = [];
  private behind: Rect[] = [];
  mats: Rect[] = [];
  private memo = new Map<string, Bit>();
  private i0: number; private j0: number; private gw: number; private gh: number;
  private shut: Uint8Array; private seen: Int32Array; private queue: Int32Array; private tag = 0;
  private glass: { box: Rect; sill: number }[] = [];
  private ends: number[] = []; private steps: number[][] = []; private open = 0; private rim?: Int32Array;

  constructor(f: Floor, r: PRoom, kit: Kit = {}) {
    this.f = f; this.r = r; this.kit = kit;
    this.R = makeRng(11, `academic:${f.b.id}:${f.plan.floor.level}:${r.src.id}`);
    this.tint = Math.floor(this.R() * 97);
    this.box = inset(r.inner, HALF + 0.04);
    const doors = r.doors.filter((d) => d.kind !== 'window');
    const hall = (d: Door) => /corridor|lobby|concourse|hall/.test(f.plan.rooms[d.a === r.i ? d.b : d.a]?.kind ?? '');
    this.door = doors.find(hall) ?? doors.find((d) => d.kind === 'exit') ?? doors[0];
    this.rot = this.doorRot();
    this.face(this.rot);
    let all = floorArea.get(f.plan);
    if (all === undefined) floorArea.set(f.plan, (all = f.plan.rooms.reduce((t, q) => t + (/^(lab|computer_lab|library)$/.test(q.kind) ? q.area : 0), 0)));
    this.share = clamp(1200 / Math.max(all, 1), 0.6, 1) * (0.5 + (f.opts.density ?? 1) / 2);
    this.budget = Math.round(clamp(r.area * 1.6, 30, 420) * this.share);
    this.wants = (Array.isArray(r.src.furnishings) ? r.src.furnishings : []).map((q) => String(q?.item ?? '').toLowerCase()).filter(Boolean);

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
      if (!wide && Math.min(Math.abs(nn[0]), Math.abs(nn[1])) < 0.2) {
        let run = 0.3;
        for (; run < 12; run += 0.3) { const [x, z] = at(run, 0); if (P.roomAt(x, z) !== r.i) break; }
        const lane = Math.min(r.area < 20 ? 1.5 : 2.1, run * (r.area < 20 ? 0.36 : 0.33)) + (d.gap || 0);
        if (lane > len) this.keep.push(rectOf([at(0, -0.55), at(lane, 0.55)]));
      }
    }
    this.leaves = leavesOf(P, r);
    for (const e of P.exits) {
      if (e.land && P.roomAt(e.land[0], e.land[1]) === r.i) this.keep.push(around(e.land[0], e.land[1], 1.5));
      if (e.door.a === r.i) this.keep.push(around(e.spot[0], e.spot[1], 0.9), around(e.spot[0] + e.door.n[0] * 1.5, e.spot[1] + e.door.n[1] * 1.5, 0.8));
    }
    for (const w of r.windows) {
      const c = w.wall?.cuts.find((q) => q.kind === 'window' && Math.abs(((q.t0 + q.t1) / 2) - ((w.at[0] - w.wall.a[0]) * w.wall.dx + (w.at[1] - w.wall.a[1]) * w.wall.dz)) < 0.1);
      const n = inward(w, r.i), at = (o: number, t: number): XZ => [w.at[0] + n[0] * o - n[1] * t, w.at[1] + n[1] * o + n[0] * t];
      this.glass.push({ box: rectOf([at(-0.1, -w.w / 2 + 0.15), at(0.55, w.w / 2 - 0.15)]), sill: c?.y0 ?? 0.9 });
    }
    for (const s of f.stairs) if (s.link.room === r.i) this.keep.push(stairRect(s, 0.8));
    for (const p of anchors(P, r, f.keep)) {
      this.keep.push(around(p[0], p[1], 0.55));
      const q = this.cell(p[0], p[1]);
      if (q >= 0 && !this.shut[q] && !this.ends.includes(q)) this.ends.push(q);
    }
    if (!this.ends.length) { const q = this.shut.indexOf(0); if (q >= 0) this.ends.push(q); }
    for (const d of doors) {
      if (d.kind === 'open' && d.w > 4) continue;
      const nn = inward(d, r.i), cells: number[] = [];
      this.each(approach(d, r.i, d.gap + 1.8, 0.1, 2.4), (k) => { const [x, z] = P.pt((this.j0 + Math.floor(k / this.gw)) * g.w + this.i0 + (k % this.gw)); if (!this.shut[k] && (x - d.at[0]) * nn[0] + (z - d.at[1]) * nn[1] > d.gap * 0.5 + 0.8) cells.push(k); });
      if (cells.length * g.cell * g.cell >= 0.6) this.steps.push(cells);
    }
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

   
  m(k: Slot | Gear): Bit {
    let b = this.memo.get(k);
    if (b) return b;
    if (isGear(k)) { this.memo.set(k, (b = gear(k))); return b; }
    const [kind, ids, top] = STOCK[k] as Stocked;
    for (const id of `${this.kit[k] ?? ''} ${ids}`.split(' ')) {
      const got = id && this.f.exact(`furn_${id}`, kind);
      if (!got) continue;
      b = this.make(kind, `furn_${id}`, got.def, got.key);
      const x = (got as { e?: AssetEntry }).e?.extra as { surface_height_m?: number; anchors?: { anchor_surface?: { position?: number[] } } } | undefined;
      const said = x?.surface_height_m ?? x?.anchors?.anchor_surface?.position?.[1];
      if (typeof said === 'number' && said > 0.3 && said <= b.h + 0.01 && !b.y) b.top = said;
      else if (top) b.top = top;
      hold(this.f.plan, this.r.i, got.key);
      break;
    }
    b ??= this.make(kind, kind, CATALOG[kind] ?? { size: [0.4, 0.3, 0.3], ghost: true });
    this.memo.set(k, b);
    return b;
  }
  private make(kind: string, src: string, def: ItemDef, model?: string): Bit {
    const [w, h, d] = def.size, base = CATALOG[kind], y = def.y ?? 0, seat = def.seat ?? base?.seat;
    const ghost = def.ghost || (seat && base?.ghost) || h < 0.1;
    const top = h > 1.05 ? 0.76 : h;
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
    if (this.ends.some((k) => this.shut[k]) || this.steps.some((c) => c.every((k) => this.shut[k]))) return undo();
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
  private loose = false;
  private leaves: Rect[];
  private holds(q: Rect) {
    if (this.loose) return true;
    const b = this.box;
    if (q.x0 >= b.x0 - 0.02 && q.x1 <= b.x1 + 0.02 && q.z0 >= b.z0 - 0.02 && q.z1 <= b.z1 + 0.02) return true;
    return false;
  }
  private clear(it: Item, q: Rect) {
    if (!this.holds(q)) return false;
    const soft = it.solid ? q : inset(q, 0.08);
    if (it.h >= 1.3 && !it.seat && it.kind !== 'plant' && it.kind !== 'lamp' && this.glass.some((g) => it.h > g.sill + 0.4 && overlaps(g.box, q))) return false;
    if (this.leaves.some((k) => overlaps(k, q)) || (it.h > 1.3 && !it.seat && this.behind.some((k) => overlaps(k, q)))) return false;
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
  get cover() { let c = 0; for (const i of this.items) if (i.y < 0.4 && i.h > 0.2) c += i.w * i.d; return c / this.r.area; }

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

   
  mark(s: Dir) { this.feature ??= this.at(...this.wallUV(s, this.len(s) / 2, 0)); }
  mat(u: number, v: number, w: number, d: number) {
    const p = this.at(clamp(u - w / 2, 0.1, this.W - 0.1), clamp(v - d / 2, 0.1, this.D - 0.1)), q = this.at(clamp(u + w / 2, 0.1, this.W - 0.1), clamp(v + d / 2, 0.1, this.D - 0.1));
    const m = rectOf([p, q]);
    if (rw(m) > 1 && rd(m) > 1 && !this.mats.some((o) => overlaps(o, m))) this.mats.push(m);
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
    const y1 = o.under || h < 1.3 ? 0.5 : Math.min(h, 2.2);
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
    const S = Array.isArray(set) ? set : [part(set)], w = rw(extent(S)), top = Math.max(...S.filter((p) => p.y === undefined && !p.b.seat).map((p) => p.b.h), 0.6), h = o.under || top < 1.3 ? 0.6 : Math.min(2.2, top);
    let n = 0;
    for (let t = (o.from ?? 0.1) + w / 2; t + w / 2 <= this.len(s) - 0.05 && n < most;) {
      if (this.walled(s, t, w, 0.3, h) && this.onWall(S, s, t, 0.01, 0.02)) { n++; t += w + (o.gap ?? 0.05); } else t += 0.4;
    }
    return n;
  }
  private eachWall(least: number, fn: (w: Wall, s: Dir) => boolean) {
    const box = this.box, rot = this.rot, R = this.r.box;
    this.box = R; this.face(0); this.loose = true;
    for (const w of [...new Set(this.r.walls)].sort((p, q) => q.len - p.len)) {
      if (w.len < least || (Math.abs(w.dx) > 0.02 && Math.abs(w.dz) > 0.02)) continue;
      const sg = w.left === this.r.i ? 1 : -1, nx = -w.dz * sg, nz = w.dx * sg;
      const f: Dir = Math.abs(nx) > 0.5 ? (nx > 0 ? 1 : 3) : nz > 0 ? 0 : 2;
      if (!fn(w, f)) break;
    }
    this.loose = false; this.box = box; this.face(rot);
  }
  private onReal(w: Wall, t: number, off: number): XZ {
    const sg = w.left === this.r.i ? 1 : -1, o = (w.left < 0 || w.right < 0 ? 0 : HALF) + off;
    return [w.a[0] + w.dx * t - w.dz * sg * o - this.box.x0, w.a[1] + w.dz * t + w.dx * sg * o - this.box.z0];
  }
  perimeter(b: Bit, most: number, gap = 0.04) { return this.line(() => [part(b)], most, { gap, each: most }); }
  line(make: (i: number, glazed: boolean) => Set | null, most: number, o: { gap?: number; each?: number; between?: number; clear?: number; over?: (i: number) => Bit | null; skip?: XZ } = {}) {
    let n = 0;
    const gap = o.gap ?? 0.04, each = o.each ?? 4;
    this.eachWall(1.2, (w, f) => {
      if (o.skip && segDist(o.skip[0], o.skip[1], w.a, w.b).d < 0.8) return true;
      let run = 0;
      for (let t = 0.25; t < w.len - 0.8 && n < most;) {
        const glazed = w.cuts.some((c) => c.kind === 'window' && c.t0 < t + 1.6 && c.t1 > t);
        const S = make(n, glazed);
        if (!S) { t += 1; continue; }
        const e = extent(S), wd = rw(e), h = Math.max(...S.filter((p) => p.y === undefined && !p.b.seat).map((p) => p.b.h), 0.6), c = t + wd / 2;
        if (c + wd / 2 > w.len - 0.2) break;
        const cut = w.cuts.some((q) => q.t0 < c + wd / 2 + 0.15 && q.t1 > c - wd / 2 - 0.15 && q.y0 < (h < 1.3 ? 0.5 : h));
        const [fu, fv] = DV[f], [u, v] = this.onReal(w, c, 0.05 - e.z0), cx = (e.x0 + e.x1) / 2;
        const [pu, pv] = this.onReal(w, c, 0.05 + rd(e) + (o.clear ?? 0.8)), P = this.f.plan;
        const roomy = o.clear === undefined || P.roomAt(pu + this.box.x0, pv + this.box.z0) === this.r.i;
        if (!cut && roomy && this.put(S, u - fv * cx, v + fu * cx, f, Math.min(gap, 0.02))) {
          const up = !glazed && o.over?.(n);
          if (up && up.w <= wd + 0.3) this.hangOn(w, f, c, up);
          n++; t += wd + gap;
          if (++run >= each) { run = 0; t += o.between ?? 0; }
        } else { t += 0.35; run = 0; }
      }
      return n < most;
    });
    return n;
  }
  hangRound(make: (i: number) => Bit, most: number, spacing = 3) {
    let n = 0;
    this.eachWall(1.6, (w, f) => {
      for (let t = Math.min(1.2, w.len / 2); t < w.len - 0.5 && n < most;) t += this.hangOn(w, f, t, make(n)) ? (n++, spacing) : 0.5;
      return n < most;
    });
    return n;
  }
  private hangOn(w: Wall, f: Dir, t: number, b: Bit) {
    if (this.dado && b.y < this.dado + 0.1) b = raised(b, this.dado + 0.1);
    if (t - b.w / 2 < 0.2 || t + b.w / 2 > w.len - 0.2 || b.y + b.h > this.r.h - 0.15) return false;
    if (w.cuts.some((c) => c.t0 < t + b.w / 2 + 0.2 && c.t1 > t - b.w / 2 - 0.2 && c.y0 < b.y + b.h && c.y1 > b.y)) return false;
    const [u, v] = this.onReal(w, t, b.d / 2 + 0.01);
    return this.stick(this.item(part(b), u, v, f));
  }
  private stick(it: Item) {
    const q = inset(itemRect(it), -0.12);
    if (it.y < 2.2 && this.leaves.some((k) => overlaps(k, itemRect(it)))) return false;
    if ((it.src === 'labgear:paper' || it.src === 'labgear:sketch') && this.r.doors.some((d) => Math.hypot(d.at[0] - it.x, d.at[1] - it.z) < d.w / 2 + it.w / 2 + 1.1)) return false;
    if (this.hung.some((h) => overlaps(h.box, q) && h.y0 < it.y + it.h && it.y < h.y1)) return false;
    const front = inset(q, -0.25);
    if (this.items.some((i) => i.y < 0.1 && i.h > it.y + (i.kind === 'cabinet' || i.kind === 'desk' ? 0 : 0.2) && i.h > 1 && !i.seat && overlaps(itemRect(i), front))) return false;
    this.items.push(it); this.hung.push({ box: q, y0: it.y, y1: it.y + it.h });
    return true;
  }
  idle(u: number, v: number, r: number) {
    const [x, z] = this.at(u, v), q = around(x, z, r);
    return !this.stood.some((o) => overlaps(o.box, q)) && !this.keep.some((k) => overlaps(k, around(x, z, r * 0.6)));
  }
  fillIn(make: (i: number) => Set, most: number, gap = 1, fs: Dir[] = [0, 1]) {
    let n = 0;
    const step = Math.max(0.6, Math.sqrt(this.area / 400));
    for (let v = 1; v < this.D - 0.9 && n < most; v += step) for (let u = 1; u < this.W - 0.9 && n < most; u += step) {
      if (!this.idle(u, v, gap + 0.5)) continue;
      const S = make(n), e = extent(S);
      if (u - rw(e) / 2 < 0.8 || u + rw(e) / 2 > this.W - 0.8) continue;
      for (const f of fs) if (this.put(S, u, v, f, gap)) { n++; break; }
    }
    return n;
  }
  hang(b: Bit | null, sides: Dir[] = [0, 1, 3, 2], frac = 0.5, t0?: number): { s: Dir; t: number } | null {
    if (!b) return null;
    if (this.dado && b.y < this.dado + 0.1) b = raised(b, this.dado + 0.1);
    for (const s of sides) {
      const L = this.len(s);
      if (L < b.w + 0.2) continue;
      const c = clamp(L * frac, b.w / 2 + 0.1, L - b.w / 2 - 0.1);
      for (let k = 0; k * 0.4 <= L; k++) for (const sg of k ? [1, -1] : [1]) {
        const t = c + sg * k * 0.4;
        if (t - b.w / 2 < 0.05 || t + b.w / 2 > L - 0.05 || !this.walled(s, t, b.w, b.y, b.y + b.h)) continue;
        const back = this.wallAt(s, t, b.y, b.y + b.h), [u, v] = this.wallUV(s, t, b.d / 2 + 0.01 - back);
        if (this.stick(this.item(part(b, 0, 0, 0, { t: t0 }), u, v, s))) return { s, t };
      }
    }
    return null;
  }
  reserve(b: Bit, sides: Dir[], frac: number) {
    const at = this.hang(b, sides, frac);
    if (!at) return null;
    const it = this.items.pop()!;
    this.behind.push(inset(itemRect(it), -0.4));
    return { s: at.s, it };
  }
  board(k: Slot, most: number): Bit {
    if (this.sketches) { const s = this.m('sketch'), w = clamp(Math.round(most * 5) / 5, 1.8, 2.6); return sized(s, w, w / 2); }
    const b = this.m(k), w = Math.max(1.8, Math.round(most * 5) / 5), o = b.w <= w ? b : sized(b, w, b.h * (w < 2.4 ? 0.9 : 1));
    const y = Math.max(o.y, this.dado ? this.dado + 0.1 : 0), room = this.r.h - 0.2 - y;
    return o.h > room && room > 0.7 ? sized(o, o.w, room) : o;
  }
  glazed(s: Dir) {
    for (const w of this.r.windows) {
      const [u, v] = this.back(w.at), out = s === 0 ? v : s === 2 ? this.D - v : s === 1 ? u : this.W - u, t = s % 2 ? v : u;
      if (Math.abs(out) < 1 && t > 0 && t < this.len(s)) return true;
    }
    return false;
  }
  doored(s: Dir) {
    for (const d of this.r.doors) {
      const [u, v] = this.back(d.at), out = s === 0 ? v : s === 2 ? this.D - v : s === 1 ? u : this.W - u, t = s % 2 ? v : u;
      if (Math.abs(out) < 1 && t > -0.3 && t < this.len(s) + 0.3) return true;
    }
    return false;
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
