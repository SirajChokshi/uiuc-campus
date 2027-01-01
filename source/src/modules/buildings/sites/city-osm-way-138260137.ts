import { SURF, at, mixc, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';

const plain = (c: number): Surf => ({ s: SURF.plain, c });
const ROOF = 0x84858a;
const WALL = 0xc9b69a;
const SLAB: Surf = { s: SURF.concrete, c: 0xa89e8e };
const STEP: Surf = { s: SURF.concrete, c: 0xa59c90 };
const LEAF = 0x3a302c;
const PIPE = plain(0x5e554d);
const RAIL = plain(0x8d8a86);
const UNIT = plain(0xa3a4a2);

const NOTCHES: [number, number][] = [[403.2, 404.9], [406.5, 408.2]];
const LIP = 0.6;
const FASCIA = 0.42, OVER = 1.3, PITCH = 1.6 / 6.2;
const GAP = 0.68;
const BAY = 1.33;
const UPPER = [[394.6, 1794.0, 410.6, 1809.8], [351.9, 1797.4, 391.8, 1806.6], [389.5, 1798.9, 397, 1805.1]];
const under = (x: number, z: number) => UPPER.some(([a, b, c, d]) => x > a + 0.05 && x < c - 0.05 && z > b + 0.05 && z < d - 0.05);

const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const rnd = (i: number) => { const v = Math.sin(i * 91.7 + 13.1) * 43758.5453; return v - Math.floor(v); };
const gy = (k: MassSite, e: Edge, s: number, o: number) => { const p = pt2(e, s, o); return k.groundY(p[0], p[1]); };
const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);


function slope(f: P3[]) {
  const [A, B, C, E] = f, L = Math.hypot(B[0] - A[0], B[2] - A[2]), tx = (B[0] - A[0]) / L, tz = (B[2] - A[2]) / L;
  const S = (p: P3) => (p[0] - A[0]) * tx + (p[2] - A[2]) * tz;
  let ix = -tz, iz = tx;
  if ((C[0] - A[0]) * ix + (C[2] - A[2]) * iz < 0) { ix = -ix; iz = -iz; }
  const run = (C[0] - A[0]) * ix + (C[2] - A[2]) * iz, rise = C[1] - A[1], sE = S(E), sC = S(C);
  const l = Math.hypot(run, rise), nx = (-ix * rise) / l, ny = run / l, nz = (-iz * rise) / l;
  const P = (s: number, r: number, o = 0): P3 => [A[0] + tx * s + ix * r + nx * o, A[1] + (rise * r) / run + ny * o, A[2] + tz * s + iz * r + nz * o];
  const left = (r: number) => (sE * r) / run, right = (r: number) => L + ((sC - L) * r) / run;
  return { L, run, rise, sE, sC, P, left, right, tx, tz, n: [nx, ny, nz] as P3 };
}
type Slope = ReturnType<typeof slope>;

function rhythm(F: Slope, gap: number) {
  const lo = Math.min(0, F.sE), hi = Math.max(F.L, F.sC), n = Math.max(1, Math.round((hi - lo) / gap));
  return Array.from({ length: n }, (_, i) => lo + ((i + 0.5) * (hi - lo)) / n);
}

function seams(k: MassSite, F: Slope, r0: number, clip: boolean) {
  const m = k.m, w = k.lod ? 0.07 : 0.035;
  m.paint(plain(shade(ROOF, 0.7)));
  for (const s of rhythm(F, k.lod ? 1.8 : GAP)) {
    let a = r0, b = F.run;
    for (const [s0, s1, sign] of [[0, F.sE, 1], [F.L, F.sC, -1]]) {
      const d = s1 - s0, in0 = (s - s0) * sign, in1 = (s - s1) * sign;
      if (in0 < 0 && in1 < 0) { b = a; break; }
      const r = ((s - s0) / (d || 1e-9)) * F.run;
      if (in0 < 0) a = Math.max(a, r); else if (in1 < 0) b = Math.min(b, r);
    }
    if (clip) for (let r = Math.max(0, a); r < b; r += 0.25) { const p = F.P(s, r); if (under(p[0], p[2])) { b = r; break; } }
    if (b - a < 0.3) continue;
    m.faceTo([F.P(s - w, a, 0.05), F.P(s + w, a, 0.05), F.P(s + w, b, 0.05), F.P(s - w, b, 0.05)], ...F.n);
  }
}

