import { bare, fitOf, plainWall } from '../fixes/foellinger-kit.ts';
import { clip } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';
import { SURF, edgeAB, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type XZ } from './_api.ts';
import {
  BRASS, CARVE, CORNICE, COURSE, DECK, LEAD, PLINTH, Pen, REVEAL, SLATE, STONE, TRIM, W,
  around, block, curve, gable, lantern, light, loft, pipe, round, sf, spandrel, swell, tudor, wall, type Hole, type Light,
} from './_wesley-campus-ministries-kit.ts';

const N = -299.2, S = -286.9, MID = (N + S) / 2, CX = 240, BAY = 4.05;
const EAVE = 9.5, RIDGE = 15.5, WE = 7.2, DECKY = 10.7, FOOT = -2.6;
const SEAT = -0.42;

const WOOD = sf(0x3b2a1f, SURF.wood);
const OAK = sf(0x4a2c22, SURF.wood);
const DARK = sf(0x1c1b1a);
const UNIT = sf(0xb9bab6, SURF.metal);
const GRILLE = sf(0x8d8f8c, SURF.louver);


function F(p: Pen, d: 'N' | 'E' | 'S' | 'W', at: number, from: number, to: number): W {
  const P = (v: number): XZ => (d === 'N' || d === 'S' ? [v, at] : [at, v]);
  return p.on(edgeAB(P(from), P(to)));
}
const span = (w: W, a: number, b: number): [number, number] => { const s = w.t(a), t = w.t(b); return s < t ? [s, t] : [t, s]; };


interface Solid { x0: number; x1: number; z0: number; z1: number; e: number; top: number;   k: Partial<Record<'W' | 'E' | 'N' | 'S', number>>; deck?: boolean }
type Plane = (x: number, z: number) => number;

function planes(r: Solid): Plane[] {
  const out: Plane[] = [() => r.top];
  if (r.k.W) out.push((x) => r.e + r.k.W! * (x - r.x0));
  if (r.k.E) out.push((x) => r.e + r.k.E! * (r.x1 - x));
  if (r.k.N) out.push((_x, z) => r.e + r.k.N! * (z - r.z0));
  if (r.k.S) out.push((_x, z) => r.e + r.k.S! * (r.z1 - z));
  return out;
}
const heightOf = (ps: Plane[], x: number, z: number) => Math.min(...ps.map((f) => f(x, z)));

function prismRoof(axis: 'x' | 'z', x0: number, x1: number, z0: number, z1: number, e: number, top: number, hip: Solid['k'] = {}): Solid {
  const k = (top - e) / ((axis === 'x' ? z1 - z0 : x1 - x0) / 2);
  return { x0, x1, z0, z1, e, top, k: axis === 'x' ? { N: k, S: k, ...hip } : { W: k, E: k, ...hip } };
}

const G_NE = 10.62, G_EN = 10.15, G_SE = 10.55, G_NS = 10.6, G_CT = 9.9, G_W = 10.62;
const WG = 2.75, WG_TOP = 13.2;
const LINK_E = 3.6, LINK_T = 6.8, ADD = 6.0;

const ROOFS: Record<number, Solid[]> = {
  0: [prismRoof('x', 236, 244, N, S, EAVE, RIDGE)],
  5: [prismRoof('x', 222, 236, N, S, EAVE, RIDGE), prismRoof('z', CX - 2 * BAY - WG, CX - 2 * BAY + WG, N, MID, EAVE, WG_TOP)],
  6: [prismRoof('x', 244, 258, N, S, EAVE, RIDGE), prismRoof('z', CX + 2 * BAY - WG, CX + 2 * BAY + WG, N, MID, EAVE, WG_TOP)],
  1: [
    { x0: 217.2, x1: 225.9, z0: -309.5, z1: -279.5, e: WE, top: DECKY, k: { W: 1.2, E: 1.2, S: 1.2 }, deck: true },
    prismRoof('x', 213, 225.9, -312.9, -306.1, WE, G_W),
  ],
  2: [
    { x0: 254.3, x1: 264.2, z0: -307.7, z1: -281.4, e: WE, top: DECKY, k: { W: 1.2, E: 1.2, S: 1.2 }, deck: true },
    prismRoof('z', 254.3, 260.5, -311.9, -307.7, WE, G_NS),
    prismRoof('x', 257.4, 266.2, -310.6, -304.8, WE, G_NE),
    prismRoof('x', 260, 266.2, -304.8, -299.8, WE, G_EN),
    prismRoof('x', 254.3, 259, -303.4, -299.2, WE, G_CT),
    prismRoof('x', 258, 266.75, -287.6, -281.4, WE, G_SE),
    prismRoof('z', 254.3, 260.5, -285, -279.1, WE, G_NS),
  ],
  3: [prismRoof('x', 204.9, 219.5, -308.15, -301.6, LINK_E, LINK_T)],
  4: [{ x0: 260.5, x1: 264.8, z0: -281.4, z1: -279.1, e: ADD, top: ADD, k: {}, deck: true }],
};

