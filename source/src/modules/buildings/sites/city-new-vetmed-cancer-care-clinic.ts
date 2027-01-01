import { SURF, at, shade, mixc, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Wall, type XZ } from './_api.ts';

type Rect = [number, number, number, number];
const SKIN = SURF.metal;
const TONES = [0x777874, 0x848580, 0x91928c, 0x9e9f98, 0xacada5];
const FRAME = 0x1d1f20, COPING = 0x6c6d69, BASE = 0x8d8a83, PAVE = 0xa9a69e, MULCH = 0x665a4c;

function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function minus(r: Rect, holes: Rect[]): Rect[] {
  let out = [r];
  for (const h of holes) {
    const next: Rect[] = [];
    for (const q of out) {
      if (h[0] >= q[1] || h[1] <= q[0] || h[2] >= q[3] || h[3] <= q[2]) { next.push(q); continue; }
      const a = Math.max(q[0], h[0]), b = Math.min(q[1], h[1]);
      if (a > q[0]) next.push([q[0], a, q[2], q[3]]);
      if (b < q[1]) next.push([b, q[1], q[2], q[3]]);
      if (h[2] > q[2]) next.push([a, b, q[2], h[2]]);
      if (h[3] < q[3]) next.push([a, b, h[3], q[3]]);
    }
    out = next;
  }
  return out.filter((q) => q[1] - q[0] > 0.01 && q[3] - q[2] > 0.01);
}

function lay(m: MeshBuf, e: Edge, r: Rect, c: number, holes: Rect[], o: number, s: number = SKIN) {
  m.paint({ s, c });
  for (const q of minus(r, holes)) m.wall(e, q[0], q[1], q[2], q[3], q[0], q[2], o);
}

const slab = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)] as P3[], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)] as P3[], e.tx * k, 0, e.tz * k);

const holesOf = (k: MassSite, w: Wall): Rect[] => [
  ...(w.fit?.panels ?? []).filter((p) => p.win).map((p): Rect => [p.s0, p.s1, p.y0, p.y1]),
  ...k.doors.filter((d) => d.wall === w).map((d): Rect => [d.s - d.w / 2 - 0.2, d.s + d.w / 2 + 0.2, d.ground - 2, d.ground + d.rise + d.h + 0.25]),
];

function spans(w: Wall, y0: number, y1: number): Rect[] {
  return w.runs.map((r): Rect => [r.s0, r.s1, Math.max(y0, r.hide), y1]).filter((q) => q[3] - q[2] > 0.05);
}

function planks(k: MassSite, w: Wall, y0: number, y1: number, lo: number, hi: number) {
  const B = k.model.base, far = k.lod > 0, row = far ? 0.8 : 0.27, o = far ? 0.05 : 0.04;
  const holes = holesOf(k, w), R = rng(k.mass.part * 97 + w.i * 13 + 5), m = k.m;
  const level = (y: number) => Math.min(1, Math.max(0, (y - B - lo) / (hi - lo)));
  for (const [s0, s1, a, b] of spans(w, y0, y1)) {
    const n = Math.max(1, Math.round((b - a) / row)), h = (b - a) / n;
    let prev = -1;
    for (let i = 0; i < n; i++) {
      const y = a + i * h, t = level(y + h / 2);
      let s = s0, len = (far ? 2 : 0.8) + R() * (far ? 3 : 2.6);
      while (s < s1 - 0.01) {
        let e = Math.min(s1, s + len);
        if (s1 - e < 1.2) e = s1;
        if (far) lay(m, w.e, [s, e, y, y + h], mixc(TONES[0], TONES[4], Math.min(1, Math.max(0, 0.1 + t * 0.85 + (R() - 0.5) * 0.25))), holes, o);
        else {
          let idx = Math.min(4, Math.max(0, Math.round(0.3 + t * 3.4 + (R() - 0.5) * 2.2)));
          if (idx === prev && R() < 0.7) idx = idx === 4 || (idx > 0 && R() < 0.5) ? idx - 1 : idx + 1;
          prev = idx;
          lay(m, w.e, [s, e, y, y + h], TONES[idx], holes, o);
        }
        s = e; len = far ? 3.5 + R() * 3 : [1.5, 2.0, 2.5, 3.0, 3.6][Math.floor(R() * 5)];
      }
    }
    if (!far) reveals(k, w, [s0, s1, a, b], o);
  }
}

