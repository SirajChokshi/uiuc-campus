
import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';
import { rtuFar } from '../realism/roofwork-gear.ts';
import { FIN, Frame } from '../realism/roofwork-kit.ts';
import * as D from './_city-0-kit.ts';

const CREAM: Surf = { s: SURF.plain, c: 0xd9cfbd };
const SOFFIT: Surf = { s: SURF.plain, c: 0x9a9081 };
const GUTTER: Surf = { s: SURF.metal, c: 0xc9c8c2 };
const SHADOW: Surf = { s: SURF.plain, c: 0x5e574d };
const ALU: Surf = { s: SURF.metal, c: 0xc3c6c8 };
const DECAL: Surf = { s: SURF.plain, c: 0xf2f2f0 };
const BRONZE: Surf = { s: SURF.metal, c: 0x6f665a };
const WALK: Surf = { s: SURF.concrete, c: 0x9c978f };
const POST: Surf = { s: SURF.metal, c: 0x6b6d70 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffd9a0 };
const STONE: Surf = { s: SURF.concrete, c: 0x8f8b85 };
const THREE = [-68,-77,-78,-46,-35,-46,23,-19,-23,-14,-23,19,-66,78,-33,48,-75,48,-8,73,-66,78,-14,107,28,60,51,93,73,42,35,-50,75,-21,73,-75,-10,-71,15,-107,-37,-102,-37,-102,-68,-77,-35,-46,23,-19,-23,19,23,26,-66,78,-8,73,-33,48,-37,-102,-35,-46,-10,-71,33,3,23,-19,23,26,51,93,-8,73,-14,107,17,-69,15,-107,-10,-71,73,42,23,26,28,60,-8,73,51,93,28,60,15,-107,17,-69,73,-75,23,26,73,42,33,3,73,-75,17,-69,35,-50,75,-21,23,-19,33,3,23,-19,75,-21,35,-50];

const up = (m: MeshBuf, p: P3[]) => m.faceTo(p, 0, 1, 0);
const down = (m: MeshBuf, p: P3[]) => m.faceTo(p, 0, -1, 0);
const side = (m: MeshBuf, a: XZ, b: XZ, y0: number, y1: number, nx: number, nz: number) =>
  m.faceTo([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], nx, 0, nz);
const P = (p: XZ, y: number): P3 => [p[0], y, p[1]];

function offset(line: XZ[], d: number): XZ[] {
  const n = line.slice(1).map((b, i) => edgeAB(line[i], b));
  return line.map((p, i) => {
    const A = n[Math.max(0, i - 1)], B = n[Math.min(n.length - 1, i)];
    const k = d / (1 + A.nx * B.nx + A.nz * B.nz);
    return [p[0] + (A.nx + B.nx) * k, p[1] + (A.nz + B.nz) * k];
  });
}

function lobbyEave(k: MassSite) {
  const m = k.m, y = k.mass.y1, d = 1.3, pitch = 1.3 / 3;
  const line: XZ[] = [[1570.6, 2491.4], [1573.6, 2488.3], [1573.7, 2478.6]];
  const out = offset(line, d), gut = offset(line, d + 0.12), lip = offset(line, d + 0.01), inn = offset(line, -0.6);
  const yo = y - 0.12, yi = y + 0.6 * pitch + 0.06, yb = yo - 0.58;
  for (let i = 0; i < 2; i++) {
    const e = edgeAB(line[i], line[i + 1]), j = i + 1;
    m.paint({ s: SURF.shingle, c: 0x66504a });
    up(m, [P(out[i], yo), P(out[j], yo), P(inn[j], yi), P(inn[i], yi)]);
    m.paint(CREAM); side(m, out[i], out[j], yb, k.lod > 1 ? yo : yo - 0.16, e.nx, e.nz);
    m.paint(SOFFIT); down(m, [P(line[i], yb), P(line[j], yb), P(out[j], yb), P(out[i], yb)]);
    if (k.lod > 1) continue;
    m.paint(GUTTER); side(m, gut[i], gut[j], yo - 0.14, yo + 0.02, e.nx, e.nz);
    up(m, [P(out[i], yo + 0.02), P(out[j], yo + 0.02), P(gut[j], yo + 0.02), P(gut[i], yo + 0.02)]);
    if (k.lod < 2) {
      m.paint(SHADOW); side(m, lip[i], lip[j], yo - 0.2, yo - 0.14, e.nx, e.nz);
      down(m, [P(out[i], yo - 0.14), P(out[j], yo - 0.14), P(gut[j], yo - 0.14), P(gut[i], yo - 0.14)]);
    }
  }
  const e = edgeAB(line[0], line[1]);
  m.paint(CREAM).faceTo([P(line[0], yb), P(out[0], yb), P(out[0], yo), P(line[0], y + 0.06)], -e.tx, 0, -e.tz);
}

