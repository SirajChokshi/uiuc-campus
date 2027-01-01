import { Frame, UP, apply, bake, fin, quadK, type Fin, Draft, ibeam, rect, sided, type Axis } from '../../infra/bridges/geo.ts';
import { quad, surface, type BankAt, type Copy, type Creek, type Kit, type Profile, type Run, type Sink, type V3, type XZ, type Bridge, type Segment } from '../kit/index.ts';
import { clamp, hash2, lerp, noise, smooth } from '../../util.ts';
import { footing } from '../seams-creek2.ts';
import { rimsOf, type Piling } from '../seams-creek2-rim.ts';


type P = number[];
type Plant = Parameters<Creek['copies']>[0][number];

const HALF = 2.7, CAP = 0.42, CAP_H = 0.16, DEPTH = 0.3;
const PITCH = 1.3, FOLD = 0.14, BANK = 0.9, RISE = 0.35;

const WALL = fin('tinted', 0xa8a090, 0.9, 0.75);
const COPING = fin('tinted', 0xb0a898, 0.92, 0.65);
const CAST = fin('tinted', 0xb8b3a8, 0.95, 0.6);
const PILE = fin('rust', 0xb8c4d0, 0.85, 0.5);
const WALE = fin('tinted', 0x8f8a78, 0.72, 0.8);
const GALV = fin('steel', 0x8e9292, 1.0, 0.35);
const VOID = fin('matte', 0x121210, 0.8, 0);
const GRAVEL = fin('ballast', 0xcfc3ae, 0.85, 0.3);
const SOIL = { layer: 'earth', ground: 'dirt', tint: 0xc8b8a0, k: 0.8 };
const PROUD = 0.26;

const wallProfile = (at: BankAt): Profile => {
  const h = Math.max(0.8, at.ground - at.level - RISE);
  return { edge: 'sheet', shift: HALF - at.half, lip: 0, shape: [[0, h, true], [0.2, h], [BANK, null]], top: { layer: 'earth', ground: 'dirt' } };
};

const tier = (o: Sink) => (o.lod ? 0 : o.near ? 2 : 1);
const fineAt = (o: Sink, p: P) => o.fine(p[0], p[2]);
const mix3 = (a: P, b: P, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const lift = (p: P, h: number): V3 => [p[0], p[1] + h, p[2]];

interface Path { len: number; at(u: number): { x: number; z: number; nx: number; nz: number; tx: number; tz: number } }

function pathOf(pts: XZ[], flip = 1): Path {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const dir = (i: number): XZ => { const a = pts[i], b = pts[i + 1], l = acc[i + 1] - acc[i] || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const tan = pts.map((_, i): XZ => {
    const a = dir(Math.max(0, i - 1)), b = dir(Math.min(pts.length - 2, i)), l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  });
  const len = acc[acc.length - 1];
  return {
    len,
    at(u) {
      let i = 0;
      while (i < pts.length - 2 && acc[i + 1] < u) i++;
      const t = (u - acc[i]) / (acc[i + 1] - acc[i] || 1), c = clamp(t, 0, 1);
      let tx = lerp(tan[i][0], tan[i + 1][0], c), tz = lerp(tan[i][1], tan[i + 1][1], c);
      const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      return { x: lerp(pts[i][0], pts[i + 1][0], t), z: lerp(pts[i][1], pts[i + 1][1], t), tx, tz, nx: -tz * flip, nz: tx * flip };
    },
  };
}

interface Face {
  path: Path; u0: number; u1: number;
  water(u: number): number;
  top(u: number): number;
  crest?(u: number): number;
  bank?(u: number): number;
  shade?(u: number): number;
  look?: Fin;
  seed: number;
  base?: number;
}
const onFace = (f: Face, u: number, y: number, w = 0): V3 => { const p = f.path.at(u); return [p.x + p.nx * w, y, p.z + p.nz * w]; };

function weather(f: Face, u: number, y: number, extra = 0): P {
  const L = f.water(u), T = f.top(u), h = y - L, d = T - y, g = u + (f.base ?? 0);
  let k = (f.shade?.(u) ?? 1) * (0.8 + 0.32 * noise(g / 3.1, y / 2.2, f.seed)) * (0.93 + 0.14 * hash2(Math.floor(g / 6), 1, f.seed));
  const reach = 0.6 + 0.8 * noise(g / 2.3, 0.5, f.seed + 1);
  const damp = 1 - smooth(0.05, reach, h), slime = 1 - smooth(0.05, 0.4 + 0.3 * noise(g / 0.9, 3, f.seed), h);
  const flood = 1 - smooth(1.1, 1.5 + 0.2 * noise(g / 5, 1, f.seed + 2), h);
  const under = 1 - smooth(0, 0.6, d);
  const run = smooth(0.55, 0.85, noise(g / 0.8, 7, f.seed + 4)) * (1 - smooth(0.3, 2.2, d)) + extra;
  k *= (1 - 0.36 * damp) * (1 - 0.12 * flood) * (1 - 0.35 * under) * (1 - 0.3 * Math.min(1, run));
  return [k * (1 - 0.5 * slime) * (1 + 0.03 * flood), k * (1 - 0.36 * slime), k * (1 - 0.58 * slime - 0.12 * damp - 0.12 * flood)];
}

function vert(k: Kit, p: P, n: P, u: number, v: number, m: P) {
  const c = k.c, i = k.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v) * 4;
  k.col[i] = Math.min(255, c[0] * m[0]); k.col[i + 1] = Math.min(255, c[1] * m[1]); k.col[i + 2] = Math.min(255, c[2] * m[2]);
  return i / 4;
}
function join(k: Kit, a: number, b: number, rows: number, n: P) {
  const q = (i: number) => [k.pos[i * 3], k.pos[i * 3 + 1], k.pos[i * 3 + 2]];
  const A = q(a), B = q(b), C = q(a + rows);
  const ux = B[0] - A[0], uz = B[2] - A[2], vy = C[1] - A[1];
  const flip = -uz * vy * n[0] + ux * vy * n[2] < 0;
  for (let j = 0; j < rows; j++) {
    const i = a + j, e = b + j;
    if (flip) k.idx.push(i, e + 1, e, i, i + 1, e + 1); else k.idx.push(i, e, e + 1, i, e + 1, i + 1);
  }
}

const PANEL = 6;
function castFace(o: Sink, f: Face, u0 = f.u0, u1 = f.u1) {
  const q = tier(o), k = apply(o.flat, f.look ?? WALL), base = f.base ?? 0;
  const cuts = [u0];
  if (q) for (let g = Math.ceil((u0 + base) / PANEL + 1e-3) * PANEL - base; g < u1 - 0.3; g += PANEL) if (g > u0 + 0.3) cuts.push(g);
  cuts.push(u1);
  const skin = (K: Kit, a: number, b: number, step: number, fr: number[], w: number) => {
    const n = Math.max(1, Math.ceil((b - a) / step));
    let prev = -1;
    for (let i = 0; i <= n; i++) {
      const u = lerp(a, b, i / n), L = f.water(u), T = f.top(u), H = Math.max(0.4, T - L), p = f.path.at(u), N = [p.nx, 0, p.nz];
      const ys = [L - DEPTH - 0.05, ...fr.map((t) => L + t * H)], i0 = K.n;
      for (const y of ys) vert(K, onFace(f, u, y, w), N, u + base, y, weather(f, u, y));
      if (prev >= 0) join(K, prev, i0, ys.length - 1, N);
      prev = i0;
    }
  };
  for (let c = 0; c + 1 < cuts.length; c++) {
    const gap = q ? 0.025 : 0, a = cuts[c] + (c ? gap : 0), b = cuts[c + 1] - (c + 2 < cuts.length ? gap : 0);
    skin(k, a, b, q ? 2.5 : 10, q ? [0, 0.2, 0.8, 1] : [0, 1], 0);
    if (q === 2) skin(apply(fineAt(o, onFace(f, (a + b) / 2, 0)), f.look ?? WALL), a, b, 0.6, [0, 0.1, 0.22, 0.38, 0.5, 0.68, 0.86, 1], 0.008);
    if (q && c + 2 < cuts.length) {
      const u = cuts[c + 1], L = f.water(u) - DEPTH, T = f.top(u), p = f.path.at(u), N = [p.nx, 0, p.nz];
      const A = onFace(f, u - gap, L, 0.008), B = onFace(f, u + gap, L, 0.008), A2 = onFace(f, u - gap, L, -0.04), B2 = onFace(f, u + gap, L, -0.04), h = T - L;
      quadK(k, [A2, B2, lift(B2, h), lift(A2, h)], N, [0.3, 0.3, 0.4, 0.4]);
      quadK(k, [A, A2, lift(A2, h), lift(A, h)], [p.tx, 0, p.tz], [0.5, 0.4, 0.6, 0.7]);
      quadK(k, [B, B2, lift(B2, h), lift(B, h)], [-p.tx, 0, -p.tz], [0.5, 0.4, 0.6, 0.7]);
      apply(k, f.look ?? WALL);
    }
  }
  if (q < 2) return;
  for (let g = Math.ceil((u0 + base) / 0.7) * 0.7; g - base < u1 - 0.3; g += 0.7) {
    const id = Math.round(g * 10), r = hash2(id, f.seed, 11), u = g - base + (hash2(id, f.seed, 15) - 0.5) * 0.6, ph = ((u + base) % PANEL + PANEL) % PANEL;
    if (u < u0 + 0.35 || u > u1 - 0.35 || ph < 0.35 || ph > PANEL - 0.35) continue;
    const L = f.water(u), T = f.top(u);
    if (T - L < 1.2) continue;
    if (r < 0.7) streak(o, f, u, T - 0.005, Math.min(T - L - 0.2, 0.6 + 1.8 * hash2(id, f.seed, 12)), 0.08 + 0.22 * hash2(id, f.seed, 13), 0.35 + 0.35 * hash2(id, f.seed, 16), hash2(id, f.seed, 14) < 0.2);
    if (Math.round(g / 0.7) % 9 === 0) {
      const y = L + 0.8, p = f.path.at(u), F = fineAt(o, [p.x, 0, p.z]);
      streak(o, f, u, y, 0.78, 0.16, 0.45);
      apply(F, COPING, 0.8).tube(onFace(f, u, y, -0.02), onFace(f, u, y, 0.03), 0.065, 8);
      disc(apply(F, VOID), onFace(f, u, y, 0.032), [p.nx, 0, p.nz], 0.05, 8);
    }
  }
  for (let c = 0; c + 1 < cuts.length; c++) {
    const a = cuts[c] + 0.03, b = cuts[c + 1] - 0.03, n = Math.max(1, Math.ceil((b - a) / 1.5));
    for (const h of [1.2, 2.4]) for (let i = 0; i < n; i++) {
      const ua = lerp(a, b, i / n), ub = lerp(a, b, (i + 1) / n), y = Math.floor((f.water(ua) + 0.5) * 2) / 2 + h - 0.3;
      if (Math.min(f.top(ua), f.top(ub)) - y < 0.25) continue;
      const p = f.path.at(ua), F = apply(fineAt(o, [p.x, 0, p.z]), f.look ?? WALL), N = [p.nx, 0, p.nz];
      const col = (u: number) => { const i0 = F.n; for (const [dy, m] of [[-0.03, 1], [0, 0.72], [0.03, 1]]) vert(F, onFace(f, u, y + dy, 0.012), N, u + base, y + dy, weather(f, u, y + dy).map((v) => v * m)); return i0; };
      join(F, col(ua), col(ub), 2, N);
      const um = (ua + ub) / 2, ym = y - 0.6;
      if (ym > f.water(um) + 0.3) disc(apply(F, f.look ?? WALL, weather(f, um, ym)[1] * 0.55), onFace(f, um, ym, 0.013), N, 0.022, 6);
    }
  }
}

function streak(o: Sink, f: Face, u: number, y0: number, len: number, w: number, dark: number, rust = false) {
  const base = f.base ?? 0, p = f.path.at(u), F = apply(fineAt(o, [p.x, 0, p.z]), f.look ?? WALL), N = [p.nx, 0, p.nz], rows = 4, i0 = F.n;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, y = y0 - t * len, ww = w * (1 - 0.55 * t), s = (1 - t * t) * dark;
    for (const e of [-1, 0, 1]) {
      const m = weather(f, u + e * ww, y), a = e ? 0 : s;
      vert(F, onFace(f, u + e * ww, y, 0.015), N, u + base + e * ww, y, rust ? [m[0] * (1 - 0.4 * a), m[1] * (1 - a), m[2] * (1 - 1.4 * a)] : m.map((v) => v * (1 - a)));
    }
  }
  const fl = p.tz * N[0] - p.tx * N[2] < 0;
  for (let j = 0; j < rows; j++) for (let e = 0; e < 2; e++) { const i = i0 + j * 3 + e; if (fl) F.idx.push(i, i + 4, i + 1, i, i + 3, i + 4); else F.idx.push(i, i + 1, i + 4, i, i + 4, i + 3); }
}

