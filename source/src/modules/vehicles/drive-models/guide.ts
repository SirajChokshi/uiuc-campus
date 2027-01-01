
import { MARK } from '../dooranim/mark.ts';
import { RIG } from '../mesh.ts';

const S = 19;

interface Piece { verts: number[]; area: number; cx: number; cz: number; lo: number[]; hi: number[]; kind: number }

export function doorOf(b: Float32Array, o: number) {
  const code = b[o + 18], y = b[o + 16];
  if (code === RIG.door) return Math.abs(y) < 0.2 ? 0 : b[o + 15] > 0 ? 2 : 1;
  if (code !== RIG.fixed || y < MARK || y >= MARK + 4) return 0;
  return y < MARK + 2 ? y - MARK + 1 : 3;
}

export class Guide {
  readonly seat: number;
  readonly halves: Uint8Array | null;
  private apart: Uint8Array | null = null;
  constructor(seat: number, halves: Uint8Array | null = null) { this.seat = seat; this.halves = halves; }

  part(b: Float32Array, cut: Uint8Array) {
    const n = cut.length, apart = (this.apart = new Uint8Array(n));
    let any = false;
    for (let i = 0; i < n; i++) {
      const k = (apart[i] = doorOf(b, i * S) + (this.halves?.[i] === 2 ? 4 : 0));
      if (k) { cut[i] += 16 * k; any = true; }
    }
    if (!any) this.apart = null;
    return any;
  }
  gather<P extends Piece>(pieces: Iterable<P>, sides: P[][]) {
    const A = this.apart;
    if (A) for (let i = sides.length - 1; i >= 0; i--) {
      const q = sides[i][0];
      if (A[q.verts[0]]) continue;
      const g = sides.find((g) => { const d = g[0], k = A[d.verts[0]]; return (k === 1 || k === 2) && Math.sign(d.cx) === Math.sign(q.cx) && q.cz < d.lo[2] + 0.1 && q.hi[2] > d.lo[2] - 0.02; });
      if (g) g.push(...sides.splice(i, 1)[0]);
    }
    const H = this.halves;
    if (!H) return;
    for (const q of pieces) {
      const h = q.verts.length ? H[q.verts[0]] : 0;
      if (!h || q.area > 0.03 || q.area <= 0) continue;
      const g = sides.find((g) => H[g[0].verts[0]] === h && Math.sign(g[0].cx) === Math.sign(q.cx));
      if (g) { q.kind = g[0].kind; g.push(q); }
    }
  }
  alike(g: Piece, h: Piece) { return !this.apart || this.apart[g.verts[0]] === this.apart[h.verts[0]]; }

  pick<P extends Piece>(b: Float32Array, sides: P[][], side: number, was: P[] | undefined): P[] | undefined {
    if (side > 0) this.apart = null;
    const mine = sides.filter((g) => Math.sign(g[0].cx) === side), front = side < 0 ? 1 : 2;
    const size = (g: P[]) => g.reduce((s, q) => s + q.area, 0);
    let best: P[] | undefined, most = 0;
    for (const g of mine) if (doorOf(b, g[0].verts[0] * S) === front && size(g) > most) { best = g; most = size(g); }
    if (best) return best;
    const a = this.seat - 0.5, c = this.seat + 0.2;
    const beside = (g: P[]) => Math.max(0, Math.min(c, g[0].hi[2]) - Math.max(a, g[0].lo[2]));
    for (const g of mine) {
      if (doorOf(b, g[0].verts[0] * S) === 3) continue;
      const k = beside(g) * Math.min(1, (g[0].hi[1] - g[0].lo[1]) / 0.25);
      if (k > most) { best = g; most = k; }
    }
    return most > 0.2 ? best : was;
  }
}

const guides = new WeakMap<object, Guide>();
export const guideOf = (buffer: object) => guides.get(buffer);
export const setGuide = (buffer: object, g: Guide) => { guides.set(buffer, g); };