const sheet = (m: MeshBuf, F: Slope, r0: number) => { m.paint(plain(ROOF)); band(m, F, r0, F.run, 0.035); };

function band(m: MeshBuf, F: Slope, r0: number, r1: number, o = 0.07) {
  m.faceTo([F.P(F.left(r0), r0, o), F.P(F.right(r0), r0, o), F.P(F.right(r1), r1, o), F.P(F.left(r1), r1, o)], ...F.n);
}

function hips(m: MeshBuf, F: Slope, w: number, r0: number) {
  const r1 = F.run;
  if (Math.abs(F.sE) > 0.1) m.faceTo([F.P(F.left(r0), r0, 0.07), F.P(F.left(r0) + w, r0, 0.07), F.P(F.left(r1) + w, r1, 0.07), F.P(F.left(r1), r1, 0.07)], ...F.n);
  if (Math.abs(F.sC - F.L) > 0.1) m.faceTo([F.P(F.right(r0), r0, 0.07), F.P(F.right(r0) - w, r0, 0.07), F.P(F.right(r1) - w, r1, 0.07), F.P(F.right(r1), r1, 0.07)], ...F.n);
}

function unit(k: MassSite, x: number, y: number, z: number, w: number, d: number, h: number) {
  const m = k.m, t = y + h - 0.03;
  m.paint(UNIT).box(x, y - 0.05, z, w, h, d);
  m.paint(plain(0x4a4b4e)).faceTo([[x - w * 0.3, t, z - d * 0.3], [x + w * 0.3, t, z - d * 0.3], [x + w * 0.3, t, z + d * 0.3], [x - w * 0.3, t, z + d * 0.3]], 0, 1, 0);
}

function notches(k: MassSite) {
  const m = k.m, R = k.detail.roof, y0 = R.eave, y1 = R.top - LIP, zf = 1794, run = 1.2;
  const Z = (y: number) => zf + (run * (y - y0)) / (R.top - y0), zb = Z(y1);
  for (const [a, b] of NOTCHES) {
    m.paint(plain(0x6a6b70)).faceTo([[a, y0 - 0.2, zb], [b, y0 - 0.2, zb], [b, y1, zb], [a, y1, zb]], 0, 0, -1);
    if (k.lod === 2) continue;
    m.paint(plain(shade(ROOF, 0.95))).faceTo([[a, y0, zf], [a, y0, zb], [a, y1, zb]], 1, 0, 0);
    m.paint(plain(shade(ROOF, 0.8))).faceTo([[b, y0, zf], [b, y0, zb], [b, y1, zb]], -1, 0, 0);
    m.paint(plain(shade(ROOF, 0.9))).faceTo([[a, y0 + 0.25, Z(y0 + 0.25)], [b, y0 + 0.25, Z(y0 + 0.25)], [b, y0 + 0.25, zb], [a, y0 + 0.25, zb]], 0, 1, 0);
    m.faceTo([[a, y0, zf], [b, y0, zf], [b, y0 + 0.25, Z(y0 + 0.25)], [a, y0 + 0.25, Z(y0 + 0.25)]], 0, 0.3, -1);
    const t = 0.14, on = (x: number, y: number, o = 0.09): P3 => [x, y, Z(y) - o];
    m.paint(plain(shade(ROOF, 1.14)));
    for (const [u, v, p, q] of [[a - t, a, y0, y1 + t], [b, b + t, y0, y1 + t], [a, b, y1, y1 + t]]) m.faceTo([on(u, p), on(v, p), on(v, q), on(u, q)], 0, 0.3, -1);
    if (k.lod) continue;
    m.paint(plain(0x5a5b60));
    for (let y = y0 + 0.6; y < y1 - 0.25; y += 0.4) m.faceTo([[a + 0.12, y, zb - 0.03], [b - 0.12, y, zb - 0.03], [b - 0.12, y + 0.09, zb - 0.03], [a + 0.12, y + 0.09, zb - 0.03]], 0, 0, -1);
    m.paint(plain(0x75767b));
    for (const x of [a + 0.06, b - 0.12]) m.faceTo([[x, y0 + 0.25, zb - 0.04], [x + 0.06, y0 + 0.25, zb - 0.04], [x + 0.06, y1, zb - 0.04], [x, y1, zb - 0.04]], 0, 0, -1);
  }
}