function disc(k: Kit, c: P, n: P, r: number, seg = 10) {
  const l = Math.hypot(n[0], n[2]) || 1, X = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [n[2] / l, 0, -n[0] / l];
  const Y = [n[1] * X[2] - n[2] * X[1], n[2] * X[0] - n[0] * X[2], n[0] * X[1] - n[1] * X[0]];
  const pts: P[] = [];
  for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r; pts.push([0, 1, 2].map((j) => c[j] + X[j] * ca + Y[j] * sa)); }
  k.poly(pts, n);
}

function sweepOn(k: Kit, f: Face, u0: number, u1: number, step: number, sec: (u: number) => number[][], y: (u: number) => number, caps = false, tone?: (u: number) => number) {
  const n = Math.max(1, Math.ceil((u1 - u0) / step)), first = sec(u0), E = first.length - 1;
  const around = [0];
  for (let i = 0; i < E; i++) around.push(around[i] + Math.hypot(first[i + 1][0] - first[i][0], first[i + 1][1] - first[i][1]));
  let prev = -1, prevW: P[] = [];
  const cap = (W: P[], d: P) => { for (let i = 1; i < W.length - 1; i++) k.tri(W[0], W[i], W[i + 1], d); };
  for (let j = 0; j <= n; j++) {
    const u = lerp(u0, u1, j / n), s = sec(u), p = f.path.at(u), Y = y(u), t = tone?.(u) ?? 1;
    const W = s.map((q) => [p.x + p.nx * q[0], Y + q[1], p.z + p.nz * q[0]]), i0 = k.n;
    for (let i = 0; i < E; i++) {
      const dw = s[i + 1][0] - s[i][0], dh = s[i + 1][1] - s[i][1], l = Math.hypot(dw, dh) || 1, N = [(p.nx * dh) / l, -dw / l, (p.nz * dh) / l];
      for (const e of [i, i + 1]) { const m = (s[e][2] ?? 1) * t; vert(k, W[e], N, u + (f.base ?? 0), around[e], [m, m, m]); }
    }
    if (prev >= 0) for (let i = 0; i < E; i++) {
      const a = prev + i * 2, b = i0 + i * 2, A = prevW[i], B = W[i], C = prevW[i + 1];
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      const d = (uy * vz - uz * vy) * k.nor[a * 3] + (uz * vx - ux * vz) * k.nor[a * 3 + 1] + (ux * vy - uy * vx) * k.nor[a * 3 + 2];
      if (d >= 0) k.idx.push(a, b, b + 1, a, b + 1, a + 1); else k.idx.push(a, b + 1, b, a, a + 1, b + 1);
    }
    if (caps && j === 0) cap(W, [-p.tx, 0, -p.tz]);
    if (caps && j === n) cap(W, [p.tx, 0, p.tz]);
    prev = i0; prevW = W;
  }
}

function coping(o: Sink, f: Face, u0: number, u1: number, depth = CAP, caps: [boolean, boolean] = [false, false]) {
  const q = tier(o), k = apply(o.mid, COPING), base = f.base ?? 0;
  const sec = q ? [[0, 0, 0.55], [0.05, 0, 0.7], [0.05, CAP_H - 0.03, 0.95], [0.02, CAP_H, 1.05], [-depth, CAP_H, 1.02], [-depth, -0.35, 0.7]] : [[0.03, 0, 0.8], [0.03, CAP_H, 1], [-depth, CAP_H, 1], [-depth, -0.3, 0.8]];
  if (q < 2) { sweepOn(k, f, u0, u1, q ? 3 : 10, () => sec, f.top, caps[0] || caps[1]); return; }
  const cuts = [u0];
  for (let g = Math.ceil((u0 + base) / 3) * 3 - base; g < u1 - 0.5; g += 3) if (g > u0 + 0.5) cuts.push(g);
  cuts.push(u1);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i] + (i ? 0.012 : 0), b = cuts[i + 1] - (i + 2 < cuts.length ? 0.012 : 0), t = 0.93 + 0.12 * hash2(Math.round((a + base) * 3), f.seed, 5);
    sweepOn(k, f, a, b, 1.6, () => sec, f.top, true, (u) => t * (0.85 + 0.25 * noise((u + base) / 1.3, 3, f.seed)));
    if (i + 2 < cuts.length) sweepOn(apply(fineAt(o, onFace(f, b, 0)), COPING), f, b, b + 0.024, 1, () => sec.map((s) => [s[0] - 0.02, s[1] - 0.015, 0.35]), f.top);
  }
}


const FOLDS = [[0, FOLD], [0.3, FOLD], [0.5, -FOLD], [0.8, -FOLD], [1, FOLD]];

function rustAt(f: Face, u: number, y: number, id: number, ao: number): P {
  const L = f.water(u), T = f.top(u), h = y - L, g = u + (f.base ?? 0), tone = hash2(id, f.seed, 3);
  const k = (f.shade?.(u) ?? 1) * ao * (0.62 + 0.6 * tone) * (0.85 + 0.3 * noise(g / 4, y / 1.5, f.seed));
  const wet = 1 - smooth(0.05, 0.5 + 0.4 * noise(g / 2, 1, f.seed + 1), h), silt = 1 - smooth(0.9, 1.6 + 0.3 * noise(g / 5, 2, f.seed), h);
  const grey = smooth(0.4, 0.9, hash2(id, f.seed, 4)), under = 0.8 + 0.2 * smooth(0, 0.5, T - y);
  const m = k * under * (1 - 0.45 * wet);
  return [m * (0.92 - 0.15 * grey - 0.1 * silt - 0.25 * wet), m * (1.08 + 0.12 * grey + 0.15 * silt), m * (1.2 + 0.35 * grey + 0.25 * silt + 0.1 * wet)];
}

