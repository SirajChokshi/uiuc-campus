import { B_SOFT, B_HARD } from '../../build-roads.ts';
import { tintBytes, type Mesh } from '../../mesh.ts';
import { L } from '../../surfaces.ts';
import { area, clamp, edgeDist, hash2, inRing, lerp, noise, rng, smooth } from '../../util.ts';
import { stretchesOf } from '../course.ts';
import { backShows } from '../seams-creek-slabs.ts';
import { quad, type Channel, type Bridge, type Copy, type Creek, type Kit, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';



type Plant = Omit<Copy, 'sx' | 'sy' | 'sz' | 'seed' | 'color' | 'paint' | 'yaw' | 'y'> & Partial<Copy> & { scale?: number };
interface Frame { s: number; x: number; z: number; nx: number; nz: number; level: number; m: number; w: number }

const MOUTH: XZ = [-733.4, -452.3];
const INTO: XZ = [0.7 / Math.hypot(0.7, 0.714), 0.714 / Math.hypot(0.7, 0.714)];
const CULVERT_HALF = 3.3, CULVERT_DEEP = 3.4, CULVERT_WALL = 0.35;
const BRIDGE_A: XZ = [-805, -501.9], BRIDGE_B: XZ = [-788.1, -505.4], BRIDGE_S = 44.7;
const dropAt = (s: number) => lerp(0.3, 0.1, smooth(50, 80, s));

const THREAD: [number, number, number][] = [
  [0, 0, 1.3], [4, 0, 1.3], [8, -0.3, 0.85], [13, -0.5, 0.8], [18, -0.4, 0.95], [23, -1.3, 0.8], [28, -0.7, 0.8], [33, -0.1, 0.9],
  [38, -0.7, 1.05], [44.5, -0.5, 1.2], [50.6, 0.2, 1.0], [56, 0.6, 0.9], [62, 0.5, 0.9], [68, 1.0, 1.0], [74, 1.5, 1.05], [80, 1.9, 1.0],
  [86, 2.3, 0.9], [92, 2.4, 0.9], [98, 2.1, 0.95], [104, 1.6, 1.05], [110, 1.1, 1.35], [116, 0.6, 1.4], [122, 0.3, 1.4], [128, 0.1, 2.0], [134, 0, 3.3],
];
const RIFFLES = [15.5, 30, 62, 96];
const HEAD = 3.2, OUTFALL = 1.9;

function spline(s: number, k: 1 | 2) {
  const T = THREAD, n = T.length;
  if (s <= T[0][0]) return T[0][k];
  if (s >= T[n - 1][0]) return T[n - 1][k];
  let i = 0;
  while (T[i + 1][0] < s) i++;
  const a = T[Math.max(0, i - 1)], b = T[i], c = T[i + 1], d = T[Math.min(n - 1, i + 2)], h = c[0] - b[0], t = (s - b[0]) / h;
  const m0 = ((c[k] - a[k]) / (c[0] - a[0])) * h, m1 = ((d[k] - b[k]) / (d[0] - b[0])) * h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * m1;
}

interface Spine { s: number[]; x: number[]; z: number[]; nx: number[]; nz: number[]; level: number[]; seam: number; end: number }
let spineMade: Spine | undefined;
function spine(): Spine {
  if (spineMade) return spineMade;
  const S = stretchesOf('ct-cycle')[0], st = S.reach.st, P: Spine = { s: [], x: [], z: [], nx: [], nz: [], level: [], seam: st[S.i1].s, end: 0 };
  const cut = 60;
  for (let i = 0; i <= cut; i++) { const q = st[i]; P.s.push(q.s); P.x.push(q.x); P.z.push(q.z); P.nx.push(q.nx); P.nz.push(q.nz); P.level.push(q.level - dropAt(q.s)); }
  const a = st[cut], dx = a.nz, dz = -a.nx, l0 = st[st.length - 1].level - dropAt(200), la = a.level - dropAt(a.s);
  const len = Math.hypot(MOUTH[0] - a.x, MOUTH[1] - a.z), n = 8;
  let acc = a.s, px = a.x, pz = a.z;
  for (let i = 1; i <= n; i++) {
    const t = i / n, t2 = t * t, t3 = t2 * t, k = len;
    const h = (p0: number, d0: number, p1: number, d1: number) => (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * d0 * k + (3 * t2 - 2 * t3) * p1 + (t3 - t2) * d1 * k;
    const g = (p0: number, d0: number, p1: number, d1: number) => (6 * t2 - 6 * t) * p0 + (3 * t2 - 4 * t + 1) * d0 * k + (6 * t - 6 * t2) * p1 + (3 * t2 - 2 * t) * d1 * k;
    const x = h(a.x, dx, MOUTH[0], INTO[0]), z = h(a.z, dz, MOUTH[1], INTO[1]);
    let ux = g(a.x, dx, MOUTH[0], INTO[0]), uz = g(a.z, dz, MOUTH[1], INTO[1]);
    const ul = Math.hypot(ux, uz); ux /= ul; uz /= ul;
    acc += Math.hypot(x - px, z - pz); px = x; pz = z;
    P.s.push(acc); P.x.push(x); P.z.push(z); P.nx.push(-uz); P.nz.push(ux); P.level.push(lerp(la, l0, t));
  }
  P.end = acc;
  return (spineMade = P);
}

function frame(s: number): Frame {
  const P = spine(), n = P.s.length;
  s = clamp(s, 0, P.end);
  let i = clamp(Math.floor(s / 2.05), 0, n - 2);
  while (i > 0 && P.s[i] > s) i--;
  while (i < n - 2 && P.s[i + 1] < s) i++;
  const t = clamp((s - P.s[i]) / (P.s[i + 1] - P.s[i]), 0, 1), f = (a: number[]) => lerp(a[i], a[i + 1], t);
  let nx = f(P.nx), nz = f(P.nz);
  const l = Math.hypot(nx, nz); nx /= l; nz /= l;
  const tail = smooth(P.end - 9, P.end - 2.5, s), calm = 1 - tail;
  const w = lerp(spline(s, 2) + (noise(s / 4, 0.5, 11) - 0.5) * 0.3 * calm, CULVERT_HALF, tail);
  return { s, x: f(P.x), z: f(P.z), nx, nz, level: f(P.level), m: spline(s, 1) * calm, w };
}
const spot = (F: Frame, o: number, along = 0): XZ => [F.x + F.nx * (F.m + o) + F.nz * along, F.z + F.nz * (F.m + o) - F.nx * along];
const riffle = (s: number) => Math.max(...RIFFLES.map((r) => 1 - smooth(1, 4, Math.abs(s - r))));
const depthAt = (s: number) => lerp(0.24, 0.11, riffle(s)) + 0.12 * smooth(spine().end - 12, spine().end, s);
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const p3 = (p: XZ): XZ => [r3(p[0]), r3(p[1])];
const range = (upper: boolean): [number, number] => (upper ? [HEAD, spine().seam] : [spine().seam, spine().end]);
const steps = (a: number, b: number, d: number) => { const n = Math.max(1, Math.ceil((b - a) / d - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n)); };

function streamStones(upper: boolean) {
  const out: { s: number; o: number; r: number; seed: number }[] = [], [a, b] = range(upper), R = rng(upper ? 71 : 72);
  for (const r of RIFFLES) if (r > a && r < b) for (let i = 0; i < 8; i++) out.push({ s: r + (R() - 0.5) * 3.4, o: lerp(-0.85, 0.85, (i + R() * 0.6) / 8), r: 0.16 + R() * 0.16, seed: Math.floor(R() * 1e6) });
  for (let s = a + 6; s < b - 10; s += 6 + R() * 6) { if (Math.abs(s - BRIDGE_S) < 5) continue; out.push({ s, o: (R() < 0.5 ? -1 : 1) * (0.7 + R() * 0.35), r: 0.3 + R() * 0.2, seed: Math.floor(R() * 1e6) }); }
  return out;
}

function channel(upper: boolean): Partial<Channel> {
  const [a, b] = range(upper), ss = steps(a, b, 1.5), left: XZ[] = [], right: XZ[] = [];
  const add = (F: Frame, along = 0) => { left.push(p3(spot(F, -F.w, along))); right.push(p3(spot(F, F.w, along))); };
  if (upper) {
    const F = frame(a), cap: XZ[] = [];
    for (let i = 1; i < 8; i++) { const q = (i / 8) * Math.PI; cap.push(p3(spot(F, -Math.cos(q) * F.w, -Math.sin(q) * F.w))); }
    for (const s of ss) add(frame(s));
    add(frame(b), 0.5);
    left.unshift(...cap.reverse());
  } else {
    add(frame(a), -0.5);
    for (const s of ss) add(frame(s));
    add(frame(b), CULVERT_DEEP);
  }
  let ring = [...right, ...left.reverse()];
  if (area(ring) < 0) ring = ring.reverse();
  const course = steps(a, b, 4).map((s) => { const F = frame(s), r = riffle(s); return { at: p3(spot(F, 0)), level: r3(F.level), depth: r3(depthAt(s)), speed: r3(lerp(0.2, 0.5, r)), rough: r3(lerp(0.12, 0.7, r)) }; });
  if (upper) course.push({ ...course[course.length - 1], at: p3(spot(frame(b), 0, 0.5)) });
  else { course.unshift({ ...course[0], at: p3(spot(frame(a), 0, -0.5)) }); course.push({ ...course[course.length - 1], at: p3(spot(frame(b), 0, CULVERT_DEEP)) }); }
  const rocks = streamStones(upper).filter((q) => q.r > 0.24).map((q) => { const F = frame(q.s); return { at: p3(spot(F, q.o * F.w)), r: r3(q.r), top: r3(F.level + q.r * 0.35) }; });
  const out: Partial<Channel> = { outline: [ring], course, kind: 'creek', edge: 'natural', extend: 0.4, rocks, steps: [], edges: [] };
  if (upper) {
    const l = Math.hypot(BRIDGE_B[0] - BRIDGE_A[0], BRIDGE_B[1] - BRIDGE_A[1]), ux = (BRIDGE_B[0] - BRIDGE_A[0]) / l, uz = (BRIDGE_B[1] - BRIDGE_A[1]) / l;
    const c = (t: number, o: number) => p3([BRIDGE_A[0] + ux * t - uz * o, BRIDGE_A[1] + uz * t + ux * o]);
    out.covers = [{ outline: [c(0, -2), c(l, -2), c(l, 2), c(0, 2)], under: -1.6, top: -1.2 }];
  } else {
    const F = frame(b), G = frame(b - 3);
    out.edges = [-1, 1].map((k) => ({ edge: 'concrete' as const, line: [p3(spot(G, k * G.w)), p3(spot(F, k * F.w, CULVERT_DEEP))] }));
  }
  return out;
}


interface Surf { pos: number[]; idx: number[]; col: number[]; nor: number[]; kind: number[] }
const surf = (): Surf => ({ pos: [], idx: [], col: [], nor: [], kind: [] });

function wayGap(c: Creek, x: number, z: number) {
  let g = 20;
  for (const h of c.M.g.near(x, z, 20, (e) => !e.hidden && !e.bridge)) g = Math.min(g, h.d - h.e.hw);
  return g;
}
function bridgeLocal(x: number, z: number): [number, number] {
  const l = Math.hypot(BRIDGE_B[0] - BRIDGE_A[0], BRIDGE_B[1] - BRIDGE_A[1]), ux = (BRIDGE_B[0] - BRIDGE_A[0]) / l, uz = (BRIDGE_B[1] - BRIDGE_A[1]) / l, dx = x - BRIDGE_A[0], dz = z - BRIDGE_A[1];
  return [dx * ux + dz * uz, -dx * uz + dz * ux];
}
function bridgePoint(t: number, o: number): XZ {
  const l = Math.hypot(BRIDGE_B[0] - BRIDGE_A[0], BRIDGE_B[1] - BRIDGE_A[1]), ux = (BRIDGE_B[0] - BRIDGE_A[0]) / l, uz = (BRIDGE_B[1] - BRIDGE_A[1]) / l;
  return [BRIDGE_A[0] + ux * t - uz * o, BRIDGE_A[1] + uz * t + ux * o];
}

interface Terrace { s0: number; s1: number; k: number; n: number; d: number; curl: number; rise: number }
const TERRACES: Terrace[] = [
  { s0: 9, s1: 19, k: 1, n: 2, d: 1.3, curl: 0.8, rise: 0.34 },
  { s0: 25, s1: 31, k: -1, n: 1, d: 1.1, curl: 0.5, rise: 0.35 },
  { s0: 68, s1: 78, k: 1, n: 2, d: 1.1, curl: 0.8, rise: 0.34 },
  { s0: 87.5, s1: 105, k: 1, n: 3, d: 1.0, curl: 1.8, rise: 0.35 },
];
const TREAD = 0.55, SILL = 0.12;
const terraceAt = (s: number, k: number) => TERRACES.find((t) => t.k === k && s > t.s0 - 4 && s < t.s1 + 4);
const terraceW = (t: Terrace, s: number) => smooth(t.s0 - 4, t.s0 + 1, s) * smooth(t.s1 + 4, t.s1 - 1, s);
const frontOf = (t: Terrace, s: number) => { const e = Math.min(s - t.s0, t.s1 - s); return t.d + t.curl * (1 - smooth(0, 4.5, e)) ** 1.5; };
const levelOf = (t: Terrace) => frame((t.s0 + t.s1) / 2).level;
const BARS: [number, number, number][] = [[22, 1, 5], [35, -1, 4], [58, -1, 4], [72, -1, 5], [99, -1, 4], [112, -1, 5], [119, 1, 4]];
const barAt = (s: number, k: number) => Math.max(0, ...BARS.filter((l) => l[1] === k).map((l) => 1 - smooth(l[2] * 0.3, l[2], Math.abs(s - l[0]))));
function bedAt(s: number, k: number) {
  const P = spine();
  let w = 0.5 + noise(s / 6, k * 5.1, 31) * 0.5 + barAt(s, k) * 0.7 + smooth(HEAD + 5, HEAD + 1, s) * 0.9 + smooth(P.end - 12, P.end - 3, s) * 1.2;
  w = Math.max(w, (1 - smooth(2, 7, Math.abs(s - BRIDGE_S))) * 2.2);
  const t = terraceAt(s, k);
  return t ? lerp(w, frontOf(t, s) + 0.3, terraceW(t, s)) : w;
}

function culvertPlan(grade: (x: number, z: number) => number) {
  const lv = frame(spine().end).level, hw = CULVERT_HALF, T = CULVERT_WALL, D = CULVERT_DEEP;
  const at = (u: number, v: number): XZ => [MOUTH[0] + INTO[0] * u - INTO[1] * v, MOUTH[1] + INTO[1] * u + INTO[0] * v];
  const local = (x: number, z: number): [number, number] => { const dx = x - MOUTH[0], dz = z - MOUTH[1]; return [dx * INTO[0] + dz * INTO[1], -dx * INTO[1] + dz * INTO[0]]; };
  const top = Math.max(lv + 1.7, grade(...at(D + 0.8, 0)) + 0.05);
  const wings = [-1, 1].map((sg) => {
    const a = at(0.2, sg * (hw + T / 2)), d0: XZ = sg < 0 ? [0.02, -1] : [-1, -0.08], l = Math.hypot(d0[0], d0[1]), d: XZ = [d0[0] / l, d0[1] / l], len = sg < 0 ? 7 : 6;
    const e: XZ = [a[0] + d[0] * len, a[1] + d[1] * len], y1 = Math.max(grade(...e) + 0.06, lv + 0.5);
    const back = (-d[1] * INTO[0] + d[0] * INTO[1]) > 0 ? 1 : -1, n: XZ = [-d[1] * back, d[0] * back];
    const rel = (x: number, z: number): [number, number] => [(x - a[0]) * d[0] + (z - a[1]) * d[1], (x - a[0]) * n[0] + (z - a[1]) * n[1]];
    const pt = (s: number, t: number): XZ => [a[0] + d[0] * s + n[0] * t, a[1] + d[1] * s + n[1] * t];
    const w = { sg, a, d, n, e, len, y1, rel, pt, h: (s: number) => lerp(top, w.y1, smooth(0.4, len, s)) };
    return w;
  });
  return { lv, top, at, local, wings };
}
type Plan = ReturnType<typeof culvertPlan>;

interface Row { F: Frame; ext: [number, number]; cols: number[] }
interface Swale { bed(s: number, k: number): number; fan: number[][]; rows: Row[]; S: Surf; at(x: number, z: number): number; a: number; b: number; closeA: boolean; closeB: boolean; ring: XZ[]; lawn: number[]; lift: number; plan: Plan }

function tri(S: Surf, i: number, j: number, k: number) {
  const p = S.pos, cr = (p[j * 3] - p[i * 3]) * (p[k * 3 + 2] - p[i * 3 + 2]) - (p[j * 3 + 2] - p[i * 3 + 2]) * (p[k * 3] - p[i * 3]);
  if (Math.abs(cr) < 1e-8) return;
  if (cr < 0) S.idx.push(i, j, k); else S.idx.push(i, k, j);
}
function link(S: Surf, A: number[], B: number[]) { for (let j = 0; j + 1 < A.length; j++) { tri(S, A[j], A[j + 1], B[j + 1]); tri(S, A[j], B[j + 1], B[j]); } }
function normals(c: Creek, S: Surf, rim: Set<number>) {
  const N = S.nor, Q = S.pos;
  for (let i = 0; i < S.idx.length; i += 3) {
    const i0 = S.idx[i] * 3, i1 = S.idx[i + 1] * 3, i2 = S.idx[i + 2] * 3;
    const ux = Q[i1] - Q[i0], uy = Q[i1 + 1] - Q[i0 + 1], uz = Q[i1 + 2] - Q[i0 + 2], vx = Q[i2] - Q[i0], vy = Q[i2 + 1] - Q[i0 + 1], vz = Q[i2 + 2] - Q[i0 + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const j of [i0, i1, i2]) for (let e = 0; e < 3; e++) N[j + e] += n[e];
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    const t = rim.has(i / 3) ? c.M.t.normal(Q[i], Q[i + 2]) : [N[i] / l, N[i + 1] / l, N[i + 2] / l];
    N[i] = t[0]; N[i + 1] = t[1]; N[i + 2] = t[2];
  }
}

const NEAR = 5, FAR = [0.2, 0.4, 0.6, 0.8, 1];

function swale(c: Creek, upper: boolean): Swale {
  const P = spine(), [a, b] = range(upper), r = c.run;
  const closeA = !upper && r.ends[0].closed, closeB = upper && r.ends[1].closed;
  const park = c.M.zones.list.find((z) => z.a.id === 'osm:way/138484188');
  const lawn = tintBytes(park?.s.tint ?? 0xffffff, 1), lift = park?.lift ?? 0.008;
  const items = c.M.F.items.filter((it) => !it.fixed && it.x > -840 && it.x < -715 && it.z > -555 && it.z < -440);
  const grade = (x: number, z: number) => c.grade(x, z) + lift, plan = culvertPlan((x, z) => c.grade(x, z));

  const all = steps(HEAD, P.end, 1.5).map(frame);
  const reach = (F: Frame, k: number, dir?: XZ) => {
    const [cx, cz] = spot(F, 0), ux = dir ? dir[0] : F.nx * k, uz = dir ? dir[1] : F.nz * k;
    const most = k < 0 && F.s > 60 && F.s < 95 ? 9 : 12;
    let d = F.w + 1.2;
    for (; d < F.w + most; d += 0.4) {
      const x = cx + ux * d, z = cz + uz * d;
      if (wayGap(c, x, z) < 0.6 || items.some((it) => Math.hypot(it.x - x, it.z - z) < 1.3)) break;
    }
    return Math.max(F.w + 1.0, k * -F.m + 1.9, d - 0.4);
  };
  const toWing = (F: Frame, k: number) => {
    const w = plan.wings[k < 0 ? 0 : 1], [s0, t0] = w.rel(...spot(F, 0)), [s1, t1] = w.rel(...spot(F, k));
    if (F.s < P.end - 30 || t0 >= 0 || t1 <= t0) return Infinity;
    const d = -t0 / (t1 - t0), s = s0 + (s1 - s0) * d;
    return s > -1.5 ? d + Math.max(0, s - w.len) * 0.9 : Infinity;
  };
  const raw = all.map((F) => [reach(F, -1), reach(F, 1)]);
  const soft = raw.map((_, i) => [0, 1].map((k) => {
    let sum = 0, n = 0;
    for (let j = -3; j <= 3; j++) { sum += raw[clamp(i + j, 0, raw.length - 1)][k]; n++; }
    return Math.min(raw[i][k], sum / n);
  }));
  const extAt = (s: number, k: number) => {
    const u = clamp((s - HEAD) / (P.end - HEAD), 0, 1) * (all.length - 1), i = Math.min(all.length - 2, Math.floor(u));
    return lerp(soft[i][k], soft[i + 1][k], u - i);
  };

  const S = surf();
  const closed = (s: number) => (closeB ? smooth(b - 3.4, b - 0.2, s) : 0) + (closeA ? smooth(a + 6, a + 0.2, s) : 0);

  const height = (F: Frame, k: number, d: number, D: number, x: number, z: number) => {
    const G = grade(x, z), dep = depthAt(F.s);
    let y: number;
    if (d <= 0) y = F.level - dep * smooth(0, Math.min(0.8, F.w), -d) - 0.02;
    else {
      const H = Math.max(0.25, G - F.level), bed = Math.min(bedAt(F.s, k), D * 0.5), toe = Math.min(H * 0.5, 0.1 + bed * 0.14);
      const u = clamp((d - bed) / Math.max(0.3, D - bed), 0, 1);
      const ease = u * u * (3 - 2 * u) * 0.6 + (1 - (1 - u) * (1 - u)) * 0.4;
      let h = d < bed ? toe * (d / bed) ** 1.2 : lerp(toe, H, ease);
      const q0 = clamp(d / D, 0, 1);
      h = lerp(h, H * lerp(q0, q0 * q0 * (3 - 2 * q0), 0.3), smooth(H * 4.5, H * 2.5, D));
      const bump = (noise(x / 5, z / 5, 21) - 0.5) * 0.3 + (noise(x / 1.9, z / 1.9, 22) - 0.5) * 0.07;
      h += bump * Math.sin(Math.PI * u);
      y = Math.min(F.level + h, Math.max(G, F.level + toe));
      const t = terraceAt(F.s, k);
      if (t) {
        const f0 = frontOf(t, F.s), base = levelOf(t) + SILL, q = d - f0, run = t.n * TREAD;
        let w: number;
        if (q < 0) w = lerp(F.level, base - 0.05, clamp(d / f0, 0, 1));
        else if (q < run + 0.4) w = base + t.rise * clamp((q - 0.15) / TREAD, 0, t.n) - 0.12;
        else w = lerp(base + t.rise * t.n - 0.12, G, smooth(run + 0.6, Math.max(run + 3, D - f0), q));
        y = lerp(y, w, terraceW(t, F.s));
      }
      y = d >= D - 1e-6 ? G : lerp(y, G, smooth(0.82, 1, d / D));
    }
    const [bt, bo] = bridgeLocal(x, z), off = Math.abs(bo);
    if (bt > -3 && bt < 20 && off < 10 && d > 0) {
      const deck = lerp(-1.48, -1.02, clamp(bt / 17.26, 0, 1)), endness = Math.max(smooth(5.5, 1.2, bt), smooth(13, 16.6, bt));
      const want = Math.min(deck - 0.1, lerp(F.level + 0.12 + d * 0.07, deck - 0.1, endness));
      y = lerp(y, want, (1 - smooth(3, 10, off)) * (1 - smooth(0.85, 1, d / D)));
    }
    if (F.s <= HEAD + 0.01 && d > 0) {
      const [cx, cz] = spot(F, 0), u = -((x - cx) * F.nz - (z - cz) * F.nx), v = Math.abs((x - cx) * F.nx + (z - cz) * F.nz);
      const wgt = (1 - smooth(1.5, 3.4, v)) * (1 - smooth(0.85, 1, d / D));
      y = lerp(y, u < OUTFALL + 0.25 ? Math.min(y, F.level + 0.08) : Math.max(y, Math.min(G, F.level + 1.3)), wgt);
    }
    if (!upper && d > 0 && F.s > P.end - 14) {
      const [u, v] = plan.local(x, z), w = plan.wings[v < 0 ? 0 : 1], [s, t] = w.rel(x, z);
      const k2 = (1 - smooth(w.len - 2.5, w.len, s)) * smooth(-8, -3, t);
      if (u < 1) y = lerp(y, Math.min(y, F.level + 0.15 + d * 0.12), k2);
    }
    const cl = closed(F.s);
    return cl > 0 ? lerp(y, G, cl) : y;
  };

  const vert = (F: Frame, k: number, d: number, D: number, x: number, z: number, bed: number) => {
    const y = height(F, k, d, D, x, z), u = clamp(d / D, 0, 1);
    const w = (1 - smooth(0.7, 1, u)) * (1 - closed(F.s));
    const drift = smooth(0.35, 0.7, noise(x / 11, z / 11, 72) * 0.55 + noise(x / 4.5, z / 4.5, 73) * 0.45);
    const lush = [0.66, 0.7, 0.5], straw = [1.0, 0.92, 0.6];
    const col = [0, 1, 2].map((i) => lerp(lawn[i], Math.max(i === 1 ? 0.66 : 0, lerp(lush[i], straw[i], drift)) * 128, w));
    S.pos.push(x, y, z); S.col.push(...col); S.nor.push(0, 0, 0);
    const [bt, bo] = bridgeLocal(x, z), under = bt > 2.5 && bt < 15.5 && Math.abs(bo) < 2.6;
    S.kind.push(closed(F.s) > 0.5 ? 0 : d < bed - 0.01 || under ? 1 : 0);
    return S.pos.length / 3 - 1;
  };
  const offs = (D: number, bed: number) => [...Array.from({ length: NEAR + 1 }, (_, i) => (bed * i) / NEAR), ...FAR.map((f) => bed + (D - bed) * f)];

  const rows: Row[] = [], fan: number[][] = [];
  for (const s of steps(a, b, 1.2)) {
    const F = frame(s), ext = [-1, 1].map((k) => Math.max(F.w + 0.3, Math.min(Math.max(extAt(s, k < 0 ? 0 : 1), F.w + 1), upper ? Infinity : toWing(F, k)))) as [number, number];
    const side = (k: number) => {
      const D = ext[k < 0 ? 0 : 1] - F.w, bed = Math.min(bedAt(s, k), D * 0.5);
      return [-F.w * 0.5, ...offs(D, bed)].map((d) => { const [x, z] = spot(F, k * (F.w + d)); return vert(F, k, d, D, x, z, bed); });
    };
    const [cx, cz] = spot(F, 0), mid = vert(F, 1, -F.w, 1, cx, cz, 1);
    const cols = [...side(-1).reverse(), mid, ...side(1)];
    if (rows.length) link(S, rows[rows.length - 1].cols, cols);
    rows.push({ F, ext, cols });
  }
  const xz = (i: number): XZ => [S.pos[i * 3], S.pos[i * 3 + 2]];
  const ring: XZ[] = [...rows.map((q) => xz(q.cols[0])), ...rows.slice().reverse().map((q) => xz(q.cols[q.cols.length - 1]))];
  const rim = new Set(rows.flatMap((q) => [q.cols[0], q.cols[q.cols.length - 1]]));

  if (upper) {
    const q = rows[0], F = q.F, mid = q.cols.length >> 1, [cx, cz] = xz(q.cols[mid]), n = 14;
    const dir = (t: number): XZ => { const an = t * Math.PI, cs = Math.cos(an), sn = Math.sin(an); return [F.nx * cs - F.nz * sn, F.nz * cs + F.nx * sn]; };
    const ex = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? q.ext[1] : i === n ? q.ext[0] : Math.min(reach(F, 1, dir(i / n)), F.w + 7)));
    const sm = ex.map((v, i) => (i === 0 || i === n ? v : Math.min(v, (ex[i - 1] + v + ex[i + 1]) / 3)));
    let prev = q.cols.slice(mid); fan.push(prev);
    const cap: XZ[] = [];
    for (let i = 1; i <= n; i++) {
      let cur: number[];
      if (i === n) cur = q.cols.slice(0, mid + 1).reverse();
      else {
        const [ux, uz] = dir(i / n), D = Math.max(1, sm[i] - F.w), k = i < n / 2 ? 1 : -1, bed = Math.min(bedAt(F.s, k), D * 0.5);
        cur = [q.cols[mid], ...[-F.w * 0.5, ...offs(D, bed)].map((d) => vert(F, k, d, D, cx + ux * (F.w + d), cz + uz * (F.w + d), bed))];
        cap.push(xz(cur[cur.length - 1])); rim.add(cur[cur.length - 1]);
      }
      link(S, prev, cur); prev = cur; fan.push(cur);
    }
    ring.push(...cap);
  }
  normals(c, S, rim);
  const at = c.reshape({ ring, pos: S.pos, idx: S.idx, finish: null, edge: { layer: 'turf', ground: 'grass', tint: park?.s.tint ?? 0xffffff }, key: 'grass' });
  return { bed: (s, k) => { const F = frame(s); return Math.min(bedAt(s, k), (Math.min(Math.max(extAt(s, k < 0 ? 0 : 1), F.w + 1), upper ? Infinity : toWing(F, k)) - F.w) * 0.5); }, fan, rows, S, a, b, closeA, closeB, ring, lawn, lift, plan, at: (x, z) => { const y = at(x, z); return Number.isNaN(y) ? c.grade(x, z) : y; } };
}