function skylights(k: MassSite) {
  const m = k.m, y = k.detail.roof.top, z = 1802, h = 0.6;
  for (let i = 0; i < 6; i++) {
    const x = 356.5 + i * 6.1, c: P3[] = [[x - h, y + 0.2, z - h], [x + h, y + 0.2, z - h], [x + h, y + 0.2, z + h], [x - h, y + 0.2, z + h]];
    if (!k.lod) m.paint(plain(0x9c9c9a)).box(x, y - 0.05, z, 1.2, 0.25, 1.2, 1, 0, 3);
    m.paint(plain(0xe4e4e0));
    for (let j = 0; j < 4; j++) { const a = c[j], b = c[(j + 1) % 4]; m.faceTo([a, b, [x, y + 0.55, z]], (a[0] + b[0]) / 2 - x, 1, (a[2] + b[2]) / 2 - z); }
  }
}

function mansard(k: MassSite) {
  const m = k.m, R = k.detail.roof, p = k.mass.part;
  if (p === 1) {
    notches(k);
    if (k.lod < 2) { unit(k, 406.5, R.top, 1800, 1.8, 1.4, 1.0); unit(k, 404.5, R.top, 1802.5, 1.4, 1.1, 0.8); }
    if (k.lod === 0) for (const [x, z] of [[399, 1800], [401, 1804], [403, 1799]]) {
      m.paint(UNIT).cyl(x, R.top, z, 0.11, 0.11, 1.1, 6);
    }
  }
  if (p === 2) skylights(k);
  if (k.lod === 2) return;
  for (const f of R.faces) {
    if (f.length !== 4 || (k.lod && p === 3)) continue;
    const F = slope(f);
    if (!k.lod) sheet(m, F, 0);
    seams(k, F, 0, false);
    if (k.lod) continue;
    m.paint(plain(shade(ROOF, 1.1)));
    hips(m, F, 0.12, 0);
  }
  if (p === 3) return;
  const [a, b, c, d] = UPPER[p - 1], r = p === 1 ? 1.2 : 1.1, y = R.top + 0.1, w = 0.22;
  const x0 = a + r - 0.06, x1 = c - r + 0.06, z0 = b + r - 0.06, z1 = d - r + 0.06;
  m.paint(plain(shade(ROOF, 1.12)));
  for (const [u0, v0, u1, v1] of [[x0, z0, x1, z0 + w], [x0, z1 - w, x1, z1], [x0, z0 + w, x0 + w, z1 - w], [x1 - w, z0 + w, x1, z1 - w]]) {
    m.faceTo([[u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1]], 0, 1, 0);
  }
  const lo = y - 0.32;
  m.paint(plain(shade(ROOF, 1.02)));
  m.faceTo([[x0, lo, z0], [x1, lo, z0], [x1, y, z0], [x0, y, z0]], 0, 0, -1);
  m.faceTo([[x0, lo, z1], [x1, lo, z1], [x1, y, z1], [x0, y, z1]], 0, 0, 1);
  m.faceTo([[x0, lo, z0], [x0, lo, z1], [x0, y, z1], [x0, y, z0]], -1, 0, 0);
  m.faceTo([[x1, lo, z0], [x1, lo, z1], [x1, y, z1], [x1, y, z0]], 1, 0, 0);
}


