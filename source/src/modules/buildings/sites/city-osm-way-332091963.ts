
import { SURF, edgeAB, shade, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const SHINGLE: Surf = { s: SURF.gravel, c: 0x6c5a51 };
const CAP: Surf = { s: SURF.plain, c: 0x3a3534 };
const DECK: Surf = { s: SURF.membrane, c: 0xd2d1cc };
const SOFFIT: Surf = { s: SURF.plain, c: 0x3e3430 };
const WINE: Surf = { s: SURF.plain, c: 0x7e2a45 };
const PALE: Surf = { s: SURF.plain, c: 0xd8d2c8 };
const LAMP: Surf = { s: SURF.metal, c: 0xa9a8a4 };
const GLOW: Surf = { s: SURF.lamp, c: 0xffd9a0 };
const OUT = 0.85, IN = 0.5;
const BX0 = -1555.9, BX1 = -1548.6, BZF = 1271.5, BZB = 1268.4, BLO = 2.45, BHI = 4.8, BR = 0.85;

const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hash = (i: number, j: number) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };

function grade(m: MeshBuf, v0: number, y0: number, y1: number, lo: number, hi: number) {
  for (let v = v0; v < m.nv; v++) {
    const c = shade(m.col, lo + ((hi - lo) * (m.f[v * 10 + 1] - y0)) / (y1 - y0));
    m.c[v * 4] = (c >> 16) & 255; m.c[v * 4 + 1] = (c >> 8) & 255; m.c[v * 4 + 2] = c & 255;
  }
}

function slope(k: MassSite, a: P3, b: P3, c: P3, d: P3, nx: number, nz: number) {
  const m = k.m;
  if (k.lod > 0) { m.paint({ s: SHINGLE.s, c: shade(SHINGLE.c, 0.97) }).faceTo([a, b, c, d], nx, 0.6, nz); return; }
  const n = Math.round((c[1] - a[1]) / 0.18), len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const tabs = Math.max(1, Math.round(len / 1.4)), seed = Math.round(a[0] * 3 + a[2]);
  const P = (u: number, t: number) => mix(mix(a, b, u), mix(d, c, u), t);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, ts = t0 + 0.16 / n;
    m.paint({ s: SHINGLE.s, c: shade(SHINGLE.c, 0.8) }).faceTo([P(0, t0), P(1, t0), P(1, ts), P(0, ts)], nx, 0.6, nz);
    const shift = hash(seed, i);
    for (let j = 0; j <= tabs; j++) {
      const u0 = Math.max(0, (j - shift) / tabs), u1 = Math.min(1, (j + 1 - shift) / tabs);
      if (u1 - u0 < 1e-3) continue;
      const v0 = m.nv, p = P(u0, ts), q = P(u1, t1);
      m.paint({ s: SHINGLE.s, c: shade(SHINGLE.c, 0.96 + 0.08 * hash(seed + j, i + 50)) }).faceTo([p, P(u1, ts), q, P(u0, t1)], nx, 0.6, nz);
      grade(m, v0, p[1], q[1], 1.04, 0.95);
    }
  }
}

function mansard(k: MassSite, path: [number, number][], lo: number, hi: number) {
  const m = k.m, b = k.model.base, y0 = b + lo, y1 = b + hi, deck = k.mass.y1;
  const es = path.slice(1).map((p, i) => edgeAB(path[i], p));
  const off = (i: number, o: number): [number, number] => {
    const A = es[Math.max(0, i - 1)], B = es[Math.min(es.length - 1, i)];
    const f = o / (1 + A.nx * B.nx + A.nz * B.nz);
    return [path[i][0] + (A.nx + B.nx) * f, path[i][1] + (A.nz + B.nz) * f];
  };
  const P = (i: number, o: number, y: number): P3 => { const [x, z] = off(i, o); return [x, y, z]; };
  es.forEach((e, i) => {
    const j = i + 1;
    slope(k, P(i, OUT, y0), P(j, OUT, y0), P(j, -0.1, y1), P(i, -0.1, y1), e.nx, e.nz);
    m.paint(DECK).faceTo([P(i, -0.1, y1), P(j, -0.1, y1), P(j, -IN, y1), P(i, -IN, y1)], 0, 1, 0);
    m.paint(SHINGLE).faceTo([P(i, -IN, y1), P(j, -IN, y1), P(j, -IN, deck - 0.05), P(i, -IN, deck - 0.05)], -e.nx, 0, -e.nz);
    m.paint(SOFFIT).faceTo([P(i, OUT, y0), P(j, OUT, y0), P(j, -IN, y0), P(i, -IN, y0)], 0, -1, 0);
    if (k.lod < 2) {
      m.faceTo([P(i, OUT, y0 - 0.12), P(j, OUT, y0 - 0.12), P(j, OUT, y0), P(i, OUT, y0)], e.nx, 0, e.nz);
      m.paint(CAP).faceTo([P(i, -0.02, y1 - 0.1), P(j, -0.02, y1 - 0.1), P(j, -0.08, y1 + 0.04), P(i, -0.08, y1 + 0.04)], e.nx, 0.6, e.nz);
    }
  });
  const last = es.length;
  m.paint(SHINGLE);
  for (const [i, e, s] of [[0, es[0], -1], [last, es[last - 1], 1]] as const)
    m.faceTo([P(i, OUT, y0), P(i, -IN, y0), P(i, -IN, y1), P(i, -0.1, y1)], e.tx * s, 0, e.tz * s);
}

