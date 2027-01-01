
import type { Any } from './api.ts';

export interface Shield { x0: number; z0: number; cell: number; w: number; h: number; data: Float32Array; box: number[] }
interface Packed { data: Float32Array; lo: [number, number, number]; hi: [number, number, number]; count: number }
interface Volume { x0: number; z0: number; cell: number; w: number; h: number; data: Float32Array }

const earth = (f: number) => f === 2 || f === 5 || (f >= 16 && f <= 19) || f === 174 || f === 175;

export function shieldPits<T extends Packed>(P: T, S: Shield | null): T {
  if (!S) return P;
  const b = S.box;
  if (b[0] > P.hi[0] || b[3] < P.lo[0] || b[1] > P.hi[1] || b[4] < P.lo[1] || b[2] > P.hi[2] || b[5] < P.lo[2]) return P;
  const n = P.data.length, out = new Float32Array(n + 8 + S.data.length);
  out.set(P.data); out[11] = n / 4;
  out.set([S.x0, S.z0, 1 / S.cell, S.w, S.h, 0, 0, 0], n);
  out.set(S.data, n + 8);
  return { ...P, data: out };
}

export function shielded(d: Float32Array, x: number, y: number, z: number, family: number) {
  const o = d[11] * 4;
  if (!o || earth(family)) return false;
  const i = Math.floor((x - d[o]) * d[o + 2]), j = Math.floor((z - d[o + 1]) * d[o + 2]);
  if (i < 0 || j < 0 || i >= d[o + 3] || j >= d[o + 4]) return false;
  const k = o + 8 + (j * d[o + 3] + i) * 4;
  return y >= d[k] && y <= d[k + 1] && !(y >= d[k + 2] && y <= d[k + 3]);
}

export const SHIELD_WGSL =   `
fn porchKept(w: vec3f, f: i32) -> bool {
  let o = u32(P[2].w);
  if (o == 0u || f == 2 || f == 5 || (f >= 16 && f <= 19) || f == 174 || f == 175) { return false; }
  let a = P[o]; let n = vec2f(a.w, P[o + 1u].x);
  let c = floor((w.xz - a.xy) * a.z);
  if (any(c < vec2f(0.0)) || any(c >= n)) { return false; }
  let v = P[o + 2u + u32(c.y) * u32(a.w) + u32(c.x)];
  return w.y >= v.x && w.y <= v.y && !(w.y >= v.z && w.y <= v.w);
}`;

export function shieldMask(V: Volume, S: Shield): Float32Array | null {
  const i0 = Math.max(0, Math.floor((S.box[0] - V.x0) / V.cell)), i1 = Math.min(V.w - 1, Math.floor((S.box[3] - V.x0) / V.cell));
  const j0 = Math.max(0, Math.floor((S.box[2] - V.z0) / V.cell)), j1 = Math.min(V.h - 1, Math.floor((S.box[5] - V.z0) / V.cell));
  let out: Float32Array | null = null;
  const D = V.data, K = S.data;
  for (let j = j0; j <= j1; j++) {
    const b = Math.floor((V.z0 + (j + 0.5) * V.cell - S.z0) / S.cell);
    if (b < 0 || b >= S.h) continue;
    for (let i = i0; i <= i1; i++) {
      const o = (j * V.w + i) * 4;
      if (!(D[o + 2] > 0)) continue;
      const a = Math.floor((V.x0 + (i + 0.5) * V.cell - S.x0) / S.cell);
      if (a < 0 || a >= S.w) continue;
      const k = (b * S.w + a) * 4, lo = D[o], hi = D[o + 1], s0 = K[k], s1 = K[k + 1], c0 = K[k + 2], c1 = K[k + 3];
      if (s0 > s1 || s1 < lo || s0 > hi) continue;
      let m0 = 1, m1 = 0;
      if (c0 <= c1 && c1 >= lo && c0 <= hi) { m0 = Math.max(lo, c0); m1 = Math.min(hi, c1); }
      else if (lo < s0 && s0 - lo >= hi - s1) { m0 = lo; m1 = s0; }
      else if (hi > s1) { m0 = s1; m1 = hi; }
      out ??= D.slice();
      if (m0 < m1) { out[o] = m0; out[o + 1] = m1; } else out[o + 2] = 0;
    }
  }
  return out;
}

export class Masks {
  readonly stats = { pits: false, mask: false };
  private S: Shield | null = null;
  private of: Shield | null = null;
  private vol: Volume | null = null;
  private buf: GPUBuffer | null = null;
  private dev: GPUDevice | null = null;
  private seen = new WeakSet<GPUBuffer>();

  follow(S: Shield | null, I: Any, C: Any) {
    if (S !== this.S) { this.S = S; C?.spare?.(S); this.stats.pits = !!S && typeof C?.spare === 'function'; }
    const vol: Volume | null = I?.vol ?? null, buf: GPUBuffer | null = I?.cells ?? null;
    if (vol === this.vol && buf === this.buf && S === this.of) return;
    this.back();
    this.vol = vol; this.buf = buf; this.of = S;
    if (!S || !vol || !buf || !I.dev) return;
    const data = shieldMask(vol, S);
    if (!data) return;
    this.dev = I.dev;
    if (!this.seen.has(buf)) {
      this.seen.add(buf);
      const end = buf.destroy;
      buf.destroy = () => { if (this.buf === buf) { this.back(); this.buf = null; } end.call(buf); };
    }
    this.write(buf, data);
    this.stats.mask = true;
  }

  private back() {
    if (this.stats.mask && this.buf && this.vol) this.write(this.buf, this.vol.data);
    this.stats.mask = false;
  }

  private write(buf: GPUBuffer, data: Float32Array) { this.dev?.queue.writeBuffer(buf, 0, data.buffer as ArrayBuffer, data.byteOffset, data.byteLength); }
}
