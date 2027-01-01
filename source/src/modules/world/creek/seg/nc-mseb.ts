
import type { Mesh } from '../../mesh.ts';
import { clamp, lerp, noise, rng, smooth } from '../../util.ts';
import { FINISH, RIM, SHORE, paint, quad, spaced, surface, type Copy, type Creek, type Finish, type Kit, type Segment, type Side, type Sink, type V3, type XZ } from '../kit/index.ts';


const NORTH: XZ[][] = [
  [[80, -432.1], [92, -432.1], [95, -432.05], [98, -432.2], [100.5, -432.5], [103, -433.0], [105, -433.6]],
  [[80, -434.1], [96, -434.15], [100, -434.25], [103, -434.4], [106, -434.6], [109, -434.9], [112, -435.1]],
];
const SOUTH: XZ[][] = [
  [[80, -418.3], [90, -418.2], [92.5, -418.25], [94.5, -418.5], [96, -419.0], [97.5, -419.9], [99, -421.0], [101, -422.9], [103, -424.8], [105, -426.6], [107, -428.1], [109, -429.2], [111, -429.9]],
  [[80, -416.2], [88, -416.1], [91, -416.15], [93.5, -416.4], [95.5, -416.7], [97.2, -417.4], [98.6, -418.4], [100, -419.7], [102, -421.6], [104, -423.55], [106, -425.5], [108, -427.4], [109.5, -428.7], [111, -429.5], [113, -430.2]],
];
const CROSS: XZ[] = [[89, -417.5], [91, -418.6], [92.5, -419.9], [94, -421.0], [96, -422.3], [98, -423.5], [100, -424.5], [102, -425.5], [104, -426.8], [106, -428.4]];

function zAt(l: XZ[], x: number) {
  if (x <= l[0][0]) return l[0][1];
  for (let i = 1; i < l.length; i++) if (x <= l[i][0]) return lerp(l[i - 1][1], l[i][1], (x - l[i - 1][0]) / (l[i][0] - l[i - 1][0]));
  return l[l.length - 1][1];
}
function reach(l: XZ[], x: number, z: number, ox: number, oz: number) {
  let d = (zAt(l, x) - z) / oz;
  for (let i = 0; i < 6; i++) d = (zAt(l, x + ox * d) - z) / oz;
  return d;
}


const GRASS: Finish = FINISH.grass;
const BED: Finish = FINISH.soil;
const TURF: Finish = { layer: 'turf', ground: 'grass', tint: 0xc4d8a0, k: 0.85 };
const BACK: Finish = { layer: 'stone', tint: 0xf2e8d4, k: 1.05, wear: 0.4 };
const BACKTOP: Finish = { layer: 'rockface', tint: 0xf4eee4, k: 1.0, wear: 0.3 };
const TONES = [0xfaf6ea, 0xece8dc, 0xfff2dc, 0xdedcd4, 0xf2e6cc, 0xe4e0d0, 0xffffff, 0xd6d4c8];
const MOSSY = [0xc4c8a4, 0xccc8ac, 0xbcc2a0];
const RAIL: Finish = { layer: 'painted', tint: 0x5a5f55, k: 1, wear: 0.1 };
const PAVE: Finish = { layer: 'concrete', ground: 'sidewalk' };

const CAP = 0.6;
const RECESS = 1.5, BOW = 0.6;
const LAMP: XZ = [102.7, -412.1];


function bedsOf(marks: number[], seed: number) {
  const R = rng(seed), o = [-0.45, -0.2];
  for (const to of marks) {
    const from = o[o.length - 1], n = Math.max(1, Math.round((to - from) / 0.25)), w = Array.from({ length: n }, () => 0.65 + R() * 0.8), t = w.reduce((a, b) => a + b, 0);
    let y = from;
    for (let i = 0; i < n; i++) { y += ((to - from) * w[i]) / t; o.push(i === n - 1 ? to : y); }
  }
  return o;
}
const LEVELS = { left: [1.1, 1.1, 1.85], right: [1.0, 1.5, 2.1] };


interface Col { s: number; x: number; z: number; ox: number; oz: number; level: number; d: number[]; lo: number[]; hi: number[]; tr: number[][][]; out: number; lip: number }
interface Bank { side: Side; cols: Col[]; apron: Col[]; soil: Finish[]; beds: number[]; stair?: number }
const N_R = 4, TOP = N_R - 1;

const P = (c: Col, d: number, y: number): V3 => [c.x + c.ox * d, y, c.z + c.oz * d];
const width = (c: Col, k: number) => c.tr[k][c.tr[k].length - 1][0] - c.d[k];
const backOf = (c: Col, k: number) => c.tr[k][c.tr[k].length - 1][1];
function yOn(c: Col, k: number, d: number) {
  const t = c.tr[k];
  for (let i = 1; i < t.length; i++) if (d <= t[i][0]) return lerp(t[i - 1][1], t[i][1], clamp((d - t[i - 1][0]) / Math.max(t[i][0] - t[i - 1][0], 1e-6), 0, 1));
  return t[t.length - 1][1];
}
function heightAt(c: Col, d: number) {
  for (let k = N_R - 1; k >= 0; k--) if (d >= c.d[k]) return yOn(c, k, d);
  return c.lo[0];
}
function rise(c: Col, k: number) {
  let j = k;
  while (j > 0 && c.d[j] - c.d[j - 1] < 0.3) j--;
  return c.hi[k] - c.lo[j];
}
const capOf = (c: Col, k: number) => (rise(c, k) > 0.06 ? Math.min(lerp(0.5, CAP, smooth(0, 3, c.s)), width(c, k)) : 0);

function colAt(B: Bank, s: number): Col {
  const C = B.cols, step = C[1].s - C[0].s, f = clamp((s - C[0].s) / step, 0, C.length - 1), i = Math.min(C.length - 2, Math.floor(f)), a = C[i], b = C[i + 1], t = f - i;
  const m = (u: number[], v: number[]) => u.map((e, j) => lerp(e, v[j], t));
  const ox = lerp(a.ox, b.ox, t), oz = lerp(a.oz, b.oz, t), l = Math.hypot(ox, oz);
  return { s: lerp(a.s, b.s, t), x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), ox: ox / l, oz: oz / l, level: lerp(a.level, b.level, t), d: m(a.d, b.d), lo: m(a.lo, b.lo), hi: m(a.hi, b.hi), tr: a.tr.map((r, k) => r.map((p, j) => m(p, b.tr[k][j]))), out: lerp(a.out, b.out, t), lip: lerp(a.lip, b.lip, t) };
}

const blur = (v: number[], r: number) => v.map((_, i) => { let t = 0; for (let j = -r; j <= r; j++) t += v[clamp(i + j, 0, v.length - 1)]; return t / (2 * r + 1); });