function reveals(k: MassSite, w: Wall, r: Rect, o: number) {
  const m = k.m.paint({ s: SKIN, c: 0x55565a });
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.s1 <= r[0] || p.s0 >= r[1] || p.y1 <= r[2] || p.y0 >= r[3]) continue;
    if (p.y1 < r[3]) slab(m, w.e, p.s0, p.s1, p.y1, 0, o, -1);
    if (p.y0 > r[2]) slab(m, w.e, p.s0, p.s1, p.y0, 0, o, 1);
    if (p.s0 > r[0] + 0.01) cheek(m, w.e, p.s0, p.y0, p.y1, 0, o, 1);
    if (p.s1 < r[1] - 0.01) cheek(m, w.e, p.s1, p.y0, p.y1, 0, o, -1);
  }
}

function grid(k: MassSite, w: Wall, y0: number, y1: number, cw: number, ch: number, c: number, clear: Rect[] = []) {
  const holes = [...holesOf(k, w), ...clear], t = 0.022, col = shade(c, 0.7);
  for (const [s0, s1, a, b] of spans(w, y0, y1)) {
    const n = Math.max(1, Math.round((s1 - s0) / cw)), rows = Math.max(1, Math.round((b - a) / ch));
    for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; lay(k.m, w.e, [s - t, s + t, a, b], col, holes, 0.015); }
    for (let j = 1; j < rows; j++) { const y = a + ((b - a) * j) / rows; lay(k.m, w.e, [s0, s1, y - t, y + t], col, holes, 0.018); }
  }
}

function frames(k: MassSite, w: Wall, bars = true) {
  const m = k.m, e = w.e, t = 0.06;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    const d = p.depth, f = d + 0.06, y0 = p.y0 + t, y1 = p.y1 - t;
    m.paint({ s: SURF.metal, c: FRAME });
    const face = (a: number, b: number, c: number, g: number) => m.wall(e, a, b, c, g, a, c, f);
    face(p.s0, p.s1, y1, p.y1); slab(m, e, p.s0, p.s1, y1, d, f, -1);
    face(p.s0, p.s1, p.y0, y0); slab(m, e, p.s0, p.s1, y0, d, f, 1);
    face(p.s0, p.s0 + t, y0, y1); cheek(m, e, p.s0 + t, y0, y1, d, f, 1);
    face(p.s1 - t, p.s1, y0, y1); cheek(m, e, p.s1 - t, y0, y1, d, f, -1);
    if (d >= 0) { cheek(m, e, p.s0, p.y0, p.y1, d, f, -1); cheek(m, e, p.s1, p.y0, p.y1, d, f, 1); }
    if (bars) for (let i = 1; i < p.n; i++) {
      const s = p.a + i * p.bw;
      face(s - 0.03, s + 0.03, y0, y1); cheek(m, e, s - 0.03, y0, y1, d, f, -1); cheek(m, e, s + 0.03, y0, y1, d, f, 1);
    }
    if (d < 0 && p.y0 > k.mass.y0 + 0.3) m.paint({ s: SURF.metal, c: 0x4a4b4c }).ebox(e, p.s0, p.s1, p.y0 - 0.03, p.y0 + 0.01, d, 0.07);
  }
}

function coping(k: MassSite, w: Wall, c = COPING) {
  for (const r of w.runs) {
    if (r.hide >= k.top - 0.05) continue;
    k.m.paint({ s: SURF.metal, c });
    if (k.lod) k.m.wall(w.e, r.s0, r.s1, k.top - 0.2, k.top + 0.06, r.s0, k.top, 0.08);
    else k.m.ebox(w.e, r.s0, r.s1, k.top - 0.2, k.top + 0.06, -0.02, 0.08);
  }
}

