
import { Plant as Tuft, SCRUB, plant as tuft } from '../../infra/earthworks/shared.ts';
import type { Mesh } from '../../mesh.ts';
import { L as GROUND } from '../../surfaces.ts';
import { Line, clamp, dedupe, lerp, noise, rng, smooth } from '../../util.ts';
import { RIM, SHORE, across, heightOn, sections, type Half } from '../course.ts';
import { quad, type Copy, type Creek, type Kit, type Profile, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';

type R = () => number;
type C3 = [number, number, number];


const lin = (h: number): C3 => [Math.pow((h >> 16) / 255, 2.2), Math.pow(((h >> 8) & 255) / 255, 2.2), Math.pow((h & 255) / 255, 2.2)];
const BASE: Record<string, number> = { rockface: 0x8f8a80, tinted: 0xd0d0d0, stone: 0xaca290, concrete: 0xa39e94, earth: 0x6a5a48, ballast: 0x707071 };
const tone = (layer: string, hex: number): C3 => { const b = lin(BASE[layer]), c = lin(hex); return [c[0] / b[0], c[1] / b[1], c[2] / b[2]]; };
const mixC = (a: C3, b: C3, t: number): C3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const setC = (m: Mesh, c: C3, k = 1) => { m.c = [Math.min(255, c[0] * k * 128), Math.min(255, c[1] * k * 128), Math.min(255, c[2] * k * 128)]; };

const ROCK = 'rockface';
const LEDGE = [0x9a9282, 0x8f8a7e, 0xa39680, 0x878276, 0x9c8e78, 0x948f84].map((h) => tone(ROCK, h));
const DAMP = tone(ROCK, 0x5e5a48);
const COURSED = tone('stone', 0x9a9180);
const ASHLAR = tone(ROCK, 0xb9b09e);
const ASHLAR_FAR = tone('stone', 0xb8af9c);
const DRESSED = tone('tinted', 0xb7ae9c);
const COPING = tone('tinted', 0xc0b7a5);
const MORTAR = tone('tinted', 0x8a8272);
const GAP = tone('tinted', 0x4a453b);


function tri(k: Mesh, a: number, b: number, c: number) {
  const p = k.pos, n = k.nor, A = a * 3, B = b * 3, C = c * 3;
  const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  if (x * x + y * y + z * z < 1e-12) return;
  if (x * (n[A] + n[B] + n[C]) + y * (n[A + 1] + n[B + 1] + n[C + 1]) + z * (n[A + 2] + n[B + 2] + n[C + 2]) >= 0) k.idx.push(a, b, c); else k.idx.push(a, c, b);
}
const face4 = (k: Mesh, a: number, b: number, c: number, d: number) => { tri(k, a, b, c); tri(k, a, c, d); };

interface F { x: number; z: number; tx: number; tz: number; nx: number; nz: number }

function facet(k: Kit, f: F, q: number[][], c: C3, kk: number, ou: number, oy: number, oo: number) {
  const W = q.map(([u, y, o]) => [f.x + f.tx * u + f.nx * o, y, f.z + f.tz * u + f.nz * o]);
  const ax = W[2][0] - W[0][0], ay = W[2][1] - W[0][1], az = W[2][2] - W[0][2], bx = W[3][0] - W[1][0], by = W[3][1] - W[1][1], bz = W[3][2] - W[1][2];
  let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-9) return;
  const flip = nx * (f.tx * ou + f.nx * oo) + ny * oy + nz * (f.tz * ou + f.nz * oo) < 0, g = (flip ? -1 : 1) / l;
  nx *= g; ny *= g; nz *= g;
  const i0 = k.n;
  for (let i = 0; i < 4; i++) { const [u, y, o, s] = q[i]; setC(k, c, kk * s); k.v(W[i][0], W[i][1], W[i][2], nx, ny, nz, u + o * 0.8, y + o * 0.8); }
  if (flip) k.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2); else k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}


function slab(k: Kit, f: F, len: number, y0: number, y1: number, proud: number, deep: number, r: R, c: C3, kk: number, cap: boolean, under: boolean) {
  const h = y1 - y0, j = (m: number) => (r() - 0.5) * 2 * m;
  k.u0 = r() * 7; k.v0 = r() * 7;
  const tilt = j(0.012), skew = j(cap ? 0.05 : 0.035), lean = j(0.015), back = cap ? -deep : -0.1, e = Math.min(0.02, h * 0.12);
  const c0 = 0.01 + r() * (cap ? 0.1 : 0.05), c1 = 0.01 + r() * (cap ? 0.1 : 0.05);
  const bl = [c0 * 0.4, y0 - tilt + r() * e, proud - skew - lean, 0.82], br = [len - c1 * 0.4, y0 + tilt + r() * e, proud + skew - lean, 0.82];
  const tr = [len - c1, y1 + tilt - r() * e, proud + skew + lean, 1], tl = [c0, y1 - tilt - r() * e, proud - skew + lean, 1];
  const kb = cap ? 0.7 : 0.62, kt = cap ? 0.82 : 1.02;
  const B = (u: number, p: number[], s: number, o = back) => [u, cap && o < -0.2 ? p[1] - 0.06 : p[1], o, s], S = (p: number[], s: number) => [p[0], p[1], p[2], s];
  if (len > 0.9) {
    const m = len * (0.35 + r() * 0.3), mo = proud + 0.01 + r() * 0.03, mt = lerp(-tilt, tilt, m / len);
    const bm = [m, y0 + mt + r() * 0.012, mo - lean, 0.85], tm = [m + j(0.06), y1 + mt - r() * 0.015, mo + lean, 1.03];
    facet(k, f, [bl, bm, tm, tl], c, kk, 0, 0, 1); facet(k, f, [bm, br, tr, tm], c, kk, 0, 0, 1);
    facet(k, f, [S(tl, kt), S(tm, kt), B(tm[0], tm, kb), B(0, tl, kb)], c, kk, 0, 1, 0); facet(k, f, [S(tm, kt), S(tr, kt), B(len, tr, kb), B(tm[0], tm, kb)], c, kk, 0, 1, 0);
  } else {
    facet(k, f, [bl, br, tr, tl], c, kk, 0, 0, 1);
    facet(k, f, [S(tl, kt), S(tr, kt), B(len, tr, kb), B(0, tl, kb)], c, kk, 0, 1, 0);
  }
  if (under) facet(k, f, [S(bl, 0.6), S(br, 0.6), B(len, br, 0.5, -0.1), B(0, bl, 0.5, -0.1)], c, kk, 0, -1, 0);
  facet(k, f, [S(bl, 0.78), S(tl, 0.85), B(0, tl, 0.6), B(0, bl, 0.55)], c, kk, -1, 0, 0.3);
  facet(k, f, [S(br, 0.78), S(tr, 0.85), B(len, tr, 0.6), B(len, br, 0.55)], c, kk, 1, 0, 0.3);
  k.u0 = k.v0 = 0;
}

interface Wall { line: Line; top: number[]; foot: number[]; water: number; seed: number; deep: number; ends: [boolean, boolean] }
function along(w: Wall, a: number[], s: number) {
  const l = w.line, i = l.seg(s), t = clamp((s - l.s[i]) / (l.s[i + 1] - l.s[i] || 1), 0, 1);
  return lerp(a[i], a[i + 1], t);
}
const topOf = (w: Wall, s: number) => along(w, w.top, s), footOf = (w: Wall, s: number) => along(w, w.foot, s);

function stationsOf(l: Line, step: number) {
  const n = Math.max(1, Math.ceil(l.len / step));
  return Array.from({ length: n + 1 }, (_, i) => (l.len * i) / n);
}
function normalOn(l: Line, s: number): XZ {
  const a = l.pt(Math.max(0, s - 0.3)), b = l.pt(Math.min(l.len, s + 0.3)), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
}