const soffit = (k: MassSite) => k.detail.roof.eave - OVER * PITCH - FASCIA;
const roofAt = (k: MassSite, o: number) => k.detail.roof.eave - o * PITCH;

function skirt(k: MassSite) {
  const m = k.m, R = k.detail.roof, low = soffit(k);
  if (k.lod === 2) return;
  for (const f of R.faces) {
    if (f.length !== 4) continue;
    const F = slope(f), r = -OVER, A = F.P(F.left(r), r), B = F.P(F.right(r), r);
    const out = (p: P3, y: number, o = 0): P3 => { const h = Math.hypot(F.n[0], F.n[2]); return [p[0] + (F.n[0] / h) * o, y, p[2] + (F.n[2] / h) * o]; };
    const nx = F.n[0], nz = F.n[2], top = A[1];
    if (!k.lod) {
      sheet(m, F, r);
      seams(k, F, r + 0.02, true);
      m.paint(plain(shade(ROOF, 1.12))); hips(m, F, 0.16, r);
    }
    const g = -0.55;
    m.paint(plain(shade(ROOF, 0.8)));
    m.faceTo([F.P(F.left(g), g, 0.02), F.P(F.right(g), g, 0.02), F.P(F.right(g), g, 0.13), F.P(F.left(g), g, 0.13)], nx, 0.2, nz);
    if (!k.lod) { m.paint(plain(shade(ROOF, 1.15))); band(m, F, g, g + 0.06, 0.13); }
    m.paint(plain(shade(ROOF, 0.97))).faceTo([out(A, low), out(B, low), out(B, top), out(A, top)], nx, 0, nz);
    m.paint(plain(0xa29d94)).faceTo([out(f[0], low), out(f[1], low), out(B, low), out(A, low)], 0, -1, 0);
    if (k.lod) continue;
    m.paint(plain(shade(ROOF, 1.16))).faceTo([out(A, top - 0.08, 0.03), out(B, top - 0.08, 0.03), out(B, top + 0.03, 0.03), out(A, top + 0.03, 0.03)], nx, 0, nz);
    m.faceTo([out(A, top + 0.03, 0.03), out(B, top + 0.03, 0.03), F.P(F.right(r + 0.1), r + 0.1, 0.04), F.P(F.left(r + 0.1), r + 0.1, 0.04)], 0, 1, 0);
    m.paint(plain(shade(ROOF, 0.8)));
    for (const s of rhythm(F, GAP)) {
      if (s < F.left(r) + 0.1 || s > F.right(r) - 0.1) continue;
      const l = F.P(s - 0.022, r), q = F.P(s + 0.022, r), y1 = top - 0.08;
      m.faceTo([out(l, low, 0.035), out(q, low, 0.035), out(q, y1, 0.035), out(l, y1, 0.035)], nx, 0, nz);
    }
  }
}


function bays(e: Edge, doors: Door[]): { cuts: number[]; door: (Door | undefined)[] } {
  const marks = [0, ...doors.map((d) => d.s), e.len], cuts = [0], door: (Door | undefined)[] = [];
  const half = 0.64;
  for (let i = 0; i < marks.length - 1; i++) {
    const a = marks[i] + (i ? half : 0), b = marks[i + 1] - (i < marks.length - 2 ? half : 0), n = Math.max(1, Math.round((b - a) / BAY));
    for (let j = 1; j <= n; j++) { cuts.push(a + ((b - a) * j) / n); door.push(undefined); }
    if (i < marks.length - 2) { cuts.push(b + 2 * half); door.push(doors[i]); }
  }
  return { cuts, door };
}

