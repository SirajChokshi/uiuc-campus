import { Quaternion, Vector3 } from 'three/webgpu';
import type { Part } from '../../../detail/bind.ts';
import { CHEST, HIPS, SPINE, shin, thigh } from '../../../rig.ts';

const SLICE = 0.03, AROUND = 16;

export interface Shell {
  bone: number;
  x: number; z: number; y0: number; n: number;
  r: Float32Array;
}

const SHELLS = [HIPS, SPINE, CHEST, thigh(0), thigh(1), shin(0), shin(1)];

export function dominant(p: Part, i: number) {
  let b = p.B[i * 4], w = p.W[i * 4];
  for (let c = 1; c < 4; c++) if (p.W[i * 4 + c] > w) { w = p.W[i * 4 + c]; b = p.B[i * 4 + c]; }
  return b;
}

export function shells(parts: Part[], rest: Vector3[]): Shell[] {
  const pts = SHELLS.map(() => [] as number[]);
  const slot = new Int8Array(24).fill(-1);
  SHELLS.forEach((b, i) => (slot[b] = i));
  for (const p of parts) {
    if (p.kind !== 'body') continue;
    for (let i = 0; i < p.n; i++) {
      for (let c = i * 4; c < i * 4 + 4; c++) {
        if (p.W[c] < 0.3) continue;
        const s = slot[p.B[c]];
        if (s >= 0) pts[s].push(p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]);
      }
    }
  }
  return SHELLS.map((bone, s) => {
    const P = pts[s], o = rest[bone];
    let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < P.length; i += 3) { lo = Math.min(lo, P[i]); hi = Math.max(hi, P[i]); }
    if (lo > hi) return { bone, x: o.x, z: o.z, y0: o.y, n: 0, r: new Float32Array(0) };
    const n = Math.min(40, Math.floor((hi - lo) / SLICE) + 1);
    const r = new Float32Array(n * AROUND);
    for (let i = 0; i < P.length; i += 3) {
      const k = Math.min(n - 1, Math.floor((P[i + 1] - lo) / SLICE));
      const dx = P[i] - o.x, dz = P[i + 2] - o.z, d = Math.hypot(dx, dz);
      const a = Math.floor(((Math.atan2(dz, dx) / (2 * Math.PI)) + 1) * AROUND) % AROUND;
      const c = k * AROUND + a;
      if (d > r[c]) r[c] = d;
    }
    for (let k = 0; k < n; k++) {
      const row = r.subarray(k * AROUND, (k + 1) * AROUND);
      const have = Array.from(row.keys()).filter((a) => row[a] > 0);
      if (have.length < 3 || have.length === AROUND) continue;
      for (let i = 0; i < have.length; i++) {
        const a = have[i], b = have[(i + 1) % have.length], span = (b - a + AROUND) % AROUND || AROUND;
        if (span > 6) continue;
        for (let t = 1; t < span; t++) row[(a + t) % AROUND] = row[a] + (row[b] - row[a]) * (t / span);
      }
    }
    for (let a = 0; a < AROUND; a++) {
      let last = -1;
      for (let k = 0; k < n; k++) {
        const v = r[k * AROUND + a];
        if (!v) continue;
        if (last >= 0) for (let t = last + 1; t < k; t++) r[t * AROUND + a] = r[last * AROUND + a] + (v - r[last * AROUND + a]) * ((t - last) / (k - last));
        last = k;
      }
    }
    return { bone, x: o.x, z: o.z, y0: lo, n, r };
  });
}

export function radius(S: Shell, y: number, dx: number, dz: number) {
  const k = Math.floor((y - S.y0) / SLICE);
  if (k < 0 || k >= S.n) return 0;
  const u = ((Math.atan2(dz, dx) / (2 * Math.PI)) + 1) * AROUND - 0.5;
  const a = Math.floor(u), t = u - a;
  const r0 = S.r[k * AROUND + ((a + AROUND) % AROUND)], r1 = S.r[k * AROUND + ((a + 1 + AROUND) % AROUND)];
  return r0 && r1 ? r0 + (r1 - r0) * t : Math.max(r0, r1);
}

export class Placed {
  readonly q = SHELLS.map(() => new Quaternion());
  readonly t = SHELLS.map(() => new Vector3());
  private v = new Vector3();
  list: Shell[] = [];
  set(list: Shell[], T: Float32Array, out: number) {
    this.list = list;
    for (let i = 0; i < list.length; i++) {
      const o = out + list[i].bone * 8;
      this.q[i].fromArray(T, o).invert();
      this.t[i].fromArray(T, o + 4);
    }
  }
  gap(p: Vector3, only = -1, side = -1) {
    let best = 1;
    for (let i = 0; i < this.list.length; i++) {
      const S = this.list[i];
      if (!S.n || (only >= 0 && S.bone !== only)) continue;
      if (side >= 0 && i >= 3 && (i - 3) % 2 !== side) continue;
      const v = this.v.subVectors(p, this.t[i]).applyQuaternion(this.q[i]);
      const dx = v.x - S.x, dz = v.z - S.z, r = radius(S, v.y, dx, dz);
      if (!r) continue;
      const g = Math.hypot(dx, dz) - r;
      if (g < best) best = g;
    }
    return best;
  }
}
