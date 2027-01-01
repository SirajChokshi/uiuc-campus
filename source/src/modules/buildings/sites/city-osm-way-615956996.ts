
import { SURF, at, edgeAB, pt2, shade, type Detail, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const FRAME = paint(0xe6e2d6), TRIM = paint(0x5a4638), GLASS = paint(0x3c4a52, SURF.glass);
const CLOTH = paint(0x2a6fd6), SEAM = paint(0x4a88e0), UNDER = paint(0x1d4a94), WHITE = paint(0xf2f4f4), STEEL = paint(0x8d9296, SURF.metal);
const BLOCK = paint(0x9a8578, SURF.block_split), CAP = paint(0xa89a8c, SURF.concrete), SOIL = paint(0x4a3a2e, SURF.gravel);
const POST = paint(0x7a6a5a), BOARD = paint(0x2e2a2a), RIM = paint(0x2a66c0), LEAF = paint(0x2f7d5a);
const UNIT = paint(0xb9bcba, SURF.metal), FAN = paint(0x3a3c3e);
const GREENS = [0x66883e, 0x78984a, 0x5a7c3a, 0x8aa050].map((c) => paint(c, SURF.foliage));
const BLOOMS = [0xd9a83c, 0xd8d2c0, 0xc77a8e, 0x9a86c0];
const GRASS = [0x8e9c54, 0xa0a25e, 0x82944e], PLUME = 0xc8b48a, PAVE = paint(0xaaa69e, SURF.concrete);

type P = [number, number];
const face = (m: MeshBuf, e: Edge, pts: P[], o: number) => m.faceTo(pts.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
const bar = (m: MeshBuf, e: Edge, s0: number, y0: number, s1: number, y1: number, w: number, o: number) => {
  const l = Math.hypot(s1 - s0, y1 - y0), ds = ((-(y1 - y0) / l) * w) / 2, dy = (((s1 - s0) / l) * w) / 2;
  face(m, e, [[s0 + ds, y0 + dy], [s1 + ds, y1 + dy], [s1 - ds, y1 - dy], [s0 - ds, y0 - dy]], o);
};
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function shape(k: Pick<MassSite, 'mass' | 'detail'>, d: Door) {
  const e = d.wall.e, c = e.len / 2, [x, z] = pt2(e, c, -1), ridge = k.detail.roof.heightAt(x, z);
  const pitch = (ridge - k.mass.y1) / c, hw = c - 1.05, peak = ridge - 1.25;
  return { e, c, pitch, hw, a: c - hw, b: c + hw, peak, knee: peak - hw * pitch };
}


interface Vol {
  r: [number, number, number, number];
    ns?: boolean;
    e0: number; e1?: number;
  top: number;
    mid?: number;
    h1?: number;
  over?: number;
    open?: [boolean, boolean];
    side?: number;
}

const VOLS: Vol[] = [
  { r: [1148.6, -574, 1169.3, -550.6], e0: 5.0, e1: 4.45, top: 7.6, mid: 0.55, h1: 5, over: 0.55 },
  { r: [1147.2, -576.2, 1160.7, -561.1], e0: 4.55, e1: 7.58, top: 7.58, mid: 1, over: 0.55, open: [false, true] },
  { r: [1146.9, -574.6, 1148.6, -569], e0: 4.8, e1: 6.0, top: 6.0, mid: 1, over: 0.3, open: [false, true] },
  { r: [1150.6, -561, 1158.2, -550.5], ns: true, e0: 4.45, top: 7.3, over: 0.5, side: 0.15, open: [true, false] },
  { r: [1158.6, -561, 1166.2, -550.64], ns: true, e0: 4.45, top: 7.3, over: 0.5, side: 0.15, open: [true, false] },
  { r: [1141.6, -570.05, 1144.85, -568.6], ns: true, e0: 7.0, top: 8.7, over: 0.2, side: 0.1, open: [true, false] },
  { r: [1146.4, -570.0, 1152.4, -560.6], e0: 8.4, top: 9.6, over: 0.3 },
  { r: [1144.6, -571.6, 1148.4, -566.5], ns: true, e0: 7.9, top: 9.5, over: 0.3, open: [false, true] },
  { r: [1138.5, -565.8, 1147, -560.2], e0: 6.2, top: 8.0, over: 0.25, open: [true, true] },
  { r: [1140.6, -556.2, 1148.6, -553.2], e0: 5.6, e1: 4.45, top: 5.6, mid: 0, over: 0.5, open: [true, true] },
  { r: [1147.1, -556.2, 1148.6, -550.42], e0: 5.6, e1: 4.45, top: 5.6, mid: 0, over: 0.4, open: [false, true] },
  { r: [1160.4, -566.4, 1165, -561.2], e0: 7.3, top: 8.5, over: 0.3 },
];

const WELL: [number, number, number, number] = [1165, -564.2, 1167.6, -561.2];

function clip(p: P3[], ax: 0 | 2, at: number, dir: number): P3[] {
  const out: P3[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], da = (a[ax] - at) * dir, db = (b[ax] - at) * dir;
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  });
  return out;
}
function holed(p: P3[]): P3[][] {
  const [x0, z0, x1, z1] = WELL, mid = clip(clip(p, 0, x0, 1), 0, x1, -1);
  return [clip(p, 0, x0, -1), clip(p, 0, x1, 1), clip(mid, 2, z0, -1), clip(mid, 2, z1, 1)].filter((q) => q.length > 2);
}

