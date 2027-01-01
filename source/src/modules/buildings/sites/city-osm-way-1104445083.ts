import { SURF, at, mixc, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const HAY: [number, number, number][] = [[-0.684, 0.729, 1]];
const VENTS: number[] = [0.12, 0.37, 0.62, 0.87];
const DORMERS: number[] = [0.32, 0.67];
const SLIDE: [number, number, number, number, number][] = [[0.729, 0.684, 612.03, 2033.72, 1.9], [0.729, 0.684, 621.79, 2023.32, 1.9]];
const HAYW = 2.9, DROP = -0.15;

const ROOF = 0x827d76;
const WHITE: Surf = { s: SURF.plain, c: 0xe9e8e1 };
const OPEN: Surf = { s: SURF.plain, c: 0x3e3a36 };
const LEAF: Surf = { s: SURF.plain, c: 0xb9bec0 };
const IRON: Surf = { s: SURF.plain, c: 0x3b3936 };
const GLASS: Surf = { s: SURF.glass, c: 0x3a4148 };
const STONE: Surf = { s: SURF.concrete, c: 0xbdb6a8 };
const PATINA: Surf = { s: SURF.plain, c: 0x6f9486 };
const PATINA2: Surf = { s: SURF.plain, c: 0x5f8073 };

const facing = (e: Edge, d: readonly number[]) => e.nx * d[0] + e.nz * d[1] > 0.8;
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const right = (e: Edge) => (e.tx * e.nz - e.tz * e.nx > 0 ? 1 : -1);
const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const slab = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => (k.lod === 0 ? k.m.relief(e, s0, s1, y0, y1, o) : quad(k.m, e, s0, s1, y0, y1, o));
const bar = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => (k.lod === 0 ? k.m.relief(e, s0, s1, y0, y1, o, true) : quad(k.m, e, s0, s1, y0, y1, o));

function disc(m: MeshBuf, e: Edge, s: number, y: number, r: number, o: number, n: number) {
  const p: P3[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; p.push(at(e, s + Math.cos(a) * r, y + Math.sin(a) * r, o)); }
  m.faceTo(p, e.nx, 0, e.nz);
}

function track(k: MassSite, e: Edge, c: number, w: number, y: number, reach: number) {
  if (k.lod === 2) return;
  const a = Math.max(0.2, c - w / 2 - reach), b = Math.min(e.len - 0.2, c + w / 2 + reach);
  k.m.paint(IRON); bar(k, e, a, b, y, y + 0.08, 0.16);
  if (k.lod === 0) for (const d of [-0.35, -0.15, 0.15, 0.35]) quad(k.m, e, c + d * w - 0.03, c + d * w + 0.03, y - 0.22, y + 0.1, 0.17);
}

function leaves(k: MassSite, e: Edge, c: number, w: number, y0: number, y1: number, rows: number) {
  const m = k.m, s0 = c - w / 2, s1 = c + w / 2;
  if (k.lod === 2) { m.paint(WHITE); quad(m, e, s0, s1, y0, y1, 0.08); return; }
  m.paint(LEAF); slab(k, e, s0, s1, y0, y1, 0.06);
  m.paint(WHITE);
  const t = 0.15;
  bar2(k, e, s0 - 0.1, s0 + t, y0, y1 + 0.12); bar2(k, e, s1 - t, s1 + 0.1, y0, y1 + 0.12);
  bar2(k, e, c - t, c + t, y0, y1);
  for (let i = 0; i <= rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; bar2(k, e, s0 + t, s1 - t, Math.max(y0, y - 0.1), Math.min(y1 + 0.12, y + 0.14)); }
  m.paint({ s: 0, c: 0x8a8a86 }); quad(m, e, c - 0.02, c + 0.02, y0, y1, 0.13);
  if (k.close) {
    m.paint({ s: 0, c: shade(LEAF.c, 0.82) });
    for (let x = s0 + 0.36; x < s1 - 0.25; x += 0.32) if (Math.abs(x - c) > 0.22) quad(m, e, x - 0.012, x + 0.012, y0, y1, 0.075);
  }
}
function bar2(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number) { bar(k, e, s0, s1, y0, y1, 0.11); }

function vent(k: MassSite, x: number, y: number, z: number) {
  y += 0.15;
  const m = k.m, n = [8, 6, 5][k.lod];
  if (k.lod === 2) { m.paint(PATINA).cyl(x, y - 0.4, z, 0.8, 0.72, 1.1, n, false); m.cyl(x, y + 0.7, z, 1.0, 0.3, 0.42, n); return; }
  m.paint(PATINA2).cyl(x, y - 0.75, z, 0.9, 0.72, 1.13, n, false);
  m.paint({ s: 0, c: 0x3f524b }).cyl(x, y + 0.38, z, 0.66, 0.66, 0.3, n, false);
  m.paint(PATINA);
  if (k.lod === 0) {
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; m.box(x + Math.cos(a) * 0.68, y + 0.38, z + Math.sin(a) * 0.68, 0.14, 0.31, 0.14, 1, 0, 3); }
    m.cyl(x, y + 0.64, z, 1.02, 0.92, 0.12, n, false);
    m.cyl(x, y + 0.76, z, 0.92, 0.62, 0.24, n, false);
    m.cyl(x, y + 1.0, z, 0.62, 0.12, 0.14, n);
  } else m.cyl(x, y + 0.66, z, 1.02, 0.35, 0.46, n);
}

