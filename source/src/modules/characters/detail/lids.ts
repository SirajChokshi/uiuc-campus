
import { MathUtils, type Vector3 } from 'three/webgpu';
import type { DetailRig, Part, Place } from './bind.ts';
import { LID_LOW, LID_UP, RANGES } from './joints.ts';
import { EYE, HARD, islands, triangles, type EyeFrame } from './surfaces.ts';

const sm = MathUtils.smoothstep, clamp = MathUtils.clamp;
const GX = 40, GY = 28;

interface Opening {
  left: number; right: number; hi: number; lo: number;
  up: number; low: number; closable: boolean;
  at(x: number, o: Float64Array): Float64Array;
}

const isEye = (p: Part, i: number) => p.kind === 'body' && p.S[i] === EYE;
const lash = (p: Part, i: number) => !p.S[i];

function opening(body: Part[], { c, r }: EyeFrame): Opening | null {
  const W = r * 1.3, Hh = r * 0.9, depth = new Float32Array(GX * GY).fill(9), shown = new Uint8Array(GX * GY);
  const cx = W * 2 / GX, cy = Hh * 2 / GY;
  for (const p of body) {
    const I = triangles(p.g), P = p.P, near = (i: number) => Math.abs(P[i * 3] - c.x) < W * 1.5 && Math.abs(P[i * 3 + 1] - c.y) < Hh * 1.8 && P[i * 3 + 2] < c.z + r && P[i * 3 + 2] > c.z - r * 2.2;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t], b = I[t + 1], d = I[t + 2];
      if (!near(a) || !near(b) || !near(d)) continue;
      const eye = isEye(p, a) ? 1 : 0;
      if (!eye && p.S[a] === HARD) continue;
      const ax = (P[a * 3] - c.x + W) / cx, ay = (P[a * 3 + 1] - c.y + Hh) / cy, bx = (P[b * 3] - c.x + W) / cx - ax, by = (P[b * 3 + 1] - c.y + Hh) / cy - ay;
      const dx = (P[d * 3] - c.x + W) / cx - ax, dy = (P[d * 3 + 1] - c.y + Hh) / cy - ay, det = bx * dy - dx * by;
      if (Math.abs(det) < 1e-9) continue;
      const az = P[a * 3 + 2], bz = P[b * 3 + 2] - az, dz = P[d * 3 + 2] - az;
      const i0 = Math.max(0, Math.floor(ax + Math.min(0, bx, dx))), i1 = Math.min(GX - 1, Math.ceil(ax + Math.max(0, bx, dx)));
      const j0 = Math.max(0, Math.floor(ay + Math.min(0, by, dy))), j1 = Math.min(GY - 1, Math.ceil(ay + Math.max(0, by, dy)));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = i + 0.5 - ax, y = j + 0.5 - ay, u = (x * dy - dx * y) / det, v = (bx * y - x * by) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = az + u * bz + v * dz, k = j * GX + i;
        if (z < depth[k]) { depth[k] = z; shown[k] = eye; }
      }
    }
  }
  const top = new Float32Array(GX).fill(NaN), bot = new Float32Array(GX).fill(NaN);
  let first = -1, last = -1;
  for (let i = 0; i < GX; i++) {
    for (let j = 0; j < GY; j++) if (shown[j * GX + i]) {
      if (Number.isNaN(bot[i])) { bot[i] = j * cy - Hh; }
      top[i] = (j + 1) * cy - Hh;
    }
    if (!Number.isNaN(top[i])) { if (first < 0) first = i; last = i; }
  }
  if (first < 2 || last > GX - 3 || last - first < 10) return null;
  let hi = -1, lo = 1;
  for (let i = first; i <= last; i++) {
    if (Number.isNaN(top[i])) return null;
    hi = Math.max(hi, top[i]); lo = Math.min(lo, bot[i]);
  }
  const tall = hi - lo;
  if (tall < r * 0.3 || tall > r * 1.1) return null;
  const l0 = (top[first] + bot[first]) / 2, l1 = (top[last] + bot[last]) / 2, F = new Float32Array(GX * 4);
  const avg = (A: Float32Array, i: number, n = 3) => { let v = 0, m = 0; for (let j = Math.max(first, i - n); j <= Math.min(last, i + n); j++) { v += A[j]; m++; } return v / m; };
  let up = 1e-3, low = 1e-3;
  const mostU = RANGES.lidUpper * r, mostL = RANGES.lidLower * r;
  const closable = tall <= (mostU + mostL) * 1.05;
  for (let i = 0; i < GX; i++) {
    const k = clamp(i, first, last), u = (k - first + 0.5) / (last - first + 1), t = avg(top, k, 2), b = avg(bot, k, 2);
    let meet = l0 + (l1 - l0) * u - tall * 0.12 * Math.sin(Math.PI * u);
    const fade = Math.sqrt(Math.sin(Math.PI * u)), lapU = tall * 0.12 * fade, lapL = tall * 0.08 * fade;
    meet = Math.max(meet, Math.min(t - mostU + lapU, b + mostL - lapL));
    const a = clamp(t - meet + lapU, 0, mostU), d = clamp(meet - b + lapL, 0, mostL);
    F.set([t, b, a, d], i * 4);
    up = Math.max(up, a); low = Math.max(low, d);
  }
  return { closable, left: first * cx - W, right: (last + 1) * cx - W, hi, lo, up, low, at(x, o) {
    const out = Math.max(first * cx - W - x, x - ((last + 1) * cx - W), 0), keep = 1 - sm(out, 0, r * 0.3);
    const f = clamp((x + W) / cx - 0.5, 0, GX - 1.001), i = Math.floor(f), u = f - i;
    for (let q = 0; q < 4; q++) o[q] = (F[i * 4 + q] + (F[i * 4 + 4 + q] - F[i * 4 + q]) * u) * (q > 1 ? keep : 1);
    return o;
  } };
}

