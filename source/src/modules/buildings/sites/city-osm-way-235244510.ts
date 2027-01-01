import { SURF, at, type City, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall, type Win, MODE } from './_api.ts';

const GLASS: Partial<Win> = { frame: 0x9a9c9a, frameW: 0.06, glass: 0x2f3a40, trim: 0xcfc8b8, recess: 0.12 };
type Fit = NonNullable<Wall['fit']>;
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const surf = (s: number, c: number): Surf => ({ s, c });

class Plan {
  private ids = new Map<string, number>();
  private n = 0;
  city: City; model: Model;
  constructor(city: City, model: Model) { this.city = city; this.model = model; }
  lights(w: Wall, s0: number, s1: number, y: number, n: number, rows: number, win: Partial<Win>, wall: Surf = w.style.wall, depth = 0) {
    const bw = (s1 - s0) / n, cont = win.mode === MODE.curtain || win.mode === MODE.ribbon;
    const like = w.style.win;
    const full: Win = {
      ...like, deep: undefined, splay: undefined, slab: undefined, keep: undefined,
      mode: MODE.punched, floorH: 4, w: bw - 0.4, h: 2, sill: 0.8, recess: 0.18, cols: 1, rows: 1, trim: 0xcfc8b8, trimBits: 0, frame: 0xc8c8c4, frameW: 0.06,
      band: 0, glass: 0x3f5560, group: 1, shutter: 0x333333, accent: 0x4a4d50, lift: 0, uneven: 0, fit: 1, barred: true, base: this.model.base,
      ...GLASS, ...win,
    };
    if (cont && (full.lift ?? 0) > -1.5) full.w = bw;
    const key = JSON.stringify(full);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(full)));
    const f = fitOf(w), y1 = y + rows * full.floorH;
    f.cuts.push({ s0, s1, y0: y, y1 });
    f.panels.push({ src: {}, index: this.n++, s0, s1, y0: y, y1, wall, depth, win: full, id, rows, n, bw, a: s0, base: y, pattern: cont ? 'curtain' : 'punched', blank: false });
  }
  one(w: Wall, s0: number, s1: number, y0: number, y1: number, win: Partial<Win> = {}, wall?: Surf, pad = 0.1, depth = 0) {
    this.lights(w, s0 - pad, s1 + pad, y0 - pad, 1, 1, { floorH: y1 - y0 + 2 * pad, w: s1 - s0, h: y1 - y0, sill: pad, ...win }, wall, depth);
  }
  coat(w: Wall, s0: number, s1: number, y0: number, y1: number, coat: Surf) {
    const f = fitOf(w);
    f.cuts.push({ s0, s1, y0, y1, coat, blank: true });
    f.panels.push({ src: {}, index: this.n++, s0, s1, y0, y1, wall: coat, depth: 0, id: 0, rows: 0, n: 0, bw: 0, a: s0, base: y0, pattern: 'none', blank: true });
  }
}

const sf = (s: number, c: number): Surf => ({ s, c });
const WHITE = sf(SURF.plain, 0xe9e8e3), GALV = sf(SURF.plain, 0xa3a8ab), DARK = sf(SURF.plain, 0x34373a), STEEL = sf(SURF.plain, 0x80858a);
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const ground = (k: MassSite, e: Edge, s: number) => { const p = at(e, s, 0, 0.5); return k.groundY(p[0], p[2]); };
function strip(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d = 0.04) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d); else k.m.wall(e, s0, s1, y0, y1, 0, 0, d + 0.04);
}
function curtain(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number) {
  k.m.paint(sf(SURF.plain, 0x9a9d9c));
  strip(k, e, s0, s1, y0, y1, 0.03);
  if (k.lod) return;
  const n = Math.max(1, Math.round((s1 - s0) / 3));
  k.m.paint(WHITE);
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.m.relief(e, s - 0.08, s + 0.08, y0 - 0.05, y1 + 0.05, 0.07); }
  k.m.relief(e, s0, s1, y1, y1 + 0.1, 0.1);
  k.m.paint(sf(SURF.plain, 0x7c7f80)).relief(e, s0, s1, y0, y0 + 0.14, 0.09);
}
function vent(k: MassSite, x: number, z: number) {
  if (k.lod === 2) return;
  const y = k.detail.roof.heightAt(x, z), n = k.lod ? 5 : 10;
  k.m.paint(GALV).cyl(x, y - 0.3, z, 0.26, 0.26, 0.75, n, false);
  k.m.cyl(x, y + 0.45, z, 0.45, 0.06, 0.28, n, false);
  if (!k.lod) k.m.paint(DARK).cyl(x, y + 0.33, z, 0.28, 0.28, 0.12, n, false);
}
function corners(k: MassSite, w: Wall, c: Surf = WHITE) {
  if (k.lod) return;
  const e = w.e, y = k.mass.y1;
  k.m.paint(c);
  for (const r of w.runs) {
    if (r.hide > y - 1) continue;
    if (r.s0 < 0.05) k.m.relief(e, 0, 0.14, k.mass.foot - 0.3, y, 0.03);
    if (r.s1 > e.len - 0.05) k.m.relief(e, e.len - 0.14, e.len, k.mass.foot - 0.3, y, 0.03);
  }
}
function slab(k: MassSite, e: Edge, s0: number, s1: number, h: number, c: Surf) {
  const g = ground(k, e, (s0 + s1) / 2);
  k.m.paint(c); strip(k, e, s0, s1, g - 0.4, g + h, 0.06);
  if (k.lod) return;
  k.m.paint(WHITE);
  for (const s of [s0, s1]) k.m.relief(e, s - 0.07, s + 0.07, g - 0.4, g + h, 0.09);
  k.m.relief(e, s0 - 0.07, s1 + 0.07, g + h - 0.05, g + h + 0.1, 0.1);
}

