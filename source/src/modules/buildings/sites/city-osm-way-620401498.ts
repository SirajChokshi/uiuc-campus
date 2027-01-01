
import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const dim = (f: Surf, t: number): Surf => ({ c: shade(f.c, t), s: f.s });

const WHITE = plain(0xf1eee7);
const BRONZE = plain(0x4c4039);
const BRONZE_DARK = plain(0x453a34);
const IRON = plain(0x3a3633, SURF.metal);
const LAMP = plain(0xffd9a0, SURF.lamp);
const DECK = plain(0x9c978e, SURF.concrete);
const SOFFIT = plain(0xe6e2da);
const STEP = plain(0xb3afa6, SURF.concrete);

const BASE = 0.8, LIFT = 1.2, PITCH = 2.85, APRON = 0.45, CRAWL = 0.65;

interface Bay { s0: number; s1: number; y: number; top: number; depth: number; crawl?: boolean }
const bays = new WeakMap<Wall, Bay[]>();

function restack(model: Model) {
  model.masses.forEach((q, i) => {
    for (const w of model.detail![i].walls) {
      const fit = w.fit;
      if (fit && q.part === 0 && w.e.nx > 0.5) for (const r of w.runs) if (r.own && r.hide > q.y0 + 1) fit.cuts.push({ s0: r.s0 + 0.05, s1: r.s1 - 0.05, y0: q.y0 + 1, y1: q.y0 + 2 });
      if (!fit?.balconies.length) continue;
      const old = fit.balconies.filter((b) => b.kind === 'loggia');
      if (!old.length) continue;
      fit.cuts = fit.cuts.filter((c) => !old.some((b) => b.s0 === c.s0 && b.s1 === c.s1 && b.y === c.y0));
      fit.balconies = fit.balconies.filter((b) => b.kind !== 'loggia');
      const starts = [...new Set(old.map((b) => b.s0))].sort((a, b) => a - b), out: Bay[] = [];
      for (const s0 of starts) {
        const b = old.find((o) => o.s0 === s0)!;
        const y0 = q.y0 + LIFT;
        out.push({ s0, s1: b.s1, y: q.y0 - 1.4, top: q.y0 + CRAWL, depth: b.depth, crawl: true });
        for (let t = 0; t < 3; t++) {
          const y = y0 + t * PITCH, top = t < 2 ? y + PITCH - APRON : q.y1 - (w.e.nz > 0.5 ? 0.02 : 0.22);
          out.push({ s0, s1: b.s1, y, top, depth: b.depth });
          fit.balconies.push({ ...b, y, h: top - y, rail: 'none', surf: { ...b.surf, c: 0xffffff } });
        }
      }
      for (const b of out) fit.cuts.push({ s0: b.s0, s1: b.s1, y0: b.crawl ? -1e4 : b.y, y1: b.top });
      bays.set(w, out);
    }
  });
}

const front = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);

function rail(k: MassSite, e: Edge, b: Bay) {
  const m = k.m, o = -0.1, y = b.y, a = b.s0, z = b.s1, L = z - a;
  m.paint(BRONZE_DARK);
  if (k.lod) {
    front(k, e, a, z, y + 0.92, y + 1.04, o);
    front(k, e, a, z, y + 0.08, y + 0.16, o);
    m.paint(BRONZE);
    const n = Math.round(L / 0.5);
    for (let i = 0; i < n; i++) { const s = a + ((i + 0.5) * L) / n; front(k, e, s - 0.13, s + 0.13, y + 0.16, y + 0.92, o); }
    return;
  }
  m.ebox(e, a, z, y + 0.97, y + 1.04, o - 0.05, o + 0.05);
  m.ebox(e, a, z, y + 0.1, y + 0.15, o - 0.03, o + 0.03, 1);
  for (const s of [a + 0.06, (a + z) / 2, z - 0.06]) m.ebox(e, s - 0.05, s + 0.05, y, y + 0.97, o - 0.05, o + 0.05, 3);
  m.paint(BRONZE);
  const n = Math.round(L / (k.fine ? 0.12 : 0.24)), hw = k.fine ? 0.033 : 0.066;
  for (let i = 0; i < n; i++) { const s = a + ((i + 0.5) * L) / n; front(k, e, s - hw, s + hw, y + 0.15, y + 0.97, o); }
}