function stoneWall(o: Sink, w: Wall) {
  const l = w.line, len = l.len, k = o.mid, inset = o.lod ? 0 : -0.07, drop = o.lod ? 0 : 0.05;
  k.paint('stone', 0xffffff, 1, 0.45);
  let prev: number[] = [];
  const ss = stationsOf(l, o.lod ? 3 : 1.1);
  for (const s of ss) {
    const [x, z] = l.pt(s), [nx, nz] = normalOn(l, s), t = topOf(w, s), b = Math.min(footOf(w, s), t) - 0.2;
    const P = (d: number, y: number, up: number, kk: number, v: number) => { setC(k, COURSED, kk); return k.v(x + nx * d, y, z + nz * d, up ? 0 : nx, up, up ? 0 : nz, s, v); };
    const wet = 1 - smooth(0, 0.6, b + 0.2 - w.water);
    const row = [P(inset, b, 0, 0.8 - 0.25 * wet, b * 1.3), P(inset, t - drop, 0, 1, (t - drop) * 1.3), P(inset, t - drop, 1, 1.1, 0), P(-(o.lod ? w.deep : w.deep - 0.2), t - drop - 0.04, 1, 1.05, w.deep)];
    k.uv[row[0] * 2] = k.uv[row[1] * 2] = s * 1.1;
    if (prev.length) { face4(k, prev[0], row[0], row[1], prev[1]); face4(k, prev[2], row[2], row[3], prev[3]); }
    prev = row;
  }
  w.ends.forEach((on, e) => {
    if (!on) return;
    const s = e ? len : 0, [x, z, tx, tz] = l.at(s), [nx, nz] = normalOn(l, s), t = topOf(w, s) - drop, b = footOf(w, s) - 0.2, g = e ? 1 : -1;
    const q = [[x + nx * inset, b, z + nz * inset], [x - nx * w.deep, b, z - nz * w.deep], [x - nx * w.deep, t, z - nz * w.deep], [x + nx * inset, t, z + nz * inset]];
    setC(k, COURSED, 0.85);
    quad(k, q, [tx * g, 0, tz * g], [[0, b], [w.deep, b], [w.deep, t], [0, t]]);
  });
  if (!o.near) return;
  const r = rng(w.seed), hi = Math.max(...w.top), lo = Math.min(...w.foot) - 0.15;
  const place = (s0: number, s1: number, y0: number, y1: number, cap: boolean) => {
    const a = l.pt(s0), b = l.pt(s1), d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 0.15) return;
    const tx = (b[0] - a[0]) / d, tz = (b[1] - a[1]) / d, f = { x: a[0], z: a[1], tx, tz, nx: -tz, nz: tx };
    const m = (s0 + s1) / 2, foot = footOf(w, m), wet = 1 - smooth(0.05, 0.65, (y0 + y1) / 2 - w.water), low = 1 - smooth(0, 0.3, y0 - foot);
    const c = mixC(LEDGE[Math.floor(r() * LEDGE.length)], DAMP, wet * 0.85), kk = (0.88 + r() * 0.24) * (1 - 0.12 * low);
    const fk = o.fine((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).paint(ROCK, 0xffffff, 1, 0.3 + wet * 0.3);
    slab(fk, f, d, y0, y1, cap ? 0.03 + r() * 0.05 : -0.02 + r() * 0.08, w.deep * (0.8 + r() * 0.35), r, c, kk, cap, y0 > foot + 0.9);
  };
  const jk = o.fine(...l.pt(len / 2)).paint('tinted', 0xffffff, 1, 0.3);
  setC(jk, GAP);
  prev = [];
  for (const s of ss) {
    const [x, z] = l.pt(s), [nx, nz] = normalOn(l, s), t = topOf(w, s), b = Math.min(footOf(w, s), t) - 0.2;
    const row = [jk.v(x - nx * 0.06, b, z - nz * 0.06, nx, 0, nz, s, b), jk.v(x - nx * 0.06, t - 0.04, z - nz * 0.06, nx, 0, nz, s, t),
      jk.v(x - nx * 0.06, t - 0.04, z - nz * 0.06, 0, 1, 0, s, 0), jk.v(x - nx * (w.deep - 0.2), t - 0.08, z - nz * (w.deep - 0.05), 0, 1, 0, s, 0.5)];
    if (prev.length) { face4(jk, prev[0], row[0], row[1], prev[1]); face4(jk, prev[2], row[2], row[3], prev[3]); }
    prev = row;
  }
  for (let s = 0; s < len - 0.05;) {
    let e = Math.min(len, s + 0.6 + r() * 1.3);
    if (Math.abs(topOf(w, e) - topOf(w, s)) > 0.1) e = Math.min(len, s + 0.45 + r() * 0.25);
    if (len - e < 0.4) e = len;
    const ta = topOf(w, s), tb = topOf(w, e), t = Math.max(ta, tb) - Math.min(0.04, Math.abs(ta - tb) * 0.3);
    place(s + 0.015, e - 0.015, Math.min(ta, tb) - 0.14 - r() * 0.04, t + 0.035 + (r() - 0.5) * 0.025, true);
    s = e;
  }
  for (let y = hi - 0.16; y > lo;) {
    const h = 0.15 + r() * r() * 0.2;
    for (let s = -r() * 0.8; s < len - 0.05;) {
      const a = Math.max(0, s);
      let e = Math.min(len, s + 0.6 + r() * 1.3);
      if (len - e < 0.35) e = len;
      s = e;
      const m = (a + e) / 2, t = Math.min(topOf(w, a), topOf(w, e)) - 0.14, b = Math.min(footOf(w, a), footOf(w, e), footOf(w, m)) - 0.1;
      const y1 = Math.min(y, t), y0 = y - h;
      if (y1 < b || y1 - y0 < 0.07) continue;
      place(a + 0.01, e - 0.01, y0 + 0.007, y1 - 0.007, false);
    }
    y -= h;
  }
}


const OLD_RAIL = 'uiuc-wall:22.9_-419.3';
const CX = 19.56, CZ = -411.05, RO = 9.1, RB = RO - 0.25;
const arc = (a: number, rad: number): XZ => [CX + Math.cos(a) * rad, CZ - Math.sin(a) * rad];

function revolve(k: Kit, prof: number[][], seg: number, c: C3, kk = 1, a0 = 0, a1 = Math.PI) {
  let run = 0;
  for (let j = 0; j < prof.length - 1; j++) {
    const p = prof[j], q = prof[j + 1], dr = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dr, dy);
    if (l < 1e-6) continue;
    const i0 = k.n;
    for (let i = 0; i <= seg; i++) {
      const a = lerp(a0, a1, i / seg), cs = Math.cos(a), sn = -Math.sin(a);
      setC(k, c, kk * p[2]); k.v(CX + cs * p[0], p[1], CZ + sn * p[0], (cs * dy) / l, -dr / l, (sn * dy) / l, a * RO, run);
      setC(k, c, kk * q[2]); k.v(CX + cs * q[0], q[1], CZ + sn * q[0], (cs * dy) / l, -dr / l, (sn * dy) / l, a * RO, run + l);
      if (i) face4(k, i0 + 2 * i - 2, i0 + 2 * i, i0 + 2 * i + 1, i0 + 2 * i - 1);
    }
    run += l;
  }
}

function ashlar(k: Kit, a0: number, a1: number, y0: number, y1: number, r: R, c: C3, kk: number) {
  k.u0 = r() * 9; k.v0 = r() * 9;
  const g = 0.009, m = 0.03, bulge = 0.035 + r() * 0.02, nu = (a1 - a0) * RO > 0.75 ? 4 : 3, nv = 3;
  const A0 = a0 + g / RO, A1 = a1 - g / RO, Y0 = y0 + g, Y1 = y1 - g;
  const P = (a: number, y: number, o: number, tu: number, ty: number, to: number, s: number) => {
    const cs = Math.cos(a), sn = Math.sin(a), l = Math.hypot(tu, ty, to);
    setC(k, c, kk * s);
    return k.v(CX + cs * (RO + o), y, CZ - sn * (RO + o), (-sn * tu + cs * to) / l, ty / l, (-cs * tu - sn * to) / l, a * RO, y);
  };
  const G: number[][] = [];
  for (let i = 0; i < nu; i++) {
    G.push([]);
    for (let j = 0; j < nv; j++) {
      const eu = i === 0 ? -1 : i === nu - 1 ? 1 : 0, ev = j === 0 ? -1 : j === nv - 1 ? 1 : 0, inner = !eu && !ev;
      const a = lerp(A0 + m / RO, A1 - m / RO, i / (nu - 1)) + (inner ? (r() - 0.5) * 0.012 : 0), y = lerp(Y0 + m, Y1 - m, j / (nv - 1)) + (inner ? (r() - 0.5) * 0.08 : 0);
      G[i].push(P(a, y, inner ? bulge * (0.7 + r() * 0.6) : 0.012 + r() * 0.01, eu * 0.15 + (r() - 0.5) * 0.35, ev * 0.15 + (r() - 0.5) * 0.35, 1, inner ? 1.04 : 0.95));
    }
  }
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) face4(k, G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]);
  const ring: [number, number][] = [];
  for (let i = 0; i < nu; i++) ring.push([i, 0]);
  for (let j = 1; j < nv; j++) ring.push([nu - 1, j]);
  for (let i = nu - 2; i >= 0; i--) ring.push([i, nv - 1]);
  for (let j = nv - 2; j > 0; j--) ring.push([0, j]);
  const O = ring.map(([i, j]) => {
    const eu = i === 0 ? -1 : i === nu - 1 ? 1 : 0, ev = j === 0 ? -1 : j === nv - 1 ? 1 : 0;
    return P(lerp(A0, A1, i / (nu - 1)), lerp(Y0, Y1, j / (nv - 1)), -0.03, eu, ev, 0.8, ev > 0 ? 1 : 0.78);
  });
  for (let i = 0; i < ring.length; i++) { const j = (i + 1) % ring.length; face4(k, O[i], O[j], G[ring[j][0]][ring[j][1]], G[ring[i][0]][ring[i][1]]); }
  k.u0 = k.v0 = 0;
}

