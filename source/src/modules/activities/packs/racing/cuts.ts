import type { XZ } from '../../../../core/data.ts';
import type { Sites } from '../../sites.ts';
import { clamp, type Track } from './track.ts';

export interface Cut {
  a: number;
  b: number;
  pts: XZ[];
  along: number[];
  len: number;
  mid: number;
  saves: number;
  pace: number;
}

export interface Ground {
  open(p: XZ, r: number): boolean;
  fenced(a: XZ, b: XZ): boolean;
  leaves?(a: number, b: number): boolean;
}

export const groundOf = (sites: Sites, t: Track): Ground => ({
  open: (p, r) => !sites.blocked(p, r) && (r <= 1.5 || sites.fenceNear(p, r) > r * 0.8),
  fenced: (a, b) => sites.fenced(a, b),
  leaves: (a, b) => [a, (a + b) / 2, b].every((s) => { const i = t.i(s); return !sites.geo.roadsNear(t.x[i], t.z[i], 6, (r) => !!(r.bridge || r.tunnel) || r.kind === 'steps').length; }),
});

const P = (t: Track, s: number): XZ => { const q = t.at(s, t.line[t.i(s)]); return [q.x, q.z]; };

function curve(t: Track, a: number, b: number, bend: number): XZ[] {
  const A = P(t, a), B = P(t, b), i = t.i(a), j = t.i(b), h = Math.hypot(B[0] - A[0], B[1] - A[1]) * bend;
  const c1: XZ = [A[0] + t.dx[i] * h, A[1] + t.dz[i] * h], c2: XZ = [B[0] - t.dx[j] * h, B[1] - t.dz[j] * h];
  const n = clamp(Math.ceil((h / bend) * 1.2 / 5), 8, 40), out: XZ[] = [];
  for (let k = 0; k <= n; k++) {
    const u = k / n, v = 1 - u, w0 = v * v * v, w1 = 3 * v * v * u, w2 = 3 * v * u * u, w3 = u * u * u;
    out.push([w0 * A[0] + w1 * c1[0] + w2 * c2[0] + w3 * B[0], w0 * A[1] + w1 * c1[1] + w2 * c2[1] + w3 * B[1]]);
  }
  return out;
}

export function onCut(c: Cut, x: number, z: number) {
  let best = Infinity, f = 0;
  for (let i = 0; i < c.pts.length - 1; i++) {
    const [ax, az] = c.pts[i], dx = c.pts[i + 1][0] - ax, dz = c.pts[i + 1][1] - az, l2 = dx * dx + dz * dz || 1e-6;
    const u = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), d = Math.hypot(ax + dx * u - x, az + dz * u - z);
    if (d < best) { best = d; f = (c.along[i] + (c.along[i + 1] - c.along[i]) * u) / c.len; }
  }
  return { d: best, f, s: c.a + (c.b - c.a) * f };
}

export interface Span { a: number; b: number; score: number }

const CURVES = [0.38, 0.48, 0.28];
const SLICE = 16;

export function bends(t: Track, most = 12): Span[][] {
  const bike = t.ch.bike, step = bike ? 6 : 12, spans = bike ? [36, 46, 58, 72, 88] : [80, 96, 112, 130, 150];
  const all: Span[] = [];
  for (const span of spans) for (let a = bike ? 40 : 90; a + span < t.length - (bike ? 30 : 70); a += step) {
    const i = t.i(a), j = t.i(a + span), dx = t.x[j] - t.x[i], dz = t.z[j] - t.z[i], d = Math.hypot(dx, dz);
    if (d > span * 0.88 || d < span * 0.55) continue;
    const in1 = (dx * t.dx[i] + dz * t.dz[i]) / d, out = (dx * t.dx[j] + dz * t.dz[j]) / d;
    if (in1 < 0.4 || out < 0.4) continue;
    all.push({ a, b: a + span, score: Math.min(span - d, spans[2] * 0.26) * (1 - Math.abs(in1 - out)) - span * 0.04 });
  }
  all.sort((p, q) => q.score - p.score || p.a - q.a);
  const groups: Span[][] = [];
  for (const c of all) {
    const g = groups.find((q) => Math.abs((q[0].a + q[0].b - c.a - c.b) / 2) < (bike ? 50 : 120));
    if (g && (g.length >= most || g.some((k) => Math.abs(k.a - c.a) <= step && Math.abs(k.b - c.b) <= step))) continue;
    if (!CURVES.some((k) => { const pts = curve(t, c.a, c.b, k), along = alongOf(pts); return along[along.length - 1] <= (c.b - c.a) * 0.9 && paceOf(t, pts, along) > 0; })) continue;
    if (g) g.push(c); else groups.push([c]);
  }
  return groups.sort((p, q) => p[0].a - q[0].a);
}

