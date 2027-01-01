
import { MODE, SURF, at, mixc, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const pl = (c: number): Surf => ({ s: SURF.plain, c });
const MOULD = pl(0xf5f0e6);
const JOINT = pl(0xd2c9b8);
const FIELD = pl(0xd9d1c1);
const LEAF = pl(0xf8f3e9);
const LIME = pl(0xc4b8a2);
const BRICK: Surf = { s: SURF.brick, c: 0x7e4638 };
const DARKB: Surf = { s: SURF.brick, c: 0x6a3a32 };
const CAP = pl(0xc9c9c5);
const IRON = pl(0x3e3632);
const SKY: Surf = { s: SURF.glass, c: 0x9fb6b4 };
const GREY = 0xaaa9a6, GRIME = 0x5f5d5a;
const PAIRS = [4.25, 7.25, 10.25], SINGLES = [1.35, 13.15], OFF = 0.63, PW = 1.16, SW = 0.31;
const EAVE = 17.4, RISE = 0.7, RUN = 4.8, LOW = 18.1, HIGH = 19.1, HALF = 5.3, T = 0.6;
const SHOP = 3.82, DECK = 4.2;

const hash = (i: number, j = 0) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (x: number, seed: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i, seed) * (1 - u) + hash(i + 1, seed) * u; };
const ring = (e: Edge, c: number, y: number, r: number, o: number, n: number, ry = r, ph = 0): P3[] =>
  Array.from({ length: n }, (_, i) => at(e, c + Math.cos((i / n) * 6.2832 + ph) * r, y + Math.sin((i / n) * 6.2832 + ph) * ry, o));
const facing = (k: MassSite, side: string): Wall | undefined => k.detail.walls.find((w) => w.side === side && !w.ring);
const q = (b: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => b.wall(e, s0, s1, y0, y1, s0, y0, o);

function wash(b: MeshBuf, e: Edge, xs: number[], ys: number[], o: number, surf: number, col: (s: number, y: number) => number) {
  const i0 = b.nv, n = xs.length;
  b.paint({ s: surf, c: 0 });
  for (const y of ys) for (const s of xs) { b.col = col(s, y); b.v(e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o, e.nx, 0, e.nz, s, y); }
  for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = i0 + j * n + i; b.q(a, a + 1, a + n + 1, a + n); }
}

function mould(b: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lite: boolean, o = 0) {
  if (lite) { q(b, e, s0, s1, y0, y1, o + d); return; }
  const m = y0 + (y1 - y0) * 0.45, f = o + d;
  b.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, m, f), at(e, s0, m, f)], e.nx, -1, e.nz);
  q(b, e, s0, s1, m, y1, f);
  b.faceTo([at(e, s0, y1, o), at(e, s1, y1, o), at(e, s1, y1, f), at(e, s0, y1, f)], 0, 1, 0);
  for (const [s, k] of [[s0, -1], [s1, 1]]) b.faceTo([at(e, s, y0, o), at(e, s, m, f), at(e, s, y1, f), at(e, s, y1, o)], e.tx * k, 0, e.tz * k);
}

function block(b: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, bev = 0.04) {
  q(b, e, s0 + bev, s1 - bev, y0, y1, d);
  b.faceTo([at(e, s0, y0, 0), at(e, s0 + bev, y0, d), at(e, s0 + bev, y1, d), at(e, s0, y1, 0)], e.nx - e.tx, 0, e.nz - e.tz);
  b.faceTo([at(e, s1, y0, 0), at(e, s1 - bev, y0, d), at(e, s1 - bev, y1, d), at(e, s1, y1, 0)], e.nx + e.tx, 0, e.nz + e.tz);
}

