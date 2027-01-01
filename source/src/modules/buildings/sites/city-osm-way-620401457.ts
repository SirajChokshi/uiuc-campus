
import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const pl = (c: number): Surf => ({ s: SURF.plain, c });
const WHITE = pl(0xf6f5f1);
const RED = pl(0xa32e2a);
const WOOD = pl(0xc2b08c);
const TAUPE = pl(0x9a9184);
const SOFFIT = pl(0xb3a78f);
const FASCIA = pl(0xd6cfc0);
const STONE: Surf = { s: SURF.concrete, c: 0xc4bdae };
const WALK: Surf = { s: SURF.concrete, c: 0xaeaaa1 };
const PINK = pl(0xc8237f);
const PIER = 0.6, RECESS = 1.8, DEEP = 1.5, HEAD = 2.45, FLOOR = 3.0, PROUD = 0.3;
const HALF = 1.45, RET = 0.4, OUT = 1.35, FOOT = 3.2, EAVE = 9.5;

const q = (b: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => b.wall(e, s0, s1, y0, y1, s0, y0, o);

function glass(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, cols = 1, rows = 1, tint = 0x6a8296) {
  const src = k.detail.style.win;
  const w = Math.round((s1 - s0) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20;
  const id = k.kit.id(`sp457|${w}|${h}|${cols}|${rows}|${tint}`, { ...src, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.04, cols, rows, trim: WHITE.c, trimBits: 0, frame: WHITE.c, frameW: 0.04, seed: 5, lit: src.lit || 0.6, band: 0, glass: tint, group: 1, shutter: 0, accent: 0, lift: 0.3, uneven: 0 });
  k.m.paint(WHITE, id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

function bar(b: MeshBuf, e: Edge, a: [number, number], z: [number, number], y0: number, y1: number, t: number) {
  const ds = z[0] - a[0], dO = z[1] - a[1], L = Math.hypot(ds, dO) || 1, u = (ds / L) * t / 2, v = (dO / L) * t / 2;
  const p = [at(e, a[0] - u, y0, a[1] - v), at(e, a[0] + u, y0, a[1] + v), at(e, a[0] + u, y1, a[1] + v), at(e, a[0] - u, y1, a[1] - v)];
  const nx = -e.tx * dO + e.nx * ds, nz = -e.tz * dO + e.nz * ds;
  b.faceTo(p, nx, 0, nz); b.faceTo(p, -nx, 0, -nz);
}

function outline(d: number): [number, number][] {
  const run = OUT - RET, L = Math.hypot(HALF, run), h = HALF + d, o = OUT + (d * L) / HALF;
  const r = o - (h * run) / HALF;
  return [[-h, 0], [-h, r], [0, o], [h, r], [h, 0]];
}

function bay(k: MassSite, e: Edge) {
  const b = k.m, y = k.model.base, c = e.len / 2, lod = k.lod;
  const y0 = y + FOOT, y1 = y + EAVE;
  const pts = outline(0).map(([s, o]) => pt2(e, c + s, o));
  const all = pts.slice(1).map((p, i) => edgeAB(pts[i], p)), faces = [all[1], all[2]];
  b.paint(TAUPE);
  for (const f of [all[0], all[3]]) q(b, f, 0, f.len, y0, y1, 0);
  const rows: [number, number][] = [[y0 + 0.06, y0 + 2.1], [y0 + 2.2, y0 + 4.1], [y0 + 4.2, y1 - 0.28]];
  for (const f of faces) {
    const L = f.len, m = 0.1;
    b.paint(TAUPE); q(b, f, 0, L, y0, y1, 0);
    rows.forEach(([a, z], i) => {
      glass(k, f, m, L - m, a, z, 0.015, i === 0 ? 2 : 1);
      if (lod === 2) return;
      b.paint(WHITE);
      const t = 0.07, o = 0.05;
      const fr = (s0: number, s1: number, v0: number, v1: number) => (lod ? q(b, f, s0, s1, v0, v1, o) : b.relief(f, s0, s1, v0, v1, o, true));
      fr(m - 0.02, L - m + 0.02, a - 0.02, a + t); fr(m - 0.02, L - m + 0.02, z - t, z + 0.02);
      fr(m - 0.02, m + t, a + t, z - t); fr(L - m - t, L - m + 0.02, a + t, z - t);
      if (i === 0 && !lod) fr(L / 2 - 0.035, L / 2 + 0.035, a + t, z - t);
    });
  }
  const ring = (d: number, v: number): P3[] => outline(d).map(([s, o]) => at(e, c + s, v, o));
  const slab = (d: number, lo: number, hi: number, top: boolean) => {
    const l = ring(d, lo), h = ring(d, hi);
    b.paint(SOFFIT).faceTo(l, 0, -1, 0);
    b.paint(TAUPE);
    if (top) b.faceTo(h, 0, 1, 0);
    all.forEach((f, i) => b.faceTo([l[i], l[i + 1], h[i + 1], h[i]], f.nx, 0, f.nz));
  };
  slab(0.16, y0 - 0.16, y0 + 0.02, true);

  const ov = 0.3, ev = y1 + 0.1, rise = 1.35, back = -4.2;
  slab(ov, ev - 0.14, ev, false);
  const [, r1, r2, r3] = ring(ov, ev), hw = HALF + ov;
  const apex = at(e, c, ev + rise, -0.1), ridge = at(e, c, ev + rise, back);
  const b0 = at(e, c - hw, ev, back), b4 = at(e, c + hw, ev, back);
  b.paint(k.detail.style.roof);
  b.faceTo([r1, r2, apex], faces[0].nx, 1.3, faces[0].nz);
  b.faceTo([r2, r3, apex], faces[1].nx, 1.3, faces[1].nz);
  b.faceTo([r1, apex, ridge, b0], -e.tx, 1.3, -e.tz);
  b.faceTo([r3, b4, ridge, apex], e.tx, 1.3, e.tz);
  b.paint(TAUPE);
  for (const s of [-1, 1]) {
    const x = c + s * HALF;
    b.faceTo([at(e, x, y + 8.6, 0), at(e, x, y + 8.6, back), at(e, x, ev, back), at(e, x, ev, 0)], e.tx * s, 0, e.tz * s);
    b.faceTo([at(e, x, y + 8.6, 0.01), at(e, c, y + 8.6, 0.01), at(e, c, ev, 0.01), at(e, x, ev, 0.01)], e.nx, 0, e.nz);
  }
  b.paint(SOFFIT).faceTo([at(e, c - hw, ev - 0.14, 0), at(e, c + hw, ev - 0.14, 0), at(e, c + hw, ev - 0.14, back), at(e, c - hw, ev - 0.14, back)], 0, -1, 0);
  if (lod === 2) return;

  const path = outline(0.12).map(([s, o]): [number, number] => [c + s, Math.max(o, 0.03)]);
  const ry = y0 + 0.02, top = ry + 1.0;
  b.paint(RED);
  for (let i = 0; i < 4; i++) {
    const [s0, o0] = path[i], [s1, o1] = path[i + 1];
    const P = (t: number): [number, number] => [s0 + (s1 - s0) * t, o0 + (o1 - o0) * t];
    const V = (t: number, v: number) => { const [s, o] = P(t); return at(e, s, v, o); };
    const L = Math.hypot(s1 - s0, o1 - o0);
    if (lod) {
      for (const v of [top, top - 0.18, ry + 0.1]) { const p = [V(0, v - 0.05), V(1, v - 0.05), V(1, v), V(0, v)]; b.faceTo(p, e.nx, 0, e.nz); b.faceTo(p, -e.nx, 0, -e.nz); }
      const nb = Math.max(1, Math.round(L / 0.33));
      for (let j = 0; j < nb; j++) bar(b, e, P(j / nb), P(1), ry + 0.1, top, 0.05);
      continue;
    }
    b.beam(V(0, top), V(1, top), 0.06);
    b.beam(V(0, top - 0.18), V(1, top - 0.18), 0.04);
    b.beam(V(0, ry + 0.1), V(1, ry + 0.1), 0.045);
    const n = Math.round(L / 0.13);
    for (let j = 1; j < n; j++) bar(b, e, P(j / n), P(1), ry, top, 0.028);
    const m = Math.max(1, Math.round(L / 0.26));
    for (let j = 0; j < m; j++) {
      const t0 = j / m, t1 = (j + 1) / m, w = 0.013 / L;
      for (const [u, v] of [[t0, t1], [t1, t0]]) {
        const p = [V(u - w, top - 0.18), V(u + w, top - 0.18), V(v + w, top), V(v - w, top)];
        b.faceTo(p, e.nx, 0, e.nz); b.faceTo(p, -e.nx, 0, -e.nz);
      }
    }
    for (const t of i === 3 ? [0, 1] : [0]) { const [x, , z] = V(t, 0); b.box(x, ry, z, 0.05, 1.0, 0.05, e.tx, e.tz, 3); }
  }
}

function soldiers(k: MassSite, e: Edge, brick: Surf, s0: number, s1: number, y0: number, y1: number, o = 0) {
  const b = k.m;
  b.paint({ s: brick.s, c: shade(brick.c, 0.8) }); q(b, e, s0, s1, y0, y1, o + 0.012);
  if (!k.close) return;
  const n = Math.max(1, Math.round((s1 - s0) / 0.1)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) {
    b.paint({ s: brick.s, c: shade(brick.c, [1.0, 1.12, 0.94, 1.05][(i * 7 + i * i) % 4]) });
    q(b, e, s0 + i * w + 0.012, s0 + (i + 1) * w - 0.012, y0 + 0.01, y1 - 0.01, o + 0.02);
  }
}

function entry(k: MassSite, e: Edge, corner: number, dir: number, brick: Surf) {
  const b = k.m, y = k.model.base, lod = k.lod;
  const S = (d: number) => corner + d * dir;
  const span = (d0: number, d1: number): [number, number] => (dir > 0 ? [S(d0), S(d1)] : [S(d1), S(d0)]);
  const inner = PIER + RECESS, cap = y + FLOOR + 0.08;
  b.paint(brick).ebox(e, ...span(-0.05, PIER), y - 0.5, cap, -0.7, PROUD, 1);
  if (lod === 2) return;
  b.paint(STONE).ebox(e, ...span(-0.11, PIER + 0.06), cap, cap + 0.1, -0.76, PROUD + 0.06);
  const dark: Surf = { s: brick.s, c: shade(brick.c, 0.9) };
  b.paint(dark).ebox(e, ...span(-0.1, PIER + 0.05), y + 2.3, y + 2.62, -0.75, PROUD + 0.05);
  if (!lod) {
    b.paint(brick).ebox(e, ...span(-0.08, PIER + 0.03), y + 2.22, y + 2.3, -0.73, PROUD + 0.03);
    soldiers(k, e, brick, ...span(-0.1, PIER + 0.05), y + 2.33, y + 2.59, PROUD + 0.05);
    b.paint(dark).relief(e, ...span(inner, inner + 0.32), y - 0.4, y + HEAD, 0.08);
  }
  const [h0, h1] = span(PIER, inner + 0.32), hy = y + HEAD + 0.04, hd = 0.75, rise = 0.55, th = 0.08;
  const roof = k.detail.style.roof;
  b.paint(roof).faceTo([at(e, h0, hy + rise, 0), at(e, h1, hy + rise, 0), at(e, h1, hy, hd), at(e, h0, hy, hd)], e.nx, 1.25, e.nz);
  if (!lod) {
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, V = (s: number, t: number, up: number) => at(e, s, hy + rise * t + up, hd * (1 - t));
      b.paint(pl(shade(roof.c, i % 2 ? 0.62 : 0.7))).faceTo([V(h0, t0, 0.012), V(h1, t0, 0.012), V(h1, t0 + 0.25 / n, 0.012), V(h0, t0 + 0.25 / n, 0.012)], e.nx, 1.25, e.nz);
      if (k.close && t1 <= 1) for (let s = h0 + 0.15 + (i % 2) * 0.17; s < h1 - 0.05; s += 0.34)
        b.faceTo([V(s, t0, 0.014), V(s + 0.02, t0, 0.014), V(s + 0.02, t1, 0.014), V(s, t1, 0.014)], e.nx, 1.25, e.nz);
    }
  }
  b.paint(FASCIA).ebox(e, h0, h1, hy - th, hy + 0.01, hd - 0.04, hd + 0.02);
  b.paint(SOFFIT).faceTo([at(e, h0, hy - th, -0.02), at(e, h1, hy - th, -0.02), at(e, h1, hy - th, hd), at(e, h0, hy - th, hd)], 0, -1, 0);
  const end = dir > 0 ? h1 : h0;
  b.paint(FASCIA).faceTo([at(e, end, hy - th, 0), at(e, end, hy + rise, 0), at(e, end, hy, hd), at(e, end, hy - th, hd)], e.tx * dir, 0, e.tz * dir);
  const bs = S(inner + 0.16), by = hy - th, len = 0.95, reach = hd - 0.14;
  b.paint(WOOD);
  if (lod) { b.beam(at(e, bs, by - len, 0.1), at(e, bs, by, reach), 0.12); return; }
  b.ebox(e, bs - 0.06, bs + 0.06, by - 0.08, by, 0.06, reach + 0.06);
  const N = 7, curve = (t: number, off: number): [number, number] => {
    const u = 1 - t, o = u * u * 0.06 + 2 * u * t * 0.22 + t * t * reach, v = u * u * (by - len) + 2 * u * t * (by - 0.4) + t * t * (by - 0.04);
    return [o + off * (0.5 + 0.5 * u), v - off * (0.5 + 0.5 * t)];
  };
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, w = 0.065;
    const A0 = curve(t0, 0), A1 = curve(t1, 0), B0 = curve(t0, 0.15), B1 = curve(t1, 0.15);
    for (const s of [-w, w]) b.faceTo([A0, A1, B1, B0].map(([o, v]) => at(e, bs + s, v, o)), e.tx * s, 0, e.tz * s);
    b.faceTo([at(e, bs - w, B0[1], B0[0]), at(e, bs + w, B0[1], B0[0]), at(e, bs + w, B1[1], B1[0]), at(e, bs - w, B1[1], B1[0])], e.nx, -1, e.nz);
    b.faceTo([at(e, bs - w, A0[1], A0[0]), at(e, bs + w, A0[1], A0[0]), at(e, bs + w, A1[1], A1[0]), at(e, bs - w, A1[1], A1[0])], -e.nx, 1, -e.nz);
  }
  soldiers(k, e, brick, ...span(PIER, inner), y + HEAD - 0.24, y + HEAD, -DEEP);
}

function leasing(k: MassSite, e: Edge, s: number, y: number) {
  const b = k.m, W = 2.2, H = 1.15, s0 = s - W / 2, s1 = s + W / 2, o = 0.08, bg = 0xf4f4f2;
  b.paint(pl(0x2a2a2c)).relief(e, s0 - 0.04, s1 + 0.04, y - 0.04, y + H + 0.04, o - 0.01);
  b.paint(pl(bg)); q(b, e, s0, s1, y, y + H, o);
  b.paint(PINK); q(b, e, s0, s1, y, y + 0.24, o + 0.005);
  const sign = (text: string, cs: number, cy: number, w: number, h: number, fg: number, back: number) =>
    k.signs.push({ text, p: at(e, cs, cy, o + 0.015), nx: e.nx, nz: e.nz, w, h, fg, bg: back, serif: false, lit: false });
  sign('smile', s0 + 0.72, y + 0.82, 1.25, 0.5, 0x3f78b5, bg);
  sign('401 W. Springfield', s0 + 0.75, y + 0.4, 1.35, 0.2, 0x55585c, bg);
  if (k.lod) return;
  sign('smilestudentliving.com', s, y + 0.12, 1.9, 0.16, 0xffffff, PINK.c);
  const F = (u: number, v: number) => at(e, s0 + 1.5 + u, y + 0.24 + v, o + 0.008);
  const poly = (pts: [number, number][]) => b.faceTo(pts.map(([u, v]) => F(u, v)), e.nx, 0, e.nz);
  const stroke = (a: [number, number], z: [number, number], t: number) => {
    const du = z[0] - a[0], dv = z[1] - a[1], L = Math.hypot(du, dv), nu = (-dv / L) * t / 2, nv = (du / L) * t / 2;
    poly([[a[0] - nu, a[1] - nv], [z[0] - nu, z[1] - nv], [z[0] + nu, z[1] + nv], [a[0] + nu, a[1] + nv]]);
  };
  b.paint(PINK);
  poly([[0.12, 0.4], [0.2, 0.5], [0.34, 0.53], [0.48, 0.46], [0.6, 0.32], [0.36, 0.3], [0.22, 0.32]]);
  stroke([0.16, 0.42], [0.08, 0.52], 0.07); stroke([0.08, 0.5], [0.1, 0.6], 0.06); stroke([0.1, 0.59], [0.2, 0.7], 0.06); stroke([0.2, 0.69], [0.2, 0.78], 0.06);
  poly([[0.1, 0.76], [0.13, 0.83], [0.2, 0.84], [0.24, 0.78], [0.2, 0.73]]);
  stroke([0.12, 0.78], [0.07, 0.71], 0.05);
  stroke([0.32, 0.32], [0.32, 0.0], 0.025); stroke([0.37, 0.32], [0.37, 0.16], 0.025); stroke([0.37, 0.16], [0.26, 0.13], 0.025);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const w = k.detail.walls.find((v) => v.side === 'N');
  if (!w) return;
  const e = w.e, b = k.m, y = k.model.base, L = e.len, c = L / 2;
  const brick = w.style.ground?.wall ?? { s: SURF.brick, c: 0x8a4a3c };
  bay(k, e);
  entry(k, e, 0, 1, brick);
  entry(k, e, L, -1, brick);
  const w0 = y + 0.4, w1 = y + 2.3, xs = [c - 1.15, c - 0.48, c + 0.48, c + 1.15];
  glass(k, e, xs[0], xs[1], w0, w1, 0.015, 2, 5);
  glass(k, e, xs[1], xs[2], w0, w1, 0.015, 3, 5);
  glass(k, e, xs[2], xs[3], w0, w1, 0.015, 2, 5);
  if (k.lod === 2) return;
  leasing(k, e, 2.3, y + 4.25);
  b.paint(STONE).relief(e, c - 0.36, c + 0.36, y + 2.42, y + 2.74, 0.03, true);
  k.signs.push({ text: '401', p: at(e, c, y + 2.58, 0.045), nx: e.nx, nz: e.nz, w: 0.66, h: 0.3, fg: 0x2a2a2a, bg: 0xc4bdae, serif: true, lit: false });
  const reach = 2.0;
  const W = (s: number, o: number, up = 0.06): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + up, z]; };
  b.paint(WALK);
  for (const a0 of [PIER, L - PIER - RECESS]) {
    const a1 = a0 + RECESS;
    b.faceTo([W(a0, 0), W(a1, 0), W(a1, reach), W(a0, reach)], 0, 1, 0);
    if (!k.lod) for (const [s, d] of [[a0, -1], [a1, 1]]) b.faceTo([W(s, 0), W(s, reach), W(s, reach, -0.2), W(s, 0, -0.2)], e.tx * d, 0, e.tz * d);
  }
  if (k.lod) return;
  const j0 = PIER + RECESS + 0.32, j1 = L - j0;
  soldiers(k, e, brick, j0, c - 0.36, y + 2.45, y + 2.7);
  soldiers(k, e, brick, c + 0.36, j1, y + 2.45, y + 2.7);
  soldiers(k, e, brick, j0, j1, y - 0.05, y + 0.25);
  b.paint(STONE).relief(e, xs[0] - 0.08, xs[3] + 0.08, w0 - 0.08, w0, 0.08);
  b.paint(WHITE);
  for (const s of xs) b.relief(e, s - 0.05, s + 0.05, w0, w1, 0.06, true);
  for (const v of [w0, w1]) b.relief(e, xs[0] - 0.05, xs[3] + 0.05, v - 0.05, v + 0.05, 0.065, true);
  b.paint(pl(0xcfc6b4));
  for (const s of [0.25, L - 0.25]) b.relief(e, s - 0.04, s + 0.04, y + FLOOR + 0.18, y + 8.9, 0.09);
  const side = k.detail.walls.find((v) => v.side === 'E');
  if (!side) return;
  const f = side.e;
  for (let i = 0; i < 4; i++) {
    const m = f.len - (2.8 + i * 4.3);
    b.paint(TAUPE).ebox(f, m - 1.33, m + 1.33, y + FLOOR - 0.02, y + FLOOR + 0.18, 0, 0.63);
  }
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  const w = k.detail.walls.find((v) => v.side === 'N');
  if (!w) return;
  const e = w.e, y = k.model.base;
  k.m.ebox(e, -0.05, PIER, y - 0.5, y + FLOOR, 0, PROUD);
  k.m.ebox(e, e.len - PIER, e.len + 0.05, y - 0.5, y + FLOOR, 0, PROUD);
}

