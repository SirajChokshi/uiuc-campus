
import { clamp, hash2, lerp, noise, smooth } from '../../util.ts';
import { groundAt, stretchesOf, type Half, type Section } from '../course.ts';
import { WADE, onHalf, point } from '../field.ts';
import { facing } from '../seams-creek2.ts';
import { RIM, SHORE, quad, surface, type BankAt, type Channel, type Copy, type Creek, type Finish, type Kit, type Profile, type Run, type Segment, type Side, type Sink, type V3, type XZ } from '../kit/index.ts';

const COURSE = 0.2, BLOCK = 0.45, BATTER = 0.12, CAP = 0.36;
const BED: Finish = { layer: 'ballast', k: 0.7 };
const SOIL: Finish = { layer: 'earth', ground: 'mulch', tint: 0xd8d0c0, k: 0.75 };
const SLAB: Finish = { layer: 'concrete', k: 1.05, wear: 0.3 };

const S = stretchesOf('nc-goodwin')[0];
const station = (s: number) => S.reach.st[Math.min(S.i1, S.i0 + Math.round((s / (S.reach.st[S.i1].s - S.reach.st[S.i0].s)) * (S.i1 - S.i0)))];

function curve(K: [number, number][], x: number) {
  if (x <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) if (x <= K[i][0]) {
    const [x0, a] = K[i - 1], [x1, b] = K[i], p = K[Math.max(0, i - 2)], n = K[Math.min(K.length - 1, i + 1)];
    const t = (x - x0) / (x1 - x0), w = x1 - x0, m0 = ((b - p[1]) / (x1 - p[0])) * w, m1 = ((n[1] - a) / (n[0] - x0)) * w;
    return (2 * t ** 3 - 3 * t ** 2 + 1) * a + (t ** 3 - 2 * t ** 2 + t) * m0 + (3 * t ** 2 - 2 * t ** 3) * b + (t ** 3 - t ** 2) * m1;
  }
  return K[K.length - 1][1];
}
const BOW: [number, number][] = [[412, 0], [416, 0.25], [420, 0.65], [426, 0.5], [432, 0.7], [437, 0.55], [442, 0.1], [446, 0]];
const BENCH: [number, number][] = [[406, 1.0], [410, 1.7], [414, 2.4], [419, 2.5], [425, 2.8], [430, 2.4], [436, 2.3], [439.5, 1.9], [442, 1.3]];
const benchAt = (x: number) => (x > 406 && x < 442 ? curve(BENCH, x) : 0);

function north(at: BankAt): Profile {
  const st = station(at.s), shift = Math.max(0, curve(BOW, at.x)), w = benchAt(at.x), shore = at.half + shift;
  const H = Math.max(0.6, groundAt(st, 0, shore + 0.9 + w) - at.level);
  const open = w > 0.05 ? 1 : 0, h1 = open ? Math.min(H * 0.55, -4.66 - at.level) : H;
  const d1 = BATTER * h1, d2 = d1 + CAP, d3 = d2 + w, d4 = d3 + BATTER * (H - h1), d5 = d4 + 0.3 * Math.min(1, w), top = open ? h1 : null;
  return { edge: 'concrete', shift, bare: true, bed: BED, top: SLAB,
    shape: [[d1, top, true], [d2, top, false], [d3, top, false], [d4, null, true], [d5, null, false], [d5 + 0.01, null, false]] };
}
function south(at: BankAt): Profile {
  const H = Math.max(0.6, at.ground - at.level), d1 = BATTER * H, d2 = d1 + CAP;
  return { edge: 'concrete', bare: true, bed: BED, top: SLAB,
    shape: [[d1, null, true], [d2, null, false], [d2, null, false], [d2, null, true], [d2, null, false], [d2 + 0.01, null, false]] };
}

type RGB = [number, number, number];
const lin = (hex: number): RGB => [hex >> 16, (hex >> 8) & 255, hex & 255].map((v) => Math.pow(v / 255, 2.2)) as RGB;
const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const tint = (m: { c: [number, number, number] }, c: RGB, k = 1) => { m.c = [Math.min(255, c[0] * k * 128), Math.min(255, c[1] * k * 128), Math.min(255, c[2] * k * 128)]; };
const CLEAN = lin(0xc4b8a0), WARM = lin(0xb3a184), OLD = lin(0x8a8272), MOSS = lin(0x5d6440), WET = lin(0x4a4636), COPING = lin(0xb5ad9c);

function weather(k: number, s: number, up: number, down: number): RGB {
  const patch = noise(s / 5, up / 2.2, 11 + k), streak = smooth(0.5, 0.8, noise(s / 0.7, 0.5, 21 + k)) * (1 - smooth(0.3, 1.4 + 1.6 * noise(s / 2, 1, 5), down));
  let c = k ? mixc(OLD, CLEAN, 0.3 * patch) : mixc(mixc(CLEAN, WARM, patch), OLD, 0.25 + 0.2 * noise(s / 13, 2, 3));
  c = mixc(c, WET, streak * 0.4);
  const moss = (k ? 0.8 : 0.55) * (1 - smooth(0.2, k ? 2.0 : 1.1, up + (patch - 0.5) * 1.3));
  c = mixc(c, MOSS, clamp(moss + streak * 0.2, 0, 0.85));
  return mixc(c, WET, 0.85 * (1 - smooth(0.05, 0.7, up)));
}

type P = number[];
function face(m: Kit | Sink['world']['g'], q: P[], n: P, uv: number[][], col?: (i: number) => void, ns?: P[]) { quad(m, q, n, uv, ns, col); }
const flatUV = (q: P[]) => q.map((p) => [p[0], p[2]]);
const sideUV = (q: P[], n: P) => q.map((p) => [p[0] * n[2] - p[2] * n[0], p[1]]);
const norm = (v: P) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: P, b: P) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: P, b: P) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function sheet(m: Kit, G: P[][], col: (i: number, j: number) => void) {
  const i0 = m.n, W = G[0].length;
  G.forEach((row, i) => row.forEach((p, j) => {
    const a = G[Math.max(0, i - 1)][j], b = G[Math.min(G.length - 1, i + 1)][j], c = row[Math.max(0, j - 1)], d = row[Math.min(W - 1, j + 1)];
    let n = norm(cross(sub(b, a), sub(d, c)));
    if (n[1] < 0) n = n.map((v) => -v);
    col(i, j);
    m.v(p[0], p[1], p[2], n[0], n[1], n[2], p[0], p[2]);
  }));
  for (let i = 0; i + 1 < G.length; i++) for (let j = 0; j + 1 < W; j++) { const a = i0 + i * W + j, b = a + W; m.up(a, b, b + 1); m.up(a, b + 1, a + 1); }
}