function front(k: MassSite) {
  const o = k.doors.find((q) => q.wall.e.nx > 0.9);
  if (!o || k.lod > 1) return;
  const m = k.m, e = o.wall.e, g = o.ground + o.rise, top = g + o.h, head = Math.max(top + 0.14, k.mass.y1 - 0.68);
  const a = o.s - o.w / 2, b = o.s + o.w / 2, f = 0.22, lw = o.w / 4;
  m.paint(ALU);
  m.relief(e, a - 0.16, a + 0.02, g - 0.2, head, f);
  m.relief(e, b - 0.02, b + 0.16, g - 0.2, head, f);
  m.relief(e, o.s - 0.17, o.s + 0.17, g - 0.2, head, f);
  m.relief(e, a - 0.16, b + 0.16, top - 0.02, head, f + 0.005);
  if (k.lod > 0) return;
  m.wall(e, a, b, g, g + 0.24, 0, 0, 0.12);
  m.wall(e, a, b, g + 1.0, g + 1.08, 0, 0, 0.12);
  m.wall(e, a, b, top - 0.12, top, 0, 0, 0.12);
  for (const l of [a, o.s]) {
    const mid = l + lw, c = mid + lw / 2 - 0.05, cy = g + 1.62, z = 0.13;
    m.paint(ALU).wall(e, mid - 0.06, mid + 0.06, g, top, 0, 0, 0.125);
    m.paint(DECAL);
    for (let i = 0; i < THREE.length; i += 6) m.faceTo([0, 2, 4].map((j) => at(e, c + THREE[i + j] / 1000, cy + THREE[i + j + 1] / 1000, z)), e.nx, 0, e.nz);
    for (let i = 0; i < 10; i++) {
      const t0 = 2.0 + i * 0.54, t1 = t0 + 0.54, R = (t: number, q: number) => at(e, c + Math.cos(t) * q, cy + Math.sin(t) * q, z);
      m.faceTo([R(t0, 0.19), R(t1, 0.19), R(t1, 0.215), R(t0, 0.215)], e.nx, 0, e.nz);
    }
    m.wall(e, c - 0.16, c + 0.16, cy + 0.27, cy + 0.31, 0, 0, z);
    const bc = l + lw / 2 + 0.05;
    m.paint({ s: SURF.plain, c: 0x1d1e20 }).wall(e, bc - 0.3, bc + 0.3, g + 0.5, g + 0.92, 0, 0, z);
    m.paint(DECAL).wall(e, bc - 0.2, bc + 0.2, g + 0.78, g + 0.83, 0, 0, z + 0.01);
    [0xb04a40, 0xc8a040, 0x5a8a50, 0x4a70a0, 0x8a5a90].forEach((c, i) => m.paint({ s: SURF.plain, c }).wall(e, bc - 0.22 + i * 0.09, bc - 0.15 + i * 0.09, g + 0.62, g + 0.69, 0, 0, z + 0.01));
  }
}

function patch(k: MassSite, A: XZ, B: XZ, C: XZ, E: XZ, lift: number) {
  const L = (p: XZ, q: XZ, t: number): XZ => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const len = (p: XZ, q: XZ) => Math.hypot(q[0] - p[0], q[1] - p[1]), cell = k.lod > 1 ? 20 : k.lod ? 8 : 2.4;
  const n = Math.max(1, Math.ceil(Math.max(len(A, B), len(E, C)) / cell)), w = Math.max(1, Math.ceil(Math.max(len(A, E), len(B, C)) / cell));
  const G = (u: number, v: number, dy = 0): P3 => { const p = L(L(A, B, u), L(E, C, u), v); return [p[0], k.groundY(p[0], p[1]) + lift + dy + (k.lod ? 0.03 : 0), p[1]]; };
    for (let i = 0; i < n; i++) {
    for (let j = 0; j < w; j++) up(k.m, [G(i / n, j / w), G((i + 1) / n, j / w), G((i + 1) / n, (j + 1) / w), G(i / n, (j + 1) / w)]);
  }
}

