
import type { Building, Polygon, Roof, WorldData, XZ } from '../../../core/data.ts';
import { Geo } from '../../../core/geo.ts';
import { City, isOpen } from '../../buildings/model.ts';
import { planRoof, roofShape, skirtOf, type RoofPlan } from '../../buildings/roof.ts';
import { clamp, edgeDist, inPoly, inRect, overlaps, polyArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { roofOn, type RoofSurface } from './fit-roof.ts';

export const TOLERANCE = 0.5;

export interface Mass {
  outline: Polygon;
  box: Rect;
  area: number;
  bottom: number; eave: number;
  readonly top: number;
  kind: string;
  part: number;
  roof?: Roof;
  roofAt(x: number, z: number): number;
}

export interface RoofGrid { x0: number; z0: number; step: number; rows: (number | null)[][] }
export interface Storey { level?: number; y: number; height?: number; outline?: Polygon[] | null; below?: boolean }
export interface OuterShell {
  baseY?: number;
  footprint?: Polygon[];
  parts?: { building?: string; outline: Polygon; bottom: number; eave: number; top?: number; roof?: string }[];
  roof?: RoofGrid | null;
  surface?: () => RoofSurface | null;
  floors?: Storey[];
}

export interface Cover {
  limit: number;
  low: number; high: number; mean: number;
  share: number;
  mass?: Mass;
}
export interface CoverOpts {
  from?: number;
  margin?: number;
  forgive?: number;
}

const CLEAR_UNDER = 2;

const valid = (p: unknown): p is Polygon => Array.isArray(p) && Array.isArray(p[0]) && p[0].length > 2;
const holds = (m: Mass, x: number, z: number) => inRect(m.box, x, z) && inPoly(m.outline, x, z);

function gridAt(g: RoofGrid, x: number, z: number): number | null {
  const u = (x - g.x0) / g.step, v = (z - g.z0) / g.step, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  let sum = 0, wt = 0;
  for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
    const y = g.rows[j + b]?.[i + a];
    if (typeof y !== 'number') continue;
    const w = (a ? fu : 1 - fu) * (b ? fv : 1 - fv) + 1e-6;
    sum += y * w; wt += w;
  }
  return wt ? sum / wt : null;
}

function sharpAt(g: RoofGrid, x: number, z: number): number | null {
  const u = (x - g.x0) / g.step, v = (z - g.z0) / g.step, i = Math.floor(u), j = Math.floor(v);
  const a = g.rows[j]?.[i], b = g.rows[j]?.[i + 1], c = g.rows[j + 1]?.[i], d = g.rows[j + 1]?.[i + 1];
  if (typeof a === 'number' && typeof b === 'number' && typeof c === 'number' && typeof d === 'number' && Math.max(a, b, c, d) - Math.min(a, b, c, d) > Math.max(1.5, 1.5 * g.step)) return g.rows[Math.round(v)][Math.round(u)];
  return gridAt(g, x, z);
}

export class Envelope {
  readonly source: 'baked' | 'shell';
  readonly base: number;
  readonly masses: Mass[];
  readonly storeys: Storey[];
  private footprint: Polygon[];
  private grid: RoofGrid | null;
  private ground: number;
  private later: (() => RoofSurface | null) | undefined;
  private surface: RoofSurface | null | undefined;

  constructor(source: 'baked' | 'shell', base: number, masses: Mass[], footprint: Polygon[] = [], grid: RoofGrid | null = null, storeys: Storey[] = [], surface?: () => RoofSurface | null) {
    this.later = surface;
    this.ground = source === 'baked' || !masses.length ? base : Math.min(base, ...masses.map((m) => m.bottom));
    this.source = source; this.base = base; this.masses = masses; this.footprint = footprint; this.grid = grid; this.storeys = storeys;
  }

  private spans(m: Mass, y: number) { return (m.bottom <= y || m.bottom < this.ground + 0.5) && y < m.eave; }

  outlineAt(y: number): Polygon[] {
    const s = this.storeys.filter((f) => f.outline?.length && f.y - TOLERANCE <= y).sort((p, q) => q.y - p.y)[0];
    if (s && (s.height === undefined || y < s.y + s.height + TOLERANCE || !this.masses.length)) {
      return this.storeys.flatMap((f) => (f.outline?.length && Math.abs(f.y - s.y) < TOLERANCE ? f.outline : []));
    }
    return this.masses.length ? this.masses.filter((m) => this.spans(m, y)).map((m) => m.outline) : this.footprint;
  }