function stone(m: Kit, p: P, r: number, seed: number, flat = 0.55) {
  const n = r > 0.25 ? 7 : 5, a0 = hash2(seed, 1) * 6, ring = (y: number, s: number, t: number) => Array.from({ length: n }, (_, i) => {
    const a = a0 + t + (i / n) * 6.283, q = r * s * (0.8 + 0.4 * hash2(seed, i, 3));
    return [p[0] + Math.cos(a) * q * 1.2, p[1] + y * r * flat * 1.6, p[2] + Math.sin(a) * q * 0.9];
  });
  const g = 0.75 + 0.5 * hash2(seed, 9);
  m.paint('tinted', hash2(seed, 8) > 0.5 ? 0x9a8c78 : 0x8a8274, g, 0.5);
  const A = ring(-0.4, 1, 0), B = ring(0.45, 0.72, 0.3), top = [p[0], p[1] + r * flat * 1.15, p[2]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, d = [A[i][0] - p[0], r * 0.5, A[i][2] - p[2]];
    m.faceTo(A[i], A[j], B[j], B[i], d[0], d[1], d[2]);
    m.tri(B[i], B[j], top, [d[0], r * 2, d[2]]);
  }
}

interface Riser { A: Section; B: Section; k: number; j: number }

function onRiser({ A, B, k, j }: Riser, t: number, y: number, out: number): P {
  const a = A.halves[k], b = B.halves[k];
  const oa = lerp(a.o[j], a.o[j + 1], clamp((y - a.y[j]) / (a.y[j + 1] - a.y[j] || 1), 0, 1)), ob = lerp(b.o[j], b.o[j + 1], clamp((y - b.y[j]) / (b.y[j + 1] - b.y[j] || 1), 0, 1));
  const p = onHalf(A, k, oa - out), q = onHalf(B, k, ob - out);
  return [lerp(p[0], q[0], t), y, lerp(p[1], q[1], t)];
}
const inward = (q: Section, k: number) => { const g = k ? -1 : 1; return [q.st.nx * g, 0, q.st.nz * g]; };

function riser(o: Sink, R: Riser) {
  const { A, B, k, j } = R, a = A.halves[k], b = B.halves[k], N = inward(A, k);
  const ha = a.y[j + 1] - a.y[j], hb = b.y[j + 1] - b.y[j];
  if (ha < 0.01 && hb < 0.01) return;
  const y0 = (t: number) => lerp(a.y[j], b.y[j], t), y1 = (t: number) => lerp(a.y[j + 1], b.y[j + 1], t), lvl = A.level;
  const sOf = (t: number) => lerp(A.s, B.s, t);
  const m = o.mid.paint('tinted', 0xffffff, 1, 0.7), bands = o.lod ? 2 : Math.max(2, Math.ceil(Math.max(ha, hb) / 0.7));
  const back = o.near ? -0.012 : 0;
  for (let i = 0; i < bands; i++) {
    const c = (t: number, v: number) => onRiser(R, t, lerp(y0(t), y1(t), v / bands), back);
    const q = [c(0, i), c(1, i), c(1, i + 1), c(0, i + 1)], T = [0, 1, 1, 0];
    face(m, q, N, q.map((p, n) => [sOf(T[n]), p[1]]), (n) => tint(m, weather(k, sOf(T[n]), q[n][1] - lvl, y1(T[n]) - q[n][1]), o.near ? 0.65 : 0.95));
  }
  if (!o.near) return;
  const len = B.s - A.s, lo = Math.min(a.y[j], b.y[j]), hi = Math.max(a.y[j + 1], b.y[j + 1]), f = o.fine(A.st.x, A.st.z).paint('tinted', 0xffffff, 1, 0.6);
  const along = [A.st.nz, 0, -A.st.nx];
  for (let r = Math.floor(lo / COURSE); r * COURSE < hi; r++) {
    const off = (r & 1) * BLOCK / 2 + hash2(r, k, 5) * 0.04;
    for (let i = Math.floor((A.s - off) / BLOCK); i * BLOCK + off < B.s; i++) {
      const e0 = i * BLOCK + off, e1 = e0 + BLOCK, s0 = Math.max(A.s, e0 + 0.007), s1 = Math.min(B.s, e1 - 0.007);
      if (s1 - s0 < 0.02) continue;
      const t0 = (s0 - A.s) / len, t1 = (s1 - A.s) / len, cut = (t: number, y: number) => clamp(y, y0(t), y1(t));
      const b0 = cut(t0, r * COURSE + 0.006), b1 = cut(t1, r * COURSE + 0.006), u0 = cut(t0, (r + 1) * COURSE), u1 = cut(t1, (r + 1) * COURSE);
      if (u0 - b0 < 0.015 && u1 - b1 < 0.015) continue;
      const h = hash2(i, r, 7 + k * 31 + j), h2 = hash2(i, r, 91 + k), proud = 0.012 + h2 * 0.014, tm = (t0 + t1) / 2, ym = (b0 + u1) / 2;
      const mid = (r + 0.5) * COURSE, at = (t: number, y: number, out: number) => { const p = onRiser(R, t, clamp(mid, y0(t), y1(t)), out); p[1] = y; return p; };
      const col = mixc(weather(k, sOf(tm), ym - lvl, y1(tm) - ym), WARM, h2 > 0.8 ? 0.2 : 0), g = 0.84 + h * 0.28;
      const F = [at(t0, b0, proud), at(t1, b1, proud), at(t1, u1, proud), at(t0, u0, proud)];
      face(f, F, N, [[s0, b0], [s1, b1], [s1, u1], [s0, u0]], (n) => tint(f, col, g * (n < 2 ? 0.93 : 1.02)));
      const L = [F[3], F[2], at(t1, u1, -0.03), at(t0, u0, -0.03)];
      tint(f, col, g * 1.1);
      face(f, L, [0, 1, 0], flatUV(L));
      if (e0 + 0.007 >= A.s) { tint(f, col, g * 0.7); const E = [at(t0, b0, -0.02), F[0], F[3], at(t0, u0, -0.02)]; face(f, E, [-along[0], 0, -along[2]], sideUV(E, along)); }
    }
  }
}