function pileFace(o: Sink, f: Face, u0 = f.u0, u1 = f.u1) {
  const q = tier(o), k = apply(o.flat, PILE), base = f.base ?? 0, W0 = 0.6;
  const rows = (u: number) => {
    const L = f.water(u), T = Math.max(L + W0 + 0.3, f.top(u)), H = T - L - W0;
    return (q ? [0, 0.4, 1] : [0, 1]).map((t) => L + W0 - 0.05 + t * (H + 0.05));
  };
  if (!q) {
    const n = Math.max(1, Math.ceil((u1 - u0) / 10));
    let prev = -1;
    for (let i = 0; i <= n; i++) {
      const u = lerp(u0, u1, i / n), p = f.path.at(u), N = [p.nx, 0, p.nz], i0 = k.n;
      for (const y of rows(u)) vert(k, [p.x, y, p.z], N, u + base, y, rustAt(f, u, y, 0, 0.85));
      if (prev >= 0) join(k, prev, i0, 1, N);
      prev = i0;
    }
  } else {
    for (let id = Math.floor((u0 + base) / PITCH); id * PITCH - base < u1; id++) for (let e = 0; e < 4; e++) {
      const ga = (id + FOLDS[e][0]) * PITCH - base, gb = (id + FOLDS[e + 1][0]) * PITCH - base, a = Math.max(u0, ga), b = Math.min(u1, gb);
      if (b - a < 0.01) continue;
      const wa = lerp(FOLDS[e][1], FOLDS[e + 1][1], (a - ga) / (gb - ga)), wb = lerp(FOLDS[e][1], FOLDS[e + 1][1], (b - ga) / (gb - ga));
      const p = f.path.at((a + b) / 2), s = (FOLDS[e + 1][1] - FOLDS[e][1]) / (gb - ga), l = Math.hypot(1, s);
      const N = [(p.nx - p.tx * s) / l, 0, (p.nz - p.tz * s) / l], pile = id * 2 + (e > 1 ? 1 : 0);
      const col = (u: number, w: number) => {
        const i0 = k.n, ao = lerp(0.55, 1.12, (w + FOLD) / (2 * FOLD));
        for (const y of rows(u)) vert(k, onFace(f, u, y, w), N, u + base, y, rustAt(f, u, y, pile, ao));
        return i0;
      };
      join(k, col(a, wa), col(b, wb), rows(a).length - 1, N);
      if (q === 2 && (e === 0 || e === 2) && b - a > 0.3) {
        const ys = rows(a), y0 = ys[0], y1 = ys[ys.length - 1], F = fineAt(o, [p.x, 0, p.z]), w = wa + 0.009, id2 = id * 4 + e;
        const um = (ga + gb) / 2, ao = e ? 0.55 : 1.12;
        apply(F, PILE);
        const skin = (u: number) => { const i0 = F.n, ys2 = rows(u), lo = ys2[0], hi = ys2[ys2.length - 1]; for (const t of [0, 0.15, 0.35, 0.6, 0.82, 1]) { const y = lerp(lo, hi, t); vert(F, onFace(f, u, y, wa + 0.004), N, u + base, y, rustAt(f, u, y, pile, ao)); } return i0; };
        join(F, skin(a), skin(b), 5, N);
        apply(F, PILE, 0.4);
        quadK(F, [onFace(f, um - 0.025, y0, w), onFace(f, um + 0.025, y0, w), onFace(f, um + 0.025, y1, w), onFace(f, um - 0.025, y1, w)], N, [0.6, 0.6, 1, 1]);
        apply(F, PILE);
        for (let j = 0; j < 2; j++) {
          const r1 = hash2(id2, f.seed + j, 31), r2 = hash2(id2, f.seed + j, 32);
          if (r1 > 0.7) continue;
          const uc = lerp(a + 0.07, b - 0.07, j ? 0.6 + 0.4 * r2 : 0.4 * r2), hw = 0.03 + 0.04 * r1, len = (y1 - y0) * (0.35 + 0.6 * hash2(id2, j, 33)), fresh = r1 < 0.3;
          const i0 = F.n;
          for (let t = 0; t <= 3; t++) {
            const y = y1 - (len * t) / 3, m = rustAt(f, uc, y, pile, ao), s = 1 - t / 3;
            for (const d of [-1, 0, 1]) {
              const k = d ? 0 : s;
              vert(F, onFace(f, uc + d * hw * (1 - 0.15 * t), y, w + 0.003), N, uc + base + d * hw, y, fresh ? [m[0] * (1 + 0.9 * k), m[1] * (1 + 0.25 * k), m[2] * (1 - 0.3 * k)] : m.map((v) => v * (1 - 0.55 * k)));
            }
          }
          const fl = p.tz * N[0] - p.tx * N[2] < 0;
          for (let t = 0; t < 3; t++) for (let d = 0; d < 2; d++) { const i = i0 + t * 3 + d; if (fl) F.idx.push(i, i + 4, i + 1, i, i + 3, i + 4); else F.idx.push(i, i + 1, i + 4, i, i + 4, i + 3); }
        }
        if (e === 2 && id % 3 === 0 && y1 - y0 > 1.2) {
          const fr = frameOn(f, um), y = y1 - 0.6;
          fr.box(apply(F, PILE, 0.8), -0.12, 0.12, y - 0.12, y + 0.12, wa, wa + 0.03, 0, false);
          F.tube(onFace(f, um, y, wa + 0.03), onFace(f, um, y, wa + 0.08), 0.04, 6);
          disc(F, onFace(f, um, y, wa + 0.08), N, 0.04, 6);
        }
      }
    }
  }
  const w = apply(o.flat, WALE), w0 = w.n, step = q ? 4 : 10;
  const sec = q ? [[FOLD + 0.1, -DEPTH - 0.05, 0.4], [FOLD + 0.1, W0, 0.85], [-FOLD - 0.02, W0, 0.7]] : [[FOLD + 0.1, -DEPTH, 0.5], [FOLD + 0.1, W0, 0.8], [0, W0, 0.8]];
  sweepOn(w, f, u0, u1, step, () => sec, f.water, false, (u) => (f.shade?.(u) ?? 1) * (0.8 + 0.35 * noise((u + base) / 3, 5, f.seed)));
  for (const [u, d] of [[u0, -1], [u1, 1]]) {
    const p = f.path.at(u), L = f.water(u);
    quadK(w, [onFace(f, u, L - DEPTH, FOLD + 0.1), onFace(f, u, L - DEPTH, -FOLD), onFace(f, u, L + W0, -FOLD), onFace(f, u, L + W0, FOLD + 0.1)], [p.tx * d, 0, p.tz * d], [0.4, 0.4, 0.8, 0.8]);
  }
  const L0 = f.water(u0);
  bake(w, w0, (x, y, z) => { const g = 1 - smooth(0.05, 0.45, y - L0), n = 0.85 + 0.3 * noise(x / 1.3, z / 1.3 + y, 6); return [n * (1 - 0.3 * g), n * (1 - 0.15 * g), n * (1 - 0.4 * g)]; });
  if (q < 2) return;
  const n = Math.max(1, Math.ceil((u1 - u0) / 0.325)), rowsW = [[-DEPTH, 0.4], [0.12, 0.5], [0.32, 0.72], [W0, 0.9]];
  const colAt = (K: Kit, u: number) => {
    const g = u + base, p = f.path.at(u), N = [p.nx, 0, p.nz], L = f.water(u);
    const ph = (((g / PITCH) % 1) + 1) % 1, wash = (1 - smooth(0.08, 0.3, Math.abs(ph - 0.65))) * smooth(0.3, 0.7, hash2(Math.floor(g / PITCH), f.seed, 21));
    const tide = 0.2 + 0.3 * noise(g / 1.1, 2, f.seed + 7), v0 = (f.shade?.(u) ?? 1) * (0.72 + 0.45 * noise(g / 3, 5, f.seed));
    { const i0 = K.n;
      for (const [h, m] of rowsW) {
        const v = m * v0 * (0.7 + 0.55 * noise(g / 1.3, h, 6)), a = 1 - smooth(0.05, tide, h), r = wash * smooth(0.1, W0, h);
        vert(K, onFace(f, u, L + h, FOLD + 0.11), N, g, L + h, [v * (1 - 0.55 * a) * (1 - 0.15 * r), v * (1 - 0.35 * a) * (1 - 0.45 * r), v * (1 - 0.6 * a) * (1 - 0.6 * r)]);
      }
      return i0; }
  };
  let prev = -1, K: Kit | null = null;
  for (let i = 0; i < n; i++) {
    const a = lerp(u0, u1, i / n), b = lerp(u0, u1, (i + 1) / n), p = f.path.at(a), F = fineAt(o, [p.x, 0, p.z]);
    if (F !== K) { K = apply(F, WALE); prev = colAt(F, a); }
    const next = colAt(F, b);
    join(F, prev, next, rowsW.length - 1, [p.nx, 0, p.nz]);
    prev = next;
  }
  for (let g = Math.ceil((u0 + base) / 4.5) * 4.5; g - base < u1 - 0.2; g += 4.5) {
    const u = g - base, p = f.path.at(u), L = f.water(u), F = apply(fineAt(o, [p.x, 0, p.z]), WALE, 0.35), N = [p.nx, 0, p.nz];
    quadK(F, [onFace(f, u - 0.02, L - 0.1, FOLD + 0.116), onFace(f, u + 0.02, L - 0.1, FOLD + 0.116), onFace(f, u + 0.02, L + W0 - 0.04, FOLD + 0.116), onFace(f, u - 0.02, L + W0 - 0.04, FOLD + 0.116)], N, [1, 1, 1, 1]);
    quadK(F, [onFace(f, u - 0.02, L + W0 + 0.005, FOLD + 0.06), onFace(f, u + 0.02, L + W0 + 0.005, FOLD + 0.06), onFace(f, u + 0.02, L + W0 + 0.005, -FOLD), onFace(f, u - 0.02, L + W0 + 0.005, -FOLD)], UP, [1, 1, 1, 1]);
  }
}

const PILING: Piling = { fold: FOLD, least: 0.9, bank: BANK, steel: PILE };

function bed(o: Sink, f: Face, g: Face, u0: number, u1: number) {
  const k = apply(o.flat, fin('ballast', 0xb0a48c, 0.7, 0.3)), n = Math.max(1, Math.ceil((u1 - u0) / 6));
  for (let i = 0; i < n; i++) {
    const a = lerp(u0, u1, i / n), b = lerp(u0, u1, (i + 1) / n);
    quadK(k, [onFace(f, a, f.water(a) - DEPTH - 0.05, -0.1), onFace(f, b, f.water(b) - DEPTH - 0.05, -0.1), onFace(g, b, g.water(b) - DEPTH - 0.05, -0.1), onFace(g, a, g.water(a) - DEPTH - 0.05, -0.1)], UP, [1, 1, 1, 1]);
  }
}


function lineLen(l: P[]) { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][2] - l[i - 1][2]); return s; }
function resample(l: P[], gap: number): V3[] {
  const len = lineLen(l), n = Math.max(1, Math.round(len / gap)), out: V3[] = [l[0] as V3];
  let i = 0, acc = 0;
  for (let k = 1; k < n; k++) {
    const want = (len * k) / n;
    let d = Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][2] - l[i][2]);
    while (i < l.length - 2 && acc + d < want) { acc += d; i++; d = Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][2] - l[i][2]); }
    out.push(mix3(l[i], l[i + 1], (want - acc) / (d || 1)));
  }
  out.push(l[l.length - 1] as V3);
  return out;
}
function picket(k: Kit, p: P, y0: number, y1: number, t: number, X: P, sides = 4) {
  const Z = [-X[2], 0, X[0]], C = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => [p[0] + (X[0] * a + Z[0] * b) * t, 0, p[2] + (X[2] * a + Z[2] * b) * t]);
  for (let i = 0; i < sides; i++) {
    const a = C[i], b = C[(i + 1) % 4];
    k.faceTo([a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]], (a[0] + b[0]) / 2 - p[0], 0, (a[2] + b[2]) / 2 - p[2]);
  }
}
function pipes(o: Sink, line: P[], h = 1.1, look = GALV, last = true, feet = true, bars = 3) {
  if (line.length < 2 || lineLen(line) < 0.3) return;
  const q = tier(o), posts = resample(line, q ? 2.4 : 12), k = apply(o.mid, look), seg = q === 2 ? 6 : 3;
  for (const [y, r] of q ? [[h, 0.026], [h * 0.66, 0.022], [h * 0.33, 0.022]].slice(0, bars).map(([y, r], i) => [i && bars === 2 ? h * 0.5 : y, r]) : [[h, 0.03]]) {
    const path = posts.map((p) => lift(p, y));
    if (q) k.pipe(path, r, seg); else for (let i = 0; i + 1 < path.length; i++) k.strut(path[i], path[i + 1], 0.06, 0.06);
  }
  for (const p of last ? posts : posts.slice(0, -1)) {
    if (!q) { picket(k, p, p[1], p[1] + h, 0.03, [1, 0, 0], 2); continue; }
    k.tube(lift(p, feet ? -0.05 : -0.4), lift(p, h), 0.03, seg);
    if (q === 2) {
      const F = apply(fineAt(o, p), look, 0.95);
      if (feet) { F.tube(p, lift(p, 0.015), 0.085, 8); disc(F, lift(p, 0.015), UP, 0.085, 8); }
      F.tube(lift(p, h - 0.05), lift(p, h + 0.035), 0.04, 8); disc(F, lift(p, h + 0.035), UP, 0.04, 8);
    }
  }
}


