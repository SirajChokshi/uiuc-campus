import type { XZ } from '../../../../core/data.ts';

interface Kept<T> { mark: number; at: XZ; ask: string; it: T }

export class Attempts<T> {
  private last?: Kept<T>;
  lay(at: XZ, rng: () => number, ask: string, lay: (rng: () => number) => T | null): T | null {
    const mark = rng();
    const l = this.last;
    if (l && l.mark === mark && l.ask === ask && l.at[0] === at[0] && l.at[1] === at[1]) return l.it;
    let first = true;
    const it = lay(() => { if (first) { first = false; return mark; } return rng(); });
    this.last = it ? { mark, at: [at[0], at[1]], ask, it } : undefined;
    return it;
  }
}