function layBank(c: Creek, side: Side, datum: number, deck: number): Bank {
  const r = c.run, north = side === 'left', lines = north ? NORTH : SOUTH;
  const ss = r.stations(0, r.len - RECESS, 1), end = ss[ss.length - 1], first = r.bank(0, side);
  const pts = ss.map((s) => r.bank(s, side));
  const W = (i: number, d: number): XZ => [pts[i].x + pts[i].out[0] * d, pts[i].z + pts[i].out[1] * d];
  const G = (i: number, d: number) => c.grade(...W(i, d));
  const h0 = first.half, D = (j: number) => h0.o[j] - h0.o[SHORE], Y = (j: number) => h0.y[j];

  const raw = pts.map((b) => lines.map((l) => reach(l, b.x, b.z, b.out[0], b.out[1])));
  const inner = blur(raw.map((v) => v[0]), 1), outer = blur(raw.map((v) => v[1]), 1);
  const close = (g: number) => { const v = Math.max(0, g) * smooth(0.15, 1.3, g); return v < 0.06 ? 0 : v; };
  const plan = ss.map((s, i) => {
    const shut = 1 - smooth(end - 12, end - 6, s), a = inner[i];
    const g = (v: number) => (close(v) * shut < 0.06 ? 0 : close(v) * shut);
    return [g(a), g(outer[i] - Math.max(0, a))];
  });
  const room = pts.map((_, i) => {
    for (let d = 0.6; d < 14; d += 0.2) { const [x, z] = W(i, d); if (c.onWay(x, z, 0.5) || Math.hypot(x - LAMP[0], z - LAMP[1]) < 1.3) return d; }
    return 14;
  });
  const blend = ss.map((s) => smooth(0.3, north ? 9 : 7, s));
  const cross = blur(pts.map((b) => (north ? 99 : reach(CROSS, b.x, b.z, b.out[0], b.out[1]))), 1);
  const ds = plan.map(([g0, g1], i) => {
    const w = blend[i], d2 = lerp(D(5), g0, w);
    const pocket = north ? 0 : Math.min(d2, close(d2 - cross[i]));
    const d1 = close(close(d2 - pocket) * (1 - smooth(end - 12, end - 6, ss[i])));
    return [0, d1, d2, lerp(D(5), g0 + g1, w)];
  });
  const rawOut = ds.map((d, i) => Math.max(d[TOP] + 0.9, Math.min(room[i] - 0.2, d[TOP] + (north ? 3.2 : 4.5))));
  const outs = blur(rawOut, 2).map((o, i) => Math.min(o, Math.max(ds[i][TOP] + 0.8, room[i])));
  const rawTop = ds.map((d, i) => {
    const edge = G(i, outs[i]), here = G(i, d[TOP] + 0.6), run = outs[i] - d[TOP];
    return Math.max(here + 0.08, edge - 0.07 * run - 0.02);
  });
  const tops = blur(rawTop, 6).map((y, i) => lerp(Math.max(y, datum + (north ? 2.45 : 2.75)), deck, smooth(end - 14, end - 2, ss[i])));

  const cols: Col[] = pts.map((b, i) => {
    const s = ss[i], w = blend[i], d = ds[i], L = b.level;
    const [l0, l1, l2] = LEVELS[side];
    const h0y = lerp(Y(3), datum + l0, w);
    const foot = lerp(Y(5), h0y + (north ? 0 : 0.4 * smooth(1.2, 4.5, d[2])), w);
    const open = s > 15 ? 1 : smooth(0, 0.7, d[2] - d[1]);
    const front = lerp(foot, h0y + Math.min(foot - h0y, 0.1 * smooth(1, 4, d[1])), open);
    const pocket = Math.max(front, lerp(foot, datum + l1, s > 15 ? 1 : smooth(0, 1.2, d[2] - d[1])));
    const hi = [h0y, pocket, Math.max(datum + l2, Y(5), pocket), 0];
    hi[TOP] = Math.max(hi[2], lerp(Y(RIM), tops[i], w));
    const back = [front, pocket, hi[2]];
    const rim = b.rim - b.shore;
    let out = lerp(D(RIM) + 1.2, outs[i], w);
    out = Math.max(out, rim + 0.3, d[TOP] + 0.8);
    const tr: number[][][] = [];
    for (let k = 0; k < TOP; k++) {
      const g = d[k + 1] - d[k], row = [[d[k], hi[k]]];
      const f1 = clamp(D(4) / Math.max(g, 0.1), 0.05, 0.5);
      row.push([d[k] + g * f1, hi[k]], [d[k] + g * lerp(f1, 1, 0.5), lerp(hi[k], back[k], 0.5)]);
      row.push([d[k + 1], back[k]]);
      tr.push(row);
    }
    const flat = CAP + 0.05, y0 = hi[TOP], yE = G(i, out), row = [[d[TOP], y0]];
    for (const f of [0, 0.35, 0.7, 1]) {
      const q = lerp(d[TOP] + flat, out, f), y = lerp(y0, yE, (smooth(0, 1, f) + f) / 2);
      row.push([q, f === 1 ? yE : lerp(G(i, q), y, w)]);
    }
    tr.push(row);
    return { s, x: b.x, z: b.z, ox: b.out[0], oz: b.out[1], level: L, d, lo: [L, ...back], hi, tr, out, lip: G(i, out + 0.35) - 0.04 };
  });
  const last = cols[cols.length - 1], q = r.centre(end), apron: Col[] = [];
  let reachOn = 1.8;
  while (reachOn > 0.6 && [0, 0.5, 1].some((f) => c.onWay(last.x + q.dx * reachOn + last.ox * last.out * f, last.z + q.dz * reachOn + last.oz * last.out * f, 0.2))) reachOn -= 0.2;
  for (let i = 1; i <= 3; i++) {
    const t = i / 3, x = last.x + q.dx * reachOn * t, z = last.z + q.dz * reachOn * t;
    const g = (d: number) => c.grade(x + last.ox * d, z + last.oz * d);
    const row = last.tr[TOP].map(([d, y], j) => [d, j === 4 ? g(d) : lerp(y, g(d), smooth(0, 1, t))]);
    const y = row[0][1];
    apron.push({ ...last, s: end + reachOn * t, x, z, d: [0, 0, 0, 0], lo: [last.level, y, y, y], hi: [y, y, y, y], tr: [...last.tr.slice(0, TOP).map((t) => t.map(() => [0, y])), row], lip: g(last.out + 0.35) - 0.04 });
  }
  const [l0, l1, l2] = LEVELS[side];
  return { side, cols, apron, soil: north ? [BED, BED, BED, GRASS] : [GRASS, TURF, TURF, GRASS], beds: north ? bedsOf([l0, l2, 4.2], 4411) : bedsOf([l0, l1, l2, 4.2], 977) };
}


interface Node { x: number; z: number; nx: number; nz: number; lo: number; hi: number; depth: number; wet: number; s: number; joined?: boolean }
interface WallOpts { seed: number; datum: number; beds: number[]; sink?: number; cap?: boolean; ends?: boolean; coarse?: number }

function nodeAt(W: Node[], s: number): Node {
  let i = 0, j = W.length - 1;
  while (j - i > 1) { const m = (i + j) >> 1; if (W[m].s <= s) i = m; else j = m; }
  const a = W[i], b = W[j], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1), nx = lerp(a.nx, b.nx, t), nz = lerp(a.nz, b.nz, t), l = Math.hypot(nx, nz) || 1;
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), nx: nx / l, nz: nz / l, lo: lerp(a.lo, b.lo, t), hi: lerp(a.hi, b.hi, t), depth: lerp(a.depth, b.depth, t), wet: lerp(a.wet, b.wet, t), s, joined: a.joined && b.joined };
}
const at = (q: Node, w: number, y: number): V3 => [q.x + q.nx * w, y, q.z + q.nz * w];
const damp = (y: number, wet: number) => lerp(0.55, 1, smooth(-0.05, 0.7, y - wet));
const age = (x: number, y: number, z: number) => 0.9 + 0.18 * noise(x / 4.5 + y / 6, z / 4.5, 23);
function tint(k: Mesh, c: number[], f: number, g = 0) { k.c = [Math.min(255, c[0] * f * (1 - g * 0.14)), Math.min(255, c[1] * f * (1 + g * 0.02)), Math.min(255, c[2] * f * (1 - g * 0.3))]; }

function measure(W: Node[]) {
  W[0].s = 0;
  for (let i = 1; i < W.length; i++) W[i].s = W[i - 1].s + Math.hypot(W[i].x - W[i - 1].x, W[i].z - W[i - 1].z);
  return W;
}

interface SlabOpts { push: number; depth: number; crest: boolean; under?: boolean; rough?: number;   rake?: number;   full?: boolean;   foot?: number }