const alongOf = (pts: XZ[]) => {
  const along = [0];
  for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return along;
};

function paceOf(t: Track, pts: XZ[], along: number[]) {
  const bike = t.ch.bike, w = Math.max(1, Math.round((bike ? 6 : 12) / ((along[along.length - 1] / (pts.length - 1)) || 1)));
  let tight = Infinity;
  for (let i = w; i < pts.length - w; i++) {
    const A = pts[i - w], B = pts[i], C = pts[i + w];
    const ux = B[0] - A[0], uz = B[1] - A[1], vx = C[0] - B[0], vz = C[1] - B[1];
    const turn = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz));
    if (turn > 1e-3) tight = Math.min(tight, (along[i + w] - along[i - w]) / 2 / turn);
  }
  return tight < (bike ? 6 : 18) ? 0 : Math.min(bike ? 16 : 34, Math.sqrt((bike ? 9 : 16) * tight));
}

export function skew(t: Track, c: Cut) {
  const n = c.pts.length - 1, off = (A: XZ, B: XZ, s: number) => {
    const i = t.i(s), x = B[0] - A[0], z = B[1] - A[1];
    return Math.abs(Math.atan2(x * t.dz[i] - z * t.dx[i], x * t.dx[i] + z * t.dz[i]));
  };
  return Math.max(off(c.pts[0], c.pts[1], c.a), off(c.pts[n - 1], c.pts[n], c.b));
}

function shape(t: Track, a: number, b: number, pts: XZ[], deep: number): { cut: Cut; offs: number[] } | null {
  const along = alongOf(pts), len = along[along.length - 1], pace = len > (b - a) * 0.9 ? 0 : paceOf(t, pts, along);
  if (!pace) return null;
  let mid = 0, far = 0;
  const offs = pts.map((p, i) => outside(t, p, a, b, along[i] / len));
  offs.forEach((o, i) => { if (o > far) { far = o; mid = i; } });
  return far < deep ? null : { cut: { a, b, pts, along, len, mid, saves: b - a - len, pace }, offs };
}

function isClear(g: Ground, { pts, mid }: Cut, offs: number[], r: number) {
  for (let k = 0; k < pts.length * 2; k++) {
    const i = mid + (k % 2 ? (k + 1) / 2 : -k / 2);
    if (i < 1 || i >= pts.length) continue;
    if ((offs[i] > -r && !g.open(pts[i], r)) || g.fenced(pts[i - 1], pts[i])) return false;
  }
  return true;
}

export function cutOver(t: Track, g: Ground, a: number, b: number, fits?: (c: Cut) => boolean): Cut | null {
  const bike = t.ch.bike;
  if (g.leaves && !g.leaves(a, b)) return null;
  for (const bend of CURVES) {
    const c = shape(t, a, b, curve(t, a, b, bend), bike ? 5 : 9);
    if (c && isClear(g, c.cut, c.offs, bike ? 1.4 : 3) && (!fits || fits(c.cut))) return c.cut;
  }
  return null;
}

function outside(t: Track, p: XZ, a: number, b: number, f: number) {
  const guess = a + (b - a) * f, reach = (b - a) * 0.6;
  let best = Infinity, at = 0;
  for (let i = t.i(Math.max(a, guess - reach)); i <= t.i(Math.min(b, guess + reach)); i += 2) {
    const d = (t.x[i] - p[0]) ** 2 + (t.z[i] - p[1]) ** 2;
    if (d < best) { best = d; at = i; }
  }
  return Math.sqrt(best) - t.width[at] / 2;
}


