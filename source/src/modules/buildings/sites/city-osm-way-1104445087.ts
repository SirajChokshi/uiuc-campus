import { SURF, at, mixc, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const DEEP = 5;
const BUNKS: [number, number][] = [[0, 0.2], [0.4, 0.6], [0.8, 1]];
const POSTS: number[] = [0.41, 0.59];
const GATES: number[] = [1];
const STALLS = 8;
const WEST = 574.1;
const EAST: [number, number][] = [[2106.2, 590.2], [2110, 590.2], [2113.6, 585.6], [2126.2, 585.6]];
const Z0 = 2106.2, LINE = 2125.2, Z1 = 2126.2;
const FENCES: number[][] = [[574.1, 2106.4, 577.2, 2106.5], [589.8, 2106.8, 589.8, 2110], [589.8, 2110, 585.2, 2113.6], [585.2, 2113.6, 585.2, 2125.2]];
const FEEDLINE: [number, number][] = [[578.5, 585.2]];
const TRACKS: number[] = [559.5, 566.3, 581.5, 586.0];

const CONC = 0x9c9282;
const PIPE: Surf = { s: SURF.plain, c: 0x7a746c };
const RAIL: Surf = { s: SURF.plain, c: 0xdcd8ce };
const POST: Surf = { s: SURF.plain, c: 0x6e6254 };
const DIRT = 0x7c6d5e, MUD = 0x54473c, GRIT = 0x9c9384, BED = 0xc4a868, FEED = 0xa58a4c;

const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));

function soft(m: MeshBuf, p: P3[], c: number[], n: P3, s: number = 0) {
  const i0 = m.nv;
  p.forEach((q, i) => { m.paint({ s, c: c[i] }); m.v(q[0], q[1], q[2], n[0], n[1], n[2], Math.abs(n[0]) > 0.7 ? q[2] : q[0], n[1] ? q[2] : q[1]); });
  const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2], vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2];
  const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
  if (d > 0) m.q(i0, i0 + 1, i0 + 2, i0 + 3); else m.q(i0, i0 + 3, i0 + 2, i0 + 1);
}

function strip(m: MeshBuf, a: P3, b: P3, t: number, nx: number, nz: number) {
  const q: P3[] = [[a[0], a[1] - t, a[2]], [b[0], b[1] - t, b[2]], [b[0], b[1] + t, b[2]], [a[0], a[1] + t, a[2]]];
  m.faceTo(q, nx, 0, nz); m.faceTo(q, -nx, 0, -nz);
}

interface F { e: Edge; L: number; top: number; y: number; fl: number; P: (s: number, h: number, o: number) => P3; G: (s: number, o: number) => number }
function frame(k: MassSite): F | null {
  const h = k.detail.hollows?.[0];
  if (!h) return null;
  const back = h.sides.reduce((a, b) => (b.s1 - b.s0 > a.s1 - a.s0 ? b : a)), e = back.e, L = back.s1;
  const G = (s: number, o: number) => { const p = at(e, s, 0, o); return k.groundY(p[0], p[2]); };
  const y = G(L / 2, DEEP), fl = Math.max(G(0, 0), G(L, 0), G(0, 2.5), G(L, 2.5)) + 0.1;
  return { e, L, top: h.top, y, fl, G, P: (s, v, o) => at(e, s, v, o) };
}