function panel(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, c: number, o: number) {
  const m = k.m, rows: [number, number][] = [[y0, 0.9], [y0 + 1.2, 1], [y1, 0.93]];
  let prev = -1;
  for (const [y, f] of rows) {
    m.paint(plain(shade(c, f)));
    const p = at(e, s0, y, o), q = at(e, s1, y, o);
    const i = m.v(p[0], y, p[2], e.nx, 0, e.nz, s0, y);
    m.v(q[0], y, q[2], e.nx, 0, e.nz, s1, y);
    if (prev >= 0) { if (e.nx * e.tz - e.nz * e.tx < 0) m.q(prev, prev + 1, i + 1, i); else m.q(prev + 1, prev, i, i + 1); }
    prev = i;
  }
}

function cladding(k: MassSite, w: Wall, doors: Door[], seen: boolean) {
  const m = k.m, e = w.e, y0 = k.model.base - 0.5, y1 = soffit(k) + 0.02;
  if (k.lod) return;
  const { cuts, door } = bays(e, doors), seed = Math.round(e.a[0] * 7 + e.a[1] * 3);
  m.paint(plain(shade(WALL, 0.66)));
  if (!seen) { for (let i = 1; i < cuts.length - 1; i++) quad(k, e, cuts[i] - 0.02, cuts[i] + 0.02, y0, y1, 0.02); return; }
  quad(k, e, 0, e.len, y0, y1, 0.015);
  for (let i = 0; i < door.length; i++) {
    if (door[i]) continue;
    const a = cuts[i] + (i ? 0.018 : 0), b = cuts[i + 1] - (i < door.length - 1 ? 0.018 : 0);
    panel(k, e, a, b, y0, y1, mixc(shade(WALL, 0.97 + rnd(seed + i) * 0.06), 0xb9ab98, rnd(seed + i * 3.3) * 0.3), 0.035);
  }
}


function unlamp(k: MassSite, d: Door) {
  if (k.lod || k.col) return;
  const m = k.m, f = m.f, idx = m.idx, e = d.wall.e, y = d.ground + d.rise, c = d.s + d.w / 2 + 0.45;
  const [cx, cz] = pt2(e, c, 0.12);
  for (let i = 0; i < m.ni; i += 3) {
    const v = idx[i] * 10;
    if (Math.abs(f[v] - cx) > 0.3 || Math.abs(f[v + 2] - cz) > 0.3 || f[v + 1] < y + 1.75 || f[v + 1] > y + 2.2) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const q = idx[i + j] * 10, s = along(e, f[q], f[q + 2]), o = (f[q] - e.a[0]) * e.nx + (f[q + 2] - e.a[1]) * e.nz;
      inside = Math.abs(s - c) < 0.13 && o > -0.01 && o < 0.27 && f[q + 1] > y + 1.78 && f[q + 1] < y + 2.18;
    }
    if (inside) idx[i + 1] = idx[i + 2] = idx[i];
  }
}

function doorway(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, top = soffit(k) + 0.02, head = y + d.h, o = 0.19, deep = 0.25;
  if (k.lod === 2) return;
  m.paint(plain(LEAF)); quad(k, e, a, b, y - 0.1, top, o);
  if (k.lod) return;
  m.paint(plain(WALL));
  m.relief(e, d.s - 0.66, a + 0.02, y - 0.5, top, deep, true); m.relief(e, b - 0.02, d.s + 0.66, y - 0.5, top, deep, true);
  for (const [s, f] of [[a + 0.02, 1], [b - 0.02, -1], [d.s - 0.66, -1], [d.s + 0.66, 1]]) m.faceTo([at(e, s, y - 0.5, 0), at(e, s, y - 0.5, deep), at(e, s, top, deep), at(e, s, top, 0)], e.tx * f, 0, e.tz * f);
  m.paint(plain(0x4a403b));
  m.ebox(e, a, b, head - 0.04, head + 0.06, o, o + 0.04);
  if (!k.close) return;
  m.paint(plain(0x2a2320)); quad(k, e, b - 0.1, b - 0.085, y, head - 0.04, o + 0.005);
  m.paint(plain(0x6a6560)); quad(k, e, a + 0.06, b - 0.12, y + 0.03, y + 0.25, o + 0.006);
  m.paint(plain(0xb4b6b6));
  m.ebox(e, b - 0.2, b - 0.15, y + 0.95, y + 1.12, o, o + 0.02);
  m.ebox(e, b - 0.19, b - 0.16, y + 1.0, y + 1.03, o, o + 0.08);
  m.ebox(e, b - 0.31, b - 0.16, y + 1.0, y + 1.03, o + 0.06, o + 0.085);
  m.paint(plain(0x9a9894)).ebox(e, a, b, y - 0.05, y + 0.025, 0, deep, 1);
  m.paint(plain(0x55524e)).ebox(e, d.s - 0.18, d.s + 0.18, top - 0.07, top, 0.8, 1.05, 2);
  m.paint({ s: SURF.lamp, c: 0xffe0b0 }); flat(k, e, d.s - 0.14, d.s + 0.14, top - 0.075, 0.83, 1.02, -1);
}