function* swingRound(t: Track, g: Ground, a: number, b: number, fits?: (c: Cut) => boolean): Generator<void, Cut | null> {
  const bike = t.ch.bike, r = bike ? 1.5 : 3;
  if (g.leaves && !g.leaves(a, b)) return null;
  const A = P(t, a), B = P(t, b), chord = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
  const nx = -(B[1] - A[1]) / chord, nz = (B[0] - A[0]) / chord;
  let asked = 0, refused = 0;
  const counted: Ground = { ...g, open: (p, m) => { asked++; return g.open(p, m); } };
  for (const swing of [0.1, -0.1, 0.18, -0.18, 0.27, -0.27]) for (const lean of [1, 0.65, 1.55]) for (const bend of [0.4, 0.55]) {
    if (asked > SLICE) { asked = 0; yield; }
    const base = curve(t, a, b, bend), n = base.length - 1;
    const pts = base.map((p, i): XZ => {
      const k = Math.sin(Math.PI * (i / n) ** lean) ** 2 * swing * chord;
      return [p[0] + nx * k, p[1] + nz * k];
    });
    if (!counted.open(pts[n >> 1], r)) continue;
    asked += 4;
    const c = shape(t, a, b, pts, bike ? 4 : 8);
    if (c && isClear(counted, c.cut, c.offs, r)) {
      if (!fits || fits(c.cut)) return c.cut;
      if (++refused > 3) return null;
      asked = 0; yield;
    }
  }
  return null;
}

export const cutAround = (t: Track, g: Ground, a: number, b: number) => {
  for (const job of [swingRound(t, g, a, b), route(t, g, a, b)]) for (;;) {
    const r = job.next();
    if (!r.done) continue;
    if (r.value) return r.value;
    break;
  }
  return null;
};