function wreath(b: MeshBuf, e: Edge, c: number, y: number, r: number, o: number, fine: boolean) {
  const ry = r * 1.18, n = fine ? 16 : 10;
  const P = (a: number, k: number, d: number) => at(e, c + Math.cos(a) * r * k, y + Math.sin(a) * ry * k, o + d);
  b.paint(pl(0xb3a892)).faceTo(ring(e, c + 0.02, y - 0.03, r * 1.06, o + 0.008, 10, ry * 1.06), e.nx, 0, e.nz);
  const st = 6.2832 / n;
  for (let i = 0; i < n; i++) {
    const a = i * st, u = Math.cos(a), v = Math.sin(a);
    const root = P(a - st * 0.6, 0.8, 0.03), out = P(a, 1.08, 0.02), tip = P(a + st * 1.1, 0.84, 0.04), inn = P(a + st * 0.2, 0.6, 0.03), mid = P(a + st * 0.2, 0.83, 0.09);
    b.paint(LEAF).faceTo([root, out, tip, mid], e.tx * u + e.nx, v, e.tz * u + e.nz);
    b.paint(pl(0xcfc6b3)).faceTo([root, mid, tip, inn], e.nx - e.tx * u, -v, e.nz - e.tz * u);
  }
  const B = ring(e, c, y, r * 0.64, o + 0.02, 8, ry * 0.66), I = ring(e, c, y, r * 0.4, o + 0.06, 8, ry * 0.42);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, a = ((i + 0.5) / 8) * 6.2832, u = Math.cos(a), v = Math.sin(a);
    b.paint(pl(shade(0xe6dfd1, 0.9 + 0.1 * v))).faceTo([B[i], B[j], I[j], I[i]], e.tx * u + e.nx, v, e.tz * u + e.nz);
  }
  b.paint(pl(0xe9e3d6)).faceTo(I, e.nx, 0, e.nz);
}

function tablet(b: MeshBuf, e: Edge, c: number, y: number, hw: number, hh: number, fine: boolean) {
  const frame = (w: number, h: number, t: number, o: number) => {
    q(b, e, c - w, c + w, y - h, y - h + t, o); q(b, e, c - w, c + w, y + h - t, y + h, o);
    q(b, e, c - w, c - w + t, y - h + t, y + h - t, o); q(b, e, c + w - t, c + w, y - h + t, y + h - t, o);
  };
  b.paint(FIELD); q(b, e, c - hw, c + hw, y - hh, y + hh, 0.03);
  b.paint(MOULD);
  b.relief(e, c - hw - 0.08, c + hw + 0.08, y + hh, y + hh + 0.08, 0.08);
  b.relief(e, c - hw - 0.08, c + hw + 0.08, y - hh - 0.08, y - hh, 0.08);
  b.relief(e, c - hw - 0.08, c - hw, y - hh, y + hh, 0.08, !fine);
  b.relief(e, c + hw, c + hw + 0.08, y - hh, y + hh, 0.08, !fine);
  b.paint(pl(0xb9ae99)); q(b, e, c - hw, c + hw, y + hh - 0.05, y + hh, 0.036);
  if (fine) { b.paint(MOULD); frame(hw - 0.07, hh - 0.07, 0.035, 0.05); }
}