function slab(k: Kit, A: Node, B: Node, y0: number, y1: number, R: () => number, o: SlabOpts) {
  const dx = B.x - A.x, dz = B.z - A.z, L = Math.hypot(dx, dz), H = y1 - y0;
  if (L < 0.14 || H < 0.06) return;
  const ux = dx / L, uz = dz / L;
  let nx = -uz, nz = ux;
  if (nx * (A.nx + B.nx) + nz * (A.nz + B.nz) < 0) { nx = -nx; nz = -nz; }
  const mid = y0 + H / 2, green = clamp(1 - (mid - A.wet) / 0.6, 0, 1);
  const tone = green > 0.45 && R() < 0.7 ? MOSSY[Math.floor(R() * MOSSY.length)] : TONES[Math.floor(R() * TONES.length)];
  k.paint('rockface', tone, (0.9 + R() * 0.3) * age(A.x, mid, A.z), 0.25 + R() * 0.4);
  const base = k.c.slice(), u0 = R() * 20, v0 = R() * 20, rough = o.rough ?? 1;
  const dim = (y: number) => damp(y, A.wet) * (o.foot === undefined ? 1 : lerp(0.78, 1, smooth(0, 0.35, y - o.foot)));
  const tilt = (R() - 0.5) * 0.08 * rough, lean = (R() - 0.5) * 0.035 * rough, roll = (o.rake ?? 0) + (R() - 0.5) * (o.crest ? 0.015 : 0.025) * Math.min(1, rough);
  const pitch = (R() - 0.5) * 0.3 * rough;
  const F = (u: number) => o.push + tilt * (u / L - 0.5);
  const big = o.crest ? 1.4 : 1, ca = Math.min(L * 0.25, (0.02 + R() * R() * 0.16 * rough) * big), cb = Math.min(L * 0.25, (0.02 + R() * R() * 0.16 * rough) * big);
  const ra = Math.min(0.12, 0.025 + ca * (0.25 + R() * 0.35)), rb = Math.min(0.12, 0.025 + cb * (0.25 + R() * 0.35));
  const back = -o.depth, loose = o.crest && !o.full;
  const skew = loose ? (R() - 0.5) * 0.16 : 0;
  const plan: number[][] = [[loose ? R() * 0.06 : 0, back + skew], [R() * 0.015, F(0) - ra], [ca, F(ca)]];
  const inner = L > 1.5 ? 2 : L > 0.75 ? 1 : 0;
  for (let i = 1; i <= inner; i++) { const u = lerp(ca, L - cb, (i + (R() - 0.5) * 0.5) / (inner + 1)); plan.push([u, F(u) + (R() - 0.45) * 0.08 * rough * big]); }
  plan.push([L - cb, F(L - cb)], [L - R() * 0.015, F(L) - rb], [L - (loose ? R() * 0.06 : 0), back - skew]);
  const n = plan.length, bev = Math.min(0.014 + R() * 0.022, H * 0.16), low = Math.min(0.012 + R() * 0.02, H * 0.15);
  const jag = plan.map(() => 0.6 + R() * 1.0), chip = plan.map(() => (o.crest ? 0 : R() * Math.min(0.025, H * 0.1) * rough));
  const W3 = (u: number, w: number, y: number) => [A.x + ux * u + nx * w, y + roll * (u / L - 0.5), A.z + uz * u + nz * w];
  const ring = (inset: number, shift: number, y: (i: number) => number) => plan.map(([u, w], i) => {
    if (i === 0 || i === n - 1) return W3(u, w, y(i ? n - 2 : 1));
    const e = inset * jag[i];
    return W3(u + (u < L / 2 ? 1 : -1) * e * Math.min(1, Math.abs(u - L / 2) / (L / 2)) * 0.7, w - e + shift, y(i));
  });
  const bevelled = o.crest || !!o.under || o.push > 0.06;
  const R0 = ring(bevelled ? low * 1.5 : 0, -lean, () => y0), R1 = ring(0, -lean, (i) => y0 + low * jag[i]), R2 = ring(0, lean, (i) => y1 - chip[i] - bev * jag[i]), R3 = ring(bev * 1.3, lean, (i) => y1 - chip[i]);
  const cu = L / 2, cw = (back + o.push) / 2 - 0.02, d0 = dim(y0 + 0.03), d1 = dim(y1 - 0.03), dm = dim(mid);
  let run = 0;
  for (let i = 0; i + 1 < n; i++) {
    const [ua, wa] = plan[i], [ub, wb] = plan[i + 1], l = Math.hypot(ub - ua, wb - wa) || 1;
    let pu = (wb - wa) / l, pw = -(ub - ua) / l;
    if (pu * ((ua + ub) / 2 - cu) + pw * ((wa + wb) / 2 - cw) < 0) { pu = -pu; pw = -pw; }
    const ex = ux * pu + nx * pw, ez = uz * pu + nz * pw, sideFace = i === 0 || i === n - 2;
    const band = (lo: number[][], hi: number[][], s0: number, s1: number, up: number) => {
      const q = [lo[i], lo[i + 1], hi[i + 1], hi[i]], nl = Math.hypot(1, up);
      quad(k, q, [ex / nl, up / nl, ez / nl], q.map((v, j) => [u0 + run + (j === 1 || j === 2 ? l : 0), v0 + v[1] + (j > 1 ? up * 0.02 : 0)]), undefined, (j) => tint(k, base, j < 2 ? s0 * d0 : s1 * d1, green * 0.6));
    };
    if (sideFace) band(R0, R3, o.full ? 0.75 : 0.55, o.full ? 0.92 : 0.78, 0);
    else {
      if (bevelled) {
        band(R0, R1, 0.42, 0.7, -0.7);
        band(R1, R2, 0.8, o.crest ? 1.02 : 0.92, pitch);
      } else band(R0, R2, 0.68, 0.92, pitch);
      band(R2, R3, 1.08, 1.14, 0.9);
    }
    run += l;
  }
  tint(k, base, (o.crest ? 1.06 : 0.7) * d1, green * 0.6);
  const i0 = k.n;
  for (const v of R3) k.v(v[0], v[1], v[2], 0, 1, 0, u0 + v[0], v0 + v[2]);
  for (let i = 1; i + 1 < n; i++) k.up(i0, i0 + i, i0 + i + 1);
  if (o.crest) {
    tint(k, base, 0.82 * dm, green * 0.6);
    const a = R3[0], b = R3[n - 1], h = o.full ? H : 0.12;
    quad(k, [[a[0], a[1] - h, a[2]], [b[0], b[1] - h, b[2]], b, a], [-nx, 0, -nz], [[0, 0], [L, 0], [L, h], [0, h]]);
  }
  if (o.crest || o.under) {
    tint(k, base, 0.4 * d0, green * 0.6);
    const j0 = k.n, q = [R0[0], R0[2], R0[n - 3], R0[n - 1]];
    for (const v of q) k.v(v[0], v[1], v[2], 0, -1, 0, u0 + v[0], v0 + v[2]);
    const cr = (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]);
    if (cr > 0) k.idx.push(j0, j0 + 1, j0 + 2, j0, j0 + 2, j0 + 3); else k.idx.push(j0, j0 + 2, j0 + 1, j0, j0 + 3, j0 + 2);
  }
}