function painter(g: Mesh, S: Surf, water: (x: number, z: number) => number) {
  const { pos, col, nor } = S, made = new Map<number, number>();
  return (i: number, k: number) => {
    const key = i * 4 + k, had = made.get(key);
    if (had !== undefined) return had;
    const j = i * 3, x = pos[j], y = pos[j + 1], z = pos[j + 2];
    let uv = 1;
    if (k === 0) { g.layer = L.grass; g.bias = B_SOFT; g.c = [col[j], col[j + 1], col[j + 2]]; }
    else {
      const v = (0.85 + noise(x / 3, z / 3, 5) * 0.3) * lerp(0.6, 1, smooth(-0.05, 0.2, y - water(x, z)));
      g.use(L.gravel, 0xd6d0cc, 0.8 * v, B_HARD); uv = 0.45;
    }
    const id = g.v(x, y, z, nor[j], nor[j + 1], nor[j + 2], x * uv, z * uv);
    made.set(key, id);
    return id;
  };
}
function drawSurf(g: Mesh, S: Surf, put: (i: number, k: number) => number) {
  const I = S.idx;
  for (let i = 0; i < I.length; i += 3) {
    const k = Math.max(S.kind[I[i]], S.kind[I[i + 1]], S.kind[I[i + 2]]);
    g.idx.push(put(I[i], k), put(I[i + 1], k), put(I[i + 2], k));
  }
}