function stoop(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, y = d.ground + d.rise, n = Math.ceil(d.rise / 0.17), r = d.rise / n, land = d.depth + 0.03, t = 0.32;
  const a = d.s - d.w / 2 - 0.45, b = d.s + d.w / 2 + 0.45, end = land + (n - 1) * t, foot = d.ground - 0.4;
  if (k.lod === 2) return end;
  m.paint(STEP);
  if (!k.lod) for (let i = 0; i < n; i++) m.ebox(e, a, b, foot, y + 0.012 - i * r, i ? land + (i - 1) * t : 0, land + i * t, 1);
  m.paint(RAIL);
  const drop = (n - 1) * r, o1 = end - 0.12;
  for (const s of [a + 0.1, b - 0.1]) {
    const P = (o: number, h: number) => at(e, s, h, o);
    if (k.lod) { for (const f of [-1, 1]) m.faceTo([P(0.25, y + 0.84), P(o1, y + 0.84 - drop), P(o1, y + 0.94 - drop), P(0.25, y + 0.94)], e.tx * f, 0, e.tz * f); continue; }
    for (const up of [0.9, 0.48]) {
      m.beam(P(0.25, y + up), P(land - 0.1, y + up), 0.045);
      m.beam(P(land - 0.1, y + up), P(o1, y + up - drop), 0.045);
    }
    m.beam(P(0.25, y), P(0.25, y + 0.92), 0.045);
    m.beam(P(o1, y - drop - 0.02), P(o1, y + 0.92 - drop), 0.045);
    m.beam(P(land - 0.1, y), P(land - 0.1, y + 0.92), 0.045);
  }
  return end;
}

function gutter(k: MassSite, e: Edge, s: number, to: number, lift: number) {
  if (k.lod) return;
  const m = k.m, top = roofAt(k, OVER), low = soffit(k), g = gy(k, e, s, 0.2) + lift, a = Math.min(s, to) - 0.15, b = Math.max(s, to) + 0.15;
  m.paint(plain(shade(ROOF, 0.9)));
  m.ebox(e, a, b, top - 0.18, top - 0.02, OVER, OVER + 0.16, 2);
  m.paint(plain(0x4a4a4c)); flat(k, e, a, b, top - 0.06, OVER, OVER + 0.16);
  m.paint(plain(shade(ROOF, 0.82)));
  m.faceTo([at(e, a, roofAt(k, 0.3), 0.3), at(e, b, roofAt(k, 0.3), 0.3), at(e, b, roofAt(k, 0.3) + 0.16, 0.3), at(e, a, roofAt(k, 0.3) + 0.16, 0.3)], e.nx, 0, e.nz);
  m.faceTo([at(e, a, roofAt(k, 0.3) + 0.16, 0.3), at(e, b, roofAt(k, 0.3) + 0.16, 0.3), at(e, b, roofAt(k, 0.05), 0.05), at(e, a, roofAt(k, 0.05), 0.05)], 0, 1, 0);
  m.paint(PIPE);
  m.ebox(e, s - 0.055, s + 0.055, g + 0.16, low + 0.02, 0.06, 0.15, 3);
  m.ebox(e, s - 0.05, s + 0.05, low - 0.08, low + 0.02, 0.06, OVER - 0.1, 2);
  m.beam(at(e, s, g + 0.2, 0.1), at(e, s, g + 0.07, 0.38), 0.1);
  if (k.close) for (const h of [0.9, 2.0]) quad(k, e, s - 0.075, s + 0.075, g + h, g + h + 0.04, 0.16);
}

