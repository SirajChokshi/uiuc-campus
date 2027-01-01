import { SURF, at, mixc, shade, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const ROOF = 0x8a8076;
const WHITE: Surf = { s: SURF.plain, c: 0xe9e8e1 };
const LEAF: Surf = { s: SURF.plain, c: 0xb9bec0 };
const IRON: Surf = { s: SURF.plain, c: 0x3b3936 };
const GLASS: Surf = { s: SURF.glass, c: 0x3a4148 };
const STONE: Surf = { s: SURF.concrete, c: 0xbdb6a8 };
const SLAB: Surf = { s: SURF.concrete, c: 0xa9a59c };
const GALV: Surf = { s: SURF.plain, c: 0xb4b8ba };
const PATINA: Surf = { s: SURF.plain, c: 0x6f9486 };
const PATINA2: Surf = { s: SURF.plain, c: 0x5f8073 };

const VENTS = [0.17, 0.39, 0.61, 0.83];
const DORMERS = [0.31, 0.52, 0.72];
const BINS: [number, number][] = [[630.6, 1980.6], [632.5, 1980.6], [634.4, 1980.6]];
const BAY: [number, number] = [636.7, 640.4];

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const slab = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => (k.lod === 0 ? k.m.relief(e, s0, s1, y0, y1, o) : quad(k.m, e, s0, s1, y0, y1, o));
const bar = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => (k.lod === 0 ? k.m.relief(e, s0, s1, y0, y1, o, true) : quad(k.m, e, s0, s1, y0, y1, o));
const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}

function track(k: MassSite, e: Edge, c: number, w: number, y: number, reach: number) {
  if (k.lod === 2) return;
  const a = Math.max(0.2, c - w / 2 - reach), b = Math.min(e.len - 0.2, c + w / 2 + reach);
  k.m.paint(IRON); bar(k, e, a, b, y, y + 0.08, 0.16);
  if (k.lod === 0) for (const d of [-0.35, -0.15, 0.15, 0.35]) quad(k.m, e, c + d * w - 0.03, c + d * w + 0.03, y - 0.22, y + 0.1, 0.17);
}

function leaves(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, rows: number) {
  const m = k.m, s0 = c - w / 2, s1 = c + w / 2, t = 0.15;
  if (k.lod === 2) { m.paint(WHITE); quad(m, e, s0, s1, y0, y1, 0.08); return; }
  m.paint(LEAF); slab(k, e, s0, s1, y0, y1, 0.06);
  m.paint(WHITE);
  const b = (p: number, q: number, r: number, s: number) => bar(k, e, p, q, r, s, 0.11);
  b(s0 - 0.1, s0 + t, y0, y1 + 0.12); b(s1 - t, s1 + 0.1, y0, y1 + 0.12); b(c - t, c + t, y0, y1);
  for (let i = 0; i <= rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; b(s0 + t, s1 - t, Math.max(y0, y - 0.1), Math.min(y1 + 0.12, y + 0.14)); }
  m.paint({ s: 0, c: 0x8a8a86 }); quad(m, e, c - 0.02, c + 0.02, y0, y1, 0.13);
  if (k.close) {
    m.paint({ s: 0, c: shade(LEAF.c, 0.82) });
    for (let x = s0 + 0.36; x < s1 - 0.25; x += 0.32) if (Math.abs(x - c) > 0.22) quad(m, e, x - 0.012, x + 0.012, y0, y1, 0.075);
  }
}

function vent(k: MassSite, x: number, y: number, z: number) {
  const m = k.m, n = [12, 8, 5][k.lod];
  if (k.lod === 2) { m.paint(PATINA).cyl(x, y - 0.4, z, 0.95, 0.55, 1.6, n); return; }
  m.paint(PATINA2).cyl(x, y - 0.75, z, 1.0, 0.78, 1.15, n, false);
  m.paint({ s: 0, c: 0x3a4a44 }).cyl(x, y + 0.4, z, 0.72, 0.72, 0.34, n, false);
  m.paint(PATINA);
  if (k.lod === 0) {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; m.box(x + Math.cos(a) * 0.74, y + 0.4, z + Math.sin(a) * 0.74, 0.13, 0.35, 0.13, 1, 0, 3); }
    m.cyl(x, y + 0.7, z, 1.1, 1.0, 0.12, n, false);
    m.cyl(x, y + 0.82, z, 1.0, 0.68, 0.26, n, false);
    m.cyl(x, y + 1.08, z, 0.68, 0.14, 0.16, n);
  } else m.cyl(x, y + 0.72, z, 1.1, 0.35, 0.5, n);
}