function drawSwale(o: Sink, W: Swale) {
  const g: Mesh = o.world.g, keep = g.bias, lv = frame((W.a + W.b) / 2).level, put = painter(g, W.S, () => lv);
  if (o.lod) {
    const pick = (cols: number[]) => { const m = cols.length >> 1; return [-12, -6, -1, 1, 6, 12].map((d) => cols[m + d]); };
    let prev = pick(W.rows[0].cols);
    for (let i = 5; i < W.rows.length + 4; i += 5) {
      const cur = pick(W.rows[Math.min(i, W.rows.length - 1)].cols);
      for (let j = 0; j + 1 < cur.length; j++) { const k = j === 2 ? 1 : 0; g.up(put(prev[j], k), put(prev[j + 1], k), put(cur[j + 1], k)); g.up(put(prev[j], k), put(cur[j + 1], k), put(cur[j], k)); }
      prev = cur;
    }
    for (let i = 0; i + 1 < W.fan.length; i++) { const A = [0, 2, 7, 12].map((j) => put(W.fan[i][j], 0)), B = [0, 2, 7, 12].map((j) => put(W.fan[i + 1][j], 0)); for (let j = 0; j < 3; j++) { g.up(A[j], A[j + 1], B[j + 1]); g.up(A[j], B[j + 1], B[j]); } }
  } else drawSurf(g, W.S, put);
  g.bias = keep;
}