function masonry(o: Sink, W: Node[], opt: WallOpts) {
  if (W.length < 2) return;
  const len = W[W.length - 1].s, sink = opt.sink ?? 0.1, cap = opt.cap ?? true, inset = o.near ? -0.05 : 0, BEDS = opt.beds;
  const stride = o.lod ? 5 : o.quality === 'low' ? 2 : 1, idx: number[] = [];
  for (let i = 0; i < W.length - 1; i += stride) idx.push(i);
  idx.push(W.length - 1);
  const k = paint(o.mid, BACK), base = k.c.slice();
  for (let j = 0; j + 1 < idx.length; j++) {
    const a = W[idx[j]], b = W[idx[j + 1]];
    if (a.hi - a.lo < 0.01 && b.hi - b.lo < 0.01) continue;
    const q = [at(a, inset, a.lo - sink), at(b, inset, b.lo - sink), at(b, inset, b.hi), at(a, inset, a.hi)];
    quad(k, q, [a.nx, 0, a.nz], [[a.s, q[0][1]], [b.s, q[1][1]], [b.s, q[2][1]], [a.s, q[3][1]]], undefined, (i) => tint(k, base, damp(q[i][1], a.wet) * (o.near ? 0.55 : 1)));
  }
  if (opt.ends) for (const e of [0, 1]) {
    const a = W[e ? W.length - 1 : 0], b = W[e ? W.length - 2 : 1], dp = Math.max(a.depth, 0.3);
    paint(k, BACK, 0.85);
    quad(k, [at(a, inset, a.lo - sink), at(a, -dp, a.lo - sink), at(a, -dp, a.hi), at(a, inset, a.hi)], [a.x - b.x, 0, a.z - b.z], [[0, 0], [dp, 0], [dp, 1], [0, 1]]);
  }
  if (opt.ends && cap) for (let j = 0; j + 1 < idx.length; j++) {
    const a = W[idx[j]], b = W[idx[j + 1]], t = [at(a, inset, a.hi), at(b, inset, b.hi), at(b, -b.depth, b.hi), at(a, -a.depth, a.hi)];
    paint(o.flat, BACKTOP, o.near ? 0.6 : 1);
    quad(o.flat, t, [0, 1, 0], t.map((v) => [v[0], v[2]]));
  }
  if (!o.near) return;
  const R = rng(opt.seed), dense = (o.quality === 'ultra' ? 1.15 : o.quality === 'high' ? 1.3 : 1.7) * (opt.coarse ?? 1);
  let lo = Infinity, hi = -Infinity;
  for (const q of W) if (q.hi - q.lo > 0.05) { lo = Math.min(lo, q.lo); hi = Math.max(hi, q.hi); }
  const COPE = 0.21;
  const capped = (q: Node) => cap && q.depth > 0.12;
  const under = (q: Node) => {
    if (!capped(q)) return q.hi;
    const y = q.hi - COPE;
    for (const b of BEDS) { const e = opt.datum + b; if (e > y - 0.1 && e < y + 0.04) return Math.max(q.lo, e); }
    return Math.max(q.lo, y);
  };
  const bowOut = (s0: number, s1: number) => {
    const a = nodeAt(W, s0), b = nodeAt(W, s1), m = nodeAt(W, (s0 + s1) / 2);
    return (m.x - (a.x + b.x) / 2) * m.nx + (m.z - (a.z + b.z) / 2) * m.nz;
  };
  const lay = (size: number, shows: (q: Node) => boolean, put: (A: Node, M: Node, B: Node, out: number) => void) => {
    for (let s = -R() * 1.2; s < len;) {
      let l = (size + Math.pow(R(), 1.4) * 1.15) * dense;
      if (R() < 0.1) l *= 0.6;
      while (l > 0.7 && Math.abs(bowOut(Math.max(0, s), Math.min(len, s + l))) > 0.05) l *= 0.75;
      let s0 = Math.max(0, s), s1 = Math.min(len, s + l);
      if (len - s1 < 0.45) s1 = len;
      s = s1;
      if (s1 - s0 < 0.16) continue;
      let m = -1;
      for (const f of [0.5, 0.1, 0.9]) if (shows(nodeAt(W, lerp(s0, s1, f)))) { m = lerp(s0, s1, f); break; }
      if (m < 0) continue;
      if (!shows(nodeAt(W, s0))) { let a = s0, b = m; for (let i = 0; i < 7; i++) { const c = (a + b) / 2; if (shows(nodeAt(W, c))) b = c; else a = c; } s0 = b; }
      if (!shows(nodeAt(W, s1))) { let a = m, b = s1; for (let i = 0; i < 7; i++) { const c = (a + b) / 2; if (shows(nodeAt(W, c))) a = c; else b = c; } s1 = a; }
      if (s1 - s0 < 0.16) continue;
      put(nodeAt(W, s0 + 0.004), nodeAt(W, (s0 + s1) / 2), nodeAt(W, s1 - 0.004), Math.max(0, bowOut(s0, s1)));
    }
  };
  for (let r = 0; r + 1 < BEDS.length; r++) {
    const b0 = opt.datum + BEDS[r], b1 = opt.datum + BEDS[r + 1], th = b1 - b0;
    if (b1 < lo - 0.05 || b0 > hi) continue;
    lay(0.6 + th * 1.5, (q) => q.hi - q.lo >= 0.06 && b1 >= q.lo + (q.joined ? 0.02 : 0.04) && b0 < under(q) - (capped(q) ? 0.05 : 0.02), (A, M, B, out) => {
      const foot = Math.min(A.lo, B.lo, M.lo);
      const y0 = M.joined ? b0 : Math.max(b0, foot - (sink > 0.2 ? 0.3 : 0.12));
      const top = Math.min(b1, capped(M) ? Math.max(under(A), under(B), under(M)) + 0.06 : Math.max(A.hi, B.hi, M.hi) + 0.01);
      const jut = R() < 0.12, push = out + (jut ? 0.1 + R() * 0.05 : 0.012 + R() * 0.07), depth = 0.12;
      const f = o.fine(M.x, M.z), shade = !M.joined && sink < 0.2 ? foot : undefined;
      if (th > 0.28 && top - y0 > 0.25 && R() < 0.3) {
        const y = y0 + (top - y0) * (0.4 + R() * 0.2);
        slab(f, A, B, y0, y, R, { push: push + 0.02, depth, crest: false, foot: shade });
        slab(f, A, B, y, top, R, { push: push - 0.01, depth, crest: false, foot: shade });
      } else slab(f, A, B, y0, top, R, { push, depth, crest: false, under: jut, foot: shade });
    });
  }
  if (cap) lay(0.85, (q) => q.hi - q.lo >= 0.06 && capped(q), (A, M, B, out) => {
    const top = (A.hi + B.hi) / 2 + 0.025 + R() * 0.02, rake = clamp(B.hi - A.hi, -0.25, 0.25);
    const y0 = Math.min(top - COPE - 0.03, under(M) - 0.01) - R() * 0.02;
    slab(o.fine(M.x, M.z), A, B, y0, top, R, { push: out + 0.04 + R() * 0.06, depth: Math.max(0.22, Math.min(M.depth, CAP) * (0.9 + R() * 0.3)), crest: true, rake });
  });
}


