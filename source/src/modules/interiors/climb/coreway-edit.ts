import type { Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorOpening, InteriorRoom } from '../api.ts';
import { inPoly, polyArea, rCenter, rd, rectOf, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import type { Exit, Plan, PRoom } from '../plan.ts';
import { seams } from './stairway-shape.ts';

export interface Span { u0: number; u1: number; v0: number; v1: number }
export class Ax {
  ax: 0 | 1; sg: number;
  constructor(ax: 0 | 1, sg: number) { this.ax = ax; this.sg = sg; }
  u(p: XZ) { return p[1 - this.ax]; }
  v(p: XZ) { return p[this.ax] * this.sg; }
  pt(u: number, v: number): XZ { return this.ax ? [u, v * this.sg] : [v * this.sg, u]; }
  rect(u0: number, v0: number, u1: number, v1: number) { return rectOf([this.pt(u0, v0), this.pt(u1, v1)]); }
  span(r: Rect): Span { const a: XZ = [r.x0, r.z0], b: XZ = [r.x1, r.z1]; return { u0: this.u(a), u1: this.u(b), v0: Math.min(this.v(a), this.v(b)), v1: Math.max(this.v(a), this.v(b)) }; }
  get dir(): XZ { return this.ax ? [0, this.sg] : [this.sg, 0]; }
}

export type Seam = ReturnType<typeof seams>[number];
export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const across = (d: { a: number; b: number }, i: number) => (d.a === i ? d.b : d.a);
export const beside = (r: PRoom) => r.doors.filter((d) => d.b >= 0).map((d) => across(d, r.i));
export const shared = (r: { kind: Kind; src: InteriorRoom }) => isCirculation(r.kind) && !r.src.unit && !r.src.home;
export const isCore = (r: { kind: Kind }) => r.kind === 'stairs' || r.kind === 'elevator';

export function along(s: Seam, want: XZ, m = 0.8): XZ {
  m = Math.min(m, s.len / 2);
  const ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[1] - s.a[1]) / s.len;
  const t = Math.min(s.len - m, Math.max(m, (want[0] - s.a[0]) * ux + (want[1] - s.a[1]) * uz));
  return [s.a[0] + ux * t, s.a[1] + uz * t];
}

export function opening(F: Frame2, at: XZ, width: number, kind: InteriorOpening['kind'], between?: string[], n: XZ = [0, 1]): InteriorOpening {
  return { at: F.toWorld(at[0], at[1]), yaw: yawFromDir(n[0], n[1]) + F.angle, width, kind, ...(between ? { between } : {}) };
}