function roofPlan(m: Model, i: number, list: Solid[]): RoofPlan {
  const q = m.masses[i], base = m.base, all = list.map(planes);
  const flatY = list.find((r) => r.deck)?.top ?? list[0].e;
  const R: RoofPlan = {
    shape: 'gabled', lopsided: true, decked: true, eave: q.y1, top: base + Math.max(...list.map((r) => r.top)),
    faces: [], walls: [], flat: [], flatY: base + flatY, ridges: [], eaves: [], box: m.detail![i].roof.box,
    heightAt: (x, z) => {
      let h = -Infinity;
      list.forEach((r, j) => { if (x >= r.x0 - 0.01 && x <= r.x1 + 0.01 && z >= r.z0 - 0.01 && z <= r.z1 + 0.01) h = Math.max(h, heightOf(all[j], x, z)); });
      return h > -Infinity ? base + h : q.y1;
    },
  };
  list.forEach((r, j) => {
    const ps = all[j], rect: XZ[] = [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];
    const pieces = ps.map((f, a) => ps.reduce((poly, g, b) => (a === b || poly.length < 3 ? poly : clip(poly, ([x, z]) => g(x, z) - f(x, z) - (b < a ? 1e-6 : 0))), rect));
    pieces.forEach((poly, a) => {
      if (poly.length < 3) return;
      let area = 0;
      poly.forEach(([x, z], n) => { const [u, v] = poly[(n + 1) % poly.length]; area += x * v - u * z; });
      if (Math.abs(area) < 0.01) return;
      if (a === 0 && r.deck) R.flat.push([poly]);
      else R.faces.push(poly.map(([x, z]): P3 => [x, base + ps[a](x, z), z]));
    });
    const sides: [XZ, XZ][] = [[[r.x0, r.z1], [r.x1, r.z1]], [[r.x1, r.z1], [r.x1, r.z0]], [[r.x1, r.z0], [r.x0, r.z0]], [[r.x0, r.z0], [r.x0, r.z1]]];
    for (const [a, b] of sides) {
      const e = edgeAB(a, b), ts = new Set<number>([0, e.len]);
      for (const poly of pieces) for (const [x, z] of poly) {
        if (Math.abs((x - a[0]) * e.nx + (z - a[1]) * e.nz) < 1e-4) ts.add(Math.round(((x - a[0]) * e.tx + (z - a[1]) * e.tz) * 1e4) / 1e4);
      }
      const cut = [...ts].sort((u, v) => u - v), at = (t: number, h: number): P3 => [a[0] + e.tx * t - e.nx * 0.04, base + h, a[1] + e.tz * t - e.nz * 0.04];
      const H = (t: number) => heightOf(ps, a[0] + e.tx * t, a[1] + e.tz * t);
      for (let n = 0; n + 1 < cut.length; n++) {
        const t0 = cut[n], t1 = cut[n + 1], h0 = H(t0), h1 = H(t1);
        if (t1 - t0 < 0.01 || Math.max(h0, h1) - r.e < 0.01) continue;
        const pts = [at(t0, r.e), at(t1, r.e)];
        if (h1 - r.e > 0.005) pts.push(at(t1, h1));
        if (h0 - r.e > 0.005) pts.push(at(t0, h0));
        R.walls.push({ e, pts, surf: STONE });
      }
    }
  });
  return R;
}


const L = (w: W, v: number, width: number, h0: number, h1: number, n = 2, o: Partial<Light> = {}): Light => ({ c: w.t(v), w: width, h0, h1, n, ...o });
const up = (w: W, v: number, n = 2, o: Partial<Light> = {}) => L(w, v, 0.62 * n, 4.45, 6.15, n, o);
const low = (w: W, v: number, n = 2, o: Partial<Light> = {}) => L(w, v, 0.62 * n, 1.15, 3.05, n, { hood: true, ...o });

function minus(a: number, b: number, gaps: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let t = a;
  for (const [g0, g1] of [...gaps].sort((u, v) => u[0] - v[0])) { if (g0 > t) out.push([t, Math.min(g0, b)]); t = Math.max(t, g1); }
  if (b > t) out.push([t, b]);
  return out.filter(([u, v]) => v - u > 0.02);
}

interface Run { gaps?: [number, number][];   out?: [boolean, boolean]; foot?: number; plinth?: number; eave?: [number, number][] | false }

function face(w: W, a: number, b: number, top: number, ls: Light[], r: Run = {}, holes: Hole[] = []) {
  const [s0, s1] = span(w, a, b);
  wall(w, s0, s1, r.foot ?? FOOT, top, ls, holes);
  if (w.p.lod > 1) return;
  const [o0, o1] = r.out ?? [false, false];
  const pl = r.plinth ?? 0.55;
  if (pl > 0 && r.foot === undefined) {
    w.use(PLINTH);
    for (const [u, v] of minus(s0, s1, [...(r.gaps ?? []), ...holes.map((h): [number, number] => [h.s0, h.s1])])) {
      w.run(u - (o0 && u === s0 ? 0.08 : 0), v + (o1 && v === s1 ? 0.08 : 0), pl, [[0.08, -2.6], [0.08, -0.06], [0, 0.04]]);
    }
  }
  if (r.eave !== false) eaves(w, s0, s1, top, r.eave ?? []);
}

function eaves(w: W, s0: number, s1: number, top: number, gaps: [number, number][] = []) {
  if (w.p.lod > 1) return;
  w.use(TRIM);
  for (const [u, v] of minus(s0, s1, gaps)) {
    w.run(u, v, top, EAVE_P);
    if (w.p.near) { w.use(LEAD).box(u + 0.02, v - 0.02, top - 0.04, top + 0.1, -0.05, 0.23); w.use(TRIM); }
  }
}
const EAVE_P: XZ[] = [[0, -0.34], [0.07, -0.34], [0.07, -0.24], [0.2, -0.12], [0.2, 0], [-0.02, 0.02]];

function course(w: W, a: number, b: number, h: number, gaps: [number, number][] = []) {
  if (w.p.lod > 1) return;
  const [s0, s1] = span(w, a, b);
  w.use(TRIM);
  for (const [u, v] of minus(s0, s1, gaps)) w.run(u, v, h, COURSE);
}

function peak(w: W, a: number, b: number, h: number, top: number, o: Parameters<typeof gable>[5] = {}) {
  const [s0, s1] = span(w, a, b);
  gable(w, s0, s1, h, top + 0.08, o);
}