const LIMES = [0xffdcaa, 0xf8d8ac, 0xffd29c, 0xead8bc, 0xf6cc98];
const COBBLES = [0xe4dcd8, 0xcfd0d2, 0xe8d2c8, 0xc0bebc, 0xe2d8c6, 0xd6ccc8];

function facet(k: Kit, p: number[][], ctr: number[], tint: number, shade: (q: number[]) => number, ns?: number[][]) {
  const [a, b, c] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(n[0], n[1], n[2]);
  if (l < 1e-10) return;
  n = n.map((e) => e / l);
  const flip = n[0] * (a[0] - ctr[0]) + n[1] * (a[1] - ctr[1]) + n[2] * (a[2] - ctr[2]) < 0;
  if (flip) n = n.map((e) => -e);
  const flat = Math.abs(n[1]) > 0.7, i0 = k.n;
  for (let i = 0; i < 3; i++) {
    const q = p[i], N = ns ? ns[i] : n;
    k.shade(tint, shade(q));
    k.v(q[0], q[1], q[2], N[0], N[1], N[2], flat ? q[0] : q[0] * n[2] - q[2] * n[0], flat ? q[2] : q[1]);
  }
  if (flip) k.idx.push(i0, i0 + 2, i0 + 1); else k.idx.push(i0, i0 + 1, i0 + 2);
}

function cobble(k: Kit, x: number, y: number, z: number, r: number, seed: number, water: number) {
  const R = rng(seed), n = 5, yaw = R() * 6.28, tall = 0.4 + R() * 0.35, long = 1.05 + R() * 0.7, tint = COBBLES[seed % COBBLES.length];
  const base = (1.05 + R() * 0.45) * lerp(0.62, 1, smooth(water - 0.02, water + 0.1, y + r * tall * 0.5));
  k.paint('rockface', tint, base, 0.1); k.u0 = R() * 5; k.v0 = R() * 5;
  const cs = Math.cos(yaw), sn = Math.sin(yaw), i0 = k.n, ox = (R() - 0.5) * r * 0.5, oz = (R() - 0.5) * r * 0.5;
  const an = Array.from({ length: n }, (_, i) => (i / n) * 6.2832 + (R() - 0.5) * 0.5), rad = an.map(() => r * (0.8 + R() * 0.4));
  for (let j = 0; j < 2; j++) {
    k.shade(tint, base * (j ? 1.08 : 0.62));
    for (let i = 0; i < n; i++) {
      const q = rad[i] * (j ? 0.55 + R() * 0.25 : 1), lx = Math.cos(an[i]) * q * long, lz = Math.sin(an[i]) * q;
      const dx = lx * cs - lz * sn, dz = lx * sn + lz * cs, l = Math.hypot(dx, dz) || 1, up = j ? 0.8 : 0.25, h = Math.sqrt(1 - up * up);
      const px = x + dx + (j ? ox : 0), pz = z + dz + (j ? oz : 0);
      k.v(px, y + (j ? 0.75 + R() * 0.35 : -0.25) * r * tall, pz, (dx / l) * h, up, (dz / l) * h, px, pz + j * 0.1);
    }
  }
  for (let i = 0; i < n; i++) { const a = i0 + i, b = i0 + ((i + 1) % n); k.idx.push(a, a + n, b + n, a, b + n, b); }
  for (let i = 1; i + 1 < n; i++) k.idx.push(i0 + n, i0 + n + i + 1, i0 + n + i);
  k.u0 = k.v0 = 0;
}

function boulder(k: Kit, p: number[], r: number, seed: number, o: { tall?: number; long?: number; yaw?: number; water?: number; detail?: number; tint?: number } = {}) {
  const R = rng(seed), n = o.detail ?? 8, rings = n > 6 ? 4 : 2, yaw = o.yaw ?? R() * 6.28, cs = Math.cos(yaw), sn = Math.sin(yaw);
  const tall = o.tall ?? 0.62, long = o.long ?? 1.25, tint = o.tint ?? COBBLES[seed % COBBLES.length], base = 1.0 + R() * 0.3;
  const lobes = Array.from({ length: n }, () => 0.78 + R() * 0.35), lean = [(R() - 0.5) * 0.3, (R() - 0.5) * 0.3];
  k.paint('rockface', tint, base, 0.2); k.u0 = R() * 5; k.v0 = R() * 5;
  const ctr = [p[0], p[1] + r * tall * 0.2, p[2]], water = o.water ?? -1e9;
  const shade = (q: number[]) => base * lerp(0.55, 1, smooth(water - 0.05, water + 0.25, q[1])) * lerp(0.7, 1.08, smooth(p[1] - r * 0.2, p[1] + r * tall * 0.8, q[1]));
  const grid: number[][][] = [];
  for (let j = 0; j < rings; j++) {
    const t = j / rings, el = lerp(-0.4, 1.2, t), rad = Math.cos(el) ** 0.6;
    grid.push(lobes.map((lb, i) => {
      const an = (i / n) * Math.PI * 2 + j * 0.25, q = r * rad * lb * (0.93 + R() * 0.14), lx = Math.cos(an) * q * long + lean[0] * r * t, lz = Math.sin(an) * q + lean[1] * r * t;
      return [p[0] + lx * cs - lz * sn, p[1] + (Math.sin(el) * 0.8 + 0.25 + (R() - 0.5) * 0.1) * r * tall, p[2] + lx * sn + lz * cs];
    }));
  }
  const top = [p[0] + (lean[0] * cs - lean[1] * sn) * r, p[1] + r * tall * 1.02, p[2] + (lean[0] * sn + lean[1] * cs) * r];
  const nrm = (q: number[]) => { const d = [q[0] - ctr[0], (q[1] - ctr[1]) * 1.6, q[2] - ctr[2]], l = Math.hypot(d[0], d[1], d[2]) || 1; return d.map((e) => e / l); };
  const T = (a: number[], b: number[], c: number[]) => facet(k, [a, b, c], ctr, tint, shade, [nrm(a), nrm(b), nrm(c)]);
  for (let i = 0; i < n; i++) {
    const m = (i + 1) % n;
    for (let j = 0; j + 1 < rings; j++) { T(grid[j][i], grid[j][m], grid[j + 1][m]); T(grid[j][i], grid[j + 1][m], grid[j + 1][i]); }
    T(grid[rings - 1][i], grid[rings - 1][m], top);
  }
  k.u0 = k.v0 = 0;
}