function bollard(k: MassSite, x: number, z: number) {
  const g = k.groundY(x, z), m = k.m;
  if (k.col) { m.box(x, g - 0.3, z, 0.25, 1.4, 0.25); return; }
  m.paint(STONE).cyl(x, g - 0.1, z, 0.16, 0.16, 0.32, 8);
  m.paint(POST).cyl(x, g + 0.22, z, 0.11, 0.11, 0.62, 8, false);
  m.paint(LAMP).cyl(x, g + 0.84, z, 0.1, 0.1, 0.16, 8, false);
  m.paint(POST).cyl(x, g + 1.0, z, 0.12, 0.08, 0.12, 8);
}

function bench(k: MassSite, x: number, z: number, ux: number, uz: number, back: boolean) {
  const g = k.groundY(x, z) + 0.08, m = k.m.paint(STONE);
  if (k.col) { m.box(x, g - 0.3, z, 1.6, 0.75, 0.45, ux, uz); return; }
  m.box(x, g + 0.4, z, 1.7, 0.08, 0.45, ux, uz, 0);
  for (const s of [-0.6, 0.6]) m.box(x + ux * s, g - 0.1, z + uz * s, 0.12, 0.5, 0.38, ux, uz, 3);
  if (back) m.box(x - uz * 0.22, g + 0.55, z + ux * 0.22, 1.7, 0.35, 0.07, ux, uz, 0);
}

function courtyard(k: MassSite) {
  const m = k.m, z0 = 2481.2, z1 = 2484.2;
  if (!k.col) {
    m.paint(WALK);
    patch(k, [1573.6, 2478.6], [1575.8, 2478.6], [1575.8, 2487.6], [1573.6, 2487.6], 0.05);
    patch(k, [1575.8, z0], [1587.4, z0], [1587.4, z1], [1575.8, z1], 0.05);
  }
  if (k.lod > 1) return;
  if (k.lod === 0 || k.col) {
    for (const [x, z] of [[1577.6, 2480.8], [1581.2, 2480.8], [1584.6, 2480.8], [1578.2, 2484.7], [1582.6, 2484.7]]) bollard(k, x, z);
    bench(k, 1574.3, 2486.4, 0, 1, true);
    bench(k, 1580.0, 2480.6, 1, 0, false);
  }
}

function hall(k: MassSite) {
  const m = k.m, y = k.mass.y0;
  if (k.lod < 2) for (const w of k.detail.walls) for (const r of w.runs) {
    if (r.hide > y + 2) continue;
    const e = w.e;
    m.paint({ s: SURF.metal, c: 0x9a9f99 }).relief(e, r.s0, r.s1, y + 1.98, y + 2.08, 0.07, true);
    m.paint({ s: SURF.metal, c: 0x4a4642 }).relief(e, r.s0, r.s1, k.top - 0.18, k.top + 0.03, 0.08);
  }
  const w = k.detail.walls.find((q) => q.e.nz > 0.9);
  if (!w || k.lod > 0) return;
  const e = w.e;
  for (const o of D.windows(k, w, { all: true })) {
    if (o.sill > y + 2.5) {
      m.paint(BRONZE);
      m.relief(e, o.s0 - 0.08, o.s1 + 0.08, o.y1, o.y1 + 0.09, 0.08);
      m.relief(e, o.s0 - 0.08, o.s1 + 0.08, o.sill - 0.09, o.sill, 0.1);
      m.relief(e, o.s0 - 0.08, o.s0, o.sill, o.y1, 0.08, true); m.relief(e, o.s1, o.s1 + 0.08, o.sill, o.y1, 0.08, true);
    } else {
      m.paint({ s: SURF.brick, c: 0x7a4034 }).relief(e, o.s0 - 0.06, o.s1 + 0.06, o.sill - 0.1, o.sill, 0.08);
    }
  }
}