function bunk(k: MassSite, f: F, a: number, b: number) {
  const m = k.m, { e, P } = f, fl = f.G((a + b) / 2, DEEP) + 0.1, lo = fl - 0.8, o0 = DEEP - 0.55, o1 = DEEP + 0.45, h = fl + 0.42;
  if (k.col || k.lod === 1) { m.paint({ s: SURF.concrete, c: CONC }).ebox(e, a, b, lo, h, o0, o1, 1); return; }
  if (k.lod === 2) { m.paint({ s: 0, c: CONC }).wall(e, a, b, lo, h, 0, 0, o1); return; }
  const t = 0.14, mid = h - 0.18;
  m.paint({ s: SURF.concrete, c: CONC }).ebox(e, a, b, lo, mid, o0, o1, 3);
  soft(m, [P(a, fl - 0.2, o1 + 0.01), P(b, fl - 0.2, o1 + 0.01), P(b, mid, o1 + 0.01), P(a, mid, o1 + 0.01)], [0x6a5e50, 0x6a5e50, CONC, CONC], [e.nx, 0, e.nz], SURF.concrete);
  m.ebox(e, a, b, mid, h, o1 - t, o1, 1); m.ebox(e, a, b, mid, h, o0, o0 + t, 1);
  m.ebox(e, a, a + t, mid, h, o0 + t, o1 - t, 1); m.ebox(e, b - t, b, mid, h, o0 + t, o1 - t, 1);
  const n = Math.max(2, Math.round((b - a) / 0.6)), oc = (o0 + o1) / 2;
  const R = (i: number): P3 => P(a + t + ((b - a - 2 * t) * i) / n, h - 0.1 + (i % n ? 0.08 + hash(i, a) * 0.12 : 0), oc);
  const E = (i: number, o: number): P3 => P(a + t + ((b - a - 2 * t) * i) / n, h - 0.14, o);
  for (let i = 0; i < n; i++) {
    m.paint({ s: SURF.gravel, c: shade(FEED, 0.9 + hash(i, 3) * 0.2) });
    m.faceTo([E(i, o1 - t), E(i + 1, o1 - t), R(i + 1), R(i)], e.nx * 0.3, 1, e.nz * 0.3);
    m.faceTo([E(i, o0 + t), E(i + 1, o0 + t), R(i + 1), R(i)], -e.nx * 0.3, 1, -e.nz * 0.3);
  }
  m.paint(PIPE);
  const ob = o0 + 0.07;
  for (const s of [a + 0.08, b - 0.08]) m.ebox(e, s - 0.04, s + 0.04, h, h + 0.85, ob - 0.04, ob + 0.04, 1);
  m.ebox(e, a + 0.04, b - 0.04, h + 0.78, h + 0.85, ob - 0.035, ob + 0.035);
  const bars = Math.max(2, Math.round((b - a) / 0.55));
  for (let i = 1; i < bars; i++) { const s = a + ((b - a) * i) / bars; m.beam(P(s - 0.12, h, ob), P(s + 0.12, h + 0.8, ob), 0.04); }
}