function dormer(k: MassSite, e: Edge, s: number, back: number) {
  const m = k.m, R = k.detail.roof, f = at(e, s, 0, -back), y = R.heightAt(f[0], f[2]) - 0.05;
  const hw = 0.72, H = 1.1, G = 0.55, L = 2.6;
  const P = (u: number, h: number, o: number) => at(e, s + u, y + h, -back + o);
  m.paint(WHITE).faceTo([P(-hw, 0, 0), P(hw, 0, 0), P(hw, H, 0), P(0, H + G, 0), P(-hw, H, 0)], e.nx, 0, e.nz);
  for (const d of [-1, 1]) m.faceTo([P(d * hw, -0.1, 0), P(d * hw, H, -L), P(d * hw, H, 0)], e.tx * d, 0, e.tz * d);
  m.paint({ s: 0, c: shade(ROOF, 0.95) });
  for (const d of [-1, 1]) m.faceTo([P(0, H + G + 0.05, 0.15), P(d * (hw + 0.12), H - 0.05, 0.15), P(d * (hw + 0.12), H - 0.05, -L), P(0, H + G + 0.05, -L)], 0, 1, 0);
  if (k.lod === 2) return;
  m.paint(GLASS); quad(m, e, s - 0.42, s + 0.42, y + 0.28, y + 0.98, -back + 0.03);
  if (k.lod === 0) {
    m.paint(WHITE);
    quad(m, e, s - 0.03, s + 0.03, y + 0.28, y + 0.98, -back + 0.05);
    quad(m, e, s - 0.42, s + 0.42, y + 0.6, y + 0.66, -back + 0.05);
  }
}