function barShape(f: Face, u0: number, u1: number, w: number, seed: number) {
  const n = Math.ceil((u1 - u0) / 1.5), M = 4;
  const at = (i: number, j: number) => {
    const t = i / n, u = lerp(u0, u1, t), env = Math.sin(Math.PI * t) ** 0.8 * (0.8 + 0.4 * noise(u / 2.5, seed, 3)), s = j / M;
    const y = f.water(u) + lerp(0.2 * Math.min(1, env * 1.6), -DEPTH, s ** 1.7) - (1 - Math.min(1, env * 3)) * 0.3;
    return { p: onFace(f, u, y, -0.05 + s * w * Math.max(0.05, env)), s };
  };
  return { n, M, at };
}

function bar(c: Creek, f: Face, u0: number, u1: number, w: number, seed: number) {
  const { n, M, at } = barShape(f, u0, u1, w, seed), m = onFace(f, (u0 + u1) / 2, 0);
  footing(c, Array.from({ length: n + 1 }, (_, i) => Array.from({ length: M + 1 }, (_, j) => at(i, j).p)));
  c.draw(m[0], m[2], (o) => barMesh(o, f, u0, u1, w, seed));
}

function barMesh(o: Sink, f: Face, u0: number, u1: number, w: number, seed: number) {
  const q = tier(o);
  if (!q) return;
  const k = apply(o.flat, GRAVEL), { n, M, at } = barShape(f, u0, u1, w, seed);
  let prev = -1;
  for (let i = 0; i <= n; i++) {
    const i0 = k.n;
    for (let j = 0; j <= M; j++) { const { p, s } = at(i, j), m = lerp(1.05, 0.6, s) * (0.9 + 0.2 * noise(p[0], p[2], seed)); vert(k, p, UP, p[0], p[2], [m, m, m * 0.95]); }
    if (prev >= 0) for (let j = 0; j < M; j++) {
      const a = prev + j, b = i0 + j, P0 = at(i - 1, j).p, P1 = at(i, j).p, P2 = at(i - 1, j + 1).p;
      const up = (P1[2] - P0[2]) * (P2[0] - P0[0]) - (P1[0] - P0[0]) * (P2[2] - P0[2]);
      if (up > 0) k.idx.push(a, b, b + 1, a, b + 1, a + 1); else k.idx.push(a, b + 1, b, a, a + 1, b + 1);
    }
    prev = i0;
  }
  if (q === 2) for (let i = 0; i < (u1 - u0) * 1.2; i++) {
    const t = 0.15 + 0.7 * hash2(i, seed, 1), u = lerp(u0, u1, t), s = 0.15 + 0.5 * hash2(i, seed, 2), env = Math.sin(Math.PI * t) ** 0.8;
    cobble(apply(fineAt(o, onFace(f, u, 0)), fin('rockface', 0xc8c0b0, 0.6 + 0.4 * hash2(i, seed, 4))), onFace(f, u, f.water(u) + 0.1 - s * 0.3, 0.3 + s * w * env), 0.1 + 0.2 * hash2(i, seed, 3) ** 2, i + seed * 100);
  }
}
function cobble(k: Kit, p: P, r: number, seed: number) {
  const n = 5, a0 = seed * 1.7, el = 0.55 + 0.4 * hash2(seed, 1, 7), tilt = (hash2(seed, 2, 7) - 0.5) * 0.5, ca = Math.cos(a0), sa = Math.sin(a0);
  const ring = (y: number, s: number) => Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.5 * hash2(i, seed, 3)) / n) * 6.283, d = r * s * (0.75 + 0.5 * hash2(i, seed, 1)), x = Math.cos(a) * d * 1.3, z = Math.sin(a) * d * el;
    return [p[0] + x * ca - z * sa, p[1] + y * r + x * tilt, p[2] + x * sa + z * ca];
  });
  const A = ring(-0.5, 1), B = ring(0.22, 0.85);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; quadK(k, [A[i], A[j], B[j], B[i]], [(A[i][0] + A[j][0]) / 2 - p[0], r * 0.3, (A[i][2] + A[j][2]) / 2 - p[2]], [0.6, 0.6, 0.85, 0.85]); }
  for (let i = 1; i < n - 1; i++) k.tri(B[0], B[i], B[i + 1], UP);
}

function outfall(o: Sink, f: Face, u: number, y: number, r = 0.22) {
  const q = tier(o);
  if (!q) return;
  const p = f.path.at(u), N = [p.nx, 0, p.nz], seg = q === 2 ? 12 : 8, k = apply(o.mid, WALE, 1.1), O = FOLD + 0.1, I = FOLD + 0.01;
  const X = [N[2], 0, -N[0]], ring = (rad: number, w: number, i: number) => { const a = (i / seg) * 6.2832, c = onFace(f, u, y, w), s = Math.cos(a) * rad; return [c[0] + X[0] * s, y + Math.sin(a) * rad, c[2] + X[2] * s]; };
  for (let i = 0; i < seg; i++) {
    const a = ((i + 0.5) / seg) * 6.2832, R = [X[0] * Math.cos(a), Math.sin(a), X[2] * Math.cos(a)];
    quadK(k, [ring(r + 0.06, -FOLD, i), ring(r + 0.06, -FOLD, i + 1), ring(r + 0.06, O, i + 1), ring(r + 0.06, O, i)], R, [0.6, 0.6, 0.9, 0.9]);
    quadK(k, [ring(r, O, i), ring(r + 0.06, O, i), ring(r + 0.06, O, i + 1), ring(r, O, i + 1)], N, [0.9, 1, 1, 0.9]);
    quadK(k, [ring(r, O, i), ring(r, O, i + 1), ring(r, I, i + 1), ring(r, I, i)], R.map((v) => -v), [0.5, 0.5, 0.15, 0.15]);
  }
  disc(apply(o.mid, VOID), onFace(f, u, y, I + 0.002), N, r + 0.01, seg);
}

interface Stair { f: Face; u0: number; u1: number; len: number; d0: number; d1: number; y0: number; y1: number; foot: number; ax: XZ; bx: XZ;
  at(t: number, d: number, y: number): V3; y(t: number): number; crest(t: number): number }
function stairOf(c: Creek, f: Face, u0: number, dir = 1): Stair {
  const L = f.water(u0), y0 = L - 0.3, foot = 1.3, guess = (f.crest ?? f.top)(u0 + dir * 6) - y0, len = foot + guess / 0.6 + 0.6, u1 = u0 + dir * len;
  const a = f.path.at(u0), b = f.path.at(u1), l = Math.hypot(b.x - a.x, b.z - a.z), ax: XZ = [(b.x - a.x) / l, (b.z - a.z) / l];
  let bx: XZ = [-ax[1], ax[0]];
  if (bx[0] * a.nx + bx[1] * a.nz > 0) bx = [ax[1], -ax[0]];
  const at = (t: number, d: number, y: number): V3 => [a.x + ax[0] * t + bx[0] * d, y, a.z + ax[1] * t + bx[1] * d];
  let lo = 0, hi = 0;
  for (let i = 0; i <= 8; i++) { const p = f.path.at(lerp(u0, u1, i / 8)), d = (p.x - a.x) * bx[0] + (p.z - a.z) * bx[1]; lo = Math.min(lo, d); hi = Math.max(hi, d); }
  const d0 = lo - 0.05, d1 = hi + 1.5, e = at(len, (d0 + d1) / 2, 0), y1 = c.grade(e[0], e[2]);
  const y = (t: number) => lerp(y0, y1, clamp((t - foot) / (len - foot - 0.5), 0, 1));
  const crest = (t: number) => { const p = at(t, d1 + 0.3, 0); return Math.max(c.grade(p[0], p[2]), y(t) - 0.05) + 0.03; };
  return { f, u0, u1, len, d0, d1, y0, y1, foot, ax, bx, at, y, crest };
}
const nearStair = (s: Stair, u: number, pad: number) => u > Math.min(s.u0, s.u1) - pad && u < Math.max(s.u0, s.u1) + pad;
const inStair = (s: Stair, x: number, z: number) => { const o = s.at(0, 0, 0), t = (x - o[0]) * s.ax[0] + (z - o[2]) * s.ax[1], d = (x - o[0]) * s.bx[0] + (z - o[2]) * s.bx[1]; return t > -1 && t < s.len + 2 && d > -1 && d < s.d1 + 1.2; };
const around = (s: Stair, a: number, b: number, gap = false): [number, number][] => {
  const e = gap ? s.u0 + Math.sign(s.u1 - s.u0) * (s.foot + 0.1) : s.u1;
  return [[a, Math.min(s.u0, e)], [Math.max(s.u0, e), b]];
};

function sheet(o: Sink, len: number, at: (u: number, w: number, y: number) => V3, lo: (u: number) => number, hi: (u: number) => number, n: P, L: number, seed: number) {
  const k = apply(o.flat, PILE), folds = [[0, 0.1], [0.3, 0.1], [0.5, 0], [0.8, 0], [1, 0.1]];
  const bk = tier(o) ? -0.01 : 0.05;
  quadK(k, [at(0, bk, lo(0)), at(len, bk, lo(len)), at(len, bk, hi(len)), at(0, bk, hi(0))], n, [0.4, 0.4, 0.7, 0.7]);
  if (!tier(o)) return;
  for (let id = 0; id * PITCH < len; id++) for (let e = 0; e < 4; e++) {
    const g0 = (id + folds[e][0]) * PITCH, g1 = (id + folds[e + 1][0]) * PITCH, u1 = Math.min(len, g1);
    if (u1 - g0 < 0.01) continue;
    const w0 = folds[e][1], w1 = lerp(w0, folds[e + 1][1], (u1 - g0) / (g1 - g0)), A = at(g0, w0, 0), B = at(u1, w1, 0), l = Math.hypot(B[0] - A[0], B[2] - A[2]);
    let N = [(B[2] - A[2]) / l, 0, (A[0] - B[0]) / l];
    if (N[0] * n[0] + N[2] * n[2] < 0) N = [-N[0], 0, -N[2]];
    const tone = (0.6 + 0.45 * hash2(id * 2 + (e > 1 ? 1 : 0), seed, 9)) * (w0 + w1 > 0.1 ? 1 : 0.65), sh = (y: number) => tone * (0.5 + 0.45 * smooth(0.2, 1.8, y - L));
    const a0 = lo(g0), b0 = lo(u1), a1 = Math.max(hi(g0), a0 + 0.01), b1 = Math.max(hi(u1), b0 + 0.01);
    quadK(k, [at(g0, w0, a0), at(u1, w1, b0), at(u1, w1, b1), at(g0, w0, a1)], N, [sh(a0), sh(b0), sh(a1), sh(b1)]);
  }
}

