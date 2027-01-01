import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const FRAME: Surf = { s: SURF.plain, c: 0x3a3a3c };
const PALE: Surf = { s: SURF.stucco, c: 0xece6d8 };
const GROOVE: Surf = { s: SURF.plain, c: 0xa89e8a };
const VENT: Surf = { s: SURF.louver, c: 0x6c6a66 };
const BASE: Surf = { s: SURF.stucco, c: 0xc9bfa8 };
const POLES: XZ[] = [[-1630.6, 1178.0], [-1630.6, 1180.6]];

function flagpole(k: MassSite, x: number, z: number, h: number, tint: number, us: boolean) {
  const { m, lod } = k, g = k.groundY(x, z);
  if (lod < 2) m.paint({ s: SURF.concrete, c: 0xb8b3a8 }).box(x, g - 0.3, z, 0.8, 0.42, 0.8);
  m.paint({ s: SURF.plain, c: 0xc4c7c9 }).cyl(x, g - 0.2, z, lod === 2 ? 0.12 : 0.08, lod === 2 ? 0.1 : 0.045, h + 0.2, lod ? 4 : 8, false);
  if (lod === 0) m.paint({ s: SURF.plain, c: 0xc8a040 }).cyl(x, g + h, z, 0.1, 0.05, 0.18, 6);
  const L = 2.2, H = 1.25, top = g + h - 0.15, dx = 0.94, dz = 0.34, seg = lod ? 1 : 4;
  const P = (u: number, v: number): P3 => { const d = 0.05 + u * L; return [x + dx * d, top - v * H - d * 0.07, z + dz * d + Math.sin(u * 6) * 0.12 * u]; };
  const patch = (u0: number, u1: number, v0: number, v1: number, c: number) => {
    m.paint({ s: SURF.plain, c });
    for (let i = 0; i < seg; i++) {
      const a = Math.max(u0, i / seg), b = Math.min(u1, (i + 1) / seg);
      if (b - a < 1e-3) continue;
      const f = [P(a, v1), P(b, v1), P(b, v0), P(a, v0)];
      m.faceTo(f, -dz, 0, dx); m.faceTo(f, dz, 0, -dx);
    }
  };
  if (!us) { patch(0, 1, 0, 1, tint); return; }
  if (lod === 2) { patch(0, 1, 0, 1, 0xa8484c); return; }
  const n = lod ? 7 : 13, c = lod ? 4 : 7;
  patch(0, 0.4, 0, c / n, 0x2c3a6e);
  for (let i = 0; i < n; i++) patch(i < c ? 0.4 : 0, 1, i / n, (i + 1) / n, i % 2 ? 0xeeeeea : 0xb22234);
}

function glazing(k: MassSite, key: string, w: number, h: number): number {
  const src = k.model.detail![0].style.win;
  const win: Win = { ...src, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols: 1, rows: 1, trim: FRAME.c, trimBits: 0, frame: FRAME.c, frameW: 0.05, band: 0, group: 1, accent: FRAME.c, lift: 0.6, slab: undefined, keep: false };
  return k.kit.id(`hi-${key}`, win);
}

function shrub(k: MassSite, x: number, y: number, z: number, r: number, c: number) {
  const { m } = k, n = 7, lat = [-0.2, 0.45, 1.0], s0 = m.nv;
  m.paint({ s: SURF.foliage, c });
  for (const t of lat) for (let i = 0; i <= n; i++) {
    const a = (-i / n) * Math.PI * 2, w = 1 + 0.12 * Math.sin((i % n) * 2.4 + x), nx = Math.cos(a) * Math.cos(t), ny = Math.sin(t), nz = Math.sin(a) * Math.cos(t);
    m.v(x + nx * r * w, y + 0.15 * r + ny * r * 1.1, z + nz * r * w, nx, ny, nz, (i / n) * 2 + x, t * r);
  }
  const tip = m.v(x, y + 1.25 * r, z, 0, 1, 0, x, r);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 2; j++) { const q = s0 + j * (n + 1) + i; m.q(q, q + 1, q + n + 2, q + n + 1); }
    m.tri(s0 + 2 * (n + 1) + i, s0 + 2 * (n + 1) + i + 1, tip);
  }
}

