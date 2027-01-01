import { SIZE } from '../gi/grid.ts';
import { EDGE, N } from './coarse.ts';

const ROW = SIZE * 4;
const TINY = 6.103515625e-5, BIAS = 112 << 10;

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function half(v: number) {
  f32[0] = v;
  const b = u32[0], e = (b >>> 23) & 0xff, s = (b >>> 16) & 0x8000;
  if (e > 112) return s | (((b & 0x7fffffff) >>> 13) - BIAS);
  return e < 102 ? s : s | (((b & 0x7fffff) | 0x800000) >>> (126 - e));
}

const first = new Int32Array(SIZE), weight = new Float32Array(SIZE);
for (let i = 0; i < SIZE; i++) { first[i] = ((i - 2) >> 2) + EDGE; weight[i] = ((i - 2) & 3) / 4 + 1 / 8; }

abstract class Kept {
  data = new Uint16Array(SIZE * ROW);
  private spare = new Uint16Array(SIZE * ROW);

  protected rim = 0;
  protected abstract spread(i0: number, i1: number, j0: number, j1: number): void;
  protected holds(_di: number, _dj: number, _i0: number, _i1: number, _j0: number, _j1: number) { return true; }

  protected move(di: number, dj: number, all: boolean) {
    const e = this.rim;
    const i0 = di < 0 ? e - di : 0, i1 = di > 0 ? SIZE - di - e : SIZE, j0 = dj < 0 ? e - dj : 0, j1 = dj > 0 ? SIZE - dj - e : SIZE;
    if (all || i0 >= i1 || j0 >= j1 || !this.holds(di, dj, i0, i1, j0, j1)) { this.spread(0, SIZE, 0, SIZE); return; }
    const old = this.data, now = (this.data = this.spare);
    this.spare = old;
    for (let j = j0; j < j1; j++) {
      const a = (j + dj) * ROW + (i0 + di) * 4;
      now.set(old.subarray(a, a + (i1 - i0) * 4), j * ROW + i0 * 4);
    }
    for (const [a, b, c, d] of [[0, SIZE, 0, j0], [0, SIZE, j1, SIZE], [0, i0, j0, j1], [i1, SIZE, j0, j1]]) if (a < b && c < d) this.spread(a, b, c, d);
  }

  protected put(dst: Uint16Array, tile: number, stride: number) {
    for (let j = 0; j < SIZE; j++) dst.set(this.data.subarray(j * ROW, j * ROW + ROW), j * stride + tile * ROW);
  }
}

export class Tile extends Kept {
  private src: Float32Array = new Float32Array(0);
  private row = new Float32Array(N * 4);
  private line = new Float32Array(ROW);
  private bits = new Uint32Array(this.line.buffer);

  fill(src: Float32Array, di: number, dj: number, all: boolean, dst: Uint16Array, tile: number, stride: number) {
    this.src = src; this.move(di, dj, all); this.put(dst, tile, stride);
  }

  protected spread(i0: number, i1: number, j0: number, j1: number) {
    const { src, row, line, bits, data } = this, c0 = first[i0] * 4, c1 = (first[i1 - 1] + 2) * 4;
    for (let j = j0; j < j1; j++) {
      const a = first[j] * N * 4, v = weight[j], o = j * ROW;
      for (let c = c0; c < c1; c++) row[c] = src[a + c] + (src[a + N * 4 + c] - src[a + c]) * v + TINY;
      for (let i = i0; i < i1; i++) {
        const p = first[i] * 4, u = weight[i], q = i * 4;
        line[q] = row[p] + (row[p + 4] - row[p]) * u;
        line[q + 1] = row[p + 1] + (row[p + 5] - row[p + 1]) * u;
        line[q + 2] = row[p + 2] + (row[p + 6] - row[p + 2]) * u;
        line[q + 3] = row[p + 3] + (row[p + 7] - row[p + 3]) * u;
      }
      for (let c = i0 * 4, e = i1 * 4; c < e; c++) data[o + c] = (bits[c] >>> 13) - BIAS;
    }
  }
}

export class Ground extends Kept {
  protected rim = 8;
  private src: Float32Array = new Float32Array(0);
  private S: Float32Array = new Float32Array(0);
  private R: Float32Array = new Float32Array(0);
  private row = new Float32Array(N);
  private line = new Float32Array(SIZE);
  private bits = new Uint32Array(this.line.buffer);

  fill(src: Float32Array, S: Float32Array, R: Float32Array, di: number, dj: number, all: boolean, dst: Uint16Array, tile: number, stride: number) {
    this.src = src; this.S = S; this.R = R; this.move(di, dj, all); this.put(dst, tile, stride);
  }

  protected holds(di: number, dj: number, i0: number, i1: number, j0: number, j1: number) {
    for (let j = j0 + 3; j < j1 - 3; j += 11) for (let i = i0 + 3; i < i1 - 3; i += 11) {
      if (this.data[(j + dj) * ROW + (i + di) * 4] !== half(this.S[j * ROW + i * 4])) return false;
    }
    return true;
  }

  protected spread(i0: number, i1: number, j0: number, j1: number) {
    const { src, S, R, row, line, bits, data } = this;
    for (let j = j0; j < j1; j++) {
      const a = first[j] * N, v = weight[j], out = j * ROW;
      for (let c = EDGE - 1; c <= N - EDGE; c++) row[c] = src[a + c] + (src[a + N + c] - src[a + c]) * v;
      for (let i = i0; i < i1; i++) {
        const o = out + i * 4, s = S[o], r2 = R[o + 2], r3 = R[o + 3], p = first[i];
        let up = (s / (S[o + 1] > 0.03 ? S[o + 1] : 0.03)) * 0.7;
        if (up > 1) up = 1;
        const loss = (((s < 0.95 ? s : 0.95) * (1 - r2)) / r2 + (0.3 * up * (1 - r3)) / r3) / R[o + 1];
        data[o] = half(s);
        data[o + 1] = half(R[o] + (loss > 0.01 ? 0.01 / loss : 1));
        line[i] = (row[p] + (row[p + 1] - row[p]) * weight[i]) * up + TINY;
      }
      for (let i = i0; i < i1; i++) data[out + i * 4 + 2] = (bits[i] >>> 13) - BIAS;
    }
  }
}
