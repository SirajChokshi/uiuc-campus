import type { ArmAsset } from './asset.ts';
import { FINGER } from './asset.ts';

export const FROM = -0.02, STEP = 0.01, SECTIONS = 64, AROUND = 16;

export class Profile {
  readonly box = new Float32Array(SECTIONS * 4);
  readonly hull = new Float32Array(SECTIONS * AROUND);
  end = 0;

  constructor(a: ArmAsset) {
    const { pos, index, bones, weights } = a, n = pos.length / 3;
    const lo = new Float32Array(SECTIONS * 2).fill(9), hi = new Float32Array(SECTIONS * 2).fill(-9);
    const digit = (i: number) => { let w = 0; for (let c = 0; c < 4; c++) if (bones[i * 4 + c] >= FINGER) w += weights[i * 4 + c]; return w; };
    const skip = new Uint8Array(n);
    for (let i = 0; i < n; i++) { if (pos[i * 3 + 2] > this.end) this.end = pos[i * 3 + 2]; if (digit(i) > 0.5) skip[i] = 1; }
    const each = (fn: (s: number, x: number, y: number) => void) => {
      for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
        const i = index[t + k], j = index[t + ((k + 1) % 3)];
        if (skip[i] || skip[j]) continue;
        const z0 = pos[i * 3 + 2], z1 = pos[j * 3 + 2];
        if (z0 < FROM && z1 < FROM) continue;
        const s0 = Math.max(0, Math.ceil((Math.min(z0, z1) - FROM) / STEP)), s1 = Math.min(SECTIONS - 1, Math.floor((Math.max(z0, z1) - FROM) / STEP));
        for (let s = s0; s <= s1; s++) {
          const f = z1 === z0 ? 0 : (FROM + s * STEP - z0) / (z1 - z0);
          fn(s, pos[i * 3] + (pos[j * 3] - pos[i * 3]) * f, pos[i * 3 + 1] + (pos[j * 3 + 1] - pos[i * 3 + 1]) * f);
        }
      }
    };
    each((s, x, y) => { lo[s * 2] = Math.min(lo[s * 2], x); hi[s * 2] = Math.max(hi[s * 2], x); lo[s * 2 + 1] = Math.min(lo[s * 2 + 1], y); hi[s * 2 + 1] = Math.max(hi[s * 2 + 1], y); });
    let last = -1;
    for (let s = 0; s < SECTIONS; s++) {
      const o = s * 4, ok = hi[s * 2] - lo[s * 2] > 0.02 && hi[s * 2 + 1] - lo[s * 2 + 1] > 0.015;
      if (ok) { this.box.set([(lo[s * 2] + hi[s * 2]) / 2, (lo[s * 2 + 1] + hi[s * 2 + 1]) / 2, (hi[s * 2] - lo[s * 2]) / 2, (hi[s * 2 + 1] - lo[s * 2 + 1]) / 2], o); last = s; }
      else if (last >= 0) {
        const grow = 1 + Math.min(0.25, (s - last) * 0.012);
        this.box.set([this.box[last * 4] * 0.98 ** (s - last), this.box[last * 4 + 1] * 0.98 ** (s - last), Math.min(0.06, this.box[last * 4 + 2] * grow), Math.min(0.06, this.box[last * 4 + 3] * grow)], o);
      } else this.box.set([0, 0, 0.029, 0.021], o);
    }
    each((s, x, y) => {
      const dx = x - this.box[s * 4], dy = y - this.box[s * 4 + 1], r = Math.hypot(dx, dy);
      const k = Math.round(((Math.atan2(dy, dx) / (2 * Math.PI)) + 1) * AROUND) % AROUND;
      if (r > this.hull[s * AROUND + k]) this.hull[s * AROUND + k] = r;
    });
    for (let s = 0; s < SECTIONS; s++) for (let k = 0; k < AROUND; k++) {
      const t = (k / AROUND) * 2 * Math.PI, rx = this.box[s * 4 + 2], ry = this.box[s * 4 + 3], e = (rx * ry) / Math.hypot(ry * Math.cos(t), rx * Math.sin(t));
      const o = s * AROUND + k;
      this.hull[o] = Math.max(this.hull[o], e * (s > last ? 1 : 0.85));
    }
    const h = this.hull.slice();
    for (let s = 0; s < SECTIONS; s++) for (let k = 0; k < AROUND; k++) {
      let m = h[s * AROUND + k];
      for (const q of [s - 1, s + 1]) if (q >= 0 && q < SECTIONS) m = Math.max(m, h[q * AROUND + k] * 0.97);
      for (const q of [k - 1, k + 1]) m = Math.max(m, h[s * AROUND + ((q + AROUND) % AROUND)] * 0.95);
      this.hull[s * AROUND + k] = m;
    }
  }

  at(z: number, c: number) {
    const f = Math.min(SECTIONS - 1.001, Math.max(0, (z - FROM) / STEP)), s = Math.floor(f), t = f - s;
    return this.box[s * 4 + c] * (1 - t) + this.box[s * 4 + 4 + c] * t;
  }
  reach(z: number, t: number) {
    const f = Math.min(SECTIONS - 1.001, Math.max(0, (z - FROM) / STEP)), s = Math.floor(f), u = f - s;
    const g = ((((t / (2 * Math.PI)) % 1) + 1) % 1) * AROUND, k = Math.floor(g) % AROUND, k1 = (k + 1) % AROUND, v = g - Math.floor(g), H = this.hull;
    const r0 = H[s * AROUND + k] * (1 - v) + H[s * AROUND + k1] * v, r1 = H[(s + 1) * AROUND + k] * (1 - v) + H[(s + 1) * AROUND + k1] * v;
    return r0 * (1 - u) + r1 * u;
  }
}