function coping(o: Sink, A: Section, B: Section, k: number, j: number) {
  const a = A.halves[k], b = B.halves[k];
  if (a.o[j + 1] - a.o[j] < 0.01 && b.o[j + 1] - b.o[j] < 0.01) return;
  const N = inward(A, k), lift = 0.025, nose = 0.045, thick = 0.13;
  const P = (t: number, d: number, up: number) => {
    const p = onHalf(A, k, a.o[j] + d), q = onHalf(B, k, b.o[j] + d);
    return [lerp(p[0], q[0], t), lerp(a.y[j], b.y[j], t) + up, lerp(p[1], q[1], t)];
  };
  const W = (t: number) => lerp(a.o[j + 1] - a.o[j], b.o[j + 1] - b.o[j], t);
  const col = k ? mixc(COPING, OLD, 0.55) : COPING, m = o.mid.paint('tinted', 0xffffff, 1, 0.4);
  const slab = (kit: Kit, t0: number, t1: number, up: number, g: number, ends: boolean) => {
    const T = [P(t0, -nose, up), P(t1, -nose, up), P(t1, W(t1), up), P(t0, W(t0), up)];
    tint(kit, col, g); face(kit, T, [0, 1, 0], flatUV(T));
    const F = [P(t0, -nose, up - thick), P(t1, -nose, up - thick), T[1], T[0]];
    tint(kit, col, g * 0.85); face(kit, F, N, sideUV(F, N));
    const U = [P(t0, 0.03, up - thick), P(t1, 0.03, up - thick), F[1], F[0]];
    if (!o.lod) { tint(kit, col, g * 0.6); face(kit, U, [0, -1, 0], flatUV(U)); }
    const K = [P(t0, W(t0), -0.08), P(t1, W(t1), -0.08), T[2], T[3]];
    tint(kit, col, g * 0.8); face(kit, K, [-N[0], 0, -N[2]], sideUV(K, N));
    if (ends) { const E = [F[0], U[0], T[3], T[0]]; tint(kit, col, g * 0.6); face(kit, E, [-A.st.nz, 0, A.st.nx], sideUV(E, [A.st.nz, 0, -A.st.nx])); }
  };
  slab(m, 0, 1, lift - (o.near ? 0.012 : 0), o.near ? 0.6 : 1, false);
  if (!o.near) return;
  const f = o.fine(A.st.x, A.st.z).paint('tinted', 0xffffff, 1, 0.35), L = 0.6, len = B.s - A.s;
  for (let i = Math.floor(A.s / L); i * L < B.s; i++) {
    const s0 = Math.max(A.s, i * L + 0.006), s1 = Math.min(B.s, (i + 1) * L - 0.006);
    if (s1 - s0 > 0.02) slab(f, (s0 - A.s) / len, (s1 - A.s) / len, lift, 0.9 + hash2(i, j, k) * 0.16, i * L >= A.s);
  }
}

const benched = (q: Section) => q.halves[0].o[5] - q.halves[0].o[4] > 0.2 && q.halves[0].y[6] - q.halves[0].y[5] > 0.2;
function filled(q: Section): Section {
  const h = q.halves[0], top = h.y[RIM], d1 = h.o[SHORE] + BATTER * (top - q.level);
  return { ...q, halves: [{ ...h, o: h.o.map((v, i) => (i <= SHORE ? v : i === 3 ? d1 : d1 + CAP + (i === RIM ? 0.01 : 0))), y: h.y.map((v, i) => (i <= SHORE ? v : top)) }, q.halves[1]] };
}
function returns(secs: Section[]): [Section, Section][] {
  const out: [Section, Section][] = [];
  for (let i = 0; i + 1 < secs.length; i++) if (benched(secs[i]) !== benched(secs[i + 1])) out.push(benched(secs[i]) ? [secs[i], secs[i + 1]] : [secs[i + 1], secs[i]]);
  return out;
}

function endReturn(c: Creek, o: Sink, open: Section, shut: Section) {
  const h = open.halves[0], F = filled(open).halves[0], g = open.s > shut.s ? 1 : -1, lo = h.y[4], hi = h.y[RIM];
  const dx = open.st.nz * g, dz = -open.st.nx * g, a = F.o[3], b = h.o[6] + 0.05;
  const at = (d: number, s: number): Section => {
    const [x, z] = onHalf(open, 0, d), half: Half = { ...h, o: [0, 0, 0, BATTER * (hi - lo), BATTER * (hi - lo) + 0.3], y: [lo, lo, lo - 0.05, hi, hi] };
    return { st: { ...open.st, x, z, nx: -dx, nz: -dz }, s, level: open.level, halves: [half, half], seam: 1 };
  };
  const A = at(a, 100), B = at(b + 0.1, 100 + b + 0.1 - a);
  riser(o, { A, B, k: 1, j: 2 });
  const m = o.mid.paint('tinted', 0xffffff, 1, 0.5), [wx, wz] = onHalf(open, 0, h.o[3] - 0.01), [ex, ez] = onHalf(open, 0, a + 0.02);
  tint(m, weather(0, 100, 1, 1), 0.9);
  m.tri([wx, lo - 0.05, wz], [ex, lo - 0.05, ez], [ex, hi, ez], [dx, 0, dz]);
  coping(o, at(a + CAP - 0.01, 100), at(h.o[6], 100 + h.o[6] - a - CAP), 1, 3);
  const P = (q: Section, d: number, y?: number) => { const [x, z] = onHalf(q, 0, d); return [x, y ?? c.grade(x, z), z]; };
  const G = [P(open, F.o[4], hi), P(shut, shut.halves[0].o[4], shut.halves[0].y[RIM]), P(shut, h.o[RIM] + 0.4), P(open, h.o[RIM] + 0.4, hi)];
  face(surface(o, { layer: 'turf', ground: 'grass' }, G[0][0], G[0][2]), G, [0, 1, 0], flatUV(G));
}

