

export class CellBuckets {
  readonly size: number;
  readonly i0: number; readonly j0: number; readonly w: number; readonly h: number;
  readonly start: Int32Array; readonly list: Int32Array;

  static build(cells: Int32Array, size: number, most = 2e6): CellBuckets | undefined {
    let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
    for (let o = 0; o < cells.length; o += 4) {
      if (cells[o] > cells[o + 2] || cells[o + 1] > cells[o + 3]) continue;
      if (cells[o] < a0) a0 = cells[o]; if (cells[o + 1] < b0) b0 = cells[o + 1];
      if (cells[o + 2] > a1) a1 = cells[o + 2]; if (cells[o + 3] > b1) b1 = cells[o + 3];
    }
    if (a0 > a1) return new CellBuckets(cells, size, 0, 0, 0, 0);
    const w = a1 - a0 + 1, h = b1 - b0 + 1;
    return w * h <= most ? new CellBuckets(cells, size, a0, b0, w, h) : undefined;
  }

  private constructor(cells: Int32Array, size: number, i0: number, j0: number, w: number, h: number) {
    this.size = size; this.i0 = i0; this.j0 = j0; this.w = w; this.h = h;
    const start = (this.start = new Int32Array(w * h + 1));
    for (let o = 0; o < cells.length; o += 4)
      for (let i = cells[o], e = cells[o + 2]; i <= e; i++) for (let j = cells[o + 1], g = cells[o + 3]; j <= g; j++) start[(i - i0) * h + (j - j0) + 1]++;
    for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
    const list = (this.list = new Int32Array(start[start.length - 1])), fill = start.slice(0, w * h);
    for (let o = 0; o < cells.length; o += 4)
      for (let i = cells[o], e = cells[o + 2]; i <= e; i++) for (let j = cells[o + 1], g = cells[o + 3]; j <= g; j++) list[fill[(i - i0) * h + (j - j0)]++] = o >> 2;
  }

  cell(x: number, z: number) {
    const i = Math.floor(x / this.size) - this.i0, j = Math.floor(z / this.size) - this.j0;
    return i >= 0 && j >= 0 && i < this.w && j < this.h ? i * this.h + j : -1;
  }
}
