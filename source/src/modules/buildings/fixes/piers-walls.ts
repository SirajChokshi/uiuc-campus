import { outside, union } from '../carve.ts';
import { clearOfPanes } from '../lead-facades/pier-gaps.ts';
import { isBrick, isStone, mixc, SURF, type MeshBuf, type Surf } from '../mesh.ts';
import { type Detail, type Door, type Mass, type Model, type Run, type Wall } from '../model.ts';
import { takenOn } from '../named.ts';
import { factsOf } from '../realism/brickwork.ts';
import { MODE, TRIM, type Style, type Win } from '../style.ts';
import { fitShade, fitStoop, hoodOf, panesOn } from './clearance.ts';
import { carries, clearOf, joinLines, raised, settleAll, type Patch, type Solid, type Stretch, type Upright } from './piers-support.ts';

interface Lettering { p: readonly number[]; nx: number; nz: number; w: number; h: number }
interface Lender { glazed(m: Model, w: Wall, r: Run, taken: boolean): boolean; signs(m: Model): Lettering[] }
let lend: Lender;
export const lendPiers = (l: Lender) => { lend = l; };

let quiet = false;
export function measuring(fn: () => void) { quiet = true; try { fn(); } finally { quiet = false; } }

const cutBy = (w: Wall, p: Patch) => (w.fit?.cuts ?? []).filter((k) => (!k.coat || k.blank) && k.s0 < p.s1 && k.s1 > p.s0 && k.y0 < p.y1 && k.y1 > p.y0);

const footings = (q: Mass, w: Wall, r: Run) => ({ ground: Math.max(r.hide, (r.g0 + r.g1) / 2), rest: w.style.plinthH > 0.15 && !w.taken.length ? q.y0 + w.style.plinthH : -Infinity });

function supportsOn(m: Model, mi: number, w: Wall, r: Run): Solid[] {
  const q = m.masses[mi], d = m.detail![mi], st = d.style, ws = w.style, out: Solid[] = [];
  const put = (s0: number, s1: number, y0: number, y1: number, dep: number) => { if (s1 > r.s0 && s0 < r.s1) out.push({ s0, s1, y0, y1, d: dep }); };
  const across = (y0: number, y1: number, dep: number, s0 = r.s0, s1 = r.s1, more: [number, number][] = []) => {
    const mid = (y0 + y1) / 2;
    for (const [a, b] of outside(s0, s1, union([...more, ...(w.fit?.cuts ?? []).filter((c) => !c.coat && c.y0 < mid && c.y1 > mid).map((c): [number, number] => [c.s0, c.s1])]))) put(a, b, y0, y1, dep);
  };
  const seam = (line: number, lo: Win, hi: Win, h: number, o: number) => {
    let y = line, t = h;
    if (lo.mode === MODE.none || hi.mode === MODE.none) { if (!st.bands) return; }
    else {
      const a = line - lo.floorH + lo.sill + lo.h + (lo.trimBits & (TRIM.lintel | TRIM.keystone) ? 0.26 : 0.05), b = line + hi.sill - 0.15;
      if (b - a <= 0.12) return;
      y = (a + b) / 2; t = Math.min(h, b - a);
    }
    if (w.runs.reduce((n, k) => n + (k.hide > y ? k.s1 - k.s0 : 0), 0) > w.e.len * 0.5) return;
    across(y - t / 2, y + t / 2, o);
  };
  const u0 = q.y0 + (st.ground?.h ?? 0);
  if (st.win.mode !== MODE.curtain) {
    if (st.ground && st.floors > 0 && !st.ground.frontOnly && !st.ground.street) seam(u0, st.ground.win, st.win, 0.4, 0.14);
    if (st.top) seam(u0 + st.floors * st.floorH, st.win, st.top.win, 0.3, 0.1);
  }
  const g = ws.ground, taken = w.taken.some(([a, b]) => b > r.s0 && a < r.s1);
  if (g?.street && ws.floors > 0 && !taken && r.hide <= q.y0 && lend.glazed(m, w, r, false)) across(q.y0 + g.h - 0.1, q.y0 + g.h + 0.2, 0.18);
  let y = q.y0;
  for (const [win, H] of [[g?.win, g?.h ?? 0], [ws.win, ws.floors * ws.floorH], [ws.top?.win, ws.top?.h ?? 0]] as [Win | undefined, number][]) {
    if (win?.mode && win.slab && H > 0) for (let i = 0; i < Math.round(H / win.floorH); i++) {
      const at = y + i * win.floorH, foot = i === 0 && at < q.y0 + 0.01, c = foot ? at + win.slab.t / 2 : at;
      if (!(foot && q.grounded)) across(c - win.slab.t / 2, c + win.slab.t / 2, win.slab.out, r.s0, r.s1, c - win.slab.t / 2 < q.y0 + 4 ? w.taken : []);
    }
    y += H;
  }
  const shade = (k: NonNullable<Door['shade']>) => put(k.s0, k.s1, k.y, k.y + Math.max(k.fascia, 0.25), k.depth);
  const F = w.fit;
  if (F) {
    for (const b of F.bands) if (b.depth > 0.1) across(b.y0, b.y1, b.depth, b.s0, b.s1, b.y0 < q.y0 + 4 ? w.taken : []);
    for (const k of F.shades) shade(k);
    for (const b of F.balconies) if (b.kind !== 'loggia') put(b.s0, b.s1, b.y - Math.max(b.thick, 0.25), b.y, b.depth);
    for (const p of F.panels) if (p.depth > 0.1) put(p.s0, p.s1, q.grounded && p.y0 <= q.y0 + 0.01 ? -1e4 : p.y0, p.y1, p.depth);
  }
  for (const o of m.doors ?? []) if (o.wall === w) {
    if (o.shade) shade(fitShade(m, o));
    else if (o.kind === 'canopy') { const k = hoodOf(m, o); put(o.s - k.hw, o.s + k.hw, k.cy, k.cy + k.th, k.d); }
    else if (o.kind === 'portico' || o.kind === 'porch') { const t = o.ground + o.rise + (o.cols?.h ?? o.h + 0.3); put(o.s - o.span / 2, o.s + o.span / 2, t, t + 0.6, Math.max(0.5, o.depth)); }
  }
  for (const k of m.columns ?? []) if (k.wall === w && k.at.length && !k.door && !k.under && !k.path && k.out > 0) put(k.at[0] - k.r, k.at[k.at.length - 1] + k.r, k.y0 + k.h, k.y0 + k.h + 0.6, k.out + k.r);
  return out;
}