function applied(w: W, l: Light) {
  const p = w.p, s0 = l.c - l.w / 2, s1 = l.c + l.w / 2, n = l.n ?? 1;
  if (p.lod > 0) { light(w, l, 0, 7); return; }
  const t = 0.14, d = 0.14;
  w.use(TRIM);
  w.box(s0 - t, s0, l.h0, l.h1, 0, d, 3); w.box(s1, s1 + t, l.h0, l.h1, 0, d, 3);
  w.box(s0 - t, s1 + t, l.h1, l.h1 + t, 0, d);
  w.box(s0 - t - 0.05, s1 + t + 0.05, l.h0 - 0.13, l.h0, 0, d + 0.06);
  const pitch = l.w / n;
  for (let i = 0; i < n; i++) w.glass(s0 + i * pitch, s0 + (i + 1) * pitch, l.h0, l.h1, 0.02, 300 + Math.abs(Math.round(w.e.a[0])), 2);
  w.use(TRIM);
  for (let i = 1; i < n; i++) w.box(s0 + i * pitch - 0.06, s0 + i * pitch + 0.06, l.h0, l.h1, 0.02, d - 0.03, 3);
  for (const y of l.tr ?? []) w.box(s0, s1, y - 0.06, y + 0.06, 0.02, d - 0.04, 4);
}

function roundel(w: W, c: number, h: number, r: number, o = 0) {
  if (!w.p.near) return;
  w.use(TRIM).disc(c, h, r, o, o + 0.07, 14);
  w.use(CARVE).disc(c, h, r * 0.72, o + 0.07, o + 0.1, 12);
  if (w.p.close) w.use(TRIM).prism([[c - r * 0.35, h + r * 0.4], [c + r * 0.35, h + r * 0.4], [c + r * 0.3, h - r * 0.1], [c, h - r * 0.45], [c - r * 0.3, h - r * 0.1]], o + 0.1, o + 0.15);
}

function shield(w: W, c: number, h: number, r: number, o = 0) {
  if (!w.p.near) return;
  w.use(CARVE).prism([[c - r, h + r], [c + r, h + r], [c + r * 0.9, h - r * 0.2], [c, h - r * 1.2], [c - r * 0.9, h - r * 0.2]], o, o + 0.07);
  if (w.p.close) {
    w.use(TRIM);
    w.strut([c - r * 0.6, h - r * 0.1], [c, h + r * 0.5], r * 0.3, o + 0.07, o + 0.1);
    w.strut([c, h + r * 0.5], [c + r * 0.6, h - r * 0.1], r * 0.3, o + 0.07, o + 0.1);
  }
}

const canted = (c: number, hw: number, d: number, k = d * 0.8): XZ[] => [[c - hw, 0], [c - hw + k, d], [c + hw - k, d], [c + hw, 0]];

function bayWalls(w: W, plan: XZ[], h0: number, h1: number, rows: [number, number, Partial<Light>][], counts: number[], surf: Surf = STONE) {
  around(w, plan).forEach((e: Edge, i) => {
    const f = w.p.on(e), n = counts[i];
    const width = Math.min(e.len - 0.3, n * 0.7);
    wall(f, 0, e.len, h0, h1, n ? rows.map(([a, b, o]): Light => ({ c: e.len / 2, w: width, h0: a, h1: b, n, sur: 0, d: 0.16, ...o })) : [], [], 0, surf);
  });
}

function oriel(w: W, plan: XZ[], h0: number, h1: number, rows: [number, number, Partial<Light>][], counts: number[], drop = 0.8) {
  const p = w.p;
  bayWalls(w, plan, h0, h1, rows, counts);
  w.use(TRIM);
  const d = Math.max(...plan.map((q) => q[1]));
  const tuck = (k: number): XZ[] => plan.map(([s, o]): XZ => [s + (plan[0][0] + plan[plan.length - 1][0] - 2 * s) * 0.5 * (1 - k) * 0.5, o * k]);
  if (p.lod > 1) { loft(w, tuck(0.2), h0 - drop, plan, h0); }
  else {
    block(w, plan, h0 - 0.12, h0 + 0.06, false, true, 0.06);
    loft(w, tuck(0.75), h0 - drop * 0.45, plan, h0 - 0.12);
    loft(w, tuck(0.3), h0 - drop, tuck(0.75), h0 - drop * 0.45);
    w.poly(tuck(0.3).map(([s, o]): P3 => [s, h0 - drop, o]), [0, -1, 0]);
    if (p.near) {
      const [a, b] = [plan[1][0], plan[2][0]], n = Math.max(3, Math.round((b - a) / 0.5));
      for (let i = 0; i <= n; i++) {
        const s = a + 0.1 + ((b - a - 0.2) * i) / n;
        w.box(s - 0.09, s + 0.09, h0 - drop * 0.5, h0 - 0.12, 0, d - 0.02, 2);
        w.box(s - 0.08, s + 0.08, h0 - drop * 0.85, h0 - drop * 0.5, 0, d * 0.7, 2);
      }
    }
    block(w, plan, h1 - 0.18, h1, true, true, 0.08);
  }
  w.use(LEAD).poly(plan.map(([s, o]): P3 => [s, h1 + 0.01, o]), [0, 1, 0]);
}

function pinnacle(w: W, s: number, o: number, h0: number, h1: number, r = 0.16) {
  const [x, z] = w.xz(s, o), p = w.p;
  p.use(TRIM).box(x - r, x + r, z - r, z + r, h0, h1);
  if (p.near) p.box(x - r - 0.04, x + r + 0.04, z - r - 0.04, z + r + 0.04, h1, h1 + 0.1, true);
}

function buttress(w: W, c: number, hw: number, h1: number, d: number) {
  if (w.p.lod > 1) return;
  w.use(STONE).box(c - hw, c + hw, FOOT, h1, 0, d, 3);
  w.use(TRIM).poly([[c - hw, h1, d], [c + hw, h1, d], [c + hw, h1 + d, 0], [c - hw, h1 + d, 0]], [0, 1, 1]);
  for (const k of [-1, 1]) w.poly([[c + k * hw, h1, 0], [c + k * hw, h1, d], [c + k * hw, h1 + d, 0]], [k, 0, 0]);
}

