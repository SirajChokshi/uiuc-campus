import type { Canopy } from './canopy.ts';
import type { City } from './city.ts';
import { CELL, SIZE, wide } from './grid.ts';
import { DIRS, FAR, STEPS, blockSide, blockUp, dirX, dirZ, invDist, offs } from './rays.ts';

const EYE = 0.8;
const REACH_IN = 3;
const LEAN = Math.PI / 2 / DIRS;
const HIGH = 0.75;

const falloff = (t: number, m: number) => { const a = (1 - t) * m; return a / (a + t * (1 - m)); };
const bend = (all: number, mid: number) => (all > 1e-3 ? Math.min(0.93, Math.max(0.1, mid / all)) : 0.4);
const RIM = REACH_IN + 2;
const NEAR = [-1, 1, -SIZE, SIZE];
const ROW = SIZE * 4;
type Rect = [number, number, number, number];
const inset = (r: Rect, d: number): Rect => [r[0] + d, r[1] + d, r[2] - d, r[3] - d];
const around = (r: Rect | null): Rect[] => {
  if (!r) return [[0, 0, SIZE, SIZE]];
  const [i0, j0, i1, j1] = r, out: Rect[] = [[0, 0, SIZE, j0], [0, j1, SIZE, SIZE], [0, j0, i0, j1], [i1, j0, SIZE, j1]];
  return out.filter((q) => q[0] < q[2] && q[1] < q[3]);
};

function carry(a: Float32Array, [i0, j0, i1, j1]: Rect, di: number, dj: number) {
  const back = dj < 0 || (dj === 0 && di < 0);
  for (let n = 0; n < j1 - j0; n++) {
    const j = back ? j1 - 1 - n : j0 + n, from = (j + dj) * ROW + (i0 + di) * 4;
    a.copyWithin(j * ROW + i0 * 4, from, from + (i1 - i0) * 4);
  }
}

function blurAcross(src: Float32Array, dst: Float32Array, [i0, j0, i1, j1]: Rect) {
  for (let j = j0; j < j1; j++) {
    const a = j * ROW, e = a + ROW - 4;
    if (i0 === 0) for (let k = a; k < a + 4; k++) dst[k] = (src[k] + 2 * src[k] + src[k + 4]) * 0.25;
    const end = a + Math.min(i1, SIZE - 1) * 4;
    for (let k = a + Math.max(i0, 1) * 4; k < end; k++) dst[k] = (src[k - 4] + 2 * src[k] + src[k + 4]) * 0.25;
    if (i1 === SIZE) for (let k = e; k < e + 4; k++) dst[k] = (src[k - 4] + 2 * src[k] + src[k]) * 0.25;
  }
}

function blurDown(src: Float32Array, dst: Float32Array, [i0, j0, i1, j1]: Rect) {
  for (let j = j0; j < j1; j++) {
    const u = j > 0 ? -ROW : 0, d = j < SIZE - 1 ? ROW : 0, end = j * ROW + i1 * 4;
    for (let k = j * ROW + i0 * 4; k < end; k++) dst[k] = (src[k + u] + 2 * src[k] + src[k + d]) * 0.25;
  }
}
const under = (y: number, end: number) => Math.min(1, Math.max(0, (end - y) / (end * 0.6)));
const shape = (t: number, r: number) => { r = Math.min(0.97, Math.max(0.03, r)); return Math.min(0.93, Math.max(0.1, (r * t) / ((1 - t) * (1 - r) + r * t))); };

function fold(b: number, H: number, m: number, c: number, end: number, H2: number) {
  const all = 1 - (1 - b) * (1 - c), y = H2 * 0.45;
  const left = 1 - (1 - b * falloff(Math.min(1, y / H), m)) * (1 - c * under(y, end));
  return shape(0.45, left / all);
}

export class Visibility {
  readonly shade = new Float32Array(SIZE * SIZE * 4);
  readonly rise = new Float32Array(SIZE * SIZE * 4);
  private tmp = new Float32Array(SIZE * SIZE * 4);
  private front = new Int32Array(SIZE * SIZE);
  private whole = false;
  private raw = [new Float32Array(SIZE * SIZE * 4), new Float32Array(SIZE * SIZE * 4)];
  private spare = [new Float32Array(SIZE * SIZE * 4), new Float32Array(SIZE * SIZE * 4)];
  private done = [0, 0, 0];
  private open = new Uint8Array(SIZE * SIZE);
  private seen = new Float32Array(DIRS * 4);
  private city: City;
  private up = 0; private side = 0; private gx = 0; private gz = 0; private peak = 0;

