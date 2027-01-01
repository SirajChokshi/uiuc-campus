import { SURF, at, edgeAB, mixc, shade, type Edge, type MassSite, type P3, type Site } from './_api.ts';

type V2 = [number, number];
type Rect = [number, number, number, number];

const SILL = 1.6, HEAD = 2.95, FRONT_W = 1.7, SIDE_W = 1.2;
const DARK = { s: SURF.plain, c: 0x232427 };
const MORTAR = { s: SURF.concrete, c: 0xa8957a };
const TONES = [0xd8b47e, 0xe0c394, 0xcfa874, 0xd6bc90, 0xc4a57e, 0xe4cba2, 0xbcae94];

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function clip(p: V2[], f: (q: V2) => number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const within = (p: V2[], r: Rect) => clip(clip(clip(clip(p, (q) => q[0] - r[0]), (q) => r[1] - q[0]), (q) => q[1] - r[2]), (q) => r[3] - q[1]);

function outside(r: Rect, holes: Rect[]): Rect[] {
  let cur = [r];
  for (const h of holes) {
    const next: Rect[] = [];
    for (const c of cur) {
      if (h[0] >= c[1] || h[1] <= c[0] || h[2] >= c[3] || h[3] <= c[2]) { next.push(c); continue; }
      const a = Math.max(c[0], h[0]), b = Math.min(c[1], h[1]);
      if (h[0] > c[0]) next.push([c[0], h[0], c[2], c[3]]);
      if (h[1] < c[1]) next.push([h[1], c[1], c[2], c[3]]);
      if (h[2] > c[2]) next.push([a, b, c[2], h[2]]);
      if (h[3] < c[3]) next.push([a, b, h[3], c[3]]);
    }
    cur = next;
  }
  return cur;
}

const cache = new Map<number, [number, P3[]][]>();
function facing(k: MassSite, e: Edge, r: Rect, holes: Rect[], seed: number, cw = 0.66, ch = 0.44) {
  const m = k.m, rand = rng(seed), free = outside(r, holes);
  m.paint(MORTAR);
  for (const f of free) m.wall(e, f[0], f[1], f[2], f[3], f[0], f[2], 0.008);
  let cells = cache.get(seed);
  if (!cells) {
  cells = [];
  const nx = Math.ceil((r[1] - r[0]) / cw), ny = Math.ceil((r[3] - r[2]) / ch);
  const seeds: V2[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) seeds.push([r[0] + ((i + 0.15 + rand() * 0.7) * (r[1] - r[0])) / nx, r[2] + ((j + 0.2 + rand() * 0.6) * (r[3] - r[2])) / ny]);
  const gap = 0.011;
  seeds.forEach((s, n) => {
    const i = n % nx, j = Math.floor(n / nx);
    let p: V2[] = [[s[0] - 1.2, s[1] - 1], [s[0] + 1.2, s[1] - 1], [s[0] + 1.2, s[1] + 1], [s[0] - 1.2, s[1] + 1]];
    for (let b = Math.max(0, j - 2); b <= Math.min(ny - 1, j + 2); b++) for (let a = Math.max(0, i - 2); a <= Math.min(nx - 1, i + 2); a++) {
      const o = seeds[b * nx + a]; if (o === s) continue;
      const dx = o[0] - s[0], dy = (o[1] - s[1]) * 1.8, l = Math.hypot(dx, dy), mx = (s[0] + o[0]) / 2, my = (s[1] + o[1]) / 2;
      p = clip(p, (q) => -((q[0] - mx) * dx + (q[1] - my) * dy) / l - gap);
    }
    p = within(p, r);
    if (p.length < 3) return;
    const c = shade(mixc(TONES[Math.floor(rand() * TONES.length)], TONES[Math.floor(rand() * TONES.length)], rand()), 0.94 + rand() * 0.1);
    const bb: Rect = [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[1]))];
    const parts = outside(bb, holes);
    for (const f of parts) {
      const q = parts.length === 1 && f === bb ? p : within(p, f);
      if (q.length >= 3) cells!.push([c, q.map(([u, y]) => at(e, u, y, 0.014))]);
    }
  });
  cache.set(seed, cells);
  }
  for (const [c, q] of cells) { m.col = c; m.surf = SURF.stucco; m.faceTo(q, e.nx, 0, e.nz); }
}

