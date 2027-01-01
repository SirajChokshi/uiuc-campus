import { SURF, at, mixc, shade, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';

const X0 = 562.2, X1 = 576.8, ZN = 1936.35, ZS = 1943.7;
const FRONT = 1950.3;
const DIV = [563.5, 568.0, 572.5, 576.6];
const HUTCH = [557.4, 560.3], HZ = 1944.6;

const WALL = 0xa9aba8;
const TRIM: Surf = { s: SURF.plain, c: 0x8f918e };
const POST: Surf = { s: SURF.plain, c: 0x5a4c40 };
const PIPE: Surf = { s: SURF.plain, c: 0x7d7f7c };
const WIRE: Surf = { s: SURF.plain, c: 0x6e6a62 };
const DIRT = 0x76675a, MUD = 0x5c5046, TURF = 0x74735a, GRIT = 0x9a9386, SLAB = 0x9c978d;

const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));

function soft(m: MeshBuf, p: P3[], c: number[], n: P3, s: number = 0) {
  const i0 = m.nv;
  p.forEach((q, i) => { m.paint({ s, c: c[i] }); m.v(q[0], q[1], q[2], n[0], n[1], n[2], n[0] ? q[2] : q[0], n[1] ? q[2] : q[1]); });
  const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2], vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2];
  const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  if (d > 0) m.q(i0, i0 + 1, i0 + 2, i0 + 3); else m.q(i0, i0 + 3, i0 + 2, i0 + 1);
}

function ground(k: MassSite, x0: number, z0: number, x1: number, z1: number, tone: (x: number, z: number) => number, fade = 0, surf: number = SURF.gravel, lift = 0.1) {
  const m = k.m, step = [2, 7, 60][k.lod];
  const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), s0 = m.nv;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    let x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz, h = lift;
    const w = fade & 1 && i === 0, n = fade & 2 && j === 0, e = fade & 4 && i === nx, s = fade & 8 && j === nz;
    if ((w || n || e || s) && k.lod < 2) {
      const wob = noise(x * 0.5, z * 0.5) * 1.2;
      if (w) x += wob; if (e) x -= wob; if (n) z += wob; if (s) z -= wob;
      h = 0.0;
    }
    m.paint({ s: surf, c: tone(x, z) });
    m.v(x, k.groundY(x, z) + h, z, 0, 1, 0, x, z);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = s0 + j * (nx + 1) + i, b = a + nx + 1; m.q(a, b, b + 1, a + 1); }
}

function dirt(x: number, z: number) {
  const a = noise(x / 6, z / 6), b = noise(x / 2.4 + 5, z / 2.4 + 8);
  let c = mixc(DIRT, MUD, clamp((a - 0.3) * 1.6));
  c = mixc(c, TURF, clamp((1933.5 - z) / 3) * 0.8);
  c = mixc(c, GRIT, clamp(1 - Math.hypot(x - 559, z - 1946.5) / 4) * 0.6);
  return shade(c, 0.92 + b * 0.16);
}

function lot(k: MassSite) {
  ground(k, 550.6, 1930.2, X0, 1952.4, dirt, 3);
  ground(k, X0, 1930.2, X1 + 0.4, ZN + 0.2, dirt, 6);
  ground(k, X0, ZS - 0.2, DIV[1], 1952.4, dirt);
  const slab = (x: number, z: number) => shade(mixc(SLAB, DIRT, clamp((z - 1948.5) / 3) * 0.35), 0.95 + noise(x / 1.5, z / 1.5) * 0.1);
  ground(k, DIV[1], ZS - 0.2, DIV[3] + 0.3, 1952.4, slab, 0, SURF.concrete, 0.12);
  if (k.lod === 0) {
    k.m.paint({ s: 0, c: 0x7c786f });
    for (const z of [1946.2, 1948.7]) {
      const G = (x: number, dz: number): P3 => [x, k.groundY(x, z) + 0.135, z + dz];
      for (let x = DIV[1]; x < DIV[3]; x += 2.15) k.m.faceTo([G(x, -0.02), G(x + 2.15, -0.02), G(x + 2.15, 0.02), G(x, 0.02)], 0, 1, 0);
    }
  }
}