interface Around { stops: Patch[]; panes: Patch[] }
const arounds = new WeakMap<Wall, { cover: unknown; a: Around }>();
const lettered = new WeakMap<Model, { cover: unknown; l: Lettering[] }>();
function signsOf(m: Model) {
  let c = lettered.get(m);
  if (!c || c.cover !== m.cover) lettered.set(m, (c = { cover: m.cover, l: lend.signs(m) }));
  return c.l;
}

function around(m: Model, mi: number, w: Wall): Around {
  const had = arounds.get(w);
  if (had && had.cover === m.cover) return had.a;
  const q = m.masses[mi], stops: Patch[] = [], low = q.y0 + (w.style.ground?.h || w.style.floorH || 3.5);
  const put = (s0: number, s1: number, y0: number, y1: number) => stops.push({ s0, s1, y0, y1 });
  const cov = takenOn(m.cover, w.e);
  for (const k of cov) put(k.a, k.b, k.lo, k.hi);
  for (const [a, b] of w.taken) put(a, b, -1e4, low - 0.05);
  for (const o of m.doors ?? []) {
    if (o.wall !== w) continue;
    const head = o.ground + o.rise + o.h, hw = o.w / 2 + 0.25;
    if (o.shade) { const k = fitShade(m, o); put(k.s0, k.s1, -1e4, k.y + k.fascia + 0.05); }
    else if (o.kind === 'canopy') { const k = hoodOf(m, o); put(o.s - k.hw, o.s + k.hw, -1e4, k.cy + k.th + 0.05); }
    else if (o.kind === 'portico' || o.kind === 'porch' || o.kind === 'vestibule') put(o.s - o.span / 2 - 0.2, o.s + o.span / 2 + 0.2, -1e4, head + (o.kind === 'vestibule' ? 0.6 : 1.8));
    else if (o.kind === 'stoop') { const g = fitStoop(m, o); put(o.s - hw - 0.4, o.s + hw + 0.4, -1e4, head + g.gap + g.th + g.rise); }
    else put(o.s - hw, o.s + hw, -1e4, head + (o.kind === 'arch' ? o.w / 2 + 0.5 : o.kind === 'surround' ? 1.2 : o.kind === 'awning' ? 1 : 0.25));
  }
  const e = w.e;
  for (const g of signsOf(m)) {
    if (g.nx * e.nx + g.nz * e.nz < 0.99) continue;
    const dx = g.p[0] - e.a[0], dz = g.p[2] - e.a[1], s = dx * e.tx + dz * e.tz, out = dx * e.nx + dz * e.nz;
    if (out > -0.2 && out < 1.5 && s > 0 && s < e.len) put(s - g.w / 2 - 0.1, s + g.w / 2 + 0.1, g.p[1] - g.h / 2 - 0.1, g.p[1] + g.h / 2 + 0.1);
  }
  const F = w.fit;
  if (F) {
    for (const c of F.cuts) if (!c.coat || c.blank) put(c.s0, c.s1, c.y0, c.y1);
    for (const k of F.shades) put(k.s0, k.s1, k.y - 0.1, k.y + k.fascia + (k.kind === 'awning' ? 0.9 : 0.05));
    for (const b of F.balconies) put(b.s0, b.s1, b.y - b.thick - 0.1, b.y + 1.2);
    for (const b of F.bows) put(b.s0, b.s1, b.y0, b.y1 + b.lift);
    for (const p of F.portals) put(p.s0 - 0.3, p.s1 + 0.3, -1e4, p.top + 0.4);
  }
  for (const k of m.columns ?? []) if (k.wall === w && k.at.length && !k.door && !k.under && !k.path) put(k.at[0] - k.r, k.at[k.at.length - 1] + k.r, k.y0, k.y0 + k.h + (k.out ? 1 : 0));
  const panes = panesOn(m, mi, w).map((p): Patch => ({ s0: p.s0, s1: p.s1, y0: p.y0, y1: p.y1 }));
  const a = { stops, panes };
  arounds.set(w, { cover: m.cover, a });
  return a;
}

