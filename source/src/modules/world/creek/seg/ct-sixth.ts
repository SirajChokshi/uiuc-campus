

import { capOf, iBeam, type Kit, type V } from '../../infra/kit.ts';
import { drum, fabric, spin } from '../../infra/power/geom.ts';
import { L as LAYER } from '../../surfaces.ts';
import { area, clamp, dist, edgeDist, hash2, inRing, lerp, miters, noise, rng, smooth } from '../../util.ts';
import { footing } from '../seams-creek2.ts';
import { surface, type Channel, type Copy, type Creek, type Finish, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';


const alley = (x: number) => -380.25 - ((x + 265.6) * 1.9) / 109.8;
const pantry = (x: number) => -387.5 - ((x + 264.1) * 0.4) / 17.8;
const lot = (x: number) => (x < -219.6 ? lerp(-390.8, -390.6, (x + 245.4) / 25.8) : -390.6 - ((x + 219.6) * 10.4) / 19.2);
const walk = (z: number) => -264.85 + (z + 378) * 0.0216;

const dirOf = (a: XZ, b: XZ): XZ => { const l = dist(a, b); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const mix2 = (a: XZ, b: XZ, t: number): XZ => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
function cross(a: XZ, b: XZ, c: XZ, d: XZ): XZ {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / (rx * sz - rz * sx);
  return [a[0] + rx * t, a[1] + rz * t];
}

const B0: XZ = [-210.3, -387.8], BD = dirOf(B0, [-192.3, -399.5]), BN: XZ = [BD[1], -BD[0]];
const F = (t: number, o: number): XZ => [B0[0] + BD[0] * t + BN[0] * o, B0[1] + BD[1] * t + BN[1] * o];
const tOf = (p: XZ) => (p[0] - B0[0]) * BD[0] + (p[1] - B0[1]) * BD[1];

const X0 = -263.7, SO = 0.6, NO = 5.2;
const T0 = 0.8, T1 = 6.2, T2 = 10.2, LIPO = SO + 1.7;

const sLine = (x: number): XZ => [x, alley(x) - 0.62];
const nLine = (x: number): XZ => [x, alley(x) - 0.62 - 5.0];
const SOUTH: XZ[] = [sLine(X0), cross(sLine(X0), sLine(-200), F(0, SO), F(1, SO)), F(T2, SO)];
const NORTH: XZ[] = [nLine(X0), cross(nLine(X0), nLine(-200), F(0, NO), F(1, NO)), F(T2, NO)];

const WATER = -4.6, DEPTH = 0.2, FLOOR = WATER - DEPTH, BED = WATER - 0.45;
const LEDGE = 0.85, LEDGE_Y = WATER + 1.2, LEDGE_X = -245.2;
const PILE = 0.26, CAP_H = 0.38, CAP_W = 0.62, CURB_W = 0.36, CUT = 0.32;

interface Path { p: XZ[]; m: XZ[]; s: number[]; len: number }
function path(p: XZ[], out: 1 | -1): Path {
  const s = [0];
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + dist(p[i - 1], p[i]));
  return { p, s, len: s[s.length - 1], m: miters(p).map((m): XZ => [m[0] * out, m[1] * out]) };
}
const segOf = (w: Path, s: number) => { let i = 0; while (i < w.p.length - 2 && s > w.s[i + 1]) i++; return i; };
const dirAt = (w: Path, s: number) => { const i = segOf(w, s); return dirOf(w.p[i], w.p[i + 1]); };
function outAt(w: Path, s: number): XZ { const d = dirAt(w, s), m = w.m[segOf(w, s)], sg = -d[1] * m[0] + d[0] * m[1] > 0 ? 1 : -1; return [-d[1] * sg, d[0] * sg]; }
function on(w: Path, s: number, o = 0): XZ {
  const i = segOf(w, s), t = (s - w.s[i]) / (w.s[i + 1] - w.s[i]);
  const a = w.p[i], b = w.p[i + 1], ma = w.m[i], mb = w.m[i + 1];
  if (o === 0) return mix2(a, b, t);
  const n = outAt(w, s), q = mix2(a, b, t);
  if (Math.abs(t) < 1e-6) return [a[0] + ma[0] * o, a[1] + ma[1] * o];
  if (Math.abs(t - 1) < 1e-6) return [b[0] + mb[0] * o, b[1] + mb[1] * o];
  return [q[0] + n[0] * o, q[1] + n[1] * o];
}
const P3 = (p: XZ, y: number): V3 => [p[0], y, p[1]];
const Q = (w: Path, s: number, o: number, y: number) => P3(on(w, s, o), y);
function stations(w: Path, s0: number, s1: number, step: number) {
  const cuts = [s0, ...w.s.filter((s) => s > s0 + 0.05 && s < s1 - 0.05), s1], out = [s0];
  for (let i = 0; i + 1 < cuts.length; i++) { const n = Math.max(1, Math.ceil(Math.abs(cuts[i + 1] - cuts[i]) / step)); for (let k = 1; k <= n; k++) out.push(lerp(cuts[i], cuts[i + 1], k / n)); }
  return out;
}

const NP = path(NORTH, -1), SP = path(SOUTH, 1);
const sT = (w: Path, t: number) => w.s[1] + (t - tOf(w.p[1]));
const LEDGE_S = LEDGE_X - X0;
const LOW = path([on(SP, LEDGE_S, -LEDGE), cross(on(SP, 0, -LEDGE), on(SP, 1, -LEDGE), F(0, SO + LEDGE), F(1, SO + LEDGE)), F(T2, SO + LEDGE)], 1);
const WP = path([SOUTH[0], NORTH[0]], -1);

const grow = (r: XZ[], o: number): XZ[] => { const n = r.length, m = miters([r[n - 1], ...r, r[0]]).slice(1, n + 1); return r.map((p, i) => [p[0] - m[i][0] * o, p[1] - m[i][1] * o]); };
export const OUTLINE: XZ[] = [...NORTH, ...[...SOUTH].reverse()];
const JAMB = 0.5, BARREL = 5;
const SHORE: XZ[] = [on(WP, WP.len - JAMB, BARREL), on(WP, WP.len - JAMB), ...NORTH, LOW.p[2], LOW.p[1], LOW.p[0], on(SP, LEDGE_S), SOUTH[0], on(WP, JAMB), on(WP, JAMB, BARREL)];
const DECK: XZ[] = [F(T0, -0.4), F(T0, LIPO), F(T1, LIPO), F(T1, NO + CAP_W), F(T2 + 0.4, NO + CAP_W), F(T2 + 0.4, -0.4)];


interface Stair { s0: number; s1: number; y1: number; n: number }
interface Bar { s0: number; s1: number; w: number; h: number; seed: number }
interface Site {
  ground: (x: number, z: number) => number;
  north: (s: number) => number;
  south: (s: number) => number;
  west: (s: number) => number;
  deck: (t: number) => number;
  struts: number[];
  stair: Stair;
  bars: Bar[];
  curbs: [XZ, XZ, XZ][];
}

function grade(w: Path, ground: Site['ground'], rise: number, span: number) {
  const ss = stations(w, 0, w.len, span);
  const g = (s: number) => { let v = -Infinity; for (const o of [0.5, 1.2]) { const p = on(w, s, o); v = Math.max(v, ground(p[0], p[1])); } return v; };
  const y = ss.map((s) => { let v = 0; for (let k = -2; k <= 2; k++) v += g(clamp(s + k, 0, w.len)); return Math.max(v / 5 + rise, g(s) + 0.12); });
  for (let i = 0; i + 1 < ss.length; i++) for (let k = 1; k < 8; k++) {
    const t = k / 8, lack = g(lerp(ss[i], ss[i + 1], t)) + 0.1 - lerp(y[i], y[i + 1], t);
    if (lack > 0) { y[i] += lack * (1 - t) * 1.4; y[i + 1] += lack * t * 1.4; }
  }
  return { ss, y };
}
const along = (ss: number[], y: number[]) => (s: number) => { let i = 0; while (i < ss.length - 2 && s > ss[i + 1]) i++; return lerp(y[i], y[i + 1], clamp((s - ss[i]) / (ss[i + 1] - ss[i]), 0, 1)); };

const STAIR_W = 1.1, GOING = 0.3, STAIR_O = -0.1;

function layout(ground: Site['ground']): Site {
  const dg = (t: number) => Math.max(...[0.3, 3, NO + 0.8].map((o) => { const p = F(t, o); return ground(p[0], p[1]); }));
  let d0 = dg(T0) + 0.12, d1 = dg(T2 + 0.4) + 0.1;
  for (let t = T0; t <= T2; t += 1) { const lack = dg(t) + 0.1 - lerp(d0, d1, (t - T0) / (T2 + 0.4 - T0)); if (lack > 0) { d0 += lack; d1 += lack; } }
  const deck = (t: number) => lerp(d0, d1, (t - T0) / (T2 + 0.4 - T0));

  const fit = (w: Path, rise: number, end: number) => {
    const { ss, y } = grade(w, ground, rise, 9), e = sT(w, end), keep = ss.map((s, i) => [s, y[i]]).filter(([s]) => s < e - 2);
    keep.push([e, deck(end)], [w.len, deck(T2)]);
    return along(keep.map((k) => k[0]), keep.map((k) => k[1]));
  };
  const north = fit(NP, 0.2, T1), south = fit(SP, 0.3, T0);
  const west = (s: number) => lerp(south(0), north(0), s / WP.len);

  const s1 = sT(NP, T1), y1 = deck(T1), n = Math.ceil((y1 - FLOOR) / 0.2);
  const stair = { s0: s1 - n * GOING, s1, y1, n };

  const struts = [2.2, 6.1, 10.0, 13.9, 17.4];
  const bars: Bar[] = [
    { s0: 20, s1: 27, w: 0.9, h: 0.1, seed: 3 }, { s0: 31, s1: 35.5, w: 0.7, h: 0.08, seed: 5 },
    { s0: 37.5, s1: Math.min(stair.s0 - 0.8, 46), w: 1.3, h: 0.14, seed: 8 },
  ].filter((b) => b.s1 - b.s0 > 2);
  return { ground, north, south, west, deck, struts, stair, bars, curbs: [] };
}


type C3 = [number, number, number];
const lin = (h: number): C3 => [16, 8, 0].map((s) => Math.pow(((h >> s) & 255) / 255, 2.2)) as C3;
const BASE: Record<string, number> = { concrete: 0xa39e94, tinted: 0xd0d0d0, rust: 0x6a4632, steel: 0xe0e0e0, painted: 0xe0e0e0, matte: 0xe0e0e0, earth: 0x6a5a48, ballast: 0x707071, timber: 0x7a624f, rail_iron: 0x503c32 };
interface Mat { layer: string; c: C3; wear: number }
const mat = (layer: string, hex: number, wear = 0.3): Mat => { const b = lin(BASE[layer]), c = lin(hex); return { layer, wear, c: [0, 1, 2].map((i) => Math.min(1.95, c[i] / b[i])) as C3 }; };
const col = (k: Kit, m: Mat, f = 1, r = 1, g = 1, b = 1) => { k.c = [Math.min(255, m.c[0] * f * r * 128), Math.min(255, m.c[1] * f * g * 128), Math.min(255, m.c[2] * f * b * 128)]; };
const use = (k: Kit, m: Mat, f = 1) => { k.paint(m.layer, 0xffffff, 1, m.wear); col(k, m, f); return k; };

const CAP = mat('tinted', 0x9a948a, 0.7), OLD = mat('concrete', 0x8a857b, 0.85), NEW = mat('tinted', 0xaaa69d, 0.4);
const IRON = mat('rail_iron', 0x54443c, 0.5), RUSTY = mat('rust', 0x5a4a42, 0.6), BEAM = mat('painted', 0x4a4642, 0.45), GALV = mat('steel', 0xa3a6a6, 0.2);
const BRONZE = mat('painted', 0x5e4c3e, 0.4), BLACK = mat('painted', 0x262728, 0.15), VOID = mat('matte', 0x0e0d0c, 0);
const JOINT = mat('tinted', 0x5e5951, 0.3), SILT = mat('earth', 0x5c5244, 0), GRIT = mat('ballast', 0x7a756c, 0.2);

const pilesOf = (k: Kit) => (k.paint(IRON.layer).layer === 2 ? RUSTY : IRON);

function age(k: Kit, m: Mat, s: number, y: number, top: number, f = 1, metal = false) {
  const h = y - WATER, wob = noise(s * 0.7, 3.1, 7) - 0.5;
  const wet = 1 - smooth(0.05, 0.45 + wob * 0.3, h), tide = 1 - smooth(0.7, 1.05, h - wob * 0.25);
  const run = smooth(0.55, 0.9, noise(s * 1.9, 9.4, 11)) * (1 - smooth(0.2, 1.8, top - y));
  let r = 1, g = 1, b = 1;
  const mx = (a: number, R: number, G: number, B: number) => { r *= lerp(1, R, a); g *= lerp(1, G, a); b *= lerp(1, B, a); };
  mx(tide, 0.84, 0.8, 0.72); mx(wet, metal ? 0.6 : 0.5, metal ? 0.6 : 0.52, metal ? 0.58 : 0.46);
  if (!metal) mx(wet * 0.8, 0.8, 0.95, 0.62);
  mx(run, 0.72, 0.7, 0.66);
  col(k, m, f * lerp(0.62, 1, smooth(0, 0.5, top - y)) * lerp(0.85, 1, smooth(0, 2.5, h)), r, g, b);
}


function wind(k: Kit, a: number, b: number, c: number, d: number, n: V) {
  const q = k.pos, ux = q[c * 3] - q[a * 3], uy = q[c * 3 + 1] - q[a * 3 + 1], uz = q[c * 3 + 2] - q[a * 3 + 2];
  const vx = q[d * 3] - q[b * 3], vy = q[d * 3 + 1] - q[b * 3 + 1], vz = q[d * 3 + 2] - q[b * 3 + 2];
  if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0) k.idx.push(a, b, c, a, c, d);
  else k.idx.push(a, c, b, a, d, c);
}
const UP: V = [0, 1, 0], DOWN: V = [0, -1, 0];
const inward = (w: Path, s: number): V => { const n = outAt(w, s); return [-n[0], 0, -n[1]]; };
const outward = (w: Path, s: number): V => { const n = outAt(w, s); return [n[0], 0, n[1]]; };
const fwd = (w: Path, s: number, k = 1): V => { const d = dirAt(w, s); return [d[0] * k, 0, d[1] * k]; };
const vert = (k: Kit, p: V, n: V, u: number, v: number) => k.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v);
function quad(k: Kit, p: V[], n: V, uv: number[][], shade?: (i: number) => void) {
  const i0 = k.n;
  for (let i = 0; i < 4; i++) { shade?.(i); vert(k, p[i], n, uv[i][0], uv[i][1]); }
  wind(k, i0, i0 + 1, i0 + 2, i0 + 3, n);
}
function slab(k: Kit, w: Path, s0: number, s1: number, o0: number, o1: number, y0: number, y1: number, r = 0, bottom = true) {
  const s = (s0 + s1) / 2;
  k.block(Q(w, s, (o0 + o1) / 2, (y0 + y1) / 2), fwd(w, s), UP, outward(w, s), (s1 - s0) / 2, (y1 - y0) / 2, (o1 - o0) / 2, r, bottom);
}
function bar(k: Kit, a: V, b: V, w: number, h = w, sides = 4) {
  const x = w / 2, y = h / 2;
  k.sweep(sides === 3 ? [[-x, -y], [x, -y], [0, y]] : [[-x, -y], [x, -y], [x, y], [-x, y]], [a, b]);
}
const fine = (o: Sink, p: XZ | V) => o.fine(p[0], p[p.length - 1]);

