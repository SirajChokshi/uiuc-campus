import type { SteeringWheel } from '../../characters/api.ts';
import { RIG, SECTION } from '../mesh.ts';
import type { Model, Part } from '../model.ts';
import { disc, fitRim, refine, spread } from './drive-rim.ts';
import type { Layout } from './layout.ts';

type P3 = readonly [number, number, number];

export interface SeenWheel {
  wheel: SteeringWheel;
  kind: 'own' | 'fixed' | 'added' | 'unsure' | 'broken';
  column: number;
  shown: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Near { own: Float32Array; rest: Float32Array }

function gather(parts: readonly Part[], c: P3, e: P3): Near {
  const own: number[] = [], rest: number[] = [];
  const x0 = Math.min(c[0], e[0]) - 0.45, x1 = Math.max(c[0], e[0]) + 0.45, y0 = c[1] - 0.45, y1 = Math.max(c[1] + 0.45, e[1] + 0.15), z0 = c[2] - 0.7, z1 = Math.max(c[2] + 0.4, e[2] + 0.2);
  for (const q of parts) {
    if (q.glass) continue;
    const a = q.geo.attributes.position as { array: ArrayLike<number>; data?: { stride: number } } | undefined, I = q.geo.index?.array;
    if (!a || !I) continue;
    const b = a.array, st = a.data?.stride ?? 3;
    for (let i = 0; i < I.length; i += 3) {
      const A = I[i] * st, B = I[i + 1] * st, C = I[i + 2] * st;
      const code = st === 19 ? Math.round(b[A + 18]) % SECTION : 0;
      if (code === RIG.helm) { own.push(b[A], b[A + 1], b[A + 2], b[B], b[B + 1], b[B + 2], b[C], b[C + 1], b[C + 2]); continue; }
      const az = b[A + 2], bz = b[B + 2], cz = b[C + 2];
      if ((az < z0 && bz < z0 && cz < z0) || (az > z1 && bz > z1 && cz > z1)) continue;
      const ax = b[A], bx = b[B], cx = b[C];
      if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1)) continue;
      const ay = b[A + 1], by = b[B + 1], cy = b[C + 1];
      if ((ay < y0 && by < y0 && cy < y0) || (ay > y1 && by > y1 && cy > y1)) continue;
      if (code === RIG.roll || code === RIG.steerRoll) continue;
      rest.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    }
  }
  return { own: Float32Array.from(own), rest: Float32Array.from(rest) };
}