function wallOf(B: Bank, k: number): Node[] {
  const W: Node[] = B.cols.map((c) => {
    let j = k;
    while (j > 0 && c.d[j] - c.d[j - 1] < 0.03 && c.hi[j - 1] - c.lo[j - 1] < 0.01) j--;
    const p = P(c, c.d[k], 0), joined = j > 0 && c.d[j] - c.d[j - 1] < 0.03;
    return { x: p[0], z: p[2], nx: -c.ox, nz: -c.oz, lo: c.lo[k], hi: c.hi[k], depth: capOf(c, k), wet: c.level, s: 0, joined };
  });
  const N = W.map((q, i) => {
    const a = W[Math.max(0, i - 1)], b = W[Math.min(W.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    let nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
    if (nx * q.nx + nz * q.nz < 0) { nx = -nx; nz = -nz; }
    return [nx, nz];
  });
  W.forEach((q, i) => { q.nx = N[i][0]; q.nz = N[i][1]; });
  return measure(W);
}

function drawTreads(o: Sink, B: Bank) {
  const C = [...B.cols, ...B.apron], stride = o.lod ? 5 : 1, idx: number[] = [];
  for (let i = 0; i < B.cols.length - 1; i += stride) idx.push(i);
  idx.push(B.cols.length - 1, C.length - 1);
  if (!o.lod) idx.splice(idx.length - 1, 0, C.length - 3, C.length - 2);
  for (let ii = 0; ii + 1 < idx.length; ii++) {
    const a = C[idx[ii]], b = C[idx[ii + 1]], tail = idx[ii] >= B.cols.length - 1;
    for (let k = 0; k < N_R; k++) {
      if (width(a, k) < 0.005 && width(b, k) < 0.005) continue;
      const ca = tail ? 0 : capOf(a, k), cb = tail ? 0 : capOf(b, k);
      if (ca + cb > 0.01) {
        const k2 = paint(o.flat, BACKTOP, o.near ? 0.6 : 1), e = o.near ? -0.04 : 0;
        const t = [P(a, a.d[k] + e, a.hi[k]), P(b, b.d[k] + e, b.hi[k]), P(b, b.d[k] + cb, b.hi[k]), P(a, a.d[k] + ca, a.hi[k])];
        quad(k2, t, [0, 1, 0], t.map((v) => [v[0], v[2]]));
      }
      const n = a.tr[k].length;
      const row = (c: Col, cp: number) => c.tr[k].map(([d, y], j) => {
        const d0 = c.d[k] + (cp ? Math.min(width(c, k), o.near ? 0.1 : cp) : 0), dip = cp ? 0.012 : 0;
        if (j === 0 || d < d0) return [d0, yOn(c, k, d0) - dip];
        return [d, d < c.d[k] + cp + 0.1 ? y - dip : y];
      });
      const ra = row(a, ca), rb = row(b, cb);
      const nrm = (c: Col, r: number[][], j: number) => {
        const p = r[Math.max(0, j - 1)], q = r[Math.min(n - 1, j + 1)], g = (q[1] - p[1]) / Math.max(q[0] - p[0], 0.3), l = Math.hypot(g, 1);
        return [(-c.ox * g) / l, 1 / l, (-c.oz * g) / l];
      };
      const m = surface(o, B.soil[k], a.x, a.z), base = m.c.slice();
      let up = k + 1;
      while (up < TOP && width(a, up) < 0.03) up++;
      const foot = k < TOP && a.hi[up] - a.lo[k + 1] > 0.1 ? 0.8 : 1;
      const step = o.lod ? n - 1 : 1;
      for (let j = 0; j + 1 < n; j += step) {
        const e = j + step, q = [P(a, ra[j][0], ra[j][1]), P(b, rb[j][0], rb[j][1]), P(b, rb[e][0], rb[e][1]), P(a, ra[e][0], ra[e][1])];
        quad(m, q, [0, 1, 0], q.map((v) => [v[0], v[2]]), [nrm(a, ra, j), nrm(b, rb, j), nrm(b, rb, e), nrm(a, ra, e)], (v) => tint(m, base, v > 1 && e === n - 1 ? foot : 1));
      }
    }
    const m = surface(o, GRASS, a.x, a.z), ya = backOf(a, TOP), yb = backOf(b, TOP);
    const q = [P(a, a.out, ya), P(b, b.out, yb), P(b, b.out + 0.35, b.lip), P(a, a.out + 0.35, a.lip)];
    quad(m, q, [0, 1, 0], q.map((v) => [v[0], v[2]]));
  }
  const lipEnd = (c: Col, dir: number, from: number, over: number) => {
    for (let k = from; k < N_R; k++) {
      const m = surface(o, B.soil[k], c.x, c.z), t = c.tr[k];
      for (let j = 0; j + 1 < t.length; j++) {
        if (t[j + 1][0] - t[j][0] < 0.02) continue;
        const a = P(c, t[j][0], t[j][1]), b = P(c, t[j + 1][0], t[j + 1][1]), sh = (p: V3, e: number, y: number): V3 => [p[0] + dir * e, p[1] + y, p[2]];
        const strip = (e0: number, y0: number, e1: number, y1: number) => { const q = [sh(a, e0, y0), sh(b, e0, y0), sh(b, e1, y1), sh(a, e1, y1)]; quad(m, q, [0, 1, 0], q.map((v) => [v[0], v[2]])); };
        if (over) { strip(-0.25, -0.01, 0, over); strip(0, over, 0.3, -0.04); } else strip(0, 0, 0.3, -0.05);
      }
    }
  };
  lipEnd(C[0], -1, 0, 0.012); lipEnd(C[C.length - 1], 1, TOP, 0);
}

function solid(B: Bank) {
  const pos: number[] = [], idx: number[] = [];
  let W = 0;
  const C = [...B.cols, ...B.apron];
  C.forEach((c, i) => {
    const row: number[][] = [[-0.2, c.lo[0] - 0.3]];
    for (let k = 0; k < N_R; k++) {
      row.push([c.d[k], c.lo[k]]);
      for (const p of c.tr[k]) row.push(p);
    }
    row.push([c.out + 0.05, backOf(c, 2)]);
    let last = -1;
    for (const [d, y] of row) { last = Math.max(d, last + 0.004); pos.push(...P(c, last, y)); }
    W = row.length;
    if (i) for (let j = 0; j + 1 < W; j++) { const a = (i - 1) * W + j, b = a + W; idx.push(a, b, b + 1, a, b + 1, a + 1); }
  });
  const xz = (v: V3): XZ => [v[0], v[2]];
  const ring = [...C.map((c) => xz(P(c, -0.15, 0))), ...C.slice().reverse().map((c) => xz(P(c, c.out, 0)))];
  return { pos, idx, ring };
}


function railing(o: Sink, line: V3[]) {
  const H = 1.07, k = paint(o.mid, RAIL), up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
  const rect = (w: number, h: number) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const posts = spaced(line, o.lod ? 3.4 : 1.75);
  for (const p of posts) {
    k.strut(up(p, -0.1), up(p, H - 0.01), 0.06, 0.06);
    if (o.near) paint(o.fine(p[0], p[2]), RAIL).strut(up(p, -0.06), up(p, 0.03), 0.14, 0.14);
  }
  k.sweep(rect(0.1, 0.03), line.map((p) => up(p, H)), { caps: !o.lod });
  if (o.lod) return;
  k.sweep(rect(0.045, 0.03), line.map((p) => up(p, H - 0.14)), { caps: true });
  k.sweep(rect(0.045, 0.03), line.map((p) => up(p, 0.11)), { caps: true });
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]));
  const total = along[along.length - 1], bay = total / (posts.length - 1);
  const Q = (u: number, h: number): V3 => {
    let i = 1;
    while (i < line.length - 1 && along[i] < u) i++;
    const t = (u - along[i - 1]) / (along[i] - along[i - 1] || 1), a = line[i - 1], b = line[i];
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + h, lerp(a[2], b[2], t)];
  };
  for (let i = 0; i + 1 < posts.length; i++) {
    const u0 = i * bay, a = posts[i], f = paint(o.near ? o.fine(a[0], a[2]) : o.mid, RAIL);
    f.strut(Q(u0 + bay / 2, H - 0.14), Q(u0 + bay / 2, H), 0.03, 0.03);
    if (!o.near) { for (let u = 0.4; u < bay - 0.2; u += 0.4) f.tube(Q(u0 + u, 0.11), Q(u0 + u, H - 0.14), 0.014, 3); continue; }
    const fr = 0.28;
    f.strut(Q(u0 + fr, 0.11), Q(u0 + fr, H - 0.14), 0.028, 0.028);
    for (const h of [H - 0.27, H - 0.38]) f.strut(Q(u0, h), Q(u0 + fr, h), 0.024, 0.024);
    const n = Math.max(1, Math.round((bay - fr) / 0.12));
    for (let j = 1; j < n; j++) { const u = u0 + fr + ((bay - fr) * j) / n; f.tube(Q(u, 0.11), Q(u, H - 0.14), 0.011, 4); }
  }
}


interface Head {
  dir: XZ; ac: XZ; level: number; top: number; half: number; o: XZ; mouth: number; soffit: number;
  A(u: number, w: number, y: number): V3;
  F(u: number, w: number, y: number): V3;
  rear(u: number): number;
  y(u: number, w: number): number;
}
const WING = 1.1, EDGE = -0.13, FASCIA = 0.28;
const bow = (u: number, half: number) => { const t = clamp(u / half, -1, 1); return -BOW * (1 - t * t); };

function headOf(c: Creek, N: Bank, S: Bank, top: number): Head {
  const a = N.cols[N.cols.length - 1], b = S.cols[S.cols.length - 1], q = c.run.centre(a.s);
  const dir: XZ = [q.dx, q.dz], ac: XZ = [-q.dz, q.dx], half = Math.hypot(b.x - a.x, b.z - a.z) / 2, o: XZ = [(a.x + b.x) / 2, (a.z + b.z) / 2];
  const A = (u: number, w: number, y: number): V3 => [o[0] + ac[0] * u + dir[0] * w, y, o[1] + ac[1] * u + dir[1] * w];
  const F = (u: number, w: number, y: number) => A(u, w + bow(u, half), y);
  const U = half + WING, n = 12, rears: number[] = [], hs: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = lerp(-U, U, i / n);
    let w = RECESS;
    while (w < RECESS + 3) { const p = A(u, w, 0); if (c.onWay(p[0], p[2], 0)) break; w += 0.1; }
    w += 0.25;
    const p = A(u, w, 0);
    rears.push(w); hs.push(c.grade(p[0], p[2]) + 0.03);
  }
  const look = (v: number[], u: number) => { const f = clamp(((u + U) / (2 * U)) * n, 0, n), i = Math.min(n - 1, Math.floor(f)); return lerp(v[i], v[i + 1], f - i); };
  const rear = (u: number) => look(rears, u);
  const y = (u: number, w: number) => { const p = A(u, w, 0), f = clamp((w - 0.2) / (rear(u) - 0.2), 0, 1), v = lerp(top, look(hs, u), f); return f > 0 ? Math.max(v, Math.min(c.grade(p[0], p[2]) + 0.03, top + 0.3)) : v; };
  return { dir, ac, level: a.level, top, half, o, mouth: half - 0.7, soffit: a.level + 1.5, A, F, rear, y };
}