function rows(lo: number, hi: number, lod: number, few = false) {
  if (lod) return [lo, hi];
  const out = [lo];
  for (const h of few ? [0.08, 0.5] : [0.05, 0.3, 0.6, 0.85, 1.1, 1.7]) { const y = WATER + h; if (y > lo + 0.08 && y < hi - 0.6) out.push(y); }
  if (!few && hi - 0.5 > out[out.length - 1] + 0.2) out.push(hi - 0.5);
  if (few && hi - 0.45 > out[out.length - 1] + 0.3) out.push(hi - 0.45);
  out.push(hi);
  return out;
}

function face(k: Kit, w: Path, s0: number, s1: number, o: number, lo: (s: number) => number, hi: (s: number) => number, m: Mat, f: number, lod: number, seed = 0, step = 1.4) {
  use(k, m);
  const ss = stations(w, s0, s1, lod ? 12 : step);
  for (let i = 0; i + 1 < ss.length; i++) {
    const a = ss[i], b = ss[i + 1], n = inward(w, (a + b) / 2);
    const R = rows(lo((a + b) / 2), hi((a + b) / 2), lod), L = R.length;
    const side = (s: number) => R.map((y, j) => { const yy = j === 0 ? lo(s) : j === L - 1 ? hi(s) : clamp(y, lo(s), hi(s)); age(k, m, s + seed, yy, hi(s), f); return vert(k, Q(w, s, o, yy), n, s + seed, yy); });
    const A = side(a), B = side(b);
    for (let j = 0; j + 1 < L; j++) wind(k, A[j], B[j], B[j + 1], A[j + 1], n);
  }
}

