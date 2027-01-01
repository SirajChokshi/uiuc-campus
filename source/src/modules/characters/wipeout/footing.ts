import type { Surround } from './doll.ts';

const MORE = [9, 10, 11, 12, 1, 2, 7, 8];
const FROM = [0, 3, 6, 13, 14];
export const MORE_RAYS = 4;

export interface Down { y: number; nx: number; ny: number; nz: number }

export class Footing {
  private turn = 0;
  private own = new Float64Array(15 * 5);
  private age = new Float64Array(15).fill(1e9);
  private hit: Down = { y: 0, nx: 0, ny: 1, nz: 0 };

  static uneven(S: Surround, gy: number) {
    for (const i of FROM) {
      for (const j of FROM) if (i < j && Math.abs(S.gy[i] + S.sx[i] * (S.gx[j] - S.gx[i]) + S.sz[i] * (S.gz[j] - S.gz[i]) - S.gy[j]) > 0.05) return true;
      if (Math.abs(S.gy[i] - gy) > 0.4) return true;
    }
    return false;
  }

  fill(S: Surround, X: Float64Array, cy: number, gy: number, dt: number, cast: (x: number, top: number, z: number, far: number, out: Down) => boolean) {
    if (!Footing.uneven(S, gy)) { this.age.fill(1e9); return; }
    const O = this.own, H = this.hit;
    for (let n = 0; n < MORE_RAYS; n++) {
      const k = MORE[this.turn++ % MORE.length], x = X[k * 3], z = X[k * 3 + 2], top = Math.max(cy, X[k * 3 + 1]) + 0.25, o = k * 5;
      if (!cast(x, top, z, Math.max(4, top - gy + 1), H)) { this.age[k] = 1e9; continue; }
      const flat = H.ny < 0.5;
      O[o] = x; O[o + 1] = H.y; O[o + 2] = z; O[o + 3] = flat ? 0 : -H.nx / H.ny; O[o + 4] = flat ? 0 : -H.nz / H.ny;
      this.age[k] = 0;
    }
    for (const k of MORE) {
      const o = k * 5;
      if (this.age[k] > 0.15 || Math.hypot(X[k * 3] - O[o], X[k * 3 + 2] - O[o + 2]) > 0.35) continue;
      this.age[k] += dt;
      S.gx[k] = O[o]; S.gy[k] = O[o + 1]; S.gz[k] = O[o + 2]; S.sx[k] = O[o + 3]; S.sz[k] = O[o + 4];
    }
  }
}