function room({ c, r }: EyeFrame, o: Opening, body: Part[], upright: boolean) {
  let pos = 0, neg = 0;
  for (const p of body) for (let i = 0; i < p.n; i++) {
    if (!isEye(p, i) || (p.P[i * 3] > 0) !== (c.x > 0)) continue;
    const x = p.P[i * 3] - c.x, y = p.P[i * 3 + 1] - c.y;
    if (Math.abs(upright ? x : y) > r * 0.35) continue;
    const a = Math.atan2(upright ? y : x, c.z - p.P[i * 3 + 2]);
    pos = Math.max(pos, a); neg = Math.max(neg, -a);
  }
  const ang = (x: number) => Math.asin(clamp(x / r, -1, 1));
  return upright ? Math.min(pos - ang(o.hi), neg - ang(-o.lo)) : Math.min(pos - ang(o.right), neg - ang(-o.left));
}

export function fitLids(D: DetailRig, parts: Part[], eyes: EyeFrame[], set: Place) {
  const body = parts.filter((p) => p.kind === 'body'), O = eyes.map((e) => opening(body, e)), F = D.range;
  let yaw = 0.32, tilt = 0.16;
  for (const s of [0, 1]) {
    const o = O[s];
    yaw = Math.min(yaw, o ? room(eyes[s], o, body, false) + 0.08 : 0.3);
    tilt = Math.min(tilt, o ? room(eyes[s], o, body, true) : 0.15);
  }
  D.gaze = [Math.min(RANGES.gazeYaw, Math.max(0.2, yaw)) * F.gaze, Math.min(RANGES.gazeUp, tilt) * F.gaze, Math.min(RANGES.gazeDown, Math.max(0.12, tilt)) * F.gaze];

  const [A, B] = O;
  if (!A || !B || !F.blink || !A.closable || !B.closable || Math.abs(A.up / eyes[0].r - B.up / eyes[1].r) > 0.2) return;
  const touched: [Part, number, number, number][] = [], f = new Float64Array(4);
  for (const s of [0, 1]) {
    const { c, r } = eyes[s], o = O[s]!;
    let n = 0;
    for (const p of parts) {
      const Q = p.kind === 'hair' ? lashRoots(p, c, r) : p.P;
      if (!Q || p.shell) continue;
      const hair = p.kind === 'hair';
      for (let i = 0; i < p.n; i++) {
        const x = Q[i * 3] - c.x, y = Q[i * 3 + 1] - c.y, z = Q[i * 3 + 2] - c.z;
        if (!(x > o.left - r * 0.3 && x < o.right + r * 0.3) || Math.abs(y) > r * 1.8 || z > 0 || z < -r * 2.2 || !p.d.free(i)) continue;
        if (p.kind === 'body' && (p.S[i] === EYE || p.S[i] === HARD)) continue;
        o.at(x, f);
        const upper = y > (f[0] + f[1]) / 2, away = hair ? 0 : (upper ? y - f[0] : f[1] - y) / r;
        const w = (upper ? f[2] / o.up : f[3] / o.low) * (1 - sm(away, 0.08, upper ? 0.62 : 0.6)) * (hair ? 1 : 1 - sm(-z / r, 1.5, 2.1)) * (1 - sm(z / r, -0.35, -0.05));
        if (w < 0.01) continue;
        touched.push([p, i, (upper ? LID_UP : LID_LOW) + s, Math.min(1, w)]);
        n++;
      }
    }
    if (n < 8) return;
  }
  for (const [p, i, k, w] of touched) p.d.put(i, k, w);
  for (const s of [0, 1]) { set(LID_UP + s, eyes[s].c); set(LID_LOW + s, eyes[s].c); }
  D.lids = { up: [A.up * F.blink, B.up * F.blink], low: [A.low * F.blink, B.low * F.blink], r: [eyes[0].r, eyes[1].r] };
  D.derived.lids = true;
}