function slab(k: Kit, c: number[], X: number[], Z: number[], hx: number, hy: number, hz: number, seed: number, water = -1e9, rough = true, back = false) {
  const R = rng(seed), tint = LIMES[seed % LIMES.length], base = 1.1 + R() * 0.25;
  k.paint('rockface', tint, base, 0.15); k.u0 = R() * 5; k.v0 = R() * 5;
  const tilt = (R() - 0.5) * 0.06;
  const P = (x: number, y: number, z: number) => [c[0] + X[0] * x + Z[0] * z, c[1] + y + tilt * x, c[2] + X[2] * x + Z[2] * z];
  const shade = (q: number[]) => base * lerp(0.62, 1, smooth(water, water + 0.3, q[1])) * lerp(0.68, 1.1, smooth(c[1] - hy, c[1] + hy, q[1]));
  const Q = (a: number[], b: number[], d: number[], e: number[]) => { facet(k, [a, b, d], c, tint, shade); facet(k, [a, d, e], c, tint, shade); };
  const j = (m: number) => (R() - 0.5) * m, ch = Math.min(0.07, hy * 0.3);
  const c0 = 0.08 + R() * 0.22, c1 = 0.08 + R() * 0.22;
  const plan = rough
    ? [[-hx, -hz], [hx, -hz], [hx + j(0.05), hz * 0.3], [hx - c0, hz - R() * 0.06], [hx * 0.4, hz + j(0.16)], [-hx * 0.35, hz + j(0.16)], [-hx + c1, hz - R() * 0.06], [-hx + j(0.05), hz * 0.3]]
    : [[-hx, -hz], [hx, -hz], [hx, hz - 0.1], [hx - c0, hz], [-hx + c1, hz], [-hx, hz - 0.1]];
  const lo = plan.map(([x, z]) => P(x * 0.96, -hy, z - (z > 0 ? 0.06 + R() * 0.06 : 0)));
  const mid = plan.map(([x, z]) => P(x + j(0.05), (rough ? hy - 0.3 : hy - ch) + j(0.08), z + j(0.1)));
  const up = rough ? plan.map(([x, z]) => P(x + j(0.05), hy - ch + j(0.04), z + j(0.08))) : mid;
  const top = plan.map(([x, z]) => P(x - Math.sign(x) * ch * (0.5 + R()), hy + j(0.025), z > 0 ? z - ch * (0.5 + R()) : z));
  for (let i = 1; i < plan.length; i++) {
    const q = (i + 1) % plan.length;
    Q(lo[i], lo[q], mid[q], mid[i]);
    if (rough) Q(mid[i], mid[q], up[q], up[i]);
    Q(up[i], up[q], top[q], top[i]);
  }
  if (back) { Q(lo[0], lo[1], up[1], up[0]); Q(up[0], up[1], top[1], top[0]); }
  for (let i = 1; i + 1 < plan.length; i++) facet(k, [top[0], top[i], top[i + 1]], c, tint, shade);
  k.u0 = k.v0 = 0;
}

interface Stone { x: number; y: number; z: number; r: number; draw(k: Kit, fine: boolean): void; big: boolean }
interface Solid { pos: number[]; idx: number[]; ground?: (x: number, z: number) => number }

function block(list: Stone[], solid: Solid, x: number, top: number, z: number, out: XZ, len: number, h: number, deep: number, seed: number, water: number) {
  const l = Math.hypot(out[0], out[1]), Z = [out[0] / l, 0, out[1] / l], X = [Z[2], 0, -Z[0]], hx = len / 2, hy = h / 2, hz = deep / 2;
  const ctr = [x, top - hy, z], back = !!solid.ground && backShows(solid.ground, x, top, z, [Z[0], Z[2]], hx, hz);
  list.push({ x, y: top, z, r: hx, big: true, draw: (k, fine) => slab(k, ctr, X, Z, hx, hy, hz, seed, water, fine, back) });
  const i0 = solid.pos.length / 3;
  for (const y of [top, top - h]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) solid.pos.push(x + X[0] * a * hx * 0.95 + Z[0] * b * hz * 0.95, y, z + X[2] * a * hx * 0.95 + Z[2] * b * hz * 0.95);
  solid.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
  for (let i = 1; i < 4; i++) { const a = i0 + i, b = i0 + ((i + 1) % 4); solid.idx.push(a, b, b + 4, a, b + 4, a + 4); }
}

function stones(W: Swale, upper: boolean, solid: Solid): Stone[] {
  const out: Stone[] = [], R = rng(upper ? 301 : 302), P = spine();
  solid.ground = (x, z) => W.at(x, z);
  const open = (s: number) => s > W.a + (W.closeA ? 6 : 0.2) && s < W.b - (W.closeB ? 3.6 : 0.2);
  const seed = () => Math.floor(R() * 1e6);
  for (const q of streamStones(upper)) {
    if (!open(q.s)) continue;
    const F = frame(q.s), [x, z] = spot(F, q.o * F.w), y = W.at(x, z) - 0.04;
    const tall = clamp((F.level + q.r * 0.4 - y) / q.r, 0.5, 1.3);
    out.push({ x, y, z, r: q.r, big: q.r > 0.4, draw: (k, fine) => boulder(k, [x, y, z], q.r, q.seed, { tall, water: F.level, detail: fine ? 8 : 6 }) });
  }
  for (const t of TERRACES) {
    if (t.s1 < W.a || t.s0 > W.b) continue;
    const lv = levelOf(t);
    for (let row = 0; row < t.n; row++) {
      const inset = row * (t.n > 2 ? 1.6 : 1.4);
      for (let s = t.s0 + inset + R() * 0.6; s < t.s1 - inset - 0.6;) {
        const len = 1.0 + R() * 1.3, mid = s + len / 2; s += len - 0.04 + (R() < 0.05 ? 0.35 : 0);
        const deep = 1.2 + R() * 0.3, d = frontOf(t, mid) + row * TREAD + deep / 2 + (R() - 0.5) * 0.16;
        const F = frame(mid), [x, z] = spot(F, t.k * (F.w + d));
        const A = frame(mid - 0.8), B = frame(mid + 0.8), pa = spot(A, t.k * (A.w + frontOf(t, mid - 0.8))), pb = spot(B, t.k * (B.w + frontOf(t, mid + 0.8)));
        const dx = pb[0] - pa[0], dz = pb[1] - pa[1], tw = (R() - 0.5) * 0.12;
        const o: XZ = [dz * t.k + dx * tw, -dx * t.k + dz * tw];
        const top = lv + SILL + (row + 1) * t.rise + (R() - 0.5) * 0.05;
        block(out, solid, x, top, z, o, len, row ? t.rise + 0.3 : t.rise + 0.5, deep, seed(), lv);
      }
    }
  }
  const loose: [number, number, number][] = upper ? [[-2.6, 3.4, 1.5], [-3.6, 4.4, 1.2], [-2.7, 14.6, 1.4], [2.7, 3.6, 1.3]] : [[2.7, 14.4, 1.4], [3.7, 13.6, 1.1]];
  for (const [o, t, len] of loose) {
    const [x, z] = bridgePoint(t, o), [cx, cz] = spot(frame(BRIDGE_S), 0), y = W.at(x, z) + 0.28;
    block(out, solid, x, y, z, [cx - x, cz - z], len, 0.6, 0.9, seed(), frame(BRIDGE_S).level);
  }
  for (const [s, k, d] of upper ? [[21.5, 1, 3.2], [34, 1, 2.6], [12, -1, 2.8]] : [[57, 1, 2.6], [64, -1, 2.4], [109, 1, 2.8], [116, -1, 3.2]]) {
    if (!open(s)) continue;
    const F = frame(s), [x, z] = spot(F, k * (F.w + d)), [x2, z2] = spot(F, k * (F.w + d + 0.5), 1.3);
    block(out, solid, x, W.at(x, z) + 0.3, z, [-F.nx * k + 0.3, -F.nz * k], 1.5, 0.7, 1.0, seed(), F.level);
    block(out, solid, x2, W.at(x2, z2) + 0.2, z2, [-F.nx * k - 0.4, -F.nz * k], 1.0, 0.6, 0.8, seed(), F.level);
  }
  const pitch = upper ? 0.3 : 0.33;
  for (let s = W.a; s < W.b; s += pitch) for (const k of [-1, 1]) {
    const bed = W.bed(s, k);
    for (let d = -0.25; d < bed + 0.1; d += pitch) {
      const ss = s + R() * pitch, dd = d + R() * pitch, r = pitch * (0.36 + R() ** 1.4 * 0.42), sd = seed(), keep = R();
      if (!open(ss) || ss > P.end - 1.5 || dd > bed + 0.15 || (dd > bed - 0.15 && keep < 0.45) || (dd < -0.08 && keep < 0.5)) continue;
      const F = frame(ss), [x, z] = spot(F, k * (F.w + dd)), [bt, bo] = bridgeLocal(x, z);
      if (Math.abs(bo) < 2 && (bt < 5.2 || bt > 13.4)) continue;
      const y = W.at(x, z);
      if (!upper && ss > P.end - 12) { const w = W.plan.wings[k < 0 ? 0 : 1], [a, t] = w.rel(x, z); if (a > -1 && a < w.len && t > -0.3) continue; }
      out.push({ x, y, z, r, big: false, draw: (kk) => cobble(kk, x, y, z, r, sd, F.level) });
    }
  }
  return out;
}

function drawStones(c: Creek, list: Stone[], solid: Solid) {
  c.mesh(solid.pos, solid.idx);
  const groups = new Map<string, Stone[]>();
  for (const s of list) { const key = `${Math.floor(s.x / 24)},${Math.floor(s.z / 24)}`; const g = groups.get(key); if (g) g.push(s); else groups.set(key, [s]); }
  for (const g of groups.values()) c.draw(g[0].x, g[0].z, (o) => {
    if (o.lod) return;
    for (const s of g) {
      if (s.big) s.draw(o.mid, s.r > 0.45);
      else if (o.near) s.draw(o.fine(s.x, s.z), true);
    }
  });
}