function footing(k: MassSite, w: Wall, top: number) {
  const holes = holesOf(k, w);
  for (const r of w.runs) {
    if (r.hide > -Infinity) continue;
    k.m.paint({ s: SURF.concrete, c: BASE });
    for (const q of minus([r.s0, r.s1, k.mass.foot - 0.3, top], holes)) k.m.relief(w.e, q[0], q[1], q[2], q[3], 0.05, true);
  }
}

const bow = (x: number) => { const t = Math.max(0, (x - 451) / 22); return 1821 - 4.5 * t * t; };

function drape(k: MassSite, x0: number, x1: number, za: (x: number) => number, zb: (x: number) => number, s: number, c: number, lift = 0.07) {
  const step = k.lod ? 6 : 2.5, nx = Math.max(1, Math.ceil((x1 - x0) / step));
  const m = k.m.paint({ s, c });
  const P = (x: number, t: number): P3 => { const z = za(x) + (zb(x) - za(x)) * t; return [x, k.groundY(x, z) + lift, z]; };
  const nz = Math.max(1, Math.ceil(Math.max(zb(x0) - za(x0), zb(x1) - za(x1)) / step));
  for (let i = 0; i < nx; i++) {
    const a = x0 + ((x1 - x0) * i) / nx, b = x0 + ((x1 - x0) * (i + 1)) / nx;
    for (let j = 0; j < nz; j++) m.faceTo([P(a, j / nz), P(b, j / nz), P(b, (j + 1) / nz), P(a, (j + 1) / nz)], 0, 1, 0);
  }
}
const K = (v: number) => () => v;

function ribbon(k: MassSite, line: XZ[], w: number, lift: number) {
  const m = k.m.paint({ s: SURF.concrete, c: PAVE }), step = k.lod ? 6 : 2.5, pts: XZ[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 1; j <= n; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
  }
  const side = (i: number, g: number): P3 => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const x = pts[i][0] - ((b[1] - a[1]) / l) * g * w * 0.5, z = pts[i][1] + ((b[0] - a[0]) / l) * g * w * 0.5;
    return [x, k.groundY(x, z) + lift, z];
  };
  for (let i = 1; i < pts.length; i++) m.faceTo([side(i - 1, -1), side(i, -1), side(i, 1), side(i - 1, 1)], 0, 1, 0);
}
const bend = (a: XZ, c: XZ, b: XZ, n = 6): XZ[] => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
});

const leafV = (m: MeshBuf, c: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
  const l = Math.hypot(nx, ny, nz) || 1;
  m.paint({ s: SURF.foliage, c });
  return m.v(x, y, z, nx / l, ny / l, nz / l, x + y * 0.6, z - y * 0.8);
};
function face3(m: MeshBuf, a: number, b: number, c: number, nx: number, ny: number, nz: number) {
  const f = m.f, i = a * 10, j = b * 10, q = c * 10;
  const ux = f[j] - f[i], uy = f[j + 1] - f[i + 1], uz = f[j + 2] - f[i + 2], vx = f[q] - f[i], vy = f[q + 1] - f[i + 1], vz = f[q + 2] - f[i + 2];
  if ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0) m.tri(a, c, b); else m.tri(a, b, c);
}

function ridge(m: MeshBuf, x: number, y: number, z: number, len: number, r: number, h: number, c: number) {
  const lo = shade(c, 0.7), hi = shade(c, 1.05), dz = (bow(x + len) - bow(x - len)) / 2;
  const E = (i: number, j: number) => leafV(m, lo, x + i * len, y - 0.03, z + i * dz + j * r, i * 0.4, 0.8, j);
  const T = (i: number) => leafV(m, hi, x + i * len * 0.8, y + h, z + i * dz * 0.8, 0, 1, 0);
  const a = E(-1, -1), b = E(1, -1), d = E(1, 1), e = E(-1, 1), p = T(-1), q = T(1);
  face3(m, a, b, q, 0, 0.5, -1); face3(m, a, q, p, 0, 0.5, -1);
  face3(m, e, d, q, 0, 0.5, 1); face3(m, e, q, p, 0, 0.5, 1);
  face3(m, a, e, p, -1, 0.5, 0); face3(m, b, d, q, 1, 0.5, 0);
}