function pave(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, surf: Surf, lift = 0.1) {
  if (k.lod === 2) return;
  const n = Math.max(1, Math.ceil((s1 - s0) / (k.lod ? 20 : 5)));
  const G = (s: number, o: number, h = lift) => at(e, s, gy(k, e, s, o) + h, o);
  k.m.paint(surf);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    k.m.faceTo([G(a, o0), G(b, o0), G(b, o1), G(a, o1)], 0, 1, 0);
    if (!k.lod) k.m.faceTo([G(a, o1, -0.25), G(b, o1, -0.25), G(b, o1), G(a, o1)], e.nx, 0, e.nz);
  }
  if (k.lod) return;
  for (const [s, d] of [[s0, -1], [s1, 1]]) k.m.faceTo([G(s, o0, -0.25), G(s, o1, -0.25), G(s, o1), G(s, o0)], e.tx * d, 0, e.tz * d);
  k.m.paint(plain(shade(surf.c, 0.72)));
  for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.m.faceTo([G(s - 0.012, o0, lift + 0.006), G(s + 0.012, o0, lift + 0.006), G(s + 0.012, o1, lift + 0.006), G(s - 0.012, o1, lift + 0.006)], 0, 1, 0); }
}

function walk(k: MassSite, e: Edge, c: number, o0: number, o1: number) {
  if (k.lod === 2) return;
  const a = c - 0.85, b = c + 0.85, mid = Math.max(o0 + 0.3, o1 - 1.1);
  const G = (s: number, o: number, h: number) => at(e, s, gy(k, e, s, o) + h, o);
  const rows = [[o0, 0.07], [mid, 0.05], [o1, -0.03]];
  k.m.paint(SLAB);
  for (let i = 0; i < 2; i++) {
    const [p, hp] = rows[i], [q, hq] = rows[i + 1];
    k.m.faceTo([G(a, p, hp), G(b, p, hp), G(b, q, hq), G(a, q, hq)], 0, 1, 0);
    if (!k.lod) for (const [s, d] of [[a, -1], [b, 1]]) k.m.faceTo([G(s, p, -0.25), G(s, q, -0.25), G(s, q, hq), G(s, p, hp)], e.tx * d, 0, e.tz * d);
  }
}

const joint = (cuts: number[], s: number) => cuts.slice(1, -1).reduce((p, q) => (Math.abs(q - s) < Math.abs(p - s) ? q : p));

function nameSign(k: MassSite, d: Door) {
  if (k.lod) return;
  const e = d.wall.e, c = d.s + 0.64 + 1.5 * BAY, y = d.ground + d.rise + 1.75, w = 0.9, h = 0.35;
  k.m.paint(plain(0x1d2a44));
  k.m.ebox(e, c - w, c + w, y - h, y + h, 0.03, 0.08);
  k.signs.push({ text: 'Clinical Skills Learning Center', p: at(e, c, y, 0.09), nx: e.nx, nz: e.nz, w: 2 * w - 0.05, h: 2 * h - 0.05, fg: 0xffffff, bg: 0x1d2a44, serif: false, lit: false });
}