function lining(c: Creek, o: Sink, secs: Section[]) {
  const step = o.lod ? 3 : 1;
  for (let i = 0; i + 1 < secs.length; ) {
    let j = Math.min(secs.length - 1, i + step);
    for (let n = i + 1; n <= j; n++) if (benched(secs[n]) !== benched(secs[i])) { j = Math.max(i + 1, n - 1); break; }
    const A0 = secs[i], B0 = secs[j];
    i = j;
    for (const k of [0, 1]) {
      let A = A0, B = B0;
      if (!k && benched(A) !== benched(B)) { if (benched(A)) { endReturn(c, o, A, B); A = filled(A); } else { endReturn(c, o, B, A); B = filled(B); } }
      const a = A.halves[k], b = B.halves[k], N = inward(A, k);
      const bed = [point(A, k, 0), point(B, k, 0), point(B, k, 1), point(A, k, 1)];
      face(o.flat.paint('ballast', 0xffffff, 0.7, 0.3), bed, [0, 1, 0], flatUV(bed));
      const foot = [point(A, k, 1), point(B, k, 1), point(B, k, 2), point(A, k, 2)];
      foot[2][1] += 0.02; foot[3][1] += 0.02;
      tint(o.flat.paint('tinted', 0xffffff, 1, 0.5), WET, 0.8);
      face(o.flat, foot, N, sideUV(foot, N));
      riser(o, { A, B, k, j: 2 });
      coping(o, A, B, k, 3);
      if (a.o[5] - a.o[4] > 0.01 || b.o[5] - b.o[4] > 0.01) {
        const q = [point(A, k, 4), point(B, k, 4), point(B, k, 5), point(A, k, 5)];
        face(surface(o, SOIL, q[0][0], q[0][2]), q, [0, 1, 0], flatUV(q));
      }
      riser(o, { A, B, k, j: 5 });
      coping(o, A, B, k, 6);
      const lip = (q: Section, d: number, up: number) => { const h = q.halves[k], [x, z] = onHalf(q, k, h.o[RIM] + d); return [x, d ? c.grade(x, z) + up : h.y[RIM] + 0.02, z]; };
      const m = o.flat.paint('tinted', 0xffffff, 1, 0.5);
      tint(m, k ? mixc(COPING, OLD, 0.55) : COPING, 0.9);
      for (const q of [[lip(A, 0, 0), lip(B, 0, 0), lip(B, 0.2, 0.03), lip(A, 0.2, 0.03)], [lip(A, 0.2, 0.03), lip(B, 0.2, 0.03), lip(B, 0.4, -0.08), lip(A, 0.4, -0.08)]]) face(m, q, [0, 1, 0], flatUV(q));
    }
  }
}

interface Bar { s0: number; s1: number; side: 0 | 1; w: number; h: number; seed: number }
const BARS: Bar[] = [
  { s0: 3, s1: 19, side: 1, w: 2.6, h: 0.24, seed: 1 },
  { s0: 16, s1: 36, side: 0, w: 3.2, h: 0.3, seed: 2 },
  { s0: 33, s1: 48, side: 1, w: 2.7, h: 0.25, seed: 3 },
  { s0: 45, s1: 56, side: 0, w: 2.1, h: 0.22, seed: 4 },
  { s0: 63, s1: 76, side: 1, w: 2.4, h: 0.24, seed: 5 },
];
const sideOf = (k: number): Side => (k ? 'right' : 'left');
const barW = (B: Bar, s: number) => { const t = clamp((s - B.s0) / (B.s1 - B.s0), 0, 1); return B.w * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.75) * (0.8 + 0.4 * noise(s / 3, B.seed * 7, 3)); };
function barH(B: Bar, s: number, d: number) {
  const w = barW(B, s), u = d / Math.max(w, 0.05), t = clamp((s - B.s0) / (B.s1 - B.s0), 0, 1);
  const crown = B.h * smooth(0, 0.3, t) * smooth(1, 0.65, t) * (0.75 + 0.5 * noise(s / 2.5, d / 2, B.seed));
  return lerp(crown, -0.4, smooth(0.25, 1.2, u)) - 0.4 * (1 - smooth(0, 0.12, Math.min(t, 1 - t)));
}
function barGrid(r: Run, B: Bar, n: number, m: number) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = lerp(B.s0, B.s1, i / n), b = r.bank(s, sideOf(B.side)), w = Math.max(0.3, barW(B, s));
    return Array.from({ length: m + 1 }, (_, j) => { const d = lerp(-0.05, w * 1.2, j / m); return b.at(-d, b.level + barH(B, s, Math.max(0, d))); });
  });
}
function soup(G: P[][]) {
  const pos: number[] = [], idx: number[] = [], W = G[0].length;
  G.forEach((row, i) => row.forEach((p, j) => { pos.push(p[0], p[1], p[2]); if (i && j) { const a = (i - 1) * W + j - 1; idx.push(a, a + W, a + W + 1, a, a + W + 1, a + 1); } }));
  return { pos, idx };
}

export interface Flight { s0: number; s1: number; s2: number; w: number; y0: number; y1: number; out: number; upper: boolean }
const footOf = (r: Run, F: Flight, s: number) => { const b = r.bank(s, 'left'); return F.upper ? b.half.o[5] - b.shore : 0; };
function plan(r: Run, x: number, upper: boolean): Flight {
  const s0 = r.sAt('x', x), land = upper ? 1.3 : 1.6, b0 = r.bank(s0, 'left'), y0 = upper ? b0.half.y[5] : r.water(s0) - WADE;
  let len = upper ? 2 : 4.5, y1 = 0;
  for (let i = 0; i < 3; i++) {
    y1 = Math.max(...[0, land / 2, land].map((d) => r.bank(s0 + len + d, 'left').top)) + 0.03;
    len = (y1 - y0) / 0.58;
  }
  const b = r.bank(s0 + len, 'left');
  return { s0, s1: s0 + len, s2: s0 + len + land, w: upper ? 1.0 : 1.15, y0, y1, out: b.rim - b.shore + 0.25, upper };
}
export const flightOf = (r: Run) => plan(r, 458.5, false);
export const benchFlightOf = (r: Run) => plan(r, 431.5, true);
export const flightPoint = (r: Run, F: Flight, s: number, d: number, y = 0): V3 => r.bank(s, 'left').at(footOf(r, F, s) + d, y);