const pad = (p: Patch, k: number): Patch => ({ s0: p.s0, s1: p.s1, y0: p.y0 - k, y1: p.y1 + k });
const stretchOf = (m: Model, mi: number, w: Wall, r: Run, held: Solid[], air = 0.08): Stretch => {
  const A = around(m, mi, w);
  return { ...footings(m.masses[mi], w, r), s0: r.s0, s1: r.s1, ceil: m.masses[mi].y1, stops: A.stops, panes: A.panes.map((p) => pad(p, air)), held, posts: [] };
};

function beamSurf(st: Style): Surf {
  const t = st.trim, masonry = isBrick(st.wall.s) || isStone(st.wall.s);
  if (t.s === SURF.glass) return { c: 0x8c8f91, s: SURF.metal };
  if (masonry && (isBrick(t.s) || t.s === SURF.plain || isStone(t.s))) return { c: isBrick(t.s) ? 0xc4b9a2 : t.c, s: SURF.dressed };
  return distinct(t, st.wall);
}

const tone = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
function distinct(t: Surf, like: Surf): Surf {
  if (isBrick(like.s) && (isBrick(t.s) || (t.s !== SURF.dressed && Math.abs(tone(t.c) - tone(like.c)) < 0.15))) return { c: 0xc4b9a2, s: SURF.dressed };
  if (isBrick(like.s) || Math.abs(tone(t.c) - tone(like.c)) >= 0.12) return t;
  return { c: mixc(like.c, tone(like.c) > 0.55 ? 0x55595c : 0xc8c4bc, 0.45), s: SURF.concrete };
}

function drawBeam(b: MeshBuf, w: Wall, k: Solid, surf: Surf) {
  const cuts = b.cuts, col = b.col, s = b.surf, style = b.style, bay = b.bay;
  b.cuts = null;
  b.paint(surf).relief(w.e, k.s0, k.s1, k.y0, k.y1, k.d);
  b.cuts = cuts; b.col = col; b.surf = s; b.style = style; b.bay = bay;
}

interface Drawn extends Solid { draw(y: number, top: number): void }
interface Fit { spans: (([number, number]) | null | undefined)[]; beams: Solid[] }
const AS_GIVEN: Fit = { spans: [], beams: [] };

const solved = new WeakMap<Run, { cover: unknown; by: Map<string, Fit> }>();
function once(m: Model, r: Run, key: string, make: () => Fit): Fit {
  let c = solved.get(r);
  if (!c || c.cover !== m.cover) solved.set(r, (c = { cover: m.cover, by: new Map() }));
  let v = c.by.get(key);
  if (!v) c.by.set(key, (v = make()));
  return v;
}