function fence(k: MassSite, ax: number, az: number, bx: number, bz: number, pipe: boolean) {
  const m = k.m, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, H = pipe ? 1.45 : 1.3;
  const n = Math.max(1, Math.round(L / (pipe ? 2.2 : 3.2)));
  const P = (t: number, h: number): P3 => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, k.groundY(x, z) + h, z]; };
  if (k.col) {
    const a = k.groundY(ax, az), b = k.groundY(bx, bz), lo = Math.min(a, b) - 0.5;
    m.box((ax + bx) / 2, lo, (az + bz) / 2, L, Math.max(a, b) + H - lo, 0.12, ux, uz);
    return;
  }
  if (k.lod === 2) return;
  const every = k.lod ? (pipe ? 2 : 3) : 1;
  m.paint(pipe ? PIPE : POST);
  for (let i = 0; i <= n; i += every) {
    const [x, y, z] = P(i / n, 0), w = pipe ? 0.08 : 0.13;
    if (!k.lod) { m.box(x, y - 0.2, z, w, H + 0.28, w, ux, uz); continue; }
    const q: P3[] = [[x - 0.07, y - 0.2, z - 0.07], [x + 0.07, y - 0.2, z + 0.07], [x + 0.07, y + H, z + 0.07], [x - 0.07, y + H, z - 0.07]];
    m.faceTo(q, 1, 0, -1); m.faceTo(q, -1, 0, 1);
  }
  m.paint(pipe ? PIPE : WIRE);
  const rails = pipe ? (k.lod ? [1.0] : [0.35, 0.62, 0.89, 1.16, 1.42]) : (k.lod ? [1.25] : [0.45, 0.85, 1.25]);
  const t = k.lod ? 0.05 : pipe ? 0.025 : 0.015, segs = k.lod ? 1 : Math.ceil(L / 6);
  for (const h of rails) for (let i = 0; i < segs; i++) {
    const q = [P(i / segs, h - t), P((i + 1) / segs, h - t), P((i + 1) / segs, h + t), P(i / segs, h + t)];
    m.faceTo(q, -uz, 0, ux); m.faceTo(q, uz, 0, -ux);
  }
}

function fences(k: MassSite) {
  for (const x of DIV) fence(k, x, ZS, x, FRONT, true);
  fence(k, DIV[0], FRONT, DIV[1], FRONT, true);
  fence(k, DIV[2], FRONT, DIV[3], FRONT, true);
  fence(k, DIV[0], FRONT, 551.4, FRONT, false);
  fence(k, X1 - 0.2, ZN, X1 - 0.2, 1930.8, false);
  fence(k, X1 - 0.2, 1930.8, 551.4, 1930.8, false);
}

