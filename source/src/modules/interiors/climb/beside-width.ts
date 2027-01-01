import type { Sheet } from './beside-sheet.ts';

const LEAST = 1.4;

export class Widths {
  private S: Sheet;
  private cells = new Map<number, number[]>();
  private was = new Map<number, number>();
  constructor(S: Sheet) {
    this.S = S;
    for (let k = 0; k < S.n; k++) {
      const l = S.was[k];
      if (l < 0) continue;
      const list = this.cells.get(l);
      if (list) list.push(k); else this.cells.set(l, [k]);
    }
  }
  of(l: number) {
    let w = this.was.get(l);
    if (w === undefined) { const c = this.cells.get(l); this.was.set(l, (w = c ? this.S.widest(c) : 0)); }
    return w;
  }
  need(l: number, wide: number) { return Math.min(wide, Math.max(LEAST, this.of(l) * 0.9)); }
}