function stack(p: Pen, x: number, z: number, sx: number, sz: number, h0: number, band: number, top: number) {
  const B = (g: number, a: number, b: number, under = false) => p.box(x - sx / 2 - g, x + sx / 2 + g, z - sz / 2 - g, z + sz / 2 + g, a, b, under);
  p.use(STONE); B(0.12, h0, band); B(0, band, top - 0.3);
  p.use(TRIM);
  B(0.2, band - 0.1, band + 0.15, true);
  B(0.12, top - 0.35, top, true);
  if (p.near) {
    B(0.05, top - 0.6, top - 0.35, true);
    p.use(DARK); B(-0.2, top, top + 0.02);
    p.use(CARVE);
    const a = band + 0.7, b = top - 1.1;
    if (b - a > 1) {
      const along = sx > sz;
      for (const k of [-1, 1]) {
        if (along) p.box(x - sx * 0.22, x + sx * 0.22, z + k * sz / 2 - 0.03, z + k * sz / 2 + 0.03, a, b, true);
        else p.box(x + k * sx / 2 - 0.03, x + k * sx / 2 + 0.03, z - sz * 0.22, z + sz * 0.22, a, b, true);
      }
    }
  }
}


interface Gate { c: number; hw: number; floor: number; head: number }
function gate(w: W, o: Door | undefined): Gate | undefined {
  if (!o) return undefined;
  const e = o.wall.e, x = e.a[0] + e.tx * o.s, z = e.a[1] + e.tz * o.s, floor = o.ground + o.rise - w.p.base;
  return { c: w.t(Math.abs(w.e.tx) > 0.5 ? x : z), hw: o.w / 2, floor, head: floor + o.h };
}
const gateHole = (g: Gate): Hole => ({ s0: g.c - g.hw, s1: g.c + g.hw, h0: FOOT, h1: g.head });

function portal(w: W, g: Gate, rise: number, f: (u: number) => number, face0: number, band: number, fill: Surf = TRIM, wood: Surf = WOOD) {
  const p = w.p, { c, hw, floor, head } = g, back = SEAT + 0.1, n = p.close ? 20 : p.near ? 12 : 6;
  const spring = head - rise, arch = curve(c, hw, spring, rise, n, f);
  if (p.lod > 0) {
    if (p.lod > 1) return;
    w.use(wood).quad(c - hw, c + hw, floor, head, 0.03);
    w.use(TRIM);
    spandrel(w, arch, head + 0.02, 0.03, 0.06);
  } else {
    w.use(REVEAL);
    w.side(c - hw, FOOT, head, back - 0.02, face0, 1); w.side(c + hw, FOOT, head, back - 0.02, face0, -1);
    w.shelf(c - hw, c + hw, head, back - 0.02, face0, -1);
    w.use(wood);
    spandrel(w, arch, head, back + 0.005, back + 0.08);
    w.use(TRIM);
    spandrel(w, arch, head, back + 0.08, face0);
  }
  w.use(PLINTH).box(c - hw - 0.35, c + hw + 0.35, FOOT, floor + 0.07, p.near ? back : 0, 0.55, 1);
  w.use(TRIM);
  const outer = curve(c, hw + band, spring, rise + band, n, f);
  w.ring(arch, outer, 0, face0 + 0.08);
  w.use(fill);
  spandrel(w, outer.map(([x, y]): XZ => [x, Math.min(y, head)]), head, 0, face0);
  w.use(TRIM);
  for (const k of [-1, 1]) w.box(c + k * hw, c + k * (hw + band), floor, spring, 0, face0 + 0.08, 3);
}

function blindDoor(w: W, c: number) {
  const p = w.p, hw = 0.6, g = w.g(c, 1.5), fl = 0.75, head = fl + 2.2;
  if (p.lod > 1) return;
  w.use(WOOD).quad(c - hw, c + hw, fl, head, 0.03);
  w.use(TRIM);
  for (const k of [-1, 1]) w.box(c + k * hw, c + k * (hw + 0.22), fl, head, 0, 0.2, 3);
  w.box(c - hw - 0.22, c + hw + 0.22, head, head + 0.3, 0, 0.2);
  w.run(c - hw - 0.4, c + hw + 0.4, head + 0.3, [[0, 0], [0.3, 0], [0.3, 0.1], [0, 0.18]]);
  for (const k of [-1, 1]) w.box(c + k * (hw + 0.28), c + k * (hw + 0.4), head - 0.25, head + 0.3, 0, 0.28, 2);
  w.use(PLINTH);
  const n = Math.max(1, Math.round((fl - g) / 0.17));
  for (let i = 0; i < n; i++) w.box(c - 1, c + 1, FOOT, fl - (i * (fl - g)) / n, 0, 0.9 + i * 0.3, 1);
  if (p.near) { w.use(BRASS).box(c + 0.35, c + 0.42, fl + 1, fl + 1.15, 0.03, 0.09); lantern(w, c, head + 0.75, 0, 0.9); }
}