function* route(t: Track, g: Ground, a: number, b: number, ease = 0.85): Generator<void, Cut | null> {
  const bike = t.ch.bike, r = bike ? 1.5 : 3.4;
  if (g.leaves && !g.leaves(a, b)) return null;
  const A = P(t, a), B = P(t, b), i0 = t.i(a), i1 = t.i(b), lead = Math.min((b - a) * 0.16, bike ? 5 : 14);
  const S: XZ = [A[0] + t.dx[i0] * lead, A[1] + t.dz[i0] * lead], E: XZ = [B[0] - t.dx[i1] * lead, B[1] - t.dz[i1] * lead];
  const cell = bike ? 2 : 3.5;
  let x0 = Math.min(A[0], B[0]), x1 = Math.max(A[0], B[0]), z0 = Math.min(A[1], B[1]), z1 = Math.max(A[1], B[1]);
  for (let s = a; s <= b; s += 10) { const q = P(t, s); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
  x0 -= cell * 2; z0 -= cell * 2;
  const W = Math.ceil((x1 - x0) / cell) + 3, H = Math.ceil((z1 - z0) / cell) + 3;
  if (W * H > 4000) return null;
  const state = new Uint8Array(W * H), cost = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1);
  const at = (k: number): XZ => [x0 + (k % W) * cell, z0 + Math.floor(k / W) * cell];
  const key = (p: XZ) => clamp(Math.round((p[1] - z0) / cell), 0, H - 1) * W + clamp(Math.round((p[0] - x0) / cell), 0, W - 1);
  let asked = 0;
  const open = (p: XZ, m: number) => { asked++; return g.open(p, m); };
  const free = (k: number) => { if (!state[k]) state[k] = open(at(k), r) ? 1 : 2; return state[k] === 1; };
  const s0 = key(S), e0 = key(E);
  if (s0 === e0) return null;
  state[s0] = state[e0] = 1;
  const ex = e0 % W, ez = Math.floor(e0 / W), h = (k: number) => Math.hypot((k % W) - ex, Math.floor(k / W) - ez);
  const heap: [number, number][] = [[h(s0), s0]];
  cost[s0] = 0;
  while (heap.length) {
    if (asked > SLICE) { asked = 0; yield; }
    const top = heap[0], end = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= end[0]) break; heap[i] = heap[c]; i = c; }
      heap[i] = end;
    }
    const k = top[1];
    if (k === e0) break;
    if (top[0] > cost[k] + h(k) + 1e-3) continue;
    const kx = k % W, kz = (k - kx) / W;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dz) || kx + dx < 0 || kz + dz < 0 || kx + dx >= W || kz + dz >= H) continue;
      const n = k + dz * W + dx, f = from[k], turn = f >= 0 && k - f !== n - k ? 0.4 : 0;
      const c = cost[k] + (dx && dz ? 1.414 : 1) + turn;
      if (c >= cost[n] || (c + h(n)) * cell > (b - a) * 0.95 || !free(n)) continue;
      cost[n] = c; from[n] = k;
      const node: [number, number] = [c + h(n), n];
      let i = heap.length; heap.push(node);
      while (i > 0) { const q = (i - 1) >> 1; if (heap[q][0] <= node[0]) break; heap[i] = heap[q]; i = q; }
      heap[i] = node;
    }
  }
  if (cost[e0] === Infinity) return null;
  const raw: XZ[] = [];
  for (let k = e0; k !== s0; k = from[k]) raw.unshift(at(k));
  raw[raw.length - 1] = E; raw.unshift(S);
  const seen = (p: XZ, q: XZ) => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.ceil(d / (cell * 0.7));
    if (g.fenced(p, q)) return false;
    for (let i = 1; i < n; i++) if (!open([p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n], r * ease)) return false;
    return true;
  };
  const pulled: XZ[] = [A, S];
  for (let i = 0; i < raw.length - 1;) {
    let j = raw.length - 1;
    for (; j > i + 1 && !seen(raw[i], raw[j]); j--) if (asked > SLICE) { asked = 0; yield; }
    pulled.push(raw[j]); i = j;
    if (asked > SLICE) { asked = 0; yield; }
  }
  pulled.push(B);
  let pts = resample(pulled, cell * 1.5);
  for (let it = 0; it < (ease > 0.85 ? 16 : 8); it++) {
    const nx = pts.map((p) => [p[0], p[1]] as XZ);
    for (let i = 1; i < pts.length - 1; i++) {
      const m: XZ = [(pts[i - 1][0] + 2 * pts[i][0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * pts[i][1] + pts[i + 1][1]) / 4];
      if (ease > 0.85) {
        const j = pts.length - 1 - i, k = i <= 3 ? 0.12 / i : 0, e = j <= 3 ? 0.12 / j : 0, l = cell * 1.5;
        m[0] += (A[0] + t.dx[i0] * l * i - m[0]) * k + (B[0] - t.dx[i1] * l * j - m[0]) * e;
        m[1] += (A[1] + t.dz[i0] * l * i - m[1]) * k + (B[1] - t.dz[i1] * l * j - m[1]) * e;
      }
      if (ease <= 0.85) { if (open(m, r * 0.8)) nx[i] = m; continue; }
      const half = (o: XZ): XZ => [(o[0] + m[0]) / 2, (o[1] + m[1]) / 2];
      if (open(m, r) && open(half(nx[i - 1]), r) && open(half(pts[i + 1]), r)) nx[i] = m;
    }
    pts = nx;
    if (asked > SLICE) { asked = 0; yield; }
  }
  for (let i = 1; i < pts.length; i++) if (g.fenced(pts[i - 1], pts[i])) return null;
  const c = shape(t, a, b, pts, bike ? 4 : 8);
  return c && c.cut;
}