function flight(c: Creek, r: Run, F: Flight) {
  const P = (s: number, d: number, y: number): V3 => flightPoint(r, F, s, d, y), E = (s: number, y: number) => r.bank(s, 'left').at(F.out, y);
  const yAt = (s: number) => lerp(F.y0, F.y1, clamp((s - F.s0) / (F.s1 - F.s0), 0, 1));
  const { pos, idx } = soup([[P(F.s0, -F.w, F.y0), P(F.s0, 0.4, F.y0)], [P(F.s1, -F.w, F.y1), P(F.s1, 0.4, F.y1)], [P(F.s1, -F.w, F.y1), E(F.s1, F.y1)], [P(F.s2, -F.w, F.y1), E(F.s2, F.y1)]]);
  c.mesh(pos, idx);
  for (let i = 1; i < 6; i++) { const s = lerp(F.s0, F.s2, (i + 0.5) / 6), p = P(s, -F.w / 2 + 0.1, F.y0), h = yAt(lerp(F.s0, F.s2, i / 6)) - F.y0 - 0.05; if (h > 0.2) c.box(p[0], p[1] - 0.2, p[2], (F.s2 - F.s0) / 6, h + 0.2, F.w + 0.2); }
  const m = P((F.s0 + F.s2) / 2, 0, 0), dir = r.centre(F.s0);
  const posts = [lerp(F.s0, F.s1, 0.08), lerp(F.s0, F.s1, 0.54), F.s1, F.s2 - 0.08], rd = -F.w + 0.06;
  if (!F.upper) c.wall([...posts.map((s) => P(s, rd, yAt(s))), P(F.s2 - 0.08, 0.1, F.y1)], 0.95, 0.08, 'railing');
  c.draw(m[0], m[2], (o) => {
    const n = o.lod ? 4 : Math.round((F.y1 - F.y0) / 0.18), lo = F.y0 - 0.4, k = o.mid.paint('concrete', 0xffffff, 0.95, 0.7);
    const up = (q: P[], N: P) => face(k, q, N, N[1] ? flatUV(q) : sideUV(q, N));
    const west = [-dir.dx, 0, -dir.dz], southN = [0, 0, 1];
    for (let i = 0; i < n; i++) {
      const last = i === n - 1, a = lerp(F.s0, F.s1, i / n), z = last ? F.s2 : lerp(F.s0, F.s1, (i + 1) / n), y = yAt(lerp(F.s0, F.s1, (i + 0.5) / n)) + (last ? (F.y1 - F.y0) / n / 2 : 0);
      const prev = i ? yAt(lerp(F.s0, F.s1, (i - 0.5) / n)) : lo, back = (s: number, h: number) => (last ? E(s, h) : P(s, 0.4, h));
      k.shade(0xe8e0d0, 0.85); up([P(a, -F.w, y), P(z, -F.w, y), back(z, y), back(a, y)], [0, 1, 0]);
      k.shade(0xe8e0d0, 0.7); up([P(a, -F.w, prev), back(a, prev), back(a, y), P(a, -F.w, y)], west);
      const S2 = [P(a, -F.w, lo), P(z, -F.w, lo), P(z, -F.w, y - 0.08), P(a, -F.w, y - 0.08)], lvl = r.water(a);
      const side = o.mid.paint('tinted', 0xffffff, 1, 0.55);
      face(side, S2, southN, sideUV(S2, southN), (v) => tint(side, weather(0, a, S2[v][1] - lvl, 1), o.near ? 0.55 : 0.95));
      k.paint('concrete', 0xe8e0d0, 0.75, 0.7); up([P(a, -F.w, y - 0.08), P(z, -F.w, y - 0.08), P(z, -F.w, y), P(a, -F.w, y)], southN);
      if (o.near) {
        const f = o.fine(m[0], m[2]).paint('tinted', 0xffffff, 1, 0.45);
        for (let row = Math.floor(Math.max(lvl, F.y0) / COURSE); row * COURSE < y - 0.1; row++) for (let n2 = Math.floor((a - (row & 1) * 0.225) / BLOCK); n2 * BLOCK + (row & 1) * 0.225 < z; n2++) {
          const e = n2 * BLOCK + (row & 1) * 0.225, u = Math.max(a, e + 0.007), w = Math.min(z, e + BLOCK - 0.007), b0 = row * COURSE + 0.006, b1 = Math.min(y - 0.08, (row + 1) * COURSE);
          if (w - u < 0.02 || b1 - b0 < 0.02) continue;
          const Q = [P(u, -F.w - 0.015, b0), P(w, -F.w - 0.015, b0), P(w, -F.w - 0.015, b1), P(u, -F.w - 0.015, b1)], col = weather(0, u, b0 - lvl, 1), gg = 0.86 + hash2(n2, row, 3) * 0.26;
          face(f, Q, southN, sideUV(Q, southN), (v) => tint(f, col, gg * (v < 2 ? 0.93 : 1.02)));
        }
      }
      if (last) { k.shade(0xe8e0d0, 0.7); up([P(z, -F.w, lo), back(z, lo), back(z, y), P(z, -F.w, y)], [dir.dx, 0, dir.dz]); }
    }
    if (F.upper) return;
    const g = o.mid.paint('steel', 0xa4a8a8, 1, 0.25), d = rd, H = 0.95;
    for (const s of posts) g.tube(P(s, d, yAt(s) - 0.1), P(s, d, yAt(s) + H), 0.025, o.lod ? 4 : 6);
    for (const h of o.lod ? [H] : [H, H * 0.5]) for (let i = 0; i + 1 < posts.length; i++) g.tube(P(posts[i], d, yAt(posts[i]) + h), P(posts[i + 1], d, yAt(posts[i + 1]) + h), 0.022, o.lod ? 4 : 6);
    g.tube(P(F.s2 - 0.08, d, F.y1 + H), P(F.s2 - 0.08, 0.1, F.y1 + H), 0.022, 6);
    g.tube(P(F.s2 - 0.08, 0.1, F.y1), P(F.s2 - 0.08, 0.1, F.y1 + H), 0.025, 6);
  });
}