function tuft(m: MeshBuf, x: number, y: number, z: number, r: number, h: number, c: number, R: () => number, n: number, seen?: number) {
  const turn = R() * 6.28;
  for (let i = 0; i < n; i++) {
    const a = turn + i * 2.39996 + R() * 0.6, f = Math.sqrt((i + 0.5) / n), dx = Math.cos(a), dz = Math.sin(a);
    const tw = seen === undefined ? a + (R() - 0.5) * 2.4 : i % 5 === 4 ? a : seen + (R() - 0.5) * 2.2;
    const fx = Math.cos(tw), fz = Math.sin(tw), w = Math.min(0.055, r * (0.07 + R() * 0.035)), px = -fz * w, pz = fx * w;
    const b0 = r * 0.6 * f, out = r * (0.25 + 0.9 * f) * (0.85 + R() * 0.3), up = h * (1.05 - 0.5 * f * f) * (0.8 + R() * 0.3);
    const col = shade(c, 0.9 + R() * 0.2), lo = shade(col, 0.72), bx = x + dx * b0, bz = z + dz * b0, by = y - 0.02;
    const p0 = leafV(m, lo, bx - px, by, bz - pz, dx * 0.3, 1, dz * 0.3), p1 = leafV(m, lo, bx + px, by, bz + pz, dx * 0.3, 1, dz * 0.3);
    const tip = leafV(m, shade(col, 1.12), x + dx * out, y + up, z + dz * out, dx * 0.4, 1, dz * 0.4);
    if (seen === undefined) { m.tri(p0, p1, tip); m.tri(p0, tip, p1); } else face3(m, p0, p1, tip, fx, 0.1, fz);
  }
}

const GRASS = [0x74733f, 0x7e7444, 0x686e3a, 0x84784a];
const SOUTH = Math.PI / 2, WEST = Math.PI;

const CURB: XZ[] = [[470.6, 1780], [470.5, 1799], [473.6, 1807.8], [480.5, 1814.6]];
function curbX(z: number) {
  for (let i = 1; i < CURB.length; i++) {
    const [a, b] = [CURB[i - 1], CURB[i]];
    if (z <= b[1] || i === CURB.length - 1) return a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]);
  }
  return CURB[0][0];
}