function cast(T: Float32Array, ox: number, oy: number, oz: number, x: number, y: number, z: number, far = Infinity) {
  let best = far;
  for (let o = 0; o < T.length; o += 9) {
    const ax = T[o] - ox, ay = T[o + 1] - oy, az = T[o + 2] - oz;
    const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
    const px = y * vz - z * vy, py = z * vx - x * vz, pz = x * vy - y * vx, det = ux * px + uy * py + uz * pz;
    if (det > -1e-12 && det < 1e-12) continue;
    const inv = 1 / det, u = -(ax * px + ay * py + az * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = uy * az - uz * ay, qy = uz * ax - ux * az, qz = ux * ay - uy * ax, v = (x * qx + y * qy + z * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const s = (vx * qx + vy * qy + vz * qz) * inv;
    if (s > 0.01 && s < best) best = s;
  }
  return best;
}

const tilt = (axis: P3) => { const l = Math.hypot(axis[1], axis[2]) || 1; return [axis[1] / l, axis[2] / l] as const; };

export function rimAt(w: SteeringWheel, a: number, k = 1): [number, number, number] {
  const [U, W] = disc(w.axis), u = Math.sin(a) * w.r * k, v = Math.cos(a) * w.r * k;
  return [w.at[0] + U[0] * u + W[0] * v, w.at[1] + U[1] * u + W[1] * v, w.at[2] + U[2] * u + W[2] * v];
}

export function shownFrom(T: Float32Array, w: SteeringWheel, e: P3) {
  let n = 0;
  for (let i = -4; i <= 4; i++) {
    const p = rimAt(w, i * 0.36), x = p[0] - e[0], y = p[1] - e[1], z = p[2] - e[2], d = Math.hypot(x, y, z);
    if (cast(T, e[0], e[1], e[2], x / d, y / d, z / d, d - 0.04) >= d - 0.04) n++;
  }
  return n / 9;
}

function cloud(T: Float32Array, w: SteeringWheel, reach: number, deep: number) {
  const [ay, az] = tilt(w.axis), out: number[] = [], seen = new Set<number>();
  const put = (x: number, y: number, z: number) => {
    const u = x - w.at[0], dy = y - w.at[1], dz = z - w.at[2], v = dy * az - dz * ay, d = dy * ay + dz * az;
    if (Math.abs(u) > reach || Math.abs(v) > reach || Math.abs(d) > deep) return;
    const key = (Math.round(u * 150) + 200) * 160000 + (Math.round(v * 150) + 200) * 400 + Math.round(d * 100) + 200;
    if (seen.has(key)) return;
    seen.add(key); out.push(u, v, d);
  };
  for (let o = 0; o < T.length; o += 9) {
    const l = Math.max(Math.hypot(T[o + 3] - T[o], T[o + 4] - T[o + 1], T[o + 5] - T[o + 2]), Math.hypot(T[o + 6] - T[o], T[o + 7] - T[o + 1], T[o + 8] - T[o + 2]), Math.hypot(T[o + 6] - T[o + 3], T[o + 7] - T[o + 4], T[o + 8] - T[o + 5]));
    const n = clamp(Math.ceil(l / 0.012), 1, 40);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const s = i / n, t = j / n;
      put(T[o] + (T[o + 3] - T[o]) * s + (T[o + 6] - T[o]) * t, T[o + 1] + (T[o + 4] - T[o + 1]) * s + (T[o + 7] - T[o + 1]) * t, T[o + 2] + (T[o + 5] - T[o + 2]) * s + (T[o + 8] - T[o + 2]) * t);
    }
  }
  return Float32Array.from(out);
}

const SECT = 24, G = 0.01, HALF = 0.4, GN = 80;
const bits = (m: number) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
const bands = new Map<number, Int32Array>();
function bandOf(r: number, lo: number, hi: number) {
  const key = Math.round(r * 1000) * 1000 + Math.round(lo * 1000) + 500;
  let b = bands.get(key);
  if (b) return b;
  const out: number[] = [], n = Math.ceil((r + hi) / G);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const e = Math.hypot(i, j) * G - r;
    if (e >= lo && e <= hi) out.push(i, j, 1 << (Math.floor((Math.atan2(i, j) / (Math.PI * 2) + 1) * SECT) % SECT));
  }
  bands.set(key, (b = Int32Array.from(out)));
  return b;
}
const hits = (occ: Uint8Array, b: Int32Array, cu: number, cv: number) => {
  let m = 0;
  for (let k = 0; k < b.length; k += 3) {
    const i = cu + b[k], j = cv + b[k + 1];
    if (i >= 0 && j >= 0 && i < GN && j < GN && occ[j * GN + i]) m |= b[k + 2];
  }
  return bits(m) / SECT;
};

function cover(C: Float32Array, cu: number, cv: number, r: number, cd: number, band: number) {
  let on = 0, off = 0, sum = 0, dep = 0, n = 0;
  for (let i = 0; i < C.length; i += 3) {
    if (Math.abs(C[i + 2] - cd) > band) continue;
    const u = C[i] - cu, v = C[i + 1] - cv, d = Math.sqrt(u * u + v * v), e = d - r;
    if (e < -0.022 || e > 0.08) continue;
    const bit = 1 << (Math.floor((Math.atan2(u, v) / (Math.PI * 2) + 1) * SECT) % SECT);
    if (e <= 0.022) { on |= bit; sum += d; dep += C[i + 2]; n++; } else if (e > 0.045) off |= bit;
  }
  return { on: bits(on) / SECT, off: bits(off) / SECT, r: n ? sum / n : r, d: n ? dep / n : cd };
}

interface Ring { u: number; v: number; r: number; d: number; on: number; off: number }