function inside(k: MassSite, f: F) {
  const m = k.m, { e, L, top, y, fl, P } = f, lo = y - 0.8, S = 2.5, bed = fl + 0.2;
  const B = BUNKS.map(([a, b]) => [a * L, b * L]);
  for (const [a, b] of B) bunk(k, f, a, b);
  m.paint(POST);
  for (const p of POSTS) {
    const s = p * L;
    if (k.lod === 2 && !k.col) m.wall(e, s - 0.12, s + 0.12, y, top, 0, 0, DEEP - 0.65);
    else m.ebox(e, s - 0.11, s + 0.11, lo, top, DEEP - 0.85, DEEP - 0.63, 3);
  }
  if (k.col) {
    m.ebox(e, 0, L, lo, bed + 1.1, 0, S);
    for (const g of GATES) m.ebox(e, B[g][1], B[g + 1][0], lo, y + 1.5, DEEP - 0.16, DEEP - 0.04);
    return;
  }

  const N: P3 = [e.nx, 0, e.nz], T: P3 = [e.tx, 0, e.tz], M: P3 = [-e.tx, 0, -e.tz];
  const near = 0xb8b0a0, far = 0x968d80;
  soft(m, [P(0, lo, 0.04), P(L, lo, 0.04), P(L, top, 0.04), P(0, top, 0.04)], [0xb0a698, 0xb0a698, 0x8e867a, 0x8e867a], N);
  soft(m, [P(0.04, lo, DEEP), P(0.04, lo, 0), P(0.04, top, 0), P(0.04, top, DEEP)], [near, far, shade(far, 0.8), shade(near, 0.8)], T);
  soft(m, [P(L - 0.04, lo, DEEP), P(L - 0.04, lo, 0), P(L - 0.04, top, 0), P(L - 0.04, top, DEEP)], [near, far, shade(far, 0.8), shade(near, 0.8)], M);
  soft(m, [P(0, top - 0.04, DEEP), P(L, top - 0.04, DEEP), P(L, top - 0.04, 0), P(0, top - 0.04, 0)], [0x80786c, 0x80786c, 0x5e584f, 0x5e584f], [0, -1, 0]);
  const segs = k.lod ? 1 : 4;
  for (let i = 0; i < segs; i++) {
    const a = (L * i) / segs, b = (L * (i + 1)) / segs, A = (s: number, o: number) => P(s, f.G(s, o) + 0.08, o);
    soft(m, [A(a, DEEP - 0.3), A(b, DEEP - 0.3), A(b, S), A(a, S)], [0x85766a, 0x85766a, 0x6c6154, 0x6c6154], [0, 1, 0], SURF.gravel);
  }

  m.paint({ s: SURF.concrete, c: 0x8c867b }).wall(e, 0, L, lo, bed, 0, 0, S);
  const w = L / STALLS;
  if (k.lod) m.paint({ s: SURF.gravel, c: BED }).faceTo([P(0, bed, 0), P(L, bed, 0), P(L, bed, S), P(0, bed, S)], 0, 1, 0);
  else for (let i = 0; i < STALLS; i++) {
    const c = shade(BED, 0.92 + hash(i, 7) * 0.14);
    soft(m, [P(i * w, bed, S), P((i + 1) * w, bed, S), P((i + 1) * w, bed + 0.06, 0.05), P(i * w, bed + 0.06, 0.05)], [shade(c, 0.9), shade(c, 0.9), shade(c, 0.72), shade(c, 0.72)], [0, 1, 0], SURF.gravel);
  }
  if (k.lod === 2) return;
  m.paint(POST).wall(e, 0, L, top - 0.28, top, 0, 0, DEEP - 0.62);

  if (!k.lod) {
    m.paint({ s: SURF.wood, c: 0x5e5042 }).wall(e, 0, L, bed, bed + 0.9, 0, 0, 0.07);
    for (const [s, n] of [[0.07, T], [L - 0.07, M]] as [number, P3][]) soft(m, [P(s, lo, DEEP - 0.05), P(s, lo, 0.05), P(s, fl + 1.2, 0.05), P(s, fl + 1.2, DEEP - 0.05)], [0x94806a, 0x6e6050, 0x6e6050, 0x94806a], n, SURF.wood);
    m.paint({ s: 0, c: 0x6a6156 });
    for (let s = 1.2; s < L - 0.5; s += 1.5) m.ebox(e, s - 0.05, s + 0.05, top - 0.24, top - 0.04, 0.05, DEEP - 0.7, 2);
  }

  m.paint(RAIL);
  for (let i = 1; i < STALLS; i += k.lod ? 2 : 1) {
    const s = i * w, end = S - 0.45;
    if (k.lod) { strip(m, P(s, bed + 0.85, 0.05), P(s, bed + 0.85, end), 0.08, e.tx, e.tz); continue; }
    m.ebox(e, s - 0.035, s + 0.035, bed + 1.0, bed + 1.07, 0.05, end);
    m.ebox(e, s - 0.035, s + 0.035, bed + 0.42, bed + 0.49, 0.6, end);
    m.ebox(e, s - 0.035, s + 0.035, bed + 0.49, bed + 1.0, end - 0.07, end, 3);
    m.ebox(e, s - 0.045, s + 0.045, bed, bed + 1.25, 0.25, 0.34, 1);
  }
  if (!k.lod) {
    m.ebox(e, 0.05, L - 0.05, bed + 1.07, bed + 1.14, 0.75, 0.82);
    m.paint({ s: SURF.concrete, c: 0x7d776c }).ebox(e, 0.05, L - 0.05, bed, bed + 0.16, 0.5, 0.62, 1);
  }

  m.paint(PIPE);
  for (const g of GATES) {
    const a = B[g][1] + 0.05, b = B[g + 1][0] - 0.05, o = DEEP - 0.1, fl = f.G((a + b) / 2, o) + 0.1;
    for (const h of k.lod ? [1.0] : [0.3, 0.57, 0.84, 1.11, 1.38]) strip(m, P(a, fl + h, o), P(b, fl + h, o), k.lod ? 0.08 : 0.028, e.nx, e.nz);
    if (!k.lod) {
      for (const s of [a, (a + b) / 2, b]) m.ebox(e, s - 0.03, s + 0.03, fl + 0.27, fl + 1.41, o - 0.03, o + 0.03, 3);
      m.beam(P(a, fl + 0.3, o), P((a + b) / 2, fl + 1.38, o), 0.04);
    }
  }
}

function dirt(x: number, z: number) {
  const p = noise(x / 5, z / 5), q = noise(x / 2 + 3, z / 2 + 7);
  let c = mixc(DIRT, MUD, clamp((p - 0.4) * 1.6));
  c = mixc(c, GRIT, clamp(1 - (z - 2106.5) / 2.5) * 0.4);
  for (const t of TRACKS) c = mixc(c, MUD, clamp(1.3 - Math.abs(x - t + (z - 2107) * 0.12 + (p - 0.5) * 2) / 2.4) * clamp((2122 - z) / 10) * 0.9);
  c = mixc(c, MUD, clamp((z - (LINE - 4)) / 3) * 0.6);
  return shade(c, 0.92 + q * 0.16);
}

const east = (z: number) => {
  for (let i = 1; i < EAST.length; i++) if (z <= EAST[i][0]) { const [z0, x0] = EAST[i - 1], [z1, x1] = EAST[i]; return x0 + ((x1 - x0) * (z - z0)) / (z1 - z0); }
  return EAST[EAST.length - 1][1];
};