const NORTH: number[][] = [[-778.6, -775.4, 2.1, 3.0], [-768.6, -762.6, 1.6, 3.0], [-760.6, -754.6, 1.6, 3.0]];
const SOUTH: number[][] = [[-787.5, -783.5, 2.9, 3.5], [-763.5, -758.5, 2.9, 3.5]];
const UNIT = sf(SURF.plain, 0x8fa6b2), UNIT2 = sf(SURF.plain, 0x7d939f), PAVE = sf(SURF.stucco, 0x9a9893), JOINT = sf(SURF.plain, 0x82807b), COURSE = sf(SURF.plain, 0xc4b79e);

function handler(k: MassSite, x: number, z: number, y: number) {
  const m = k.m, L = 6, D = 2.1, H = 1.5, x0 = x - L / 2;
  m.paint(UNIT).box(x, y, z, L, H, D);
  if (k.lod === 2) return;
  m.paint(sf(SURF.plain, 0x7a6c64)).box(x, y + H, z, L - 0.3, 0.05, D - 0.3);
  m.paint(UNIT2).box(x + L / 2 + 1.6, y, z, 3.2, 0.7, 1.0);
  m.paint(DARK).box(x0 - 0.02, y + 0.3, z, 0.04, 1.0, D - 0.4, 1, 0, 3);
  if (k.lod) return;
  m.paint(sf(SURF.plain, 0xc3ced3));
  for (let i = 0; i < 6; i++) m.box(x0 - 0.06, y + 0.36 + i * 0.16, z, 0.06, 0.07, D - 0.4, 1, 0, 3);
  m.paint(DARK);
  for (const d of [-1.8, 0, 1.8]) m.cyl(x + d, y + H, z, 0.6, 0.6, 0.1, 12);
  m.paint(sf(SURF.louver, 0x5f707a));
  for (const d of [-1, 1]) m.box(x + 1.6, y + 0.35, z + d * D / 2, 2.0, 0.85, 0.06, 1, 0, 3);
  m.paint(UNIT2);
  for (const d of [-1, 1]) for (const s of [-1.2, 0.2]) m.box(x + s, y + 0.25, z + d * D / 2, 1.0, 1.05, 0.04, 1, 0, 3);
  m.paint(STEEL).box(x, y, z, L + 0.1, 0.2, D + 0.1, 1, 0, 3);
}