const MEADOW: XZ[] = [[-828, -503], [-828.2, -533], [-826, -539], [-822, -544], [-818, -547.5], [-814.2, -551.1], [-805.2, -542.9], [-792.3, -536.2], [-785, -530.1], [-779.7, -519.5], [-778.2, -511.7], [-781.1, -508], [-778.6, -504.1], [-776.2, -503.9], [-774.7, -493.9], [-782.2, -484.9], [-781.2, -479.2], [-778, -475.8], [-771.3, -472.4], [-763.1, -472.4], [-752.2, -477.9], [-739.8, -477.6], [-731.5, -473], [-727, -467], [-725.5, -460], [-727.5, -453], [-731, -449.5], [-739, -450.5], [-747, -455], [-756, -455.5], [-765, -457.5], [-775, -457], [-783, -455], [-790, -456.5], [-797, -461], [-801, -468], [-803, -478], [-805, -488], [-807, -496], [-807, -501.7]];
const DEER: XZ = [-814.1, -546.2];
const PATCH = 0, SWITCH = 2, TALL = 3;
const GOLD = [0xe0b41c, 0xd4aa20, 0xe6bc28], LILAC = [0xb4a0d4, 0xa894c8];

function locate(x: number, z: number) {
  const P = spine();
  let best = Infinity, s = 0, o = 0;
  for (let i = 0; i + 1 < P.s.length; i++) {
    const ex = P.x[i + 1] - P.x[i], ez = P.z[i + 1] - P.z[i], l2 = ex * ex + ez * ez, t = clamp(((x - P.x[i]) * ex + (z - P.z[i]) * ez) / l2, 0, 1);
    const px = x - P.x[i] - ex * t, pz = z - P.z[i] - ez * t, d = px * px + pz * pz;
    if (d < best) { best = d; s = lerp(P.s[i], P.s[i + 1], t); o = px * P.nx[i] + pz * P.nz[i]; }
  }
  return { s, o, d: Math.sqrt(best) };
}

function plant(c: Creek, W: Swale, upper: boolean, list: Stone[], keepOff: (x: number, z: number) => boolean) {
  const P = spine(), seam = frame(P.seam), copies: Plant[] = [], big = list.filter((s) => s.big);
  const items = c.M.F.items.filter((it) => it.x > -840 && it.x < -715 && it.z > -560 && it.z < -440);
  const trees = c.M.input.props.filter((p) => p.kind === 'tree' && p.at && p.at[0] > -840 && p.at[0] < -715 && p.at[1] > -560 && p.at[1] < -440).map((p) => p.at!);
  const dens = clamp(c.scale, 0.5, 1.2), pitch = 1.3 / Math.sqrt(dens);
  const [x0, x1, z0, z1] = upper ? [-830, -774, -553, -494] : [-810, -724, -502, -448];
  for (let i = Math.floor(x0 / pitch); i * pitch < x1; i++) for (let j = Math.floor(z0 / pitch); j * pitch < z1; j++) {
    const a = hash2(i, j, 81), b = hash2(i, j, 82), e = hash2(i, j, 83), f = hash2(i, j, 84);
    const x = (i + a) * pitch, z = (j + b) * pitch;
    if (!inRing(MEADOW, x, z)) continue;
    if (((x - seam.x) * seam.nz - (z - seam.z) * seam.nx < 0) !== upper) continue;
    const L0 = locate(x, z), F = frame(Math.max(HEAD, L0.s)), [cx, cz] = spot(F, 0), d = Math.hypot(x - cx, z - cz) - F.w, k = L0.o < F.m ? -1 : 1;
    const gap = wayGap(c, x, z), rimD = Math.min(gap - 0.6, edgeDist([MEADOW], x, z));
    if (gap < 0.7 || keepOff(x, z)) continue;
    const [bt, bo] = bridgeLocal(x, z), face = bt > -1 && bt < 18.5 ? Math.abs(bo) : 99;
    if (face < 2.9) continue;
    if (items.some((it) => Math.hypot(it.x - x, it.z - z) < (it.kind === 'sculpture' ? 1.6 : 1.1))) continue;
    if (trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < 1.0)) continue;
    const t = terraceAt(L0.s, k), bed = W.bed(F.s, k), edge = t ? lerp(bed, frontOf(t, L0.s) + t.n * TREAD + 0.9, terraceW(t, L0.s)) : bed;
    if (d < edge - 0.1) continue;
    if (big.some((s) => Math.hypot(s.x - x, s.z - z) < s.r * 0.9)) continue;
    const y = W.at(x, z) - 0.05, size = 0.85 + f * 0.35;
    const drift = noise(x / 10, z / 10, 85), bloom = noise(x / 6, z / 6, 86), tallN = noise(x / 8, z / 8, 87);
    const deer = Math.hypot(x - DEER[0], z - DEER[1]) < 4.5;
    const grow = lerp(0.7, 1, Math.min(smooth(0, 2.5, rimD), smooth(3, 9, face))) * (deer ? 0.75 : 1);
    const put = (kind: Copy['kind'], w: number, h: number, color?: number) => copies.push({ kind, x, y, z, sx: w * size, sz: w * size, sy: h * size * grow, color });
    const grass = (tone: number, sink: number) => c.plant('prairie', x, z, { y: y - sink, tone, w: 1.4, h: 1.1 });
    if (rimD < 0.5 && e < 0.35) continue;
    if (bloom > 0.6 && !deer && face > 6 && d > edge + 0.6 && rimD > 0.8) {
      if (e > 0.75) put('fountain', 1.15, 0.9);
      else if (drift < 0.38 || f > 0.88) put('drift_salvia', 1.15, 1.4, LILAC[i & 1]);
      else put('drift_cone', 1.1, 1.5, GOLD[Math.floor(f * 3)]);
    } else if (d < edge + 1.3 || grow < 0.85) { if (e < 0.7) put('fountain', 1.25, 1.0); else put('reed', 1.25, 0.8); }
    else if (e < 0.1 && rimD > 4 && d > 4) grass(PATCH, 0.55);
    else if (e < 0.45) grass(tallN > 0.58 && f < 0.6 ? TALL : SWITCH, 0.25 + b * 0.2);
    else if (e < 0.72) put('reed', 1.3, 0.95);
    else put('fountain', 1.35, 1.2);
  }
  c.copies(copies);
}


function basis(o: XZ, dir: XZ) {
  const l = Math.hypot(dir[0], dir[1]), ux = dir[0] / l, uz = dir[1] / l;
  const U = [ux, 0, uz], V = [-uz, 0, ux];
  return {
    U, V, yaw: Math.atan2(ux, uz),
    p: (u: number, y: number, v: number): V3 => [o[0] + ux * u - uz * v, y, o[1] + uz * u + ux * v],
    box(k: Kit, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, r = 0, bottom = false) {
      k.block(this.p((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2), U, [0, 1, 0], V, Math.abs(u1 - u0) / 2, Math.abs(y1 - y0) / 2, Math.abs(v1 - v0) / 2, r, bottom);
    },
  };
}
type Basis = ReturnType<typeof basis>;

function panel(k: Kit, q: number[][], n: number[], tint: number, k0: number, k1: number) {
  quad(k, q, n, q.map((p) => [p[0] * n[2] - p[2] * n[0], p[1]]), undefined, (i) => k.shade(tint, i < 2 ? k0 : k1));
}
function bar(k: Kit, B: Basis, u0: number, y0: number, u1: number, y1: number, v: number, w: number, h: number) {
  const c = (u: number, y: number) => [B.p(u, y - h / 2, v - w / 2), B.p(u, y - h / 2, v + w / 2), B.p(u, y + h / 2, v + w / 2), B.p(u, y + h / 2, v - w / 2)];
  const A = c(u0, y0), E = c(u1, y1), N = [[0, -1, 0], B.V, [0, 1, 0], [-B.V[0], 0, -B.V[2]]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.faceTo(A[i], E[i], E[j], A[j], N[i][0], N[i][1], N[i][2]); }
}

function post(k: Kit, B: Basis, u: number, v: number, y0: number, y1: number, hu: number, hv: number) {
  const c = [B.p(u - hu, y0, v - hv), B.p(u + hu, y0, v - hv), B.p(u + hu, y0, v + hv), B.p(u - hu, y0, v + hv)];
  const N = [[-B.V[0], 0, -B.V[2]], B.U, B.V, [-B.U[0], 0, -B.U[2]]];
  for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; k.faceTo(a, b, [b[0], y1, b[2]], [a[0], y1, a[2]], N[i][0], 0, N[i][2]); }
}


const MASONRY = 0xffe8c8, DRESSED = 0xcbbfa8, BLACK = 0x1e1f21;
const ASHLAR = [0xffe0b0, 0xf4dcc0, 0xdcd8d0, 0xffd4a0, 0xe8dccb, 0xfff0d8, 0xd0ccc4];

function ashlar(k: Kit, B: Basis, u0: number, u1: number, y0: number, y1: number, face: number, sg: number, seed: number, low: (u: number) => number = () => -1e9, high: (u: number) => number = () => 1e9, water = -1e9, tilt: (u: number) => number = () => 0) {
  const R = rng(seed), n = [B.V[0] * sg, 0, B.V[2] * sg], side = [[0, -1, 0], B.U, [0, 1, 0], [-B.U[0], 0, -B.U[2]]];
  const one = (a: number, b: number, lo: number, hi: number) => {
    const pr = 0.02 + R() * 0.03, tone = 1.15 + R() * 0.35, tint = ASHLAR[Math.floor(R() * ASHLAR.length)];
    lo = Math.max(lo, low(a), low(b)); hi = Math.min(hi, high(a), high(b));
    if (hi - lo < 0.06 || b - a < 0.08) return;
    k.paint('rockface', tint, tone * lerp(0.7, 1, smooth(water, water + 0.5, (lo + hi) / 2)), 0.15); k.u0 = R() * 4; k.v0 = R() * 4;
    const g = 0.01, e = 0.014, A = a + g, Z = b - g, Y0 = lo + g, Y1 = hi - g, f = face + sg * pr, bk = face - sg * 0.01;
    const P = (u: number, y: number, w: number) => B.p(u, y + tilt(u), w);
    const F = [P(A + e, Y0 + e, f), P(Z - e, Y0 + e, f), P(Z - e, Y1 - e, f), P(A + e, Y1 - e, f)];
    const K = [P(A, Y0, bk), P(Z, Y0, bk), P(Z, Y1, bk), P(A, Y1, bk)];
    k.faceTo(F[0], F[1], F[2], F[3], n[0], 0, n[2]);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.faceTo(K[i], K[j], F[j], F[i], side[i][0] + n[0], side[i][1], side[i][2] + n[2]); }
  };
  for (let y = y0; y < y1 - 0.05;) {
    let h = [0.18, 0.24, 0.3, 0.26][Math.floor(R() * 4)];
    if (y1 - y - h < 0.12) h = y1 - y;
    for (let u = u0 - R() * 0.4; u < u1;) {
      const len = 0.28 + R() * 0.5, a = Math.max(u0, u), b = Math.min(u1, u + len); u += len;
      if (h > 0.22 && R() < 0.35) { const m = y + h * (0.4 + R() * 0.2); one(a, b, y, m); one(a, b, m, y + h); } else one(a, b, y, y + h);
    }
    y += h;
  }
  k.u0 = k.v0 = 0;
}