const VASE = [[0.1, 0], [0.1, 0.08], [0.078, 0.14], [0.112, 0.28], [0.12, 0.4], [0.1, 0.54], [0.064, 0.72], [0.058, 0.83], [0.078, 0.89], [0.095, 1]];
const VASE_FAR = [[0.085, 0], [0.1, 0.4], [0.05, 0.8], [0.08, 1]];

function baluster(k: Kit, x: number, y: number, z: number, yaw: number, h: number, kk: number, fine: boolean) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), foot = 0.08, cap = 0.06, body = h - foot - cap;
  const W = (u: number, v: number, w: number) => [x + u * cs + w * sn, y + v, z - u * sn + w * cs];
  const cube = (v0: number, v1: number, s: number, lid: number) => {
    const C = [[-s, -s], [s, -s], [s, s], [-s, s]];
    for (let i = 0; i < 4; i++) {
      const a = C[i], b = C[(i + 1) % 4], mu = (a[0] + b[0]) / 2 / s, mw = (a[1] + b[1]) / 2 / s, nx = mu * cs + mw * sn, nz = -mu * sn + mw * cs, i0 = k.n;
      for (const [p, v, sh] of [[a, v0, 0.85], [b, v0, 0.85], [b, v1, 1], [a, v1, 1]] as [number[], number, number][]) { const q = W(p[0], v, p[1]); setC(k, DRESSED, kk * sh); k.v(q[0], q[1], q[2], nx, 0, nz, q[0] + q[2], q[1]); }
      face4(k, i0, i0 + 1, i0 + 2, i0 + 3);
    }
    const i0 = k.n; setC(k, DRESSED, kk * (lid > 0 ? 1.05 : 0.7));
    for (const p of C) { const q = W(p[0], lid > 0 ? v1 : v0, p[1]); k.v(q[0], q[1], q[2], 0, lid, 0, q[0], q[2]); }
    face4(k, i0, i0 + 1, i0 + 2, i0 + 3);
  };
  if (fine) { cube(0, foot, 0.12, 1); cube(h - cap, h, 0.105, -1); }
  const prof = fine ? VASE.map(([a, b]) => [a, foot + b * body]) : VASE_FAR.map(([a, b]) => [a, b * h]), seg = fine ? 8 : 4, i0 = k.n;
  prof.forEach(([rad, v], i) => {
    const p = prof[Math.max(0, i - 1)], q = prof[Math.min(prof.length - 1, i + 1)], dr = q[0] - p[0], dv = q[1] - p[1], l = Math.hypot(dr, dv);
    setC(k, DRESSED, kk * (i === 0 || i === prof.length - 1 ? 0.8 : 1));
    for (let s = 0; s <= seg; s++) {
      const a = yaw + (s / seg) * Math.PI * 2 + (fine ? 0 : 0.785), nx = Math.cos(a), nz = Math.sin(a);
      k.v(x + nx * rad, y + v, z + nz * rad, (nx * dv) / l, -dr / l, (nz * dv) / l, s * 0.1, v);
    }
    if (i) for (let s = 0; s < seg; s++) { const a = i0 + (i - 1) * (seg + 1) + s; face4(k, a, a + 1, a + seg + 2, a + seg + 1); }
  });
}

const PLINTH = 0.22, RAIL = 0.86, GUARD = 1.02;

function pier(o: Sink, x: number, z: number, D: number, base: number) {
  const k = o.mid.paint('tinted', 0xffffff, 1, 0.25), c = o.lod ? 0 : 0.02;
  k.frame(x, 0, z, 0);
  const part = (y: number, w: number, h: number, kk: number, bottom = false, col = DRESSED) => { setC(k, col, kk); k.bevel(0, y, 0, w, h, w, c, bottom); };
  part(base, 0.96, D + 0.3 - base, 0.95);
  part(D + 0.3, 0.78, 0.84, 1);
  part(D + 1.14, 0.86, 0.06, 0.85, true);
  part(D + 1.2, 1.0, 0.12, 1.02, true, COPING);
  if (!o.lod) part(D + 1.32, 0.84, 0.05, 1.05, false, COPING);
  k.frame(0, 0, 0, 0);
  if (!o.near) return;
  const f = o.fine(x, z).paint('tinted', 0xffffff, 1, 0.25);
  for (let i = 0; i < 4; i++) {
    f.frame(x, D, z, (i * Math.PI) / 2);
    setC(f, DRESSED, 1.04);
    for (const s of [-1, 1]) f.box(s * 0.3, 0.3, 0.4, 0.14, 0.84, 0.03);
    f.box(0, 0.3, 0.4, 0.46, 0.13, 0.03); f.box(0, 1.01, 0.4, 0.46, 0.13, 0.03);
    setC(f, DRESSED, 0.86); f.box(0, 0.43, 0.392, 0.46, 0.58, 0.006);
  }
  f.frame(0, 0, 0, 0);
}

const PIER = (sx: number): XZ => [CX + sx * (RO - 0.25), CZ + 0.3];

function veranda(o: Sink, D: number, foot: (x: number, z: number) => number) {
  const r = rng(1894), lod = o.lod, seg = lod ? 14 : 36, band = D - 0.24, course = 0.42;
  const under = (a: number) => foot(...arc(a, RO + 0.5));
  let low = D;
  for (let i = 0; i <= 24; i++) low = Math.min(low, under((i / 24) * Math.PI));
  low -= 0.4;
  const big = o.big.paint('stone', 0xffffff, 1, 0.2);
  revolve(big, [[RO - (lod ? 0 : 0.04), low, 0.8], [RO - (lod ? 0 : 0.04), band, 1]], seg, ASHLAR_FAR);
  if (o.near) {
    const circ = Math.PI * RO;
    for (let q = 0; q < 4; q++) {
      const [x, z] = arc(((q + 0.5) / 4) * Math.PI, RO);
      revolve(o.fine(x, z).paint('tinted', 0xffffff, 1, 0.3), [[RO - 0.025, low, 0.8], [RO - 0.025, band, 1]], 12, MORTAR, 1, (q / 4) * Math.PI, ((q + 1) / 4) * Math.PI);
    }
    for (let y = band, n = 0; y > low; y -= course, n++) {
      for (let s = n % 2 ? -0.45 : 0; s < circ - 0.05;) {
        const a = Math.max(0, s);
        let e = s + 0.6 + r() * 0.6;
        if (circ - e < 0.4) e = circ;
        s = e;
        const a0 = a / RO, a1 = e / RO, m = (a0 + a1) / 2, f = Math.min(under(a0), under(a1)), kk = 0.93 + r() * 0.12, warm = r();
        if (y < f - 0.05) continue;
        const damp = 1 - smooth(0, 0.9, y - course - f), [x, z] = arc(m, RO);
        ashlar(o.fine(x, z).paint(ROCK, 0xffffff, 1, 0.15 + damp * 0.3), a0, a1, y - course, y, r, [ASHLAR[0] * (1 + warm * 0.04), ASHLAR[1], ASHLAR[2] * (1 - warm * 0.06)], kk * (1 - 0.2 * damp));
      }
    }
  }
  big.paint('tinted', 0xffffff, 1, 0.2);
  const pl = D + PLINTH, rl = D + RAIL, top = D + GUARD;
  if (lod) {
    revolve(big, [[RO + 0.08, band, 0.9], [RO + 0.08, D, 1], [RB + 0.2, D, 1], [RB + 0.2, pl, 1], [RB - 0.2, pl, 1], [RB - 0.2, D, 0.9]], seg, DRESSED);
    revolve(big, [[RB + 0.17, rl, 0.9], [RB + 0.17, top, 1], [RB - 0.17, top, 1.05], [RB - 0.17, rl, 0.9]], seg, COPING);
    for (let i = 0; i < 40; i++) {
      const a = ((i + 0.5) / 40) * Math.PI, [x, z] = arc(a, RB), tx = -Math.sin(a) * 0.11, tz = -Math.cos(a) * 0.11;
      const q = [[x - tx, pl, z - tz], [x + tx, pl, z + tz], [x + tx, rl, z + tz], [x - tx, rl, z - tz]];
      setC(big, DRESSED, 0.9);
      for (const g of [1, -1]) quad(big, q, [Math.cos(a) * g, 0, -Math.sin(a) * g], [[0, 0], [0.2, 0], [0.2, 0.6], [0, 0.6]]);
    }
  } else {
    revolve(big, [[RO - 0.04, band, 0.6], [RO + 0.1, band, 0.65], [RO + 0.1, D - 0.03, 1], [RO + 0.07, D, 1.05], [RB + 0.2, D, 0.95]], seg, DRESSED);
    revolve(big, [[RB + 0.2, D, 0.9], [RB + 0.2, pl - 0.06, 1], [RB + 0.14, pl, 1.05], [RB - 0.14, pl, 1.05], [RB - 0.2, pl - 0.06, 1], [RB - 0.2, D - 0.05, 0.8]], seg, DRESSED);
    revolve(big, [[RB - 0.13, rl, 0.7], [RB + 0.13, rl, 0.7], [RB + 0.18, rl + 0.07, 0.9], [RB + 0.18, top - 0.03, 1], [RB + 0.15, top, 1.08], [RB - 0.15, top, 1.08], [RB - 0.18, top - 0.03, 1], [RB - 0.18, rl + 0.07, 0.9], [RB - 0.13, rl, 0.7]], seg, COPING);
    const mid = o.mid.paint('tinted', 0xffffff, 1, 0.15), len = Math.PI * RB, n = Math.round((len - 0.5) / 0.44);
    for (let i = 0; i < n; i++) {
      const a = (0.25 + ((i + 0.5) / n) * (len - 0.5)) / RB, [x, z] = arc(a, RB), kk = 0.97 + r() * 0.06;
      baluster(mid, x, pl, z, a, rl - pl, kk, false);
      if (o.near) { const f = o.fine(x, z).paint('tinted', 0xffffff, 1, 0.15); f.u0 = i * 0.37; baluster(f, x, pl, z, a, rl - pl, kk, true); f.u0 = 0; }
    }
  }
  for (const sx of [-1, 1]) { const [x, z] = PIER(sx); pier(o, x, z, D, Math.min(D, foot(x + sx * 0.7, z)) - 0.4); }
}


