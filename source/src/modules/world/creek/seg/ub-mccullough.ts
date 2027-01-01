
import { iBeam } from '../../infra/kit.ts';
import { fabric } from '../../infra/power/geom.ts';
import { letter } from '../../infra/rail/letters.ts';
import type { Mesh } from '../../mesh.ts';
import { clamp, hash2, lerp, noise, smooth } from '../../util.ts';
import { RIM, SHORE, groundAt, stretchesOf, type Section, type Station } from '../course.ts';
import { WADE } from '../field.ts';
import { footingOver } from '../seams-creek3.ts';
import { paint, quad, rock, spaced, surface, type Copy, type Creek, type Finish, type Kit, type Profile, type Run, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';

const KEY = 'ub-mccullough';

const lin = (v: number) => Math.pow((v & 255) / 255, 2.2);
const BASEC: Record<string, number> = { concrete: 0xa39e94, tinted: 0xd0d0d0, rust: 0x6a4632, steel: 0xe0e0e0, painted: 0xe0e0e0, matte: 0xe0e0e0, timber: 0x7a624f, yards: 0xd0d0d0, constr_lumber: 0xe0e0e0, ballast: 0x707071 };
function mat(layer: string, color: number, wear = 0.3): Finish {
  const b = BASEC[layer], m = [16, 8, 0].map((s) => Math.min(1.99, lin(color >> s) / lin(b >> s))), k = Math.max(...m);
  return { layer, k, wear, tint: m.reduce((h, v) => (h << 8) | Math.round(Math.pow(v / k, 1 / 2.2) * 255), 0) };
}
const CONCRETE = mat('concrete', 0x8c877c, 0.45);
const SILT = mat('concrete', 0x7a7564, 0.6);
const CAP = mat('tinted', 0x9c978b, 0.4);
const FOOTING = mat('concrete', 0x847f70, 0.6);
const PILE = mat('rust', 0x4e4038, 0.6);
const BRACE = mat('rust', 0x6e5446, 0.6);
const GALV = mat('steel', 0x9a9d9e, 0.25);
const BED: Finish = { layer: 'earth', tint: 0xc8c0a0, k: 0.7 };
const GRASS: Finish = { layer: 'turf', ground: 'grass' };
const MULCH: Finish = { layer: 'earth', ground: 'mulch' };
const DARK: Finish = { layer: 'matte', tint: 0x0c0c0b, k: 0.5, wear: 0 };


interface Edge { shore: number; top: number; back: number }
interface Plan { st: Station[]; edges: [Edge[], Edge[]];   cut: [number, number] }

const LEDGE = 0.24, BASE = 0.42, CAPW = 0.36;
const crestOf = (i: number) => (i ? 5 : 3);

function blur(v: number[], r: number, passes = 2) {
  let a = v;
  for (let p = 0; p < passes; p++) a = a.map((_, i) => { let t = 0; for (let j = -r; j <= r; j++) t += a[clamp(i + j, 0, a.length - 1)]; return t / (2 * r + 1); });
  return a;
}
const front = (i: number) => (i ? LEDGE : 0) + CAPW;

function layout(i: number): Plan {
  const S = stretchesOf(KEY)[i], st = S.reach.st.slice(S.i0, S.i1 + 1), n = st.length;
  const cut: [number, number] = i ? [1, n - 4] : [4, n - 2];
  const mid = blur(st.map((q, j) => { const m = st[clamp(j, 4, n - 6)]; return (m.half[1] - m.half[0]) / 2; }), 5);
  const half = i ? 3.15 : 3.4;
  const shore = [0, 1].map((k) => st.map((q, j) => {
    const g = k ? 1 : -1;
    const want = i ? half + g * mid[j] : (-597.7 + g * half - q.z) / (q.nz * g);
    return clamp(want, 0.8, Math.max(q.half[k], q.half[k] + q.room[k] - 0.4));
  }));
  const room = [0, 1].map((k) => st.map((q, j) => Math.max(0.15, q.half[k] + q.room[k] - shore[k][j])));
  const G = (k: number, j: number, d: number) => groundAt(st[j], k, shore[k][j] + d) - st[j].level;
  const f = front(i);
  let back = [0, 1].map((k) => st.map((_, j) => {
    const rise = G(k, j, f + 4) - G(k, j, f);
    const want = (i ? (k ? 3.4 : 4) : clamp(rise * 3, 1, 2.6)) * smooth(1, 7, Math.min(j - cut[0], cut[1] - j)) + 0.3;
    return Math.max(0, Math.min(want, room[k][j] - f - 0.1));
  }).map((v, j, a) => Math.min(v, a[Math.max(0, j - 1)] + 0.8, a[Math.min(n - 1, j + 1)] + 0.8)));
  back = back.map((b, k) => blur(b, 2, 1).map((v, j) => Math.max(0, Math.min(v, room[k][j] - f - 0.05))));
  const rim = [0, 1].map((k) => st.map((_, j) => G(k, j, f + back[k][j])));
  let top: number[][];
  const under = (h: number[], ...ks: number[]) => h.map((v, j) => Math.min(v, ...ks.map((k) => rim[k][j] - 0.04)));
  if (i) {
    const h = under(blur(st.map((_, j) => Math.min(rim[0][j], rim[1][j], 2.4) - 0.03), 5), 0, 1);
    top = rim.map((r) => r.map((v, j) => lerp(v - 0.03, h[j], smooth(1, 6, Math.min(j - cut[0], cut[1] - j)))));
  } else top = rim.map((r, k) => under(blur(r.map((v) => Math.min(v, 3) - 0.06), 5), k));
  const edges = [0, 1].map((k) => st.map((_, j) => ({ shore: shore[k][j], top: top[k][j], back: back[k][j] }))) as [Edge[], Edge[]];
  return { st, edges, cut };
}
let plans: Plan[] | undefined;
const planOf = (i: number) => (plans ??= [layout(0), layout(1)])[i];

function profile(i: number, j: number, k: number): Profile {
  const P = planOf(i), q = P.st[j], e = P.edges[k][j], f = front(i), end = f + Math.max(0.05, e.back);
    const shape: Profile['shape'] = i ? [[0, BASE, true], [LEDGE, BASE], [LEDGE, e.top, true], [f, e.top], [end, null]] : [[0, e.top, true], [f, e.top], [end, null]];
  return { edge: i ? 'sheet' : 'concrete', shift: e.shore - q.half[k], shape, bare: true };
}


type P3 = number[];
const mix3 = (a: P3, b: P3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const up = (p: P3, h: number): V3 => [p[0], p[1] + h, p[2]];
const xz = (p: P3): XZ => [p[0], p[2]];

function on(q: Section, k: number, d: number, y: number): V3 {
  const o = (q.halves[k].o[SHORE] + d) * (k ? 1 : -1);
  return [q.st.x + q.st.nx * o, y, q.st.z + q.st.nz * o];
}
const pt = (q: Section, k: number, j: number) => on(q, k, q.halves[k].o[j] - q.halves[k].o[SHORE], q.halves[k].y[j]);
const inward = (q: Section, k: number): P3 => (k ? [-q.st.nx, 0, -q.st.nz] : [q.st.nx, 0, q.st.nz]);

function face(m: Mesh, q: P3[], n: P3, shade?: (i: number) => void) {
  const flat = Math.abs(n[1]) > 0.7;
  quad(m, q, n, q.map((p) => (flat ? [p[0], p[2]] : [p[0] * n[2] - p[2] * n[0], p[1]])), undefined, shade);
}
function shaded(k: Kit, f: Finish, q: P3[], n: P3, b: number[]) {
  paint(k, f);
  face(k, q, n, (i) => k.shade(f.tint ?? 0xffffff, (f.k ?? 1) * b[i]));
}
const damp = (h: number, s: number, seed: number) => (0.5 + 0.5 * smooth(0, 1.2, h)) * (0.82 + 0.3 * noise(s / 4, h / 1.5 + seed, 11));

function frame(x: number, y: number, z: number, fx: number, fz: number) {
  const l = Math.hypot(fx, fz); fx /= l; fz /= l;
  const rx = fz, rz = -fx;
  return { x, y, z, fx, fz, rx, rz, yaw: Math.atan2(fx, fz), at: (u: number, h: number, w = 0): V3 => [x + rx * u + fx * w, y + h, z + rz * u + fz * w] };
}
type Frame = ReturnType<typeof frame>;
function slab(k: Kit, F: Frame, u0: number, u1: number, h0: number, h1: number, w0: number, w1: number, r = 0, bottom = true) {
  k.block(F.at((u0 + u1) / 2, (h0 + h1) / 2, (w0 + w1) / 2), [F.rx, 0, F.rz], [0, 1, 0], [F.fx, 0, F.fz], (u1 - u0) / 2, (h1 - h0) / 2, (w1 - w0) / 2, r, bottom);
}
function panel(k: Kit, F: Frame, u0: number, u1: number, h0: number, h1: number, w: number) {
  k.faceTo(F.at(u0, h0, w), F.at(u1, h0, w), F.at(u1, h1, w), F.at(u0, h1, w), F.fx, 0, F.fz);
}

function spans(r: Run, a: number, b: number, tol: number, most: number) {
  const out = [a], S = r.secs;
  const fits = (i: number, j: number) => {
    for (let m = i + 1; m < j; m++) {
      const t = (S[m].s - S[i].s) / (S[j].s - S[i].s);
      for (const k of [0, 1]) for (const p of [SHORE, crestOf(r.index), RIM]) {
        const e = mix3(pt(S[i], k, p), pt(S[j], k, p), t), v = pt(S[m], k, p);
        if (Math.hypot(e[0] - v[0], e[1] - v[1], e[2] - v[2]) > tol) return false;
      }
    }
    return true;
  };
  for (let i = a; i < b;) { let j = i + 1; while (j < b && S[j + 1].s - S[i].s <= most && fits(i, j + 1)) j++; out.push(j); i = j; }
  return out;
}


interface Stair { k: number; s0: number; s1: number; s2: number; w: number; y0: number; y1: number; out: number }
const open = (c: Creek, x: number, z: number, r = 0.3) => !c.onWay(x, z, r) && !c.M.F.inBuilding(x, z, r);

function stairAt(c: Creek, r: Run, k: number, s: number): Stair | null {
  const j = crestOf(r.index), y0 = r.water(s) - WADE;
  let len = 4, y1 = 0;
  for (let t = 0; t < 3; t++) { y1 = Math.max(r.section(s + len).halves[k].y[j], r.section(s + len + 1.6).halves[k].y[j]); len = (y1 - y0) / 0.58; }
  const s1 = s + len, s2 = s1 + 1.6;
  for (const t of r.stations(s, s2, 1)) {
    const q = r.section(t), h = q.halves[k], R = h.o[RIM] - h.o[SHORE];
    for (const d of [R, R + 1.5, R + 3]) { const p = on(q, k, d, 0); if (!open(c, p[0], p[2], 0.6)) return null; }
    if (Math.abs(h.y[RIM] - h.y[j]) > Math.max(0.3, (h.o[RIM] - h.o[j + 1]) * 0.7)) return null;
  }
  return { k, s0: s, s1, s2, w: 1.05, y0, y1: y1 + 0.01, out: front(r.index) };
}
function stairs(c: Creek, r: Run, aims: [number, number][]) {
  const out: Stair[] = [];
  for (const [aim, k0] of aims) find: for (let d = 0; d < 30; d += 2) for (const g of [1, -1]) for (const k of [k0, 1 - k0]) {
    const e = stairAt(c, r, k, aim + d * g);
    if (e) { out.push(e); break find; }
  }
  return out;
}
export const ways: { run: number; path: V3[] }[] = [];

function buildStair(c: Creek, r: Run, e: Stair) {
  const P = (s: number, d: number, y: number) => on(r.section(s), e.k, d, y);
  const mid = (e.s1 + e.s2) / 2, hq = r.section(mid).halves[e.k], off = P(mid, hq.o[RIM] - hq.o[SHORE] + 1.5, 0);
  off[1] = c.ground(off[0], off[2]);
  ways.push({ run: r.index, path: [P(e.s0 - 0.8, -e.w / 2, e.y0), ...r.stations(e.s0, mid, 1.5).map((s) => P(s, -e.w / 2 - 0.05, e.y1)), off] });
  const H = (s: number) => lerp(e.y0, e.y1, clamp((s - e.s0) / (e.s1 - e.s0), 0, 1));
  const pos: number[] = [], idx: number[] = [], ss = [...r.stations(e.s0, e.s1, 1), e.s1, e.s2];
  ss.forEach((s, i) => {
    pos.push(...P(s, -e.w, H(s)), ...P(s, i >= ss.length - 2 ? e.out + 0.1 : front(r.index) - CAPW + 0.05, H(s)));
    if (i) { const a = 2 * i - 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  });
  c.mesh(pos, idx);
  const wallD = front(r.index) - CAPW + 0.05, m = P(e.s1, 0, 0);
  const rail = [P(e.s0 + 0.6, -e.w + 0.08, H(e.s0 + 0.6)), P(e.s1, -e.w + 0.08, e.y1), P(e.s2 - 0.1, -e.w + 0.08, e.y1)];
  c.wall([...r.stations(e.s0 + 1.5, e.s1, 1).map((s) => P(s, -e.w + 0.08, H(s))), rail[2]], 0.95, 0.08, 'railing');
  c.draw(m[0], m[2], (o) => {
    const q = r.section(e.s1), N = inward(q, e.k), D = [-q.st.nz, 0, q.st.nx], n = Math.ceil((e.y1 - e.y0) / (o.lod ? 0.7 : 0.2)), lo = e.y0 - 0.4, k = o.mid;
    const f = (a: P3[], nn: P3, b = 1) => shaded(k, SILT, a, nn, a.map((p) => b * (0.6 + 0.4 * smooth(0, 1, p[1] - q.level))));
    let prev = lo;
    for (let i = 0; i < n; i++) {
      const a = lerp(e.s0, e.s1, i / n), last = i === n - 1, b = last ? e.s2 : lerp(e.s0, e.s1, (i + 1) / n), y = last ? e.y1 : H((a + b) / 2), w = last ? e.out : wallD;
      f([P(a, -e.w, y), P(b, -e.w, y), P(b, w, y), P(a, w, y)], [0, 1, 0], 1.08);
      f([P(a, -e.w, prev), P(a, w, prev), P(a, w, y), P(a, -e.w, y)], D, 0.85);
      f([P(a, -e.w, lo), P(b, -e.w, lo), P(b, -e.w, y), P(a, -e.w, y)], N, 0.95);
      if (last) f([P(b, -e.w, lo), P(b, w, lo), P(b, w, y), P(b, -e.w, y)], [-D[0], 0, -D[2]], 0.9);
      prev = y;
    }
    if (o.lod) return;
    paint(k, GALV);
    for (const p of [rail[0], mix3(rail[0], rail[1], 0.5), rail[1], rail[2]]) k.tube(up(p, -0.1), up(p, 0.95), 0.025, 5);
    for (let i = 0; i < 2; i++) for (const h of [0.95, 0.5]) k.tube(up(rail[i], h), up(rail[i + 1], h), 0.022, 5);
  });
}


function lining(c: Creek, r: Run, a: number, b: number, ex: Stair[]) {
  const i = r.index, j = crestOf(i), d0 = i ? LEDGE : 0, f = front(i);
  for (let s = a; s < b; s += 20) {
    const e = Math.min(b, s + 20), m = r.secs[(s + e) >> 1].st;
    c.draw(m.x, m.z, (o) => {
      const idx = o.lod ? spans(r, s, e, 0.6, 40) : spans(r, s, e, 0.06, 12.5);
      for (let n = 0; n + 1 < idx.length; n++) {
        const A = r.secs[idx[n]], B = r.secs[idx[n + 1]];
        const bed = [pt(A, 0, 1), pt(B, 0, 1), pt(B, 1, 1), pt(A, 1, 1)];
        face(paint(o.flat, BED), bed, [0, 1, 0]);
        for (const k of [0, 1]) {
          const N = inward(A, k), ta = A.halves[k].y[j], tb = B.halves[k].y[j], seed = k * 7 + i * 3;
          const wall = (kit: Kit, F: Finish, d: number, h0: number, h1a: number, h1b: number, dim = 1) => {
            const q = [on(A, k, d, A.level + h0), on(B, k, d, B.level + h0), on(B, k, d, B.level + h1b), on(A, k, d, A.level + h1a)];
            shaded(kit, F, q, N, [damp(h0, A.s, seed) * dim, damp(h0, B.s, seed) * dim, damp(h1b, B.s, seed) * dim, damp(h1a, A.s, seed) * dim]);
          };
          const ha = ta - A.level, hb = tb - B.level;
          if (i) {
            if (o.lod) { wall(o.mid, PILE, d0, -0.4, ha, hb, 0.8); } else {
            wall(o.flat, FOOTING, 0, -0.4, BASE, BASE);
            face(paint(o.flat, FOOTING, 0.85), [pt(A, k, 3), pt(B, k, 3), pt(B, k, 4), pt(A, k, 4)], [0, 1, 0]);
            wall(o.mid, PILE, d0, BASE, ha, hb, 0.8);
            }
          } else if (o.lod) wall(o.mid, CONCRETE, 0, -0.4, ha, hb);
          else { wall(o.flat, SILT, 0, -0.4, 0.45, 0.45); wall(o.mid, CONCRETE, 0, 0.45, 1.3, 1.3); wall(o.mid, CONCRETE, 0, 1.3, ha, hb); }
          const capF = i ? BRACE : CAP, lip = i ? 0.2 : 0.05, th = i ? 0.16 : 0.14, lift = 0.03;
          const c0 = on(A, k, d0 - lip, ta + lift), c1 = on(B, k, d0 - lip, tb + lift), c2 = on(B, k, f, tb + lift), c3 = on(A, k, f, ta + lift);
          if (!o.lod) {
            const K = paint(o.flat, capF, i ? 0.8 : 1);
            face(K, [c0, c1, c2, c3], [0, 1, 0]);
            face(paint(o.mid, capF, 0.85), [up(c0, -th), up(c1, -th), c1, c0], N);
            if (i) face(paint(o.flat, capF, 0.5), [up(c0, -th), up(c1, -th), on(B, k, d0, tb + lift - th), on(A, k, d0, ta + lift - th)], [0, -1, 0]);
          }
          const ra = pt(A, k, RIM), rb = pt(B, k, RIM);
          const lap = (q: Section, d: number, h: number) => { const p = on(q, k, q.halves[k].o[RIM] - q.halves[k].o[SHORE] + d, 0); p[1] = c.grade(p[0], p[2]) + h; return p; };
          const g = surface(o, GRASS, ra[0], ra[2]), ns = (q: P3[]) => q.map((p) => Array.from(o.world.g.t.normal(p[0], p[2])));
          const ga = on(A, k, f - 0.02, ta), gb = on(B, k, f - 0.02, tb), la = lap(A, 0.4, 0.015), lb = lap(B, 0.4, 0.015);
                    const strips = o.lod ? [[ga, gb, lap(B, 0.5, -0.05), lap(A, 0.5, -0.05)]] : [[ga, gb, rb, ra], [ra, rb, lb, la], [la, lb, lap(B, 0.7, -0.08), lap(A, 0.7, -0.08)]];
          for (const [m, q] of strips.entries()) {
            const c0g = g.c, rough = (v: number) => {
              const w = m || o.lod ? 0 : v < 2 ? 1 : 0.35, n = noise(q[v][0] / 6, q[v][2] / 6, 31), t = w * (0.5 + n * 0.7);
              g.c = i ? [c0g[0] * (1 + 0.25 * t), c0g[1] * (1 - 0.05 * t), c0g[2] * (1 - 0.15 * t)] : [c0g[0] * (1 - 0.2 * t), c0g[1] * (1 - 0.25 * t), c0g[2] * (1 - 0.2 * t)];
            };
            quad(g, q, [0, 1, 0], q.map((p) => [p[0], p[2]]), ns(q), rough);
            g.c = c0g;
          }
        }
      }
      if (!o.near) return;
      for (const k of [0, 1]) (i ? piles : joints)(o, r, k, r.secs[s].s, r.secs[e].s, ex);
    });
  }
}

const inStair = (ex: Stair[], k: number, s: number, pad = 0) => ex.some((e) => e.k === k && s > e.s0 - pad && s < e.s2 + pad);

function piles(o: Sink, r: Run, k: number, s0: number, s1: number, ex: Stair[]) {
  const pitch = 0.7, prof = [[0, 0.01], [0.28, 0.01], [0.46, 0.17], [0.82, 0.17], [1, 0.01]];
  for (let n = Math.ceil(s0 / pitch - 1e-6); n * pitch < s1 - 1e-6; n++) {
    const s = n * pitch;
    if (inStair(ex, k, s + pitch / 2, 0.3)) continue;
    const A = r.section(s), B = r.section(s + pitch), N = inward(A, k), p0 = on(A, k, LEDGE, 0), kit = o.fine(p0[0], p0[2]);
    const tone = 0.75 + hash2(n, k, 5) * 0.5;
    const at = (t: number, d: number, top: boolean): V3 => {
      const q = top ? lerp(A.halves[k].y[5], B.halves[k].y[5], t) - 0.12 : lerp(A.level, B.level, t) + BASE;
      return mix3(on(A, k, LEDGE - d, q), on(B, k, LEDGE - d, q), t);
    };
    for (let m = 0; m < 4; m++) {
      const [t0, d0] = prof[m], [t1, d1] = prof[m + 1], q = [at(t0, d0, false), at(t1, d1, false), at(t1, d1, true), at(t0, d0, true)];
      const ex0 = q[1][0] - q[0][0], ez0 = q[1][2] - q[0][2], l = Math.hypot(ex0, ez0) || 1;
      let nn = [-ez0 / l, 0, ex0 / l];
      if (nn[0] * N[0] + nn[2] * N[2] < 0) nn = [-nn[0], 0, -nn[2]];
      const b = tone * (m === 0 ? 0.7 : m === 2 ? 1.1 : 0.9) * (0.85 + 0.3 * noise(s / 6, k, 3));
      if (m === 2) {
        const lo = (p: P3, t: P3) => mix3(p, t, 0.22), a0 = lo(q[0], q[3]), a1 = lo(q[1], q[2]);
        shaded(kit, PILE, [q[0], q[1], a1, a0], nn, [b * 0.45, b * 0.45, b * 0.7, b * 0.7]);
        shaded(kit, PILE, [a0, a1, q[2], q[3]], nn, [b * 0.8, b * 0.95, b * 1.05, b * 0.9]);
      } else shaded(kit, PILE, q, nn, [b * 0.55, b * 0.55, b, b]);
    }
  }
}

function joints(o: Sink, r: Run, k: number, s0: number, s1: number, ex: Stair[]) {
  const gap = 3.6;
  for (let n = Math.ceil(s0 / gap - 1e-6); n * gap < s1 - 1e-6; n++) {
    const s = n * gap;
    if (inStair(ex, k, s, 1.5)) continue;
    const q = r.section(s), top = q.halves[k].y[3] - 0.11, L = q.level, N = inward(q, k), p = on(q, k, 0, 0), kit = o.fine(p[0], p[2]);
    const F = frame(p[0], 0, p[2], N[0], N[2]);
    panel(paint(kit, CONCRETE, 0.5), F, -0.012, 0.012, L - 0.1, top, 0.012);
    const cy = top + 0.145;
    face(kit, [F.at(-0.012, cy, 0.05), F.at(0.012, cy, 0.05), F.at(0.012, cy, -CAPW), F.at(-0.012, cy, -CAPW)], [0, 1, 0]);
    panel(kit, F, -0.012, 0.012, top, cy, 0.056);
    paint(kit, CONCRETE, 0.4);
    for (const u of [0.6, 1.8, 3.0]) for (let y = L + 1.3; y < top - 0.3; y += 0.75) panel(kit, F, u - 0.02, u + 0.02, y - 0.02, y + 0.02, 0.012);
    const u = gap / 2, h = L + 0.75;
    panel(paint(kit, DARK), F, u - 0.05, u + 0.05, h - 0.05, h + 0.05, 0.014);
    if (n % 7 === 3 + k * 2) {
      const y = L + 1.2, disc = (rr: number, w: number) => Array.from({ length: 14 }, (_, t) => F.at(1.2 + Math.cos(t / 14 * 6.283) * rr, y + Math.sin(t / 14 * 6.283) * rr, w));
      paint(kit, CAP, 0.75).tube(F.at(1.2, y, -0.05), F.at(1.2, y, 0.04), 0.32, 14);
      kit.poly(disc(0.32, 0.04), N);
      paint(kit, DARK).poly(disc(0.25, 0.05), N);
    }
  }
}


function braces(c: Creek, r: Run, s0: number, s1: number, ex: Stair[]) {
  const list: number[] = [];
  for (let s = s0 + 2.2; s < s1 - 1.5; s += 3.05) { const [l, m] = r.section(s).halves; if (Math.abs(l.y[5] - m.y[5]) < 0.2 && !ex.some((e) => s > e.s0 - 0.8 && s < e.s2 + 0.8)) list.push(s); }
  const beam = iBeam(0.26, 0.3, 0.03, 0.03);
  const ends = (s: number) => { const q = r.section(s), y = Math.min(q.halves[0].y[5], q.halves[1].y[5]) - 0.14; return { q, y, a: on(q, 0, LEDGE + 0.05, y), b: on(q, 1, LEDGE + 0.05, y) }; };
  for (const s of list) {
    const { q, y, a, b } = ends(s);
    if (y - 0.15 - (q.level - WADE) > 2.05) c.box((a[0] + b[0]) / 2, y - 0.15, (a[2] + b[2]) / 2, 0.26, 0.3, Math.hypot(b[0] - a[0], b[2] - a[2]), Math.atan2(b[0] - a[0], b[2] - a[2]), 'infra');
  }
  for (let n = 0; n < list.length; n += 8) {
    const part = list.slice(n, n + 8).map(ends), m = part[0].q.st;
    c.draw(m.x, m.z, (o) => {
      for (const { q, y, a, b } of part) {
        const tone = 0.85 + hash2(Math.round(q.s), 1, 9) * 0.3, k = paint(o.mid, BRACE, tone);
        if (o.lod) { if (Math.round(q.s / 3.05) % 2) continue; const w = (p: V3, g: number): V3 => [p[0] + q.st.nz * g, p[1] + 0.1, p[2] - q.st.nx * g]; face(k, [w(a, -0.35), w(b, -0.35), w(b, 0.35), w(a, 0.35)], [0, 1, 0]); continue; }
        k.extrude(beam, a, b);
        if (!o.near) continue;
        const f = paint(o.fine(a[0], a[2]), BRACE, tone * 0.8);
        for (const side of [0, 1]) {
          const N = inward(q, side), p = on(q, side, LEDGE - 0.2, y), F = frame(p[0], y, p[2], N[0], N[2]);
          slab(f, F, -0.24, 0.24, -0.3, 0.14, -0.05, 0.03, 0, false);
          slab(f, F, -0.03, 0.03, -0.42, -0.15, 0, 0.22, 0, false);
        }
      }
    });
  }
}


interface Bar { run: number; k: number; j: number; len: number; w: number; at: XZ; level: number }
let barList: Bar[] | undefined;
function bars(): Bar[] {
  return (barList ??= [[0, 14, 0, 9, 1.3], [0, 44, 1, 11, 1.5], [0, 55, 0, 7, 1.1], [1, 12, 1, 8, 1.0], [1, 33, 0, 12, 1.4], [1, 52, 1, 9, 1.1], [1, 76, 0, 7, 1.0]].map(([run, j, k, len, w]) => {
    const P = planOf(run), q = P.st[j], o = (P.edges[k][j].shore - w * 0.3) * (k ? 1 : -1);
    return { run, k, j, len, w, at: [q.x + q.nx * o, q.z + q.nz * o] as XZ, level: q.level };
  }));
}
const rocksOf = (run: number) => bars().filter((b) => b.run === run).map((b) => ({ at: [+b.at[0].toFixed(2), +b.at[1].toFixed(2)] as XZ, r: 0.6, top: +(b.level + 0.15).toFixed(2) }));

function gravel(c: Creek, r: Run, ex: Stair[]) {
  for (const b of bars()) {
    if (b.run !== r.index) continue;
    const s = r.secs[b.j].s;
    if (ex.some((e) => s > e.s0 - b.len / 2 - 1 && s < e.s2 + b.len / 2 + 1)) continue;
    const n = 8;
    const P = (i: number, v: number): V3 => {
      const t = i / n, q = r.section(s + (t - 0.5) * b.len), bulge = Math.max(0, Math.sin(t * Math.PI)) ** 0.8 * (0.8 + 0.4 * noise(i * 0.7, b.j, 4));
      return on(q, b.k, 0.05 - v * b.w * bulge, q.level - 0.12 + (0.28 - v * 0.45) * Math.min(1, bulge * 1.5));
    };
    footingOver(c, n, 2, (t, v) => P(Math.round(t * n), v));
    c.draw(b.at[0], b.at[1], (o) => {
      if (o.lod) return;
      const G: Finish = { layer: 'ballast', tint: 0xd8ccb4, k: 0.95, wear: 0.3 };
      for (let i = 0; i < n; i++) for (const v of [0, 0.5]) { const a = v ? 0.9 : 1.05, z = v ? 0.6 : 0.9; shaded(o.flat, G, [P(i, v), P(i + 1, v), P(i + 1, v + 0.5), P(i, v + 0.5)], [0, 1, 0], [a, a, z, z]); }
      if (!o.near) return;
      for (let i = 0; i < 9; i++) {
        const h = hash2(b.j, i, 3), p = i ? P(1.5 + h * 5, 0.15 + hash2(i, b.j, 6) * 0.6) : [b.at[0], b.level - 0.05, b.at[1]];
        rock(o.fine(p[0], p[2]), p as V3, i ? 0.1 + h * 0.14 : 0.3, b.j * 31 + i, { layer: 'rockface', tint: 0xcfc6b4, k: 0.9, wear: 0.4 });
      }
    });
  }
}


function culvert(c: Creek, r: Run, end: 0 | 1, j: number, cells: number) {
  r.ownEnd(end);
  const i = r.index, q = r.secs[j], cr = crestOf(i), dir = end ? -1 : 1, L = q.level;
  const F = frame(q.st.x, L, q.st.z, q.st.nz * dir, -q.st.nx * dir);
  const U = (p: P3) => (p[0] - F.x) * F.rx + (p[2] - F.z) * F.rz, W = (p: P3) => (p[0] - F.x) * F.fx + (p[2] - F.z) * F.fz;
  const d0 = i ? LEDGE : 0, ua = U(on(q, 0, d0, 0)), ub = U(on(q, 1, d0, 0)), u0 = Math.min(ua, ub), u1 = Math.max(ua, ub);
  const ca = U(on(q, 0, front(i), 0)), cb = U(on(q, 1, front(i), 0)), e0 = Math.min(ca, cb), e1 = Math.max(ca, cb);
  const top = Math.max(q.halves[0].y[cr], q.halves[1].y[cr]) - L + 0.12, body = 0.5;
  const behind: Section[] = [];
  for (let t = j; t !== (end ? r.secs.length : -1); t += end ? 1 : -1) behind.push(r.secs[t]);
  const reach = Math.min(...behind.flatMap((s) => [W(pt(s, 0, SHORE)), W(pt(s, 1, SHORE))]));
  const deep = clamp(-reach * 0.6, 0.6, 2.2), mouth = Math.min(top - 0.5, 2.1), pier = 0.4, cell = (u1 - u0 - pier * (cells + 1)) / cells;

  const n = behind.length, cols = 4, rows: V3[][] = [];
  for (let t = 0; t < n; t++) {
    const a = pt(behind[t], 0, RIM), b = pt(behind[t], 1, RIM), row: V3[] = [];
    for (let v = 0; v <= cols; v++) {
      const p = mix3(a, b, v / cols), g = c.grade(p[0], p[2]), edge = Math.min(v, cols - v) / cols * Math.hypot(b[0] - a[0], b[2] - a[2]);
      const hold = (1 - smooth(deep, Math.max(deep + 0.5, -reach), -W(p))) * smooth(0, 0.8, edge);
      p[1] = t === n - 1 ? g + 0.02 : Math.max(g + 0.02, lerp(g, L + top - 0.1, hold));
      if (-W(p) < body + 0.1 && U(p) > e0 && U(p) < e1) p[1] = Math.min(p[1], L + top - 0.06);
      row.push(p);
    }
    rows.push(row);
  }
  const pos: number[] = [], idx: number[] = [], C = cols + 1;
  rows.forEach((row, t) => { for (const p of row) pos.push(...p); if (t) for (let v = 0; v < cols; v++) { const a = (t - 1) * C + v; idx.push(a, a + 1, a + C + 1, a, a + C + 1, a + C); } });
  c.mesh(pos, idx);
  c.wall([F.at(e0, -0.5, -body / 2), F.at(e1, -0.5, -body / 2)], top + 0.5, body);
  const fu = front(i) - 0.12, ga = U(on(q, 0, fu, 0)), gb = U(on(q, 1, fu, 0));
  const guard = [F.at(ga, top, 0), F.at(gb, top, 0)];
  c.wall(guard, 1.5, 0.12, 'fence');
  const mesh = hasFabric(c);

  c.draw(q.st.x, q.st.z, (o) => {
    const k = o.mid, N = [F.fx, 0, F.fz];
    const wallAt = (a: number, b: number, h0: number, h1: number) => shaded(k, CONCRETE, [F.at(a, h0), F.at(b, h0), F.at(b, h1), F.at(a, h1)], N, [damp(h0, a, 2), damp(h0, b, 2), damp(h1, b, 2), damp(h1, a, 2)]);
    face(paint(o.flat, BED), [F.at(u0 - 0.6, -0.36, 0.3), F.at(u1 + 0.6, -0.36, 0.3), F.at(u1 + 0.6, -0.36, -deep), F.at(u0 - 0.6, -0.36, -deep)], [0, 1, 0]);
    wallAt(e0, e1, mouth, top - 0.14);
    for (let m = 0; m <= cells; m++) {
      const a = u0 + m * (cell + pier), b = a + pier;
      wallAt(m ? a : e0, m < cells ? b : e1, -0.5, mouth);
      if (m === cells) break;
      const x0 = b, x1 = b + cell;
      const inner = (pts: P3[], nn: P3) => shaded(o.flat, CONCRETE, pts, nn, [0.5, 0.5, 0.05, 0.05]);
      inner([F.at(x0, -0.5), F.at(x0, mouth), F.at(x0, mouth, -deep), F.at(x0, -0.5, -deep)], [F.rx, 0, F.rz]);
      inner([F.at(x1, -0.5), F.at(x1, mouth), F.at(x1, mouth, -deep), F.at(x1, -0.5, -deep)], [-F.rx, 0, -F.rz]);
      inner([F.at(x0, mouth), F.at(x1, mouth), F.at(x1, mouth, -deep), F.at(x0, mouth, -deep)], [0, -1, 0]);
      panel(paint(o.flat, DARK), F, x0, x1, -0.5, mouth, -deep);
    }
    slab(paint(o.flat, CAP), F, e0, e1, top - 0.14, top + 0.02, -body - 0.04, 0.08, 0, false);
    for (const [u, g] of [[e0, -1], [e1, 1]]) {
      face(paint(k, CONCRETE, 0.85), [F.at(u, -0.5), F.at(u, -0.5, -body), F.at(u, top - 0.14, -body), F.at(u, top - 0.14)], [F.rx * g, 0, F.rz * g]);
      face(paint(k, CONCRETE, 0.8), [F.at(u - g * 0.3, 0), F.at(u - g * 0.3, 0, -body), F.at(u - g * 0.3, top - 0.14, -body), F.at(u - g * 0.3, top - 0.14)], [-F.rx * g, 0, -F.rz * g]);
    }
    face(paint(k, CONCRETE, 0.85), [F.at(e0, top - 1.2, -body), F.at(e1, top - 1.2, -body), F.at(e1, top - 0.14, -body), F.at(e0, top - 0.14, -body)], [-F.fx, 0, -F.fz]);
    const g = surface(o, GRASS, q.st.x, q.st.z), turf = (p: P3[]) => quad(g, p, [0, 1, 0], p.map((v) => [v[0], v[2]]), p.map((v) => Array.from(o.world.g.t.normal(v[0], v[2]))));
    const step = o.lod ? 2 : 1;
    for (let t = 0; t + 1 < n; t++) for (let v = 0; v < cols; v += step) turf([rows[t][v], rows[t][v + step], rows[t + 1][v + step], rows[t + 1][v]]);
    const mid = rows[n >> 1][cols >> 1];
    const out = (p: P3, from: P3): V3 => { const l = Math.hypot(p[0] - from[0], p[2] - from[2]) || 1, x = p[0] + (p[0] - from[0]) / l * 0.6, z = p[2] + (p[2] - from[2]) / l * 0.6; return [x, c.grade(x, z) - 0.08, z]; };
    const rim = [...rows.map((w) => w[0]), ...rows[n - 1].slice(1, cols), ...rows.map((w) => w[cols]).reverse()];
    if (!o.lod) for (let t = 0; t + 1 < rim.length; t++) turf([rim[t], rim[t + 1], out(rim[t + 1], mid), out(rim[t], mid)]);
    fence(o, guard.map((p) => up(p, 0.02)), 1.5, mesh);
  });
}


const hasFabric = (c: Creek) => !c.M.input.infra?.only || c.M.input.infra.only.includes('power');

function fence(o: Sink, line: V3[], h: number, mesh: boolean) {
  if (line.length < 2) return;
  const posts = spaced(line, 3), k = paint(o.mid, GALV);
  let u = 0;
  if (!o.lod) posts.forEach((p, i) => paint(o.flat, GALV).tube(up(p, -0.05), up(p, h + 0.04), i === 0 || i === posts.length - 1 ? 0.045 : 0.032, 4));
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], p = line[i];
    if (mesh) fabric(o, up(a, 0.06), up(p, 0.06), up(p, h - 0.02), up(a, h - 0.02), u, 0x6c7072);
    u += Math.hypot(p[0] - a[0], p[2] - a[2]);
    if (!o.lod || !mesh) k.tube(up(a, h), up(p, h), o.lod ? 0.04 : 0.024, 3);
    if (o.near) paint(o.fine(a[0], a[2]), GALV, 0.8).tube(up(a, 0.1), up(p, 0.1), 0.008, 3);
  }
}

function fences(c: Creek, r: Run, s0: number, s1: number, ex: Stair[], h: number) {
  const mesh = hasFabric(c), j = crestOf(r.index);
  for (const k of [0, 1]) {
    const cuts = ex.filter((e) => e.k === k).map((e) => [e.s1 - 0.1, e.s2 + 0.1]).sort((a, b) => a[0] - b[0]);
    let from = s0;
    for (const [a, b] of [...cuts, [s1, s1]]) {
      const to = Math.min(a, s1);
      if (to - from > 1.5) {
        const ss = r.stations(from, to, r.index ? 6 : 12), line = ss.map((s) => { const q = r.section(s); return on(q, k, front(r.index) - 0.12, q.halves[k].y[j]); });
        c.wall(line, h, 0.12, 'fence');
        for (let n = 0; n + 1 < line.length; n += 4) { const part = line.slice(n, n + 5); c.draw(part[0][0], part[0][2], (o) => fence(o, part, h, mesh)); }
      }
      from = Math.max(from, b);
    }
  }
}


type Grow = Parameters<Creek['copies']>[0][number];
const pick = <T,>(R: () => number, l: readonly T[]) => l[Math.floor(R() * l.length)];
const WILD: Copy['kind'][] = ['viburnum', 'privet', 'viburnum'];

function undergrowth(c: Creek, r: Run, s0: number, s1: number, ex: Stair[], keep: (x: number, z: number) => boolean) {
  const R = c.rng(`grow${r.index}`), out: Grow[] = [], i = r.index, j = crestOf(i), f = front(i), dens = Math.min(1.2, c.scale);
  const add = (kind: Copy['kind'], p: P3, s: number, more: Partial<Grow> = {}) => out.push({ kind, x: p[0], y: p[1] - 0.05, z: p[2], scale: s, ...more });
  const seat = (q: Section, k: number, d: number) => { const p = on(q, k, d, 0); p[1] = c.ground(p[0], p[2]); return p; };
  for (const k of [0, 1]) {
    const step = (i ? 3.6 : 1.4) / dens;
    for (let s = s0 + R() * step; s < s1; s += step * (0.6 + R() * 0.8)) {
      if (inStair(ex, k, s, 1.8)) continue;
      const q = r.section(s), h = q.halves[k], back = h.o[RIM] - h.o[SHORE], clump = noise(s / 9, k * 5 + i * 11, 21);
      if (!i && k === 0 && q.st.x > 1313) {
        if (R() < 0.45) add(pick(R, ['viburnum', 'fern', 'privet'] as const), seat(q, k, f + 1.0), 0.7 + R() * 0.25);
        continue;
      }
      if (!i) {
        const p = seat(q, k, f + 0.8 + R() * 1.8);
        if (!open(c, p[0], p[2], 0.8) || !keep(p[0], p[2])) continue;
        if (clump > 0.48) add(pick(R, WILD), p, 0.75 + R() * 0.6);
        else if (clump > 0.36) for (let m = 0; m < 3; m++) add('fern', seat(r.section(s + m * 0.7), k, f + 0.9 + R() * 1.4), 1 + R() * 0.5);
        const p2 = seat(q, k, f + 2.4 + R() * 2);
        if (clump > 0.4 && R() < 0.5 && open(c, p2[0], p2[2], 0.8) && keep(p2[0], p2[2])) add(pick(R, ['fern', 'cover', 'viburnum', 'cover'] as const), p2, 0.9 + R() * 0.4);
      } else {
        if (clump < 0.42 || s < s0 + 8 || s > s1 - 8) continue;
        for (let m = 0; m < 5; m++) {
          const t = r.section(clamp(s + (R() - 0.5) * 3.5, s0, s1)), p = seat(t, k, f + 0.45 + R() * Math.max(0.8, Math.min(3, back - f)));
          if (!open(c, p[0], p[2], 0.8) || inStair(ex, k, t.s, 1.5)) continue;
          const roll = R();
          if (roll < 0.6) c.plant('tuft', p[0], p[2], { w: 1 + R() * 0.7, h: 0.5 + R() * 0.45, y: p[1] });
          else if (roll < 0.75) c.plant('prairie', p[0], p[2], { w: 1.3, h: 0.6 + R() * 0.25, y: p[1] });
          else if (roll < 0.85) add('cover', p, 0.6 + R() * 0.3);
          else add(pick(R, WILD), p, 0.4 + R() * 0.3);
        }
      }
    }
  }
  if (!i) for (const [k, a, b] of [[1, 22, 32], [0, 44, 51], [1, 86, 95]]) for (let s = a; s <= b; s += 2.4) {
    if (inStair(ex, k, s, 2.5)) continue;
    const q = r.section(s), N = inward(q, k), edge = Math.min(s - a, b - s), tall = (q.halves[k].y[j] - q.level) * (0.55 + 0.45 * smooth(0, 4, edge)), v = on(q, k, -0.1, q.level - 0.1);
    out.push({ kind: pick(R, ['ivy', 'ivy_wide'] as const), x: v[0], y: v[1], z: v[2], yaw: Math.atan2(-N[0], -N[2]), sx: 1.1, sy: tall / 4.3, sz: 1 });
  }
  c.copies(out);
}


function drape(c: Creek, o: Sink, F: Frame, u0: number, u1: number, w0: number, w1: number, f: Finish, lift: number, n = 3) {
  const P = (a: number, b: number): V3 => { const p = F.at(lerp(u0, u1, a / n), 0, lerp(w0, w1, b / n)); p[1] = c.grade(p[0], p[2]) + lift; return p; };
  const m = surface(o, f, F.x, F.z);
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) face(m, [P(a, b), P(a + 1, b), P(a + 1, b + 1), P(a, b + 1)], [0, 1, 0]);
}
function bed(c: Creek, o: Sink, F: Frame, u: number, w: number, ru: number, rw: number, sq = 0.8) {
  const n = o.lod ? 8 : 18, m = surface(o, MULCH, F.x, F.z);
  const P = (a: number, r: number, lift: number): V3 => { const cs = Math.cos(a), sn = Math.sin(a), p = F.at(u + Math.sign(cs) * Math.abs(cs) ** sq * ru * r, 0, w + Math.sign(sn) * Math.abs(sn) ** sq * rw * r); p[1] = c.grade(p[0], p[2]) + lift; return p; };
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832;
    face(m, [P(a, 0.01, 0.035), P(a, 0.85, 0.035), P(b, 0.85, 0.035), P(b, 0.01, 0.035)], [0, 1, 0]);
    if (!o.lod) face(m, [P(a, 0.85, 0.035), P(a, 1.02, -0.04), P(b, 1.02, -0.04), P(b, 0.85, 0.035)], [0, 1, 0]);
  }
}
const ringOf = (F: Frame, u0: number, u1: number, w0: number, w1: number): XZ[] => [F.at(u0, 0, w0), F.at(u1, 0, w0), F.at(u1, 0, w1), F.at(u0, 0, w1)].map(xz);

