import { Grid } from '../util.ts';

export class Walks {
  private P: number[] = [];
  private I: number[] = [];
  private grid = new Grid<number>(4);
  any = false;

  add(pos: ArrayLike<number>, idx: ArrayLike<number>) {
    const base = this.P.length / 3, P = this.P;
    for (let i = 0; i < pos.length; i++) P.push(pos[i]);
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const a = (base + idx[i]) * 3, b = (base + idx[i + 1]) * 3, c = (base + idx[i + 2]) * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (!(l > 1e-8) || Math.abs(ny) / l < 0.6) continue;
      this.grid.add(this.I.length, Math.min(P[a], P[b], P[c]), Math.min(P[a + 2], P[b + 2], P[c + 2]), Math.max(P[a], P[b], P[c]), Math.max(P[a + 2], P[b + 2], P[c + 2]));
      this.I.push(a, b, c); this.any = true;
    }
  }

  join(w: Walks) {
    const base = this.P.length;
    for (let i = 0; i < w.P.length; i++) this.P.push(w.P[i]);
    const at = this.I.length;
    for (let i = 0; i < w.I.length; i++) this.I.push(w.I[i] + base);
    for (const [k, l] of w.grid.cells) {
      const to = this.grid.cells.get(k) ?? [];
      for (const i of l) to.push(i + at);
      this.grid.cells.set(k, to);
    }
    this.any ||= w.any;
  }
  each(f: (x: number, z: number, size: number) => void) { for (const k of this.grid.cells.keys()) f((Math.floor(k / 16384) - 8192) * 4, ((k % 16384) - 8192) * 4, 4); }

  near(x: number, z: number, r: number, over = -Infinity) {
    if (!this.any) return false;
    for (const [u, v] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.at(x + u, z + v, over) > -Infinity) return true;
    return false;
  }

  at(x: number, z: number, floor: number, near?: number) {
    const P = this.P, I = this.I, list = this.grid.at(x, z);
    let best = NaN;
    for (let n = 0; n < list.length; n++) {
      const i = list[n], a = I[i], b = I[i + 1], c = I[i + 2];
      const den = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]);
      const u = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / den, v = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / den, w = 1 - u - v;
      if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
      const y = u * P[a + 1] + v * P[b + 1] + w * P[c + 1];
      if (y > floor && (near === undefined || y <= near + 1.5) && !(best >= y)) best = y;
    }
    return best;
  }
}