function gableEnd(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, R = k.detail.roof, H = R.top - R.eave, hw = e.len / 2, c = hw;
  const prof: [number, number][] = [[-hw, 0], [-hw * 0.6, 0.65 * H], [0, H], [hw * 0.6, 0.65 * H], [hw, 0]];
  const out = 0.28;
  if (k.lod < 2) {
    for (let i = 0; i < 4; i++) {
      const [a, ha] = prof[i], [b, hb] = prof[i + 1];
      const P = (s: number, h: number, o: number) => at(e, c + s, R.eave + h, o);
      m.paint(k.detail.style.roof).faceTo([P(a, ha, 0), P(b, hb, 0), P(b, hb, out), P(a, ha, out)], 0, 1, 0);
      m.paint(WHITE).faceTo([P(a, ha, out), P(b, hb, out), P(b, hb - 0.2, out), P(a, ha - 0.2, out)], e.nx, 0, e.nz);
      if (k.lod === 0) m.faceTo([P(a, ha - 0.2, 0), P(b, hb - 0.2, 0), P(b, hb - 0.2, out), P(a, ha - 0.2, out)], 0, -1, 0);
    }
  }
  const hay = HAY.find((d) => facing(e, d));
  if (!hay) return;
  const y0 = R.eave - DROP, y1 = R.eave + H - 1.35;
  leaves(k, e, c, HAYW, y0, y1, 3);
  track(k, e, c, HAYW, y1 + 0.16, 0.05);
  if (k.lod === 2) return;
  m.paint(STONE); slab(k, e, c - HAYW / 2 - 0.18, c + HAYW / 2 + 0.18, y0 - 0.14, y0, 0.16);
  if (hay[2] === 1) {
    const s = c + right(e) * (HAYW / 2 + 0.55), y = y1 - 0.75, n = k.lod ? 8 : 14;
    m.paint(WHITE); disc(m, e, s, y, 0.52, 0.05, n);
    m.paint(IRON); disc(m, e, s, y, 0.42, 0.08, n);
    if (k.lod === 0) { m.paint({ s: 0, c: 0x8d8c88 }); for (const d of [-0.2, -0.07, 0.07, 0.2]) quad(m, e, s - 0.34, s + 0.34, y + d - 0.02, y + d + 0.02, 0.1); }
  }
}

function eave(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, y = k.detail.roof.eave, out = 0.38, ext = 0.3;
  if (k.lod === 2) return;
  const P = (s: number, h: number, o: number) => at(e, s, y + h, o);
  m.paint(k.detail.style.roof).faceTo([P(-ext, 0.3, -0.2), P(e.len + ext, 0.3, -0.2), P(e.len + ext, -0.05, out), P(-ext, -0.05, out)], e.nx, 1, e.nz);
  m.paint(WHITE).wall(e, -ext, e.len + ext, y - 0.2, y - 0.05, 0, 0, out);
  m.paint({ s: 0, c: shade(WHITE.c, 0.85) }).faceTo([P(-ext, -0.2, 0), P(e.len + ext, -0.2, 0), P(e.len + ext, -0.2, out), P(-ext, -0.2, out)], 0, -1, 0);
  m.paint(WHITE);
  if (k.lod === 0) for (const [s, d] of [[-ext, -1], [e.len + ext, 1]]) m.faceTo([P(s, -0.2, 0), P(s, -0.2, out), P(s, -0.05, out), P(s, 0.3, 0)], e.tx * d, 0, e.tz * d);
  for (const r of w.runs) if (r.hide < y - 0.5) bar(k, e, r.s0, r.s1, y - 0.42, y - 0.2, 0.05);
}

