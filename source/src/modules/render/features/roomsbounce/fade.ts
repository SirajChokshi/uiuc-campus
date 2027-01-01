
export const CROSSFADE = 1;
const EVERY = 1 / 30;

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);

export function toHalf(v: number) {
  f32[0] = v;
  const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 0xff) - 112;
  if (e <= 0) return e < -10 ? s : s | (((x & 0x7fffff) | 0x800000) >>> (14 - e));
  return e >= 31 ? s | 0x7bff : s | (e << 10) | ((x >>> 13) & 0x3ff);
}

export class Crossfade {
  readonly out: Uint16Array;
  readonly next: Float32Array;
  private from: Float32Array;
  private to: Float32Array;
  private moved: Int32Array;
  private count = 0;
  private t = 1;
  private wait = 0;

  constructor(n: number) {
    this.out = new Uint16Array(n); this.next = new Float32Array(n);
    this.from = new Float32Array(n); this.to = new Float32Array(n); this.moved = new Int32Array(n);
  }

  get easing() { return this.t < 1; }

  private get share() { const t = this.t; return t * t * (3 - 2 * t); }

  commit(cut: boolean) {
    const { from, to, next, moved, out } = this;
    if (cut) {
      to.set(next); from.set(next);
      for (let i = 0; i < next.length; i++) out[i] = toHalf(next[i]);
      this.count = 0; this.t = 1;
      return;
    }
    const m = this.share;
    for (let j = 0; j < this.count; j++) { const i = moved[j]; from[i] += (to[i] - from[i]) * m; }
    to.set(next);
    let c = 0;
    for (let i = 0; i < next.length; i++) {
      if (from[i] === to[i]) continue;
      if (Math.abs(from[i] - to[i]) < 1e-4) { from[i] = to[i]; out[i] = toHalf(to[i]); continue; }
      moved[c++] = i;
    }
    this.count = c; this.t = c ? 0 : 1; this.wait = 0;
  }

  shift(di: number, dj: number, side: number, cols: number) {
    const { from, to, moved, out } = this, m = this.share, w = side * cols, rows = out.length / 4 / w;
    for (let j = 0; j < this.count; j++) { const i = moved[j]; from[i] += (to[i] - from[i]) * m; }
    this.count = 0; this.t = 1;
    to.set(from);
    for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) {
      const tx = x % side, ty = y % side, sx = Math.min(side - 1, Math.max(0, tx + di)), sy = Math.min(side - 1, Math.max(0, ty + dj));
      const o = (y * w + x) * 4, s = ((y - ty + sy) * w + x - tx + sx) * 4;
      for (let c = 0; c < 4; c++) { from[o + c] = to[s + c]; out[o + c] = toHalf(from[o + c]); }
    }
  }

  finish() {
    if (this.t >= 1) return false;
    this.t = 1; this.write();
    return true;
  }

  step(dt: number) {
    if (this.t >= 1) return false;
    const d = Math.max(0, dt);
    this.t = Math.min(1, this.t + d / CROSSFADE); this.wait += d;
    if (this.t < 1 && this.wait < EVERY - 1e-3) return false;
    this.wait = 0; this.write();
    return true;
  }

  private write() {
    const { from, to, moved, out } = this, m = this.share;
    if (this.t >= 1) {
      for (let j = 0; j < this.count; j++) { const i = moved[j]; from[i] = to[i]; out[i] = toHalf(to[i]); }
      this.count = 0;
      return;
    }
    for (let j = 0; j < this.count; j++) { const i = moved[j]; out[i] = toHalf(from[i] + (to[i] - from[i]) * m); }
  }
}

export const HANDOVER = 1.5;

export class Handover {
  private t = 1;
  get on() { return this.t < 1; }
  get share() { const t = this.t; return t * t * (3 - 2 * t); }
  begin(back = false) { this.t = back && this.on ? 1 - this.t : 0; }
  end() { this.t = 1; }
  step(dt: number) { this.t = Math.min(1, this.t + Math.max(0, dt) / HANDOVER); }
}