function stairBuild(c: Creek, s: Stair, plants: Plant[]) {
  const { f, len, d0, d1, y0, y1, foot, ax, bx, at, y, crest } = s, L = f.water(s.u0), dir = Math.sign(s.u1 - s.u0), g = foot + 0.1, dI = 0.32;
  const ts = [0, foot, len - 0.5, len], pos: number[] = [], idx: number[] = [];
  ts.forEach((t, i) => { for (const d of [d0, d1]) { const p = at(t, d, y(t)); if (i === 3) p[1] = c.grade(p[0], p[2]); pos.push(...p); } if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i); });
  const xz = (t: number, d: number): XZ => { const p = at(t, d, 0); return [p[0], p[2]]; };
  c.reshape({ ring: [xz(0, d0), xz(len, d0), xz(len, d1), xz(0, d1)], pos, idx, finish: null, edge: null, trees: false, key: 'concrete' });
  const top = (t: number) => f.top(s.u0 + dir * t);
  const screen = (t: number) => Math.max(top(t) + 0.03, Math.min(y(t) + 0.06, y1 + 0.02));
  const wall: V3[] = [];
  for (let i = 0; i <= 6; i++) { const t = lerp(g, len - 1.2, i / 6); wall.push(at(t, 0.12, y0)); }
  c.wall(wall, top(g) - y0, 0.3, 'wall');
  const m = at(len / 2, d1, 0), c0 = crest(0), t0 = top(0);
  const endTop = (d: number) => lerp(t0, c0, smooth(0, BANK, d));
  c.draw(m[0], m[2], (o) => {
    const q = tier(o), inn = [-bx[0], 0, -bx[1]], out = [bx[0], 0, bx[1]], fwd = [ax[0], 0, ax[1]], back = [-ax[0], 0, -ax[1]];
    const lo = L - DEPTH - 0.05, n = q ? 6 : 1;
    sheet(o, len, (u, w, h) => at(u, d1 - 0.02 - w, h), (u) => y(u) - 0.3, crest, inn, L, 5);
    sheet(o, d1 - d0 + 0.3, (u, w, h) => at(0.02 + w, d0 - 0.3 + u, h), () => lo, (u) => endTop(d0 - 0.3 + u), fwd, L, 6);
    quadK(apply(o.flat, PILE), [at(-0.3, d0 - 0.3, lo), at(0.05, d0 - 0.3, lo), at(0.05, d0 - 0.3, t0), at(-0.3, d0 - 0.3, t0)], inn, [0.5, 0.5, 0.8, 0.8]);
    sheet(o, len - g, (u, w, h) => at(g + u, dI + w, h), (u) => Math.min(y(g + u), screen(g + u)) - 0.3, (u) => screen(g + u), out, L, 7);
    const soil = (Q: V3[]) => quad(surface(o, SOIL, m[0], m[2]), Q, UP, Q.map((v) => [v[0], v[2]]));
    const ground = (t: number, d: number) => { const p = at(t, d, 0); p[1] = c.grade(p[0], p[2]) - 0.04; return p; };
    for (let i = 0; i < n; i++) {
      const a = (len * i) / n, b = (len * (i + 1)) / n;
      soil([at(a, d1 - 0.13, crest(a)), at(b, d1 - 0.13, crest(b)), ground(b, d1 + 0.7), ground(a, d1 + 0.7)]);
    }
    for (const [a, b] of [[d0 - 0.1, BANK * 0.5], [BANK * 0.5, BANK], [BANK, d1]]) soil([at(0.13, a, endTop(a)), at(0.13, b, endTop(b)), a < 0.5 ? at(-0.5, b, endTop(b) - 0.03) : ground(-0.5, b), a < 0.5 ? at(-0.5, a, endTop(a) - 0.03) : ground(-0.5, a)]);
    soil([at(0.13, d1 - 0.13, c0), at(0.13, d1, c0), ground(0, d1 + 0.7), ground(-0.5, d1)]);
    const k = apply(o.flat, PILE, 0.8);
    for (let i = 0; i < n; i++) {
      const p = lerp(g, len, i / n), r = lerp(g, len, (i + 1) / n), sa = screen(p), sb = screen(r);
      quadK(k, [at(p, -0.12, sa), at(r, -0.12, sb), at(r, dI + 0.11, sb), at(p, dI + 0.11, sa)], UP, [0.9, 0.9, 0.9, 0.9]);
      quadK(k, [at(p, -0.12, Math.min(top(p), sa) - 0.12), at(r, -0.12, Math.min(top(r), sb) - 0.12), at(r, -0.12, sb), at(p, -0.12, sa)], inn, [0.7, 0.7, 0.85, 0.85]);
    }
    const s0 = screen(g), s1 = screen(len);
    quadK(k, [at(g, -0.26, lo), at(g + 0.3, -0.26, lo), at(g + 0.3, -0.26, s0), at(g, -0.26, s0)], inn, [0.5, 0.5, 0.9, 0.9]);
    quadK(k, [at(g, -0.26, lo), at(g, dI + 0.11, lo), at(g, dI + 0.11, s0), at(g, -0.26, s0)], back, [0.5, 0.5, 0.9, 0.9]);
    quadK(k, [at(len, -0.12, s1 - 0.7), at(len, dI + 0.11, s1 - 0.7), at(len, dI + 0.11, s1), at(len, -0.12, s1)], fwd, [0.7, 0.7, 0.9, 0.9]);
    quadK(k, [at(len, d0 - 0.1, y1 - 0.6), at(len, BANK + 0.3, y1 - 0.6), at(len, BANK + 0.3, y1), at(len, d0 - 0.1, y1)], back, [0.7, 0.7, 0.9, 0.9]);
    apply(k, WALE, 0.95);
    const from = k.n;
    quadK(k, [at(0, d0 - 0.3, lo + 0.02), at(foot, d0 - 0.3, lo + 0.02), at(foot, d1, lo + 0.02), at(0, d1, lo + 0.02)], UP, [0.6, 0.6, 0.6, 0.6]);
    const N = q ? Math.round((y1 - y0) / 0.22) : 1, run = len - foot - 0.5;
    for (let i = 0; i < N; i++) {
      const a = foot + (run * i) / N, b = i === N - 1 ? len : foot + (run * (i + 1)) / N, h = lerp(y0, y1, (i + 0.6) / N), hb = i ? lerp(y0, y1, (i - 0.4) / N) : lo, t = 0.85 + 0.25 * hash2(i, 3, 9), e = dI - 0.05;
      if (!q) { quadK(k, [at(a, e, y0), at(b, e, y1), at(b, d1, y1), at(a, d1, y0)], UP, [1, 1, 1, 1]); continue; }
      const E = (d: number) => (i === N - 1 ? ground(b + 0.1, d) : at(b, d, h));
      quadK(k, [at(a, e, h), E(e), E(d1), at(a, d1, h)], UP, [1.05 * t, 0.8 * t, 0.75 * t, 1.0 * t]);
      quadK(k, [at(a, e, hb), at(a, d1, hb), at(a, d1, h), at(a, e, h)], back, [0.6, 0.6, 0.8, 0.8]);
    }
    bake(k, from, (x, yy, z) => { const w = 1 - smooth(0, 1.3, yy - L), v = (0.85 + 0.25 * noise(x / 1.5, z / 1.5 + yy, 4)) * (1 - 0.4 * w); return [v * (1 - 0.25 * w), v, v * (0.95 - 0.25 * w)]; });
    const hr = [foot, len / 2 + foot / 2, len - 0.5].map((t) => at(t, d1 - 0.22, y(t) + 0.9)), H = apply(o.mid, GALV, 0.8);
    if (q) { H.pipe(hr, 0.024, q === 2 ? 6 : 3); for (const p of hr) H.tube(p, [p[0] + bx[0] * 0.22, p[1] - 0.08, p[2] + bx[1] * 0.22], 0.018, 4); }
  });
  let i = 0;
  const put = (t: number, d: number, sc: number) => {
    const p = at(t, d, 0), r = hash2(i++, 17, 3);
    if (!clearAt(c, p[0], p[2], 0.6)) return;
    plants.push({ kind: r < 0.6 ? 'viburnum' : 'privet', x: p[0], y: c.grade(p[0], p[2]) - 0.35, z: p[2], sx: sc, sy: sc * (1.1 + 0.3 * r), sz: sc });
  };
  for (let t = -0.5; t < len - 1.8; t += 1.25) put(t, d1 + 0.75 + 0.4 * hash2(i, 4, 4), 0.9 + 0.4 * hash2(i, 5, 4));
  put(-0.9, 0.9, 1.2); put(-1.3, 2.0, 1.1);
}

function frameOn(f: Face, u: number) {
  const p = f.path.at(u);
  return new Frame(p.x, p.z, p.nz, -p.nx);
}


const RAIL_IN = 0.4;