function roofAt(v: Vol, x: number, z: number) {
  const [x0, z0, x1, z1] = v.r;
  if (x < x0 || x > x1 || z < z0 || z > z1) return -Infinity;
  const L = v.ns ? z1 - z0 : x1 - x0, W = v.ns ? x1 - x0 : z1 - z0, u = v.ns ? z - z0 : x - x0, w = v.ns ? x - x0 : z - z0;
  const e0 = v.e0, e1 = v.e1 ?? v.e0, wm = W * (v.mid ?? 0.5);
  let h = w < wm ? e0 + ((v.top - e0) * w) / wm : W - wm > 0.01 ? v.top - ((v.top - e1) * (w - wm)) / (W - wm) : v.top;
  if (v.h1 && u > L - v.h1) h = Math.min(h, e1 + ((v.top - e1) * (L - u)) / v.h1);
  return h;
}

function reshape(model: Model) {
  const i = model.masses.findIndex((q) => q.part === -1);
  if (i < 0 || !model.detail) return;
  const q = model.masses[i], d = model.detail[i], base = model.base, deck = q.y1 - base - 0.05;
  const faces: P3[][] = [], walls: Detail['roof']['walls'] = [], eaves: Detail['roof']['eaves'] = [], ridges: [P3, P3][] = [];
  for (const v of VOLS) {
    const [x0, z0, x1, z1] = v.r, L = v.ns ? z1 - z0 : x1 - x0, W = v.ns ? x1 - x0 : z1 - z0;
    const G = (u: number, w: number, h: number): P3 => (v.ns ? [x0 + w, base + h, z0 + u] : [x0 + u, base + h, z0 + w]);
    const e0 = v.e0, e1 = v.e1 ?? v.e0, top = v.top, wm = W * (v.mid ?? 0.5), h1 = v.h1 ?? 0;
    const k0 = wm > 0.01 ? (top - e0) / wm : 0, k1 = W - wm > 0.01 ? (top - e1) / (W - wm) : 0;
    const ov = v.over ?? 0.4, so = v.side ?? ov, [o0, o1] = v.open ?? [false, false];
    const wall = (pts: P3[], du: number, dw: number) => {
      const nx = v.ns ? dw : du, nz = v.ns ? du : dw, a = pts[0];
      walls.push({ e: edgeAB([a[0], a[2]], [a[0] + nz, a[2] - nx]), pts });
    };
    const A = G(0, 0, e0), B = G(L, 0, e0), C = G(L, W, e1), E = G(0, W, e1), R0 = G(0, wm, top), R1 = G(L - h1, wm, top);
    const n0 = faces.length;
    if (k0) faces.push([A, B, R1, R0]);
    if (k1) faces.push([C, E, R0, R1]);
    if (h1) faces.push([B, C, R1]);
    if (v === VOLS[0]) {
      faces.push(...faces.splice(n0).flatMap(holed));
      const [a, b, c, e] = WELL, H = (x: number, z: number): P3 => [x, base + roofAt(v, x, z), z], D = (x: number, z: number): P3 => [x, base + deck, z];
      for (const [p, q, du, dw] of [[[a, b], [c, b], 0, 1], [[a, e], [c, e], 0, -1], [[a, b], [a, e], 1, 0], [[c, b], [c, e], -1, 0]] as [P, P, number, number][]) {
        const top = (dw ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((t) => H(q[0] + (p[0] - q[0]) * t, q[1] + (p[1] - q[1]) * t));
        wall([D(p[0], p[1]), D(q[0], q[1]), ...top], du, dw);
      }
    }
    if (k0 && k1) ridges.push([R0, v === VOLS[0] ? G(WELL[0] - x0, wm, top) : R1]);
    if (e0 > deck + 0.15) wall([G(0, 0, deck), G(L, 0, deck), B, A], 0, -1);
    if (e1 > deck + 0.15) wall([G(0, W, deck), G(L, W, deck), C, E], 0, 1);
    for (const [u, dir, hip, open] of [[0, -1, 0, o0], [L, 1, h1, o1]] as [number, number, number, boolean][]) {
      if (open) continue;
      const pts = [G(u, 0, deck), G(u, W, deck), G(u, W, e1)];
      if (!hip && k0 && k1) pts.push(G(u, wm, top));
      pts.push(G(u, 0, e0));
      wall(pts, dir, 0);
      if (!hip) {
        const t = u + dir * ov;
        if (k0) eaves.push({ q: [G(u, -so, e0 - k0 * so), G(u, wm, top), G(t, wm, top), G(t, -so, e0 - k0 * so)], rake: true });
        if (k1) eaves.push({ q: [G(u, wm, top), G(u, W + so, e1 - k1 * so), G(t, W + so, e1 - k1 * so), G(t, wm, top)], rake: true });
      }
    }
    const ext = h1 ? so : 0;
    if (k0) eaves.push({ q: [A, B, G(L + ext, -so, e0 - k0 * so), G(0, -so, e0 - k0 * so)], rake: false });
    if (k1) eaves.push({ q: [E, C, G(L + ext, W + so, e1 - k1 * so), G(0, W + so, e1 - k1 * so)], rake: false });
    if (h1) eaves.push({ q: [B, C, G(L + so, W + so, e1 - k1 * so), G(L + so, -so, e0 - k0 * so)], rake: false });
  }
  d.roof = {
    shape: 'gabled', eave: q.y1, top: base + 9.6, faces, walls, eaves, ridges, flat: [q.poly], flatY: q.y1, decked: true, box: d.roof.box,
    heightAt: (x, z) => x > WELL[0] && x < WELL[2] && z > WELL[1] && z < WELL[3] ? q.y1 : Math.max(q.y1, base + Math.max(...VOLS.map((v) => roofAt(v, x, z)))),
  };
  d.gables = undefined;
}

function rooftop(k: MassSite) {
  const m = k.m, y = k.mass.y1;
  if (k.col || k.lod > 1) return;
  m.paint(TRIM);
  for (const w of k.detail.walls) for (const r of w.runs) if ((r.hide === null || r.hide < y - 0.2) && w.e.a[0] < 1147.5 && w.e.b[0] < 1147.5) m.wall(w.e, r.s0, r.s1, y - 0.2, y, 0, 0, 0.03);
  for (const [x, z, s] of [[1142.4, -567.2, 1.0], [1143.6, -558.6, 1.2], [1145.8, -558.4, 1.0], [1142.6, -557.4, 0.8], [1166.3, -563.3, 0.9], [1166.3, -562.0, 0.8]]) {
    m.paint(UNIT).box(x, y, z, 1.3 * s, 0.9 * s, 1.1 * s);
    if (!k.lod) m.paint(FAN).cyl(x, y + 0.9 * s, z, 0.38 * s, 0.38 * s, 0.04, 10);
  }
}


function bush(m: MeshBuf, x: number, y: number, z: number, r: number, h: number, seed: number, n: number, c: number) {
  const rows = [[0, 0.8, -0.2], [0.55, 1, 0.5]];
  const s0 = m.nv;
  m.surf = SURF.foliage;
  rows.forEach(([t, rr, ny], j) => {
    const l = Math.hypot(1, ny);
    m.col = shade(c, j ? 0.95 : 0.7);
    for (let i = 0; i <= n; i++) {
      const q = i % n, a = (-(q + (j % 2) * 0.5) / n) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), w = rr * r * (0.8 + 0.4 * rnd(seed * 3.1 + q + j * 11));
      m.v(x + cx * w, y + h * t, z + cz * w, cx / l, ny / l, cz / l, (i / n) * 6.28 * r + seed, h * t);
    }
  });
  m.col = shade(c, 1.1);
  const tip = m.v(x + (rnd(seed) - 0.5) * r * 0.4, y + h, z, 0, 1, 0, seed, h + r * 0.5), st = n + 1;
  for (let i = 0; i < n; i++) { const a = s0 + i; m.q(a, a + 1, a + st + 1, a + st); m.tri(a + st, a + st + 1, tip); }
}

