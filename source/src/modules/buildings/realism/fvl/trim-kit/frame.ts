
import type { SignSpot } from '../../../build.ts';
import { outside, union } from '../../../carve.ts';
import { gaveWay } from '../../../fixes/shared-walls.ts';
import { SURF, isBrick, isStone, mixc, type MeshBuf, type Surf } from '../../../mesh.ts';
import { inMass, type Detail, type Mass, type Model, type Wall } from '../../../model.ts';
import { takenOn } from '../../../named.ts';
import { isConvex, type Edge } from '../../../poly.ts';
import { MODE, TRIM, type Style, type Win } from '../../../style.ts';
import { FACTS } from '../../brickwork-facts.ts';
import { JOINT, joints } from '../../brickwork-kit.ts';
import { quoins as quoining } from '../../brickwork-ornament.ts';
import { Pen } from '../../facades-mesh.ts';
import { Bins, Field, PIPE, SILL, THIN } from './field.ts';

export type Era = 'formal' | 'gothic' | 'vernacular' | 'postwar';
export interface Scheme { era: Era;   piers: number; teeth: boolean;   stone: boolean; quoins: boolean;   banded: boolean }

const SKIP = new Set(['house', 'shed', 'canopy', 'greenhouse', 'parking', 'arena', 'brutalist', 'strip', 'utility']);
const FITTED = new Set([
  'osm:way/137475332', 'osm:way/137759342', 'osm:way/137918149', 'osm:way/138484186', 'osm:way/138484204', 'osm:way/138484221',
  'osm:way/138484256', 'osm:way/144003021', 'osm:way/151319697', 'osm:way/151319700', 'osm:way/151319705', 'osm:way/151319706',
  'osm:way/1521954309', 'osm:way/175621681', 'osm:way/175621701', 'osm:way/175621718', 'osm:way/245340105', 'osm:way/284332667',
  'osm:way/284559536', 'osm:way/562940013', 'osm:way/628934113', 'osm:way/138062540',
]);
const FORMAL = /georgian|colonial|federal|classic|beaux|renaissance/;
const GOTHIC = /tudor|gothic|romanesque|jacob/;
const VERNACULAR = /vernacular|italianate|victorian|queen.?anne|deco|prairie|revival|second_empire/;
const NEW = /contemp|modernist|international|brutal|strip|utilit|industrial|minimal/;

const COPED = [[-1280, -380, -120, -220], [-125, -425, 280, -230], [-130, -270, 130, 225], [-215, -165, -130, 225], [-595, -565, -270, -340], [-830, -255, -550, 5], [-870, 385, -545, 630]];
const coped = (m: Model, S: Scheme) => S.era !== 'vernacular' && COPED.some(([w, n, e, s]) => m.c[0] >= w && m.c[0] <= e && m.c[1] >= n && m.c[1] <= s);

export function schemeOf(m: Model, old: boolean): Scheme | null {
  const b = m.b as Model['b'] & { facade?: { addedTrim?: boolean }; provenance?: { noAddedTrim?: boolean } };
  const style = (b.style ?? '').toLowerCase(), year = b.yearBuilt ?? 0;
  if (SKIP.has(m.arch) || (m as Model & { site?: unknown }).site || b.facade?.addedTrim === false || b.provenance?.noAddedTrim || FITTED.has(m.id)) return null;
  if (FACTS[m.id] || m.named?.wall || b.provenance?.status === 'verified') return null;
  const bands = b.bands?.length ?? 0, panels = b.panels?.length ?? 0;
  if (bands >= 4 || panels >= 16 || (bands >= 2 && panels >= 6)) return null;
  const k = Math.floor(m.seed / 7) % 12;
  if (m.arch === 'gothic' || GOTHIC.test(style)) return { era: 'gothic', piers: 0, teeth: false, stone: true, quoins: true, banded: false };
  if (m.arch === 'georgian' || m.arch === 'classical' || FORMAL.test(style)) {
    const piers = m.arch === 'classical' ? k % 3 !== 0 : k % 3 === 0;
    return { era: 'formal', piers: piers ? 1 : 0, teeth: true, stone: true, quoins: !piers, banded: false };
  }
  if (NEW.test(style)) return null;
  if (old || VERNACULAR.test(style) || m.arch === 'storefront' || (year > 0 && year < 1946)) return { era: 'vernacular', piers: k % 4 === 3 ? 2 : 1, teeth: true, stone: k % 4 !== 3, quoins: false, banded: false };
  if (m.arch === 'tower' || m.arch === 'modern' || year > 2000) return null;
  if (/mid.?century|garden|post.?modern/.test(style) || m.arch === 'apartment' || m.arch === 'dorm') {
    const v = k % 3;
    return { era: 'postwar', piers: v === 2 ? 1 : 0, teeth: v !== 1, stone: true, quoins: false, banded: v === 1 };
  }
  return null;
}