function guard(c: Creek, line: V3[]) {
  c.wall(line, 1.07, 0.12, 'railing');
  c.draw(line[0][0], line[0][2], (o) => {
    const k = o.mid.paint('painted', 0x7a8e7e, 1, 0.25), up = (p: V3, h: number) => [p[0], p[1] + h, p[2]];
    for (const p of line) k.tube(up(p, -0.05), up(p, 1.07), 0.028, o.lod ? 4 : 6);
    for (const h of o.lod ? [1.07] : [1.07, 0.53]) k.pipe(line.map((p) => up(p, h)), h > 1 ? 0.03 : 0.024, o.lod ? 4 : 6);
  });
}

 
const SPAN = 2.1, TUNNEL = 1.3;
const W0 = S.reach.st[S.i0];
const west = (o: number, back: number): XZ => [+(W0.x + W0.nx * o - W0.nz * back).toFixed(3), +(W0.z + W0.nz * o + W0.nx * back).toFixed(3)];

function intoCulvert(ch: Channel): Partial<Channel> {
  const ring = ch.outline[0], along = (p: XZ) => (p[0] - W0.x) * W0.nz - (p[1] - W0.z) * W0.nx, across = (p: XZ) => (p[0] - W0.x) * W0.nx + (p[1] - W0.z) * W0.nz;
  const i = ring.findIndex((p, n) => Math.abs(along(p)) < 0.01 && Math.abs(along(ring[(n + 1) % ring.length])) < 0.01);
  if (i < 0) return {};
  const g = Math.sign(across(ring[i])), mouth = [west(g * SPAN, 0), west(g * SPAN, TUNNEL), west(-g * SPAN, TUNNEL), west(-g * SPAN, 0)];
  return { outline: [[...ring.slice(0, i + 1), ...mouth, ...ring.slice(i + 1)]], course: [{ ...ch.course[0], at: west(0, TUNNEL) }, ...ch.course],
    covers: [{ outline: [west(-SPAN - 0.5, 0), west(SPAN + 0.5, 0), west(SPAN + 0.5, TUNNEL), west(-SPAN - 0.5, TUNNEL)], under: W0.level + 1.8, top: W0.level + 3.4 }] };
}

function headwall(c: Creek, r: Run, end: 0 | 1) {
  r.ownEnd(end);
  const q = r.secs[end ? r.secs.length - 1 : 0], g = end ? -1 : 1, dx = q.st.nz * g, dz = -q.st.nx * g, lvl = q.level;
  const L = q.halves[0], R = q.halves[1], o0 = -L.o[RIM] - 0.1, o1 = R.o[RIM] + 0.1, hw = SPAN;
  const D = end ? 0.9 : 0.25, deep = end ? 0.9 : TUNNEL + 0.25;
  const P = (o: number, f: number, y: number): V3 => [q.st.x + q.st.nx * o + dx * (f + D), y, q.st.z + q.st.nz * o + dz * (f + D)];
  const xz = (o: number, f: number): XZ => { const p = P(o, f, 0); return [p[0], p[2]]; };
  const ground = (o: number, f: number) => c.grade(...xz(o, f));
  const top = Math.max(L.y[RIM], R.y[RIM], ground(0, -0.5)) + 0.06, rear = end ? -deep - 0.3 : -0.6;
  const crown = Math.min(lvl + 2.15, top - 0.55), spring = crown - 0.6, arch = (o: number) => spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - (o / hw) ** 2));
  const yaw = Math.atan2(dx, dz), lo = lvl - 0.7;
  for (const [a, b] of [[o0, -hw], [hw, o1]]) { const p = P((a + b) / 2, -0.2, lo); c.box(p[0], lo, p[2], b - a, top - lo, 0.4, yaw); }
  if (!end) {
    c.reshape({ ring: [xz(-hw - 0.1, -deep - 0.1), xz(hw + 0.1, -deep - 0.1), xz(hw + 0.1, -D + 0.05), xz(-hw - 0.1, -D + 0.05)], y: lvl - 0.35, finish: BED, edge: null, trees: false });
    const G = [-hw - 0.2, 0, hw + 0.2].map((o) => [rear + 0.05, -1, -deep - 0.2].map((f) => P(o, f, ground(o, f) + 0.005)));
    const { pos, idx } = soup(G);
    c.mesh(pos, idx);
    c.draw(q.st.x, q.st.z, (o) => {
      const m = surface(o, { layer: 'turf', ground: 'grass' }, q.st.x, q.st.z);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { const t = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]]; face(m, t, [0, 1, 0], flatUV(t)); }
    });
  }
  c.platform([xz(o0, rear), xz(o1, rear), xz(o1, 0), xz(o0, 0)], top);
  const N = [dx, 0, dz], X = [q.st.nx, 0, q.st.nz];
  const rail = [P(o0 + 0.2, -0.2, top), P(o1 - 0.2, -0.2, top)];
  if (!end) c.wall(rail, 1.07, 0.12, 'railing');
  c.draw(q.st.x, q.st.z, (o) => {
    const k = o.mid.paint('concrete', 0xffffff, 1, 0.85), n = o.lod ? 6 : 16;
    const grime = (p: P) => { const t = smooth(lvl, lvl + 1.4, p[1]), v = 0.72 + 0.3 * noise(p[2] / 0.8, p[1] / 3, 6); k.shade(t < 0.5 ? 0xb4b8a0 : 0xdcdcd6, (0.5 + 0.32 * t) * v); };
    const F = (pts: P[], nrm: P) => face(k, pts, nrm, nrm[1] ? flatUV(pts) : sideUV(pts, nrm), (i) => grime(pts[i]));
    for (const [a, b] of [[o0, -hw], [hw, o1]]) for (const [y0, y1] of [[lo, lvl + 1.2], [lvl + 1.2, top]]) F([P(a, 0, y0), P(b, 0, y0), P(b, 0, y1), P(a, 0, y1)], N);
    const os = Array.from({ length: n + 1 }, (_, i) => lerp(-hw, hw, i / n));
    const inner = o.flat.paint('concrete', 0xffffff, 1, 0.6);
    const dark = (pts: P[], nrm: P, f: number[]) => face(inner, pts, nrm, sideUV(pts, nrm), (i) => inner.shade(0xffffff, lerp(0.02, 0.45, (1 + f[i] / deep) ** 2)));
    for (let i = 0; i < n; i++) {
      const a = os[i], b = os[i + 1];
      F([P(a, 0, arch(a)), P(b, 0, arch(b)), P(b, 0, top), P(a, 0, top)], N);
      dark([P(a, -deep, arch(a)), P(b, -deep, arch(b)), P(b, 0, arch(b)), P(a, 0, arch(a))], [0, -1, 0], [-deep, -deep, 0, 0]);
      inner.shade(0xffffff, 0.04);
      const back = [P(a, -deep + 0.02, lo), P(b, -deep + 0.02, lo), P(b, -deep + 0.02, arch(b)), P(a, -deep + 0.02, arch(a))];
      face(inner, back, N, sideUV(back, N));
    }
    for (const s of [-1, 1]) {
      const w = s * hw, inw = [-X[0] * s, 0, -X[2] * s], outw = [X[0] * s, 0, X[2] * s];
      dark([P(w, -deep, lo), P(w, 0, lo), P(w, 0, spring), P(w, -deep, spring)], inw, [-deep, 0, 0, -deep]);
      const e = s < 0 ? o0 : o1;
      F([P(e, rear, lo), P(e, 0, lo), P(e, 0, top), P(e, rear, top)], outw);
    }
    F([P(o0, rear, top), P(o1, rear, top), P(o1, 0, top), P(o0, 0, top)], [0, 1, 0]);
    F([P(o0, rear, top - 1), P(o1, rear, top - 1), P(o1, rear, top), P(o0, rear, top)], [-dx, 0, -dz]);
    if (!o.lod) { k.shade(0xdcdcd6, 0.85); k.strut(P(o0 - 0.04, rear / 2, top - 0.08), P(o1 + 0.04, rear / 2, top - 0.08), -rear + 0.1, 0.2, 0.02); }
    if (!end) {
      const s = o.mid.paint('painted', 0x7a8e7e, 1, 0.25), posts = 4, at = (i: number, h: number) => P(lerp(o0 + 0.25, o1 - 0.25, i / posts), -0.2, top + h);
      for (let i = 0; i <= posts; i++) { s.tube(at(i, 0), at(i, 1.07), 0.03, o.lod ? 4 : 8); if (!o.lod) s.strut(at(i, 0), at(i, 0.05), 0.16, 0.16); }
      for (const h of o.lod ? [1.07] : [1.07, 0.72, 0.37]) s.tube(at(0, h), at(posts, h), h > 1 ? 0.03 : 0.022, o.lod ? 4 : 8);
    }
  });
}