function blade(m: MeshBuf, a: P3, b: P3, side: P3, w: number, n: P3, c0: number, c1: number, both: boolean, belly = 0.4) {
  const mx = a[0] + (b[0] - a[0]) * belly, my = a[1] + (b[1] - a[1]) * belly, mz = a[2] + (b[2] - a[2]) * belly;
  const l = Math.hypot(n[0], n[1], n[2]), nx = n[0] / l, ny = n[1] / l, nz = n[2] / l;
  m.col = c0;
  const i = m.v(a[0], a[1], a[2], nx, ny, nz, 0, 0);
  m.col = c1;
  m.v(mx - side[0] * w, my - side[1] * w, mz - side[2] * w, nx, ny, nz, -w, 0.2);
  m.v(b[0], b[1], b[2], nx, ny, nz, 0, 0.5);
  m.v(mx + side[0] * w, my + side[1] * w, mz + side[2] * w, nx, ny, nz, w, 0.2);
  const ux = mx - side[0] * w - a[0], uy = my - side[1] * w - a[1], uz = mz - side[2] * w - a[2], vx = b[0] - a[0], vy = b[1] - a[1], vz = b[2] - a[2];
  const flip = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0;
  if (!flip || both) m.q(i, i + 1, i + 2, i + 3);
  if (flip || both) m.q(i, i + 3, i + 2, i + 1);
}