function loggia(k: MassSite, w: Wall, b: Bay) {
  const m = k.m, e = w.e, st = w.style, { s0, s1, y, top, depth: d } = b;
  if (k.lod > 1) {
    if (!b.crawl) { m.paint(BRONZE); front(k, e, s0, s1, y, y + 1, 0.03); }
    return;
  }
  if (b.crawl) {
    const dark = dim(st.plinth, 0.62);
    m.paint(dark); front(k, e, s0, s1, y, top, -d);
    cheek(k, e, s0, y, top, -d, 0, 1); cheek(k, e, s1, y, top, -d, 0, -1);
    m.paint(dim(DECK, 0.65)); flat(k, e, s0, s1, top, -d, 0, -1);
    return;
  }
  if (k.lod === 0) {
    const hw = Math.min(s1 - s0 - 0.5, Math.max(1.6, st.win.w)) / 2, c = (s0 + s1) / 2, dh = Math.min(2.3, top - y - 0.45);
    m.paint(dim(st.wall, 0.84)); cheek(k, e, s0 + 0.01, y, top, -d, 0, 1); cheek(k, e, s1 - 0.01, y, top, -d, 0, -1);
    m.paint(DECK); flat(k, e, s0, s1, y + 0.01, -d, 0, 1);
    m.paint(SOFFIT); flat(k, e, s0, s1, top - 0.01, -d, 0, -1);
    m.paint(WHITE);
    front(k, e, c - hw - 0.1, c - hw, y, y + dh + 0.1, -d + 0.03); front(k, e, c + hw, c + hw + 0.1, y, y + dh + 0.1, -d + 0.03);
    front(k, e, c - hw, c + hw, y + dh, y + dh + 0.1, -d + 0.03);
    m.paint(LAMP); flat(k, e, c - 0.14, c + 0.14, top - 0.03, -d / 2 - 0.14, -d / 2 + 0.14, -1);
  }
  m.paint(WHITE);
  if (k.lod) front(k, e, s0, s1, y - 0.08, y, 0.03);
  else { m.relief(e, s0, s1, y - 0.08, y + 0.01, 0.04); front(k, e, s0, s1, y - APRON, y - APRON + 0.07, 0.02); }
  rail(k, e, b);
}

function minus(a: number, b: number, gaps: [number, number][]): [number, number][] {
  let out: [number, number][] = [[a, b]];
  for (const [g0, g1] of gaps) out = out.flatMap(([x, y]): [number, number][] => (g1 <= x || g0 >= y ? [[x, y]] : [[x, g0], [g1, y]]));
  return out.filter(([x, y]) => y - x > 0.05);
}

const open = (k: MassSite, w: Wall) => w.runs.filter((r) => r.hide < k.mass.y0 + 1 && r.s1 - r.s0 > 0.1);

function base(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, q = k.mass, y = q.y0 + BASE, foot = Math.min(q.y0, q.foot) - 1.5, o = 0.06;
  const gaps: [number, number][] = [
    ...(bays.get(w) ?? []).filter((b) => b.crawl).map((b): [number, number] => [b.s0, b.s1]),
    ...k.doors.filter((d) => d.wall === w).map((d): [number, number] => [d.s - d.w / 2 - 0.1, d.s + d.w / 2 + 0.1]),
  ];
  for (const r of open(k, w)) for (const [a, z] of minus(r.s0, r.s1, gaps)) {
    const A = a < 0.01 ? -o : a, Z = z > e.len - 0.01 ? e.len + o : z;
    m.paint(w.style.plinth, 0, k.gr);
    m.wall(e, A, Z, foot, y, A, foot - q.y0, o);
    m.paint(WHITE);
    if (k.lod) front(k, e, A, Z, y, y + 0.08, o);
    else {
      m.faceTo([at(e, A, y, o + 0.01), at(e, Z, y, o + 0.01), at(e, Z, y + 0.1, 0), at(e, A, y + 0.1, 0)], e.nx, 0.6, e.nz);
      m.paint(dim(w.style.plinth, 0.85));
      if (a > 0.01) cheek(k, e, a, foot, y, 0, o, -1);
      if (z < e.len - 0.01) cheek(k, e, z, foot, y, 0, o, 1);
    }
  }
}

function corners(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, q = k.mass, south = k.mass.part === 1;
  for (const r of open(k, w)) for (const end of [0, 1]) {
    if (end ? r.s1 < e.len - 0.01 : r.s0 > 0.01) continue;
    const bronze = south && (e.nz > 0.5 || (e.nx > 0.5 ? !end : e.nx < -0.5 && end));
    const cw = bronze ? 0.25 : 0.14, o = bronze ? 0.05 : 0.03;
    const a = end ? e.len - cw : -o, z = end ? e.len + o : cw;
    m.paint(bronze ? BRONZE_DARK : plain(shade(w.style.wall.c, 1.08)));
    if (k.lod) front(k, e, a, z, q.y0 + BASE, q.y1, o); else m.relief(e, a, z, q.y0 + BASE, q.y1, o);
  }
}