  inside(x: number, z: number, y: number, tol = 0) {
    const o = this.outlineAt(y);
    return o.some((p) => inPoly(p, x, z)) || (tol > 0 && o.some((p) => edgeDist(p, x, z) <= tol));
  }

  private over(list: Mass[], x: number, z: number, from: number): { m: Mass; hung: boolean } | undefined {
    let here: Mass | undefined;
    for (const m of list) if (m.bottom <= from + CLEAR_UNDER && (!here || m.eave > here.eave) && holds(m, x, z)) here = m;
    if (here && list.length > 1) for (let grew = true; grew;) {
      grew = false;
      for (const m of list) if (m.eave > here.eave && m.bottom <= here.eave + 1 && holds(m, x, z)) { here = m; grew = true; }
    }
    if (here && (here.eave > from || from === Infinity)) return { m: here, hung: false };
    let up: Mass | undefined;
    for (const m of list) if (m.bottom > from && (!up || m.bottom < up.bottom) && holds(m, x, z)) up = m;
    if (up) return { m: up, hung: up.bottom > from + CLEAR_UNDER };
    return here && { m: here, hung: false };
  }

  private limitAt(list: Mass[], x: number, z: number, hit: { m: Mass; hung: boolean } | undefined, read = gridAt): number | null {
    if (hit?.hung) return hit.m.bottom;
    if (this.grid) {
      if (hit && list.some((o) => o.bottom > hit.m.eave + 1 && holds(o, x, z))) return hit.m.eave;
      const y = read(this.grid, x, z);
      if (y !== null) return y;
    }
    return hit ? hit.m.roofAt(x, z) : null;
  }

  roofAt(x: number, z: number, from = Infinity): number | null {
    return this.limitAt(this.masses, x, z, this.over(this.masses, x, z, from));
  }

  private fine() { if (this.surface === undefined) this.surface = this.later?.() ?? null; return this.surface; }

  get grain() { return this.fine()?.step ?? this.grid?.step ?? 0; }
  crispAt(x: number, z: number, from = Infinity): number | null {
    const S = this.fine();
    if (S) return roofOn(S, x, z) ?? this.limitAt(this.masses, x, z, this.over(this.masses, x, z, from), sharpAt);
    return this.limitAt(this.masses, x, z, this.over(this.masses, x, z, from), sharpAt);
  }

