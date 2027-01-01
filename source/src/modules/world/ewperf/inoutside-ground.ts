

const SURPLUS = 0.25;

interface Piece { idx: Uint32Array }

export class Held<T extends Piece> {
  private list: T[] = [];
  private set = new Set<T>();
  private n = 0;
  same = 0;

  choose(now: T[], need: number): { list: T[]; n: number } {
    let add = 0;
    for (const p of now) if (!this.set.has(p)) add += p.idx.length;
    if (this.n + add - need > need * SURPLUS) { this.list = now; this.set = new Set(now); this.n = need; this.same = 0; }
    else {
      this.same = this.n;
      for (const p of now) if (!this.set.has(p)) { this.set.add(p); this.list.push(p); this.n += p.idx.length; }
    }
    return { list: this.list.slice(), n: this.n };
  }
}