function north(p: Pen, door: Door | undefined) {
  const w = F(p, 'N', N, 258, 222), g = gate(w, door)!;
  const ls: Light[] = [];
  for (const k of [-3, -1, 1, 3]) {
    const x = CX + k * BAY;
    ls.push(L(w, x, 1.3, 4.9, 8.0, 2, { tr: [6.75], arch: true, hood: true, sur: 0.14 }));
    ls.push(L(w, x, 1.1, 1.3, 2.5, 2, { sur: 0.1 }));
  }
  for (const k of [-2, 2]) ls.push(L(w, CX + k * BAY, 1.9, 1.2, 2.55, 3, { arch: true }));
  face(w, 225.9, 254.3, EAVE, ls, { eave: false, gaps: [[g.c - 1.5, g.c + 1.5]] }, [gateHole(g)]);
  face(w, 222, 225.9, EAVE, [], { foot: WE - 0.5, eave: false });
  face(w, 254.3, 258, EAVE, [], { foot: WE - 0.5, eave: false });
  course(w, 225.9, 254.3, 3.0, [[g.c - 1.6, g.c + 1.6]]);

  if (p.lod < 2) {
    const gaps = [span(w, CX - 2 * BAY - WG, CX - 2 * BAY + WG), span(w, CX + 2 * BAY - WG, CX + 2 * BAY + WG)];
    for (const [u, v] of minus(0, w.len, gaps)) {
      w.use(TRIM).run(u, v, EAVE, CORNICE);
      if (p.near) w.use(CARVE).box(u, v, EAVE - 0.95, EAVE - 0.42, 0, 0.04, 2);
      if (p.close) {
        w.use(TRIM);
        const n = Math.floor((v - u) / 0.9);
        for (let i = 0; i < n; i++) {
          const s = u + ((i + 0.5) * (v - u)) / n;
          w.prism([[s - 0.22, EAVE - 0.5], [s + 0.22, EAVE - 0.5], [s, EAVE - 0.88]], 0.04, 0.12);
        }
      }
    }
  }
  for (const k of [-1.5, 0.5]) pipe(w, w.t(CX + k * BAY), EAVE - 0.42);

  const { c, hw, floor, head } = g;
  portal(w, g, hw, round, 0.2, 0.24);
  if (p.lod < 2) {
    const J = hw + 0.24, O = 1.55, ent = head + 0.28;
    w.use(TRIM);
    for (const k of [-1, 1]) {
      w.box(c + k * J, c + k * O, FOOT, ent, 0, 0.2, 3);
      w.box(c + k * (J + 0.1), c + k * (O - 0.06), floor, ent, 0.2, 0.32, 3);
      w.box(c + k * (J + 0.04), c + k * O, floor, floor + 0.45, 0.2, 0.38, 1);
    }
    w.box(c - J, c + J, head, ent, 0, 0.2, 6);
    w.box(c - O, c + O, ent, ent + 0.22, 0, 0.36);
    w.box(c - O - 0.12, c + O + 0.12, ent + 0.22, ent + 0.34, 0, 0.48);
    const y = ent + 0.34, R = O + 0.05, rise = 0.68;
    w.use(CARVE).prism([[c - R, y], [c + R, y], [c, y + rise]], 0, 0.36);
    w.use(TRIM);
    w.strut([c - R - 0.1, y + 0.02], [c, y + rise + 0.06], 0.16, 0, 0.5);
    w.strut([c + R + 0.1, y + 0.02], [c, y + rise + 0.06], 0.16, 0, 0.5);
    if (p.near) {
      w.prism([[c - 0.12, head - 0.12], [c + 0.12, head - 0.12], [c + 0.18, ent], [c - 0.18, ent]], 0.2, 0.36);
      shield(w, c, y + 0.27, 0.22, 0.36);
      w.use(TRIM);
      for (const k of [-1, 1]) {
        w.strut([c + k * 0.3, y + 0.27], [c + k * 0.95, y + 0.1], 0.12, 0.36, 0.42);
        if (p.close) for (let i = 0; i < 4; i++) w.disc(c + k * (0.42 + i * 0.16), y + 0.27 - i * 0.055, 0.07, 0.36, 0.45, 6);
        w.disc(c + k * (hw - 0.05), head + 0.05, 0.1, 0.2, 0.27, 8);
      }
    }
    for (const k of [-1, 1]) lantern(w, c + k * 1.32, 2.2, 0.32, 1.1);
  }

  const mid = canted(c, 1.75, 0.95, 0.75);
  oriel(w, mid, 4.95, 9.75, [[5.45, 8.4, { tr: [7.2], arch: true }]], [1, 3, 1], 0.55);
  if (p.near) { const f = p.on(around(w, mid)[1]); shield(f, f.len / 2, 9.0, 0.28); }

  for (const k of [-2, 2]) {
    const x = CX + k * BAY, s = w.t(x);
    peak(w, x - WG, x + WG, EAVE, WG_TOP);
    const plan = canted(s, 2.25, 0.85, 0.6);
    oriel(w, plan, 4.1, 9.3, [[4.8, 8.2, { tr: [6.8], arch: true }]], [1, 4, 1], 1.0);
    if (p.lod < 2) {
      for (const [a, o] of [[plan[1][0] + 0.1, 0.72], [plan[2][0] - 0.1, 0.72], [s - 0.75, 0.72], [s + 0.75, 0.72]]) pinnacle(w, a, o, 9.3, 10.1);
      w.use(TRIM).box(plan[1][0] + 0.2, plan[2][0] - 0.2, 9.3, 9.7, 0.6, 0.8, 1);
    }
    applied(w, { c: s, w: 1.1, h0: 10.0, h1: 11.2, n: 2 });
    if (p.near) { const f = p.on(around(w, plan)[1]); shield(f, f.len / 2, 8.75, 0.24); shield(f, f.len / 2, 4.42, 0.16); }
  }
}