function walkZ(c: Creek, x: number) {
  const hit = c.M.g.near(x, -611, 14, (e) => e.road.id.startsWith('osm:way/615845753'))[0];
  if (!hit) return -611;
  const L = hit.e.line;
  let best = L.pt(hit.s);
  for (let t = -8; t <= 8; t += 0.1) { const p = L.pt(clamp(hit.s + t, 0, L.len)); if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p; }
  return best[1];
}

const PAD = { x: 1321, w: 5.4, d: 3.6 };

function parklet(c: Creek) {
  for (const it of c.find('osm:node/1759494532')) c.remove(it);
  const z0 = walkZ(c, PAD.x) + 0.7, dz = walkZ(c, PAD.x + 2) - walkZ(c, PAD.x - 2);
  const F = frame(PAD.x, c.grade(PAD.x, z0 + 2), z0, dz / 4, -1);
  const hw = PAD.w / 2, D = PAD.d, AGG = mat('tinted', 0x8f877a, 0.5);
  c.clearGrass(ringOf(F, -hw - 0.6, hw + 0.6, -D - 1.4, 0));
  c.clearPlants(ringOf(F, -hw - 0.6, hw + 0.6, -D - 1.4, 0));
  const benches = [-1.3, 1.3].map((u) => { const p = F.at(u, 0, -D + 0.35); return frame(p[0], c.grade(p[0], p[2]) + 0.04, p[2], F.fx, F.fz); });
  for (const b of benches) c.box(b.x, b.y - 0.1, b.z, 2.2, 0.56, 0.5, b.yaw, 'bench');

  const sx = 1326.6, sz = walkZ(c, sx) + 2.2, S = frame(sx, c.grade(sx, sz), sz, 0.25, -1);
  c.box(sx, S.y - 0.1, sz, 1.7, 1.5, 0.2, S.yaw, 'sign');
  c.clearGrass(ringOf(S, -1.8, 1.8, -1.1, 1.0));

  const lx = 1314.2, lz = walkZ(c, lx) - 1.7, ly = c.grade(lx, lz), lamp = !c.M.L.onRoad(lx, lz, 0.3) && !c.onWay(lx, lz, 0.2);
  if (lamp) { c.post(lx, ly, lz, 0.15, 3.6, 'lamp'); c.light({ x: lx, y: ly + 3.6, z: lz, color: 0xffd9a0, power: 3.5, range: 14 }); }

  c.draw(F.x, F.z, (o) => {
    bed(c, o, F, 0, -D - 0.4, hw + 1.0, 1.1, 0.5);
    for (const g of [-1, 1]) bed(c, o, F, g * (hw + 0.1), -D / 2 - 0.3, 0.75, D / 2 - 0.2, 0.6);
    drape(c, o, F, -hw, hw, -D, 0.15, AGG, 0.06, o.lod ? 1 : 3);
    const edge = (a: V3, b: V3) => { a[1] = c.grade(a[0], a[2]) + 0.06; b[1] = c.grade(b[0], b[2]) + 0.06; face(paint(o.flat, CONCRETE, 0.8), [up(a, -0.3), up(b, -0.3), b, a], [(a[0] + b[0]) / 2 - F.at(0, 0, -D / 2)[0], 0, (a[2] + b[2]) / 2 - F.at(0, 0, -D / 2)[2]]); };
    edge(F.at(-hw, 0, -D), F.at(hw, 0, -D)); edge(F.at(-hw, 0, 0), F.at(-hw, 0, -D)); edge(F.at(hw, 0, 0), F.at(hw, 0, -D));
    const STONE = mat('tinted', 0x8a857c, 0.5);
    for (const b of benches) {
      const k = paint(o.mid, STONE);
      slab(k, b, -1.15, 1.15, 0.4, 0.47, -0.25, 0.25, o.lod ? 0 : 0.015);
      for (const u of [-0.72, 0.72]) slab(paint(k, STONE, 0.85), b, u - 0.1, u + 0.1, -0.2, 0.4, -0.18, 0.18, 0, false);
    }
    sign(c, o, S);
    if (lamp) globe(o, lx, ly, lz);
  });

  const out: Grow[] = [], R = c.rng('park');
  const put = (kind: Copy['kind'], p: V3, s: number) => out.push({ kind, x: p[0], y: c.grade(p[0], p[2]) - 0.03, z: p[2], scale: s });
  for (const [u, w] of [[-1.3, -0.3], [1.3, -0.3], [-0.5, -0.7], [0.5, -0.7]]) put('fountain', S.at(u, 0, w), 0.7 + R() * 0.15);
  for (const [u, w] of [[-1.2, 0.5], [1.2, 0.5]]) put('hosta', S.at(u, 0, w), 0.6);
  put('cover', S.at(-0.8, 0, 0), 0.8); put('cover', S.at(0.8, 0, 0), 0.8);
  for (let u = -hw; u <= hw; u += 1.05) put(pick(R, ['hosta', 'fern', 'hosta_pale'] as const), F.at(u, 0, -D - 0.75), 0.9 + R() * 0.2);
  for (const u of [-hw - 0.2, hw + 0.2]) for (const w of [-1.2, -2.6]) put('hosta', F.at(u * 1.08, 0, w), 0.8);
  c.copies(out);

  const spots = [F.at(-hw - 1.3, 0, -D + 0.2), F.at(hw + 1.2, 0, -D - 0.6)];
  c.trees((t) => { if (spots.some((p) => Math.hypot(p[0] - t.x, p[2] - t.z) < 3) || Math.hypot(t.x - F.x, t.z - (F.z + 2)) < 3.5 || Math.hypot(t.x - sx, t.z - sz) < 4.5) t.remove(); }, 20);
  for (const p of spots) c.tree(p[0], p[2], { species: 'redbud', height: 6 });
}