function lengths(w: Wall, p: Patch): [number, number][] {
  const cuts = cutBy(w, p);
  if (!cuts.length) return [[p.y0, p.y1]];
  if (!(p.y1 - p.y0 > 2.5 && p.y1 - p.y0 > p.s1 - p.s0)) return [];
  return outside(p.y0, p.y1, union(cuts.map((c): [number, number] => [c.y0, c.y1]))).filter(([a, b]) => b - a > 0.3);
}

export class Row {
  private list: Drawn[] = [];
  standing: Solid[] = [];
  private m: Model; private w: Wall; private r: Run; private mi: number;
  constructor(m: Model, d: Detail, w: Wall, r: Run) { this.m = m; this.w = w; this.r = r; this.mi = m.detail!.indexOf(d); }

  add(s: number, hw: number, y0: number, y1: number, d: number, draw: (y: number, top: number) => void) {
    this.list.push({ s0: s - hw, s1: s + hw, y0, y1, d, draw });
  }

  draw(b: MeshBuf, pilasters = false, behind: Solid[] = []) {
    const { m, w, r, mi } = this, q = m.masses[mi];
    if (!factsOf(m.id).f.includes('x')) this.list = clearOfPanes(m, mi, w, r, this.list, b);
    let F = AS_GIVEN;
    if (this.list.length && !w.arc && !(pilasters && factsOf(m.id).f.includes('x'))) {
      const S = footings(q, w, r);
      if (q.grounded && !quiet && this.list.some((p) => p.y1 - p.y0 > 0.01 && ((w.fit && cutBy(w, p).length) || raised(S, p.y0) || floats(q, r, p.y0))))
        F = once(m, r, this.list.map((p) => `${p.s0.toFixed(2)} ${p.y0.toFixed(2)}`).join(), () => carry(m, mi, w, r, this.list, S, behind));
    }
    this.list.forEach((p, i) => {
      const k = F.spans[i];
      if (k !== null && !pilasters && (k?.[0] ?? p.y0) < q.y0) this.standing.push(k ? { ...p, y1: k[1] } : p);
      if (k === undefined) p.draw(p.y0, p.y1);
      else if (k) { const cuts = b.cuts; b.cuts = null; p.draw(k[0], k[1]); b.cuts = cuts; }
    });
    if (!F.beams.length) return;
    const surf = pilasters && w.style.trim.s !== SURF.glass ? distinct(w.style.trim, w.style.wall) : beamSurf(w.style);
    for (const k of F.beams) drawBeam(b, w, k, surf);
  }
}

const floats = (q: Mass, r: Run, y: number) => y < q.y0 && y > Math.min(r.g0, r.g1) + 0.2;

function carry(m: Model, mi: number, w: Wall, r: Run, list: Drawn[], S: Pick<Stretch, 'ground' | 'rest'>, behind: Solid[]): Fit {
  const spans: Fit['spans'] = [], ups: Upright<number>[] = [], q = m.masses[mi];
  const solid = (w.fit?.cuts ?? []).filter((k) => !k.coat);
  list.forEach((p, i) => {
    if (p.y1 - p.y0 <= 0.01) return;
    const all = lengths(w, p), seen = all.filter(([, b]) => b > S.ground + 0.3).map(([y0, y1]) => ({ s0: p.s0, s1: p.s1, y0, y1, d: p.d }));
    if (!seen.length) return;
    const [line] = joinLines(seen, (g) => clearOf(solid, g));
    const u: Upright<number> = { ...line.at, y1: line.y1, ref: i };
    const sinks = floats(q, r, u.y0);
    if (sinks) u.y0 = Math.min(r.g0, r.g1) - 0.5;
    if (sinks || all.length > 1) spans[i] = [u.y0, u.y1];
    ups.push(u);
  });
  const held = [...supportsOn(m, mi, w, r), ...behind];
  const loose = ups.some((u) => raised(S, u.y0) && !held.some((k) => carries(k, u)));
  if (!loose && !spans.some(Boolean)) return { spans, beams: [] };
  const T: Stretch = loose ? stretchOf(m, mi, w, r, held) : { ...S, s0: r.s0, s1: r.s1, ceil: q.y1, stops: [], panes: [], held, posts: [] };
  const got = settleAll(T, ups, () => stretchOf(m, mi, w, r, held, 0));
  for (const u of got.cut) spans[u.ref] = [u.y0, u.y1];
  for (const v of got.moved) spans[v.u.ref] = [v.y0, v.u.y1];
  for (const u of got.left) spans[u.ref] = null;
  return { spans, beams: got.beams };
}