export interface Grid { wall: Wall; win: Win; a: number; bw: number; n: number; i0: number; i1: number; y0: number; y1: number }

const solid = (s: number) => isBrick(s) && s !== SURF.brick_diaper;
const ODD = /chimney|smokestack|silo|spire|steeple|cupola|penthouse|turret|porch|_tower/;
const BUSY = ['piers', 'pilasters', 'fins', 'crenellation', 'arcade', 'timber', 'colonnade'];
const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;

function stoneOf(st: Style, wall: Surf): Surf {
  const t = st.trim;
  if (st.trimGiven && (isStone(t.s) || t.s === SURF.dressed || t.s === SURF.concrete || t.s === SURF.concrete_precast || t.s === SURF.plain) && lum(t.c) > 0.45) return { c: t.c, s: SURF.dressed };
  return { c: mixc(0xc4bba8, wall.c, 0.16), s: SURF.dressed };
}

type Span = [number, number];
interface On { e: Edge; du: number; dv: number; gr: number }
interface Run extends On { kind: 'cornice' | 'course'; a: number; b: number; y0: number; h: number; d: number; wall: Surf; cap: Surf; teeth: boolean;   pitch: number; wa: number; wb: number }
interface Pier extends On { kind: 'pier'; a: number; b: number; y0: number; y1: number; d: number; wall: Surf; cap: Surf;   foot: number }
interface Quoin extends On { kind: 'quoin'; next: Edge; reach: number; y0: number; y1: number; stone: Surf; gothic: boolean }
type Part = Run | Pier | Quoin;

export class Framing {
  private grids: Grid[] = [];
  private courses = new Map<Mass, [number, number, number][]>();
  private model: Model; private S: Scheme;
  constructor(model: Model, S: Scheme) { this.model = model; this.S = S; }

  cells(wall: Wall, a: number, bw: number, win: Win, cut: number[], yEnd: number, fh: number) {
    if (!win.mode) return;
    const w = Math.abs(fh - win.floorH) > 0.01 ? { ...win, floorH: fh } : win;
    for (let i = 0; i < cut.length; i++) {
      if (Number.isNaN(cut[i]) || cut[i] > yEnd - 0.01) continue;
      let j = i + 1;
      while (j < cut.length && cut[j] === cut[i]) j++;
      this.grids.push({ wall, win: w, a, bw, n: cut.length, i0: i, i1: j, y0: cut[i], y1: yEnd });
      i = j - 1;
    }
  }
  broken(wall: Wall, a: number, bw: number, n: number, win: Win, i: number, from: number, list: Span[], yEnd: number) {
    for (const [u, v] of [...list, [yEnd, yEnd]]) { if (u > from + 0.01) this.grids.push({ wall, win, a, bw, n, i0: i, i1: i + 1, y0: from, y1: u }); from = Math.max(from, v); }
  }
  course(q: Mass, y: number, h: number, o: number) { const l = this.courses.get(q); if (l) l.push([y, h, o]); else this.courses.set(q, [[y, h, o]]); }