type Kind = Copy['kind'];
function planting(c: Creek, r: Run, flights: Flight[]) {
  const R = c.rng('plant'), list: Parameters<Creek['copies']>[0] = [], gap = 1 / clamp(c.scale, 0.5, 1.15);
  const put = (kind: Kind, p: P, s: number, o: Partial<Copy> = {}) => list.push({ kind, x: p[0], y: p[1] - 0.03, z: p[2], scale: s, ...o });
  const GOLD = 0xc8a434;
  const clear = (s: number, upper?: boolean) => !flights.some((F) => (upper === undefined || F.upper === upper) && s > F.s0 - 1 && s < F.s2 + 0.8);

  for (let s = 4; s < 44; s += 0.95 * gap) {
    const t = s + R() * 0.6, b = r.bank(t, 'left'), h: Half = b.half, d0 = h.o[4] - b.shore, d1 = h.o[5] - b.shore, w = d1 - d0;
    if (w < 0.8 || !clear(t, true) || !benched(r.section(t - 0.8)) || !benched(r.section(t + 0.8))) continue;
    const y = h.y[4];
    for (let d = d0 + 0.45 + R() * 0.3; d < d1 - 0.2; d += (0.8 + R() * 0.4) * gap) {
      const u = (d - d0) / w, p = b.at(Math.min(d1 - 0.3, d), y), n = noise(t / 5, d / 2.5, 4), v = 0.7 + R() * 0.6;
      if (R() < 0.7) put('cover', p, Math.min(0.75, w / 2.6), { sy: 1.8 });
      if (u > 0.55 && w > 1.8 && n > 0.55 && R() < 0.5) put('viburnum', b.at(d1 - 0.55, y), 0.6 * v, { sy: 0.75 * v });
      else if (n < 0.5) put('reed', p, (0.55 + 0.35 * u) * v);
      else if (n < 0.7) put('fern', p, 1.1 * v);
      else if (n < 0.8) put('fountain', p, 0.9 * v);
      else put('cone', p, 1.1 * v, { color: GOLD });
    }
  }

  for (const B of BARS) for (let s = B.s0 + 1.2; s < B.s1 - 1.2; s += (0.55 + R() * 0.4) * gap) {
    const w = barW(B, s);
    for (let d = 0.3 + R() * 0.3; d < w * 0.75; d += (0.55 + R() * 0.4) * gap) {
      const t = s + (R() - 0.5) * 0.5, h = barH(B, t, d), n = noise(t / 3, d / 2, B.seed + 40), v = 0.6 + R() * 0.5;
      if (h < 0.08 || n < 0.25 + (d / w) * 0.4) continue;
      const b = r.bank(t, sideOf(B.side)), p = b.at(-d, b.level + h - 0.04);
      if (R() < 0.3) put('cover', p, 0.45, { sy: 1.8 });
      if (n > 0.45) put('reed', p, 0.7 * v); else put('fountain', p, 0.75 * v);
    }
  }

  for (let s = 7; s < 38; s += (1.2 + R() * 1.6) * gap) {
    const t = s, b = r.bank(t, 'left'), rim = b.rim - b.shore, n = noise(t / 5, 3, 8), v = 0.7 + R() * 0.5;
    if (!clear(t) || n < 0.3) continue;
    const p = b.at(rim + 0.7 + R() * 0.8);
    p[1] = c.ground(p[0], p[2]);
    const zn = c.M.zones.at(p[0], p[2]);
    if (c.M.F.inBuilding(p[0], p[2], 0.7) || c.onWay(p[0], p[2], 0.8) || (zn && !zn.water)) continue;
    if (n > 0.42) put('viburnum', p, 0.9 * v, { sy: 0.75 * v + 0.2 });
  }

  for (const x of [414, 436, 455]) {
    const b = r.bank(r.sAt('x', x), 'right'), h = b.top - b.level;
    put('ivy_wide', b.at(BATTER * h * 0.5 - 0.06, b.level + 0.25), 1, { yaw: 0, sx: 0.9 + R() * 0.5, sy: (h - 0.2) / 3.3, sz: 1 });
  }
  c.copies(list);

  c.trees((t) => {
    const l = r.locate(t.x, t.z);
    if (l.o > 0 || l.s <= 0 || l.s >= r.len) return;
    const b = r.bank(l.s, 'left'), need = b.rim + 1.1;
    if (-l.o < need) { const p = r.at(l.s, -need); t.move(p[0], p[2]); }
  }, 10);
  for (const [x, h] of [[420.2, 6], [427, 5.5]]) { const b = r.bank(r.sAt('x', x), 'left'), p = r.at(b.s, -b.rim - 1.3); c.tree(p[0], p[2], { species: 'redbud', height: h }); }
}

