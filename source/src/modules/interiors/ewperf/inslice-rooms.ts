import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import type { Plan } from '../plan.ts';

type Floor = Pick<Plan, 'rooms' | 'walls' | 'grid' | 'cellRoom' | 'reach' | 'lanes'>;
type Piece = Pick<Item, 'x' | 'z' | 'w' | 'd' | 'room' | 'model'>;

export const NEAR = 5;
const LEAD = 6;
const PATCH = 8;
export const FEW = 8;

export interface Patch { i: number; room: number; x: number; z: number; r: number; keys: Set<string>; items: Piece[] }

export class Lines {
  private shut: Uint8Array;
  private f: Floor;
  constructor(f: Floor) {
    this.f = f;
    const g = f.grid, shut = (this.shut = new Uint8Array(g.n)), step = g.cell / 2;
    for (let k = 0; k < g.n; k++) if (f.cellRoom[k] < 0) shut[k] = 1;
    for (const w of f.walls) {
      const cuts = w.cuts.slice().sort((a, b) => a.t0 - b.t0);
      for (let t = 0, c = 0; t <= w.len; t += step) {
        while (c < cuts.length && cuts[c].t1 < t) c++;
        if (c < cuts.length && cuts[c].t0 <= t) continue;
        const k = g.idx(w.a[0] + w.dx * t, w.a[1] + w.dz * t);
        if (k >= 0) shut[k] = 1;
      }
    }
    for (const k of f.lanes) shut[k] = 0;
  }
  clear(ax: number, az: number, bx: number, bz: number, slack = 0.5) {
    const g = this.f.grid, dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), n = Math.ceil(d / g.cell), end = n * (1 - slack / Math.max(d, 1e-6));
    for (let i = 1; i < end; i++) {
      const k = g.idx(ax + (dx * i) / n, az + (dz * i) / n);
      if (k < 0 || this.shut[k]) return false;
    }
    return true;
  }
  sees(e: XZ, x: number, z: number, r: number, far: number) {
    const dx = x - e[0], dz = z - e[1], d = Math.hypot(dx, dz);
    if (d - r > far) return false;
    if (d - r < NEAR || this.clear(e[0], e[1], x, z)) return true;
    const s = Math.min(r, 3) / d, px = -dz * s, pz = dx * s;
    return this.clear(e[0], e[1], x + px, z + pz) || this.clear(e[0], e[1], x - px, z - pz);
  }
}

export function around(f: Floor, lines: Lines, eyes: XZ[]): XZ[] {
  const out = eyes.slice(), [x, z] = eyes[0];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    for (const s of [LEAD, LEAD / 2]) {
      const p: XZ = [x + Math.cos(a) * s, z + Math.sin(a) * s], k = f.grid.idx(p[0], p[1]);
      if (k >= 0 && f.reach[k] && lines.clear(x, z, p[0], p[1], 0)) { out.push(p); break; }
    }
  }
  return out;
}

export interface Order {
  lines: Lines;
  entry: Patch[];
  rest: Patch[];
  of: Map<Piece, Patch>;
}

export function orderPieces(f: Floor, items: readonly Piece[], eyes: XZ[], far: number): Order { const g = orderPiecesSteps(f, items, eyes, far); for (;;) { const s = g.next(); if (s.done) return s.value; } }
export function* orderPiecesSteps(f: Floor, items: readonly Piece[], eyes: XZ[], far: number): Generator<void, Order> {
  const lines = new Lines(f), by = new Map<string, Patch>(), of = new Map<Piece, Patch>(), all = new Set<string>();
  for (const it of items) {
    if (!it.model) continue;
    all.add(it.model);
    const r = f.rooms[it.room], whole = !r || r.area <= PATCH * PATCH * 1.5;
    const key = whole ? `${it.room}` : `${it.room}:${Math.floor(it.x / PATCH)}:${Math.floor(it.z / PATCH)}`;
    let p = by.get(key);
    if (!p) by.set(key, (p = { i: by.size, room: it.room, x: 0, z: 0, r: 0, keys: new Set(), items: [] }));
    p.keys.add(it.model); p.items.push(it); p.x += it.x; p.z += it.z;
    of.set(it, p);
  }
  const list = [...by.values()];
  for (const p of list) {
    p.x /= p.items.length; p.z /= p.items.length;
    for (const it of p.items) p.r = Math.max(p.r, Math.hypot(it.x - p.x, it.z - p.z) + Math.max(it.w, it.d) / 2);
  }
  if (all.size <= FEW || !eyes.length) return { lines, entry: list, rest: [], of };
  yield;
  const from = around(f, lines, eyes), entry: Patch[] = [], rest: Patch[] = [];
  for (const p of list) { (shows(lines, p, from, far) ? entry : rest).push(p); yield; }
  const gap = (p: Patch) => Math.hypot(p.x - eyes[0][0], p.z - eyes[0][1]);
  rest.sort((a, b) => gap(a) - gap(b));
  return { lines, entry, rest, of };
}

export function shows(lines: Lines, p: Patch, eyes: XZ[], far: number) {
  const n = p.items.length, step = Math.max(1, Math.floor(n / 8));
  for (const e of eyes) {
    if (Math.hypot(p.x - e[0], p.z - e[1]) - p.r > far) continue;
    for (let i = 0; i < n; i += step) { const it = p.items[i]; if (lines.sees(e, it.x, it.z, Math.max(it.w, it.d) / 2 + 0.3, far)) return true; }
  }
  return false;
}

export function soonest(lines: Lines, left: readonly Patch[], eye: XZ, far: number): Patch[] {
  const rank = new Map(left.map((p) => [p, Math.hypot(p.x - eye[0], p.z - eye[1]) - (lines.sees(eye, p.x, p.z, p.r, far) ? 1000 : 0)]));
  return left.slice().sort((a, b) => rank.get(a)! - rank.get(b)!);
}