function south(p: Pen) {
  const w = F(p, 'S', S, 222, 258), ls: Light[] = [];
  for (const k of [-3, -1, 0, 1, 3]) {
    const x = CX + k * BAY;
    ls.push(L(w, x, 1.95, 1.25, 3.35, 3, { arch: true, sur: 0.16 }));
    ls.push(L(w, x, 1.95, 5.3, 8.2, 3, { tr: [7.1], arch: true, sur: 0.16 }));
  }
  face(w, 225.9, 254.3, EAVE, ls, { eave: false });
  face(w, 222, 225.9, EAVE, [], { foot: WE - 0.5, eave: false });
  face(w, 254.3, 258, EAVE, [], { foot: WE - 0.5, eave: false });
  eaves(w, 0, w.len, EAVE);
  course(w, 225.9, 254.3, 4.2);
  if (p.lod < 2) { const [a, b] = span(w, 225.9, 254.3); w.use(TRIM).run(a, b, 3.85, [[0, 0], [0.06, 0], [0.06, 0.1], [0, 0.12]]); }
  for (const k of [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5]) {
    const s = w.t(CX + k * BAY);
    buttress(w, s, 0.28, 3.9, 0.4);
    if (p.lod < 2) w.use(TRIM).box(s - 0.2, s + 0.2, 4.4, EAVE - 0.34, 0, 0.12, 3);
  }
  for (const k of [-2, 2]) {
    const x = CX + k * BAY, s = w.t(x);
    w.use(STONE).box(s - 1.2, s + 1.2, FOOT, EAVE + 0.6, 0, 0.35, 1);
    if (p.lod < 2) {
      w.use(TRIM).run(s - 1.3, s + 1.3, 4.2, COURSE.map(([o, y]): XZ => [o + 0.35, y]));
      w.box(s - 1.3, s + 1.3, EAVE + 0.5, EAVE + 0.75, -0.1, 0.45);
      w.use(PLINTH).box(s - 1.28, s + 1.28, FOOT, 0.55, 0, 0.43, 1);
    }
    roundel(w, s, 2.4, 0.5, 0.35); shield(w, s, 7.0, 0.4, 0.35);
    stack(p, x, S - 0.75, 1.9, 1.1, 8, 12.6, 16.6);
  }
  pipe(w, w.t(CX - 2 * BAY + 1.5), EAVE - 0.34); pipe(w, w.t(CX + 2 * BAY - 1.5), EAVE - 0.34);
}

function ends(p: Pen) {
  peak(F(p, 'W', 222, N, S), N, S, EAVE, RIDGE, { from: WE - 0.5 });
  peak(F(p, 'E', 258, S, N), N, S, EAVE, RIDGE, { from: WE - 0.5 });
  stack(p, 221.9, MID, 1.7, 3.0, 9, 17.5, 24.5);
}


const BAYC = -307.75;
const eastBay = (w: W) => canted(w.t(BAYC), 2.3, 1.15, 0.95);

