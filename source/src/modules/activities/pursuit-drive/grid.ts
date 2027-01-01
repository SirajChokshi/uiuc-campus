export class Grid {
  readonly size: number;
  readonly i0: number; readonly j0: number;
  readonly w: number; readonly h: number;
  readonly start: Int32Array;
  readonly items: Int32Array;

  constructor(size: number, span: ArrayLike<number>) {
    this.size = size;
    const n = span.length >> 2;
    let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
    for (let k = 0; k < n * 4; k += 4) {
      if (span[k] < i0) i0 = span[k]; if (span[k + 1] < j0) j0 = span[k + 1];
      if (span[k + 2] > i1) i1 = span[k + 2]; if (span[k + 3] > j1) j1 = span[k + 3];
    }
    if (!n) i0 = j0 = i1 = j1 = 0;
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    this.i0 = i0; this.j0 = j0; this.w = w; this.h = h;
    const start = (this.start = new Int32Array(w * h + 1));
    for (let k = 0; k < n * 4; k += 4)
      for (let i = span[k]; i <= span[k + 2]; i++) for (let j = span[k + 1]; j <= span[k + 3]; j++) start[(i - i0) * h + j - j0 + 1]++;
    for (let c = 0; c < w * h; c++) start[c + 1] += start[c];
    const fill = start.slice(0, w * h), items = (this.items = new Int32Array(start[w * h]));
    for (let k = 0; k < n * 4; k += 4)
      for (let i = span[k]; i <= span[k + 2]; i++) for (let j = span[k + 1]; j <= span[k + 3]; j++) items[fill[(i - i0) * h + j - j0]++] = k >> 2;
  }

  cell(i: number, j: number) {
    i -= this.i0; j -= this.j0;
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : i * this.h + j;
  }
}