function frontage(k: MassSite, w: Wall, doors: Door[]) {
  const e = w.e, { cuts } = bays(e, doors);
  const east = e.nx > 0.9, north = e.nz < -0.9, west = e.nx < -0.9 && e.len > 10;
  cladding(k, w, doors, east || north || west);
  for (const d of doors) {
    unlamp(k, d);
    doorway(k, d);
    const end = d.kind === 'stoop' ? stoop(k, d) : 0;
    if (d.main) nameSign(k, d);
    const s = joint(cuts, d.s - 0.64 - 2 * BAY);
    if (end || d.main) gutter(k, e, s, d.s + 1.0, end ? 0.06 : 0.12);
    if (east) {
      if (end) pave(k, e, -0.8, s, 0, 1.9, SLAB, 0.07);
      walk(k, e, d.s, end ? end - 0.1 : 0, 3.5);
    } else if (west) walk(k, e, d.s, 0, 7.4);
    if (!end && !k.lod) k.m.paint(STEP).ebox(e, d.s - 0.85, d.s + 0.85, d.ground - 0.4, Math.max(d.ground + d.rise, d.ground + 0.1) + (north ? 0.06 : 0), 0, 0.8, 1);
  }
  if (east) pave(k, e, 0, e.len, 0, 1.15, SLAB, 0.06);
  else if (west) pave(k, e, 0, e.len, 0, 1.15, SLAB, 0.06);
  else if (north && e.len > 30) {
    pave(k, e, 0, e.len, 0, 3.2, SLAB, 0.12);
    const s = joint(cuts, along(e, 372, 1794));
    gutter(k, e, s, s + 3, 0.12);
  } else if (north) {
    pave(k, e, 0, e.len + 1.4, 0, 1.75, SLAB, 0.12);
    const s = joint(cuts, along(e, 394, 1788));
    gutter(k, e, s, s - 3, 0.12);
  } else if (!k.lod && e.nx < -0.9 && e.a[1] < 1790) pave(k, e, 0, e.len - 3.2, 0, 2.4, SLAB, 0.115);
}

export default {
  id: 'osm:way/138260137',
  style(st, { mass }) {
    if (mass.part > 3) return;
    if (mass.part === 0) { st.wall = plain(WALL); st.trim = plain(ROOF); }
    else st.wall = plain(shade(ROOF, 0.85));
  },
  arrange(_city, model) {
    const base = model.detail![model.masses.findIndex((q) => q.part === 0)];
    if (base) base.roof = { ...base.roof, eaves: base.roof.eaves.map((v) => ({ ...v, inner: true })) };
    for (const d of model.doors ?? []) if (d.kind === 'stoop') { d.rise = 0.45; d.depth = 1.0; d.h = 2.15; }
    const i = model.masses.findIndex((q) => q.part === 1);
    if (i < 0) return;
    const d = model.detail![i], R = d.roof, t = 1 - LIP / (R.top - R.eave);
    const faces: P3[][] = [];
    for (const f of R.faces) {
      const [A, B, C, E] = f;
      if (f.length !== 4 || Math.abs(A[2] - 1794) > 0.05 || Math.abs(B[2] - 1794) > 0.05) { faces.push(f); continue; }
      const lo = (x: number): P3 => [x, A[1], A[2]], hi = (x: number): P3 => [x, C[1], C[2]];
      const mid = (x: number) => mix(lo(x), hi(x), t);
      const [[a0, b0], [a1, b1]] = NOTCHES;
      faces.push([A, lo(b1), hi(b1), E], [lo(a1), lo(b0), hi(b0), hi(a1)], [lo(a0), B, C, hi(a0)]);
      for (const [a, b] of NOTCHES) faces.push([mid(b), mid(a), hi(a), hi(b)]);
    }
    d.roof = { ...R, faces };
  },
  draw(k) {
    const p = k.mass.part;
    if (p > 0 && p <= 3) { mansard(k); return; }
    if (p !== 0) return;
    skirt(k);
    for (const w of k.detail.walls) {
      const doors = k.doors.filter((d) => d.wall === w).sort((a, b) => a.s - b.s);
      frontage(k, w, doors);
    }
  },
} satisfies Site;
