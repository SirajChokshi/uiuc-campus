import type { Part } from '../model.ts';
import type { SeatSpot } from './measure.ts';
import { Bundle, soup, type Soup } from './rays.ts';

const STEP = 0.02;
const AROUND = [0.04, 0.08, 0.14].flatMap((r) => [[r, 0], [-r, 0], [0, r], [0, -r]]);

class Shell {
  readonly hi: Float32Array; readonly lo: Float32Array; private B: Bundle;
  constructor(S: Soup, u: number, v: number, w: number, u0: number, u1: number, v0: number, v1: number, most = 99, shift = 0) {
    const B = (this.B = new Bundle(S, u, v, w, u0 + 0.007, u1 + 0.007, v0 + 0.009, v1 + 0.009, STEP));
    this.hi = new Float32Array(B.nu * B.nv).fill(-Infinity); this.lo = new Float32Array(B.nu * B.nv).fill(Infinity);
    for (let c = 0; c < this.hi.length; c++) for (let h = B.start[c]; h < B.start[c + 1]; h++) {
      const d = B.d[h];
      if (Math.abs(d + shift) > most) continue;
      if (d > this.hi[c]) this.hi[c] = d; if (d < this.lo[c]) this.lo[c] = d;
    }
  }
  widen() {
    const { nu, nv } = this.B;
    for (const [A, d] of [[this.hi, 1], [this.lo, -1]] as const) {
      const src = A.slice();
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const i1 = Math.min(nu - 1, i + 1), j1 = Math.min(nv - 1, j + 1);
        A[j * nu + i] = d * Math.max(d * src[j * nu + i], d * src[j * nu + i1], d * src[j1 * nu + i], d * src[j1 * nu + i1]);
      }
    }
    return this;
  }
  out(u: number, v: number, dir: 1 | -1) {
    const B = this.B;
    let i = Math.floor((u - B.u0) / STEP), j = Math.floor((v - B.v0) / STEP);
    i = i < 0 ? 0 : i >= B.nu ? B.nu - 1 : i; j = j < 0 ? 0 : j >= B.nv ? B.nv - 1 : j;
    return dir * (dir > 0 ? this.hi : this.lo)[j * B.nu + i];
  }
}

export interface Exposure { roof: number; floor: number; side: number; ends: number }

export function shellOf(parts: Part[], s: SeatSpot, open: boolean, half: number) {
  const S = soup(parts, s, [-0.6, -9, -1.5], [0.6, 9, 1]);
  const wide = soup(parts, s, [-20, -1.2, -1.5], [20, 1.6, 1]), long = soup(parts, s, [-0.45, -1.2, -30], [0.45, 1.6, 30]);
  const c = Math.cos(s.yaw), straight = Math.abs(c) > 0.5;
  const Y = new Shell(S, 0, 2, 1, -0.6, 0.6, -1.5, 1).widen(), X = new Shell(wide, 2, 1, 0, -1.5, 1, -0.8, 1.3, straight ? half + 0.06 : 99, s.at[0] * Math.sign(c)).widen(), Z = new Shell(long, 0, 1, 2, -0.42, 0.42, -0.4, 1.3).widen();
  const edgeOf = (A: Float32Array, d: number) => { const a = [...A].map((x) => x * d).filter((x) => Number.isFinite(x) && x > 0.12).sort((p, q) => p - q); return a[Math.floor(a.length * 0.8)] ?? 0; };
  const far = [edgeOf(X.lo, -1), edgeOf(X.hi, 1)];
  return (P: Float32Array): Exposure => {
    const o = { roof: 0, floor: 0, side: 0, ends: 0 };
    for (let i = 0; i < P.length; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      let m = Y.out(x, z, 1);
      if (!open && y > 0.3 && m > -Infinity) o.roof = Math.max(o.roof, y - m);
      o.floor = Math.max(o.floor, -s.at[1] - y);
      m = Y.out(x, z, -1);
      if (m > 0.05 && -y - m > o.floor) {
        let low = m, lip = m;
        for (const [a, b] of AROUND) { const q = Y.out(x + a, z + b, -1); if (q > low) low = q; if (Math.abs(a) + Math.abs(b) < 0.05 && q > lip) lip = q; }
        if (low - m < 0.15) o.floor = Math.max(o.floor, -y - lip);
      }
      for (const d of [1, -1] as const) {
        m = X.out(z, y, d);
        if (m > 0.25 && (!straight || m > far[d > 0 ? 1 : 0] - 0.4)) o.side = Math.max(o.side, d * x - m);
        m = Z.out(x, y, d);
        if (m > (d > 0 && y > 0.5 ? -0.3 : 0.2) && !(open && y > 0.3)) o.ends = Math.max(o.ends, d * z - m);
      }
    }
    return o;
  };
}