function curve(c: XZ[], step = 0.5): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[Math.max(0, i - 1)], b = c[i], d = c[i + 1], e = c[Math.min(c.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(d[0] - b[0], d[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (j: number) => 0.5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(c[c.length - 1]);
  return out;
}

interface Col {
  path: Line; len: number; water: number;
  s: number; rest: number;
  cut: number[];
  rows: V3[][];
  x: number; z: number;
}
type Surf = 'grass' | 'bed' | 'concrete';
interface Layer {
  rows: number[];
  y(c: Col, d: number, x: number, z: number): number;
  ground(c: Col, x: number, z: number, d: number): Surf;
  wall?: boolean;
}
interface Bank { cols: Col[]; layers: Layer[]; side: number; walls: Wall[] }

const even = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

function cross(c: Col, p: XZ[]): number {
  const P = c.path.p;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1], ex = b[0] - a[0], ez = b[1] - a[1];
    for (let j = 0; j + 1 < p.length; j++) {
      const q = p[j], fx = p[j + 1][0] - q[0], fz = p[j + 1][1] - q[1], den = ex * fz - ez * fx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((q[0] - a[0]) * fz - (q[1] - a[1]) * fx) / den, u = ((q[0] - a[0]) * ez - (q[1] - a[1]) * ex) / den;
      if (t >= -1e-6 && t <= 1 + 1e-6 && u >= 0 && u <= 1) return c.path.s[i] + t * (c.path.s[i + 1] - c.path.s[i]);
    }
  }
  return NaN;
}

function fillRows(b: Bank) {
  for (const c of b.cols) c.rows = b.layers.map((L, k) => L.rows.map((t) => {
    const d = lerp(c.cut[k], c.cut[k + 1], t), [x, z] = c.path.pt(d);
    return [x, L.y(c, d, x, z), z] as V3;
  }));
}

class Lookup {
  private cells = new Map<number, number[]>();
  T: number[] = [];
  private key(i: number, j: number) { return (i + 500) * 2000 + j + 1000; }
  add(a: V3, b: V3, c: V3, tag: number) {
    if (Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) < 1e-8) return;
    const n = this.T.length;
    this.T.push(...a, ...b, ...c, tag);
    const x0 = Math.floor(Math.min(a[0], b[0], c[0]) / 2), x1 = Math.floor(Math.max(a[0], b[0], c[0]) / 2), z0 = Math.floor(Math.min(a[2], b[2], c[2]) / 2), z1 = Math.floor(Math.max(a[2], b[2], c[2]) / 2);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = this.key(i, j), l = this.cells.get(k); if (l) l.push(n); else this.cells.set(k, [n]); }
  }
  at(x: number, z: number): [number, number] | undefined {
    const T = this.T;
    for (const n of this.cells.get(this.key(Math.floor(x / 2), Math.floor(z / 2))) ?? []) {
      const ax = T[n], az = T[n + 2], bx = T[n + 3], bz = T[n + 5], cx = T[n + 6], cz = T[n + 8], den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, w = 1 - u - v;
      if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) return [u * T[n + 1] + v * T[n + 4] + w * T[n + 7], T[n + 9]];
    }
    return undefined;
  }
}

const grassTone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);

function eachQuad(b: Bank, step: number, f: (q: V3[], k: number, c: Col, d: number, ids: number[]) => void) {
  const n = b.cols.length, pick: number[] = [];
  for (let i = 0; i < n - 1; i += step) pick.push(i);
  pick.push(n - 1);
  b.layers.forEach((L, k) => {
    const m = L.rows.length, rs: number[] = [];
    for (let j = 0; j < m - 1; j += step > 1 ? 3 : 1) rs.push(j);
    rs.push(m - 1);
    for (let i = 0; i + 1 < pick.length; i++) for (let j = 0; j + 1 < rs.length; j++) {
      const A = b.cols[pick[i]], B = b.cols[pick[i + 1]];
      if (A.cut[k + 1] - A.cut[k] < 1e-3 && B.cut[k + 1] - B.cut[k] < 1e-3) continue;
      const r0 = rs[j], r1 = rs[j + 1];
      f([A.rows[k][r0], B.rows[k][r0], B.rows[k][r1], A.rows[k][r1]], k, A, lerp(A.cut[k], A.cut[k + 1], (L.rows[r0] + L.rows[r1]) / 2), [pick[i], pick[i + 1], r0, r1]);
    }
  });
}

function drawBank(o: Sink, b: Bank, shade: (c: Col, k: number, p: V3) => number) {
  const g = o.world.g, step = o.lod ? 4 : 1;
  const acc = new Map<string, number[]>(), key = (p: V3) => `${Math.round(p[0] * 50)},${Math.round(p[1] * 50)},${Math.round(p[2] * 50)}`;
  const quads: { q: V3[]; k: number; c: Col; d: number; ids: number[] }[] = [];
  eachQuad(b, step, (q, k, c, d, ids) => {
    quads.push({ q, k, c, d, ids });
    for (const [a, e, f] of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) {
      const ux = e[0] - a[0], uy = e[1] - a[1], uz = e[2] - a[2], vx = f[0] - a[0], vy = f[1] - a[1], vz = f[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const p of [a, e, f]) { const K = key(p), s = acc.get(K); if (s) { s[0] += nx; s[1] += ny; s[2] += nz; } else acc.set(K, [nx, ny, nz]); }
    }
  });
  const made = new Map<string, number>();
  for (const { q, k, c, d, ids } of quads) {
    const cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][2] + q[2][2]) / 2, id = b.layers[k].ground(c, cx, cz, d) === 'concrete' ? 'concrete' : 'grass', layer = GROUND[id];
    const v = q.map((p, i) => {
      const K = key(p), M = `${K}:${layer}`, had = made.get(M);
      if (had !== undefined) return had;
      const s = acc.get(K)!, l = Math.hypot(s[0], s[1], s[2]) || 1, col = b.cols[ids[i === 1 || i === 2 ? 1 : 0]];
      const sh = shade(col, k, p);
      if (id === 'grass') g.use(layer, 0xffffff, grassTone(p[0], p[2]) * sh, 1); else g.use(layer, 0xffffff, sh, 2);
      const n = g.v(p[0], p[1], p[2], s[0] / l, s[1] / l, s[2] / l, p[0], p[2]);
      made.set(M, n);
      return n;
    });
    g.up(v[0], v[1], v[2]); g.up(v[0], v[2], v[3]);
  }
}

function stepAt(b: Bank, c: Col, k: number): [number, number] | null {
  const K = b.layers.length;
  if (k > 0 && c.cut[k] - c.cut[k - 1] < 1e-3) return null;
  let j = k;
  while (j < K - 1 && c.cut[j + 1] - c.cut[j] < 1e-3) j++;
  if (!b.layers[j].wall && !(k === 0 && b.layers[0].wall)) return null;
  const lo = k === 0 ? c.water - 0.35 : c.rows[k - 1][c.rows[k - 1].length - 1][1];
  return [lo, c.rows[j][0][1]];
}