function disc(k: Kit, B: Basis, u: number, y: number, v: number, sg: number, r: number, from = 0, to = Math.PI * 2) {
  const n = Math.max(4, Math.round(((to - from) / 6.2832) * 14)), N = [B.V[0] * sg, 0, B.V[2] * sg];
  const pts = Array.from({ length: n + 1 }, (_, i) => { const q = lerp(from, to, i / n); return B.p(u + Math.cos(q) * r, y + Math.sin(q) * r, v); });
  if (to - from < 6) pts.push(B.p(u, y, v));
  for (let i = 1; i + 1 < pts.length; i++) k.tri(pts[0], pts[i], pts[i + 1], N);
}

function archBridge(c: Creek, W: Swale, b: Bridge) {
  b.claim();
  const A = b.at(0), E = b.at(b.len), len = b.len, B = basis([A[0], A[2]], [E[0] - A[0], E[2] - A[2]]);
  const deck = (t: number) => b.deck(clamp(t, 0, len));
  const F = frame(BRIDGE_S), water = F.level, [mx, mz] = spot(F, 0);
  const tc = clamp((mx - A[0]) * B.U[0] + (mz - A[2]) * B.U[2], 7, len - 7), half = 4.1;
  const crown = deck(tc) - 0.42, spring = water + 0.3, rise = crown - spring;
  const rad = (half * half + rise * rise) / (2 * rise), cy = crown - rad;
  const arch = (t: number) => cy + Math.sqrt(Math.max(0, rad * rad - clamp(t - tc, -half, half) ** 2));
  const hw = b.half[1], face = hw + 0.45, foot = water - 0.6, curb = 0.36;
  const t0 = 0.1, t1 = len - 0.1, pier = 0.95, ph = 1.62;
  const piers = [t0 + pier / 2, t1 - pier / 2], pv = (sg: number) => sg * (hw + pier / 2 + 0.02);

  for (const sg of [-1, 1]) for (const t of piers) { const p = B.p(t, 0, pv(sg)); c.box(p[0], deck(t) - 1, p[2], pier, ph + 1.2, pier, B.yaw); }
  for (const [u0, u1] of [[t0 + 0.5, tc - half], [tc + half, t1 - 0.5]]) { const p = B.p((u0 + u1) / 2, 0, 0); c.box(p[0], foot, p[2], face * 2, Math.min(deck(u0), deck(u1)) - 0.1 - foot, u1 - u0, B.yaw); }
  for (const sg of [-1, 1]) c.wall(steps(t0 + pier, t1 - pier, 3).map((t) => B.p(t, deck(t), sg * (hw + 0.22))), 1.15, 0.4, 'railing');
  c.mass([B.p(0, 0, -2.5), B.p(len, 0, -2.5), B.p(len, 0, 2.5), B.p(0, 0, 2.5)].map((p): XZ => [p[0], p[2]]), foot, deck(len) + 2);
  for (const t of piers) { const p = B.p(t < len / 2 ? t + 0.8 : t - 0.8, deck(t) + 1.6, 0); c.light({ x: p[0], y: p[1], z: p[2], color: 0xffd9a0, power: 1.6, range: 8 }); }

  const mid = B.p(len / 2, 0, 0);
  c.draw(mid[0], mid[2], (o) => {
    const far = o.lod > 0, big = o.big, n = far ? 6 : 16;
    const ts = [t0 + 0.3, ...steps(t0 + 0.3, tc - half, far ? 8 : 2).slice(1), ...steps(tc - half, tc + half, (2 * half) / n).slice(1), ...steps(tc + half, t1 - 0.3, far ? 8 : 2).slice(1)];
    const r0 = t0 + pier, r1 = t1 - pier;
    for (const sg of [-1, 1]) {
      const N = [B.V[0] * sg, 0, B.V[2] * sg], v = sg * face, vin = sg * (hw + 0.02), top = (t: number) => deck(t) + curb - 0.12;
      big.paint('stone', MASONRY, 1.2, 0.25);
      for (let i = 0; i + 1 < ts.length; i++) {
        const a = ts[i], e = ts[i + 1], inArch = a >= tc - half - 1e-6 && e <= tc + half + 1e-6;
        panel(big, [B.p(a, inArch ? arch(a) : foot, v), B.p(e, inArch ? arch(e) : foot, v), B.p(e, top(e), v), B.p(a, top(a), v)], N, MASONRY, inArch ? 1.15 : 0.85, 1.25);
        panel(big, [B.p(a, deck(a) - 0.1, vin), B.p(e, deck(e) - 0.1, vin), B.p(e, top(e), vin), B.p(a, top(a), vin)], [-N[0], 0, -N[2]], MASONRY, 1.0, 1.2);
      }
      const cs = steps(r0, r1, far ? 9 : 1.5);
      for (let i = 0; i + 1 < cs.length; i++) {
        const a = cs[i] + (far ? 0 : 0.003), e = cs[i + 1] - (far ? 0 : 0.003), vv = sg * (hw + 0.235);
        big.paint('tinted', DRESSED, 1 + (hash2(i, sg + 2, 4) - 0.5) * 0.08, 0.2);
        bar(big, B, a, deck(a) + curb - 0.06, e, deck(e) + curb - 0.06, vv, 0.53, 0.12);
        if (!far) for (const [t, s2] of [[a, -1], [e, 1]]) big.faceTo(B.p(t, deck(t) + curb - 0.12, vv - 0.265), B.p(t, deck(t) + curb - 0.12, vv + 0.265), B.p(t, deck(t) + curb, vv + 0.265), B.p(t, deck(t) + curb, vv - 0.265), B.U[0] * s2, 0, B.U[2] * s2);
      }
      piers.forEach((t, pi) => {
        const y = deck(t), vc = pv(sg), h = pier / 2, p = B.p(t, 0, vc);
        const sq = (k: Kit, g: number, y0: number, y1: number, r = 0, bot = false) => B.box(k, t - h - g, t + h + g, y + y0, y + y1, vc - h - g, vc + h + g, r, bot);
        sq(big.paint('stone', MASONRY, 1.2, 0.25), 0, 0.55, ph);
        sq(big.paint('tinted', DRESSED, 0.95, 0.25), 0.07, -1.2, 0.55);
        sq(big.paint('tinted', DRESSED, 1.05, 0.2), 0.06, ph, ph + 0.16, far ? 0 : 0.025, true);
        if (far) return;
        const m = o.mid;
        sq(m.paint('tinted', DRESSED, 0.9, 0.3), 0.11, -1.2, 0.14, 0.02);
        sq(m.paint('tinted', DRESSED, 1.0, 0.2), 0.1, 0.42, 0.58, 0.02, true);
        sq(m.paint('tinted', DRESSED, 0.85, 0.3), 0.02, ph - 0.05, ph, 0, true);
        m.paint('tinted', DRESSED, 1.08, 0.2);
        const g = h + 0.04, cap = [[-g, -g], [g, -g], [g, g], [-g, g]].map(([a, e]) => B.p(t + a, y + ph + 0.16, vc + e));
        for (let i = 0; i < 4; i++) m.tri(cap[i], cap[(i + 1) % 4], B.p(t, y + ph + 0.24, vc), [0, 1, 0]);
        for (let q = 0; q < 4; q++) {
          const an = (q * Math.PI) / 2, d: XZ = [B.U[0] * Math.cos(an) + B.V[0] * Math.sin(an), B.U[2] * Math.cos(an) + B.V[2] * Math.sin(an)];
          const Q = basis([p[0], p[2]], d);
          m.paint('tinted', DRESSED, 0.5, 0.2);
          for (const u of [-0.2, 0.2]) Q.box(m, u - 0.006, u + 0.006, y + 0.14, y + 0.42, h + 0.06, h + 0.074);
          Q.box(m, -0.006, 0.006, y + 0.43, y + 0.57, h + 0.09, h + 0.104);
          const inward = sg > 0 ? q === 2 : q === 0;
          if (inward) {
            m.paint('painted', BLACK, 1, 0.1); disc(m, Q, 0, y + 1.12, h + 0.065, 1, 0.11);
            m.paint('lamp', 0xffd9a0, 1, 0); disc(m, Q, 0, y + 1.11, h + 0.072, 1, 0.085, Math.PI, Math.PI * 2);
          }
          if (o.near) ashlar(o.fine(p[0], p[2]), Q, -h - 0.02, h + 0.02, y + 0.58, y + ph - 0.05, h, 1, 100 + q + pi * 7 + sg);
        }
      });
      if (o.near) for (const [a, e] of [[r0, len / 2], [len / 2, r1]]) {
        const p = B.p((a + e) / 2, 0, v), k = o.fine(p[0], p[2]);
        ashlar(k, B, a, e, water, Math.max(top(a), top(e)), v, sg, 7 + sg + Math.round(a), (u) => {
          const g = B.p(u, 0, v + sg * 0.1), ar = Math.abs(u - tc) < half + 0.25 ? arch(u) + 0.3 : -1e9;
          return Math.max(ar, W.at(g[0], g[2]) - 0.15);
        }, top, water);
        ashlar(k, B, a, e, -0.03, curb - 0.12, vin, -sg, 50 + sg + Math.round(a), undefined, undefined, -1e9, deck);
      }
      if (!far) {
        const m = 19, k = o.mid, a0 = Math.atan2(spring - cy, -half), a1 = Math.atan2(spring - cy, half);
        for (let i = 0; i < m; i++) {
          const q0 = lerp(a0, a1, (i + 0.04) / m), q1 = lerp(a0, a1, (i + 0.96) / m), r1v = rad + 0.3, pr = v + sg * 0.07;
          const at = (q: number, r: number, w: number) => B.p(tc + Math.cos(q) * r, cy + Math.sin(q) * r, w);
          k.paint('tinted', 0xbdb6aa, 0.9 + hash2(i, sg + 3, 9) * 0.16, 0.3);
          const f = [at(q0, rad, pr), at(q1, rad, pr), at(q1, r1v, pr), at(q0, r1v, pr)], g = [at(q0, rad, v), at(q1, rad, v), at(q1, r1v, v), at(q0, r1v, v)];
          const ctr = at((q0 + q1) / 2, (rad + r1v) / 2, (v + pr) / 2);
          k.faceTo(f[0], f[1], f[2], f[3], N[0], 0, N[2]);
          for (let j = 0; j < 4; j++) { const l = (j + 1) % 4, d = [0, 1, 2].map((e) => (f[j][e] + f[l][e]) / 2 - ctr[e]); k.faceTo(g[j], g[l], f[l], f[j], d[0], d[1], d[2]); }
        }
        for (const s2 of [-1, 1]) B.box(k.paint('tinted', 0xbdb6aa, 0.85, 0.35), tc + s2 * half, tc + s2 * (half + 0.4), water - 0.4, spring + 0.03, v - sg * 0.02, v + sg * 0.08);
      }
      const bays = 7, rv = sg * (hw + 0.24), H = 0.8, base = (t: number) => deck(t) + curb;
      const k = o.mid.paint('painted', BLACK, 1, 0.1);
      for (let i = 0; i < bays; i++) {
        const a = lerp(r0, r1, i / bays), e = lerp(r0, r1, (i + 1) / bays);
        bar(k, B, a, base(a) + H, e, base(e) + H, rv, 0.07, 0.045);
        bar(k, B, a, base(a) + 0.08, e, base(e) + 0.08, rv, 0.04, 0.035);
        if (far) { for (let j = 1; j < 6; j++) { const t = lerp(a, e, j / 6); for (const s2 of [-1, 1]) k.faceTo(B.p(t - 0.03, base(t), rv), B.p(t + 0.03, base(t), rv), B.p(t + 0.03, base(t) + H, rv), B.p(t - 0.03, base(t) + H, rv), N[0] * s2, 0, N[2] * s2); } continue; }
        bar(k, B, a, base(a) + H - 0.12, e, base(e) + H - 0.12, rv, 0.035, 0.03);
        if (i) {
          post(k, B, a, rv, base(a), base(a) + H + 0.05, 0.045, 0.045);
          B.box(k, a - 0.06, a + 0.06, base(a) + H + 0.05, base(a) + H + 0.08, rv - 0.06, rv + 0.06, 0, true);
          B.box(k, a - 0.07, a + 0.07, base(a) - 0.01, base(a) + 0.02, rv - 0.07, rv + 0.07);
        }
        if (o.near) {
          const p = B.p((a + e) / 2, 0, rv), f = o.fine(p[0], p[2]).paint('painted', BLACK, 1, 0.1), cnt = Math.round((e - a) / 0.115);
          for (let j = 1; j < cnt; j++) { const t = lerp(a, e, j / cnt); post(f, B, t, rv, base(t) + 0.08, base(t) + H, 0.011, 0.011); }
        }
      }
    }
    const ar = steps(tc - half, tc + half, (2 * half) / n);
    big.paint('concrete', 0xffffff, 0.7, 0.4);
    for (let i = 0; i + 1 < ar.length; i++) {
      const a = ar[i], e = ar[i + 1];
      quad(big, [B.p(a, arch(a), -face), B.p(e, arch(e), -face), B.p(e, arch(e), face), B.p(a, arch(a), face)], [0, -1, 0], [[a, 0], [e, 0], [e, face * 2], [a, face * 2]]);
    }
    for (const s2 of [-1, 1]) {
      const t = tc + s2 * half;
      panel(big, [B.p(t, foot, -face), B.p(t, foot, face), B.p(t, spring, face), B.p(t, spring, -face)], [-B.U[0] * s2, 0, -B.U[2] * s2], 0xffffff, 0.45, 0.7);
    }
    for (const [a, e] of [[0, len / 2], [len / 2, len]]) bar(big.paint('concrete', 0xffffff, 0.9, 0.2), B, a, deck(a) - 0.18, e, deck(e) - 0.18, 0, hw * 2 + 0.1, 0.3);
  });
}