function shrub(k: MassSite, x: number, y: number, z: number, r: number, h: number, seed: number, bloom: number) {
  const m = k.m, c = GREENS[seed % 4].c;
  if (k.lod) { bush(m, x, y, z, r, h, seed, 5, c); return; }
  bush(m, x, y, z, r * 0.85, h * 0.9, seed, 6, shade(c, 0.9));
  const count = Math.round((k.close ? 46 : 24) * (0.6 + r));
  const size = (k.close ? 0.11 : 0.16) * (0.7 + r * 0.6);
  for (let i = 0; i < count; i++) {
    const t = 0.1 + 0.9 * ((i + 0.5) / count), a = i * 2.4 + seed, ce = Math.sqrt(1 - t * t);
    const nx = Math.cos(a) * ce, nz = Math.sin(a) * ce, out = 0.92 + 0.22 * rnd(seed * 31 + i);
    const spin = rnd(seed * 17 + i) * 6.28, cs = Math.cos(spin), sn = Math.sin(spin);
    const T: P3 = [-Math.sin(a), 0, Math.cos(a)], B: P3 = [-Math.cos(a) * t, ce, -Math.sin(a) * t], O: P3 = [nx, t, nz];
    const L = [0, 1, 2].map((j) => ((B[j] * cs + T[j] * sn) * 0.9 + O[j] * 0.45) * size);
    const S: P3 = [0, 1, 2].map((j) => T[j] * cs - B[j] * sn) as P3;
    const C: P3 = [x + nx * r * out, y + t * h * out, z + nz * r * out];
    const f = (0.85 + 0.4 * t) * (0.9 + 0.25 * rnd(seed * 7 + i));
    const flower = bloom && t > 0.6 && i % 4 === 0;
    const col = flower ? bloom : shade(c, f);
    blade(m, [C[0] - L[0], C[1] - L[1], C[2] - L[2]], [C[0] + L[0], C[1] + L[1], C[2] + L[2]], S, size * (flower ? 0.5 : 0.6), [nx, t + 0.8, nz], shade(col, 0.85), col, false, 0.45);
  }
}