function sign(c: Creek, o: Sink, S: Frame) {
  bed(c, o, S, 0, -0.05, 2.0, 1.15);
  const WOOD = mat('constr_lumber', 0x9a8a62, 0.3), BLUE = mat('matte', 0x6cb4e6, 0.2), BROWN = mat('constr_lumber', 0x7a5c44, 0.3);
  const k = o.mid;
  for (const u of [-0.78, 0.78]) slab(paint(k, WOOD), S, u - 0.06, u + 0.06, -0.2, 1.42, -0.06, 0.06, 0, false);
  slab(paint(k, BLUE), S, -0.72, 0.72, 0.62, 1.32, -0.03, 0.03);
  slab(paint(k, BROWN), S, -0.6, 0.6, 0.68, 1.26, 0.03, 0.04, 0, false);
  if (!o.near) return;
  const f = o.fine(S.x, S.z), N = [S.fx, 0, S.fz], at = (v: number) => (a: number, b: number) => S.at(a, v + b, 0.046);
  paint(f, mat('matte', 0xf4f2ea, 0.1), 1.3);
  letter(f, 'URBANA PARK', at(1.17), N, 0.085, 1.04, 0.17);
  letter(f, 'DISTRICT', at(1.0), N, 0.085, 0.72, 0.17);
  letter(f, 'PATTERSON', at(0.8), N, 0.12, 1.04, 0.18);
  paint(f, mat('matte', 0x80c8cc, 0.2));
  for (const g of [-1, 1]) {
    const cx = g * 0.48, cy = 1.0, leaf = [[0, -0.07], [0.03, -0.03], [0.07, -0.03], [0.05, 0], [0.08, 0.04], [0.03, 0.035], [0, 0.08], [-0.03, 0.035], [-0.08, 0.04], [-0.05, 0], [-0.07, -0.03], [-0.03, -0.03]];
    for (let i = 0; i < leaf.length; i++) { const a = leaf[i], b = leaf[(i + 1) % leaf.length]; f.tri(S.at(cx, cy, 0.046), S.at(cx + a[0], cy + a[1], 0.046), S.at(cx + b[0], cy + b[1], 0.046), N); }
  }
  for (const u of [-0.78, 0.78]) slab(paint(f, WOOD, 0.95), S, u - 0.04, u + 0.04, -0.1, 0.75, 0.06, 0.11, 0, false);
}