function outfall(c: Creek, W: Swale, list: Stone[], solid: Solid) {
  const F = frame(HEAD), [cx, cz] = spot(F, 0), B = basis([cx, cz], [-F.nz, F.nx]);
  const u = OUTFALL, y0 = F.level - 0.4, top = F.level + 1.35, hw = 1.5, ow = 0.8, oh = F.level + 1.0;
  const p = B.p(u + 0.5, 0, 0);
  c.box(p[0], y0, p[2], hw * 2, top - y0, 1.0, B.yaw);
  const R = rng(909), seed = () => Math.floor(R() * 1e6);
  for (let i = 0; i < 110; i++) {
    const an = (R() - 0.5) * 3.3, d = F.w - 0.25 + R() * 1.9, q = B.p(Math.cos(an) * d, 0, Math.sin(an) * d), r = 0.1 + R() ** 1.5 * 0.2, sd = seed();
    if (Math.abs(Math.sin(an) * d) < hw + 0.1 && Math.cos(an) * d > u - 0.1) continue;
    const y = W.at(q[0], q[2]);
    list.push({ x: q[0], y, z: q[2], r, big: false, draw: (k) => cobble(k, q[0], y, q[2], r, sd, F.level) });
  }
  const out: XZ = [-B.U[0], -B.U[2]];
  for (const [du, dv, len, up, tw] of [[0.4, -2.1, 1.3, 1.15, 0.2], [0.4, 2.1, 1.3, 1.1, -0.2], [0.1, -2.3, 1.4, 0.6, 0.5], [0.0, 2.4, 1.3, 0.55, -0.5], [-0.7, -3.1, 1.2, 0.5, 0.9], [-0.6, 3.2, 1.1, 0.45, -0.9], [1.6, -0.8, 1.6, 1.75, 0.1], [1.7, 0.9, 1.5, 1.7, -0.15]]) {
    const q = B.p(u + du, 0, dv), t = Math.max(F.level + up, W.at(q[0], q[2]) + 0.15);
    block(list, solid, q[0], t, q[2], [out[0] * Math.cos(tw) - out[1] * Math.sin(tw), out[0] * Math.sin(tw) + out[1] * Math.cos(tw)], len, 0.9, 1.0, seed(), F.level);
  }
  c.draw(p[0], p[2], (o) => {
    const k = o.big, bev = o.lod ? 0 : 0.02;
    k.paint('concrete', 0xffffff, 1.0, 0.45);
    B.box(k, u, u + 1.0, y0, top, -hw, -ow, bev); B.box(k, u, u + 1.0, y0, top, ow, hw, bev);
    B.box(k, u, u + 1.0, oh, top, -ow - 0.01, ow + 0.01, 0, true);
    B.box(k.paint('concrete', 0xffffff, 1.08, 0.3), u - 0.05, u + 1.05, top, top + 0.12, -hw - 0.05, hw + 0.05, bev, true);
    const N = [-B.U[0], 0, -B.U[2]];
    k.paint('concrete', 0xffffff, 0.3, 0.5);
    panel(k, [B.p(u + 0.9, y0, -ow), B.p(u + 0.9, y0, ow), B.p(u + 0.9, oh, ow), B.p(u + 0.9, oh, -ow)], N, 0xffffff, 0.12, 0.08);
    if (o.lod) return;
    for (const sg of [-1, 1]) panel(o.flat.paint('concrete', 0xd0d0c0, 0.6, 0.6), [B.p(u - 0.008, y0, sg * ow), B.p(u - 0.008, y0, sg * hw), B.p(u - 0.008, F.level + 0.45, sg * hw), B.p(u - 0.008, F.level + 0.45, sg * ow)], N, 0xc8c8b8, 0.5, 0.98);
    const f = o.mid.paint('steel', 0x7d8183, 1, 0.5);
    for (let v = -ow + 0.16; v < ow - 0.05; v += 0.2) post(f, B, u + 0.15, v, y0, oh, 0.025, 0.012);
    f.strut(B.p(u + 0.18, F.level + 0.5, -ow), B.p(u + 0.18, F.level + 0.5, ow), 0.04, 0.05);
  });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  free: [1],
  lining: false,
  banks: [{ mode: 'lowered', profile: (at) => ({ edge: 'natural', shift: 1 - at.half, run: 0.5 }) }],
  water: { depth: 0.24, speed: 0.25, channel: () => channel(true) },
  build(c) {
    if (c.mode !== 'lowered') return;
    c.run.ownEnd(0, { collide: false }); c.run.ownEnd(1, { collide: false });
    const W = swale(c, true), mid = c.run.centre(c.run.len / 2);
    c.draw(mid.x, mid.z, (o) => drawSwale(o, W));
    const solid: Solid = { pos: [], idx: [] }, list = stones(W, true, solid);
    outfall(c, W, list, solid);
    const b = c.bridge('osm:way/908093509');
    if (b) archBridge(c, W, b);
    drawStones(c, list, solid);
    const F = frame(HEAD), [hx, hz] = spot(F, 0, -OUTFALL - 0.5);
    plant(c, W, true, list, (x, z) => Math.hypot(x - hx, z - hz) < 2.6);
  },
};