function grass(k: MassSite, x: number, y: number, z: number, h: number, seed: number) {
  const m = k.m, c = GRASS[seed % 3];
  if (k.lod) { bush(m, x, y, z, 0.45, h * 0.9, seed, 5, c); return; }
  bush(m, x, y, z, 0.28, h * 0.6, seed, 5, shade(c, 0.9));
  const n = k.close ? 24 : 13;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + seed, cx = Math.cos(a), cz = Math.sin(a), lean = 0.15 + 0.4 * rnd(seed * 13 + i), H = h * (0.75 + 0.35 * rnd(seed * 5 + i));
    const plume = i % 5 === 0;
    blade(m, [x + cx * 0.1, y, z + cz * 0.1], [x + cx * lean * h, y + H, z + cz * lean * h], [-cz, 0, cx], k.close ? 0.035 : 0.06, [cx * 0.6, 1.2, cz * 0.6], shade(c, 0.75), shade(c, 1.2), true, 0.6);
    if (plume) blade(m, [x + cx * lean * h * 0.8, y + H * 0.8, z + cz * lean * h * 0.8], [x + cx * lean * h * 1.1, y + H * 1.12, z + cz * lean * h * 1.1], [-cz, 0, cx], 0.05, [cx, 1.2, cz], shade(PLUME, 0.85), PLUME, true, 0.5);
  }
}

function bed(k: MassSite, x0: number, z0: number, x1: number, z1: number, g: number, seed: number, flowers = false) {
  const m = k.m, top = g + 0.95, t = 0.4;
  m.paint(BLOCK).box((x0 + x1) / 2, g - 0.6, (z0 + z1) / 2, x1 - x0, top - g + 0.6, z1 - z0, 1, 0, k.col ? 1 : 3);
  if (k.col) return;
  const flat = (a: number, b: number, c: number, d: number, y: number) => m.faceTo([[a, y, b], [c, y, b], [c, y, d], [a, y, d]], 0, 1, 0);
  if (k.lod > 1) { m.paint(GREENS[0]); flat(x0, z0, x1, z1, top); return; }
  m.paint(SOIL); flat(x0, z0, x1, z1, top - 0.04);
  m.paint(CAP);
  const o = 0.04, cy = top - 0.06;
  m.box((x0 + x1) / 2, cy, z0 + t / 2 - o / 2, x1 - x0 + 2 * o, 0.1, t + o, 1, 0, 0);
  m.box(x0 + t / 2 - o / 2, cy, (z0 + z1 + t) / 2, t + o, 0.1, z1 - z0 - t);
  m.box(x1 - t / 2 + o / 2, cy, (z0 + z1 + t) / 2, t + o, 0.1, z1 - z0 - t);
  const step = k.lod ? 1.4 : 0.85;
  let i = seed, row = 0;
  for (let z = z0 + t + 0.35; z < z1 - 0.1; z += step * 0.9, row++) for (let x = x0 + t + 0.45 + (row % 2) * 0.3; x < x1 - t - 0.2; x += step) {
    i++;
    const back = Math.min(1, (z - z0) / 1.8), px = x + (rnd(i) - 0.5) * 0.3, pz = z + (rnd(i + 50) - 0.5) * 0.2, y = top - 0.08;
    if (rnd(i + 21) < 0.32) grass(k, px, y, pz, 0.95 + back * 0.35 + rnd(i + 4) * 0.3, i);
    else shrub(k, px, y, pz, (k.lod ? 0.7 : 0.5) + rnd(i + 9) * 0.15, 0.6 + back * 0.4 + rnd(i + 3) * 0.35, i, flowers && back < 0.7 && i % 2 ? BLOOMS[(i >> 1) % 4] : 0);
  }
}