function slides(k: MassSite, w: Wall) {
  const e = w.e, base = k.model.base;
  for (const d of SLIDE) if (facing(e, d)) {
    const c = along(e, d[2], d[3]);
    if (c < 0 || c > e.len) continue;
    if (d[4] < 0) {
      const hw = -d[4] / 2, y0 = base + 0.1, y1 = base + 2.55, r = right(e);
      k.m.paint(OPEN); slab(k, e, c - hw, c + hw, y0, y1, 0.04);
      if (k.lod < 2) {
        k.m.paint(WHITE);
        for (const q of [c - hw - 0.07, c + hw + 0.07]) bar(k, e, q - 0.08, q + 0.08, y0, y1 + 0.14, 0.09);
        bar(k, e, c - hw, c + hw, y1, y1 + 0.14, 0.09);
        const l = c + r * (hw + 0.1), l0 = Math.min(l, l + r * 0.75), l1 = l0 + 0.75;
        k.m.paint(LEAF); k.lod ? quad(k.m, e, l0, l1, y0 + 0.05, y1, 0.12) : k.m.ebox(e, l0, l1, y0 + 0.05, y1, 0.1, 0.14);
        k.m.paint(WHITE);
        for (const q of [l0 + 0.07, l1 - 0.07]) quad(k.m, e, q - 0.07, q + 0.07, y0 + 0.05, y1, 0.155);
        for (const y of [y0 + 0.12, (y0 + y1) / 2, y1 - 0.07]) quad(k.m, e, l0, l1, y - 0.07, y + 0.07, 0.155);
      }
      track(k, e, c, -d[4], base + 2.74, 0.8);
      continue;
    }
    leaves(k, e, c, d[4], base + 0.1, base + 2.55, 2);
    track(k, e, c, d[4], base + 2.72, d[4] * 0.45);
  }
  for (const d of D.doorsOn(k, w)) {
    const top = D.entrance(k, d, { kind: 'casing', head: 'none', width: 0.16, d: 0.1, color: WHITE }) ?? d.ground + d.rise + d.h + 0.16;
    track(k, e, d.s, d.w, Math.min(top + 0.02, k.detail.roof.eave - Math.max(DROP, 0.3) - 0.27), d.w * 0.4);
  }
}

type XZ2 = [number, number];
const DIRT = 0x77695b, MUD = 0x574a3f, TURF = 0x6f6d50, CONC = 0xa29d93;
const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const F = (u: number, v: number): XZ2 => [606.66 + 0.6843 * u + 0.7292 * v, 2039.44 - 0.7292 * u + 0.6843 * v];
const dist = (a: XZ2, b: XZ2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const lerp2 = (a: XZ2, b: XZ2, t: number): XZ2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function patch(k: MassSite, a: XZ2, b: XZ2, c: XZ2, d: XZ2, tone: (x: number, z: number) => number, fade = 0, surf: number = SURF.gravel, lift = 0.1) {
  const m = k.m, step = [3.2, 30, 80][k.lod], s0 = m.nv;
  const nx = Math.max(1, Math.round(Math.max(dist(a, b), dist(d, c)) / step)), nz = Math.max(1, Math.round(Math.max(dist(a, d), dist(b, c)) / step));
  const mid = lerp2(a, c, 0.5);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    let [x, z] = lerp2(lerp2(a, b, i / nx), lerp2(d, c, i / nx), j / nz), h = lift;
    if (k.lod < 2 && ((fade & 1 && j === 0) || (fade & 2 && i === nx) || (fade & 4 && j === nz) || (fade & 8 && i === 0))) {
      const w = noise(x * 0.4, z * 0.4) * 1.5, l = Math.hypot(mid[0] - x, mid[1] - z) || 1;
      x += ((mid[0] - x) / l) * w; z += ((mid[1] - z) / l) * w; h = 0;
    }
    m.paint({ s: surf, c: tone(x, z) });
    m.v(x, k.groundY(x, z) + h, z, 0, 1, 0, x, z);
  }
  const cw = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) > 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const p = s0 + j * (nx + 1) + i, q = p + nx + 1;
    if (cw) m.q(p, q, q + 1, p + 1); else m.q(p, p + 1, q + 1, q);
  }
}

const dirt = (x: number, z: number) => shade(mixc(DIRT, MUD, clamp((noise(x / 7, z / 7) - 0.35) * 1.7)), 0.92 + noise(x / 3 + 5, z / 3) * 0.16);
const worn = (x: number, z: number) => mixc(dirt(x, z), TURF, clamp((noise(x / 5 + 9, z / 5) - 0.45) * 2) * 0.7);
const conc = (x: number, z: number) => mixc(shade(CONC, 0.93 + noise(x / 3, z / 3) * 0.12), DIRT, clamp((noise(x / 4 + 2, z / 4) - 0.55) * 2) * 0.5);