function corner(k: MassSite) {
  const { m, lod } = k, b = k.model.base;
  const es = k.detail.walls.filter((w) => w.e.len < 3 && w.e.nx < 0.01 && w.e.nz < 0.01).map((w) => w.e), n = es.length;
  const BW = 1.4;
  const pane = (e: Edge, i: number, y0: number, h: number, id: number, rows = 1) => {
    const o = 0.03, A = at(e, 0, y0, o), B = at(e, e.len, y0, o);
    m.paint(FRAME, id, BW);
    const u0 = i * BW, u1 = u0 + BW, H = h * rows;
    m.q(m.v(A[0], y0, A[2], e.nx, 0, e.nz, u0, 0), m.v(B[0], y0, B[2], e.nx, 0, e.nz, u1, 0), m.v(B[0], y0 + H, B[2], e.nx, 0, e.nz, u1, H), m.v(A[0], y0 + H, A[2], e.nx, 0, e.nz, u0, H));
  };
  const lo = b + 0.3, row = 1.55, rows = 4, hi = lo + row * rows;
  const low = glazing(k, 'low', BW, row), up = glazing(k, 'up', BW, 1.7);
  const ribbons = [b + 7.75, b + 10.95];
  es.forEach((e, i) => {
    pane(e, i, lo, row, low, rows);
    for (const y of ribbons) pane(e, i + 3, y, 1.7, up);
    if (lod === 2) return;
    m.paint(FRAME);
    m.wall(e, 0, e.len, b - 0.3, lo, 0, 0, 0.04);
    for (let r = 0; r <= rows; r++) { const y = lo + r * row; if (lod) m.wall(e, 0, e.len, y - 0.05, y + 0.05, 0, 0, 0.07); else m.relief(e, 0, e.len, y - 0.05, y + 0.05, 0.1, true); }
    for (const y of ribbons) for (const yy of [y, y + 1.7]) { if (lod) m.wall(e, 0, e.len, yy - 0.05, yy + 0.05, 0, 0, 0.07); else m.relief(e, 0, e.len, yy - 0.05, yy + 0.05, 0.1, true); }
    const mull = (s: number, y0: number, y1: number) => { if (lod) m.wall(e, s - 0.05, s + 0.05, y0, y1, 0, 0, 0.08); else m.relief(e, s - 0.05, s + 0.05, y0, y1, 0.12); };
    for (const s of i === n - 1 ? [0.03, e.len - 0.03] : [0.03]) { mull(s, lo, hi); for (const y of ribbons) mull(s, y, y + 1.7); }
    if (lod === 0) {
      m.paint(GROOVE);
      for (const y of ribbons) m.wall(e, 0, e.len, y - 0.3, y - 0.25, 0, 0, 0.02);
    }
    if (i === 1 || i === 4) for (const y of [hi, ribbons[0] + 1.7]) {
      const c = e.len / 2, v = y + 0.4;
      m.paint(FRAME).wall(e, c - 0.5, c + 0.5, v - 0.05, v + 0.5, 0, 0, 0.03);
      m.paint(VENT).wall(e, c - 0.44, c + 0.44, v, v + 0.45, 0, 0, 0.05);
    }
  });
  if (lod === 2) return;
  const nrm = (p: Edge, q: Edge): XZ => { const x = p.nx + q.nx, z = p.nz + q.nz, l = Math.hypot(x, z); return [x / l, z / l]; };
  const bed = k.groundY(...pt2(es[n >> 1], 0.5, 1)) + 0.1;
  es.forEach((e, i) => {
    m.paint(PALE).wall(e, 0, e.len, b + 12.8, k.top, 0, 0, 0.03);
    m.paint(GROOVE);
    for (const y of [13.1, 13.42]) m.wall(e, 0, e.len, b + y, b + y + 0.06, 0, 0, 0.05);
    const j = nrm(es[Math.max(0, i - 1)], e), l = nrm(e, es[Math.min(n - 1, i + 1)]), A = e.a, B = e.b, d = 1.1;
    const A2: XZ = [A[0] + j[0] * d, A[1] + j[1] * d], B2: XZ = [B[0] + l[0] * d, B[1] + l[1] * d];
    m.paint({ s: SURF.gravel, c: 0x6a5a4a }).faceTo([[A[0], bed, A[1]], [B[0], bed, B[1]], [B2[0], bed, B2[1]], [A2[0], bed, A2[1]]], 0, 1, 0);
    if (lod === 0) for (const f of [0.25, 0.75]) { const [x, z] = pt2(e, e.len * f, 0.55 + 0.08 * Math.sin(i * 3 + f * 5)); shrub(k, x, bed, z, 0.3 + 0.06 * Math.sin(i * 1.7 + f * 9), (i + (f > 0.5 ? 1 : 0)) % 3 ? 0x3f5a2c : 0x56703a); }
    const c = edgeAB(A2, B2);
    m.paint({ s: SURF.concrete, c: 0xbdb8ae }).wall(c, 0, c.len, bed - 0.5, bed + 0.04, 0, 0);
    m.faceTo([[A2[0], bed + 0.04, A2[1]], [B2[0], bed + 0.04, B2[1]], [B2[0] - l[0] * 0.15, bed + 0.04, B2[1] - l[1] * 0.15], [A2[0] - j[0] * 0.15, bed + 0.04, A2[1] - j[1] * 0.15]], 0, 1, 0);
  });
}