const PITCH = 1.1;
function piles(k: Kit, w: Path, s0: number, s1: number, hi: (s: number) => number, lod: number, seed: number) {
  const PILES = pilesOf(k);
  if (lod) { face(k, w, s0, s1, PILE / 2, () => BED, hi, PILES, 0.9, 1, seed); return; }
  use(k, PILES);
  const cuts = stations(w, s0, s1, 1e3);
  for (let c = 0; c + 1 < cuts.length; c++) {
    const a = cuts[c], b = cuts[c + 1], n = Math.max(1, Math.round((b - a) / PITCH)), P = (b - a) / n;
    const d = dirAt(w, (a + b) / 2), o = outAt(w, (a + b) / 2);
    const prof = [[0, 0], [0.3, 0], [0.5, PILE], [0.8, PILE], [1, 0]];
    for (let i = 0; i < n; i++) {
      const tone = 0.8 + hash2(i, seed, 3) * 0.4, warm = 0.92 + hash2(i, seed, 4) * 0.22, base = a + i * P;
      for (let j = 0; j < 4; j++) {
        const [u0, o0] = prof[j], [u1, o1] = prof[j + 1], du = (u1 - u0) * P, dd = o1 - o0, l = Math.hypot(du, dd);
        const nu = dd / l, no = -du / l, N = [d[0] * nu + o[0] * no, 0, d[1] * nu + o[1] * no];
        const sa = base + u0 * P, sb = base + u1 * P, R = rows(BED, hi(base), 0, true);
        const side = (s: number, oo: number, u: number) => R.map((y, r) => {
          const yy = r === R.length - 1 ? hi(s) + 0.03 : y, occ = oo > 0 ? 0.62 : 1;
          age(k, PILES, s + seed, yy, hi(s), tone * occ, true);
          const bloom = warm * (0.94 + 0.14 * hash2(i * 7 + r, seed, 6));
          k.c = [k.c[0] * bloom, k.c[1], k.c[2] / bloom];
          return vert(k, Q(w, clamp(s, a + 1e-4, b - 1e-4), oo, yy), N, s + seed + u * 0.1, yy * 0.5);
        });
        const A = side(sa, o0, u0), B = side(sb, o1, u1);
        for (let r = 0; r + 1 < R.length; r++) wind(k, A[r], B[r], B[r + 1], A[r + 1], N);
      }
    }
  }
}

function sweep(k: Kit, w: Path, s0: number, s1: number, top: (s: number) => number, prof: number[][], m: Mat, step: number, seed = 0) {
  use(k, m);
  const ss = stations(w, s0, s1, step);
  for (let i = 0; i + 1 < ss.length; i++) {
    const a = ss[i], b = ss[i + 1], o = outAt(w, (a + b) / 2), ta = top(a), tb = top(b);
    const tone = (s: number) => 0.86 + noise((s + seed) * 0.35, 2, 3) * 0.24, ka = tone(a), kb = tone(b);
    let v = 0;
    for (let j = 0; j + 1 < prof.length; j++) {
      const A = prof[j], B = prof[j + 1], dx = B[0] - A[0], dy = A[1] - B[1], l = Math.hypot(dx, dy) || 1, no = -dy / l;
      const n = [o[0] * no, dx / l, o[1] * no];
      quad(k, [Q(w, a, A[0], ta - A[1]), Q(w, b, A[0], tb - A[1]), Q(w, b, B[0], tb - B[1]), Q(w, a, B[0], ta - B[1])], n,
        [[a + seed, v], [b + seed, v], [b + seed, v + l], [a + seed, v + l]], (q) => col(k, m, (q < 2 ? A[2] : B[2]) * (q === 0 || q === 3 ? ka : kb)));
      v += l;
    }
  }
}
function endCap(k: Kit, w: Path, s: number, top: number, prof: number[][], m: Mat, sg: number) {
  use(k, m, 0.9);
  const pts = prof.map((q) => Q(w, s, q[0], top - q[1])), n = fwd(w, s + (sg < 0 ? 0.01 : -0.01), sg);
  for (const [a, b, c] of capOf(prof.map((q) => [q[0], -q[1]]))) k.tri(pts[a], pts[b], pts[c], n);
}
const capProf = (front: number, back: number, h: number, under: number, drop: number, lod: number) => lod
  ? [[front, h, 0.85], [front, 0, 1], [back, 0, 1.05], [back, drop, 0.8]]
  : [[under, h, 0.5], [front, h, 0.6], [front, 0.03, 1], [front + 0.03, 0, 1.05], [back - 0.03, 0, 1.0], [back, 0.03, 0.95], [back, drop, 0.7]];

function joints(o: Sink, w: Path, s0: number, s1: number, top: (s: number) => number, front: number, back: number, h: number, every = 3.6) {
  if (!o.near) return;
  const n = Math.round((s1 - s0) / every);
  for (let i = 1; i < n; i++) {
    const s = lerp(s0, s1, i / n), t = top(s), f = use(fine(o, on(w, s)), JOINT), e = 0.006, g = 0.004, I = inward(w, s);
    f.faceTo(Q(w, s - e, front + 0.03, t + g), Q(w, s + e, front + 0.03, t + g), Q(w, s + e, back - 0.03, t + g), Q(w, s - e, back - 0.03, t + g), 0, 1, 0);
    f.faceTo(Q(w, s - e, front - g, t - h + 0.02), Q(w, s + e, front - g, t - h + 0.02), Q(w, s + e, front - g, t - 0.03), Q(w, s - e, front - g, t - 0.03), I[0], 0, I[2]);
  }
}

function streak(k: Kit, w: Path, s: number, y: number, len: number, wd: number, lo: number, hi: number, m: Mat, f: number, seed: number, rust = 0) {
  use(k, m);
  const n = inward(w, s), y1 = Math.max(lo, y - len), R = 4;
  let prev: number[] = [];
  for (let j = 0; j <= R; j++) {
    const t = j / R, yy = lerp(y, y1, t), hw = wd * (0.3 + 0.25 * Math.sin(Math.min(1, t * 1.4) * 1.57));
    const row = [-1, 0, 1].map((sx) => {
      const ss = s + sx * hw + Math.sin(t * 5 + s) * 0.03, a = sx ? 0 : 1 - t * 0.85;
      age(k, m, ss + seed, yy, hi, f);
      k.c = [k.c[0] * lerp(1, lerp(0.55, 0.85, rust), a), k.c[1] * lerp(1, 0.53, a), k.c[2] * lerp(1, lerp(0.5, 0.34, rust), a)];
      return vert(k, Q(w, ss, -0.006, yy), n, ss + seed, yy);
    });
    if (j) { wind(k, prev[0], prev[1], row[1], row[0], n); wind(k, prev[1], prev[2], row[2], row[1], n); }
    prev = row;
  }
}


const NCAP = (lod: number) => capProf(-0.06, CAP_W, CAP_H, PILE + 0.02, 0.9, lod);
const LCAP = (lod: number) => (lod ? [[-0.06, 0.32, 0.85], [-0.06, 0, 1], [LEDGE + 0.05, 0, 1]]
  : [[PILE + 0.02, 0.32, 0.5], [-0.06, 0.32, 0.6], [-0.06, 0.03, 1], [-0.03, 0, 1.05], [LEDGE - 0.3, 0, 0.95], [LEDGE + 0.05, 0, 0.6]]);
const SCURB = (lod: number) => capProf(-0.04, CURB_W, 0.2, 0.02, 1.0, lod);