function ring(C: Float32Array, r0: number, span: number, depths: number[], band: number): Ring | null {
  if (C.length < 60) return null;
  let best: Ring | null = null, top = -Infinity;
  const occ = new Uint8Array(GN * GN), cell = (x: number) => Math.round((x + HALF) / G), mid = cell(0), steps = Math.round(span / G);
  for (const d of depths) {
    occ.fill(0);
    let any = 0;
    for (let i = 0; i < C.length; i += 3) {
      if (Math.abs(C[i + 2] - d) > band) continue;
      const a = cell(C[i]), b = cell(C[i + 1]);
      if (a >= 0 && b >= 0 && a < GN && b < GN) { occ[b * GN + a] = 1; any++; }
    }
    if (any < 20) continue;
    for (let k = 12; k <= 26; k++) {
      const r = k / 100, inner = bandOf(r, -0.02, 0.02), outer = bandOf(r, 0.05, 0.08);
      for (let i = -steps; i <= steps; i += 2) for (let j = -steps; j <= steps; j += 2) {
        const on = hits(occ, inner, mid + i, mid + j);
        if (on < 0.5 || on < top) continue;
        const off = hits(occ, outer, mid + i, mid + j), s = on - off * 0.8 - Math.hypot(i, j) * G * 0.8 - Math.abs(r - r0) * 0.5;
        if (s > top) { top = s; best = { u: i * G, v: j * G, r, d, on, off }; }
      }
    }
  }
  if (!best) return null;
  return settle(C, best.u, best.v, best.r, best.d, band);
}

function settle(C: Float32Array, u: number, v: number, r: number, d: number, band: number): Ring {
  const far = new Float32Array(SECT);
  for (let it = 0; it < 5; it++) {
    far.fill(0);
    for (let i = 0; i < C.length; i += 3) {
      if (Math.abs(C[i + 2] - d) > band) continue;
      const du = C[i] - u, dv = C[i + 1] - v, l = Math.hypot(du, dv);
      if (Math.abs(l - r) > 0.05) continue;
      const k = Math.floor((Math.atan2(du, dv) / (Math.PI * 2) + 1) * SECT) % SECT;
      if (l > far[k]) far[k] = l;
    }
    const got = [...far].filter((l) => l > 0).sort((a, b) => a - b);
    if (got.length < 12) break;
    const med = got[got.length >> 1];
    let su = 0, sv = 0, n = 0;
    for (let k = 0; k < SECT; k++) {
      const e = far[k] - med;
      if (!far[k] || Math.abs(e) > 0.03) continue;
      const a = ((k + 0.5) / SECT) * Math.PI * 2;
      su += Math.sin(a) * e; sv += Math.cos(a) * e; n++;
    }
    u += (su / n) * 1.6; v += (sv / n) * 1.6; r = med;
  }
  const c = cover(C, u, v, r - 0.016, d, band);
  return { u, v, r: r - 0.016, d: c.d, on: c.on, off: c.off };
}

function moved(w: SteeringWheel, g: Ring): SteeringWheel {
  const [ay, az] = tilt(w.axis);
  return { at: [w.at[0] + g.u, w.at[1] + g.v * az + g.d * ay, w.at[2] - g.v * ay + g.d * az], axis: [0, ay, az], r: g.r };
}

function holdable(w: SteeringWheel, e: P3) {
  const lean = Math.atan2(w.axis[1], w.axis[2]), reach = e[2] - w.at[2], drop = e[1] - w.at[1];
  return w.r > 0.1 && w.r < 0.32 && lean > -0.1 && lean < 1.3 && Math.abs(w.axis[0]) < 0.25 && reach > 0.2 && reach < 1 && drop > 0.05 && drop < 0.8 && Math.abs(w.at[0] - e[0]) < 0.25;
}

function fixedWheel(T: Float32Array, w: SteeringWheel): { wheel: SteeringWheel; on: number } | null {
  const C = cloud(T, w, 0.36, 0.14);
  const g = ring(C, w.r, 0.08, [-0.08, -0.04, 0, 0.04, 0.08], 0.04);
  return g && g.on >= 0.6 && g.off < 0.35 && Math.abs(g.u) < 0.04 && g.r > 0.13 ? { wheel: moved(w, g), on: g.on } : null;
}