  *draw(m: MeshBuf, from: number, signs: readonly SignSpot[], fine: boolean, paced: boolean): Generator<void> {
    let parts = plans.get(this.model);
    if (!parts) {
      parts = [];
      const model = this.model;
      const masses = model.masses.map((q, i) => [q, model.detail![i]] as [Mass, Detail]).filter(([q, d]) => suits(model, q, d)).sort((x, y) => y[0].area - x[0].area).slice(0, 6);
      if (masses.length) {
        const bins = new Bins(m, from, m.ni);
        for (const [q, d] of masses) {
          if (paced) yield;
          plan(model, this.S, q, d, bins, this.grids, this.courses.get(q) ?? [], signs, parts);
        }
      }
      plans.set(model, parts);
    }
    const start = m.ni, most = (fine ? 5000 : 2000) * 3;
    for (const p of parts) {
      P.on(m, p.e); du = p.du; dv = p.dv; gr = p.gr;
      const rich = fine && m.ni - start < most;
      if (p.kind === 'cornice') cornice(p, rich);
      else if (p.kind === 'course') course(p, rich);
      else if (p.kind === 'pier') pier(p, rich);
      else if (p.kind === 'quoin') quoining(m, p.e, p.next, p.y0, p.y1, p.stone, p.gothic ? 'gothic' : 'classic', p.gr, !rich || p.y1 - p.y0 > 14, () => true, p.reach);
    }
    P.grid = false; m.style = 0; m.bay = 0;
  }
}
const plans = new WeakMap<Model, Part[]>();
export const frameOf = (m: Model): readonly Part[] => plans.get(m) ?? [];

function suits(model: Model, q: Mass, d: Detail) {
  const st = d.style;
  return !ODD.test(q.kind ?? '') && !SKIP.has(st.arch) && !d.hollows?.length && q.y1 - q.y0 > 4.5 && q.y1 - model.base < 26 && q.area > 40
    && (solid(st.wall.s) || solid(st.top?.wall.s ?? 0)) && st.win.mode !== MODE.curtain && st.win.mode !== MODE.ribbon && !st.win.slab && !st.feat.has('crenellation') && !st.feat.has('pilotis');
}

function margin(win: Win): [number, number, number] {
  const t = win.trimBits, sp = win.splay ?? 0;
  return [(t & TRIM.shutters ? Math.min(0.75, win.w / 2 + 0.1) : t & TRIM.surround ? 0.22 : 0.15) + sp, 0.18 + sp, (t & (TRIM.surround | TRIM.keystone) ? 0.42 : 0.3) + sp];
}
function keepGrid(F: Field, win: Win, a: number, bw: number, i0: number, i1: number, y0: number, rows: number) {
  const [side, below, above] = margin(win), cont = win.mode === MODE.ribbon || win.mode === MODE.curtain || win.mode === MODE.store;
  for (let r = 0; r < rows; r++) {
    const y = y0 + r * win.floorH + win.sill, lo = win.trimBits & TRIM.spandrel ? y0 + r * win.floorH : y - below, hi = win.trimBits & TRIM.spandrel ? y0 + (r + 1) * win.floorH : y + win.h + above;
    if (cont) { F.block(a + i0 * bw, a + i1 * bw, lo, hi); continue; }
    for (let i = i0; i < i1; i++) {
      const c = a + (i + 0.5) * bw, l = c - win.w / 2 - side, rr = c + win.w / 2 + side;
      if (win.trimBits & TRIM.spandrel) { F.block(l, rr, lo, hi); continue; }
      F.block(l, rr, y, hi); F.block(l, rr, lo, y, SILL);
    }
  }
}
const rowsOf = (g: Grid) => Math.round((g.y1 - g.y0) / g.win.floorH);

interface Side { w: Wall; F: Field; grids: Grid[]; on: On;   under: number; laid: Span[]; shown: boolean }