function pier(k: MassSite, x: number, z: number, g: number) {
  const m = k.m;
  m.paint(BLOCK).box(x, g - 0.6, z, 0.7, 1.75, 0.7);
  if (!k.col && k.lod < 2) m.paint(CAP).box(x, g + 1.15, z, 0.78, 0.1, 0.78, 1, 0, 0);
}

function leaf(m: MeshBuf, e: Edge, s: number, y: number, r: number, o: number) {
  const lobes: [number, number, number][] = [[90, 1, 0.34], [50, 0.95, 0.3], [130, 0.95, 0.3], [12, 0.85, 0.28], [168, 0.85, 0.28], [-28, 0.6, 0.22], [208, 0.6, 0.22]];
  for (const [deg, l, w] of lobes) {
    const a = (deg * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), L = l * r, W = w * r;
    face(m, e, [[s, y - 0.15 * r], [s + dx * L * 0.55 - dy * W, y + dy * L * 0.55 + dx * W], [s + dx * L, y + dy * L], [s + dx * L * 0.55 + dy * W, y + dy * L * 0.55 - dx * W]], o);
  }
  bar(m, e, s, y - 0.1 * r, s - 0.3 * r, y - 0.6 * r, 0.1 * r, o);
}

function grounds(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, [dx, wz] = pt2(e, d.s), g = k.groundY(dx, wz - 1.5);
  const west = Math.min(dx - d.w / 2 - 0.55, 1141.95), east = dx + d.w / 2 + 0.6;
  bed(k, 1136.2, wz - 1.7, west, wz, g, 1, true);
  bed(k, 1136.2, wz, 1139.2, -572.2, g, 40);
  bed(k, east, wz - 2.2, 1154.5, -576.2, g, 80, true);
  bed(k, east, -576.2, 1147.25, wz, g, 120);
  if (k.lod < 2 || k.col) { pier(k, west - 0.3, wz - 1.45, g); pier(k, east + 0.3, wz - 1.95, g); }
  if (!k.col && k.lod < 2) {
    const G = (x: number, z: number, lift = 0.08): P3 => [x, k.groundY(x, z) + lift, z];
    m.paint(PAVE);
    m.faceTo([G(west, wz), G(east, wz), G(east, wz - 2.2), G(east + 0.7, -579.6, -0.03), G(west, -579.0, -0.03)], 0, 1, 0);
  }

  const sg = edgeAB([1139.6, wz - 2.75], [1136.9, wz - 3.5]), sy = k.groundY(...pt2(sg, sg.len / 2, 0)), L = sg.len;
  m.paint(BOARD).ebox(sg, 0.2, L - 0.2, sy + 0.5, sy + 1.7, -0.05, 0.05);
  if (k.col) return;
  const lo = sy + 0.5, hi = sy + 1.7, mid = sy + 1.3;
  if (k.lod > 1) { m.paint(RIM); m.wall(sg, 0.2, L - 0.2, lo, hi, 0, 0, 0.07); return; }
  m.paint(POST);
  for (const s of [0.1, L - 0.1]) {
    m.ebox(sg, s - 0.12, s + 0.12, sy - 0.4, sy + 1.55, -0.12, 0.12, 1);
    m.ebox(sg, s - 0.07, s + 0.07, sy + 1.55, sy + 1.9, -0.08, 0.08, 1);
  }
  m.paint(RIM);
  for (const [a, b, c, f] of [[0.2, L - 0.2, lo, lo + 0.09], [0.2, L - 0.2, hi - 0.09, hi], [0.2, 0.29, lo, hi], [L - 0.29, L - 0.2, lo, hi], [0.29, L - 0.29, mid - 0.04, mid + 0.04]]) {
    if (k.lod) m.wall(sg, a, b, c, f, 0, 0, 0.07); else m.ebox(sg, a, b, c, f, 0.05, 0.08);
  }
  m.paint(LEAF); leaf(m, sg, 0.68, sy + 1.08, 0.36, 0.1);
  if (k.lod) return;
  m.paint(WHITE); bar(m, sg, 0.68, sy + 0.98, 0.68, sy + 1.16, 0.05, 0.115); bar(m, sg, 0.6, sy + 1.2, 0.68, sy + 1.1, 0.04, 0.115); bar(m, sg, 0.76, sy + 1.2, 0.68, sy + 1.1, 0.04, 0.115);
  const text = (lines: string[], s0: number, y: number, h: number) => k.signs.push({ text: lines[0], lines, p: at(sg, (s0 + L - 0.32) / 2, y, 0.065), nx: sg.nx, nz: sg.nz, w: L - 0.32 - s0, h, fg: 0xffffff, bg: BOARD.c, serif: false, lit: false });
  text(['URBANA PARK DISTRICT'], 0.95, sy + 1.475, 0.24);
  text(['ENOS L. and SARAH MAY', 'PHILLIPS', 'RECREATION CENTER'], 1.05, sy + 0.925, 0.62);
}