function front(k: MassSite) {
  const w = facing(k, 'N');
  if (!w) return;
  const b = k.m, e = w.e, L = e.len, y = k.model.base, lod = k.lod, lite = lod > 0;
  const wall = w.style.wall, c0 = L / 2 - HALF, c1 = L / 2 + HALF;
  const M = (s0: number, s1: number, a: number, z: number, d: number, o = 0) => mould(b, e, s0, s1, a, z, d, lite, o);
  b.paint(wall);
  if (lod === 2) { q(b, e, 0, L, y + EAVE - 0.05, y + LOW, 0); q(b, e, c0, c1, y + LOW, y + HIGH, 0); return; }
  b.ebox(e, 0, L, y + EAVE - 0.05, y + LOW, -T, 0, 1);
  b.ebox(e, c0, c1, y + LOW, y + HIGH, -T, 0, 1);
  b.paint(MOULD);
  const cope = (s0: number, s1: number, top: number) => {
    M(s0 - 0.1, s1 + 0.1, top - 0.24, top, 0.16);
    if (!lite) { b.ebox(e, s0 - 0.1, s1 + 0.1, top - 0.14, top + 0.02, -T - 0.05, 0.0, 1); M(s0, s1, top - 0.4, top - 0.27, 0.07); }
  };
  cope(c0, c1, y + HIGH);
  cope(0, c0, y + LOW);
  cope(c1, L, y + LOW);

  const wins = D.windows(k, w, { all: true, where: (v) => v.y0 > y + 4.5 });
  const rows: number[] = [];
  for (const v of [...wins].sort((m, n) => m.y0 - n.y0)) if (!rows.length || v.y0 - rows[rows.length - 1] > 0.5) rows.push(v.y0);
  if (!rows.length) return;
  const h = wins[0].height, lo = rows[0], hi = rows[rows.length - 1] + h;
  const mid0 = PAIRS[0] - PW, mid1 = PAIRS[2] + PW;

  b.paint(MOULD);
  M(-0.06, L + 0.06, lo - 0.18, lo, 0.14);
  M(0, L, lo - 0.85, lo - 0.7, 0.1);
  M(mid0 - 0.25, mid1 + 0.25, hi + 0.05, hi + 0.25, 0.2);
  if (!lite) { M(mid0 - 0.35, mid1 + 0.35, hi + 0.25, hi + 0.4, 0.12); M(c0, c1, y + LOW - 0.4, y + LOW - 0.27, 0.06); }

  const J = 0.02;
  const ashlar = (s0: number, s1: number, a: number, z: number, o = 0.012, wear = 0.03, bw = 0.56, bh = 0.34) => {
    const n = Math.max(1, Math.round((z - a) / bh)), st = (z - a) / n;
    for (let i = 0; i < n; i++) {
      const v = a + i * st, row = Math.round((v - y) * 7);
      if (i) { b.paint(JOINT); q(b, e, s0, s1, v, v + J, o); }
      for (let s = s0 - (i % 2 ? bw / 2 : 0); s < s1 - 0.05; s += bw) {
        const p0 = Math.max(s, s0), p1 = Math.min(s + bw, s1), id = Math.round(s * 5);
        if (k.close && s > s0 + 0.08) { b.paint(JOINT); q(b, e, s - J / 2, s + J / 2, v, v + st, o); }
        const clump = noise(s * 0.9 + (v - y) * 0.7, Math.floor((v - y) / 0.7));
        if (hash(id, row) < wear * (0.3 + 2.2 * clump * clump) && p1 - p0 > 0.2) {
          const cut = 0.25 + 0.5 * hash(row, id), tone = mixc(0xdccdb2, 0xcdb48e, hash(id, 9));
          b.paint(pl(tone));
          const m = p0 + (p1 - p0) * (0.55 + 0.4 * hash(id + 3, row));
          b.faceTo([at(e, p0 + 0.02, v + 0.03, o + 0.006), at(e, m, v + 0.03, o + 0.006), at(e, p0 + (m - p0) * (0.5 + cut * 0.6), v + st - 0.03, o + 0.006), at(e, p0 + 0.02, v + st * (0.6 + cut * 0.4), o + 0.006)], e.nx, 0, e.nz);
        }
      }
    }
  };

  if (!lite) {
    const piers: [number, number, number][] = [[0, 0.72, 0.14], [1.98, mid0 - 0.02, 0.16], [PAIRS[0] + PW + 0.02, PAIRS[1] - PW - 0.02, 0.18], [PAIRS[1] + PW + 0.02, PAIRS[2] - PW - 0.02, 0.18], [mid1 + 0.02, L - 1.98, 0.16], [L - 0.72, L, 0.14]];
    for (const [s0, s1, d] of piers) {
      b.paint(wall); block(b, e, s0, s1, lo, hi + 0.05, d, 0.05);
      b.paint(MOULD); M(s0, s1, hi - 0.12, hi + 0.08, 0.05, d);
      ashlar(s0 + 0.05, s1 - 0.05, lo, hi - 0.12, d + 0.012, 0.025, 0.45, 0.36);
      if (k.close && s1 - s0 < 0.8) { b.paint(JOINT); for (const f of [0.35, 0.65]) { const s = s0 + (s1 - s0) * f; q(b, e, s - 0.012, s + 0.012, lo, hi - 0.12, d + 0.02); } }
    }
    for (const c of SINGLES) {
      const s0 = c - 0.63, s1 = c + 0.63;
      ashlar(s0, c - SW - 0.12, lo, hi + 0.05, 0.012, 0.02, 0.4);
      ashlar(c + SW + 0.12, s1, lo, hi + 0.05, 0.012, 0.02, 0.4);
      for (let i = 0; i < rows.length - 1; i++) ashlar(c - SW - 0.12, c + SW + 0.12, rows[i] + h + 0.16, rows[i + 1] - 0.16, 0.012, 0.04, 0.43);
    }
    ashlar(0, L, hi + 0.42, y + LOW - 0.4, 0.012, 0.16);
    ashlar(0, mid0 - 0.3, hi + 0.05, hi + 0.42, 0.012, 0.1);
    ashlar(mid1 + 0.3, L, hi + 0.05, hi + 0.42, 0.012, 0.1);
    ashlar(c0, c1, y + LOW - 0.27, y + HIGH - 0.4, 0.012, 0.14, 0.6);
    ashlar(0, L, y + SHOP + 0.02, lo - 0.85, 0.012, 0.02, 0.6, 0.36);
    ashlar(0, L, lo - 0.7, lo - 0.18, 0.012, 0.02, 0.45, 0.52);
    b.paint(JOINT);
    for (const s of [c0, c1]) q(b, e, s - 0.015, s + 0.015, hi + 0.42, y + LOW - 0.4, 0.024);
  }

  rows.forEach((sill, i) => {
    const head = sill + h, last = i === rows.length - 1;
    for (const c of SINGLES) {
      b.paint(MOULD);
      if (i) M(c - SW - 0.12, c + SW + 0.12, sill - 0.16, sill, 0.14);
      if (lite) continue;
      M(c - SW - 0.14, c + SW + 0.14, head, head + 0.16, 0.1);
      block(b, e, c - SW - 0.12, c - SW, sill, head, 0.07, 0.03);
      block(b, e, c + SW, c + SW + 0.12, sill, head, 0.07, 0.03);
    }
    for (const c of PAIRS) {
      b.paint(MOULD);
      if (i) M(c - PW, c + PW, sill - 0.16, sill, 0.14);
      if (!lite) block(b, e, c - 0.1, c + 0.1, sill, head, 0.06, 0.04);
      if (last) continue;
      const a = head + 0.12, z = rows[i + 1] - 0.16, my = (a + z) / 2;
      if (lite) {
        q(b.paint(FIELD), e, c - PW, c + PW, a, z, 0.03);
        b.paint(pl(0xc4b9a3)); for (const d of [-OFF, OFF]) b.faceTo(ring(e, c + d, my, 0.26, 0.06, 4, 0.31), e.nx, 0, e.nz);
        continue;
      }
      M(c - PW, c + PW, head, a, 0.08);
      const hh = (z - a) / 2 - 0.14;
      for (const d of [-OFF, OFF]) {
        tablet(b, e, c + d, my, 0.4, hh, k.close);
        wreath(b, e, c + d, my, Math.min(0.25, (hh - 0.1) / 1.25), 0.03, k.close);
      }
    }
  });

  for (const [east, W] of [[false, facing(k, 'W')], [true, facing(k, 'E')]] as const) {
    if (!W) continue;
    const f = W.e, s0 = east ? f.len - T : 0, s1 = s0 + T, foot = east ? y + DECK : y - 0.2;
    b.paint(wall); q(b, f, s0, s1, foot, y + LOW - 0.24, 0.06);
    b.paint(MOULD);
    mould(b, f, s0, s1, lo - 0.18, lo, 0.1, lite, 0.06);
    if (!lite) {
      b.paint(JOINT);
      for (let v = foot + 0.4; v < y + LOW - 0.4; v += 0.36) q(b, f, s0, s1, v, v + J, 0.072);
    }
  }
}