function plan(model: Model, S: Scheme, q: Mass, d: Detail, bins: Bins, grids: Grid[], courses: [number, number, number][], signs: readonly SignSpot[], out: Part[]) {
  const st = d.style, flat = d.roof.shape === 'flat', top = q.y1 + (flat ? st.parapet : 0), ground = q.grounded ? model.base || 1e-3 : 0;
  const ws = d.walls.filter((w) => !w.ring), n = ws.length;
  if (n < 3) return;
  const shops = model.shops?.length > 0 || model.tenants?.length > 0 || !!model.cover?.length || model.arch === 'storefront';
  const floor = shops ? Math.max(q.y0, model.base + Math.max(3.6, Math.min(st.ground?.h ?? st.floorH, 6))) : q.y0;
  const crownless = coped(model, S) || !flat || !!d.roof.slab || !!d.roof.skirt || st.cornice > 0.2 || S.era === 'gothic' || st.feat.has('no_cornice') || st.feat.has('balustrade') || st.feat.has('brackets')
    || ws.some((w) => w.fit?.crests.some((g) => g.kind !== 'railing'));
  const lip = crownless ? Infinity : top - (st.cornice > 0 ? 0.25 + st.cornice * 1.5 + 0.05 : 0.3), lipD = st.cornice > 0 ? st.cornice + 0.03 : 0.1;
  const thin = courses.filter((c) => c[2] <= 0.15).map(([y, h]): Span => [y - h / 2 - 0.08, y + h / 2 + 0.1]);
  const street = (w: Wall) => w.front || w.runs.some((r) => r.street);
  const anyStreet = ws.some(street);
  const others = model.masses.filter((o) => o !== q && o.y1 > q.y0 + 0.5 && o.y0 < top && o.box.minX < q.box.maxX + 1 && o.box.maxX > q.box.minX - 1 && o.box.minZ < q.box.maxZ + 1 && o.box.maxZ > q.box.minZ - 1);

  const sides: (Side | null)[] = ws.map((w) => {
    const e = w.e;
    if (w.arc || e.len < 2.5 || !w.runs.some((r) => r.clear > 1.2 && r.hide < top - 1 && !gaveWay(r))) return null;
    const bands = (w.fit?.bands ?? []).filter((b) => b.depth > 0.005 && b.depth <= 0.16 && b.y1 - b.y0 < 0.6);
    const F = new Field(bins, e, q.y0, top, { solid, lip, lipD, thin: bands.length ? [...thin, ...bands.map((b): Span => [b.y0 - 0.08, b.y1 + 0.1])] : thin, thinD: 0.27 });
    if (!F.surfs.length) return null;
    const mine = grids.filter((g) => g.wall === w);
    for (const g of mine) keepGrid(F, g.win, g.a, g.bw, g.i0, g.i1, g.y0, rowsOf(g));
    const f = w.fit;
    if (f) {
      for (const p of f.panels) {
        if (Math.abs(p.depth) > 0.01 || p.glass !== undefined) F.block(p.s0 - 0.1, p.s1 + 0.1, p.y0 - 0.1, p.y1 + 0.1);
        else if (p.win && p.id) keepGrid(F, p.win, p.a, p.bw, 0, p.n, p.base, p.rows);
      }
      for (const b of f.balconies) F.block(b.s0 - 0.15, b.s1 + 0.15, b.y - 0.4, b.y + b.h + 0.1);
      for (const k of f.shades) F.block(k.s0 - 0.1, k.s1 + 0.1, k.y - 0.6, k.y + k.fascia + 0.6);
      for (const b of f.bands) if (b.depth > 0.005) F.block(b.s0, b.s1, b.y0 - 0.05, b.y1 + 0.05, bands.includes(b));
      for (const p of f.portals) F.block(p.s0 - 0.4, p.s1 + 0.4, -1e4, p.top + 0.6);
      for (const b of f.bows) F.block(b.s0 - 0.2, b.s1 + 0.2, b.y0 - 0.3, b.y1 + 0.3);
    }
    for (const t of takenOn(model.cover, e)) F.block(t.a - 0.3, t.b + 0.3, t.lo - 0.3, t.hi + 0.3);
    for (const [a, b] of w.taken) F.block(a, b, -1e4, Math.max(floor, q.y0 + (st.ground?.h ?? st.floorH)) - 0.3);
    for (const g of signs) {
      const dx = g.p[0] - e.a[0], dz = g.p[2] - e.a[1], o = dx * e.nx + dz * e.nz, s = dx * e.tx + dz * e.tz;
      if (o > -0.5 && o < 2 && g.nx * e.nx + g.nz * e.nz > 0.8) F.block(s - g.w / 2 - 0.25, s + g.w / 2 + 0.25, g.p[1] - g.h / 2 - 0.25, g.p[1] + g.h / 2 + 0.25);
    }
    for (const o of model.doors ?? []) if (o.wall === w) {
      const y = o.ground + o.rise + o.h, big = o.kind === 'portico' || o.kind === 'porch', grand = o.kind === 'surround' || o.kind === 'arch';
      const hw = big ? Math.max(o.w, o.span) / 2 + 0.5 : o.w / 2 + (grand ? 1.2 : 0.6);
      F.block(o.s - hw, o.s + hw, -1e4, y + (o.kind === 'arch' ? o.w / 2 + 0.8 : big || grand ? 2.6 : o.kind === 'canopy' || o.kind === 'awning' || o.hood ? 1.3 : 0.6));
    }
    for (const k of model.columns ?? []) if (k.wall === w && k.out < 2.5) for (const s of k.at) F.block(s - k.r - 0.4, s + k.r + 0.4, -1e4, k.y0 + k.h + 1);
    for (const r of w.runs) { if (gaveWay(r) || r.clear < 1.2) F.block(r.s0, r.s1, -1e4, 1e4); else if (r.hide > q.y0) F.block(r.s0, r.s1, -1e4, r.hide + 0.2); }
    if (others.length) {
      const k = Math.ceil(e.len / 0.8), step = e.len / k;
      for (let i = 0; i < k; i++) {
        const s = (i + 0.5) * step, x = e.a[0] + e.tx * s + e.nx * 0.35, z = e.a[1] + e.tz * s + e.nz * 0.35;
        for (const o of others) if (inMass(o, x, z)) F.block(i * step, (i + 1) * step, o.y0 - 0.3, o.y1 + 0.6);
      }
    }
    const under = st.cornice > 0 && w.style.cornice > 0 ? (flat ? top - 0.25 : q.y1 - 0.05) - st.cornice * 1.5 : top;
    return { w, F, grids: mine, on: { e, du: F.du, dv: F.dv, gr: ground }, under, laid: [], shown: street(w) || (!anyStreet && w.runs.some((r) => r.clear > 6)) };
  });
  if (!sides.some(Boolean)) return;

  const mitre = (i: number, j: number) => { const a = ws[i].e, b = ws[j].e; return (b.nx * a.tx + b.nz * a.tz) / Math.max(0.4, 1 + a.nx * b.nx + a.nz * b.nz); };
  const ends = (i: number, open: Span[][], [a, b]: Span): [number, number] => {
    const h = (i + n - 1) % n, j = (i + 1) % n;
    const A = a < 0.01 && open[h].some((r) => r[1] > ws[h].e.len - 0.01), B = b > ws[i].e.len - 0.01 && open[j].some((r) => r[0] < 0.01);
    return [A ? -mitre(i, h) || 1e-6 : 0, B ? mitre(i, j) || 1e-6 : 0];
  };
  const all = sides.flatMap((s) => s?.grids ?? []);

  if (!crownless) {
    let head = top - 2;
    for (const g of all) head = Math.max(head, g.y1 - g.win.floorH + g.win.sill + g.win.h + margin(g.win)[2]);
    const want = (S.era === 'postwar' ? 0.62 : 0.85) + Math.min(0.2, (top - model.base) * 0.008);
    const H = Math.min(want, top - head - 0.05);
    if (H >= Math.max(0.34, top - lip + 0.02)) {
      const y0 = top - H, D = Math.max(lipD + 0.12, Math.min(S.era === 'postwar' ? 0.26 : 0.34, H * 0.42));
      const shop = st.arch === 'storefront';
      const open = sides.map((s): Span[] => {
        if (!s || s.w.style.feat.has('no_cornice') || s.w.style.cornice > 0.2 || (shop && !s.shown)) return [];
        const cut = s.w.fit ? union(s.w.fit.crossings.map(([a, b]): Span => [a - 0.2, b + 0.2])) : [];
        const got = s.F.runs(0, s.w.e.len, y0, top, Math.min(2, s.w.e.len - 0.01), PIPE).flatMap(([a, b]) => outside(a, b, cut)).filter(([a, b]) => b - a > 1.5);
        const free = s.w.runs.reduce((t, r) => t + (r.clear >= 1.2 && r.hide < y0 - 0.2 && !gaveWay(r) ? r.s1 - r.s0 : 0), 0);
        return got.reduce((t, [a, b]) => t + b - a, 0) >= free * 0.7 ? got : [];
      });
      sides.forEach((s, i) => {
        if (!s || !open[i].length) return;
        s.laid = open[i]; s.under = y0;
        for (const r of open[i]) {
          const wall = s.F.at((r[0] + r[1]) / 2, y0 + H / 2) ?? st.wall, [wa, wb] = ends(i, open, r);
          out.push({ ...s.on, kind: 'cornice', a: r[0], b: r[1], y0, h: H, d: D, wall, cap: S.stone || S.era !== 'vernacular' ? stoneOf(st, wall) : wall, teeth: S.teeth, pitch: S.era === 'postwar' ? 0.42 : 0.5, wa, wb });
          s.F.block(r[0], r[1], y0 - 0.1, top);
        }
      });
    }
  }

  const storeys = st.floors + (st.ground ? Math.round(st.ground.h / Math.max(2.2, st.ground.win.floorH)) : 0);
  const ledges: number[] = courses.map(([y, h]) => y + h / 2);
  if (q.grounded && !coped(model, S) && st.floors >= 2 && storeys >= 2 && !st.bands && !st.feat.has('belt') && all.length) {
    const u0 = q.y0 + (st.ground?.h ?? 0);
    const lines: number[] = [];
    if (st.ground && (st.ground.frontOnly || st.ground.street)) lines.push(u0);
    for (let i = 1; i < st.floors; i++) if ((i === 1 && !st.ground) || (S.banded && st.floors <= 4) || (st.floors >= 5 && i === st.floors - 1)) lines.push(u0 + i * st.floorH);
    for (const line of lines) {
      let lo = line - 1.3, hi = line + 1.3;
      for (const g of all) {
        const [, below, above] = margin(g.win);
        for (let r = 0; r < rowsOf(g); r++) {
          const y = g.y0 + r * g.win.floorH + g.win.sill, a = y - below, b = y + g.win.h + above;
          if (b <= line) lo = Math.max(lo, b); else if (a >= line) hi = Math.min(hi, a); else if (b - line < line - a) lo = Math.max(lo, b); else hi = Math.min(hi, a);
        }
      }
      const H = Math.min(0.22, hi - lo - 0.1);
      if (H < 0.16) continue;
      const y0 = hi - H - 0.02;
      if (y0 < floor - 0.5) continue;
      const open = sides.map((s): Span[] => {
        if (!s || y0 + H > s.under - 0.5) return [];
        const L = s.w.e.len, free = union(s.w.runs.filter((r) => r.clear >= 1.2 && r.hide < y0 - 0.2 && !gaveWay(r)).map((r): Span => [r.s0, r.s1]));
        return free.flatMap(([a, b]) => {
          const got = s.F.runs(a, b, y0, y0 + H, 0.5, PIPE | SILL);
          if (b - a < Math.min(3, L - 0.01)) return [];
          if (got.length === 1 && got[0][1] - got[0][0] >= (b - a) - 0.5) return [[a, b] as Span];
          if (got.length === 2 && got[0][0] - a < 0.5 && b - got[1][1] < 0.5 && got[1][0] - got[0][1] < 5 && got.every(([p, q2]) => q2 - p > 4)) return [[a, got[0][1]], [got[1][0], b]] as Span[];
          return [];
        });
      });
      if (open.some((o) => o.length)) ledges.push(y0 + H);
      sides.forEach((s, i) => {
        if (!s) return;
        for (const r of open[i]) {
          const wall = s.F.at((r[0] + r[1]) / 2, y0 + H / 2) ?? st.wall, [wa, wb] = ends(i, open, r);
          out.push({ ...s.on, kind: 'course', a: r[0], b: r[1], y0, h: H, d: 0.09, wall, cap: S.stone ? stoneOf(st, wall) : wall, teeth: false, pitch: 0, wa, wb });
          s.F.block(r[0], r[1], y0, y0 + H + 0.05, true);
        }
      });
    }
  }

  if (!q.grounded || BUSY.some((k) => st.feat.has(k))) return;
  const foot = Math.max(floor, q.y0 + (st.plinthH > 0.15 ? st.plinthH + 0.1 : 0));
  const square = (i: number, j: number) => isConvex(ws[i].e, ws[j].e) && Math.abs(ws[i].e.nx * ws[j].e.nx + ws[i].e.nz * ws[j].e.nz) < 0.2;

  const quoins = () => {
    if (st.feat.has('quoins') || lum(st.wall.c) >= 0.6) return;
    sides.forEach((s, i) => {
      const j = (i + 1) % n, t = sides[j];
      if (!s || !t || !square(i, j) || !(s.shown || t.shown)) return;
      const L = s.w.e.len, up = Math.min(s.under, t.under) - 0.12;
      for (const reach of [0.66, 0.52]) {
        const A = s.F.rise(L - reach, L, foot, up, THIN | PIPE), B = t.F.rise(0, reach, foot, up, THIN | PIPE), y0 = Math.max(A[0], B[0]), y1 = Math.min(A[1], B[1]);
        if (y1 - y0 < 2.6) continue;
        const t0 = st.trim, stone = t0.s !== SURF.metal && !isBrick(t0.s) && lum(t0.c) > 0.45 ? { c: t0.c, s: SURF.dressed } : stoneOf(st, st.wall);
        out.push({ ...s.on, kind: 'quoin', next: t.w.e, reach, y0, y1, stone, gothic: S.era === 'gothic' });
        s.F.block(L - reach - 0.3, L, y0, y1); t.F.block(0, reach + 0.3, y0, y1);
        break;
      }
    });
  };
  if (S.quoins) quoins();
  if (!S.piers) return;
  const before = out.length;
  ledges.sort((p, q2) => p - q2);
  for (const s of sides) {
    if (!s || s.w.runs.every((r) => r.clear < 3) || BUSY.some((k) => s.w.style.feat.has(k))) continue;
    if (!s.shown && (S.era !== 'postwar' || s.w.runs.every((r) => r.clear < 8))) continue;
    const size = (g: Grid) => g.n * g.bw * (g.y1 - g.y0);
    const g = s.grids.filter((x) => x.win.mode === MODE.punched && !x.win.uneven && x.y1 > foot + 2).sort((p, r) => size(r) - size(p))[0];
    if (!g || g.n < 2) continue;
    const hw = Math.min(0.4, (g.bw - g.win.w) / 2 - margin(g.win)[0] - 0.06);
    if (hw < 0.18) continue;
    const d = 0.2, L = s.w.e.len, every = g.n < 4 || g.bw > 4.5 ? 1 : S.piers;
    const at: number[] = [];
    for (let k = 0; k <= g.n; k++) if (!(Math.min(k, g.n - k) % every)) at.push(Math.min(L - hw, Math.max(hw, g.a + k * g.bw)));
    for (const base of [...(shops && foot === floor ? [] : [foot]), ...ledges.filter((y) => y > foot - 0.6 && y > q.y0 + 1.5)]) {
      if (s.under - base < 2.4) break;
      const made: Pier[] = [];
      for (const x of at) {
        const [y0, y1] = s.F.rise(x - hw, x + hw, base, s.under, THIN);
        if (y0 - base > 0.05 || s.under - y1 > 0.45) continue;
        const wall = s.F.at(x, (y0 + y1) / 2);
        if (!wall || s.F.at(x, y0 + 0.3) !== wall || s.F.at(x, y1 - 0.3) !== wall) continue;
        const crowned = s.laid.some(([a, b]) => a <= x - hw + 0.01 && b >= x + hw - 0.01) || (!s.laid.length && s.under < top);
        if (s.laid.length && !crowned) continue;
        const r = s.w.runs.find((r) => r.s0 <= x && r.s1 >= x);
        made.push({ ...s.on, kind: 'pier', a: x - hw, b: x + hw, y0: base === foot && foot > q.y0 && !shops ? base - 0.1 : base, y1: crowned ? s.under + 0.03 : y1, d, wall, cap: S.era === 'formal' ? stoneOf(st, wall) : wall, foot: base - q.y0 < 0.05 ? Math.min(q.y0, r?.g0 ?? q.y0) - 0.8 : NaN });
      }
      if (made.length >= Math.max(2, Math.ceil(at.length * 0.7))) { out.push(...made); break; }
    }
  }
  if (S.era === 'formal' && out.length === before) quoins();
}