function runFace(r: Run, side: 0 | 1, seed: number, shade?: (u: number) => number, drop?: (u: number) => number): Face {
  const S = side ? 'right' : 'left';
  const path: Path = { len: r.len, at(u) {
    const c = clamp(u, 0, r.len), q = r.section(c), h = q.halves[side], g = side ? 1 : -1, o = h.o[2] * g, dx = q.st.nz, dz = -q.st.nx;
    return { x: q.st.x + q.st.nx * o + dx * (u - c), z: q.st.z + q.st.nz * o + dz * (u - c), nx: -q.st.nx * g, nz: -q.st.nz * g, tx: dx, tz: dz };
  } };
  const n = Math.ceil(r.len * 2), W: number[] = [], T: number[] = [], R: number[] = [], D: number[] = [];
  for (let i = 0; i <= n; i++) { const b = r.bank((r.len * i) / n, S); D.push(b.rim - b.shore); W.push(b.level); T.push(b.half.y[3]); R.push(b.half.y[8]); }
  const look = (A: number[], u: number) => { const x = clamp(u / r.len, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)); return lerp(A[i], A[i + 1], x - i); };
  return { path, u0: 0, u1: r.len, water: (u) => look(W, u), crest: (u) => look(R, u), bank: (u) => look(D, u), top: (u) => { const d = drop ? drop(u) : NaN; return Number.isNaN(d) ? look(T, u) : d; }, shade, seed, base: r.secs[0].st.s };
}
const lineOn = (f: Face, u0: number, u1: number, w: number, step = 2, up = CAP_H): V3[] => {
  const n = Math.max(1, Math.ceil(Math.abs(u1 - u0) / step));
  return Array.from({ length: n + 1 }, (_, i) => { const u = lerp(u0, u1, i / n); return onFace(f, u, f.top(u) + up, w); });
};
const rimLine = (f: Face, u0: number, u1: number): V3[] => lineOn(f, u0, u1, -RAIL_IN).map((p, i, l) => { const u = lerp(u0, u1, i / (l.length - 1)); p[1] = lerp(f.top(u), (f.crest ?? f.top)(u), 0.6); return p; });
function guard(c: Creek, line: V3[], h = 1.1, feet = false) {
  if (line.length < 2) return;
  c.wall(line, h, 0.12, 'railing');
  for (let i = 0; i < line.length - 1; i += 10) { const l = line.slice(i, i + 11), last = i + 11 >= line.length; c.draw(l[0][0], l[0][2], (o) => pipes(o, l, h, GALV, last, feet)); }
}

const shifted = (f: Face, w: number, top: (u: number) => number, shade = f.shade): Face => ({ ...f, top, shade, path: { len: f.path.len, at: (u) => { const p = f.path.at(u); return { ...p, x: p.x + p.nx * w, z: p.z + p.nz * w }; } } });

function closeEnd(o: Sink, f: Face, u: number, dir: number, top: number, w = PROUD) {
  const p = f.path.at(u), lo = f.water(u) - DEPTH - 0.05;
  quadK(apply(o.flat, WALL), [onFace(f, u, lo, w), onFace(f, u, lo, -0.4), onFace(f, u, top, -0.4), onFace(f, u, top, w)], [p.tx * dir, 0, p.tz * dir], [0.45, 0.4, 0.8, 0.9]);
}

function returnWall(o: Sink, c: Creek, f: Face, u0: number, u1: number) {
  const g = shifted(f, PROUD, (u) => (f.crest ?? f.top)(u) - 0.06), back = PROUD + BANK + 0.1;
  castFace(o, g, u0, u1);
  coping(o, g, u0, u1, back, [true, true]);
  const n = Math.max(1, Math.ceil((u1 - u0) / 1.5)), E = (u: number) => { const p = onFace(g, u, 0, -back - 0.8); p[1] = c.grade(p[0], p[2]) - 0.05; return p; };
  for (let i = 0; i < n; i++) {
    const a = lerp(u0, u1, i / n), b = lerp(u0, u1, (i + 1) / n), Q = [onFace(g, a, g.top(a) + CAP_H - 0.01, -back), onFace(g, b, g.top(b) + CAP_H - 0.01, -back), E(b), E(a)];
    quad(surface(o, { layer: 'turf', ground: 'grass' }, Q[0][0], Q[0][2]), Q, UP, Q.map((v) => [v[0], v[2]]));
  }
}

function channel(c: Creek, F: [Face, Face], from: number, to: number, open: [number, number][][], mown?: (side: number, u: number) => boolean | number, hard: [number, number][][] = [[], []], walls: [number, number][][] = [[[from, to]], [[from, to]]]) {
  const n = Math.max(1, Math.ceil((to - from) / 20)), rim = rimsOf(c, PILING);
  for (let i = 0; i < n; i++) {
    const a = lerp(from, to, i / n), b = lerp(from, to, (i + 1) / n), m = onFace(F[0], (a + b) / 2, 0);
    c.draw(m[0], m[2], (o) => {
      bed(o, F[0], F[1], a, b);
      for (const s of [0, 1]) {
        for (const [x0, x1] of walls[s]) if (Math.min(b, x1) - Math.max(a, x0) > 0.05) pileFace(o, F[s], Math.max(a, x0), Math.min(b, x1));
        for (const [x0, x1] of open[s]) {
          const u0 = Math.max(a, x0), u1 = Math.min(b, x1);
          if (u1 - u0 > 0.05) rim(o, F[s], u0, u1, mown && ((u) => mown(s, u)), [u0 === x0, u1 === x1]);
        }
        for (const [x0, x1] of hard[s]) if (x0 >= a && x0 < b) returnWall(o, c, F[s], x0, x1);
      }
    });
  }
}

function clearAt(c: Creek, x: number, z: number, r: number) {
  if (!c.owns(x, z) || c.onWay(x, z, r) || c.M.F.inBuilding(x, z, r)) return false;
  const zn = c.M.zones.at(x, z);
  return !(zn && /parking|pitch|plaza|track/.test(zn.a.kind));
}
const lipY = (c: Creek, f: Face, u: number, d: number) => {
  if (d < BANK) return lerp(f.top(u), (f.crest ?? f.top)(u), smooth(0, BANK, d));
  const p = onFace(f, u, 0, -d); return c.ground(p[0], p[2]);
};
function growth(c: Creek, f: Face, u0: number, u1: number, dens: (u: number) => number, out: Plant[], seed: number, low: (u: number) => boolean = () => false) {
  const step = 1 / clamp(c.scale, 0.5, 1.1);
  let i = 0;
  const R = (j: number) => hash2(i, seed, j);
  const put = (kind: Plant['kind'], u: number, d: number, sink: number, sx: number, sy: number, sz = sx, r = 0.5) => {
    const p = onFace(f, u, 0, -d), root = onFace(f, u, 0, -Math.max(d, 1.1));
    if (clearAt(c, root[0], root[2], r)) out.push({ kind, x: p[0], y: lipY(c, f, u, d) - sink, z: p[2], sx, sy, sz });
  };
  for (let u = u0; u < u1; u += (1.1 + 1.3 * R(40)) * step) {
    i++;
    const v = noise(u / 8, seed, 9), d = dens(u), pick = R(1), j = R(4), s = 0.75 + 0.55 * v + 0.3 * R(2);
    if (R(0) > d * (0.5 + 1.0 * v)) continue;
    if (low(u)) { put('cover', u, 1.5 + j * 0.8, -0.03, 0.8, 1.3, 0.8, 0.5); continue; }
    if (pick > 0.85) { put('fern', u, 0.35 + 0.3 * j, 0.08, 1.0 + 0.3 * R(2), 1.1 + 0.4 * R(6), undefined, 0.3); continue; }
    const kind = pick < 0.5 ? 'viburnum' : 'privet';
    put(kind, u, 0.45 + 0.3 * s + j * 0.8, 0.3 + j * 0.4, s, s * (1.0 + 0.5 * v + 0.7 * R(6)), s * (0.9 + 0.3 * R(7)), 0.6);
    if (j > 0.55) put(kind === 'privet' ? 'viburnum' : 'privet', u + 0.8, 0.2 + 0.2 * s, 0.5 + 0.3 * R(8), s * 0.65, s * 0.8, s * 0.7, 0.5);
  }
  for (let u = u0 + 1; u < u1 - 1; u += (2.0 + 1.8 * R(41)) * step) {
    i++;
    const d = dens(u), s = 0.9 + 0.6 * R(2), b = 1.7 + 2.4 * R(4);
    if (R(0) > d || low(u)) continue;
    if (R(1) < 0.55) put(R(1) < 0.28 ? 'viburnum' : 'privet', u, b, 0.15, s * 1.1, Math.min(2.3, s * (1.3 + 0.6 * R(6))), undefined, 1.0);
    else put('fern', u, b, 0.05, s, s * 1.2, undefined, 0.5);
  }
  for (let u = u0 + 1; u < u1 - 1; u += 1.9 * step) {
    i++;
    const v = noise(u / 8, seed + 7, 22), d = dens(u);
    if (d < 0.3 || low(u) || dens(u - 1.5) < 0.3 || dens(u + 1.5) < 0.3) continue;
    if (v < d * 0.8) put('cover', u, 1.3, -0.02, 1.1, 1.3, 1.1, 0.8);
    const H = f.top(u) - f.water(u);
    if (v < d * 0.75 && H > 1.6) {
      const q = f.path.at(u), h = onFace(f, u, f.top(u) + 0.12, FOLD + 0.02);
      out.push({ kind: R(1) < 0.5 ? 'ivy' : 'ivy_wide', x: h[0], y: h[1], z: h[2], yaw: Math.atan2(-q.nx, -q.nz), sx: 0.45 + 0.3 * R(2), sy: -Math.max(0.3, Math.min(H - 0.8, 0.7 + 1.3 * R(3)) / 3.4), sz: 1.2 });
    }
  }
}
function saplings(c: Creek, F: [Face, Face], list: [number, number, number][]) {
  for (const [w, x, h] of list) {
    const p = onFace(F[w], c.run.sAt('x', x), 0, h > 10 ? -3 : -2.4);
    if (c.free(p[0], p[2], 1.5)) c.tree(p[0], p[2], { species: h < 8 ? 'locust' : hash2(x, w, 3) < 0.5 ? 'elm' : 'maple', height: h });
  }
}
function driftwood(o: Sink, f: Face, u: number, seed: number) {
  if (tier(o) < 2) return;
  const k = apply(fineAt(o, onFace(f, u, 0)), fin('timber', 0x9a9088, 0.7, 0.6)), L = f.water(u);
  for (let i = 0; i < 4; i++) {
    const R = (j: number) => hash2(i, seed, j), a = u + R(1) * 2, len = 1.2 + 1.8 * R(2), r = i ? 0.03 + 0.04 * R(3) : 0.1;
    const A = onFace(f, a, L + 0.08 + 0.12 * R(5), 0.3 + R(4) * 0.2), B = onFace(f, a + len, L - 0.04 + 0.1 * R(7), 0.7 + R(6) * 1.1), M = lift(mix3(A, B, 0.5), 0.05);
    k.tube(A, M, r, 6, r * 0.8); k.tube(M, B, r * 0.8, 6, r * 0.45);
    if (r > 0.05) k.tube(M, onFace(f, a + len * 0.85, L + 0.2 + 0.2 * R(8), 0.4), r * 0.5, 5, r * 0.2);
  }
}
function ivy(f: Face, u: number, w: number, h: number, out: Plant[], i = 0) {
  const p = f.path.at(u), q = onFace(f, u, f.water(u) + 0.6, FOLD - 0.02);
  out.push({ kind: (['ivy', 'ivy_wide', 'ivy_tall'] as const)[i % 3], x: q[0], y: q[1], z: q[2], yaw: Math.atan2(-p.nx, -p.nz), sx: w / 3.2, sy: Math.min(h, f.top(u) - q[1] + 0.2) / 3.6, sz: 1.2 });
}
function barWeeds(f: Face, u0: number, u1: number, w: number, seed: number, out: Plant[]) {
  for (const c of [0.32, 0.64]) for (let i = 0; i < 4; i++) {
    const R = (j: number) => hash2(i + Math.round(c * 100), seed, j), u = lerp(u0, u1, c + (R(21) - 0.5) * 0.16), g = 0.5 + 0.4 * R(23);
    const p = onFace(f, u, f.water(u) + 0.02, 0.5 + 0.3 * w * R(22));
    out.push(i < 2 ? { kind: i ? 'viburnum' : 'privet', x: p[0], y: p[1] - 0.15, z: p[2], sx: 0.3 + 0.2 * R(25), sy: 0.4 + 0.2 * R(26), sz: 0.35 } : { kind: 'fern', x: p[0], y: p[1], z: p[2], sx: g, sy: g * (1.1 + 0.6 * R(24)), sz: g });
  }
}
function tendTrees(c: Creek, F: [Face, Face], keepOut: (x: number, z: number) => boolean = () => false) {
  const r = c.run;
  c.trees((t) => {
    if (keepOut(t.x, t.z)) { t.remove(); return; }
    const l = r.locate(t.x, t.z), f = F[l.o < 0 ? 0 : 1], p = f.path.at(l.s), d = -((t.x - p.x) * p.nx + (t.z - p.z) * p.nz);
    if (d > 1.8) return;
    for (const e of [2.2, 3.0, 3.8]) for (const s of [0, 2, -2, 4, -4]) {
      const u = clamp(l.s + s, 1.5, r.len - 1.5), q = onFace(f, u, 0, -e);
      if (!keepOut(q[0], q[2]) && !c.onWay(q[0], q[2], 1.2) && !c.M.F.inBuilding(q[0], q[2], 1.5)) { t.move(q[0], q[2]); return; }
    }
    t.remove();
  }, 6);
}