function glazing(k: MassSite, d: Door) {
  const { e, c, pitch, hw, a, b, peak, knee } = shape(k, d), m = k.m;
  const y = d.ground + d.rise, sill = y + 0.85, head = y + d.h + 0.12;
  const da = d.s - d.w / 2 - 0.12, db = d.s + d.w / 2 + 0.12;
  const topAt = (s: number) => peak - Math.abs(s - c) * pitch;
  m.paint(GLASS);
  if (k.lod > 1) { face(m, e, [[a, sill], [b, sill], [b, knee], [c, peak], [a, knee]], 0.06); return; }
  face(m, e, [[a, head], [b, head], [b, knee], [c, peak], [a, knee]], 0.04);
  face(m, e, [[db, sill], [b, sill], [b, head], [db, head]], 0.04);
  if (da - a > 0.25) face(m, e, [[a, sill], [da, sill], [da, head], [a, head]], 0.04);
  const n = 6, w = k.lod ? 0.14 : 0.1;
  const mull = (s0: number, y0: number, s1: number, y1: number) => {
    if (!k.lod && (s0 === s1 || y0 === y1)) m.relief(e, Math.min(s0, s1) - (s0 === s1 ? w / 2 : 0), Math.max(s0, s1) + (s0 === s1 ? w / 2 : 0), Math.min(y0, y1) - (y0 === y1 ? w / 2 : 0), Math.max(y0, y1) + (y0 === y1 ? w / 2 : 0), 0.1);
    else bar(m, e, s0, y0, s1, y1, w, 0.08);
  };
  m.paint(FRAME);
  for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; mull(s, s > da - 0.1 && s < db + 0.1 ? head : sill, s, topAt(s)); }
  for (let t = head; t < peak - 0.6; t += 1.05) { const half = Math.min(hw, (peak - t) / pitch); mull(c - half, t, c + half, t); }
  if (db < b - 0.25) mull(db, sill, b, sill);
  if (da - a > 0.25) mull(a, sill, da, sill);
  m.paint(TRIM);
  const t = 0.13;
  if (k.lod) {
    bar(m, e, a, sill - 0.05, a, knee, 0.16, t); bar(m, e, b, sill - 0.05, b, knee, 0.16, t);
    bar(m, e, a - 0.05, knee - 0.05, c, peak, 0.16, t); bar(m, e, b + 0.05, knee - 0.05, c, peak, 0.16, t);
  } else {
    m.relief(e, a - 0.1, a + 0.06, sill - 0.08, knee, t); m.relief(e, b - 0.06, b + 0.1, sill - 0.08, knee, t);
    m.beam(at(e, a - 0.06, knee - 0.06, 0.08), at(e, c, peak, 0.08), 0.16); m.beam(at(e, b + 0.06, knee - 0.06, 0.08), at(e, c, peak, 0.08), 0.16);
    const r = edgeAB([1147.2, -576.2], [1147.2, -574.8]);
    m.paint(FAN).relief(r, 0.35, 0.55, y + 2.7, y + 3.0, 0.14);
    m.relief(r, 0.35, 0.6, y + 1.4, y + 1.62, 0.03);
  }
}