function build(c: Creek) {
  if (c.mode !== 'lowered') return;
  const r = c.run, flights = [flightOf(r), benchFlightOf(r)], last = r.secs.length - 1;
  c.clearWalls(4);
  for (let i = 0; i < last; i += 10) {
    const part = r.secs.slice(i, Math.min(last, i + 10) + 1), m = part[part.length >> 1].st;
    c.draw(m.x, m.z, (o) => lining(c, o, part));
  }
  for (const [open, shut] of returns(r.secs)) {
    const h = open.halves[0], F = filled(open).halves[0], P = (q: Section, d: number, y: number) => { const [x, z] = onHalf(q, 0, d); return [x, y, z]; };
    const { pos, idx } = soup([[P(open, F.o[3], h.y[RIM]), P(open, h.o[RIM] + 0.3, h.y[RIM])], [P(shut, shut.halves[0].o[3], shut.halves[0].y[RIM]), P(shut, h.o[RIM] + 0.3, c.grade(...onHalf(shut, 0, h.o[RIM] + 0.3)))]]);
    c.mesh(pos, idx);
    const m = P(open, (F.o[3] + h.o[RIM]) / 2, h.y[4]), n = P(shut, (F.o[3] + h.o[RIM]) / 2, 0);
    c.box((m[0] + n[0]) / 2, h.y[4] - 0.2, (m[2] + n[2]) / 2, Math.abs(n[0] - m[0]), h.y[RIM] - h.y[4] + 0.1, h.o[RIM] - F.o[3]);
  }
  headwall(c, r, 0);
  if (r.ends[1].closed) headwall(c, r, 1);
  for (const F of flights) flight(c, r, F);
  guard(c, r.stations(r.sAt('x', 472.5), r.len, 2.5).map((s) => { const b = r.bank(s, 'right'); return b.at(b.half.o[3] - b.shore + 0.18, b.top + 0.02); }));

  for (const B of BARS) {
    const { pos, idx } = soup(barGrid(r, B, 10, 4));
    c.mesh(pos, idx);
    const m = r.centre((B.s0 + B.s1) / 2);
    c.draw(m.x, m.z, (o) => {
      const G = barGrid(r, B, o.lod ? 6 : 18, o.lod ? 2 : 6), k = o.flat.paint('ballast', 0xffffff, 1, 0.4);
      sheet(k, G, (i, j) => {
        const p = G[i][j], h = p[1] - r.water(lerp(B.s0, B.s1, i / (G.length - 1))), n = noise(p[0] / 3, p[2] / 3, 5);
        const grown = smooth(0.1, 0.2, h) * (0.6 + 0.4 * n);
        k.shade(grown > 0.45 ? 0xa8b080 : 0xf0e2c8, (0.6 + 0.8 * smooth(-0.05, 0.08, h) - 0.45 * grown) * (0.85 + 0.3 * noise(p[0] / 1.3, p[2] / 1.3, 9)));
      });
      if (o.lod) return;
      const R = c.rng(`stones${B.seed}`);
      for (let i = 0; i < 70; i++) {
        const s = lerp(B.s0 + 0.5, B.s1 - 0.5, R()), d = barW(B, s) * (0.5 + R() * 0.45), b = r.bank(s, sideOf(B.side)), big = i < 4;
        const p = b.at(-d, b.level + barH(B, s, d)), size = big ? 0.16 + R() * 0.1 : 0.06 + R() * 0.1;
        if (big) stone(o.mid, p, size, B.seed * 100 + i); else if (o.near) stone(o.fine(p[0], p[2]), p, size, B.seed * 100 + i);
      }
    });
  }
  for (const x of [422, 445, 461]) {
    const s = r.sAt('x', x), b = r.bank(s, 'right'), y = b.level + 0.9, d = BATTER * 0.9;
    c.draw(b.x, b.z, (o) => {
      if (o.lod) return;
      o.mid.paint('concrete', 0xffffff, 0.85, 0.6).tube(b.at(d + 0.1, y), b.at(d - 0.13, y), 0.2, 12);
      const ring = (rad: number, e: number) => Array.from({ length: 12 }, (_, i) => r.bank(s + Math.cos(i / 1.91) * rad, 'right').at(d - e, y + Math.sin(i / 1.91) * rad));
      facing(o.mid, ring(0.2, 0.13), [0, 0, -1]);
      facing(o.flat.paint('matte', 0x101010, 0.5, 0), ring(0.15, 0.14), [0, 0, -1]);
    });
  }
  planting(c, r, flights);
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  exits: false,
  guards: false,
  banks: [{ side: 'left', mode: 'lowered', profile: north }, { side: 'right', mode: 'lowered', profile: south }],
  water: { depth: 0.35, speed: 0.3, rough: 0.22, channel: intoCulvert },
  build,
};