function lot(k: MassSite) {
  const m = k.m, step = [2.2, 7, 60][k.lod], rows = k.lod === 2 ? EAST.map((p) => p[0]) : [];
  const nx = Math.max(1, Math.round((EAST[0][1] - WEST) / step)), s0 = m.nv;
  if (k.lod < 2) { const n = Math.round((Z1 - Z0) / step); for (let j = 0; j <= n; j++) rows.push(Z0 + ((Z1 - Z0) * j) / n); }
  for (const z of rows) for (let i = 0; i <= nx; i++) {
    const x = WEST + ((east(z) - WEST) * i) / nx;
    m.paint({ s: SURF.gravel, c: dirt(x, z) });
    m.v(x, k.groundY(x, z) + 0.1, z, 0, 1, 0, x, z);
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < nx; i++) { const c = s0 + j * (nx + 1) + i, d = c + nx + 1; m.q(c, d, d + 1, c + 1); }
}

function line(k: MassSite) {
  const m = k.m;
  for (const [a, b] of FEEDLINE) {
    const n = k.lod && !k.col ? 1 : Math.max(1, Math.round((b - a) / 5));
    for (let i = 0; i < n; i++) {
      const x0 = a + ((b - a) * i) / n, x1 = a + ((b - a) * (i + 1)) / n, c = (x0 + x1) / 2, w = x1 - x0;
      const g0 = k.groundY(x0, LINE), g1 = k.groundY(x1, LINE), h = Math.max(g0, g1) + 0.4, lo = Math.min(g0, g1) - 0.5;
      if (k.col) { m.box(c, lo, LINE + 0.4, w, h + 0.9 - lo, 0.9); continue; }
      if (k.lod === 2) continue;
      m.paint({ s: SURF.concrete, c: CONC }).box(c, lo, LINE + 0.45, w, h - lo, 0.8);
      if (k.lod) continue;
      m.paint({ s: SURF.gravel, c: FEED }).faceTo([[x0 + 0.1, h + 0.02, LINE + 0.17], [x1 - 0.1, h + 0.02, LINE + 0.17], [x1 - 0.1, h + 0.02, LINE + 0.73], [x0 + 0.1, h + 0.02, LINE + 0.73]], 0, 1, 0);
      m.paint(PIPE);
      for (let x = x0 + 0.6; x < x1 - 0.3; x += 0.8) m.beam([x - 0.15, h, LINE], [x + 0.15, h + 0.85, LINE], 0.045);
      m.box(c, h + 0.82, LINE, w, 0.07, 0.07, 1, 0, 0);
      for (const x of [x0 + 0.05, x1 - 0.05]) m.box(x, lo, LINE, 0.12, h + 0.95 - lo, 0.12);
    }
    if (k.lod === 1 && !k.col) {
      const g = k.groundY((a + b) / 2, LINE) + 1.25;
      m.paint(PIPE); strip(m, [a, g, LINE], [b, g, LINE], 0.06, 0, 1);
    }
  }
}

function fences(k: MassSite) {
  const m = k.m;
  for (const [ax, az, bx, bz] of FENCES) {
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, H = 1.4;
    const G = (t: number, h: number): P3 => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, k.groundY(x, z) + h, z]; };
    if (k.col) {
      const a = k.groundY(ax, az), b = k.groundY(bx, bz), lo = Math.min(a, b) - 0.5;
      m.box((ax + bx) / 2, lo, (az + bz) / 2, L, Math.max(a, b) + H - lo, 0.12, ux, uz);
      continue;
    }
    if (k.lod === 2) continue;
    const n = Math.max(1, Math.round(L / (k.lod ? 5 : 2.6)));
    m.paint(POST);
    for (let i = 0; i <= n; i++) { const [x, y, z] = G(i / n, 0); m.box(x, y - 0.3, z, 0.13, H + 0.4, 0.13, ux, uz); }
    m.paint(PIPE);
    const segs = k.lod ? 1 : Math.ceil(L / 6);
    for (const h of k.lod ? [1.1] : [0.4, 0.72, 1.04, 1.36]) for (let i = 0; i < segs; i++) strip(m, G(i / segs, h), G((i + 1) / segs, h), k.lod ? 0.06 : 0.025, -uz, ux);
  }
}

export default {
  id: 'osm:way/1104445087',
  arrange(_city, model) {
    for (const d of model.detail!) for (const h of d.hollows ?? []) h.posts = [];
  },
  draw(k) {
    const f = frame(k);
    if (f) { inside(k, f); lot(k); fences(k); line(k); }
  },
  collide(k) {
    const f = frame(k);
    if (f) { inside(k, f); fences(k); line(k); }
  },
} satisfies Site;