function disc(e: Edge, s: number, r: number, y: number, n: number, d = r): P3[] {
  return Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI; return at(e, s - r * Math.cos(t), y, d * Math.sin(t)); });
}
function drum(k: MassSite, e: Edge, s: number, r: number, y0: number, y1: number, n: number, d = r) {
  const lo = disc(e, s, r, y0, n, d), hi = disc(e, s, r, y1, n, d), c = at(e, s, y0, 0);
  for (let i = 0; i < n; i++) {
    const mx = (lo[i][0] + lo[i + 1][0]) / 2 - c[0], mz = (lo[i][2] + lo[i + 1][2]) / 2 - c[2];
    k.m.faceTo([lo[i], lo[i + 1], hi[i + 1], hi[i]], mx, 0, mz);
  }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, B = k.model.base, y0 = B + SILL, y1 = B + HEAD, mid = (y0 + y1) / 2, t = 0.1;
  const F = edgeAB([1452.2, 299.8], [1460.6, 299.8]), W = edgeAB([1452.2, 296.8], [1452.2, 299.8]), E = edgeAB([1460.6, 299.8], [1460.6, 287.3]);
  const L = F.len, door = k.doors[0], ds = door ? door.s : L / 2, dw = (door ? door.w : 1) / 2 + 0.02;
  const dTop = door ? door.ground + door.rise + door.h : y1;
  const near = k.lod === 0, o = near ? 0.03 : 0.02;
  const bar = (e: Edge, a: number, b: number, p: number, q: number, d = o) => { if (near) m.relief(e, a, b, p, q, d); else m.wall(e, a, b, p, q, a, p, d); };

  if (near) {
    const top = k.top - 0.02;
    facing(k, F, [0, L, B - 0.1, top], [[0, FRONT_W, y0, y1], [L - FRONT_W, L, y0, y1], [ds - dw, ds + dw, B - 1, Math.max(dTop, y1) + 0.02]], 1937);
    facing(k, W, [0, W.len, B - 0.1, top], [[W.len - SIDE_W, W.len, y0, y1]], 204);
    facing(k, E, [0, E.len, B - 0.1, top], [[0, SIDE_W, y0, y1], [8.1, 9.5, y0 - 0.1, B + 2.95]], 77, 0.8, 0.52);
  }

  m.paint(DARK);
  bar(F, -o, L + o, y1 - t / 2, y1 + t / 2);
  for (const y of [y0, mid]) { bar(F, -o, ds - dw + 0.02, y - t / 2, y + t / 2); bar(F, ds + dw - 0.02, L + o, y - t / 2, y + t / 2); }
  if (k.lod < 2) {
    const frame = (e: Edge, a: number, b: number, n: number) => {
      bar(e, a, b, y0 - t / 2, y0 + t / 2); bar(e, a, b, y1 - t / 2, y1 + t / 2);
      bar(e, a, b, mid - 0.03, mid + 0.03, o - 0.005);
      if (near) for (let i = 0; i <= n; i++) { const u = a + ((b - a) * i) / n, w = i === 0 || i === n ? 0.045 : 0.028; bar(e, Math.max(a, u - w), Math.min(b, u + w), y0, y1, o - 0.008); }
    };
    frame(F, 0, FRONT_W, 3); frame(F, L - FRONT_W, L, 3);
    frame(W, W.len - SIDE_W, W.len, 2); frame(E, 0, SIDE_W, 2);
    m.paint({ s: SURF.sandstone, c: 0xb09a78 });
    if (near) for (const [e, a, b] of [[F, -0.06, FRONT_W + 0.08], [F, L - FRONT_W - 0.08, L + 0.06], [W, W.len - SIDE_W - 0.08, W.len], [E, 0, SIDE_W + 0.08]] as [Edge, number, number][]) m.ebox(e, a, b, y0 - 0.15, y0 - 0.05, 0, 0.08);
    for (const u of [0.95, L - 0.95]) {
      m.paint(DARK); bar(F, u - 0.17, u + 0.17, B + 3.92, B + 4.14);
      if (near) { m.paint({ s: SURF.sandstone, c: 0xa8946f }); m.wall(F, u - 0.1, u + 0.1, B + 3.98, B + 4.08, 0, 0, o + 0.006); }
    }
    if (near) { m.paint(DARK); m.ebox(F, ds - dw - 0.5, ds - dw - 0.12, mid - 0.3, mid - 0.08, 0, 0.1); }
  }

  const cy = Math.max(y1 + 0.08, dTop + 0.14), R = 0.85, D = 0.95, n = near ? 14 : k.lod === 1 ? 5 : 3;
  m.paint({ s: SURF.plain, c: 0x6f9c84 }); drum(k, F, ds, R, cy, cy + 0.2, n, D);
  if (k.lod < 2) { m.paint({ s: SURF.plain, c: 0x4c6e5c }); m.faceTo(disc(F, ds, R, cy + 0.2, n, D), 0, 1, 0); }
  if (k.lod < 2) { m.paint({ s: SURF.plain, c: 0xe0a45c }); m.faceTo(disc(F, ds, R, cy, n, D), 0, -1, 0); }
  if (k.lod < 2) {
    if (near) { m.paint({ s: SURF.plain, c: 0x8fb3a0 }); drum(k, F, ds, R + 0.015, cy + 0.08, cy + 0.12, n, D + 0.015); }
    const g = at(F, ds, cy, 0.45);
    m.paint({ s: SURF.lamp, c: 0xffc27a });
    if (near) {
      m.cyl(g[0], cy - 0.24, g[2], 0.05, 0.11, 0.08, 8, false); m.cyl(g[0], cy - 0.16, g[2], 0.11, 0.06, 0.1, 8, false);
      m.paint(DARK); m.cyl(g[0], cy - 0.06, g[2], 0.05, 0.05, 0.06, 6, false);
    } else m.cyl(g[0], cy - 0.22, g[2], 0.08, 0.1, 0.2, 4, false);
  }
}

export default { id: 'osm:way/406516962', keepCorrections: true, draw } satisfies Site;