const roofAt = (d: number) => RISE * Math.min(1, Math.max(0, d) / RUN);

function east(k: MassSite) {
  const w = facing(k, 'E');
  if (!w) return;
  const b = k.m, e = w.e, L = e.len, y = k.model.base, top = y + EAVE, lite = k.lod > 0;
  const end = L - T, cap = y + 16.4, foot = y + DECK;
  b.paint(BRICK);
  if (lite) q(b, e, 0, end, cap, top + 0.15, 0.08);
  else {
    q(b, e, 0, end, cap, top, 0.08);
    b.ebox(e, 0, end, top - 0.1, top + 0.15, -0.35, 0.08, 1);
  }
  if (k.lod < 2) {
    b.paint(CAP);
    if (lite) q(b, e, 0, end, cap - 0.2, cap, 0.12); else b.ebox(e, 0, end, cap - 0.2, cap, -0.05, 0.28);
  }
  const a0 = L - 9.0, a1 = L - 4.4, at1 = y + HIGH - 0.15, ao = 0.11;
  b.paint(DARKB).ebox(e, a0, a1, cap, at1, -4.0, ao, 1);
  const s0 = L - 13.6, s1 = L - 9.7, st = y + 18.0, pk = st + 0.8;
  const o0 = 0.11, o1 = -0.85, o2 = -3.0;
  b.ebox(e, s0, s1, cap, st, o2, o0, 3);
  b.paint(SKY).faceTo([at(e, s0, st, o0), at(e, s1, st, o0), at(e, s1, pk, o1), at(e, s0, pk, o1)], e.nx, 1.4, e.nz);
  b.paint(DARKB);
  b.faceTo([at(e, s0, pk, o1), at(e, s1, pk, o1), at(e, s1, st + 0.3, o2), at(e, s0, st + 0.3, o2)], -e.nx, 2, -e.nz);
  b.faceTo([at(e, s0, st, o2), at(e, s1, st, o2), at(e, s1, st + 0.3, o2), at(e, s0, st + 0.3, o2)], -e.nx, 0, -e.nz);
  for (const [s, d] of [[s0, -1], [s1, 1]]) b.faceTo([at(e, s, st, o0), at(e, s, pk, o1), at(e, s, st + 0.3, o2), at(e, s, st, o2)], e.tx * d, 0, e.tz * d);
  if (k.lod === 2) return;
  const k0 = L - 2.5, k1 = L - 1.2, kt = y + HIGH - 0.3;
  b.paint(BRICK).ebox(e, k0, k1, cap, kt, -1.1, 0.12, 1);
  if (!lite) {
    const [cx, , cz] = at(e, (k0 + k1) / 2, 0, -0.5), [vx, , vz] = at(e, a0 + 1.6, 0, -2.6);
    b.paint(pl(0x9a9c9c)).cyl(cx, kt, cz, 0.24, 0.2, 0.5, 8);
    b.cyl(vx, at1, vz, 0.3, 0.22, 0.4, 8);
    b.paint(IRON).ebox(e, a0 - 0.05, a1 + 0.05, at1 - 0.08, at1 + 0.04, -4.05, ao + 0.05);
    b.ebox(e, s0 - 0.08, s1 + 0.08, st - 0.12, st + 0.02, o0 - 0.1, o0 + 0.1);
    for (let i = 0; i <= 5; i++) { const s = s0 + ((s1 - s0) * i) / 5; b.faceTo([at(e, s - 0.04, st, o0 + 0.03), at(e, s + 0.04, st, o0 + 0.03), at(e, s + 0.04, pk, o1 + 0.03), at(e, s - 0.04, pk, o1 + 0.03)], e.nx, 1.4, e.nz); }
    q(b.paint(pl(0x4a4644)), e, k0 + 0.15, k1 - 0.15, cap + 0.05, cap + 1.2, 0.14);
    b.paint(IRON).relief(e, s1 + 0.25, s1 + 0.37, cap, top + 0.8, 0.2);
  }
  const hiY = cap - 0.18, rowsN = 4, Hh = (hiY - foot) / rowsN;
  const joints = [0, 7.2, 14.0, 20.4, L - 7.6, end];
  const seam = pl(0x74736e);
  if (lite) {
    b.paint(seam);
    for (let j = 1; j < rowsN; j++) q(b, e, 0, end, foot + j * Hh, foot + j * Hh + 0.12, 0.05);
    return;
  }
  const source = (s: number) => {
    const d = L - s;
    const near = Math.max(Math.exp(-(((d - 6.4) / 2.6) ** 2)), 0.8 * Math.exp(-(((d - 2.0) / 1.0) ** 2)), 0.6 * Math.exp(-(((d - 10.8) / 2.0) ** 2)), 0.55 * Math.exp(-(((d - 22) / 2.2) ** 2)));
    return 0.15 + 0.85 * near;
  };
  const step = 0.42, N = Math.round(end / step);
  const streak = (s: number) => { const i = Math.round(s / (end / N)); return 0.55 * hash(i, 41) + 0.45 * noise(s * 0.8, 7); };
  for (let j = 0; j < rowsN; j++) for (let i = 0; i < joints.length - 1; i++) {
    const x0 = joints[i] + (i ? 0.03 : 0), x1 = joints[i + 1] - (i < joints.length - 2 ? 0.03 : 0);
    const v0 = foot + j * Hh + (j ? 0.06 : 0), v1 = foot + (j + 1) * Hh - 0.06;
    const m = Math.max(2, Math.round((x1 - x0) / (end / N)));
    const xs = Array.from({ length: m + 1 }, (_, t) => x0 + ((x1 - x0) * t) / m);
    const ys = [v0, v0 + (v1 - v0) * 0.55, v1];
    const tone = shade(GREY, 0.97 + 0.05 * hash(i, j + 3));
    wash(b, e, xs, ys, 0.05, SURF.stucco, (s, v) => {
      const down = (hiY - v) / (hiY - foot), g = streak(s), src = source(s);
      const run = Math.max(0, g - 0.35) * 1.5 * src * Math.max(0.15, 1 - down * (1.5 - g));
      const lip = v === v1 ? 0.06 * g : 0;
      const base = j === 0 && v === v0 ? 0.16 : 0;
      return mixc(tone, GRIME, Math.min(0.62, run * 0.95 + lip + base));
    });
  }
  b.paint(seam);
  for (let j = 1; j < rowsN; j++) q(b, e, 0, end, foot + j * Hh - 0.08, foot + j * Hh + 0.08, 0.025);
  for (const s of joints.slice(1, -1)) q(b, e, s - 0.05, s + 0.05, foot, hiY, 0.02);
  b.paint(pl(0x8d8c88)).relief(e, 0, end, foot - 0.1, foot + 0.12, 0.1, true);
}