export function holdBrows(D: DetailRig, parts: Part[]) {
  const rims: (Rim | null)[] = [null, null];
  for (const s of [0, 1]) {
    const k = LID_UP + s;
    if (!D.has[k]) continue;
    const cx = D.pivot[k * 3], cy = D.pivot[k * 3 + 1], cz = D.pivot[k * 3 + 2];
    const hits: [Part, number, number][] = [];
    let top = 0;
    for (const p of parts) {
      if (p.kind !== 'body' || p.shell) continue;
      const { j, w } = p.d;
      for (let i = 0; i < p.n; i++) {
        if (p.S[i] === EYE) continue;
        for (let c = i * 4; c < i * 4 + 4 && j[c] >= 0; c++) if (j[c] === k) {
          hits.push([p, c, Math.hypot(p.P[i * 3] - cx, p.P[i * 3 + 1] - cy, p.P[i * 3 + 2] - cz)]);
          top = Math.max(top, w[c]);
          break;
        }
      }
    }
    if (top < 0.5) continue;
    const rim = hits.filter(([p, c]) => p.d.w[c] > top * 0.85).map((h) => h[2]).sort((a, b) => a - b);
    if (rim.length < 8) continue;
    const r = rim[rim.length >> 1];
    if (r < 0.006 || r > 0.03) continue;
    for (const [p, c, d] of hits) p.d.w[c] *= 1 - sm(d / r, 1.08, 1.45);
    rims[s] = rimOf(hits, cx, cy, cz, r, top, RANGES.lidUpper * D.range.blink);
  }
  if (rims[0] || rims[1]) for (const p of parts) if (p.kind === 'body') p.g.userData.lidRims = rims;
}

export interface Rim { x: number; y: number; bend: number; shutY: number; shutBend: number; r: number }

function parabola(xs: number[], ys: number[], W: number, r: number): [number, number] | null {
  const B = 12, low = new Float64Array(B).fill(Infinity), at = new Float64Array(B);
  for (let k = 0; k < xs.length; k++) {
    const b = Math.floor(((xs[k] + W) / (2 * W)) * B);
    if (b < 0 || b >= B || ys[k] >= low[b]) continue;
    low[b] = ys[k]; at[b] = xs[k];
  }
  let n = 0, s2 = 0, s4 = 0, sy = 0, sxy = 0;
  for (let b = 0; b < B; b++) if (Number.isFinite(low[b])) {
    const q = at[b] * at[b]; n++; s2 += q; s4 += q * q; sy += low[b]; sxy += q * low[b];
  }
  const det = n * s4 - s2 * s2;
  if (n < 6 || det <= 0) return null;
  const bend = clamp((n * sxy - s2 * sy) / det, -1.2 / r, 0.6 / r);
  return [(sy - bend * s2) / n, bend];
}

function rimOf(hits: [Part, number, number][], cx: number, cy: number, cz: number, r: number, top: number, turn: number): Rim | null {
  const xs: number[] = [], open: number[] = [], shut: number[] = [];
  const c0 = Math.cos(turn), s0 = Math.sin(turn);
  for (const [p, c, d] of hits) {
    const i = c >> 2, x = p.P[i * 3] - cx, y = p.P[i * 3 + 1] - cy, z = p.P[i * 3 + 2] - cz, w = p.d.w[c];
    if (z > -r * 0.4 || d > r * 1.3 || w < top * 0.3) continue;
    xs.push(x); open.push(y);
    shut.push(y + (y * c0 + z * s0 - y) * w);
  }
  const W = r * 0.65, A = parabola(xs, open, W, r), B = parabola(xs, shut, W, r);
  return A && B ? { x: cx, y: cy + A[0], bend: A[1], shutY: cy + B[0], shutBend: B[1], r } : null;
}

function lashRoots(p: Part, c: Vector3, r: number) {
  const P = p.P;
  let any = false;
  for (let i = 0; i < p.n && !any; i++) any = lash(p, i) && Math.abs(P[i * 3] - c.x) < r * 1.3 && Math.abs(P[i * 3 + 1] - c.y) < r;
  if (!any) return null;
  const out = new Float32Array(p.n * 3).fill(NaN), id = islands(triangles(p.g), p.n);
  const cards = new Map<number, { near: number; root: number; far: number; x0: number; x1: number; list: number[] }>();
  for (let i = 0; i < p.n; i++) {
    if (!lash(p, i)) continue;
    const x = P[i * 3], d = Math.hypot(x - c.x, P[i * 3 + 1] - c.y, P[i * 3 + 2] - c.z);
    let e = cards.get(id[i]);
    if (!e) cards.set(id[i], (e = { near: d, root: i, far: d, x0: x, x1: x, list: [] }));
    if (d < e.near) { e.near = d; e.root = i; }
    e.far = Math.max(e.far, d); e.x0 = Math.min(e.x0, x); e.x1 = Math.max(e.x1, x); e.list.push(i);
  }
  for (const e of cards.values()) {
    if (e.far > r * 2.4 || Math.abs(P[e.root * 3 + 1] - c.y) > r * 0.8) continue;
    const wide = e.x1 - e.x0 > r * 0.6;
    for (const i of e.list) {
      out[i * 3] = P[(wide ? i : e.root) * 3];
      out[i * 3 + 1] = wide ? c.y + (P[e.root * 3 + 1] >= c.y ? 0.4 : -0.4) * r : P[e.root * 3 + 1];
      out[i * 3 + 2] = c.z - r;
    }
  }
  return out;
}