function returns(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, q = k.mass, d = k.detail.style.overhang, y = q.y1 - 0.2;
  if (k.detail.roof.shape !== 'gabled') return;
  if (!k.detail.roof.walls.some((g) => g.e.nx * e.nx + g.e.nz * e.nz > 0.95)) return;
  for (const r of open(k, w)) for (const end of [0, 1]) {
    if (end ? r.s1 < e.len - 0.01 : r.s0 > 0.01) continue;
    const a = end ? e.len - 0.4 : -d, z = end ? e.len + d : 0.4;
    m.paint(WHITE).ebox(e, a, z, y - 0.22, y, 0, d, 2);
    m.paint(k.detail.style.roof).faceTo([at(e, a, y, d), at(e, z, y, d), at(e, z, y + 0.22, 0), at(e, a, y + 0.22, 0)], e.nx, 1, e.nz);
  }
}

function entry(k: MassSite, d: Door) {
  const w = d.wall, e = w.e, m = k.m, north = pt2(e, d.s)[1] < -400;
  if (!north) D.stoop(k, d, { width: 2.4, landing: 1.2, rails: 'none', color: STEP });
  const top = D.entrance(k, d, { kind: 'casing', head: 'plain', transom: false, width: 0.14, d: 0.1, color: WHITE });
  if (north) D.hood(k, d, { kind: 'shed', width: 2.8, depth: 1.4, y: top ?? undefined, color: WHITE });
  if (k.col) return;
  const y = d.ground + d.rise;
  const wins = D.windows(k, w);
  if (wins.length > 1) {
    const ly = (wins[0].y1 + wins[1].y0) / 2, s = d.s - 0.75;
    m.paint(IRON).ebox(e, s - 0.03, s + 0.03, ly, ly + 0.06, 0, 0.35, 3);
    m.ebox(e, s - 0.15, s + 0.15, ly - 0.05, ly + 0.08, 0.3, 0.7);
    if (!k.lod) { m.paint(LAMP); flat(k, e, s - 0.12, s + 0.12, ly - 0.06, 0.34, 0.66, -1); }
  }
  if (k.lod) return;
  m.paint(plain(0xc8c8c4, SURF.metal)).ebox(e, d.s - d.w / 2 + 0.14, d.s - d.w / 2 + 0.18, y + 0.85, y + 1.35, 0.06, 0.13);
  const s = d.s - d.w / 2 - 0.36;
  m.paint(IRON).ebox(e, s - 0.1, s + 0.1, y + 2.05, y + 2.11, 0, 0.24);
  m.paint(LAMP).ebox(e, s - 0.08, s + 0.08, y + 1.75, y + 2.05, 0.04, 0.2, 2);
}

const FENCE = plain(0x1e1f21), MULCH = plain(0x5a4636, SURF.gravel);
const GREENS = [0x4f6a34, 0x5a7438, 0x47622f].map((c) => plain(c, SURF.foliage));
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function bush(m: MeshBuf, x: number, y: number, z: number, r: number, h: number, seed: number, n: number) {
  const rows = n > 5 ? [[0, 0.75, -0.3], [0.4, 1, 0.25], [0.8, 0.65, 0.75]] : [[0, 1, 0], [0.65, 0.75, 0.7]];
  const s0 = m.nv;
  rows.forEach(([t, rr, ny], j) => {
    const l = Math.hypot(1, ny);
    for (let i = 0; i <= n; i++) {
      const q = i % n, a = (-(q + (j % 2) * 0.5) / n) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), w = rr * r * (0.92 + 0.16 * rnd(seed * 3.1 + q + j * 11));
      m.v(x + cx * w, y + h * t, z + cz * w, cx / l, ny / l, cz / l, (i / n) * 6.28 * r + seed, h * t);
    }
  });
  const tip = m.v(x, y + h, z, 0, 1, 0, seed, h + r * 0.5), st = n + 1;
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = s0 + j * st + i; m.q(a, a + 1, a + st + 1, a + st); }
  const last = s0 + (rows.length - 1) * st;
  for (let i = 0; i < n; i++) m.tri(last + i, last + i + 1, tip);
}