function hutch(k: MassSite, cx: number) {
  const m = k.m, y = k.groundY(cx, HZ), r = 1.0, L = 2.6, z0 = HZ - L, z1 = HZ, H = 1.7;
  if (k.col) { m.box(cx, y - 0.4, HZ - L / 2, 2 * r, H + 0.3, L); return; }
  if (k.lod === 2) return;
  const n = k.lod ? 4 : 8;
  const A = (i: number, z: number, f = 1): P3 => { const a = (Math.PI * i) / n, c = Math.cos(a), s = Math.sin(a); return [cx + Math.sign(c) * Math.abs(c) ** 0.7 * r * f, y - 0.1 + (s ** 0.7 * H + 0.1) * f, z]; };
  m.paint({ s: 0, c: 0xe6e3da });
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * (i + 0.5)) / n;
    m.faceTo([A(i, z0), A(i + 1, z0), A(i + 1, z1), A(i, z1)], Math.cos(a), Math.sin(a), 0);
  }
  const ring = Array.from({ length: n + 1 }, (_, i) => i);
  m.paint({ s: 0, c: 0xd6d2c8 }).faceTo(ring.map((i) => A(i, z0)), 0, 0, -1);
  m.paint({ s: 0, c: 0xe9e6dd }).faceTo(ring.map((i) => A(i, z1)), 0, 0, 1);
  m.paint({ s: 0, c: 0x4a4036 }).faceTo(ring.map((i) => A(i, z1 + 0.03, 0.66)), 0, 0, 1);
  if (k.lod === 0) {
    m.paint({ s: 0, c: 0xc9c5bb });
    for (const z of [z0 + 0.9, z0 + 1.8]) for (let i = 0; i < n; i++) {
      const a = (Math.PI * (i + 0.5)) / n;
      m.faceTo([A(i, z, 1.02), A(i + 1, z, 1.02), A(i + 1, z + 0.1, 1.02), A(i, z + 0.1, 1.02)], Math.cos(a), Math.sin(a), 0);
    }
  }
}

function pen(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, y = k.model.base;
  for (const p of w.fit?.panels ?? []) {
    if (p.depth >= 0) continue;
    const xa = at(e, p.s0, 0)[0], xb = at(e, p.s1, 0)[0], a = Math.min(xa, xb) + 0.04, b = Math.max(xa, xb) - 0.04, c = (a + b) / 2;
    const i = c < 567 ? 0 : c < 572 ? 1 : 2, D = -p.depth - 0.04, zb = ZS - D, top = p.y1 - 0.04, lo = Math.min(y, k.groundY(c, ZS)) - 0.4;
    const fl = Math.max(y, k.groundY(c, ZS), k.groundY(c, zb)) + 0.12;
    if (k.col) { m.box(c, lo, zb + 0.6, b - a, 3, 1.2); continue; }
    const near = 0x8a8073, far = 0x4c463f, floor = i ? 0x8f8a80 : 0x8a7658;
    soft(m, [[a, lo, ZS], [a, lo, zb], [a, top, zb], [a, top, ZS]], [near, far, shade(far, 0.8), shade(near, 0.8)], [1, 0, 0]);
    soft(m, [[b, lo, ZS], [b, lo, zb], [b, top, zb], [b, top, ZS]], [near, far, shade(far, 0.8), shade(near, 0.8)], [-1, 0, 0]);
    soft(m, [[a, lo, zb], [b, lo, zb], [b, top, zb], [a, top, zb]], [0x6a6258, 0x6a6258, 0x433e38, 0x433e38], [0, 0, 1]);
    soft(m, [[a, fl, ZS], [b, fl, ZS], [b, fl, zb], [a, fl, zb]], [floor, floor, shade(floor, 0.55), shade(floor, 0.55)], [0, 1, 0], SURF.gravel);
    soft(m, [[a, top, ZS], [b, top, ZS], [b, top, zb], [a, top, zb]], [0x5a544c, 0x5a544c, 0x35312c, 0x35312c], [0, -1, 0]);
    if (k.lod === 2) continue;
    const s0 = p.s0, s1 = p.s1, hi = p.y1;
    m.paint(TRIM);
    const bar = (u: number, v: number, r: number, s: number) => (k.lod ? m.wall(e, u, v, r, s, 0, 0, 0.04) : m.relief(e, u, v, r, s, 0.06, true));
    if (!k.lod) { bar(s0 - 0.12, s0, lo, hi); bar(s1, s1 + 0.12, lo, hi); }
    bar(s0 - 0.12, s1 + 0.12, hi, hi + 0.14);
    if (k.lod) continue;
    m.paint({ s: SURF.wood, c: 0x5e5244 }).faceTo([[a, lo, zb + 0.03], [b, lo, zb + 0.03], [b, fl + 1.2, zb + 0.03], [a, fl + 1.2, zb + 0.03]], 0, 0, 1);
    for (const [x, d] of [[a + 0.03, 1], [b - 0.03, -1]]) soft(m, [[x, lo, ZS - 0.1], [x, lo, zb], [x, fl + 1.2, zb], [x, fl + 1.2, ZS - 0.1]], [0x7a6a56, 0x4a4036, 0x4a4036, 0x7a6a56], [d, 0, 0], SURF.wood);
    m.paint({ s: 0, c: 0x4a443c });
    for (const z of [ZS - 1.2, ZS - 2.4]) m.box(c, top - 0.18, z, b - a, 0.18, 0.12, 1, 0, 2);
    if (i < 2) {
      m.paint({ s: SURF.gravel, c: 0x8c7a52 });
      const M: P3 = [c, fl + 0.3, zb + 0.6], F0: P3 = [a, fl - 0.05, zb + 1.8], F1: P3 = [b, fl - 0.05, zb + 1.8], B0: P3 = [a, fl + 0.2, zb], B1: P3 = [b, fl + 0.2, zb];
      m.faceTo([F0, F1, M], 0, 1, 0.3); m.faceTo([F1, B1, M], 0.3, 1, 0); m.faceTo([B1, B0, M], 0, 1, -0.3); m.faceTo([B0, F0, M], -0.3, 1, 0);
    }
  }
}