function northWall(o: Sink, S: Site) {
  const k = o.big, e = sT(NP, T1), under = (s: number) => S.north(s) - CAP_H;
  piles(k, NP, 0, NP.len, (s) => under(s) + 0.05, o.lod, 0);
  const prof = NCAP(o.lod);
  sweep(k, NP, -0.02, e, S.north, prof, CAP, o.lod ? 12 : 3);
  joints(o, NP, 0, e, S.north, -0.06, CAP_W, CAP_H);
  endCap(k, NP, -0.02, S.north(0), prof, CAP, -1);
}

function southWall(o: Sink, S: Site) {
  const k = o.big, e = sT(SP, T0), top = (s: number) => S.south(s) - 0.2;
  const panels = Math.round(LEDGE_S / 4.6);
  for (let i = 0; i < panels; i++) {
    const a = (LEDGE_S * i) / panels, b = (LEDGE_S * (i + 1)) / panels, f = 0.92 + hash2(i, 1, 5) * 0.14, J = o.lod ? 0 : 0.012;
    face(k, SP, a + (i ? J : 0), b - J, 0, () => BED, top, OLD, f, o.lod, 40);
    if (J) { use(k, JOINT); k.faceTo(Q(SP, b - J, 0.025, BED), Q(SP, b + J, 0.025, BED), Q(SP, b + J, 0.025, top(b)), Q(SP, b - J, 0.025, top(b)), ...inward(SP, b) as V3);
      for (const sg of [-1, 1]) k.faceTo(Q(SP, b + sg * J, 0, BED), Q(SP, b + sg * J, 0.025, BED), Q(SP, b + sg * J, 0.025, top(b)), Q(SP, b + sg * J, 0, top(b)), -sg, 0, 0); }
  }
  face(k, SP, LEDGE_S - 0.02, SP.len, 0, () => LEDGE_Y - 0.05, top, OLD, 0.95, o.lod, 40, 1.6);
  sweep(k, SP, -0.02, e + 0.05, S.south, SCURB(o.lod), CAP, o.lod ? 12 : 3, 40);
  joints(o, SP, 0, e, S.south, -0.04, CURB_W, 0.2, 4.6);

  piles(k, LOW, 0, LOW.len, () => LEDGE_Y - 0.28, o.lod, 17);
  const lp = LCAP(o.lod);
  sweep(k, LOW, 0, LOW.len, () => LEDGE_Y, lp, CAP, o.lod ? 20 : 3, 17);
  endCap(k, LOW, 0, LEDGE_Y, [[-0.06, 0.32], [-0.06, 0], [LEDGE + 0.05, 0], [LEDGE + 0.05, 0.32]], CAP, -1);
  joints(o, LOW, 0, LOW.len, () => LEDGE_Y, -0.06, LEDGE + 0.03, 0.34, 4);
  face(k, path([on(LOW, 0), on(SP, LEDGE_S)], -1), 0, LEDGE, 0, () => BED, () => LEDGE_Y - 0.3, pilesOf(k), 0.8, o.lod);

  if (!o.near) return;
  const R = rng(91);
  for (let s = 0.6; s < e - 0.5; s += 1.2 + R() * 2.2) {
    const lo = s < LEDGE_S ? WATER : LEDGE_Y, hi = top(s);
    streak(fine(o, on(SP, s)), SP, s, hi, 0.7 + R() * 1.3, 0.2 + R() * 0.35, lo, hi, OLD, 0.95, 40, R() < 0.3 ? 1 : 0);
  }
  const c0 = LEDGE_S + 1, c1 = SP.s[1] - 1.5, cy = (s: number) => Math.min(LEDGE_Y + 0.75, top(s) - 0.35);
  const f = use(fine(o, on(SP, (c0 + c1) / 2)), mat('painted', 0x6e6a62, 0.6));
  f.pipe(stations(SP, c0, c1, 4).map((s) => Q(SP, s, -0.05, cy(s))), 0.025, 6, true);
  for (let s = c0 + 0.5; s < c1; s += 2.5) slab(f, SP, s - 0.02, s + 0.02, -0.085, 0.01, cy(s) - 0.04, cy(s) + 0.04);
  const ds = 8.05, dy = WATER + 1.0, g = fine(o, on(SP, ds));
  streak(g, SP, ds, dy - 0.15, 1, 0.7, WATER - 0.05, top(ds), OLD, 0.95, 40);
  use(g, mat('concrete', 0x9a958a, 0.6));
  spin(g, Q(SP, ds, 0.05, dy), Q(SP, ds, -1, dy), [[0.24, 0], [0.24, 0.14], [0.19, 0.14]], 16);
  use(g, VOID, 3); spin(g, Q(SP, ds, 0.05, dy), Q(SP, ds, -1, dy), [[0.19, 0.14], [0.19, 0.06], [0, 0.06]], 16);
}

function culvert(o: Sink, S: Site) {
  const k = o.big, top = (s: number) => S.west(s) - 0.2, L = WP.len, J = JAMB, ch = o.lod ? 0 : 0.06;
  let g = Infinity;
  for (let d = 0; d <= BARREL; d++) for (const s of [J, L - J]) { const p = on(WP, s, d); g = Math.min(g, S.ground(p[0], p[1])); }
  const crown = Math.min(WATER + 2.0, g - 0.4, top(L / 2) - 0.35), N = inward(WP, 1), D = fwd(WP, 1), q = (s: number, d: number, y: number) => Q(WP, s, d, y);
  face(k, WP, 0, J - ch, 0, () => BED, top, OLD, 0.95, o.lod, 80);
  face(k, WP, L - J + ch, L + PILE, 0, () => BED, top, OLD, 0.95, o.lod, 80);
  face(k, WP, J - ch, L - J + ch, 0, () => crown + ch, top, OLD, 0.95, o.lod, 80);
  if (ch) {
    use(k, OLD, 0.85);
    k.faceTo(q(J - ch, 0, BED), q(J, ch, BED), q(J, ch, crown), q(J - ch, 0, crown + ch), N[0] + D[0], 0, N[2] + D[2]);
    k.faceTo(q(L - J + ch, 0, BED), q(L - J, ch, BED), q(L - J, ch, crown), q(L - J + ch, 0, crown + ch), N[0] - D[0], 0, N[2] - D[2]);
    k.faceTo(q(J - ch, 0, crown + ch), q(L - J + ch, 0, crown + ch), q(L - J, ch, crown), q(J, ch, crown), N[0], -1, N[2]);
  }
  const deep = o.lod ? [0, 1.5, BARREL] : [ch, 0.6, 1.4, 2.6, BARREL], lit = o.lod ? [0.4, 0.1, 0] : [0.5, 0.25, 0.1, 0.03, 0];
  use(k, OLD);
  for (let i = 0; i + 1 < deep.length; i++) {
    const a = deep[i], b = deep[i + 1], sh = (f: number) => (j: number) => col(k, OLD, lit[j === 0 || j === 3 ? i : i + 1] * f);
    const uv = [[a, BED], [b, BED], [b, crown], [a, crown]], fl = [[a, J], [b, J], [b, L - J], [a, L - J]];
    quad(k, [q(J, a, BED), q(J, b, BED), q(J, b, crown), q(J, a, crown)], D, uv, sh(1));
    quad(k, [q(L - J, a, BED), q(L - J, b, BED), q(L - J, b, crown), q(L - J, a, crown)], fwd(WP, 1, -1), uv, sh(1));
    quad(k, [q(J, a, crown), q(J, b, crown), q(L - J, b, crown), q(L - J, a, crown)], DOWN, fl, sh(0.7));
  }
  use(k, VOID, 0).faceTo(q(J, 5, BED), q(L - J, 5, BED), q(L - J, 5, crown), q(J, 5, crown), N[0], 0, N[2]);
  const prof = SCURB(o.lod);
  sweep(k, WP, -CURB_W, L + CAP_W, S.west, prof, CAP, 6, 80);
  endCap(k, WP, -CURB_W, S.west(0), prof, CAP, -1);
  endCap(k, WP, L + CAP_W, S.west(L), prof, CAP, 1);
}