function fence(k: MassSite, x0: number, z0: number, x1: number, z1: number) {
  const m = k.m, L = Math.hypot(x1 - x0, z1 - z0), tx = (x1 - x0) / L, tz = (z1 - z0) / L, nx = -tz, nz = tx, H = 1.25;
  const g0 = k.groundY(x0, z0), g1 = k.groundY(x1, z1);
  const P = (s: number, h: number): P3 => [x0 + tx * s, g0 + ((g1 - g0) * s) / L + h, z0 + tz * s];
  const both = (s0: number, s1: number, h0: number, h1: number) => { const q = [P(s0, h0), P(s1, h0), P(s1, h1), P(s0, h1)]; m.faceTo(q, nx, 0, nz); if (!k.col) m.faceTo(q, -nx, 0, -nz); };
  if (k.col) { both(0, L, -0.5, H); return; }
  m.paint(FENCE);
  const t = k.lod ? 0.09 : 0.045;
  for (const h of k.lod ? [0.15, H - 0.12] : [0.12, H - 0.28, H - 0.1]) both(0, L, h, h + t);
  const n = Math.round(L / (k.lod ? 0.8 : k.fine ? 0.15 : 0.3)), w = k.lod ? 0.07 : k.fine ? 0.018 : 0.035;
  for (let i = 0; i < n; i++) { const s = ((i + 0.5) * L) / n; both(s - w, s + w, 0.08, H); }
  const posts = Math.max(1, Math.round(L / 2.4));
  for (let i = 0; i <= posts; i++) { const [x, y, z] = P((i * L) / posts, 0); m.box(x, y - 0.3, z, 0.09, H + 0.42, 0.09, tx, tz); }
}

function yard(k: MassSite) {
  const m = k.m, zf = -353.9, xw = 729.6, xe = 744.0, xb = 746.0;
  if (k.lod > 1 && !k.col) return;
  fence(k, xw, -358.4, xw, zf); fence(k, xw, zf, xe, zf); fence(k, xe, zf, xe, -357.9); fence(k, xe, -357.9, 743.4, -357.9);
  fence(k, xb, zf, 749.0, zf);
  if (k.col) return;
  const strip = (x0: number, x1: number, z0: number, z1: number, lift: number) => {
    const n = k.lod ? 1 : Math.max(1, Math.round((z1 - z0) / 2.5)), G = (x: number, z: number): P3 => [x, k.groundY(x, z) + lift, z];
    for (let i = 0; i < n; i++) { const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n; m.faceTo([G(x0, a), G(x1, a), G(x1, b), G(x0, b)], 0, 1, 0); }
  };
  m.paint(STEP); strip(744.3, 745.7, -362.8, -353.2, 0.08);
  m.paint(MULCH); strip(743.3, 744.3, -362.4, -358.0, 0.06); strip(731, 738.8, -358.2, -357.0, 0.06);
  strip(745.7, 749.0, -355.6, -353.7, 0.06);
  const n = k.lod ? 5 : 8;
  const shrub = (x: number, z: number, r: number, h: number, i: number) => { m.paint(GREENS[i % 3]); bush(m, x, k.groundY(x, z), z, r, h, i, n); };
  for (let i = 0; i < 4; i++) shrub(743.8, -358.3 - i * 1.15, 0.42, 0.85 + rnd(i) * 0.15, i);
  for (let i = 0; i < 6; i++) shrub(731.8 + i * 1.25, -357.6, 0.4, 0.65 + rnd(i + 7) * 0.15, i + 10);
  for (let i = 0; i < 3; i++) shrub(746.5 + i * 1.0, -354.7, 0.36, 0.6 + rnd(i + 3) * 0.12, i + 20);
}

function gable(k: MassSite, w: Wall) {
  const e = w.e, g = k.detail.roof.walls.find((q) => q.e.nx * e.nx + q.e.nz * e.nz > 0.95);
  if (!g) return;
  const o = k.lod ? 0.03 : 0.015;
  k.m.paint(w.style.wall, 0, k.gr).faceTo(g.pts.map(([x, y, z]): P3 => [x + e.nx * o, y, z + e.nz * o]), e.nx, 0, e.nz);
}

function build(k: MassSite) {
  const far = k.lod > 1 && !k.col;
  if (!far) for (const d of k.doors) entry(k, d);
  if (k.mass.part === 0) yard(k);
  if (k.col) return;
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    for (const b of bays.get(w) ?? []) loggia(k, w, b);
    if (k.doors.some((d) => d.wall === w)) gable(k, w);
    if (far) continue;
    base(k, w);
    corners(k, w);
    if (k.lod === 0) returns(k, w);
    const east = w.e.nx > 0.5;
    if (east) D.surround(k, D.windows(k, w), { casing: { width: 0.13, d: 0.07 }, sill: 'wood', head: false, color: WHITE });
    else if (k.lod === 0) D.casing(k, D.windows(k, w), { width: 0.1, closed: true, color: WHITE });
  }
  if (!far) D.eaves(k, D.outerWalls(k, { min: 1 }), { frieze: 0.2, rakes: false, color: WHITE });
}

export default {
  id: 'osm:way/620401498',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all', noSign: true });
    for (const det of model.detail!) for (const st of det.ids.keys()) st.plinthH = 0;
    restack(model);
  },
  draw: build,
  collide: build,
} satisfies Site;