function yard(k: MassSite) {
  const slab = (a: XZ2, b: XZ2, c: XZ2, d: XZ2) => patch(k, a, b, c, d, conc, 0, SURF.concrete, 0.14);
  slab(F(-0.5, -0.2), F(26, -0.2), F(26, 2.6), F(-0.5, 2.6));
  slab(F(-0.5, 2.6), F(9.5, 2.6), F(10.5, 11), F(-0.5, 11));
  slab(F(3, 11), F(10.5, 11), [634.4, 2039.5], [634.4, 2045]);
  patch(k, [580.5, 2017.5], F(10, -11.3), F(0.2, -11.3), [580.5, 2031.6], dirt);
  patch(k, [580.5, 2031.6], F(0.2, -11.3), F(0.2, 0), [580.5, 2040], dirt);
  patch(k, [580.5, 2040], F(0.2, 0), F(0, 10.8), [580.5, 2050], dirt);
  patch(k, [580.5, 2050], F(0, 10.8), [612, 2058.5], [580.5, 2058.5], dirt);
  patch(k, F(0, 10.8), F(3.2, 10.8), [616, 2058.5], [612, 2058.5], dirt);
  patch(k, F(3.2, 10.8), [634.4, 2044.8], [624, 2058.5], [616, 2058.5], dirt, 2);
  if (!k.lod) patch(k, F(21, 2.6), F(33, -0.2), [636.8, 2017], [636.8, 2032], worn, 8);
  if (k.lod) return;
  k.m.paint({ s: 0, c: 0x6f6a62 });
  const crack = (pts: XZ2[]) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [p, q] = [pts[i], pts[i + 1]], l = dist(p, q), nx = (-(q[1] - p[1]) / l) * 0.025, nz = ((q[0] - p[0]) / l) * 0.025;
      const G = (r: XZ2, s: number): P3 => [r[0] + nx * s, k.groundY(r[0], r[1]) + 0.165, r[1] + nz * s];
      k.m.faceTo([G(p, -1), G(q, -1), G(q, 1), G(p, 1)], 0, 1, 0);
    }
  };
  crack([F(0, 4), F(2.5, 5.2), F(4, 4.8), F(6.5, 7), F(9.8, 7.6)]);
  crack([F(4, 4.8), F(4.6, 7.5), F(3.6, 9), F(4.4, 10.8)]);
  crack([F(6.5, 7), F(7, 4.5), F(8.4, 2.8)]);
  crack([F(4.6, 7.5), F(2, 8.6), F(-0.3, 8.2)]);
  crack([F(6.5, 7), F(8, 9.5), F(7.6, 11)]);
  for (const u of [5, 11, 17, 23]) crack([F(u, 0), F(u, 2.6)]);
}

function fences(k: MassSite) {
  const m = k.m, H = 1.35;
  const runs: [XZ2, XZ2][] = [
    [[580.5, 2017.5], F(10, -11.5)],
    [[580.5, 2017.5], [580.5, 2058.5]],
    [[580.5, 2058.5], [606, 2058.5]],
    [[611, 2058.5], [624, 2058.5]],
    [F(21, 0.1), [636.8, 2032]],
  ];
  for (const [a, b] of runs) {
    const L = dist(a, b), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, segs = Math.ceil(L / 8);
    const G = (t: number, h: number): P3 => { const [x, z] = lerp2(a, b, t); return [x, k.groundY(x, z) + h, z]; };
    if (k.col) {
      for (let i = 0; i < segs; i++) {
        const p = G(i / segs, 0), q = G((i + 1) / segs, 0), lo = Math.min(p[1], q[1]) - 0.5;
        m.box((p[0] + q[0]) / 2, lo, (p[2] + q[2]) / 2, L / segs, Math.max(p[1], q[1]) + H - lo, 0.12, ux, uz);
      }
      continue;
    }
    if (k.lod === 2) continue;
    const n = Math.max(1, Math.round(L / (k.lod ? 14 : 3.5)));
    m.paint({ s: 0, c: 0x5c5044 });
    for (let i = 0; i <= n; i++) {
      const [x, y, z] = G(i / n, 0);
      if (!k.lod) { m.box(x, y - 0.3, z, 0.13, H + 0.4, 0.13, ux, uz, 3); continue; }
      const q: P3[] = [[x - 0.08, y - 0.2, z - 0.08], [x + 0.08, y - 0.2, z + 0.08], [x + 0.08, y + H, z + 0.08], [x - 0.08, y + H, z - 0.08]];
      m.faceTo(q, 1, 0, -1); m.faceTo(q, -1, 0, 1);
    }
    m.paint({ s: 0, c: 0x6e685f });
    const t = k.lod ? 0.05 : 0.02, r = k.lod ? 1 : segs;
    for (const h of k.lod ? [1.2] : [0.45, 0.88, 1.3]) for (let i = 0; i < r; i++) {
      const q = [G(i / r, h - t), G((i + 1) / r, h - t), G((i + 1) / r, h + t), G(i / r, h + t)];
      m.faceTo(q, -uz, 0, ux); m.faceTo(q, uz, 0, -ux);
    }
  }
  const [x, z] = F(7.5, 13.5), y = k.groundY(x, z);
  if (!k.lod || k.col) m.paint({ s: SURF.concrete, c: 0xa39d92 }).box(x, y - 0.4, z, 3.6, 1.0, 0.8);
}