function west(k: MassSite) {
  const w = facing(k, 'W');
  if (!w || k.lod > 0) return;
  const b = k.m, e = w.e, y = k.model.base, top = y + EAVE;
  b.paint({ s: SURF.brick, c: 0x74443a });
  b.relief(e, T, e.len, top - 0.5, top - 0.25, 0.07, true);
  b.relief(e, T, e.len, top - 0.25, top + 0.05, 0.14);
  b.paint(IRON).relief(e, 13.3, 13.42, y + 0.3, top, 0.14);
  const wins = D.windows(k, w, { all: true });
  for (const v of wins) {
    b.paint(LIME).relief(e, v.s0 - 0.1, v.s1 + 0.1, v.y0 - 0.16, v.y0, 0.1, true);
    if (v.mode !== MODE.arched) b.relief(e, v.s0 - 0.12, v.s1 + 0.12, v.y1, v.y1 + 0.24, 0.03, true);
  }
  D.head(k, wins.filter((v) => v.mode === MODE.arched), { kind: 'arch', color: 0x74443a });
  b.paint(IRON);
  for (const s of [4.4, 9.9, 19.0, 23.9]) for (const v of [8.7, 12.4]) b.faceTo([at(e, s - 0.14, y + v, 0.03), at(e, s, y + v - 0.14, 0.03), at(e, s + 0.14, y + v, 0.03), at(e, s, y + v + 0.14, 0.03)], e.nx, 0, e.nz);
}

