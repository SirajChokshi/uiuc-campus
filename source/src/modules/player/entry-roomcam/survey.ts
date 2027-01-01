
export interface P3 { x: number; y: number; z: number }
export type Cast = (from: P3, dir: P3, dist: number) => number;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const ramp = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export const N = 32, STEP = (2 * Math.PI) / N;
export const IDEAL = 1;
export const WIDE = 1.35;
export const GOOD = 2, SHORT = 1.1;

export function apart(lx: number, lz: number, fx: number, fz: number) {
  const a = Math.hypot(lx, lz), b = Math.hypot(fx - lx, fz - lz), far = b >= a, L = Math.max(a, b);
  if (L < 1e-3) return 0;
  const ux = (far ? fx : 0) - lx, uz = (far ? fz : 0) - lz, nx = (far ? 0 : fx) - lx, nz = (far ? 0 : fz) - lz;
  return nx * ux + nz * uz <= 0 ? 9 : Math.abs(nx * uz - nz * ux) / L;
}

export const gapAt = (off: number, len: number, span: number) => apart(Math.sin(off) * len, Math.cos(off) * len, 0, -span);

export function worth(off: number, len: number, span: number) {
  const w = Math.abs(off), L = Math.max(len, 0.3), gap = gapAt(off, L, span);
  const near = Math.hypot(Math.sin(off) * L, Math.cos(off) * L + span);
  return 6 * ramp(0.1, 0.6, gap) + 6 * Math.min(gap, 0.6) + 2 * Math.min(len, GOOD) + 0.6 * Math.max(0, len - GOOD) + 5 * ramp(0.8, SHORT + 0.1, len)
    - 1.2 * Math.abs(w - IDEAL) - 5 * Math.max(0, w - WIDE) - 14 * Math.max(0, w - 1.8) - 6 * (1 - ramp(0.6, 1.2, near));
}

export class Survey {
  readonly raw = new Float32Array(N);
  readonly safe = new Float32Array(N);
  readonly waist = new Float32Array(N);
  private w: P3 = { x: 0, y: 0, z: 0 };
  private d: P3 = { x: 0, y: 0, z: 0 };

  reach(clear: Cast, o: P3, t: number, len: number, k: number) {
    const L = Math.hypot(1, k), d = this.d;
    d.x = Math.sin(t) / L; d.y = k / L; d.z = Math.cos(t) / L;
    return clear(o, d, len * L) / L;
  }

  private next = N;
  private mid = 0; private arc = 4; private len = 2; private k = 0;
  private o: P3 = { x: 0, y: 0, z: 0 };

  begin(o: P3, len: number, k: number, mid: number, arc: number) {
    this.o.x = o.x; this.o.y = o.y; this.o.z = o.z;
    this.len = len; this.k = k; this.mid = mid; this.arc = arc; this.next = 0;
  }

  work(clear: Cast, door: Cast, sight: Cast, most: number) {
    for (; this.next < N; this.next++) {
      const t = this.next * STEP;
      if (Math.abs(wrap(t - this.mid)) > this.arc + 2 * STEP) { this.raw[this.next] = 0; continue; }
      if (most-- <= 0) return false;
      const r = (this.raw[this.next] = this.inside(clear, door, this.o, t, this.len, this.k));
      this.waist[this.next] = r;
      if (r > SHORT) {
        const w = this.w, d = this.d;
        w.x = this.o.x; w.y = this.o.y - 0.75; w.z = this.o.z; d.x = Math.sin(t); d.y = 0; d.z = Math.cos(t);
        this.waist[this.next] = sight(w, d, r);
      }
    }
    for (let i = 0; i < N; i++) {
      const r = this.raw[i], side = Math.min(this.raw[(i + N - 1) % N], this.raw[(i + 1) % N]);
      this.safe[i] = Math.min(r, Math.max(side + 0.4, r * 0.8));
    }
    return true;
  }

  inside(clear: Cast, door: Cast, o: P3, t: number, len: number, k: number) {
    const r = this.reach(clear, o, t, len, k);
    if (r < 1.5) return r;
    const d = this.d; d.x = Math.sin(t); d.y = 0; d.z = Math.cos(t);
    const at = door(o, d, r);
    return at > 1.4 ? Math.min(r, Math.max(1.6, at - 0.25)) : r;
  }

  use(t: number, len: number) {
    const i = ((Math.round(t / STEP) % N) + N) % N, w = this.waist[i] - 0.2;
    return w >= 1.5 && w < len ? w : len;
  }
  over(t: number, len: number) { return this.waist[((Math.round(t / STEP) % N) + N) % N] < len - 0.2; }

  at(t: number, safe = true) {
    const x = (((t / STEP) % N) + N) % N, i = Math.floor(x) % N, A = safe ? this.safe : this.raw;
    return A[i] + (A[(i + 1) % N] - A[i]) * (x - Math.floor(x));
  }

  low(from: number, to: number) {
    const turn = wrap(to - from), n = Math.ceil(Math.abs(turn) / STEP);
    let low = 9;
    for (let i = 1; i < n; i++) low = Math.min(low, this.at(from + (turn * i) / n, false));
    return low;
  }

  sees(sight: Cast, a: P3, x: number, y: number, z: number) {
    const d = this.d, L = Math.hypot(x - a.x, y - a.y, z - a.z);
    if (L < 0.3) return true;
    d.x = (x - a.x) / L; d.y = (y - a.y) / L; d.z = (z - a.z) / L;
    return sight(a, d, L) >= L - 0.15;
  }
}