export function finishOf(r: InteriorRoom | undefined): Partial<InteriorRoom> {
  const out: Partial<InteriorRoom> = {};
  if (r) for (const k of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (r[k]) out[k] = r[k];
  return out;
}

export interface Cell { id: string; src: InteriorRoom; kind: Kind; poly: Polygon; box: Rect; area: number;   was?: PRoom; changed: boolean }
interface Way { a: string; b: string; at: XZ; o: InteriorOpening }

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export class Edit {
  P: Plan; f: InteriorFloor; F: Frame2;
  cells: Cell[] = [];
  ways: Way[] = [];
  rest: InteriorOpening[] = [];
  private ids: Set<string>; private known: Set<string>;

  constructor(P: Plan) {
    this.P = P; this.f = P.floor; this.F = P.frame;
    this.ids = new Set(this.f.rooms.map((r) => r.id)); this.known = new Set(P.rooms.map((r) => r.src.id));
    for (const r of P.rooms) this.cells.push({ id: r.src.id, src: r.src, kind: r.kind, poly: r.poly, box: r.box, area: r.area, was: r, changed: false });
    const said = new Set<string>();
    for (const o of this.f.openings ?? []) {
      if (!o?.at) continue;
      if (o.kind === 'exit' || o.kind === 'window') { this.rest.push(o); continue; }
      const at = this.F.toLocal(o.at[0], o.at[1]);
      let pair = o.between?.length === 2 ? o.between : undefined;
      if (!pair) {
        const d = P.doors.filter((q) => q.b >= 0 && gap(q.at, at) < 1.6).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0];
        if (d) pair = [P.rooms[d.a].src.id, P.rooms[d.b].src.id];
      }
      if (!pair) { this.rest.push(o); continue; }
      said.add(pairKey(pair[0], pair[1]));
      this.ways.push({ a: pair[0], b: pair[1], at, o });
    }
    for (const d of P.doors) {
      if (d.b < 0) continue;
      const a = P.rooms[d.a].src.id, b = P.rooms[d.b].src.id;
      if (said.has(pairKey(a, b))) continue;
      said.add(pairKey(a, b));
      this.ways.push({ a, b, at: d.at, o: { ...opening(this.F, d.at, d.w, d.kind, [a, b], d.n), ...(d.kind === 'open' ? { height: d.h } : {}) } });
    }
  }

  get(id: string) { return this.cells.find((c) => c.id === id); }
  fresh(s: string) { let id = s; while (this.ids.has(id)) id += '_'; this.ids.add(id); return id; }

  shape(c: Cell, poly: Polygon) { c.poly = poly; c.box = rectOf(poly[0]); c.area = polyArea(poly); c.changed = true; }
  add(src: Omit<InteriorRoom, 'polygon'>, poly: Polygon, kind?: Kind): Cell {
    const c: Cell = { id: src.id, src: { ...src, polygon: poly }, kind: kind ?? normKind(src.kind, this.P.host), poly, box: rectOf(poly[0]), area: polyArea(poly), changed: true };
    this.ids.add(src.id); this.cells.push(c);
    return c;
  }
  drop(c: Cell) { this.cells = this.cells.filter((q) => q !== c); this.ways = this.ways.filter((w) => w.a !== c.id && w.b !== c.id); }

  seam(a: Cell, b: Cell, tol = 0.2): Seam | undefined { return seams(a.poly, b.poly, tol)[0]; }
  around(c: Cell, least = 1.4) {
    return this.cells.filter((o) => o !== c).map((o) => ({ c: o, s: this.seam(c, o) })).filter((q): q is { c: Cell; s: Seam } => !!q.s && q.s.len >= least).sort((m, n) => n.s.len - m.s.len);
  }
  next(c: Cell) { return this.ways.filter((w) => w.a === c.id || w.b === c.id).map((w) => this.get(w.a === c.id ? w.b : w.a)).filter((q): q is Cell => !!q); }
  shut(a: string, b: string) { this.ways = this.ways.filter((w) => !((w.a === a && w.b === b) || (w.a === b && w.b === a))); }
  door(a: Cell, b: Cell, at?: XZ, width = 1.3, kind: InteriorOpening['kind'] = 'door', first = false) {
    const list = seams(a.poly, b.poly, 0.25).filter((s) => s.len >= 1.3);
    const s = at ? list.sort((m, n) => gap(along(m, at), at) - gap(along(n, at), at))[0] : list[0];
    if (!s) return false;
    this.shut(a.id, b.id);
    const p = at ? along(s, at) : s.mid, w = Math.min(width, s.len);
    const o = { ...opening(this.F, p, w, kind, [a.id, b.id]), ...(kind === 'open' ? { height: this.P.height } : {}) };
    const way = { a: a.id, b: b.id, at: p, o };
    if (first) this.ways.unshift(way); else this.ways.push(way);
    return true;
  }

  commit() {
    const by = new Map(this.cells.map((c) => [c.id, c]));
    const out: InteriorOpening[] = [];
    for (const w of this.ways) {
      const A = by.get(w.a), B = by.get(w.b);
      if (!A || !B) { if (!this.known.has(w.a) || !this.known.has(w.b)) out.push(w.o); continue; }
      if (!A.changed && !B.changed) { out.push(w.o); continue; }
      const s = seams(A.poly, B.poly, 0.3).filter((q) => q.len >= 1.3).sort((m, n) => gap(along(m, w.at), w.at) - gap(along(n, w.at), w.at))[0];
      if (!s) continue;
      const at = along(s, w.at);
      out.push({ ...w.o, at: this.F.toWorld(at[0], at[1]), width: Math.min(Number(w.o.width) || 1.2, s.len), between: [w.a, w.b] });
    }
    const write = (c: Cell): InteriorRoom => {
      if (!c.changed) return c.src;
      const furniture = c.src.furniture?.filter((q) => inPoly(c.poly, ...this.F.toLocal(q.at[0], q.at[1])));
      return { ...c.src, polygon: this.F.polyToWorld(c.poly), ...(furniture ? { furniture } : {}) };
    };
    const rooms: InteriorRoom[] = [];
    for (const r of this.f.rooms) {
      if (!this.known.has(r.id)) { rooms.push(r); continue; }
      const c = by.get(r.id);
      if (c) rooms.push(write(c));
    }
    for (const c of this.cells) if (!this.known.has(c.id)) rooms.push(write(c));
    this.f.rooms = rooms; this.f.openings = [...out, ...this.rest];
  }
}

export function hold(f: InteriorFloor) {
  const was = { rooms: f.rooms, openings: f.openings, links: f.links };
  return () => { Object.assign(f, was); if (was.links === undefined) delete f.links; };
}

export interface Survey {
  P: Plan; exit(e: Entrance): Exit | undefined;
    owner: (string | undefined)[];
  hall(i: number): boolean; walk(i: number): boolean;
  reach(from: Iterable<number>, ok: (i: number) => boolean): Set<number>;
}

export function wellDoor(E: Edit, well: Cell, halls: Cell[]) {
  const b = well.box, longX = rw(b) > rd(b);
  let best: { c: Cell; at: XZ; v: number } | undefined;
  for (const c of halls) for (const s of seams(well.poly, c.poly, 0.25)) {
    if (s.len < 1.6) continue;
    const endOn = longX ? Math.abs(s.a[0] - s.b[0]) < 0.1 : Math.abs(s.a[1] - s.b[1]) < 0.1, v = (endOn ? 10 : 0) + Math.min(s.len, 4);
    if (v <= (best?.v ?? 0)) continue;
    const t = Math.min(s.len / 2, 0.95);
    best = { c, at: [s.a[0] + ((s.b[0] - s.a[0]) / s.len) * t, s.a[1] + ((s.b[1] - s.a[1]) / s.len) * t], v };
  }
  if (!best) return undefined;
  E.ways = E.ways.filter((w) => w.a !== well.id && w.b !== well.id);
  return E.door(well, best.c, best.at, 1.3, 'door', true) ? best.c : undefined;
}