function siding(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, y = k.model.base, top = k.detail.roof.eave;
  for (const w of k.detail.walls) {
    const e = w.e, cuts = (w.fit?.panels ?? []).filter((p) => p.depth < 0).map((p) => [p.s0, p.s1]).sort((p, q) => p[0] - q[0]);
    const runs: [number, number][] = [];
    let s = 0;
    for (const [p, q] of cuts) { runs.push([s, p - 0.12]); s = q + 0.12; }
    runs.push([s, e.len]);
    m.paint({ s: SURF.concrete, c: 0x8e8a82 });
    for (const [p, q] of runs) m.wall(e, p, q, y - 0.5, y + 0.4, p, y, 0.03);
    m.paint(TRIM);
    m.wall(e, 0, e.len, top - 0.16, top, 0, 0, 0.04);
    if (k.lod) continue;
    m.relief(e, -0.04, 0.14, y - 0.3, top, 0.05, true); m.relief(e, e.len - 0.14, e.len + 0.04, y - 0.3, top, 0.05, true);
    m.paint({ s: 0, c: shade(WALL, 0.93) });
    for (const [p, q] of runs) for (let r = Math.ceil(p / 0.6) * 0.6; r < q - 0.1; r += 0.6) if (r > 0.3 && r < e.len - 0.3) {
      m.faceTo([at(e, r - 0.04, y + 0.4, 0.005), at(e, r, y + 0.4, 0.035), at(e, r, top - 0.16, 0.035), at(e, r - 0.04, top - 0.16, 0.005)], e.nx - e.tx, 0, e.nz - e.tz);
      m.faceTo([at(e, r, y + 0.4, 0.035), at(e, r + 0.04, y + 0.4, 0.005), at(e, r + 0.04, top - 0.16, 0.005), at(e, r, top - 0.16, 0.035)], e.nx + e.tx, 0, e.nz + e.tz);
    }
  }
}

export default {
  id: 'osm:way/1104445078',
  arrange(_city, model) {
    model.doors = [];
    model.columns = [];
  },
  draw(k) {
    const w = k.detail.walls.find((q) => q.e.nz > 0.9);
    if (k.index || !w) return;
    pen(k, w);
    lot(k); siding(k); fences(k);
    for (const x of HUTCH) hutch(k, x);
  },
  collide(k) {
    const w = k.detail.walls.find((q) => q.e.nz > 0.9);
    if (k.index || !w) return;
    pen(k, w);
    fences(k);
    for (const x of HUTCH) hutch(k, x);
  },
} satisfies Site;
