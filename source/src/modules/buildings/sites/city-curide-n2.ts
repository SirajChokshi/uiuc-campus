
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';

const WHITE: Surf = { c: 0xf2f2ee, s: SURF.plain };

type P = [number, number];
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const face = (k: MassSite, e: Edge, pts: P[], o: number) => k.m.faceTo(pts.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
function rails(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number, both = false) {
  const n = k.lod ? 2 : 6, t = k.lod ? 0.16 : 0.065;
  const A = at(e, s0, 0, o0), B = at(e, s1, 0, o1), nx = A[2] - B[2], nz = B[0] - A[0];
  for (let i = 0; i < n; i++) {
    const h = y + 0.2 + (0.85 * i) / (n - 1), q: P3[] = [[A[0], h - t, A[2]], [B[0], h - t, B[2]], [B[0], h, B[2]], [A[0], h, A[2]]];
    k.m.faceTo(q, nx, 0, nz);
    if (both) k.m.faceTo(q, -nx, 0, -nz);
  }
}

function decks(k: MassSite, w: Wall, out: number, round: boolean) {
  const e = w.e, m = k.m, all = (w.fit?.balconies ?? []).filter((b) => b.kind === 'loggia');
  m.paint(WHITE);
  for (const b of all) {
    const { s0, s1, y } = b, f = out - 0.06;
    if (k.lod > 1) { m.wall(e, s0, s1, y - 0.2, y + 0.15, 0, 0, out); continue; }
    m.relief(e, s0 - 0.08, s1 + 0.08, y - 0.22, y + 0.04, out);
    rails(k, e, s0, f, s1, f, y);
    if (!k.lod) {
      rails(k, e, s0 + 0.04, 0, s0 + 0.04, f, y, true); rails(k, e, s1 - 0.04, 0, s1 - 0.04, f, y, true);
      for (const s of [s0 + 0.04, (s0 + s1) / 2, s1 - 0.04]) m.wall(e, s - 0.035, s + 0.035, y, y + 1.05, 0, 0, f + 0.01);
    }
    if (all.some((q) => q.s0 === s0 && q.y < y - 1 && y < q.y + q.h + 1)) continue;
    const top = k.mass.y1;
    if (round && k.lod) m.wall(e, s1 - 0.22, s1 + 0.02, y, top, 0, 0, out - 0.02);
    else if (round) { const [x, z] = pt2(e, s1 - 0.1, out - 0.12); m.cyl(x, y, z, 0.12, 0.12, top - y, 8, false); }
    else m.ebox(e, s1 - 0.14, s1, y, top, out - 0.14, out, 3);
  }
}

function guards(k: MassSite, w: Wall) {
  const e = w.e, m = k.m;
  const strip = (a: P3, b: P3, lo: number, hi: number) => {
    const q: P3[] = [[a[0], lo, a[2]], [b[0], lo, b[2]], [b[0], hi, b[2]], [a[0], hi, a[2]]], nx = a[2] - b[2], nz = b[0] - a[0];
    m.faceTo(q, nx, 0, nz); m.faceTo(q, -nx, 0, -nz);
  };
  const run = (s0: number, o0: number, s1: number, o1: number, y: number) => {
    const L = Math.hypot(s1 - s0, o1 - o0), P = (t: number) => at(e, s0 + ((s1 - s0) * t) / L, 0, o0 + ((o1 - o0) * t) / L);
    strip(P(0), P(L), y + (k.lod ? 0.94 : 0.98), y + 1.04);
    if (k.lod) { strip(P(0), P(L), y + 0.47, y + 0.52); return; }
    strip(P(0), P(L), y + 0.1, y + 0.14);
    const n = Math.max(1, Math.round(L / 0.4));
    for (let i = 0; i <= n; i++) { const t = Math.min(L - 0.02, Math.max(0.02, (L * i) / n)); strip(P(t - 0.018), P(t + 0.018), y, y + 0.98); }
  };
  for (const b of w.fit?.balconies ?? []) {
    if (b.kind !== 'balcony') continue;
    const y = b.y + 0.08, d = b.depth - 0.05;
    m.paint(b.railSurf);
    run(b.s0, d, b.s1, d, y);
    if (!k.lod) for (const s of [b.s0 + 0.05, b.s1 - 0.05]) m.ebox(e, s - 0.03, s + 0.03, y, y + 1.0, d - 0.03, d + 0.03, 3);
    run(b.s0 + 0.05, 0, b.s0 + 0.05, d, y); run(b.s1 - 0.05, 0, b.s1 - 0.05, d, y);
  }
}

const DARK: Surf = { c: 0x1c1c1c, s: SURF.plain };
const BASE: Surf = { c: 0xc4c0b6, s: SURF.concrete };

function bridge(k: MassSite) {
  const { minX: x0, maxX: x1, minZ: z0, maxZ: z1 } = k.mass.box, top = k.mass.y0 + 0.02, low = k.model.base + 5.0, m = k.m;
  m.paint(k.detail.style.wall);
  for (const [x, d] of [[x0, -1], [x1, 1]]) m.faceTo([[x, top, z0], [x, top, z1], [x, low, z0]], d, 0, 0);
  m.paint({ c: 0xc8c8c4, s: SURF.plain }).faceTo([[x0, low, z0], [x1, low, z0], [x1, top, z1], [x0, top, z1]], 0, -1, 0.5);
}

const PAVE: Surf = { c: 0xaaa69e, s: SURF.concrete };
const JOINT: Surf = { c: 0x8a867f, s: SURF.plain };
const GLOBE: Surf = { c: 0xfff6e0, s: SURF.lamp };
const NAVY: Surf = { c: 0x26365e, s: SURF.plain };
const GREENS: Surf[] = [0x4a6632, 0x55703a, 0x43602e].map((c) => ({ c, s: SURF.foliage }));
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function bush(m: MeshBuf, x: number, y: number, z: number, r: number, h: number, seed: number, n: number) {
  const rows = n > 5 ? [[0, 0.75, -0.3], [0.4, 1, 0.25], [0.8, 0.65, 0.75]] : [[0, 1, 0], [0.65, 0.75, 0.7]];
  const s0 = m.nv;
  rows.forEach(([t, rr, ny], j) => {
    const l = Math.hypot(1, ny);
    for (let i = 0; i <= n; i++) {
      const q = i % n, a = (-(q + (j % 2) * 0.5) / n) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), w = rr * r * (0.82 + 0.36 * rnd(seed * 3.1 + q + j * 11));
      m.v(x + cx * w, y + h * t, z + cz * w, cx / l, ny / l, cz / l, (i / n) * 6.28 * r + seed, h * t);
    }
  });
  const tip = m.v(x, y + h, z, 0, 1, 0, seed, h + r * 0.5), st = n + 1;
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = s0 + j * st + i; m.q(a, a + 1, a + st + 1, a + st); }
  const last = s0 + (rows.length - 1) * st;
  for (let i = 0; i < n; i++) m.tri(last + i, last + i + 1, tip);
}