function strut(o: Sink, S: Site, s: number) {
  const y = Math.min(S.north(s), S.south(s)) - 0.75, a = Q(SP, s, 0, y), b = Q(NP, s, 0, y), k = use(o.mid, BEAM);
  if (o.lod) { bar(k, a, b, 0.25, 0.3); return; }
  k.extrude(iBeam(0.25, 0.3, 0.025, 0.02), a, b);
  for (const [w, back] of [[SP, 0], [NP, PILE]] as [Path, number][]) {
    slab(use(k, BEAM, 0.85), w, s - 0.3, s + 0.3, -0.03, back + 0.02, y - 0.28, y + 0.28);
    if (!o.near) continue;
    const f = use(fine(o, on(w, s)), BEAM, 1.2);
    for (const i of [-1, 1]) for (const j of [-1, 1]) f.tube(Q(w, s + i * 0.22, -0.03, y + j * 0.21), Q(w, s + i * 0.22, -0.07, y + j * 0.21), 0.022, 6, 0.018);
    if (w === SP) streak(f, SP, s, y - 0.28, 1.6, 0.5, WATER, S.south(s) - 0.2, OLD, 0.95, 40, 1);
  }
}


const SLAB = 0.45;
const D3 = (S: Site, t: number, o: number, up = 0) => P3(F(t, o), S.deck(t) + up);
const FV = (a: number, b: number, y = 0): V => [BD[0] * a + BN[0] * b, y, BD[1] * a + BN[1] * b];

function deck(o: Sink, S: Site) {
  const k = use(o.big, NEW), back = T2 + 0.4, edge = NO + CAP_W;
  const rect = (t0: number, t1: number, o0: number, o1: number) => {
    const p = (up: number) => [D3(S, t0, o0, up), D3(S, t1, o0, up), D3(S, t1, o1, up), D3(S, t0, o1, up)], uv = [[t0, o0], [t1, o0], [t1, o1], [t0, o1]];
    quad(k, p(0), UP, uv, () => col(k, NEW, 1));
    quad(k, p(-SLAB), DOWN, uv, (i) => col(k, NEW, i === 1 || i === 2 ? 0.4 : 0.6));
  };
  rect(T0, T1, -0.4, LIPO); rect(T1, back, -0.4, edge);
  const side = (t0: number, o0: number, t1: number, o1: number, n: V, drop = SLAB) => {
    const l = Math.hypot(t1 - t0, o1 - o0);
    quad(k, [D3(S, t0, o0, -drop), D3(S, t1, o1, -drop), D3(S, t1, o1), D3(S, t0, o0)], n, [[0, 0], [l, 0], [l, drop], [0, drop]], (i) => col(k, NEW, i < 2 ? 0.85 : 1));
  };
  side(T0, -0.4, T0, LIPO, FV(-1, 0)); side(T0, LIPO, T1, LIPO, FV(0, 1)); side(T1, LIPO, T1, edge, FV(-1, 0));
  side(T1, edge, back, edge, FV(0, 1), 0.8); side(back, edge, back, -0.4, FV(1, 0), 0.8);
  use(k, OLD, 0.8);
  side(T0 + 0.03, SO + 0.1, T0 + 0.03, -0.4, FV(-1, 0), 1.2);
  use(k, OLD);
  const under = S.deck(T2) - SLAB;
  quad(k, [P3(F(T2, SO - 0.1), BED), P3(F(T2, NO + PILE + 0.1), BED), P3(F(T2, NO + PILE + 0.1), under + 0.1), P3(F(T2, SO - 0.1), under + 0.1)], FV(-1, 0), [[0, 0], [4, 0], [4, 3], [0, 3]], () => col(k, OLD, 0.12));
  use(k, NEW, 0.5).block(P3(F(T0 + 0.5, SO + 0.4), (LEDGE_Y + S.deck(T0) - SLAB) / 2), FV(1, 0), UP, FV(0, 1), 0.25, (S.deck(T0) - SLAB - LEDGE_Y) / 2 + 0.05, 0.42);

  if (o.near) {
    const f = fine(o, F(T1, 3));
    use(f, mat('matte', 0xc9c9c4, 0.2));
    f.pipe([D3(S, T0 + 0.2, SO - 0.02, -SLAB - 0.25), D3(S, T0 + 0.2, LIPO - 0.25, -SLAB - 0.25), D3(S, T0 + 0.3, LIPO - 0.15, -SLAB - 0.25), D3(S, T1 - 0.5, LIPO - 0.15, -SLAB - 0.25), D3(S, T1 - 0.4, LIPO - 0.15, -SLAB - 0.15), D3(S, T1 - 0.4, LIPO - 0.15, -SLAB + 0.02)], 0.045, 8);
    use(f, JOINT);
    for (const t of [T0 + 2.7, T1 + 0.02, T1 + 2.2]) { const o1 = t < T1 ? LIPO : edge; f.faceTo(D3(S, t - 0.008, 0, 0.004), D3(S, t + 0.008, 0, 0.004), D3(S, t + 0.008, o1, 0.004), D3(S, t - 0.008, o1, 0.004), 0, 1, 0); }
    use(f, BLACK);
    for (const t of HOOPS) {
      const c = 2.6, w = 0.3, h = 0.85, r = 0.12, pts: V[] = [D3(S, t, c - w, 0)];
      for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push(D3(S, t, c - w + r - Math.cos(a) * r, h - r + Math.sin(a) * r)); }
      for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push(D3(S, t, c + w - r + Math.sin(a) * r, h - r + Math.cos(a) * r)); }
      pts.push(D3(S, t, c + w, 0));
      f.pipe(pts, 0.03, 8);
      for (const sg of [-1, 1]) drum(f, D3(S, t, c + sg * w, 0), D3(S, t, c + sg * w, 0.015), 0.09, 10);
    }
  }
  for (const l of deckRails(S)) pickets(o, l);
}
const HOOPS = [T1 + 1.0, T1 + 2.0, T1 + 3.0];
function deckRails(S: Site): V3[][] {
  const i = 0.12, gap = NO + STAIR_O - STAIR_W - 0.05;
  return [
    [D3(S, T0 + i, 0.15), D3(S, T0 + i, LIPO - i), D3(S, T1 + i, LIPO - i), D3(S, T1 + i, gap)],
    [D3(S, T1 + i, NO + 0.05), D3(S, T1 + i, NO + CAP_W - i), D3(S, T2 + 0.3, NO + CAP_W - i)],
  ];
}

function pickets(o: Sink, line: V3[]) {
  const H = 1.07, k = use(o.mid, BLACK), up = (p: V, h: number): V => [p[0], p[1] + h, p[2]];
  const mix = (a: V, b: V, t: number): V => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (l < 0.05) continue;
    bar(k, up(a, H), up(b, H), 0.06, 0.04);
    if (!o.lod) { bar(k, up(a, H - 0.14), up(b, H - 0.14), 0.03, 0.03); bar(k, up(a, 0.1), up(b, 0.1), 0.035, 0.03); }
    const n = Math.max(1, Math.round(l / 1.8));
    for (let j = i ? 1 : 0; j <= n; j++) {
      const p = mix(a, b, j / n);
      bar(k, up(p, -0.02), up(p, H + 0.03), 0.06);
      if (o.near) { const f = use(fine(o, p), BLACK); f.block(up(p, 0.006), [1, 0, 0], UP, [0, 0, 1], 0.07, 0.008, 0.07, 0, false); f.block(up(p, H + 0.035), [1, 0, 0], UP, [0, 0, 1], 0.036, 0.01, 0.036, 0, false); }
    }
    if (o.lod) { bar(k, up(a, 0.5), up(b, 0.5), 0.03, 0.5, 3); continue; }
    const m = Math.round(l / 0.13);
    for (let j = 1; j < m; j++) {
      const p = mix(a, b, j / m);
      bar(j % 4 === 0 || !o.near ? k : use(fine(o, p), BLACK), up(p, 0.1), up(p, H), 0.02, 0.02, 3);
    }
  }
}