function place(T: Float32Array, w: SteeringWheel, e: P3): SeenWheel | null {
  const [ay, az] = tilt(w.axis), r = clamp(w.r, 0.16, 0.24);
  let best: SeenWheel | null = null, top = -Infinity;
  for (const back of [0, 0.05, 0.1, 0.15, 0.2]) for (const up of [0, 0.04, 0.08, 0.12, 0.16, -0.04]) {
    const at: P3 = [w.at[0], w.at[1] + up + back * ay * 0.5, w.at[2] + back * az];
    const reach = e[2] - at[2];
    if (reach < 0.3 || reach > 0.85) continue;
    const f: SteeringWheel = { at, axis: [0, ay, az], r };
    const p = rimAt(f, 0), el = Math.atan2(p[1] - e[1], e[2] - p[2]);
    if (el > -0.12 || el < -0.62) continue;
    const shown = shownFrom(T, f, e);
    let buried = 0;
    for (let i = 0; i < 8; i++) { const q = rimAt(f, i * 0.785); if (cast(T, q[0], q[1], q[2], 0, ay, az, 0.12) < 0.12) buried++; }
    const s = shown * 3 - buried * 0.25 - back * 2 - Math.abs(up) * 2 - Math.max(0, -0.32 - el) * 6 - Math.max(0, el + 0.2) * 4;
    if (s > top) { top = s; best = { wheel: f, kind: 'added', column: 0.3, shown }; }
    if (shown === 1 && !buried && !back && el > -0.33 && el < -0.19) break;
  }
  if (!best || best.shown < 0.8) return null;
  const [x, y, z] = best.wheel.at;
  best.column = clamp(cast(T, x, y, z, 0, -ay, -az, 0.45) + 0.04, 0.12, 0.4);
  return best;
}

export function seeWheel(parts: readonly Part[], w: SteeringWheel | undefined, seat: P3, e: P3): SeenWheel | null {
  const guess: SteeringWheel = w ?? { at: [seat[0], seat[1] + 0.4, seat[2] - 0.45], axis: [0, 0.39, 0.92], r: 0.185 };
  let N = gather(parts, guess.at, e);
  if (N.own.length >= 9 * 8) {
    const f = fitRim(N.own, guess);
    if (!f) return { wheel: guess, kind: 'unsure', column: 0, shown: 0 };
    if (!holdable(f.wheel, e)) return { wheel: f.wheel, kind: 'broken', column: 0, shown: 0 };
    if (Math.hypot(f.wheel.at[0] - guess.at[0], f.wheel.at[1] - guess.at[1], f.wheel.at[2] - guess.at[2]) > 0.1) N = gather(parts, f.wheel.at, e);
    const shown = shownFrom(N.rest, f.wheel, e);
    const kind = shown < 0.75 ? 'broken' : f.on < 0.6 ? 'unsure' : 'own';
    const [ay, az] = tilt(f.wheel.axis);
    return { wheel: { ...f.wheel, axis: [0, ay, az] }, kind, column: 0, shown };
  }
  const fixed = fixedWheel(N.rest, guess);
  if (fixed) {
    const shown = shownFrom(N.rest, fixed.wheel, e);
    if (fixed.on >= 0.85) {
      const near: number[] = [];
      for (let o = 0; o < N.rest.length; o += 9) if (Math.hypot(N.rest[o] - fixed.wheel.at[0], N.rest[o + 1] - fixed.wheel.at[1], N.rest[o + 2] - fixed.wheel.at[2]) < fixed.wheel.r + 0.1) for (let k = 0; k < 9; k++) near.push(N.rest[o + k]);
      const f = refine(spread(near), fixed.wheel, false);
      if (f && f.on >= 0.7 && holdable(f.wheel, e)) return { wheel: f.wheel, kind: shown >= 0.8 ? 'fixed' : 'unsure', column: 0, shown };
    }
    if (shown >= 0.8) return { wheel: fixed.wheel, kind: 'added', column: 0.25, shown };
  }
  return place(N.rest, guess, e);
}

const known = new WeakMap<readonly Part[], SeenWheel | null>();

export function wheelOf(m: Model, L: Layout, e: P3): SeenWheel | null | undefined {
  const parts = m.lods?.[0];
  if (!parts || (m.stream && parts === m.lods[1])) return undefined;
  let s = known.get(parts);
  if (s === undefined) known.set(parts, (s = seeWheel(parts, L.wheel, L.seats[0].at, e)));
  return s;
}