function pave(k: MassSite, c: Surf, x0: number, x1: number, z0: number, z1: number, tuck = false) {
  const step = k.lod ? 12 : 3, cuts = (a: number, b: number) => { const n = Math.ceil((b - a) / step); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
  const xs = cuts(x0, x1), zs = cuts(z0, z1);
  if (tuck) zs.splice(1, 0, z0 + 0.5);
  const nx = xs.length - 1, nz = zs.length - 1;
  const G = (x: number, z: number, d = 0): P3 => [x, k.groundY(x, z) + 0.04 + d - (tuck ? 0.06 * Math.max(0, 1 - (z - z0) / 0.5) : 0), z];
  const P = (i: number, j: number, d = 0) => G(xs[i], zs[j], d);
  k.m.paint(c);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
  if (k.lod) return;
  const skirt = (i: number, j: number, a: number, b: number, dx: number, dz: number) => k.m.faceTo([P(i, j), P(a, b), P(a, b, -0.35), P(i, j, -0.35)], dx, 0, dz);
  for (let i = 0; i < nx; i++) { if (!tuck) skirt(i, 0, i + 1, 0, 0, -1); skirt(i, nz, i + 1, nz, 0, 1); }
  for (let j = 0; j < nz; j++) { skirt(0, j, 0, j + 1, -1, 0); skirt(nx, j, nx, j + 1, 1, 0); }
  k.m.paint(JOINT);
  const w = 0.02, u = 0.012;
  for (let i = 1; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([G(xs[i] - w, zs[j], u), G(xs[i] + w, zs[j], u), G(xs[i] + w, zs[j + 1], u), G(xs[i] - w, zs[j + 1], u)], 0, 1, 0);
  for (let j = tuck ? 2 : 1; j < nz; j++) for (let i = 0; i < nx; i++) k.m.faceTo([G(xs[i], zs[j] - w, u), G(xs[i + 1], zs[j] - w, u), G(xs[i + 1], zs[j] + w, u), G(xs[i], zs[j] + w, u)], 0, 1, 0);
}

function courses(k: MassSite, w: Wall) {
  const e = w.e, B = k.model.base, holes = [...(w.fit?.cuts ?? []).map((c) => [c.s0, c.s1, c.y0, c.y1]), ...k.doors.filter((o) => o.wall === w).map((o) => [o.s - o.w / 2 - 0.15, o.s + o.w / 2 + 0.15, -1e4, o.ground + o.rise + o.h + 0.15])].sort((a, b) => a[0] - b[0]);
  k.m.paint(COURSE);
  for (const r of w.runs) for (let y = B + 0.4; y < k.mass.y1 - 0.6; y += 0.2) {
    if (y < r.hide) continue;
    let s = r.s0;
    for (const [a, b, lo, hi] of holes) {
      if (y < lo - 0.02 || y > hi + 0.02 || b < s || a > r.s1) continue;
      if (a > s) k.m.wall(e, s, a, y - 0.008, y + 0.008, 0, 0, 0.012);
      s = b;
    }
    if (r.s1 > s) k.m.wall(e, s, r.s1, y - 0.008, y + 0.008, 0, 0, 0.012);
  }
}

function apron(k: MassSite) {
  const zs = k.lod ? [1860.4, 1868.3, 1870.5, 1874.5] : [1860.4, 1863, 1865.6, 1868.3, 1869.4, 1870.4, 1871.2, 1872.8, 1874.5];
  const west = (z: number) => (z <= 1868.3 ? -804.5 : z < 1871.2 ? -807.3 + Math.sqrt(Math.max(0, 2.9 ** 2 - (z - 1868.3) ** 2)) : -807.3);
  const cols = k.lod ? [0, 1, 3] : [0, 0.5, 1, 1.5, 2, 2.5, 3];
  const P = (c: number, z: number, d = 0): P3 => {
    const w = west(z), x = c <= 1 ? w + c * 1.4 : w + 1.4 + ((-793.5 - w - 1.4) * (c - 1)) / 2;
    const lift = z > 1871.3 ? 0.04 : c === 0 ? 0.02 : c < 1 ? 0.11 : 0.04;
    return [x, k.groundY(x, z) + (z < 1860.5 ? -0.02 : lift) + d, z];
  };
  k.m.paint(PAVE);
  for (let j = 0; j + 1 < zs.length; j++) {
    for (let i = 0; i + 1 < cols.length; i++) k.m.faceTo([P(cols[i], zs[j]), P(cols[i + 1], zs[j]), P(cols[i + 1], zs[j + 1]), P(cols[i], zs[j + 1])], 0, 1, 0);
    if (!k.lod) k.m.faceTo([P(0, zs[j]), P(0, zs[j + 1]), P(0, zs[j + 1], -0.35), P(0, zs[j], -0.35)], -1, 0, 0);
  }
  if (k.lod) return;
  for (let i = 0; i + 1 < cols.length; i++) k.m.faceTo([P(cols[i], 1874.5), P(cols[i + 1], 1874.5), P(cols[i + 1], 1874.5, -0.35), P(cols[i], 1874.5, -0.35)], 0, 0, 1);
  for (let j = 3; j + 1 < zs.length; j++) k.m.faceTo([P(3, zs[j]), P(3, zs[j + 1]), P(3, zs[j + 1], -0.35), P(3, zs[j], -0.35)], 1, 0, 0);
  k.m.paint(JOINT);
  const sh = (p: P3, dx: number, dz: number): P3 => [p[0] + dx, p[1] + 0.012, p[2] + dz];
  for (let j = 1; j + 1 < zs.length; j++) for (let i = 2; i + 1 < cols.length; i++) {
    const a = P(cols[i], zs[j]), b = P(cols[i], zs[j + 1]), c = P(cols[i + 1], zs[j]);
    k.m.faceTo([sh(a, -0.02, 0), sh(a, 0.02, 0), sh(b, 0.02, 0), sh(b, -0.02, 0)], 0, 1, 0);
    if (zs[j] !== 1869.4 && zs[j] !== 1871.2) k.m.faceTo([sh(a, 0, -0.02), sh(c, 0, -0.02), sh(c, 0, 0.02), sh(a, 0, 0.02)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/235244510',
  style(st, { mass }) { st.cornice = 0; st.bands = false; if (mass.part === 0) st.plinthH = 0; },
  arrange(city, model) {
    const P = new Plan(city, model), B = model.base;
    for (const w of model.detail![0].walls) {
      const list = w.e.nz < -0.9 ? NORTH : w.e.nz > 0.9 ? SOUTH : [];
      for (const [x0, x1, y0, y1] of list) {
        const a = along(w.e, x0, w.e.a[1]), b = along(w.e, x1, w.e.a[1]), s0 = Math.min(a, b), s1 = Math.max(a, b);
        const n = Math.max(1, Math.round((s1 - s0) / 2));
        P.lights(w, s0, s1, B + y0 - 0.1, n, 1, { floorH: y1 - y0 + 0.2, w: (s1 - s0) / n - 0.3, h: y1 - y0, sill: 0.1, cols: s1 - s0 > 1 ? 2 : 1, rows: y1 - y0 > 1.2 ? 2 : 1 });
      }
    }
  },
  draw(k) {
    const m = k.m, top = k.mass.y1;
    if (k.mass.part === 0) {
      handler(k, -787.5, 1869.3, top);
      handler(k, -760.5, 1870.6, top);
      if (k.lod === 2) return;
      apron(k);
      pave(k, PAVE, -793.5, -772.2, 1860.3, 1864.2, true);
      pave(k, PAVE, -770.2, -752, 1860.3, 1864.2, true);
      for (const o of k.doors) {
        const e = o.wall.e, y = o.ground + o.rise + o.h + 0.25;
        m.paint(sf(SURF.plain, 0xd8d6d0)).ebox(e, o.s - 1.3, o.s + 1.3, y, y + 0.18, 0, 1.0);
      }
      for (const w of k.detail.walls) {
        m.paint(sf(SURF.plain, 0x8c8474));
        for (const r of w.runs) if (r.hide < top - 1) m.wall(w.e, r.s0, r.s1, top - 0.55, top - 0.44, 0, 0, 0.03);
        if (!k.lod) courses(k, w);
        if (k.lod || Math.abs(w.e.nx) < 0.9) continue;
        m.paint(sf(SURF.plain, 0xb9b6ae));
        for (const s of [0.5, w.e.len / 2]) m.relief(w.e, s - 0.05, s + 0.05, k.mass.foot - 0.3, top - 0.4, 0.08);
      }
      return;
    }
    if (k.mass.part === 3) return;
    if (k.mass.part === 1) {
      for (const x of [-776.5, -770.5, -764.5, -758.5]) vent(k, x, 1885.35);
      if (k.lod < 2) pave(k, PAVE, -792, -753, 1891.1, 1893.2);
    }
    for (const w of k.detail.walls) {
      const e = w.e;
      corners(k, w);
      if (k.mass.part === 1) {
        if (e.nz > 0.9) curtain(k, e, 0.8, e.len - 0.8, top - 2.6, top - 1.0);
        if (e.nx > 0.9) slab(k, e, e.len / 2 - 0.6, e.len / 2 + 0.6, 2.1, sf(SURF.plain, 0xc4c6c3));
      } else if (e.nz > 0.9) slab(k, e, e.len / 2 - 1.3, e.len / 2 + 1.3, 2.3, sf(SURF.plain, 0xc9cbc8));
    }
  },
} satisfies Site;