const P = new Pen();
let du = 0, dv = 0, gr = 0;

function paint(s: Surf) { P.paint(s); P.m.bay = gr; P.grid = true; P.du = du; P.dv = dv; }

function mould(a: number, b: number, sec: number[][], wa = 0, wb = 0) {
  const A = (o: number) => a - o * wa, B = (o: number) => b + o * wb;
  for (let i = 0; i < sec.length - 1; i++) {
    const [o0, y0, k0 = 1] = sec[i], [o1, y1, k1 = 1] = sec[i + 1], l = Math.hypot(o1 - o0, y1 - y0);
    if (l < 1e-4) continue;
    P.quad([A(o0), y0, o0, B(o0), y0, o0, B(o1), y1, o1, A(o1), y1, o1], 0, -(o1 - o0) / l, (y1 - y0) / l, k0, k1);
  }
  let far = 0, lo = Infinity, hi = -Infinity;
  for (const [o] of sec) far = Math.max(far, o);
  for (const [o, y] of sec) if (o > far * 0.6) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const r0 = Math.min(sec[0][0], sec[sec.length - 1][0]), y0 = sec[0][1], y1 = sec[sec.length - 1][1];
  if (!wa) P.quad([a, y0, r0, a, lo, far, a, hi, far, a, y1, r0], -1, 0, 0, 0.7, 0.9);
  if (!wb) P.quad([b, y1, r0, b, hi, far, b, lo, far, b, y0, r0], 1, 0, 0, 0.7, 0.9);
}