function across(a: XZ, b: XZ, into: XZ, water: number, top: (t: number) => number, seed: number): Face {
  let path = pathOf([a, b]);
  const m = path.at(0);
  if (m.nx * into[0] + m.nz * into[1] < 0) path = pathOf([a, b], -1);
  return { path, u0: 0, u1: path.len, water: () => water, top: (u) => top(clamp(u / path.len, 0, 1)), seed };
}
function endWall(c: Creek, F: [Face, Face], e: 0 | 1) {
  const r = c.run, u = e ? r.len : 0, d = r.centre(u), g = e ? -1 : 1, a = onFace(F[0], u, 0, -BANK), b = onFace(F[1], u, 0, -BANK);
  const f = across([a[0], a[2]], [b[0], b[2]], [d.dx * g, d.dz * g], r.water(u), (t) => lerp(F[0].crest!(u), F[1].crest!(u), t), 70 + e);
  r.ownEnd(e);
  const m = onFace(f, f.u1 / 2, 0);
  c.draw(m[0], m[2], (o) => { castFace(o, f); coping(o, f, 0, f.u1, 0.5, [true, true]); });
  guard(c, lineOn(f, 0.3, f.u1 - 0.3, -0.25), 1.1, true);
}


interface Span { b: Bridge; A: Axis; road: boolean; edge: [number, number]; deep: number;
  cut: [number, number][];
  meet(w: number, o: number, back?: number): number }

function spanOf(r: Run, b: Bridge): Span | null {
  if (!b.infra) return null;
  const A = b.infra.A, road = b.cls === 'drive', ext = road ? 0.42 : 0.24, edge: [number, number] = [b.half[0] + ext, b.half[1] + ext];
  const inside = (w: number, t: number, o: number, back: number) => { const [x, z] = A.xz(t, o), l = r.locate(x, z), h = r.section(l.s).halves[w]; return (w ? l.o : -l.o) - h.o[2] - back; };
  const meet = (w: number, o: number, back = 0) => {
    let a = -3, e = b.len + 3;
    const s0 = inside(w, a, o, back) > 0;
    for (let i = 0; i < 24; i++) { const m = (a + e) / 2; if (inside(w, m, o, back) > 0 === s0) a = m; else e = m; }
    return (a + e) / 2;
  };
  const cut = [0, 1].map((w): [number, number] => {
    const ss = [-edge[0], edge[1]].map((o) => r.locate(...A.xz(meet(w, o), o)).s);
    return [Math.min(...ss), Math.max(...ss)];
  });
  return { b, A, road, edge, deep: road ? 0.55 : 0.36, cut, meet };
}