export default {
  id: 'osm:way/1104445083',
  style(st) { st.roof = { s: SURF.seam, c: ROOF }; },
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', trim: true, noSign: true }); },
  draw(k) {
    D.budget(k, [2600, 500, 200]);
    const walls = D.outerWalls(k, { min: 1.5 });
    if (k.mass.part === 0) {
      const r = k.detail.roof.ridges[0];
      if (!r) return;
      const [A, B] = r[0][2] < r[1][2] ? r : [r[1], r[0]];
      const L = Math.hypot(B[0] - A[0], B[2] - A[2]), ux = (B[0] - A[0]) / L, uz = (B[2] - A[2]) / L;
      const X = (t: number) => A[0] + (B[0] - A[0]) * t, Z = (t: number) => A[2] + (B[2] - A[2]) * t;
      for (const t of VENTS) vent(k, X(t), A[1], Z(t));
      if (k.lod < 2) {
        const P = (t: number, o: number, h: number): P3 => [X(t) - uz * o, A[1] + h, Z(t) + ux * o];
        k.m.paint({ s: 0, c: shade(ROOF, 1.12) });
        for (const d of [-1, 1]) k.m.faceTo([P(0, 0, 0.06), P(1, 0, 0.06), P(1, d * 0.3, -0.12), P(0, d * 0.3, -0.12)], 0, 1, 0);
      }
      for (const w of k.detail.walls) {
        const e = w.e;
        if (Math.abs(e.nx * ux + e.nz * uz) > 0.8) gableEnd(k, w);
        else {
          eave(k, w);
          const hw = Math.abs((A[0] - e.a[0]) * e.nx + (A[2] - e.a[1]) * e.nz);
          for (const t of DORMERS) dormer(k, e, along(e, X(t), Z(t)), hw * 0.4 - 1.15);
        }
      }
    } else D.eaves(k, walls, { frieze: 0.16, color: WHITE });
    if (k.mass.part === 0) { yard(k); fences(k); }
    for (const w of walls) slides(k, w);
    const wins = D.windows(k, walls);
    D.sill(k, wins, { kind: 'stone', h: 0.14, d: 0.12, ext: 0.1, color: STONE });
    D.head(k, wins, { kind: 'soldier', h: 0.22, d: 0.04, ext: 0.06, color: { s: k.detail.style.wall.s, c: shade(k.detail.style.wall.c, 0.78) } });
    if (k.lod === 0) D.casing(k, wins, { width: 0.09, d: 0.05, color: WHITE });
  },
  collide(k) { if (k.mass.part === 0) fences(k); },
} satisfies Site;