function wallsOf(b: Bank, seed: number) {
  const n = b.cols.length;
  for (let k = 0; k < b.layers.length; k++) {
    let run: number[] = [];
    const flush = () => {
      const idx = run;
      run = [];
      if (idx.length < 2) return;
      const i0 = idx[0], i1 = idx[idx.length - 1];
      const pts: XZ[] = [], top: number[] = [], foot: number[] = [];
      const put = (i: number, tail: boolean) => {
        const c = b.cols[i], s = stepAt(b, c, k), p = c.path.pt(c.cut[k]);
        let lo: number, hi: number;
        if (s) [lo, hi] = s;
        else if (tail) {
          const near = b.cols[idx[Math.abs(i - i0) < Math.abs(i - i1) ? 0 : idx.length - 1]], q = stepAt(b, near, k)!, o = near.path.pt(near.cut[k]);
          if (Math.hypot(p[0] - o[0], p[1] - o[1]) > 1.8) return;
          lo = q[0]; hi = q[1] - 0.04;
        } else return;
        if (pts.length && Math.hypot(p[0] - pts[pts.length - 1][0], p[1] - pts[pts.length - 1][1]) < 0.05) return;
        pts.push(p); top.push(hi); foot.push(Math.min(lo, hi));
      };
      if (i0 > 0) put(i0 - 1, true);
      for (const i of idx) put(i, false);
      if (i1 < n - 1) put(i1 + 1, true);
      if (pts.length < 2) return;
      const lap = (i: number, j: number) => { const dx = pts[i][0] - pts[j][0], dz = pts[i][1] - pts[j][1], l = Math.hypot(dx, dz) || 1; pts[i] = [pts[i][0] + (dx / l) * 0.06, pts[i][1] + (dz / l) * 0.06]; };
      if (i0 === 0) lap(0, 1);
      if (i1 === n - 1) lap(pts.length - 1, pts.length - 2);
      if (b.side) { pts.reverse(); top.reverse(); foot.reverse(); }
      const line = new Line(pts);
      if (line.len > 0.6) b.walls.push({ line, top, foot, water: b.cols[i0].water, seed: (seed += 13), deep: 0.5, ends: [true, true] });
    };
    for (let i = 0; i < n; i++) {
      const s = stepAt(b, b.cols[i], k);
      if (s && s[1] - s[0] > 0.22) run.push(i); else flush();
    }
    flush();
  }
}


const NORTH_PATH: XZ[] = [[-11.2, -447.6], [-0.5, -450.3], [9.9, -451.4], [23.2, -450.6], [37.1, -448], [42.7, -447.4]];
const SOUTH_PATH: XZ[] = [[-15, -408.2], [19.2, -407.8], [27.7, -407.7], [57.9, -408.6]];
function zAt(p: XZ[], x: number) {
  for (let i = 0; i + 1 < p.length; i++) if (x <= p[i + 1][0]) return lerp(p[i][1], p[i + 1][1], clamp((x - p[i][0]) / (p[i + 1][0] - p[i][0]), 0, 1));
  return p[p.length - 1][1];
}
const northEdge = (x: number) => zAt(NORTH_PATH, x) + 1.5;
const southEdge = (x: number) => zAt(SOUTH_PATH, x) - 1.35;

interface Seam { open: boolean; h: Half; shore: number; rim: number }
const seamY = (S: Seam, d: number) => (d < 0.01 && S.h.riser[SHORE] ? S.h.y[SHORE + 1] : heightOn(S.h, S.shore + Math.min(d, S.rim)));
function seamStep(S: Seam) {
  for (let j = SHORE + 1; j < RIM; j++) if (S.h.o[j + 1] - S.h.o[j] < 0.05 && S.h.y[j + 1] - S.h.y[j] > 0.15) return { d: S.h.o[j] - S.shore, hi: S.h.y[j + 1] };
  return undefined;
}

const RD = RO - 0.25;
const onArc = (a: number): XZ => arc(a, RD - 0.5);
const WEST: XZ[][] = [
  [[3.5, -419.6], [5.6, -418.4], [8.6, -418.2], onArc(2.28)],
  [[5.4, -414.6], [7.2, -415.5], [9.4, -416.1], onArc(2.56)],
  [[6.4, -412.3], [7.9, -413.3], [9.6, -414], onArc(2.82)],
];
const EAST: XZ[][] = [
  [onArc(0.9), [27.6, -419.2], [29.8, -420.6], [31.8, -422.2], [33.8, -424.2], [36, -425.5]],
  [onArc(0.7), [28.3, -417.3], [30.6, -418.3], [32.6, -420], [34.6, -422], [36.4, -423.9], [38, -425]],
  [onArc(0.5), [29, -415.4], [31.4, -416.1], [33.6, -417.8], [35.6, -420.2], [37.4, -422.4], [39, -424.2], [41, -425]],
  [onArc(0.3), [29.8, -413.5], [32.4, -414.2], [34.8, -415.9], [36.8, -418.6], [38.4, -421.2], [40.2, -423.6], [42, -425]],
];
const NORTHEAST: XZ[][] = [
  [[29, -442.5], [30.8, -440.4], [32, -438], [33.2, -435.6], [34.8, -433.2], [36.6, -430.8], [38, -429.5]],
  [[32.5, -442.8], [34, -440.6], [35, -438.2], [36.2, -435.8], [37.8, -433.4], [39.8, -431], [41.5, -429.5]],
];

interface Site { W: number; D: number; banks: Bank[]; look: Lookup; ground(x: number, z: number): number; ends: Wall[] }

