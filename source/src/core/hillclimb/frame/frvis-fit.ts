
export interface Faces { t: Float32Array; two: Uint8Array }

export interface Piece { pos: Float32Array; idx: Uint16Array | Uint32Array | null; m: number[]; two: boolean; flip: boolean }

export function expand(pieces: readonly Piece[]): Faces {
  let n = 0;
  for (const p of pieces) n += Math.floor((p.idx ? p.idx.length : p.pos.length / 3) / 3);
  const t = new Float32Array(n * 9), two = new Uint8Array(n);
  let w = 0;
  for (const { pos, idx, m: e, two: both, flip } of pieces) {
    const len = idx ? idx.length : pos.length / 3;
    for (let i = 0; i + 2 < len; i += 3, w++) {
      for (let c = 0; c < 3; c++) {
        const k = i + (flip && c ? 3 - c : c), j = (idx ? idx[k] : k) * 3, o = w * 9 + c * 3, x = pos[j], y = pos[j + 1], z = pos[j + 2];
        t[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; t[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; t[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      two[w] = both ? 1 : 0;
    }
  }
  return { t, two };
}

export interface Fit { turn: number; boxes: number[][] }

export interface FitJob { pieces: Piece[]; floor: number; holes: Hole[]; seed: Fit | null }
export const solve = (j: FitJob) => { const f = expand(j.pieces); return j.seed ? refit(j.seed, f, j.floor, j.holes) : fit(f, j.floor, j.holes); };

export interface Hole { ring: readonly (readonly number[])[]; bottom: number; top: number }

const CELLS = 64, FINEST = 0.75;
const SUB = 2;
const MOST = 12;
const LEAST = 30, THIN = 2.5;
const INSET = 0.15;
const GAP = 1.6;
const LEAK = 0.002;

const QUADS = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
const CORNERS = [0, 1, 2, 0, 2, 3];

export function facesOf({ turn, boxes }: Fit) {
  const c = Math.cos(turn), s = Math.sin(turn), out = new Float32Array(boxes.length * 108);
  let o = 0;
  for (const b of boxes) for (const q of QUADS) for (const i of CORNERS) {
    const k = q[i], x = b[k & 1 ? 3 : 0], y = b[k & 2 ? 4 : 1], z = b[k & 4 ? 5 : 2];
    out[o++] = c * x - s * z; out[o++] = y; out[o++] = s * x + c * z;
  }
  return out;
}

function inRing(r: readonly (readonly number[])[], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j];
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
const inHole = (holes: readonly Hole[], x: number, y: number, z: number) => holes.some((h) => y >= h.bottom && y <= h.top && inRing(h.ring, x, z));

export function lasting({ t, two }: Faces, holes: readonly Hole[] = [], least = 0): Faces {
  if (!holes.length && !least) return { t, two };
  const T = new Float32Array(t.length), W = new Uint8Array(two.length);
  let n = 0;
  for (let i = 0, f = 0; i < two.length; i++, f += 9) {
    const ux = t[f + 3] - t[f], uy = t[f + 4] - t[f + 1], uz = t[f + 5] - t[f + 2], vx = t[f + 6] - t[f], vy = t[f + 7] - t[f + 1], vz = t[f + 8] - t[f + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, q = nx * nx + ny * ny + nz * nz;
    if (!(q > least)) continue;
    if (holes.length && inHole(holes, t[f] + (ux + vx) / 3, t[f + 1] + (uy + vy) / 3, t[f + 2] + (uz + vz) / 3)) continue;
    for (let k = 0; k < 9; k++) T[n * 9 + k] = t[f + k];
    W[n++] = two[i];
  }
  return { t: T.slice(0, n * 9), two: W.slice(0, n) };
}

function wallTurn(t: Float32Array) {
  const B = 90, hist = new Float64Array(B), sum = new Float64Array(B), Q = Math.PI / 2;
  for (let o = 0; o < t.length; o += 9) {
    const ux = t[o + 3] - t[o], uy = t[o + 4] - t[o + 1], uz = t[o + 5] - t[o + 2], vx = t[o + 6] - t[o], vy = t[o + 7] - t[o + 1], vz = t[o + 8] - t[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(l > 0.05) || Math.abs(ny) > 0.05 * l) continue;
    let a = Math.atan2(nz, nx) % Q; if (a < 0) a += Q; if (a >= Q / 2) a -= Q;
    const k = Math.min(B - 1, Math.floor(((a + Q / 2) / Q) * B));
    hist[k] += l; sum[k] += l * a;
  }
  let best = 0;
  for (let k = 1; k < B; k++) if (hist[k] > hist[best]) best = k;
  const a = hist[best] ? sum[best] / hist[best] : 0;
  return Math.abs(a) < 0.004 ? 0 : a;
}

const C = new Float64Array(9);
interface Sink { put(k: number, d: number): void }
function scan(W: number, H: number, sink: Sink) {
  const ax = C[0], ay = C[1], ad = C[2];
  let bx = C[3], by = C[4], bd = C[5], cx = C[6], cy = C[7], cd = C[8];
  const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
  if (x0 > x1) return;
  const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
  if (y0 > y1) return;
  let area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (!(Math.abs(area) > 1e-9)) return;
  if (area < 0) { let s = bx; bx = cx; cx = s; s = by; by = cy; cy = s; s = bd; bd = cd; cd = s; area = -area; }
  const r = 1 / area, pux = (cy - ay) * r, puy = (ax - cx) * r, qux = (ay - by) * r, quy = (bx - ax) * r, E = -1e-6;
  const dx = x0 + 0.5 - ax;
  for (let y = y0; y <= y1; y++) {
    const dy = y + 0.5 - ay;
    let p = pux * dx + puy * dy, q = qux * dx + quy * dy;
    for (let x = x0, k = y * W + x0; x <= x1; x++, k++, p += pux, q += qux) if (p >= E && q >= E && p + q <= 1 - E) sink.put(k, ad + p * (bd - ad) + q * (cd - ad));
  }
}

class Rays implements Sink {
  head: Int32Array; next = new Int32Array(4096); at = new Float32Array(4096); dir = new Int8Array(4096); n = 0; now = 0;
  constructor(lines: number) { this.head = new Int32Array(lines).fill(-1); }
  put(k: number, d: number) {
    let prev = -1, i = this.head[k];
    while (i >= 0 && this.at[i] < d) { prev = i; i = this.next[i]; }
    if (i >= 0 && this.at[i] - d < 1e-3 && this.dir[i] === this.now) return;
    if (prev >= 0 && d - this.at[prev] < 1e-3 && this.dir[prev] === this.now) return;
    if (this.n === this.at.length) {
      const m = this.n * 2, a = new Int32Array(m), b = new Float32Array(m), c = new Int8Array(m);
      a.set(this.next); b.set(this.at); c.set(this.dir); this.next = a; this.at = b; this.dir = c;
    }
    const j = this.n++;
    this.at[j] = d; this.dir[j] = this.now; this.next[j] = i;
    if (prev < 0) this.head[k] = j; else this.next[prev] = j;
  }
}

class Depth implements Sink {
  z: Float32Array; id: Int16Array; now = 0;
  constructor(n: number) { this.z = new Float32Array(n); this.id = new Int16Array(n); }
  clear() { this.z.fill(Infinity); }
  put(k: number, d: number) { if (d < this.z[k]) { this.z[k] = d; this.id[k] = this.now; } }
}

class View {
  f: number[]; r: number[]; u: number[]; W: number; H: number; K: number; c: number[]; far: number;
  constructor(yaw: number, pitch: number, c: number[], half: number, tall: number, K: number, far = 0) {
    const fx = Math.cos(yaw) * Math.cos(pitch), fy = -Math.sin(pitch), fz = Math.sin(yaw) * Math.cos(pitch), rx = -Math.sin(yaw), rz = Math.cos(yaw);
    this.f = [fx, fy, fz]; this.r = [rx, 0, rz]; this.u = [-rz * fy, rz * fx - rx * fz, rx * fy];
    this.c = c; this.K = K; this.far = far;
    this.W = Math.ceil(2 * half * K) + 4; this.H = Math.ceil(2 * tall * K) + 4;
  }
  draw(t: Float32Array, two: Uint8Array | null, D: Depth, per = 0) {
    const [fx, fy, fz] = this.f, rx = this.r[0], rz = this.r[2], [ux, uy, uz] = this.u, [cx, cy, cz] = this.c, K = this.K, hw = this.W / 2, hh = this.H / 2, far = this.far;
    for (let i = 0, f = 0; f < t.length; i++, f += 9) {
      if (!two || !two[i]) {
        const ax = t[f + 3] - t[f], ay = t[f + 4] - t[f + 1], az = t[f + 5] - t[f + 2], bx = t[f + 6] - t[f], by = t[f + 7] - t[f + 1], bz = t[f + 8] - t[f + 2];
        let ex = fx, ey = fy, ez = fz;
        if (far) { ex = t[f] - cx + fx * far; ey = t[f + 1] - cy + fy * far; ez = t[f + 2] - cz + fz * far; }
        if ((ay * bz - az * by) * ex + (az * bx - ax * bz) * ey + (ax * by - ay * bx) * ez >= 0) continue;
      }
      let near = false;
      for (let k = 0; k < 9; k += 3) {
        const x = t[f + k] - cx, y = t[f + k + 1] - cy, z = t[f + k + 2] - cz, d = x * fx + y * fy + z * fz;
        let g = K;
        if (far) { if (d + far < 1) { near = true; break; } g = (K * far) / (d + far); C[k + 2] = -far / (d + far); } else C[k + 2] = d;
        C[k] = (x * rx + z * rz) * g + hw; C[k + 1] = (x * ux + y * uy + z * uz) * g + hh;
      }
      if (near) continue;
      if (per) D.now = Math.floor(i / per);
      scan(this.W, this.H, D);
    }
  }
  depth(z: number) { return this.far ? -this.far / z - this.far : z; }
  point(k: number, z: number) {
    const d = this.depth(z), g = this.far ? (this.K * this.far) / (d + this.far) : this.K;
    const a = ((k % this.W) + 0.5 - this.W / 2) / g, b = (Math.floor(k / this.W) + 0.5 - this.H / 2) / g;
    return [0, 1, 2].map((i) => this.c[i] + a * this.r[i] + b * this.u[i] + d * this.f[i]);
  }
}

function open(Z: Float32Array, W: number, k: number, d: number) {
  if (Z[k] <= d) return false;
  let n = 0;
  for (let j = k - W; j <= k + W; j += W) for (let q = j - 1; q <= j + 1; q++) if (Z[q] > d) n++;
  return n >= 5;
}

export function fit(faces: Faces, floor = -Infinity, holes: readonly Hole[] = []): Fit {
  const { t, two } = lasting(faces, holes);
  const n = two.length, none: Fit = { turn: 0, boxes: [] };
  if (n < 8) return none;
  const turn = wallTurn(t), c = Math.cos(turn), s = Math.sin(turn);
  const G = new Float32Array(n * 9), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n * 9; i += 3) {
    const x = t[i], z = t[i + 2];
    G[i] = c * x + s * z; G[i + 1] = t[i + 1]; G[i + 2] = c * z - s * x;
    for (let k = 0; k < 3; k++) { const v = G[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  }
  const base = Math.max(lo[1], floor - 1), span = Math.max(hi[0] - lo[0], hi[1] - base, hi[2] - lo[2]);
  if (!(span > THIN)) return none;
  const v = Math.max(FINEST, span / CELLS);
  const o = [lo[0] - v, base - v, lo[2] - v], N = [0, 1, 2].map((k) => Math.ceil((hi[k] - o[k]) / v) + 1);
  const [nx, ny, nz] = N, row = nx * nz;
  for (let i = 0; i < n * 9; i++) G[i] = (G[i] - o[i % 3]) / v;

  const S = inside(G, two, N);
  bridge(S, N, Math.max(1, Math.round(GAP / v)));
  if (holes.length) for (let i = 0; i < S.length; i++) {
    if (!S[i]) continue;
    const gx = o[0] + ((i % nx) + 0.5) * v, gy = o[1] + (Math.floor(i / row) + 0.5) * v, gz = o[2] + ((Math.floor(i / nx) % nz) + 0.5) * v;
    for (let k = 0; k < 8; k++) {
      const x = gx + (k & 1 ? 0.6 : -0.6) * v, y = gy + (k & 2 ? 0.6 : -0.6) * v, z = gz + (k & 4 ? 0.6 : -0.6) * v;
      if (inHole(holes, c * x - s * z, y, s * x + c * z)) { S[i] = 0; break; }
    }
  }
  carve(G, two, S, N);
  const boxes = grow(S, N, v).map((b) => b.map((x, k) => o[k % 3] + x * v + (k < 3 ? INSET : -INSET)));
  return check({ turn, boxes }, { t, two }, [], floor);
}

function inside(G: Float32Array, two: Uint8Array, N: number[]) {
  const [nx, ny, nz] = N, total = nx * ny * nz, stride = [1, nx * nz, nx], all = SUB * SUB;
  const closed = new Uint8Array(total), back = new Uint8Array(total), front = new Uint8Array(total), cut = new Uint8Array(total);
  for (let ax = 0; ax < 3; ax++) {
    const a = (ax + 1) % 3, b = (ax + 2) % 3, W = N[a] * SUB, H = N[b] * SUB, R = new Rays(W * H), st = stride[ax];
    for (let i = 0, f = 0; i < two.length; i++, f += 9) {
      const ux = G[f + 3] - G[f], uy = G[f + 4] - G[f + 1], uz = G[f + 5] - G[f + 2], vx = G[f + 6] - G[f], vy = G[f + 7] - G[f + 1], vz = G[f + 8] - G[f + 2];
      const m = ax === 0 ? uy * vz - uz * vy : ax === 1 ? uz * vx - ux * vz : ux * vy - uy * vx;
      R.now = two[i] ? 0 : m > 0 ? 1 : -1;
      for (let k = 0; k < 9; k += 3) { C[k] = G[f + k + a] * SUB; C[k + 1] = G[f + k + b] * SUB; C[k + 2] = G[f + k + ax]; }
      scan(W, H, R);
    }
    const { at, dir, next } = R;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let h = R.head[j * W + i];
      if (h < 0) continue;
      const line = ((i / SUB) | 0) * stride[a] + ((j / SUB) | 0) * stride[b];
      let last = h;
      for (let q = h; q >= 0; q = next[q]) { last = q; const d = Math.floor(at[q]); if (d >= 0 && d < N[ax]) cut[line + d * st] = 1; }
      const from = ax === 1 ? 0 : Math.max(0, Math.ceil(at[h] - 0.5)), to = Math.min(N[ax] - 1, Math.floor(at[last] - 0.5));
      let prev = -1;
      for (let d = from; d <= to; d++) {
        const mid = d + 0.5;
        while (h >= 0 && at[h] < mid) { prev = h; h = next[h]; }
        if (h < 0) break;
        const cell = line + d * st;
        closed[cell] += ax === 1 ? 1 : 2;
        let w = dir[h];
        for (let q = next[h]; q >= 0 && w <= 0 && at[q] < at[h] + 0.02; q = next[q]) if (dir[q] > 0) w = 1;
        if (w > 0) back[cell]++; else if (w < 0) front[cell]++;
        if (ax !== 1 && prev >= 0) { if (dir[prev] < 0) back[cell]++; else if (dir[prev] > 0) front[cell]++; }
      }
    }
  }
  const S = new Uint8Array(total);
  for (let i = 0; i < total; i++) if (!cut[i] && closed[i] === 5 * all && front[i] <= all && back[i] >= 3 * all) S[i] = 1;
  return S;
}

function bridge(S: Uint8Array, N: number[], gap: number) {
  const stride = [1, N[0] * N[2], N[0]], add = new Uint8Array(S.length);
  for (let ax = 0; ax < 3; ax++) {
    const a = (ax + 1) % 3, b = (ax + 2) % 3, st = stride[ax];
    for (let j = 0; j < N[b]; j++) for (let i = 0; i < N[a]; i++) {
      const line = i * stride[a] + j * stride[b];
      let last = -1;
      for (let d = 0; d < N[ax]; d++) {
        if (!S[line + d * st]) continue;
        if (last >= 0 && d - last > 1 && d - last <= gap + 1) for (let k = last + 1; k < d; k++) add[line + k * st] = 1;
        last = d;
      }
    }
  }
  for (let i = 0; i < S.length; i++) S[i] |= add[i];
}

function carve(G: Float32Array, two: Uint8Array, S: Uint8Array, [nx, ny, nz]: number[]) {
  const row = nx * nz, list: number[] = [];
  for (let i = 0; i < S.length; i++) if (S[i]) list.push(i);
  if (!list.length) return;
  const c = [nx / 2, ny / 2, nz / 2], half = Math.hypot(nx, nz) / 2, K = 1.5;
  for (let i = 0; i < 12; i++) {
    const pitch = i % 3 === 2 ? 0.6 : 0.05, V = new View(((i + 0.5) / 12) * Math.PI * 2, pitch, c, half, (ny / 2) * Math.cos(pitch) + half * Math.sin(pitch), K);
    const D = new Depth(V.W * V.H); D.clear(); V.draw(G, two, D);
    const [fx, fy, fz] = V.f, [ux, uy, uz] = V.u, rx = V.r[0], rz = V.r[2];
    for (const q of list) {
      if (!S[q]) continue;
      const x = (q % nx) + 0.5 - c[0], y = Math.floor(q / row) + 0.5 - c[1], z = (Math.floor(q / nx) % nz) + 0.5 - c[2];
      const px = Math.floor((x * rx + z * rz) * K + V.W / 2), py = Math.floor((x * ux + y * uy + z * uz) * K + V.H / 2);
      if (open(D.z, V.W, py * V.W + px, x * fx + y * fy + z * fz)) S[q] = 0;
    }
  }
}

function grow(S: Uint8Array, N: number[], v: number) {
  const [nx, ny, nz] = N, row = nx * nz, A = S.slice(), out: number[][] = [];
  const sx = nx + 1, sy = sx * (nz + 1), T = new Int32Array(sy * (ny + 1));
  const count = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    const a = y0 * sy, b = y1 * sy, c = z0 * sx, d = z1 * sx;
    return T[b + d + x1] - T[a + d + x1] - T[b + c + x1] - T[b + d + x0] + T[a + c + x1] + T[a + d + x0] + T[b + c + x0] - T[a + c + x0];
  };
  const reach = (b: number[], k: number, up: boolean) => {
    const q = b.slice();
    let lo = 0, hi = up ? N[k] - b[k + 3] : b[k];
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (up) { q[k] = b[k + 3]; q[k + 3] = b[k + 3] + m; } else { q[k] = b[k] - m; q[k + 3] = b[k]; }
      if (count(q[0], q[1], q[2], q[3], q[4], q[5]) === (q[3] - q[0]) * (q[4] - q[1]) * (q[5] - q[2])) lo = m; else hi = m - 1;
    }
    if (up) b[k + 3] += lo; else b[k] -= lo;
  };
  const ways = [[1, 0, 2], [1, 2, 0], [0, 1, 2], [2, 1, 0], [0, 2, 1], [2, 0, 1]];
  const step = Math.max(2, Math.round(Math.max(nx, nz) / 12)), least = LEAST / (v * v), thin = Math.max(2, Math.ceil(THIN / v));
  for (let round = 0; round < MOST; round++) {
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
      let run = 0;
      for (let x = 0; x < nx; x++) {
        run += A[y * row + z * nx + x];
        const k = (y + 1) * sy + (z + 1) * sx + x + 1;
        T[k] = run + T[k - sx] + T[k - sy] - T[k - sy - sx];
      }
    }
    let best: number[] | null = null, score = least;
    for (let y = 1; y < ny - 1; y += 2) for (let z = 1; z < nz; z += step) for (let x = 1; x < nx; x += step) {
      if (!A[y * row + z * nx + x]) continue;
      for (const w of ways) {
        const b = [x, y, z, x + 1, y + 1, z + 1];
        for (const k of w) { reach(b, k, true); reach(b, k, false); }
        const dx = b[3] - b[0], dy = b[4] - b[1], dz = b[5] - b[2];
        if (dy < thin || Math.max(dx, dz) < thin || Math.min(dx, dz) < 2) continue;
        const q = dy * (dx + dz) + 0.1 * dx * dz;
        if (q > score) { score = q; best = b; }
      }
    }
    if (!best) break;
    out.push(best);
    for (let y = best[1]; y < best[4]; y++) for (let z = best[2]; z < best[5]; z++) A.fill(0, y * row + z * nx + best[0], y * row + z * nx + best[3]);
  }
  return out;
}

export function check(f: Fit, faces: Faces, holes: readonly Hole[] = [], floor = -Infinity): Fit {
  let boxes = f.boxes.map((b) => b.slice());
  if (!boxes.length) return f;
  const { t, two } = lasting(faces, holes, faces.two.length > 60000 ? 1e-4 : 0);
  const all = facesOf(f), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < all.length; i++) { const k = i % 3; if (all[i] < lo[k]) lo[k] = all[i]; if (all[i] > hi[k]) hi[k] = all[i]; }
  const c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), half = Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2 + 1, tall = (hi[1] - lo[1]) / 2 + 1;
  const R = Math.hypot(half, tall), K = Math.min(2.5, 144 / (2 * R)), eye = (Number.isFinite(floor) ? floor : lo[1]) + 1.7;
  const views: { V: View; Z: Float32Array; D: Depth }[] = [];
  for (let i = 0; i < 16; i++) {
    const far = R * (i % 2 ? 2.6 : 1.5), pitch = i % 4 === 3 ? 0.5 : Math.asin(Math.max(-0.9, Math.min(0.9, (eye - c[1]) / far)));
    const V = new View(((i + 0.27) / 16) * Math.PI * 2, pitch, c, R, Math.min(R, tall * 1.3 + half * Math.abs(Math.sin(pitch)) * 1.3), K, far);
    const D = new Depth(V.W * V.H); D.clear(); V.draw(t, two, D); views.push({ V, Z: D.z, D: new Depth(V.W * V.H) });
  }
  const cs = Math.cos(f.turn), sn = Math.sin(f.turn);
  for (let pass = 0; pass < 4 && boxes.length; pass++) {
    const P = facesOf({ turn: f.turn, boxes }), seen = new Float64Array(boxes.length), bad = new Float64Array(boxes.length * 4);
    for (const { V, Z, D } of views) {
      D.clear(); V.draw(P, null, D, 12);
      for (let k = V.W; k < D.z.length - V.W; k++) {
        const d = D.z[k];
        if (d === Infinity) continue;
        const id = D.id[k]; seen[id]++;
        if (!open(Z, V.W, k, d * 0.99)) continue;
        const [x, y, z] = V.point(k, d);
        bad[id * 4]++; bad[id * 4 + 1] += cs * x + sn * z; bad[id * 4 + 2] += y; bad[id * 4 + 3] += cs * z - sn * x;
      }
    }
    let clean = true;
    const next: number[][] = [];
    boxes.forEach((b, i) => {
      const m = bad[i * 4];
      if (m <= Math.max(2, seen[i] * LEAK)) { next.push(b); return; }
      clean = false;
      if (pass === 3) return;
      let side = 0, near = Infinity;
      for (const k of [0, 1, 2, 3, 4, 5]) { const e = Math.abs(b[k] - bad[i * 4 + 1 + (k % 3)] / m); if (e < near) { near = e; side = k; } }
      const by = Math.max(0.75, near + 0.5);
      b[side] += side < 3 ? by : -by;
      const dx = b[3] - b[0], dy = b[4] - b[1], dz = b[5] - b[2];
      if (Math.min(dx, dz) > 1 && dy >= THIN && dy * (dx + dz) >= LEAST) next.push(b);
    });
    boxes = next;
    if (clean) break;
  }
  return { turn: f.turn, boxes };
}

const weight = (f: Fit) => f.boxes.reduce((a, b) => a + (b[4] - b[1]) * (b[3] - b[0] + b[5] - b[2]), 0);

export function refit(seed: Fit, faces: Faces, floor = -Infinity, holes: readonly Hole[] = []): Fit {
  const kept = check(seed, faces, holes, floor);
  if (faces.two.length > 60000 || (seed.boxes.length && weight(kept) > 0.75 * weight(seed))) return kept;
  const fresh = fit(faces, floor, holes);
  return weight(fresh) > weight(kept) ? fresh : kept;
}