export default {
  id: 'osm:way/620401457',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all' });
    const d = model.detail?.[0], w = d?.walls.find((v) => v.side === 'N');
    if (!d || !w) return;
    const e = w.e, c = e.len / 2, s0 = c - HALF + 0.02, s1 = c + HALF - 0.02;
    const T = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, O = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
    const mix = (u: P3, v: P3, t: number): P3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
    const eaves = d.roof.eaves.flatMap((v) => {
      const p = v.q, a = T(p[0]), z = T(p[1]);
      if (Math.abs(O(p[0])) > 0.3 || Math.abs(O(p[1])) > 0.3 || Math.max(a, z) <= s0 || Math.min(a, z) >= s1) return [v];
      const piece = (t0: number, t1: number) => ({ ...v, q: [mix(p[0], p[1], t0), mix(p[0], p[1], t1), mix(p[3], p[2], t1), mix(p[3], p[2], t0)] });
      const [t0, t1] = [(s0 - a) / (z - a), (s1 - a) / (z - a)].sort((m, n) => m - n);
      return [...(t0 > 0.005 ? [piece(0, t0)] : []), ...(t1 < 0.995 ? [piece(t1, 1)] : [])];
    });
    d.roof = { ...d.roof, eaves };
  },
  draw,
  collide,
} satisfies Site;