function stair(o: Sink, S: Site) {
  const { s0, s1, y1, n } = S.stair, rise = (y1 - FLOOR) / n, A = STAIR_O, B = STAIR_O - STAIR_W, k = use(o.mid, GALV, 0.6);
  const q = (s: number, oo: number, y: number) => Q(NP, s, oo, y), yAt = (s: number) => FLOOR + ((s - s0) / GOING) * rise;
  for (const oo of [A - 0.02, B + 0.02]) k.strut(q(s0, oo, FLOOR - 0.05), q(s1, oo, y1 - 0.08), 0.04, 0.24);
  if (o.lod) { const I = fwd(NP, s0, -0.6); k.faceTo(q(s0, A, FLOOR), q(s0, B, FLOOR), q(s1, B, y1), q(s1, A, y1), I[0], 0.8, I[2]); }
  else for (let i = 0; i < n; i++) {
    const s = s0 + i * GOING, y = FLOOR + (i + 1) * rise;
    use(k, GALV, 0.5);
    const t = [q(s, A, y), q(s + GOING + 0.02, A, y), q(s + GOING + 0.02, B, y), q(s, B, y)];
    k.faceTo(t[0], t[1], t[2], t[3], 0, 1, 0);
    const r = fwd(NP, s, -1); k.faceTo(q(s, A, y - 0.05), q(s, B, y - 0.05), q(s, B, y), q(s, A, y), r[0], 0, r[2]);
  }
  use(k, GALV, 0.6);
  const H = 0.95, seg = o.lod ? 3 : 6;
  for (const oo of [A - 0.03, B + 0.03]) {
    k.pipe([q(s0 + 0.1, oo, yAt(s0 + 0.1) + H), q(s1, oo, y1 + H), q(s1 + 0.12, oo, y1 + H)], 0.022, seg);
    if (!o.lod) k.tube(q(s0 + 0.1, oo, yAt(s0 + 0.1) + H / 2), q(s1, oo, y1 + H / 2), 0.018, seg);
    for (let i = 0; i <= 3; i++) { const s = lerp(s0 + 0.1, s1 - 0.05, i / 3); k.tube(q(s, oo, yAt(s)), q(s, oo, yAt(s) + H), 0.022, seg); }
  }
  for (const t of [0.45, 0.8]) { const s = lerp(s0, s1, t); for (const oo of [A - 0.05, B + 0.05]) bar(k, q(s, oo, BED), q(s, oo, yAt(s) - 0.1), 0.08); }
}


const RAIL_H = 0.9, FENCE_H = 1.4, FENCE_O = 0.42, RAIL_O = 0.17;

function railing(o: Sink, line: V3[]) {
  const k = use(o.mid, BRONZE), up = (p: V, h: number): V => [p[0], p[1] + h, p[2]];
  for (const h of o.lod ? [0.45, 0.86] : [0.26, 0.56, 0.86]) {
    const a = h > 0.8 ? 0.03 : 0.018, b = h > 0.8 ? 0.028 : 0.03;
    k.sweep(o.lod ? [[-a, -b], [a, -b], [0, b]] : [[-a, -b], [a, -b], [a, b], [-a, b]], line.map((p) => up(p, h)), { caps: !o.lod });
  }
  line.forEach((p, i) => {
    const nb = line[i + 1] ?? line[i - 1], l = Math.hypot(nb[0] - p[0], nb[2] - p[2]) || 1, X = [(nb[0] - p[0]) / l, 0, (nb[2] - p[2]) / l], Z = [-X[2], 0, X[0]];
    k.block(up(p, RAIL_H / 2), X, UP, Z, 0.035, RAIL_H / 2 + 0.01, 0.035, 0, false);
    if (!o.near) return;
    const f = use(fine(o, p), BRONZE, 0.85);
    f.block(up(p, 0.006), X, UP, Z, 0.08, 0.01, 0.08, 0, false);
    f.block(up(p, RAIL_H + 0.015), X, UP, Z, 0.042, 0.008, 0.042, 0, false);
    use(f, GALV, 0.6);
    for (const [i2, j2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const b = [p[0] + (X[0] * i2 + Z[0] * j2) * 0.058, p[1] + 0.016, p[2] + (X[2] * i2 + Z[2] * j2) * 0.058]; f.tube(b, up(b, 0.016), 0.01, 5, 0.007); }
  });
}
function railLine(S: Site, step: number): V3[] {
  const w = stations(WP, WP.len + FENCE_O, 0, step).slice(0, -1).map((s) => Q(WP, s, RAIL_O, S.west(s)));
  const s = stations(SP, -RAIL_O, sT(SP, T0) + 0.1, step).map((s) => Q(SP, s, RAIL_O, S.south(s)));
  return [...w, ...s];
}

const fenceLine = (S: Site, step: number) => stations(NP, -RAIL_O, sT(NP, T1) + 0.12, step).map((s) => Q(NP, s, FENCE_O, S.north(s)));

function fence(o: Sink, ps: V3[]) {
  const k = use(o.mid, GALV, 0.85), H = FENCE_H, up = (p: V, h: number): V => [p[0], p[1] + h, p[2]];
  let u = 0;
  for (let i = 0; i + 1 < ps.length; i++) { const a = ps[i], b = ps[i + 1]; fabric(o, up(a, 0.05), up(b, 0.05), up(b, H), up(a, H), u, 0x8a8e90); u += Math.hypot(b[0] - a[0], b[2] - a[2]); }
  k.pipe(ps.map((p) => up(p, H)), o.lod ? 0.035 : 0.021, o.lod ? 3 : 6);
  ps.forEach((p, i) => {
    const end = i === 0 || i === ps.length - 1, r = end ? 0.038 : 0.028;
    k.tube(up(p, -0.05), up(p, H + 0.04), o.lod ? 0.04 : r, o.lod ? 3 : 6);
    if (!o.near) return;
    const f = use(fine(o, p), GALV, 0.9);
    spin(f, up(p, H + 0.03), up(p, H + 1), [[r + 0.006, 0], [r + 0.006, 0.03], [r * 0.6, 0.055], [0, 0.06]], 8);
    for (let y = 0.25; y < H - 0.1; y += 0.4) f.tube(up(p, y), up(p, y + (end ? 0.025 : 0.012)), r + 0.006, 6);
    if (end) {
      const nb = ps[i ? i - 1 : 1], l = Math.hypot(nb[0] - p[0], nb[2] - p[2]), off = (d: number, y: number): V => [p[0] + ((nb[0] - p[0]) / l) * d, p[1] + y, p[2] + ((nb[2] - p[2]) / l) * d];
      bar(f, off(0.07, 0.08), off(0.07, H - 0.05), 0.015);
      f.tube(off(0, H / 2), up(nb, H / 2), 0.02, 6);
      f.tube(off(0.05, 0.15), up(nb, H / 2 - 0.03), 0.006, 4);
    }
    spin(use(f, CAP, 0.9), up(p, -0.01), up(p, 1), [[r + 0.03, 0], [r + 0.005, 0.03]], 8);
  });
  if (o.near) for (let i = 0; i + 1 < ps.length; i += 6) use(fine(o, ps[i]), GALV, 0.8).pipe(ps.slice(i, i + 7).map((p) => up(p, 0.08)), 0.006, 3);
}


function barAt(b: Bar, s: number) {
  const t = clamp((s - b.s0) / (b.s1 - b.s0), 0, 1), e = Math.sin(t * Math.PI);
  return { w: b.w * Math.pow(e, 0.7) * (0.7 + 0.6 * noise(s * 0.6, b.seed, 2)), h: b.h * Math.pow(e, 0.8) };
}
function siltRows(b: Bar): V3[][] {
  const prof = [[-PILE, 1], [0.35, 0.85], [0.7, 0.3], [1.15, -1.6]];
  return stations(NP, b.s0, b.s1, 0.8).map((s) => {
    const { w, h } = barAt(b, s);
    return prof.map(([f, g], j) => Q(NP, s, j ? -w * f : PILE, WATER - 0.04 + (h + 0.04) * g - (j === 3 ? 0.1 : 0)));
  });
}
function silt(o: Sink, S: Site) {
  if (o.lod) return;
  const k = use(o.flat, SILT);
  for (const b of S.bars) {
    const rows = siltRows(b);
    let prev: number[] = [];
    for (const [i, s] of stations(NP, b.s0, b.s1, 0.8).entries()) {
      const I = inward(NP, s);
      const row = rows[i].map((p, j) => {
        col(k, SILT, j === 0 ? 0.7 : j === 1 ? 1 : 0.6);
        return vert(k, p, [I[0] * 0.3 * j / 3, 0.95, I[2] * 0.3 * j / 3], p[0], p[2]);
      });
      if (prev.length) for (let j = 0; j < 3; j++) wind(k, prev[j], row[j], row[j + 1], prev[j + 1], UP);
      prev = row;
    }
    if (!o.near) continue;
    const R = rng(b.seed * 13);
    for (let i = 0; i < (b.s1 - b.s0) * 2.2; i++) {
      const s = lerp(b.s0 + 0.5, b.s1 - 0.5, R()), { w, h } = barAt(b, s), f = 0.1 + R() * 0.8, r = 0.05 + R() * R() * 0.16;
      const p = Q(NP, s, -w * f, WATER - 0.04 + (h + 0.04) * (f < 0.35 ? 0.9 : lerp(0.85, 0.3, (f - 0.35) / 0.35)));
      cobble(use(fine(o, p), GRIT, 0.7 + R() * 0.6), p, r, R);
    }
  }
}
function cobble(k: Kit, p: V, r: number, R: () => number) {
  const a0 = R() * 6, ring = Array.from({ length: 5 }, (_, i) => { const a = a0 + i * 1.2566, q = r * (0.8 + R() * 0.4); return [p[0] + Math.cos(a) * q, p[1] - r * 0.2, p[2] + Math.sin(a) * q * 0.8]; });
  const top = [p[0] + (R() - 0.5) * r * 0.4, p[1] + r * 0.55, p[2] + (R() - 0.5) * r * 0.4];
  for (let i = 0; i < 5; i++) { const a = ring[i], b = ring[(i + 1) % 5]; k.tri(a, b, top, [(a[0] + b[0]) / 2 - p[0], r, (a[2] + b[2]) / 2 - p[2]]); }
}


const PAVE: Finish = { layer: 'concrete', ground: 'concrete', k: 1 };
const GRAVEL: Finish = { layer: 'ballast', ground: 'gravel', tint: 0xf4efe8, k: 1.05 };
const MULCH: Finish = { layer: 'earth', ground: 'dirt', tint: 0xd8ccb8, k: 0.85 };

const SPLIT = -246.3;
const nAt = (x: number, o = CUT) => on(NP, x - X0, o);
const GARDEN: XZ[] = [on(SP, SP.s[1] + 0.6, CUT), F(T0 + 0.1, SO + CUT), F(T0 + 0.1, -0.3), [-210.0, -387.7], [-209.9, alley(-210) + 0.05]];
const APRONS: { f: Finish; ring: XZ[] }[] = (() => {
  const g = grow(OUTLINE, CUT), [n0, n1, n2, , s1, s0] = g, wz = (z: number): XZ => [walk(z), z];
  const far = (t: number): XZ => cross(F(t, 0), F(t, 10), [-219.6, -390.75], [-200.4, -401.15]);
  return [
    { f: PAVE, ring: [wz(s0[1]), s1, GARDEN[0], GARDEN[4], [-209.9, alley(-210) + 0.3], [walk(alley(X0)), alley(X0) + 0.3]] },
    { f: PAVE, ring: [wz(pantry(X0) - 0.2), [SPLIT, pantry(SPLIT) - 0.2], nAt(SPLIT), n0, s0, wz(s0[1])] },
    { f: GRAVEL, ring: [nAt(SPLIT), n1, n2, far(T2 + 0.4), [-219.6, -390.75], [SPLIT, -390.95]] },
    { f: PAVE, ring: [F(T2, -0.3), F(T2, NO + CAP_W), F(T2 + 0.4, NO + CAP_W), far(T2 + 0.4), [-200.4, -401.15], far(16.5), F(16.5, -0.3)] },
    { f: MULCH, ring: GARDEN },
  ];
})();

function missingCurbs(c: Creek): Site['curbs'] {
  const M = c.M, z = M.zones.list.find((q) => q.a.id === 'osm:way/138484228'), out: Site['curbs'] = [];
  const r = z?.poly[0] as XZ[] | undefined;
  if (!r) return out;
  const sg = area(r) > 0 ? 1 : -1;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], l = dist(a, b), n = Math.max(1, Math.ceil(l / 8)), N: XZ = [(-(b[1] - a[1]) / l) * sg, ((b[0] - a[0]) / l) * sg];
    for (let t = 0; t < n; t++) {
      const p = mix2(a, b, t / n), q = mix2(a, b, (t + 1) / n), [x, y] = mix2(p, q, 0.5);
      if (x < -246 || x > -200 || Math.abs(y - lot(x)) > 0.3) continue;
      if (M.L.onRoad(x, y, 1.5) || M.L.g.near(x, y, 8, (e) => e.cls !== 'rail').some((e) => e.d < e.e.hw + 4)) out.push([p, q, N]);
    }
  }
  return out;
}
function curbs(o: Sink, S: Site) {
  if (o.lod) return;
  const m = o.world.s.use(LAYER.concrete, 0xffffff, 1, 0);
  for (const [p, q, [nx, nz]] of S.curbs) {
    const y0 = S.ground(p[0], p[1]), y1 = S.ground(q[0], q[1]), A = P3(p, y0 + 0.16), B = P3(q, y1 + 0.16);
    const C = [q[0] + nx * 0.2, y1 + 0.16, q[1] + nz * 0.2], D = [p[0] + nx * 0.2, y0 + 0.16, p[1] + nz * 0.2];
    m.faceTo(A, B, C, D, 0, 1, 0);
    m.faceTo([C[0], y1, C[2]], [D[0], y0, D[2]], D, C, nx, 0, nz);
    m.faceTo(P3(p, y0 - 0.1), P3(q, y1 - 0.1), B, A, -nx, 0, -nz);
  }
}