function rear(k: MassSite) {
  const w = facing(k, 'S');
  if (!w) return;
  const b = k.m, e = w.e, y = k.model.base, lite = k.lod > 0;
  const x0 = 4.4, x1 = 10.8, v0 = y + 9.2, v1 = y + 13.6, dep = 2.0;
  const CLAD: Surf = { s: SURF.seam, c: 0x7a5648 };
  b.paint(CLAD).ebox(e, x0, x1, v0, v1, 0, dep, 2);
  b.paint({ s: SURF.shingle, c: 0x7a5a50 }).faceTo([at(e, x0 - 0.1, v1, dep + 0.1), at(e, x1 + 0.1, v1, dep + 0.1), at(e, x1 + 0.1, v1 + 0.7, 0), at(e, x0 - 0.1, v1 + 0.7, 0)], e.nx, 3, e.nz);
  b.paint(CLAD);
  for (const [s, d] of [[x0, -1], [x1, 1]]) b.faceTo([at(e, s, v1, 0), at(e, s, v1, dep), at(e, s, v1 + 0.7, 0)], e.tx * d, 0, e.tz * d);
  if (k.lod === 2) return;
  const win = { ...k.detail.style.win, frame: 0xd8d2c6 } as Win;
  if (!lite) {
    b.paint(pl(0x5e4238));
    for (let s = x0 + 0.8; s < x1 - 0.1; s += 0.8) q(b, e, s - 0.03, s + 0.03, v0, v1, dep + 0.02);
    b.paint(IRON);
    for (const s of [x0 + 0.6, (x0 + x1) / 2, x1 - 0.6]) b.beam(at(e, s, v0 - 1.0, 0), at(e, s, v0, dep - 0.2), 0.12);
  }
  const fill: Surf = { s: SURF.brick, c: 0x7a4c3e };
  for (const [c, v, glazed] of [[2.2, 5.6, 1], [2.2, 9.35, 0], [2.2, 13.1, 0], [5.8, 5.6, 0], [9.2, 5.6, 0], [12.6, 5.6, 0], [12.6, 9.35, 1], [12.6, 13.1, 0]]) {
    const a = c - 0.5, z = c + 0.5, p = y + v, t = p + 2.0;
    if (glazed) k.pane(e, a, z, p, t, 0.03, win, MODE.punched);
    else if (!lite) q(b.paint(fill), e, a, z, p, t, 0.02);
    if (lite) continue;
    b.paint(LIME).relief(e, a - 0.1, z + 0.1, p - 0.15, p, 0.09, true);
    b.relief(e, a - 0.1, z + 0.1, t, t + 0.22, 0.03, true);
  }
}