function bay(k: MassSite) {
  const m = k.m, b = k.model.base, y0 = b + BLO, y1 = b + BHI, deck = k.mass.y1 - 0.05;
  const x0 = BX0, x1 = BX1, zf = BZF, zb = BZB, r = BR;
  const A: P3 = [x0, y0, zf], B: P3 = [x1, y0, zf], C: P3 = [x1 - r, y1, zf - r], D: P3 = [x0 + r, y1, zf - r];
  const E: P3 = [x0, y0, zb], F: P3 = [x1, y0, zb], G: P3 = [x1 - r, y1, zb], H: P3 = [x0 + r, y1, zb];
  slope(k, A, B, C, D, 0, 1);
  slope(k, E, A, D, H, -1, 0);
  slope(k, B, F, G, C, 1, 0);
  m.paint(DECK).faceTo([D, C, G, H], 0, 1, 0);
  m.faceTo([[x0 + r, deck, zb], [x1 - r, deck, zb], G, H], 0, 0, -1);
  m.faceTo([E, H, [x0 + r, y0, zb]], 0, 0, -1);
  m.faceTo([F, G, [x1 - r, y0, zb]], 0, 0, -1);
  m.paint(SOFFIT).faceTo([A, B, F, E], 0, -1, 0);
  if (k.lod < 2) {
    m.paint(CAP);
    const up = (p: P3): P3 => [p[0], p[1] + 0.06, p[2]], dn = (p: P3): P3 => [p[0], p[1] - 0.12, p[2]];
    for (const [p, q, nx, nz] of [[D, C, 0, 1], [H, D, -1, 0], [C, G, 1, 0]] as [P3, P3, number, number][]) m.faceTo([p, q, up(q), up(p)], nx, 0, nz);
    m.paint(SOFFIT);
    for (const [p, q, nx, nz] of [[A, B, 0, 1], [E, A, -1, 0], [B, F, 1, 0]] as [P3, P3, number, number][]) m.faceTo([dn(p), dn(q), q, p], nx, 0, nz);
  }
}

function awning(k: MassSite) {
  const m = k.m, b = k.model.base;
  const x = -1541.9, z0 = 1254.6, z1 = 1258.6, t = b + 3.25, f = b + 3.05, v = b + 2.25, o = x + 0.6;
  m.paint(PALE).faceTo([[x, t, z0], [x, t, z1], [o, f, z1], [o, f, z0]], 0.3, 1, 0);
  m.paint(WINE).faceTo([[o, v, z0], [o, v, z1], [o, f, z1], [o, f, z0]], 1, 0, 0);
  for (const [z, s] of [[z0, -1], [z1, 1]]) m.faceTo([[x, v, z], [o, v, z], [o, f, z], [x, t, z]], 0, 0, s);
  m.paint(SOFFIT).faceTo([[x, v, z0], [o, v, z0], [o, v, z1], [x, v, z1]], 0, -1, 0);
  if (k.lod > 0) return;
  const bare = { depth: 0.01, layers: 1, markColor: 0xf4ecee, shadow: shade(WINE.c, 0.7) }, mid = (z0 + z1) / 2, y = (v + f) / 2;
  const put = (text: string, dz: number, dy: number, w: number, h: number) => k.signs.push({ text, p: [o + 0.03, y + dy, mid + dz], nx: 1, nz: 0, w, h, fg: 0xf4ecee, bg: WINE.c, serif: false, lit: false, bare });
  put('The', 1.04, 0.14, 0.72, 0.32);
  put('Ribeye', -0.2, -0.08, 2.0, 0.52);
  m.paint(CAP).box(o, v - 0.04, mid, 0.05, 0.06, z1 - z0 + 0.02, 1, 0, 0);
  for (const z of [1250.4, 1254.35, 1258.85, 1263.0]) {
    const w = -1541.8 - (z - 1248.6) / 162;
    m.paint(CAP).box(w + 0.05, b + 1.9, z, 0.12, 0.08, 0.06);
    m.paint(LAMP).cyl(w + 0.16, b + 1.77, z, 0.08, 0.08, 0.34, 8);
    m.paint(GLOW).cyl(w + 0.16, b + 1.75, z, 0.07, 0.07, 0.02, 8, false);
  }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, b = k.model.base;
  mansard(k, [[-1563.9, 1267.4], [-1563.9, 1269.8], [BX0 + BR, 1269.8]], 2.45, 4.5);
  mansard(k, [[BX1 - BR, 1269.8], [-1542.6, 1269.8], [-1542.6, 1267.2]], 2.45, 4.5);
  bay(k);
  awning(k);
  if (k.lod > 1) return;
  const brick = k.detail.style.wall;
  m.paint(brick, 0, k.gr);
  for (const x of [-1555.25, -1549.25]) m.box(x, b - 0.2, 1270.8, 0.45, BLO + 0.2, 0.5);
  m.paint(CAP);
  for (const w of k.detail.walls) {
    const e = w.e, z = (e.a[1] + e.b[1]) / 2;
    if (z > 1269 || (z > 1267.3 && e.nx < -0.9)) continue;
    m.relief(e, -0.05, e.len + 0.05, k.mass.y1 - 0.22, k.mass.y1 + 0.04, 0.05, k.lod > 0);
  }
  if (k.lod > 0) return;
  const e = edgeAB([-1563.9, 1269.8], [-1542.6, 1269.8]);
  m.paint(brick, 0, k.gr);
  for (const px of [-1561.4, -1559.2, -1557.0, -1547.6, -1545.7, -1543.8]) m.relief(e, px + 1563.9 - 0.18, px + 1563.9 + 0.18, b - 0.2, b + 2.45, 0.08);
}

export default { id: 'osm:way/332091963', keepCorrections: true, draw } satisfies Site;