function draw(o: Sink, S: Site) {
  northWall(o, S); southWall(o, S); culvert(o, S);
  for (const s of S.struts) strut(o, S, s);
  deck(o, S); stair(o, S);
  railing(o, railLine(S, o.lod ? 5 : 2.4));
  fence(o, fenceLine(S, o.lod ? 6 : 3));
  silt(o, S);
  curbs(o, S);
  const k = use(o.flat, SILT, 0.5);
  for (const t of capOf(OUTLINE)) k.tri(P3(OUTLINE[t[0]], FLOOR), P3(OUTLINE[t[1]], FLOOR), P3(OUTLINE[t[2]], FLOOR), UP);
  for (const { f, ring } of APRONS) {
    const g = surface(o, f, ring[0][0], ring[0][1]);
    for (const t of capOf(ring)) g.drape(t.map((i) => [ring[i][0], ring[i][1], ring[i][0], ring[i][1], 0.02]));
  }
}

function solid(c: Creek, w: Path, s0: number, s1: number, o0: number, o1: number, hi: (s: number) => number, kind = 'railing', lo = BED) {
  const ss = stations(w, s0, s1, 6);
  for (let i = 0; i + 1 < ss.length; i++) {
    const a = ss[i], b = ss[i + 1], m = (a + b) / 2, p = on(w, m, (o0 + o1) / 2), d = dirAt(w, m), t = Math.max(hi(a), hi(b));
    c.box(p[0], lo, p[1], o1 - o0, t - lo, b - a + 0.1, Math.atan2(d[0], d[1]), kind);
  }
}

function collide(c: Creek, S: Site) {
  const eN = sT(NP, T1), eS = sT(SP, T0);
  solid(c, NP, -0.3, eN, 0, CAP_W, (s) => S.north(s) + FENCE_H);
  solid(c, NP, eN, NP.len, 0, CAP_W, (s) => S.north(s) - 0.1, 'wall');
  solid(c, SP, -0.3, eS + 0.1, 0, CURB_W, (s) => S.south(s) + RAIL_H);
  solid(c, SP, eS, SP.len, 0, CURB_W, (s) => S.south(s) - 0.1, 'wall');
  solid(c, WP, -0.3, WP.len + 0.6, 0, CURB_W, (s) => S.west(s) + RAIL_H);
  solid(c, path([F(T2, SO), F(T2, NO)], 1), 0, NO - SO, 0, 0.4, () => S.deck(T2) - 0.1, 'wall');
  for (const s of S.struts) { const y = Math.min(S.north(s), S.south(s)) - 0.75, a = on(SP, s), b = on(NP, s), m = mix2(a, b, 0.5); c.box(m[0], y - 0.15, m[1], 0.25, 0.3, dist(a, b), Math.atan2(b[0] - a[0], b[1] - a[1])); }
  for (const l of deckRails(S)) c.wall(l, 1.07, 0.1, 'railing');
  for (const t of HOOPS) { const p = F(t, 2.6); c.box(p[0], S.deck(t), p[1], 0.08, 0.85, 0.65, Math.atan2(BN[0], BN[1])); }

  const { s0, s1, y1 } = S.stair, A = 0.05, B = STAIR_O - STAIR_W, h = GOING / 2;
  const v = [Q(NP, s0 - h, A, FLOOR), Q(NP, s0 - h, B, FLOOR), Q(NP, s1 - h, B, y1), Q(NP, s1 - h, A, y1), Q(NP, s1 + 0.4, B, y1 + 0.01), Q(NP, s1 + 0.4, A, y1 + 0.01)];
  c.mesh(v.flat(), [0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]);
  const r0 = s0 + 0.5, ry = FLOOR + ((y1 - FLOOR) * 0.5) / (s1 - s0), line = [0, 1, 2, 3].map((i) => { const t = i / 3; return Q(NP, lerp(r0, s1, t), B + 0.03, lerp(ry, y1, t)); });
  c.wall([...line, Q(NP, s1 + 0.15, B + 0.03, y1)], 0.95, 0.08, 'railing');
  for (const b of S.bars) footing(c, siltRows(b));
}