function dormer(k: MassSite, e: Edge, s: number, back: number) {
  const m = k.m, R = k.detail.roof, f = at(e, s, 0, -back), y = R.heightAt(f[0], f[2]) - 0.05;
  const hw = 0.8, H = 1.15, G = 0.6, L = 2.8;
  const P = (u: number, h: number, o: number) => at(e, s + u, y + h, -back + o);
  m.paint({ s: 0, c: 0xcfcac0 }).faceTo([P(-hw, 0, 0), P(hw, 0, 0), P(hw, H, 0), P(0, H + G, 0), P(-hw, H, 0)], e.nx, 0, e.nz);
  m.paint({ s: 0, c: 0xa8a298 });
  if (k.lod < 2) for (const d of [-1, 1]) m.faceTo([P(d * hw, -0.1, 0), P(d * hw, H, -L), P(d * hw, H, 0)], e.tx * d, 0, e.tz * d);
  m.paint({ s: SURF.seam, c: shade(ROOF, 0.95) });
  for (const d of [-1, 1]) m.faceTo([P(0, H + G + 0.05, 0.18), P(d * (hw + 0.14), H - 0.06, 0.18), P(d * (hw + 0.14), H - 0.06, -L), P(0, H + G + 0.05, -L)], 0, 1, 0);
  if (k.lod === 2) return;
  m.paint(GLASS); quad(m, e, s - 0.45, s + 0.45, y + 0.3, y + 1.02, -back + 0.03);
  if (k.lod === 0) {
    m.paint(WHITE);
    quad(m, e, s - 0.03, s + 0.03, y + 0.3, y + 1.02, -back + 0.05);
    quad(m, e, s - 0.45, s + 0.45, y + 0.63, y + 0.69, -back + 0.05);
    for (const d of [-1, 1]) m.faceTo([P(0, H + G + 0.05, 0.2), P(d * (hw + 0.14), H - 0.06, 0.2), P(d * (hw + 0.14), H - 0.18, 0.2), P(0, H + G - 0.07, 0.2)], e.nx, 0, e.nz);
  }
}

function gableEnd(k: MassSite, e: Edge) {
  const m = k.m, R = k.detail.roof, H = R.top - R.eave, hw = e.len / 2, c = hw, out = 0.35;
  const prof: [number, number][] = [[-hw, 0], [-hw * 0.6, 0.65 * H], [0, H], [hw * 0.6, 0.65 * H], [hw, 0]];
  for (let i = 0; i < 4; i++) {
    const [a, ha] = prof[i], [b, hb] = prof[i + 1];
    const P = (s: number, h: number, o: number) => at(e, c + s, R.eave + h, o);
    if (k.lod === 2) break;
    m.paint(k.detail.style.roof).faceTo([P(a, ha, 0), P(b, hb, 0), P(b, hb, out), P(a, ha, out)], 0, 1, 0);
    m.paint(WHITE).faceTo([P(a, ha, out), P(b, hb, out), P(b, hb - 0.24, out), P(a, ha - 0.24, out)], e.nx, 0, e.nz);
    if (k.lod === 0) m.paint({ s: 0, c: shade(WHITE.c, 0.85) }).faceTo([P(a, ha - 0.2, 0), P(b, hb - 0.2, 0), P(b, hb - 0.24, out), P(a, ha - 0.24, out)], 0, -1, 0);
  }
  if (e.nz > -0.8) return;
  const w = 2.7, y0 = R.eave + 0.4, y1 = R.eave + H - 1.4;
  leaves(k, e, c, w, y0, y1, 3);
  track(k, e, c, w, y1 + 0.16, 0.05);
  if (k.lod < 2) { m.paint(STONE); slab(k, e, c - w / 2 - 0.18, c + w / 2 + 0.18, y0 - 0.14, y0, 0.16); }
}