function resample(pts: XZ[], step: number): XZ[] {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const n = Math.max(2, Math.round(total / step)), out: XZ[] = [pts[0]];
  let i = 1, acc = 0;
  for (let k = 1; k < n; k++) {
    const want = (total * k) / n;
    let l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    while (acc + l < want && i < pts.length - 1) { acc += l; i++; l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); }
    const u = clamp((want - acc) / (l || 1), 0, 1);
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function* searchBend(t: Track, g: Ground, spans: readonly Span[], fits?: (c: Cut) => boolean, exact = false): Generator<void, Cut | null> {
  for (const q of spans) {
    const c = cutOver(t, g, q.a, q.b, fits);
    if (c) return c;
    yield;
  }
  const picked: Span[] = [];
  for (const q of spans) if (picked.length < (exact ? 6 : 4) && !picked.some((o) => o.b - o.a === q.b - q.a)) picked.push(q);
  for (const q of picked) {
    const c = yield* swingRound(t, g, q.a, q.b, fits);
    if (c) return c;
    yield;
  }
  for (const q of picked) {
    const c = yield* route(t, g, q.a, q.b, exact ? 0.95 : 0.85);
    if (c && (!fits || fits(c))) return c;
    yield;
  }
  return null;
}

export function* swerves(t: Track, c: Cut, d: number, from = 0): Generator<Cut> {
  const bike = t.ch.bike, reach = bike ? 16 : 34, l = Math.max(from, d - reach), h = Math.min(c.len, d + reach);
  for (const by of bike ? [1.2, -1.2, 2.2, -2.2, 3.5, -3.5] : [2, -2, 3.5, -3.5, 5, -5, 7, -7]) {
    const pts = c.pts.map((p, i): XZ => {
      const s = c.along[i];
      if (s <= l || s >= h) return p;
      const u = s < d ? (s - l) / (d - l) : (h - s) / (h - d), k = by * u * u * u * (u * (u * 6 - 15) + 10);
      const A = c.pts[Math.max(0, i - 1)], B = c.pts[Math.min(c.pts.length - 1, i + 1)], dx = B[0] - A[0], dz = B[1] - A[1], n = Math.hypot(dx, dz) || 1;
      return [p[0] - (dz / n) * k, p[1] + (dx / n) * k];
    });
    const made = shape(t, c.a, c.b, pts, bike ? 3 : 6);
    if (made) yield made.cut;
  }
}

export function cutYaw(c: Cut, d: number) {
  const A = cutAt(c, d - 2), B = cutAt(c, d + 2);
  return Math.atan2(-(B[0] - A[0]), -(B[1] - A[1]));
}

export function cutAt(c: Cut, d: number, out: XZ = [0, 0]): XZ {
  let i = 1;
  while (i < c.along.length - 1 && c.along[i] < d) i++;
  const u = clamp((d - c.along[i - 1]) / (c.along[i] - c.along[i - 1] || 1), 0, 1), A = c.pts[i - 1], B = c.pts[i];
  out[0] = A[0] + (B[0] - A[0]) * u; out[1] = A[1] + (B[1] - A[1]) * u;
  return out;
}

export class CornerCutter {
  private t: Track;
  private from = -1;
  private s0 = 0;
  private driven = 0;
  private deep = 0;
  private x = NaN; private z = 0;
  constructor(t: Track) { this.t = t; }
  reset() { this.from = -1; this.x = NaN; }

  outside(x: number, z: number, s: number) {
    const p = this.t.project(x, z, s, 40, 60);
    return { s: p.s, out: p.d - this.t.width[this.t.i(p.s)] / 2 };
  }

  tick(x: number, z: number, s: number, now: number) {
    const t = this.t, bike = t.ch.bike, step = Number.isFinite(this.x) ? Math.hypot(x - this.x, z - this.z) : 0;
    this.x = x; this.z = z;
    if (step > 15) { this.from = -1; return 0; }
    const here = this.outside(x, z, this.from >= 0 ? this.s0 + this.driven : s);
    if (this.from < 0) {
      if (here.out > (bike ? 1 : 1.5)) { this.from = now; this.s0 = here.s; this.driven = 0; this.deep = here.out; }
      return 0;
    }
    this.driven += step;
    this.deep = Math.max(this.deep, here.out);
    if (now - this.from > 15) { this.from = -1; return 0; }
    if (here.out > 0) return 0;
    this.from = -1;
    const saved = here.s - this.s0 - this.driven;
    return this.deep > (bike ? 2.5 : 4) && saved > (bike ? 4 : 8) ? saved : 0;
  }
}
