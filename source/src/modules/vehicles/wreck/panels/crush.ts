import { sampler } from '../dents/book.ts';
import { SLOT } from '../state.ts';
import { clamp } from './motion.ts';

const FROM = SLOT.blows * 4, TO = (SLOT.dents + 2) * 4;
export const placed = (data: Float32Array) => data[(SLOT.dents + 1) * 4] > 0.5;

export const ACROSS = 7;

export class Seat {
  x0 = 0; dx = 0; dy = 0; dz = 0; lean = 0;
  private seen = new Float32Array(TO - FROM).fill(NaN);
  private of: unknown = null;

  fit(data: Float32Array, face: Float32Array, of: unknown, x0: number, side: number, end: number, hw: number, hl: number, seed: number) {
    let same = this.of === of;
    for (let i = FROM; same && i < TO; i++) same = this.seen[i - FROM] === data[i];
    if (same) return;
    this.of = of;
    for (let i = FROM; i < TO; i++) this.seen[i - FROM] = data[i];
    const at = sampler(data, hw, hl, seed), y = face[1];
    const held = side < 0 ? ACROSS - 1 : 0, o = at(x0, y, face[held * 3 + 2]);
    this.x0 = x0; this.dx = o[0]; this.dy = clamp(o[1], -0.05, 0.05); this.dz = o[2];
    let num = 0, den = 0;
    const off: number[] = [];
    for (let i = 0; i < ACROSS; i++) {
      const u = face[i * 3] - x0, d = at(face[i * 3], face[i * 3 + 1], face[i * 3 + 2])[2] - o[2];
      off.push(d); num += u * d; den += u * u;
    }
    let lean = clamp(num / Math.max(den, 1e-3), -0.3, 0.3);
    for (let i = 0; i < ACROSS; i++) {
      const u = face[i * 3] - x0;
      if (Math.abs(u) < 0.4) continue;
      const most = (off[i] + end * 0.06) / u;
      lean = u * end > 0 ? Math.min(lean, most) : Math.max(lean, most);
    }
    this.lean = clamp(lean, -0.3, 0.3);
  }
}
