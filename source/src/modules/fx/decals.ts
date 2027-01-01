import type { DecalKind } from './api.ts';

type Kind = DecalKind | 'grate';
export const PINNED = 8;

export const DSTRIDE = 13;
export const DECAL: Record<Kind, { id: number; color: [number, number, number]; alpha: number; life: number }> = {
  skid: { id: 0, color: [0.012, 0.012, 0.013], alpha: 0.75, life: 60 },
  rut: { id: 1, color: [0.07, 0.05, 0.03], alpha: 0.6, life: 45 },
  scorch: { id: 2, color: [0.015, 0.013, 0.012], alpha: 0.8, life: 90 },
  wet: { id: 3, color: [0.02, 0.025, 0.03], alpha: 0.35, life: 8 },
  oil: { id: 4, color: [0.01, 0.01, 0.012], alpha: 0.7, life: 90 },
  grate: { id: 5, color: [0.03, 0.03, 0.032], alpha: 0.95, life: 1e7 },
};

export class Decals {
  readonly cap: number;
  readonly data: Float32Array;
  used = 0;
  lo = Infinity; hi = 0;
  until = -1;
  private head = PINNED;
  private pinned = 0;
  private born: Float32Array;
  private seed = 0;

  constructor(cap: number) {
    this.cap = cap;
    this.data = new Float32Array(cap * 4 * DSTRIDE);
    this.born = new Float32Array(cap).fill(-1e9);
  }

  clear() { this.used = this.pinned ? PINNED : 0; this.head = PINNED; this.until = -1; this.born.fill(-1e9, PINNED); }

  pin(f: (put: (kind: Kind, x: number, z: number, size: number, yaw: number, ground: (x: number, z: number) => number) => void) => void) {
    this.data.fill(0, 0, PINNED * 4 * DSTRIDE);
    this.pinned = 0;
    f((kind, x, z, size, yaw, ground) => {
      if (this.pinned >= PINNED) return;
      this.slot = this.pinned++;
      this.stamp(kind, x, z, size, size, yaw, 0, 1, ground);
      this.slot = -1;
    });
    this.lo = 0; this.hi = Math.max(this.hi, PINNED);
    if (this.pinned) this.used = Math.max(this.used, PINNED);
  }
  private slot = -1;
  get visible() { return this.pinned > 0; }

  live(now: number) {
    let n = 0;
    for (let i = 0; i < this.used; i++) if (this.born[i] > now) n++;
    return n;
  }

  quad(kind: Kind, c: ArrayLike<number>, now: number, a0: number, a1: number, v0 = 0, v1 = 1, tint?: readonly number[]) {
    const d = DECAL[kind], col = tint ?? d.color, i = this.slot >= 0 ? this.slot : this.head;
    if (this.slot < 0) {
      this.head = i + 1 < this.cap ? i + 1 : PINNED;
      this.born[i] = now + d.life; this.until = Math.max(this.until, now + d.life);
    }
    this.used = Math.max(this.used, i + 1);
    this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i + 1);
    const seed = d.id < 2 ? 0 : (this.seed = (this.seed + 0.618) % 1);
    for (let k = 0; k < 4; k++) {
      const o = (i * 4 + k) * DSTRIDE, w = this.data;
      w[o] = c[k * 3]; w[o + 1] = c[k * 3 + 1]; w[o + 2] = c[k * 3 + 2];
      w[o + 3] = k & 1; w[o + 4] = k < 2 ? v0 : v1;
      w[o + 5] = col[0]; w[o + 6] = col[1]; w[o + 7] = col[2];
      w[o + 8] = d.alpha * Math.min(1, k < 2 ? a0 : a1);
      w[o + 9] = now; w[o + 10] = d.life; w[o + 11] = d.id; w[o + 12] = seed;
    }
    return i;
  }

  taper(i: number, born: number) {
    const o = i * 4 * DSTRIDE, w = this.data;
    if (i < PINNED || i >= this.used || w[o + 9] !== Math.fround(born)) return;
    w[o + 2 * DSTRIDE + 8] = w[o + 3 * DSTRIDE + 8] = 0;
    this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i + 1);
  }

  private c = new Float32Array(12);
  stamp(kind: Kind, x: number, z: number, width: number, length: number, yaw: number, now: number, opacity: number, ground: (x: number, z: number) => number) {
    const fx = -Math.sin(yaw) * length / 2, fz = -Math.cos(yaw) * length / 2;
    const rx = Math.cos(yaw) * width / 2, rz = -Math.sin(yaw) * width / 2;
    for (let k = 0; k < 4; k++) {
      const s = k & 1 ? 1 : -1, l = k < 2 ? -1 : 1;
      const px = x + rx * s + fx * l, pz = z + rz * s + fz * l;
      this.c[k * 3] = px; this.c[k * 3 + 1] = ground(px, pz); this.c[k * 3 + 2] = pz;
    }
    this.quad(kind, this.c, now, opacity, opacity);
  }
}

export class Track {
  private c = new Float32Array(12);
  private on = false;
  private x = 0; private z = 0; private a = 0; private v = 0;
  private kind: DecalKind = 'skid';

  private d: Decals | null = null;
  private last = -1; private lastT = 0;
  private ux = 0; private uz = 0;

  get latest() { return this.last; }

  end() {
    if (this.on && this.last >= 0) this.d?.taper(this.last, this.lastT);
    this.on = false; this.last = -1;
  }

  add(d: Decals, kind: DecalKind, x: number, y: number, z: number, width: number, alpha: number, now: number, tint?: readonly number[]): void {
    const dx = x - this.x, dz = z - this.z, len = Math.hypot(dx, dz);
    const turn = this.on && this.last >= 0 && len >= 0.35 && (Math.abs(y - this.c[7]) > 0.1 + len * 0.3 || (dx * this.ux + dz * this.uz) / len < 0.3);
    if (!this.on || len > 4 || kind !== this.kind || turn) {
      this.end();
      this.on = true; this.kind = kind; this.x = x; this.z = z; this.a = 0; this.v = -1;
      this.c[1] = y;
      return;
    }
    if (len < 0.35) return;
    this.ux = dx / len; this.uz = dz / len;
    const c = this.c, nx = (-dz / len) * width / 2, nz = (dx / len) * width / 2;
    if (this.v < 0) {
      const y0 = c[1];
      c[0] = this.x - nx; c[1] = y0; c[2] = this.z - nz; c[3] = this.x + nx; c[4] = y0; c[5] = this.z + nz;
      this.v = 0;
    } else c.copyWithin(0, 6, 12);
    c[6] = x - nx; c[7] = y; c[8] = z - nz; c[9] = x + nx; c[10] = y; c[11] = z + nz;
    const a = this.a + Math.max(-len * 1.5, Math.min(len * 1.5, alpha - this.a));
    this.last = d.quad(kind, c, now, this.a, a, this.v, this.v + len, tint); this.lastT = now; this.d = d;
    this.v = (this.v + len) % 1000;
    this.x = x; this.z = z; this.a = a;
  }
}