  roofOver(area: Polygon, { from = Infinity, margin = TOLERANCE, forgive = 0 }: CoverOpts = {}): Cover | null {
    if (!valid(area)) return null;
    const box = rectOf(area[0]), near = this.masses.filter((m) => overlaps(m.box, box));
    if (!near.length && !this.grid) return null;
    if (near.length === 1 && !this.grid && near[0].top === near[0].eave && area[0].every((q) => holds(near[0], q[0], q[1]))) {
      const m = near[0], hit = this.over(near, area[0][0][0], area[0][0][1], from), y = hit?.hung ? m.bottom : m.eave;
      if (!m.outline.some((g) => g.some((q) => inRect(box, q[0], q[1]) && inPoly(area, q[0], q[1])))) return { limit: y, low: y, high: y, mean: y, share: 1, mass: m };
    }
    const w = rw(box), d = rd(box), step = Math.max(0.4, Math.min(4, Math.sqrt((w * d) / 300)));
    const nx = Math.max(2, Math.ceil(w / step)), nz = Math.max(2, Math.ceil(d / step));
    const square = area.length === 1 && area[0].length === 4 && polyArea(area) > w * d - 0.01, keep = Math.min(margin, Math.min(w, d) * 0.25);
    const all: XZ[] = [], deep: XZ[] = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = box.x0 + ((i + 0.5) / nx) * w, z = box.z0 + ((j + 0.5) / nz) * d;
      if (!inPoly(area, x, z)) continue;
      all.push([x, z]);
      if (Math.min(x - box.x0, box.x1 - x, z - box.z0, box.z1 - z) >= keep && (square || edgeDist(area, x, z) >= keep)) deep.push([x, z]);
    }
    const pts = deep.length >= 2 ? deep : all.length ? all : [area[0][0]];
    const ys: number[] = [], count = new Map<Mass, number>();
    for (const [x, z] of pts) {
      const hit = this.over(near, x, z, from);
      let y = this.limitAt(near, x, z, hit);
      if (y === null) continue;
      if (hit) {
        const m = hit.m;
        count.set(m, (count.get(m) ?? 0) + 1);
        if (margin > 0 && near.length > 1 && near.some((o) => o.eave > m.eave && inRect(o.box, x, z, margin))) for (const [dx, dz] of RING) {
          const qx = x + dx * margin, qz = z + dz * margin, o = this.over(near, qx, qz, from);
          if (o && o.m !== m && !o.hung) y = Math.max(y, this.limitAt(near, qx, qz, o) ?? y);
        }
      }
      ys.push(y);
    }
    if (!ys.length) return null;
    ys.sort((a, b) => a - b);
    let mass: Mass | undefined, most = 0;
    for (const [m, n] of count) if (n > most) { most = n; mass = m; }
    return {
      limit: ys[Math.min(ys.length - 1, Math.floor(ys.length * clamp(forgive, 0, 1)))],
      low: ys[0], high: ys[ys.length - 1], mean: ys.reduce((s, v) => s + v, 0) / ys.length, share: ys.length / pts.length, mass,
    };
  }
}
const RING: XZ[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

 
function groundUnder(b: Building, y: number) {
  return new Geo({ buildings: [b], roads: [], terrain: { minX: 0, minZ: 0, cell: 1, cols: 2, rows: 2, heights: [y, y, y, y] } } as unknown as WorldData);
}

function baked(src: Building): Envelope {
  const base = Number.isFinite(src.baseY) ? src.baseY : 0;
  const none = new Envelope('baked', base, []);
  if (!valid(src.polygon) || !(src.height > 0.5 || src.levels > 0)) return none;
  const b: Building = { ...src, baseY: base, entrances: (src.entrances ?? []).filter((e) => e?.at), parts: src.parts?.filter((q) => q && valid(q.polygon)) };
  try {
    const city = new City([b], [], groundUnder(b, base)), model = city.models.get(b.id);
    if (!model) return none;
    const all = model.masses.map((q, i) => ({ q, i })), shut = all.filter(({ q }) => !isOpen(q));
    const roofs = () => city.shell(model);
    return new Envelope('baked', base, (shut.length ? shut : all).map(({ q, i }): Mass => {
      const roof = q.roofIn, flat = roofShape(roof.shape) === 'flat' && !roof.variant && !skirtOf(roof);
      let plan: RoofPlan | undefined;
      const planned = () => (plan ??= roofs()[i].roof);
      return {
        outline: q.poly, box: rectOf(q.poly[0]), area: q.area, bottom: q.y0, eave: q.y1, kind: q.kind, part: q.part, roof,
        get top() { return flat ? q.y1 : planned().top; },
        roofAt: (x, z) => {
          if (flat) return q.y1;
          const y = planned().heightAt(x, z);
          return Number.isFinite(y) ? Math.max(q.y1, y) : q.y1;
        },
      };
    }));
  } catch { return none; }
}

 
export function shellEnvelope(b: Building, s: OuterShell): Envelope | null {
  const grid = s.roof && s.roof.step > 0 && Array.isArray(s.roof.rows) ? s.roof : null;
  const masses = (s.parts ?? []).filter((q) => q && valid(q.outline) && Number.isFinite(q.bottom + q.eave) && q.eave > q.bottom).map((q): Mass => ({
    outline: q.outline, box: rectOf(q.outline[0]), area: polyArea(q.outline), bottom: q.bottom, eave: q.eave, top: q.top ?? q.eave, kind: '', part: -1,
    roofAt: (x, z) => (grid && gridAt(grid, x, z)) ?? q.eave,
  }));
  const storeys = (s.floors ?? []).filter((f) => f && Number.isFinite(f.y)).map((f) => ({ ...f, outline: (f.outline ?? []).filter(valid) }));
  const foot = (s.footprint ?? []).filter(valid);
  if (!masses.length && !grid) return null;
  const base = Number.isFinite(b.baseY) ? b.baseY : s.baseY ?? 0;
  return new Envelope('shell', base, masses, foot, grid, storeys, s.surface);
}

type FindShell = (id: string) => OuterShell | null | undefined;
let findShell: FindShell | undefined;
let cache = new WeakMap<Building, Envelope>();

export function useShells(find: FindShell | undefined) { findShell = find; cache = new WeakMap(); }

export function envelopeOf(b: Building): Envelope {
  let e = cache.get(b);
  if (!e) {
    const s = findShell?.(b.id);
    cache.set(b, (e = (s && shellEnvelope(b, s)) || baked(b)));
  }
  return e;
}