function post(a: number, b: number, y0: number, y1: number, d: number, back = 0, foot = true, sides = 3, top = 0.95) {
  P.front(a, b, y0, y1, d, 1, top);
  if (sides & 1) P.quad([a, y0, back, a, y1, back, a, y1, d, a, y0, d], -1, 0, 0, 0.45, 0.9);
  if (sides & 2) P.quad([b, y0, back, b, y1, back, b, y1, d, b, y0, d], 1, 0, 0, 0.45, 0.9);
  if (foot) P.quad([a, y0, back, b, y0, back, b, y0, d, a, y0, d], 0, -1, 0, 0.3, 0.55);
}

function cornice({ a, b, y0, h: H, d: D, wall, cap, teeth, pitch, wa, wb }: Run, rich: boolean) {
  const Y = (t: number) => y0 + t * H, lid = [0, Y(1) + 0.09, 0.95];
  paint(wall);
  if (teeth && H >= 0.5) {
    const t0 = Y(0.2), t1 = Y(0.55), back = Math.max(D * 0.3, 0.08), out = D * 0.72;
    mould(a, b, [[0, y0, 0.25], [D * 0.45, Y(0.05), 0.65], [D * 0.45, t0, 0.95], [back, t0, 0.6]], wa, wb);
    const L = b - a, n = Math.max(2, Math.round(L / pitch)), step = L / n;
    if (rich) {
      P.front(a - back * wa, b + back * wb, t0, t1, back, 0.2, 0);
      for (let i = 0; i < n; i++) { const x = a + (i + 0.5) * step, w = step * 0.27; post(x - w, x + w, t0, t1, out, back, false, 3, 0.75); }
    } else {
      P.m.style = joints(JOINT.dentil, step); P.du = -a;
      P.front(a - out * wa, b + out * wb, t0, t1, out * 0.85, 0.7, 0.5);
      paint(wall);
    }
    mould(a, b, [[back, t1, 0.15], [D * 0.82, Y(0.6), 0.6], [D * 0.82, Y(0.7), 0.9]], wa, wb);
  } else mould(a, b, [[0, y0, 0.25], [D * 0.55, Y(0.08), 0.65], [D * 0.55, Y(0.4), 0.85]], wa, wb);
  const [o, y] = teeth && H >= 0.5 ? [D * 0.82, Y(0.7)] : [D * 0.55, Y(0.4)];
  paint(cap);
  mould(a, b, [[o, y, 0.3], [D, y + 0.04, 0.75], [D, Y(1) + 0.04, 1], lid], wa, wb);
}

function course({ a, b, y0, h, d, cap, wa, wb }: Run, rich: boolean) {
  paint(cap);
  if (rich && cap.s === SURF.dressed) P.m.style = joints(JOINT.stone, 1.2);
  mould(a, b, [[0, y0, 0.3], [d, y0 + 0.02, 0.75], [d, y0 + h, 1], [0, y0 + h + 0.04, 0.9]], wa, wb);
}

function pier({ a, b, y0, y1, d, wall, cap, foot }: Pier, rich: boolean) {
  const rooted = !Number.isNaN(foot), base = rooted ? foot : y0;
  paint(wall);
  post(a, b, base, y1 - 0.3, d, 0, !rooted, 3, 0.9);
  paint(cap);
  mould(a - 0.04, b + 0.04, rich ? [[0, y1 - 0.36, 0.35], [d + 0.03, y1 - 0.32, 0.7], [d + 0.03, y1 - 0.2, 0.9], [d + 0.06, y1 - 0.16, 0.75], [d + 0.06, y1, 0.9], [0, y1, 0.8]] : [[0, y1 - 0.32, 0.35], [d + 0.05, y1 - 0.28, 0.75], [d + 0.05, y1, 0.9], [0, y1, 0.8]]);
}