function drawHead(o: Sink, h: Head, datum: number, beds: number[]) {
  const { dir, ac, level, top, half, F, A, mouth: mw, soffit: mt } = h;
  const out = [-dir[0], 0, -dir[1]], deep = RECESS - 0.04, lip = top - FASCIA, U = half + WING;
  const node = (u: number, lo: number, hi: number): Node => {
    const p = F(u, 0, 0), t = clamp(u / half, -1, 1), sl = (2 * BOW * t) / half, nx = -dir[0] + ac[0] * sl, nz = -dir[1] + ac[1] * sl, l = Math.hypot(nx, nz);
    return { x: p[0], z: p[2], nx: nx / l, nz: nz / l, lo, hi, depth: 0.3, wet: level, s: 0 };
  };
  for (const g of [-1, 1]) masonry(o, measure([0, 0.5, 1].map((t) => node(g * lerp(mw, half + 0.15, t), level, mt))), { seed: 71 + g, datum, beds, sink: 0.5, cap: false });
  const lintel = Math.min(lip - 0.15, mt + 0.32);
  const span = measure(Array.from({ length: 9 }, (_, i) => node(lerp(-half - 0.15, half + 0.15, i / 8), mt, lip)));
  masonry(o, span.map((q) => ({ ...q, lo: lintel })), { seed: 77, datum, beds, sink: 0, cap: false });
  const k = o.mid, uv = [[0, 0], [2, 0], [2, 2], [0, 2]], n = o.lod ? 4 : 12;
  paint(k, BACK, o.near ? 0.45 : 1);
  for (let i = 0; i + 1 < span.length; i++) {
    const a = span[i], b = span[i + 1], e = o.near ? -0.04 : 0;
    quad(k, [at(a, e, mt), at(b, e, mt), at(b, e, lintel), at(a, e, lintel)], out, [[a.s, mt], [b.s, mt], [b.s, lintel], [a.s, lintel]]);
  }
  if (o.near) {
    const R = rng(5), L = span[span.length - 1].s, cuts = [0, 0.2, 0.5, 0.8, 1];
    for (let i = 0; i + 1 < cuts.length; i++) slab(o.fine(h.o[0], h.o[1]), nodeAt(span, cuts[i] * L + 0.006), nodeAt(span, cuts[i + 1] * L - 0.006), mt - 0.01, lintel, R, { push: 0.07, depth: 0.3, crest: false, under: true, rough: 0.4 });
  }
  const us = Array.from({ length: n + 1 }, (_, i) => lerp(-U, U, i / n));
  const rows = o.lod ? 1 : 4;
  const D = (u: number, t: number): V3 => { const w = lerp(bow(u, half) + EDGE + 0.03, h.rear(u), t); return A(u, w, h.y(u, w)); };
  for (let i = 0; i < n; i++) {
    const u0 = us[i], u1 = us[i + 1];
    k.paint('concrete', 0xf6f2ea, 1.15, 0.35);
    quad(k, [F(u0, EDGE, lip), F(u1, EDGE, lip), F(u1, EDGE, top - 0.03), F(u0, EDGE, top - 0.03)], out, [[u0, 0], [u1, 0], [u1, 0.25], [u0, 0.25]]);
    quad(k, [F(u0, EDGE, top - 0.03), F(u1, EDGE, top - 0.03), D(u1, 0), D(u0, 0)], [-dir[0], 1, -dir[1]], [[u0, 0.25], [u1, 0.25], [u1, 0.3], [u0, 0.3]]);
    k.paint('concrete', 0xffffff, 0.55, 0.4);
    quad(k, [F(u0, EDGE, lip), F(u1, EDGE, lip), F(u1, 0.1, lip), F(u0, 0.1, lip)], [0, -1, 0], uv);
    const g = surface(o, PAVE, h.o[0], h.o[1]);
    for (let j = 0; j < rows; j++) {
      const t0 = j / rows, t1 = (j + 1) / rows, q = [D(u0, t0), D(u1, t0), D(u1, t1), D(u0, t1)];
      quad(g, q, [0, 1, 0], [[u0, t0 * 3], [u1, t0 * 3], [u1, t1 * 3], [u0, t1 * 3]]);
    }
  }
  for (const g of [-1, 1]) for (let j = 0; j < rows; j++) {
    k.paint('concrete', 0xf6f2ea, 1.0, 0.35);
    const a = j ? D(g * U, j / rows) : F(g * U, EDGE, top - 0.03), b = D(g * U, (j + 1) / rows);
    quad(k, [[a[0], a[1] - 0.7, a[2]], [b[0], b[1] - 0.7, b[2]], b, a], [ac[0] * g, 0, ac[1] * g], [[j, 0], [j + 1, 0], [j + 1, 0.7], [j, 0.7]]);
  }
  const lo = level - 0.6;
  const barrel = (q: V3[], nrm: number[], sh: number[]) => { k.paint('concrete', 0xd8d4cc, 1, 0.6); const base = k.c.slice(); quad(k, q, nrm, uv, undefined, (i) => tint(k, base, sh[i])); };
  for (const g of [-1, 1]) barrel([F(g * mw, -0.06, lo), A(g * mw, deep, lo), A(g * mw, deep, mt), F(g * mw, -0.06, mt)], [-ac[0] * g, 0, -ac[1] * g], [0.55, 0.04, 0.04, 0.5]);
  for (let i = 0; i < 6; i++) {
    const u0 = lerp(-mw, mw, i / 6), u1 = lerp(-mw, mw, (i + 1) / 6);
    barrel([F(u0, -0.05, mt), F(u1, -0.05, mt), A(u1, deep, mt), A(u0, deep, mt)], [0, -1, 0], [0.4, 0.4, 0.03, 0.03]);
  }
  k.paint('matte', 0x0c0c0c, 0.2, 0);
  quad(k, [A(-mw, deep, lo), A(mw, deep, lo), A(mw, deep, mt), A(-mw, deep, mt)], out, uv);
}


interface Flight { Q: (u: number, d: number, y: number) => V3; hw: number; d0: number; d1: number; d2: number; y0: number; y1: number; n: number; go: number }
export const wayOut: V3[] = [];