function front(k: MassSite) {
  const { m, lod } = k, b = k.model.base;
  if (lod === 2) return;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (!(e.nx < -0.9 || e.nz < -0.9) || e.len < 20) continue;
    const wins = D.windows(k, w, { floor: 0 }).sort((p, q) => p.s0 - q.s0);
    if (!wins.length) continue;
    const r = w.runs.find((u) => u.hide < b)!;
    const s0 = r.s0, s1 = e.nz < -0.9 ? wins[wins.length - 1].s1 + 1.5 : r.s1;
    const head = wins[0].y1, sill = wins[0].y0, ledge = b + 3.55;
    m.paint(BASE);
    if (lod) m.wall(e, s0, s1, head + 0.08, ledge, 0, 0, 0.12); else m.relief(e, s0, s1, head + 0.08, ledge, 0.2);
    m.paint(PALE);
    if (lod) m.wall(e, s0, s1, ledge, ledge + 0.16, 0, 0, 0.14); else m.relief(e, s0, s1, ledge, ledge + 0.16, 0.26);
    let s = s0;
    for (const [c0, c1] of [...wins.map((q) => [q.s0, q.s1]), [s1, s1]]) {
      if (c0 - s > 0.1) {
        m.paint(BASE);
        if (lod) m.wall(e, s, c0, b - 0.3, head + 0.08, 0, 0, 0.1); else m.relief(e, s, c0, b - 0.3, head + 0.08, 0.16);
        m.paint(PALE);
        for (const y of [sill - 0.15, sill + 0.8]) { if (lod) m.wall(e, s, c0, y, y + 0.15, 0, 0, 0.12); else m.relief(e, s, c0, y, y + 0.15, 0.19, true); }
        if (lod === 0 && c0 - s > 2.5 && s > s0 + 0.1 && c0 < s1) m.paint(FRAME).relief(e, (s + c0) / 2 - 0.2, (s + c0) / 2 + 0.2, (head + ledge) / 2 - 0.1, (head + ledge) / 2 + 0.15, 0.38);
      }
      if (c1 > c0) { m.paint(BASE); if (lod) m.wall(e, c0, c1, b - 0.3, sill - 0.05, 0, 0, 0.1); else m.relief(e, c0, c1, b - 0.3, sill - 0.05, 0.16, true); }
      s = c1;
    }
  }
}

function walk(k: MassSite) {
  if (k.lod === 2) return;
  const { m } = k;
  const P = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.08, z];
  const strip = (x0: number, x1: number, z0: number, z1: number, c: Surf) => {
    m.paint(c);
    const nx = Math.ceil((x1 - x0) / 2.5), nz = Math.ceil((z1 - z0) / 2.5);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = x0 + ((x1 - x0) * i) / nx, c = x0 + ((x1 - x0) * (i + 1)) / nx, d = z0 + ((z1 - z0) * j) / nz, f = z0 + ((z1 - z0) * (j + 1)) / nz;
      m.faceTo([P(a, d), P(c, d), P(c, f), P(a, f)], 0, 1, 0);
    }
  };
  strip(-1620.5, -1614.5, 1175.8, 1182.4, { s: SURF.concrete, c: 0xb9b4aa });
}

export default {
  id: 'osm:way/332091961',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 5) corner(k);
    if (k.mass.part !== 0) return;
    front(k); walk(k);
    flagpole(k, POLES[0][0], POLES[0][1], 12, 0, true);
    flagpole(k, POLES[1][0], POLES[1][1], 12, 0xe8e8e4, false);
  },
  collide(k) {
    if (k.mass.part === 0) for (const [x, z] of POLES) k.m.box(x, k.groundY(x, z), z, 0.2, 3, 0.2);
  },
} satisfies Site;