const LIFT = 0.07;
function slab(k: MassSite, x0: number, z0: number, x1: number, z1: number, lift = LIFT) {
  const step = k.lod ? 12 : 3, nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step));
  const G = (i: number, j: number): P3 => { const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz; return [x, k.groundY(x, z) + lift, z]; };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([G(i, j), G(i + 1, j), G(i + 1, j + 1), G(i, j + 1)], 0, 1, 0);
}
function walk(k: MassSite, path: P[], w: number) {
  const side = (i: number, d: number): P3 => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const x = path[i][0] - ((b[1] - a[1]) / l) * d * w * 0.5, z = path[i][1] + ((b[0] - a[0]) / l) * d * w * 0.5;
    return [x, k.groundY(x, z) + LIFT, z];
  };
  for (let i = 0; i < path.length - 1; i++) k.m.faceTo([side(i, -1), side(i + 1, -1), side(i + 1, 1), side(i, 1)], 0, 1, 0);
}
function globe(k: MassSite, x: number, z: number) {
  const m = k.m, g = k.groundY(x, z), n = k.lod ? 5 : 8;
  m.paint(WHITE).cyl(x, g - 0.2, z, 0.05, 0.05, 2.4, 6, false);
  m.paint(GLOBE).cyl(x, g + 2.2, z, 0.1, 0.18, 0.16, n, false);
  m.cyl(x, g + 2.36, z, 0.18, 0.06, 0.18, n);
}