function pavilion(k: MassSite) {
  const q = k.model.masses.find((o) => o.part === 8); if (!q) return;
  const m = k.m, r = q.poly[0], y = q.y1;
  const cx = r.reduce((s, p) => s + p[0], 0) / r.length, cz = r.reduce((s, p) => s + p[1], 0) / r.length;
  for (let i = 0; i < r.length; i++) {
    let e: Edge = edgeAB(r[i], r[(i + 1) % r.length]);
    if ((e.a[0] - cx) * e.nx + (e.a[1] - cz) * e.nz < 0) e = edgeAB(e.b, e.a);
    m.paint(CREAM).ebox(e, -0.06, e.len + 0.06, y - 0.6, y - 0.02, -0.9, 0.06, 2);
    if (k.lod === 0) m.paint(SHADOW).wall(e, -0.06, e.len + 0.06, y - 0.2, y - 0.14, 0, 0, 0.07);
  }
  m.paint({ s: SURF.plain, c: shade(SOFFIT.c, 1.2) }).cap(q.poly, y - 0.2, true);
}

const UNITS = new Map<number, { ux: number; uz: number; at: number[] }>([
  [0, { ux: 0, uz: 1, at: [1578, 2460.5, 2.56, 1.49, 1.48,  1578, 2465.5, 2.93, 1.55, 1.76,  1578, 2471, 3.56, 1.75, 2.15] }],
  [5, { ux: 0.6893, uz: 0.7244, at: [1562, 2505, 3.2, 1.42, 1.99,  1553.83, 2505.94, 2.7, 1.11, 1.63,  1563.42, 2500.16, 3.52, 1.34, 1.63,  1558.94, 2508.81, 2.03, 1.41, 1.68,  1573.1, 2506.92, 2.28, 1.8, 2.21,  1565.86, 2509.41, 2.15, 1.18, 1.32] }],
]);
const BODY = 0xb0a78f;
function units(k: MassSite) {
  const U = UNITS.get(k.mass.part);
  if (!U || (k.lod > 1 && (!k.fine || k.mass.area <= 400))) return;
  const { ux, uz, at: u } = U, y = k.mass.y1;
  for (let i = 0; i < u.length; i += 5) {
    const f = new Frame(k.m, u[i], y, u[i + 1], ux, uz), sx = u[i + 2], h = u[i + 3], sz = u[i + 4];
    if (k.lod === 0) { rtuFar(f, sx, h, sz, (i * 0.37 + k.mass.part * 0.11) % 1, BODY, 0); continue; }
    const A = sx / 2, B = sz / 2, split = -A + sx * 0.62, top = k.lod > 1 ? k.top - y + 1.5 : h - 0.08;
    f.paint(BODY).box(-A, -0.2, -B, k.lod > 1 ? A : split, top, B);
    if (k.lod === 1) f.paint(0x8a8c8c, FIN.coil).box(split, -0.2, -B, A, top, B, 5);
  }
}

export default {
  id: 'osm:way/236353762',
  keepCorrections: true,
  arrange(city, model, reg) {
    const ds = (model.doors ?? []).filter((o) => model.masses[o.mass].part === 4 && o.wall.e.nx > 0.9);
    const main = ds.find((o) => o.main), other = ds.find((o) => o !== main);
    if (main && other) {
      main.s = (main.s + other.s) / 2; main.w = 4.4; main.span = Math.max(main.span, 4.4);
      main.ground = Math.min(main.ground, other.ground); main.rise = 0;
      model.doors = model.doors!.filter((o) => o !== other);
    }
    D.prepare(city, model, reg, { doors: 'none', noSign: true });
  },
  draw(k) {
    const p = k.mass.part;
    units(k);
    if (p === 4) { lobbyEave(k); front(k); courtyard(k); }
    else if (p === 0) hall(k);
    else if (p === 5) {
      pavilion(k);
      D.cornice(k, D.outerWalls(k), { kind: 'modern', h: 0.35, d: 0.12, color: CREAM });
      if (k.lod < 2) D.sill(k, D.windows(k, D.outerWalls(k)), { kind: 'brick' });
    } else if (k.lod < 2 && (p === 1 || p === 3 || p === 6 || p === 7)) {
      D.sill(k, D.windows(k, D.outerWalls(k)), { kind: 'brick' });
    }
  },
  collide(k) { if (k.mass.part === 4) courtyard(k); },
} satisfies Site;