function eastWing(p: Pen, door: Door | undefined) {
  const r1 = F(p, 'S', -299.8, 264.2, 266.2);
  const w = F(p, 'E', 266.2, -299.8, -310.6), g = gate(w, door)!;
  face(w, -299.8, -310.6, WE, [L(w, -302.3, 1.5, 3.75, 6.75, 2, { tr: [5.6], sur: 0.14, mull: 0.16 })], { out: [true, true], eave: false, gaps: [[g.c - 1.4, g.c + 1.4]] }, [gateHole(g)]);
  peak(w, -310.6, -304.8, WE, G_NE); peak(w, -304.8, -299.8, WE, G_EN);
  pipe(w, w.t(-304.8), WE - 0.3); pipe(r1, r1.t(265.85), WE - 0.1);

  portal(w, g, 0.5, tudor, 0.1, 0.22, CARVE, OAK);
  if (p.lod < 2) {
    const J = g.hw + 0.22, T = g.head + 0.4;
    w.use(CARVE);
    for (const k of [-1, 1]) w.box(g.c + k * J, g.c + k * (J + 0.12), g.floor, T, 0, 0.1, 3);
    w.box(g.c - J, g.c + J, g.head, T, 0, 0.1, 6);
    w.use(TRIM);
    const H = J + 0.24;
    w.run(g.c - H, g.c + H, T, [[0, 0], [0.24, 0], [0.24, 0.1], [0, 0.2]]);
    for (const k of [-1, 1]) {
      w.box(g.c + k * (H - 0.12), g.c + k * H, g.head - 0.5, T, 0, 0.22, 2);
      w.box(g.c + k * (H - 0.16), g.c + k * (H + 0.04), g.head - 0.68, g.head - 0.5, 0, 0.25);
    }
    if (p.near) {
      for (const k of [-1, 1]) shield(w, g.c + k * (g.hw + 0.02), g.head + 0.17, 0.12, 0.1);
      for (const k of [-1, 1]) {
        const m = g.c + k * 0.4;
        w.glass(m - 0.09, m + 0.09, g.floor + 1.35, g.floor + 1.95, SEAT + 0.11, 11, 0);
        w.use(OAK);
        for (const q of [-1, 1]) w.box(m + q * 0.09, m + q * 0.13, g.floor + 1.31, g.floor + 1.99, SEAT + 0.1, SEAT + 0.14, 3);
        w.box(m - 0.13, m + 0.13, g.floor + 1.31, g.floor + 1.35, SEAT + 0.1, SEAT + 0.145);
        w.box(m - 0.13, m + 0.13, g.floor + 1.95, g.floor + 1.99, SEAT + 0.1, SEAT + 0.145);
      }
    }
  }

  const plan = eastBay(w);
  bayWalls(w, plan, FOOT, 7.5, [[1.15, 3.2, { arch: true }], [4.6, 6.75, { arch: true }]], [1, 3, 1]);
  w.use(LEAD).poly(plan.map(([s, o]): P3 => [s, 7.3, o]), [0, 1, 0]);
  if (p.lod > 1) w.poly(plan.map(([s, o]): P3 => [s, 7.5, o]), [0, 1, 0]);
  else {
    w.use(PLINTH); block(w, plan, FOOT, 0.6, true, false, 0.08);
    w.use(TRIM);
    block(w, plan, 3.5, 3.66, true, true, 0.1);
    block(w, plan, 6.95, 7.15, true, true, 0.12);
    block(w, plan, 7.5, 7.62, true, true, 0.05);
    const inner = swell(plan, -0.2);
    around(w, [...inner].reverse()).forEach((e) => p.on(e).use(STONE).quad(0, e.len, 7.3, 7.5));
    if (p.near) {
      const f = p.on(around(w, plan)[1]);
      shield(f, f.len / 2, 4.1, 0.26);
      for (const k of [-1, 1]) { const [s, o] = plan[k < 0 ? 1 : 2]; pinnacle(w, s, o - 0.1, 6.7, 7.2, 0.14); }
    }
  }

  const r = F(p, 'E', 264.2, -287.6, -299.8);
  face(r, -287.6, -299.8, WE, [up(r, -296.2), up(r, -291.6), ...[-298.2, -295.5, -292.2, -289.5].map((z) => low(r, z, 2, { hood: false }))]);
  course(r, -287.6, -299.8, 3.3);
  pipe(r, r.t(-293.85), WE - 0.34);

  face(r1, 264.2, 266.2, WE, [], { out: [false, true], eave: false });
  const r2 = F(p, 'N', -287.6, 266.75, 264.2);
  face(r2, 264.2, 266.75, WE, [up(r2, 265.5, 1), low(r2, 265.5, 2, { w: 1.15 })], { out: [true, false] });

  const se = F(p, 'E', 266.75, -281.4, -287.6);
  face(se, -281.4, -287.6, WE, [up(se, -284.5), low(se, -284.5, 3)], { out: [true, true], eave: false });
  peak(se, -287.6, -281.4, WE, G_SE);
  const se2 = F(p, 'S', -281.4, 260.5, 266.75);
  face(se2, 264.8, 266.75, WE, [up(se2, 265.8, 1)], { out: [false, true] });
  face(se2, 260.5, 264.8, WE, [], { foot: ADD - 0.3 });

  const s = F(p, 'S', -279.1, 254.3, 260.5);
  face(s, 254.3, 260.5, WE, [up(s, 257.4), low(s, 257.4, 3)], { out: [true, false], eave: false });
  peak(s, 254.3, 260.5, WE, G_NS);
  face(F(p, 'E', 260.5, -279.1, -281.4), -279.1, -281.4, WE, [], { foot: ADD - 0.3 });

  const sw = F(p, 'W', 254.3, S, -279.1);
  face(sw, S, -279.1, WE, [up(sw, -285.3), up(sw, -281.3), low(sw, -281.3)], { out: [false, true], gaps: [span(sw, -286.3, -284.3)] });
  blindDoor(sw, sw.t(-285.3));
  pipe(sw, sw.t(-283.3), WE - 0.34);

  const n = F(p, 'N', -310.6, 266.2, 260.5);
  face(n, 260.5, 266.2, WE, [up(n, 263.4, 1), low(n, 263.4)], { out: [true, false] });
  face(F(p, 'E', 260.5, -310.6, -311.9), -310.6, -311.9, WE, [], { out: [false, true] });
  const n2 = F(p, 'N', -311.9, 260.5, 254.3);
  face(n2, 254.3, 260.5, WE, [up(n2, 257.4), low(n2, 257.4)], { out: [true, true], eave: false });
  peak(n2, 254.3, 260.5, WE, G_NS);

  const c = F(p, 'W', 254.3, -311.9, N);
  face(c, -311.9, N, WE, [up(c, -309.4, 3), up(c, -305.6, 3), low(c, -309.4), low(c, -305.6), up(c, -301.3), low(c, -301.3)], { out: [true, false], eave: [span(c, -303.4, N)] });
  peak(c, -303.4, N, WE, G_CT);
  roundel(c, c.t(-301.3), 7.7, 0.5);
  pipe(c, c.t(-303.7), WE - 0.34);

  stack(p, 255.6, -283.6, 1.0, 1.6, 6.5, 10.8, 13.7);
  unit(p, 259.6, -293.5, 1.6, 2.4); unit(p, 259.6, -289.6, 1.4, 1.8); unit(p, 259.2, -302.5, 1.6, 2.0);
}

function unit(p: Pen, x: number, z: number, sx: number, sz: number) {
  if (p.lod > 1) return;
  const y = DECKY;
  p.use(UNIT).box(x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, y - 0.05, y + 1.2);
  if (!p.near) return;
  p.use(GRILLE).box(x - sx / 2 - 0.02, x + sx / 2 + 0.02, z - sz / 2 + 0.2, z + sz / 2 - 0.2, y + 0.25, y + 1.0, true);
  p.use(DARK);
  p.b.cyl(x, p.base + y + 1.2, z, 0.5, 0.5, 0.12, 10);
  p.use(UNIT).box(x - 0.3, x + 0.3, z + sz / 2, z + sz / 2 + 0.8, y - 0.05, y + 0.6);
}