function eave(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, y = k.detail.roof.eave, out = 0.4, ext = 0.35;
  if (k.lod === 2) return;
  const P = (s: number, h: number, o: number) => at(e, s, y + h, o);
  m.paint(k.detail.style.roof).faceTo([P(-ext, 0.3, -0.2), P(e.len + ext, 0.3, -0.2), P(e.len + ext, -0.05, out), P(-ext, -0.05, out)], e.nx, 1, e.nz);
  m.paint(WHITE).wall(e, -ext, e.len + ext, y - 0.2, y - 0.05, 0, 0, out);
  m.paint({ s: 0, c: shade(WHITE.c, 0.85) }).faceTo([P(-ext, -0.2, 0), P(e.len + ext, -0.2, 0), P(e.len + ext, -0.2, out), P(-ext, -0.2, out)], 0, -1, 0);
  m.paint(WHITE);
  if (k.lod === 0) for (const [s, d] of [[-ext, -1], [e.len + ext, 1]]) m.faceTo([P(s, -0.2, 0), P(s, -0.2, out), P(s, -0.05, out), P(s, 0.3, 0)], e.tx * d, 0, e.tz * d);
  for (const r of w.runs) if (r.hide < y - 0.5) bar(k, e, r.s0, r.s1, y - 0.42, y - 0.2, 0.05);
}

function ground(k: MassSite, x0: number, z0: number, x1: number, z1: number, tone: (x: number, z: number) => number, fade = 0, surf: number = SURF.gravel, lift = 0.1) {
  const m = k.m, step = [2, 5, 60][k.lod];
  const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), s0 = m.nv;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    let x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz, h = lift;
    const edge = (fade & 1 && i === 0) || (fade & 2 && j === 0) || (fade & 4 && i === nx) || (fade & 8 && j === nz);
    if (edge && k.lod < 2) {
      const wob = noise(x * 0.4, z * 0.4) * 1.6;
      if (fade & 1 && i === 0) x += wob; if (fade & 4 && i === nx) x -= wob;
      if (fade & 2 && j === 0) z += wob; if (fade & 8 && j === nz) z -= wob;
      h = 0.02;
    }
    m.paint({ s: surf, c: tone(x, z) });
    m.v(x, k.groundY(x, z) + h, z, 0, 1, 0, x, z);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = s0 + j * (nx + 1) + i, b = a + nx + 1; m.q(a, b, b + 1, a + 1); }
}

const DIRT = 0x7d6c58, MUD = 0x625446, TURF = 0x77745a, GRIT = 0x9a9386;
function dirt(x: number, z: number) {
  const a = noise(x / 7, z / 7), b = noise(x / 2.6 + 9, z / 2.6 + 4);
  const worn = Math.max(0, 1 - Math.abs(z - 1970.5 - (636 - x) * 0.15) / 3.5) * 0.7 + Math.max(0, 1 - (636.2 - x) / 3) * 0.5;
  let c = mixc(DIRT, MUD, Math.min(1, Math.max(0, (a - 0.35) * 1.8)));
  c = mixc(c, TURF, Math.min(0.75, Math.max(0, (z - 1972) / 8) * Math.max(0, (630 - x) / 5) * (0.5 + b)));
  c = mixc(c, GRIT, Math.min(0.8, worn + Math.max(0, (1954 - z) / 5)));
  return shade(c, 0.93 + b * 0.14);
}
const grit = (x: number, z: number) => mixc(GRIT, DIRT, noise(x / 4, z / 4) * 0.55);

function yard(k: MassSite) {
  ground(k, 621.9, 1949.8, 636.2, 1991.8, dirt, 1);
  ground(k, 649.6, 1968, 655.5, 1985, dirt);
  if (k.lod < 2) ground(k, 655.5, 1968, 660, 1978.6, grit, 4);
  ground(k, 649.6, 1947.6, 655.2, 1960.5, grit, 4);
}