function stairway(B: Bank, s: number) {
  const c = colAt(B, s), tx = c.oz, tz = -c.ox, wet = c.level;
  const Q = (u: number, d: number, y: number): V3 => [c.x + c.ox * d + tx * u, y, c.z + c.oz * d + tz * u];
  const ground = (u: number, d: number) => {
    const p = Q(u, d, 0);
    let best = c, m = Infinity;
    for (const q of B.cols) { const e = Math.abs((p[0] - q.x) * tx + (p[2] - q.z) * tz); if (e < m) { m = e; best = q; } }
    return heightAt(best, (p[0] - best.x) * best.ox + (p[2] - best.z) * best.oz);
  };
  const F: Flight[] = [];
  {
    const hw = 0.5, off = -0.42, go = 0.4, y0 = wet - 0.3, y1 = Math.max(ground(-0.6, 0.3), ground(0.6, 0.3)) + 0.04, n = Math.ceil((y1 - y0) / 0.22);
    F.push({ Q: (u, d, y) => Q(d, off + u, y), hw, d0: -0.6 - n * go, d1: -0.6, d2: 0.7, y0, y1, n, go });
  }
  for (let k = 1; k < N_R; k++) {
    if (c.hi[k] - c.lo[k] < 0.1) continue;
    const hw = 0.75, go = 0.38, d1 = c.d[k], y1 = Math.max(...[-hw, 0, hw].map((u) => ground(u, d1 + 0.3))) + 0.04;
    let y0 = ground(0, d1 - 0.2), n = 1;
    for (let i = 0; i < 3; i++) { n = Math.max(1, Math.ceil((y1 - y0) / 0.22)); y0 = Math.min(...[-hw, 0, hw].map((u) => ground(u, d1 - n * go))); }
    F.push({ Q, hw, d0: d1 - n * go, d1, d2: d1 + 0.3, y0, y1, n, go });
  }
  const pos: number[] = [], idx: number[] = [];
  const face = (q: V3[]) => { const i = pos.length / 3; for (const p of q) pos.push(...p); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  F.forEach((f, i) => {
    const { Q: W, hw } = f, lo = f.y0 - 0.5, a = f.d0 - f.go / 2, b = f.d1 - f.go / 2, inner = i ? hw : hw + 0.5;
    face([W(-hw, a, f.y0), W(hw, a, f.y0), W(hw, b, f.y1), W(-hw, b, f.y1)]);
    face([W(-hw, b, f.y1), W(inner, b, f.y1), W(inner, f.d2, f.y1), W(-hw, f.d2, f.y1)]);
    for (const g of [-1, 1]) {
      face([W(g * hw, a, lo), W(g * hw, b, lo), W(g * hw, b, f.y1), W(g * hw, a, f.y0)]);
      if (g < 0 || i) face([W(g * hw, b, lo), W(g * hw, f.d2, lo), W(g * hw, f.d2, f.y1), W(g * hw, b, f.y1)]);
    }
    if (!i) face([W(-hw, f.d2, lo), W(inner, f.d2, lo), W(inner, f.d2, f.y1), W(-hw, f.d2, f.y1)]);
  });
  const draw = (o: Sink) => {
    const R = rng(321);
    const flat = (k: Kit, q: V3[], N: number[]) => quad(k, q, N, q.map((p) => (N[1] ? [p[0], p[2]] : [p[0] * N[2] - p[2] * N[0], p[1]])));
    F.forEach((f, fi) => {
      const { Q: W, hw } = f, lo = f.y0 - 0.5, o0 = W(0, 0, 0), o1 = W(1, 0, 0), o2 = W(0, 1, 0);
      const U = [o1[0] - o0[0], o1[2] - o0[2]], D = [o2[0] - o0[0], o2[2] - o0[2]];
      const list = Array.from({ length: f.n }, (_, i) => ({ a: f.d0 + i * f.go, b: i === f.n - 1 ? f.d2 : f.d0 + (i + 1) * f.go, y: lerp(f.y0, f.y1, (i + 1) / f.n), prev: lerp(f.y0, f.y1, i / f.n) }));
      const node = (u: number, d: number, n: number[]): Node => { const p = W(u, d, 0); return { x: p[0], z: p[2], nx: n[0], nz: n[1], lo, hi: 0, depth: 1, wet, s: 0 }; };
      const m = W(0, f.d1, 0), fine = o.near ? o.fine(m[0], m[2]) : o.mid;
      for (const t of list) {
        const k = paint(o.mid, BACKTOP, damp(t.y, wet) * (o.near ? 0.6 : 1)), e = o.near ? 0.06 : 0, y = t.y - e, w = hw - e, b = fi ? t.b : Math.min(t.b, f.d2 - e);
        flat(k, [W(-w, t.a + e, y), W(w, t.a + e, y), W(w, b, y), W(-w, b, y)], [0, 1, 0]);
        flat(k, [W(-w, t.a + e, lo), W(w, t.a + e, lo), W(w, t.a + e, y), W(-w, t.a + e, y)], [-D[0], 0, -D[1]]);
        for (const g of [-1, 1]) flat(k, [W(g * w, t.a + e, lo), W(g * w, b, lo), W(g * w, b, y), W(g * w, t.a + e, y)], [U[0] * g, 0, U[1] * g]);
        if (!o.near) continue;
        const split = (R() - 0.5) * 0.5, edge = hw + (R() - 0.3) * 0.06, cuts = fi ? [[-edge, split], [split, edge]] : [[-hw - 0.03, hw + 0.15]];
        for (const [u0, u1] of cuts) slab(fine, node(u0 + 0.004, t.a + 0.04, [-D[0], -D[1]]), node(u1 - 0.004, t.a + 0.04, [-D[0], -D[1]]), t.prev - 0.02, t.y, R, { push: 0.05, depth: t.b - t.a - 0.02, crest: true, full: true, rough: 0.3 });
      }
      const end = fi ? f.d1 + 0.15 : f.d2;
      if (!fi) flat(paint(o.mid, BACKTOP, o.near ? 0.55 : 0.9), [W(-hw + 0.06, end - 0.06, lo), W(hw, end - 0.06, lo), W(hw, end - 0.06, f.y1 - 0.06), W(-hw + 0.06, end - 0.06, f.y1 - 0.06)], [D[0], 0, D[1]]);
      if (!o.near) return;
      const course = (a: Node, b: Node, y: number, h: number, depth: number) => slab(fine, a, b, y, y + h, R, { push: 0.03 + R() * 0.02, depth, crest: false, rough: 0.35 });
      for (let i = 1; i < list.length; i++) {
        const t = list[i], y0 = list[i - 1].prev - (i === 1 ? 0.3 : 0.02), h = t.prev - 0.02 - y0;
        const a0 = t.a + 0.07, len = end - a0 - 0.04, parts = Math.max(1, Math.round(len / 1.2));
        for (let j = 0; j < parts; j++) {
          const p = a0 + (len * j) / parts, q = a0 + (len * (j + 1)) / parts - 0.01;
          if (fi) for (const g of [-1, 1]) course(node(g * (hw - 0.05), p, [U[0] * g, U[1] * g]), node(g * (hw - 0.05), q, [U[0] * g, U[1] * g]), y0, h, 0.3);
          else course(node(-hw + 0.05, p, [-U[0], -U[1]]), node(-hw + 0.05, q, [-U[0], -U[1]]), y0, h, 2 * hw);
        }
        course(node(-hw + 0.03, a0 + 0.02, [-D[0], -D[1]]), node(hw - 0.03, a0 + 0.02, [-D[0], -D[1]]), y0, h, 0.2);
      }
    });
  };
  return { pos, idx, draw, route: [F[0].Q(0, F[0].d0 - 0.8, 0), Q(0.05, -0.45, 0), Q(0, 1.2, 0), Q(0, F[F.length - 1].d2 + 1.2, 0)] };
}


type Plant = { kind: Copy['kind']; x: number; y: number; z: number; sx: number; sy: number; sz: number; color?: number; yaw?: number };

function plantBank(c: Creek, B: Bank, out: Plant[]) {
  const R = c.rng(`plant-${B.side}`), s1 = B.cols[B.cols.length - 1].s, north = B.side === 'left';
  const put = (kind: Copy['kind'], p: V3, a: number, b = a, color?: number) => out.push({ kind, x: p[0], y: p[1], z: p[2], sx: a, sy: b, sz: a, ...(color ? { color } : {}) });
  const LEAF: Copy['kind'][] = ['fern', 'fountain', 'hosta', 'fern', 'fountain', 'hosta'];
  for (let k = 0; k < TOP; k++) {
    if (B.soil[k] === GRASS) continue;
    const spot = (ss: number, f: number) => { const q = colAt(B, ss); const d = q.d[k] + CAP + Math.max(0, width(q, k) - CAP) * f; return P(q, d, yOn(q, k, d) - 0.02); };
    const pocket = !north && k === 1;
    let spill = 2 + R() * 3;
    for (let s = 0.9; s < s1 - 0.5; s += 1.45) {
      const col = colAt(B, s), w = width(col, k) - CAP;
      if (w < 0.3 || capOf(col, k) === 0 || (B.stair !== undefined && Math.abs(s - B.stair) < 1.6)) continue;
      const yaw = Math.atan2(col.ox, col.oz), rows = w > 2.2 ? 2 : 1;
      for (let j = 0; j < rows; j++) {
        const p = spot(s, (j + 0.5) / rows);
        out.push({ kind: 'cover', x: p[0] - col.ox * 0.06, y: p[1] + 0.03, z: p[2] - col.oz * 0.06, sx: 0.72, sy: 1.3 + R() * 0.6, sz: (w / rows + 0.15) / 2.2, yaw });
      }
      const p0 = spot(s, 0.5), g = noise(p0[0] / 5, p0[2] / 5, 17 + k), kind = LEAF[Math.min(LEAF.length - 1, Math.floor(clamp((g - 0.2) / 0.6, 0, 1) * LEAF.length))];
      const clumps = pocket ? (w > 1.6 ? 2 : 1) : noise(p0[0] / 3, p0[2] / 3, 5) + (R() - 0.5) * 0.5 > 0.4 ? 1 : 0;
      for (let j = 0; j < clumps; j++) {
        const p = spot(s + (R() - 0.5) * 0.8, clumps > 1 ? 0.25 + j * 0.5 : 0.3 + R() * 0.4), v = (0.8 + R() * 0.3) * clamp(w / 1.2, 0.65, 1);
        const what = pocket && j ? 'fountain' : kind;
        if (R() < 0.1 && w > 0.8) put('cone', p, 0.85 * v, 0.8 * v, 0xd0a030);
        else if (what === 'fountain') put(what, p, 0.9 * v, (pocket ? 0.75 : 0.55) * v);
        else put(what, p, 0.95 * v, 0.8 * v);
      }
      if (s > spill && w > 0.6) {
        spill = s + 3 + R() * 5;
        const q = colAt(B, s + R() - 0.5);
        put(R() < 0.6 ? 'fern' : 'fountain', P(q, q.d[k] + CAP - 0.05, q.hi[k] + 0.02), 0.8 + R() * 0.3, 0.45 + R() * 0.15);
      }
    }
  }
  for (const [s, up] of north ? [[29.5, 1.3], [34, 0.9], [12.5, 0.55]] : [[30.5, 1.2], [35, 1.7], [3.5, 0.5]]) {
    const col = colAt(B, s);
    if (col.hi[TOP] - col.level > up + 0.5 && (up < 0.8 || col.d[TOP] < 0.05)) put('fern', P(col, -0.1, col.level + up), 0.42 + R() * 0.12);
  }
}


function build(c: Creek) {
  if (c.mode !== 'lowered') return;
  const r = c.run, datum = r.water(0);
  c.clipWalls((x, z) => x > 80 && x < 125 && z > -437 && z < -412);
  const e = r.centre(r.len), deck = c.grade(e.x + e.dx * 2, e.z + e.dz * 2) + 0.1;
  const N = layBank(c, 'left', datum, deck - 0.04), S = layBank(c, 'right', datum, deck - 0.04);

  S.stair = r.sAt('x', 87.5);
  const stair = stairway(S, S.stair);
  wayOut.length = 0; wayOut.push(...stair.route);
  c.mesh(stair.pos, stair.idx);
  c.draw(stair.route[0][0], stair.route[0][2], stair.draw);

  for (const B of [N, S]) {
    const m = solid(B);
    c.reshape({ ring: m.ring, pos: m.pos, idx: m.idx, finish: null, edge: null, key: 'grass' });
    const walls = [0, 1, 2, 3].map((k) => wallOf(B, k)), mid = B.cols[B.cols.length >> 1];
    c.draw(mid.x, mid.z, (o) => {
      drawTreads(o, B);
      walls.forEach((W, k) => masonry(o, W, { seed: 100 + k * 7 + (B.side === 'left' ? 0 : 500), datum, beds: B.beds, sink: k ? 0.05 : 0.5 }));
    });
  }

  c.draw(100, -428, (o) => {
    const k = o.flat.paint('ballast', 0xffffff, 0.7, 0.3), st = r.stations(0, r.len, o.lod ? 8 : 2);
    for (let i = 0; i + 1 < st.length; i++) {
      const f = (s: number, sd: Side) => { const b = r.bank(s, sd); return b.at(0.1, b.half.y[1]); };
      const q = [f(st[i], 'left'), f(st[i], 'right'), f(st[i + 1], 'right'), f(st[i + 1], 'left')];
      quad(k, q, [0, 1, 0], q.map((v) => [v[0], v[2]]));
    }
  });

  if (r.ends[0].closed) {
    r.ownEnd(0);
    const a = N.cols[0], b = S.cols[0], top = Math.max(a.hi[TOP], b.hi[TOP], c.grade(a.x - 0.5, a.z) + 0.05, c.grade(b.x - 0.5, b.z) + 0.05);
    const E: Node[] = [];
    const side = (q: Col) => Array.from({ length: 16 }, (_, i) => {
      const d = q.out * (1 - i / 16), p = P(q, d, 0), y = heightAt(q, d + 0.01);
      return { x: p[0], z: p[2], nx: 1, nz: 0, lo: y, hi: Math.max(y, lerp(top, c.grade(p[0] - 0.3, p[2]) + 0.06, smooth(0, 2, d))), depth: 0.5, wet: q.level, s: 0 };
    });
    E.push(...side(a));
    for (let i = 0; i <= 4; i++) E.push({ x: lerp(a.x, b.x, i / 4), z: lerp(a.z, b.z, i / 4), nx: 1, nz: 0, lo: a.level, hi: top, depth: 0.5, wet: a.level, s: 0 });
    E.push(...side(b).reverse());
    measure(E);
    c.draw(a.x, a.z, (o) => masonry(o, E, { seed: 9, datum, beds: N.beds, coarse: 1.8, sink: 0.5, ends: true }));
  }

  r.ownEnd(1);
  const h = headOf(c, N, S, deck), U = h.half + WING, xz = (p: V3): XZ => [p[0], p[2]];
  const arc = Array.from({ length: 13 }, (_, i) => lerp(-U, U, i / 12));
  const ring = [...arc.map((u) => xz(h.F(u, EDGE, 0))), ...arc.slice().reverse().map((u) => xz(h.A(u, h.rear(u), 0)))];
  c.platform(ring, (x, z) => h.y((x - h.o[0]) * h.ac[0] + (z - h.o[1]) * h.ac[1], (x - h.o[0]) * h.dir[0] + (z - h.o[1]) * h.dir[1]));
  c.clearGrass(ring);
  c.wall(arc.filter((_, i) => i % 2 === 0).map((u) => h.F(clamp(u, -h.half, h.half), 0.1, h.level - 0.5)), deck - h.level + 0.5, 0.3);
  const flank = (B: Bank): V3[] => {
    const end = B.cols[B.cols.length - 1].s;
    let s0 = end;
    for (let i = B.cols.length - 1; i >= 0 && rise(B.cols[i], TOP) > 1.3 && end - B.cols[i].s < 9; i--) s0 = B.cols[i].s;
    const out: V3[] = [], len = end - 0.7 - s0, n = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i <= n; i++) { const q = colAt(B, s0 + (len * i) / n); out.push(P(q, q.d[TOP] + 0.3, q.hi[TOP] + 0.02)); }
    return out;
  };
  const fn = flank(N), fs = flank(S), arcR = Array.from({ length: 9 }, (_, i) => h.F(lerp(-h.half + 0.3, h.half - 0.3, i / 8), 0.12, deck));
  const bend = (a: V3, m: V3, b: V3): V3[] => [0.25, 0.5, 0.75].map((t) => [0, 1, 2].map((i) => lerp(lerp(a[i], m[i], t), lerp(m[i], b[i], t), t)) as V3);
  const line = [...fn, ...bend(fn[fn.length - 1], h.F(-h.half - 0.3, 0.12, deck), arcR[0]), ...arcR, ...bend(arcR[8], h.F(h.half + 0.3, 0.12, deck), fs[fs.length - 1]), ...fs.reverse()];
  c.wall(spaced(line, 1.2), 1.07, 0.12, 'railing');
  c.draw(h.o[0], h.o[1], (o) => { drawHead(o, h, datum, N.beds); railing(o, line); });

  const plants: Plant[] = [];
  plantBank(c, N, plants); plantBank(c, S, plants);
  c.copies(plants);

  c.trees((t) => {
    const l = r.locate(t.x, t.z);
    if (l.s <= 0 || l.s >= r.len) return;
    const B = l.o < 0 ? N : S, q = colAt(B, l.s), d = (t.x - q.x) * q.ox + (t.z - q.z) * q.oz;
    if (d > q.d[TOP] + 1.3) return;
    for (let s = l.s; s > 2; s -= 1.5) {
      const o = colAt(B, s), p = P(o, o.d[TOP] + 1.8, 0);
      if (!c.onWay(p[0], p[2], 1.0) && Math.hypot(p[0] - LAMP[0], p[2] - LAMP[1]) > 3) { t.move(p[0], p[2]); return; }
    }
    t.remove();
  });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  exits: false,
  guards: false,
  banks: [
    { side: 'right', mode: 'lowered', profile: { edge: 'stone', run: 0.4 } },
    { side: 'left', mode: 'lowered', profile: (a) => ({ edge: 'stone', run: 0.4, shift: 0.42 * Math.exp(-(((a.x - 93) / 3.6) ** 2)) }) },
  ],
  water: {
    depth: 0.5, speed: 0.15,
    covers: [{ outline: [[117.0, -434.4], [119.5, -434.4], [119.5, -429.4], [117.0, -429.4]], under: -3.8, top: -2.7 }],
  },
  build,
};