type Plant = Partial<Copy> & { kind: Copy['kind']; x: number; z: number; scale?: number };

function plant(c: Creek, S: Site) {
  const R = c.rng('green'), list: Plant[] = [];
  const add = (kind: Copy['kind'], p: XZ, scale: number, y = S.ground(p[0], p[1]) - 0.02, more: Partial<Copy> = {}) => list.push({ kind, x: p[0], z: p[1], y, scale, ...more });
  const ivies = ['ivy', 'ivy_wide'] as const;

  for (let s = LEDGE_S + 1.6; s < sT(SP, T0) - 1.2; s += 1.5 + R() * 0.8) {
    if (Math.abs(s - SP.s[1]) < 1.0 || noise(s * 0.16, 4, 21) < 0.36) continue;
    const n = outAt(SP, s), h = S.south(s) - LEDGE_Y, g = (h * (0.7 + R() * 0.35)) / 3.5;
    add(ivies[Math.floor(R() * 2)], on(SP, s, -0.02), 1, LEDGE_Y - 0.06, { yaw: Math.atan2(n[0], n[1]), sx: g * 1.25, sy: g, sz: 1 });
  }
  for (let s = 2; s < sT(LOW, T0) - 1; s += 2.5 + R() * 4) add('fountain', on(LOW, s, LEDGE - 0.28), 0.4 + R() * 0.25, LEDGE_Y - 0.02);
  for (const b of S.bars) for (let s = b.s0 + 1.2; s < b.s1 - 1.2; s += 0.8 + R() * 1.2) {
    const { w, h } = barAt(b, s), r = R(), big = b.w > 1 && r < 0.4;
    add(big ? 'viburnum' : 'fountain', on(NP, s, -Math.min(0.45, w * 0.35)), big ? 0.55 + R() * 0.2 : 0.55 + R() * 0.3, WATER + h * 0.7 - 0.05);
  }
  for (let t = -10; t < T0 - 0.5; t += 0.75) for (let o = -0.1; o > -7; o -= 0.75) {
    const p = F(t + (R() - 0.5) * 0.5, o + (R() - 0.5) * 0.5);
    if (!inRing(GARDEN, p[0], p[1]) || edgeDist([GARDEN], p[0], p[1]) < 0.4) continue;
    const r = R(), deep = edgeDist([GARDEN], p[0], p[1]);
    if (r < 0.3) add('cover', p, 0.6);
    else if (deep > 0.9 && r < 0.5) add('viburnum', p, 0.55 + R() * 0.3);
    else if (r < 0.85) add('fountain', p, 0.6 + R() * 0.45);
  }
  for (let s = SPLIT - X0 + 0.6; s < sT(NP, T1); s += 0.7 + R() * 1.2) {
    if (noise(s * 0.2, 1, 4) < 0.58) continue;
    add('fountain', on(NP, s, CAP_W + 0.22 + R() * 0.2), 0.4 + R() * 0.3);
  }
  for (const [dx, dz, kind] of [[-1.2, 0.3, 'fountain'], [1.3, -0.4, 'viburnum'], [0.6, 1.0, 'fountain'], [-0.8, -1.1, 'fountain']] as [number, number, Copy['kind']][]) add(kind, [TREE[0] + dx, TREE[1] + dz], 0.7);
  c.copies(list);
  c.tree(TREE[0], TREE[1], { species: 'maple', height: 10 });
  const sapling = F(-2.2, -3.0);
  c.tree(sapling[0], sapling[1], { species: 'locust', height: 5 });
}
const TREE: XZ = [-243.4, -389.0];

function channel(): Partial<Channel> {
  const mid = (i: number) => mix2(NORTH[i], SOUTH[i], 0.5), a = mid(0), b = mid(1), e = mid(2);
  const course = [a, mix2(a, b, 0.25), mix2(a, b, 0.5), mix2(a, b, 0.75), b, mix2(b, e, 0.5), e];
  const ccw = (r: XZ[]) => (area(r) < 0 ? [...r].reverse() : r);
  return {
    outline: [ccw(SHORE)],
    replaces: [[-266, -379.5], [-266, -388], [-218, -389.5], [-200.5, -402], [-194.5, -396.5], [-214, -380.5]],
    course: course.map((at) => ({ at, level: WATER, depth: 1.2, speed: 0.15, rough: 0.1 })),
    kind: 'canal', edge: 'sheet', edges: [{ line: [on(SP, LEDGE_S), SOUTH[0], NORTH[0]], edge: 'concrete' }], steps: undefined, extend: 0.28,
    covers: [{ outline: ccw(DECK), under: -1.67, top: -1.22 }],
  };
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  exits: false,
  guards: false,
  banks: [{ side: 'both', mode: 'lowered', profile: { edge: 'concrete', shift: -6, run: 0.15, bare: true } }],
  water: { depth: DEPTH, speed: 0.15, channel },
  build(c) {
    if (c.mode !== 'lowered') return;
    const r = c.run, old = (x: number, z: number) => c.grade(x, z), S = layout(old), cut = grow(OUTLINE, CUT);
    S.curbs = missingCurbs(c);
    r.ownEnd(0, { collide: false }); r.ownEnd(1, { collide: false });
    const L: XZ[] = [], Rt: XZ[] = [];
    for (const q of r.secs) { L.push([q.st.x - q.st.nx * (q.halves[0].o[8] + 0.1), q.st.z - q.st.nz * (q.halves[0].o[8] + 0.1)]); Rt.push([q.st.x + q.st.nx * (q.halves[1].o[8] + 0.1), q.st.z + q.st.nz * (q.halves[1].o[8] + 0.1)]); }
    for (let i = 0; i + 1 < L.length; i++) {
      const cell = [L[i], L[i + 1], Rt[i + 1], Rt[i]];
      if (cell.every((p) => inRing(cut, p[0], p[1]) && edgeDist([cut], p[0], p[1]) > 0.05)) continue;
      c.reshape({ ring: cell, y: old, cell: 1, finish: (x, z) => APRONS.find((a) => inRing(a.ring, x, z))?.f ?? PAVE, edge: null, key: 'concrete' });
    }
    c.reshape({ ring: cut, y: FLOOR, finish: null, edge: null, trees: false, key: 'water' });
    c.reshape({ ring: [...LOW.p, on(SP, SP.len, 0.2), on(SP, SP.s[1], 0.2), on(SP, LEDGE_S, 0.2)], y: LEDGE_Y, finish: null, edge: null, trees: false, key: 'concrete' });
    c.platform(DECK, (x, z) => S.deck(tOf([x, z])));
    for (const a of APRONS) { c.clearGrass(a.ring); c.clearPlants(a.ring); }
    c.clearTrees([[-247, -386], [-247, -391], [-219, -391], [-198, -402], [-196, -396], [-210, -387], [-210, -381], [-247, -381]]);
    collide(c, S);
    plant(c, S);
    c.draw(-232, -385, (o) => draw(o, S));
  },
};

export function wayOut(ground: (x: number, z: number) => number): V3[] {
  const S = layout(ground), { s0, s1, y1 } = S.stair, m = STAIR_O - STAIR_W / 2, out = F(T2 + 1.6, 4.4);
  return [Q(NP, 30, -2, FLOOR), Q(NP, NP.s[1], -2, FLOOR), Q(NP, s0 - 1, m, FLOOR), Q(NP, (s0 + s1) / 2, m, (FLOOR + y1) / 2 + 0.1), Q(NP, s1 + 0.6, m, y1), D3(S, T2, 4.4), P3(out, ground(out[0], out[1]))];
}