function bins(k: MassSite, solid = false) {
  const m = k.m, n = [10, 6, 5][k.lod];
  for (const [x, z] of BINS) {
    const y = k.groundY(x, z);
    if (solid) { m.cyl(x, y - 0.3, z, 0.8, 0.8, 3.6, 6); continue; }
    if (k.lod === 2) continue;
    m.paint(GALV).cyl(x, y + 1.5, z, 0.85, 0.85, 1.4, n, false);
    m.paint({ s: 0, c: 0xc8cbcc }).cyl(x, y + 2.9, z, 0.9, 0.15, 0.5, n, k.lod < 2);
    m.paint({ s: 0, c: 0x9a9ea0 }).cyl(x, y + 0.7, z, 0.18, 0.85, 0.8, n, false);
    m.paint({ s: 0, c: 0x6d7072 });
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.78; m.box(x + Math.cos(a) * 0.75, y - 0.2, z + Math.sin(a) * 0.75, 0.08, 1.75, 0.08, 1, 0, 3); }
    if (k.lod === 0) { m.paint({ s: 0, c: 0x9ea2a4 }); for (const h of [1.95, 2.45]) m.cyl(x, y + h, z, 0.87, 0.87, 0.05, n, false); }
  }
}

function wingSouth(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, y = k.model.base;
  for (const p of w.fit?.panels ?? []) {
    if (p.depth >= 0 || k.lod === 2) continue;
    const d = p.depth, len = p.s1 - p.s0, lo = Math.max(p.y0, y), hi = p.y1;
    const P = (s: number, h: number, o: number) => at(e, s, h, o);
    m.paint({ s: 0, c: 0x2e2b28 }).faceTo([P(p.s0, hi - 0.03, d), P(p.s1, hi - 0.03, d), P(p.s1, hi - 0.03, 0), P(p.s0, hi - 0.03, 0)], 0, -1, 0);
    m.paint({ s: 0, c: 0x4a4540 });
    m.faceTo([P(p.s0 + 0.03, lo, d), P(p.s0 + 0.03, lo, 0), P(p.s0 + 0.03, hi, 0), P(p.s0 + 0.03, hi, d)], e.tx, 0, e.tz);
    m.faceTo([P(p.s1 - 0.03, lo, d), P(p.s1 - 0.03, lo, 0), P(p.s1 - 0.03, hi, 0), P(p.s1 - 0.03, hi, d)], -e.tx, 0, -e.tz);
    if (lo < y + 0.5) {
      m.paint({ s: SURF.concrete, c: 0x6f6b64 }).faceTo([P(p.s0, lo + 0.25, d), P(p.s1, lo + 0.25, d), P(p.s1, lo + 0.25, 0), P(p.s0, lo + 0.25, 0)], 0, 1, 0);
      if (k.lod < 2) { m.paint(WHITE); bar(k, e, p.s0 - 0.12, p.s1 + 0.12, hi, hi + 0.16, 0.06); }
      continue;
    }
    m.paint({ s: 0, c: 0x5e5a54 }).faceTo([P(p.s0, lo + 0.03, d), P(p.s1, lo + 0.03, d), P(p.s1, lo + 0.03, 0), P(p.s0, lo + 0.03, 0)], 0, 1, 0);
    m.paint({ s: 0, c: 0x3d3a36 }); quad(m, e, p.s0, p.s1, hi - 0.4, hi, d + 0.03);
    if (k.lod === 2) continue;
    m.paint({ s: 0, c: 0x7d7a73 });
    for (const h of [0.3, 0.62]) k.lod ? quad(m, e, p.s0, p.s1, lo + h, lo + h + 0.07, -0.12) : m.ebox(e, p.s0, p.s1, lo + h, lo + h + 0.06, -0.16, -0.1);
    m.paint({ s: 0, c: 0x6c6862 });
    const n = Math.max(1, Math.round(len / 3.2));
    for (let i = 1; i < n; i++) { const s = p.s0 + (len * i) / n; k.lod ? quad(m, e, s - 0.06, s + 0.06, lo, hi, -0.1) : m.ebox(e, s - 0.06, s + 0.06, lo, hi, -0.2, -0.08, 3); }
    m.paint(SLAB); slab(k, e, p.s0, p.s1, y - 0.2, y + 0.45, 0.08);
    if (k.lod === 0) { m.paint(WHITE); bar(k, e, p.s0, p.s1, lo - 0.08, lo, 0.06); }
  }
}

