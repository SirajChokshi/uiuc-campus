import type { SteadyLamps } from '../rendering/lightpop/steady.ts';

export const LAMPS = 4;

export class Lamps {
  readonly pos = new Float32Array(LAMPS * 4);
  readonly col = new Float32Array(LAMPS * 4);
  readonly dir = new Float32Array(LAMPS * 4);
  count = 0;
  steady: SteadyLamps | null = null;

  constructor() { this.clear(); }
  clear() {
    this.count = 0; this.col.fill(0);
    for (let i = 0; i < LAMPS; i++) this.pos[i * 4 + 3] = 1;
  }
  add(x: number, y: number, z: number, range: number, r: number, g: number, b: number, dx = 0, dz = 0, siren = false) {
    if (this.steady?.open) return this.steady.add(x, y, z, range, r, g, b, dx, dz, siren);
    if (this.count >= LAMPS) return;
    const o = this.count++ * 4, beam = dx || dz ? 1 : 0;
    this.pos[o] = x; this.pos[o + 1] = y; this.pos[o + 2] = z; this.pos[o + 3] = Math.max(0.1, range);
    this.col[o] = r; this.col[o + 1] = g; this.col[o + 2] = b; this.col[o + 3] = beam;
    this.dir[o] = dx; this.dir[o + 1] = 0; this.dir[o + 2] = dz;
  }
}