function roof(k: MassSite) {
  const w = facing(k, 'N'), W = facing(k, 'W');
  if (!w || !W) return;
  const b = k.m, e = w.e, L = e.len, y0 = k.model.base + EAVE, y1 = y0 + RISE, n = -T, f = -W.e.len;
  b.paint({ s: SURF.shingle, c: 0x7a5a50 });
  b.faceTo([at(e, 0, y0, n), at(e, 0, y0, f), at(e, RUN, y1, f), at(e, RUN, y1, n)], -e.tx, 3, -e.tz);
  b.faceTo([at(e, L, y0, n), at(e, L, y0, f), at(e, L - RUN, y1, f), at(e, L - RUN, y1, n)], e.tx, 3, e.tz);
  b.paint({ s: SURF.membrane, c: 0xd6d6d3 }).faceTo([at(e, RUN, y1, n), at(e, L - RUN, y1, n), at(e, L - RUN, y1, f), at(e, RUN, y1, f)], 0, 1, 0);
  b.paint({ s: SURF.brick, c: 0x8b5a48 }).faceTo([at(e, 0, y0, f), at(e, L, y0, f), at(e, L - RUN, y1, f), at(e, RUN, y1, f)], -e.nx, 0, -e.nz);
  if (k.lod > 0) return;
  const plant = [[6.6, 2.4, 1.5, 2.4, 0.9], [6.4, 7.6, 1.1, 1.2, 0.7], [7.2, 10.6, 0.9, 1.0, 0.6], [7.0, 18.0, 0.8, 0.9, 0.5], [7.0, 25.6, 0.8, 0.9, 0.5], [8.4, 30.6, 1.3, 1.4, 0.8], [6.2, 31.2, 1.2, 1.2, 0.7], [8.4, 33.0, 1.1, 1.1, 0.7]];
  b.paint(pl(0x9c9e9e));
  for (const [s, d, a, l, h] of plant) b.ebox(e, s - a / 2, s + a / 2, y0 + roofAt(s), y1 + h, -d - l / 2, -d + l / 2, 1);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  front(k); roof(k); east(k); west(k); rear(k);
}

export default {
  id: 'osm:way/402039741',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', bands: true });
    const st = model.detail?.[0]?.style;
    if (st?.ground) st.ground = { ...st.ground, frontOnly: true };
  },
  draw,
} satisfies Site;