function roofPipes(k: MassSite) {
  if (k.lod > 0) return;
  const R = k.detail.roof;
  for (const [x, z] of k.mass.part === 1 ? [[650, 1990.5]] : [[659, 1988], [663.5, 1983]]) {
    const y = R.heightAt(x, z);
    k.m.paint({ s: 0, c: 0x8e9295 }).cyl(x, y - 0.2, z, 0.16, 0.16, 0.8, 6);
  }
}

export default {
  id: 'osm:way/1104445081',
  style(st, { mass }) {
    if (mass.part === 0 || mass.part === 4) st.roof = { s: SURF.seam, c: ROOF };
  },
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', trim: true, noSign: true }); },
  draw(k) {
    D.budget(k, [6000, 800, 200]);
    const part = k.mass.part, walls = D.outerWalls(k, { min: 1.5 });
    if (part === 0) {
      const r = k.detail.roof.ridges[0];
      if (!r) return;
      const [A, B] = r[0][2] < r[1][2] ? r : [r[1], r[0]];
      const Z = (t: number) => A[2] + (B[2] - A[2]) * t;
      yard(k);
      for (const t of VENTS) vent(k, A[0], A[1] + 0.1, Z(t));
      if (k.lod < 2) {
        k.m.paint({ s: 0, c: shade(ROOF, 1.1) });
        for (const d of [-1, 1]) k.m.faceTo([[A[0], A[1] + 0.06, A[2]], [A[0], A[1] + 0.06, B[2]], [A[0] + d * 0.3, A[1] - 0.12, B[2]], [A[0] + d * 0.3, A[1] - 0.12, A[2]]], 0, 1, 0);
      }
      for (const w of k.detail.walls) {
        const e = w.e;
        if (Math.abs(e.nz) > 0.8) { gableEnd(k, e); continue; }
        eave(k, w);
        for (const t of DORMERS) dormer(k, e, along(e, A[0], Z(t)), Math.abs(A[0] - e.a[0]) * 0.4 - 1.15);
      }
      bins(k);
      for (const w of walls) for (const d of D.doorsOn(k, w)) {
        const top = D.entrance(k, d, { kind: 'casing', head: 'none', width: 0.16, d: 0.1, color: WHITE }) ?? d.ground + d.rise + d.h + 0.16;
        track(k, w.e, d.s, d.w, Math.min(top + 0.02, k.detail.roof.eave - 0.52), d.w * 0.4);
        if (k.lod < 2) ground(k, 633.4, 1968.6, 636.2, 1972.4, () => SLAB.c, 0, SURF.concrete, 0.16);
      }
    } else if (part === 1 || part === 2) {
      D.eaves(k, walls, { frieze: 0.16, color: WHITE });
      for (const w of walls) if (w.e.nz > 0.8) wingSouth(k, w);
      roofPipes(k);
      return;
    } else if (part === 3) {
      D.cornice(k, walls, { kind: 'plain', h: 0.22, d: 0.18, color: WHITE });
      for (const w of walls) for (const d of D.doorsOn(k, w)) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.12, d: 0.08, color: WHITE });
    } else D.eaves(k, walls, { frieze: 0.16, color: WHITE });
    const wins = D.windows(k, walls);
    D.sill(k, wins, { kind: 'stone', h: 0.14, d: 0.12, ext: 0.1, color: STONE });
    D.head(k, wins, { kind: 'soldier', h: 0.22, d: 0.04, ext: 0.06, color: { s: k.detail.style.wall.s, c: shade(k.detail.style.wall.c, 0.78) } });
    if (k.lod === 0) D.casing(k, wins, { width: 0.09, d: 0.05, color: WHITE });
  },
  collide(k) {
    if (k.mass.part === 0) bins(k, true);
    if (k.mass.part === 1) k.m.box((BAY[0] + BAY[1]) / 2, k.model.base - 0.5, 1991.8, BAY[1] - BAY[0], 3.5, 2);
  },
} satisfies Site;