  private canopy: Canopy;
  constructor(city: City, canopy: Canopy) { this.city = city; this.canopy = canopy; }

  private march(k: number, y: number) {
    const top = this.city.top, far = this.city.far, seen = this.seen;
    let up = 0, side = 0, gx = 0, gz = 0, peak = 0, wsum = 1e-4;
    for (let d = 0; d < DIRS; d++) {
      let s = 0, h = 0, inv = 0, tall = 0, tinv = 0;
      const o0 = d * STEPS;
      for (let n = 0; n < STEPS; n++) {
        const o = o0 + n, dh = (n < FAR ? top : far)[k + offs[o]] - y;
        if (dh <= 0) continue;
        const q = dh * invDist[o];
        if (q > s) { s = q; h = dh; inv = invDist[o]; }
        if (dh > tall) { tall = dh; tinv = invDist[o]; }
      }
      const w = d * 4;
      seen[w] = h; seen[w + 1] = inv; seen[w + 2] = tall; seen[w + 3] = tinv;
      if (s <= 0) continue;
      const b = blockSide(s);
      up += blockUp(s); side += b; gx += b * dirX[d]; gz += b * dirZ[d];
      peak += b * h * h; wsum += b * h;
    }
    this.up = up / DIRS; this.side = side / DIRS; this.gx = gx * LEAN; this.gz = gz * LEAN; this.peak = 1.15 * (peak / wsum);
  }

  private higher(climb: number) {
    const seen = this.seen;
    let up = 0, side = 0;
    for (let w = 0; w < DIRS * 4; w += 4) {
      const s = Math.max((seen[w] - climb) * seen[w + 1], (seen[w + 2] - climb) * seen[w + 3]);
      if (s > 0) { up += blockUp(s); side += blockSide(s); }
    }
    this.up = up / DIRS; this.side = side / DIRS;
  }

  private cell(k: number, o: number, S: Float32Array, R: Float32Array) {
    const { ground, floor, solid } = this.city, y = ground[k] + EYE;
    const lift = solid[k] ? floor[k] - ground[k] : 0;
    this.march(k, y + lift);
    let up = this.up, side = this.side, gx = this.gx, gz = this.gz, H = lift + Math.max(this.peak, 2);
    R[o] = y; R[o + 1] = H; R[o + 2] = 0.4; R[o + 3] = 0.6;
    if (side < 0.005) { up = side = gx = gz = 0; }
    else if (lift > 0) {
      const g = 1 / Math.max(falloff(lift / H, HIGH), 0.2);
      R[o + 2] = R[o + 3] = HIGH;
      up *= g; side *= g; gx *= g; gz *= g;
    } else {
      this.higher(H / 2);
      R[o + 2] = bend(up, this.up); R[o + 3] = bend(side, this.side);
    }
    const over = lift > 0 ? 0 : this.canopy.shade[k];
    if (over > 0.01) {
      const end = Math.max(1.5, this.canopy.end[k] - EYE), cs = over * 0.75;
      const H2 = side < 0.5 * cs ? Math.max(end, Math.min(H, end * 1.6)) : Math.max(H, end);
      R[o + 1] = H2;
      R[o + 2] = fold(up, H, R[o + 2], over, end, H2); R[o + 3] = fold(side, H, R[o + 3], cs, end, H2);
      up = 1 - (1 - up) * (1 - over); side = 1 - (1 - side) * (1 - cs); gx *= 1 - cs; gz *= 1 - cs;
    }
    S[o] = up; S[o + 1] = side; S[o + 2] = gx; S[o + 3] = gz;
  }

  forget() { this.done[2] = 0; }