const grime = (x: number, y: number, z: number, _nx: number, ny: number) => {
  const v = 0.82 + 0.28 * noise(x / 2.3 + z / 2.3, y / 1.2, 12), d = ny < -0.5 ? 0.75 : 1;
  return [v * d, v * d * 0.99, v * d * 0.96];
};
function drawSpan(o: Sink, c: Creek, S: Span, F: [Face, Face]) {
  const { b, A, road, edge, deep } = S, q = tier(o), D = new Draft(A, o.big), from = o.big.n;
  D.fine = q === 2; D.far = !q;
  const y = (t: number) => b.deck(t), lo = -edge[0], hi = edge[1], ss = A.stations(0, b.len, q ? 3 : 12);
  const L = F[0].water(b.s), kerb = b.kerb;
  const slab = road ? deep : 0.2;
  D.use(CAST).run(ss, rect(lo, hi, -slab, -0.03, q ? 0.03 : 0, 0.55, 0.95), y, true);
  for (const d of [-1, 1]) {
    const i = d > 0 ? 1 : 0;
    const wd = edge[i] - b.half[i] + 0.03, [r0, r1] = railRun(S, d);
    if (road) D.use(CAST, 1.03).run(ss, sided(d, b.half[i], rect(-0.01, wd, -0.2, kerb + 0.02, q ? 0.025 : 0, 0.75, 1.05)), y, true);
    else {
      const a = Math.max(0, r0 - 0.15), e = Math.min(b.len, r1 + 0.15);
      D.use(CAST, 1.03).run([a, (a + e) / 2, e], sided(d, b.half[i], rect(-0.01, wd, -0.22, 0.1, q ? 0.025 : 0, 0.7, 1.05)), y, true);
      for (const [m, n] of [[0, a], [e, b.len]]) if (n - m > 0.05) D.run([m, n], sided(d, b.half[i], rect(-0.01, wd, -0.22, 0.005, 0, 0.75, 1.05)), y, true);
    }
  }
  bake(o.big, from, grime);
  const t = [S.meet(0, 0), S.meet(1, 0)].sort((m, n) => m - n);
  if (!road) {
    for (const off of [-0.6, 0.6]) D.use(fin('painted', 0x4a4f4c, 1.1, 0.4)).run([t[0] - 0.5, t[1] + 0.5], ibeam(off, 0.16, -deep, -slab, 0.02, 0.016, true), y, false);
  }
  for (const w of [0, 1]) {
    const tc = S.meet(w, 0), g = tc < (t[0] + t[1]) / 2 ? -1 : 1, end = g < 0 ? 0 : b.len;
    const seat = y(tc) - deep, bot = L - DEPTH - 0.1, [c0, c1] = S.cut[w];
    const face = shifted(F[w], PROUD + 0.02, () => seat + 0.05, () => 0.6);
    castFace(o, face, c0 - 0.05, c1 + 0.05);
    closeEnd(o, F[w], c0 - 0.05, -1, seat + 0.05, PROUD + 0.02); closeEnd(o, F[w], c1 + 0.05, 1, seat + 0.05, PROUD + 0.02);
    const k = apply(o.big, WALL, 0.9), k0 = k.n;
    for (const [off, d] of [[lo, -1], [hi, 1]]) {
      const tm = S.meet(w, off, -(PROUD + 0.02)), a = A.P(tm, off, 0), e = A.P(end, off, 0), top = y(tc) - 0.15, topE = y(end) - 0.15;
      const mid = A.P(tm + g * 1.0, off, 0), gE = Math.min(c.grade(e[0], e[2]), topE) - 0.4, gM = Math.min(c.grade(mid[0], mid[2]), top) - 0.4;
      const M = D.out(tc, d);
      quadK(k, [[a[0], bot, a[2]], [mid[0], bot, mid[2]], [mid[0], top, mid[2]], [a[0], top, a[2]]], M, [0.45, 0.45, 0.9, 0.9]);
      quadK(k, [[mid[0], gM, mid[2]], [e[0], gE, e[2]], [e[0], topE, e[2]], [mid[0], top, mid[2]]], M, [0.7, 0.7, 0.95, 0.95]);
    }
    bake(k, k0, grime);
  }
  for (const d of [-1, 1]) {
    const [r0, r1] = railRun(S, d);
    if (road) parapet(o, S, d, r0, r1);
    else {
      const at = railOff(S, d), n = Math.ceil((r1 - r0) / 2);
      pipes(o, Array.from({ length: n + 1 }, (_, j) => A.P(lerp(r0, r1, j / n), at, y(lerp(r0, r1, j / n)) + 0.1)), 1.0);
    }
  }
}
const railOff = (S: Span, d: number) => d * (S.b.half[d > 0 ? 1 : 0] + (S.road ? 0.21 : 0.12));
function railRun(S: Span, d: number): [number, number] {
  const off = railOff(S, d), t = [S.meet(0, off, RAIL_IN), S.meet(1, off, RAIL_IN)].sort((m, n) => m - n), pad = S.road ? 1.2 : 0;
  const m = S.road ? 0.3 : 0.05;
  return [Math.max(m, t[0] - pad), Math.min(S.b.len - m, t[1] + pad)];
}
function parapet(o: Sink, S: Span, d: number, r0: number, r1: number) {
  const { b, A } = S, q = tier(o), D = new Draft(A, o.big), w = b.half[d > 0 ? 1 : 0], H = 0.42, from = o.big.n;
  D.fine = q === 2; D.far = !q;
  const y = (t: number) => b.deck(t) + b.kerb, ss = A.stations(r0 + 0.5, r1 - 0.5, q ? 2.5 : 12);
  const all = [r0 - 0.3, ...ss, r1 + 0.3], h = (t: number) => (t < r0 || t > r1 ? 0.04 : H);
  D.use(CAST).loft(all, (t) => sided(d, w, [[0.05, -0.05, 0.65], [0.37, -0.05, 0.7], [0.37, h(t), 1], [0.05, h(t), 1]]), y, { caps: !!q });
  D.use(CAST, 1.06).loft(all, (t) => sided(d, w, rect(0.03, 0.39, h(t), h(t) + 0.08, q ? 0.03 : 0, 0.85, 1.08)), y, { caps: !!q });
  bake(o.big, from, grime);
  const n = Math.ceil((r1 - r0) / 2.2);
  pipes(o, Array.from({ length: n + 1 }, (_, j) => { const t = lerp(r0 + 0.65, r1 - 0.65, j / n); return A.P(t, railOff(S, d), y(t) + H + 0.08); }), 0.5, GALV, true, true, 2);
  if (q < 2) return;
  for (const [face, dir] of [[0.05, -1], [0.37, 1]]) {
    const P = (t: number, h: number) => A.P(t, d * (w + face + dir * 0.02), y(t) + h), N = D.out(r0, d * dir);
    const k = apply(fineAt(o, P(r0, 0)), CAST);
    for (let i = 1; i < 3; i++) { const t = lerp(r0, r1, i / 3); quadK(k, [P(t - 0.015, 0), P(t + 0.015, 0), P(t + 0.015, H), P(t - 0.015, H)], N, [0.45, 0.45, 0.5, 0.5]); }
  }
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  free: [0, 1],
  lining: false,
  exits: false,
  guards: false,
  banks: [{ side: 'both', mode: 'lowered', profile: wallProfile }],
  water: {
    depth: DEPTH, speed: 0.25, rough: 0.12,
    covers: [
      { outline: [[795.6, -486.1], [797.6, -486.1], [797.7, -476.1], [795.7, -476.1]], under: -4.18, top: -3.82 },
      { outline: [[801.3, -488], [810.3, -488], [810.5, -479], [801.5, -479]], under: -4.38, top: -3.83 },
      { outline: [[813, -489.4], [815, -489.4], [815.1, -478.3], [813.1, -478.3]], under: -4.2, top: -3.8 },
    ],
  },
  build(c) {
    if (c.mode !== 'lowered') return;
    const r = c.run, spans = c.bridges.map((b) => spanOf(r, b)).filter((s): s is Span => !!s).sort((a, b) => a.b.s - b.b.s);
    const under = (w: number, u: number) => spans.find((S) => u > S.cut[w][0] && u < S.cut[w][1]);
    const F = [0, 1].map((w) => runFace(r, w as 0 | 1, 31 + w, (u) => {
      let d = 99;
      for (const S of spans) d = Math.min(d, Math.max(S.cut[w][0] - u, u - S.cut[w][1], 0));
      return lerp(0.55, 1, smooth(0, 1.8, d));
    }, (u) => { const S = under(w, u); return S ? S.b.deck(S.meet(w, 0)) - S.deep + 0.1 : NaN; })) as [Face, Face];

    const open = [0, 1].map((w) => {
      const out: [number, number][] = [];
      let u = 0;
      for (const S of spans) { out.push([u, S.cut[w][0] + 0.4]); u = S.cut[w][1] - 0.4; }
      out.push([u, r.len]);
      return out;
    });
    const plants: Plant[] = [];
    const stair = stairOf(c, F[1], r.sAt('x', 844), -1);
    stairBuild(c, stair, plants);
    open[1] = [...open[1].slice(0, -1), ...around(stair, ...open[1][open[1].length - 1])];
    const hard = open.map((l) => (spans.length > 1 ? l.slice(1, spans.length) : []));
    channel(c, F, 0, r.len, open.map((l) => (spans.length > 1 ? [l[0], ...l.slice(spans.length)] : l)), (_s, u) => (u > r.sAt('x', 789) && u < r.sAt('x', 820.5) ? 2 : 0), hard, spans.length ? [[[0, spans[0].cut[0][0] + 0.8], [spans[spans.length - 1].cut[0][1] - 0.8, r.len]], [[0, spans[0].cut[1][0] + 0.8], ...around(stair, spans[spans.length - 1].cut[1][1] - 0.8, r.len, true)]] : [[[0, r.len]], around(stair, 0, r.len, true)]);
    for (const w of [0, 1]) for (const [a, b] of hard[w]) {
      const l = lineOn(F[w], a, b, -0.3, 1.5).map((p, i, all) => { p[1] = F[w].crest!(lerp(a, b, i / (all.length - 1))) + 0.1; return p; });
      const pos: number[] = [], idx: number[] = [];
      l.forEach((p, i) => { const u = lerp(a, b, i / (l.length - 1)); pos.push(...onFace(F[w], u, p[1], PROUD), ...onFace(F[w], u, p[1], -BANK - 0.1)); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i); });
      c.mesh(pos, idx);
    }
    for (let i = 0; i + 1 < spans.length; i++) for (const w of [0, 1]) c.clearGrass(r.band(w ? 'right' : 'left', 0, 2.2, spans[i].cut[w][1] - 0.2, spans[i + 1].cut[w][0] + 0.2, 1));

    for (const S of spans) {
      S.b.claim({ guards: false });
      for (const d of [-1, 1]) {
        const [r0, r1] = railRun(S, d), off = railOff(S, d);
        c.wall([0, 0.5, 1].map((t) => S.A.P(lerp(r0, r1, t), off, S.b.deck(lerp(r0, r1, t)) + S.b.kerb) as V3), S.road ? 1.0 : 1.1, S.road ? 0.36 : 0.12, 'railing');
      }
      const [x, z] = S.A.xz(S.b.len / 2);
      c.draw(x, z, (o) => drawSpan(o, c, S, F));
    }

    const tie = (S: Span, w: number, down: boolean): V3 => {
      const d = [-1, 1].find((e) => (r.locate(...S.A.xz(S.b.len / 2, e)).s > S.b.s) === down) ?? 1;
      const [r0, r1] = railRun(S, d), t = Math.abs(S.meet(w, d) - r0) < Math.abs(S.meet(w, d) - r1) ? r0 : r1;
      if (!S.road) return S.A.P(t, railOff(S, d), S.b.deck(t) + 0.1) as V3;
      const tt = clamp(S.meet(w, d, RAIL_IN), r0 + 0.2, r1 - 0.2);
      return S.A.P(tt, d * (S.b.half[d > 0 ? 1 : 0] + 0.38), S.b.deck(tt) + S.b.kerb - 0.1) as V3;
    };
    const between = (f: Face, a: V3 | null, b: V3 | null, u0: number, u1: number): V3[] => {
      const s0 = a ? r.locate(a[0], a[2]).s : u0, s1 = b ? r.locate(b[0], b[2]).s : u1, l = rimLine(f, s0, s1);
      if (a && b) l.forEach((p, i) => { p[1] = f.crest!(lerp(s0, s1, i / (l.length - 1))) + 0.1; });
      if (a) l[0] = a;
      if (b) l[l.length - 1] = b;
      return l;
    };

    for (const w of [0, 1]) {
      const f = F[w];
      for (let i = 0; i + 1 < spans.length; i++) guard(c, between(f, tie(spans[i], w, true), tie(spans[i + 1], w, false), 0, 0), 1.0, true);
      if (spans.length) {
        const a = tie(spans[0], w, false), b = tie(spans[spans.length - 1], w, true);
        guard(c, between(f, null, a, r.sAt('x', 790), 0), 1.0);
        guard(c, between(f, b, null, 0, r.sAt('x', 819.5)), 1.0);
      }
    }

    for (const e of [0, 1] as const) if (r.ends[e].closed) endWall(c, F, e);

    const bars: [number, number, number, number, number][] = [[0, 43, 60, 2.3, 3], [1, 70, 88, 2.3, 4], [0, 86, 100, 2.0, 5]];
    for (const [w, a, b, wd, sd] of bars) {
      bar(c, F[w], a, b, wd, sd);
      barWeeds(F[w], a, b, wd, sd, plants);
    }
    const op = onFace(F[0], 9, 0);
    c.draw(op[0], op[2], (o) => outfall(o, F[0], 11, F[0].water(11) + 0.95, 0.2));

    const near = (u: number) => spans.some((S) => Math.abs(u - S.b.s) < 3), railed = (u: number) => u > r.sAt('x', 789) && u < r.sAt('x', 820.5);
    growth(c, F[0], 1, r.len - 1, (u) => (near(u) ? 0 : railed(u) ? 0.6 : u < 16 ? 0.7 : 1), plants, 41, railed);
    growth(c, F[1], 1, r.len - 1, (u) => (near(u) || nearStair(stair, u, 1.2) ? 0 : railed(u) ? 0.6 : 1), plants, 42, (u) => railed(u) || (u > 8 && u < 16));
    for (const w of [0, 1]) for (const [x, d] of [[787, -1], [820, 1]]) for (const [ds, b, sc] of [[1.0, 0.9, 0.9], [2.6, 0.8, 1.1], [1.8, 2.2, 1.0]]) {
      const u = r.sAt('x', x) + d * ds, p = onFace(F[w], u, 0, -b), root = onFace(F[w], u, 0, -b - 0.4);
      if (clearAt(c, root[0], root[2], 0.6)) plants.push({ kind: ds > 2 ? 'privet' : 'viburnum', x: p[0], y: lipY(c, F[w], u, b) - 0.4, z: p[2], sx: sc, sy: sc * 1.2, sz: sc });
    }
    [[0, 49, 3.4, 2.6], [0, 52, 2.6, 2.0], [1, 76, 3.6, 2.8], [1, 79.5, 3, 2.4], [0, 93, 3, 2.8], [1, 45, 3, 2.3], [0, 70, 3.2, 2.8], [1, 90, 3.4, 2.6], [0, 84, 3, 2.4]].forEach(([w, u, wd, h], i) => ivy(F[w], u, wd, h, plants, i));
    c.copies(plants);
    saplings(c, F, [[1, 832, 9], [1, 860, 12], [0, 866, 14], [0, 846, 10], [0, 828, 6], [1, 874, 6]]);
    for (const [w, u] of [[0, 50], [1, 80]]) { const m = onFace(F[w], u, 0); c.draw(m[0], m[2], (o) => driftwood(o, F[w], u, u)); }
    tendTrees(c, F, (x, z) => inStair(stair, x, z) || spans.some((S) => { const [t, off] = S.A.so(x, z); return t > -2 && t < S.b.len + 2 && Math.abs(off) < S.edge[1] + 1.2; }) || (x > 795 && x < 816 && Math.abs(r.locate(x, z).o) < 5));
  },
};