function across(k: MassSite, z0: number, z1: number, xa: (z: number) => number, xb: (z: number) => number, s: number, c: number, lift: number) {
  const step = k.lod ? 6 : 2.5, nz = Math.max(1, Math.ceil((z1 - z0) / step)), nx = Math.max(1, Math.ceil((xb(z1) - xa(z1)) / step));
  const m = k.m.paint({ s, c });
  const P = (i: number, j: number): P3 => { const z = z0 + ((z1 - z0) * j) / nz, x = xa(z) + ((xb(z) - xa(z)) * i) / nx; return [x, k.groundY(x, z) + lift, z]; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

function smooth(p: XZ[], per = 4): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let j = 0; j < per; j++) {
      const t = j / per, f = (q: number) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

function fan(k: MassSite, c0: XZ, edge: XZ[], s: number, c: number, lift: number) {
  const m = k.m.paint({ s, c }), P = ([x, z]: XZ): P3 => [x, k.groundY(x, z) + lift, z];
  for (let i = 1; i < edge.length; i++) m.faceTo([P(c0), P(edge[i - 1]), P(edge[i])], 0, 1, 0);
}

const SOIL = 0.05;
const front = (x: number) => bow(x) + 3.5;

function grounds(k: MassSite) {
  const walk = (x0: number, x1: number, a: (x: number) => number, b: (x: number) => number, lift = 0.08) => drape(k, x0, x1, a, b, SURF.concrete, PAVE, lift);
  walk(458, 461.4, K(1788), K(1807.5));
  const N0 = 1789.6, S0 = 1803.4, W = 2.4;
  walk(461.2, 468, K(N0), K(N0 + W), 0.07);
  walk(461.2, 470.5, K(S0), K(S0 + W), 0.07);
  across(k, 1780.5, 1799, (z) => curbX(z) - 3.2, (z) => curbX(z) + 0.1, SURF.concrete, PAVE, 0.075);
  across(k, 1799, 1807.8, (z) => curbX(z) - 3.2, (z) => curbX(z) + 0.1, SURF.concrete, PAVE, 0.075);
  across(k, 1807.8, 1811, (z) => curbX(z) - 3.4, (z) => curbX(z) + 0.1, SURF.concrete, PAVE, 0.075);
  across(k, N0 + W - 0.1, S0 + 0.1, K(461.3), (z) => curbX(z) - 3, SURF.gravel, MULCH, SOIL);
  const R = rng(311);
  if (k.lod === 0) {
    for (let j = 0; j < 6; j++) for (let i = 0; i < 3; i++) {
      const z = N0 + W + 1.1 + j * 1.75 + R() * 0.5, x = 462.6 + ((curbX(z) - 4.4 - 462.6) * (i + (j % 2) * 0.4 + R() * 0.3)) / 2.7, g = 0.9 + R() * 0.35;
      tuft(k.m, x, k.groundY(x, z) + SOIL, z, 0.52 * g, 0.6 * g, GRASS[((j >> 1) + (i >> 1)) % 4], R, 32);
    }
  }
  walk(460, 462.8, K(1807.3), K(1812.6), 0.075);
  walk(462.6, 466.2, K(1810.4), K(1812.6), 0.07);
  walk(466, 477, (x) => Math.max(1810.4, 1807.8 + (x - 473.7) * 0.99), (x) => Math.max(1816.9, bow(x) + 0.4));
  ribbon(k, [[469.6, 1817.6], ...bend([469.6, 1822], [469.6, 1826], [472.8, 1830.6])], 2.8, 0.065);
  fan(k, [469.4, 1822.4], [[469.4, 1821.8], ...bend([464.5, front(464.5) + 0.8], [468.2, front(468.2) + 0.9], [468.9, 1826], k.lod ? 3 : 6), [469.6, 1826]], SURF.concrete, PAVE, 0.062);

  const corner = smooth([[428, 1830.6], [429.6, 1828.2], [432.5, 1825.9], [436, front(436) + 0.2], [439, front(439)]], k.lod ? 2 : 4);
  ribbon(k, [...corner, ...[445, 451, 455, 459, 463, 469.5].map((x): XZ => [x, front(x)])], 1.9, 0.06);
  drape(k, 438.5, 468.5, (x) => bow(x) + 1.2, (x) => front(x) - 0.6, SURF.gravel, MULCH, SOIL);
  across(k, 1810.6, 1821.6, (z) => 435.5 + 2 * Math.max(0, 1 - (z - 1810.6) / 2.6) ** 2, K(438.9), SURF.gravel, MULCH, SOIL);
  const rim = smooth([[435.5, 1821.6], [435.8, 1822.7], [436.8, 1823.6], [438.6, front(438.6) - 0.6]], k.lod ? 1 : 2);
  fan(k, [438.9, 1821.5], [[435.5, 1821.5], ...rim, [438.9, front(438.9) - 0.6]], SURF.gravel, MULCH, SOIL - 0.004);
  if (k.lod === 0) for (const [x, z] of [[436.2, 1814.5], [436.2, 1816.5], [436.2, 1818.5], [436.2, 1820.5], [436.4, 1822.2], [437.4, 1823.1]]) tuft(k.m, x, k.groundY(x, z) + SOIL, z, 0.42, 0.5, GRASS[1], R, 36, 2.6);
  bed(k);
}

function bed(k: MassSite) {
  const m = k.m, near = k.lod === 0;
  const xw = 436.9, zn = 1812.6, x1 = 466, r = 0.9, inner = (x: number) => bow(x) - 1.6, outer = (x: number) => bow(x) + 1.5, B = k.model.base, top = B + 0.8, soil = top - 0.1;
  const curb = { s: SURF.concrete, c: 0xb8b4ab }, t = 0.25;
  const cx = xw + r, cz = outer(xw) - r, arc = near ? 4 : 2, n = near ? 10 : 5;
  const line: XZ[] = [[xw, zn]];
  for (let i = 0; i <= arc; i++) { const a = Math.PI - (i / arc) * (Math.PI / 2); line.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  for (let i = 1; i <= n; i++) { const x = cx + ((x1 - cx) * i) / n; line.push([x, outer(x)]); }
  const nrm = line.map((_, i): XZ => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
  const Q = (i: number, y: number, o = 0): P3 => [line[i][0] + nrm[i][0] * o, y, line[i][1] + nrm[i][1] * o];
  for (let i = 1; i < line.length; i++) {
    const j = i - 1, nx = nrm[i][0] + nrm[j][0], nz = nrm[i][1] + nrm[j][1];
    m.paint(curb);
    m.faceTo([Q(j, B - 0.6), Q(i, B - 0.6), Q(i, top), Q(j, top)], nx, 0, nz);
    if (k.col) continue;
    m.faceTo([Q(j, top), Q(i, top), Q(i, top, -t), Q(j, top, -t)], 0, 1, 0);
    if (near) m.faceTo([Q(j, soil, -t), Q(i, soil, -t), Q(i, top, -t), Q(j, top, -t)], -nx, 0, -nz);
    m.paint({ s: SURF.gravel, c: MULCH });
    if (i <= arc + 1) m.faceTo([[438.8, soil, zn], Q(j, soil, -t), Q(i, soil, -t)], 0, 1, 0);
    else m.faceTo([[i === arc + 2 ? 438.8 : line[j][0], soil, inner(line[j][0])], [line[i][0], soil, inner(line[i][0])], Q(i, soil, -t), Q(j, soil, -t)], 0, 1, 0);
  }
  m.paint(curb);
  m.faceTo([[xw, B - 0.6, zn], [438.8, B - 0.6, zn], [438.8, top, zn], [xw, top, zn]], 0, 0, -1);
  m.faceTo([[x1, B - 0.6, inner(x1)], [x1, B - 0.6, outer(x1)], [x1, top, outer(x1)], [x1, top, inner(x1)]], 1, 0, 0);
  if (k.col) return;
  m.faceTo([[xw, top + 0.005, zn], [438.8, top + 0.005, zn], [438.8, top + 0.005, zn + t], [xw, top + 0.005, zn + t]], 0, 1, 0);
  m.faceTo([[x1, top + 0.005, inner(x1)], [x1 - t, top + 0.005, inner(x1)], [x1 - t, top + 0.005, outer(x1)], [x1, top + 0.005, outer(x1)]], 0, 1, 0);
  if (!near) {
    for (let x = 441; x < 465; x += 5.5) ridge(m, x, soil, outer(x) - 0.9, 2.5, 0.45, 0.5, shade(GRASS[0], 0.85));
    return;
  }
  const R = rng(77);
  let c = GRASS[0];
  for (let x = xw + 1.1, i = 0; x < x1 - 0.5; x += 0.85 + R() * 0.2, i++) {
    if (i % 4 === 0) c = GRASS[Math.floor(R() * 4)];
    const g = 0.9 + R() * 0.3;
    tuft(m, x, soil, outer(x) - 0.85 - R() * 0.25, 0.62 * g, 0.68 * g, shade(c, 0.94 + R() * 0.12), R, 46, SOUTH);
  }
  for (let z = zn + 1; z < 1820.5; z += 1.2) tuft(m, xw + 0.95, soil, z, 0.55, 0.62, GRASS[2], R, 36, WEST);
  for (let x = 438.4; x < 465.5; x += 1.15 + R() * 0.35) {
    const z = outer(x) + 0.5;
    tuft(m, x, k.groundY(x, z) + SOIL, z, 0.45, 0.52 + R() * 0.12, GRASS[Math.floor(R() * 4)], R, 42, SOUTH);
  }
}

function parapet(k: MassSite, h: number, t = 0.25) {
  const m = k.m, y0 = k.mass.y1, y1 = y0 + h, c = k.detail.style.wall.c, near = k.lod === 0;
  for (const w of k.detail.walls) for (const r of w.runs) {
    if (r.hide > y0 + 0.05) continue;
    const e = w.e, a = r.s0, b = r.s1;
    m.paint({ s: SKIN, c }).wall(e, a, b, y0, y1, a, y0, 0);
    m.paint({ s: SURF.metal, c: shade(c, 1.18) });
    slab(m, e, a, b, y1, -t, near ? 0.04 : 0, 1);
    if (near) { m.wall(e, a, b, y1 - 0.1, y1, a, y1, 0.04); slab(m, e, a, b, y1 - 0.1, 0, 0.04, -1); }
    m.paint({ s: SURF.membrane, c: 0xb4b5b4 }).faceTo([at(e, a, y0, -t), at(e, b, y0, -t), at(e, b, y1, -t), at(e, a, y1, -t)] as P3[], -e.nx, 0, -e.nz);
  }
}

function clerestory(k: MassSite) {
  const B = k.model.base, y0 = k.mass.y0, y1 = k.top + RIM, head = B + 5.08, col = shade(k.detail.style.wall.c, 0.8), t = 0.016;
  for (const w of k.detail.walls) {
    const holes = holesOf(k, w), wins = (w.fit?.panels ?? []).filter((p) => p.win);
    for (const [s0, s1, a, b] of spans(w, y0, y1)) {
      const up = (s: number) => lay(k.m, w.e, [s - t, s + t, a, b], col, holes, 0.012);
      if (wins.length) {
        for (const p of wins) for (let i = 0; i <= p.n; i++) up(p.a + i * p.bw);
        const lo = Math.min(...wins.map((p) => p.s0)), hi = Math.max(...wins.map((p) => p.s1));
        for (const [u, v] of [[s0, lo], [hi, s1]]) { const n = Math.round((v - u) / 1.1); for (let i = 1; i < n; i++) up(u + ((v - u) * i) / n); }
      } else {
        const n = Math.max(1, Math.round((s1 - s0) / 1.2));
        for (let i = 1; i < n; i++) up(s0 + ((s1 - s0) * i) / n);
      }
      for (const y of [head, y1 - 0.3]) lay(k.m, w.e, [s0, s1, y - t, y + t], col, holes, 0.015);
    }
  }
}
const RIM = 0.22;

function plant(k: MassSite) {
  const m = k.m, y = k.mass.y1, near = k.lod === 0, steel = { s: SURF.metal, c: 0xa7a9aa }, pale = { s: SURF.metal, c: 0xc9c9c4 };
  const cx = 449.2, cz = 1793;
  if (!near) { m.paint(pale).box(cx, y, cz, 1.5, 1.25, 0.6); m.paint(steel).box(452.6, y, 1801, 0.5, 1.7, 0.5); return; }
  m.paint(pale).box(cx, y + 0.45, cz, 1.5, 0.8, 0.6);
  m.paint(steel);
  for (const dx of [-0.6, 0.6]) m.box(cx + dx, y, cz, 0.08, 0.45, 0.5, 1, 0, 3);
  m.paint({ s: SURF.metal, c: 0x6a6c6e });
  for (const dx of [-0.36, 0.36]) m.faceTo(Array.from({ length: 8 }, (_, i): P3 => [cx + dx + Math.cos(i * 0.7854) * 0.25, y + 0.85 + Math.sin(i * 0.7854) * 0.25, cz + 0.32]), 0, 0, 1);
  m.paint(pale).box(452.6, y, 1801, 0.8, 0.4, 0.8);
  m.paint(steel).cyl(452.6, y + 0.4, 1801, 0.24, 0.24, 1.3, 8);
  m.cyl(452.6, y + 0.8, 1801, 0.32, 0.32, 0.25, 8);
  const hx = 451, hz = 1804.5, q = 0.7;
  m.paint({ s: SURF.metal, c: 0x8c8e8f }).box(hx, y, hz, 1.1, 0.35, 1.1);
  m.paint(steel);
  const posts: XZ[] = [[hx - q, hz + q], [hx - q, hz - q], [hx + q, hz - q], [hx + q, hz + q]];
  for (const [px, pz] of posts) m.box(px, y, pz, 0.06, 1.1, 0.06, 1, 0, 3);
  for (let i = 1; i < 4; i++) for (const h of [0.6, 1.08]) m.beam([posts[i - 1][0], y + h, posts[i - 1][1]], [posts[i][0], y + h, posts[i][1]], 0.05);
  for (const dx of [0, 0.4]) m.cyl(455.2 + dx, y, 1799, 0.1, 0.1, 1.3, 6);
  m.beam([457.2, y, 1806.5], [457.2, y + 0.9, 1806.5], 0.07);
  m.beam([457.2, y + 0.9, 1806.5], [457.4, y + 1.02, 1806.5], 0.07);
  m.beam([457.4, y + 1.02, 1806.5], [457.55, y + 0.82, 1806.5], 0.07);
}

const fits = (model: Model) => model.masses.some((q) => q.part === 11);

export default {
  id: 'new:vetmed-cancer-care-clinic',
  keepCorrections: true,
  arrange(_city, model) {
    if (!fits(model)) return;
    for (const d of model.doors ?? []) if (model.masses[d.mass].part === 0 && d.kind === 'flush') d.kind = 'store';
  },
  draw(k) {
    if (k.lod > 1 || !fits(k.model)) return;
    const B = k.model.base, part = k.mass.part, c = k.detail.style.wall.c, near = k.lod === 0;
    const foot = k.mass.grounded ? B - 0.4 : k.mass.y0, top = k.top;
    const sill = B + 0.55;
    for (const w of k.detail.walls) {
      if (part === 0) {
        const east = w.e.nx > 0.9 && w.e.a[0] > 457;
        const outer = !east && w.runs.some((r) => r.hide === -Infinity);
        planks(k, w, east ? B + 3.5 : sill, top - 0.2, outer ? 0.5 : 3.8, outer ? 8.2 : 8.6);
        coping(k, w);
        if (!east) footing(k, w, sill);
        if (east) {
          k.m.paint({ s: SURF.metal, c: FRAME }).relief(w.e, 0, 19.5, B + 3.25, B + 3.5, 0.1, !near);
          for (const d of k.doors) if (d.wall === w && near) k.m.paint({ s: SURF.concrete, c: PAVE }).ebox(w.e, d.s - d.w / 2 - 0.3, d.s + d.w / 2 + 0.3, d.ground - 0.5, d.ground + d.rise + 0.06, 0, 0.7, 1);
        }
      }
      if (part === 11) { planks(k, w, foot, top - 0.2, 3.8, 8.6); coping(k, w); }
      if (part === 3) {
        planks(k, w, sill, top - 0.2, 0.5, 8.5);
        coping(k, w); footing(k, w, sill);
      }
      if (part === 4 && w.e.nx < -0.9) { planks(k, w, sill, top, 0.5, 8.5); footing(k, w, sill); }
      if (!near) continue;
      if (part === 1) grid(k, w, B + 4.4, top, 1.3, 1.75, c);
      if (part === 8) grid(k, w, B + 0.7, top, 1.15, 9, c);
      if (part === 1 && w.e.nx > 0.9) grid(k, w, B, B + 4.4, 1.1, 1.5, c);
      if (part === 6) {
        const [sa, sb] = [437.5, 447.5].map((x) => (x - w.e.a[0]) * w.e.tx).sort((a, b) => a - b);
        grid(k, w, foot, top + RIM - 0.1, 1.2, 2, shade(c, 1.12), w.e.nz > 0.99 ? [[sa, sb, B + 3.65, B + 4.15]] : []);
      }
      if (part === 5) grid(k, w, B, top, 0.8, 9, c);
      if (part === 9) grid(k, w, foot, top, 1.4, 2, c);
      if (part === 0 || part === 7) frames(k, w);
      if (part === 1) frames(k, w, false);
    }
    if (part === 0) grounds(k);
    if (part === 6 || part === 7) parapet(k, RIM);
    if (part === 7 && near) clerestory(k);
    if (part === 0) plant(k);
    if (near && (part === 0 || part === 3)) {
      const vents = part === 0 ? [[455, 1785], [455.5, 1792], [448.5, 1803], [441, 1786]] : [[440, 1795], [443, 1801], [441, 1808]];
      for (const [x, z] of vents) k.m.paint({ s: SURF.metal, c: 0x55575a }).cyl(x, k.mass.y1, z, 0.07, 0.07, 0.6, 6);
    }
  },
  collide(k) { if (k.mass.part === 0 && fits(k.model)) bed(k); },
} satisfies Site;
