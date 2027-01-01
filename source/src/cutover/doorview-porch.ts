
import { mended } from '../modules/interiors/hillclimb/walkin-dvfloor.ts';
import { SIZE } from '../modules/render/features/windowview/model.ts';
import type { Shield } from './walkin-exit-cutview-shield.ts';

export const LIFT = 0.56;
export const COMES = 0.3;
export const BELOW = 1.5, ABOVE = 1.5, TALL = 8;
const TILE = SIZE * SIZE * 4;
export const limitOf = (y: number, height: number): [number, number] => [y - BELOW, y + Math.min(TALL, Math.max(3.5, height || 0)) + ABOVE];

export interface Packed { data: Uint8Array; x0: number; z0: number; cell: number; y0: number; span: number }

export function pack(S: Shield, [y0, y1]: [number, number]): Packed {
  const k = Math.max(1, Math.ceil(Math.max(S.w, S.h) / SIZE)), D = S.data, span = y1 - y0, step = span / 63;
  const down = (y: number) => Math.max(0, Math.min(63, Math.floor((y - y0) / step)));
  const up = (y: number) => Math.max(0, Math.min(63, Math.ceil((y - y0) / step)));
  const data = new Uint8Array(TILE);
  const put = (o: number, lo: number, hi: number, c0: number, c1: number) => {
    data[o] = lo | ((c0 & 3) << 6); data[o + 1] = hi | (((c0 >> 2) & 3) << 6); data[o + 2] = c1 | ((c0 >> 4) << 6);
  };
  for (let o = 0; o < TILE; o += 4) put(o, 63, 0, 63, 0);
  for (let j = 0; j * k < S.h; j++) for (let i = 0; i * k < S.w; i++) {
    let lo = Infinity, hi = -Infinity, c0 = -Infinity, c1 = Infinity;
    for (let b = j * k; b < Math.min(S.h, j * k + k); b++) for (let a = i * k; a < Math.min(S.w, i * k + k); a++) {
      const o = (b * S.w + a) * 4, l = Math.max(D[o], y0), t = Math.min(D[o + 1], y1);
      if (l > t || (D[o + 2] <= l && D[o + 3] >= t)) continue;
      lo = Math.min(lo, l); hi = Math.max(hi, t);
      if (D[o + 2] > D[o + 3] || D[o + 3] < l || D[o + 2] > t) { c0 = Infinity; c1 = -Infinity; }
      else { c0 = Math.max(c0, D[o + 2]); c1 = Math.min(c1, D[o + 3]); }
    }
    if (lo > hi) continue;
    if (c0 <= c1 && c0 <= lo) { lo = c1; c0 = Infinity; }
    else if (c0 <= c1 && c1 >= hi) { hi = c0; c0 = Infinity; }
    const u = c0 <= c1 ? up(c0) : 63, v = c0 <= c1 ? down(c1) : 0;
    put((j * SIZE + i) * 4, down(lo), up(hi), u <= v ? u : 63, u <= v ? v : 0);
  }
  return { data, x0: S.x0, z0: S.z0, cell: S.cell * k, y0, span };
}

export function keeps(P: Packed, x: number, y: number, z: number) {
  const i = Math.floor((x - P.x0) / P.cell), j = Math.floor((z - P.z0) / P.cell);
  if (i < 0 || j < 0 || i >= SIZE || j >= SIZE) return false;
  const o = (j * SIZE + i) * 4, t = ((y - P.y0) / P.span) * 63, d = P.data;
  const lo = d[o] & 63, hi = d[o + 1] & 63, c0 = (d[o] >> 6) + (d[o + 1] >> 6) * 4 + (d[o + 2] >> 6) * 16, c1 = d[o + 2] & 63;
  return t >= lo && t <= hi && !(t >= c0 && t <= c1);
}

export class PorchLoan {
  private shield: () => Shield | null;
  private was = new Uint8Array(TILE);
  private held: Packed | null = null;
  private of: Shield | null = null;
  private t = 0;
  packed: Packed | null = null;
  readonly stats = { packed: 0, written: 0, ms: 0, worstMs: 0, on: false };

  constructor(shield: () => Shield | null) { this.shield = shield; }

  get idle() { return !this.held && !this.shield(); }

  follow(half: Uint8Array, on: boolean, snap: boolean, dt: number, y: number, height: number, id: string | null | undefined, changed: () => void) {
    const S = on && mended(id) ? this.shield() : null;
    if (!S) {
      if (this.held) { half.set(this.was); this.held = null; changed(); }
      this.t = 0; this.stats.on = false;
      return 0;
    }
    const lim = limitOf(y, height);
    if (S !== this.of || !this.packed || this.packed.y0 !== lim[0] || this.packed.span !== lim[1] - lim[0]) {
      const t0 = performance.now();
      this.packed = pack(S, lim); this.of = S;
      const ms = performance.now() - t0;
      this.stats.packed++; this.stats.ms += ms; this.stats.worstMs = Math.max(this.stats.worstMs, ms);
    }
    if (this.held !== this.packed) {
      if (!this.held) this.was.set(half);
      half.set(this.packed.data);
      this.held = this.packed;
      this.stats.written++;
      changed();
    }
    this.t = snap ? 1 : Math.min(1, this.t + dt / COMES);
    this.stats.on = true;
    return LIFT * this.t;
  }
}