function globe(o: Sink, x: number, y: number, z: number) {
  const k = o.mid.frame(x, y, z, 0), seg = o.lod ? 5 : 10;
  k.paint('painted', 0xb4b6b2, 1, 0.25).lathe(0, 0, 0, [[0.2, -0.2], [0.2, 0.12], [0.15, 0.2], [0.12, 0.75], [0.09, 0.85], [0.065, 3.3], [0.11, 3.4], [0.1, 3.48]], seg);
  const ball = Array.from({ length: 7 }, (_, i) => { const a = -1.3 + (i / 6) * 2.87; return [Math.max(0.001, Math.cos(a) * 0.21), 3.66 + Math.sin(a) * 0.21]; });
  k.paint('lamp', 0xfff0d8, 1, 0).lathe(0, 0, 0, ball, seg);
  if (!o.lod) {
    k.paint('painted', 0x2a2622, 1, 0.2).box(0, 2.95, 0, 0.9, 0.2, 0.02, true);
    k.box(0, 3.17, 0, 0.02, 0.2, 0.9, true);
  }
  k.frame(0, 0, 0, 0);
}


const CANOPY: [number, number, number][] = [
  [1206, -608, 14], [1222, -605, 22], [1242, -590.5, 22], [1252, -606, 20], [1264, -586, 20], [1268, -605, 22], [1286, -590, 19], [1304, -605.5, 20], [1318, -591.8, 16],
  [1418, -628, 20], [1428, -614, 18], [1434, -632, 18], [1474, -692, 22], [1478, -706, 18], [1474, -720, 20],
];