function layout(c: Creek): Site {
  const r = c.run, live = (x: number, z: number) => c.grade(x, z), W = r.water(r.len / 2);
  const fixed = sections(r.S, { active: true }, 'lowered');
  const D = live(CX, southEdge(CX)) + 0.04, shelf = W + 0.6, rise = D - shelf - 0.05;
  const deckY = (x: number, z: number) => lerp(D, live(x, z) + 0.02, smooth(CZ + 0.3, southEdge(x), z));
  const look = new Lookup();
  const seams = (side: number): Seam[] => [0, 1].map((e) => {
    const h = fixed[e ? fixed.length - 1 : 0].halves[side];
    return { open: !r.ends[e].closed, h, shore: h.o[SHORE], rim: h.o[RIM] - h.o[SHORE] };
  });

  const shoreAt = (side: number, s: number) => { const q = r.section(s); return across(q.st, (side ? 1 : -1) * q.halves[side].o[SHORE]); };
  const sOfShore = (side: number, x: number) => {
    let a = 0, b = r.len;
    for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (shoreAt(side, m)[0] < x) a = m; else b = m; }
    return a;
  };
  const columns = (side: number, extra: number[], outer: (u: number, p: XZ) => XZ, knee: (p: XZ, o: XZ) => XZ): Col[] => {
    const g = side ? 1 : -1, S = seams(side);
    const E = [0, 1].map((e) => { const q = r.secs[e ? r.secs.length - 1 : 0]; return [across(q.st, g * S[e].shore), across(q.st, g * (S[e].h.o[RIM] + 0.2))]; });
    const ss = [...r.stations(0, r.len, 1), ...extra.map((x) => sOfShore(side, x))].sort((a, b) => a - b);
    const list = ss.filter((s, i) => i === 0 || i === ss.length - 1 || (s - ss[i - 1] > 0.2 && r.len - s > 0.3));
    return list.map((s, i) => {
      const p = shoreAt(side, s), o = outer(s / r.len, p);
      let k = knee(p, o);
      if (i === 0) k = E[0][1]; else if (i === list.length - 1) k = E[1][1];
      else for (const e of [0, 1]) {
        const w = 1 - smooth(0, 10, e ? r.len - s : s);
        if (w > 0) { const along = p[0] - E[e][0][0]; k = [lerp(k[0], E[e][1][0] + along, w), lerp(k[1], E[e][1][1] + (p[1] - E[e][0][1]), w)]; }
      }
      const path = new Line(dedupe([p, k, o], 0.05));
      return { path, len: path.len, water: r.water(s), s, rest: r.len - s, cut: [], rows: [], x: p[0], z: p[1] };
    });
  };

  const S = seams(1);
  const sc = columns(1, [CX - RD - 0.04, CX - RD + 0.04, CX + RD - 0.04, CX + RD + 0.04],
    (u, p) => { const x = u === 0 ? 0.8 : u === 1 ? 40 : clamp(p[0] + 0.9 * (1 - smooth(0, 6, p[0])), 1.2, 39.6); return [x, southEdge(x)]; },
    (p, o) => [lerp(p[0], o[0], 0.4), lerp(p[1], o[1], 0.4)]);
  const arcLine: XZ[] = [[CX - RD, CZ + 3], ...Array.from({ length: 65 }, (_, i) => arc(Math.PI - (i / 64) * Math.PI, RD)), [CX + RD, CZ + 3]];
  const west = WEST.map((p) => [[-2, p[0][1] + 0.8] as XZ, ...curve(p)]), east = EAST.map((p) => curve(p));
  const step0 = S[0].open ? seamStep(S[0]) : undefined;
  const DK = 5, inDeck = (c: Col) => c.cut[DK] < c.len - 1e-6;
  const westW = (c: Col) => smooth(0, 5.5, c.s), eastW = (c: Col) => smooth(0.3, 5, c.rest);
  for (const c of sc) {
    const a = cross(c, arcLine), lim = Number.isNaN(a) ? c.len : a, cut = [0, lim, lim, lim, lim, lim, c.len];
    if (c.x < CX) {
      west.forEach((p, i) => { const d = cross(c, p); cut[i + 2] = Number.isNaN(d) ? lim : Math.min(d, lim); });
      if (step0) { cut[1] = Math.min(cut[2], lerp(step0.d, cut[2], smooth(0, 5.5, c.s))); cut[2] = cut[1]; }
    } else east.forEach((p, i) => {
      let d = cross(c, p);
      if (Number.isNaN(d)) d = c.x > 32 ? 0 : lim;
      d = Math.min(d, lim);
      cut[i + 1] = lerp(0, d, smooth(0, 2.5, c.rest));
    });
    for (let k = 1; k < DK; k++) { cut[k] = Math.max(cut[k], cut[k - 1]); if (cut[k] - cut[k - 1] < 0.2) cut[k] = cut[k - 1]; }
    c.cut = cut;
  }
  const outerY = (c: Col) => live(...c.path.pt(c.len));
  const beside = (x: number, z: number, y: number) => {
    const off = Math.abs(x - CX) - RD;
    return off > -0.5 ? lerp(y, deckY(x, z), (1 - smooth(0, 4, off)) * smooth(CZ - 1.2, CZ + 0.8, z)) : y;
  };
  const openS = (c: Col, d: number, x: number, z: number) => {
    const flat = shelf + 0.08 * smooth(-428, -420, z) + (noise(x / 6, z / 6, 3) - 0.5) * 0.08;
    const ramp = x < CX ? smooth(lerp(-419.5, -416.5, smooth(4, 10, x)), -410, z) : inDeck(c) ? 0 : smooth(-414, -410.2, z);
    let y = lerp(flat, outerY(c), ramp);
    y = lerp(c.water - 0.04, y, smooth(0, Math.min(1.4 + noise(x / 4, 1, 8) * 0.5, Math.max(0.9, c.cut[1])), d));
    return beside(x, z, y);
  };
  const LV = [0, 0.24, 0.47, 0.69, 0.9].map((f) => shelf + 0.05 + f * rise);
  const LVW = [0, 0, 0.3, 0.56, 0.8].map((f) => shelf + 0.05 + f * rise);
  const southY = (k: number) => (c: Col, d: number, x: number, z: number) => {
    if (k === DK) return deckY(x, z);
    let y = openS(c, d, x, z);
    const back = d - c.cut[k];
    if (k > 0 && c.x < CX) {
      const p = WEST[Math.max(0, k - 2)][0], lv = LVW[Math.max(2, k)] + 0.03 * Math.min(back, 2);
      const held = step0 && k <= 2 ? lerp(shelf + 0.05 + 0.3, lv, smooth(5.5, 8.5, x)) : lerp(y, lv, smooth(p[0] + 0.6, p[0] + 1.8, x));
      y = Math.max(y, held);
    }
    else if (k > 0 && c.x >= CX) {
      const low = S[1].open ? lerp(1, clamp((S[1].h.y[3] - shelf) / (0.9 * rise), 0.6, 1), smooth(29, 38, x)) : 1;
      y = Math.max(y, shelf + 0.05 + (LV[k] - shelf - 0.05) * low + 0.03 * Math.min(back, 2) - (k === 1 ? 0.25 * smooth(30, 34, x) : 0));
    }
    if (!inDeck(c)) y = lerp(outerY(c), y, smooth(0, k === 4 ? 3 : 1.5, c.len - d));
    if (c.s < 5.5) {
      let e = S[0].open && d <= S[0].rim ? seamY(S[0], d) : live(x, z);
      if (step0) e = k === 0 ? seamY(S[0], Math.min(d, step0.d - 0.01)) : Math.max(step0.hi, live(x, z));
      y = lerp(e, y, westW(c));
    }
    if (c.rest < 5) {
      const h = S[1].h, e = S[1].open && d <= S[1].rim ? h.y[3] : live(x, z);
      y = lerp(e, y, eastW(c));
    }
    return y;
  };
  const bedS = (k: number) => (c: Col, x: number, z: number, d: number): Surf => {
    if (k === DK) return 'concrete';
    if (k === 0) return 'grass';
    const depth = c.cut[k + 1] - c.cut[k];
    if (x > CX) return k < 4 && c.rest > 1.5 && depth < 5 ? 'bed' : 'grass';
    return k > 0 && depth < 4.5 && x > Math.max(7, WEST[Math.max(0, k - 2)][0][0] + 1.8) ? 'bed' : 'grass';
  };
  const south: Bank = { cols: sc, side: 1, walls: [], layers: [
    { rows: [0, 0.025, 0.06, 0.11, 0.2, 0.32, 0.45, 0.58, 0.7, 0.8, 0.88, 0.95, 1], y: southY(0), ground: bedS(0) },
    ...[1, 2, 3, 4].map((k): Layer => ({ rows: k === 4 ? [0, 0.06, 0.15, 0.3, 0.5, 0.7, 0.85, 1] : [0, 0.2, 0.5, 0.8, 1], y: southY(k), ground: bedS(k), wall: true })),
    { rows: [0, 0.5, 0.78, 0.9, 1], y: southY(5), ground: bedS(5) },
  ] };

  const N = seams(0);
  const corner = northEdge(40), fan = new Line([[22, northEdge(22)], [30, northEdge(30)], [35, northEdge(35)], [40, corner], [40, -440]]);
  const s22 = sOfShore(0, 22) / r.len;
  const nc = columns(0, [],
    (u, p) => (u === 0 ? [0, northEdge(0)] : u <= s22 ? [Math.max(0.4, p[0]), northEdge(p[0])] : fan.pt(((u - s22) / (1 - s22)) * fan.len)),
    (p, o) => [lerp(p[0], o[0], 0.3), lerp(p[1], o[1], 0.3)]);
  const neL = NORTHEAST.map((p) => new Line(curve(p))), ne = neL.map((l) => { const [x, z, dx, dz] = l.at(0); return [[x - dx * 6, z - dz * 6] as XZ, ...l.p]; });
  const nw = (c: Col) => smooth(0, 5, c.s), ew = (c: Col) => smooth(0.3, 5, c.rest);
  for (const c of nc) {
    const cut = [0, c.len, c.len, c.len];
    ne.forEach((p, i) => {
      let d = cross(c, p);
      if (Number.isNaN(d)) d = c.x > NORTHEAST[i][4][0] ? 0 : c.len;
      cut[i + 1] = lerp(0, d, smooth(0, 2.5, c.rest));
    });
    for (let k = 1; k < 3; k++) { cut[k] = Math.max(cut[k], cut[k - 1]); if (cut[k] - cut[k - 1] < 0.25) cut[k] = cut[k - 1]; }
    c.cut = cut;
  }
  const lipN = (c: Col) => c.water + lerp(0.5, 0.65, smooth(5, 30, c.s));
  const openN = (c: Col, d: number) => {
    const t = clamp((d - 0.6) / Math.max(1, c.len - 0.6), 0, 1), hold = smooth(24, 33, c.x);
    return lerp(lipN(c), outerY(c), lerp(0.4 * t + 0.6 * t * t * (3 - 2 * t), 0.3 * t + 0.7 * t * t, hold));
  };
  const topNE = clamp(N[1].open ? N[1].h.y[3] + 0.1 : live(39, -435), W + 2.2, W + 2.6);
  const northY = (k: number) => (c: Col, d: number, x: number, z: number) => {
    let y = openN(c, d);
    if (k > 0) {
      const lv = lerp(W + 0.7, topNE, [0, 0.52, 1][k]);
      y = Math.max(y, lerp(y, lv + 0.03 * Math.min(d - c.cut[k], 2), smooth(1, 2.4, neL[k - 1].project(x, z)[0])));
      y = lerp(outerY(c), y, smooth(0, 3, c.len - d));
    }
    if (c.s < 5) y = lerp(N[0].open && d <= N[0].rim ? seamY(N[0], d) : live(x, z), y, nw(c));
    if (c.rest < 5) {
      const h = N[1].h, e = N[1].open && d <= N[1].rim ? h.y[3] : live(x, z);
      y = lerp(e, y, ew(c));
    }
    return y;
  };
  const north: Bank = { cols: nc, side: 0, walls: [], layers: [0, 1, 2].map((k): Layer => ({
    rows: k === 0 ? [0, 0.06, 0.15, 0.3, 0.5, 0.7, 0.85, 1] : k === 2 ? [0, 0.1, 0.25, 0.45, 0.7, 1] : even(3),
    y: northY(k), wall: true,
    ground: (c, x, z) => (k === 1 && c.cut[k + 1] - c.cut[k] < 4.5 && c.rest > 2 && neL[k - 1].project(x, z)[0] > 3.5 ? 'bed' : 'grass'),
  })) };

  const banks = [north, south];
  for (const b of banks) {
    fillRows(b);
    eachQuad(b, 1, (q, k) => { look.add(q[0], q[1], q[2], b.side * 10 + k); look.add(q[0], q[2], q[3], b.side * 10 + k); });
    wallsOf(b, 17 + b.side * 101);
  }
  const ground = (x: number, z: number) => look.at(x, z)?.[0] ?? live(x, z);

  const ends: Wall[] = [];
  for (const e of [0, 1] as const) {
    if (!r.ends[e].closed) continue;
    const A = nc[e ? nc.length - 1 : 0], B = sc[e ? sc.length - 1 : 0], pts: XZ[] = [], top: number[] = [];
    const crest = (c: Col) => Math.max(c.water + 0.4, ...c.rows.map((q) => q[0][1]).slice(0, c.cut.findIndex((d) => d > 0.5)));
    for (let i = 0; i <= 8; i++) {
      const x = lerp(A.x, B.x, i / 8), z = lerp(A.z, B.z, i / 8);
      pts.push([x, z]); top.push(Math.max(live(x, z), lerp(crest(A), crest(B), i / 8)));
    }
    if (e === 1) { pts.reverse(); top.reverse(); }
    ends.push({ line: new Line(pts), top, foot: top.map(() => A.water - 0.4), water: A.water, seed: 300 + e, deep: 0.6, ends: [true, true] });
  }
  return { W, D, banks, look, ground, ends };
}