function westWing(p: Pen) {
  const e = F(p, 'E', 225.9, N, -312.9);
  face(e, N, -312.9, WE, [up(e, -303.6, 3), low(e, -303.6), up(e, -311.6, 1), low(e, -311.6, 1)], { out: [false, true], eave: [span(e, -312.9, -306.1)] });
  peak(e, -312.9, -306.1, WE, G_W);
  const s = e.t(-309.5);
  e.use(STONE).box(s - 1.0, s + 1.0, FOOT, G_W - 0.4, 0, 0.4, 1);
  if (p.lod < 2) e.use(PLINTH).box(s - 1.08, s + 1.08, FOOT, 0.55, 0, 0.48, 1);
  stack(p, 225.6, -309.5, 1.2, 1.8, 9, 11.6, 16.4);
  pipe(e, e.t(-305.8), WE - 0.34);

  const n = F(p, 'N', -312.9, 225.9, 213);
  face(n, 213, 225.9, WE, [216, 219.5, 223].flatMap((x) => [up(n, x), low(n, x)]), { out: [true, true] });
  course(n, 213, 225.9, 3.6);

  const w = F(p, 'W', 213, -312.9, -306.1);
  face(w, -312.9, -308.15, WE, [up(w, -309.5), low(w, -310.4)], { out: [true, false], eave: false });
  face(w, -308.15, -306.1, WE, [], { foot: LINK_E - 0.3, eave: false });
  peak(w, -312.9, -306.1, WE, G_W);
  face(F(p, 'S', -306.1, 213, 217.2), 213, 217.2, WE, [], { foot: LINK_E - 0.3 });

  const w2 = F(p, 'W', 217.2, -306.1, -279.5);
  face(w2, -306.1, -301.6, WE, [], { foot: LINK_E - 0.3 });
  face(w2, -301.6, -279.5, WE, [-298.5, -294, -289.5, -285].flatMap((z) => [up(w2, z), low(w2, z)]), { gaps: [span(w2, -281, -279.5)], eave: [span(w2, -280.2, -279.5)] });
  pipe(w2, w2.t(-291.75), WE - 0.34);

  const j = F(p, 'S', -279.5, 217.2, 225.9);
  face(j, 217.2, 225.9, WE, [], { foot: 3.5, eave: false });

  const e2 = F(p, 'E', 225.9, -279.5, S);
  face(e2, -279.5, S, WE, [up(e2, -283.6), low(e2, -283.6)], { gaps: [span(e2, -281, -279.5)], eave: [span(e2, -280.2, -279.5)] });
  unit(p, 221.3, -300, 1.4, 2.0);
}

function link(p: Pen) {
  const n = F(p, 'N', -308.15, 213, 204.9);
  face(n, 204.9, 213, LINK_E, [207.2, 210.6].map((x) => L(n, x, 1.24, 1.2, 2.8, 2)), { out: [false, true] });
  const s = F(p, 'S', -301.6, 204.9, 217.2);
  face(s, 204.9, 217.2, LINK_E, [207.5, 211, 214.5].map((x) => L(s, x, 1.24, 1.2, 2.8, 2)), { out: [true, false] });
  const w = F(p, 'W', 204.9, -308.15, -301.6);
  face(w, -308.15, -301.6, LINK_E, [L(w, -304.875, 1.86, 1.2, 2.9, 3, { arch: true })], { out: [true, true], eave: false });
  peak(w, -308.15, -301.6, LINK_E, LINK_T);

  const a = F(p, 'S', -279.1, 260.5, 264.8), b = F(p, 'E', 264.8, -279.1, -281.4);
  face(a, 260.5, 264.8, ADD + 0.5, [L(a, 262.65, 1.24, 1.3, 3.2, 2)], { out: [false, true], eave: false });
  face(b, -279.1, -281.4, ADD + 0.5, [], { out: [true, false], eave: false });
  for (const f of [a, b]) {
    f.use(STONE).poly([[0, ADD, -0.25], [f.len, ADD, -0.25], [f.len, ADD + 0.5, -0.25], [0, ADD + 0.5, -0.25]], [0, 0, -1]);
    f.use(TRIM);
    if (p.lod < 2) { f.box(-0.02, f.len + 0.02, ADD + 0.5, ADD + 0.62, -0.3, 0.06); f.poly([[-0.02, ADD + 0.5, -0.3], [f.len + 0.02, ADD + 0.5, -0.3], [f.len + 0.02, ADD + 0.62, -0.3], [-0.02, ADD + 0.62, -0.3]], [0, 0, -1]); }
    else f.shelf(0, f.len, ADD + 0.5, -0.25, 0);
  }
}

const fits = (m: Model) => m.masses.length === 7 && m.doors?.length === 2 && m.masses.every((q, i) => q.part === i);

export default {
  id: 'osm:way/138520017',
  style(st) {
    bare(st); plainWall(st);
    st.wall = { ...STONE }; st.trim = { ...TRIM }; st.plinth = { ...PLINTH }; st.roof = { ...SLATE }; st.deck = { ...DECK };
    st.plinthH = 0; st.parapet = 0; st.overhang = 0;
  },
  arrange(_city, m) {
    if (!fits(m)) return;
    m.detail!.forEach((d, i) => {
      for (const w of d.walls) fitOf(w).cuts.push({ s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 });
      d.roof = roofPlan(m, i, ROOFS[i]);
      d.gables = undefined;
    });
    for (const o of m.doors!) { o.kind = 'flush'; o.seat = SEAT; if (!o.main) o.h = 2.6; }
  },
  draw(k: MassSite) {
    if (k.index !== 0 || !fits(k.model)) return;
    const p = new Pen(k), ds = k.model.doors!;
    north(p, ds.find((o) => o.main));
    south(p); ends(p);
    eastWing(p, ds.find((o) => !o.main));
    westWing(p); link(p);
  },
  collide(k: MassSite) {
    if (k.index !== 0 || !fits(k.model)) return;
    const p = new Pen(k);
    const w = F(p, 'E', 266.2, -299.8, -310.6);
    block(w, eastBay(w), FOOT, 7.6);
    F(p, 'E', 225.9, N, -312.9).box(9.3, 11.3, FOOT, 10, 0, 0.4);
    const s = F(p, 'S', S, 222, 258);
    for (const q of [-2, 2]) s.box(s.t(CX + q * BAY) - 1.2, s.t(CX + q * BAY) + 1.2, FOOT, EAVE, 0, 0.35);
    const sw = F(p, 'W', 254.3, S, -279.1), c = sw.t(-285.3);
    sw.box(c - 1, c + 1, FOOT, 0.75, 0, 1.8);
  },
} satisfies Site;
