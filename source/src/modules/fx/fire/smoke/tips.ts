import type * as THREE from 'three/webgpu';
import { PATCHES, partOf, staysLow, type Bodies } from '../flames/body.ts';
import { BROAD, BROAD_ROLL, ROLL, SHEET, WALL } from '../flames/material.ts';
import type { FireLayer, LiveFire } from '../layer.ts';
import type { Hull } from './hull.ts';

const ROWS = 16, BINS = ROWS * 3, CELL = 0.8;
const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function flamesOf(layers: readonly FireLayer[]) {
  for (const l of layers) for (const m of l.meshes ?? []) if (m.name === 'fx:fire-flames') return m;
  return null;
}

export class Tips {
  count = 0;
  readonly x = new Float32Array(BINS);
  readonly y = new Float32Array(BINS);
  readonly z = new Float32Array(BINS);
  readonly low = new Float32Array(BINS);
  readonly wide = new Float32Array(BINS);
  private used = new Uint8Array(BINS);
  private list = new Int8Array(BINS);
  private from = 0;
  private cell = CELL;
  private sum = 0;
  private hull!: Hull;

  find(f: LiveFire, hull: Hull, B: Bodies, flames: THREE.Mesh | null, dx: number, dy: number, dz: number) {
    this.hull = hull;
    this.count = this.sum = 0;
    this.used.fill(0);
    this.y.fill(-1e5);
    this.from = hull.v0 - 1;
    this.cell = Math.max(CELL, (hull.v1 - hull.v0 + 2) / ROWS);
    const g = flames?.geometry as THREE.InstancedBufferGeometry | undefined, b = g?.attributes.fx0 as THREE.InterleavedBufferAttribute | undefined;
    if (g && b && b.data.stride >= 32) {
      const a = b.data.array, s = b.data.stride;
      for (let i = 0; i < g.instanceCount; i++) {
        const o = i * s, kind = a[o + 7], roll = kind === ROLL || kind === BROAD_ROLL;
        if ((!roll && kind !== SHEET && kind !== BROAD && kind !== WALL) || a[o + 13] < 0.3) continue;
        const x = a[o] - a[o + 4] * 0.5 + dx, y = a[o + 1] - a[o + 5] * 0.5 + dy, z = a[o + 2] - a[o + 6] * 0.5 + dz;
        const top = y + a[o + 5] + (roll ? 0 : a[o + 9]);
        if (top < hull.roof + 0.15 || !hull.near(x, z, 1.5)) continue;
        const base = roll ? y + a[o + 5] * Math.min(0.8, Math.max(0.08, a[o + 31])) : y;
        const k = 0.65;
        this.add(x + (a[o + 4] + (roll ? 0 : a[o + 8] * 0.7)) * k, base + (top - base) * k, z + (a[o + 6] + (roll ? 0 : a[o + 10] * 0.7)) * k, base, a[o + 3]);
      }
    }
    if (this.sum <= 0) this.guess(f, B);
    for (let i = 0; i < BINS; i++) {
      if (!this.used[i]) continue;
      let close = false;
      for (let k = 0; k < this.count && !close; k++) {
        const o = this.list[k];
        if (Math.hypot(this.x[o] - this.x[i], this.z[o] - this.z[i]) > 1.0) continue;
        close = true;
        if (this.y[i] > this.y[o]) this.list[k] = i;
      }
      if (!close) this.list[this.count++] = i;
    }
  }

  private add(x: number, y: number, z: number, base: number, wide: number) {
    const H = this.hull, u = (H.across(x, z) - (H.u0 + H.u1) * 0.5) / Math.max(0.3, (H.u1 - H.u0) * 0.5);
    const i = Math.min(ROWS - 1, Math.max(0, Math.floor((H.along(x, z) - this.from) / this.cell))) * 3 + (u < -0.4 ? 0 : u > 0.4 ? 2 : 1);
    if (!this.used[i]) { this.sum += 1; this.used[i] = 1; }
    else if (y <= this.y[i]) return;
    this.x[i] = x; this.y[i] = y; this.z[i] = z;
    this.low[i] = Math.min(base, y - 0.2);
    this.wide[i] = wide;
  }

  private guess(f: LiveFire, B: Bodies) {
    for (let t = 0; t < B.count; t++) if (B.heat[t] > 0.05) this.add(B.x[t] + B.ix[t] * 0.6, B.y[t] + B.h[t] * 0.5, B.z[t] + B.iz[t] * 0.6, B.y[t], B.wide[t]);
    for (let i = 0; i < f.patches.length; i++) {
      const q = f.patches[i];
      if (q.caught < 0.5 || q.heat < 0.1 || staysLow(q) || partOf(q) === 'cabin') continue;
      const base = this.hull.over(f, B, i), h = q.height * 0.6 * sat(q.caught) * (1 - f.douse * 0.5);
      if (q.shape === 'opening') this.add(q.x - q.ox * 0.3, base + h * 0.5, q.z - q.oz * 0.3, base, Math.max(0.8, q.width));
      else if (q.shape === 'area') this.add(q.x, base + h * 0.5, q.z, base, Math.max(0.8, q.width));
    }
  }

  pick(n: number) {
    const k = this.count;
    return this.list[n % k];
  }
}