function trees(c: Creek, a: Run, b: Run) {
  const kinds = ['oak', 'maple', 'elm'] as const;
  const known = c.M.input.props.filter((p) => p?.at && p.kind === 'tree' && p.at[0] > 1190 && p.at[0] < 1520 && p.at[1] > -770 && p.at[1] < -570).map((p) => p.at);
  const cleared = (x: number, z: number) => { const l = b.locate(x, z); return l.s > 14 && l.s < b.len && Math.abs(l.o) < (l.o > 0 ? 9 : 8); };
  const inCut = (x: number, z: number) => { const r = c.nearest(x, z), l = r.locate(x, z); return Math.abs(l.o) < r.section(l.s).halves[l.o < 0 ? 0 : 1].o[RIM] + 1 && l.d < 12; };
  const byStair = (x: number, z: number) => ways.some((w) => { const e = w.path[w.path.length - 1]; return Math.hypot(e[0] - x, e[2] - z) < 3; });
  c.trees((t) => {
    if (byStair(t.x, t.z)) { t.remove(); return; }
    if (t.x > 1400) { if (cleared(t.x, t.z)) t.remove(); return; }
    const l = a.locate(t.x, t.z);
    if (l.s <= 0 || l.s >= a.len || Math.abs(l.o) > 4.6) return;
    for (const g of l.o < 0 ? [-1, 1] : [1, -1]) {
      const p = a.at(l.s, g * 6);
      if (open(c, p[0], p[2], 1.5) && !byStair(p[0], p[2]) && !(p[0] > 1312 && g < 0)) { t.move(p[0], p[2]); return; }
    }
  }, 12);
  const kept = known.filter(([x, z]) => !(x > 1400 && cleared(x, z)) && !inCut(x, z));
  CANOPY.forEach(([x, z, h], i) => {
    if (!open(c, x, z, 1.2) || inCut(x, z) || byStair(x, z) || kept.some(([u, v]) => Math.hypot(u - x, v - z) < 8)) return;
    kept.push([x, z]);
    c.tree(x, z, { species: kinds[i % 3], height: h });
  });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  exits: false,
  guards: false,
  banks: [0, 1].map((i) => ({ stretch: i, mode: 'lowered' as const, profile: (at) => {
    const P = planOf(i), j = clamp(Math.round((at.s / at.len) * (P.st.length - 1)), 0, P.st.length - 1);
    return profile(i, j, at.side === 'right' ? 1 : 0);
  } })),
  water: { depth: 0.35, speed: 0.25, rough: 0.15, channel: (_, i) => ({ rocks: rocksOf(i) }) },
  build(c) {
    if (c.mode !== 'lowered' || c.runs.length < 2) return;
    const [a, b] = c.runs;
    ways.length = 0;
    c.clearWalls(4);
    for (const r of [a, b]) {
      const [j0, j1] = planOf(r.index).cut, s0 = r.secs[j0].s, s1 = r.secs[j1].s;
      const ex = stairs(c, r, r.index ? [[36, 0], [126, 0]] : [[60, 1]]);
      culvert(c, r, 0, j0, 2);
      culvert(c, r, 1, j1, 2);
      lining(c, r, j0, j1, ex);
      for (const e of ex) buildStair(c, r, e);
      gravel(c, r, ex);
      if (r.index) braces(c, r, s0, s1, ex);
      fences(c, r, s0, s1, ex, 1.5);
      undergrowth(c, r, s0, s1, ex, (x, z) => !(x > 1313 && x < 1334 && z < -597));
    }
    parklet(c);
    trees(c, a, b);
  },
};