  *solve() {
    const { solid, g } = this.city, row = ROW;
    const ci = Math.round(g.x0 / CELL), cj = Math.round(g.z0 / CELL);
    const [pi, pj, rows] = this.done, di = ci - pi, dj = cj - pj;
    const [oldS, oldR] = this.raw;
    this.raw = this.spare; this.spare = [oldS, oldR];
    const [rawS, rawR] = this.raw;
    const whole = this.whole;
    this.whole = false;
    this.done = [ci, cj, 0];
    const i0 = Math.max(0, -di), i1 = Math.min(SIZE, SIZE - di);
    for (let j = 0; j < SIZE; j++) {
      const q = j + dj, same = q >= 0 && q < rows && i0 < i1;
      if (same) {
        rawS.set(oldS.subarray(q * row + (i0 + di) * 4, q * row + (i1 + di) * 4), j * row + i0 * 4);
        rawR.set(oldR.subarray(q * row + (i0 + di) * 4, q * row + (i1 + di) * 4), j * row + i0 * 4);
      }
      for (let i = 0; i < SIZE; i++) {
        if (same && i === i0) { i = i1 - 1; continue; }
        this.cell(wide(i, j), (j * SIZE + i) * 4, rawS, rawR);
      }
      this.done[2] = j + 1;
      if ((j & 3) === 3) yield;
    }
    let kept: Rect | null = null;
    if (whole && rows === SIZE) {
      const r = inset([i0, Math.max(0, -dj), i1, Math.min(SIZE, SIZE - dj)], RIM);
      if (r[2] - r[0] > 2 * RIM && r[3] - r[1] > 2 * RIM) kept = r;
    }
    const middle = kept && inset(kept, 1 + REACH_IN);
    const fresh = around(kept), halo = around(kept && inset(kept, 1)), source = around(middle);
    const S = oldS, R = oldR, K = this.open, front = this.front;
    for (const [a, b, c, d] of source) for (let j = b; j < d; j++) {
      const o = j * row + a * 4, e = j * row + c * 4, k = wide(0, j);
      S.set(rawS.subarray(o, e), o); R.set(rawR.subarray(o, e), o);
      for (let i = a; i < c; i++) K[j * SIZE + i] = solid[k + i] ? 0 : 1;
    }
    if (middle) {
      const [a, b, c, d] = middle;
      K.fill(4, b * SIZE + a, b * SIZE + c); K.fill(4, (d - 1) * SIZE + a, (d - 1) * SIZE + c);
      for (let j = b; j < d; j++) K[j * SIZE + a] = K[j * SIZE + c - 1] = 4;
    }
    let count = 0;
    for (const [i0, j0, i1, j1] of source) {
      const a = Math.max(1, i0), c = Math.min(SIZE - 1, i1), d = Math.min(SIZE - 1, j1);
      for (let j = Math.max(1, j0); j < d; j++) for (let n = j * SIZE + a, e = j * SIZE + c; n < e; n++) {
        if (!K[n] && ((K[n - 1] | K[n + 1] | K[n - SIZE] | K[n + SIZE]) & 1)) front[count++] = n;
      }
    }
    yield;
    for (let r = 0; r < REACH_IN && count; r++) { count = this.reachIn(S, R, count, r < REACH_IN - 1); yield; }
    if (kept) { carry(this.shade, kept, di, dj); carry(this.rise, kept, di, dj); }
    for (let m = 0; m < 2; m++) {
      const out = m ? this.rise : this.shade, W = m ? R : S;
      for (const r of halo) for (let j = r[1]; j < r[3]; j += 64) { blurAcross(W, this.tmp, [r[0], j, r[2], Math.min(r[3], j + 64)]); yield; }
      for (const r of fresh) for (let j = r[1]; j < r[3]; j += 64) { blurDown(this.tmp, out, [r[0], j, r[2], Math.min(r[3], j + 64)]); yield; }
    }
    this.whole = true;
  }

  private reachIn(S: Float32Array, R: Float32Array, count: number, more: boolean) {
    const K = this.open, F = this.front;
    for (let f = 0; f < count; f++) {
      const n = F[f], o = n * 4;
      let got = 0;
      for (let e = 0; e < 4; e++) {
        const q = n + NEAR[e];
        if (K[q] !== 1) continue;
        const w = 1 / ++got, p = q * 4;
        for (let c = 0; c < 4; c++) S[o + c] += (S[p + c] - S[o + c]) * w;
        for (let c = 1; c < 4; c++) R[o + c] += (R[p + c] - R[o + c]) * w;
      }
      K[n] = 2;
    }
    for (let f = 0; f < count; f++) K[F[f]] = 1;
    if (!more) return 0;
    let end = count;
    for (let f = 0; f < count; f++) for (let e = 0; e < 4; e++) {
      const q = F[f] + NEAR[e];
      if (K[q]) continue;
      const i = q % SIZE;
      if (i === 0 || i === SIZE - 1 || q < SIZE || q >= SIZE * (SIZE - 1)) continue;
      K[q] = 3; F[end++] = q;
    }
    for (let f = count; f < end; f++) K[F[f]] = 0;
    F.copyWithin(0, count, end);
    return end - count;
  }
}