function canopy(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, s = d.s, hw = 1.35, Dp = 1.6, lo = d.ground + d.rise + d.h + 0.15, hi = lo + 0.2, top = hi + 1.2;
  const Q = (u: number, h: number, o: number) => at(e, s + u, h, o);
  const front: P[] = [[s - hw, lo], [s + hw, lo], [s + hw, hi], [s, top], [s - hw, hi]];
  m.paint(CLOTH); face(m, e, front, Dp);
  for (const dir of [-1, 1]) {
    const cheek = [Q(dir * hw, lo, 0), Q(dir * hw, lo, Dp), Q(dir * hw, hi, Dp), Q(dir * hw, hi, 0)];
    const slope = [Q(dir * hw, hi, 0), Q(dir * hw, hi, Dp), Q(0, top, Dp), Q(0, top + 0.12, 0)];
    m.paint(dir < 0 ? CLOTH : paint(shade(CLOTH.c, 0.92)));
    m.faceTo(cheek, e.tx * dir, 0, e.tz * dir); m.faceTo(slope, e.tx * dir, 1, e.tz * dir);
    if (k.lod > 1) continue;
    m.paint(UNDER);
    m.faceTo(cheek, -e.tx * dir, 0, -e.tz * dir); m.faceTo(slope, -e.tx * dir, -1, -e.tz * dir);
    if (k.lod) continue;
    m.paint(SEAM);
    m.beam(Q(dir * hw, hi, Dp), Q(0, top, Dp), 0.05);
    m.beam(Q(dir * hw, hi, 0.05), Q(dir * hw, hi, Dp), 0.04);
    m.paint(STEEL);
    m.beam(Q(dir * (hw - 0.05), lo + 0.04, 0.1), Q(dir * (hw - 0.05), lo + 0.04, Dp - 0.05), 0.04);
    m.beam(Q(dir * (hw - 0.05), hi, Dp - 0.06), Q(0, top - 0.06, Dp - 0.06), 0.04);
  }
  if (k.lod > 1) { m.paint(UNDER).faceTo([Q(-hw, lo, 0), Q(hw, lo, 0), Q(hw, lo, Dp), Q(-hw, lo, Dp)], 0, -1, 0); return; }
  m.paint(UNDER).faceTo(front.map(([u, h]) => at(e, u, h, Dp - 0.01)), -e.nx, 0, -e.nz);
  m.paint(WHITE); leaf(m, e, s, lo + 0.62, 0.36, Dp + 0.015);
  if (k.lod) return;
  m.paint(STEEL).beam(Q(-hw + 0.05, lo + 0.04, Dp - 0.05), Q(hw - 0.05, lo + 0.04, Dp - 0.05), 0.04);
  m.paint(CLOTH);
  m.wall(e, s - 0.2, s + 0.2, lo + 0.56, lo + 0.6, 0, 0, Dp + 0.025);
  m.wall(e, s - 0.2, s + 0.2, lo + 0.7, lo + 0.73, 0, 0, Dp + 0.025);
}

function build(k: MassSite) {
  if (k.mass.part === -1) {
    rooftop(k);
    return;
  }
  const d = k.doors.find((q) => q.main);
  if (!d || k.mass.part !== 0) return;
  grounds(k, d);
  if (k.col) return;
  glazing(k, d);
  canopy(k, d);
}

export default {
  id: 'osm:way/615956996',
  keepCorrections: true,
  arrange(_city, model) {
    reshape(model);
    const d = model.doors?.find((q) => q.main);
    if (!d || model.masses[d.mass].part !== 0) return;
    const { e, a, b } = shape({ mass: model.masses[d.mass], detail: model.detail![d.mass] }, d);
    const p = pt2(e, a - 0.1), q = pt2(e, b + 0.1);
    for (const det of model.detail!) for (const w of det.walls) {
      const f = w.e;
      if (f.nx * e.nx + f.nz * e.nz < 0.95 || Math.abs((p[0] - f.a[0]) * f.nx + (p[1] - f.a[1]) * f.nz) > 1.5) continue;
      const [s0, s1] = [p, q].map((r) => (r[0] - f.a[0]) * f.tx + (r[1] - f.a[1]) * f.tz).sort((u, v) => u - v);
      if (s1 <= 0 || s0 >= f.len) continue;
      (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).crossings.push([Math.max(0, s0), Math.min(f.len, s1)]);
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