function drive(k: MassSite) {
  const m = k.m, zN = -421.3, zS = -418.6;
  m.paint(PAVE);
  slab(k, 781.6, zN, 795.8, zS);
  slab(k, 796.9, zN, 803.1, zS);
  slab(k, 762, -426.2, 781.6, -417.2);
  slab(k, 748, -426.2, 762, -406.5);
  slab(k, 762, -417.2, 765.6, -409);
  if (k.lod) return;
  m.paint(JOINT);
  for (let x = 784.6; x < 795; x += 3) slab(k, x, zN, x + 0.03, zS, LIFT + 0.006);
  for (let x = 764; x < 781; x += 4) slab(k, x, -426.2, x + 0.03, -417.2, LIFT + 0.006);
  for (let z = -422; z < -407; z += 4) slab(k, 748, z, 762, z + 0.03, LIFT + 0.006);
  m.paint(BASE);
  for (let x = 786.8; x < 795; x += 2.1) m.box(x + 1.05, k.groundY(x + 1, zN) - 0.3, zN - 0.1, 2.1, 0.46, 0.2);
}

function yard(k: MassSite) {
  const m = k.m;
  m.paint(PAVE);
  walk(k, [[788.4, -425.5], [790.2, -425.6], [791.4, -426.3], [792.6, -427.6], [793.8, -428.9], [794.8, -429.6], [795.8, -429.7]], 1.3);
  walk(k, [[789.2, -412], [792.5, -412], [796, -412]], 1.3);
  const n = k.lod ? 5 : 8;
  for (let i = 0; i < 3; i++) {
    const x = 787.6, z = -422.1 - i * 1.0;
    m.paint(GREENS[i]); bush(m, x, k.groundY(x, z), z, 0.75, 1.5 + rnd(i) * 0.3, i + 3, n);
  }
  if (!k.lod) for (const [i, z] of [-427.4, -430.6, -431.8, -435].entries()) { m.paint(GREENS[i % 3]); bush(m, 789.2, k.groundY(789.2, z), z, 0.45, 0.6, i + 20, 7); }
  globe(k, 790.6, -432.8);
  const sg = edgeAB([794.2, -432.4], [794.2, -433.6]), g = k.groundY(794.2, -433), L = sg.len;
  m.paint(WHITE);
  for (const s of [0.05, L - 0.05]) m.ebox(sg, s - 0.05, s + 0.05, g - 0.3, g + 1.4, -0.05, 0.05);
  m.ebox(sg, 0.1, L - 0.1, g + 0.4, g + 1.3, -0.04, 0.04);
  m.paint(NAVY).wall(sg, 0.16, L - 0.16, g + 0.46, g + 1.24, 0, 0, 0.05);
  if (!k.lod) k.signs.push({ text: '111-201', lines: ['111-201', 'S BUSEY'], p: at(sg, L / 2, g + 0.85, 0.065), nx: sg.nx, nz: sg.nz, w: L - 0.4, h: 0.66, fg: 0xffffff, bg: NAVY.c, serif: false, lit: false });
}

function build(k: MassSite) {
  const part = k.mass.part, y0 = k.model.base;
  if (part === 3) { bridge(k); return; }
  if (k.col) return;
  if (part === 0 && k.lod < 2) { drive(k); yard(k); }
  if (part === 1 && k.lod < 2) for (const w of k.detail.walls) guards(k, w);
  for (const w of k.detail.walls) {
    const e = w.e;
    if (e.nz < 0.9) continue;
    if (part === 5) {
      decks(k, w, 0.7, true);
      for (const i of [0, 2, 4, 6]) {
        const c = along(e, 766 + (i + 0.5) * (22 / 7), -406.6);
        if (k.lod > 1) continue;
        const g = k.groundY(...pt2(e, c, 0.5)), lo = Math.max(g, y0) + 0.2, hi = lo + 0.7, hw = 1.2;
        const hole = (d: number): P[] => [[c - hw - d, lo - d], [c + hw + d, lo - d], [c + hw + d, hi - 0.3 + d * 0.4], [c + hw - 0.3 + d * 0.4, hi + d], [c - hw + 0.3 - d * 0.4, hi + d], [c - hw - d, hi - 0.3 + d * 0.4]];
        if (k.lod) { k.m.paint(DARK).wall(e, c - hw, c + hw, lo, hi - 0.05, 0, 0, 0.12); continue; }
        k.m.paint(BASE); face(k, e, hole(0.12), 0.1);
        k.m.paint(DARK); face(k, e, hole(0), 0.12);
      }
    }
  }
}

export default { id: 'curide:n2', keepCorrections: true, draw: build, collide: build } satisfies Site;