function soup(b: Bank, live: (x: number, z: number) => number) {
  const pos: number[] = [], idx: number[] = [];
  const add = (q: V3[]) => { const n = pos.length / 3; for (const p of q) pos.push(p[0], p[1], p[2]); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  eachQuad(b, 1, (q) => add(q));
  for (const [a, e, f, g] of steps(b)) add([a, e, f, g]);
  for (const [a, e] of rim(b)) add([a, e, [e[0], live(e[0], e[2]) - 0.3, e[2]], [a[0], live(a[0], a[2]) - 0.3, a[2]]]);
  return { pos, idx };
}
function steps(b: Bank, all = true): V3[][] {
  const out: V3[][] = [];
  for (let i = 0; i + 1 < b.cols.length; i++) for (let k = all ? 0 : 1; k < b.layers.length - (all || !b.side ? 0 : 1); k++) {
    const A = b.cols[i], B = b.cols[i + 1];
    const lo = (c: Col): V3 => (k ? c.rows[k - 1][c.rows[k - 1].length - 1] : [c.x, c.water - 0.4, c.z]);
    const a = lo(A), e = lo(B), f = B.rows[k][0], g = A.rows[k][0];
    if (Math.abs(g[1] - a[1]) > 0.02 || Math.abs(f[1] - e[1]) > 0.02) out.push([a, e, f, g]);
  }
  return all ? out.concat(sides(b)) : out;
}
function sides(b: Bank): V3[][] {
  const out: V3[][] = [], K = b.layers.length - 1;
  if (!b.side) return out;
  const has = (c: Col) => c.cut[K + 1] - c.cut[K] > 1e-3;
  for (let i = 0; i + 1 < b.cols.length; i++) {
    const A = b.cols[i], B = b.cols[i + 1];
    if (has(A) === has(B)) continue;
    const c = has(A) ? A : B, rows = c.rows[K];
    for (let j = 0; j + 1 < rows.length; j++) out.push([[rows[j][0], rows[j][1] - 1.5, rows[j][2]], [rows[j + 1][0], rows[j + 1][1] - 1.5, rows[j + 1][2]], rows[j + 1], rows[j]]);
  }
  return out;
}
function rim(b: Bank): [V3, V3][] {
  const out: [V3, V3][] = [], n = b.cols.length, K = b.layers.length;
  const last = (c: Col) => c.rows[K - 1][c.rows[K - 1].length - 1];
  for (let i = 0; i + 1 < n; i++) out.push([last(b.cols[i]), last(b.cols[i + 1])]);
  for (const c of [b.cols[0], b.cols[n - 1]]) { const p = c.rows.flat(); for (let i = 0; i + 1 < p.length; i++) if (Math.hypot(p[i][0] - p[i + 1][0], p[i][2] - p[i + 1][2]) > 1e-3) out.push([p[i], p[i + 1]]); }
  return out;
}
function outline(b: Bank): XZ[] {
  const n = b.cols.length, A = b.cols[0].path.p, B = b.cols[n - 1].path.p, end = (c: Col) => c.path.p[c.path.p.length - 1];
  const pick = b.cols.filter((_, i) => i % 2 === 0 || i === n - 1);
  return dedupe([...pick.map((c): XZ => [c.x, c.z]), ...B.slice(1), ...pick.slice().reverse().map(end), ...A.slice(1, -1).reverse()], 0.02);
}

type Sown = { rank: number; at: { kind: Copy['kind']; x: number; y: number; z: number; sx: number; sy: number; sz: number; color?: number } };

function sow(c: Creek, site: Site) {
  const r = c.rng('sow'), shelf: Sown[] = [], treads: Sown[] = [], most = Math.round(120 * clamp(c.scale, 0.5, 1));
  const put = (to: Sown[], rank: number, kind: Copy['kind'], x: number, y: number, z: number, w: number, h: number, color?: number) =>
    to.push({ rank, at: { kind, x, y: y - 0.04, z, sx: w, sy: h, sz: w, ...(color === undefined ? {} : { color }) } });
  const bloom = (k: number) => (k % 2 ? 0xc8a434 : 0xbc84ae);
  const south = site.banks[1];
  for (const col of south.cols) {
    if (col.cut[1] < 2) continue;
    for (let d = 0.9 + r() * 0.8; d < col.cut[1] - 0.7; d += 1.3) {
      const [px, pz] = col.path.pt(d), x = px + (r() - 0.5) * 0.9, z = pz + (r() - 0.5) * 0.6, a = r(), b = r(), hit = site.look.at(x, z);
      if (!hit || hit[1] !== 10 || hit[0] > site.W + 0.95 || x < 0.8 || Math.hypot(x - CX, z - CZ) < RO + 0.9) continue;
      const n = noise(x / 4.5, z / 3.5, 21), rank = n + a * 0.3, y = hit[0], kind = noise(x / 5, z / 5, 33) + (b - 0.5) * 0.25;
      if (kind > 0.66) put(shelf, rank, 'drift_cone', x, y, z, 0.75 + a * 0.2, 0.85 + a * 0.2, bloom(noise(x / 9, z / 9, 5) > 0.4 ? 1 : 0));
      else if (kind > 0.5) put(shelf, rank, 'reed', x, y, z, 1.2 + a * 0.3, 0.7 + a * 0.15);
      else if (kind < 0.4) put(shelf, rank, 'fern', x, y, z, 1.1 + a * 0.3, 0.9 + a * 0.25);
      else put(shelf, rank, 'drift_salvia', x, y, z, 1 + a * 0.2, 0.9 + a * 0.2, 0x6a6290);
    }
  }
  const tufts: number[] = [];
  for (const bank of site.banks) for (let k = 1; k < bank.layers.length; k++) {
    let run = r();
    for (let i = 1; i < bank.cols.length; i++) {
      const col = bank.cols[i], prev = bank.cols[i - 1], d0 = col.cut[k], depth = col.cut[k + 1] - d0;
      const p = col.path.pt(d0), q = prev.path.pt(prev.cut[k]), step = Math.min(2, Math.hypot(p[0] - q[0], p[1] - q[1]));
      if (depth < 1.2) continue;
      for (let t = 0; t < step * (depth - 0.7) * 3; t++) {
        const f = r(), d = d0 + 0.6 + r() * (depth - 0.75), [x0, z0] = col.path.pt(d), [x1, z1] = prev.path.pt(prev.cut[k] + d - d0), a = r(), b = r();
        const x = lerp(x0, x1, f), z = lerp(z0, z1, f);
        if (bank.layers[k].ground(col, x, z, d) !== 'bed') continue;
        const hit = site.look.at(x, z);
        if (hit && hit[1] === bank.side * 10 + k) tufts.push(x, hit[0] - 0.06, z, a < 0.3 ? Tuft.Forb : a < 0.45 ? Tuft.Seeded : Tuft.Grass, b * 40, 0.3 + b * 0.22, 1.5 + a * 0.5, 0.95 + 0.25 * f);
      }
      run += step;
      if (run < 1.5) continue;
      run = 0;
      const d = d0 + Math.min(depth - 0.5, 0.55 + (depth - 0.55) * (0.4 + r() * 0.25)), [x, z] = col.path.pt(d), a = r(), b = r();
      if (bank.layers[k].ground(col, x, z, d) !== 'bed') continue;
      const y = site.ground(x, z), n = noise(x / 4, z / 4, 40 + k), room = clamp((depth - 0.6) / 1.35, 0.75, 1.1);
      if (n > 0.6) put(treads, a, 'drift_cone', x, y, z, room * 0.8, 0.65 + b * 0.1, bloom(k));
      else if (n < 0.4) put(treads, a, 'fern', x, y, z, room, 0.7 + b * 0.15);
      else put(treads, a, 'drift_salvia', x, y, z, room, 0.7 + b * 0.1, 0x6a6290);
    }
  }
  const top = (l: Sown[], n: number) => l.sort((u, v) => v.rank - u.rank).slice(0, n).map((s) => s.at);
  const T = top(treads, Math.round(most * 0.4)), all = [...T, ...top(shelf, most - T.length)];
  if (c.quality === 'low') { all.forEach((s, i) => { if (i % 2 === 0) c.plant('grasses', s.x, s.z, { y: s.y, w: 1, h: 0.7 }); }); }
  else c.copies(all);


  const only = c.M.input.infra?.only;
  if (c.quality !== 'low' && (!only || only.includes('earthworks'))) {
    const g = c.quality === 'medium' ? 0.6 : 0.45;
    for (let x0 = 0.3; x0 < 37; x0 += g) for (let z0 = -431.5; z0 < -415; z0 += g) {
      const x = x0 + r() * g, z = z0 + r() * g, a = r(), b = r(), e = r(), hit = site.look.at(x, z);
      if (!hit || hit[1] !== 10) continue;
      const up = hit[0] - site.W, n = noise(x / 5, z / 4, 61), m = smooth(0.08, 0.35, up) * (1 - smooth(0.8, 1.25, up));
      if (a > m * (0.55 + 0.6 * n) || Math.hypot(x - CX, z - CZ) < RO + 0.2) continue;
      const cell = e < 0.02 ? Tuft.Goldenrod : e < 0.1 ? Tuft.Forb : e < 0.3 ? Tuft.Seeded : Tuft.Grass;
      tufts.push(x, hit[0] - 0.1, z, cell, b * 40, (0.45 + b * 0.35 + n * 0.25) * (0.6 + 0.4 * m), cell >= Tuft.Goldenrod ? 1.1 : 1.3 + a * 0.5, 0.95 + 0.3 * ((b * 7.3) % 1));
    }
    c.draw(20, -425, (o) => {
      if (o.lod) return;
      const out = o.own(SCRUB);
      for (let i = 0; i < tufts.length; i += 8) tuft(out, tufts[i], tufts[i + 1], tufts[i + 2], tufts[i + 3], tufts[i + 4], tufts[i + 5], tufts[i + 6], tufts[i + 7]);
    });
  }
  c.trees((t) => {
    if (t.x < 0 || t.x > 40 || t.z < -450 || t.z > -409) return;
    if (t.id === 't11340' || Math.hypot(t.x - 31.7, t.z + 438.9) < 2.5) { t.move(29, -443.5); return; }
    if (Math.hypot(t.x - CX, t.z - CZ) < RO + 1.5 || site.banks.some((b) => b.walls.some((w) => w.line.project(t.x, t.z)[1] < 1.2))) t.remove();
  });
}

function build(c: Creek) {
  if (c.mode !== 'lowered') return;
  const r = c.run, site = layout(c), live = (x: number, z: number) => c.grade(x, z);
  for (const e of [0, 1] as const) r.ownEnd(e);
  c.clipWalls((x, z) => x > -0.01 && x < 40.01 && z > -450 && z < -409.5);
  c.remove(...c.find(OLD_RAIL));
  for (const b of site.banks) c.reshape({ ring: outline(b), ...soup(b, live), finish: null, edge: null, cutPaths: true, key: 'grass' });

  c.draw(20, -432, (o) => {
    const k = o.flat.paint('ballast', 0xffffff, 0.7, 0.3), secs = r.secs;
    let prev: number[] = [];
    secs.forEach((q, i) => {
      if (o.lod && i % 3 && i < secs.length - 1) return;
      const row = [[0, -0.3], [0, 0], [1, 0], [1, 1.8], [1, -0.3]].map(([s, inn], j) => {
        const h = q.halves[s], soft = h.edge === 'natural', off = Math.max(0, h.o[SHORE] - inn);
        const [x, z] = across(q.st, (s ? 1 : -1) * off);
        const y = j === 0 ? q.level - 0.4 : j === 4 ? q.level - (soft ? 0.05 : 0.4) : j === 3 && !soft ? q.level - 0.5 : h.y[0];
        return k.v(x, y, z, 0, 1, 0, x, z);
      });
      if (prev.length) for (let j = 0; j < 4; j++) k.up(prev[j], prev[j + 1], row[j + 1]), k.up(prev[j], row[j + 1], row[j]);
      prev = row;
    });
  });

  const shade = (b: Bank) => (col: Col, k: number, p: V3) => {
    const rows = col.rows[k], m = rows.length - 1;
    let s = 1;
    if (b.side && k === 0) s -= 0.3 * (1 - smooth(0, 0.4, p[1] - col.water));
    if (k + 1 < b.layers.length) {
      let n = k + 1;
      while (n < b.layers.length - 1 && col.cut[n + 1] - col.cut[n] < 1e-3) n++;
      const up = col.rows[n][0][1] - rows[m][1];
      if (up > 0.15 && col.cut[n + 1] - col.cut[n] > 1e-3) s -= 0.3 * (1 - smooth(0, 1.2, Math.hypot(p[0] - rows[m][0], p[2] - rows[m][2])));
    }
    return s;
  };
  for (const b of site.banks) c.draw(20, -430, (o) => {
    drawBank(o, b, shade(b));
    for (const w of b.walls) stoneWall(o, w);
    const m = o.mid.paint('tinted', 0xffffff, 1, 0.3);
    setC(m, DRESSED, 0.9);
    for (const q of sides(b)) { const g = q[0][0] < CX ? -1 : 1; quad(m, q, [g, 0, 0], q.map((p) => [p[2], p[1]])); }
    const g = o.world.g.use(GROUND.grass, 0xffffff, 0.8, 1);
    if (!o.lod) for (const q of steps(b, false)) {
      const [a, e, f, h] = q, nx = e[2] - a[2], nz = a[0] - e[0], l = Math.hypot(nx, nz);
      if (l < 1e-3 || h[1] - a[1] + f[1] - e[1] < 0.03) continue;
      const sg = b.side ? 1 : -1, ux = (nx / l) * sg, uz = (nz / l) * sg, tall = Math.max(h[1] - a[1], f[1] - e[1]) > 0.3, o2 = tall ? -0.12 : 0;
      const p = q.map((v, i) => [v[0] + ux * o2, v[1] + (i < 2 ? -0.1 : tall ? -0.08 : 0), v[2] + uz * o2]);
      quad(g, p, [ux, 0, uz], p.map((v) => [v[0] + v[2], v[1]]));
    }
    for (const [a, e] of rim(b)) {
      const q = [a, e, [e[0], e[1] - 0.4, e[2]], [a[0], a[1] - 0.4, a[2]]], nx = e[2] - a[2], nz = a[0] - e[0], l = Math.hypot(nx, nz) || 1;
      if (!o.lod) for (const s of [1, -1]) quad(g, q, [(nx / l) * s, 0, (nz / l) * s], q.map((p) => [p[0] + p[2], p[1]]));
    }
  });
  c.draw(CX, CZ - 4, (o) => { veranda(o, site.D, site.ground); for (const w of site.ends) stoneWall(o, w); });
  c.wall(Array.from({ length: 25 }, (_, i): V3 => { const [x, z] = arc((i / 24) * Math.PI, RB); return [x, site.D, z]; }), GUARD, 0.4, 'railing');
  for (const sx of [-1, 1]) { const [x, z] = PIER(sx); c.box(x, site.D - 0.5, z, 0.95, 1.85, 0.95); }
  sow(c, site);
  c.mass(Array.from({ length: 17 }, (_, i) => arc((i / 16) * Math.PI, RO)), site.W, site.D + 1.4);
}

const narrow = (edge: Profile['edge']): Profile => ({ edge, shape: [[0.3, 0.3]], bare: true });

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  free: [0, 1],
  lining: false,
  banks: [
    { side: 'left', mode: 'lowered', profile: narrow('stone') },
    { side: 'right', mode: 'lowered', profile: (at) => narrow(at.x > 34 ? 'stone' : 'natural') },
  ],
  build,
};
